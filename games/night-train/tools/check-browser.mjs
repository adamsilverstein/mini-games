/**
 * Plays Night train in a real browser, at the sizes of real phones, with
 * real taps and keys, and fails if something is clipped, covered, an error
 * is logged or a tap does not do what it should.
 *
 * The other checks run headless in Node. This one cannot: what it checks is
 * where the browser puts boxes and what a finger on the glass does. It needs
 * the game served over HTTP, Chrome installed, and the playwright-core
 * package, which the repository does not depend on, so say where it is:
 *
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core \
 *   node --experimental-default-type=module games/night-train/tools/check-browser.mjs --url=http://127.0.0.1:8749/games/night-train/
 *
 * On each phone screen in SCREENS:
 *
 *   1. Nothing is logged as an error or a warning.
 *   2. The title fits: the Play button is on screen and at least 48 CSS
 *      pixels tall, and the picture has room.
 *   3. At least VIEW.look art pixels of line show ahead of the engine, below
 *      the sky: what the fairness check assumes.
 *   4. The HUD is inside the screen, its pause button 48 by 48, and its
 *      labels at least 4.5 to 1 against the plate they sit on.
 *   5. Every line of coaching and news fits: a long one across the screen,
 *      a short one beside the multiplier at its widest, without touching it.
 *   6. Through a whole night, sampled about every second, every junction's
 *      signs are wholly on the canvas, and neither the multiplier nor the
 *      line of news overlaps a sign, the next junction's arrow, or each
 *      other. Nothing is said while the train is in a tunnel.
 *   7. A finger on the left half sets the next junction left, on the right
 *      half right, and a finger on the arrow of a junction further up moves
 *      that one towards the side tapped. The arrow keys do the same, and
 *      Escape pauses.
 *   8. Buffers bring up a result that sits between the sky and the engine,
 *      clear of the buffer, and one tap after it starts a new night in under
 *      a second.
 *   9. At the terminus the train is seen at the platform for 1.5 to 2 s
 *      before the result, which then leaves the engine and the sun in view.
 *      The night after says which night it is, in the HUD and in the news,
 *      with the number in the face for numbers.
 *
 * And once each:
 *
 *  10. On a desktop with a mouse and keyboard: the words say keys, the
 *      secondary mouse button is not a tap, and the main one is.
 *  11. On a phone lying down, 844 by 390: the pause button and the switches
 *      in the pause dialog are at least 48 CSS pixels, the dialog fits, and
 *      no HUD plate runs under the pause button or cuts its own words.
 *  12. With reduced motion the picture on the title holds still; without,
 *      it moves.
 *  13. A stored best that is not a whole number, zero or more, is read as 0.
 *  14. With --full, a robot that only reads the signs and taps the glass
 *      plays one whole night in real time, about three minutes: it must
 *      reach the terminus, and the best score and the terminus must be
 *      there after a reload.
 */

import { createRequire } from 'node:module';

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const BASE = args.url || 'http://127.0.0.1:8749/games/night-train/';
const SCREENS = [
	[ 390, 844, 3 ],
	[ 320, 568, 2 ],
	[ 360, 640, 3 ],
	[ 430, 932, 3 ],
	[ 320, 480, 2 ],
];
// Art pixels the result must stay above the engine's nose after a crash: the buffer stands there.
const BUFFER = 10;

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

/** The boxes of the words under the sky, as they are on the page now: null for one that is not showing. */
const notices = ( page ) => page.evaluate( () => {
	const shown = ( element ) => {
		const rect = element.getBoundingClientRect();
		if ( element.hidden || getComputedStyle( element ).display === 'none' || ! rect.width ) {
			return null;
		}
		// The words themselves, not the row they are centred in.
		const range = document.createRange();
		range.selectNodeContents( element );
		const words = range.getBoundingClientRect();
		return { left: words.left, right: words.right, top: rect.top, bottom: rect.bottom, text: element.textContent };
	};
	return { hint: shown( document.getElementById( 'hint' ) ), tag: shown( document.getElementById( 'streak' ) ) };
} );

console.log( 'Night train browser check' );

