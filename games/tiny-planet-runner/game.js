/**
 * Tiny planet runner: the shell around the run. This file owns the screens,
 * the controls, the camera and the celebration; the rules live in sim.js and
 * the drawing in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { RULES, KINDS, MILESTONES } from './rules.js';
import { createRun, advance, press, release, linger, cancelJump, jumpToLap, distanceTo, isDucking, seeded } from './sim.js';
import { createBot } from './bot.js';
import { isFair } from './course.js';
import { layDecor, blockedAngles, LANDMARKS } from './decor.js';
import { layStars, drawSky, drawWorld } from './render.js';
import { TIERS } from './sprites.js';
import { sound, music } from './audio.js';

const BEST_KEY = 'mg-tiny-planet-runner-best';

// World units kept clear at each side of the planet, and below it, so the
// highest thing that flies is whole wherever it is on the lap.
const FLY_ROOM = 23;
// CSS pixels kept at the bottom of the playfield for the line under the planet.
const HINT_ROOM = 30;
// World units kept clear above the planet for the traveller and a full jump.
const JUMP_ROOM = 36;
// A drag this far down, in CSS pixels, is a swipe. A shorter drift only
// holds the crouch, in case it is the start of a slow swipe.
const SWIPE = 9;
const DRIFT = 4;
// How much of the planet's turning the stars share. Subtle on purpose.
const PARALLAX = 0.04;
// The planet's swell on a completed lap: shares of the growth, one per frame
// of the pop. It overshoots, falls back, and settles.
const POP = [ 0.6, 1.8, 2.6, 1.9, 1.2, 0.8, 1 ];
const POP_FRAME = 0.055;
// The camera pulls back in this many steps when the planet outgrows the view.
const PULL_STEPS = 3;
const PULL_FRAME = 0.07;
// A beat between the bump and the result, so the bump can be seen.
const BUMP_TIME = 0.55;
// The result ignores taps for a moment, so a late jump does not dismiss it.
const RESULT_GUARD = 150;
// How long the obstacle that was hit shows in white.
const FLASH_TIME = 0.07;

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';

const elements = Object.fromEntries(
	[ 'game', 'hud', 'laps', 'news', 'pause', 'hint', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'music', 'result', 'result-title', 'result-laps', 'result-best' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);

const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );

let palette = readPalette();
onLook( () => {
	palette = readPalette();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

let stars = [];
// Set when the stage changes size, so the planet is placed again.
let resized = true;
const stage = createStage( elements.game, {
	onResize: ( { width, height } ) => {
		stars = layStars( width, height, seeded( 5 ) );
		resized = true;
	},
} );
stars = layStars( stage.width, stage.height, seeded( 5 ) );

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

// The planet is the same planet every run; only the obstacles change.
const decor = layDecor( seeded( 11 ) );
const scenery = ( laps ) => blockedAngles( decor, laps );

const game = {
	// title, playing, paused, ready (waiting for a tap after a pause), bumped
	// or result.
	mode: 'title',
	run: createRun( { seed: 3, demo: true } ),
	bot: createBot(),
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	// Set once the debug hook has helped a run, so it cannot set a best.
	assisted: false,
	laps: 0,
	best: readBest(),
	// The best when this run began, which decides whether to coach.
	bestBefore: 0,
	sparks: [],
	// The planet as shown, which lags the rules while it pops and pulls back.
	shown: { radius: RULES.baseRadius, zoom: TIERS[ 0 ].zoom, pop: null, pull: null, fresh: 99 },
	bump: 0,
	// The obstacle that ended the run.
	hit: null,
	shake: 0,
	news: 0,
	resultAt: 0,
};

/**
 * Measures the playfield: everything below the HUD. The planet is centered
 * in it and drawn as large as it can be with room for a jump above and for
 * what stands on it at the sides.
 */
function measure() {
	const hud = stage.rect( elements.hud );
	// The HUD has no box while the title is up; it is about this tall.
	const top = hud.height ? hud.y + hud.height : Math.round( ( 74 * stage.width ) / elements.game.clientWidth );
	const half = Math.floor( stage.width / 2 );
	// The bottom of the playfield, above the line of words under the planet.
	const bottom = stage.height - Math.ceil( ( HINT_ROOM * stage.height ) / elements.game.clientHeight );
	return { x: half, top, bottom, wide: half - 1, tall: bottom - top - 2 };
}

