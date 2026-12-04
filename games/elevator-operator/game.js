/**
 * Elevator operator: the shell around the building. This file owns the
 * screens, the session, the thumb, the little celebrations and the debug
 * hook. The rules live in sim.js, who turns up is decided in spawner.js,
 * people are walked about by cast.js and the drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, TYPES, TIPS, STRIKES, SHIFT, SESSION, ROUNDS, MAX_FLOORS, roundRules } from './rules.js';
import { createRun, advance, nextRound, steer, release, goTo, aimedFloor, addPassenger } from './sim.js';
import { createBot, drive, PROFILES } from './bot.js';
import { createLayout } from './layout.js';
import { createThumb, bindThumb } from './input.js';
import { createScene, drawScene } from './render.js';
import { createCast } from './cast.js';
import { sound, extras } from './audio.js';

const BEST_KEY = 'mg-elevator-operator-best';
const PLAYED_KEY = 'mg-elevator-operator-played';

// A summary ignores taps for a moment, so the end of a drag does not dismiss it.
const DIALOG_GUARD = 450;
// How long news stays up.
const NEWS_TIME = 2.2;
// CSS pixels kept under the HUD for the news.
const NEWS_ROW = 38;
// How long the building shakes at a strike or a landing.
const SHAKE_TIME = 0.2;
// The beat between the third strike and the result, so the last storm-off is seen.
const END_BEAT = 1.3;
// The crane: seconds for the new floor to come down.
const CRANE_TIME = 1.1;
// The title's art is left out when its zone is shorter than this, in art pixels.
const ART_ROOM = 100;
// The least a four-floor building needs.
const ART_FULL = 132;

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';
const BOT = PROFILES[ query.get( 'bot' ) ] ? query.get( 'bot' ) : 'sharp';

const elements = Object.fromEntries(
	[
		'game', 'hud', 'score', 'lives', 'shift-meter', 'pause', 'news', 'hint', 'title', 'title-art', 'play', 'best-title', 'safe-bottom',
		'paused', 'sound', 'motor', 'music', 'summary', 'summary-title', 'summary-extras', 'summary-note', 'summary-tips', 'summary-lives',
		'result', 'result-title', 'result-note', 'result-score', 'result-floors', 'result-best',
	].map( ( id ) => [ id, document.getElementById( id ) ] )
);

const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );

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
	// title, playing, paused, summary (between rounds), ending (the beat
	// after the third strike) or over.
	mode: 'title',
	seed: 1,
	run: null,
	layout: null,
	scene: null,
	cast: createCast(),
	best: read( BEST_KEY ),
	bestBefore: 0,
	// Only someone who has never made a delivery is coached.
	firstTime: read( PLAYED_KEY ) === 0,
	// What the first-timer has done so far this session.
	steered: false,
	pickedUp: false,
	bot: null,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	// Set once the debug hook has helped a session, so it cannot set a best.
	assisted: false,
	// The crane between rounds: { age, block, landed, dust }.
	crane: null,
	shake: 0,
	// Seconds left of the rush warning.
	rush: 0,
	news: 0,
	ending: 0,
	dialogAt: 0,
	// Set when the debug hook closes a summary, so closing it goes nowhere.
	jump: false,
	// The mode to go back to after a pause.
	before: 'playing',
};

let palette = readPalette();
// Set when the stage changes size, so everything is laid out again.
let resized = true;
const stage = createStage( elements.game, {
	onResize: () => {
		resized = true;
	},
} );

const thumb = createThumb();

/*
 * Layout.
 */

