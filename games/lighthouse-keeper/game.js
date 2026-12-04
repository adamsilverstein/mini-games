/**
 * Lighthouse keeper: the shell around the night. This file owns the screens,
 * the session (lives, score, which night), the little celebrations and the
 * debug hook. The rules live in sim.js, the nights are built in spawner.js
 * and the drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { RULES, KINDS, nightRules } from './rules.js';
import { createWorld, angleTo } from './world.js';
import { createState, advance, aim, fateOf } from './sim.js';
import { buildNight } from './spawner.js';
import { createBot, drive } from './bot.js';
import { createScene, drawScene } from './render.js';
import { createInput } from './input.js';
import { sound, ambience } from './audio.js';

const BEST_KEY = 'mg-lighthouse-keeper-best';
const NIGHT_KEY = 'mg-lighthouse-keeper-night';

// A summary ignores taps for a moment, so the end of a drag does not dismiss it.
const DIALOG_GUARD = 450;
// How long news stays up.
const NEWS_TIME = 2;
// How long a tick, or the tag by a ship, stays up.
const TICK_TIME = 0.45;
const CLOSE_TIME = 1.2;
// How long a lantern flares and the beam burns brighter when a ship turns.
const FLARE_TIME = 0.12;
const GLOW_TIME = 0.05;
// How long the bay shakes when a ship is lost.
const SHAKE_TIME = 0.2;
// Ships home within this many seconds of each other ring the bell higher.
const BELL_RUN = 2;
// How many steps a frame the night runs at once nothing can go wrong.
const HURRY = 3;
// The debug keeper is a sharp one, so that late nights can be shown.
const DEMO_KEEPER = { reaction: 0.2, error: ( 2 * Math.PI ) / 180, hand: 3.6 };
// A build on the page itself works this long at a time, in milliseconds.
const SLICE = 12;
// How long "Drag sideways" answers a tap.
const TAP_TIME = 2.5;
// The title's art is left out when its zone is shorter than this, in art pixels.
const ART_ROOM = 110;
// How long the place a ship was lost stays lit.
const LOST_TIME = 2.6;
// Lightning shown without a flash lasts longer, and is softer.
const STILL_REVEAL = 0.9;

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';

const elements = Object.fromEntries(
	[
		'game', 'hud', 'score', 'lives', 'night-meter', 'pause', 'news', 'close', 'hint', 'title', 'title-art', 'play', 'best-title',
		'paused', 'sound', 'ambience', 'summary', 'summary-title', 'summary-extras', 'summary-note', 'summary-saved', 'summary-lives',
		'result', 'result-title', 'result-score', 'result-night', 'result-best',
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
	// title, wait (a night is being built), playing, wrecked (the beat after
	// a wreck), paused, summary or over.
	mode: 'title',
	seed: 1,
	// The playfield the session's nights are laid out for.
	size: null,
	number: 0,
	night: null,
	state: null,
	scene: null,
	lives: RULES.lives,
	score: 0,
	best: read( BEST_KEY ),
	// The furthest night ever finished.
	furthest: read( NIGHT_KEY ),
	bestBefore: 0,
	// Only someone who has never saved a ship is coached.
	firstTime: false,
	coach: 0,
	turned: 0,
	// Seconds left of the answer to a tap.
	tapped: 0,
	// Whether this session has already said what happens to unlit ships.
	taught: false,
	bot: createBot(),
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	// Set once the debug hook has helped a session, so it cannot set a best.
	assisted: false,
	moored: [],
	sparks: [],
	ticks: [],
	// Ships whose lanterns are flaring: { id, age }.
	flares: [],
	// Seconds left of the brighter beam, the shake, and the tag by a ship.
	glow: 0,
	shake: 0,
	close: 0,
	// When the player last moved the lamp, and where it then pointed.
	movedAt: -Infinity,
	aimed: 0,
	// Ships the player reached in good time this night, and ones reached
	// after their marks began to blink, by id.
	swift: new Set(),
	late: new Set(),
	// The bell: when it last rang and how many notes up it has climbed.
	rang: -Infinity,
	peal: 0,
	// How many nights of the ramp a player who knows the start skips.
	ahead: 0,
	lost: null,
	reveal: 0,
	stop: 0,
	news: 0,
	dialogAt: 0,
	// Set when the debug hook closes a summary, so closing it goes nowhere.
	jump: false,
	// The mode to go back to after a pause.
	before: 'playing',
	// Counts sessions, so a night built for an old one is dropped.
	token: 0,
};

let palette = readPalette();
// Set when the stage changes size, so the title art is laid out again.
let resized = true;
const stage = createStage( elements.game, {
	onResize: () => {
		resized = true;
	},
} );

/*
 * Nights. Each is built and tested before it is played, which takes a
 * moment, so a worker does it and the next night is asked for while the
 * current one is still being played.
 */

