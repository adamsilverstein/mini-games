/**
 * Stack Cat: the shell around the run. This file owns the screens, the one
 * control, the camera, the slow motion and the small celebrations; the rules
 * live in sim.js and the drawing in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { FIELD, CATS, RULES, heightOf } from './rules.js';
import { createRun, advance, drop, height, sway, swingX, seeded, forceCat, buildTower, startDisturbance, topple } from './sim.js';
import { createBot } from './bot.js';
import { drawScene } from './render.js';
import { clearCats } from './cats.js';
import { sound, purr, music } from './audio.js';

const BEST_KEY = 'mg-stack-cat-best';

// Art pixels of floor shown under the cushion when the camera is at the bottom.
const FLOOR_ROOM = 14;
// The cat on the yarn hangs this far below the HUD once the camera is following.
const HANG_BELOW = 48;
// The shelf for the waiting cat: this far below the HUD, this far in from the left.
const PERCH_BELOW = 28;
const PERCH_IN = 21;
// At the end the floor is this share of the stage up from the bottom, clear of the result.
const END_FLOOR = 0.45;
// How fast the camera may move, in art pixels a second.
const CAMERA_PACE = 140;
// The collapse: this slow for this long, then half speed, then full.
const SLOW = 0.3;
const SLOW_FOR = 1.9;
const HALF_FOR = 0.5;
// Seconds from the collapse to the result.
const RESULT_AFTER = 3.3;
// The result ignores taps for a moment, so a late drop does not dismiss it.
const RESULT_GUARD = 350;

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';

const elements = Object.fromEntries(
	[ 'game', 'hud', 'height', 'lives', 'pause', 'news-slot', 'news', 'best-line', 'hint', 'said', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'purr', 'music', 'result', 'result-title', 'result-height', 'result-best' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);

const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );

let palette = readPalette();
onLook( () => {
	palette = readPalette();
	clearCats();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

let resized = true;
const stage = createStage( elements.game, {
	onResize: () => {
		resized = true;
	},
} );

const readBest = () => {
	try {
		return Number( localStorage.getItem( BEST_KEY ) ) || 0;
	} catch {
		return 0;
	}
};

const writeBest = ( value ) => {
	try {
		localStorage.setItem( BEST_KEY, value );
	} catch {}
};

/** A pile of three sleeping cats for the title screen. They are only drawn, never simulated. */
function titleRun() {
	const run = createRun( { seed: 4 } );
	run.hanger = null;
	run.next = null;
	let top = FIELD.cushionHeight;
	[ [ 'chonk', 'tabby', 1, 0 ], [ 'loaf', 'ginger', -1, 3 ], [ 'kitten', 'tuxedo', 1, 0 ] ].forEach( ( [ type, coat, face, x ], index ) => {
		const tall = CATS[ type ].height;
		run.cats.push( {
			id: index + 1,
			type,
			coat,
			face,
			state: 'asleep',
			body: { x, y: top + tall / 2, angle: 0, circle: false },
			landedAt: -999,
			startledAt: -999,
		} );
		top += tall;
	} );
	run.reach = top;
	return run;
}

const botOptions = () => ( {
	aim: query.get( 'bot' ) || 'steady',
	error: Number( query.get( 'error' ) || 0 ) / 1000,
	think: 0.5,
	random: seeded( 99 ),
} );

const game = {
	// title, playing, paused, ready (waiting for a tap after a pause), ending (the collapse) or result.
	mode: 'title',
	run: titleRun(),
	bot: createBot( botOptions() ),
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	// Set once the debug hook or the bot has helped a run, so it cannot set a best.
	assisted: false,
	best: readBest(),
	// The best when this run began: where the marker is drawn, and whether to coach.
	bestBefore: 0,
	shownHeight: 0,
	seed: 0,
	camY: -FLOOR_ROOM,
	fx: [],
	chance: seeded( 5 ),
	untilZed: 1,
	news: 0,
	hintFor: 0,
	// Seconds since the collapse began, and the share of a step still owed in slow motion.
	endClock: 0,
	owed: 0,
	resultAt: 0,
};

/** Where things sit on the stage, in art pixels. Measured from the HUD, which is sized in CSS pixels. */
function measure() {
	const hud = stage.rect( elements.hud );
	// The HUD has no box while the title is up; it is about this tall.
	const hudBottom = hud.height ? hud.y + hud.height : Math.round( ( 74 * stage.width ) / elements.game.clientWidth );
	return {
		cx: Math.floor( stage.width / 2 ),
		hudBottom,
		hangY: hudBottom + HANG_BELOW,
		perch: { x: PERCH_IN, y: hudBottom + PERCH_BELOW },
	};
}