/** The playfield in art pixels, and how much of its top and bottom to keep clear. */
function measure() {
	// The HUD has no box while the title is up, so show it for the reading.
	const hidden = elements.hud.hidden;
	elements.hud.hidden = false;
	const hud = stage.rect( elements.hud );
	const pixel = elements.game.clientHeight / ( stage.height || 1 );
	// Under the HUD a row is kept for the news, so it never covers the top floor.
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	const bar = elements.hud.getBoundingClientRect();
	document.documentElement.style.setProperty( '--eo-news', `${ Math.round( bar.bottom - frame.top ) }px` );
	return {
		width: stage.width,
		height: stage.height,
		top: hud.y + hud.height + Math.ceil( NEWS_ROW / ( pixel || 1 ) ),
		bottom: Math.ceil( elements[ 'safe-bottom' ].offsetHeight / ( pixel || 1 ) ),
		pixel,
		hidden,
	};
}

/** Lays the building out for a number of floors and paints it. */
function build( floors ) {
	const size = measure();
	elements.hud.hidden = size.hidden;
	const layout = createLayout( { ...size, floors } );
	return { layout, scene: createScene( layout, palette ) };
}

/** Tells the page where the roof is, so the line of coaching sits just over it. */
function placeRoof() {
	const { layout } = game;
	const canvas = elements.game.getBoundingClientRect();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	const roof = canvas.top - frame.top + ( layout.roofY - layout.roof - 4 ) * layout.pixel;
	document.documentElement.style.setProperty( '--eo-roof', `${ Math.round( frame.height - roof ) }px` );
}

function rebuild() {
	if ( ! game.run ) {
		return;
	}
	const landed = game.crane?.landed;
	const built = build( game.run.floors + ( landed ? 1 : 0 ) );
	game.layout = built.layout;
	game.scene = built.scene;
	thumb.perFloor = built.layout.thumbFloor;
	placeRoof();
	if ( game.crane && ! landed ) {
		game.crane.block = build( game.run.floors + 1 ).scene;
	}
}

/*
 * The title's art: a small building of its own in the zone the layout keeps
 * clear, where a sharp operator works a quiet round, over and over.
 */

let demo = null;

function buildDemo() {
	const zone = stage.rect( elements[ 'title-art' ] );
	if ( zone.height < ART_ROOM ) {
		// Too short to show a building in, as on a phone lying down.
		demo = null;
		return;
	}
	const run = createRun( { seed: 11 } );
	// Four floors at their shortest need a little more than a small phone's
	// zone has; the building then borrows a few pixels of the gaps around it.
	const height = Math.max( zone.height, ART_FULL );
	const layout = createLayout( { width: stage.width, height, top: 0, floors: run.floors, pixel: 2 } );
	demo = { run, layout, scene: createScene( layout, palette ), cast: createCast(), bot: createBot( 'sharp', 11 ), y: zone.y - Math.ceil( ( height - zone.height ) * 0.7 ) };
}

function updateDemo( step ) {
	if ( ! demo ) {
		return;
	}
	const { run } = demo;
	drive( run, demo.bot );
	advance( run );
	demo.cast.read( run, run.events, demo.layout );
	run.events.length = 0;
	demo.cast.update( run, demo.layout, step );
	if ( run.phase !== 'play' && run.phase !== 'last' ) {
		// Start the round again, quietly.
		demo.run = createRun( { seed: 11 } );
		demo.bot = createBot( 'sharp', 11 );
		demo.cast.reset();
	}
}

/*
 * The HUD.
 */

const SVG = 'http://www.w3.org/2000/svg';

function hearts( element, left, pulse = -1 ) {
	const kept = Math.max( 0, left );
	const icons = [];
	for ( let index = 0; index < STRIKES.most; index++ ) {
		const lost = index >= kept;
		const icon = document.createElementNS( SVG, 'svg' );
		// The heart just lost blinks.
		icon.setAttribute( 'class', `mg-icon${ lost ? ' is-lost' : '' }${ index === pulse ? ' eo-pulse' : '' }` );
		icon.setAttribute( 'aria-hidden', 'true' );
		const use = document.createElementNS( SVG, 'use' );
		// A strike is a hollow heart: the shape changes, not just the color.
		use.setAttribute( 'href', `../../design-system/icons.svg#${ lost ? 'heart-empty' : 'heart' }` );
		icon.append( use );
		icons.push( icon );
	}
	element.replaceChildren( ...icons );
	element.setAttribute( 'aria-label', `${ kept } ${ kept === 1 ? 'strike' : 'strikes' } left` );
}