for ( const screen of SCREENS ) {
	const [ width, height ] = screen;
	console.log( `\n${ width } by ${ height }` );
	const page = await open( screen );

	const play = await box( page, '#play' );
	const art = await box( page, '#title-art' );
	bar( play.bottom <= height && play.top >= 0 && play.height >= 48, 'Play button', `${ Math.round( play.height ) } px tall, bottom at ${ Math.round( play.bottom ) }`, `at least 48 px, inside ${ height }` );
	bar( art.height >= 60 || height < 500, 'room for the picture on the title', `${ Math.round( art.height ) } px`, 'at least 60 px on a screen 500 px tall or more' );
	const how = await page.evaluate( () => document.getElementById( 'how' ).textContent );
	bar( how.startsWith( 'Tap' ), 'the title says how, for a finger', `"${ how.slice( 0, 22 ) }..."`, 'starts with Tap' );

	await page.tap( '#play' );
	await page.waitForTimeout( 300 );
	let now = await state( page );
	bar( now.mode === 'playing' && now.layout.ahead >= now.layout.need, 'line in view ahead of the engine', `${ now.layout.ahead } art px`, `at least ${ now.layout.need }` );
	const hud = await box( page, '#hud' );
	const pause = await box( page, '#pause' );
	bar( hud.right <= width + 0.5 && pause.right <= width + 0.5 && pause.height >= 48 && pause.width >= 48, 'HUD and its pause button', `right edge ${ Math.round( pause.right ) }, ${ Math.round( pause.width ) } by ${ Math.round( pause.height ) }`, `inside ${ width }, at least 48 by 48` );
	const contrast = await page.evaluate( () => {
		const light = ( colour ) => {
			const [ red, green, blue ] = colour.match( /[\d.]+/g ).slice( 0, 3 ).map( ( value ) => {
				const share = value / 255;
				return share <= 0.03928 ? share / 12.92 : ( ( share + 0.055 ) / 1.055 ) ** 2.4;
			} );
			return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
		};
		return [ ...document.querySelectorAll( '.mg-hud .mg-stat' ) ].map( ( stat ) => {
			const plate = getComputedStyle( stat ).backgroundColor;
			const label = getComputedStyle( stat.querySelector( '.mg-stat__label' ) ).color;
			const solid = ! /rgba\(.*,\s*0(\.\d+)?\)$/.test( plate ) && plate !== 'transparent';
			const [ high, low ] = [ light( label ), light( plate ) ].sort( ( a, b ) => b - a );
			return solid ? ( high + 0.05 ) / ( low + 0.05 ) : 0;
		} );
	} );
	bar( Math.min( ...contrast ) >= 4.5, 'HUD labels against the plate under them', `${ Math.min( ...contrast ).toFixed( 1 ) } to 1`, 'at least 4.5 to 1, on a solid plate' );

	// Every line that can show under the sky, set as the game sets it, beside the multiplier at its widest.
	await page.evaluate( () => window.__game.freeze( true ) );
	const lines = await page.evaluate( () => {
		const hint = document.getElementById( 'hint' );
		const tag = document.getElementById( 'streak' );
		const night = document.getElementById( 'night' );
		const row = document.getElementById( 'notice' ).getBoundingClientRect();
		const was = [ hint.innerHTML, hint.hidden, hint.className, tag.innerHTML, tag.hidden, night.innerHTML, night.hidden ];
		const [ top, step ] = window.__game.topStreak;
		tag.hidden = false;
		tag.textContent = `x${ top }`;
		for ( let pip = 0; pip < step; pip++ ) {
			tag.append( Object.assign( document.createElement( 'b' ), { className: 'is-on' } ) );
		}
		night.hidden = false;
		night.textContent = 'Night 12';
		hint.hidden = false;
		const out = { widest: 0, room: row.width, beside: 0, touching: 0, lines: 0, size: parseFloat( getComputedStyle( hint ).fontSize ), tall: 0 };
		for ( const line of window.__game.lines ) {
			hint.textContent = line;
			hint.classList.toggle( 'is-long', line.length > window.__game.longLine );
			const range = document.createRange();
			range.selectNodeContents( hint );
			const words = range.getBoundingClientRect();
			const badge = tag.getBoundingClientRect();
			const which = night.getBoundingClientRect();
			out.lines++;
			out.widest = Math.max( out.widest, words.width );
			// Its box, which is what is painted: the range's own height counts room above the letters that is empty.
			const painted = hint.getBoundingClientRect();
			out.tall = Math.max( out.tall, painted.bottom - row.bottom, row.top - painted.top );
			if ( badge.width && getComputedStyle( tag ).display !== 'none' ) {
				out.beside++;
				out.touching += words.left < badge.right || words.right > which.left ? 1 : 0;
			}
			out.touching += words.left < row.left || words.right > row.right ? 1 : 0;
		}
		[ hint.innerHTML, hint.hidden, hint.className, tag.innerHTML, tag.hidden, night.innerHTML, night.hidden ] = was;
		return out;
	} );
	bar( lines.widest <= lines.room - 8 && lines.touching === 0 && lines.beside > 0 && lines.tall <= 0.5, 'lines of coaching and news', `widest ${ Math.round( lines.widest ) } px in a row of ${ Math.round( lines.room ) }; ${ lines.touching } of ${ lines.lines } touch the multiplier, the night or the edge; ${ lines.beside } sit between them`, 'inside the row, none touching' );
	bar( lines.size >= 15, 'size of the line of coaching', `${ lines.size.toFixed( 1 ) } px`, 'at least 15 px, the design system\'s smallest' );
	const strip = await page.evaluate( () => {
		const [ train, sun ] = [ ...document.getElementById( 'journey' ).children ].map( ( mark ) => mark.getBoundingClientRect() );
		const whole = document.getElementById( 'journey' ).getBoundingClientRect();
		return { width: whole.width, top: whole.top, bottom: whole.bottom, train: train.width, sun: sun.width, sunTop: sun.top, clear: train.top - sun.bottom, hud: document.querySelector( '.nt-score' ).getBoundingClientRect().top };
	} );
	bar( strip.width >= lines.room * 0.85 && strip.top >= 0 && strip.bottom <= strip.hud + 0.5 && strip.train >= 12 && strip.sun >= 9, 'the journey strip', `${ Math.round( strip.width ) } px wide above the HUD, train ${ strip.train } px, sun ${ strip.sun } px`, 'at least 85% of the playfield, markers 12 and 9 px' );
	bar( strip.clear >= 0 && strip.sunTop >= 0, 'the sun marker against the train marker', `its foot ${ strip.clear } px above the train's top, its own top at ${ strip.sunTop } px`, 'no overlap up and down, and wholly on screen' );

	// A finger on each half, then the keys.
	const canvas = await box( page, '#game' );
	now = await state( page );
	const next = now.next;
	await page.touchscreen.tap( canvas.left + canvas.width * 0.2, height - 60 );
	const left = ( await state( page ) ).next.lever;
	await page.touchscreen.tap( canvas.left + canvas.width * 0.8, height - 60 );
	const right = ( await state( page ) ).next.lever;
	bar( left === 0 && right === next.ways - 1, 'a finger on the left half, then the right', `lever ${ left }, then ${ right }`, `0, then ${ next.ways - 1 }` );
	await page.keyboard.press( 'ArrowLeft' );
	const keyLeft = ( await state( page ) ).next.lever;
	await page.keyboard.press( 'ArrowRight' );
	const keyRight = ( await state( page ) ).next.lever;
	await page.keyboard.press( 'ArrowUp' );
	const keyUp = ( await state( page ) ).next.lever;
	bar( keyLeft === 0 && keyRight === 1 && keyUp === ( 1 + 1 ) % next.ways, 'the left, right and up arrow keys', `lever ${ keyLeft }, ${ keyRight }, ${ keyUp }`, `0, 1, ${ ( 1 + 1 ) % next.ways }` );

	// On through the night: signs stay on the canvas and uncovered, and a far junction can be tapped.
	let outside = 0;
	let seen = 0;
	let covered = 0;
	let frames = 0;
	let said = 0;
	let dark = 0;
	let darkSaid = 0;
	let mouthEarly = 0;
	let mouthSaid = 0;
	let far = null;
	for ( let share = 0.02; share < 0.97; share += 0.006 ) {
		now = await page.evaluate( ( to ) => {
			window.__game.reach( to );
			return window.__game.state;
		}, share );
		if ( now.mode !== 'playing' ) {
			break;
		}
		await page.waitForTimeout( 20 );
		const words = await notices( page );
		frames++;
		said += words.hint ? 1 : 0;
		dark += now.dark ? 1 : 0;
		darkSaid += now.dark && words.hint ? 1 : 0;
		const sky = now.layout.sky * now.layout.pixel;
		// The tunnel's line: only once the whole of the mouth is below the sky.
		if ( words.hint && /dark/.test( words.hint.text ) ) {
			mouthSaid++;
			mouthEarly += now.mouth === null || now.mouth < sky ? 1 : 0;
		}
		const onPage = ( rect ) => ( { left: canvas.left + rect.left, right: canvas.left + rect.right, top: canvas.top + Math.max( sky, rect.top ), bottom: canvas.top + rect.bottom } );
		const marks = [];
		for ( const junction of now.junctions ) {
			seen++;
			outside += junction.signs0 < 0 || junction.signs1 > canvas.width ? 1 : 0;
			const sign = onPage( { left: junction.signs0, right: junction.signs1, top: junction.gantryY - 15 * now.layout.pixel, bottom: junction.gantryY + 4 * now.layout.pixel } );
			if ( sign.bottom > sign.top ) {
				marks.push( sign );
			}
		}
		if ( now.next ) {
			const half = now.next.arrowSize / 2;
			const arrow = onPage( { left: now.next.arrowX - half, right: now.next.arrowX + half, top: now.next.arrowY - half, bottom: now.next.arrowY + half } );
			if ( arrow.bottom > arrow.top ) {
				marks.push( arrow );
			}
		}
		covered += marks.filter( ( mark ) => meet( mark, words.hint ) || meet( mark, words.tag ) ).length + ( meet( words.hint, words.tag ) ? 1 : 0 );
		if ( args.verbose && ( marks.some( ( mark ) => meet( mark, words.hint ) || meet( mark, words.tag ) ) || meet( words.hint, words.tag ) ) ) {
			console.log( '   covered at', share.toFixed( 3 ), JSON.stringify( { words, marks, sky } ) );
		}
		if ( ! far && share > 0.2 ) {
			const beyond = now.junctions.find( ( junction ) => junction.id !== now.next?.id && junction.arrowY > sky + 30 && junction.y < now.layout.headY * now.layout.pixel - 60 );
			if ( beyond ) {
				// On its arrow, as a player would, a little to the side it should move to.
				const side = beyond.lever === 0 ? 1 : -1;
				await page.touchscreen.tap( canvas.left + beyond.x + side * 14, canvas.top + beyond.arrowY );
				const after = await state( page );
				far = { before: beyond.lever, want: beyond.lever + side, after: after.junctions.find( ( junction ) => junction.id === beyond.id )?.lever, next: [ now.next?.lever, after.next?.lever ] };
			}
		}
	}
	bar( seen > 100 && outside === 0, 'signs that left the canvas, through a whole night', `${ outside } of ${ seen }`, '0' );
	bar( frames > 100 && said > 5 && covered === 0, 'frames where the multiplier or the news covered a sign, the next arrow or each other', `${ covered } in ${ frames } frames, ${ said } with news up`, '0' );
	bar( mouthSaid > 0 && mouthEarly === 0, 'frames with the tunnel line up before the mouth was wholly below the sky', `${ mouthEarly } of ${ mouthSaid }`, '0, and the line shown' );
	bar( dark > 0 && darkSaid === 0, 'frames in a tunnel with a line of words up', `${ darkSaid } of ${ dark }`, '0' );
	bar( far && far.after === far.want && far.next[ 0 ] === far.next[ 1 ], 'a finger on the arrow of a junction further up the line', far ? `its lever ${ far.before } to ${ far.after }, the next junction's ${ far.next[ 0 ] } to ${ far.next[ 1 ] }` : 'none found', 'its lever a notch towards the side tapped, the next junction untouched' );

	await page.evaluate( () => window.__game.freeze( false ) );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const paused = await page.evaluate( () => [ window.__game.state.mode, document.getElementById( 'paused' ).open ] );
	const pausedBox = await box( page, '#paused' );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 150 );
	bar( paused[ 0 ] === 'paused' && paused[ 1 ] && ( await state( page ) ).mode === 'playing' && pausedBox.top >= 0 && pausedBox.bottom <= height && pausedBox.left >= 0 && pausedBox.right <= width, 'Escape pauses, Enter goes on, and the dialog fits', `${ paused[ 0 ] }, ${ Math.round( pausedBox.width ) } by ${ Math.round( pausedBox.height ) }`, 'paused, inside the screen' );

	// The terminus: the train is seen at the platform, then the result leaves it and the sun in view.
	const hold = await page.evaluate( () => {
		window.__game.freeze( true );
		window.__game.reach( 0.9999 );
		for ( let guard = 0; guard < 2000 && window.__game.state.phase !== 'arrived'; guard++ ) {
			window.__game.skip( 1 / 60, true );
		}
		let steps = 0;
		for ( ; steps < 600 && window.__game.state.mode !== 'result'; steps++ ) {
			window.__game.skip( 1 / 60 );
		}
		return steps / 60;
	} );
	await page.waitForTimeout( 300 );
	now = await state( page );
	const sheet = await box( page, '#result' );
	const go = await box( page, '#result-go' );
	const engine = canvas.top + now.layout.headY * now.layout.pixel;
	const skyFoot = canvas.top + now.layout.sky * now.layout.pixel;
	bar( now.phase === 'arrived' && hold >= 1.5 && hold <= 2, 'the train is seen at the platform before the result for', `${ hold.toFixed( 2 ) } s`, '1.5 to 2 s' );
	bar( sheet.top >= skyFoot - 0.5 && sheet.bottom <= engine + 0.5 && sheet.left >= 0 && sheet.right <= width && go.height >= 48, 'the result at the terminus', `${ Math.round( sheet.top ) } to ${ Math.round( sheet.bottom ) }, sky ends ${ Math.round( skyFoot ) }, engine at ${ Math.round( engine ) }, button ${ Math.round( go.height ) } px`, 'between the sky and the engine, button at least 48 px' );
	const sun = now.sun && { left: canvas.left + now.sun.left, right: canvas.left + now.sun.right, top: canvas.top + now.sun.top, bottom: canvas.top + now.sun.bottom };
	const covers = [];
	for ( const selector of [ '.nt-score', '.nt-steam', '#pause', '#result' ] ) {
		if ( meet( sun, await box( page, selector ) ) ) {
			covers.push( selector );
		}
	}
	bar( sun && sun.bottom - sun.top >= 8 && covers.length === 0, 'the sun at the terminus', sun ? `${ Math.round( sun.bottom - sun.top ) } px of it above the land, covered by ${ covers.join( ', ' ) || 'nothing' }` : 'not up', 'at least 8 px showing, covered by nothing' );

	// The night after.
	await page.waitForTimeout( 500 );
	await page.touchscreen.tap( go.left + go.width / 2, go.top + go.height / 2 );
	await page.waitForFunction( () => window.__game.state.mode === 'playing' && window.__game.state.night === 2, null, { timeout: 3000 } ).catch( () => {} );
	await page.waitForTimeout( 100 );
	const second = await page.evaluate( () => ( {
		night: window.__game.state.night,
		label: document.getElementById( 'steam-label' ).textContent,
		labelFace: getComputedStyle( document.getElementById( 'night' ) ).fontFamily,
		tag: document.getElementById( 'night' ).hidden ? '' : document.getElementById( 'night' ).textContent,
		hint: document.getElementById( 'hint' ).textContent,
		hintFace: getComputedStyle( document.querySelector( '#hint .mg-num' ) || document.body ).fontFamily,
	} ) );
	bar( second.night === 2 && second.label === 'Steam' && second.tag === 'Night 2' && ! /Night/.test( second.hint ) && /Jersey/.test( second.labelFace ), 'the night after says which night it is, once', `steam still labelled "${ second.label }", tag "${ second.tag }", news "${ second.hint }", in ${ second.labelFace.split( ',' )[ 0 ] }`, 'Night 2 in the tag only, in Jersey 10, Steam still Steam' );
	await page.context().close();

	// Buffers, the result, and one tap to go again.
	const crash = await open( screen );
	await crash.tap( '#play' );
	await crash.evaluate( () => window.__game.skip( 20 ) );
	await crash.waitForTimeout( 900 );
	const result = await box( crash, '#result' );
	const again = await box( crash, '#result-go' );
	const ended = await state( crash );
	const field = await box( crash, '#game' );
	const buffer = field.top + ( ended.layout.headY - BUFFER ) * ended.layout.pixel;
	const title = await crash.evaluate( () => document.getElementById( 'result-title' ).textContent );
	bar( ended.mode === 'result' && result.top >= field.top + ended.layout.sky * ended.layout.pixel - 0.5 && result.bottom <= buffer + 0.5 && result.left >= 0 && result.right <= width && again.height >= 48, 'the result after buffers', `${ Math.round( result.top ) } to ${ Math.round( result.bottom ) }, buffer at ${ Math.round( buffer ) }, button ${ Math.round( again.height ) } px, "${ title }"`, 'between the sky and the buffer, button at least 48 px' );
	const began = Date.now();
	await crash.touchscreen.tap( again.left + again.width / 2, again.top + again.height / 2 );
	await crash.waitForFunction( () => window.__game.state.mode === 'playing' && window.__game.state.time < 1, null, { timeout: 3000 } ).catch( () => {} );
	const restarted = await state( crash );
	bar( restarted.mode === 'playing' && restarted.time < 1 && Date.now() - began < 1000, 'one tap on the result', `${ restarted.mode } after ${ Date.now() - began } ms`, 'playing again inside a second' );
	await crash.context().close();
}

