/**
 * Kite day: the shell around the afternoon. This file owns the screens,
 * the HUD, the coaching, what is kept between visits and the debug hook.
 * The rules live in sim.js, the weather is laid out in plan.js and the
 * drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook, setLook } from '../../design-system/look.js';
import { isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, DAY, WORLD, PULL, SPARE, SCORE, LINES, ENDINGS, times } from './rules.js';
import { windAt } from './plan.js';
import { createRun, advance, look, steer, hold } from './sim.js';
import { createLayout, NOTICE } from './layout.js';
import { bindInput, DRAG } from './input.js';
import { createScene, stepScene, sceneEvent, drawScene, drawTitle, LINK } from './render.js';
import { KITE_RIM } from './sprites.js';
import { sound, extras } from './audio.js';

const BEST_KEY = 'mg-kite-day-best';
const CHAIN_KEY = 'mg-kite-day-chain';
const PLAYED_KEY = 'mg-kite-day-played';
const SVG = 'http://www.w3.org/2000/svg';

// A result only goes on for a fresh tap, begun after it has been up this long: not the drag that was flying the kite.
const DIALOG_GUARD = 600;
// The beat between the end of the day and the result, so the last moment is seen: longer at sundown, when the
// child reels the kite down against the last of the light.
const END_BEAT = 1.1;
const FINALE = 2.2;
// A day counts as played once it has been flown this long, or to its end.
const PLAYED_AFTER = 30;
// Days that are coached, line by line.
const LESSONS = 2;
// Days on which leaning into the wind is taught, once a day, the first time the wind holds the kite off a ring.
const LEAN_DAYS = 5;
// How long a line of news stays up, and what a ring was worth.
const NEWS_TIME = 2.6;
const POP_TIME = 0.7;
const SWEEP_POP = 1.4;
// How far over the place it was scored a pop is shown, in units of the sky: the height of the kite.
const POP_RISE = 14;
// The lines that say the kite has been hit: they are shown whatever else is going on.
const HITS = [ 'tree', 'pecked', 'struck', 'tangled', 'down', 'spared' ];
const HOW = {
	title: ( keys ) => ( keys ? 'Arrow keys steer the kite through the rings. Up lets out line, Down reels in.' : 'Drag to steer the kite through the rings. Drag up to let out line, down to reel in.' ),
	paused: ( keys ) => ( keys ? 'Streaks mean a gust is coming. When the wind drops, hold Down to reel in. P pauses.' : 'Streaks mean a gust is coming. When the wind drops, drag down to reel in.' ),
};

const elements = Object.fromEntries(
	[ 'game', 'hud', 'score', 'times', 'lives', 'spare', 'clock', 'clock-row', 'notice', 'hint', 'pop', 'said', 'how', 'paused-how', 'pause', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'music', 'result', 'result-title', 'result-note', 'result-score', 'result-chain', 'result-chain-label', 'result-best', 'result-best-label', 'result-gap', 'result-home', 'result-go' ].map(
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

// What was stored may be anything: only a whole number from zero to more than any afternoon could give is believed.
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
	best: read( BEST_KEY, 999999 ),
	chain: read( CHAIN_KEY, 9999 ),
	played: read( PLAYED_KEY, 999999 ),
	// Set once the debug hook has helped a day, so it cannot set a best.
	assisted: false,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	bot: null,
	frozen: false,
	// Seconds left of the beat before a result.
	beat: 0,
	// The line of news that is up, and what was just scored.
	news: null,
	pop: 0,
	// What has been explained this day, so each thing is said once.
	told: {},
	// What the HUD last showed, so the page is only touched when it changes.
	shown: {},
	dialogAt: 0,
	downAt: 0,
	held: false,
	staleAt: -Infinity,
	// Whether the aim has been moved yet this day.
	flown: false,
	// Whether the player is on a keyboard: guessed from the device, then learned from what they use.
	keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,
	picture: null,
	pictureRoom: null,
};

/** Sets a line of words, with any numbers in it in the face for numbers. */
function words( element, text ) {
	element.replaceChildren(
		...text.split( /([+x]?\d+)/ ).map( ( part ) => {
			if ( ! /\d/.test( part ) ) {
				return part;
			}
			const number = document.createElement( 'span' );
			number.className = 'mg-num';
			number.textContent = part;
			return number;
		} )
	);
}