let layout = { x: 0, top: 0, bottom: 0, wide: 0, tall: 0 };

/**
 * The camera's zoom for a planet: as close as the nearest sprites allow
 * while the whole planet fits. A bigger planet always fills more of the
 * screen, never less, however far the camera has pulled back.
 */
function zoomFor( radius ) {
	return Math.min( TIERS[ 0 ].zoom, layout.wide / ( radius + FLY_ROOM ), layout.tall / ( radius * 2 + JUMP_ROOM + FLY_ROOM ) );
}

/** Where the planet sits while playing. */
function playView() {
	const { shown } = game;
	return {
		x: layout.x,
		// The planet with the room above and below it, centered as one.
		y: Math.round( ( layout.top + layout.bottom + ( JUMP_ROOM - FLY_ROOM ) * shown.zoom ) / 2 ),
		radius: Math.round( shown.radius * shown.zoom ),
		zoom: shown.zoom,
	};
}

/** Where the planet sits on the title screen: inside the zone the layout keeps clear. */
function titleView() {
	const zone = stage.rect( elements[ 'title-art' ] );
	const { radius } = game.run;
	const zoom = Math.max( 0.4, Math.min( TIERS[ 0 ].zoom, zone.width / 2 / ( radius + FLY_ROOM ), ( zone.height - 4 ) / ( radius * 2 + JUMP_ROOM ) ) );
	return {
		x: zone.x + Math.round( zone.width / 2 ),
		y: zone.y + Math.round( ( zone.height + JUMP_ROOM * zoom ) / 2 ),
		radius: Math.round( radius * zoom ),
		zoom,
	};
}

function spark( angle, height, { rise = 0, drift = 0, span = 0.5, dust = false, ember = false } = {} ) {
	game.sparks.push( { angle, height, rise, drift, span, life: span, dust, ember } );
}

/** A ring of sparkles off the whole planet, for a completed lap. */
function burst() {
	if ( stillness.matches ) {
		return;
	}
	for ( let index = 0; index < 18; index++ ) {
		spark( ( index / 18 ) * Math.PI * 2 + game.run.angle, 3, { rise: 30 + ( index % 3 ) * 9, drift: 0.2, span: 0.55 + ( index % 2 ) * 0.2 } );
	}
}

function showNews( text ) {
	elements.news.textContent = text;
	elements.news.hidden = false;
	game.news = 1.8;
}

function showLaps() {
	elements.laps.textContent = game.laps;
	if ( ! stillness.matches ) {
		// The number flashes light, in place, so its label stays readable.
		elements.laps.animate( [ { color: palette.paper }, { color: palette.volt } ], { duration: 360, easing: 'steps(3, end)' } );
	}
}

function completeLap( event ) {
	const { shown, run } = game;
	game.laps = event.laps;
	showLaps();
	if ( game.laps > game.best && ! game.assisted ) {
		// Saved as it happens, so closing the tab mid-run keeps it.
		game.best = game.laps;
		writeBest( game.best );
	}
	shown.fresh = 0;
	if ( stillness.matches ) {
		shown.radius = run.radius;
		shown.zoom = zoomFor( run.radius );
	} else {
		// A fully grown planet still swells and settles, to mark the lap.
		shown.pop = { to: run.radius, swing: Math.max( 4, run.radius - shown.radius ), age: 0 };
	}
	burst();
	if ( run.radius >= RULES.maxRadius && shown.radius < RULES.maxRadius ) {
		// The end of growing is an event of its own; laps go on at this size.
		showNews( 'Fully grown' );
	}
	if ( event.milestone ) {
		const landmark = LANDMARKS[ MILESTONES.indexOf( game.laps ) ];
		showNews( landmark.news );
		for ( let index = 0; index < 8 && ! stillness.matches; index++ ) {
			spark( landmark.angle + ( ( ( index * 5 ) % 8 ) - 3.5 ) * 0.03, 4 + index * 2.5, { rise: 12, span: 0.9 + ( index % 3 ) * 0.15 } );
		}
		sound.landmark();
	} else {
		sound.lap();
	}
}

