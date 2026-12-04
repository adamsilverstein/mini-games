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
import { createBot, THINK } from './bot.js';
import { drawScene } from './render.js';
import { clearCats } from './cats.js';
import { sound, purr, music } from './audio.js';
import { effectsOf } from './effects.js';

const BEST_KEY = 'mg-stack-cat-best';

// Art pixels of floor shown under the cushion on the title and at the end.
const FLOOR_ROOM = 14;
// In play the cushion starts this share of the way up the stage, clear of the thumb.
const CUSHION_UP = 0.25;
// A cat lost above the bottom of the screen trots across it this long after, at this pace.
const TROT_AFTER = 1.1;
const TROT_PACE = 60;
// How long the best line flashes when the tower passes it.
const BEST_FLASH = 1.4;
// The cat on the yarn hangs this far below the HUD once the camera is following.
const HANG_BELOW = 52;
// The shelf for the waiting cat: this far below the HUD, this far in from the left.
const PERCH_BELOW = 32;
const PERCH_IN = 23;
// At the end the floor sits this many art pixels above the result dialog, which
// is about RESULT_TALL CSS pixels high until it has been measured.
const END_CLEAR = 24;
const RESULT_TALL = 240;
// Art pixels of height the title's pile and floor need, at one to one.
const TITLE_ROOM = 66;
// How fast the camera may move, in art pixels a second.
const CAMERA_PACE = 140;
// The collapse: this slow for this long, then half speed, then full.
const SLOW = 0.3;
const SLOW_FOR = 1.9;
const HALF_FOR = 0.5;
// Seconds from the collapse to the result.
const RESULT_AFTER = 3.3;
// With reduced motion there is no slow motion, so the result comes sooner.
const RESULT_AFTER_STILL = 2.2;
// Taps this soon after a run starts are ignored, so mashing through the result cannot drop the first cat.
const START_GUARD = 0.35;
// Praise rises this many art pixels over this many seconds.
const POP_RISE = 14;
const POP_TIME = 1.1;
// The result ignores taps for a moment, so a late drop does not dismiss it.
const RESULT_GUARD = 350;

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';

const elements = Object.fromEntries(
	[ 'game', 'hud', 'height', 'lives', 'pause', 'best-line', 'hint', 'said', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'purr', 'music', 'result', 'result-title', 'result-height', 'result-best' ].map(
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
	think: THINK,
	// From the run's seed, as the checks do, so a seed plays the same on the page as in Node.
	random: seeded( game.seed * 7 + 1 ),
} );

