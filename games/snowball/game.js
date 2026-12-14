/**
 * Snowball: the shell around the run. This file owns the screens, the
 * HUD, the coaching, what is kept between visits and the debug hook. The
 * rules live in sim.js, the mountain is laid out in plan.js and the
 * drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook, setLook } from '../../design-system/look.js';
import { isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, BALL, ZONES, ENDINGS, FAILS, LINES, SPEED, THINGS, shown } from './rules.js';
import { createRun, advance, look, aim, hold, settle, SETTLE } from './sim.js';
import { near } from './plan.js';
import { createLayout, NOTICE } from './layout.js';
import { bindInput, DRAG } from './input.js';
import { createScene, stepScene, sceneEvent, drawScene, drawTitle } from './render.js';
import { sound, extras } from './audio.js';

const KEYS = { best: 'mg-snowball-best', score: 'mg-snowball-score', endings: 'mg-snowball-endings', played: 'mg-snowball-played' };
const SVG = 'http://www.w3.org/2000/svg';

// A result only goes on for a fresh tap, begun after it has been up this long: not the drag that was steering.
const DIALOG_GUARD = 600;
// The beat between the end of a run that never reached the village and the result.
const END_BEAT = 1.3;
// Where the ball comes to rest on the screen in the village, as a share of the slope under the HUD.
export const RESTS_AT = 0.36;
// How long the ending plays in the village once the ball has come to rest, before the result.
const AFTER_REST = 1.6;
// A run counts as played once it has rolled this long, or to its end.
const PLAYED_AFTER = 20;
// Runs that are coached, line by line.
const LESSONS = 2;
// How long a line of news stays up, and what a thing was worth.
const NEWS_TIME = 2.4;
const POP_TIME = 0.8;
// The lines that say the ball has been hurt, or is in danger: they are shown whatever else is going on.
const HITS = [ 'hit', 'fragile', 'fell', 'gully', 'blocked', 'avalanche', 'close' ];
const HOW = {
	title: ( keys ) => ( keys ? 'Left and Right steer. Grow on powder. Signs say the size that fits.' : 'Drag to steer. Grow on powder. Signs say the size that fits.' ),
	paused: ( keys ) => ( keys ? 'Signs say the size that fits. A tick means you do. P pauses.' : 'Signs say the size that fits. A tick means you do.' ),
};

// The four endings, as little pictures: a pebble, a snowman, the inn, a giant snowman.
export const END_PICTURES = {
	pebble: [ '.......', '.......', '..###..', '.#####.', '.#####.', '..###..', '.......' ],
	snowman: [ '..###..', '..###..', '.#####.', '#######', '#######', '.#####.', '.......' ],
	door: [ '...#...', '..###..', '.#####.', '#######', '##..###', '##..###', '##..###' ],
	giant: [ '.#####.', '..###..', '..###..', '.#####.', '#######', '#######', '#######' ],
};

const elements = Object.fromEntries(
	[ 'game', 'hud', 'size', 'size-box', 'trip', 'trip-box', 'trip-label', 'notice', 'hint', 'pop', 'said', 'how', 'paused-how', 'pause', 'title', 'title-art', 'play', 'best-title', 'title-ends', 'paused', 'sound', 'rumble', 'music', 'result', 'result-title', 'result-note', 'result-brief', 'result-size', 'result-score', 'result-best', 'result-best-label', 'result-found', 'result-rolled', 'result-ends', 'result-go' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';
const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );
const still = () => stillness.matches || ( DEBUG && query.get( 'still' ) === '1' );
// The players made of numbers are only fetched for testing: nobody else is sent them.
const { createBot, drive, PROFILES } = DEBUG ? await import( './bot.js' ) : { PROFILES: {} };
const BOT = PROFILES[ query.get( 'bot' ) ] ? query.get( 'bot' ) : 'average';

let palette = readPalette();
onLook( () => {
	palette = readPalette();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

// What was stored may be anything: only a whole number from zero to as much as a run could give is believed.
const read = ( key, most ) => {
	try {
		const kept = localStorage.getItem( key );
		const value = Number( kept );
		return kept !== null && /^\d+$/.test( kept ) && Number.isInteger( value ) && value >= 0 && value <= most ? value : 0;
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
	// title, playing, paused, ending or result.
	mode: 'title',
	before: 'playing',
	run: null,
	view: null,
	scene: createScene(),
	layout: null,
	origin: { left: 0, top: 0, frameLeft: 0, frameTop: 0 },
	seed: 0,
	best: read( KEYS.best, BALL.most ),
	bestScore: read( KEYS.score, 99999 ),
	// The endings seen, one bit each, in the order of ENDINGS.
	endings: read( KEYS.endings, 2 ** ENDINGS.length - 1 ),
	played: read( KEYS.played, 999999 ),
	// Set once the debug hook has helped a run, so it cannot set a best.
	assisted: false,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	bot: null,
	frozen: false,
	beat: 0,
	rest: 0,
	news: null,
	lessons: [],
	pop: 0,
	told: {},
	shown: {},
	dialogAt: 0,
	downAt: 0,
	held: false,
	staleAt: -Infinity,
	// Whether the ball has been steered yet this run.
	steered: false,
	// Whether the player is on a keyboard: guessed from the device, then learned from what they use.
	keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,
	picture: null,
	pictureRoom: null,
};

/** Sets a line of words, with any numbers in it in the face for numbers. */
function words( element, text ) {
	element.replaceChildren(
		...text.split( /(\d+%?)/ ).map( ( part ) => {
			if ( ! /\d/.test( part ) ) {
				return part;
			}
			const figure = document.createElement( 'span' );
			figure.className = 'mg-num';
			figure.textContent = part;
			return figure;
		} )
	);
}

