/**
 * Comet Gardener: the shell around a level. This file owns the screens, the
 * sling, the HUD, the coaching line, the trails and the little effects; the
 * rules live in sim.js and the drawing in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, FIELD, POWERS, SETTLE, LEVELS_PER_GARDEN, MERCY, cosOf, seeded } from './rules.js';
import { createRun, launch, advance, previewPath } from './sim.js';
import { levelAt, generate, GARDEN_COUNT } from './levels.js';
import { createSling, SLING } from './input.js';
import { createBot, straightAt, PROFILES } from './bot.js';
import { solve } from './solver.js';
import { FLOWERS } from './sprites.js';
import { usePalette, drawScene, drawTitleArt } from './render.js';
import { sound, music } from './audio.js';

const STARS_KEY = 'mg-comet-gardener-stars';
const BEST_KEY = 'mg-comet-gardener-best';
const BLOOMED_KEY = 'mg-comet-gardener-bloomed';
const GARDEN_KEY = 'mg-comet-gardener-garden';

// How long a line of coaching stays up.
const HINT_TIME = 2.6;
// The strip and the result ignore taps for a moment, so the tap that was
// meant for the garden does not dismiss them.
const TAP_GUARD = 600;
// A finished flight's trail can be read for this long before it is gone.
const TRAIL_TIME = 5.5;

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';

const elements = Object.fromEntries(
	[ 'game', 'hud', 'seeds', 'level', 'pause', 'hint', 'banner', 'banner-title', 'banner-stars', 'banner-line', 'banner-go', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'music', 'restart', 'result', 'result-title', 'result-value', 'result-best' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);

const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );

let palette = readPalette();
onLook( () => {
	palette = readPalette();
	usePalette( palette );
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

// Set when the stage changes size, so the garden is placed again.
let resized = true;
const stage = createStage( elements.game, { onResize: () => ( resized = true ) } );

const read = ( key, fallback ) => {
	try {
		return JSON.parse( localStorage.getItem( key ) ) ?? fallback;
	} catch {
		return fallback;
	}
};

const write = ( key, value ) => {
	try {
		localStorage.setItem( key, JSON.stringify( value ) );
	} catch {}
};

const saved = {
	// Best stars by level id, such as "1-3".
	stars: read( STARS_KEY, {} ),
	// Best stars in one sitting, by garden.
	best: read( BEST_KEY, [] ),
	bloomed: Number( read( BLOOMED_KEY, 0 ) ) || 0,
	garden: Number( read( GARDEN_KEY, 0 ) ) || 0,
};
if ( typeof saved.stars !== 'object' || ! saved.stars ) {
	saved.stars = {};
}
if ( ! Array.isArray( saved.best ) ) {
	saved.best = [];
}

/** Where a debug address asks to begin: ?level=9, or ?level=2-2. */
function askedLevel() {
	const asked = query.get( 'level' );
	if ( ! DEBUG || ! asked ) {
		return null;
	}
	const parts = asked.split( '-' ).map( Number );
	const flat = parts.length === 2 ? ( parts[ 0 ] - 1 ) * LEVELS_PER_GARDEN + parts[ 1 ] - 1 : parts[ 0 ] - 1;
	if ( ! Number.isInteger( flat ) || flat < 0 || flat >= GARDEN_COUNT * LEVELS_PER_GARDEN ) {
		return null;
	}
	return { garden: Math.floor( flat / LEVELS_PER_GARDEN ), index: flat % LEVELS_PER_GARDEN };
}

const game = {
	// title, playing, paused, clear (a level is done), failed (out of seeds) or result.
	mode: 'title',
	run: createRun( levelAt( 0, 0 ) ),
	garden: 0,
	index: 0,
	// Stars earned for each level of this sitting.
	stars: [],
	// Times this level has run out of seeds: each earns one more seed for the next try.
	fails: 0,
	bot: null,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	profile: PROFILES[ query.get( 'bot' ) ] ? query.get( 'bot' ) : 'average',
	// Seconds until the bot throws.
	botWait: 0,
	// Set once the debug hook has helped, so nothing is saved.
	assisted: false,
	frozen: false,
	// Seconds played, which stop while paused: trails and blooms are timed by it.
	clock: 0,
	// When each body bloomed, by index.
	blooms: new Map(),
	trails: [],
	effects: [],
	// The hop to a new rock: where it began.
	hop: null,
	throwing: 0,
	flip: false,
	// Has the player thrown a seed yet? Until then the first level shows how.
	thrown: saved.bloomed > 0,
	said: new Set(),
	hintFor: 0,
	shownAt: 0,
	restart: false,
	hud: { seeds: -1, level: '' },
};

