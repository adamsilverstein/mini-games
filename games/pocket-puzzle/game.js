/**
 * Pocket puzzle: a pool puzzle. Sink every ball within the shot limit.
 *
 * This file is the shell: screens, turns, scoring, storage and the frame
 * loop. The table itself lives in physics.js, drawing in render.js, pulls
 * and keys in input.js, sound in audio.js, and the puzzles in puzzles.js.
 *
 * Scoring: the solver's shortest answer for a table is its "best". The player
 * gets best + 1 shots, and earns a star for clearing in best. A scratch costs
 * one extra shot.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import {
	DIR_X,
	DIR_Y,
	EVENT_BALL,
	EVENT_CUSHION,
	POCKETS,
	POWERS,
	RADIUS,
	cloneState,
	copyState,
	createState,
	preview,
	respotCue,
	settle,
	step,
	strike,
	wrapAngle,
} from './physics.js';
import { PACK } from './puzzles.js';
import { fitTable, paintAim, paintBall, paintBurst, paintCue, paintDrag, paintHush, paintLock, paintPocketPulse, paintTable, toX, toY } from './render.js';
import { CANCEL_RADIUS, angleToward, createInput, holdToRepeat } from './input.js';
import * as audio from './audio.js';

const TIER_ORDER = [ 'easy', 'medium', 'hard' ];
const DAY = 86400000;
const FIRST_DAY = Date.UTC( 2026, 11, 1 ); // Daily puzzle 1.
const STEPS_PER_FRAME = 2; // Physics runs at 120 steps a second, the loop at 60.
const SLOW = 0.3; // Speed of the last ball's final approach.
const SLOW_REACH = 15; // Table units from the pocket at which that starts.
const SETTLE_FRAMES = 24; // A beat after the balls stop, so a drop can finish.
const DROP_FRAMES = 12;
const PULSE_FRAMES = 9;
const BURST_FRAMES = 48;

const params = new URLSearchParams( location.search );
const DEBUG = params.get( 'debug' ) === '1';
const reducedMotion = matchMedia( '(prefers-reduced-motion: reduce)' );
const onItsSide = matchMedia( '(orientation: landscape) and (max-height: 30rem)' );

const elements = Object.fromEntries(
	[
		'game', 'stage', 'hud', 'shots', 'balls', 'pause', 'bar', 'nudge-left', 'nudge-right', 'hint', 'power', 'bar-retry',
		'title', 'title-art', 'play-main', 'title-tag', 'title-line', 'replay-daily', 'more', 'tables', 'paused', 'paused-star', 'sound',
		'result', 'result-title', 'result-shots', 'result-note', 'result-star', 'result-streak', 'result-share', 'result-new', 'result-retry', 'result-menu', 'result-said',
	].map( ( id ) => [ id, document.getElementById( id ) ] )
);

const store = {
	get( key, fallback ) {
		try {
			const raw = localStorage.getItem( `mg-pocket-puzzle-${ key }` );
			return raw === null ? fallback : JSON.parse( raw );
		} catch {
			return fallback;
		}
	},
	set( key, value ) {
		try {
			localStorage.setItem( `mg-pocket-puzzle-${ key }`, JSON.stringify( value ) );
		} catch {}
	},
};

const mod = ( value, size ) => ( ( value % size ) + size ) % size;
const plural = ( count, word ) => `${ count } ${ word }${ count === 1 ? '' : word.endsWith( 'h' ) ? 'es' : 's' }`;

let palette = readPalette();
// The empty table is painted once and reused until the size or the look changes.
const layers = new Map();
onLook( () => {
	palette = readPalette();
	layers.clear();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

const stage = createStage( elements.game, { onResize: () => layers.clear() } );

// A focus ring belongs to keyboard use; a button is only focused for someone using keys.
let usingKeys = false;
document.addEventListener( 'keydown', ( event ) => ( usingKeys = usingKeys || event.key === 'Tab' || event.key.startsWith( 'Arrow' ) ), true );
document.addEventListener( 'pointerdown', () => ( usingKeys = false ), true );

const game = {
	screen: 'title',
	mode: 'random',
	tier: 'easy',
	day: 0,
	puzzle: null,
	limit: 0,
	sim: null,
	work: null,
	ahead: null,
	home: null,
	phase: 'idle', // "aim", "rolling", "settling" or "done".
	shots: 0,
	scratches: 0,
	sunk: [], // Balls sunk on each shot of this try.
	fouls: [], // Whether each of those shots scratched.
	missed: false,
	potted: 0, // Object balls sunk by the shot in play.
	aim: { angle: 0, power: 12, locked: false },
	drag: null,
	dragBase: null,
	path: null,
	pathKey: '',
	version: 0,
	owed: 0,
	slow: false,
	slowFrames: 0,
	settle: 0,
	coast: false,
	drops: [],
	pulses: [],
	shift: null,
	rolled: null,
	lastPocket: 0,
	thrust: null,
	burst: null,
	result: null,
	attempt: [],
	previous: [],
	counted: false,
	coach: ! store.get( 'coached', false ),
	touched: false,
	flash: '',
	flashFrames: 0,
	frame: 0,
};

/* Puzzles */

function todayNumber() {
	const now = new Date();
	return Math.round( ( Date.UTC( now.getFullYear(), now.getMonth(), now.getDate() ) - FIRST_DAY ) / DAY );
}

