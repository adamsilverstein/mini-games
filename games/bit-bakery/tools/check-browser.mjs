/**
 * Plays Bit bakery in a real browser, at the sizes of real phones, with
 * real taps and keys, and fails if something is clipped, covered, an error
 * is logged or a tap does not do what it should.
 *
 * The other checks run headless in Node. This one cannot: what it checks is
 * where the browser puts boxes and what a finger on the glass does. It needs
 * the game served over HTTP, Chrome installed, and the playwright-core
 * package, which the repository does not depend on, so say where it is:
 *
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core \
 *   node --experimental-default-type=module games/bit-bakery/tools/check-browser.mjs --url=http://127.0.0.1:8750/games/bit-bakery/
 *
 * On each upright phone screen in SCREENS:
 *
 *   1. The title fits: the Play button is on screen and at least 48 CSS
 *      pixels tall, and the picture has room.
 *   2. The HUD is inside the screen, its pause button 48 by 48, and its
 *      words at least 4.5 to 1 against the ground they sit on.
 *   3. Every cell of the shelf, the box and the bell is at least 48 CSS
 *      pixels each way, on the screen, and overlaps nothing else that is
 *      tapped, with six bakes and with eight. A real button sits exactly
 *      over each, named for what it is.
 *   4. Every line of coaching fits in the rows kept for it, at 15 px or
 *      more, and those rows end above the shop.
 *   5. No text on the playing screen or in a dialog is under 15 px, and
 *      every number is set in Jersey 10.
 *   6. Through a whole shift, sampled twice a second, the line of
 *      coaching and the tip never overlap the bubble, the shelf, the box
 *      or the bell, and the bubble stays on the playfield, above the box.
 *   7. A finger does what it should: a tap on a pastry while the bubble is
 *      open boxes nothing and leaves the bubble open; then each tap boxes
 *      the bake under it; a tap on the box takes the last one back; the
 *      bell does nothing until the box is full, and then hands it over.
 *      Escape pauses, and Enter goes on.
 *   8. Out of hearts, the result sits below the box, so the customer, the
 *      order and the box stay in view; a tap in its first moments does
 *      not start a shift, and one tap after that does, inside a second.
 *      At closing time it sits in the same place.
 *
 * And once each:
 *
 *   8b. Once: on a first shift a wrong box for the first customer costs no
 *      heart, the third customer is taught the bell, and the regular's
 *      line is whole; on a fifth it is just "A regular.". The last
 *      customer is said to be the last even when they have a twist.
 *   9. On a desktop with a keyboard and no touch: the words say keys, the
 *      cells show their numbers, 1 to 6 box pastries, Backspace takes one
 *      back, B rings the bell, the arrows move a focus ring that can be
 *      seen and Space boxes what it rests on. The secondary mouse button
 *      is not a tap, and the main one is.
 *  10. On a phone lying down, 844 by 390: the title says to turn it
 *      upright, every target is still 48 CSS pixels, nothing in the HUD
 *      runs under the pause button, and the pause dialog fits with its
 *      switches at 48 pixels.
 *  11. With reduced motion the picture on the title holds still; without,
 *      it moves.
 *  12. A stored best or longest order that is not a whole number in range
 *      is read as 0.
 *  13. Sound: nothing is played, and no audio context is made, before the
 *      first tap; the music is off until it is asked for; turning sound
 *      off is remembered after a reload.
 *  14. Nothing is logged as an error or a warning, on any screen.
 *  15. With --full, a robot that only reads the bubble and taps the glass
 *      works one whole shift in real time, about three minutes: it must
 *      see closing time with every heart, and the best tips and the
 *      longest order must be there after a reload.
 */

import { createRequire } from 'node:module';

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const BASE = args.url || 'http://127.0.0.1:8750/games/bit-bakery/';
const SCREENS = [
	[ 390, 844, 3 ],
	[ 320, 568, 2 ],
	[ 360, 640, 3 ],
	[ 430, 932, 3 ],
	[ 320, 480, 2 ],
];
const BEST_KEY = 'mg-bit-bakery-best';
const LONGEST_KEY = 'mg-bit-bakery-longest';

let chromium;
try {
	( { chromium } = createRequire( import.meta.url )( process.env.PLAYWRIGHT_CORE || 'playwright-core' ) );
} catch {
	console.error( 'playwright-core was not found. Set PLAYWRIGHT_CORE to its folder.' );
	process.exit( 2 );
}

let failures = 0;
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	failures += ok ? 0 : 1;
};

const browser = await chromium.launch( { channel: 'chrome', args: [ '--mute-audio' ] } );
const problems = [];

async function open( [ width, height, ratio ], { search = '?debug=1&seed=7', setup, touch = true, still = false } = {} ) {
	const context = await browser.newContext( { viewport: { width, height }, deviceScaleFactor: ratio, hasTouch: touch, isMobile: touch, reducedMotion: still ? 'reduce' : 'no-preference' } );
	if ( setup ) {
		await context.addInitScript( setup );
	}
	const page = await context.newPage();
	page.on( 'console', ( message ) => [ 'error', 'warning' ].includes( message.type() ) && problems.push( `${ width } by ${ height }: ${ message.text() }` ) );
	page.on( 'pageerror', ( error ) => problems.push( `${ width } by ${ height }: ${ error.message }` ) );
	await page.goto( BASE + search );
	await page.waitForFunction( () => window.__game );
	await page.waitForTimeout( 400 );
	return page;
}

const state = ( page ) => page.evaluate( () => window.__game.state );
const box = ( page, selector ) => page.evaluate( ( query ) => {
	const rect = document.querySelector( query ).getBoundingClientRect();
	return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
}, selector );
const meet = ( a, b ) => a && b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
const middle = ( rect ) => [ rect.left + rect.width / 2, rect.top + rect.height / 2 ];
const round = ( value ) => Math.round( value );

/** Starts a shift and holds it still, so that a check can step it. */
async function play( page, { freeze = true, touch = true } = {} ) {
	if ( touch ) {
		await page.tap( '#play' );
	} else {
		await page.keyboard.press( 'Enter' );
	}
	await page.waitForTimeout( 300 );
	if ( freeze ) {
		await page.evaluate( () => window.__game.freeze( true ) );
	}
}

/** The targets as the page has them, and whether a real button sits on each. */
async function targets( page, width, height ) {
	const now = await state( page );
	const list = [ ...now.rects.cells, now.rects.box, now.rects.bell ];
	const keys = await page.evaluate( () => [ ...document.querySelectorAll( '.bb-key' ) ].map( ( button ) => {
		const rect = button.getBoundingClientRect();
		return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, name: button.getAttribute( 'aria-label' ) || '' };
	} ) );
	let overlaps = 0;
	list.forEach( ( one, index ) => list.slice( index + 1 ).forEach( ( two ) => ( overlaps += meet( one, two ) ? 1 : 0 ) ) );
	return {
		count: now.rects.cells.length,
		smallest: Math.min( ...list.map( ( rect ) => Math.min( rect.width, rect.height ) ) ),
		outside: list.filter( ( rect ) => rect.left < -0.5 || rect.top < -0.5 || rect.right > width + 0.5 || rect.bottom > height + 0.5 ).length,
		overlaps,
		// How far the worst button is from the target it stands for, and how many have no name.
		adrift: keys.length === list.length ? Math.max( ...keys.map( ( key, index ) => Math.max( Math.abs( key.left - list[ index ].left ), Math.abs( key.top - list[ index ].top ), Math.abs( key.width - list[ index ].width ), Math.abs( key.height - list[ index ].height ) ) ) ) : Infinity,
		unnamed: keys.filter( ( key ) => key.name.length < 3 ).length,
		names: keys.map( ( key ) => key.name.split( ',' )[ 0 ].split( ':' )[ 0 ] ),
	};
}