const nights = new Map();
const waiting = new Map();
let worker = null;

/** Builds a night on the page itself, a slice at a time, so no frame waits long. */
function buildHere( options ) {
	return new Promise( ( resolve ) => {
		const steps = buildNight( options );
		const work = () => {
			const until = performance.now() + SLICE;
			let step = steps.next();
			while ( ! step.done && performance.now() < until ) {
				step = steps.next();
			}
			if ( step.done ) {
				resolve( step.value );
			} else {
				setTimeout( work, 0 );
			}
		};
		work();
	} );
}

try {
	if ( DEBUG && query.get( 'worker' ) === '0' ) {
		throw new Error( 'No worker, by request.' );
	}
	worker = new Worker( new URL( './night-worker.js', import.meta.url ), { type: 'module' } );
	worker.onmessage = ( { data } ) => {
		waiting.get( data.key )?.( data.night );
		waiting.delete( data.key );
	};
	worker.onerror = () => {
		// No worker after all: build what was asked for here instead.
		worker = null;
		waiting.forEach( ( resolve, key ) => buildHere( JSON.parse( key ) ).then( resolve ) );
		waiting.clear();
	};
} catch {
	worker = null;
}

/** Asks for a night; the same night is only ever built once. */
function supply( number ) {
	// A first-time player's first night opens with a lesson.
	const options = { seed: game.seed, night: number, ...game.size, lesson: number === 1 && game.firstTime };
	const key = JSON.stringify( options );
	if ( ! nights.has( key ) ) {
		nights.set(
			key,
			new Promise( ( resolve ) => {
				if ( worker ) {
					waiting.set( key, resolve );
					worker.postMessage( { key, options } );
				} else {
					buildHere( options ).then( resolve );
				}
			} )
		);
	}
	return nights.get( key );
}

/** The playfield in art pixels, and how much of its top the HUD covers. */
function measure() {
	// The HUD has no box while the title is up, so show it for the reading.
	const hidden = elements.hud.hidden;
	elements.hud.hidden = false;
	const hud = stage.rect( elements.hud );
	elements.hud.hidden = hidden;
	return { width: stage.width, height: stage.height, top: hud.y + hud.height };
}

/** Picks the next session's nights and starts building the first, so Play does not wait. */
function prepare() {
	game.seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) : ( Date.now() % 2147483647 ) + 1;
	game.size = measure();
	// Only someone who has never saved a ship is coached.
	game.firstTime = game.best === 0 && game.furthest === 0;
	// Someone who has kept the light through all four nights skips the
	// slow start: their run begins on night 2, and is numbered so, which
	// keeps the furthest night comparable from one run to the next.
	game.ahead = game.furthest >= RULES.nights ? 1 : 0;
	nights.clear();
	supply( 1 + game.ahead );
}

/** Tells the page how tall the harbor is, so summaries and hints sit above it. */
function placeHarbor() {
	// Up to the top of the lighthouse, so nothing covers the lamp.
	const art = RULES.shore + RULES.lampRise + 8;
	const css = ( art * elements.game.clientHeight ) / ( stage.height || 1 );
	document.documentElement.style.setProperty( '--lk-harbor', `${ Math.round( css ) }px` );
}