// The first half of each tier is kept for dailies, so random play never spoils one.
const dailyCount = ( tier ) => Math.ceil( PACK[ tier ].length / 2 );

function dailyFor( day ) {
	const tier = TIER_ORDER[ mod( day, TIER_ORDER.length ) ];
	return { tier, puzzle: PACK[ tier ][ mod( Math.floor( day / TIER_ORDER.length ), dailyCount( tier ) ) ] };
}

// Random play works through the rest of the tier before repeating a table.
function randomFor( tier, avoid ) {
	const pool = PACK[ tier ].slice( dailyCount( tier ) );
	const seen = store.get( 'seen', {} );
	let played = ( Array.isArray( seen[ tier ] ) ? seen[ tier ] : [] ).filter( ( seed ) => pool.some( ( puzzle ) => puzzle.seed === seed ) );
	// Never the table just played, even when what has been seen cannot be stored.
	let fresh = pool.filter( ( puzzle ) => puzzle.seed !== avoid && ! played.includes( puzzle.seed ) );
	if ( ! fresh.length ) {
		played = [];
		fresh = pool.filter( ( puzzle ) => puzzle.seed !== avoid );
	}
	const puzzle = fresh[ Math.floor( Math.random() * fresh.length ) ] || pool[ 0 ];
	played.push( puzzle.seed );
	seen[ tier ] = played;
	store.set( 'seen', seen );
	return puzzle;
}

function ballsLeft() {
	let left = 0;
	for ( let index = 1; index < game.sim.count; index++ ) {
		left += game.sim.on[ index ];
	}
	return left;
}

const shotsLeft = () => Math.max( 0, game.limit - game.shots - game.scratches );

/* Turns */

function load( puzzle, tier, mode, day = 0 ) {
	// The player gets one more shot than the shortest answer the solver found.
	Object.assign( game, { puzzle, tier, mode, day, limit: puzzle.best + 1, attempt: [], previous: [] } );
	restart();
	elements.title.hidden = true;
	elements.hud.hidden = false;
	game.screen = 'play';
	document.activeElement?.blur();
}

function restart() {
	const balls = game.puzzle.balls.map( ( [ x, y ] ) => ( { x: x / 2, y: y / 2 } ) );
	if ( game.attempt.length ) {
		game.previous = game.attempt;
	}
	input.drop();
	Object.assign( game, {
		sim: createState( balls ),
		home: balls[ 0 ],
		phase: 'aim',
		shots: 0,
		scratches: 0,
		sunk: [],
		fouls: [],
		missed: false,
		attempt: [],
		drops: [],
		pulses: [],
		shift: new Int8Array( balls.length * 2 ),
		rolled: new Float64Array( balls.length ),
		drag: null,
		dragBase: null,
		thrust: null,
		burst: null,
		result: null,
		coast: false,
		slow: false,
		counted: false,
		touched: false,
		flashFrames: 0,
	} );
	game.work = cloneState( game.sim );
	game.ahead = cloneState( game.sim );
	elements.bar.hidden = false;
	game.version++;
	pointAim();
}

/*
 * Start each shot aimed somewhere useful. If this try has gone the same way
 * as the last one so far, the aim from that try is shown again as a place to
 * start from; otherwise the aim points at the nearest ball. Either way the
 * next pull steers it. Only a nudge locks an aim.
 */
function pointAim() {
	const { attempt, previous, sim, aim } = game;
	const sameSoFar = attempt.every( ( shot, index ) => previous[ index ] && previous[ index ][ 0 ] === shot[ 0 ] && previous[ index ][ 1 ] === shot[ 1 ] );
	if ( sameSoFar && previous[ attempt.length ] ) {
		[ aim.angle, aim.power ] = previous[ attempt.length ];
		aim.locked = false;
		return;
	}
	aim.locked = false;
	let nearest = Infinity;
	for ( let index = 1; index < sim.count; index++ ) {
		const distance = Math.hypot( sim.x[ index ] - sim.x[ 0 ], sim.y[ index ] - sim.y[ 0 ] );
		if ( sim.on[ index ] && distance < nearest ) {
			nearest = distance;
			aim.angle = angleToward( sim.x[ index ] - sim.x[ 0 ], sim.y[ index ] - sim.y[ 0 ] );
		}
	}
}

const dialogOpen = () => elements.paused.open || elements.result.open || elements.tables.open;
const isAiming = () => game.screen === 'play' && game.phase === 'aim' && ! dialogOpen();

function fire() {
	if ( ! isAiming() ) {
		return false;
	}
	// Whatever gesture got here is spent: a held pull must not fire again when it lifts.
	input.drop();
	const { angle, power } = game.aim;
	game.thrust = { x: game.sim.x[ 0 ], y: game.sim.y[ 0 ], angle, frames: 6 };
	game.attempt.push( [ angle, power ] );
	strike( game.sim, angle, power );
	Object.assign( game, { phase: 'rolling', shots: game.shots + 1, potted: 0, owed: 0, slowFrames: 0, drag: null, dragBase: null, flashFrames: 0 } );
	game.aim.locked = false;
	game.version++;
	audio.strike( power );
	if ( game.coach ) {
		game.coach = false;
		store.set( 'coached', true );
	}
	if ( game.mode === 'daily' && ! game.counted ) {
		game.counted = true;
		const record = dailyRecord();
		record.tries++;
		store.set( 'daily', record );
	}
	return true;
}