console.log( '\nDesktop, 1280 by 800, mouse and keyboard' );
{
	const page = await open( [ 1280, 800, 1 ], { touch: false } );
	const how = await page.evaluate( () => document.getElementById( 'how' ).textContent );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 300 );
	await page.evaluate( () => window.__game.freeze( true ) );
	const canvas = await box( page, '#game' );
	const hint = ( await state( page ) ).hint;
	const before = ( await state( page ) ).next.lever;
	const x = canvas.left + canvas.width * ( before === 0 ? 0.85 : 0.15 );
	await page.mouse.click( x, 700, { button: 'right' } );
	const afterRight = ( await state( page ) ).next.lever;
	await page.mouse.click( x, 700 );
	const afterLeft = ( await state( page ) ).next.lever;
	bar( how.startsWith( 'Press Left or Right' ) && hint.startsWith( 'Left and Right' ), 'the words say keys', `title "${ how.slice( 0, 19 ) }...", coaching "${ hint }"`, 'both name the Left and Right keys' );
	bar( afterRight === before && afterLeft !== before, 'the secondary mouse button, then the main one', `lever ${ before }, ${ afterRight }, ${ afterLeft }`, 'unmoved, then moved' );
	await page.context().close();
}

console.log( '\nA phone lying down, 844 by 390' );
{
	const page = await open( [ 844, 390, 3 ] );
	await page.tap( '#play' );
	await page.waitForTimeout( 300 );
	const pause = await box( page, '#pause' );
	const plates = await page.evaluate( () => {
		const inside = ( plate, element ) => {
			const range = document.createRange();
			range.selectNodeContents( element );
			const rect = element.childNodes.length ? range.getBoundingClientRect() : element.getBoundingClientRect();
			return Math.max( plate.left - rect.left, rect.right - plate.right );
		};
		const stop = document.getElementById( 'pause' ).getBoundingClientRect();
		return [ ...document.querySelectorAll( '.mg-hud .mg-stat' ) ].map( ( stat ) => {
			const plate = stat.getBoundingClientRect();
			return { under: plate.right - stop.left, label: inside( plate, stat.querySelector( '.mg-stat__label' ) ), body: inside( plate, stat.lastElementChild ), width: plate.width };
		} );
	} );
	bar( plates.every( ( plate ) => plate.under <= 0 && plate.label <= 0 && plate.body <= 0.5 ), 'the HUD plates beside the pause button', plates.map( ( plate ) => `${ Math.round( plate.width ) } px wide, ${ Math.max( 0, plate.under ).toFixed( 0 ) } px under the button, words ${ Math.max( 0, plate.label, plate.body ).toFixed( 0 ) } px outside` ).join( '; ' ), 'none under the button, nothing outside its plate' );
	await page.tap( '#pause' );
	// Long enough for the dialog to finish popping up: it is measured at rest.
	await page.waitForTimeout( 600 );
	const sheet = await box( page, '#paused' );
	const switches = await page.evaluate( () => [ ...document.querySelectorAll( '#paused .mg-switch' ) ].map( ( label ) => label.getBoundingClientRect().height ) );
	const keep = await box( page, '#paused form button' );
	bar( pause.width >= 48 && pause.height >= 48, 'the pause button', `${ Math.round( pause.width ) } by ${ Math.round( pause.height ) }`, 'at least 48 by 48' );
	bar( Math.min( ...switches ) >= 48 && keep.height >= 48, 'the switches and the button in the pause dialog', `switches ${ Math.round( Math.min( ...switches ) ) } px, button ${ Math.round( keep.height ) } px`, 'at least 48 px' );
	bar( sheet.top >= 0 && sheet.bottom <= 390 && sheet.left >= 0 && sheet.right <= 844, 'the pause dialog', `${ Math.round( sheet.top ) } to ${ Math.round( sheet.bottom ) }`, 'inside 390' );
	const label = await page.evaluate( () => {
		const plate = document.querySelector( '.nt-score' ).getBoundingClientRect();
		const words = document.querySelector( '.nt-score .mg-stat__label' );
		const range = document.createRange();
		range.selectNodeContents( words );
		const rect = range.getBoundingClientRect();
		return { spill: Math.max( plate.left - rect.left, rect.right - plate.right ), hint: parseFloat( getComputedStyle( document.getElementById( 'hint' ) ).fontSize ) };
	} );
	bar( label.spill <= 0, 'the Passengers label inside its plate', `${ label.spill.toFixed( 1 ) } px over`, 'none' );
	console.log( `   the line of coaching is ${ label.hint.toFixed( 1 ) } px here: the playfield is 234 px wide, and a line does not fit at 15 px` );
	await page.context().close();
}

