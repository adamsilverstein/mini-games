/**
 * Tide Pool: the shell around the run. This file owns the screens, the
 * thumb, the HUD, the coaching line and the little effects; the rules live
 * in sim.js and the drawing in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, WORLD, SIZES, CRAB, SHELL_NAMES, clock } from './rules.js';
import { createRun, resizeRun, advance, setHold, dash, stageOf, hopLength, sheltered, shadowEta, biteBonus, forceWave, forceGull, fillMeter, setSize, seeded } from './sim.js';
import { createBot, PROFILES, HABITS } from './bot.js';

// Every player the checks use can be watched in the page with ?bot=NAME.
const BOTS = { ...PROFILES, ...HABITS };
import { createThumb, TAP_TIME } from './input.js';
import { usePalette, drawScene, drawTitleArt } from './render.js';
import { sound, music } from './audio.js';

const SHELL_KEY = 'mg-tide-pool-best-shell';
const TIME_KEY = 'mg-tide-pool-best-time';

// How long a line of coaching stays up.
const HINT_TIME = 2.8;
// A beat between the end of the run and the result, so the ending can be seen.
const WIN_BEAT = 1.3;
const LOSE_BEAT = 0.4;
// The result ignores taps for a moment, so a frantic last tap does not dismiss it.
const RESULT_GUARD = 500;

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';

const elements = Object.fromEntries(
	[ 'game', 'hud', 'grow-stat', 'grow-label', 'grow', 'lives', 'pause', 'hint', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'music', 'result', 'result-title', 'result-label', 'result-value', 'result-best' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);

const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );

onLook( () => {
	const palette = readPalette();
	usePalette( palette );
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

// Set when the stage changes size, so the pool is placed again.
let resized = true;
const stage = createStage( elements.game, { onResize: () => ( resized = true ) } );

const read = ( key ) => {
	try {
		return Number( localStorage.getItem( key ) ) || 0;
	} catch {
		return 0;
	}
};

const write = ( key, value ) => {
	try {
		localStorage.setItem( key, value );
	} catch {}
};

const game = {
	// title, playing, paused, ready (waiting for a press after a pause), ending or result.
	mode: 'title',
	run: createRun( { seed: 3 } ),
	bot: null,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	profile: BOTS[ query.get( 'bot' ) ] ? query.get( 'bot' ) : 'average',
	// Set once the debug hook has helped a run, so it cannot set a best.
	assisted: false,
	// The debug hook can stop the pool without a dialog over it.
	frozen: false,
	bestShell: read( SHELL_KEY ),
	bestTime: read( TIME_KEY ),
	// Whether this run gets the lines of coaching, and which have been said.
	coach: false,
	said: new Set(),
	hintFor: 0,
	// How much the line on show matters: a gull line is not replaced by a lesser one.
	hintRank: 0,
	// Seconds for which the line on show may only be replaced by a gull's.
	hintGuard: 0,
	// The rank a line needs to replace the one on show while that guard lasts.
	hintGuardRank: 0,
	// A tide line waiting for a gull to pass, the gull's being the urgent one.
	tideLine: '',
	// Seconds left of the little hop after a danger has passed, and of the
	// shake of the head at a bite it may not take yet.
	pop: 0,
	refuse: 0,
	effects: [],
	shake: 0,
	ending: 0,
	tuckHeard: false,
	resultAt: 0,
	hud: { value: -1, lives: -1, full: null, near: null },
};

// Where the pool sits on the canvas, and how tall a new one would be.
const view = { x: 0, y: 0 };
let poolHeight = WORLD.baseHeight;
// How far below the pool's top edge shells must keep to clear the line of
// coaching at this screen size: measured from the line itself.
let headroom = WORLD.headroom;
const LONGEST_LINE = 'Too big to tuck. Hide in the weeds.';

/** Places the pool under the HUD, as tall as the screen allows. */
function measure() {
	const hud = stage.rect( elements.hud );
	// The HUD has no box while the title is up; it is about this tall.
	const top = hud.height ? hud.y + hud.height + 2 : Math.round( ( 78 * stage.width ) / ( elements.game.clientWidth || 1 ) );
	const room = stage.height - top - 3;
	poolHeight = Math.max( WORLD.minHeight, Math.min( WORLD.maxHeight, room ) );
	if ( game.mode !== 'title' && game.run.mode === 'play' ) {
		// A screen turned or resized mid-run: the pool and everything in it
		// are refitted to the new height, rather than left under the HUD.
		resizeRun( game.run, poolHeight, headroom );
	}
	const tall = game.mode === 'title' ? poolHeight : game.run.height;
	view.x = Math.floor( ( stage.width - WORLD.width ) / 2 );
	// A screen too short for the pool keeps its bottom edge in view.
	view.y = room >= tall ? top + Math.floor( ( room - tall ) / 2 ) : stage.height - tall - 3;
	const box = elements.game.getBoundingClientRect();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	const perPixel = box.height / stage.height;
	elements.hint.style.top = `${ Math.round( box.top - frame.top + ( view.y + 6 ) * perPixel ) }px`;
	// The line keeps inside the pool's width, wrapping if it must.
	const side = Math.max( 0, Math.round( box.left - frame.left + ( view.x + 4 ) * perPixel ) );
	elements.hint.style.left = `${ side }px`;
	elements.hint.style.right = `${ side }px`;
	// How tall the longest line stands here, one line or wrapped to two:
	// shells keep below it, with room for half a shell.
	const probe = elements.hint.cloneNode();
	probe.removeAttribute( 'id' );
	probe.hidden = false;
	probe.style.visibility = 'hidden';
	probe.textContent = LONGEST_LINE;
	elements.hint.after( probe );
	const lineBottom = 6 + probe.offsetHeight / perPixel;
	probe.remove();
	const wanted = Math.max( WORLD.headroom, Math.ceil( lineBottom + 12 ) );
	if ( wanted !== headroom ) {
		headroom = wanted;
		if ( game.mode !== 'title' && game.run.mode === 'play' ) {
			resizeRun( game.run, game.run.height, headroom );
		}
	}
	// Whether the pool no longer fits under the HUD.
	return room < tall;
}