// The last ball closing on a pocket gets a moment of slow motion.
function lastBallNearPocket() {
	const { sim } = game;
	if ( reducedMotion.matches || ballsLeft() !== 1 || game.slowFrames > 90 ) {
		return false;
	}
	let ball = 1;
	while ( ! sim.on[ ball ] ) {
		ball++;
	}
	const speed = Math.hypot( sim.vx[ ball ], sim.vy[ ball ] );
	if ( speed < 12 ) {
		return false;
	}
	return POCKETS.some( ( pocket ) => {
		const dx = pocket.x - sim.x[ ball ];
		const dy = pocket.y - sim.y[ ball ];
		const distance = Math.hypot( dx, dy );
		return distance < pocket.r + SLOW_REACH && ( dx * sim.vx[ ball ] + dy * sim.vy[ ball ] ) / ( distance * speed ) > 0.9;
	} );
}

const events = [];

// One physics step, with its sounds and marks. Returns whether anything still rolls.
function advance() {
	const { sim, rolled, shift } = game;
	events.length = 0;
	const moving = step( sim, events );
	for ( const event of events ) {
		if ( event.type === EVENT_BALL ) {
			audio.click( event.speed );
		} else if ( event.type === EVENT_CUSHION ) {
			audio.cushion( event.speed );
		} else {
			game.drops.push( { number: event.ball, x: event.x, y: event.y, pocket: event.pocket, age: 0 } );
			game.pulses.push( { pocket: event.pocket, age: 0 } );
			audio.pocket();
			if ( event.ball === 0 ) {
				audio.scratch();
			} else {
				game.lastPocket = event.pocket;
				game.potted++;
			}
		}
	}
	// A rolling ball's mark steps across it, so it turns rather than slides.
	for ( let index = 1; index < sim.count; index++ ) {
		const vx = sim.vx[ index ];
		const vy = sim.vy[ index ];
		if ( ! sim.on[ index ] || ( vx === 0 && vy === 0 ) ) {
			continue;
		}
		rolled[ index ] += Math.hypot( vx, vy ) / 120;
		const beat = ( Math.floor( rolled[ index ] / ( RADIUS * 0.8 ) ) % 3 ) - 1;
		const sideways = Math.abs( vx ) > Math.abs( vy );
		shift[ index * 2 ] = sideways ? beat * Math.sign( vx ) : 0;
		shift[ index * 2 + 1 ] = sideways ? 0 : beat * Math.sign( vy );
	}
	return moving;
}

function roll() {
	game.slow = lastBallNearPocket();
	if ( game.slow ) {
		game.slowFrames++;
	}
	game.owed += STEPS_PER_FRAME * ( game.slow ? SLOW : 1 );
	while ( game.owed >= 1 ) {
		game.owed -= 1;
		const moving = advance();
		if ( ! moving ) {
			game.phase = 'settling';
			game.settle = SETTLE_FRAMES;
			game.slow = false;
			return;
		}
		// The table is clear. If the cue ball is not about to drop, there is nothing to wait for.
		if ( ballsLeft() === 0 && game.sim.on[ 0 ] ) {
			copyState( game.sim, game.ahead );
			settle( game.ahead );
			if ( game.ahead.on[ 0 ] ) {
				game.slow = false;
				game.coast = true;
				endShot();
				return;
			}
		}
	}
}

function endShot() {
	const { sim } = game;
	const scratched = ! sim.on[ 0 ];
	game.sunk.push( game.potted );
	game.fouls.push( scratched );
	game.missed = game.missed || scratched || game.potted === 0;
	if ( scratched ) {
		game.scratches++;
		respotCue( sim, game.home.x, game.home.y );
		game.flash = 'Scratch. That costs a shot.';
		game.flashFrames = 180;
		// The count steps on and off in the danger color for a moment.
		elements.shots.classList.add( 'pp-alarm' );
		setTimeout( () => elements.shots.classList.remove( 'pp-alarm' ), 1300 );
	}
	game.version++;
	const used = game.shots + game.scratches;
	const left = ballsLeft();
	if ( left === 0 && used <= game.limit ) {
		finish( { won: true, used, left, star: used <= game.puzzle.best, scratched } );
	} else if ( used >= game.limit ) {
		finish( { won: false, used, left, star: false, scratched } );
	} else {
		game.phase = 'aim';
		pointAim();
		// Once, after the first shot: how to park an aim without shooting.
		if ( ! scratched && ! store.get( 'tipped', false ) ) {
			store.set( 'tipped', true );
			game.flash = 'Back to the ring to keep the aim';
			game.flashFrames = 300;
		}
	}
}

/* Daily record and streak */

function dailyRecord() {
	const record = store.get( 'daily', null );
	return record && record.day === game.day ? record : { day: game.day, tries: 0, solved: false, shots: 0, star: false };
}

function streakCount() {
	const streak = store.get( 'streak', null );
	// A streak survives until a whole day is missed.
	return streak && todayNumber() - streak.day <= 1 ? streak.count : 0;
}

