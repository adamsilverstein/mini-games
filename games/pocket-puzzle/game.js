/**
 * Pocket Puzzle: a pool puzzle. Sink every ball within the shot limit.
 *
 * This file is the shell: screens, turns, scoring, storage and the frame
 * loop. The table itself lives in physics.js, drawing in render.js, drags
 * and keys in input.js, sound in audio.js, and the puzzles in puzzles.js.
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
	cloneState,
	createState,
	preview,
	respotCue,
	step,
	strike,
	wrapAngle,
} from './physics.js';
import { PACK } from './puzzles.js';
import { fitTable, paintAim, paintBall, paintBurst, paintCue, paintDrag, paintTable, toX, toY } from './render.js';
import { CANCEL_RADIUS, angleToward, createInput, holdToRepeat } from './input.js';
import * as audio from './audio.js';

const TIER_ORDER = [ 'easy', 'medium', 'hard' ];
const DAY = 86400000;
const FIRST_DAY = Date.UTC( 2026, 11, 1 ); // Daily puzzle 1.
const STEPS_PER_FRAME = 2; // Physics runs at 120 steps a second, the loop at 60.
const SLOW = 0.3; // Speed of the last ball's final approach.
const SETTLE_FRAMES = 24; // A beat after the balls stop, so a drop can finish.
const DROP_FRAMES = 12;

const params = new URLSearchParams( location.search );
const DEBUG = params.get( 'debug' ) === '1';
const reducedMotion = matchMedia( '(prefers-reduced-motion: reduce)' );

const elements = Object.fromEntries(
	[
		'game', 'stage', 'hud', 'shots', 'balls', 'pause', 'bar', 'nudge-left', 'nudge-right', 'hint', 'power',
		'title', 'title-art', 'play-daily', 'daily-tag', 'paused', 'sound',
		'result', 'result-title', 'result-shots', 'result-star', 'result-streak', 'result-share', 'result-new', 'result-retry', 'result-menu',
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

let palette = readPalette();
// The empty table is painted once and reused until the size or the look changes.
const layers = new Map();
onLook( () => {
	palette = readPalette();
	layers.clear();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

const stage = createStage( elements.game, { onResize: () => layers.clear() } );

const game = {
	screen: 'title',
	mode: 'random',
	tier: 'easy',
	day: 0,
	puzzle: null,
	sim: null,
	work: null,
	home: null,
	phase: 'idle', // "aim", "rolling", "settling" or "done".
	shots: 0,
	scratches: 0,
	aim: { angle: 0, power: 12, locked: false },
	drag: null,
	dragBase: null,
	path: null,
	pathKey: '',
	version: 0,
	owed: 0,
	slowFrames: 0,
	settle: 0,
	drops: [],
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
	let fresh = pool.filter( ( puzzle ) => ! played.includes( puzzle.seed ) );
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

const shotsLeft = () => Math.max( 0, game.puzzle.par - game.shots - game.scratches );

/* Turns */

function load( puzzle, tier, mode, day = 0 ) {
	Object.assign( game, { puzzle, tier, mode, day, attempt: [], previous: [] } );
	restart();
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.bar.hidden = false;
	game.screen = 'play';
	document.activeElement?.blur();
}

function restart() {
	const balls = game.puzzle.balls.map( ( [ x, y ] ) => ( { x: x / 2, y: y / 2 } ) );
	if ( game.attempt.length ) {
		game.previous = game.attempt;
	}
	Object.assign( game, {
		sim: createState( balls ),
		home: balls[ 0 ],
		phase: 'aim',
		shots: 0,
		scratches: 0,
		attempt: [],
		drops: [],
		drag: null,
		thrust: null,
		burst: null,
		result: null,
		counted: false,
		touched: false,
		flashFrames: 0,
	} );
	game.work = cloneState( game.sim );
	elements.bar.hidden = false;
	game.aim.locked = false;
	game.version++;
	pointAim();
}

// Start each shot aimed somewhere useful: where the last try aimed, or at the nearest ball.
function pointAim() {
	const { attempt, previous, sim, aim } = game;
	const sameSoFar = attempt.every( ( shot, index ) => previous[ index ] && previous[ index ][ 0 ] === shot[ 0 ] && previous[ index ][ 1 ] === shot[ 1 ] );
	if ( sameSoFar && previous[ attempt.length ] ) {
		[ aim.angle, aim.power ] = previous[ attempt.length ];
		return;
	}
	let nearest = Infinity;
	for ( let index = 1; index < sim.count; index++ ) {
		const distance = Math.hypot( sim.x[ index ] - sim.x[ 0 ], sim.y[ index ] - sim.y[ 0 ] );
		if ( sim.on[ index ] && distance < nearest ) {
			nearest = distance;
			aim.angle = angleToward( sim.x[ index ] - sim.x[ 0 ], sim.y[ index ] - sim.y[ 0 ] );
		}
	}
}