function wording() {
	elements.how.textContent = HOW.title( game.keys );
	elements[ 'paused-how' ].textContent = HOW.paused( game.keys );
}
wording();

/** The endings found, as a row of pictures: solid for each one seen, hollow for the rest. */
function endingsRow( element, fresh = -1 ) {
	const pictures = ENDINGS.map( ( ending, index ) => {
		const seen = Boolean( game.endings & ( 1 << index ) );
		const rows = END_PICTURES[ ending.key ];
		const icon = document.createElementNS( SVG, 'svg' );
		icon.setAttribute( 'viewBox', '0 0 7 7' );
		icon.setAttribute( 'class', `${ seen ? 'is-seen' : '' }${ index === fresh ? ' is-new' : '' }` );
		icon.setAttribute( 'aria-hidden', 'true' );
		rows.forEach( ( row, y ) => {
			[ ...row ].forEach( ( cell, x ) => {
				const filled = ( column, line ) => rows[ line ]?.[ column ] === '#';
				// A hollow picture keeps only the pixels on its edge.
				const edge = ! filled( x - 1, y ) || ! filled( x + 1, y ) || ! filled( x, y - 1 ) || ! filled( x, y + 1 );
				if ( cell === '#' && ( seen || edge ) ) {
					const pixel = document.createElementNS( SVG, 'rect' );
					Object.entries( { x, y, width: 1, height: 1, fill: 'currentColor' } ).forEach( ( [ name, value ] ) => pixel.setAttribute( name, value ) );
					icon.append( pixel );
				}
			} );
		} );
		return icon;
	} );
	element.replaceChildren( ...pictures );
	const found = ENDINGS.filter( ( ending, index ) => game.endings & ( 1 << index ) );
	element.setAttribute( 'aria-label', found.length ? `Endings found: ${ found.map( ( ending ) => ending.title ).join( ', ' ) }` : 'No endings found yet' );
}

const countSeen = () => ENDINGS.filter( ( ending, index ) => game.endings & ( 1 << index ) ).length;

let input = null;
const stage = createStage( elements.game, { onResize: relayout } );

/** Works out where the slope goes, and tells the stylesheet where the HUD ends. */
function relayout( sized = stage ) {
	const box = elements.game.getBoundingClientRect();
	const pixel = box.width / sized.width || 2;
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	const hud = elements.hud.hidden ? 58 : Math.max( 0, elements.hud.getBoundingClientRect().bottom - box.top );
	game.layout = createLayout( { width: sized.width, height: sized.height, pixel, hud, notice: NOTICE } );
	game.origin = { left: box.left, top: box.top, frameLeft: box.left - frame.left, frameTop: box.top - frame.top };
	document.documentElement.style.setProperty( '--sb-hud', `${ Math.round( hud + game.origin.frameTop ) }px` );
}
relayout();

/** Starts a run. */
function start() {
	game.seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) || 1 : 1 + Math.floor( Math.random() * 1e9 );
	game.assisted = DEBUG && ( query.has( 'seed' ) || game.autoplay );
	const run = createRun( { seed: game.seed } );
	Object.assign( game, { run, view: look( run ), scene: createScene(), mode: 'playing', beat: 0, rest: 0, news: null, lessons: [], pop: 0, told: {}, shown: {}, steered: false, coached: game.played < LESSONS, counted: false, fresh: -1, beaten: false } );
	game.bot = DEBUG ? createBot( BOT, game.seed ) : null;
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.notice.hidden = false;
	elements.pop.hidden = true;
	relayout();
	input.drop();
	document.activeElement?.blur?.();
	run.events.length = 0;
	sound.start();
}