let layout = measure();

/** The camera height that puts the cat on the yarn in its place, or the floor at the bottom if that is lower. */
function cameraTarget() {
	if ( game.mode === 'ending' || game.mode === 'result' ) {
		// Down to the floor, held high enough to be seen above the result.
		return -Math.round( stage.height * END_FLOOR );
	}
	return Math.max( -FLOOR_ROOM, game.run.hangY - ( stage.height - layout.hangY ) );
}

function moveCamera( step ) {
	const target = cameraTarget();
	const pace = ( game.mode === 'ending' ? 2.2 : 1 ) * CAMERA_PACE * step;
	game.camY += Math.max( -pace, Math.min( pace, target - game.camY ) );
}

function puff( kind, x, y, options = {} ) {
	const span = options.span ?? 0.4;
	game.fx.push( { kind, x, y, vx: options.vx ?? 0, vy: options.vy ?? 0, span, life: span } );
}

function moveEffects( step ) {
	for ( const item of game.fx ) {
		item.life -= step;
		item.x += item.vx * step;
		item.y += item.vy * step;
	}
	game.fx = game.fx.filter( ( item ) => item.life > 0 );
}

function showNews( text ) {
	elements.news.textContent = text;
	elements.news.hidden = false;
	elements[ 'news-slot' ].hidden = false;
	game.news = 1.3;
}

/** Shows a line of coaching for a while, or until cleared. */
function say( text, seconds = 0 ) {
	if ( elements.hint.textContent !== text ) {
		elements.hint.textContent = text;
	}
	elements.hint.hidden = ! text;
	game.hintFor = seconds;
	if ( text ) {
		// In the open air under the cat on the yarn.
		const box = elements.game.getBoundingClientRect();
		const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
		const y = stage.height - ( game.run.hangY - game.camY ) + 30;
		elements.hint.style.top = `${ Math.round( box.top - frame.top + ( y * box.height ) / stage.height ) }px`;
	}
}

function showLives() {
	const { lives } = game.run;
	[ ...elements.lives.querySelectorAll( 'svg' ) ].forEach( ( icon, index ) => {
		const lost = index >= lives;
		icon.classList.toggle( 'is-lost', lost );
		icon.firstElementChild.setAttribute( 'href', `../../design-system/icons.svg#${ lost ? 'heart-empty' : 'heart' }` );
	} );
	elements.lives.setAttribute( 'aria-label', `${ lives } ${ lives === 1 ? 'fall' : 'falls' } left` );
}

function showHeight() {
	const value = height( game.run );
	if ( value === game.shownHeight ) {
		return;
	}
	game.shownHeight = value;
	elements.height.textContent = value;
	if ( value > game.best && ! game.assisted ) {
		// Saved as it happens, so closing the tab mid-run keeps it.
		game.best = value;
		writeBest( value );
	}
}

/** Puts the "Best" tag on its line, if the line is in view. */
function placeBest() {
	const tag = elements[ 'best-line' ];
	const y = stage.height - ( game.bestBefore * RULES.unit + FIELD.cushionHeight - game.camY );
	const show = game.bestBefore > 0 && game.mode !== 'title' && y > layout.hudBottom + 8 && y < stage.height - 4;
	tag.hidden = ! show;
	if ( show ) {
		const box = elements.game.getBoundingClientRect();
		const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
		const top = box.top - frame.top + ( y * box.height ) / stage.height;
		tag.style.transform = `translateY(${ Math.round( top - tag.offsetHeight - 2 ) }px)`;
	}
}