const isAiming = () => game.screen === 'play' && game.phase === 'aim' && ! elements.paused.open && ! elements.result.open;

function fire() {
	if ( ! isAiming() ) {
		return false;
	}
	const { angle, power } = game.aim;
	game.thrust = { x: game.sim.x[ 0 ], y: game.sim.y[ 0 ], angle, frames: 6 };
	game.attempt.push( [ angle, power ] );
	strike( game.sim, angle, power );
	Object.assign( game, { phase: 'rolling', shots: game.shots + 1, owed: 0, slowFrames: 0, drag: null, flashFrames: 0 } );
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
	if ( reducedMotion.matches || ballsLeft() !== 1 || game.slowFrames > 100 ) {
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
		return distance < 34 && ( dx * sim.vx[ ball ] + dy * sim.vy[ ball ] ) / ( distance * speed ) > 0.93;
	} );
}

const events = [];

function roll() {
	const slow = lastBallNearPocket();
	if ( slow ) {
		game.slowFrames++;
	}
	game.owed += STEPS_PER_FRAME * ( slow ? SLOW : 1 );
	while ( game.owed >= 1 ) {
		game.owed -= 1;
		events.length = 0;
		const moving = step( game.sim, events );
		for ( const event of events ) {
			if ( event.type === EVENT_BALL ) {
				audio.click( event.speed );
			} else if ( event.type === EVENT_CUSHION ) {
				audio.cushion( event.speed );
			} else {
				game.drops.push( { number: event.ball, x: event.x, y: event.y, pocket: event.pocket, age: 0 } );
				audio.pocket();
				if ( event.ball === 0 ) {
					audio.scratch();
				}
			}
		}
		if ( ! moving ) {
			game.phase = 'settling';
			game.settle = SETTLE_FRAMES;
			// An under-par clear is known the moment the last ball drops.
			if ( ballsLeft() === 0 && game.sim.on[ 0 ] && game.shots + game.scratches < game.puzzle.par && game.drops.length && ! reducedMotion.matches ) {
				const pocket = POCKETS[ game.drops[ game.drops.length - 1 ].pocket ];
				game.burst = { x: pocket.x, y: pocket.y, frame: 0 };
			}
			break;
		}
	}
}

