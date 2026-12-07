/**
 * Bit bakery: the shell around the counter. This file owns the screens,
 * the taps and keys, the coaching, what is said aloud and the debug hook.
 * The rules live in sim.js, the morning is planned in plan.js and the
 * drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, SHIFT, PASTRIES, ORDER, LINES, streakTimes } from './rules.js';
import { createRun, advance, look, progress } from './sim.js';
import { createBot, drive, PROFILES } from './bot.js';
import { createLayout, NOTICE } from './layout.js';
import { applyTap, bindInput } from './input.js';
import { createScene, stepScene, sceneEvent, drawScene, drawTitle } from './render.js';
import { sound, extras } from './audio.js';

const BEST_KEY = 'mg-bit-bakery-best';
const LONGEST_KEY = 'mg-bit-bakery-longest';
const PLAYED_KEY = 'mg-bit-bakery-played';
const SVG = 'http://www.w3.org/2000/svg';

// A result only goes on for a fresh tap, begun after it has been up this
// long: not a tap meant for the shelf that landed a moment late.
const DIALOG_GUARD = 600;
// The beat between the last customer and the result, so the end is seen.
const END_BEAT = 0.7;
// Shifts whose first three customers are coached, line by line.
const LESSONS = 2;
// How long a line of news stays up, and a tip over a customer's head.
const NEWS_TIME = 1.6;
const TIP_TIME = 0.9;
const HOW = {
	title: ( keys ) => ( keys ? 'Each customer shows their order for a moment. Press 1 to 6 to box it from memory.' : 'Each customer shows their order for a moment. Tap the pastries to box it from memory.' ),
	paused: ( keys ) => ( keys ? '1 to 8 box a pastry. Backspace takes one back. B rings the bell. P pauses.' : 'Tap the box to take a pastry back. The bell hands a full box over at once.' ),
};

const elements = Object.fromEntries(
	[ 'game', 'hud', 'score', 'streak', 'lives', 'clock', 'notice', 'hint', 'tip', 'keys', 'said', 'how', 'paused-how', 'pause', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'music', 'result', 'result-title', 'result-note', 'result-score', 'result-longest', 'result-best', 'result-best-label', 'result-go', 'safe' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';
const BOT = PROFILES[ query.get( 'bot' ) ] ? query.get( 'bot' ) : 'average';
const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );
const still = () => stillness.matches || ( DEBUG && query.get( 'still' ) === '1' );

let palette = readPalette();
onLook( () => {
	palette = readPalette();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

/**
 * What was stored may be anything: only a whole number from zero to `most`
 * is believed.
 */
const read = ( key, most ) => {
	try {
		const text = localStorage.getItem( key );
		const value = Number( text );
		return text !== null && /^\d{1,6}$/.test( text ) && Number.isInteger( value ) && value >= 0 && value <= most ? value : 0;
	} catch {
		return 0;
	}
};
const write = ( key, value ) => {
	try {
		localStorage.setItem( key, value );
	} catch {}
};
// More tips than any shift could earn, and the longest an order can be.
const MOST_TIPS = 99999;

const game = {
	// title, playing, paused, ending or result.
	mode: 'title',
	before: 'playing',
	run: null,
	scene: createScene(),
	layout: null,
	seed: 0,
	best: read( BEST_KEY, MOST_TIPS ),
	longest: read( LONGEST_KEY, ORDER.most ),
	played: read( PLAYED_KEY, MOST_TIPS ),
	// Set once the debug hook has helped a shift, so it cannot set a best.
	assisted: false,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	bot: null,
	frozen: false,
	// Seconds left of the beat before a result.
	beat: 0,
	news: null,
	// Seconds the tip over the customer's head still shows.
	tipLeft: 0,
	// What the HUD last showed, so the page is only touched when it changes.
	shown: {},
	dialogAt: 0,
	downAt: 0,
	// Which bake is up in the picture on the title, and how many have been.
	hop: -1,
	hops: 0,
	// Whether the player is on a keyboard: guessed from the device, then learned from what they use.
	keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,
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
	words( elements[ 'paused-how' ], HOW.paused( game.keys ) );
	elements.keys.classList.toggle( 'is-keys', game.keys );
}

const stage = createStage( elements.game, { onResize: relayout } );