/** A run that has really been rolled is counted: one abandoned in its first seconds is not, and keeps its coaching. */
function count() {
	if ( ! game.counted ) {
		game.counted = true;
		game.played = Math.min( 999999, game.played + 1 );
		write( KEYS.played, game.played );
	}
}

/** A line of news under the HUD for a moment. */
function tell( line, seconds = NEWS_TIME, detail ) {
	game.news = { line, left: seconds, detail };
}

/** Says a thing once a run, and only on the runs that are coached unless it is for everyone. */
function once( line, everyone = false, seconds = NEWS_TIME, detail ) {
	if ( game.told[ line ] || ! ( everyone || game.coached ) ) {
		return;
	}
	game.told[ line ] = true;
	tell( line, seconds, detail );
}

/**
 * A lesson: a line that explains something the first time it is met. Lessons wait their turn, are only talked over
 * by a knock, and are each shown for their whole time: news of a zone or a landing never cuts one short.
 */
function teach( line, detail, seconds = NEWS_TIME ) {
	if ( game.told[ line ] || ! game.coached ) {
		return;
	}
	game.told[ line ] = true;
	game.lessons.push( { line, left: seconds, detail } );
}

/** The line of coaching for where a first run has got to, by its name in LINES. */
function coach() {
	const { run } = game;
	if ( ! game.coached || game.autoplay || game.mode !== 'playing' ) {
		return '';
	}
	if ( ! game.steered && run.time > 0.8 ) {
		return 'drag';
	}
	if ( run.time > 2.5 && run.time < 7 ) {
		return 'powder';
	}
	return '';
}

/** What something was worth, over where it happened. */
function pop( event, text, big = false ) {
	const { layout, origin, run } = game;
	const style = document.documentElement.style;
	const x = Math.max( 30, Math.min( layout.width * layout.pixel - 30, ( layout.ox + event.x ) * layout.pixel ) );
	// layout.ballY is where the front of the ball is on the screen: the camera follows it.
	const y = Math.max( ( layout.top + 12 ) * layout.pixel, ( layout.ballY - ( event.s - run.ball.s ) - 6 ) * layout.pixel );
	style.setProperty( '--sb-pop-x', `${ Math.round( origin.frameLeft + x ) }px` );
	style.setProperty( '--sb-pop-y', `${ Math.round( origin.frameTop + y ) }px` );
	words( elements.pop, text );
	elements.pop.classList.toggle( 'sb-pop--big', big );
	elements.pop.hidden = false;
	game.pop = big ? POP_TIME * 1.8 : POP_TIME;
}

const NAMES = { skier: 'a skier', snowman: 'a snowman', sledge: 'a sledge' };
const TITLES = { skier: 'Skier', snowman: 'Snowman', sledge: 'Sledge' };
const AHEAD_LINES = { gap: 'gap', crevasse: 'bridge', fence: 'fence', ramp: 'ramp', skier: 'pickup' };
// What carries a sign.
const SIGNED = [ 'gap', 'crevasse', 'fence', 'skier' ];