function endShot() {
	const { sim, puzzle } = game;
	if ( ! sim.on[ 0 ] ) {
		game.scratches++;
		respotCue( sim, game.home.x, game.home.y );
		game.flash = 'Scratch. That costs a shot.';
		game.flashFrames = 180;
	}
	game.version++;
	const used = game.shots + game.scratches;
	const left = ballsLeft();
	if ( left === 0 && used <= puzzle.par ) {
		finish( { won: true, used, left, star: used < puzzle.par } );
	} else if ( used >= puzzle.par ) {
		finish( { won: false, used, left, star: false } );
	} else {
		game.phase = 'aim';
		pointAim();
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
	if ( game.mode === 'daily' ) {
		const record = dailyRecord();
		result.tries = record.tries;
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
	showResult();
}

function showResult() {
	const { result, puzzle, mode } = game;
	let title = 'Out of shots';
	if ( result.won ) {
		title = result.star ? 'Under par' : 'Cleared';
	} else if ( result.left === 0 ) {
		title = 'Scratch';
	}
	elements[ 'result-title' ].textContent = title;
	if ( result.won ) {
		elements[ 'result-shots' ].textContent = `${ result.used } of ${ puzzle.par } shots`;
	} else if ( result.left === 0 ) {
		elements[ 'result-shots' ].textContent = 'No shots left';
	} else {
		elements[ 'result-shots' ].textContent = result.left === 1 ? '1 ball left' : `${ result.left } balls left`;
	}
	elements[ 'result-star' ].hidden = ! result.star;
	const streak = mode === 'daily' && result.won ? streakCount() : 0;
	elements[ 'result-streak' ].hidden = ! streak;
	elements[ 'result-streak' ].textContent = `Streak ${ streak }`;
	elements[ 'result-share' ].textContent = 'Share';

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
	elements[ `result-${ main }` ].focus();
	if ( result.won ) {
		sfx.win();
	} else {
		sfx.lose();
	}
}

function shareText() {
	const { result, puzzle, tier, day } = game;
	const lines = [ `Pocket Puzzle #${ day + 1 } (${ tier })`, `Cleared in ${ result.used } of ${ puzzle.par } shots, try ${ result.tries }` ];
	if ( result.star ) {
		lines.push( 'Under par: one star' );
	}
	return lines.join( '\n' );
}

async function share() {
	const text = shareText();
	const button = elements[ 'result-share' ];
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
		button.textContent = 'Copied';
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
		button.textContent = copied ? 'Copied' : 'Could not copy';
	}
}

/* Screens */

function showTitle() {
	game.screen = 'title';
	game.phase = 'idle';
	elements.title.hidden = false;
	elements.hud.hidden = true;
	elements.bar.hidden = true;
	const record = store.get( 'daily', null );
	const solved = record && record.day === todayNumber() && record.solved;
	const streak = streakCount();
	let tag = streak ? `Streak ${ streak }` : '';
	if ( solved ) {
		tag = `Today: ${ record.shots } shots${ streak ? `. Streak ${ streak }` : '' }`;
	}
	elements[ 'daily-tag' ].textContent = tag;
	elements[ 'daily-tag' ].hidden = ! tag;
	elements[ 'play-daily' ].focus();
}

function playDaily() {
	const day = todayNumber();
	const { tier, puzzle } = dailyFor( day );
	load( puzzle, tier, 'daily', day );
	sfx.confirm();
}

function playRandom( tier ) {
	load( randomFor( tier, game.puzzle?.seed ), tier, 'random' );
	sfx.confirm();
}

function pause() {
	if ( game.screen === 'play' && ! elements.paused.open && ! elements.result.open ) {
		input.cancel();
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
	game.aim.angle = wrapAngle( game.aim.angle + turn * ( big ? 8 : 1 ) );
	// A fine-tuned aim is kept: the next pull only sets the power.
	game.aim.locked = true;
	game.touched = true;
	audio.tick();
}

const input = createInput( {
	surface: elements.stage,
	stage,
	isActive: isAiming,
	onDrag( drag ) {
		if ( ! game.drag ) {
			game.dragBase = { angle: game.aim.angle, power: game.aim.power };
		}
		game.drag = drag;
		game.touched = true;
		const { aim, dragBase } = game;
		if ( drag.cancel ) {
			// Backing out keeps the aim from the furthest point of the pull.
			aim.angle = aim.locked || drag.peakAngle === null ? dragBase.angle : drag.peakAngle;
			aim.power = dragBase.power;
		} else {
			aim.angle = aim.locked ? dragBase.angle : drag.angle;
			aim.power = drag.power;
		}
	},
	onRelease( drag ) {
		game.drag = null;
		if ( ! drag.cancel ) {
			fire();
		} else if ( drag.peakPull >= CANCEL_RADIUS ) {
			// A real pull that was taken back also frees a locked aim.
			game.aim.locked = false;
		}
	},
	onKey( action, big ) {
		const { aim } = game;
		if ( action === 'left' || action === 'right' ) {
			nudge( action === 'left' ? -1 : 1, big );
		} else if ( action === 'up' || action === 'down' ) {
			aim.power = Math.max( 1, Math.min( POWERS, aim.power + ( action === 'up' ? 1 : -1 ) ) );
			game.touched = true;
		} else if ( action === 'shoot' ) {
			fire();
		} else {
			aim.locked = false;
		}
	},
} );

holdToRepeat( elements[ 'nudge-left' ], () => nudge( -1 ) );
holdToRepeat( elements[ 'nudge-right' ], () => nudge( 1 ) );

elements[ 'play-daily' ].addEventListener( 'click', playDaily );
for ( const button of document.querySelectorAll( '[data-tier]' ) ) {
	button.addEventListener( 'click', () => playRandom( button.dataset.tier ) );
}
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
document.addEventListener( 'visibilitychange', () => document.hidden && pause() );

elements.sound.checked = ! isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	sfx.tap();
} );

/* Frame loop */