function readEvents() {
	const { run } = game;
	const still = stillness.matches;
	for ( const event of run.events ) {
		const { cat } = event;
		switch ( event.type ) {
			case 'drop':
				sound.drop();
				if ( game.hintFor === 0 ) {
					say( '' );
				}
				break;
			case 'land': {
				const { body } = cat;
				const x = body.x + sway( run, body.y );
				const foot = body.y - body.hh;
				puff( 'dust', x - body.hw, foot + 1, { vx: -18, vy: 6, span: 0.3 } );
				puff( 'dust', x + body.hw, foot + 1, { vx: 18, vy: 6, span: 0.3 } );
				sound.land( body.mass );
				if ( event.perfect ) {
					for ( let index = 0; index < ( still ? 3 : 9 ); index++ ) {
						const angle = ( index / 9 ) * Math.PI * 2;
						puff( 'spark', x + Math.cos( angle ) * ( body.hw + 3 ), body.y + Math.sin( angle ) * ( body.hh + 3 ), {
							vx: Math.cos( angle ) * 22,
							vy: Math.sin( angle ) * 22 + 10,
							span: 0.5 + ( index % 3 ) * 0.12,
						} );
					}
					sound.perfect( event.streak );
					showNews( event.streak > 1 ? `Perfect x${ event.streak }` : 'Perfect' );
				}
				break;
			}
			case 'fall':
				sound.fall();
				showLives();
				elements.said.textContent = `A cat fell. ${ elements.lives.getAttribute( 'aria-label' ) }.`;
				if ( game.bestBefore === 0 && run.fallen === 1 && ! run.ended ) {
					say( 'Three falls end the nap', 2.6 );
				}
				break;
			case 'heal':
				showLives();
				sound.heal();
				showNews( 'Life back' );
				break;
			case 'slip':
				puff( 'bang', cat.body.x + sway( run, cat.body.y ), cat.body.y + cat.body.hh + 4, { span: 0.6 } );
				break;
			case 'warn':
				sound.warn();
				break;
			case 'hit':
				if ( event.kind === 'wind' ) {
					sound.gust();
				} else if ( event.kind === 'mouse' ) {
					sound.squeak();
				} else {
					sound.bark();
				}
				for ( const other of run.cats ) {
					if ( other.body && other.startledAt === run.step ) {
						puff( 'bang', other.body.x + sway( run, other.body.y ) + other.body.hw, other.body.y + other.body.hh + 4, { span: 0.6 } );
					}
				}
				break;
			case 'feet':
				puff( 'dust', cat.walk.x - 5, cat.walk.y + 1, { vx: -14, vy: 5, span: 0.25 } );
				puff( 'dust', cat.walk.x + 5, cat.walk.y + 1, { vx: 14, vy: 5, span: 0.25 } );
				break;
			case 'collapse':
				game.mode = 'ending';
				game.endClock = 0;
				game.owed = 0;
				say( '' );
				elements.news.hidden = true;
				sound.collapse();
				break;
		}
	}
	run.events.length = 0;
}

/** Now and then a sleeping cat near the top lets out a z. */
function dream( step ) {
	game.untilZed -= step;
	if ( game.untilZed > 0 ) {
		return;
	}
	game.untilZed = 1.1 + game.chance() * 1.4;
	const sleepers = game.run.cats.filter( ( cat ) => cat.state === 'asleep' ).sort( ( a, b ) => b.body.y - a.body.y );
	const cat = sleepers[ Math.floor( game.chance() * Math.min( 4, sleepers.length ) ) ];
	if ( cat ) {
		const { body } = cat;
		puff( 'zed', body.x + sway( game.run, body.y ) + cat.face * ( body.hw - 4 ), body.y + body.hh + 3, { vx: 3, vy: 9, span: 1.1 } );
	}
}

function update( step ) {
	const { run } = game;
	if ( game.mode === 'title' || game.mode === 'paused' || game.mode === 'ready' ) {
		return;
	}
	if ( game.mode === 'playing' ) {
		if ( game.autoplay ) {
			game.bot( run );
		}
		advance( run );
		readEvents();
		showHeight();
		dream( step );
		purr.tick( step, run.cats.filter( ( cat ) => cat.state === 'asleep' ).length );
		music.tick( step );
	} else {
		// The collapse, in slow motion at first. The cats go on walking off behind the result.
		game.endClock += step;
		const pace = game.endClock < SLOW_FOR ? SLOW : game.endClock < SLOW_FOR + HALF_FOR ? 0.6 : 1;
		game.owed += pace;
		while ( game.owed >= 1 ) {
			game.owed -= 1;
			advance( run );
			readEvents();
		}
		if ( game.mode === 'ending' && game.endClock >= RESULT_AFTER ) {
			finish();
		}
	}
	moveEffects( step );
	moveCamera( step );
	if ( game.news > 0 ) {
		game.news -= step;
		if ( game.news <= 0 ) {
			elements.news.hidden = true;
		}
	}
	if ( game.hintFor > 0 ) {
		game.hintFor -= step;
		if ( game.hintFor <= 0 ) {
			say( '' );
		}
	}
}