/** Says how to play in the words for what the player is using. */
function wording() {
	elements.how.textContent = HOW.title( game.keys );
	elements[ 'paused-how' ].textContent = HOW.paused( game.keys );
}
wording();

let input = null;
const stage = createStage( elements.game, { onResize: relayout } );

/** Works out where the sky goes, and tells the stylesheet where the HUD ends. */
function relayout( sized = stage ) {
	const box = elements.game.getBoundingClientRect();
	// A finger that is down was measured against the old playfield: it starts again from where it is now.
	input?.rebase();
	const pixel = box.width / sized.width || 2;
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	// The HUD's foot, measured from the top of the canvas; before there is a HUD, about what it will be.
	const hud = elements.hud.hidden ? 58 : Math.max( 0, elements.hud.getBoundingClientRect().bottom - box.top );
	game.layout = createLayout( { width: sized.width, height: sized.height, pixel, hud, notice: NOTICE } );
	game.origin = { left: box.left, top: box.top, frameLeft: box.left - frame.left, frameTop: box.top - frame.top };
	document.documentElement.style.setProperty( '--kd-hud', `${ Math.round( hud + game.origin.frameTop ) }px` );
}
relayout();

/** The hearts in the HUD: a lost one is hollow, and the one just lost blinks. */
function hearts( left, pulse = -1 ) {
	const icons = [];
	for ( let index = 0; index < DAY.hearts; index++ ) {
		const lost = index >= left;
		const icon = document.createElementNS( SVG, 'svg' );
		icon.setAttribute( 'class', `mg-icon${ lost ? ' is-lost' : '' }${ index === pulse ? ' kd-pulse' : '' }` );
		icon.setAttribute( 'aria-hidden', 'true' );
		const use = document.createElementNS( SVG, 'use' );
		use.setAttribute( 'href', `../../design-system/icons.svg#${ lost ? 'heart-empty' : 'heart' }` );
		icon.append( use );
		icons.push( icon );
	}
	elements.lives.replaceChildren( ...icons );
	elements.lives.setAttribute( 'aria-label', `${ left } ${ left === 1 ? 'heart' : 'hearts' }` );
}

/** Starts an afternoon. */
function start() {
	game.seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) || 1 : 1 + Math.floor( Math.random() * 1e9 );
	game.assisted = DEBUG && ( query.has( 'seed' ) || game.autoplay );
	const coached = game.played < LESSONS;
	// Every day forgives one early hit; the first days also begin with lessons and a gentler wind.
	const run = createRun( { seed: game.seed, spare: SPARE.hits, lessons: coached, gentle: coached } );
	Object.assign( game, { run, view: look( run ), scene: createScene(), mode: 'playing', beat: 0, news: null, pop: 0, told: {}, shown: {}, flown: false, spareGone: 0, coached, teachLean: game.played < LEAN_DAYS, counted: false, short: 0, lost: 0, lostWas: 0 } );
	game.bot = DEBUG ? createBot( BOT, game.seed ) : null;
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.notice.hidden = false;
	elements.pop.hidden = true;
	hearts( run.hearts );
	relayout();
	input.drop();
	document.activeElement?.blur?.();
	run.events.length = 0;
	sound.start();
	sound.launch();
}

/** A day that has really been flown is counted: one that was abandoned in its first seconds is not, and keeps its coaching. */
function count() {
	if ( ! game.counted ) {
		game.counted = true;
		game.played = Math.min( 999999, game.played + 1 );
		write( PLAYED_KEY, game.played );
	}
}