function update() {
	game.frame++;
	if ( game.screen !== 'play' || elements.paused.open ) {
		return;
	}
	if ( game.phase === 'rolling' ) {
		roll();
	} else if ( game.phase === 'settling' && --game.settle <= 0 ) {
		endShot();
	}
	for ( const drop of game.drops ) {
		drop.age++;
	}
	if ( game.thrust && --game.thrust.frames <= 0 ) {
		game.thrust = null;
	}
	if ( game.burst && ++game.burst.frame > 28 ) {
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
	const top = hud.y + hud.height + 2;
	let bottom = elements.bar.hidden ? stage.height - 2 : bar.y - 1;
	if ( elements.result.open ) {
		const box = stage.rect( elements.result );
		const overlaps = box.x < stage.width && box.x + box.width > 0;
		if ( overlaps && box.y - top >= 110 ) {
			bottom = Math.min( bottom, box.y - 4 );
		}
	}
	return fitTable( { x: 1, y: top, width: stage.width - 2, height: bottom - top } );
}

function drawTable( fit ) {
	const key = `${ fit.ox }/${ fit.oy }/${ fit.across }/${ stage.width }/${ stage.height }`;
	if ( ! layers.has( key ) ) {
		// Keep only the play table, the result table and the title table.
		if ( layers.size > 3 ) {
			layers.clear();
		}
		const layer = new OffscreenCanvas( stage.width, stage.height );
		paintTable( layer.getContext( '2d' ), stage.width, stage.height, fit, palette );
		layers.set( key, layer );
	}
	stage.ctx.drawImage( layers.get( key ), 0, 0 );
}

// While a first-time player has not touched the table, a ghost thumb shows the pull.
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

function hintText( cancelling ) {
	if ( game.phase !== 'aim' ) {
		return game.flashFrames > 0 ? game.flash : '';
	}
	if ( cancelling ) {
		return 'Let go to cancel';
	}
	if ( game.flashFrames > 0 ) {
		return game.flash;
	}
	if ( game.aim.locked ) {
		return 'Aim locked. Pull back to shoot.';
	}
	return game.coach ? 'Drag back, let go' : '';
}

function setText( element, text ) {
	if ( element.textContent !== String( text ) ) {
		element.textContent = text;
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

	const aiming = game.phase === 'aim' && ! elements.result.open;
	const demo = aiming && ! drag ? demoDrag( fit ) : null;
	const cancelling = Boolean( drag && drag.cancel && drag.peakPull >= CANCEL_RADIUS );
	let power = aim.power;
	if ( demo ) {
		power = Math.max( 1, Math.round( aim.power * demo.pull ) );
	}

	if ( aiming ) {
		paintAim( ctx, fit, palette, aimPath( power ), cancelling );
		paintCue( ctx, fit, palette, toX( fit, sim.x[ 0 ] ), toY( fit, sim.y[ 0 ] ), DIR_X[ aim.angle ], DIR_Y[ aim.angle ], power / POWERS );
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
			paintBall( ctx, palette, toX( fit, sim.x[ index ] ), toY( fit, sim.y[ index ] ), fit.ball, index );
		}
	}
	if ( drag && aiming ) {
		paintDrag( ctx, palette, drag, cancelling );
	} else if ( demo ) {
		paintDrag( ctx, palette, demo, false, true );
	}
	if ( game.burst ) {
		paintBurst( ctx, palette, toX( fit, game.burst.x ), toY( fit, game.burst.y ), game.burst.frame );
	}

	setText( elements.shots, shotsLeft() );
	setText( elements.balls, ballsLeft() );
	setText( elements.hint, hintText( cancelling ) );
	const shown = aiming ? power : 0;
	if ( elements.power.getAttribute( 'aria-valuenow' ) !== String( shown ) ) {
		elements.power.setAttribute( 'aria-valuenow', shown );
		elements.power.style.setProperty( '--value', shown / POWERS );
	}
	elements[ 'nudge-left' ].disabled = ! aiming;
	elements[ 'nudge-right' ].disabled = ! aiming;
}

// Title art: a small table with a shot lined up, drawn in the zone the layout keeps clear.
const titleTable = createState( [ { x: 56, y: 150 }, { x: 30, y: 62 }, { x: 74, y: 96 }, { x: 62, y: 28 } ] );
const titleWork = cloneState( titleTable );
const titleAngle = angleToward( 30 - 56 + 2, 62 - 150 );
const titlePath = preview( titleTable, titleWork, titleAngle, 16 );

function renderTitle() {
	const { ctx, width, height } = stage;
	const zone = stage.rect( elements[ 'title-art' ] );
	if ( zone.height < 44 || zone.width < 40 ) {
		ctx.fillStyle = palette.void;
		ctx.fillRect( 0, 0, width, height );
		return;
	}
	const fit = fitTable( { x: zone.x, y: zone.y + 2, width: zone.width, height: zone.height - 4 } );
	drawTable( fit );
	paintAim( ctx, fit, palette, titlePath );
	paintCue( ctx, fit, palette, toX( fit, titleTable.x[ 0 ] ), toY( fit, titleTable.y[ 0 ] ), DIR_X[ titleAngle ], DIR_Y[ titleAngle ], 0.6 );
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
			moving: game.phase === 'rolling' || game.phase === 'settling',
			puzzle: puzzle ? Object.freeze( { seed: puzzle.seed, tier: game.tier, par: puzzle.par, best: puzzle.best, day: game.mode === 'daily' ? game.day : null } ) : null,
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
				for ( const dialog of [ elements.paused, elements.result ] ) {
					if ( dialog.open ) {
						dialog.dataset.silent = '1';
						dialog.close();
					}
				}
				load( puzzle, tier, 'random' );
			}
			return Boolean( puzzle );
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