function readEvents() {
	const { run } = game;
	for ( const event of run.events ) {
		switch ( event.type ) {
			case 'jump':
				sound.jump();
				break;
			case 'duck':
				sound.duck();
				break;
			case 'land':
				spark( run.angle - 0.04, 0.5, { rise: 8, drift: -0.5, span: 0.25, dust: true } );
				spark( run.angle + 0.04, 0.5, { rise: 8, drift: 0.5, span: 0.25, dust: true } );
				break;
			case 'pass':
				if ( event.grazed && ! stillness.matches ) {
					const top = event.obstacle.kind === 'low' ? KINDS.low.top + 3 : KINDS.high.bottom - 1;
					for ( let index = 0; index < 5; index++ ) {
						spark( event.obstacle.angle + ( index - 2 ) * 0.035, top + ( index % 2 ) * 3, { rise: 14, drift: ( index - 2 ) * 0.12, span: 0.4 + index * 0.05 } );
					}
				}
				if ( event.grazed ) {
					sound.graze();
				}
				break;
			case 'lap':
				completeLap( event );
				break;
			case 'hit':
				game.mode = 'bumped';
				game.bump = BUMP_TIME;
				game.hit = event.obstacle;
				game.shake = stillness.matches ? 0 : 0.22;
				for ( let index = 0; index < 6 && ! stillness.matches; index++ ) {
					spark( run.angle + 0.02 + ( index % 3 ) * 0.02, run.height + 4 + index * 2, { rise: 18 - index, drift: ( index - 2.5 ) * 0.25, span: 0.3 + index * 0.04, ember: true } );
				}
				say( '' );
				sound.hit();
				break;
		}
	}
	run.events.length = 0;
}

/** Moves the shown planet toward the real one: the pop, then the pull back. */
function settle( step ) {
	const { shown, run } = game;
	shown.fresh += step;
	if ( shown.pop ) {
		shown.pop.age += step;
		const frame = Math.floor( shown.pop.age / POP_FRAME );
		if ( frame >= POP.length ) {
			shown.radius = shown.pop.to;
			shown.pop = null;
		} else {
			shown.radius = shown.pop.to + shown.pop.swing * ( POP[ frame ] - 1 );
		}
	}
	const zoom = zoomFor( run.radius );
	if ( ! shown.pop && ! shown.pull && shown.zoom !== zoom ) {
		shown.pull = { from: shown.zoom, to: zoom, age: 0 };
	}
	if ( shown.pull ) {
		shown.pull.age += step;
		const frame = Math.min( PULL_STEPS, 1 + Math.floor( shown.pull.age / PULL_FRAME ) );
		shown.zoom = shown.pull.from + ( ( shown.pull.to - shown.pull.from ) * frame ) / PULL_STEPS;
		if ( frame === PULL_STEPS ) {
			shown.pull = null;
		}
	}
}

function moveSparks( step ) {
	for ( const item of game.sparks ) {
		item.life -= step;
		item.height += item.rise * step;
		item.angle += item.drift * step;
	}
	game.sparks = game.sparks.filter( ( item ) => item.life > 0 );
}

/** Shows a line just under the planet, or clears it. */
function say( text ) {
	if ( elements.hint.textContent !== text ) {
		elements.hint.textContent = text;
	}
	elements.hint.hidden = ! text;
	if ( text ) {
		const view = playView();
		const box = elements.game.getBoundingClientRect();
		const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
		// Below the planet and clear of anything flying round its underside.
		const under = view.y + view.radius + FLY_ROOM * view.zoom + 1;
		const top = Math.round( box.top - frame.top + ( under * box.height ) / stage.height );
		// Never off the bottom; the element's padding is the safe-area inset.
		elements.hint.hidden = false;
		const last = frame.height - elements.hint.offsetHeight - 2;
		elements.hint.style.top = `${ Math.min( top, last ) }px`;
	}
}

/** Says what the next obstacle needs, on a first-timer's first lap. */
function coach() {
	const { run } = game;
	let text = '';
	if ( game.laps === 0 && game.bestBefore === 0 ) {
		const next = run.obstacles.find( ( obstacle ) => distanceTo( run, obstacle ) > -4 );
		if ( next ) {
			text = next.kind === 'low' ? 'Tap to jump' : 'Swipe down to duck';
		}
	}
	say( text );
}

function update( step ) {
	const { run } = game;
	if ( game.mode === 'title' ) {
		game.bot( run );
		advance( run, step );
		run.events.length = 0;
		return;
	}
	if ( game.mode === 'bumped' ) {
		game.shake = Math.max( 0, game.shake - step );
		game.bump -= step;
		moveSparks( step );
		if ( game.bump <= 0 ) {
			finish();
		}
		return;
	}
	if ( game.mode !== 'playing' ) {
		return;
	}
	if ( game.autoplay ) {
		game.bot( run );
	}
	advance( run, step );
	readEvents();
	settle( step );
	moveSparks( step );
	music.tick( step, run.lap );
	if ( game.news > 0 ) {
		game.news -= step;
		if ( game.news <= 0 ) {
			elements.news.hidden = true;
		}
	}
	coach();
}