/** A line of news under the HUD for a moment. */
function tell( line, seconds = NEWS_TIME, detail ) {
	// The one line that teaches leaning is not talked over by news, only by a hit.
	if ( game.news?.line === 'lean' && ! HITS.includes( line ) ) {
		return;
	}
	game.news = { line, left: seconds, detail };
}

/** Says a thing once a day, and only on the days that are coached unless it is for everyone. */
function once( line, everyone = false, seconds = NEWS_TIME ) {
	if ( game.told[ line ] || ! ( everyone || game.coached ) ) {
		return;
	}
	game.told[ line ] = true;
	tell( line, seconds );
}

/** The line of coaching for where a first day has got to, by its name in LINES. */
function coach() {
	const { run } = game;
	if ( ! game.coached || game.autoplay || game.mode !== 'playing' ) {
		return '';
	}
	if ( ! game.flown && run.time > 1.2 ) {
		return 'drag';
	}
	if ( run.sets <= 2 && run.set ) {
		return 'rings';
	}
	if ( run.sets === 3 && run.set ) {
		return 'reel';
	}
	return '';
}

function pop( event, title = '', big = false ) {
	const { layout, origin } = game;
	const style = document.documentElement.style;
	// Never off the side of the playfield, nor up under the HUD; and a kite's height over where it was scored, so it never covers the kite.
	const x = Math.max( 30, Math.min( layout.width * layout.pixel - 30, ( layout.ox + event.x ) * layout.pixel ) );
	const y = Math.max( ( layout.top + 16 ) * layout.pixel, ( layout.oy + event.y - POP_RISE ) * layout.pixel );
	style.setProperty( '--kd-pop-x', `${ Math.round( origin.frameLeft + x ) }px` );
	style.setProperty( '--kd-pop-y', `${ Math.round( origin.frameTop + y ) }px` );
	words( elements.pop, `${ title ? `${ title } ` : '' }+${ event.worth }` );
	elements.pop.classList.toggle( 'kd-pop--big', big );
	elements.pop.hidden = false;
	game.pop = big ? SWEEP_POP : POP_TIME;
}