function showNews( text, loss = false ) {
	if ( ! loss && game.news > 0.7 && elements.news.classList.contains( 'is-loss' ) ) {
		// A strike is not talked over.
		return;
	}
	elements.news.textContent = text;
	elements.news.classList.toggle( 'is-loss', loss );
	elements.news.hidden = false;
	game.news = NEWS_TIME;
}

function say( text ) {
	if ( elements.hint.textContent !== text ) {
		elements.hint.textContent = text;
	}
	elements.hint.hidden = ! text;
}

/** Coaches a first-time player through their first delivery, one line at a time. */
function coach() {
	let text = '';
	const { run } = game;
	if ( game.firstTime && game.mode === 'playing' && run && run.round === 1 && ! game.autoplay ) {
		if ( run.delivered === 0 ) {
			if ( run.riders.length ) {
				const floor = run.riders[ 0 ].to + 1;
				text = run.car.held ? `Let go at floor ${ floor }` : `Drag up to floor ${ floor }`;
			} else if ( run.waiting.length ) {
				text = 'Stop at their floor to pick them up';
			}
		} else if ( ! game.pickedUp && run.waiting.length && ! run.riders.length ) {
			text = 'Stop at a floor to pick up';
		}
	}
	say( text );
}

function showScore( pop = false ) {
	elements.score.textContent = game.run ? game.run.tips : 0;
	if ( pop ) {
		elements.score.classList.remove( 'eo-pop' );
		void elements.score.offsetWidth;
		elements.score.classList.add( 'eo-pop' );
	}
}

/*
 * The session.
 */

function pickSeed() {
	return DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) || 1 : ( Date.now() % 2147483647 ) + 1;
}

function startSession() {
	game.seed = pickSeed();
	game.firstTime = read( PLAYED_KEY ) === 0;
	// A debug session, a fixed seed included, never sets a best.
	game.assisted = game.autoplay || ( DEBUG && query.has( 'seed' ) );
	const round = DEBUG && query.has( 'round' ) ? Math.max( 1, Math.min( ROUNDS.length, Number( query.get( 'round' ) ) || 1 ) ) : 1;
	game.assisted ||= round !== 1;
	// The lesson's shelter is for a real first session only, so that a seed
	// plays here as it does in the check tool.
	game.run = createRun( { seed: game.seed, round, lesson: game.firstTime && ! game.assisted } );
	game.bot = createBot( BOT, game.seed );
	game.cast.reset();
	Object.assign( game, { mode: 'playing', bestBefore: game.best, steered: false, pickedUp: false, crane: null, shake: 0, rush: 0, ending: 0 } );
	rebuild();
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.news.hidden = true;
	showScore();
	hearts( elements.lives, STRIKES.most );
	// Focus left on a button would let a key press it mid-round.
	document.activeElement?.blur?.();
	thumb.drop();
	sfx.confirm();
}