/*
 * The title's art: a small bay of its own in the zone the layout keeps
 * clear, where a ship sails into the light and turns, over and over.
 */

let demo = null;

function buildDemo() {
	const zone = stage.rect( elements[ 'title-art' ] );
	if ( zone.height < ART_ROOM ) {
		// Too short to show a bay in, as on a phone lying down.
		demo = null;
		return;
	}
	const width = stage.width;
	const height = zone.height;
	// A bay of a fixed depth, most of it above the zone, so boats keep a steady pace.
	const world = createWorld( { width, height, top: height - 54 - 210 } );
	const rock = { x: world.lampX + Math.round( width * 0.18 ), y: Math.round( world.arriveY * 0.45 ), r: 6, seed: 11 };
	const fromX = Math.min( width - 8, rock.x + Math.round( width * 0.2 ) );
	const night = {
		seed: 0,
		number: 1,
		world,
		rules: nightRules( 1 ),
		rocks: [ rock ],
		fog: [],
		lightning: [],
		ships: [
			{ id: 1, kind: 'fishing', x: fromX, y: 2, heading: Math.atan2( rock.x - fromX, rock.y - 2 ), at: 0.3 },
			{ id: 2, kind: 'schooner', x: Math.round( width * 0.24 ), y: 2, heading: 0.04, at: 4 },
		],
		pairs: [],
		startAngle: angleTo( world, rock.x, rock.y ),
		length: 30,
	};
	demo = { night, state: createState( night ), scene: createScene( night, palette ), y: zone.y, clock: 0, moored: [] };
}

function updateDemo( step ) {
	if ( ! demo ) {
		return;
	}
	const { night, state } = demo;
	demo.clock += step;
	// The lamp sways slowly about the rock.
	aim( state, night.startAngle + Math.sin( demo.clock * 0.7 ) * 0.22 );
	advance( night, state );
	for ( const event of state.events ) {
		if ( event.type === 'home' ) {
			demo.moored.push( { kind: event.kind, berth: demo.moored.length, age: 0, fromX: event.x, fromY: event.y } );
		}
	}
	state.events.length = 0;
	demo.moored.forEach( ( boat ) => ( boat.age += step ) );
	if ( state.done ) {
		if ( demo.moored.length >= 6 ) {
			demo.moored = [];
		}
		demo.state = createState( night, { angle: state.beam.angle } );
	}
}

/*
 * The HUD.
 */

const SVG = 'http://www.w3.org/2000/svg';

function hearts( element, lives, pulse = -1 ) {
	const left = Math.max( 0, lives );
	const icons = [];
	for ( let index = 0; index < RULES.lives; index++ ) {
		const lost = index >= left;
		const icon = document.createElementNS( SVG, 'svg' );
		// The heart just lost, or just won back, blinks.
		icon.setAttribute( 'class', `mg-icon${ lost ? ' is-lost' : '' }${ index === pulse ? ' lk-pulse' : '' }` );
		icon.setAttribute( 'aria-hidden', 'true' );
		const use = document.createElementNS( SVG, 'use' );
		// A lost life is a hollow heart: the shape changes, not just the color.
		use.setAttribute( 'href', `../../design-system/icons.svg#${ lost ? 'heart-empty' : 'heart' }` );
		icon.append( use );
		icons.push( icon );
	}
	element.replaceChildren( ...icons );
	element.setAttribute( 'aria-label', `${ left } ${ left === 1 ? 'life' : 'lives' }` );
}