function readEvents() {
	const { run, scene } = game;
	for ( const event of run.events ) {
		sceneEvent( scene, event, still() );
		switch ( event.type ) {
			case 'launch':
				sound.launch();
				break;
			case 'ring':
				sound.ring( event.got - 1 );
				pop( event );
				if ( run.sets === 4 ) {
					once( 'high' );
				}
				break;
			case 'sweep':
				sound.sweep();
				// Only a chain flown without a hit in the middle of it is a clean one.
				if ( event.clean && ! run.over ) {
					tell( 'sweep', 1.4 );
				}
				if ( event.worth ) {
					pop( event, 'Sweep', true );
				}
				elements.said.textContent = event.clean ? `Clean sweep of ${ event.count } rings.` : `All ${ event.count } rings.`;
				break;
			case 'ribbon':
				sound.ribbon();
				pop( event );
				break;
			case 'miss':
				sound.miss();
				// The tag flashes and the line says what the multiplier is now.
				tell( 'missed', 2, event.now < event.was ? event.now : 0 );
				// The multiplier that was lost is shown struck through, even when what is left is x1 and has no tag.
				game.lost = event.was > event.now ? 1.2 : 0;
				game.lostWas = event.was;
				elements.said.textContent = event.now < event.was ? `Rings missed. Multiplier down to ${ event.now }.` : 'Rings missed.';
				break;
			case 'letgo':
				// Rings never gone near are let go quietly: no sound, and a line only the first time on a coached day. The last long curve, missed, is dealt again.
				if ( event.again ) {
					tell( 'again', 2.4 );
				} else {
					once( 'letgo' );
				}
				elements.said.textContent = event.again ? 'One more curve.' : 'Rings let go.';
				break;
			case 'gust':
				sound.gust();
				once( 'gust' );
				break;
			case 'lull':
				sound.lull();
				elements.said.textContent = 'The wind is dropping. Reel in.';
				break;
			case 'bird':
				sound.bird();
				once( 'bird' );
				break;
			case 'close':
				// A near miss: a pop, and no sound.
				pop( event, 'Close one!' );
				elements.said.textContent = `Close one. ${ event.worth } points.`;
				break;
			case 'storm':
				sound.storm();
				once( 'storm', true, 3.2 );
				break;
			case 'taken':
				tell( 'taken', 2.2 );
				elements.said.textContent = 'A storm cloud took a ring. Nothing lost.';
				break;
			case 'strike':
				sound.strike();
				break;
			case 'rival':
				sound.rival();
				once( 'rival', true, 3.2 );
				break;
			case 'phase':
				sound.phase();
				tell( event.name );
				break;
			case 'light':
				sound.phase();
				tell( 'light', 3.2 );
				elements.said.textContent = 'Last light. Every ring counts double.';
				break;
			case 'spared':
				sound.spared();
				tell( 'spared', 3, event.kind );
				// The spare heart blinks and is gone.
				elements.spare.classList.add( 'kd-pulse' );
				game.spareGone = 0.75;
				elements.said.textContent = `${ LINES.spared( false, event.kind ) } No heart lost.`;
				break;
			case 'hit':
				sound.hit();
				hearts( event.hearts, event.hearts );
				tell( { tree: 'tree', bird: 'pecked', storm: 'struck', rival: 'tangled', land: 'down' }[ event.kind ], 2.2 );
				if ( event.was > event.now ) {
					game.lost = 1.2;
					game.lostWas = event.was;
				}
				elements.said.textContent = `${ { tree: 'Snagged in a tree', bird: 'Hit by a bird', storm: 'Struck by lightning', rival: 'Tangled with the other kite', land: 'The kite came down' }[ event.kind ] }. ${ event.hearts } ${ event.hearts === 1 ? 'heart' : 'hearts' } left.`;
				break;
			case 'over':
				game.mode = 'ending';
				game.beat = event.ended === 'sundown' ? FINALE : END_BEAT;
				game.reel = { x: game.run.kite.x, y: game.run.kite.y };
				game.news = null;
				// Nothing of the day's last moments is left hanging behind the result: not the red tag, not the lull's arrows.
				game.lost = 0;
				count();
				input.drop();
				break;
		}
	}
	run.events.length = 0;
}

const windOf = ( x, y ) => windAt( game.run.plan.wind, x, y, game.run.time );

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
		game.lost = Math.max( 0, ( game.lost || 0 ) - step );
		game.spareGone = Math.max( 0, ( game.spareGone || 0 ) - step );
		// The aim is on a ring and the kite is not in it, for a second, and not because it is still on its way:
		// the wind is holding it off. Said once a day, on the first few days.
		const ring = game.teachLean && ! game.told.lean && ! game.autoplay && run.set?.rings.find( ( each ) => ! each.got );
		const short = ring && run.kite.tumble <= 0 && Math.hypot( run.kite.vx, run.kite.vy ) < 60 && Math.hypot( Math.max( 6, Math.min( 174, run.aim.x ) ) - ring.x, run.aim.y - ring.y ) < ring.radius && Math.hypot( run.kite.x - ring.x, run.kite.y - ring.y ) > ring.radius - 3;
		game.short = short ? game.short + step : 0;
		if ( game.short >= 1 ) {
			game.told.lean = true;
			game.news = null;
			tell( 'lean', 3.6 );
		}
		extras.tick( step );
		readEvents();
		game.view = look( run );
		stepScene( scene, game.view, windOf, step, still() );
	} else if ( game.mode === 'ending' ) {
		game.view.lull = null;
		if ( run.ended !== 'sundown' ) {
			// The last heart: the kite is no longer safe from anything, so it does not blink; and if it came down, it
			// flutters to the child as it does any other time.
			const { kite } = game.view;
			kite.safe = 0;
			kite.tumble = 0;
			if ( run.cause === 'land' ) {
				const share = Math.min( 1, ( END_BEAT - game.beat ) / 0.45 );
				kite.x = game.reel.x + ( WORLD.anchor.x - game.reel.x ) * share + Math.sin( share * 9 ) * 5 * ( 1 - share );
				kite.y = game.reel.y + ( WORLD.anchor.y - 8 - game.reel.y ) * share;
				kite.down = 0;
				game.view.line = Math.hypot( kite.x - WORLD.anchor.x, kite.y - WORLD.anchor.y );
				game.view.aim = { x: kite.x, y: kite.y, hidden: true };
			}
		}
		if ( run.ended === 'sundown' ) {
			// The child reels the kite down, its tail trailing after it.
			const share = Math.min( 1, 1 - ( game.beat - 0.4 ) / ( FINALE - 0.4 ) );
			const eased = share * share * ( 3 - 2 * share );
			const { kite } = game.view;
			kite.x = game.reel.x + ( WORLD.anchor.x + 6 - game.reel.x ) * eased;
			kite.y = game.reel.y + ( WORLD.anchor.y - 22 - game.reel.y ) * eased;
			kite.vx = 0;
			game.view.line = Math.hypot( kite.x - WORLD.anchor.x, kite.y - WORLD.anchor.y );
			game.view.set = null;
			game.view.ribbon = null;
			game.view.aim = { x: kite.x, y: kite.y, hidden: true };
		}
		stepScene( scene, game.view, windOf, step, still() );
		game.beat -= step;
		if ( game.beat <= 0 ) {
			showResult();
		}
	}
}

