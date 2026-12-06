/**
 * Comet Gardener: the shell around a level. This file owns the screens, the
 * sling, the HUD, the coaching line, the trails and the little effects; the
 * rules live in sim.js and the drawing in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, FIELD, POWERS, SETTLE, LEVELS_PER_GARDEN, cosOf, sinOf, seeded } from './rules.js';
import { createRun, launch, advance, takeMercy, placeMoons, previewPath, previewLook } from './sim.js';
import { levelAt, generate, GARDEN_COUNT } from './levels.js';
import { createSling, SLING } from './input.js';
import { createBot, straightAt, headedFor, PROFILES } from './bot.js';
import { solve, lookAhead, trickOnOffer, inAlley, isLost, maskOf } from './solver.js';
import { plantingFor, GARDENER_SIZE } from './sprites.js';
import { usePalette, drawScene, drawTitleArt } from './render.js';
import { sound, music } from './audio.js';

const STARS_KEY = 'mg-comet-gardener-stars';
const BLOOMED_KEY = 'mg-comet-gardener-bloomed';
// The level being played, so that a reload goes back to it.
const PLACE_KEY = 'mg-comet-gardener-place';
// Set once the player has been told why a star was missing.
const TOLD_KEY = 'mg-comet-gardener-told-stars';
// Set once the player has landed a trick: the lesson in tricks is over.
const TRICKED_KEY = 'mg-comet-gardener-tricked';

// How long a line of coaching stays up.
const HINT_TIME = 2.6;
// The strip and the result ignore taps for a moment, so the tap that was
// meant for the garden does not dismiss them.
const TAP_GUARD = 600;
// When a level is cleared, every flight is drawn again over this long.
const REPLAY_TIME = 1.8;
const ALL_STARS = GARDEN_COUNT * LEVELS_PER_GARDEN * 3;

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';

const elements = Object.fromEntries(
	[ 'game', 'hud', 'seeds', 'garden', 'level', 'pause', 'hint', 'trick', 'trick-name', 'trick-seed', 'banner', 'banner-title', 'banner-stars', 'banner-line', 'banner-go', 'banner-again', 'title', 'title-art', 'play', 'pick', 'best-title', 'paused', 'sound', 'music', 'restart', 'leave', 'levels', 'levels-title', 'levels-back', 'levels-on', 'levels-grid', 'levels-note', 'result', 'result-title', 'result-pips', 'result-value', 'result-best' ].map(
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
	bloomed: Number( read( BLOOMED_KEY, 0 ) ) || 0,
};
if ( typeof saved.stars !== 'object' || ! saved.stars || Array.isArray( saved.stars ) ) {
	saved.stars = {};
}

/*
 * Progress. A level is open once the one before it is cleared, and a garden
 * once the garden before it is finished.
 */
const starsAt = ( garden, index ) => Math.max( 0, Math.min( 3, Number( saved.stars[ `${ garden + 1 }-${ index + 1 }` ] ) || 0 ) );
const places = Array.from( { length: LEVELS_PER_GARDEN }, ( unused, index ) => index );
const gardenStars = ( garden ) => places.reduce( ( sum, index ) => sum + starsAt( garden, index ), 0 );
const allStars = () => Array.from( { length: GARDEN_COUNT }, ( unused, garden ) => gardenStars( garden ) ).reduce( ( sum, stars ) => sum + stars, 0 );
const gardenDone = ( garden ) => places.every( ( index ) => starsAt( garden, index ) > 0 );
const gardenOpen = ( garden ) => garden === 0 || gardenDone( garden - 1 );
const levelOpen = ( garden, index ) => gardenOpen( garden ) && ( index === 0 || starsAt( garden, index - 1 ) > 0 );

/** Where Play goes: the first level not yet cleared, or with everything cleared, the one with the fewest stars. */
function nextUp() {
	let least = { garden: 0, index: 0, stars: 4 };
	for ( let garden = 0; garden < GARDEN_COUNT; garden++ ) {
		for ( const index of places ) {
			const stars = starsAt( garden, index );
			if ( ! stars && levelOpen( garden, index ) ) {
				return { garden, index };
			}
			if ( stars < least.stars ) {
				least = { garden, index, stars };
			}
		}
	}
	return { garden: least.garden, index: least.index };
}