/** One thing that happened in the run, shown and sounded. */
function react( event ) {
	const { run } = game;
	switch ( event.type ) {
		case 'round': {
			const type = event.intro && TYPES[ event.intro ];
			showNews( type ? `New: ${ type.name.toLowerCase() }. ${ type.note }` : `Round ${ event.round }` );
			break;
		}
		case 'arrive':
			sound.ding();
			break;
		case 'board':
			game.pickedUp ||= run.delivered > 0;
			sound.board();
			break;
		case 'deliver':
			// Tips that land together climb the scale.
			sound.tip( event.index || 0 );
			showScore( true );
			if ( game.firstTime && ! game.assisted ) {
				// They have the hang of it: no coaching next time.
				write( PLAYED_KEY, 1 );
			}
			if ( run.tips > game.best && ! game.assisted ) {
				// Saved as it happens, so closing the tab keeps it.
				game.best = run.tips;
				write( BEST_KEY, game.best );
			}
			break;
		case 'sweep':
			showNews( `Sweep +${ event.bonus }` );
			showScore( true );
			sound.sweep();
			break;
		case 'warn':
			sound.warn();
			break;
		case 'strike':
			game.shake = stillness.matches ? 0 : SHAKE_TIME;
			hearts( elements.lives, STRIKES.most - event.strikes, STRIKES.most - event.strikes );
			showNews( `${ TYPES[ event.kind ]?.name ?? 'Passenger' } stormed off`, true );
			sound.strike();
			break;
		case 'rushwarn':
			game.rush = event.seconds + 1;
			showNews( 'Rush hour in the lobby' );
			sound.rush();
			break;
		case 'last':
			showNews( 'Last calls' );
			break;
		case 'refused':
			// Someone was left on the landing: say why.
			showNews( event.reason === 'full' ? 'Car full' : 'The star rides alone' );
			break;
	}
}

function readEvents() {
	const { run } = game;
	const events = run.events.splice( 0 );
	// Nothing an effect does may stop the round: each is tried on its own.
	try {
		game.cast.read( run, events, game.layout );
	} catch ( error ) {
		console.error( error );
	}
	for ( const event of events ) {
		try {
			react( event );
		} catch ( error ) {
			console.error( error );
		}
	}
	// Where the session goes next is read from the run itself, not from an event.
	if ( game.mode !== 'playing' ) {
		return;
	}
	if ( run.phase === 'over' ) {
		game.mode = 'ending';
		game.ending = END_BEAT;
		say( '' );
	} else if ( run.phase === 'between' ) {
		endRound();
	} else if ( run.phase === 'done' ) {
		finish();
	}
}

/** Fills a row of small tags. */
function tags( element, texts ) {
	element.replaceChildren(
		...texts.map( ( text ) => {
			const item = document.createElement( 'span' );
			item.className = 'mg-tag';
			item.textContent = text;
			return item;
		} )
	);
	element.hidden = ! texts.length;
}

function endRound() {
	const { run } = game;
	game.mode = 'summary';
	say( '' );
	elements.news.hidden = true;
	thumb.drop();
	showScore();
	elements[ 'summary-title' ].textContent = `Round ${ run.round } done`;
	elements[ 'summary-tips' ].textContent = run.roundTips;
	hearts( elements[ 'summary-lives' ], STRIKES.most - run.strikes );
	tags( elements[ 'summary-extras' ], run.roundStrikes === 0 ? [ `Clean round +${ TIPS.cleanRound }` ] : [] );
	// A first-timer who has made a delivery is not one next session.
	game.firstTime &&= read( PLAYED_KEY ) === 0;
	// What the next round brings, in a sentence.
	const next = roundRules( run.round + 1 );
	const type = next.intro && TYPES[ next.intro ];
	elements[ 'summary-note' ].textContent = type ? `Next: ${ type.name.toLowerCase() }. ${ type.note }.` : '';
	elements[ 'summary-note' ].hidden = ! type;
	// The crane brings the next floor while the summary is read.
	game.crane = { age: 0, block: build( Math.min( MAX_FLOORS, run.floors + 1 ) ).scene, landed: false, dust: [] };
	game.dialogAt = performance.now();
	elements.summary.showModal();
	sound.round();
}