console.log( 'Bit bakery browser check' );

for ( const screen of SCREENS ) {
	const [ width, height ] = screen;
	console.log( `\n${ width } by ${ height }` );
	const page = await open( screen );

	// 1. The title.
	const button = await box( page, '#play' );
	const art = await box( page, '#title-art' );
	const how = await page.evaluate( () => document.getElementById( 'how' ).textContent );
	bar( button.bottom <= height && button.top >= 0 && button.height >= 48, 'Play button', `${ round( button.height ) } px tall, bottom at ${ round( button.bottom ) }`, `at least 48 px, inside ${ height }` );
	bar( art.height >= 60 || height < 500, 'room for the picture on the title', `${ round( art.height ) } px`, 'at least 60 px on a screen 500 px tall or more' );
	const drawn = await state( page );
	const inRoom = drawn.picture && drawn.picture.x >= drawn.pictureRoom.x && drawn.picture.y >= drawn.pictureRoom.y && drawn.picture.x + drawn.picture.width <= drawn.pictureRoom.x + drawn.pictureRoom.width && drawn.picture.y + drawn.picture.height <= drawn.pictureRoom.y + drawn.pictureRoom.height;
	bar( inRoom && art.bottom <= button.top + 0.5, 'the picture on the title', drawn.picture ? `${ drawn.picture.height } art px tall in a room of ${ drawn.pictureRoom.height }, which ends ${ round( button.top - art.bottom ) } px above the Play button` : 'not drawn', 'drawn, inside its room, clear of the Play button' );
	bar( /Tap/.test( how ), 'the title says how, for a finger', `"...${ how.slice( -40 ) }"`, 'says Tap' );

	// 2. The HUD.
	await play( page );
	let now = await state( page );
	const hud = await box( page, '#hud' );
	const pause = await box( page, '#pause' );
	bar( now.mode === 'playing' && hud.left >= 0 && pause.right <= width + 0.5 && pause.height >= 48 && pause.width >= 48 && pause.top >= 0, 'HUD and its pause button', `right edge ${ round( pause.right ) }, ${ round( pause.width ) } by ${ round( pause.height ) }`, `inside ${ width }, at least 48 by 48` );
	const contrast = await page.evaluate( () => {
		const light = ( colour ) => {
			const [ red, green, blue ] = colour.match( /[\d.]+/g ).slice( 0, 3 ).map( ( value ) => {
				const share = value / 255;
				return share <= 0.03928 ? share / 12.92 : ( ( share + 0.055 ) / 1.055 ) ** 2.4;
			} );
			return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
		};
		// The HUD and the coaching sit on the top of the canvas, which is painted in the page's ground.
		const ground = getComputedStyle( document.body ).backgroundColor;
		return [ '.mg-stat__label', '#score', '#hint' ].map( ( query ) => {
			const [ high, low ] = [ light( getComputedStyle( document.querySelector( query ) ).color ), light( ground ) ].sort( ( a, b ) => b - a );
			return ( high + 0.05 ) / ( low + 0.05 );
		} );
	} );
	bar( Math.min( ...contrast ) >= 4.5, 'HUD and coaching words against the ground under them', `${ Math.min( ...contrast ).toFixed( 1 ) } to 1`, 'at least 4.5 to 1' );

	// 3. The targets, with six bakes and, once the shelf has grown, with eight.
	const six = await targets( page, width, height );
	await page.evaluate( () => window.__game.seek( 'shelf', 'fill' ) );
	await page.waitForTimeout( 80 );
	const eight = await targets( page, width, height );
	for ( const each of [ six, eight ] ) {
		bar( each.smallest >= 48 && each.outside === 0 && each.overlaps === 0, `targets with ${ each.count } bakes`, `smallest ${ each.smallest.toFixed( 1 ) } px, ${ each.outside } off the screen, ${ each.overlaps } overlapping`, 'at least 48 px, 0, 0' );
		bar( each.adrift <= 1 && each.unnamed === 0, `a real button over each, with ${ each.count } bakes`, `worst ${ each.adrift.toFixed( 1 ) } px from its target, ${ each.unnamed } unnamed (${ each.names.slice( 0, 3 ).join( ', ' ) }...)`, 'within 1 px, all named' );
	}
	bar( six.count === 6 && eight.count === 8, 'bakes on the shelf at the start, and once it has grown', `${ six.count } and ${ eight.count }`, '6 and 8' );

	// 4. Every line of coaching.
	const lines = await page.evaluate( () => {
		const hint = document.getElementById( 'hint' );
		const row = document.getElementById( 'notice' ).getBoundingClientRect();
		const was = [ hint.innerHTML, hint.hidden ];
		hint.hidden = false;
		const out = { lines: 0, spill: 0, widest: 0, tallest: 0, size: parseFloat( getComputedStyle( hint ).fontSize ), row: row.height, bottom: row.bottom, worst: '' };
		for ( const line of window.__game.lines ) {
			hint.textContent = line;
			const words = hint.getBoundingClientRect();
			out.lines++;
			out.widest = Math.max( out.widest, words.width );
			if ( words.height > out.tallest ) {
				out.tallest = words.height;
				out.worst = line;
			}
			out.spill += words.left < row.left - 0.5 || words.right > row.right + 0.5 || words.top < row.top - 0.5 || words.bottom > row.bottom + 0.5 ? 1 : 0;
		}
		[ hint.innerHTML, hint.hidden ] = was;
		return out;
	} );
	now = await state( page );
	bar( lines.lines > 10 && lines.spill === 0, 'lines of coaching that spill out of their rows', `${ lines.spill } of ${ lines.lines }; the tallest is ${ round( lines.tallest ) } px in rows of ${ round( lines.row ) } ("${ lines.worst }")`, '0' );
	bar( lines.size >= 15, 'size of a line of coaching', `${ lines.size.toFixed( 1 ) } px`, 'at least 15 px, the design system\'s smallest' );
	bar( lines.bottom <= now.rects.shop.top + 0.5, 'the rows of coaching end', `at ${ round( lines.bottom ) } px, the shop starts at ${ round( now.rects.shop.top ) }`, 'above the shop' );

	// 5. Sizes of text, and the face numbers are set in.
	const type = await page.evaluate( () => {
		const sizes = [];
		const visible = ( element ) => element.getClientRects().length && getComputedStyle( element ).visibility !== 'hidden';
		// Opened by their attribute, so that nothing hears them open or close.
		for ( const dialog of document.querySelectorAll( 'dialog' ) ) {
			dialog.setAttribute( 'open', '' );
		}
		for ( const element of document.querySelectorAll( '.mg-hud *, #hint, #tip, dialog *, .bb-key span' ) ) {
			const own = [ ...element.childNodes ].some( ( node ) => node.nodeType === 3 && node.textContent.trim() );
			if ( own && visible( element ) ) {
				sizes.push( [ parseFloat( getComputedStyle( element ).fontSize ), element.id || element.className || element.tagName ] );
			}
		}
		for ( const dialog of document.querySelectorAll( 'dialog' ) ) {
			dialog.removeAttribute( 'open' );
		}
		const faces = [ '#score', '#streak', '#tip', '#result-score', '#result-longest', '#result-streak', '#result-best', '.bb-key span' ].map( ( query ) => [ query, getComputedStyle( document.querySelector( query ) ).fontFamily.split( ',' )[ 0 ] ] );
		const joined = [ '#hint', '#how', '#paused-how', '#result-note', '.mg-stat__label', '#play' ].filter( ( query ) => getComputedStyle( document.querySelector( query ) ).fontVariantLigatures !== 'none' );
		return { smallest: sizes.sort( ( a, b ) => a[ 0 ] - b[ 0 ] )[ 0 ], count: sizes.length, plain: faces.filter( ( [ , face ] ) => ! /Jersey/.test( face ) ).map( ( [ query ] ) => query ), joined };
	} );
	bar( type.joined.length === 0, 'words that may still join letters into ligatures', type.joined.join( ', ' ) || 'none', 'none' );
	bar( type.count > 8 && type.smallest[ 0 ] >= 15, 'smallest text on the playing screen and in the dialogs', `${ type.smallest[ 0 ].toFixed( 1 ) } px (${ type.smallest[ 1 ] }), of ${ type.count } pieces`, 'at least 15 px' );
	bar( type.plain.length === 0, 'numbers not set in Jersey 10', type.plain.join( ', ' ) || 'none', 'none' );
	await page.context().close();

	// 6. A whole shift: nothing is ever written over the bubble, the shelf, the box or the bell.
	const watch = await open( screen );
	await play( watch );
	const canvas = await box( watch, '#game' );
	let frames = 0;
	let covered = 0;
	let astray = 0;
	let said = 0;
	let tipped = 0;
	let bubbles = 0;
	let reveals = 0;
	let tickets = 0;
	let crooked = 0;
	let smothered = 0;
	for ( let step = 0; step < 420; step++ ) {
		now = await watch.evaluate( () => {
			window.__game.skip( 0.5, 'average' );
			return window.__game.state;
		} );
		if ( now.mode !== 'playing' ) {
			break;
		}
		await watch.waitForTimeout( 34 );
		const words = await watch.evaluate( () => {
			const shown = ( element ) => {
				if ( element.hidden || ! element.getClientRects().length ) {
					return null;
				}
				const range = document.createRange();
				range.selectNodeContents( element );
				const rect = element.id === 'hint' ? range.getBoundingClientRect() : element.getBoundingClientRect();
				return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
			};
			return { hint: shown( document.getElementById( 'hint' ) ), tip: shown( document.getElementById( 'tip' ) ) };
		} );
		frames++;
		said += words.hint ? 1 : 0;
		tipped += words.tip ? 1 : 0;
		bubbles += now.bubble ? 1 : 0;
		reveals += now.reveal ? 1 : 0;
		const things = [ ...now.rects.cells, now.rects.box, now.rects.bell, now.rects.bubble, now.rects.ticket ].filter( Boolean );
		const ticket = now.rects.ticket;
		if ( ticket ) {
			tickets++;
			crooked += ticket.left < canvas.left - 0.5 || ticket.right > canvas.right + 0.5 || now.rects.ticketItems.some( ( item, place ) => Math.abs( item.left - now.rects.slots[ place ].left ) > 0.5 || item.bottom > now.rects.slots[ place ].top + 0.5 ) || [ ...now.rects.cells, now.rects.bell ].some( ( rect ) => meet( rect, ticket ) ) ? 1 : 0;
			smothered += meet( ticket, now.rects.figure ) || meet( now.rects.tick, now.rects.figure ) || ticket.top < now.rects.figure.bottom - 0.5 ? 1 : 0;
		}
		covered += things.filter( ( rect ) => meet( rect, words.hint ) || meet( rect, words.tip ) ).length;
		const bubble = now.rects.bubble;
		if ( bubble ) {
			astray += bubble.left < canvas.left - 0.5 || bubble.right > canvas.right + 0.5 || bubble.top < now.rects.shop.top - 0.5 || bubble.bottom > now.rects.box.top + 0.5 || meet( bubble, now.rects.figure ) ? 1 : 0;
		}
	}
	bar( frames > 200 && said > 20 && tipped > 5 && covered === 0, 'frames where coaching or a tip lay over the bubble, the shelf, the box or the bell', `${ covered } in ${ frames } frames, ${ said } with coaching up and ${ tipped } with a tip`, '0' );
	bar( bubbles > 30 && astray === 0, 'bubbles that left the shop, reached the box or covered the customer', `${ astray } of ${ bubbles }`, '0' );
	bar( reveals > 0 && tickets === reveals && crooked === 0, 'right orders after a wrong box that were not directly above the slots, pastry over slot', `${ crooked } of ${ tickets }`, '0' );
	bar( tickets > 0 && smothered === 0, 'right orders that covered any of the customer', `${ smothered } of ${ tickets }`, '0' );
	await watch.context().close();

	// 7. A finger.
	const hand = await open( screen );
	await play( hand );
	await hand.evaluate( () => window.__game.until( 'show' ) );
	await hand.evaluate( () => window.__game.skip( 0.5 ) );
	now = await state( hand );
	const order = now.bubble.items;
	// The strip along the counter: what is painted on it, read from the canvas. A run is a stretch of lit pixels.
	const strip = () => hand.evaluate( () => {
		const rect = window.__game.state.rects.strip;
		// Read from a copy, so that the game's own canvas is not turned into one that is slow to draw on.
		const copy = new OffscreenCanvas( rect.width, 1 );
		const pen = copy.getContext( '2d', { willReadFrequently: true } );
		pen.drawImage( document.getElementById( 'game' ), rect.x, rect.y + 1, rect.width, 1, 0, 0, rect.width, 1 );
		const row = pen.getImageData( 0, 0, rect.width, 1 ).data;
		// Unlit is the palette's ink.
		const ink = getComputedStyle( document.documentElement ).getPropertyValue( '--ink' ).trim();
		const dark = [ 1, 3, 5 ].map( ( at ) => parseInt( ink.slice( at, at + 2 ), 16 ) ).join();
		let runs = 0;
		let lit = 0;
		let colour = '';
		for ( let x = 0; x < rect.width; x++ ) {
			const here = `${ row[ x * 4 ] },${ row[ x * 4 + 1 ] },${ row[ x * 4 + 2 ] }`;
			const on = here !== dark;
			lit += on ? 1 : 0;
			runs += on && ( x === 0 || `${ row[ x * 4 - 4 ] },${ row[ x * 4 - 3 ] },${ row[ x * 4 - 2 ] }` === dark ) ? 1 : 0;
			colour = on && ! colour ? here : colour;
		}
		return { runs, lit, colour, width: rect.width };
	} );
	await hand.waitForTimeout( 60 );
	const looking = await strip();
	await hand.evaluate( () => window.__game.skip( 1 ) );
	await hand.waitForTimeout( 60 );
	const later = await strip();
	const cellOf = ( id, from ) => from.rects.cells[ from.shelf.indexOf( id ) ];
	await hand.touchscreen.tap( ...middle( cellOf( order[ 0 ], now ) ) );
	const early = await state( hand );
	bar( early.phase === 'show' && early.box.length === 0 && early.bubble && early.bubble.items.join() === order.join(), 'a tap on a pastry while the bubble is open', `${ early.phase }, ${ early.box.length } in the box, bubble ${ early.bubble ? 'still open' : 'closed' }`, 'nothing boxed, the bubble still open' );
	await hand.evaluate( () => window.__game.until( 'fill' ) );
	now = await state( hand );
	// A wrong one first, taken back; the bell on a box that is not full; then the order.
	const wrong = now.shelf.find( ( id ) => id !== order[ 0 ] );
	await hand.touchscreen.tap( ...middle( cellOf( wrong, now ) ) );
	const slipped = ( await state( hand ) ).box;
	await hand.touchscreen.tap( ...middle( now.rects.box ) );
	const undone = ( await state( hand ) ).box;
	await hand.touchscreen.tap( ...middle( cellOf( order[ 0 ], now ) ) );
	await hand.touchscreen.tap( ...middle( now.rects.bell ) );
	const rung = await state( hand );
	await hand.waitForTimeout( 60 );
	const filling = await strip();
	const refused = await hand.evaluate( () => document.getElementById( 'hint' ).textContent );
	bar( looking.runs >= 8 && later.lit < looking.lit && later.lit > 0, 'the strip while the bubble is open', `${ looking.lit } of ${ looking.width } px lit in ${ looking.runs } dashes, ${ later.lit } a second later`, 'dashes that run down' );
	bar( filling.runs >= 1 && filling.runs <= 4 && filling.colour !== looking.colour, 'the strip once the bubble has closed', `${ filling.runs } solid runs in rgb(${ filling.colour }), against dashes in rgb(${ looking.colour })`, 'solid, and another colour' );
	bar( /Fill the box first/.test( refused ), 'what the bell says on a box that is not full', `"${ refused }"`, 'Fill the box first.' );
	bar( slipped.join() === String( wrong ) && undone.length === 0, 'a tap on a pastry, then on the box', `box ${ JSON.stringify( slipped ) }, then ${ JSON.stringify( undone ) }`, `[${ wrong }], then []` );
	bar( rung.phase === 'fill' && rung.box.join() === String( order[ 0 ] ) && rung.hearts === 3, 'the bell on a box that is not full', `${ rung.phase }, box ${ JSON.stringify( rung.box ) }, ${ rung.hearts } hearts`, 'still filling, nothing lost' );
	for ( const id of order.slice( 1 ) ) {
		await hand.touchscreen.tap( ...middle( cellOf( id, now ) ) );
	}
	const full = await state( hand );
	await hand.touchscreen.tap( ...middle( now.rects.bell ) );
	const paid = await state( hand );
	bar( full.phase === 'settle' && full.box.join() === order.join() && paid.phase === 'happy' && paid.tips > 0, 'the rest of the order, then the bell', `box ${ JSON.stringify( full.box ) } for ${ JSON.stringify( order ) }, ${ full.phase } then ${ paid.phase }, tips ${ paid.tips }`, 'the order boxed, handed over on the bell, a tip' );

	await hand.evaluate( () => window.__game.freeze( false ) );
	await hand.keyboard.press( 'Escape' );
	await hand.waitForTimeout( 400 );
	const paused = await hand.evaluate( () => [ window.__game.state.mode, document.getElementById( 'paused' ).open ] );
	const sheet = await box( hand, '#paused' );
	await hand.keyboard.press( 'Enter' );
	await hand.waitForTimeout( 150 );
	bar( paused[ 0 ] === 'paused' && paused[ 1 ] && ( await state( hand ) ).mode === 'playing' && sheet.top >= 0 && sheet.bottom <= height && sheet.left >= 0 && sheet.right <= width, 'Escape pauses, Enter goes on, and the dialog fits', `${ paused[ 0 ] }, ${ round( sheet.width ) } by ${ round( sheet.height ) }`, 'paused, inside the screen' );

	// 8. Out of hearts: the result, and one tap to go again.
	await hand.evaluate( () => {
		window.__game.freeze( true );
		// Past the first three customers, who forgive a wrong box on a first shift.
		while ( window.__game.state.index < 3 ) {
			window.__game.skip( 0.2, 'perfect' );
		}
		window.__game.hearts( 1 );
		window.__game.until( 'unhappy', 'never' );
		window.__game.freeze( false );
	} );
	await hand.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 6000 } ).catch( () => {} );
	const shownAt = Date.now();
	// A tap that was on its way to the shelf lands where the result has just come up: nothing happens.
	await hand.touchscreen.tap( width / 2, height - 60 );
	await hand.waitForTimeout( 100 );
	const held = ( await state( hand ) ).mode;
	// Measured at rest, once it has finished popping up.
	await hand.waitForTimeout( 400 );
	const result = await box( hand, '#result' );
	const again = await box( hand, '#result-go' );
	const ended = await state( hand );
	const title = await hand.evaluate( () => [ document.getElementById( 'result-title' ).textContent, document.getElementById( 'result-score' ).textContent, document.getElementById( 'result-longest' ).textContent, document.getElementById( 'result-best' ).textContent, document.getElementById( 'result-streak' ).textContent ] );
	const squeezed = await hand.evaluate( () => [ ...document.querySelectorAll( '#result .mg-stat' ) ].filter( ( stat ) => {
		const range = document.createRange();
		range.selectNodeContents( stat.querySelector( '.mg-stat__label' ) );
		const words = range.getBoundingClientRect();
		const cell = stat.getBoundingClientRect();
		return words.left < cell.left + 1 || words.right > cell.right - 1;
	} ).length );
	bar( ended.mode === 'result' && result.top >= ended.rects.box.bottom - 0.5 && result.bottom <= height + 0.5 && result.left >= 0 && result.right <= width && again.height >= 48, 'the result when the hearts run out', `${ round( result.top ) } to ${ round( result.bottom ) }, the box ends at ${ round( ended.rects.box.bottom ) }, button ${ round( again.height ) } px, "${ title[ 0 ] }"`, 'below the box, on the screen, button at least 48 px' );
	bar( title[ 1 ] === String( ended.tips ) && title[ 2 ] === String( ended.longestNow ) && /^\d+$/.test( title[ 3 ] ) && title[ 4 ] === String( ended.bestRow ) && squeezed === 0, 'it shows tips, longest order, best streak and best', `${ title[ 1 ] }, ${ title[ 2 ] }, ${ title[ 4 ] }, ${ title[ 3 ] }; ${ squeezed } labels touch the edge of their cell`, `${ ended.tips }, ${ ended.longestNow }, ${ ended.bestRow } and a number; none` );
	bar( ended.rects.ticket && ended.rects.ticket.bottom <= result.top + 0.5, 'the right order stays in view behind it', ended.rects.ticket ? `it ends at ${ round( ended.rects.ticket.bottom ) }, the result starts at ${ round( result.top ) }` : 'not shown', 'shown, above the result' );
	await hand.waitForTimeout( Math.max( 0, 800 - ( Date.now() - shownAt ) ) );
	const began = Date.now();
	await hand.touchscreen.tap( ...middle( again ) );
	await hand.waitForFunction( () => window.__game.state.mode === 'playing' && window.__game.state.time < 1, null, { timeout: 3000 } ).catch( () => {} );
	const restarted = await state( hand );
	bar( held === 'result', 'a tap on the result in its first moments', held, 'still the result' );
	bar( restarted.mode === 'playing' && restarted.time < 1 && restarted.hearts === 3 && Date.now() - began < 1000, 'one tap on the result after that', `${ restarted.mode } after ${ Date.now() - began } ms, ${ restarted.hearts } hearts`, 'a new shift inside a second' );

	// Closing time.
	await hand.evaluate( () => {
		window.__game.freeze( true );
		window.__game.clock( 169.5 );
		window.__game.until( 'over', 'perfect' );
		window.__game.freeze( false );
	} );
	await hand.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 6000 } ).catch( () => {} );
	await hand.waitForTimeout( 400 );
	const closing = await box( hand, '#result' );
	const closed = await state( hand );
	const closingTitle = await hand.evaluate( () => document.getElementById( 'result-title' ).textContent );
	const goAgain = await box( hand, '#result-go' );
	bar( closed.mode === 'result' && closed.ended === 'closed' && closing.top >= closed.rects.box.bottom - 0.5 && closing.bottom <= height + 0.5 && goAgain.height >= 48, 'the result at closing time', `${ round( closing.top ) } to ${ round( closing.bottom ) }, the box ends at ${ round( closed.rects.box.bottom ) }, button ${ round( goAgain.height ) } px`, 'below the box, on the screen, button at least 48 px' );
	bar( closed.wrong === 0 ? closingTitle === 'Perfect shift' : closingTitle === 'Closing time', 'what it is called', `"${ closingTitle }" after ${ closed.wrong } wrong boxes`, 'Perfect shift when nothing was wrong, Closing time otherwise' );
	// A click with no press behind it, as a screen reader makes: nothing in its first moments, a new shift after.
	await hand.evaluate( () => document.getElementById( 'result-go' ).click() );
	await hand.waitForTimeout( 100 );
	const tooSoon = ( await state( hand ) ).mode;
	await hand.waitForTimeout( 700 );
	await hand.evaluate( () => document.getElementById( 'result-go' ).click() );
	await hand.waitForTimeout( 300 );
	const assisted = await state( hand );
	bar( tooSoon === 'result' && assisted.mode === 'playing' && assisted.time < 1, 'a click on Play again with no press behind it, in its first moments and once it has been up a while', `${ tooSoon }, then ${ assisted.mode }`, 'still the result, then a new shift' );
	await hand.context().close();
}