function render( time ) {
	const onTitle = game.mode === 'title';
	if ( resized ) {
		layout = measure();
		resized = false;
		if ( ! onTitle && game.mode !== 'ending' && game.mode !== 'result' ) {
			game.camY = cameraTarget();
		}
	}
	let camY = Math.round( game.camY );
	if ( onTitle ) {
		// The floor sits at the bottom of the zone the title keeps clear.
		const zone = stage.rect( elements[ 'title-art' ] );
		camY = -( stage.height - ( zone.y + zone.height ) ) - 2;
	}
	drawScene( stage.ctx, {
		p: palette,
		width: stage.width,
		height: stage.height,
		cx: layout.cx,
		camY,
		run: game.run,
		time,
		perch: onTitle ? null : layout.perch,
		fx: game.fx,
		best: onTitle ? 0 : game.bestBefore * RULES.unit,
		still: stillness.matches,
	} );
	placeBest();
}

const loop = createLoop( { update, render } );

function start() {
	game.seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) : Date.now() % 2147483647;
	Object.assign( game, {
		mode: 'playing',
		run: createRun( { seed: game.seed } ),
		bot: createBot( botOptions() ),
		assisted: game.autoplay,
		bestBefore: game.best,
		shownHeight: 0,
		fx: [],
		news: 0,
		endClock: 0,
		owed: 0,
	} );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.news.hidden = true;
	elements.height.textContent = 0;
	layout = measure();
	game.camY = cameraTarget();
	showLives();
	music.rewind();
	elements[ 'best-line' ].textContent = `Best ${ game.bestBefore }`;
	// Only a first-timer is told what to do.
	say( game.bestBefore === 0 ? 'Tap to drop' : '' );
	// Focus left on a button would let the space bar press it mid-run.
	document.activeElement?.blur?.();
	sfx.confirm();
}

function finish() {
	const score = height( game.run );
	const isBest = score > game.bestBefore && ! game.assisted;
	game.mode = 'result';
	elements.news.hidden = true;
	say( '' );
	elements[ 'result-title' ].textContent = isBest ? 'New best' : game.run.cause === 'lean' ? 'Toppled' : 'Nap over';
	elements[ 'result-height' ].textContent = score;
	elements[ 'result-best' ].textContent = game.best;
	game.resultAt = performance.now();
	elements.result.showModal();
	if ( isBest ) {
		sound.best();
	}
}

function pause() {
	if ( ( game.mode === 'playing' || game.mode === 'ready' ) && ! elements.paused.open ) {
		game.mode = 'paused';
		say( '' );
		elements.paused.showModal();
	}
}

/** After a pause the run waits for one more tap, which only starts it again. */
function resume() {
	if ( game.mode !== 'ready' ) {
		return false;
	}
	game.mode = 'playing';
	say( '' );
	return true;
}

/*
 * The one control: a tap anywhere drops the cat. Space, Enter and the down
 * arrow do the same.
 */

function tap() {
	if ( resume() || game.mode !== 'playing' || game.autoplay ) {
		return;
	}
	drop( game.run );
}

document.addEventListener( 'pointerdown', ( event ) => {
	if ( ! event.target.closest( 'button, dialog, label, a' ) ) {
		tap();
	}
} );

document.addEventListener( 'keydown', ( event ) => {
	// A focused button keeps its own keys: Space on Pause pauses.
	const onButton = document.activeElement instanceof HTMLButtonElement && ( event.code === 'Space' || event.code === 'Enter' );
	if ( onButton || ( game.mode !== 'playing' && game.mode !== 'ready' ) ) {
		return;
	}
	if ( event.code === 'KeyP' || event.code === 'Escape' ) {
		event.preventDefault();
		pause();
	} else if ( event.code === 'Space' || event.code === 'Enter' || event.code === 'ArrowDown' ) {
		event.preventDefault();
		if ( ! event.repeat ) {
			tap();
		}
	}
} );

elements.play.addEventListener( 'click', start );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
elements.paused.addEventListener( 'close', () => {
	// A beat before the run goes on: it waits for the next tap. The bot needs no beat.
	game.mode = game.autoplay ? 'playing' : 'ready';
	document.activeElement?.blur?.();
	if ( game.mode === 'ready' ) {
		say( 'Tap to go' );
	}
	sfx.confirm();
} );
// A click on a dialog's padding takes focus off its button, and the keyboard with it. Hand it back.
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