const sling = createSling();
// The dotted path for the aim on show, kept until the aim or the standpoint changes.
const preview = { key: '', path: [] };

// Where the garden sits on the canvas.
const view = { x: 0, y: 0 };

/** Places the garden under the HUD, in the middle of the room left. */
function measure() {
	const hud = stage.rect( elements.hud );
	const perCss = stage.width / ( elements.game.clientWidth || 1 );
	// The HUD has no box while the title is up; it is about this tall.
	const top = hud.height ? hud.y + hud.height + 1 : Math.round( 66 * perCss );
	const room = stage.height - top - 1;
	view.x = Math.floor( ( stage.width - FIELD.width ) / 2 );
	// A screen too short for the garden keeps its bottom edge in view.
	view.y = room >= FIELD.height ? top + Math.floor( ( room - FIELD.height ) / 2 ) : stage.height - FIELD.height - 1;
	const box = elements.game.getBoundingClientRect();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	elements.hint.style.top = `${ Math.round( box.top - frame.top + ( Math.max( top, view.y ) + 3 ) / perCss ) }px`;
	// Full power is a drag of about a third of the screen, so a small phone can reach it.
	sling.full = Math.max( 70, Math.min( SLING.full, frame.width * 0.36 ) );
}

/*
 * Effects: petals, sparks and sighs, in garden coordinates.
 */

function effect( kind, x, y, { vx = 0, vy = 0, span = 0.5, ...more } = {} ) {
	if ( game.effects.length < 220 ) {
		game.effects.push( { kind, x, y, vx, vy, span, life: span, ...more } );
	}
}

function burst( kind, x, y, count, speed, options = {} ) {
	if ( stillness.matches ) {
		count = Math.min( count, 4 );
	}
	for ( let index = 0; index < count; index++ ) {
		const turn = ( index / count ) * Math.PI * 2 + 0.4;
		const push = speed * ( 0.6 + ( ( index * 7 ) % 5 ) * 0.1 );
		effect( kind, x, y, { vx: Math.cos( turn ) * push, vy: Math.sin( turn ) * push, span: 0.45 + ( index % 3 ) * 0.15, big: index % 3 === 0, ...options } );
	}
}

function moveEffects( step ) {
	for ( const item of game.effects ) {
		item.life -= step;
		item.x += item.vx * step;
		item.y += item.vy * step;
		// Petals and sparks slow as they spread.
		item.vx *= 0.96;
		item.vy *= 0.96;
	}
	game.effects = game.effects.filter( ( item ) => item.life > 0 );
}

/** Shows a line of coaching under the HUD, or clears it. */
function say( text, seconds = HINT_TIME ) {
	if ( elements.hint.textContent !== text ) {
		elements.hint.textContent = text;
	}
	elements.hint.hidden = ! text;
	game.hintFor = text ? seconds : 0;
}

/** Says a line the first few times it applies in a sitting. */
function teach( key, text, times = 1, seconds = HINT_TIME ) {
	const count = [ ...game.said ].filter( ( item ) => item.startsWith( `${ key }/` ) ).length;
	if ( count < times ) {
		game.said.add( `${ key }/${ count }` );
		say( text, seconds );
	}
}

/** Where the gardener's feet go on a body: the top of it. */
const topOf = ( body ) => ( { x: body.x, y: body.y - body.r } );

const TRICKS = { orbit: 'Full orbit.', ricochet: 'Ricochet.', double: 'Double swing.', swing: 'Swing by.' };
const SIGHS = { out: 'Drifted off.', wilt: 'That one is a garden already.', swallowed: 'Gulp. Mind the pebble.', tired: 'Fell asleep.' };