function finish( result ) {
	game.phase = 'done';
	game.result = result;
	Object.assign( result, { shots: game.shots, scratches: game.scratches, sunk: game.sunk.slice(), fouls: game.fouls.slice() } );
	if ( game.mode === 'daily' ) {
		const record = dailyRecord();
		// If the count could not be stored, this is still at least the first try.
		result.tries = Math.max( 1, record.tries );
		if ( result.won ) {
			if ( ! record.solved ) {
				const streak = store.get( 'streak', null );
				store.set( 'streak', { day: game.day, count: streak && game.day - streak.day === 1 ? streak.count + 1 : 1 } );
			}
			if ( ! record.solved || result.used < record.shots ) {
				Object.assign( record, { solved: true, shots: result.used, star: result.star } );
			}
			store.set( 'daily', record );
		}
	}
	if ( result.star && ! reducedMotion.matches ) {
		game.burst = { pocket: game.lastPocket, frame: 0 };
	}
	showResult();
}

function showResult() {
	const { result, puzzle, mode, limit } = game;
	let title = 'Out of shots';
	if ( result.won ) {
		title = 'Cleared';
	} else if ( result.scratched ) {
		title = 'Scratch';
	}
	elements[ 'result-title' ].textContent = title;

	// The count always adds up: shots taken, plus a shot for each scratch.
	let count = `${ result.used } of ${ limit } shots`;
	if ( result.scratches ) {
		count = `${ plural( result.shots, 'shot' ) } + ${ plural( result.scratches, 'scratch' ) }`;
	}
	let note = '';
	if ( result.won ) {
		note = result.star ? '' : `Star at ${ plural( puzzle.best, 'shot' ) }`;
	} else {
		note = plural( result.left, 'ball' ) + ' left';
		if ( result.scratched ) {
			count = 'That cost your last shot';
			note = result.left ? note : '';
		}
	}
	elements[ 'result-shots' ].textContent = count;
	elements[ 'result-note' ].textContent = note;
	elements[ 'result-note' ].hidden = ! note;
	elements[ 'result-star' ].hidden = ! result.star;
	const streak = mode === 'daily' && result.won ? streakCount() : 0;
	elements[ 'result-streak' ].hidden = ! streak;
	elements[ 'result-streak' ].textContent = `Streak ${ streak }`;
	elements[ 'result-share' ].textContent = 'Share';
	elements[ 'result-said' ].textContent = '';

	// One main button: the most likely next move. The rest are quiet.
	let main = 'retry';
	let others = [ 'new', 'menu' ];
	if ( mode === 'daily' ) {
		main = result.won ? 'share' : 'retry';
		others = result.won ? [ 'retry', 'menu' ] : [ 'menu' ];
	} else if ( result.won ) {
		main = 'new';
		others = [ 'retry', 'menu' ];
	}
	for ( const name of [ 'share', 'new', 'retry', 'menu' ] ) {
		const button = elements[ `result-${ name }` ];
		button.hidden = name !== main && ! others.includes( name );
		button.classList.toggle( 'pp-main', name === main );
		button.classList.toggle( 'mg-btn--quiet', name !== main );
	}
	// The aiming controls step aside; the table moves up to sit above the result.
	elements.bar.hidden = true;
	elements.result.returnValue = '';
	elements.result.showModal();
	if ( usingKeys ) {
		elements[ `result-${ main }` ].focus();
	} else {
		document.activeElement?.blur();
	}
	if ( result.won ) {
		sfx.win();
		if ( result.star ) {
			sfx.score();
		}
	} else {
		sfx.lose();
	}
}

// The result as a few lines of plain characters: a group of circles for each shot's balls, an x for a scratch, a dash for a miss.
function shareText() {
	const { result, tier, day, limit } = game;
	const row = result.sunk.map( ( sunk, index ) => '\u25cf'.repeat( sunk ) + ( result.fouls[ index ] ? 'x' : '' ) || '-' ).join( ' ' );
	return [
		`Pocket puzzle ${ day + 1 } - ${ tier }`,
		row,
		`${ result.used } of ${ limit } shots, try ${ result.tries }${ result.star ? ', star' : '' }`,
		location.origin + location.pathname,
	].join( '\n' );
}

async function share() {
	const text = shareText();
	const said = ( message ) => {
		elements[ 'result-share' ].textContent = message;
		elements[ 'result-said' ].textContent = message;
	};
	// The share sheet on a phone; the clipboard anywhere else.
	if ( navigator.share && matchMedia( '(pointer: coarse)' ).matches ) {
		try {
			await navigator.share( { text } );
			return;
		} catch ( error ) {
			if ( error.name === 'AbortError' ) {
				return;
			}
		}
	}
	try {
		await navigator.clipboard.writeText( text );
		said( 'Copied' );
	} catch {
		// Older browsers and insecure pages: copy from a text box instead.
		const box = document.createElement( 'textarea' );
		box.value = text;
		box.setAttribute( 'readonly', '' );
		elements.result.append( box );
		box.select();
		let copied = false;
		try {
			copied = document.execCommand( 'copy' );
		} catch {}
		box.remove();
		said( copied ? 'Copied' : 'Could not copy' );
	}
}

/* Screens */

/*
 * The title has one main button, and it is whatever this player most likely
 * wants: a first easy table for a newcomer, today's daily once they know the
 * game, and a random table once the daily is done.
 */
let titlePlay = () => {};