/*
 * Effects: bubbles, sparks and splashes, in pool coordinates.
 */

function effect( kind, x, y, { vx = 0, vy = 0, span = 0.5, pull = 0, ...more } = {} ) {
	if ( game.effects.length < 160 ) {
		game.effects.push( { kind, x, y, vx, vy, span, life: span, pull, ...more } );
	}
}

function burst( kind, x, y, count, speed, options = {} ) {
	if ( stillness.matches ) {
		count = Math.min( count, 3 );
	}
	for ( let index = 0; index < count; index++ ) {
		const turn = ( index / count ) * Math.PI * 2 + 0.4;
		effect( kind, x, y, { vx: Math.cos( turn ) * speed, vy: Math.sin( turn ) * speed, span: 0.35 + ( index % 3 ) * 0.12, bright: index % 2 === 0, ...options } );
	}
}

function moveEffects( step ) {
	for ( const item of game.effects ) {
		item.life -= step;
		item.vy += item.pull * step;
		item.x += item.vx * step;
		item.y += item.vy * step;
	}
	game.effects = game.effects.filter( ( item ) => item.life > 0 );
}

// How much a line matters. One on show is only replaced by its equal or better.
const PLAIN = 1;
const GULL = 2;
const YOINK = 3;

/** Shows a tide line once no gull is about, and keeps it up for at least a second and a half. */
function sayTide() {
	if ( game.tideLine && game.run.gull.phase === 'away' ) {
		say( game.tideLine, 3.5, GULL, 1.5, YOINK );
		game.tideLine = '';
	}
}

/** Shows a line of coaching under the HUD, or clears it. */
function say( text, seconds = HINT_TIME, rank = PLAIN, guard = 0, guardRank = GULL ) {
	if ( text && game.hintFor > 0 && ( rank < game.hintRank || ( rank < game.hintGuardRank && game.hintGuard > 0 ) ) ) {
		return;
	}
	game.hintGuard = text ? guard : 0;
	game.hintGuardRank = guardRank;
	if ( elements.hint.textContent !== text ) {
		elements.hint.textContent = text;
	}
	elements.hint.hidden = ! text;
	game.hintFor = text ? seconds : 0;
	game.hintRank = text ? rank : 0;
}

/** Says a line the first few times it applies; in every run if `always`, else only in a coached one. */
function teach( key, text, times = 2, { seconds = HINT_TIME, rank = PLAIN, always = false } = {} ) {
	const count = [ ...game.said ].filter( ( item ) => item.startsWith( `${ key }/` ) ).length;
	if ( ( game.coach || always ) && count < times ) {
		game.said.add( `${ key }/${ count }` );
		say( text, seconds, rank );
	}
}