/** Works out where things go, and puts the page's own pieces over them. */
function relayout( sized = stage ) {
	const box = elements.game.getBoundingClientRect();
	const pixel = box.width / sized.width || 2;
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	// The HUD's foot, measured from the top of the canvas; before there is a HUD, about what it will be.
	const hud = elements.hud.hidden ? 66 : Math.max( 0, elements.hud.getBoundingClientRect().bottom - box.top );
	// The home indicator's strip at the bottom of the screen, which is not for tapping.
	const foot = elements.safe.getBoundingClientRect().height;
	game.layout = createLayout( { width: sized.width, height: sized.height, pixel, hud, notice: NOTICE, foot } );
	// The canvas's corner, from the corner of the playfield and from the corner of the window.
	game.origin = { inFrame: { left: box.left - frame.left, top: box.top - frame.top }, inWindow: { left: box.left, top: box.top } };
	const root = document.documentElement.style;
	root.setProperty( '--bb-hud', `${ Math.round( hud + game.origin.inFrame.top ) }px` );
	root.setProperty( '--bb-tip-x', `${ Math.round( game.origin.inFrame.left + game.layout.centre * pixel ) }px` );
	root.setProperty( '--bb-tip-y', `${ Math.round( game.origin.inFrame.top + ( game.layout.figure.y - 3 ) * pixel ) }px` );
	placeKeys();
}

/** A rectangle of the layout in CSS pixels, from a corner in game.origin. */
function onPage( rect, corner ) {
	const { pixel } = game.layout;
	return { left: corner.left + rect.x * pixel, top: corner.top + rect.y * pixel, width: rect.width * pixel, height: rect.height * pixel };
}

/**
 * Real buttons over the shelf, the box and the bell: one for each cell,
 * named for the bake in it. They are what a keyboard focuses and a screen
 * reader reads; a finger is read from where it lands, whether on one or not.
 */
// What each of those buttons asks for. Not kept on the button: browsers have a `command` of their own there.
const asked = new WeakMap();

function placeKeys() {
	const { layout, run } = game;
	if ( ! layout || ! run ) {
		return;
	}
	const count = run.shelf.length;
	const wanted = count + 2;
	while ( elements.keys.children.length < wanted ) {
		const button = document.createElement( 'button' );
		button.type = 'button';
		button.className = 'bb-key';
		button.append( document.createElement( 'span' ) );
		button.firstChild.className = 'mg-num';
		// Only a click made by a key or a screen reader: one made by a finger or a mouse has already been read from where it landed.
		button.addEventListener( 'click', ( event ) => event.detail === 0 && command( asked.get( button ), 'key' ) );
		elements.keys.append( button );
	}
	while ( elements.keys.children.length > wanted ) {
		elements.keys.lastChild.remove();
	}
	const cells = layout.cells( count );
	[ ...elements.keys.children ].forEach( ( button, index ) => {
		const rect = onPage( index < count ? cells[ index ] : index === count ? layout.box : layout.bell, game.origin.inFrame );
		Object.assign( button.style, { left: `${ rect.left }px`, top: `${ rect.top }px`, width: `${ rect.width }px`, height: `${ rect.height }px` } );
		if ( index < count ) {
			asked.set( button, { type: 'pick', cell: index } );
			button.setAttribute( 'aria-label', `${ PASTRIES[ run.shelf[ index ] ] }, key ${ index + 1 }` );
			button.firstChild.textContent = index + 1;
		} else {
			asked.set( button, { type: index === count ? 'undo' : 'bell' } );
			button.setAttribute( 'aria-label', index === count ? 'The box: take the last pastry back. Backspace.' : 'The bell: hand a full box over. B.' );
			button.firstChild.textContent = '';
			button.firstChild.hidden = true;
		}
	} );
	game.keyed = run.shelf.join();
}

/** The hearts in the HUD: a lost one is hollow, and the one just lost or won blinks. */
function hearts( left, pulse = -1 ) {
	const icons = [];
	for ( let index = 0; index < SHIFT.hearts; index++ ) {
		const lost = index >= left;
		const icon = document.createElementNS( SVG, 'svg' );
		icon.setAttribute( 'class', `mg-icon${ lost ? ' is-lost' : '' }${ index === pulse ? ' bb-pulse' : '' }` );
		icon.setAttribute( 'aria-hidden', 'true' );
		const use = document.createElementNS( SVG, 'use' );
		use.setAttribute( 'href', `../../design-system/icons.svg#${ lost ? 'heart-empty' : 'heart' }` );
		icon.append( use );
		icons.push( icon );
	}
	elements.lives.replaceChildren( ...icons );
	elements.lives.setAttribute( 'aria-label', `${ left } ${ left === 1 ? 'heart' : 'hearts' }` );
}