function showHud() {
	const { run, shown, view } = game;
	if ( shown.score !== run.score ) {
		shown.score = run.score;
		elements.score.textContent = run.score;
	}
	// What the next ring is multiplied by, once it is more than one.
	const now = times( run.streak, run.phase );
	const lost = game.lost > 0;
	const tag = lost ? game.lostWas : now;
	if ( shown.lost !== lost ) {
		shown.lost = lost;
		elements.times.classList.toggle( 'is-lost', lost );
	}
	if ( shown.times !== tag ) {
		elements.times.hidden = tag < 2;
		words( elements.times, `x${ tag }` );
		elements.times.setAttribute( 'aria-label', `Rings times ${ now }` );
		elements.times.classList.toggle( 'is-new', ! lost && now > ( shown.times || 1 ) );
		shown.times = tag;
	}
	// The spare heart, for as long as it can still be used.
	const spare = run.spare > 0 && run.time < SPARE.until && game.mode === 'playing';
	const showSpare = spare || game.spareGone > 0;
	if ( shown.spare !== showSpare ) {
		shown.spare = showSpare;
		// An svg has no hidden property of its own: the attribute is set.
		elements.spare.toggleAttribute( 'hidden', ! showSpare );
		elements.spare.classList.toggle( 'kd-pulse', ! spare && showSpare );
	}
	// The last seconds of light: the sun by the meter and the meter itself turn ember.
	const low = DAY.length - run.time <= 15;
	if ( shown.low !== low ) {
		shown.low = low;
		elements[ 'clock-row' ].classList.toggle( 'is-low', low );
		elements.clock.classList.toggle( 'mg-meter--low', low );
	}
	const left = Math.round( Math.max( 0, 1 - run.time / DAY.length ) * 40 ) / 40;
	if ( shown.left !== left ) {
		shown.left = left;
		elements.clock.style.setProperty( '--value', left );
		elements.clock.setAttribute( 'aria-valuenow', Math.round( left * 100 ) );
	}
	// One line under the HUD: the wind dropping first, then news, then coaching.
	// A hit is said even while the wind is down: it is what has just happened.
	const struck = game.news && ( HITS.includes( game.news.line ) || game.news.line === 'lean' );
	const line = game.mode !== 'playing' ? '' : struck ? game.news.line : view.lull ? 'lull' : game.news?.line || coach();
	const hint = line ? LINES[ line ]( game.keys, game.news?.detail ) : '';
	if ( shown.hint !== hint ) {
		shown.hint = hint;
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
	game.thumb = game.coached && ! game.flown && ! game.keys && game.mode === 'playing' && ! game.autoplay;
	drawScene( ctx, { view: game.view, wind: windOf, layout: game.layout, palette, scene: game.scene, time, still: still(), pull: game.view.kite.pull / PULL.ref, thumb: game.thumb } );
	showHud();
}

const loop = createLoop( { update, render, step: STEP } );

function showResult() {
	const { run } = game;
	const beaten = ! game.assisted && run.score > game.best;
	const longer = ! game.assisted && run.longest > game.chain;
	// Only a best that beats one is news: the first score there ever is is just the score.
	const [ hadBest, hadChain ] = [ game.best > 0, game.chain > 0 ];
	const before = game.best;
	if ( beaten ) {
		game.best = run.score;
		write( BEST_KEY, run.score );
	}
	if ( longer ) {
		game.chain = run.longest;
		write( CHAIN_KEY, run.longest );
	}
	game.mode = 'result';
	elements.pop.hidden = true;
	const sundown = run.ended === 'sundown';
	elements[ 'result-title' ].textContent = ENDINGS[ sundown ? 'sundown' : run.cause ] || ENDINGS.rival;
	const rings = `${ run.stats.rings } ${ run.stats.rings === 1 ? 'ring' : 'rings' }`;
	const sweeps = run.stats.clean ? `, ${ run.stats.clean } clean ${ run.stats.clean === 1 ? 'sweep' : 'sweeps' }` : '';
	const most = run.stats.bestSweep ? ` Best sweep: ${ run.stats.bestSweep } rings.` : '';
	words( elements[ 'result-note' ], sundown ? `Flown to the last light: ${ rings }${ sweeps }.${ most }` : `Out of hearts with ${ Math.ceil( DAY.length - run.time ) } seconds of light left: ${ rings }${ sweeps }.${ most }` );
	// The hearts brought home, on a line of their own.
	words( elements[ 'result-home' ], run.home ? `Hearts home: ${ run.hearts } x 10% = +${ run.home }` : '' );
	elements[ 'result-home' ].hidden = ! run.home;
	// A new best is said beside the number it is.
	elements[ 'result-best-label' ].textContent = beaten && hadBest ? 'New best' : 'Best';
	elements[ 'result-chain-label' ].textContent = longer && hadChain ? 'Longest yet' : 'In a row';
	// And how far this day was from the best before it: the next day's target.
	const gap = beaten && hadBest ? `New best by ${ run.score - before }!` : ! beaten && before > run.score ? `${ before - run.score } short of your best.` : '';
	words( elements[ 'result-gap' ], gap );
	elements[ 'result-gap' ].hidden = ! gap;
	elements[ 'result-score' ].textContent = run.score;
	elements[ 'result-chain' ].textContent = run.longest;
	elements[ 'result-best' ].textContent = game.best;
	elements.said.textContent = '';
	game.dialogAt = performance.now();
	elements.result.showModal();
	( beaten ? sound.best : sundown ? sound.sundown : sound.over )();
	if ( beaten && sundown ) {
		sound.sundown();
	}
}

function pause() {
	if ( game.mode !== 'playing' && game.mode !== 'ending' ) {
		return;
	}
	game.before = game.mode;
	game.mode = 'paused';
	// Whatever finger or key was flying the kite has let go: nothing jumps when play goes on.
	input.drop();
	elements.paused.showModal();
}

const live = () => game.mode === 'playing' && ! game.autoplay && ! game.frozen;
input = bindInput( {
	stage,
	isLive: live,
	run: () => game.run,
	onUse( how ) {
		game.flown = true;
		const keys = how === 'key';
		// A mouse that drags is told about dragging, as a finger is.
		if ( keys !== game.keys ) {
			game.keys = keys;
			wording();
		}
	},
} );

elements.play.addEventListener( 'click', start );
// The button answers a click, and a finger lifting from it: with another finger on the screen no click comes.
// Only the main button counts, and only a press that went down on the button and came up on it.
const pressPause = () => {
	if ( game.mode === 'playing' || game.mode === 'ending' ) {
		sound.tap();
		pause();
	}
};
elements.pause.addEventListener( 'click', pressPause );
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
		// P pauses, so P goes on as well.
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
// A click on the pause dialog's padding takes focus off its button, and the keyboard with it. Hand it back.
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

// When a finger or a key last went down anywhere, dialogs included.
document.addEventListener( 'pointerdown', () => ( game.downAt = performance.now() ), true );
document.addEventListener( 'keydown', ( event ) => ! event.repeat && ( game.downAt = performance.now() ), true );
// A press let go is no longer held; one that began before the result is remembered as it goes.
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
	// Pressed with nothing put down at all, as a voice presses it: that is no thumb left over from the flying either.
	return ! game.held && now - game.staleAt > 150;
}