const HANDLERS = {
	launch( run, event ) {
		for ( const trail of game.trails ) {
			if ( trail.kept ) {
				// The last flight's line has been read: it fades on from where it was.
				trail.kept = false;
				trail.ended = Math.max( trail.ended, game.clock - 3.6 );
			}
		}
		game.trails.push( { points: [ event.x, event.y ], ended: null, kept: true } );
		game.throwing = 0.22;
		game.thrown = true;
		game.flip = cosOf( event.angle ) < 0;
		sound.launch();
		if ( game.hintFor > 90 ) {
			say( '' );
		}
	},
	bounce( run, event ) {
		burst( 'spark', event.x, event.y, 5, 22, { role: 'ice' } );
		sound.bounce();
		teach( 'ice', 'Ice bounces a seed once.' );
	},
	bloom( run, event ) {
		const body = run.bodies[ event.body ];
		endTrail();
		game.blooms.set( event.body, game.clock );
		game.hop = topOf( run.bodies[ event.from ] );
		const role = FLOWERS[ body.flower % FLOWERS.length ].role;
		burst( 'petal', body.x, body.y - 2, 14, 46, { role } );
		burst( 'petal', body.x, body.y - 2, 8, 24, { role: 'moss' } );
		if ( ! stillness.matches ) {
			effect( 'ring', body.x, body.y, { span: 0.6, from: body.r + 2, grow: body.ring - body.r } );
		}
		sound.bloom( event.order );
		if ( event.last ) {
			sound.resolve();
		}
		if ( ! game.assisted ) {
			saved.bloomed++;
			write( BLOOMED_KEY, saved.bloomed );
		}
		if ( event.tricks.length ) {
			burst( 'spark', event.x, event.y, 10, 60, { role: 'volt' } );
			sound.trick();
			say( `${ TRICKS[ event.tricks[ 0 ] ] }${ event.refund ? ' Seed back.' : '' }`, 2.4 );
		} else if ( game.garden === 0 && game.index === 0 ) {
			teach( 'bloom', 'Now make every rock bloom.', 1 );
		}
	},
	lost( run, event ) {
		endTrail();
		if ( event.why === 'swallowed' ) {
			burst( 'gulp', event.x, event.y, 6, 14 );
			sound.gulp();
		} else if ( event.why === 'tired' ) {
			effect( 'zed', event.x + 2, event.y - 6, { vy: -9, span: 1.3 } );
			effect( 'zed', event.x + 6, event.y - 11, { vy: -9, span: 1.6 } );
			sound.sigh();
		} else {
			// A little puff where it went, inside the edge so it can be seen.
			const x = Math.max( 2, Math.min( FIELD.width - 3, event.x ) );
			const y = Math.max( 2, Math.min( FIELD.height - 3, event.y ) );
			burst( event.why === 'wilt' ? 'petal' : 'puff', x, y, 5, 16, { role: 'mist' } );
			sound.sigh();
		}
		teach( `sigh-${ event.why }`, SIGHS[ event.why ], 2, 2 );
	},
	ready( run ) {
		if ( run.seeds === 1 && run.bare >= 1 ) {
			teach( `last-${ game.index }-${ game.fails }`, 'Last seed.', 1, 2 );
		}
	},
	won( run, event ) {
		levelDone( event.stars );
	},
	failed() {
		showBanner( false );
	},
};

function endTrail() {
	const trail = game.trails[ game.trails.length - 1 ];
	if ( trail && trail.ended === null ) {
		trail.ended = game.clock;
	}
}

/** Turns what the run reports into sound, effects and coaching. */
function readEvents() {
	const { run } = game;
	const events = run.events.splice( 0 );
	for ( const event of events ) {
		try {
			HANDLERS[ event.type ]?.( run, event );
		} catch ( error ) {
			console.error( `Comet gardener: the "${ event.type }" event failed`, error );
		}
	}
}

function showHud() {
	const { run, hud } = game;
	if ( run.seeds !== hud.seeds ) {
		hud.seeds = run.seeds;
		elements.seeds.textContent = run.seeds;
	}
	const level = `${ game.index + 1 }/${ LEVELS_PER_GARDEN }`;
	if ( level !== hud.level ) {
		hud.level = level;
		elements.level.textContent = level;
	}
}