/** Starts a shift. */
function start() {
	game.seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) || 1 : 1 + Math.floor( Math.random() * 1e9 );
	game.assisted = DEBUG && ( query.has( 'seed' ) || game.autoplay );
	game.played++;
	write( PLAYED_KEY, game.played );
	// A player's first shifts are coached, and their first three customers forgive a wrong box.
	game.coached = game.played <= LESSONS && ! game.autoplay;
	const run = createRun( { seed: game.seed, coached: game.coached } );
	Object.assign( game, { run, scene: createScene(), mode: 'playing', beat: 0, news: null, tipLeft: 0, shown: {} } );
	game.bot = createBot( BOT, game.seed );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.notice.hidden = false;
	elements.keys.hidden = false;
	elements.tip.hidden = true;
	elements.said.textContent = '';
	hearts( run.hearts );
	relayout();
	document.activeElement?.blur?.();
	sound.start();
	readEvents();
}

/** A line of news in the rows under the HUD for a moment. */
function tell( line, seconds = NEWS_TIME ) {
	game.news = { line, left: seconds };
}

const names = ( items ) => items.map( ( id ) => PASTRIES[ id ] ).join( ', ' );

/** What a screen reader is told when the bubble opens, from what the bubble shows. */
function sayOrder() {
	const seen = look( game.run );
	if ( ! seen.bubble ) {
		return;
	}
	if ( seen.bubble.usual ) {
		elements.said.textContent = 'The usual, please.';
		return;
	}
	const parts = [ `Order: ${ names( seen.bubble.items ) }.` ];
	if ( seen.bubble.crossed >= 0 ) {
		parts.push( `Leave out the ${ PASTRIES[ seen.bubble.items[ seen.bubble.crossed ] ] }.` );
	}
	if ( seen.marks.includes( 'reverse' ) ) {
		parts.push( 'Box it backwards.' );
	}
	elements.said.textContent = parts.join( ' ' );
}

function readEvents() {
	const { run, scene } = game;
	for ( const event of run.events ) {
		sceneEvent( scene, event );
		switch ( event.type ) {
			case 'door':
				sound.door();
				break;
			case 'shelf':
				sound.shelf();
				placeKeys();
				break;
			case 'order':
				sound.order( event.items, Boolean( run.customer.twists.hurry ) );
				sayOrder();
				break;
			case 'swap':
				sound.swap( event.to );
				sayOrder();
				break;
			case 'hide':
				elements.said.textContent = 'Box it now.';
				break;
			case 'pick':
				sound.pick( event.pastry );
				break;
			case 'undo':
				sound.undo();
				break;
			case 'bell':
				sound.bell();
				break;
			case 'wait':
				sound.knock();
				tell( 'wait', 1.2 );
				break;
			case 'refused':
				sound.knock();
				break;
			case 'paid':
				sound.paid();
				if ( event.next > event.times ) {
					sound.streak();
				}
				words( elements.tip, `+${ event.tip }` );
				elements.tip.hidden = false;
				game.tipLeft = TIP_TIME;
				if ( event.mended ) {
					hearts( event.hearts, event.hearts - 1 );
					tell( 'mend' );
				}
				elements.said.textContent = `Right. A tip of ${ event.tip }.${ event.mended ? ' A heart back.' : '' }`;
				break;
			case 'wrong':
				sound.wrong();
				if ( event.spared ) {
					tell( 'spared', 1.8 );
				} else {
					hearts( event.hearts, event.hearts );
					if ( event.late ) {
						tell( 'late' );
					}
				}
				elements.said.textContent = `${ event.late ? 'Too slow' : 'Wrong' }. It was: ${ names( run.customer.answer ) }. ${ event.spared ? 'No heart lost this time.' : `${ event.hearts } ${ event.hearts === 1 ? 'heart' : 'hearts' } left.` }`;
				break;
			case 'over':
				game.mode = 'ending';
				game.beat = END_BEAT;
				if ( event.why === 'closed' ) {
					sound.closed();
				}
				break;
		}
	}
	run.events.length = 0;
}