function showTitle() {
	game.screen = 'title';
	game.phase = 'idle';
	input.drop();
	elements.title.hidden = false;
	elements.hud.hidden = true;
	elements.bar.hidden = true;

	const day = todayNumber();
	const daily = dailyFor( day );
	const record = store.get( 'daily', null );
	const solved = Boolean( record && record.day === day && record.solved );
	const streak = streakCount();
	const lastTier = TIER_ORDER.includes( store.get( 'tier', '' ) ) ? store.get( 'tier', '' ) : 'easy';
	let label = 'Play daily';
	let tag = `Daily ${ day + 1 } - ${ daily.tier }${ streak ? `. Streak ${ streak }` : '' }`;
	let line = 'Same table for everyone today';
	titlePlay = playDaily;
	if ( game.coach ) {
		label = 'Play';
		tag = '';
		line = '';
		titlePlay = () => playRandom( 'easy' );
	} else if ( solved ) {
		label = 'Play';
		tag = `Today: ${ plural( record.shots, 'shot' ) }${ streak ? `. Streak ${ streak }` : '' }`;
		line = 'Next table tomorrow';
		titlePlay = () => playRandom( lastTier );
	}
	elements[ 'play-main' ].textContent = label;
	elements[ 'title-tag' ].textContent = tag;
	elements[ 'title-tag' ].hidden = ! tag;
	elements[ 'title-line' ].textContent = line;
	elements[ 'title-line' ].hidden = ! line;
	elements[ 'replay-daily' ].hidden = ! solved;
	if ( usingKeys ) {
		elements[ 'play-main' ].focus();
	}
}

function playDaily() {
	const day = todayNumber();
	const { tier, puzzle } = dailyFor( day );
	load( puzzle, tier, 'daily', day );
	sfx.confirm();
}

function playRandom( tier ) {
	store.set( 'tier', tier );
	load( randomFor( tier, game.puzzle?.seed ), tier, 'random' );
	sfx.confirm();
}

function pause() {
	if ( game.screen === 'play' && ! dialogOpen() ) {
		input.drop();
		game.drag = null;
		game.dragBase = null;
		elements[ 'paused-star' ].textContent = `Star at ${ plural( game.puzzle.best, 'shot' ) }`;
		elements.paused.returnValue = '';
		elements.paused.showModal();
	}
}

function leaveDialog( choice ) {
	if ( choice === 'retry' ) {
		restart();
		sfx.confirm();
	} else if ( choice === 'new' ) {
		playRandom( game.tier );
	} else if ( choice === 'menu' ) {
		showTitle();
		sfx.back();
	} else {
		sfx.confirm();
	}
	if ( game.screen === 'play' ) {
		document.activeElement?.blur();
	}
}

/* Input */

function nudge( turn, big ) {
	if ( ! isAiming() ) {
		return;
	}
	const amount = turn * ( big ? 8 : 1 );
	game.aim.angle = wrapAngle( game.aim.angle + amount );
	if ( game.dragBase ) {
		// Mid-pull, the nudge rides along with the thumb.
		game.dragBase.turn += amount;
	} else {
		// A fine-tuned aim is kept: the next pull only sets the power.
		game.aim.locked = true;
	}
	game.touched = true;
	audio.tick();
}

const input = createInput( {
	surface: elements.stage,
	stage,
	// A press that begins while the balls roll waits, and becomes a pull when they stop.
	canStart: () => game.screen === 'play' && game.phase !== 'done' && ! dialogOpen(),
	onDrag( drag ) {
		game.drag = drag;
		if ( ! isAiming() ) {
			return;
		}
		if ( ! game.dragBase ) {
			game.dragBase = { power: game.aim.power, turn: 0 };
		}
		game.touched = true;
		const { aim, dragBase } = game;
		if ( drag.cancel || drag.angle === null ) {
			// Inside the ring the aim stays as it was last shown; only the power goes back.
			aim.power = dragBase.power;
		} else {
			if ( ! aim.locked ) {
				aim.angle = wrapAngle( drag.angle + dragBase.turn );
			}
			aim.power = drag.power;
		}
	},
	onRelease( drag ) {
		const base = game.dragBase;
		game.drag = null;
		game.dragBase = null;
		if ( ! isAiming() || ! base ) {
			return;
		}
		if ( drag.cancel ) {
			game.aim.power = base.power;
			// A tap, or a pull taken back, frees a locked aim.
			game.aim.locked = false;
			return;
		}
		// The aim on screen is the aim that fires: nothing is recomputed at the lift.
		fire();
	},
	onKey( action, big ) {
		if ( action === 'pause' ) {
			if ( game.screen !== 'play' || dialogOpen() ) {
				return false;
			}
			pause();
			return true;
		}
		if ( ! isAiming() ) {
			return false;
		}
		const { aim } = game;
		if ( action === 'left' || action === 'right' ) {
			nudge( action === 'left' ? -1 : 1, big );
		} else if ( action === 'up' || action === 'down' ) {
			aim.power = Math.max( 1, Math.min( POWERS, aim.power + ( action === 'up' ? 1 : -1 ) ) );
			if ( game.dragBase ) {
				game.dragBase.power = aim.power;
			}
			game.touched = true;
		} else if ( action === 'shoot' ) {
			fire();
		} else {
			aim.locked = false;
		}
		return true;
	},
} );