/** The new floor is down: the building is one taller from here. */
function land() {
	const crane = game.crane;
	if ( ! crane || crane.landed ) {
		return;
	}
	crane.landed = true;
	game.layout = crane.block.layout;
	game.scene = crane.block;
	thumb.perFloor = game.layout.thumbFloor;
	placeRoof();
	game.shake = stillness.matches ? 0 : SHAKE_TIME;
	const y = game.layout.roofY;
	crane.dust = stillness.matches ? [] : Array.from( { length: 10 }, ( unused, index ) => ( { x: game.layout.left + ( index * ( game.layout.right - game.layout.left ) ) / 9, y, vx: ( index - 4.5 ) * 3, vy: -8 - ( index % 3 ) * 4, age: 0 } ) );
	sound.thud();
}

function finish() {
	const { run } = game;
	const complete = run.phase === 'done';
	const isBest = run.tips > game.bestBefore && ! game.assisted;
	game.mode = 'over';
	say( '' );
	elements.news.hidden = true;
	thumb.drop();
	showScore();
	elements[ 'result-title' ].textContent = isBest ? 'New best' : complete ? 'Shift done' : 'Shift over';
	elements[ 'result-note' ].textContent = complete ? ( run.strikes ? 'The whole building, served.' : 'Not one passenger lost.' ) : 'Three stormed off.';
	elements[ 'result-score' ].textContent = run.tips;
	elements[ 'result-floors' ].textContent = run.floors;
	elements[ 'result-best' ].textContent = game.best;
	game.dialogAt = performance.now();
	elements.result.showModal();
	if ( isBest || complete ) {
		sound.best();
	} else {
		sound.over();
	}
}

function pause() {
	if ( ( game.mode === 'playing' || game.mode === 'ending' ) && ! elements.paused.open ) {
		game.before = game.mode;
		game.mode = 'paused';
		// A drag in hand is let go, so the car is not left between floors.
		thumb.drop().forEach( command );
		say( '' );
		elements.paused.showModal();
	}
}

/*
 * The thumb.
 */

function command( action ) {
	const { run } = game;
	if ( ! run || game.autoplay ) {
		return;
	}
	if ( action.type === 'steer' ) {
		steer( run, action.floors );
		game.steered = true;
	} else if ( action.type === 'release' ) {
		release( run );
	} else if ( action.type === 'tap' ) {
		// A tap on a floor sends the car there.
		const rect = elements.game.getBoundingClientRect();
		const y = ( ( action.y - rect.top ) * stage.height ) / ( rect.height || 1 );
		const floor = game.layout.floorAt( y );
		if ( floor >= 0 ) {
			goTo( run, floor );
			sfx.tap();
		}
	}
}

bindThumb( {
	thumb,
	isLive: () => game.mode === 'playing' && ! game.autoplay,
	onCommand: command,
	onStep( direction ) {
		if ( game.run ) {
			goTo( game.run, aimedFloor( game.run ) + direction );
		}
	},
} );

/*
 * The loop.
 */

function age( step ) {
	game.shake = Math.max( 0, game.shake - step );
	game.rush = Math.max( 0, game.rush - step );
	if ( game.news > 0 ) {
		game.news -= step;
		if ( game.news <= 0 ) {
			elements.news.hidden = true;
		}
	}
	const crane = game.crane;
	if ( crane ) {
		crane.age += step;
		if ( ! crane.landed && crane.age >= CRANE_TIME ) {
			land();
		}
		for ( const puff of crane.dust ) {
			puff.age += step;
			puff.x += puff.vx * step;
			puff.y += puff.vy * step;
			puff.vy += 40 * step;
		}
		crane.dust = crane.dust.filter( ( puff ) => puff.age < 0.6 );
	}
	if ( game.run && game.layout ) {
		game.cast.update( game.run, game.layout, step );
	}
}