console.log( '\nDesktop, 1280 by 800, keyboard and mouse' );
{
	const page = await open( [ 1280, 800, 1 ], { touch: false } );
	const how = await page.evaluate( () => document.getElementById( 'how' ).textContent );
	await play( page, { touch: false } );
	await page.evaluate( () => window.__game.until( 'fill' ) );
	let now = await state( page );
	const labels = await page.evaluate( () => [ ...document.querySelectorAll( '.bb-key span' ) ].filter( ( span ) => span.getClientRects().length ).map( ( span ) => span.textContent ).join( '' ) );
	bar( /Press 1 to 6/.test( how ) && labels === '123456', 'the words say keys, and the cells show theirs', `"...${ how.slice( -38 ) }", cells marked ${ labels }`, 'Press 1 to 6, and 123456' );
	await page.keyboard.press( 'Digit2' );
	await page.keyboard.press( 'Digit5' );
	const picked = ( await state( page ) ).box;
	await page.keyboard.press( 'Backspace' );
	const back = ( await state( page ) ).box;
	await page.keyboard.press( 'Digit9' );
	await page.keyboard.press( 'KeyB' );
	const idle = await state( page );
	bar( picked.join() === [ now.shelf[ 1 ], now.shelf[ 4 ] ].join() && back.join() === String( now.shelf[ 1 ] ) && idle.box.length === 1 && idle.phase === 'fill', '2, 5, Backspace, then 9 and B on a box that is not full', `box ${ JSON.stringify( picked ) }, ${ JSON.stringify( back ) }, ${ JSON.stringify( idle.box ) }`, `[${ now.shelf[ 1 ] },${ now.shelf[ 4 ] }], [${ now.shelf[ 1 ] }], unchanged` );
	// The arrows walk a focus ring along the shelf, and Space boxes what it rests on.
	await page.keyboard.press( 'ArrowRight' );
	await page.keyboard.press( 'ArrowRight' );
	await page.keyboard.press( 'ArrowDown' );
	const ring = await page.evaluate( () => {
		const style = getComputedStyle( document.activeElement );
		return { index: [ ...document.querySelectorAll( '.bb-key' ) ].indexOf( document.activeElement ), outline: `${ style.outlineStyle } ${ style.outlineWidth }` };
	} );
	await page.keyboard.press( 'Space' );
	const spaced = ( await state( page ) ).box;
	bar( ring.index === 4 && /solid [1-9]/.test( ring.outline ) && spaced.join() === [ now.shelf[ 1 ], now.shelf[ 4 ] ].join(), 'Right, Right, Down, then Space', `focus on cell ${ ring.index + 1 } with a ${ ring.outline } ring, box ${ JSON.stringify( spaced ) }`, `cell 5 with a ring, [${ now.shelf[ 1 ] },${ now.shelf[ 4 ] }]` );
	// Enter with the focus on nothing and a box that is not full: nothing is handed over, and it says why.
	await page.evaluate( () => document.activeElement.blur() );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 80 );
	const refusedKey = await state( page );
	bar( refusedKey.phase === 'fill' && refusedKey.box.length === spaced.length && /Fill the box first/.test( refusedKey.hint ), 'Enter on a box that is not full, with the focus on nothing', `${ refusedKey.phase }, "${ refusedKey.hint }"`, 'still filling, and "Fill the box first."' );
	await page.keyboard.press( 'ArrowRight' );
	// Enter held down on a cell is one press, not many.
	await page.keyboard.press( 'Backspace' );
	const before = ( await state( page ) ).box.length;
	await page.keyboard.down( 'Enter' );
	await page.keyboard.down( 'Enter' );
	await page.keyboard.down( 'Enter' );
	await page.keyboard.up( 'Enter' );
	const heldDown = ( await state( page ) ).box.length;
	bar( heldDown === before + 1, 'Enter held down on a cell of the shelf', `${ heldDown - before } boxed`, '1' );
	// Fill it; with the focus still on a cell, Enter is now the bell.
	while ( ( await state( page ) ).phase === 'fill' ) {
		await page.keyboard.press( 'Digit1' );
	}
	const fullBox = ( await state( page ) ).box.length;
	await page.keyboard.press( 'Enter' );
	const rung = await state( page );
	bar( ( rung.phase === 'happy' || rung.phase === 'unhappy' ) && rung.box.length === fullBox, 'Enter on a full box, with the focus on the shelf', `${ rung.phase }, ${ rung.box.length } in the box of ${ fullBox }`, 'handed over as it was' );
	await page.evaluate( () => window.__game.until( 'fill' ) );
	while ( ( await state( page ) ).phase === 'fill' ) {
		await page.keyboard.press( 'Digit2' );
	}
	await page.keyboard.press( 'KeyB' );
	const rungB = await state( page );
	bar( rungB.phase === 'happy' || rungB.phase === 'unhappy', 'B on a full box', rungB.phase, 'handed over' );
	const pauseWords = await page.evaluate( () => document.getElementById( 'paused-how' ).textContent );
	bar( /letter B/.test( pauseWords ) && ! /\bB rings|8 B|B 8/.test( pauseWords ) && /Enter/.test( pauseWords ), 'the pause dialog names the bell\'s keys', `"${ pauseWords }"`, 'says "the letter B", and Enter' );
	await page.evaluate( () => window.__game.until( 'fill' ) );
	now = await state( page );
	const spot = middle( now.rects.cells[ 2 ] );
	await page.mouse.click( ...spot, { button: 'right' } );
	const right = ( await state( page ) ).box.length;
	await page.mouse.click( ...spot );
	const left = ( await state( page ) ).box;
	bar( right === 0 && left.join() === String( now.shelf[ 2 ] ), 'the secondary mouse button, then the main one, on a pastry', `${ right } boxed, then ${ JSON.stringify( left ) }`, `0, then [${ now.shelf[ 2 ] }]` );
	// The shelf grows while the focus is on the box: the focus stays there, and cells 7 and 8 show their keys.
	await page.keyboard.press( 'ArrowUp' );
	await page.keyboard.press( 'ArrowUp' );
	const onBox = await page.evaluate( () => document.activeElement.getAttribute( 'aria-label' ) || '' );
	const shelfWas = ( await state( page ) ).shelf;
	await page.evaluate( () => window.__game.seek( 'shelf', 'fill' ) );
	await page.waitForTimeout( 100 );
	const grown = await page.evaluate( () => ( {
		focus: document.activeElement.getAttribute( 'aria-label' ) || '',
		labels: [ ...document.querySelectorAll( '.bb-key span' ) ].filter( ( span ) => span.getClientRects().length ).map( ( span ) => span.textContent ).join( '' ),
		names: [ ...document.querySelectorAll( '.bb-key' ) ].map( ( key ) => ( key.getAttribute( 'aria-label' ) || '' ).split( /[,:]/ )[ 0 ] ),
		shelf: window.__game.state.shelf,
		cells: window.__game.state.rects.cells,
	} ) );
	bar( /^The box/.test( onBox ) && /^The box/.test( grown.focus ), 'the focus, on the box before the shelf grew and after', `"${ onBox.split( ':' )[ 0 ] }" then "${ grown.focus.split( ':' )[ 0 ] }"`, 'the box both times' );
	bar( grown.labels === '12345678' && grown.names[ 8 ] === 'The box' && grown.names[ 9 ] === 'The bell', 'the keys shown on a shelf of eight, and what follows the cells', `${ grown.labels }, then ${ grown.names.slice( 8 ).join( ' and ' ) }`, '12345678, then The box and The bell' );
	const stayed = shelfWas.every( ( id, cell ) => grown.shelf[ cell ] === id ) && grown.cells.slice( 6 ).every( ( fresh ) => grown.cells.slice( 0, 6 ).every( ( old ) => fresh.left > old.left ) );
	bar( stayed, 'the six bakes that were there', `${ JSON.stringify( shelfWas ) } then ${ JSON.stringify( grown.shelf ) }`, 'the same keys, the new two to their right' );
	await page.context().close();
}