function saveShell() {
	const { crab } = game.run;
	if ( ! game.assisted && crab.size > game.bestShell ) {
		// Saved as it happens, so closing the tab mid-run keeps it.
		game.bestShell = crab.size;
		write( SHELL_KEY, crab.size );
	}
}

const HANDLERS = {
	hop( run ) {
		effect( 'dust', run.crab.x - run.crab.facing * 4, run.crab.y + 5, { vx: -run.crab.facing * 10, vy: -4, span: 0.22 } );
	},
	eat( run, event ) {
		// A bite worth more sends up more bubbles, and sparks from the third in a row.
		const bubbles = 2 + event.worth * 2;
		for ( let index = 0; index < bubbles; index++ ) {
			effect( 'bubble', event.x + ( index - bubbles / 2 ) * 3, event.y - 2, { vx: ( index - bubbles / 2 ) * 4, vy: -16 - ( index % 4 ) * 6, span: 0.45 + ( index % 4 ) * 0.1 } );
		}
		if ( event.worth > 1 ) {
			burst( 'spark', event.x, event.y - 6, 2 + event.worth * 2, 26 );
		}
		sound.eat( event.worth );
		if ( event.worth > 1 && event.kind === 'fleck' && run.crab.size >= 2 ) {
			// Kept for the second shell, when there is room for one more idea.
			teach( 'streak', 'On a roll. Bites count for more.', 1 );
		}
	},
	learned( run ) {
		// The first real hold: the same little reward as a danger survived.
		effect( 'spark', run.crab.x, run.crab.y - 16, { vy: -10, span: 0.5, bright: true } );
		burst( 'spark', run.crab.x, run.crab.y - 8, 6, 24 );
		sound.relief();
	},
	strain( run ) {
		effect( 'bang', run.crab.x + 8, run.crab.y - 22, { vy: -6, span: 0.6 } );
		effect( 'sweat', run.crab.x - 9, run.crab.y - 10, { vx: -10, vy: -12, pull: 80, span: 0.45 } );
		effect( 'sweat', run.crab.x + 9, run.crab.y - 10, { vx: 10, vy: -12, pull: 80, span: 0.45 } );
		sound.strain();
		teach( 'strain', 'Too big to tuck. Hide in the weeds.' );
	},
	outgrown( run ) {
		effect( 'bang', run.crab.x - 1, run.crab.y - 26, { vy: -5, span: 0.9 } );
		burst( 'sweat', run.crab.x, run.crab.y - 6, 5, 22, { pull: 60 } );
		sound.outgrown();
		// Up for at least a moment: only a gull's line may replace it sooner.
		say( 'Too tight. Run for the new shell.', 3.4, PLAIN, 1.5 );
	},
	waveWarn( run ) {
		sound.waveWarn();
		if ( run.crab.outgrown ) {
			teach( 'waveTight', 'Wave coming. Hide in the weeds.' );
		} else {
			teach( 'wave', 'Wave coming. Hold to tuck.', 3 );
		}
	},
	surge() {
		sound.surge();
	},
	tumble( run ) {
		burst( 'splash', run.crab.x, run.crab.y, 8, 30, { pull: 70 } );
		sound.tumble();
	},
	spill( run, event ) {
		for ( let index = 0; index < event.lost; index++ ) {
			effect( 'speck', event.x + ( index % 2 ? 6 : -6 ), event.y - 4, { vx: index % 2 ? 26 : -26, vy: -46 - index * 8, pull: 60, span: 0.7 } );
		}
		teach( 'spill', 'Dropped it.', 1, { seconds: 1.8, always: true } );
	},
	washed( run, event ) {
		effect( 'splash', event.x, event.y, { vy: -30, span: 0.35 } );
	},
	rocked( run ) {
		burst( 'splash', run.crab.x, run.crab.y + 4, 4, 18, { pull: 60 } );
	},
	sheltered( run ) {
		effect( 'splash', run.crab.x - 12, run.crab.y + 6, { vx: -22, vy: -18, pull: 70, span: 0.4 } );
		effect( 'splash', run.crab.x + 12, run.crab.y + 6, { vx: 22, vy: -18, pull: 70, span: 0.4 } );
	},
	gullWarn( run, event ) {
		sound.gull();
		// The gull's line stays up until its shadow is nearly across.
		const options = { seconds: event.warn + 1.6, rank: GULL };
		if ( run.crab.outgrown ) {
			teach( 'gullTight', 'Gull. Hide in the weeds.', 3, options );
		} else {
			teach( 'gull', 'Gull. Hold to hide.', 3, options );
		}
	},
	relief( run ) {
		effect( 'spark', run.crab.x, run.crab.y - 16, { vy: -10, span: 0.4, bright: true } );
		effect( 'bubble', run.crab.x + 4, run.crab.y - 8, { vy: -18, span: 0.5 } );
		game.pop = 0.3;
		sound.relief();
		teach( 'relief', 'Phew.', 2, { seconds: 1.4, rank: GULL, always: true } );
	},
	yoink( run, event ) {
		game.shake = stillness.matches ? 0 : 0.18;
		burst( 'splash', run.crab.x, run.crab.y, 6, 26, { pull: 70 } );
		sound.yoink();
		if ( event.free ) {
			// Say what would have worked: a crab that cannot tuck is told of the weeds.
			say( event.outgrown ? 'Close one. Hide in the weeds.' : 'Close one. Hold to hide.', 4, YOINK );
		} else {
			say( run.lives > 0 ? 'Yoink.' : 'Yoink. Off you go.', 1.8, YOINK );
		}
	},
	dropped( run ) {
		burst( 'dust', run.crab.x, run.crab.y + 4, 6, 20 );
		sound.dropped();
	},
	swap( run, event ) {
		burst( 'spark', event.x, event.y - 6, 10, 34 );
		saveShell();
		if ( event.size < SIZES ) {
			sound.swap();
			say( `A ${ SHELL_NAMES[ event.size ].toLowerCase() }. Roomy.`, 2.2 );
		} else {
			sound.win();
			say( '' );
		}
	},
	held( run, event ) {
		effect( 'bang', event.x + 8, event.y - 20, { vy: -5, span: 0.7, danger: true } );
		sound.held();
		teach( 'held', 'Stuck. Tap to wriggle free.' );
	},
	wriggle( run ) {
		effect( 'dust', run.crab.x - 6, run.crab.y, { vx: -14, vy: -6, span: 0.2 } );
		effect( 'dust', run.crab.x + 6, run.crab.y, { vx: 14, vy: -6, span: 0.2 } );
	},
	tideGoing() {
		sound.waveWarn();
		game.tideLine = 'The tide is going out.';
	},
	tideLow() {
		sound.waveWarn();
		game.tideLine = 'Nearly dry. Hurry.';
	},
	notYet( run, event ) {
		// The bite that would fill the meter is being left. The crab shakes
		// its head every time; the reason is said the first two times.
		game.refuse = 0.45;
		sound.strain();
		const lines = { gull: 'Not yet. Gull first.', wave: 'Not yet. Wave first.', breath: 'Not yet. Catch your breath.' };
		teach( `notYet-${ event.why }`, lines[ event.why ], 2, { seconds: 2, always: true } );
	},
	rival( run, event ) {
		effect( 'bang', Math.max( 8, Math.min( WORLD.width - 10, event.x ) ), Math.max( 12, Math.min( run.height - 20, event.y - 18 ) ), { span: 1.1 } );
		sound.rival();
		teach( 'rival', 'A rival wants that shell.', 1 );
	},
	stolen( run, event ) {
		burst( 'dust', event.x, event.y, 6, 18 );
		sound.stolen();
		say( 'Snatched. Take the other one.', 2.4 );
	},
};