function update( step ) {
	if ( game.mode === 'title' ) {
		updateDemo( step );
		return;
	}
	if ( game.mode === 'ending' ) {
		// The last passenger storms off before the result comes up.
		age( step );
		game.ending -= step;
		if ( game.ending <= 0 ) {
			finish();
		}
		return;
	}
	if ( game.mode === 'summary' || game.mode === 'over' ) {
		// The building goes on behind the summary: the crane, the last walk out.
		age( step );
		extras.tick( step, { between: game.mode === 'summary' } );
		return;
	}
	if ( game.mode !== 'playing' ) {
		return;
	}
	const { run } = game;
	if ( game.autoplay ) {
		drive( run, game.bot );
	}
	advance( run );
	readEvents();
	age( step );
	extras.tick( step, { speed: Math.abs( run.car.vel ), playing: true, hurry: run.clock > SHIFT.length - 10 } );
	coach();
}

function render( time ) {
	const { ctx, width, height } = stage;
	const still = stillness.matches;
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, width, height );
	// A few stars.
	for ( let index = 0; index < 40; index++ ) {
		ctx.fillStyle = index % 5 ? palette.haze : palette.mist;
		ctx.fillRect( ( index * 53 ) % width, ( index * 97 ) % Math.max( 1, height - 60 ), 1, 1 );
	}

	if ( game.mode === 'title' ) {
		if ( resized ) {
			resized = false;
			buildDemo();
		}
		if ( demo ) {
			drawScene( ctx, demo.scene, { run: demo.run, time, y: demo.y, still, actors: demo.cast.list(), pops: demo.cast.pops, bounce: still ? 0 : demo.cast.bounce() } );
		}
		return;
	}
	if ( resized ) {
		resized = false;
		rebuild();
	}
	if ( ! game.scene || ! game.run ) {
		return;
	}
	const { run, cast, crane } = game;
	let hanging = null;
	if ( crane && ! crane.landed ) {
		// From under the HUD down to its place on the roof.
		const block = crane.block.layout;
		const rest = block.roofY - block.roof - 4;
		const from = block.top - block.floorH - block.roof;
		const part = Math.min( 1, crane.age / CRANE_TIME );
		hanging = { block: crane.block, y: from + ( rest - from ) * part * part, landed: false, dust: [] };
	} else if ( crane ) {
		hanging = { block: crane.block, landed: true, dust: crane.dust };
	}
	drawScene( ctx, game.scene, {
		run,
		time,
		still,
		actors: cast.list(),
		pops: cast.pops,
		bounce: still ? 0 : cast.bounce(),
		salute: cast.salute,
		shake: game.shake,
		rush: game.rush,
		calm: run.calm > 0,
		aimed: run.car.held && game.mode === 'playing' ? aimedFloor( run ) : null,
		crane: game.mode === 'summary' ? hanging : null,
	} );
	// The round's line fills toward closing time.
	const gone = Math.min( 1, run.clock / SHIFT.length );
	elements[ 'shift-meter' ].style.setProperty( '--value', gone.toFixed( 3 ) );
	elements[ 'shift-meter' ].setAttribute( 'aria-valuenow', Math.round( gone * 100 ) );
}

const loop = createLoop( { update, render, step: STEP } );

onLook( () => {
	palette = readPalette();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
	resized = true;
} );

/*
 * Buttons and dialogs.
 */

elements.play.addEventListener( 'click', startSession );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
document.addEventListener( 'keydown', ( event ) => {
	if ( event.code === 'KeyP' && game.mode === 'paused' ) {
		// P goes on as well as pausing.
		event.preventDefault();
		elements.paused.close();
	} else if ( ( event.code === 'KeyP' || event.code === 'Escape' ) && ( game.mode === 'playing' || game.mode === 'ending' ) ) {
		event.preventDefault();
		pause();
	}
} );
elements.paused.addEventListener( 'close', () => {
	if ( game.mode !== 'paused' ) {
		// The debug hook has already moved on.
		return;
	}
	game.mode = game.before;
	document.activeElement?.blur?.();
	sfx.confirm();
} );

/**
 * Whether a summary's closing should be undone: it closed inside its guard,
 * which a second Escape can do, or the debug hook closed it to go elsewhere.
 */