holdToRepeat( elements[ 'nudge-left' ], () => nudge( -1 ) );
holdToRepeat( elements[ 'nudge-right' ], () => nudge( 1 ) );

elements[ 'play-main' ].addEventListener( 'click', () => titlePlay() );
elements[ 'replay-daily' ].addEventListener( 'click', playDaily );
elements.more.addEventListener( 'click', () => {
	sfx.tap();
	elements.tables.returnValue = '';
	elements.tables.showModal();
	if ( ! usingKeys ) {
		document.activeElement?.blur();
	}
} );
elements.tables.addEventListener( 'close', () => {
	if ( TIER_ORDER.includes( elements.tables.returnValue ) ) {
		playRandom( elements.tables.returnValue );
	} else {
		sfx.back();
	}
} );
elements[ 'bar-retry' ].addEventListener( 'click', () => {
	if ( isAiming() ) {
		restart();
		sfx.confirm();
		elements[ 'bar-retry' ].blur();
	}
} );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
for ( const dialog of [ elements.paused, elements.result ] ) {
	dialog.addEventListener( 'close', () => {
		// The debug hook closes a dialog without choosing anything.
		if ( dialog.dataset.silent ) {
			delete dialog.dataset.silent;
			return;
		}
		leaveDialog( dialog.returnValue || ( dialog === elements.result ? 'retry' : 'resume' ) );
	} );
}
// A result is only left by one of its buttons, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements[ 'result-share' ].addEventListener( 'click', share );
document.addEventListener( 'visibilitychange', () => {
	if ( document.hidden ) {
		pause();
	} else if ( game.screen === 'title' && ! dialogOpen() ) {
		// A title left open overnight catches up with the new day.
		showTitle();
	}
} );

elements.sound.checked = ! isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	sfx.tap();
} );

/* Frame loop */

function update( seconds ) {
	game.frame++;
	if ( game.screen !== 'play' || elements.paused.open ) {
		return;
	}
	input.tick( seconds );
	if ( game.phase === 'rolling' ) {
		roll();
	} else if ( game.phase === 'settling' && --game.settle <= 0 ) {
		endShot();
	} else if ( game.phase === 'done' && game.coast ) {
		// The result is already up; the cue ball finishes its roll behind it.
		game.coast = advance() && advance();
	}
	for ( const drop of game.drops ) {
		drop.age++;
	}
	for ( const pulse of game.pulses ) {
		pulse.age++;
	}
	if ( game.thrust && --game.thrust.frames <= 0 ) {
		game.thrust = null;
	}
	if ( game.burst && ++game.burst.frame >= BURST_FRAMES ) {
		game.burst = null;
	}
	if ( game.flashFrames > 0 ) {
		game.flashFrames--;
	}
}

// The table fills the space between the HUD and the bottom bar, or sits above the result.
function tableFit() {
	const hud = stage.rect( elements.hud );
	const bar = stage.rect( elements.bar );
	// A little air, so the corner pockets do not touch the buttons.
	const top = hud.y + hud.height + 4;
	let bottom = elements.bar.hidden ? stage.height - 2 : bar.y - 3;
	if ( elements.result.open ) {
		const box = stage.rect( elements.result );
		const overlaps = box.x < stage.width && box.x + box.width > 0;
		if ( overlaps && box.y - top >= 110 ) {
			bottom = Math.min( bottom, box.y - 4 );
		}
	}
	const fit = fitTable( { x: 3, y: top, width: stage.width - 6, height: bottom - top } );
	// The lamp's cord runs up off the top of the screen.
	fit.cord = fit.oy - fit.rail - 13;
	return fit;
}

function drawTable( fit ) {
	const key = `${ fit.ox }/${ fit.oy }/${ fit.across }/${ fit.cord }/${ stage.width }/${ stage.height }`;
	if ( ! layers.has( key ) ) {
		// Keep only the play table, the result table and the title table.
		if ( layers.size > 3 ) {
			layers.clear();
		}
		const layer = new OffscreenCanvas( stage.width, stage.height );
		paintTable( layer.getContext( '2d' ), stage.width, stage.height, fit, palette, fit.cord );
		layers.set( key, layer );
	}
	stage.ctx.drawImage( layers.get( key ), 0, 0 );
}

// While a first-time player has not touched the table, a ghost hand shows the pull.
function demoDrag( fit ) {
	if ( ! game.coach || game.touched || game.phase !== 'aim' ) {
		return null;
	}
	const beat = game.frame % 170;
	let pull = 1;
	if ( ! reducedMotion.matches ) {
		if ( beat >= 150 ) {
			return null;
		}
		pull = Math.min( 1, Math.max( 0, Math.floor( ( beat - 20 ) / 10 ) / 6 ) );
	}
	const startX = stage.width / 2;
	const startY = Math.min( fit.oy + fit.down * 0.62, stage.height * 0.62 );
	const reach = Math.min( 46, stage.height * 0.14 ) * pull;
	return {
		startX,
		startY,
		x: startX - DIR_X[ game.aim.angle ] * reach,
		y: startY - DIR_Y[ game.aim.angle ] * reach,
		zone: ( CANCEL_RADIUS * stage.width ) / ( stage.canvas.getBoundingClientRect().width || 1 ),
		pull,
	};
}

