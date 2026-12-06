/**
 * Elevator operator: the shell around the building. This file owns the
 * screens, the session, the thumb, the little celebrations and the debug
 * hook. The rules live in sim.js, who turns up is decided in spawner.js,
 * people are walked about by cast.js and the drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, CAR, TYPES, TIPS, STRIKES, SHIFT, SESSION, ROUNDS, MAX_FLOORS, NOVICE, roundRules, streakTimes } from './rules.js';
import { createRun, advance, nextRound, steer, release, goTo, aimedFloor, addPassenger, gawping, starHere, shiftGone, ending } from './sim.js';
import { createBot, drive, PROFILES } from './bot.js';
import { createLayout } from './layout.js';
import { createThumb, bindThumb } from './input.js';
import { createScene, drawScene, drawFigure } from './render.js';
import { createCast } from './cast.js';
import { createLedger } from './ledger.js';
import { sound, extras } from './audio.js';

const BEST_KEY = 'mg-elevator-operator-best';
const PLAYED_KEY = 'mg-elevator-operator-played';
// The best tips ever earned in each round, on its own: like is compared with like.
const MARKS_KEY = 'mg-elevator-operator-rounds';
const SESSIONS_KEY = 'mg-elevator-operator-sessions';

// A summary only goes on for a fresh tap, begun after it has been up this
// long: not the end of a drag, a resting thumb lifting, or a floor tap in rhythm.
const DIALOG_GUARD = 700;
// How long news stays up.
const NEWS_TIME = 2.2;
// Seconds a halved streak stays struck out before what is left of it shows.
const STREAK_LOST = 1.2;
// CSS pixels kept under the HUD for the news.
const NEWS_ROW = 38;
// How long the building shakes at a strike or a landing.
const SHAKE_TIME = 0.2;
// The beat between the third strike and the result, so the last storm-off is seen.
const END_BEAT = 1.3;
// The beat after the last round: the lights come on and the tips are counted.
const FINALE = 2;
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
		'game', 'hud', 'score', 'lives', 'round-number', 'shift-meter', 'pause', 'news', 'calm', 'streak', 'hint', 'title', 'title-art', 'play', 'best-title', 'safe-bottom',
		'paused', 'sound', 'motor', 'music', 'summary', 'summary-title', 'summary-extras', 'summary-next', 'summary-sprite', 'summary-note', 'summary-tips', 'summary-strikes', 'summary-lives',
		'result', 'result-title', 'result-extras', 'result-note', 'result-score', 'result-round', 'result-best',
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

/** The most tips ever earned in each round, to measure a round against. */
function readMarks() {
	try {
		const marks = JSON.parse( localStorage.getItem( MARKS_KEY ) );
		return Array.isArray( marks ) ? marks.map( ( mark ) => Number( mark ) || 0 ) : [];
	} catch {
		return [];
	}
}

// The best score: what is stored is the total the result shows, bonuses and all.
const ledger = createLedger( { read: () => read( BEST_KEY ), write: ( value ) => write( BEST_KEY, value ) } );

const game = {
	// title, playing, paused, summary (between rounds), ending (the beat
	// after the third strike), finale (the beat after the last round) or over.
	mode: 'title',
	seed: 1,
	run: null,
	layout: null,
	scene: null,
	cast: createCast(),
	bestBefore: 0,
	marks: readMarks(),
	// Only someone who has never made a delivery is coached.
	firstTime: read( PLAYED_KEY ) === 0,
	// What the first-timer has done so far this session.
	pickedUp: false,
	// Seconds left of the one-time "Or tap a floor".
	tapTip: 0,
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
	// The number the HUD shows, when it is being counted up to the total.
	shown: null,
	dialogAt: 0,
	// When a finger last went down, to tell a fresh tap from a lifted one.
	downAt: 0,
	// Set when the debug hook closes a summary, so closing it goes nowhere.
	jump: false,
	// The mode to go back to after a pause.
	before: 'playing',
	// Set by the debug hook to hold everything still.
	frozen: false,
	// Whether the building was staring at a star a moment ago.
	staring: false,
	// Seconds left of showing a streak that was just halved.
	streakLost: 0,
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
	elements.hud.hidden = hidden;
	return {
		width: stage.width,
		height: stage.height,
		top: hud.y + hud.height + Math.ceil( NEWS_ROW / ( pixel || 1 ) ),
		bottom: Math.ceil( elements[ 'safe-bottom' ].offsetHeight / ( pixel || 1 ) ),
		pixel,
	};
}