function readEvents() {
	const { run, scene } = game;
	for ( const event of run.events ) {
		sceneEvent( scene, event, still() );
		switch ( event.type ) {
			case 'hit':
				sound.hit();
				if ( event.size < BALL.fragile && event.size >= BALL.least ) {
					tell( 'fragile', 2.6 );
				} else {
					tell( 'hit', 1.8 );
				}
				elements.said.textContent = `Hit a ${ event.kind }. Size ${ shown( event.size ) }.`;
				break;
			case 'pickup':
				sound[ event.kind ]();
				pop( event, `${ TITLES[ event.kind ] }! +${ event.worth }`, true );
				elements.said.textContent = `Rolled up ${ NAMES[ event.kind ] }. ${ event.worth } points.`;
				break;
			case 'bump':
				sound.bump();
				once( 'bump', true, 2 );
				break;
			case 'blocked':
				sound.blocked();
				tell( 'blocked', 2 );
				elements.said.textContent = `Too small for the fence. It takes size ${ event.least }.`;
				break;
			case 'smash':
				sound.smash();
				pop( event, `+${ event.worth }` );
				once( 'smash', true, 1.6 );
				elements.said.textContent = `Smashed through the fence. ${ event.worth } points.`;
				break;
			case 'ramp':
				sound.ramp();
				break;
			case 'landing':
				sound.landing();
				pop( event, `Air! +${ event.worth }`, true );
				tell( 'landing', 1.6 );
				break;
			case 'regain':
				sound.regain();
				pop( event, `+${ Math.round( event.give * 10 ) / 10 }` );
				once( 'regain', true, 1.4 );
				elements.said.textContent = 'Rolled the lost chunk back up.';
				break;
			case 'shave':
				sound.shave();
				pop( event, `Close shave! +${ event.worth }`, true );
				tell( 'shave', 2 );
				elements.said.textContent = `Close shave. ${ event.worth } points.`;
				break;
			case 'milestone':
				sound.milestone();
				pop( event, `${ event.title } size!`, true );
				elements.said.textContent = `${ event.title } size reached.`;
				break;
			case 'land':
				sound.land();
				break;
			case 'fell':
				sound.fell();
				// Too big for the bridge, or off the side of it.
				tell( event.collapsed ? 'fell' : 'gully', 2 );
				elements.said.textContent = event.collapsed ? `Too big for the bridge: it holds size ${ event.most }.` : 'Down into the gully.';
				break;
			case 'bare':
				teach( 'bare', null, 2 );
				break;
			case 'ahead': {
				const line = AHEAD_LINES[ event.kind ];
				if ( line ) {
					// The first sign of all says how signs work; then what this one is.
					if ( SIGNED.includes( event.kind ) ) {
						teach( 'signs', null, 2.8 );
					}
					teach( line, event.size );
				}
				break;
			}
			case 'zone':
				sound.zone();
				tell( ZONES[ event.zone ].key, 2.6 );
				elements.said.textContent = `${ ZONES[ event.zone ].name }.`;
				break;
			case 'avalanche':
				sound.avalanche();
				tell( 'avalanche', 3 );
				elements.said.textContent = 'Avalanche behind! Keep rolling.';
				break;
			case 'close':
				sound.close();
				tell( 'close', 2 );
				break;
			case 'over':
				game.mode = 'ending';
				game.news = null;
				game.lessons.length = 0;
				count();
				input.drop();
				if ( event.ended === 'village' ) {
					sound.village();
					tell( 'village', 2 );
					game.beat = SETTLE + AFTER_REST;
					game.rest = 0;
				} else {
					sound.over();
					game.beat = END_BEAT;
					if ( event.ended === 'broke' ) {
						// It goes to pieces.
						sceneEvent( scene, { type: 'hit', x: run.ball.x, s: run.ball.s, was: 30, size: 0 }, still() );
					}
				}
				break;
		}
	}
	run.events.length = 0;
}

function update( step ) {
	if ( game.mode === 'title' || game.frozen || ! game.run ) {
		return;
	}
	const { run, scene } = game;
	if ( game.news ) {
		game.news.left -= step;
		if ( game.news.left <= 0 ) {
			game.news = null;
		}
	}
	// A lesson only counts down while it is on show, not while a knock is being said over it.
	const lesson = game.lessons[ 0 ];
	if ( lesson && game.mode === 'playing' && ! ( game.news && HITS.includes( game.news.line ) ) ) {
		lesson.left -= step;
		if ( lesson.left <= 0 ) {
			game.lessons.shift();
		}
	}
	if ( game.pop > 0 ) {
		game.pop -= step;
		if ( game.pop <= 0 ) {
			elements.pop.hidden = true;
		}
	}
	if ( game.mode === 'playing' ) {
		if ( game.autoplay ) {
			drive( game.bot, run );
		}
		advance( run );
		if ( run.time >= PLAYED_AFTER ) {
			count();
		}
		extras.tick( step, run.ball, run.ball.speed / SPEED.most );
		readEvents();
		game.view = look( run );
		stepScene( scene, game.view, step, still() );
	} else if ( game.mode === 'ending' ) {
		if ( run.ended === 'village' ) {
			const share = settle( run, step );
			if ( share >= 1 ) {
				game.rest += step;
			}
			game.view = look( run );
			game.view.over = true;
		} else if ( run.ended === 'buried' && run.avalanche ) {
			// The avalanche rolls on over where the ball was.
			run.avalanche.s += 140 * step;
			game.view = look( run );
		} else if ( run.ended === 'broke' ) {
			run.ball.size = Math.max( 0, run.ball.size - step * 20 );
			game.view = look( run );
		}
		stepScene( scene, game.view, step, still() );
		game.beat -= step;
		if ( game.beat <= 0 ) {
			showResult();
		}
	}
}

