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
import { createRun, advance, look, progress, tuneOrder } from './sim.js';
import { createBot, drive, PROFILES } from './bot.js';
import { createLayout, spot, NOTICE } from './layout.js';
import { applyTap, bindInput } from './input.js';
import { createScene, stepScene, sceneEvent, drawScene, drawTitle } from './render.js';
import { sound, extras, TUNE } from './audio.js';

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
	paused: ( keys ) => ( keys ? 'Number keys box a pastry. Backspace takes one back. Enter, or the letter B, rings the bell on a full box. P pauses.' : 'Tap the box to take a pastry back. The bell hands a full box over at once.' ),
};

const elements = Object.fromEntries(
	[ 'game', 'hud', 'score', 'streak', 'lives', 'clock', 'notice', 'hint', 'tip', 'keys', 'said', 'how', 'paused-how', 'pause', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'music', 'result', 'result-title', 'result-note', 'result-score', 'result-longest', 'result-streak', 'result-best', 'result-best-label', 'result-go', 'safe' ].map(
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

/*
 * Real buttons over the shelf, the box and the bell: one for each cell,
 * named for the bake in it. They are what a keyboard focuses and a screen
 * reader reads; a finger is read from where it lands, whether on one or not.
 * The box and the bell keep the same two buttons for the whole shift, so
 * the focus stays on them when the shelf grows.
 */
// What each of those buttons asks for. Not kept on the button: browsers have a `command` of their own there.
const asked = new WeakMap();

function keyButton( ask, name ) {
	const button = document.createElement( 'button' );
	button.type = 'button';
	button.className = 'bb-key';
	const label = document.createElement( 'span' );
	label.className = 'mg-num';
	button.append( label );
	asked.set( button, ask );
	if ( name ) {
		button.setAttribute( 'aria-label', name );
	}
	// Only a click made by a key or a screen reader: one made by a finger or a mouse has already been read from where it landed.
	button.addEventListener( 'click', ( event ) => event.detail === 0 && command( asked.get( button ), 'key' ) );
	return button;
}

const cellKeys = [];
const boxKey = keyButton( { type: 'undo' }, 'The box: take the last pastry back. Backspace.' );
const bellKey = keyButton( { type: 'bell' }, 'The bell: hand a full box over. Enter, or B.' );
elements.keys.append( boxKey, bellKey );

function placeKeys() {
	const { layout, run } = game;
	if ( ! layout || ! run ) {
		return;
	}
	const count = run.shelf.length;
	// The cells come before the box and the bell, in the order of their keys.
	while ( cellKeys.length < count ) {
		const button = keyButton( { type: 'pick', cell: cellKeys.length } );
		cellKeys.push( button );
		elements.keys.insertBefore( button, boxKey );
	}
	while ( cellKeys.length > count ) {
		cellKeys.pop().remove();
	}
	const put = ( button, rect ) => {
		const box = onPage( rect, game.origin.inFrame );
		Object.assign( button.style, { left: `${ box.left }px`, top: `${ box.top }px`, width: `${ box.width }px`, height: `${ box.height }px` } );
	};
	layout.cells( count ).forEach( ( rect, index ) => {
		put( cellKeys[ index ], rect );
		cellKeys[ index ].setAttribute( 'aria-label', `${ PASTRIES[ run.shelf[ index ] ] }, key ${ index + 1 }` );
		cellKeys[ index ].firstChild.textContent = index + 1;
	} );
	put( boxKey, layout.box );
	put( bellKey, layout.bell );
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
			case 'order': {
				// The tune is the bubble as shown, with the crossed one left out.
				const seen = look( run );
				const places = tuneOrder( seen.bubble, seen.marks );
				const hurry = seen.marks.includes( 'hurry' );
				sound.order( places.map( ( place ) => event.items[ place ] ), hurry );
				sceneEvent( scene, { type: 'tune', places, gap: hurry ? TUNE.hurry : TUNE.gap } );
				sayOrder();
				break;
			}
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
				// The bell on a box that is not full: a knock, and a line that says why nothing happened.
				sound.knock();
				tell( 'fillFirst', 1.4 );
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
					tell( event.late ? 'sparedLate' : 'spared', 1.8 );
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
			return game.keys ? 'bellKeys' : 'bell';
		}
	}
	return '';
}