function render( time ) {
	const { ctx, width, height } = stage;
	const { run } = game;
	const onTitle = game.mode === 'title';
	if ( resized && ! onTitle ) {
		layout = measure();
		resized = false;
	}
	const view = onTitle ? titleView() : playView();
	if ( game.shake > 0 ) {
		view.x += Math.floor( time * 30 ) % 2 ? 1 : -1;
	}
	drawSky( ctx, {
		width,
		height,
		palette,
		view,
		stars,
		time,
		drift: stillness.matches ? 0 : -run.turned * PARALLAX,
	} );
	drawWorld( ctx, {
		palette,
		view,
		run,
		decor,
		laps: onTitle ? 0 : game.laps,
		fresh: game.shown.fresh,
		sparks: onTitle ? [] : game.sparks,
		time,
		moon: { x: stage.width - 24, y: layout.top + 22 },
		flash: game.mode === 'bumped' && ! stillness.matches && game.bump > BUMP_TIME - FLASH_TIME ? game.hit : null,
		knock: stillness.matches ? null : BUMP_TIME - game.bump,
	} );
}

const loop = createLoop( { update, render } );

function start() {
	const seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) : Date.now() % 2147483647;
	Object.assign( game, {
		mode: 'playing',
		// Only a first-timer gets the scripted lesson for lap 1.
		run: createRun( { seed, lesson: game.best === 0, scenery } ),
		bot: createBot(),
		laps: 0,
		hit: null,
		assisted: game.autoplay,
		bestBefore: game.best,
		sparks: [],
		bump: 0,
		shake: 0,
		news: 0,
	} );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	layout = measure();
	Object.assign( game.shown, { radius: game.run.radius, zoom: zoomFor( game.run.radius ), pop: null, pull: null, fresh: 99 } );
	held.clear();
	music.rewind();
	elements.news.hidden = true;
	elements.laps.textContent = 0;
	// Focus left on a button would let the space bar press it mid-run.
	document.activeElement?.blur?.();
	sfx.confirm();
}

function finish() {
	const isBest = game.laps > game.bestBefore && ! game.assisted;
	game.mode = 'result';
	elements.news.hidden = true;
	say( '' );
	elements[ 'result-title' ].textContent = isBest ? 'New best' : 'Bumped';
	elements[ 'result-laps' ].textContent = game.laps;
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
		letGo();
		say( '' );
		elements.paused.showModal();
	}
}

/*
 * Controls. One thumb, anywhere on the screen: a tap jumps and holding it
 * jumps higher, a swipe down ducks. Keys do the same.
 */

// Pointers that are down: id to what they are doing and where they began.
const held = new Map();