function showHud() {
	const { run, shown: was, view } = game;
	// Once the run is over the HUD keeps the size it ended at, whatever the ball does in its last moments.
	const size = run.over ? run.finalSize : shown( run.ball.size );
	if ( was.size !== size ) {
		was.size = size;
		elements.size.textContent = size;
	}
	const fragile = run.ball.size < BALL.fragile && ! run.over;
	if ( was.fragile !== fragile ) {
		was.fragile = fragile;
		elements[ 'size-box' ].classList.toggle( 'is-fragile', fragile );
	}
	// How far down the mountain, in fortieths so the page is only touched when the meter would move a pixel.
	const way = Math.round( Math.min( 1, run.ball.s / run.plan.finish ) * 40 ) / 40;
	if ( was.way !== way ) {
		was.way = way;
		elements.trip.style.setProperty( '--value', way );
		elements.trip.setAttribute( 'aria-valuenow', Math.round( way * 100 ) );
	}
	const chased = Boolean( view.avalanche ) && ! run.over;
	const label = chased ? 'Avalanche!' : run.ball.s >= run.plan.finish ? 'Village' : ZONES[ run.zone ].name;
	if ( was.label !== label ) {
		was.label = label;
		elements[ 'trip-label' ].textContent = label;
	}
	if ( was.chased !== chased ) {
		was.chased = chased;
		elements[ 'trip-box' ].classList.toggle( 'is-chased', chased );
		elements.trip.classList.toggle( 'mg-meter--low', chased );
	}
	// A knock first, then a lesson, then news, then coaching.
	const struck = game.news && HITS.includes( game.news.line );
	const said = game.mode === 'result' ? null : struck ? game.news : game.lessons[ 0 ] || game.news || ( coach() && { line: coach() } );
	const hint = said ? LINES[ said.line ]( game.keys, said.detail ) : '';
	if ( was.hint !== hint ) {
		was.hint = hint;
		words( elements.hint, hint );
		elements.hint.hidden = ! hint;
	}
}

function render( time ) {
	const { ctx } = stage;
	if ( game.mode === 'title' ) {
		const zone = stage.rect( elements[ 'title-art' ] );
		game.pictureRoom = zone;
		game.picture = drawTitle( ctx, { zone, width: stage.width, height: stage.height, palette, time, still: still() } );
		return;
	}
	const { run } = game;
	game.thumb = game.coached && ! game.steered && ! game.keys && game.mode === 'playing' && ! game.autoplay;
	const ending = run.ended === 'village' && game.mode !== 'playing' ? { key: run.ending, share: run.settle.time / SETTLE, after: game.rest } : null;
	const aiming = input.drag.id !== null || input.keys.size > 0;
	drawScene( ctx, { view: game.view, layout: ending ? raised( game.layout, ending.share ) : game.layout, palette, scene: game.scene, time, still: still(), thumb: game.thumb, ending, aiming } );
	showHud();
}

/** The layout with the ball raised up the screen as it comes to rest, so the result, which sits low, covers none of the ending. */
function raised( layout, share ) {
	const high = layout.top + Math.round( ( layout.height - layout.top ) * RESTS_AT );
	const ballY = Math.round( layout.ballY + ( high - layout.ballY ) * Math.min( 1, share ) );
	return { ...layout, ballY, y: ( s, at ) => ballY - Math.round( s - at ) };
}

const loop = createLoop( { update, render, step: STEP } );

function showResult() {
	const { run } = game;
	const village = run.ended === 'village';
	const index = ENDINGS.findIndex( ( ending ) => ending.key === run.ending );
	const counts = ! game.assisted;
	const hadBest = game.best > 0;
	const beaten = counts && village && run.finalSize > game.best;
	const before = game.best;
	if ( beaten ) {
		game.best = run.finalSize;
		write( KEYS.best, game.best );
	}
	if ( counts && run.score > game.bestScore ) {
		game.bestScore = run.score;
		write( KEYS.score, game.bestScore );
	}
	const fresh = counts && village && ! ( game.endings & ( 1 << index ) );
	if ( fresh ) {
		game.endings |= 1 << index;
		write( KEYS.endings, game.endings );
	}
	game.mode = 'result';
	elements.pop.hidden = true;
	const way = Math.round( Math.min( 0.99, run.ball.s / run.plan.finish ) * 100 );
	if ( village ) {
		const ending = ENDINGS[ index ];
		elements[ 'result-title' ].textContent = ending.title;
		words( elements[ 'result-note' ], ending.note( run.finalSize ) );
		words( elements[ 'result-brief' ], ending.brief( run.finalSize ) );
	} else {
		elements[ 'result-title' ].textContent = FAILS[ run.ended ].title;
		words( elements[ 'result-note' ], FAILS[ run.ended ].note( run.finalSize, way ) );
		words( elements[ 'result-brief' ], FAILS[ run.ended ].brief( run.finalSize, way ) );
	}
	elements[ 'result-size' ].textContent = run.finalSize;
	elements[ 'result-score' ].textContent = run.score;
	// No best yet is a dash, not a zero that reads like a score.
	elements[ 'result-best' ].textContent = game.best || '-';
	elements[ 'result-best-label' ].textContent = beaten && hadBest ? 'New best' : 'Best size';
	const seen = countSeen();
	const found = fresh ? `New ending! ${ seen } of ${ ENDINGS.length } found.` : village ? `Endings found: ${ seen } of ${ ENDINGS.length }.` : 'Reach the village for an ending.';
	words( elements[ 'result-found' ], beaten && hadBest ? `${ found.replace( /\.$/, '' ) }. New best by ${ run.finalSize - before }!` : found );
	// What was rolled up on the way, if anything was.
	const rolled = Object.entries( run.stats.pickups ).filter( ( [ , count ] ) => count ).map( ( [ kind, count ] ) => `${ count } ${ kind }${ count === 1 ? '' : 's' }` );
	words( elements[ 'result-rolled' ], rolled.length ? `Rolled up: ${ rolled.join( ', ' ) }.` : '' );
	elements[ 'result-rolled' ].hidden = ! rolled.length;
	endingsRow( elements[ 'result-ends' ], fresh ? index : -1 );
	elements.said.textContent = '';
	game.dialogAt = performance.now();
	elements.result.showModal();
	if ( beaten ) {
		sound.best();
	}
	titleBest();
}