function showNews( text, loss = false ) {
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

/** Coaches a first-time player through the first night, one line at a time. */
function coach() {
	let text = '';
	if ( game.firstTime && game.number === 1 && game.mode === 'playing' ) {
		const { ships } = game.state;
		if ( game.coach === 0 && game.turned > 0.5 ) {
			game.coach = 1;
		}
		if ( game.coach === 0 && ships.length ) {
			// Not before there is a ship to look at.
			text = 'Drag sideways to turn the light';
		} else if ( game.coach === 1 && ships.some( ( ship ) => ship.inDanger && ! ship.lit ) ) {
			text = 'Light the marked ship';
		}
		if ( text && game.tapped > 0 ) {
			// A tap does nothing, so say what does.
			text = 'Drag sideways';
		}
	}
	say( text );
}

/** Puts a word or two by a ship, in the page's own pixels. */
function tag( text, x, y ) {
	elements.close.textContent = text;
	const canvas = elements.game.getBoundingClientRect();
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	const { world } = game.night;
	const perPixel = canvas.width / stage.width;
	const left = canvas.left - frame.left + ( x + Math.floor( ( stage.width - world.width ) / 2 ) ) * perPixel;
	const top = canvas.top - frame.top + ( y + stage.height - world.height - 22 ) * perPixel;
	// Kept whole inside the playfield.
	elements.close.style.left = `${ Math.max( 60, Math.min( frame.width - 60, left ) ) }px`;
	elements.close.style.top = `${ top }px`;
	elements.close.hidden = false;
	game.close = CLOSE_TIME;
}

function showScore() {
	elements.score.textContent = game.score;
}

/*
 * The session.
 */

function startSession() {
	game.token++;
	Object.assign( game, {
		lives: RULES.lives,
		score: 0,
		bestBefore: game.best,
		coach: 0,
		turned: 0,
		tapped: 0,
		taught: false,
		assisted: game.autoplay,
		night: null,
		state: null,
		scene: null,
	} );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	placeHarbor();
	showScore();
	hearts( elements.lives, game.lives );
	// Focus left on a button would let a key press it mid-night.
	document.activeElement?.blur?.();
	sfx.confirm();
	beginNight( 1 + game.ahead );
}

/** Waits for a night to be built, then plays it. */
function beginNight( number ) {
	const token = game.token;
	game.mode = 'wait';
	game.number = number;
	// If the night is still being built, say so rather than sit still.
	say( 'One moment' );
	elements.close.hidden = true;
	// A playfield that changed size gets nights laid out for the new one.
	const size = measure();
	if ( size.width !== game.size.width || size.height !== game.size.height || size.top !== game.size.top ) {
		game.size = size;
		placeHarbor();
	}
	supply( number ).then( ( night ) => {
		if ( token !== game.token || game.number !== number || game.mode !== 'wait' ) {
			return;
		}
		Object.assign( game, {
			mode: 'playing',
			night,
			state: createState( night, { lives: game.lives, score: game.score } ),
			scene: createScene( night, palette ),
			bot: createBot( { ...DEMO_KEEPER, seed: game.seed + number } ),
			moored: [],
			sparks: [],
			ticks: [],
			flares: [],
			glow: 0,
			shake: 0,
			lost: null,
			reveal: 0,
			movedAt: -Infinity,
			aimed: night.startAngle,
			swift: new Set(),
			late: new Set(),
			rang: -Infinity,
			peal: 0,
		} );
		input.clear();
		say( '' );
		// The night, and the weather the first time it turns up.
		showNews( `Night ${ number }${ { 2: ': lightning', 3: ': fog' }[ number ] ?? '' }` );
		if ( night.fog.length ) {
			sound.foghorn();
		}
		// Have the next night ready before this one ends.
		supply( number + 1 );
	} );
}

function readEvents() {
	const { state } = game;
	for ( const event of state.events ) {
		switch ( event.type ) {
			case 'urgent': {
				const ship = state.ships.find( ( item ) => item.id === event.id );
				if ( ship && ! ship.lit ) {
					sound.creak();
				}
				break;
			}
			case 'turn': {
				// The helm answers: the lantern flares and the beam burns
				// brighter for a few frames, so the save is felt as it happens.
				game.flares.push( { id: event.id, age: 0 } );
				game.glow = GLOW_TIME;
				// Only a lamp the player has moved since the mark showed earns
				// a word; a ship that sails into a lamp left alone earns none.
				if ( game.movedAt < event.markAt ) {
					break;
				}
				if ( ! event.blinking ) {
					// Swift is earned: the light came soon after the mark,
					// not merely before the blink.
					if ( ! game.swift.has( event.id ) && state.time - event.markAt <= RULES.swift + RULES.notice ) {
						game.swift.add( event.id );
						tag( 'Swift', event.x, event.y );
					}
				} else if ( game.movedAt >= event.blinkAt ) {
					game.late.add( event.id );
				}
				break;
			}
			case 'safe':
			case 'close':
				game.coach = Math.max( game.coach, 2 );
				game.ticks.push( { x: event.x, y: event.y - 24, age: 0 } );
				if ( game.late.delete( event.id ) ) {
					// Reached after its mark began to blink, and saved.
					game.sparks.push( { x: event.x, y: event.y, age: 0, span: 0.6 } );
					tag( 'Close call', event.x, event.y );
					sound.close();
				} else {
					sound.safe();
				}
				break;
			case 'home':
				game.score = state.score;
				game.moored.push( { kind: event.kind, berth: game.moored.length, age: 0, fromX: event.x, fromY: event.y } );
				showScore();
				// The number pops as the ship moors.
				elements.score.classList.remove( 'lk-pop' );
				void elements.score.offsetWidth;
				elements.score.classList.add( 'lk-pop' );
				// Ships home close together ring the bell up the scale.
				game.peal = state.time - game.rang < BELL_RUN ? game.peal + 1 : 0;
				game.rang = state.time;
				sound.bell( game.peal );
				if ( game.score > game.best && ! game.assisted ) {
					// Saved as it happens, so closing the tab keeps it.
					game.best = game.score;
					write( BEST_KEY, game.best );
				}
				break;
			case 'wreck':
				game.lives = state.lives;
				game.lost = { id: event.id, x: event.x, y: event.y, age: 0 };
				game.mode = 'wrecked';
				game.stop = RULES.wreckStop;
				game.shake = stillness.matches ? 0 : SHAKE_TIME;
				hearts( elements.lives, game.lives, game.lives );
				showNews( wreckNews( event ), true );
				say( '' );
				sound.wreck();
				break;
			case 'lightning':
				game.reveal = stillness.matches ? STILL_REVEAL : RULES.flash;
				sound.thunder();
				break;
			case 'dawn':
				endNight();
				break;
		}
	}
	state.events.length = 0;
}

/** What to say about a wreck: why it happened, in a few words. */
function wreckNews( event ) {
	const fate = event.cause === 'rock' ? 'hit the rocks' : 'ran aground';
	if ( event.wasLit ) {
		// Held in the light, but with no room left to turn; or only
		// brushed by it, which no helm answers.
		return event.wasHeld ? 'Lit too late' : 'Hold the light on it';
	}
	if ( game.best === 0 && game.score === 0 && ! game.taught ) {
		// For someone who has never saved a ship, the first loss teaches the rule.
		game.taught = true;
		return event.cause === 'rock' ? 'Unlit ships hit the rocks' : 'Unlit ships run aground';
	}
	return `${ KINDS[ event.kind ].name } ${ fate }`;
}

function endNight() {
	const { state, night, number } = game;
	if ( game.lives <= 0 ) {
		return;
	}
	game.mode = 'summary';
	if ( number > game.furthest && ! game.assisted ) {
		game.furthest = number;
		write( NIGHT_KEY, number );
	}
	say( '' );
	elements.news.hidden = true;
	elements.close.hidden = true;
	const allHome = state.saved === night.ships.length;
	elements[ 'summary-title' ].textContent = allHome ? 'All home' : `Night ${ number } done`;
	elements[ 'summary-saved' ].textContent = `${ state.saved } of ${ night.ships.length }`;
	// A night with every ship home gives a heart back.
	const mended = allHome && game.lives < RULES.lives;
	if ( mended ) {
		game.lives++;
		hearts( elements.lives, game.lives, game.lives - 1 );
	}
	hearts( elements[ 'summary-lives' ], game.lives, mended ? game.lives - 1 : -1 );
	// What the night earned, a word or two each.
	const extras = [];
	if ( game.swift.size ) {
		extras.push( `${ game.swift.size } swift` );
	}
	if ( mended ) {
		extras.push( 'Heart back' );
	}
	elements[ 'summary-extras' ].replaceChildren( ...extras.map( ( text ) => {
		const item = document.createElement( 'span' );
		item.className = 'mg-tag';
		item.textContent = text;
		return item;
	} ) );
	elements[ 'summary-extras' ].hidden = ! extras.length;
	elements[ 'summary-note' ].hidden = number !== RULES.nights;
	game.dialogAt = performance.now();
	elements.summary.showModal();
	sound.dawn();
}

function finish() {
	const isBest = game.score > game.bestBefore && ! game.assisted;
	game.mode = 'over';
	say( '' );
	elements.news.hidden = true;
	elements.close.hidden = true;
	elements[ 'result-title' ].textContent = isBest ? 'New best' : 'Lights out';
	elements[ 'result-score' ].textContent = game.score;
	elements[ 'result-night' ].textContent = game.number;
	elements[ 'result-best' ].textContent = game.best;
	game.dialogAt = performance.now();
	elements.result.showModal();
	prepare();
	if ( isBest ) {
		sound.best();
	} else {
		sound.over();
	}
}

function pause() {
	if ( ( game.mode === 'playing' || game.mode === 'wrecked' || game.mode === 'wait' ) && ! elements.paused.open ) {
		game.before = game.mode;
		game.mode = 'paused';
		input.clear();
		say( '' );
		elements.paused.showModal();
	}
}

/*
 * The loop.
 */

const input = createInput( {
	field: elements.game,
	isActive: () => game.mode === 'playing' && ! game.autoplay,
	onTurn( angle ) {
		aim( game.state, game.state.beam.target + angle );
		game.turned += Math.abs( angle );
		game.tapped = 0;
	},
	onTap() {
		game.tapped = TAP_TIME;
	},
} );

/** Whether the night is won bar the sailing: every ship out, and none that could come to harm. */
function becalmed( state ) {
	return state.next >= state.queue.length && state.ships.length > 0 && state.ships.every( ( ship ) => ship.impact === Infinity );
}

function age( step ) {
	game.moored.forEach( ( boat ) => ( boat.age += step ) );
	game.sparks.forEach( ( spark ) => ( spark.age += step ) );
	game.sparks = game.sparks.filter( ( spark ) => spark.age < spark.span );
	game.ticks.forEach( ( tick ) => ( tick.age += step ) );
	game.ticks = game.ticks.filter( ( tick ) => tick.age < TICK_TIME );
	game.flares.forEach( ( flare ) => ( flare.age += step ) );
	game.flares = game.flares.filter( ( flare ) => flare.age < FLARE_TIME );
	game.glow = Math.max( 0, game.glow - step );
	game.shake = Math.max( 0, game.shake - step );
	game.tapped = Math.max( 0, game.tapped - step );
	if ( game.close > 0 ) {
		game.close -= step;
		if ( game.close <= 0 ) {
			elements.close.hidden = true;
		}
	}
	game.reveal = Math.max( 0, game.reveal - step );
	if ( game.lost ) {
		game.lost.age += step;
		if ( game.lost.age > LOST_TIME ) {
			game.lost = null;
		}
	}
	if ( game.news > 0 ) {
		game.news -= step;
		if ( game.news <= 0 ) {
			elements.news.hidden = true;
		}
	}
}

function update( step ) {
	if ( game.mode === 'title' ) {
		updateDemo( step );
		return;
	}
	if ( game.mode === 'wrecked' ) {
		// Everything holds still but the marks around the wreck.
		age( step );
		game.stop -= step;
		if ( game.stop <= 0 ) {
			if ( game.lives <= 0 ) {
				finish();
			} else {
				game.mode = 'playing';
			}
		}
		return;
	}
	if ( game.mode === 'summary' || game.mode === 'over' ) {
		// The harbor goes on celebrating behind the summary.
		age( step );
		return;
	}
	if ( game.mode !== 'playing' ) {
		return;
	}
	const { state, night } = game;
	const keys = input.keys();
	if ( keys && ! game.autoplay ) {
		const turn = keys * RULES.beam.keyRate * step;
		aim( state, state.beam.target + turn );
		game.turned += Math.abs( turn );
	}
	if ( game.autoplay ) {
		drive( night, state, game.bot );
	}
	if ( state.beam.target !== game.aimed ) {
		// The lamp has been moved, by thumb, key or keeper.
		game.aimed = state.beam.target;
		game.movedAt = state.time;
	}
	advance( night, state );
	readEvents();
	// Once the last ship is out and every course is clear there is nothing
	// left to do but watch, so the ships are hurried home.
	for ( let extra = 1; extra < HURRY && game.mode === 'playing' && becalmed( state ); extra++ ) {
		advance( night, state );
		readEvents();
	}
	age( step );
	ambience.tick( step );
	coach();
}

// Rain, as shares of the bay's width and height, so it fits any bay.
const rain = Array.from( { length: 26 }, ( unused, index ) => ( { x: ( index * 0.618 ) % 1, y: ( index * 0.377 ) % 1 } ) );
let lastFrame = 0;

function render( time ) {
	const { ctx, width, height } = stage;
	const passed = Math.min( 0.1, time - lastFrame );
	lastFrame = time;
	const still = stillness.matches;
	if ( ! still ) {
		for ( const drop of rain ) {
			drop.y = ( drop.y + passed * 0.62 ) % 1;
			drop.x = ( drop.x - passed * 0.1 + 1 ) % 1;
		}
	}
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, width, height );

	if ( game.mode === 'title' ) {
		if ( resized ) {
			resized = false;
			buildDemo();
		}
		if ( demo ) {
			drawScene( ctx, demo.scene, { state: demo.state, time, x: 0, y: demo.y, still, moored: demo.moored, rain: still ? [] : rain } );
		}
		return;
	}
	if ( resized ) {
		resized = false;
		placeHarbor();
	}
	if ( ! game.scene ) {
		return;
	}
	const { world } = game.night;
	drawScene( ctx, game.scene, {
		state: game.state,
		time,
		// A playfield that changed size keeps the night it has, anchored to the bottom.
		x: Math.floor( ( width - world.width ) / 2 ) + ( game.shake > 0 ? ( Math.floor( time * 30 ) % 2 ? 1 : -1 ) : 0 ),
		y: height - world.height,
		still,
		reveal: game.reveal,
		moored: game.moored,
		sparks: game.sparks,
		ticks: game.ticks,
		flares: game.flares.map( ( flare ) => flare.id ),
		glow: game.glow > 0,
		rain: still ? [] : rain,
		lost: game.lost,
	} );
	// The night's line fills toward dawn.
	const gone = Math.min( 1, game.state.time / game.night.length );
	elements[ 'night-meter' ].style.setProperty( '--value', gone.toFixed( 3 ) );
	elements[ 'night-meter' ].setAttribute( 'aria-valuenow', Math.round( gone * 100 ) );
}