/** The strip at the bottom: a level cleared, with its stars, or the seeds run out. */
function showBanner( cleared, stars = 0 ) {
	game.mode = cleared ? 'clear' : 'failed';
	const last = game.index === LEVELS_PER_GARDEN - 1;
	elements[ 'banner-title' ].textContent = cleared ? ( stars === 3 ? 'In full bloom' : 'Level clear' ) : 'Out of seeds';
	elements[ 'banner-stars' ].hidden = ! cleared;
	elements[ 'banner-stars' ].setAttribute( 'aria-label', `${ stars } of 3 stars` );
	[ ...elements[ 'banner-stars' ].children ].forEach( ( star, index ) => star.classList.toggle( 'is-off', index >= stars ) );
	const number = document.createElement( 'span' );
	number.className = 'mg-num';
	number.textContent = cleared ? game.run.seeds : game.run.bare;
	elements[ 'banner-line' ].replaceChildren( ...( cleared ? [ 'Seeds left ', number ] : [ number, ' still bare' ] ) );
	// With no stars to show, the title takes the whole first row.
	elements[ 'banner-title' ].style.gridColumn = cleared ? '' : '1 / -1';
	elements[ 'banner-go' ].textContent = cleared ? ( last ? 'Finish' : 'Next' ) : 'Try again';
	elements.banner.hidden = false;
	game.shownAt = performance.now();
	say( '' );
	sling.reset();
	if ( ! game.autoplay ) {
		elements[ 'banner-go' ].focus( { preventScroll: true } );
	}
	game.botWait = 1.4;
}

function levelDone( stars ) {
	game.stars[ game.index ] = stars;
	const { id } = game.run.level;
	if ( ! game.assisted && stars > ( saved.stars[ id ] || 0 ) ) {
		// Saved as it happens, so closing the tab keeps it.
		saved.stars[ id ] = stars;
		write( STARS_KEY, saved.stars );
	}
	if ( ! stillness.matches ) {
		// The whole garden glitters.
		for ( const body of game.run.bodies ) {
			if ( body.blooms ) {
				burst( 'spark', body.x, body.y - body.r - 4, 6, 30, { role: 'volt', span: 0.9 } );
			}
		}
	}
	showBanner( true, stars );
}

/** The strip's button, or a tap anywhere: on to the next level, or the same one again. */
function go() {
	if ( game.mode !== 'clear' && game.mode !== 'failed' ) {
		return;
	}
	elements.banner.hidden = true;
	if ( game.mode === 'failed' ) {
		game.fails++;
		sfx.tap();
		loadLevel();
		say( 'One more seed this time.', 2.4 );
		return;
	}
	if ( game.index === LEVELS_PER_GARDEN - 1 ) {
		finish();
		return;
	}
	game.index++;
	game.fails = 0;
	sfx.confirm();
	loadLevel();
}

function update( step ) {
	if ( game.mode === 'paused' || game.frozen ) {
		return;
	}
	game.clock += step;
	moveEffects( step );
	game.trails = game.trails.filter( ( trail ) => trail.ended === null || trail.kept || game.clock - trail.ended < TRAIL_TIME );
	if ( game.mode === 'title' || game.mode === 'result' ) {
		return;
	}
	const { run } = game;
	if ( game.autoplay ) {
		playBot( step );
	}
	if ( game.mode !== 'playing' ) {
		return;
	}
	driftPetals( step );
	advance( run );
	if ( run.mode === 'flight' ) {
		const trail = game.trails[ game.trails.length - 1 ];
		if ( trail && trail.ended === null ) {
			trail.points.push( run.flight.x, run.flight.y );
		}
	}
	readEvents();
	music.tick( step );
	game.throwing = Math.max( 0, game.throwing - step );
	if ( game.hintFor > 0 ) {
		game.hintFor -= step;
		if ( game.hintFor <= 0 ) {
			say( '' );
		}
	}
}