function pause() {
	if ( game.mode !== 'playing' && game.mode !== 'ending' ) {
		return;
	}
	game.before = game.mode;
	game.mode = 'paused';
	input.drop();
	elements.paused.showModal();
}

const live = () => game.mode === 'playing' && ! game.autoplay && ! game.frozen;
input = bindInput( {
	stage,
	layout: () => game.layout,
	isLive: live,
	run: () => game.run,
	onUse( how ) {
		game.steered = true;
		const keys = how === 'key';
		if ( keys !== game.keys ) {
			game.keys = keys;
			wording();
		}
	},
} );

elements.play.addEventListener( 'click', start );
const pressPause = () => {
	if ( game.mode === 'playing' || game.mode === 'ending' ) {
		sound.tap();
		pause();
	}
};
elements.pause.addEventListener( 'click', pressPause );
// The button answers a finger lifting from it too: with another finger on the screen no click comes.
elements.pause.addEventListener( 'pointerdown', ( event ) => ( game.pausing = event.button > 0 ? null : event.pointerId ) );
elements.pause.addEventListener( 'pointerup', ( event ) => {
	const inside = document.elementFromPoint( event.clientX, event.clientY )?.closest?.( '#pause' );
	if ( event.pointerId === game.pausing && event.button <= 0 && inside ) {
		pressPause();
	}
	game.pausing = null;
} );
document.addEventListener( 'keydown', ( event ) => {
	if ( ( event.code === 'Escape' || event.code === 'KeyP' ) && ! event.repeat && ! document.querySelector( 'dialog[open]' ) ) {
		event.preventDefault();
		pause();
	} else if ( event.code === 'KeyP' && ! event.repeat && elements.paused.open ) {
		event.preventDefault();
		elements.paused.close();
	}
} );
elements.paused.addEventListener( 'close', () => {
	if ( game.mode !== 'paused' ) {
		return;
	}
	game.mode = game.before;
	input.drop();
	document.activeElement?.blur?.();
	sound.tap();
} );
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

// When a finger or a key last went down anywhere, dialogs included.
document.addEventListener( 'pointerdown', () => ( game.downAt = performance.now() ), true );
document.addEventListener( 'keydown', ( event ) => ! event.repeat && ( game.downAt = performance.now() ), true );
for ( const type of [ 'pointerup', 'pointercancel', 'keyup' ] ) {
	document.addEventListener( type, () => {
		game.held = false;
		if ( game.downAt <= game.dialogAt + 150 ) {
			game.staleAt = performance.now();
		}
	}, true );
}
for ( const type of [ 'pointerdown', 'keydown' ] ) {
	document.addEventListener( type, () => ( game.held = true ), true );
}

/** Whether the result may go on now: it has been up for its guard, and the press began after it showed. */
function fresh() {
	const now = performance.now();
	if ( now - game.dialogAt < DIALOG_GUARD ) {
		return false;
	}
	if ( game.downAt > game.dialogAt + 150 ) {
		return true;
	}
	return ! game.held && now - game.staleAt > 150;
}