/** Lays the building out for a number of floors and paints it. */
function build( floors ) {
	const layout = createLayout( { ...measure(), floors } );
	return { layout, scene: createScene( layout, palette ) };
}

/** Where the top of the roof is on the page, in CSS pixels from the top of the playfield. */
function roofOf( layout ) {
	const canvas = elements.game.getBoundingClientRect();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	return canvas.top - frame.top + ( layout.roofY - layout.roof - 4 ) * layout.pixel;
}

/** Tells the page where the roof is, so the line of coaching sits just over it. */
function placeRoof() {
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	document.documentElement.style.setProperty( '--eo-roof', `${ Math.round( frame.height - roofOf( game.layout ) ) }px` );
}

function rebuild() {
	if ( ! game.run ) {
		return;
	}
	const landed = game.crane?.landed;
	const built = build( Math.min( MAX_FLOORS, game.run.floors + ( landed ? 1 : 0 ) ) );
	game.layout = built.layout;
	game.scene = built.scene;
	thumb.perFloor = built.layout.thumbFloor;
	placeRoof();
	if ( game.crane && ! landed ) {
		game.crane.block = build( Math.min( MAX_FLOORS, game.run.floors + 1 ) ).scene;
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
	const run = createRun( { seed: 11, lesson: true } );
	// Four floors at their shortest need a little more than a small phone's
	// zone has; the building then borrows a few pixels of the gap below it.
	const height = Math.max( zone.height, ART_FULL );
	const layout = createLayout( { width: stage.width, height, top: 0, floors: run.floors, pixel: 2 } );
	demo = { run, layout, scene: createScene( layout, palette ), cast: createCast(), bot: createBot( 'sharp', 11 ), y: zone.y + zone.height - height + Math.min( 4, height - zone.height ) };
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
		demo.run = createRun( { seed: 11, lesson: true } );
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

/**
 * Puts up a line of news.
 *
 * @param {string} text
 * @param {string} kind "reward" (yellow: coins), "note" (paper: a notice) or "loss" (the danger color).
 */
function showNews( text, kind = 'note' ) {
	const loss = elements.news.classList.contains( 'is-loss' ) && ! elements.news.hidden;
	if ( kind !== 'loss' && loss && game.run?.calm > 0 ) {
		// A strike is not talked over while the clocks are stopped.
		return;
	}
	elements.news.textContent = text;
	elements.news.classList.toggle( 'is-loss', kind === 'loss' );
	elements.news.classList.toggle( 'is-note', kind === 'note' );
	elements.news.hidden = false;
	elements.calm.hidden = kind !== 'loss';
	game.news = NEWS_TIME;
}

/** A line of words with its digits set in the display face. */
function words( element, text ) {
	if ( element.dataset.text === text ) {
		return;
	}
	element.dataset.text = text;
	element.replaceChildren(
		...text.split( /(\d+)/ ).filter( Boolean ).map( ( part ) => {
			if ( ! /^\d+$/.test( part ) ) {
				return part;
			}
			const digits = document.createElement( 'span' );
			digits.className = 'mg-num';
			digits.textContent = part;
			return digits;
		} )
	);
}

function say( text ) {
	words( elements.hint, text );
	elements.hint.hidden = ! text;
}

/** Coaches a first-time player through their first delivery, one line at a time. */
function coach() {
	let text = '';
	const { run } = game;
	if ( game.mode === 'playing' && run && ! game.autoplay ) {
		if ( game.firstTime && run.round === 1 && run.delivered === 0 ) {
			const rider = run.riders[ 0 ];
			if ( rider ) {
				// Coached by where the car is aimed, not by where the thumb is.
				const floor = rider.to + 1;
				if ( ! run.car.held ) {
					text = run.car.floor === rider.to ? '' : `Drag ${ rider.to > run.car.pos ? 'up' : 'down' } to floor ${ floor }`;
				} else {
					text = aimedFloor( run ) === rider.to ? 'Let go' : `Keep going to floor ${ floor }`;
				}
			} else if ( run.waiting.length && ! run.car.boarding && run.car.floor !== run.waiting[ 0 ].from ) {
				text = 'Stop at their floor to pick them up';
			}
		} else if ( game.tapTip > 0 ) {
			text = 'Or tap a floor';
		}
	}
	say( text );
}

function showScore( burst = '' ) {
	const { run } = game;
	elements.score.textContent = game.shown ?? ( run ? run.tips : 0 );
	if ( burst ) {
		elements.score.classList.remove( 'eo-pop', 'eo-burst' );
		void elements.score.offsetWidth;
		elements.score.classList.add( burst );
	}
}

/**
 * The streak of full tips, as the multiplier the next one earns.
 *
 * @param {number} was The streak before a lukewarm tip halved it, if one just did:
 *                     what was lost is shown struck out for a moment first.
 */
function showStreak( was = 0 ) {
	const { run } = game;
	if ( was ) {
		elements.streak.textContent = `Streak x${ streakTimes( was, run.round ).toFixed( 1 ) }`;
		elements.streak.hidden = false;
		// Off and on again, so a second halving flashes too.
		elements.streak.classList.remove( 'is-lost' );
		void elements.streak.offsetWidth;
		elements.streak.classList.add( 'is-lost' );
		game.streakLost = STREAK_LOST;
		return;
	}
	game.streakLost = 0;
	elements.streak.classList.remove( 'is-lost' );
	elements.streak.hidden = run.streak < 2;
	elements.streak.textContent = `Streak x${ streakTimes( run.streak, run.round ).toFixed( 1 ) }`;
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
	// The gentle first round is for a real first session only, so that a
	// seed plays here as it does in the check tool.
	// A player's first sessions also meet a more patient second round.
	game.run = createRun( { seed: game.seed, round, lesson: game.firstTime && ! game.assisted, novice: ! game.assisted && read( SESSIONS_KEY ) < NOVICE.sessions } );
	game.bot = createBot( BOT, game.seed );
	game.cast.reset();
	Object.assign( game, { mode: 'playing', bestBefore: ledger.best, marks: readMarks(), pickedUp: false, tapTip: 0, crane: null, shake: 0, rush: 0, ending: 0, shown: null } );
	rebuild();
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.news.hidden = true;
	elements.calm.hidden = true;
	elements.streak.hidden = true;
	elements.streak.classList.remove( 'is-lost' );
	game.streakLost = 0;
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
			elements[ 'round-number' ].textContent = event.round;
			// The streak can multiply by more in a later round.
			showStreak();
			showNews( type ? `New: ${ type.name.toLowerCase() }. ${ type.note }` : `Round ${ event.round }` );
			break;
		}
		case 'spawn':
			if ( event.kind === 'star' ) {
				showNews( 'A star! Everyone stares' );
				sound.star();
			}
			break;
		case 'arrive':
			sound.ding();
			break;
		case 'board':
			game.pickedUp ||= run.delivered > 0;
			sound.board();
			break;
		case 'deliver':
			sound.tip( event.index || 0 );
			showScore( 'eo-pop' );
			if ( game.streakLost <= 0 ) {
				// A streak just halved keeps its moment: what is left shows after it.
				showStreak();
			}
			if ( game.firstTime && ! game.assisted && read( PLAYED_KEY ) === 0 ) {
				// They have the hang of it: no coaching next time, and one last tip now.
				write( PLAYED_KEY, 1 );
				game.tapTip = 5;
			}
			break;
		case 'combo':
			showScore( 'eo-burst' );
			break;
		case 'chain':
			if ( event.bonus > 0 ) {
				showScore( 'eo-pop' );
				sound.sweep();
			}
			break;
		case 'streakEnd':
			// A lukewarm tip: half the streak is gone, and is seen to go.
			showStreak( event.was );
			break;
		case 'warn':
			sound.warn();
			break;
		case 'strike':
			game.shake = stillness.matches ? 0 : SHAKE_TIME;
			hearts( elements.lives, STRIKES.most - event.strikes, STRIKES.most - event.strikes );
			showNews( `${ TYPES[ event.kind ]?.name ?? 'Passenger' } stormed off. Clocks stopped`, 'loss' );
			showStreak();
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
		case 'starLeft':
			showNews( 'The star took the stairs' );
			break;
		case 'refused':
			// Someone was left on the landing: say why.
			showNews( event.reason === 'full' ? 'Car full' : 'Star first. Nobody else boards.' );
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
	// The stare is over but the star is still waiting: the clocks run, and
	// the dimmed signs and shut doors need saying again.
	const staring = gawping( run );
	if ( game.staring && ! staring && starHere( run ) ) {
		showNews( 'Clocks run again. Star first.' );
	}
	game.staring = staring;
	// The best is settled against the total after anything that can change it.
	ledger.note( run, events, game.assisted );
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
	} else if ( run.phase === 'done' && ! ending( run ).worked ) {
		// The last round was sat out: no celebration, just the result.
		finish();
	} else if ( run.phase === 'done' ) {
		// The beat before the result: the lights come on and the tips are counted up.
		game.mode = 'finale';
		game.ending = FINALE;
		game.shown = Math.max( 0, run.tips - run.roundTips );
		say( '' );
		elements.news.hidden = true;
		elements.calm.hidden = true;
		thumb.drop();
		sound.round();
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

/** How this round stands against the best this same round has ever paid, in a few words. */
function against( round, tips ) {
	const mark = game.marks[ round - 1 ] || 0;
	if ( ! mark ) {
		return '';
	}
	return tips >= mark ? `+${ tips - mark } on your best round ${ round }` : `${ mark - tips } behind your best round ${ round }`;
}

/** Keeps the most ever earned in a round. */
function mark( round, tips ) {
	if ( game.assisted ) {
		return;
	}
	const marks = readMarks();
	if ( tips > ( marks[ round - 1 ] || 0 ) ) {
		marks[ round - 1 ] = tips;
		for ( let index = 0; index < marks.length; index++ ) {
			marks[ index ] ||= 0;
		}
		write( MARKS_KEY, JSON.stringify( marks ) );
	}
}

function endRound() {
	const { run } = game;
	game.mode = 'summary';
	say( '' );
	elements.news.hidden = true;
	elements.calm.hidden = true;
	thumb.drop();
	showScore();
	elements[ 'summary-title' ].textContent = `Round ${ run.round } done`;
	elements[ 'summary-tips' ].textContent = run.roundTips;
	elements[ 'summary-strikes' ].textContent = run.roundStrikes === 0 ? 'No strikes' : `${ run.roundStrikes } ${ run.roundStrikes === 1 ? 'strike' : 'strikes' }`;
	hearts( elements[ 'summary-lives' ], STRIKES.most - run.strikes );
	const clean = run.roundStrikes === 0 && run.roundDelivered >= TIPS.cleanNeeds;
	tags( elements[ 'summary-extras' ], [ clean ? `Clean round +${ TIPS.cleanRound * run.round }` : '', against( run.round, run.roundTips ) ].filter( Boolean ) );
	mark( run.round, run.roundTips );
	// What the next round brings: a picture and a sentence.
	const next = roundRules( run.round + 1 );
	const type = next.intro && TYPES[ next.intro ];
	elements[ 'summary-next' ].hidden = ! type;
	if ( type ) {
		elements[ 'summary-note' ].textContent = `Next: ${ type.name.toLowerCase() }. ${ type.note }.`;
		const ctx = elements[ 'summary-sprite' ].getContext( '2d' );
		ctx.clearRect( 0, 0, 11, 16 );
		drawFigure( ctx, palette, next.intro, 1, 15 );
	}
	// A first-timer who has made a delivery is not one next session.
	game.firstTime &&= read( PLAYED_KEY ) === 0;
	// The crane brings the next floor while the summary is read.
	game.crane = { age: 0, block: build( Math.min( MAX_FLOORS, run.floors + 1 ) ).scene, landed: false, dust: [] };
	openDialog( elements.summary, game.crane.block.layout );
	sound.round();
}

/** Shows a summary: in the sky if the building leaves room there, otherwise at the bottom. */
function openDialog( dialog, layout ) {
	dialog.classList.remove( 'eo-sky' );
	game.dialogAt = performance.now();
	dialog.showModal();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	const news = parseFloat( getComputedStyle( document.documentElement ).getPropertyValue( '--eo-news' ) ) || 72;
	if ( roofOf( layout ) - news - 24 >= dialog.offsetHeight && frame.height > 500 ) {
		dialog.classList.add( 'eo-sky' );
	}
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
	// The celebration is for a shift that was worked to the end: a last round
	// that was sat out is not one, strikes to spare or not.
	const end = ending( run );
	const complete = end.worked;
	const isBest = run.tips > game.bestBefore && ! game.assisted;
	game.mode = 'over';
	game.shown = null;
	say( '' );
	elements.news.hidden = true;
	elements.calm.hidden = true;
	thumb.drop();
	showScore();
	// What happened keeps its name; a new best is said as well, not instead.
	elements[ 'result-title' ].textContent = complete ? 'Shift done' : 'Shift over';
	// A long way short of the best, the gap is no help: say how far the shift got instead.
	const far = ledger.best - run.tips > ledger.best / 3;
	const standing = isBest ? '' : far ? `Reached round ${ Math.min( run.round, SESSION ) }` : ledger.best > run.tips ? `${ ledger.best - run.tips } behind your best` : '';
	tags( elements[ 'result-extras' ], [ isBest ? 'New best' : '', complete && run.strikes === 0 && run.roundDelivered >= TIPS.cleanNeeds ? `No strikes +${ TIPS.cleanShift }` : '', standing ].filter( Boolean ) );
	if ( ! game.assisted ) {
		write( SESSIONS_KEY, read( SESSIONS_KEY ) + 1 );
	}
	// One line, and a true one.
	elements[ 'result-note' ].textContent = {
		lost: 'Three stormed off.',
		satOut: run.roundDelivered ? `Only ${ run.roundDelivered } served in the last round.` : 'Nobody was served in the last round.',
		spotless: 'Not one passenger lost.',
		served: 'The whole building, served.',
		worked: `All ${ SESSION } rounds worked.`,
	}[ end.kind ];
	elements[ 'result-score' ].textContent = run.tips;
	elements[ 'result-round' ].textContent = `${ Math.min( run.round, SESSION ) } of ${ SESSION }`;
	elements[ 'result-best' ].textContent = ledger.best;
	if ( run.phase === 'done' ) {
		mark( run.round, run.roundTips );
	}
	openDialog( elements.result, game.layout );
	if ( isBest || complete ) {
		sound.best();
	} else {
		sound.over();
	}
}

function pause() {
	if ( ( game.mode === 'playing' || game.mode === 'ending' || game.mode === 'finale' ) && ! elements.paused.open ) {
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
	} else if ( action.type === 'release' ) {
		release( run );
	} else if ( action.type === 'tap' ) {
		// A tap on a floor sends the car there.
		const rect = elements.game.getBoundingClientRect();
		const y = ( ( action.y - rect.top ) * stage.height ) / ( rect.height || 1 );
		const floor = game.layout.floorAt( y );
		if ( floor >= 0 ) {
			goTo( run, floor );
			game.tapTip = 0;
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
	game.tapTip = Math.max( 0, game.tapTip - step );
	if ( game.streakLost > 0 ) {
		game.streakLost -= step;
		if ( game.streakLost <= 0 && game.run ) {
			showStreak();
		}
	}
	const calm = game.run ? game.run.calm : 0;
	const loss = elements.news.classList.contains( 'is-loss' );
	if ( loss && ! elements.news.hidden && game.mode === 'playing' ) {
		// The loss stays up for as long as the clocks are stopped, with a line that runs down.
		elements.calm.style.setProperty( '--value', ( calm / STRIKES.grace ).toFixed( 3 ) );
		if ( calm <= 0 ) {
			elements.news.hidden = true;
			elements.calm.hidden = true;
		}
	} else if ( game.news > 0 ) {
		game.news -= step;
		if ( game.news <= 0 ) {
			elements.news.hidden = true;
			elements.calm.hidden = true;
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
	if ( game.frozen ) {
		// Held still by the debug hook, to be looked at.
		return;
	}
	if ( game.mode === 'title' ) {
		updateDemo( step );
		return;
	}
	const { run } = game;
	if ( game.mode === 'ending' ) {
		// The last passenger storms off, and the car comes to rest, before the result comes up.
		advance( run );
		run.events.length = 0;
		age( step );
		game.ending -= step;
		if ( game.ending <= 0 ) {
			finish();
		}
		return;
	}
	if ( game.mode === 'finale' ) {
		// The tips are counted up to the total while the lights come on.
		age( step );
		game.ending -= step;
		const part = Math.min( 1, 1 - game.ending / FINALE );
		const from = run.tips - run.roundTips;
		const before = game.shown;
		game.shown = Math.round( from + run.roundTips * Math.min( 1, part * 1.4 ) );
		if ( game.shown !== before ) {
			showScore();
			if ( Math.floor( part * 14 ) !== Math.floor( ( part - step / FINALE ) * 14 ) ) {
				sound.tip( Math.floor( part * 4 ) );
			}
		}
		game.cast.salute = 1;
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
	if ( game.autoplay ) {
		drive( run, game.bot );
	}
	advance( run );
	readEvents();
	age( step );
	extras.tick( step, { speed: Math.abs( run.car.vel ), playing: true, hurry: shiftGone( run ) > SHIFT.length - 10 } );
	coach();
}

/** Whether a waiting passenger cannot get in as things stand: the car is full, or a star has it. */
function shut( passenger ) {
	const { run } = game;
	if ( TYPES[ passenger.type ].alone ) {
		return false;
	}
	return starHere( run ) || run.riders.length >= CAR.capacity;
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
			drawScene( ctx, demo.scene, { run: demo.run, time, y: demo.y, still, actors: demo.cast.list(), pops: demo.cast.pops, bounce: still ? 0 : demo.cast.bounce(), salute: demo.cast.salute, stare: false } );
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
		flash: cast.flash,
		streak: cast.streak,
		shake: game.shake,
		rush: game.rush,
		stare: gawping( run ),
		shut,
		aimed: run.car.held && game.mode === 'playing' ? aimedFloor( run ) : null,
		crane: game.mode === 'summary' ? hanging : null,
		finale: game.mode === 'finale' ? 1 - game.ending / FINALE : game.mode === 'over' && ending( run ).worked ? 1 : 0,
	} );
	// The round's line fills toward closing time.
	const gone = shiftGone( run ) / SHIFT.length;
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
	} else if ( ( event.code === 'KeyP' || event.code === 'Escape' ) && ( game.mode === 'playing' || game.mode === 'ending' || game.mode === 'finale' ) ) {
		event.preventDefault();
		pause();
	} else if ( /^(Digit|Numpad)[1-9]$/.test( event.code ) && game.mode === 'playing' && ! game.autoplay && ! event.repeat ) {
		// A number sends the car to that floor.
		event.preventDefault();
		goTo( game.run, Number( event.code.slice( -1 ) ) - 1 );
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

// When a finger or a key last went down anywhere, dialogs included.
document.addEventListener( 'pointerdown', () => ( game.downAt = performance.now() ), true );
document.addEventListener( 'keydown', ( event ) => ! event.repeat && ( game.downAt = performance.now() ), true );

/**
 * Whether a summary may go on now. It must have been up for its guard, and
 * the press must have begun after it showed: a thumb that was resting on
 * the screen and lifts, the end of a drag, or a floor tap in rhythm does
 * not count.
 */
function fresh() {
	return performance.now() - game.dialogAt >= DIALOG_GUARD && game.downAt > game.dialogAt + 150;
}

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
		if ( ! fresh() ) {
			event.preventDefault();
		}
	} );
	// One tap anywhere goes on: the title, the numbers, the padding and the building behind.
	dialog.addEventListener( 'click', ( event ) => {
		if ( event.target.closest( 'button' ) ) {
			return;
		}
		if ( fresh() ) {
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

if ( ledger.best ) {
	elements[ 'best-title' ].textContent = `Best ${ ledger.best } in tips`;
	elements[ 'best-title' ].hidden = false;
}

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it: ?seed=7 fixes the session,
 * ?round=3 starts on a later round, ?autoplay=1 lets a bot play and
 * ?bot=NAME picks which (sloppy, slow, average, sharp, greedy, fifo,
 * planner, staller, parked, random). A session the hook has helped, a fixed seed
 * included, does not set a best.
 */
const snapshot = () => {
	const { run, layout } = game;
	const base = {
		mode: game.mode,
		seed: game.seed,
		best: ledger.best,
		marks: game.marks.slice(),
		firstTime: game.firstTime,
		autoplay: game.autoplay,
		bot: game.autoplay ? BOT : null,
		assisted: game.assisted,
		news: elements.news.hidden ? '' : elements.news.textContent,
		coach: elements.hint.hidden ? '' : elements.hint.textContent,
		streakTag: elements.streak.hidden ? '' : elements.streak.textContent,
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
		shiftGone: shiftGone( run ),
		shift: SHIFT.length,
		tips: run.tips,
		roundTips: run.roundTips,
		strikes: run.strikes,
		delivered: run.delivered,
		streak: run.streak,
		chain: { ...run.car.chain },
		calm: run.calm,
		stare: gawping( run ),
		lesson: run.lesson,
		novice: run.novice,
		car: { pos: run.car.pos, vel: run.car.vel, goal: run.car.goal, held: run.car.held, floor: run.car.floor, doors: run.car.doors, door: run.car.door },
		riders: run.riders.map( person ),
		waiting: run.waiting.map( person ),
		stats: { ...run.stats },
		// What is on screen besides the people still in the building.
		leaving: game.cast.ghosts.map( ( ghost ) => ( { id: ghost.id, type: ghost.type, floor: ghost.floor, x: ghost.x, age: ghost.age, storming: ghost.storming } ) ),
		pops: game.cast.pops.map( ( pop ) => ( { kind: pop.kind, text: pop.text, floor: pop.floor, age: pop.age } ) ),
		rush: { at: run.spawn.rushAt, left: run.spawn.rushLeft },
		stars: run.spawn.stars.slice(),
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
			const fresher = createRun( { seed: game.seed, round } );
			fresher.tips = game.run.tips;
			fresher.strikes = Math.min( STRIKES.most - 1, game.run.strikes );
			Object.assign( game, { run: fresher, mode: 'playing', crane: null, assisted: true, ending: 0, shown: null } );
			game.cast.reset();
			hearts( elements.lives, STRIKES.most - fresher.strikes );
			rebuild();
			showScore();
			readEvents();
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
		/** Shuts or opens the street door: with it shut, only spawn() brings anyone. */
		quiet( on = true ) {
			if ( live() ) {
				game.assisted = true;
				game.run.spawn.closed = Boolean( on );
			}
		},
		/** Brings on the rush now. */
		rush() {
			if ( live() && game.run.spawn && ! game.run.spawn.rushBegun ) {
				game.assisted = true;
				const spawn = game.run.spawn;
				const clock = game.run.clock - game.run.late;
				spawn.rushWarned = true;
				spawn.rushBegun = true;
				spawn.rushAt = clock + SHIFT.rushWarn;
				spawn.rushLeft = roundRules( game.run.round ).rush?.count ?? 4;
				spawn.rushDue = clock + SHIFT.rushWarn;
				game.run.events.push( { type: 'rushwarn', seconds: SHIFT.rushWarn } );
			}
		},
		/** Holds everything still, to be looked at; skip() still moves it on. */
		freeze( on = true ) {
			game.assisted = true;
			game.frozen = Boolean( on );
		},
		/** Runs the game forward by this many seconds at once. */
		skip( seconds ) {
			game.assisted = true;
			const frozen = game.frozen;
			game.frozen = false;
			for ( let left = Number( seconds ) || 0; left > 0 && ( game.mode === 'playing' || game.mode === 'ending' || game.mode === 'finale' ); left -= STEP ) {
				update( STEP );
			}
			game.frozen = frozen;
		},
		/** Ends the round's arrivals now, so the summary comes once the building is empty. */
		lastCalls() {
			if ( live() ) {
				game.assisted = true;
				game.run.late = Math.min( game.run.late, game.run.clock - SHIFT.length );
				game.run.spawn.rushLeft = 0;
				game.run.spawn.stars.length = 0;
			}
		},
		session: SESSION,
	} );
}

loop.start();