/** The level a reload left off on, if it was saved and is still open. */
function leftOff() {
	const place = read( PLACE_KEY, null );
	const garden = Number( place?.garden );
	const index = Number( place?.index );
	const fine = Number.isInteger( garden ) && Number.isInteger( index ) && garden >= 0 && garden < GARDEN_COUNT && index >= 0 && index < LEVELS_PER_GARDEN;
	return fine && levelOpen( garden, index ) ? { garden, index } : null;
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
	// Times this level has been started over or has run out of seeds.
	fails: 0,
	// The gardener stands in an alley with seeds still in hand, and the strip says so.
	stuck: false,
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
	// Every flight of the level, kept so the finished garden shows how it was grown.
	trails: [],
	effects: [],
	// The hop to a new rock: where it began.
	hop: null,
	throwing: 0,
	flip: false,
	// Has the player thrown a seed yet? Until then the first level shows how.
	thrown: saved.bloomed > 0,
	// Has the player ever landed a trick? Until then the game shows one where one is to be had.
	tricked: Boolean( read( TRICKED_KEY, false ) ),
	// The trick on show from where the gardener stands: { target, angle, power }, or null.
	offer: null,
	said: new Set(),
	hintFor: 0,
	// Seconds left of the trick's name over the rock.
	trickFor: 0,
	// When the level was cleared, by the clock: the replay of its flights runs from here.
	clearedAt: 0,
	shownAt: 0,
	restart: false,
	leave: false,
	hud: { seeds: -1, level: '', garden: -1 },
};

// Set once the debug hook has handed out stars: from then on nothing is saved at all.
let granted = false;

const sling = createSling();
// The dotted path for the aim on show, kept until the aim or the standpoint changes.
const preview = { key: '', look: null, target: -1 };

// Where the garden sits on the canvas, and art pixels per CSS pixel.
const view = { x: 0, y: 0 };
let perCss = 0.5;
// Where the line of coaching sits, in CSS pixels down the playfield: just under the HUD.
let hintTop = 0;

/** Places the garden straight under the HUD, so the room left over is all below it, where the thumb and the strip go. */
function measure() {
	const hud = stage.rect( elements.hud );
	perCss = stage.width / ( elements.game.clientWidth || 1 );
	// The HUD has no box while the title is up; it is about this tall.
	const top = hud.height ? hud.y + hud.height + 2 : Math.round( 68 * perCss );
	const room = stage.height - top - 1;
	view.x = Math.floor( ( stage.width - FIELD.width ) / 2 );
	// A screen too short for the garden keeps its bottom edge in view.
	view.y = room >= FIELD.height ? top : stage.height - FIELD.height - 1;
	const box = elements.game.getBoundingClientRect();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	hintTop = Math.round( box.top - frame.top + ( Math.max( top, view.y ) + 3 ) / perCss );
	elements.banner.style.setProperty( '--cg-line-top', `${ hintTop }px` );
	// Full power is a drag of about a third of the screen, so a small phone can reach it.
	sling.full = Math.max( 70, Math.min( SLING.full, frame.width * 0.36 ) );
	placeStrip();
}

/**
 * Puts the strip where it does not cover the gardener, and the line of
 * coaching where the strip does not cover it. A level that is over keeps its
 * strip at the bottom. While there is a throw still to come, the one-line
 * strip sits under the HUD and the bigger one at the bottom, unless the
 * gardener or the rock stood on is there: then it takes the other end.
 */
function placeStrip() {
	const { banner, hint } = elements;
	hint.style.top = `${ hintTop }px`;
	if ( banner.hidden ) {
		return;
	}
	const line = banner.classList.contains( 'cg-banner--line' );
	const first = line ? 'top' : 'bottom';
	banner.dataset.at = first;
	if ( game.mode === 'clear' ) {
		return;
	}
	const box = elements.game.getBoundingClientRect();
	const rock = game.run.bodies[ game.run.home ];
	const down = ( y ) => box.top + ( view.y + y ) / perCss;
	// From the top of the gardener's hat to the foot of the rock, with a little air.
	const top = down( rock.y - rock.r - GARDENER_SIZE.height - 2 );
	const foot = down( rock.y + rock.r + 2 );
	// The line also takes a tap from a little outside itself: that counts as covered.
	const reach = line ? 8 : 0;
	const covers = () => {
		const strip = banner.getBoundingClientRect();
		return strip.top - reach < foot && strip.bottom + reach > top;
	};
	if ( covers() ) {
		banner.dataset.at = first === 'top' ? 'bottom' : 'top';
		if ( covers() ) {
			banner.dataset.at = first;
		}
	}
	if ( banner.dataset.at === 'top' ) {
		// The coaching moves down to sit under the strip, so that both can be read.
		const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
		hint.style.top = `${ Math.round( banner.getBoundingClientRect().bottom - frame.top + 8 ) }px`;
	}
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

/** Three stars, earned or not, as elements. */
function makeStars( earned, small = false ) {
	const row = document.createElement( 'span' );
	row.className = small ? 'cg-stars cg-stars--small' : 'cg-stars';
	for ( let star = 0; star < 3; star++ ) {
		const cell = document.createElement( 'span' );
		cell.className = star < earned ? 'cg-star' : 'cg-star is-off';
		const icon = document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );
		icon.setAttribute( 'class', 'mg-icon' );
		icon.setAttribute( 'aria-hidden', 'true' );
		const use = document.createElementNS( 'http://www.w3.org/2000/svg', 'use' );
		use.setAttribute( 'href', '../../design-system/icons.svg#star' );
		icon.append( use );
		cell.append( icon );
		row.append( cell );
	}
	return row;
}