console.log( '\nRunning late' );
{
	const page = await open( [ 390, 844, 3 ] );
	await page.tap( '#play' );
	const late = await page.evaluate( () => {
		window.__game.freeze( true );
		const strip = document.getElementById( 'journey' );
		const seen = { early: strip.classList.contains( 'is-late' ) };
		// No steam from a third of the way: the sun catches the train.
		for ( let share = 0.3; share < 0.95 && ! seen.at; share += 0.01 ) {
			window.__game.steam( 0 );
			window.__game.reach( share );
			window.__game.skip( 1 / 60, true );
		}
		return seen;
	} );
	await page.waitForTimeout( 100 );
	const now = await page.evaluate( () => ( { late: document.getElementById( 'journey' ).classList.contains( 'is-late' ), label: document.getElementById( 'journey' ).getAttribute( 'aria-label' ), time: window.__game.state.time, sunrise: window.__game.state.sunrise, progress: window.__game.state.progress } ) );
	bar( ! late.early && now.late && now.label === 'Running late', 'the strip with no steam from a third of the way', `${ now.late ? 'late' : 'on time' } at ${ Math.round( now.progress * 100 ) }% of the way, ${ now.time.toFixed( 0 ) } s of ${ now.sunrise.toFixed( 0 ) }; on time at the start: ${ ! late.early }`, 'on time at the start, then late' );
	await page.context().close();
}