/** Now and then a petal lifts off a garden, so a rock in flower is never quite still. */
function driftPetals( step ) {
	if ( stillness.matches || Math.floor( game.clock * 2.5 ) === Math.floor( ( game.clock - step ) * 2.5 ) ) {
		return;
	}
	const grown = game.run.bodies.filter( ( body ) => body.blooms && body.bloomed );
	const body = grown[ Math.floor( game.clock * 2.5 ) % ( grown.length || 1 ) ];
	if ( body && game.clock - ( game.blooms.get( body.index ) ?? 0 ) > 1 ) {
		const side = ( Math.floor( game.clock * 7 ) % 5 ) - 2;
		effect( 'petal', body.x + side * ( body.r / 3 ), body.y - body.r - 4, { vx: 3 + side * 2, vy: -9, span: 1.6, role: FLOWERS[ body.flower % FLOWERS.length ].role } );
	}
}

/** The bot's turn: it shows its aim for a moment, then throws. */
function playBot( step ) {
	const { run } = game;
	game.botWait -= step;
	if ( game.mode === 'clear' || game.mode === 'failed' ) {
		if ( game.botWait <= 0 ) {
			go();
		}
		return;
	}
	if ( game.mode !== 'playing' || run.mode !== 'aim' ) {
		game.botWait = PROFILES[ game.profile ].think * 0.5;
		return;
	}
	if ( game.botWait <= 0.4 && ! sling.aim ) {
		sling.aim = game.bot( run );
	}
	if ( game.botWait <= 0 && sling.aim ) {
		const shot = sling.aim;
		sling.aim = null;
		launch( run, shot.angle, shot.power );
	}
}

/** The aim to draw: the player's, or on the very first level a slow demonstration of the drag. */
function aimOnShow() {
	const { run } = game;
	if ( game.mode !== 'playing' || run.mode !== 'aim' ) {
		return null;
	}
	let aim = sling.aim;
	let ghost = false;
	if ( ! aim && ! game.thrown && ! sling.isDown() && ! game.autoplay ) {
		// Pull back, hold, let go, again: what a thumb is meant to do.
		const bare = run.bodies.filter( ( body ) => body.blooms && ! body.bloomed );
		const beat = game.clock % 2.6;
		if ( bare.length && beat < 2 ) {
			const straight = straightAt( run, bare[ 0 ] );
			aim = { angle: straight.angle, power: Math.round( straight.power * Math.min( 1, beat / 1.1 ) ) };
			ghost = true;
		}
	}
	if ( ! aim ) {
		return null;
	}
	const key = `${ aim.angle }/${ aim.power }/${ run.home }/${ run.shots }/${ run.level.id }`;
	if ( preview.key !== key ) {
		preview.key = key;
		preview.path = previewPath( run, aim.angle, aim.power );
	}
	return { angle: aim.angle, power: aim.power, path: preview.path, ghost, full: aim.power >= POWERS };
}

/** Where the gardener is: on the rock, or part way through the hop to the next. */
function gardenerOnShow( aim ) {
	const { run } = game;
	const to = topOf( run.bodies[ run.home ] );
	let at = to;
	if ( game.hop && run.mode === 'settle' && run.last === 'bloom' ) {
		const share = Math.max( 0, Math.min( 1, 1 - run.settle / SETTLE.bloom ) );
		// Stepped, like a sprite: six places along an arc.
		const stepped = Math.round( share * 6 ) / 6;
		at = {
			x: game.hop.x + ( to.x - game.hop.x ) * stepped,
			y: game.hop.y + ( to.y - game.hop.y ) * stepped - Math.sin( stepped * Math.PI ) * 12,
		};
	} else if ( run.mode === 'flight' && run.last === 'bloom' && game.hop ) {
		game.hop = null;
	}
	const flip = aim && ! aim.ghost ? cosOf( aim.angle ) < 0 : game.flip;
	return { x: at.x, y: at.y, flip, throwing: game.throwing > 0 };
}

function render( time ) {
	const { ctx, width, height } = stage;
	if ( resized ) {
		resized = false;
		measure();
	}
	const onTitle = game.mode === 'title';
	const aim = onTitle ? null : aimOnShow();
	drawScene( ctx, {
		width,
		height,
		view,
		run: game.run,
		key: onTitle ? 0 : game.garden * LEVELS_PER_GARDEN + game.index + 1,
		time: game.clock,
		still: stillness.matches,
		bare: onTitle,
		blooms: game.blooms,
		trails: game.trails,
		effects: game.effects,
		aim,
		gardener: onTitle ? null : gardenerOnShow( aim ),
		seed: game.run.mode === 'flight' ? game.run.flight : null,
	} );
	if ( onTitle ) {
		drawTitleArt( ctx, stage.rect( elements[ 'title-art' ] ), time, stillness.matches );
	} else {
		showHud();
	}
}