/** Where the gardener's feet go on a body: the top of it. */
const topOf = ( body ) => ( { x: body.x, y: body.y - body.r } );
const roleOf = ( body ) => plantingFor( game.garden, body.flower ).role;

const TRICKS = { orbit: 'Full orbit', ricochet: 'Ricochet', double: 'Double swing', swing: 'Swing by' };
const SIGHS = { out: 'Drifted off.', wilt: 'That one is a garden already.', swallowed: 'Gulp. Mind the pebble.', tired: 'Ran out of puff.' };

/** A trick's name in big letters over the rock, and the seed count popping as the seed comes back. */
function showTrick( name, refund, x, y ) {
	const box = elements.game.getBoundingClientRect();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	const left = box.left - frame.left + ( view.x + x ) / perCss;
	const top = box.top - frame.top + ( view.y + y - 20 ) / perCss;
	elements[ 'trick-name' ].textContent = name;
	elements[ 'trick-seed' ].hidden = ! refund;
	elements.trick.style.left = `${ Math.round( Math.max( 76, Math.min( frame.width - 76, left ) ) ) }px`;
	elements.trick.style.top = `${ Math.round( Math.max( elements.hud.getBoundingClientRect().bottom - frame.top + 60, top ) ) }px`;
	elements.trick.hidden = true;
	// Reading the box restarts the pop.
	void elements.trick.offsetWidth;
	elements.trick.hidden = false;
	game.trickFor = 1.8;
	if ( refund ) {
		elements.seeds.classList.remove( 'is-back' );
		void elements.seeds.offsetWidth;
		elements.seeds.classList.add( 'is-back' );
	}
}