/** Turns what the run reports into sound, effects and coaching. */
function readEvents() {
	const { run } = game;
	// Emptied first, so the list drains whatever a handler does.
	const events = run.events.splice( 0 );
	for ( const event of events ) {
		try {
			HANDLERS[ event.type ]?.( run, event );
		} catch ( error ) {
			console.error( `Tide pool: the "${ event.type }" event failed`, error );
		}
	}
}

function showHud() {
	const { run } = game;
	const { crab } = run;
	const need = stageOf( run ).need;
	const value = crab.ripe || crab.size >= SIZES ? 1 : crab.food / need;
	const { hud } = game;
	if ( value !== hud.value ) {
		hud.value = value;
		elements.grow.style.setProperty( '--value', value );
		elements.grow.setAttribute( 'aria-valuemax', need );
		elements.grow.setAttribute( 'aria-valuenow', crab.ripe ? need : crab.food );
	}
	// One bite to go: the last pip of the meter blinks.
	const near = ! crab.ripe && crab.size < SIZES && need - crab.food <= 1 + biteBonus( crab );
	if ( near !== hud.near ) {
		hud.near = near;
		elements[ 'grow-stat' ].classList.toggle( 'is-near', near );
		elements.grow.style.setProperty( '--pip', 1 / need );
	}
	const full = crab.outgrown;
	if ( full !== hud.full ) {
		hud.full = full;
		elements[ 'grow-stat' ].classList.toggle( 'is-full', full );
		elements[ 'grow-label' ].textContent = full ? 'Too tight' : 'Grow';
	}
	if ( crab.size >= SIZES && ! hud.home ) {
		hud.home = true;
		elements[ 'grow-label' ].textContent = 'Home';
	}
	if ( run.lives !== hud.lives ) {
		hud.lives = run.lives;
		elements.lives.setAttribute( 'aria-label', `${ run.lives } of ${ CRAB.lives } lives` );
		[ ...elements.lives.children ].forEach( ( icon, index ) => {
			const lost = index >= run.lives;
			icon.classList.toggle( 'is-lost', lost );
			icon.firstElementChild.setAttribute( 'href', `../../design-system/icons.svg#${ lost ? 'heart-empty' : 'heart' }` );
		} );
	}
}