const loop = createLoop( { update, render, step: STEP } );

/** Sets out the level the game is on, fresh. */
function loadLevel() {
	const custom = DEBUG && query.has( 'seed' ) ? generate( Number( query.get( 'seed' ) ), Math.max( 1, game.garden ), game.index ) : null;
	const level = custom ? { ...custom, id: `seed-${ custom.seed }`, garden: game.garden, index: game.index, made: false } : levelAt( game.garden, game.index );
	game.run = createRun( level, Math.min( MERCY, game.fails ) );
	game.mode = 'playing';
	game.blooms = new Map( [ [ game.run.home, -99 ] ] );
	game.trails = [];
	game.effects = [];
	game.hop = null;
	game.throwing = 0;
	game.botWait = 1;
	game.hud = { seeds: -1, level: '' };
	preview.key = '';
	sling.reset();
	elements.banner.hidden = true;
	measure();
	say( '' );
	if ( ! game.thrown ) {
		// Up until the first seed is thrown.
		say( 'Drag back anywhere. Let go to throw.', 999 );
	}
	// Focus left on a button would let the space bar press it mid-level.
	document.activeElement?.blur?.();
}

function start() {
	const asked = askedLevel();
	game.garden = asked ? asked.garden : saved.garden % GARDEN_COUNT;
	game.index = asked ? asked.index : 0;
	game.stars = [];
	game.fails = 0;
	game.said = new Set();
	// A chosen level or seed is help too: nothing is saved.
	game.assisted = game.autoplay || Boolean( asked ) || ( DEBUG && query.has( 'seed' ) );
	game.bot = createBot( PROFILES[ game.profile ], seeded( 1 + game.garden ) );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	loadLevel();
	sfx.confirm();
}

function showBest() {
	const tag = elements[ 'best-title' ];
	const stars = Object.values( saved.stars ).reduce( ( sum, value ) => sum + ( Number( value ) || 0 ), 0 );
	const garden = ( saved.garden % GARDEN_COUNT ) + 1;
	tag.textContent = stars ? `Garden ${ garden } of ${ GARDEN_COUNT }, ${ stars } stars` : '';
	tag.hidden = ! stars;
}

/** The last level of the garden is done. */
function finish() {
	const total = game.stars.reduce( ( sum, value ) => sum + ( value || 0 ), 0 );
	const most = LEVELS_PER_GARDEN * 3;
	const before = Number( saved.best[ game.garden ] ) || 0;
	if ( ! game.assisted ) {
		if ( total > before ) {
			saved.best[ game.garden ] = total;
			write( BEST_KEY, saved.best );
		}
		saved.garden = ( game.garden + 1 ) % GARDEN_COUNT;
		write( GARDEN_KEY, saved.garden );
	}
	game.mode = 'result';
	say( '' );
	elements[ 'result-title' ].textContent = total === most ? 'Full bloom' : ! game.assisted && before && total > before ? 'New best' : 'Garden grown';
	elements[ 'result-value' ].textContent = `${ total }/${ most }`;
	// A helped sitting saves nothing, so with no best on record it shows none.
	const best = game.assisted ? before : Math.max( before, total );
	elements[ 'result-best' ].textContent = best ? `${ best }/${ most }` : 'None';
	showBest();
	game.shownAt = performance.now();
	elements.result.showModal();
	sfx.win();
}

function pause() {
	if ( game.mode === 'playing' && ! elements.paused.open ) {
		game.mode = 'paused';
		// The aim is dropped, and a finger still down is forgotten until it lifts.
		sling.reset();
		elements.paused.showModal();
	}
}

/*
 * Controls. One thumb, anywhere on the playfield: drag back and let go. On a
 * keyboard the arrow keys turn the aim and set its power, and Space throws.
 */

function throwIt( shot ) {
	if ( shot && game.mode === 'playing' && ! game.autoplay ) {
		launch( game.run, shot.angle, shot.power );
	}
}