const game = {
	// title, playing, paused, ready (waiting for a tap after a pause), ending (the collapse) or result.
	mode: 'title',
	run: titleRun(),
	// Made when a run starts, from that run's seed.
	bot: null,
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
	// Words rising from where something happened: { element, x, y, life }.
	pops: [],
	trotters: [],
	// Whether this run has passed the best it began with, and the flash for that.
	passed: false,
	bestFlash: 0,
	resultTall: RESULT_TALL,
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

/** Turns a spot on the stage, in art pixels, into CSS pixels inside the game's frame. */
function toCss( x, y ) {
	const box = elements.game.getBoundingClientRect();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	return {
		left: box.left - frame.left + ( x * box.width ) / stage.width,
		top: box.top - frame.top + ( y * box.height ) / stage.height,
	};
}

const sideways = window.matchMedia( '(orientation: landscape) and (max-height: 30rem)' );

/** The camera height that puts the cat on the yarn in its place, or the floor at the bottom if that is lower. */
function cameraTarget() {
	if ( game.mode === 'ending' || game.mode === 'result' ) {
		if ( sideways.matches ) {
			// The result is beside the tower, not over it.
			return -FLOOR_ROOM;
		}
		// Down to the floor, held just clear of the top of the result.
		const box = elements.game.getBoundingClientRect();
		const top = elements.result.open ? elements.result.getBoundingClientRect().top : window.innerHeight - game.resultTall;
		const floor = ( ( top - box.top ) * stage.height ) / box.height - END_CLEAR;
		return Math.min( -FLOOR_ROOM, -Math.round( stage.height - floor ) );
	}
	return Math.max( -Math.round( stage.height * CUSHION_UP ), game.run.hangY - ( stage.height - layout.hangY ) );
}

function moveCamera( step ) {
	const target = cameraTarget();
	const pace = ( game.mode === 'ending' ? 2.2 : 1 ) * CAMERA_PACE * step;
	game.camY += Math.max( -pace, Math.min( pace, target - game.camY ) );
}

function moveEffects( step ) {
	for ( const item of game.fx ) {
		item.life -= step;
		item.x += item.vx * step;
		item.y += item.vy * step;
	}
	game.fx = game.fx.filter( ( item ) => item.life > 0 );
}

/** Sets words rising from a spot in the world: praise, where the eye already is. */
function pop( { text, x, y, big } ) {
	const element = [ ...document.querySelectorAll( '.sc-pop' ) ].find( ( item ) => item.hidden ) ?? document.querySelector( '.sc-pop' );
	game.pops = game.pops.filter( ( item ) => item.element !== element );
	element.textContent = text;
	element.classList.toggle( 'sc-pop--big', Boolean( big ) );
	element.hidden = false;
	game.pops.push( { element, x, y, life: POP_TIME } );
	elements.said.textContent = text;
}

function movePops( step ) {
	for ( const item of game.pops ) {
		item.life -= step;
		item.y += ( POP_RISE / POP_TIME ) * step;
		if ( item.life <= 0 ) {
			item.element.hidden = true;
		}
	}
	game.pops = game.pops.filter( ( item ) => item.life > 0 );
}

function placePops() {
	for ( const item of game.pops ) {
		// Kept on the stage, and stepped a whole art pixel at a time.
		const x = Math.max( 30, Math.min( stage.width - 30, layout.cx + Math.round( item.x ) ) );
		const spot = toCss( x, Math.round( stage.height - ( item.y - game.camY ) ) );
		item.element.style.transform = `translate(${ Math.round( spot.left ) }px, ${ Math.round( spot.top ) }px) translate(-50%, -100%)`;
	}
}

/** Shows a line of coaching for a while, or until cleared. */
function say( text, seconds = 0 ) {
	if ( elements.hint.textContent !== text ) {
		elements.hint.textContent = text;
	}
	elements.hint.hidden = ! text;
	game.hintFor = seconds;
	placeHint();
}

/** Keeps the coaching in the open air under the cat on the yarn, wherever the camera is. */
function placeHint() {
	if ( ! elements.hint.hidden ) {
		const y = stage.height - ( game.run.hangY - game.camY ) + 30;
		elements.hint.style.top = `${ Math.round( toCss( 0, Math.min( y, stage.height - 40 ) ).top ) }px`;
	}
}

/**
 * Redraws the hearts.
 *
 * @param {Object}  change
 * @param {boolean} change.lost   A life has just gone: its heart blinks as it empties.
 * @param {boolean} change.gained One has just come back: its heart pops.
 */
function showLives( { lost = false, gained = false } = {} ) {
	const { lives } = game.run;
	[ ...elements.lives.querySelectorAll( 'svg' ) ].forEach( ( icon, index ) => {
		const empty = index >= lives;
		icon.classList.toggle( 'is-lost', empty );
		icon.classList.toggle( 'sc-going', lost && index === lives );
		icon.classList.toggle( 'sc-back', gained && index === lives - 1 );
		icon.firstElementChild.setAttribute( 'href', `../../design-system/icons.svg#${ empty ? 'heart-empty' : 'heart' }` );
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
	if ( game.bestBefore > 0 && value > game.bestBefore && ! game.passed && ! game.assisted ) {
		// The first cat has settled above the line: the line flashes, sparkles, and changes its word.
		game.passed = true;
		game.bestFlash = BEST_FLASH;
		elements[ 'best-line' ].textContent = 'New best';
		elements.said.textContent = 'New best';
		const y = game.bestBefore * RULES.unit + FIELD.cushionHeight;
		for ( let index = 0; index < ( stillness.matches ? 0 : 10 ); index++ ) {
			const x = ( ( index + 0.5 ) / 10 - 0.5 ) * stage.width;
			game.fx.push( { kind: 'spark', x, y, vx: 0, vy: 10 + ( index % 3 ) * 6, span: 0.6 + ( index % 2 ) * 0.2, life: 0.6 + ( index % 2 ) * 0.2 } );
		}
		sound.best();
	}
}

/** Puts the "Best" tag on its line, if the line is in view. */
function placeBest() {
	const tag = elements[ 'best-line' ];
	const y = stage.height - ( game.bestBefore * RULES.unit + FIELD.cushionHeight - game.camY );
	const show = game.bestBefore > 0 && game.mode !== 'title' && y > layout.hudBottom + 8 && y < stage.height - 4;
	tag.hidden = ! show;
	if ( show ) {
		tag.style.transform = `translateY(${ Math.round( toCss( 0, y ).top - tag.offsetHeight - 2 ) }px)`;
	}
}

/** The tower is going: slow motion, and nothing left to pause. */
function endRun() {
	if ( game.mode !== 'playing' ) {
		return;
	}
	game.mode = 'ending';
	game.endClock = 0;
	game.owed = 0;
	say( '' );
	elements.pause.hidden = true;
}

/** Turns what happened in the run this step into sights and sounds. */
function readEvents() {
	const { run } = game;
	try {
		for ( const event of run.events ) {
			const effect = effectsOf( event, { still: stillness.matches, firstRun: game.bestBefore === 0, fallen: run.fallen } );
			for ( const item of effect.puffs ) {
				game.fx.push( { ...item, life: item.span } );
			}
			for ( const [ name, value ] of effect.sounds ) {
				sound[ name ]?.( value );
			}
			if ( effect.clearHint && game.hintFor === 0 ) {
				say( '' );
			}
			if ( effect.pop ) {
				pop( effect.pop );
			}
			if ( effect.lives ) {
				showLives( effect );
			}
			if ( effect.announce ) {
				elements.said.textContent = effect.announce;
			}
			if ( effect.trot && game.camY > 12 && ! stillness.matches ) {
				// The floor is out of sight, so the cat is shown landing on its feet another way.
				const { dir } = effect.trot;
				game.trotters.push( { ...effect.trot, wait: TROT_AFTER, x: layout.cx + dir * 10 } );
			}
			if ( effect.say ) {
				say( effect.say.text, effect.say.seconds );
			}
			if ( effect.collapse ) {
				endRun();
			}
		}
	} finally {
		// Whatever went wrong, the same events must not be read again next frame.
		run.events.length = 0;
	}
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
		game.fx.push( { kind: 'zed', x: body.x + sway( game.run, body.y ) + cat.face * ( body.hw - 4 ), y: body.y + body.hh + 3, vx: 3, vy: 9, span: 1.1, life: 1.1 } );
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
		if ( run.ended && game.mode === 'playing' ) {
			// The run itself says it is over. This does not depend on any effect having been read.
			endRun();
		}
		showHeight();
		dream( step );
		purr.tick( step, run.cats.filter( ( cat ) => cat.state === 'asleep' ).length );
		music.tick( step );
	} else {
		// The collapse, in slow motion at first. The cats go on walking off behind the result.
		game.endClock += step;
		const still = stillness.matches;
		const pace = still ? 1 : game.endClock < SLOW_FOR ? SLOW : game.endClock < SLOW_FOR + HALF_FOR ? 0.6 : 1;
		game.owed += pace;
		while ( game.owed >= 1 ) {
			game.owed -= 1;
			advance( run );
			readEvents();
		}
		if ( game.mode === 'ending' && game.endClock >= ( still ? RESULT_AFTER_STILL : RESULT_AFTER ) ) {
			finish();
		}
	}
	moveEffects( step );
	moveCamera( step );
	movePops( step );
	for ( const cat of game.trotters ) {
		cat.wait -= step;
		if ( cat.wait <= 0 ) {
			cat.x += cat.dir * TROT_PACE * step;
		}
	}
	game.trotters = game.trotters.filter( ( cat ) => cat.x > -30 && cat.x < stage.width + 30 );
	game.bestFlash = Math.max( 0, game.bestFlash - step );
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
	const view = {
		p: palette,
		width: stage.width,
		height: stage.height,
		cx: layout.cx,
		camY: Math.round( game.camY ),
		run: game.run,
		time,
		perch: layout.perch,
		fx: game.fx,
		best: game.bestBefore * RULES.unit,
		bestFlash: game.bestFlash,
		trotters: game.trotters,
		still: stillness.matches,
	};
	if ( onTitle ) {
		// The room shows only in the band the title keeps clear, with plain ground
		// behind the words, and the pile is drawn at twice the size where there is room.
		const { ctx } = stage;
		const zone = stage.rect( elements[ 'title-art' ] );
		const scale = zone.height >= TITLE_ROOM * 3 ? 3 : zone.height >= TITLE_ROOM * 2 ? 2 : 1;
		ctx.fillStyle = palette.void;
		ctx.fillRect( 0, 0, stage.width, stage.height );
		ctx.fillStyle = palette.haze;
		ctx.fillRect( 0, zone.y - 1, stage.width, zone.height + 2 );
		ctx.save();
		ctx.beginPath();
		ctx.rect( 0, zone.y, stage.width, zone.height );
		ctx.clip();
		ctx.translate( 0, zone.y );
		ctx.scale( scale, scale );
		drawScene( ctx, {
			...view,
			width: Math.ceil( stage.width / scale ),
			height: Math.ceil( zone.height / scale ),
			cx: Math.floor( stage.width / scale / 2 ),
			camY: -FLOOR_ROOM,
			perch: null,
			fx: [],
			best: 0,
			trotters: [],
		} );
		ctx.restore();
	} else {
		drawScene( stage.ctx, view );
	}
	placeBest();
	placeHint();
	placePops();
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
		pops: [],
		trotters: [],
		passed: false,
		bestFlash: 0,
		endClock: 0,
		owed: 0,
	} );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.pause.hidden = false;
	document.querySelectorAll( '.sc-pop' ).forEach( ( item ) => ( item.hidden = true ) );
	elements.height.textContent = 0;
	// What was last said belongs to the run that is over.
	elements.said.textContent = '';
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
	say( '' );
	// The score is in the result now; the HUD would only repeat it.
	elements.hud.hidden = true;
	// Short of the best, the gap is the thing to know: it is what the next run is for.
	const short = game.bestBefore - score;
	elements[ 'result-title' ].textContent = isBest ? 'New best' : short > 0 ? `${ short } short` : game.run.cause === 'lean' ? 'Toppled' : 'Nap over';
	elements[ 'result-height' ].textContent = score;
	elements[ 'result-best' ].textContent = game.best;
	if ( ! isBest ) {
		// A run the bot or the debug hook helped passed the line without setting a best.
		elements[ 'best-line' ].textContent = `Best ${ game.bestBefore }`;
	}
	game.resultAt = performance.now();
	elements.result.showModal();
	game.resultTall = window.innerHeight - elements.result.getBoundingClientRect().top;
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
	if ( resume() || game.mode !== 'playing' || game.autoplay || game.run.time < START_GUARD ) {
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
			game.assisted = true;
			for ( let left = seconds; left > 0; left -= 1 / 60 ) {
				update( 1 / 60 );
			}
		},
		heightOf,
	} );
}

loop.start();