function update( step ) {
	const { run } = game;
	if ( game.mode === 'ending' ) {
		moveEffects( step );
		if ( run.mode === 'won' && ! stillness.matches && Math.floor( game.ending * 12 ) !== Math.floor( ( game.ending - step ) * 12 ) ) {
			// Sparks round the big crab that render.js draws for a win.
			effect( 'spark', WORLD.width / 2 + ( ( game.ending * 197 ) % 90 ) - 45, run.height * 0.3 - 10 - ( ( game.ending * 161 ) % 60 ), { vy: -14, span: 0.6, bright: Math.floor( game.ending * 12 ) % 2 === 0 } );
		}
		game.ending -= step;
		if ( game.ending <= 0 ) {
			finish();
		}
		return;
	}
	if ( game.mode === 'result' ) {
		moveEffects( step );
		return;
	}
	if ( game.mode !== 'playing' || game.frozen ) {
		return;
	}
	if ( game.autoplay ) {
		game.bot( run );
	}
	advance( run, step );
	readEvents();
	moveEffects( step );
	music.tick( step );
	game.shake = Math.max( 0, game.shake - step );
	game.pop = Math.max( 0, game.pop - step );
	game.refuse = Math.max( 0, game.refuse - step );

	const { crab } = run;
	// The tuck is heard only once the press has outlasted a tap.
	if ( crab.tucked && crab.heldFor >= TAP_TIME && ! game.tuckHeard ) {
		game.tuckHeard = true;
		sound.tuck();
	} else if ( ! crab.tucked ) {
		game.tuckHeard = false;
	}
	if ( crab.outgrown && ! stillness.matches && Math.floor( run.time * 3 ) !== Math.floor( ( run.time - step ) * 3 ) && crab.state !== 'swap' ) {
		effect( 'sweat', crab.x + ( Math.floor( run.time * 3 ) % 2 ? 9 : -9 ), crab.y - 12, { vy: -8, pull: 70, span: 0.4 } );
	}
	game.hintGuard = Math.max( 0, game.hintGuard - step );
	sayTide();
	if ( game.hintFor > 0 ) {
		game.hintFor -= step;
		if ( game.hintFor <= 0 ) {
			say( '' );
		}
	}
	if ( run.mode !== 'play' ) {
		game.mode = 'ending';
		game.ending = run.mode === 'won' ? WIN_BEAT : LOSE_BEAT;
		// Nobody is left to race.
		run.rival = null;
		letGo();
		if ( run.mode === 'won' ) {
			burst( 'spark', WORLD.width / 2, run.height * 0.3 - 20, 14, 60 );
		}
	}
}