elements.result.addEventListener( 'close', () => {
	if ( game.jump ) {
		game.jump = false;
		return;
	}
	if ( performance.now() - game.dialogAt < DIALOG_GUARD ) {
		elements.result.showModal();
		return;
	}
	start();
} );
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements.result.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
	if ( ! fresh() ) {
		event.preventDefault();
	}
} );
// One tap anywhere on it goes on.
elements.result.addEventListener( 'click', ( event ) => {
	if ( event.target.closest( 'button' ) ) {
		return;
	}
	if ( fresh() ) {
		elements.result.close();
	} else {
		elements[ 'result-go' ].focus();
	}
} );

document.addEventListener( 'visibilitychange', () => document.hidden && pause() );

elements.sound.checked = ! isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	if ( elements.sound.checked ) {
		sound.tap();
	} else {
		sound.hush();
	}
} );
elements.rumble.checked = extras.rumble.isOn();
elements.rumble.addEventListener( 'change', () => {
	extras.rumble.setOn( elements.rumble.checked );
	sound.tap();
} );
elements.music.checked = extras.music.isOn();
elements.music.addEventListener( 'change', () => {
	extras.music.setOn( elements.music.checked );
	sound.tap();
} );

/** The best size and the endings found, under the Play button. */
function titleBest() {
	if ( game.best ) {
		words( elements[ 'best-title' ], game.bestScore ? `Best size ${ game.best }, score ${ game.bestScore }` : `Best size ${ game.best }` );
	}
	elements[ 'best-title' ].hidden = ! game.best;
	endingsRow( elements[ 'title-ends' ] );
	// How many, in words, after the pictures.
	const count = document.createElement( 'span' );
	count.className = 'sb-count';
	words( count, `${ countSeen() } of ${ ENDINGS.length } endings` );
	elements[ 'title-ends' ].append( count );
	elements[ 'title-ends' ].hidden = ! game.endings;
}
titleBest();

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it: ?seed=7 fixes the mountain,
 * ?autoplay=1 lets a bot roll, ?bot=NAME picks which (never, sloppy,
 * average, sharp, greedy, timid, wild) and ?still=1 behaves as if reduced
 * motion were asked for. A run the hook has helped, a fixed seed
 * included, does not set a best.
 */
const snapshot = () => {
	const { run, layout, origin } = game;
	const base = {
		mode: game.mode,
		seed: game.seed,
		best: game.best,
		bestScore: game.bestScore,
		endings: game.endings,
		played: game.played,
		autoplay: game.autoplay,
		assisted: game.assisted,
		coached: Boolean( game.coached ),
		thumb: Boolean( game.thumb ),
		title: elements[ 'result-title' ].textContent,
		keys: game.keys,
		frozen: game.frozen,
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		pop: elements.pop.hidden ? '' : elements.pop.textContent,
		still: still(),
		layout: layout && { width: layout.width, height: layout.height, pixel: layout.pixel, band: layout.band, top: layout.top, ox: layout.ox, ballY: layout.ballY, ahead: layout.ahead, behind: layout.behind, fits: layout.fits },
		origin: { ...origin },
		drag: { ...DRAG },
		dragging: input.drag.id !== null,
		picture: game.picture && { ...game.picture },
		pictureRoom: game.pictureRoom && { ...game.pictureRoom },
		awake: sound.awake(),
		music: extras.music.isOn(),
		rumble: extras.rumble.isOn(),
		muted: isMuted(),
	};
	if ( ! run ) {
		return base;
	}
	// Where a place on the slope is on the page, in CSS pixels.
	const css = ( x, s ) => ( { x: origin.left + ( layout.ox + x ) * layout.pixel, y: origin.top + ( layout.ballY + run.ball.size / 2 - ( s - run.ball.s ) ) * layout.pixel } );
	return {
		...base,
		time: run.time,
		zone: run.zone,
		over: run.over,
		ended: run.ended,
		ending: run.ending,
		score: run.score,
		bonus: run.bonus,
		size: run.ball.size,
		finalSize: run.finalSize,
		s: run.ball.s,
		x: run.ball.x,
		vx: run.ball.vx,
		speed: run.ball.speed,
		air: run.ball.air,
		target: run.target,
		held: run.held,
		finish: run.plan.finish,
		avalanche: run.avalanche ? run.ball.s - run.avalanche.s : null,
		stuck: run.stuck.length,
		chunks: run.plan.chunks.map( ( chunk ) => `${ chunk.key }${ chunk.mirror ? '~' : '' }` ),
		ballAt: css( run.ball.x, run.ball.s ),
		targetAt: css( run.target, run.ball.s ),
		sizeShown: elements.size.textContent,
		// What the screen shows of the slope: the pieces on it, what has become of them, and where the signs were drawn, in CSS pixels.
		visible: near( run.plan, run.ball.s - layout.behind - 20, run.ball.s + layout.ahead + 40 ).map( ( part ) => ( { id: part.id, type: part.type, kind: part.kind, x: part.x, s: part.s, r: part.r, x0: part.x0, x1: part.x1, size: part.size, least: part.least, most: part.most, depth: part.depth, w: part.w, h: part.h, rx: part.rx, ry: part.ry, sway: part.sway, rate: part.rate, taken: run.taken.get( part.id ) || '' } ) ),
		taken: [ ...run.taken.entries() ],
		shake: { ...( game.scene.offset || { x: 0, y: 0 } ) },
		signs: ( game.scene.signs || [] ).map( ( each ) => ( { ...each, x: origin.left + each.x * layout.pixel, y: origin.top + each.y * layout.pixel, width: each.width * layout.pixel, height: each.height * layout.pixel, face: { x: origin.left + ( each.face.x + 0.5 ) * layout.pixel, y: origin.top + ( each.face.y + 0.5 ) * layout.pixel }, glyph: each.glyph * layout.pixel } ) ),
		ball: { x: run.ball.x, s: run.ball.s, vx: run.ball.vx, size: run.ball.size, slow: run.ball.slow, safe: run.ball.safe, air: run.ball.air, fall: run.ball.fall, fell: run.ball.fell, blocked: run.ball.blocked && { ...run.ball.blocked }, roll: run.ball.roll, knocked: run.ball.knocked, fenced: run.ball.fenced, bare: run.ball.bare },
		stats: JSON.parse( JSON.stringify( run.stats ) ),
	};
};