function stays( dialog ) {
	if ( game.jump ) {
		game.jump = false;
		return true;
	}
	if ( performance.now() - game.dialogAt < DIALOG_GUARD ) {
		dialog.showModal();
		return true;
	}
	return false;
}

/** Leaves the summary for the next round. */
function goOn() {
	const { run } = game;
	land();
	game.crane = null;
	nextRound( run );
	game.mode = 'playing';
	rebuild();
	document.activeElement?.blur?.();
	sfx.confirm();
	readEvents();
}

elements.summary.addEventListener( 'close', () => {
	if ( ! stays( elements.summary ) ) {
		goOn();
	}
} );
elements.result.addEventListener( 'close', () => {
	if ( ! stays( elements.result ) ) {
		startSession();
	}
} );

for ( const dialog of [ elements.summary, elements.result ] ) {
	// A summary is only left by going on, so Escape should not strand the player.
	dialog.addEventListener( 'cancel', ( event ) => event.preventDefault() );
	dialog.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
		if ( performance.now() - game.dialogAt < DIALOG_GUARD ) {
			event.preventDefault();
		}
	} );
	// One tap anywhere goes on: the title, the numbers, the padding and the building behind.
	dialog.addEventListener( 'click', ( event ) => {
		if ( event.target.closest( 'button' ) ) {
			return;
		}
		if ( performance.now() - game.dialogAt >= DIALOG_GUARD ) {
			dialog.close();
		} else {
			dialog.querySelector( 'button' ).focus();
		}
	} );
}
// A click on the pause dialog's padding takes focus off its button, and
// the keyboard with it. Hand it back.
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

document.addEventListener( 'visibilitychange', () => document.hidden && pause() );

elements.sound.checked = ! isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	sfx.tap();
} );
for ( const name of [ 'motor', 'music' ] ) {
	elements[ name ].checked = extras[ name ].isOn();
	elements[ name ].addEventListener( 'change', () => {
		extras[ name ].setOn( elements[ name ].checked );
		sfx.tap();
	} );
}

if ( game.best ) {
	elements[ 'best-title' ].textContent = `Best ${ game.best } in tips`;
	elements[ 'best-title' ].hidden = false;
}

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it: ?seed=7 fixes the session,
 * ?round=3 starts on a later round, ?autoplay=1 lets a bot play and
 * ?bot=NAME picks which (sloppy, average, sharp, greedy, fifo, planner,
 * parked, random). A session the hook has helped, a fixed seed included,
 * does not set a best.
 */
const snapshot = () => {
	const { run, layout } = game;
	const base = {
		mode: game.mode,
		seed: game.seed,
		best: game.best,
		firstTime: game.firstTime,
		autoplay: game.autoplay,
		bot: game.autoplay ? BOT : null,
		assisted: game.assisted,
		news: elements.news.hidden ? '' : elements.news.textContent,
		coach: elements.hint.hidden ? '' : elements.hint.textContent,
	};
	if ( ! run ) {
		return base;
	}
	const person = ( passenger ) => ( { id: passenger.id, type: passenger.type, from: passenger.from, to: passenger.to, patience: passenger.patience, full: passenger.full, warned: passenger.warnedAt !== null } );
	return {
		...base,
		round: run.round,
		floors: run.floors,
		phase: run.phase,
		time: run.time,
		clock: run.clock,
		shift: SHIFT.length,
		tips: run.tips,
		roundTips: run.roundTips,
		strikes: run.strikes,
		delivered: run.delivered,
		calm: run.calm,
		lesson: run.lesson,
		car: { pos: run.car.pos, vel: run.car.vel, goal: run.car.goal, held: run.car.held, floor: run.car.floor, doors: run.car.doors, door: run.car.door },
		riders: run.riders.map( person ),
		waiting: run.waiting.map( person ),
		stats: { ...run.stats },
		rush: { at: run.spawn.rushAt, left: run.spawn.rushLeft },
		// Where things are on screen, in CSS pixels from the canvas's corner.
		layout: layout && {
			floorHeight: layout.floorH * layout.pixel,
			thumbFloor: layout.thumbFloor,
			floorY: Array.from( { length: layout.floors }, ( unused, floor ) => ( layout.rowTop( floor ) + layout.floorH / 2 ) * layout.pixel ),
			carX: ( layout.carX + layout.carW / 2 ) * layout.pixel,
		},
	};
};