console.log( '\nReduced motion' );
{
	const moved = [];
	for ( const still of [ true, false ] ) {
		const page = await open( [ 390, 844, 3 ], { still } );
		await page.waitForTimeout( 500 );
		const first = ( await state( page ) ).demo;
		await page.waitForTimeout( 700 );
		moved.push( ( await state( page ) ).demo - first );
		await page.context().close();
	}
	bar( moved[ 0 ] === 0 && moved[ 1 ] > 5, 'the picture on the title in 0.7 s, with reduced motion and without', `${ moved[ 0 ].toFixed( 0 ) } px and ${ moved[ 1 ].toFixed( 0 ) } px`, 'still, and moving' );
}

console.log( '\nA stored best that is not a number' );
{
	const read = [];
	for ( const junk of [ 'abc', '-5', '12.5', 'Infinity', '1e999', '1e21', '100000', '' ] ) {
		const page = await open( [ 390, 844, 3 ], { setup: `localStorage.setItem( 'mg-night-train-best', ${ JSON.stringify( junk ) } )` } );
		const kept = await page.evaluate( () => [ window.__game.state.best, document.getElementById( 'best-title' ).hidden ] );
		read.push( `${ junk || 'empty' } as ${ kept[ 0 ] }${ kept[ 1 ] ? '' : ' (shown)' }` );
		await page.context().close();
	}
	const good = await open( [ 390, 844, 3 ], { setup: `localStorage.setItem( 'mg-night-train-best', '412' )` } );
	const kept = ( await state( good ) ).best;
	await good.context().close();
	bar( read.every( ( line ) => line.endsWith( ' as 0' ) ) && kept === 412, 'what was read', `${ read.join( ', ' ) }; 412 as ${ kept }`, 'each as 0 and not shown; 412 as 412' );
}