const loop = createLoop( { update, render } );

onLook( () => {
	palette = readPalette();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
	if ( game.night ) {
		game.scene = createScene( game.night, palette );
	}
	if ( demo ) {
		demo.scene = createScene( demo.night, palette );
	}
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
	} else if ( ( event.code === 'KeyP' || event.code === 'Escape' ) && ( game.mode === 'playing' || game.mode === 'wrecked' ) ) {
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
	if ( game.mode === 'wait' ) {
		// The night may have arrived while the pause was up.
		beginNight( game.number );
	}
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

elements.summary.addEventListener( 'close', () => {
	if ( stays( elements.summary ) ) {
		return;
	}
	if ( game.lives <= 0 ) {
		finish();
		return;
	}
	sfx.confirm();
	beginNight( game.number + 1 );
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
	// One tap anywhere goes on: the title, the numbers, the padding and the bay behind.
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
elements.ambience.checked = ambience.isOn();
elements.ambience.addEventListener( 'change', () => {
	ambience.setOn( elements.ambience.checked );
	sfx.tap();
} );

prepare();

if ( game.best ) {
	elements[ 'best-title' ].textContent = `Best ${ game.best } ${ game.best === 1 ? 'ship' : 'ships' }, night ${ Math.max( 1, game.furthest ) }`;
	elements[ 'best-title' ].hidden = false;
}

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it, ?autoplay=1 lets the bot keep the
 * light and ?seed=7 fixes the nights. A session the hook has helped does
 * not set a best.
 */
const snapshot = () => {
	const { state, night } = game;
	const base = {
		mode: game.mode,
		night: game.number,
		lives: game.lives,
		score: game.score,
		best: game.best,
		furthest: game.furthest,
		seed: game.seed,
		autoplay: game.autoplay,
		assisted: game.assisted,
		ahead: game.ahead,
		swift: game.swift.size,
		worker: Boolean( worker ),
		coach: elements.hint.hidden ? '' : elements.hint.textContent,
	};
	if ( ! state || ! night ) {
		return base;
	}
	return {
		...base,
		time: state.time,
		length: night.length,
		saved: state.saved,
		lost: state.lost,
		sent: state.next,
		fleet: state.queue.length,
		moored: game.moored.length,
		flash: state.flash,
		reveal: game.reveal,
		beam: { angle: state.beam.angle, target: state.beam.target, half: night.rules.half, maxRate: RULES.beam.maxRate, x: night.world.lampX, y: night.world.lampY },
		world: { ...night.world },
		ships: state.ships.map( ( ship ) => ( {
			id: ship.id,
			type: ship.kind,
			x: ship.x,
			y: ship.y,
			heading: ship.heading,
			speed: ship.speed,
			lit: ship.lit,
			inDanger: ship.inDanger,
			urgent: ship.urgent,
			// Seconds until its course, held, ends on something. Infinity when clear.
			impact: ship.impact,
			threat: ship.threat,
			// Whether light from this moment on would still bring it home.
			savable: fateOf( night, ship, state.time, state.time ).fate === 'home',
		} ) ),
		queue: state.queue.slice( state.next ).map( ( ship ) => ( { id: ship.id, type: ship.kind, at: ship.at, dangerAt: ship.dangerAt, deadline: ship.deadline } ) ),
		rocks: night.rocks.map( ( rock ) => ( { x: rock.x, y: rock.y, r: rock.r } ) ),
		fog: state.puffs.map( ( puff ) => ( { ...puff } ) ),
		wrecks: state.wrecks.map( ( wreck ) => ( { ...wreck } ) ),
		pairs: night.pairs.map( ( pair ) => ( { ...pair } ) ),
		lightning: night.lightning.slice(),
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
		/** Jumps to the start of a night, keeping lives and score. */
		setNight( number ) {
			if ( game.mode === 'title' ) {
				return;
			}
			// Closing a summary would otherwise carry on to the night after it.
			game.jump = elements.summary.open || elements.result.open;
			[ elements.summary, elements.result, elements.paused ].forEach( ( dialog ) => dialog.open && dialog.close() );
			game.assisted = true;
			game.lives = Math.max( 1, game.lives );
			hearts( elements.lives, game.lives );
			beginNight( number );
		},
		/** Points the lamp, at once. Radians from straight up, positive to the right. */
		setBeam( angle ) {
			if ( game.state ) {
				game.assisted = true;
				aim( game.state, angle );
				game.state.beam.angle = game.state.beam.target;
			}
		},
		/** Turns the bot on or off. */
		autoplay( on ) {
			game.autoplay = Boolean( on );
			game.assisted ||= game.autoplay;
			game.bot = createBot( { ...DEMO_KEEPER, seed: game.seed + game.number } );
			input.clear();
		},
		/** Runs the game forward by this many seconds at once. */
		skip( seconds ) {
			game.assisted = true;
			for ( let left = seconds; left > 0 && ( game.mode === 'playing' || game.mode === 'wrecked' ); left -= RULES.step ) {
				update( RULES.step );
			}
		},
	} );
}

loop.start();