window.__game = {
	debug: DEBUG,
	get state() {
		return snapshot();
	},
};

if ( DEBUG ) {
	const helped = () => game.run && ( game.assisted = true );
	Object.assign( window.__game, {
		autoplay( on ) {
			game.autoplay = Boolean( on );
			if ( helped() ) {
				game.bot = createBot( PROFILES[ on ] ? on : BOT, game.seed );
			}
		},
		/** Holds everything still, to be looked at; skip() still moves it on. */
		freeze( on = true ) {
			helped();
			game.frozen = Boolean( on );
		},
		/** Runs the game forward by this many seconds at once, rolled by the named bot if one is given. */
		skip( seconds, rolled = '' ) {
			if ( ! helped() ) {
				return;
			}
			const frozen = game.frozen;
			if ( PROFILES[ rolled ] && ( game.pilot?.run !== game.run || game.pilot.rolled !== rolled ) ) {
				game.pilot = { run: game.run, rolled, bot: createBot( rolled, game.seed ) };
			}
			const pilot = PROFILES[ rolled ] ? game.pilot.bot : null;
			game.frozen = false;
			game.steered ||= Boolean( pilot );
			for ( let left = Number( seconds ) || 0; left > 0 && ( game.mode === 'playing' || game.mode === 'ending' ); left -= STEP ) {
				if ( pilot && game.mode === 'playing' ) {
					drive( pilot, game.run );
				}
				update( STEP );
			}
			game.frozen = frozen;
		},
		/** Rolls on, by the named bot, until the ball is this far down the slope. */
		seek( s, rolled = 'sharp' ) {
			if ( ! helped() ) {
				return;
			}
			for ( let guard = 0; guard < 60 * 400 && game.mode === 'playing' && game.run.ball.s < s; guard++ ) {
				this.skip( STEP, rolled );
			}
		},
		/** Steers to a place across the course, as a thumb there would. */
		aim( x ) {
			if ( helped() ) {
				aim( game.run, x );
			}
		},
		hold( way ) {
			if ( helped() ) {
				hold( game.run, way );
			}
		},
		/** Sets how big the ball is. */
		size( value ) {
			if ( helped() ) {
				game.run.ball.size = Math.max( BALL.least, Math.min( BALL.most, Number( value ) || BALL.start ) );
			}
		},
		/** Moves the ball this far down the slope at once, and across. */
		jump( s, x = game.run?.ball.x ) {
			if ( helped() ) {
				Object.assign( game.run.ball, { s: Number( s ), x: Number( x ), vx: 0, air: 0, fall: 0, blocked: null } );
				game.run.target = Number( x );
				game.scene.trail.length = 0;
			}
		},
		dismiss() {
			if ( elements.result.open ) {
				game.jump = true;
				elements.result.close();
			}
		},
		look: setLook,
		start,
		things: THINGS,
		// Every line that can show, in both wordings, for a check to measure.
		lines: [ true, false ].flatMap( ( keys ) => Object.values( LINES ).map( ( line ) => line( keys, 44 ) ) ),
	} );
}

loop.start();