console.log( '\nA phone lying down, 844 by 390' );
{
	const page = await open( [ 844, 390, 3 ] );
	const turn = await page.evaluate( () => {
		const note = document.querySelector( '.bb-turn' );
		return [ getComputedStyle( note ).display !== 'none', note.textContent ];
	} );
	const button = await box( page, '#play' );
	const note = await box( page, '.bb-turn' );
	const hero = await box( page, '.mg-hero' );
	bar( turn[ 0 ] && /upright/.test( turn[ 1 ] ) && button.bottom <= 390 && button.height >= 48 && note.top >= hero.bottom - 0.5 && note.bottom <= button.top && note.bottom <= 390 && note.left >= 0 && note.right <= 844, 'the title', `"${ turn[ 1 ] }" ${ turn[ 0 ] ? 'shown' : 'hidden' } from ${ round( note.top ) } to ${ round( note.bottom ) }, Play ${ round( button.height ) } px from ${ round( button.top ) } to ${ round( button.bottom ) }`, 'says to turn it upright, whole and above the Play button, which is on screen' );
	await play( page );
	const six = await targets( page, 844, 390 );
	await page.evaluate( () => window.__game.seek( 'shelf', 'fill' ) );
	await page.waitForTimeout( 80 );
	const eight = await targets( page, 844, 390 );
	bar( Math.min( six.smallest, eight.smallest ) >= 48 && six.outside + eight.outside === 0 && six.overlaps + eight.overlaps === 0, 'targets with six bakes and with eight', `smallest ${ Math.min( six.smallest, eight.smallest ).toFixed( 1 ) } px, ${ six.outside + eight.outside } off the screen, ${ six.overlaps + eight.overlaps } overlapping`, 'at least 48 px, 0, 0' );
	const pause = await box( page, '#pause' );
	const plates = await page.evaluate( () => {
		const stop = document.getElementById( 'pause' ).getBoundingClientRect();
		return [ ...document.querySelectorAll( '.mg-hud .mg-stat' ) ].map( ( stat ) => {
			const range = document.createRange();
			range.selectNodeContents( stat );
			return range.getBoundingClientRect().right - stop.left;
		} );
	} );
	bar( pause.width >= 48 && pause.height >= 48 && plates.every( ( under ) => under <= 0 ), 'the HUD beside the pause button', `button ${ round( pause.width ) } by ${ round( pause.height ) }, ${ plates.filter( ( under ) => under > 0 ).length } stats under it`, 'at least 48 by 48, none under it' );
	const now = await state( page );
	const lines = await page.evaluate( () => {
		const hint = document.getElementById( 'hint' );
		const row = document.getElementById( 'notice' ).getBoundingClientRect();
		hint.hidden = false;
		let spill = 0;
		for ( const line of window.__game.lines ) {
			hint.textContent = line;
			const words = hint.getBoundingClientRect();
			spill += words.left < row.left - 0.5 || words.right > row.right + 0.5 || words.top < row.top - 0.5 || words.bottom > row.bottom + 0.5 ? 1 : 0;
		}
		return { spill, size: parseFloat( getComputedStyle( hint ).fontSize ), bottom: row.bottom };
	} );
	bar( lines.spill === 0 && lines.size >= 15 && lines.bottom <= now.rects.shop.top + 0.5, 'lines of coaching', `${ lines.spill } spill, ${ lines.size.toFixed( 1 ) } px, rows end at ${ round( lines.bottom ) } and the shop starts at ${ round( now.rects.shop.top ) }`, 'none spill, at least 15 px, above the shop' );
	await page.evaluate( () => window.__game.freeze( false ) );
	await page.tap( '#pause' );
	await page.waitForTimeout( 600 );
	const sheet = await box( page, '#paused' );
	const switches = await page.evaluate( () => [ ...document.querySelectorAll( '#paused .mg-switch' ) ].map( ( label ) => label.getBoundingClientRect().height ) );
	const keep = await box( page, '#paused form button' );
	// Out of hearts: there is no room under the box here, so the result goes beside the playfield.
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 200 );
	await page.evaluate( () => {
		window.__game.freeze( true );
		while ( window.__game.state.index < 3 ) {
			window.__game.skip( 0.2, 'perfect' );
		}
		window.__game.hearts( 1 );
		window.__game.until( 'unhappy', 'never' );
		window.__game.freeze( false );
	} );
	await page.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 6000 } ).catch( () => {} );
	await page.waitForTimeout( 500 );
	const card = await box( page, '#result' );
	const field = await box( page, '#game' );
	const go = await box( page, '#result-go' );
	const over = await state( page );
	const fit = await page.evaluate( () => {
		const sheet = document.getElementById( 'result' );
		const touching = [ ...sheet.querySelectorAll( '.mg-stat' ) ].filter( ( stat ) => {
			const cell = stat.getBoundingClientRect();
			return [ ...stat.children ].some( ( child ) => {
				const range = document.createRange();
				range.selectNodeContents( child );
				const words = range.getBoundingClientRect();
				return words.left < cell.left + 2 || words.right > cell.right - 2;
			} );
		} ).length;
		return { touching, spill: sheet.scrollWidth - sheet.clientWidth, grid: document.querySelector( '#result .mg-result' ).scrollWidth - document.querySelector( '#result .mg-result' ).clientWidth };
	} );
	bar( fit.touching === 0 && fit.spill <= 0 && fit.grid <= 0, 'what is on the result', `${ fit.touching } numbers or labels touch the edge of their cell; the content is ${ Math.max( fit.spill, fit.grid ) } px wider than its box`, 'none, and no wider' );
	bar( over.mode === 'result' && ! meet( card, field ) && card.left >= 0 && card.right <= 844 && card.top >= 0 && card.bottom <= 390 && go.height >= 48, 'the result', `${ round( card.left ) } to ${ round( card.right ) } across and ${ round( card.top ) } to ${ round( card.bottom ) } down, the playfield ends at ${ round( field.right ) }, button ${ round( go.height ) } px`, 'beside the playfield, covering none of it, on the screen, button at least 48 px' );
	bar( Math.min( ...switches ) >= 48 && keep.height >= 48 && sheet.top >= 0 && sheet.bottom <= 390 && sheet.left >= 0 && sheet.right <= 844, 'the pause dialog', `${ round( sheet.top ) } to ${ round( sheet.bottom ) }, switches ${ round( Math.min( ...switches ) ) } px, button ${ round( keep.height ) } px`, 'inside 390, switches and button at least 48 px' );
	await page.context().close();
}

