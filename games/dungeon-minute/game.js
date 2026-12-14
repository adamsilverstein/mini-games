/**
 * Dungeon minute: the shell around the run. This file owns the screens,
 * the HUD, the coaching, what is kept between visits and the debug hook.
 * The rules live in sim.js, floors are laid out in plan.js and the
 * drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook, setLook } from '../../design-system/look.js';
import { isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, CLOCK, HEROES, MONSTERS, LINES, ENDINGS, NAMES, scoreOf, unlocked, nextUnlock } from './rules.js';
import { createRun, advance, press, hold, wound } from './sim.js';
import { createLayout, STAGE, HUD, FOOT, TILE } from './layout.js';
import { bindInput, SWIPE } from './input.js';
import { createScene, stepScene, sceneEvent, drawScene, drawTitle, MOVE, SHOW } from './render.js';
import { sound, extras } from './audio.js';

const KEYS = {
	best: 'mg-dungeon-minute-best',
	depth: 'mg-dungeon-minute-depth',
	gold: 'mg-dungeon-minute-gold',
	bank: 'mg-dungeon-minute-bank',
	hero: 'mg-dungeon-minute-hero',
	played: 'mg-dungeon-minute-played',
};
const SVG = 'http://www.w3.org/2000/svg';

// A result only goes on for a fresh tap, begun after it has been up this long: not the swipe that was moving the hero.
const DIALOG_GUARD = 500;
// The beat between the end of the run and the result, so the last moment is seen.
const END_BEAT = 0.7;
// Runs that are coached, line by line, with the way pointed out on the first floor.
const LESSONS = 2;
// How long a line of news stays up, and a pop.
const NEWS_TIME = 2.6;
const POP_TIME = 0.7;
const HOW = {
	title: ( keys ) => ( keys ? 'Arrow keys move. Walk into monsters to fight.' : 'Swipe to move. Walk into monsters to fight.' ),
	paused: ( keys ) => ( keys ? 'Monsters only move when you do. Space waits a turn.' : 'Monsters only move when you do. Tap to wait a turn.' ),
};
// What got the hero, as the start of a sentence.
const culprit = ( cause ) => ( cause === 'spikes' ? 'Spikes' : `A ${ NAMES[ cause ] }` );
// A short screen has no room for the result's note: its title says what happened instead.
const short = window.matchMedia( '(max-height: 41rem)' );
// And a shorter one still has none for a line about a hero unlocked, once there are heroes to choose from.
const squat = window.matchMedia( '(max-height: 33rem)' );

const elements = Object.fromEntries(
	[ 'frame', 'game', 'hud', 'clock', 'clock-box', 'clock-label', 'lives', 'sword', 'depth', 'notice', 'hint', 'foot', 'gold', 'slot-0', 'slot-1', 'keybox', 'pop', 'said', 'how', 'paused-how', 'pause', 'title', 'title-art', 'heroes', 'play', 'best-title', 'unlock-note', 'paused', 'result-heroes', 'sound', 'music', 'result', 'result-title', 'result-note', 'result-depth', 'result-gold', 'result-score', 'result-score-label', 'result-gap', 'result-unlock', 'result-go' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);
const slots = [ elements[ 'slot-0' ], elements[ 'slot-1' ] ];

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';
const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );
const still = () => stillness.matches || ( DEBUG && query.get( 'still' ) === '1' );
// The players made of numbers are only fetched for testing: nobody else is sent them.
const { createBot, drive, PROFILES } = DEBUG ? await import( './bot.js' ) : { PROFILES: {} };
const BOT = Object.hasOwn( PROFILES, query.get( 'bot' ) ?? '' ) ? query.get( 'bot' ) : 'average';

let palette = readPalette();
onLook( () => {
	palette = readPalette();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

// What was stored may be anything: only a whole number from zero to more than any run could give is believed.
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
const readHero = () => {
	try {
		return localStorage.getItem( KEYS.hero );
	} catch {
		return null;
	}
};

const game = {
	// title, playing, paused, ending or result.
	mode: 'title',
	before: 'playing',
	run: null,
	scene: createScene(),
	layout: null,
	origin: { left: 0, top: 0, frameLeft: 0, frameTop: 0 },
	seed: 0,
	best: read( KEYS.best, 99999 ),
	depth: read( KEYS.depth, 999 ),
	gold: read( KEYS.gold, 9999 ),
	// Gold banked over every run: what unlocks the other heroes.
	bank: read( KEYS.bank, 999999 ),
	played: read( KEYS.played, 999999 ),
	hero: 'scout',
	// Set once the debug hook has helped a run, so it cannot set a best.
	assisted: false,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	bot: null,
	frozen: false,
	beat: 0,
	news: null,
	pop: 0,
	// What has been explained this run, so each thing is said once.
	told: {},
	// What the HUD last showed, so the page is only touched when it changes.
	shown: {},
	dialogAt: 0,
	downAt: 0,
	upAt: 0,
	moved: false,
	// Whether the player is on a keyboard: guessed from the device, then learned from what they use.
	keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,
	picture: null,
	pictureRoom: null,
	boxes: { pockets: [], key: null },
};
// The hero chosen last time, if it is still one that has been unlocked.
game.hero = unlocked( game.bank ).includes( readHero() ) ? readHero() : 'scout';

/** Sets a line of words, with any numbers in it in the face for numbers. */
function words( element, text ) {
	element.replaceChildren(
		...String( text ).split( /([+-]?\d+s?)/ ).map( ( part ) => {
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
	elements.frame.classList.toggle( 'dm-touch', ! game.keys );
}
wording();

let input = null;
const stage = createStage( elements.game, { ...STAGE, onResize: relayout } );

/** Works out where the floor goes. */
function relayout( sized = stage ) {
	const box = elements.game.getBoundingClientRect();
	const pixel = box.width / sized.width || 2;
	const frame = elements.frame.getBoundingClientRect();
	// The HUD's foot, measured from the top of the canvas; before there is a HUD, about what it will be.
	const hud = elements.hud.hidden ? HUD : Math.max( 0, elements.hud.getBoundingClientRect().bottom - box.top );
	const foot = elements.foot.hidden ? FOOT : Math.max( 0, box.bottom - elements.foot.getBoundingClientRect().top );
	game.layout = createLayout( { width: sized.width, height: sized.height, pixel, hud, foot } );
	game.origin = { left: box.left, top: box.top, frameLeft: box.left - frame.left, frameTop: box.top - frame.top };
	// The line of coaching goes straight under the floor's bottom wall.
	document.documentElement.style.setProperty( '--dm-notice-top', `${ Math.ceil( game.origin.frameTop + game.layout.foot * pixel ) + 2 }px` );
	game.boxes = sized.rect ? { pockets: slots.map( ( slot ) => sized.rect( slot ) ), key: sized.rect( elements.keybox ) } : game.boxes;
}
relayout();

/** The hearts in the HUD: a lost one is hollow, and the one just lost blinks. */
function hearts( left, most, pulse = -1 ) {
	const icons = [];
	for ( let index = 0; index < most; index++ ) {
		const lost = index >= left;
		const icon = document.createElementNS( SVG, 'svg' );
		icon.setAttribute( 'class', `mg-icon${ lost ? ' is-lost' : '' }${ index === pulse ? ' dm-pulse' : '' }` );
		icon.setAttribute( 'aria-hidden', 'true' );
		const use = document.createElementNS( SVG, 'use' );
		use.setAttribute( 'href', `../../design-system/icons.svg#${ lost ? 'heart-empty' : 'heart' }` );
		icon.append( use );
		icons.push( icon );
	}
	elements.lives.replaceChildren( ...icons );
	elements.lives.setAttribute( 'aria-label', `${ left } of ${ most } hearts` );
}

/**
 * The choice of hero, on the title and on the result, and what the next
 * one costs: shown once there is something to show. The radios are only
 * built again when another hero has been unlocked; a choice checks them
 * where they stand, so that a keyboard keeps its place among them.
 */
function showHeroes() {
	const open = unlocked( game.bank );
	for ( const [ box, group ] of [ [ elements.heroes, 'hero' ], [ elements[ 'result-heroes' ], 'hero-next' ] ] ) {
		box.hidden = open.length < 2;
		if ( box.dataset.heroes !== open.join() ) {
			box.dataset.heroes = open.join();
			box.replaceChildren(
				...open.map( ( name ) => {
					const label = document.createElement( 'label' );
					const radio = document.createElement( 'input' );
					Object.assign( radio, { type: 'radio', name: group, value: name } );
					radio.addEventListener( 'change', () => {
						game.hero = name;
						write( KEYS.hero, name );
						sound.tap();
						showHeroes();
					} );
					label.append( radio, HEROES[ name ].name );
					return label;
				} )
			);
		}
		for ( const radio of box.querySelectorAll( 'input' ) ) {
			radio.checked = radio.value === game.hero;
		}
	}
	elements.result.classList.toggle( 'has-heroes', open.length > 1 );
	const next = nextUnlock( game.bank );
	const note = open.length > 1 && game.hero !== 'scout' ? HEROES[ game.hero ].says : next && game.bank > 0 ? `${ game.bank } of ${ HEROES[ next ].gold } gold banked for the ${ HEROES[ next ].name }.` : '';
	words( elements[ 'unlock-note' ], note );
	elements[ 'unlock-note' ].hidden = ! note;
	if ( game.best ) {
		words( elements[ 'best-title' ], `Best ${ game.best }, floor ${ game.depth }` );
		elements[ 'best-title' ].hidden = false;
	}
}
showHeroes();

/** Starts a run. */
function start() {
	game.seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) || 1 : 1 + Math.floor( Math.random() * 1e9 );
	game.assisted = DEBUG && ( query.has( 'seed' ) || game.autoplay );
	const run = createRun( { seed: game.seed, hero: game.hero } );
	Object.assign( game, { run, scene: createScene(), mode: 'playing', beat: 0, news: null, pop: 0, told: {}, shown: {}, moved: false, idle: 0, coached: game.played < LESSONS, counted: false } );
	game.bot = DEBUG ? createBot( BOT, game.seed ) : null;
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.notice.hidden = false;
	elements.foot.hidden = false;
	elements.pop.hidden = true;
	hearts( run.hero.hearts, run.hero.most );
	relayout();
	input.drop();
	document.activeElement?.blur?.();
	run.events.length = 0;
	sound.start();
}

/** A run that has really been played is counted: one abandoned on its first floor is not, and keeps its coaching. */
function count() {
	if ( ! game.counted && game.run && ( game.run.depth > 1 || game.run.over ) && game.run.started ) {
		game.counted = true;
		game.played = Math.min( 999999, game.played + 1 );
		write( KEYS.played, game.played );
	}
}

/** A line of news under the floor for a moment. */
function tell( line, seconds = NEWS_TIME ) {
	game.news = { line, left: seconds };
}

/** Says a thing once a run. */
function once( line, seconds = NEWS_TIME ) {
	if ( ! game.told[ line ] ) {
		game.told[ line ] = true;
		tell( line, seconds );
	}
}

/** The line of coaching for where a first run has got to, by its name in LINES. */
function coach() {
	const { run } = game;
	if ( ! game.coached || game.autoplay || game.mode !== 'playing' ) {
		return '';
	}
	if ( run.depth === 1 ) {
		return run.hero.key ? 'door' : 'move';
	}
	if ( run.depth === 2 && ! game.told.hold ) {
		return 'hold';
	}
	return '';
}

/** Where a first run should go next on its first floor: the key, then the tile in front of the door. */
function aim() {
	const { run } = game;
	if ( ! game.coached || game.autoplay || run.depth !== 1 || run.over ) {
		return null;
	}
	if ( run.hero.key ) {
		return run.floor.exit;
	}
	const key = [ ...run.floor.items ].find( ( [ , item ] ) => item.kind === 'key' )?.[ 0 ];
	return key === undefined ? null : { x: key % 7, y: Math.floor( key / 7 ) };
}

function pop( x, y, text, kind = '' ) {
	const { layout, origin } = game;
	const style = document.documentElement.style;
	// Over the tile it is about, and never off the side of the playfield.
	const left = Math.max( 34, Math.min( layout.width * layout.pixel - 34, ( layout.x( x ) + TILE / 2 ) * layout.pixel ) );
	const top = layout.y( y ) * layout.pixel;
	style.setProperty( '--dm-pop-x', `${ Math.round( origin.frameLeft + left ) }px` );
	style.setProperty( '--dm-pop-y', `${ Math.round( origin.frameTop + top ) }px` );
	// Two things earned on one tile in one turn, gold and a second for a monster felled, are said together.
	const where = `${ x },${ y },${ game.run.ticks }`;
	const said = game.popAt === where && ! elements.pop.hidden ? `${ game.popText } ${ text }` : text;
	Object.assign( game, { popAt: where, popText: said } );
	words( elements.pop, said );
	elements.pop.className = `mg-toast dm-pop${ kind ? ` dm-pop--${ kind }` : '' }`;
	elements.pop.hidden = false;
	game.pop = POP_TIME;
}

const say = ( text ) => ( elements.said.textContent = text );

function readEvents() {
	const { run, scene } = game;
	for ( const event of run.events ) {
		sceneEvent( scene, event, still() );
		switch ( event.type ) {
			case 'strike':
				( event.dead ? sound.fell : sound.strike )();
				break;
			case 'whiff':
				sound.whiff();
				once( 'ghost' );
				break;
			case 'bump':
				sound.bump();
				break;
			case 'wait':
				// A turn spent standing still is shown, so that what bites next has a cause.
				pop( event.x, event.y, '...', 'wait' );
				break;
			case 'idle':
				// Taps and no swipe yet: say again how to move.
				game.idle++;
				if ( game.idle >= 2 ) {
					tell( 'move', 3.2 );
				}
				break;
			case 'locked':
				sound.locked();
				tell( 'locked', 1.8 );
				say( 'The door is locked. Find the key.' );
				break;
			case 'hurt':
				sound.hurt();
				hearts( event.hearts, run.hero.most, event.hearts );
				pop( run.hero.x, run.hero.y, '-1', 'hurt' );
				if ( event.cause === 'spikes' ) {
					once( 'spikes', 3.2 );
				} else if ( game.played < 6 ) {
					once( 'first', 3.2 );
				}
				say( `Hit by ${ event.cause === 'spikes' ? 'spikes' : `a ${ NAMES[ event.cause ] }` }. ${ event.hearts } ${ event.hearts === 1 ? 'heart' : 'hearts' } left.` );
				break;
			case 'pick':
				if ( event.kind === 'gold' ) {
					sound.coin();
					pop( event.x, event.y, `+${ event.worth }` );
				} else if ( event.kind === 'key' ) {
					sound.key();
					pop( event.x, event.y, 'Key!', 'time' );
					game.keyFlash = 0.2;
					elements.keybox.classList.add( 'is-new' );
					say( 'Got the key.' );
				} else if ( event.kind === 'hourglass' ) {
					sound.hourglass();
					pop( event.x, event.y, `+${ event.worth }s`, 'time' );
					say( `${ event.worth } more seconds.` );
				} else if ( event.kind === 'heart' ) {
					sound.heart();
					hearts( event.hearts, run.hero.most );
					pop( event.x, event.y, '+1', 'hurt' );
					say( 'A heart back.' );
				} else {
					sound.item();
					pop( event.x, event.y, event.kind === 'sword' ? 'Sword! Hits x2' : `${ NAMES[ event.kind ][ 0 ].toUpperCase() }${ NAMES[ event.kind ].slice( 1 ) }!`, 'time' );
					say( event.kind === 'sword' ? 'A sword: blows hit twice as hard on this floor.' : `A ${ NAMES[ event.kind ] } in pocket ${ event.slot + 1 }.` );
					if ( event.slot !== undefined ) {
						once( 'slot', 3.2 );
						game.fresh = event.slot;
					}
				}
				break;
			case 'open':
				sound.chest();
				break;
			case 'time':
				// Seconds earned: by a monster felled, or a heart there was no need of.
				pop( event.x, event.y, `+${ event.worth }s`, 'time' );
				if ( event.from === 'heart' ) {
					sound.heart();
				}
				say( `${ event.worth } more ${ event.worth === 1 ? 'second' : 'seconds' }.` );
				break;
			case 'full':
				once( 'full' );
				break;
			case 'push':
			case 'smash':
				sound.crate();
				break;
			case 'crumble':
				sound.crumble();
				break;
			case 'wake':
				sound.mimic();
				once( 'mimic' );
				say( 'A mimic!' );
				break;
			case 'use':
				( { bomb: sound.bomb, scroll: sound.scroll, potion: sound.heart } )[ event.kind ]();
				if ( event.kind === 'potion' ) {
					hearts( event.hearts, run.hero.most );
				}
				say( `Used the ${ NAMES[ event.kind ] }.` );
				break;
			case 'nouse':
				sound.bump();
				break;
			case 'door':
				sound.door();
				if ( event.spare ) {
					tell( 'spare', 2 );
				}
				break;
			case 'descend':
				hearts( run.hero.hearts, run.hero.most );
				pop( run.hero.x, run.hero.y, `+${ event.bonus }s`, 'time' );
				say( `Floor ${ event.depth }. ${ event.bonus } more seconds.` );
				if ( run.floor.monsters.some( ( each ) => each.firm ) ) {
					// The first keeper that bites back.
					once( 'firm', 4 );
				} else if ( run.floor.boss ) {
					once( 'keeper', 3.2 );
				} else if ( game.news && game.news.line !== 'spare' ) {
					game.news = null;
				}
				count();
				break;
			case 'low':
				tell( 'hurry', 1.6 );
				say( 'Ten seconds left.' );
				break;
			case 'tick':
				( event.left <= 3 ? sound.tock : sound.tick )();
				break;
			case 'over':
				game.mode = 'ending';
				game.beat = END_BEAT;
				game.news = null;
				count();
				input.drop();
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
	if ( game.news && ( game.news.left -= step ) <= 0 ) {
		game.news = null;
	}
	if ( game.pop > 0 && ( game.pop -= step ) <= 0 ) {
		elements.pop.hidden = true;
	}
	if ( game.keyFlash > 0 && ( game.keyFlash -= step ) <= 0 ) {
		elements.keybox.classList.remove( 'is-new' );
	}
	if ( game.mode === 'playing' ) {
		if ( game.autoplay ) {
			drive( game.bot, run );
		} else {
			input.poll();
		}
		advance( run );
		if ( run.started ) {
			extras.tick( step, run.time <= CLOCK.low );
		}
		if ( run.hold && run.last?.type === 'move' ) {
			game.told.hold = true;
		}
		readEvents();
		stepScene( scene, step );
	} else if ( game.mode === 'ending' ) {
		stepScene( scene, step );
		game.beat -= step;
		if ( game.beat <= 0 ) {
			showResult();
		}
	}
}

function showHud() {
	const { run, shown } = game;
	const seconds = Math.ceil( run.time );
	if ( shown.seconds !== seconds ) {
		shown.seconds = seconds;
		elements.clock.textContent = seconds;
		elements.clock.setAttribute( 'aria-label', `${ seconds } seconds left` );
	}
	// Until the first step the clock is waiting, and says so.
	const label = run.started ? 'Time' : 'Ready';
	if ( shown.label !== label ) {
		shown.label = label;
		elements[ 'clock-label' ].textContent = label;
	}
	const low = run.time <= CLOCK.low && game.mode === 'playing';
	if ( shown.low !== low ) {
		shown.low = low;
		elements[ 'clock-box' ].classList.toggle( 'is-low', low );
	}
	if ( shown.depth !== run.depth ) {
		shown.depth = run.depth;
		elements.depth.textContent = run.depth;
	}
	if ( shown.gold !== run.gold ) {
		shown.gold = run.gold;
		elements.gold.textContent = run.gold;
	}
	run.slots.forEach( ( item, index ) => {
		if ( shown[ `slot${ index }` ] !== item ) {
			shown[ `slot${ index }` ] = item;
			slots[ index ].setAttribute( 'aria-label', `Pocket ${ index + 1 }: ${ item ? NAMES[ item ] : 'empty' }` );
			slots[ index ].classList.toggle( 'is-full', Boolean( item ) );
			slots[ index ].classList.toggle( 'is-new', Boolean( item ) && game.fresh === index );
		}
	} );
	// A sword in hand is marked beside the hearts for as long as it lasts.
	const armed = run.hero.attack > 1;
	if ( shown.armed !== armed ) {
		shown.armed = armed;
		elements.sword.toggleAttribute( 'hidden', ! armed );
	}
	const key = run.hero.key ? 'The key' : run.hero.spare > 0 ? 'A skeleton key' : 'No key yet';
	if ( shown.key !== key ) {
		shown.key = key;
		elements.keybox.setAttribute( 'aria-label', key );
	}
	// One line under the floor: news first, then coaching.
	const line = game.mode !== 'playing' ? '' : game.news?.line || coach();
	const hint = line ? LINES[ line ]( game.keys ) : '';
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
		game.picture = drawTitle( ctx, { zone, width: stage.width, height: stage.height, palette, time, still: still(), who: game.hero } );
		return;
	}
	const { run } = game;
	drawScene( ctx, { run, layout: game.layout, palette, scene: game.scene, time, still: still(), low: run.time <= CLOCK.low && run.started, pockets: game.boxes.pockets, keyBox: game.boxes.key, aim: aim() } );
	showHud();
}

const loop = createLoop( { update, render, step: STEP } );

function showResult() {
	const { run } = game;
	const score = scoreOf( run.depth, run.gold );
	const before = game.best;
	const beaten = ! game.assisted && score > before;
	const was = unlocked( game.bank );
	if ( ! game.assisted ) {
		if ( beaten ) {
			game.best = score;
			write( KEYS.best, score );
		}
		if ( run.depth > game.depth ) {
			game.depth = run.depth;
			write( KEYS.depth, run.depth );
		}
		if ( run.gold > game.gold ) {
			game.gold = run.gold;
			write( KEYS.gold, run.gold );
		}
		game.bank = Math.min( 999999, game.bank + run.gold );
		write( KEYS.bank, game.bank );
	}
	game.mode = 'result';
	elements.pop.hidden = true;
	const ending = ENDINGS[ run.ended ] || ENDINGS.time;
	elements[ 'result-title' ].textContent = run.ended === 'hearts' && short.matches ? `${ culprit( run.cause ) } got you` : ending;
	const cramped = squat.matches;
	words( elements[ 'result-note' ], run.ended === 'time' ? `The clock ran out on floor ${ run.depth }.` : `${ culprit( run.cause ) } got you on floor ${ run.depth }, with ${ Math.ceil( run.time ) } ${ Math.ceil( run.time ) === 1 ? 'second' : 'seconds' } left.` );
	elements[ 'result-depth' ].textContent = run.depth;
	elements[ 'result-gold' ].textContent = run.gold;
	elements[ 'result-score' ].textContent = score;
	// How close this run was to the best before it: the next run's target.
	elements[ 'result-score-label' ].textContent = beaten && before ? 'New best' : 'Score';
	// A first score is a first best, whether or not it is kept: a run on a fixed seed says so too.
	const gap = beaten && before ? `New best! It was ${ before }.` : ! before ? 'First best!' : score >= before ? `Best ${ before }.` : `Best ${ before }. Only ${ before - score } short.`;
	words( elements[ 'result-gap' ], gap );
	elements[ 'result-gap' ].hidden = false;
	// The one track of unlocks: gold banked, and who it has just let in.
	const now = unlocked( game.bank );
	const fresh = now.find( ( name ) => ! was.includes( name ) );
	const next = nextUnlock( game.bank );
	const track = fresh ? `${ HEROES[ fresh ].name } unlocked! ${ HEROES[ fresh ].says }` : next && ! game.assisted ? `${ game.bank } of ${ HEROES[ next ].gold } gold banked for the ${ HEROES[ next ].name }.` : '';
	words( elements[ 'result-unlock' ], track );
	elements[ 'result-unlock' ].hidden = ! track;
	// A hero unlocked by this run is chosen for the next one: the choice is on the result, where the next run starts.
	if ( fresh ) {
		game.hero = fresh;
		write( KEYS.hero, fresh );
	}
	showHeroes();
	if ( fresh && cramped ) {
		// No room for a line of its own on a screen this short: the news takes the title.
		elements[ 'result-title' ].textContent = `${ HEROES[ fresh ].name } unlocked!`;
	}
	say( '' );
	game.dialogAt = performance.now();
	elements.result.showModal();
	( fresh ? sound.unlock : beaten && before ? sound.best : sound.over )();
}

function pause() {
	if ( game.mode !== 'playing' && game.mode !== 'ending' ) {
		return;
	}
	game.before = game.mode;
	game.mode = 'paused';
	// Whatever finger or key was moving the hero has let go: nothing happens when play goes on.
	input.drop();
	if ( game.run ) {
		game.run.next = null;
	}
	elements.paused.showModal();
}

const live = () => game.mode === 'playing' && ! game.autoplay && ! game.frozen;
input = bindInput( {
	isLive: live,
	run: () => game.run,
	onUse( how ) {
		game.moved = true;
		const keys = how === 'key';
		if ( keys !== game.keys ) {
			game.keys = keys;
			wording();
		}
	},
} );

// A tap on a pocket is read with the swipes, in input.js: a swipe may start on one. This is for a keyboard's Enter
// and a screen reader's tap, which come as a click with no pointer before it.
slots.forEach( ( slot, index ) => slot.addEventListener( 'click', ( event ) => event.detail === 0 && live() && press( game.run, index ) ) );

elements.play.addEventListener( 'click', start );
// With a keyboard the arrows choose a hero and Enter plays as it: on the title at once, on the result once it may go on.
elements.heroes.addEventListener( 'keydown', ( event ) => {
	if ( event.code === 'Enter' && game.mode === 'title' ) {
		event.preventDefault();
		start();
	}
} );
elements[ 'result-heroes' ].addEventListener( 'keydown', ( event ) => {
	if ( event.code === 'Enter' && fresh() ) {
		event.preventDefault();
		elements.result.close();
	}
} );
// The button answers a click, and a finger lifting from it: with another finger on the screen no click comes.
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

// When a finger or a key last went down anywhere, dialogs included; and when one last came up, or a held key repeated.
document.addEventListener( 'pointerdown', () => ( game.downAt = performance.now() ), true );
document.addEventListener( 'keydown', ( event ) => ( event.repeat ? ( game.upAt = performance.now() ) : ( game.downAt = performance.now() ) ), true );
document.addEventListener( 'pointerup', () => ( game.upAt = performance.now() ), true );
document.addEventListener( 'keyup', () => ( game.upAt = performance.now() ), true );

/**
 * Whether the result may go on now: it has been up for its guard, and the
 * press began after it showed. A press that came with no finger or key at
 * all, as a screen reader's can, is let through too.
 */
function fresh() {
	const pressed = game.downAt > game.dialogAt + DIALOG_GUARD * 0.3 || performance.now() - game.upAt > 100;
	return performance.now() - game.dialogAt >= DIALOG_GUARD && pressed;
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
	showHeroes();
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
	if ( event.target.closest( 'button, label, input, fieldset' ) ) {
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
	if ( isMuted() ) {
		sound.hush();
	}
	sound.tap();
} );
elements.music.checked = extras.music.isOn();
elements.music.addEventListener( 'change', () => {
	extras.music.setOn( elements.music.checked );
	sound.tap();
} );

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it: ?seed=7 fixes the run,
 * ?autoplay=1 lets a bot play, ?bot=NAME picks which (see bot.js) and
 * ?still=1 behaves as if reduced motion were asked for. A run the hook
 * has helped, a fixed seed included, does not set a best or bank gold.
 */
const snapshot = () => {
	const { run, layout, origin } = game;
	const base = {
		mode: game.mode,
		seed: game.seed,
		best: game.best,
		bestDepth: game.depth,
		bestGold: game.gold,
		bank: game.bank,
		played: game.played,
		hero: game.hero,
		heroes: unlocked( game.bank ),
		autoplay: game.autoplay,
		assisted: game.assisted,
		coached: Boolean( game.coached ),
		keys: game.keys,
		frozen: game.frozen,
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		clockLabel: elements[ 'clock-label' ].textContent,
		pop: elements.pop.hidden ? '' : elements.pop.textContent,
		result: { title: elements[ 'result-title' ].textContent, note: elements[ 'result-note' ].textContent, gap: elements[ 'result-gap' ].hidden ? '' : elements[ 'result-gap' ].textContent },
		still: still(),
		layout: layout && { width: layout.width, height: layout.height, pixel: layout.pixel, top: layout.top, bottom: layout.bottom, ox: layout.ox, oy: layout.oy, foot: layout.foot, fits: layout.fits },
		origin: structuredClone( origin ),
		swipe: { ...SWIPE },
		move: MOVE,
		show: { ...SHOW },
		swiping: input.swipe.id !== null,
		picture: game.picture,
		pictureRoom: game.pictureRoom,
		boxes: structuredClone( game.boxes ),
		awake: sound.awake(),
		music: extras.music.isOn(),
		muted: isMuted(),
	};
	if ( ! run ) {
		return base;
	}
	// Where the middle of a tile is on the page, in CSS pixels.
	const css = ( spot ) => ( { x: origin.left + ( layout.x( spot.x ) + TILE / 2 ) * layout.pixel, y: origin.top + ( layout.y( spot.y ) + TILE / 2 ) * layout.pixel } );
	const { floor, hero } = run;
	return {
		...base,
		time: run.time,
		started: run.started,
		ticks: run.ticks,
		turn: run.turn,
		depth: run.depth,
		gold: run.gold,
		score: scoreOf( run.depth, run.gold ),
		over: run.over,
		ended: run.ended,
		cause: run.cause,
		hearts: hero.hearts,
		most: hero.most,
		key: hero.key,
		spare: hero.spare,
		attack: hero.attack,
		at: { x: hero.x, y: hero.y },
		heroAt: css( hero ),
		slots: [ ...run.slots ],
		next: run.next,
		held: run.hold,
		cool: run.cool,
		last: structuredClone( run.last ),
		low: run.time <= CLOCK.low,
		floor: {
			tiles: floor.tiles.join( '' ),
			spikesUp: floor.spikesUp,
			exit: structuredClone( floor.exit ),
			start: { ...floor.start },
			boss: floor.boss,
			monsters: floor.monsters.map( ( each ) => ( { ...each } ) ),
			items: [ ...floor.items ].map( ( [ index, item ] ) => ( { x: index % 7, y: Math.floor( index / 7 ), kind: item.kind } ) ),
			blocks: [ ...floor.blocks ].map( ( [ index, block ] ) => ( { x: index % 7, y: Math.floor( index / 7 ), kind: block.kind } ) ),
		},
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
		/** Turns a bot on (by name, or true for the one in the address) or off. */
		autoplay( on ) {
			game.autoplay = Boolean( on );
			if ( helped() ) {
				game.bot = createBot( Object.hasOwn( PROFILES, on ) ? on : BOT, game.seed );
			}
		},
		/** Holds everything still, to be looked at; skip() still moves it on. */
		freeze( on = true ) {
			helped();
			game.frozen = Boolean( on );
		},
		/** Runs the game forward by this many seconds at once, played by the named bot if one is given. */
		skip( seconds, played = '' ) {
			if ( ! helped() ) {
				return;
			}
			const frozen = game.frozen;
			const auto = game.autoplay;
			const bot = game.bot;
			if ( Object.hasOwn( PROFILES, played ) ) {
				// The same bot goes on from one skip to the next, as long as it is the same run and the same bot.
				if ( game.pilot?.name !== played || game.pilotRun !== game.run ) {
					game.pilot = createBot( played, game.seed );
					game.pilotRun = game.run;
				}
				game.bot = game.pilot;
				game.autoplay = true;
			}
			game.frozen = false;
			for ( let left = Number( seconds ) || 0; left > 0 && ( game.mode === 'playing' || game.mode === 'ending' ); left -= STEP ) {
				update( STEP );
			}
			game.frozen = frozen;
			game.autoplay = auto;
			game.bot = bot;
		},
		/** Asks for a turn, as a swipe or a key would. */
		press( action ) {
			if ( helped() ) {
				press( game.run, action );
			}
		},
		hold( way ) {
			if ( helped() ) {
				hold( game.run, way );
			}
		},
		/** Sets the seconds left, the hearts or the gold; or puts a thing in a pocket. */
		set( { time, hearts: left, gold, key } = {} ) {
			if ( ! helped() ) {
				return;
			}
			const { run } = game;
			if ( time !== undefined ) {
				run.time = Math.max( 0.05, Math.min( CLOCK.most, Number( time ) || 0 ) );
				run.started = true;
			}
			if ( left !== undefined ) {
				run.hero.hearts = Math.max( 1, Math.min( run.hero.most, Math.round( Number( left ) || 1 ) ) );
				hearts( run.hero.hearts, run.hero.most );
			}
			if ( gold !== undefined ) {
				run.gold = Math.max( 0, Math.round( Number( gold ) || 0 ) );
			}
			if ( key !== undefined ) {
				run.hero.key = Boolean( key );
			}
		},
		/** Puts a monster on the tile so far across and down from the hero, awake and about to rest. */
		spawn( kind, across = 1, down = 0 ) {
			if ( ! helped() || ! MONSTERS[ kind ] ) {
				return false;
			}
			const { floor, hero } = game.run;
			const [ x, y ] = [ hero.x + across, hero.y + down ];
			if ( x < 0 || y < 0 || x > 6 || y > 8 || floor.tiles[ y * 7 + x ] !== '.' || floor.blocks.has( y * 7 + x ) || floor.monsters.some( ( each ) => each.x === x && each.y === y ) ) {
				return false;
			}
			floor.monsters.push( { id: ++floor.ids, kind, x, y, hp: MONSTERS[ kind ].hp, ready: false, solid: true, awake: true, stun: true } );
			return true;
		},
		/** Costs the hero a heart, as a bite from this would. */
		wound( cause = 'slime' ) {
			if ( helped() && game.mode === 'playing' ) {
				wound( game.run, cause );
			}
		},
		/** Puts a sword in the hero's hand, or takes it away. */
		arm( on = true ) {
			if ( helped() ) {
				game.run.hero.attack = on ? 2 : 1;
			}
		},
		give( item, slot = 0 ) {
			if ( helped() && [ 'bomb', 'scroll', 'potion' ].includes( item ) ) {
				game.run.slots[ slot ? 1 : 0 ] = item;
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
		lines: [ true, false ].flatMap( ( keys ) => Object.values( LINES ).map( ( line ) => line( keys ) ) ),
	} );
}

loop.start();