document.addEventListener( 'pointerdown', ( event ) => {
	// Nothing on or above the HUD starts a drag, and nor does the strip.
	if ( game.mode !== 'playing' || game.autoplay || event.target.closest( 'button, dialog, label, a, .cg-banner' ) || event.clientY < elements.hud.getBoundingClientRect().bottom ) {
		return;
	}
	sling.down( event.pointerId, event.clientX, event.clientY );
} );
document.addEventListener( 'pointermove', ( event ) => sling.move( event.pointerId, event.clientX, event.clientY ) );
document.addEventListener( 'pointerup', ( event ) => {
	// A drag let go while the last seed is still flying throws nothing: the aim was for another rock.
	const shot = sling.up( event.pointerId );
	if ( game.run.mode === 'aim' ) {
		throwIt( shot );
	}
} );
document.addEventListener( 'pointercancel', ( event ) => {
	if ( event.pointerId === sling.id ) {
		sling.reset();
	}
} );
// A long press must not bring up a menu over the garden.
elements.game.addEventListener( 'contextmenu', ( event ) => event.preventDefault() );

const NUDGES = { ArrowLeft: [ -2, 0 ], KeyA: [ -2, 0 ], ArrowRight: [ 2, 0 ], KeyD: [ 2, 0 ], ArrowUp: [ 0, 2 ], KeyW: [ 0, 2 ], ArrowDown: [ 0, -2 ], KeyS: [ 0, -2 ] };

document.addEventListener( 'keydown', ( event ) => {
	// A focused button keeps its own keys: Space on Pause pauses.
	const onButton = document.activeElement instanceof HTMLButtonElement && ( event.code === 'Space' || event.code === 'Enter' );
	if ( onButton || game.mode !== 'playing' ) {
		return;
	}
	if ( event.code === 'KeyP' || event.code === 'Escape' ) {
		event.preventDefault();
		pause();
		return;
	}
	const nudge = NUDGES[ event.code ];
	if ( ! nudge && event.code !== 'Space' && event.code !== 'Enter' ) {
		return;
	}
	event.preventDefault();
	if ( game.autoplay || sling.isDown() ) {
		return;
	}
	if ( nudge ) {
		// Held Shift turns faster.
		sling.nudge( nudge[ 0 ] * ( event.shiftKey ? 5 : 1 ), nudge[ 1 ] );
	} else if ( ! event.repeat && game.run.mode === 'aim' ) {
		const shot = sling.aim || sling.kept;
		sling.aim = null;
		throwIt( shot );
	}
} );

elements.play.addEventListener( 'click', start );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
elements.paused.addEventListener( 'close', () => {
	game.mode = 'playing';
	resized = true;
	document.activeElement?.blur?.();
	if ( game.restart ) {
		game.restart = false;
		loadLevel();
	}
	sfx.confirm();
} );
elements.restart.addEventListener( 'click', () => {
	game.restart = true;
	elements.paused.close();
} );
// A click on a dialog's padding takes focus off its button, and the keyboard
// with it. Hand it back.
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

// One tap anywhere moves on from the strip, once it has been up a moment.
document.addEventListener( 'click', ( event ) => {
	if ( ( game.mode !== 'clear' && game.mode !== 'failed' ) || event.target.closest( '#hud, dialog' ) ) {
		return;
	}
	if ( performance.now() - game.shownAt >= TAP_GUARD ) {
		go();
	}
} );

elements.result.addEventListener( 'close', () => {
	elements.title.hidden = true;
	start();
} );
// A result is only left by playing on, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements.result.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
	if ( performance.now() - game.shownAt < TAP_GUARD ) {
		event.preventDefault();
	}
} );
// One tap anywhere plays on: the title, the numbers, the padding and the garden behind all count.
elements.result.addEventListener( 'click', ( event ) => {
	if ( event.target.closest( 'button' ) ) {
		return;
	}
	if ( performance.now() - game.shownAt >= TAP_GUARD ) {
		elements.result.close();
	} else {
		elements.result.querySelector( 'button' ).focus();
	}
} );

document.addEventListener( 'visibilitychange', () => document.hidden && pause() );
window.addEventListener( 'blur', () => sling.reset() );