function render( time ) {
	const { ctx, width, height } = stage;
	if ( resized ) {
		resized = false;
		// A screen turned or shrunk mid-run can leave the pool under the HUD:
		// stop there, so nothing happens that cannot be seen.
		if ( measure() && game.mode === 'playing' && ! game.autoplay ) {
			pause();
		}
	}
	const onTitle = game.mode === 'title';
	const shaken = game.shake > 0 ? { x: view.x + ( Math.floor( time * 30 ) % 2 ? 1 : -1 ), y: view.y } : view;
	drawScene( ctx, {
		width,
		height,
		view: shaken,
		run: game.run,
		effects: game.effects,
		time,
		still: stillness.matches,
		bare: onTitle,
		pop: game.pop,
		refuse: game.refuse,
		// How far down the pool the line of coaching reaches, so that a
		// shell's marker can step out from under it.
		hintBottom: elements.hint.hidden ? 0 : Math.ceil( ( ( elements.hint.offsetTop + elements.hint.offsetHeight - elements.game.getBoundingClientRect().top + elements.game.closest( '.mg-game' ).getBoundingClientRect().top ) * stage.height ) / elements.game.clientHeight ) - view.y + 2,
		// Until a first-timer has held once, a ring on the crab shows where to press when something is coming.
		ring: game.mode === 'playing' && game.run.lesson && ! game.run.crab.tuckedOnce && ! game.run.crab.outgrown && ( game.run.wave.phase === 'warn' || game.run.gull.phase !== 'away' ),
	} );
	if ( onTitle ) {
		drawTitleArt( ctx, stage.rect( elements[ 'title-art' ] ), time, stillness.matches );
	} else {
		showHud();
	}
}

const loop = createLoop( { update, render, step: STEP } );

function start() {
	const seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) : Date.now() % 2147483647;
	elements.title.hidden = true;
	elements.hud.hidden = false;
	game.mode = 'playing';
	// Measured with the HUD showing, so the pool is as tall as it can be.
	measure();
	Object.assign( game, {
		// A first-timer is shown the wave, and how to tuck, before the gull comes.
		// And someone who has been far before starts with a few bites in the meter.
		run: createRun( { seed, height: poolHeight, lesson: game.bestShell < 2, head: game.bestShell >= 3 ? 4 : 0, headroom } ),
		bot: createBot( BOTS[ game.profile ], seeded( seed + 1 ) ),
		// A chosen seed is help too: the run can be learned.
		assisted: game.autoplay || ( DEBUG && query.has( 'seed' ) ),
		coach: game.bestShell < 3,
		said: new Set(),
		effects: [],
		shake: 0,
		ending: 0,
		tuckHeard: false,
		hud: { value: -1, lives: -1, full: null, near: null },
		pop: 0,
		refuse: 0,
		hintFor: 0,
		hintRank: 0,
		hintGuard: 0,
		tideLine: '',
	} );
	measure();
	thumb.reset();
	music.rewind();
	// The one line until the first wave shows: nothing else is said before then.
	say( game.coach ? 'Tap to scuttle. Eat the bright bits.' : '', 30 );
	// Focus left on a button would let the space bar press it mid-run.
	document.activeElement?.blur?.();
	sfx.confirm();
}

function showBest() {
	const tag = elements[ 'best-title' ];
	if ( game.bestTime ) {
		tag.textContent = `Best ${ clock( game.bestTime ) }`;
	} else if ( game.bestShell > 1 ) {
		tag.textContent = `Best shell ${ game.bestShell } of ${ SIZES }`;
	}
	tag.hidden = ! game.bestTime && game.bestShell < 2;
}