function aimPath( power ) {
	const key = `${ game.aim.angle }/${ power }/${ game.version }`;
	if ( key !== game.pathKey ) {
		game.path = preview( game.sim, game.work, game.aim.angle, power );
		game.pathKey = key;
	}
	return game.path;
}

// The one line of help under the table. Returns the words and whether they are a warning.
function hintFor( cancelling, path ) {
	if ( game.phase !== 'aim' ) {
		return [ game.flashFrames > 0 ? game.flash : '', game.flashFrames > 0 ];
	}
	if ( cancelling ) {
		return [ 'Let go to cancel', false ];
	}
	if ( path && path.end === 'pocket' ) {
		return [ 'Scratch', true ];
	}
	if ( game.flashFrames > 0 ) {
		return [ game.flash, game.flash.startsWith( 'Scratch' ) ];
	}
	if ( game.aim.locked ) {
		return [ onItsSide.matches ? 'Locked. Tap to free.' : 'Aim locked. Pull for power. Tap to free.', false ];
	}
	if ( game.coach ) {
		return [ 'Pull back, let go', false ];
	}
	return [ onItsSide.matches ? 'Turn your phone upright.' : '', false ];
}

function setText( element, text ) {
	if ( element.textContent !== String( text ) ) {
		element.textContent = text;
	}
}

function setHidden( element, hidden ) {
	if ( element.hidden !== hidden ) {
		element.hidden = hidden;
	}
}

function render() {
	const { ctx } = stage;
	if ( game.screen === 'title' ) {
		renderTitle();
		return;
	}
	const { sim, aim, drag } = game;
	const fit = tableFit();
	drawTable( fit );
	if ( game.slow ) {
		paintHush( ctx, stage.width, stage.height, fit, palette );
	}

	const aiming = game.phase === 'aim' && ! elements.result.open;
	const pulling = aiming && drag && game.dragBase;
	const demo = aiming && ! drag ? demoDrag( fit ) : null;
	const cancelling = Boolean( pulling && drag.cancel && drag.moved );
	let power = aim.power;
	if ( demo ) {
		power = Math.max( 1, Math.round( aim.power * demo.pull ) );
	}
	const path = aiming ? aimPath( power ) : null;

	game.pulses = game.pulses.filter( ( pulse ) => pulse.age < PULSE_FRAMES );
	for ( const pulse of game.pulses ) {
		if ( Math.floor( pulse.age / 3 ) !== 1 ) {
			paintPocketPulse( ctx, fit, palette, pulse.pocket );
		}
	}

	const cueX = toX( fit, sim.x[ 0 ] );
	const cueY = toY( fit, sim.y[ 0 ] );
	if ( aiming ) {
		paintAim( ctx, fit, palette, path, cancelling );
		paintCue( ctx, fit, palette, cueX, cueY, DIR_X[ aim.angle ], DIR_Y[ aim.angle ], power / POWERS );
	} else if ( game.thrust ) {
		const { x, y, angle } = game.thrust;
		paintCue( ctx, fit, palette, toX( fit, x ), toY( fit, y ), DIR_X[ angle ], DIR_Y[ angle ], 0 );
	}

	// Balls on their way down a pocket shrink toward its middle.
	game.drops = game.drops.filter( ( drop ) => drop.age < DROP_FRAMES );
	for ( const drop of game.drops ) {
		const part = Math.floor( ( drop.age / DROP_FRAMES ) * 4 ) / 4;
		const pocket = POCKETS[ drop.pocket ];
		paintBall(
			ctx,
			palette,
			toX( fit, drop.x + ( pocket.x - drop.x ) * part ),
			toY( fit, drop.y + ( pocket.y - drop.y ) * part ),
			Math.max( 1, Math.round( fit.ball * ( 1 - part * 0.7 ) ) ),
			drop.number
		);
	}
	for ( let index = sim.count - 1; index >= 0; index-- ) {
		if ( sim.on[ index ] ) {
			paintBall( ctx, palette, toX( fit, sim.x[ index ] ), toY( fit, sim.y[ index ] ), fit.ball, index, game.shift[ index * 2 ], game.shift[ index * 2 + 1 ] );
		}
	}
	if ( aiming && aim.locked && fit.ball >= 4 ) {
		paintLock( ctx, palette, cueX, cueY );
	}
	if ( pulling ) {
		paintDrag( ctx, palette, drag, cancelling );
	} else if ( demo ) {
		paintDrag( ctx, palette, demo, false, true );
	}
	if ( game.burst ) {
		paintBurst( ctx, fit, palette, game.burst.pocket, game.burst.frame );
	}

	setText( elements.shots, shotsLeft() );
	setText( elements.balls, ballsLeft() );
	const [ hint, warning ] = hintFor( cancelling, path );
	setText( elements.hint, hint );
	elements.hint.classList.toggle( 'is-danger', warning );
	const shown = aiming ? power : 0;
	if ( elements.power.getAttribute( 'aria-valuenow' ) !== String( shown ) ) {
		elements.power.setAttribute( 'aria-valuenow', shown );
		elements.power.style.setProperty( '--value', shown / POWERS );
	}
	// The turn buttons wait until there is an aim to turn: not while balls roll, nor during the first-shot demonstration.
	const canTurn = aiming && ! demo && ! ( game.coach && ! game.touched );
	elements[ 'nudge-left' ].disabled = ! canTurn;
	elements[ 'nudge-right' ].disabled = ! canTurn;
	// One-tap retry appears once this try has gone wrong: a miss, or more balls than the shots left could sink.
	setHidden( elements[ 'bar-retry' ], ! ( aiming && ( game.missed || ballsLeft() > shotsLeft() * 2 ) ) );
}