console.log( '\nCoaching, on a first shift and on a fifth' );
{
	// A first shift: a wrong box for the first customer costs no heart, and says so.
	const first = await open( [ 390, 844, 3 ] );
	await play( first );
	await first.evaluate( () => window.__game.until( 'fill' ) );
	let now = await state( first );
	for ( let slot = 0; slot < now.slots; slot++ ) {
		await first.touchscreen.tap( ...middle( now.rects.cells[ 0 ] ) );
	}
	await first.touchscreen.tap( ...middle( now.rects.bell ) );
	await first.waitForTimeout( 80 );
	const spared = await state( first );
	bar( spared.coached && spared.phase === 'unhappy' && spared.hearts === 3 && /No harm/.test( spared.hint ) && spared.rects.ticket, 'a wrong box for the first customer of a first shift', `${ spared.phase }, ${ spared.hearts } hearts, "${ spared.hint }"`, 'no heart lost, and a line that says so, with the right order shown' );
	// Too slow for the second: it still says too slow, and still costs nothing.
	await first.evaluate( () => {
		window.__game.until( 'fill' );
		window.__game.until( 'unhappy', 'never' );
	} );
	await first.waitForTimeout( 80 );
	const slow = await state( first );
	bar( slow.index === 1 && slow.hearts === 3 && /^Too slow/.test( slow.hint ) && /No harm/.test( slow.hint ), 'too slow for the second customer of a first shift', `${ slow.hearts } hearts, "${ slow.hint }"`, 'no heart lost, and it still says too slow' );
	// The third customer is taught the bell.
	await first.evaluate( () => {
		while ( window.__game.state.index < 2 || window.__game.state.phase !== 'fill' ) {
			window.__game.skip( 1 / 60, 'perfect' );
		}
	} );
	await first.waitForTimeout( 80 );
	const third = ( await state( first ) ).hint;
	await first.evaluate( () => window.__game.seek( 'regular' ) );
	await first.waitForTimeout( 80 );
	const taught = ( await state( first ) ).hint;
	// At closing the two forgiven boxes are not counted as wrong, and the shift is not called perfect.
	await first.evaluate( () => {
		window.__game.clock( 169.5 );
		window.__game.until( 'over', 'perfect' );
		window.__game.freeze( false );
	} );
	await first.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 6000 } ).catch( () => {} );
	const forgiven = await first.evaluate( () => ( { title: document.getElementById( 'result-title' ).textContent, note: document.getElementById( 'result-note' ).textContent, spared: window.__game.state.spared, hearts: window.__game.state.hearts } ) );
	bar( forgiven.spared === 2 && forgiven.hearts === 3 && forgiven.title === 'Closing time' && ! /wrong/.test( forgiven.note ), 'the result after two forgiven boxes and no heart lost', `"${ forgiven.title }", "${ forgiven.note }"`, 'Closing time, with nothing counted as wrong' );
	await first.context().close();
	// The last customer is said to be the last, whatever else there is to say.
	const late = await open( [ 390, 844, 3 ] );
	await play( late );
	await late.evaluate( () => {
		window.__game.seek( 'change', 'enter' );
		window.__game.clock( 171 );
		window.__game.skip( 0.1 );
	} );
	await late.waitForTimeout( 80 );
	const last = await late.evaluate( () => {
		const hint = document.getElementById( 'hint' ).getBoundingClientRect();
		const row = document.getElementById( 'notice' ).getBoundingClientRect();
		return { words: document.getElementById( 'hint' ).textContent, inside: hint.top >= row.top - 0.5 && hint.bottom <= row.bottom + 0.5 };
	} );
	await late.context().close();
	const fifth = await open( [ 390, 844, 3 ], { setup: `localStorage.setItem( 'mg-bit-bakery-played', '4' );` } );
	await play( fifth );
	const coached = ( await state( fifth ) ).coached;
	await fifth.evaluate( () => window.__game.seek( 'regular' ) );
	await fifth.waitForTimeout( 80 );
	const brief = ( await state( fifth ) ).hint;
	await fifth.context().close();
	bar( /bell/.test( third ) && ! /Faster/.test( third ), 'what the third customer of a first shift teaches', `"${ third }"`, 'the bell' );
	bar( taught === 'A regular. Remember this order.' && brief === 'A regular.' && coached === false, 'the regular\'s first visit, on a first shift and on a fifth', `"${ taught }" and "${ brief }"`, 'the whole line, then just "A regular."' );
	bar( /^Last customer!/.test( last.words ) && /Watch/.test( last.words ) && last.inside, 'the last customer, when they also change their mind', `"${ last.words }"${ last.inside ? '' : ', spilling out of its rows' }`, 'both said, inside the rows' );
}