elements.result.addEventListener( 'close', start );
// A result is only left by playing again, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements.result.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
	if ( performance.now() - game.resultAt < RESULT_GUARD ) {
		event.preventDefault();
	}
} );
// One tap anywhere plays again: the title, the scores, the padding and the backdrop all count.
elements.result.addEventListener( 'click', ( event ) => {
	if ( event.target.closest( 'button' ) ) {
		return;
	}
	if ( performance.now() - game.resultAt >= RESULT_GUARD ) {
		elements.result.close();
	} else {
		elements.result.querySelector( 'button' ).focus();
	}
} );

document.addEventListener( 'visibilitychange', () => document.hidden && pause() );

elements.sound.checked = ! isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	sfx.tap();
} );
elements.purr.checked = purr.isOn();
elements.purr.addEventListener( 'change', () => {
	purr.setOn( elements.purr.checked );
	sfx.tap();
} );
elements.music.checked = music.isOn();
elements.music.addEventListener( 'change', () => {
	music.setOn( elements.music.checked );
	sfx.tap();
} );

if ( game.best ) {
	elements[ 'best-title' ].textContent = `Best ${ game.best }`;
	elements[ 'best-title' ].hidden = false;
}

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it, ?seed=7 fixes the cats dealt and
 * ?autoplay=1 lets a bot play (?bot=steady, top, middle or wild; ?error=80
 * for its timing error in milliseconds). A run the hook has helped does not
 * set a best.
 */
const snapshot = () => {
	const { run } = game;
	const count = ( state ) => run.cats.filter( ( cat ) => cat.state === state ).length;
	return {
		mode: game.mode,
		seed: game.seed,
		height: height( run ),
		best: game.best,
		lives: run.lives,
		fallen: run.fallen,
		streak: run.streak,
		perfects: run.perfects,
		drops: run.drops,
		phase: run.phase,
		ended: run.ended,
		cause: run.cause,
		time: run.time,
		hanger: run.hanger?.type ?? null,
		next: run.next?.type ?? null,
		swingX: swingX( run ),
		hangY: run.hangY,
		top: run.top,
		peak: run.peak,
		reach: run.reach,
		lean: { angle: run.lean.angle, target: run.lean.target, off: run.lean.off },
		disturb: run.disturb ? { kind: run.disturb.kind, side: run.disturb.side, hit: run.disturb.hit } : null,
		cats: { asleep: count( 'asleep' ), awake: count( 'awake' ), falling: count( 'fall' ), tumbling: count( 'tumble' ), walking: count( 'off' ) },
		camY: game.camY,
		autoplay: game.autoplay,
		assisted: game.assisted,
	};
};

window.__game = {
	debug: DEBUG,
	get state() {
		return snapshot();
	},
};

if ( DEBUG ) {
	const helped = ( change ) => ( ...args ) => {
		if ( game.mode !== 'playing' ) {
			return;
		}
		game.assisted = true;
		change( ...args );
		showHeight();
	};
	Object.assign( window.__game, {
		/** Drops the cat, as a tap would. This is play, so it does not mark the run as helped. */
		tap,
		/** Turns the bot on or off. Options are those of createBot(): aim, error in seconds, think. */
		setAutoplay( on, options = {} ) {
			game.autoplay = Boolean( on );
			game.assisted ||= game.autoplay;
			game.bot = createBot( { ...botOptions(), ...options } );
		},
		/** Stands a neat tower of sleeping cats up to this height in points, off the middle by `offset` pixels. */
		setHeight: helped( ( points, offset = 0 ) => {
			buildTower( game.run, points * RULES.unit, offset );
			game.camY = cameraTarget();
		} ),
		/** Makes the waiting cat a loaf, long, round, kitten or chonk. */
		forceCat: helped( ( type ) => forceCat( game.run, type ) ),
		/** Starts the warning for wind, mouse or bark; side is 1 or -1. */
		disturb: helped( ( kind, side ) => startDisturbance( game.run, kind, side ) ),
		/** Tips the tower over now. */
		topple: helped( () => topple( game.run ) ),
		/** Runs the game forward by this many seconds at once. */
		skip( seconds ) {
			for ( let left = seconds; left > 0; left -= 1 / 60 ) {
				update( 1 / 60 );
			}
		},
		heightOf,
	} );
}

loop.start();