elements.result.addEventListener( 'close', () => {
	if ( game.jump ) {
		// The debug hook closed it to go elsewhere.
		game.jump = false;
		return;
	}
	if ( performance.now() - game.dialogAt < DIALOG_GUARD ) {
		elements.result.showModal();
		return;
	}
	start();
} );
// A result is only left by going on, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements.result.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
	if ( ! fresh() ) {
		event.preventDefault();
	}
} );
// One tap anywhere on it goes on: the title, the numbers and the padding.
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
	sound.tap();
} );
elements.music.checked = extras.music.isOn();
elements.music.addEventListener( 'change', () => {
	extras.music.setOn( elements.music.checked );
	sound.tap();
} );

if ( game.best || game.chain ) {
	words( elements[ 'best-title' ], game.chain ? `Best ${ game.best }, ${ game.chain } in a row` : `Best ${ game.best }` );
	elements[ 'best-title' ].hidden = false;
}

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it: ?seed=7 fixes the afternoon,
 * ?autoplay=1 lets a bot fly, ?bot=NAME picks which (never, sloppy, average,
 * sharp, timid, bold, careful, drifter, ace) and ?still=1 behaves as if
 * reduced motion were asked for. A day the hook has helped, a fixed seed
 * included, does not set a best.
 */
const snapshot = () => {
	const { run, layout, origin } = game;
	const base = {
		mode: game.mode,
		seed: game.seed,
		best: game.best,
		chain: game.chain,
		played: game.played,
		autoplay: game.autoplay,
		assisted: game.assisted,
		coached: Boolean( game.coached ),
		thumb: Boolean( game.thumb ),
		title: elements[ 'result-title' ].textContent,
		bestLabel: elements[ 'result-best-label' ].textContent,
		keys: game.keys,
		frozen: game.frozen,
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		pop: elements.pop.hidden ? '' : elements.pop.textContent,
		timesTag: elements.times.hidden ? '' : elements.times.textContent,
		still: still(),
		layout: layout && { width: layout.width, height: layout.height, pixel: layout.pixel, band: layout.band, top: layout.top, ox: layout.ox, oy: layout.oy, foot: layout.foot, third: layout.third, fits: layout.fits },
		origin,
		drag: { ...DRAG },
		kiteRim: KITE_RIM,
		link: LINK,
		dragging: input.drag.id !== null,
		picture: game.picture,
		pictureRoom: game.pictureRoom,
		awake: sound.awake(),
		music: extras.music.isOn(),
		muted: isMuted(),
	};
	if ( ! run ) {
		return base;
	}
	// Where a place in the sky is on the page, in CSS pixels.
	const css = ( spot ) => ( { x: origin.left + ( layout.ox + spot.x ) * layout.pixel, y: origin.top + ( layout.oy + spot.y ) * layout.pixel } );
	return {
		...base,
		time: run.time,
		phase: run.phase,
		over: run.over,
		ended: run.ended,
		hearts: run.hearts,
		score: run.score,
		// The streak is counted in twelfths of a step of the multiplier: x4 is 36 to 47.
		streak: run.streak,
		rung: SCORE.rung,
		times: times( run.streak, run.phase ),
		cause: run.cause,
		chainNow: run.chain,
		longest: run.longest,
		line: run.line,
		spare: run.spare,
		held: { ...run.held },
		tail: game.scene.tail.length,
		kiteAt: css( run.kite ),
		// Where the kite is drawn, which at the end of the day is not where the rules left it, and where the child's hand is.
		shownAt: css( game.view.kite ),
		shownLull: Boolean( game.view.lull ),
		tagLost: elements.times.classList.contains( 'is-lost' ),
		handAt: css( WORLD.anchor ),
		aimAt: css( run.aim ),
		stats: JSON.parse( JSON.stringify( run.stats ) ),
		view: look( run ),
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
		/** Turns a bot on (by name, or true for the one in the address) or off. */
		autoplay( on ) {
			game.autoplay = Boolean( on );
			if ( helped() && DEBUG ) {
				game.bot = createBot( PROFILES[ on ] ? on : BOT, game.seed );
			}
		},
		/** Holds everything still, to be looked at; skip() still moves it on. */
		freeze( on = true ) {
			helped();
			game.frozen = Boolean( on );
		},
		/** Runs the game forward by this many seconds at once, flown by the named bot if one is given. */
		skip( seconds, flown = '' ) {
			if ( ! helped() ) {
				return;
			}
			const frozen = game.frozen;
			// The same bot on the same afternoon keeps what it was in the middle of; another bot, or another day, starts afresh.
			if ( PROFILES[ flown ] && ( game.pilot?.run !== game.run || game.pilot.flown !== flown ) ) {
				game.pilot = { run: game.run, flown, bot: createBot( flown, game.seed ) };
			}
			const pilot = PROFILES[ flown ] ? game.pilot.bot : null;
			game.frozen = false;
			// A day a bot has flown has been flown: the first line of coaching is done with.
			game.flown ||= Boolean( pilot );
			for ( let left = Number( seconds ) || 0; left > 0 && ( game.mode === 'playing' || game.mode === 'ending' ); left -= STEP ) {
				if ( pilot && game.mode === 'playing' ) {
					drive( pilot, game.run );
				}
				update( STEP );
			}
			game.frozen = frozen;
		},
		/** Flies on, by the named bot, until the afternoon has got to this many seconds. */
		seek( time, flown = 'careful' ) {
			if ( helped() ) {
				this.skip( Math.max( 0, Number( time ) - game.run.time ), flown );
			}
		},
		/** Moves the aim, as a drag would, in units of the sky. */
		steer( dx, dy ) {
			if ( helped() ) {
				steer( game.run, dx, dy );
			}
		},
		hold( x, y ) {
			if ( helped() ) {
				hold( game.run, x, y );
			}
		},
		/** Sets the hearts left, or the streak. */
		hearts( left ) {
			if ( helped() ) {
				game.run.hearts = Math.max( 1, Math.min( DAY.hearts, Math.round( Number( left ) || 1 ) ) );
				hearts( game.run.hearts );
			}
		},
		streak( count ) {
			if ( helped() ) {
				// So many rings' worth, as the first part of the day counts them, and a tail as long.
				const rings = Math.max( 0, Math.round( Number( count ) || 0 ) );
				game.run.streak = rings * SCORE.gain[ 0 ];
				game.run.tail = rings;
			}
		},
		/** Closes a result without going on, so a test can look and then start over. */
		dismiss() {
			if ( elements.result.open ) {
				game.jump = true;
				elements.result.close();
			}
		},
		look: setLook,
		start,
		// Every line that can show, in both wordings, for a check to measure.
		lines: [ true, false ].flatMap( ( keys ) => Object.values( LINES ).flatMap( ( line ) => [ line( keys, 8 ), line( keys, 'bird' ) ] ) ),
	} );
}

loop.start();