console.log( '\nReduced motion' );
{
	const moved = [];
	for ( const still of [ true, false ] ) {
		const page = await open( [ 390, 844, 3 ], { still } );
		const first = ( await state( page ) ).hops;
		await page.waitForTimeout( 1200 );
		moved.push( ( await state( page ) ).hops - first );
		await page.context().close();
	}
	bar( moved[ 0 ] === 0 && moved[ 1 ] >= 2, 'bakes that hopped in the picture on the title in 1.2 s, with reduced motion and without', `${ moved[ 0 ] } and ${ moved[ 1 ] }`, 'none, and two or more' );
}

console.log( '\nWhat was stored' );
{
	const read = [];
	for ( const junk of [ 'abc', '-5', '12.5', 'Infinity', '1e999', '1e21', '1e3', '100000', '', ' 5', '0x10', '7.0', 'null', '[5]' ] ) {
		const page = await open( [ 390, 844, 3 ], { setup: `localStorage.setItem( '${ BEST_KEY }', ${ JSON.stringify( junk ) } ); localStorage.setItem( '${ LONGEST_KEY }', ${ JSON.stringify( junk ) } );` } );
		const kept = await page.evaluate( () => [ window.__game.state.best, window.__game.state.longest, document.getElementById( 'best-title' ).hidden ] );
		read.push( `${ junk || 'empty' } as ${ kept[ 0 ] } and ${ kept[ 1 ] }${ kept[ 2 ] ? '' : ' (shown)' }` );
		await page.context().close();
	}
	const bad = read.filter( ( line ) => ! line.endsWith( ' as 0 and 0' ) );
	bar( bad.length === 0, 'stored values that are not whole numbers in range', bad.length ? bad.join( '; ' ) : `${ read.length } kinds of junk, each read as 0 and not shown`, 'each as 0 and not shown' );
	const long = await open( [ 390, 844, 3 ], { setup: `localStorage.setItem( '${ BEST_KEY }', '412' ); localStorage.setItem( '${ LONGEST_KEY }', '8' );` } );
	const over = await long.evaluate( () => [ window.__game.state.best, window.__game.state.longest ] );
	await long.context().close();
	const good = await open( [ 390, 844, 3 ], { setup: `localStorage.setItem( '${ BEST_KEY }', '412' ); localStorage.setItem( '${ LONGEST_KEY }', '6' );` } );
	const kept = await good.evaluate( () => [ window.__game.state.best, window.__game.state.longest, document.getElementById( 'best-title' ).textContent, getComputedStyle( document.querySelector( '#best-title .mg-num' ) ).fontFamily.split( ',' )[ 0 ] ] );
	await good.context().close();
	bar( over.join() === '412,0' && kept[ 0 ] === 412 && kept[ 1 ] === 6 && /412/.test( kept[ 2 ] ) && /Jersey/.test( kept[ 3 ] ), 'a longest order of 8, which no order can be, and good values', `412 and 8 as ${ over.join( ' and ' ) }; 412 and 6 as ${ kept[ 0 ] } and ${ kept[ 1 ] }, "${ kept[ 2 ] }" in ${ kept[ 3 ] }`, '412 and 0; 412 and 6, shown on the title in Jersey 10' );
}