/** The line of coaching or news for this moment, by its name in LINES. */
function lineNow() {
	const { run } = game;
	if ( game.news ) {
		return game.news.line;
	}
	if ( game.mode !== 'playing' || ! [ 'enter', 'show', 'fill', 'settle' ].includes( run.phase ) ) {
		return '';
	}
	const customer = run.customer;
	if ( customer.line ) {
		// Once the first shifts have taught it, the regular's star says the rest.
		return customer.line === 'regular' && ! game.coached ? 'regularBrief' : customer.line;
	}
	if ( game.coached ) {
		const filling = run.phase === 'fill' || run.phase === 'settle';
		if ( run.index === 0 ) {
			return filling ? 'box' : 'look';
		}
		if ( run.index === 1 && filling ) {
			return game.keys ? 'undoKeys' : 'undo';
		}
		if ( run.index === 2 && filling ) {
			return 'fast';
		}
	}
	return run.time >= SHIFT.lastCall ? 'closing' : '';
}

function update( step ) {
	if ( game.mode === 'title' ) {
		// The picture on the title: one bake hops at a time.
		const hop = still() ? -1 : Math.floor( performance.now() / 450 ) % 8;
		if ( hop !== game.hop ) {
			game.hop = hop;
			game.hops++;
		}
		return;
	}
	if ( game.frozen || ! game.run ) {
		return;
	}
	const { run, scene } = game;
	if ( game.mode !== 'playing' && game.mode !== 'ending' ) {
		return;
	}
	if ( game.news ) {
		game.news.left -= step;
		if ( game.news.left <= 0 ) {
			game.news = null;
		}
	}
	if ( game.tipLeft > 0 ) {
		game.tipLeft -= step;
		if ( game.tipLeft <= 0 ) {
			elements.tip.hidden = true;
		}
	}
	if ( game.mode === 'playing' ) {
		if ( game.autoplay ) {
			drive( game.bot, run );
		}
		advance( run );
		extras.tick( step );
		readEvents();
		stepScene( scene, run, step );
	} else {
		stepScene( scene, run, step );
		game.beat -= step;
		if ( game.beat <= 0 ) {
			showResult();
		}
	}
}

function showHud() {
	const { run, shown } = game;
	if ( shown.score !== run.tips ) {
		shown.score = run.tips;
		elements.score.textContent = run.tips;
	}
	// What the next tip is multiplied by, once it is more than one.
	const times = game.mode === 'result' ? 1 : streakTimes( run.streak );
	if ( shown.times !== times ) {
		elements.streak.hidden = times < 2;
		words( elements.streak, `x${ times }` );
		elements.streak.setAttribute( 'aria-label', `Tips times ${ times }` );
		elements.streak.classList.toggle( 'is-new', times > ( shown.times || 1 ) );
		shown.times = times;
	}
	const left = Math.round( ( 1 - progress( run ) ) * 40 ) / 40;
	if ( shown.left !== left ) {
		shown.left = left;
		elements.clock.style.setProperty( '--value', left );
		elements.clock.setAttribute( 'aria-valuenow', Math.round( left * 100 ) );
		elements.clock.classList.toggle( 'mg-meter--low', left < 0.12 );
	}
	const line = lineNow();
	if ( shown.line !== line ) {
		shown.line = line;
		words( elements.hint, line ? LINES[ line ] : '' );
		elements.hint.hidden = ! line;
	}
	if ( game.keyed !== run.shelf.join() ) {
		placeKeys();
	}
}

function render( time ) {
	const { ctx } = stage;
	if ( game.mode === 'title' ) {
		ctx.fillStyle = palette.void;
		ctx.fillRect( 0, 0, stage.width, stage.height );
		// A checkerboard floor, very quiet, behind the words.
		ctx.fillStyle = palette.night;
		for ( let y = 0, row = 0; y < stage.height; y += 12, row++ ) {
			for ( let x = row % 2 ? 12 : 0; x < stage.width; x += 24 ) {
				ctx.fillRect( x, y, 12, 12 );
			}
		}
		drawTitle( ctx, palette, stage.rect( elements[ 'title-art' ] ), game.hop );
		return;
	}
	drawScene( ctx, { run: game.run, layout: game.layout, palette, scene: game.scene, time, still: still(), hidden: game.mode === 'paused' } );
	showHud();
}

const loop = createLoop( { update, render, step: STEP } );