// Title art: a small table with a shot lined up, drawn in the zone the layout keeps clear.
const titleTable = createState( [ { x: 60, y: 128 }, { x: 30, y: 52 }, { x: 74, y: 90 }, { x: 62, y: 24 } ] );
const titleWork = cloneState( titleTable );
const titleAngle = angleToward( 30 - 60 + 5.4, 52 - 128 );
const titlePath = preview( titleTable, titleWork, titleAngle, 16 );

function renderTitle() {
	const { ctx, width, height } = stage;
	const zone = stage.rect( elements[ 'title-art' ] );
	if ( zone.height < 44 || zone.width < 40 ) {
		ctx.fillStyle = palette.void;
		ctx.fillRect( 0, 0, width, height );
		return;
	}
	// Leave room above the table for the lamp when there is some to spare.
	const lamp = zone.height >= 110 ? 14 : 0;
	const fit = fitTable( { x: zone.x, y: zone.y + 2 + lamp, width: zone.width, height: zone.height - 4 - lamp } );
	fit.cord = lamp ? 5 : 0;
	drawTable( fit );
	paintAim( ctx, fit, palette, titlePath );
	paintCue( ctx, fit, palette, toX( fit, titleTable.x[ 0 ] ), toY( fit, titleTable.y[ 0 ] ), DIR_X[ titleAngle ], DIR_Y[ titleAngle ], 0.2 );
	for ( let index = titleTable.count - 1; index >= 0; index-- ) {
		paintBall( ctx, palette, toX( fit, titleTable.x[ index ] ), toY( fit, titleTable.y[ index ] ), fit.ball, index );
	}
}

/* Debug hook, for QA. The state is a copy: changing it changes nothing. */

window.__game = {
	get state() {
		const { sim, puzzle } = game;
		return Object.freeze( {
			screen: game.screen,
			mode: game.mode,
			phase: game.phase,
			moving: game.phase === 'rolling' || game.phase === 'settling' || game.coast,
			puzzle: puzzle ? Object.freeze( { seed: puzzle.seed, tier: game.tier, par: game.limit, best: puzzle.best, day: game.mode === 'daily' ? game.day : null } ) : null,
			balls: sim ? Array.from( { length: sim.count }, ( unused, index ) => Object.freeze( { number: index, x: sim.x[ index ], y: sim.y[ index ], on: sim.on[ index ] === 1 } ) ) : [],
			shotsLeft: puzzle ? shotsLeft() : 0,
			ballsLeft: sim ? ballsLeft() : 0,
			shots: game.shots,
			scratches: game.scratches,
			aim: Object.freeze( { ...game.aim } ),
			result: game.result ? Object.freeze( { ...game.result } ) : null,
		} );
	},
};

if ( DEBUG ) {
	const find = ( seed, tier ) => PACK[ tier ]?.find( ( puzzle ) => puzzle.seed === Number( seed ) );
	Object.assign( window.__game, {
		/** Shoots with an exact aim. Returns false if a shot cannot be taken now. */
		shoot( angle, power ) {
			if ( ! isAiming() ) {
				return false;
			}
			game.aim.angle = wrapAngle( Math.round( angle ) );
			game.aim.power = Math.max( 1, Math.min( POWERS, Math.round( power ) ) );
			return fire();
		},
		/** The solver's answer for the current puzzle, as [ angle, power ] pairs. */
		solution() {
			return game.puzzle ? game.puzzle.solution.map( ( shot ) => shot.slice() ) : null;
		},
		/** Loads a puzzle from the pack by seed and tier. Returns false if there is none. */
		load( seed, tier ) {
			const puzzle = find( seed, tier );
			if ( puzzle ) {
				for ( const dialog of [ elements.paused, elements.result, elements.tables ] ) {
					if ( dialog.open ) {
						dialog.dataset.silent = '1';
						dialog.close();
					}
				}
				load( puzzle, tier, 'random' );
			}
			return Boolean( puzzle );
		},
		/** What the aim line would show for a shot from the current table. */
		preview( angle, power ) {
			return game.sim ? preview( game.sim, cloneState( game.sim ), wrapAngle( Math.round( angle ) ), power ) : null;
		},
		/** The text the Share button would send. */
		shareText() {
			return game.result ? shareText() : null;
		},
		/** The physics fingerprint from tools/digest.mjs, to compare between browsers. */
		async digest() {
			const { packDigest } = await import( './tools/digest.mjs' );
			return packDigest().digest;
		},
		/** Every seed in the pack, by tier. */
		seeds() {
			return Object.fromEntries( TIER_ORDER.map( ( tier ) => [ tier, PACK[ tier ].map( ( puzzle ) => puzzle.seed ) ] ) );
		},
	} );
	const wanted = find( params.get( 'seed' ), params.get( 'tier' ) );
	if ( wanted ) {
		load( wanted, params.get( 'tier' ), 'random' );
	}
}

if ( game.screen === 'title' ) {
	showTitle();
}
createLoop( { update, render } ).start();