elements.sound.checked = ! isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	sfx.tap();
} );
elements.music.checked = music.isOn();
elements.music.addEventListener( 'change', () => {
	music.setOn( elements.music.checked );
	sfx.tap();
} );

showBest();

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it, ?level=9 or ?level=2-2 starts on a
 * level, ?seed=7 grows one from a number, ?autoplay=1 lets a bot play and
 * ?bot=sharp, average or sloppy picks which. A sitting the hook has helped
 * saves no stars and no best.
 */
const snapshot = () => {
	const { run } = game;
	const round = ( value ) => Math.round( value * 100 ) / 100;
	return {
		mode: game.mode,
		level: run.level.id,
		garden: game.garden,
		index: game.index,
		phase: run.mode,
		seeds: run.seeds,
		total: run.total,
		spares: run.spares,
		extra: run.extra,
		bare: run.bare,
		shots: run.shots,
		station: run.station,
		home: run.home,
		last: run.last,
		previewSteps: run.preview,
		bodies: run.bodies.map( ( body ) => ( { kind: body.kind, x: round( body.x ), y: round( body.y ), r: body.r, ring: body.ring, bloomed: body.bloomed, moon: Boolean( body.orbit ) } ) ),
		seed: run.mode === 'flight' ? { x: round( run.flight.x ), y: round( run.flight.y ), steps: run.flight.n } : null,
		aim: sling.aim ? { ...sling.aim } : null,
		dragging: sling.isDown(),
		stars: [ ...game.stars ],
		stats: { ...run.stats },
		trails: game.trails.length,
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		banner: ! elements.banner.hidden,
		view: { ...view, width: FIELD.width, height: FIELD.height, perCss: stage.width / ( elements.game.clientWidth || 1 ) },
		saved: { stars: { ...saved.stars }, best: [ ...saved.best ], bloomed: saved.bloomed, garden: saved.garden },
		assisted: game.assisted,
		autoplay: game.autoplay,
	};
};

window.__game = {
	debug: DEBUG,
	get state() {
		return snapshot();
	},
};

if ( DEBUG ) {
	const helped = ( change ) => ( ...values ) => {
		if ( game.mode !== 'playing' ) {
			return false;
		}
		game.assisted = true;
		return change( ...values ) ?? true;
	};
	Object.assign( window.__game, {
		/** Throws a seed: angle in half degrees from 0 (right), clockwise; power 0 to 50. */
		shoot: helped( ( angle, power ) => {
			sling.aim = null;
			return launch( game.run, angle, power );
		} ),
		/** Shows an aim without throwing, as a drag would. */
		aim: helped( ( angle, power ) => ( sling.aim = { angle, power } ) ),
		/** The dotted preview for a shot from here: [ x, y, x, y, ... ] in garden units. */
		preview: ( angle, power ) => previewPath( game.run, angle, power ),
		/** The solver's way through this level from the start. */
		solve: () => solve( createRun( game.run.level ) ),
		/** Jumps to a level: garden and place, both from 0. */
		setLevel( garden, index ) {
			game.assisted = true;
			game.garden = Math.max( 0, Math.min( GARDEN_COUNT - 1, garden ) );
			game.index = Math.max( 0, Math.min( LEVELS_PER_GARDEN - 1, index ) );
			game.fails = 0;
			elements.title.hidden = true;
			elements.hud.hidden = false;
			loadLevel();
		},
		/** Turns a bot on or off: 'sharp', 'average' or 'sloppy'. */
		setAutoplay( on, profile = game.profile ) {
			game.autoplay = Boolean( on );
			game.assisted ||= game.autoplay;
			if ( PROFILES[ profile ] ) {
				game.profile = profile;
			}
			game.bot = createBot( PROFILES[ game.profile ], seeded( 1 + game.garden ) );
			sling.reset();
		},
		/** Runs the game forward by this many seconds at once. */
		skip( seconds ) {
			const frozen = game.frozen;
			game.assisted = true;
			game.frozen = false;
			for ( let left = seconds; left > 0; left -= STEP ) {
				update( STEP );
			}
			game.frozen = frozen;
		},
		/** Stops everything where it is, with nothing drawn over it, or lets it go on. */
		freeze( on = true ) {
			game.assisted = true;
			game.frozen = Boolean( on );
		},
	} );
}

loop.start();