const HANDLERS = {
	launch( run, event ) {
		for ( const trail of game.trails ) {
			// The last flight's line has been read: from here it cools to a dim one, and stays.
			trail.kept = false;
		}
		if ( game.trails.length >= 40 ) {
			game.trails.shift();
		}
		game.trails.push( { points: [ event.x, event.y ], ended: null, kept: true, trick: false } );
		game.throwing = 0.22;
		game.thrown = true;
		if ( game.offer ) {
			game.offer = null;
			say( '' );
		}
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
		const role = roleOf( body );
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
			// The moment to show off: the name over the rock, sparks, a second note, and a thick trail.
			burst( 'spark', event.x, event.y, 12, 60, { role: 'volt' } );
			burst( 'spark', body.x, body.y - body.r, 8, 34, { role: 'paper', span: 0.8 } );
			game.trails[ game.trails.length - 1 ].trick = true;
			if ( ! game.tricked && ! game.autoplay ) {
				game.tricked = true;
				if ( ! game.assisted ) {
					write( TRICKED_KEY, true );
				}
			}
			sound.trick();
			showTrick( TRICKS[ event.tricks[ 0 ] ], event.refund, body.x, body.y - body.r );
			say( '' );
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
		planScout();
		showStuck( stranded( run ) );
		placeStrip();
		if ( run.seeds === 1 && run.bare >= 1 && ! run.extra && ! game.stuck ) {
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

/*
 * Looking one rock ahead. For each bare rock, which others could be reached
 * steadily from it once it has bloomed: worked out a rock at a time while the
 * player aims, so that the answer is ready when the aim points at one. And
 * whether landing there would leave the gardener in an alley, which the
 * solver worked out long before and proved.js keeps.
 */
const scout = { queue: [], known: new Map(), lesson: false };
const scoutKey = ( run, target ) => `${ run.level.id }/${ target }/${ run.station }/${ maskOf( run ) }`;

function planScout() {
	scout.queue = game.autoplay ? [] : game.run.bodies.filter( ( body ) => body.blooms && ! body.bloomed ).map( ( body ) => body.index );
	// Until the player has landed a trick, the first job is to see whether one is to be had from here.
	scout.lesson = ! game.autoplay && ! game.tricked && game.thrown && game.run.bare > 0;
	game.offer = null;
}

/**
 * The lesson in tricks. The coaching used to promise one on a level where
 * no steady throw is a trick. Now the game waits for a place where one is,
 * and shows it: the thumb and the dotted aim of a throw that swings a seed
 * round on its way, as on the very first level. At most three times a sitting.
 */
function offerTrick() {
	const { run } = game;
	const shown = [ ...game.said ].filter( ( item ) => item.startsWith( 'trick/' ) ).length;
	if ( shown >= 3 || game.stuck ) {
		return;
	}
	const offer = trickOnOffer( run );
	if ( ! offer ) {
		return;
	}
	game.offer = offer;
	game.said.add( `trick/${ shown }` );
	say( 'Throw like this for a trick. A trick gives the seed back.', 999 );
}

function workScout() {
	const { run } = game;
	if ( run.mode !== 'aim' ) {
		return;
	}
	if ( scout.lesson ) {
		scout.lesson = false;
		offerTrick();
		return;
	}
	if ( ! scout.queue.length ) {
		return;
	}
	const target = scout.queue.shift();
	const key = scoutKey( run, target );
	if ( scout.known.has( key ) ) {
		return;
	}
	scout.known.set( key, lookAhead( run, target ) );
}

function showHud() {
	const { run, hud } = game;
	if ( run.seeds !== hud.seeds ) {
		hud.seeds = run.seeds;
		elements.seeds.textContent = run.seeds;
		elements.seeds.classList.toggle( 'is-last', run.seeds <= 1 );
	}
	const level = `${ game.index + 1 }/${ LEVELS_PER_GARDEN }`;
	if ( level !== hud.level ) {
		hud.level = level;
		elements.level.textContent = level;
	}
	if ( game.garden !== hud.garden ) {
		hud.garden = game.garden;
		elements.garden.textContent = `Garden ${ game.garden + 1 }`;
	}
}

/**
 * Does the gardener stand in an alley: a place with no slack to finish the
 * level from? The solver worked that out for every place a player can get
 * to, and proved.js keeps the list.
 */
const stranded = ( run ) => run.bare > 0 && inAlley( run );

/** What to call it: no shot at all leads on, or only a narrow one does. */
const alleyName = ( run ) => ( isLost( run ) ? 'No way on' : 'No easy way on' );

/**
 * While there are still seeds to throw: one line under the HUD to say the
 * gardener is in an alley, with one button to start the level over. It does
 * not stop play: a narrow throw may yet find the way a steady one cannot.
 */
function showStuck( stuck ) {
	if ( stuck === game.stuck || game.mode !== 'playing' ) {
		return;
	}
	game.stuck = stuck;
	elements.banner.hidden = ! stuck;
	elements.banner.classList.toggle( 'cg-banner--line', stuck );
	if ( ! stuck ) {
		return;
	}
	elements.banner.classList.remove( 'cg-banner--out' );
	elements[ 'banner-title' ].textContent = alleyName( game.run );
	elements[ 'banner-title' ].style.gridColumn = '';
	elements[ 'banner-stars' ].hidden = true;
	elements[ 'banner-line' ].hidden = true;
	// Starting over is offered, not urged: a narrow throw may do, so the button is the quiet one.
	elements[ 'banner-go' ].textContent = 'Start over';
	elements[ 'banner-go' ].classList.add( 'mg-btn--quiet' );
	elements[ 'banner-again' ].hidden = true;
}

/** The level again from its first seed. */
function startOver() {
	game.fails++;
	sfx.tap();
	loadLevel();
}

/** The strip at the bottom: a level cleared, with its stars, or the seeds run out. */
function showBanner( cleared, stars = 0 ) {
	game.mode = cleared ? 'clear' : 'failed';
	game.stuck = false;
	elements.banner.classList.remove( 'cg-banner--line' );
	elements.banner.classList.toggle( 'cg-banner--out', ! cleared );
	elements[ 'banner-go' ].classList.remove( 'mg-btn--quiet' );
	elements[ 'banner-line' ].hidden = false;
	const last = game.index === LEVELS_PER_GARDEN - 1;
	elements[ 'banner-title' ].textContent = cleared ? ( stars === 3 ? 'Full bloom' : 'Level clear' ) : 'Out of seeds';
	elements[ 'banner-stars' ].hidden = ! cleared;
	elements[ 'banner-stars' ].setAttribute( 'aria-label', `${ stars } of 3 stars` );
	[ ...elements[ 'banner-stars' ].children ].forEach( ( star, index ) => star.classList.toggle( 'is-off', index >= stars ) );
	const number = document.createElement( 'span' );
	number.className = 'mg-num';
	number.textContent = cleared ? game.run.seeds : game.run.bare;
	elements[ 'banner-line' ].replaceChildren( ...( cleared ? [ 'Seeds left ', number ] : [ number, ' still bare' ] ) );
	elements[ 'banner-go' ].textContent = cleared ? ( last ? 'Finish' : 'Next' ) : 'One more seed';
	// Short of three stars, the level can be had again there and then; out of seeds, it can be started over.
	elements[ 'banner-again' ].textContent = cleared ? 'Again' : 'Start over';
	elements[ 'banner-again' ].hidden = cleared && stars >= 3;
	elements.banner.hidden = false;
	game.shownAt = performance.now();
	say( '' );
	placeStrip();
	sling.reset();
	if ( ! game.autoplay ) {
		elements[ 'banner-go' ].focus( { preventScroll: true } );
	}
	game.botWait = 2.2;
}

function levelDone( stars ) {
	game.stars[ game.index ] = Math.max( stars, game.stars[ game.index ] || 0 );
	const { id } = game.run.level;
	if ( ! game.assisted && stars > ( Number( saved.stars[ id ] ) || 0 ) ) {
		// Saved as it happens, so closing the tab keeps it.
		saved.stars[ id ] = stars;
		write( STARS_KEY, saved.stars );
	}
	if ( ! game.assisted ) {
		// The level is done, so a reload goes on to the next one. After the last of a garden, Play decides.
		write( PLACE_KEY, game.index < LEVELS_PER_GARDEN - 1 ? { garden: game.garden, index: game.index + 1 } : null );
	}
	game.clearedAt = game.clock;
	if ( ! stillness.matches ) {
		// The whole garden glitters.
		for ( const body of game.run.bodies ) {
			if ( body.blooms ) {
				burst( 'spark', body.x, body.y - body.r - 4, 6, 30, { role: 'volt', span: 0.9 } );
			}
		}
	}
	showBanner( true, stars );
	if ( stars < 3 && ! read( TOLD_KEY, false ) ) {
		// Said once ever, the first time a seed was lost on a cleared level.
		say( 'Lose no seed for 3 stars.', 6 );
		if ( ! game.assisted ) {
			write( TOLD_KEY, true );
		}
	}
}

/** The strip's button, or a tap anywhere: on to the next level, or the same one again. */
function go( again = false ) {
	if ( game.mode !== 'clear' && game.mode !== 'failed' ) {
		return;
	}
	elements.banner.hidden = true;
	if ( game.mode === 'failed' ) {
		if ( again ) {
			startOver();
			return;
		}
		// One seed more, from where the gardener stands. The level now earns one star.
		game.fails++;
		sfx.tap();
		takeMercy( game.run );
		game.mode = 'playing';
		// Focus left on the strip's button would swallow the space bar that throws the seed.
		document.activeElement?.blur?.();
		say( 'One more seed. One star now.', 2.4 );
		return;
	}
	game.fails = 0;
	if ( again ) {
		sfx.tap();
		loadLevel();
		return;
	}
	if ( game.index === LEVELS_PER_GARDEN - 1 ) {
		finish();
		return;
	}
	game.index++;
	sfx.confirm();
	loadLevel();
}

function update( step ) {
	if ( game.mode === 'paused' || game.frozen ) {
		return;
	}
	game.clock += step;
	moveEffects( step );
	if ( game.trickFor > 0 ) {
		game.trickFor -= step;
		if ( game.trickFor <= 0 ) {
			elements.trick.hidden = true;
		}
	}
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
	workScout();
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
		effect( 'petal', body.x + side * ( body.r / 3 ), body.y - body.r - 4, { vx: 3 + side * 2, vy: -9, span: 1.6, role: roleOf( body ) } );
	}
}

/** The bot's turn: it shows its aim for a moment, then throws. */
function playBot( step ) {
	const { run } = game;
	game.botWait -= step;
	if ( game.mode === 'clear' || game.mode === 'failed' ) {
		if ( game.botWait <= 0 ) {
			// Out of seeds in an alley it starts over, as the players in the check do.
			go( game.mode === 'failed' && stranded( run ) );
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

/**
 * The first level, before the first throw, and later the lesson in tricks:
 * a thumb goes down in the room under the garden, slides back and lifts, and
 * the sling answers. Under
 * reduced motion it is one still picture of the thumb held back.
 *
 * @return {{aim: Object|null, demo: Object}|null}
 */
function demoOnShow() {
	const { run } = game;
	if ( ( game.thrown && ! game.offer ) || sling.aim || sling.isDown() || game.autoplay ) {
		return null;
	}
	const bare = run.bodies.filter( ( body ) => body.blooms && ! body.bloomed );
	if ( ! bare.length ) {
		return null;
	}
	const beat = stillness.matches ? 1.8 : game.clock % 3.2;
	if ( beat >= 2.6 ) {
		return null;
	}
	// The first throw of all is a straight one; the lesson in tricks shows the trick on offer.
	const straight = game.offer || straightAt( run, bare[ 0 ] );
	const share = beat < 0.35 ? 0 : Math.min( 1, ( beat - 0.35 ) / 1.15 );
	const power = Math.round( straight.power * share );
	// As far as a real thumb would have to slide for this power, in art pixels.
	const slide = share ? ( SLING.dead + ( power / POWERS ) * ( sling.full - SLING.dead ) ) * perCss : 0;
	const below = stage.height - ( view.y + FIELD.height );
	const reach = ( SLING.dead + ( straight.power / POWERS ) * ( sling.full - SLING.dead ) ) * perCss + 12;
	const spot = below >= reach + 14 ? { x: view.x + FIELD.width / 2, y: view.y + FIELD.height + 14 } : { x: view.x + FIELD.width - 46, y: view.y + FIELD.height - reach - 6 };
	const pullX = -cosOf( straight.angle ) * slide;
	const pullY = -sinOf( straight.angle ) * slide;
	// Kept on the screen whichever way the pull goes.
	const x = Math.max( 12 - Math.min( 0, pullX ), Math.min( stage.width - 12 - Math.max( 0, pullX ), spot.x ) );
	return {
		aim: share > 0.08 ? { angle: straight.angle, power } : null,
		demo: { x, y: spot.y, pullX, pullY, down: beat < 2.15 },
	};
}

/** The aim to draw: the player's, or on the very first level the demonstration's. */
function aimOnShow( demo ) {
	const { run } = game;
	if ( game.mode !== 'playing' || run.mode !== 'aim' ) {
		return null;
	}
	const aim = sling.aim || ( demo && demo.aim );
	if ( ! aim ) {
		return null;
	}
	const key = `${ aim.angle }/${ aim.power }/${ run.home }/${ run.shots }/${ run.level.id }`;
	if ( preview.key !== key ) {
		preview.key = key;
		preview.look = previewLook( run, aim.angle, aim.power );
		preview.target = headedFor( run, preview.look );
	}
	return { angle: aim.angle, power: aim.power, path: preview.look.path, real: Boolean( sling.aim ), full: aim.power >= POWERS, target: preview.target };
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
	const flip = aim ? cosOf( aim.angle ) < 0 : game.flip;
	return { x: at.x, y: at.y, flip, throwing: game.throwing > 0 };
}

function render( time ) {
	const { ctx, width, height } = stage;
	if ( resized ) {
		resized = false;
		measure();
	}
	const onTitle = game.mode === 'title';
	const demo = onTitle || game.mode !== 'playing' || game.run.mode !== 'aim' ? null : demoOnShow();
	const aim = onTitle ? null : aimOnShow( demo );
	// The rocks in reach of the one a real aim is headed for, once they have been worked out.
	const links = aim && aim.real && aim.target >= 0 ? scout.known.get( scoutKey( game.run, aim.target ) ) || null : null;
	drawScene( ctx, {
		width,
		height,
		view,
		run: game.run,
		key: onTitle ? 0 : game.garden * LEVELS_PER_GARDEN + game.index + 1,
		garden: game.garden,
		time: game.clock,
		still: stillness.matches,
		bare: onTitle,
		blooms: game.blooms,
		trails: game.trails,
		// Once a level is cleared, its flights are drawn again from the first.
		replay: game.mode === 'clear' ? ( stillness.matches ? 1 : Math.min( 1, ( game.clock - game.clearedAt ) / REPLAY_TIME ) ) : null,
		effects: game.effects,
		aim,
		links,
		demo: demo ? demo.demo : null,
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
	game.run = createRun( level );
	game.mode = 'playing';
	game.stuck = false;
	if ( ! game.assisted ) {
		write( PLACE_KEY, { garden: game.garden, index: game.index } );
	}
	game.blooms = new Map( [ [ game.run.home, -99 ] ] );
	game.trails = [];
	game.effects = [];
	game.hop = null;
	game.throwing = 0;
	game.botWait = 1;
	game.trickFor = 0;
	game.hud = { seeds: -1, level: '', garden: -1 };
	preview.key = '';
	sling.reset();
	scout.known.clear();
	planScout();
	elements.banner.hidden = true;
	elements.trick.hidden = true;
	measure();
	say( '' );
	if ( ! game.thrown ) {
		// Up until the first seed is thrown.
		say( 'Drag back anywhere. Let go to throw.', 999 );
	}
	// Focus left on a button would let the space bar press it mid-level.
	document.activeElement?.blur?.();
}

/** Starts a sitting at a level, or where Play would go. */
function start( at = null ) {
	const asked = askedLevel();
	// A level picked, or asked for, or the one a reload left off on, or the next not yet cleared.
	const from = at || asked || leftOff() || nextUp();
	game.garden = from.garden;
	game.index = from.index;
	game.stars = [];
	game.fails = 0;
	game.said = new Set();
	// A level or seed chosen through the debug address is help: nothing is saved.
	game.assisted = game.autoplay || granted || ( ! at && Boolean( asked ) ) || ( DEBUG && query.has( 'seed' ) );
	game.bot = createBot( PROFILES[ game.profile ], seeded( 1 + game.garden ) );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	loadLevel();
	sfx.confirm();
}

function showBest() {
	const stars = allStars();
	elements[ 'best-title' ].textContent = `${ stars } of ${ ALL_STARS } stars`;
	elements[ 'best-title' ].hidden = ! stars;
	elements.pick.hidden = ! stars;
}

/** Back to the title, as when the player leaves a level for the picker. */
function toTitle() {
	game.mode = 'title';
	elements.title.hidden = false;
	elements.hud.hidden = true;
	elements.banner.hidden = true;
	elements.trick.hidden = true;
	say( '' );
	sling.reset();
	showBest();
}

/** The last level of the garden is done. */
function finish() {
	// What this garden holds now: the best of each level, or for a helped sitting, what it just earned.
	const each = places.map( ( index ) => ( game.assisted ? Math.max( starsAt( game.garden, index ), game.stars[ index ] || 0 ) : starsAt( game.garden, index ) ) );
	const total = each.reduce( ( sum, stars ) => sum + stars, 0 );
	const most = LEVELS_PER_GARDEN * 3;
	game.mode = 'result';
	if ( ! game.assisted ) {
		// The garden is done: Play goes on to whatever is next, not back to its last level.
		write( PLACE_KEY, null );
	}
	say( '' );
	elements[ 'result-title' ].textContent = total === most ? `Garden ${ game.garden + 1 } in full bloom` : `Garden ${ game.garden + 1 } of ${ GARDEN_COUNT } grown`;
	elements[ 'result-pips' ].replaceChildren( ...each.map( ( stars ) => makeStars( stars, true ) ) );
	elements[ 'result-pips' ].setAttribute( 'aria-label', `Stars for each level: ${ each.join( ', ' ) }` );
	elements[ 'result-value' ].textContent = `${ total }/${ most }`;
	elements[ 'result-best' ].textContent = `${ allStars() - gardenStars( game.garden ) + total }/${ ALL_STARS }`;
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
 * The level picker: one garden at a time, eight levels with their stars.
 */
const picker = { garden: 0 };

function showPicker() {
	const { garden } = picker;
	const open = gardenOpen( garden );
	elements[ 'levels-title' ].textContent = `Garden ${ garden + 1 }`;
	elements[ 'levels-back' ].disabled = garden === 0;
	elements[ 'levels-on' ].disabled = garden === GARDEN_COUNT - 1;
	elements[ 'levels-note' ].textContent = open ? '' : 'Finish the garden before this one first.';
	elements[ 'levels-grid' ].replaceChildren(
		...places.map( ( index ) => {
			const button = document.createElement( 'button' );
			button.type = 'button';
			button.className = 'mg-btn mg-btn--quiet cg-level';
			button.disabled = ! levelOpen( garden, index );
			button.dataset.index = index;
			const stars = starsAt( garden, index );
			button.setAttribute( 'aria-label', `Level ${ index + 1 }, ${ button.disabled ? 'locked' : `${ stars } of 3 stars` }` );
			button.append( String( index + 1 ), makeStars( stars, true ) );
			return button;
		} )
	);
}

/** Opens the picker: on the garden being played, or from the title, the one Play would go to. */
function openPicker( garden = nextUp().garden ) {
	picker.garden = garden;
	showPicker();
	elements.levels.showModal();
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
	sling.down( event.pointerId, event.clientX, event.clientY, { width: window.innerWidth, height: window.innerHeight } );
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
	// R starts the level over, while the strip that offers it is up.
	if ( ! nudge && event.code !== 'Space' && event.code !== 'Enter' && ! ( event.code === 'KeyR' && game.stuck ) ) {
		return;
	}
	event.preventDefault();
	if ( game.autoplay || sling.isDown() ) {
		return;
	}
	if ( event.code === 'KeyR' ) {
		startOver();
		return;
	}
	if ( nudge ) {
		// Held Shift turns faster.
		sling.nudge( nudge[ 0 ] * ( event.shiftKey ? 5 : 1 ), nudge[ 1 ] );
		// The first key says what the rest do.
		teach( 'keys', 'Arrows aim. Space throws.', 1, 4 );
	} else if ( ! event.repeat && game.run.mode === 'aim' ) {
		if ( ! sling.aim ) {
			// With no aim on show, the first press shows where the seed would go. The next throws it.
			sling.nudge( 0, 0 );
			teach( 'keys', 'Arrows aim. Space throws.', 1, 4 );
			return;
		}
		const shot = sling.aim;
		sling.aim = null;
		throwIt( shot );
	}
} );

elements.play.addEventListener( 'click', () => start() );
elements.pick.addEventListener( 'click', () => {
	sfx.tap();
	openPicker();
} );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
elements.paused.addEventListener( 'close', () => {
	game.mode = 'playing';
	resized = true;
	document.activeElement?.blur?.();
	if ( game.leave ) {
		game.leave = false;
		toTitle();
		openPicker( game.garden );
		return;
	}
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
elements.leave.addEventListener( 'click', () => {
	game.leave = true;
	elements.paused.close();
} );
// A click on a dialog's padding takes focus off its button, and the keyboard
// with it. Hand it back.
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

// Closed without a level chosen, the picker hands focus to Play: the title is what is left on screen.
elements.levels.addEventListener( 'close', () => {
	// A moment later, once the browser has finished handing focus back itself.
	setTimeout( () => {
		if ( game.mode === 'title' && ! elements.levels.open ) {
			elements.play.focus( { preventScroll: true } );
		}
	}, 0 );
} );
elements[ 'levels-back' ].addEventListener( 'click', () => {
	picker.garden = Math.max( 0, picker.garden - 1 );
	sfx.tap();
	showPicker();
} );
elements[ 'levels-on' ].addEventListener( 'click', () => {
	picker.garden = Math.min( GARDEN_COUNT - 1, picker.garden + 1 );
	sfx.tap();
	showPicker();
} );
elements[ 'levels-grid' ].addEventListener( 'click', ( event ) => {
	const button = event.target.closest( '.cg-level' );
	if ( button && ! button.disabled ) {
		elements.levels.close();
		start( { garden: picker.garden, index: Number( button.dataset.index ) } );
	}
} );

// One tap anywhere moves on from the strip, once it has been up a moment.
document.addEventListener( 'click', ( event ) => {
	if ( game.mode === 'playing' && game.stuck && event.target.closest( '#banner' ) ) {
		// The line that says the gardener is in an alley: a tap on it starts the level over.
		startOver();
		return;
	}
	if ( ( game.mode !== 'clear' && game.mode !== 'failed' ) || event.target.closest( '#hud, dialog' ) ) {
		return;
	}
	if ( performance.now() - game.shownAt >= TAP_GUARD ) {
		go( Boolean( event.target.closest( '#banner-again' ) ) );
	}
} );

elements.result.addEventListener( 'close', () => start() );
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
		target: preview.target,
		links: scout.known.get( scoutKey( run, preview.target ) ) || null,
		trick: elements.trick.hidden ? '' : elements[ 'trick-name' ].textContent,
		picker: elements.levels.open ? picker.garden : null,
		stats: { ...run.stats },
		trails: game.trails.length,
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		banner: ! elements.banner.hidden,
		bannerTitle: elements.banner.hidden ? '' : elements[ 'banner-title' ].textContent,
		stuck: game.stuck,
		offer: game.offer ? { ...game.offer } : null,
		view: { ...view, width: FIELD.width, height: FIELD.height, perCss: stage.width / ( elements.game.clientWidth || 1 ) },
		saved: { stars: { ...saved.stars }, bloomed: saved.bloomed, all: allStars() },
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
		/** Gives every level up to a place this many stars, in memory only, to try the picker and the result. Nothing is written. */
		grant( garden, index, stars = 2 ) {
			game.assisted = true;
			granted = true;
			for ( let flat = 0; flat <= garden * LEVELS_PER_GARDEN + index; flat++ ) {
				saved.stars[ `${ Math.floor( flat / LEVELS_PER_GARDEN ) + 1 }-${ ( flat % LEVELS_PER_GARDEN ) + 1 }` ] = stars;
			}
			showBest();
		},
		/** Sets the gardener down on a rock with these bodies in bloom (a bit each) and the moonlets at a station, as if just landed. */
		stand: helped( ( home, mask, station = 0 ) => {
			const { run } = game;
			for ( const body of run.bodies ) {
				body.bloomed = Boolean( mask & ( 1 << body.index ) );
				if ( body.bloomed && ! game.blooms.has( body.index ) ) {
					game.blooms.set( body.index, -99 );
				}
			}
			run.home = home;
			run.station = station;
			run.bare = run.bodies.filter( ( body ) => body.blooms && ! body.bloomed ).length;
			run.mode = 'aim';
			placeMoons( run, station, 0 );
			HANDLERS.ready( run );
		} ),
		/** Puts up a line of coaching, as the game would. */
		coach: helped( ( text ) => say( text, 5 ) ),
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