function showResult() {
	const { run } = game;
	const previous = game.best;
	const beaten = ! game.assisted && run.tips > previous;
	if ( beaten ) {
		game.best = run.tips;
		write( BEST_KEY, run.tips );
	}
	if ( ! game.assisted && run.longest > game.longest ) {
		game.longest = run.longest;
		write( LONGEST_KEY, run.longest );
	}
	game.mode = 'result';
	game.news = null;
	elements.tip.hidden = true;
	elements.keys.hidden = true;
	const closed = run.ended === 'closed';
	elements[ 'result-title' ].textContent = closed ? 'Closing time' : 'Shift over';
	words( elements[ 'result-note' ], closed ? `${ run.served } boxes right, ${ run.missed } wrong.` : `Out of hearts after ${ run.served + run.missed } customers.` );
	// A new best is said beside the number it is.
	elements[ 'result-best-label' ].textContent = beaten ? 'New best' : 'Best';
	elements[ 'result-score' ].textContent = run.tips;
	elements[ 'result-longest' ].textContent = run.longest;
	elements[ 'result-best' ].textContent = game.best;
	elements.said.textContent = '';
	game.dialogAt = performance.now();
	elements.result.showModal();
	if ( ! closed ) {
		sound.over();
	} else if ( beaten ) {
		sound.best();
	}
	showBest();
}

function showBest() {
	if ( game.best || game.longest ) {
		words( elements[ 'best-title' ], `Best ${ game.best }, longest order ${ game.longest }` );
		elements[ 'best-title' ].hidden = false;
	}
}

function pause() {
	if ( game.mode !== 'playing' && game.mode !== 'ending' ) {
		return;
	}
	game.before = game.mode;
	game.mode = 'paused';
	elements.paused.showModal();
}

/** Does what a tap or a key asks, and learns from it what the player is using. */
function command( asked, how ) {
	if ( game.mode !== 'playing' || game.autoplay ) {
		return;
	}
	if ( ( how === 'key' ) !== game.keys && ( how === 'key' || how === 'touch' ) ) {
		game.keys = how === 'key';
		wording();
	}
	applyTap( game.run, asked );
	readEvents();
}

bindInput( {
	stage,
	isLive: () => game.mode === 'playing' && ! game.autoplay,
	onCommand: command,
	count: () => game.run.shelf.length,
	layout: () => game.layout,
} );

// The arrow keys walk the focus along the shelf, so that Space or Enter can box what it rests on.
document.addEventListener( 'keydown', ( event ) => {
	const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 'up', ArrowDown: 'down' }[ event.code ];
	if ( ! step || game.mode !== 'playing' || event.target?.closest?.( 'dialog' ) ) {
		return;
	}
	event.preventDefault();
	const count = game.run.shelf.length;
	const columns = count / 2;
	const buttons = [ ...elements.keys.children ];
	const at = buttons.indexOf( document.activeElement );
	let next = 0;
	if ( at >= 0 && at < count ) {
		next = step === 'up' ? ( at >= columns ? at - columns : count ) : step === 'down' ? ( at < columns ? at + columns : at ) : ( at + step + count ) % count;
	} else if ( at >= count ) {
		// From the box or the bell: down to the shelf, or across to the other.
		next = step === 'down' ? 0 : step === 'up' ? at : at === count ? count + 1 : count;
	}
	if ( ! game.keys ) {
		game.keys = true;
		wording();
	}
	buttons[ next ]?.focus();
} );