console.log( '\nSound' );
{
	const page = await open( [ 390, 844, 3 ], { search: '', setup: `
		window.__contexts = 0;
		for ( const name of [ 'AudioContext', 'webkitAudioContext' ] ) {
			const Real = window[ name ];
			if ( Real ) {
				window[ name ] = class extends Real {
					constructor( ...rest ) {
						super( ...rest );
						window.__contexts++;
					}
				};
			}
		}` } );
	await page.waitForTimeout( 1200 );
	const before = await page.evaluate( () => [ window.__contexts, window.__game.state.audio, document.getElementById( 'music' ).checked, localStorage.getItem( 'mg-bit-bakery-music' ), document.getElementById( 'sound' ).checked ] );
	await page.tap( '#play' );
	await page.waitForTimeout( 400 );
	const after = await page.evaluate( () => [ window.__contexts, window.__game.state.audio ] );
	bar( before[ 0 ] === 0 && before[ 1 ] === false && after[ 0 ] === 1 && after[ 1 ] === true, 'audio contexts made before the first tap, and after it', `${ before[ 0 ] } and ${ after[ 0 ] }`, '0 and 1' );
	bar( before[ 2 ] === false && before[ 3 ] === null && before[ 4 ] === true, 'on a first visit', `music ${ before[ 2 ] ? 'on' : 'off' }, sound ${ before[ 4 ] ? 'on' : 'off' }`, 'music off, sound on' );
	await page.tap( '#pause' );
	await page.waitForTimeout( 500 );
	await page.tap( '#sound' );
	const muted = await page.evaluate( () => localStorage.getItem( 'mg-muted' ) );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const kept = await page.evaluate( () => [ document.getElementById( 'sound' ).checked, localStorage.getItem( 'mg-muted' ) ] );
	bar( muted === '1' && kept[ 0 ] === false && kept[ 1 ] === '1', 'sound turned off, then the page loaded again', `stored ${ muted }, switch ${ kept[ 0 ] ? 'on' : 'off' } after a reload`, 'stored 1, still off' );
	await page.context().close();
}