window.__game = {
	debug: DEBUG,
	get state() {
		return snapshot();
	},
};

if ( DEBUG ) {
	const live = () => game.run && ( game.mode === 'playing' || game.mode === 'paused' );
	Object.assign( window.__game, {
		/** Jumps to the start of a round, keeping tips and strikes. */
		setRound( number ) {
			if ( ! game.run || game.mode === 'title' ) {
				return;
			}
			// Closing a summary would otherwise carry on to the round after it.
			game.jump = elements.summary.open || elements.result.open;
			[ elements.summary, elements.result, elements.paused ].forEach( ( dialog ) => dialog.open && dialog.close() );
			const round = Math.max( 1, Math.min( ROUNDS.length, Math.round( Number( number ) ) || 1 ) );
			const fresh = createRun( { seed: game.seed, round } );
			fresh.tips = game.run.tips;
			fresh.strikes = Math.min( STRIKES.most - 1, game.run.strikes );
			Object.assign( game, { run: fresh, mode: 'playing', crane: null, assisted: true, ending: 0 } );
			game.cast.reset();
			hearts( elements.lives, STRIKES.most - fresh.strikes );
			rebuild();
			showScore();
		},
		/** Turns a bot on (by name, or true for the one in the address) or off. */
		autoplay( on ) {
			game.autoplay = Boolean( on );
			game.assisted ||= game.autoplay;
			game.bot = createBot( PROFILES[ on ] ? on : BOT, game.seed );
			thumb.drop().forEach( ( action ) => game.run && action.type === 'release' && release( game.run ) );
		},
		/** Puts a passenger on a floor. Floors count from 1 here, as on screen. */
		spawn( { type = 'clerk', from = 1, to = 2, patience } = {} ) {
			if ( ! live() ) {
				return null;
			}
			game.assisted = true;
			const passenger = addPassenger( game.run, { type, from: from - 1, to: to - 1, patience } );
			return passenger ? passenger.id : null;
		},
		/** Sends the car to a floor, counted from 1. */
		goTo( floor ) {
			if ( live() ) {
				game.assisted = true;
				goTo( game.run, floor - 1 );
			}
		},
		/** Brings on the rush now, if the round has one still to come. */
		rush() {
			if ( live() && game.run.spawn && ! game.run.spawn.rushBegun ) {
				game.assisted = true;
				game.run.spawn.rushAt = game.run.clock + SHIFT.rushWarn;
				if ( ! roundRules( game.run.round ).rush ) {
					// A round with no rush of its own: borrow one.
					game.run.spawn.rushWarned = true;
					game.run.spawn.rushBegun = true;
					game.run.spawn.rushLeft = 4;
					game.run.spawn.rushDue = game.run.clock + SHIFT.rushWarn;
					game.run.events.push( { type: 'rushwarn', seconds: SHIFT.rushWarn } );
				}
			}
		},
		/** Runs the game forward by this many seconds at once. */
		skip( seconds ) {
			game.assisted = true;
			for ( let left = Number( seconds ) || 0; left > 0 && ( game.mode === 'playing' || game.mode === 'ending' ); left -= STEP ) {
				update( STEP );
			}
		},
		/** Ends the round's arrivals now, so the summary comes once the building is empty. */
		lastCalls() {
			if ( live() ) {
				game.assisted = true;
				game.run.clock = Math.max( game.run.clock, SHIFT.length );
				game.run.spawn.rushLeft = 0;
			}
		},
		session: SESSION,
	} );
}

loop.start();