elements.play.addEventListener( 'click', start );
elements.pause.addEventListener( 'click', () => {
	sound.tap();
	pause();
} );
document.addEventListener( 'keydown', ( event ) => {
	if ( ( event.code === 'Escape' || event.code === 'KeyP' ) && ! event.repeat && ! document.querySelector( 'dialog[open]' ) ) {
		event.preventDefault();
		pause();
	}
} );
elements.paused.addEventListener( 'close', () => {
	if ( game.mode !== 'paused' ) {
		return;
	}
	game.mode = game.before;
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

/** Whether the result may go on now: it has been up for its guard, and the press began after it showed. */
function fresh() {
	return performance.now() - game.dialogAt >= DIALOG_GUARD && game.downAt > game.dialogAt + 150;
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

wording();
showBest();
relayout();

/*
 * A hook for testing. Reading is always allowed, and gives only what
 * look() gives: what a person at the counter can see. Anything that changes
 * play needs ?debug=1 in the address. With it: ?seed=7 fixes the morning,
 * ?autoplay=1 lets a bot play, ?bot=NAME picks which (never, sloppy,
 * average, sharp, perfect, slow, literal, goldfish) and ?still=1 behaves as
 * if reduced motion were asked for. A shift the hook has helped, a fixed
 * seed included, does not set a best.
 */
const snapshot = () => {
	const { run, layout } = game;
	const base = {
		mode: game.mode,
		seed: game.seed,
		best: game.best,
		longest: game.longest,
		played: game.played,
		coached: Boolean( game.coached ),
		autoplay: game.autoplay,
		assisted: game.assisted,
		keys: game.keys,
		hops: game.hops,
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		audio: sound.awake(),
	};
	if ( ! run || ! layout ) {
		return base;
	}
	const seen = look( run );
	const page = ( rect ) => {
		const box = onPage( rect, game.origin.inWindow );
		return { left: box.left, top: box.top, right: box.left + box.width, bottom: box.top + box.height, width: box.width, height: box.height };
	};
	const open = seen.bubble || seen.reveal;
	const bubble = open ? layout.bubble( seen.bubble ? ( seen.bubble.usual ? 2 : seen.bubble.items.length ) : seen.reveal.length + 1 ) : null;
	return {
		...base,
		...seen,
		ended: run.ended,
		served: run.served,
		missed: run.missed,
		mended: run.mended,
		longestNow: run.longest,
		times: streakTimes( run.streak ),
		line: run.customer.line,
		// Where things are on the page, in CSS pixels from the corner of the window.
		rects: {
			cells: layout.cells( run.shelf.length ).map( page ),
			box: page( layout.box ),
			bell: page( layout.bell ),
			figure: page( layout.figure ),
			shop: page( layout.shop ),
			slots: layout.slots( seen.slots ).map( page ),
			bubble: bubble && page( { ...bubble, height: bubble.height + bubble.tail } ),
		},
		pixel: layout.pixel,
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
				game.bot = createBot( PROFILES[ on ] ? on : BOT, game.seed );
			}
		},
		/** Holds everything still, to be looked at; skip() still moves it on. */
		freeze( on = true ) {
			helped();
			game.frozen = Boolean( on );
		},
		/** Runs the shift forward by this many seconds at once, a bot at the counter if one is named. */
		skip( seconds, name = '' ) {
			if ( ! helped() ) {
				return;
			}
			const frozen = game.frozen;
			const autoplay = game.autoplay;
			const bot = game.bot;
			game.frozen = false;
			if ( PROFILES[ name ] ) {
				if ( game.helperFor !== game.run || game.helperName !== name ) {
					game.helperFor = game.run;
					game.helperName = name;
					game.helper = createBot( name, game.seed );
				}
				game.autoplay = true;
				game.bot = game.helper;
			}
			for ( let left = Number( seconds ) || 0; left > 0 && ( game.mode === 'playing' || game.mode === 'ending' ); left -= STEP ) {
				update( STEP );
			}
			Object.assign( game, { frozen, autoplay, bot } );
		},
		/** Runs on, a bot at the counter, until the phase is this one. */
		until( phase, name = 'perfect' ) {
			for ( let guard = 0; guard < 60 * 240 && game.mode === 'playing' && game.run.phase !== phase; guard++ ) {
				window.__game.skip( STEP, name );
			}
		},
		/** Runs on, a bot at the counter, until a customer with this mark (or 'shelf' for a changed shelf) is in this phase. */
		seek( mark, phase = 'show', name = 'perfect' ) {
			const found = () => game.run.phase === phase && ( mark === 'shelf' ? Boolean( game.run.plan.customers[ game.run.index ].shelf ) : look( game.run ).marks.includes( mark ) );
			for ( let guard = 0; guard < 60 * 240 && game.mode === 'playing' && ! found(); guard++ ) {
				window.__game.skip( STEP, name );
			}
			return found();
		},
		/** Sets the hearts left, or the shift's clock in seconds. */
		hearts( left ) {
			if ( helped() ) {
				game.run.hearts = Math.max( 1, Math.min( SHIFT.hearts, Math.round( Number( left ) || 1 ) ) );
				hearts( game.run.hearts );
			}
		},
		clock( seconds ) {
			if ( helped() ) {
				game.run.time = Math.max( 0, Number( seconds ) || 0 );
			}
		},
		/** Closes a result without going on, so a test can look and then start over. */
		dismiss() {
			if ( elements.result.open ) {
				game.jump = true;
				elements.result.close();
			}
		},
		start,
		// Every line that can show, for a check to measure.
		lines: Object.values( LINES ),
	} );
}

loop.start();