console.log( '\nAll screens' );
bar( problems.length === 0, 'errors and warnings logged', problems.length ? problems.slice( 0, 3 ).join( ' | ' ) : 'none', 'none' );

if ( args.full ) {
	console.log( '\nA whole night, in real time, by taps alone' );
	const before = problems.length;
	const page = await open( SCREENS[ 0 ], { search: '' } );
	await page.tap( '#play' );
	const canvas = await box( page, '#game' );
	const height = SCREENS[ 0 ][ 1 ];
	const worth = ( sign ) => ( sign.startsWith( 'buffer' ) ? -1 : sign.includes( '+fork' ) ? 0 : sign.startsWith( 'station' ) ? 5 : sign.startsWith( 'coal' ) ? 4 : 1 );
	const started = Date.now();
	let taps = 0;
	for ( ;; ) {
		const now = await state( page );
		if ( now.mode !== 'playing' || Date.now() - started > 260000 ) {
			break;
		}
		// Read the next junction's signs once its gantry is on screen, and tap towards the best plain branch.
		const next = now.next;
		if ( next && next.gantryY > now.layout.sky * now.layout.pixel && ! now.dark ) {
			const best = next.signs.reduce( ( top, sign, way ) => ( worth( sign ) > worth( next.signs[ top ] ) ? way : top ), 0 );
			if ( best !== next.lever ) {
				await page.touchscreen.tap( canvas.left + canvas.width * ( best < next.lever ? 0.2 : 0.8 ), height - 50 );
				taps++;
			}
		}
		await page.waitForTimeout( 120 );
	}
	await page.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 8000 } ).catch( () => {} );
	const ended = await state( page );
	bar( ended.phase === 'arrived', 'the night ended', `${ ended.phase } after ${ ended.time.toFixed( 0 ) } s of play and ${ taps } taps, ${ ended.score } passengers, ${ ended.stats.stolen } taps stolen`, 'arrived' );
	bar( ended.time >= 160 && ended.time <= 200, 'the night took', `${ ended.time.toFixed( 0 ) } s`, '160 to 200 s' );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const kept = await page.evaluate( () => ( { best: window.__game.state.best, terminus: window.__game.state.terminus, tag: document.getElementById( 'best-title' ).textContent, hidden: document.getElementById( 'best-title' ).hidden } ) );
	bar( kept.best === ended.score && kept.terminus && ! kept.hidden, 'kept after a reload', `best ${ kept.best }, terminus ${ kept.terminus }, "${ kept.tag }"`, `best ${ ended.score }, terminus reached, shown on the title` );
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