function finish() {
	const { run } = game;
	const won = run.mode === 'won';
	let fastest = false;
	saveShell();
	if ( won && ! game.assisted && ( ! game.bestTime || run.wonTime < game.bestTime ) ) {
		fastest = game.bestTime > 0;
		// Kept to the tenth below, so it never shows a second more than the run did.
		game.bestTime = Math.floor( run.wonTime * 10 ) / 10;
		write( TIME_KEY, game.bestTime );
	}
	game.mode = 'result';
	say( '' );
	// Lost on the very last dash: say so.
	const close = ! won && run.crab.outgrown && run.crab.size === SIZES - 1;
	let title = 'Yoinked';
	if ( won ) {
		title = fastest ? 'Fastest yet' : 'Home at last';
	} else if ( run.stranded ) {
		// The tide went out before a home was found.
		title = 'Tide is out';
	} else if ( close ) {
		title = 'So close';
	}
	elements[ 'result-title' ].textContent = title;
	// A win is measured in time and a loss in shells, best alongside, never mixed.
	elements[ 'result-label' ].textContent = won ? 'Time' : 'Shell';
	elements[ 'result-value' ].textContent = won ? clock( run.wonTime ) : `${ run.crab.size } of ${ SIZES }`;
	// A helped run saves nothing, so with no best on record it shows none.
	elements[ 'result-best' ].textContent = won ? ( game.bestTime ? clock( game.bestTime ) : game.assisted ? 'None' : clock( run.wonTime ) ) : `${ Math.max( run.crab.size, game.bestShell ) } of ${ SIZES }`;
	showBest();
	game.resultAt = performance.now();
	elements.result.showModal();
	if ( ! won ) {
		sound.lose();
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
 * Controls. One thumb, anywhere on the pool: a press tucks the crab into its
 * shell at once and holds it there; a quick tap sends it hopping to where the
 * tap landed. Space holds and the arrow keys hop, for a keyboard.
 */

const thumb = createThumb();
const now = () => performance.now() / 1000;

function act( actions ) {
	for ( const action of actions ) {
		if ( action.type === 'hold' ) {
			setHold( game.run, action.on );
		} else if ( game.mode === 'playing' ) {
			dash( game.run, action.x, action.y );
		}
	}
}

function letGo() {
	act( thumb.reset() );
	setHold( game.run, false );
}

/** After a pause the pool waits for one more press, which starts it again. */
function resume() {
	if ( game.mode !== 'ready' ) {
		return false;
	}
	game.mode = 'playing';
	say( '' );
	return true;
}

document.addEventListener( 'pointerdown', ( event ) => {
	// Nothing on or above the HUD is a tap on the pool.
	if ( event.target.closest( 'button, dialog, label, a' ) || game.autoplay || event.clientY < elements.hud.getBoundingClientRect().bottom ) {
		return;
	}
	// The press that ends a pause holds, so the crab comes back tucked and
	// safe, but it is never a tap: nothing dashes by surprise.
	const quiet = resume();
	if ( game.mode !== 'playing' ) {
		return;
	}
	const point = stage.point( event );
	act( thumb.down( event.pointerId, point.x - view.x, point.y - view.y, now(), { x: event.clientX, y: event.clientY }, quiet ) );
} );

document.addEventListener( 'pointermove', ( event ) => thumb.move( event.pointerId, { x: event.clientX, y: event.clientY } ) );
document.addEventListener( 'pointerup', ( event ) => act( thumb.up( event.pointerId, now() ) ) );
document.addEventListener( 'pointercancel', ( event ) => act( thumb.cancel( event.pointerId ) ) );
// A long press must not bring up a menu over the pool.
elements.game.addEventListener( 'contextmenu', ( event ) => event.preventDefault() );

const HOPS = { ArrowUp: [ 0, -1 ], KeyW: [ 0, -1 ], ArrowDown: [ 0, 1 ], KeyS: [ 0, 1 ], ArrowLeft: [ -1, 0 ], KeyA: [ -1, 0 ], ArrowRight: [ 1, 0 ], KeyD: [ 1, 0 ] };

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
	const hop = HOPS[ event.code ];
	if ( event.code !== 'Space' && ! hop ) {
		return;
	}
	event.preventDefault();
	if ( event.repeat || game.autoplay ) {
		return;
	}
	const resumed = resume();
	if ( event.code === 'Space' ) {
		setHold( game.run, true );
	} else if ( ! resumed ) {
		const { crab } = game.run;
		const reach = hopLength( game.run ) * 1.5;
		dash( game.run, crab.x + hop[ 0 ] * reach, crab.y + hop[ 1 ] * reach );
	}
} );

document.addEventListener( 'keyup', ( event ) => {
	if ( event.code === 'Space' && ! thumb.isDown() ) {
		setHold( game.run, false );
	}
} );