function letGo() {
	held.clear();
	release( game.run, 'jump' );
	release( game.run, 'duck' );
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

document.addEventListener( 'pointerdown', ( event ) => {
	if ( event.target.closest( 'button, dialog, label, a' ) || resume() || game.mode !== 'playing' || game.autoplay ) {
		return;
	}
	held.set( event.pointerId, { control: 'jump', x: event.clientX, y: event.clientY } );
	press( game.run, 'jump' );
} );

document.addEventListener( 'pointermove', ( event ) => {
	const touch = held.get( event.pointerId );
	if ( ! touch || touch.control !== 'jump' || game.mode !== 'playing' ) {
		return;
	}
	const down = event.clientY - touch.y;
	if ( down > SWIPE && down > Math.abs( event.clientX - touch.x ) ) {
		// A swipe. Caught in the crouch, it never leaves the ground; if the
		// jump has already gone, it comes straight back down.
		touch.control = 'duck';
		cancelJump( game.run );
		release( game.run, 'jump' );
		press( game.run, 'duck' );
	} else if ( down > DRIFT ) {
		linger( game.run );
	}
} );

const lift = ( event ) => {
	const touch = held.get( event.pointerId );
	if ( touch ) {
		held.delete( event.pointerId );
		release( game.run, touch.control );
	}
};
document.addEventListener( 'pointerup', lift );
document.addEventListener( 'pointercancel', lift );

const KEYS = { Space: 'jump', ArrowUp: 'jump', KeyW: 'jump', ArrowDown: 'duck', KeyS: 'duck' };

document.addEventListener( 'keydown', ( event ) => {
	// A focused button keeps its own keys: Space on Pause pauses.
	const onButton = document.activeElement instanceof HTMLButtonElement && ( event.code === 'Space' || event.code === 'Enter' );
	if ( onButton || ( game.mode !== 'playing' && game.mode !== 'ready' ) ) {
		return;
	}
	if ( event.code === 'KeyP' || event.code === 'Escape' ) {
		event.preventDefault();
		pause();
		return;
	}
	const control = KEYS[ event.code ];
	if ( ! control ) {
		return;
	}
	event.preventDefault();
	if ( ! event.repeat && ! resume() && ! game.autoplay ) {
		press( game.run, control );
	}
} );

document.addEventListener( 'keyup', ( event ) => {
	const control = KEYS[ event.code ];
	if ( control && game.mode === 'playing' ) {
		release( game.run, control );
	}
} );

elements.play.addEventListener( 'click', start );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
elements.paused.addEventListener( 'close', () => {
	// A beat before the run goes on: it waits for the next tap. The bot
	// needs no beat.
	game.mode = game.autoplay ? 'playing' : 'ready';
	document.activeElement?.blur?.();
	if ( game.mode === 'ready' ) {
		say( 'Tap to go' );
	}
	sfx.confirm();
} );
// A click on a dialog's padding takes focus off its button, and the keyboard
// with it. Hand it back.
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

elements.result.addEventListener( 'close', start );
// A result is only left by running again, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements.result.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
	if ( performance.now() - game.resultAt < RESULT_GUARD ) {
		event.preventDefault();
	}
} );
// One tap anywhere runs again: the title, the scores, the padding and the
// backdrop all count.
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
elements.music.checked = music.isOn();
elements.music.addEventListener( 'change', () => {
	music.setOn( elements.music.checked );
	sfx.tap();
} );

if ( game.best ) {
	elements[ 'best-title' ].textContent = `Best ${ game.best } ${ game.best === 1 ? 'lap' : 'laps' }`;
	elements[ 'best-title' ].hidden = false;
}

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it, ?autoplay=1 lets the bot run and
 * ?seed=7 fixes the courses. A run the hook has helped does not set a best.
 */
const snapshot = () => {
	const { run, shown } = game;
	return {
		mode: game.mode,
		lap: run.lap,
		laps: game.laps,
		best: game.best,
		alive: run.alive,
		radius: run.radius,
		speed: run.speed,
		angle: run.angle,
		height: run.height,
		grounded: run.grounded,
		ducking: isDucking( run ),
		winding: run.winding,
		zoom: shown.zoom,
		shownRadius: shown.radius,
		autoplay: game.autoplay,
		fair: isFair( run.obstacles, run.lap ),
		obstacles: run.obstacles.map( ( obstacle ) => ( {
			kind: obstacle.kind,
			look: obstacle.look,
			at: obstacle.at,
			angle: obstacle.angle,
			seconds: distanceTo( run, obstacle ) / run.speed,
			passed: obstacle.passed,
			grazed: obstacle.grazed,
		} ) ),
	};
};

window.__game = {
	debug: DEBUG,
	get state() {
		return snapshot();
	},
};

if ( DEBUG ) {
	Object.assign( window.__game, {
		/** Starts the given lap from the flag, with the planet already grown. */
		setLap( lap ) {
			if ( game.mode !== 'playing' ) {
				return;
			}
			jumpToLap( game.run, lap );
			game.assisted = true;
			game.laps = game.run.lap - 1;
			game.bot = createBot();
			Object.assign( game.shown, { radius: game.run.radius, zoom: zoomFor( game.run.radius ), pop: null, pull: null, fresh: 99 } );
			elements.laps.textContent = game.laps;
		},
		/** Turns the bot on or off. */
		setAutoplay( on ) {
			game.autoplay = Boolean( on );
			game.assisted ||= game.autoplay;
			game.bot = createBot();
			letGo();
		},
		/** Runs the game forward by this many seconds at once. */
		skip( seconds ) {
			for ( let left = seconds; left > 0; left -= 1 / 60 ) {
				update( 1 / 60 );
			}
		},
	} );
}

loop.start();