console.log( '\nAll screens' );
bar( problems.length === 0, 'errors and warnings logged', problems.length ? problems.slice( 0, 3 ).join( ' | ' ) : 'none', 'none' );

if ( 'full' in args ) {
	console.log( '\nA whole shift, in real time, by taps alone' );
	const before = problems.length;
	const page = await open( SCREENS[ 0 ], { search: '' } );
	await page.tap( '#play' );
	const started = Date.now();
	let taps = 0;
	let customer = -1;
	let seen = null;
	let usual = null;
	let boxed = false;
	for ( ;; ) {
		const now = await state( page );
		if ( now.mode !== 'playing' || Date.now() - started > 260000 ) {
			break;
		}
		if ( now.index !== customer ) {
			customer = now.index;
			seen = null;
			boxed = false;
		}
		if ( now.bubble ) {
			// All it knows of the order is what the bubble shows, as it shows it.
			seen = now.bubble;
		} else if ( now.phase === 'fill' && ! boxed ) {
			let want;
			if ( now.marks.includes( 'usual' ) ) {
				want = usual;
			} else {
				want = seen.items.filter( ( id, place ) => place !== seen.crossed );
				if ( now.marks.includes( 'reverse' ) ) {
					want.reverse();
				}
				if ( now.marks.includes( 'regular' ) ) {
					usual = want.slice();
				}
			}
			for ( const id of want || [] ) {
				const fresh = await state( page );
				await page.touchscreen.tap( ...middle( fresh.rects.cells[ fresh.shelf.indexOf( id ) ] ) );
				taps++;
				await page.waitForTimeout( 220 );
			}
			boxed = true;
		}
		await page.waitForTimeout( 60 );
	}
	await page.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 8000 } ).catch( () => {} );
	const ended = await state( page );
	bar( ended.ended === 'closed' && ended.hearts === 3 && ended.missed === 0, 'the shift ended', `${ ended.ended || 'not ended' } after ${ ended.time.toFixed( 0 ) } s and ${ taps } taps: ${ ended.served } right, ${ ended.missed } wrong, tips ${ ended.tips }, longest ${ ended.longestNow }`, 'at closing time, every heart, nothing wrong' );
	bar( ended.time >= 165 && ended.time <= 195, 'the shift took', `${ ended.time.toFixed( 0 ) } s`, '165 to 195 s' );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const kept = await page.evaluate( () => ( { best: window.__game.state.best, longest: window.__game.state.longest, tag: document.getElementById( 'best-title' ).textContent, hidden: document.getElementById( 'best-title' ).hidden } ) );
	bar( kept.best === ended.tips && kept.longest === ended.longestNow && kept.best > 0 && ! kept.hidden, 'kept after a reload', `best ${ kept.best }, longest ${ kept.longest }, "${ kept.tag }"`, `best ${ ended.tips }, longest ${ ended.longestNow }, shown on the title` );
	bar( problems.length === before, 'errors and warnings logged', problems.length === before ? 'none' : problems[ before ], 'none' );
	await page.context().close();
}

await browser.close();
console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