elements.play.addEventListener( 'click', start );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
elements.paused.addEventListener( 'close', () => {
	// The pool waits for the next press, so nothing happens while the thumb
	// is on its way back. The bot needs no such beat.
	game.mode = game.autoplay ? 'playing' : 'ready';
	resized = true;
	document.activeElement?.blur?.();
	if ( game.mode === 'ready' ) {
		say( 'Press to go on.', 999 );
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
// A result is only left by playing again, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements.result.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
	if ( performance.now() - game.resultAt < RESULT_GUARD ) {
		event.preventDefault();
	}
} );
// One tap anywhere plays again: the title, the numbers, the padding and the
// pool behind all count.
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
window.addEventListener( 'blur', letGo );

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
 * needs ?debug=1 in the address. With it, ?seed=7 fixes the run, ?autoplay=1
 * lets a bot play and ?bot=sharp, average or sloppy picks which. A run the
 * hook has helped never sets a best.
 */
const snapshot = () => {
	const { run } = game;
	const { crab, wave, gull, rival } = run;
	const round = ( value ) => Math.round( value * 100 ) / 100;
	return {
		mode: game.mode,
		seed: run.seed,
		time: round( run.time ),
		result: run.mode,
		tide: run.tide,
		stranded: run.stranded,
		lives: run.lives,
		shell: crab.size,
		food: crab.food,
		need: stageOf( run ).need,
		streak: crab.streak,
		tuckedOnce: crab.tuckedOnce,
		ripe: crab.ripe,
		waiting: crab.waiting,
		heldBack: crab.heldBack,
		outgrown: crab.outgrown,
		crab: { x: round( crab.x ), y: round( crab.y ), state: crab.state, holding: crab.holding, tucked: crab.tucked, sheltered: sheltered( run, crab.x, crab.y ), grace: round( crab.grace ) },
		wave: { phase: wave.phase, in: round( wave.at - run.time ), front: round( wave.front ), count: wave.count },
		gull: { phase: gull.phase, in: round( gull.at - run.time ), dir: gull.dir, pos: round( gull.pos ), eta: gull.phase === 'away' ? null : round( shadowEta( run, crab ) ), count: gull.count },
		shells: run.shells.map( ( shell ) => ( { size: shell.size, x: round( shell.x ), y: round( shell.y ) } ) ),
		bites: run.food.map( ( item ) => ( { kind: item.kind, x: round( item.x ), y: round( item.y ) } ) ),
		rocks: run.rocks.map( ( rock ) => ( { ...rock } ) ),
		anemones: run.anemones.map( ( item ) => ( { x: round( item.x ), y: round( item.y ), open: run.time >= item.opensAt } ) ),
		rival: rival ? { x: round( rival.x ), y: round( rival.y ), state: rival.state } : null,
		pool: { width: run.width, height: run.height, x: view.x, y: view.y, headroom: run.headroom },
		stats: { ...run.stats, losses: run.stats.losses.length, stages: run.stats.stages.length, gulls: run.stats.gulls.length, waves: run.stats.waves.length },
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		best: { shell: game.bestShell, time: game.bestTime },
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
		change( ...values );
		return true;
	};
	Object.assign( window.__game, {
		/** Puts the crab in the shell of this size (1 to 4), at the start of that stage. */
		setShell: helped( ( size ) => setSize( game.run, size ) ),
		/** Fills the growth meter, so the crab is outgrown. */
		fill: helped( () => fillMeter( game.run ) ),
		/** Brings the next wave on now, foam line first. */
		wave: helped( () => forceWave( game.run ) ),
		/** Announces a gull pass now. */
		gull: helped( () => forceGull( game.run ) ),
		/** A tap at a point in the pool, in pool units. */
		tap: helped( ( x, y ) => dash( game.run, x, y ) ),
		/** Presses or lifts the thumb. */
		hold: helped( ( on ) => setHold( game.run, on ) ),
		/** Puts this many bites in the meter, short of filling it. */
		setFood: helped( ( bites ) => ( game.run.crab.food = Math.max( 0, Math.min( stageOf( game.run ).need - 1, bites ) ) ) ),
		/** Moves the run's clock, to bring the tide on: seconds since the start. */
		setTime: helped( ( seconds ) => ( game.run.time = seconds ) ),
		/** Turns a bot on or off: 'sharp', 'average' or 'sloppy'. */
		setAutoplay( on, profile = game.profile ) {
			game.autoplay = Boolean( on );
			game.assisted ||= game.autoplay;
			if ( BOTS[ profile ] ) {
				game.profile = profile;
			}
			game.bot = createBot( BOTS[ game.profile ], seeded( game.run.seed + 1 ) );
			letGo();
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
		/** Stops the pool where it is, with nothing drawn over it, or lets it go on. */
		freeze( on = true ) {
			game.assisted = true;
			game.frozen = Boolean( on );
		},
	} );
}

loop.start();