/** The words for this moment: the last customer is said to be the last, whatever else there is to say. */
function wordsNow() {
	const line = lineNow();
	const { run } = game;
	const last = game.mode === 'playing' && run.time >= SHIFT.lastCall && [ 'enter', 'show', 'fill', 'settle' ].includes( run.phase );
	return [ last ? LINES.closing : '', line ? LINES[ line ] : '' ].filter( Boolean ).join( ' ' );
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
	const line = wordsNow();
	if ( shown.line !== line ) {
		shown.line = line;
		words( elements.hint, line );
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
		game.picture = drawTitle( ctx, palette, stage.rect( elements[ 'title-art' ] ), game.hop );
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
	// A shift with every box right says so in its title, which shows on every screen. A wrong box that a
	// first shift forgave took no heart, so it is not counted as wrong: it only keeps the shift from being perfect.
	const perfect = closed && run.log.every( ( each ) => each.right );
	elements[ 'result-title' ].textContent = perfect ? 'Perfect shift' : closed ? 'Closing time' : 'Shift over';
	words( elements[ 'result-note' ], perfect ? `All ${ run.served } boxes right.` : ! closed ? `Out of hearts after ${ run.log.length } customers.` : run.missed ? `${ run.served } boxes right, ${ run.missed } wrong.` : `${ run.served } boxes right.` );
	elements[ 'result-streak' ].textContent = run.bestRow;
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
	// Enter is the bell for a full box, unless the focus is on the box itself, where it takes a pastry back.
	// With the focus on nothing it is the bell whatever is in the box, so that it can say the box is not full.
	full: () => ( game.run.phase === 'settle' ? document.activeElement !== boxKey : ! document.activeElement?.closest?.( '.bb-key' ) ),
} );

// The arrow keys walk the focus along the shelf, so that Space or Enter can box what it rests on.
document.addEventListener( 'keydown', ( event ) => {
	const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 'up', ArrowDown: 'down' }[ event.code ];
	if ( ! step || game.mode !== 'playing' || event.target?.closest?.( 'dialog' ) ) {
		return;
	}
	event.preventDefault();
	const count = game.run.shelf.length;
	const buttons = [ ...cellKeys, boxKey, bellKey ];
	const at = buttons.indexOf( document.activeElement );
	let next = 0;
	if ( at >= 0 && at < count ) {
		// Along the shelf by column and row, as it is laid out; up from the top row to the box.
		const here = spot( at, count );
		const column = here.column + ( step === -1 || step === 1 ? step : 0 );
		const row = here.row + ( step === 'up' ? -1 : step === 'down' ? 1 : 0 );
		const found = cellKeys.findIndex( ( button, cell ) => spot( cell, count ).column === column && spot( cell, count ).row === row );
		next = found >= 0 ? found : row < 0 ? count : at;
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
// A click with no press behind it, as a screen reader or a switch makes, goes on once the guard is up.
// One made by a key that is being held down does not: that key was pressed for the shift, not for this.
document.addEventListener( 'keydown', ( event ) => event.repeat && ( game.heldAt = performance.now() ), true );
elements[ 'result-go' ].addEventListener( 'click', ( event ) => {
	if ( event.detail === 0 && performance.now() - game.dialogAt >= DIALOG_GUARD && performance.now() - ( game.heldAt || 0 ) > 300 ) {
		game.downAt = performance.now();
	}
}, true );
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
		// Where the picture on the title is, and the room kept for it, in art pixels.
		picture: game.picture || null,
		pictureRoom: game.mode === 'title' ? stage.rect( elements[ 'title-art' ] ) : null,
	};
	if ( ! run || ! layout ) {
		return base;
	}
	const seen = look( run );
	const page = ( rect ) => {
		const box = onPage( rect, game.origin.inWindow );
		return { left: box.left, top: box.top, right: box.left + box.width, bottom: box.top + box.height, width: box.width, height: box.height };
	};
	const bubble = seen.bubble ? layout.bubble( seen.bubble.usual ? 2 : seen.bubble.items.length ) : null;
	// The right order stays up behind the result when the hearts have run out.
	const ticket = run.customer.right === false && ( seen.reveal || ( run.phase === 'over' && run.ended === 'hearts' ) ) ? layout.ticket( seen.slots ) : null;
	return {
		...base,
		...seen,
		ended: run.ended,
		served: run.served,
		missed: run.missed,
		mended: run.mended,
		longestNow: run.longest,
		bestRow: run.bestRow,
		wrong: run.missed,
		spared: run.log.filter( ( each ) => each.spared ).length,
		note: elements[ 'result-note' ].textContent,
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
			ticket: ticket && page( ticket ),
			ticketItems: ticket ? ticket.items.map( page ) : [],
			tick: ticket && page( ticket.tick ),
			// The strip along the counter, in the canvas's own pixels, for a check to read what is painted there.
			strip: layout.patience,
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
		lines: [ ...Object.values( LINES ), ...[ 'hurry', 'change', 'reverse', 'no', 'usual', 'hurryReverse', 'hurryNo', 'shuffle' ].map( ( name ) => `${ LINES.closing } ${ LINES[ name ] }` ) ],
	} );
}

loop.start();
