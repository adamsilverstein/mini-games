/**
 * Plays Night train in a real browser, at the sizes of real phones, with
 * real taps and keys, and fails if something is clipped, an error is logged
 * or a tap does not do what it should.
 *
 * The other checks run headless in Node. This one cannot: what it checks is
 * where the browser puts boxes and what a finger on the glass does. It needs
 * the game served over HTTP, Chrome installed, and the playwright-core
 * package, which the repository does not depend on, so say where it is:
 *
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core \
 *   node --experimental-default-type=module games/night-train/tools/check-browser.mjs --url=http://127.0.0.1:8749/games/night-train/
 *
 *   1. Nothing is logged as an error or a warning, on any screen.
 *   2. The title fits: the Play button is on screen and at least 48 CSS
 *      pixels tall, and the picture has room.
 *   3. Every screen shows at least VIEW.look art pixels of line ahead of the
 *      engine, below the sky: what the fairness check assumes.
 *   4. Every line of coaching and news fits across the narrowest screen.
 *   5. Through a whole night, sampled every two seconds, every junction's
 *      signs are wholly on the canvas.
 *   6. A finger on the left half sets the next junction left, on the right
 *      half right, and a finger on the arrow of a junction further up moves
 *      that one towards the side tapped.
 *      The arrow keys do the same, and Escape pauses.
 *   7. Buffers bring up a result that fits the screen, and one tap after it
 *      starts a new night in under a second.
 *   8. With --full, a robot that only reads the signs and taps the glass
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

const browser = await chromium.launch( { channel: 'chrome' } );

async function open( [ width, height, ratio ], search = '?debug=1&seed=7', setup ) {
	const context = await browser.newContext( { viewport: { width, height }, deviceScaleFactor: ratio, hasTouch: true, isMobile: true } );
	if ( setup ) {
		await context.addInitScript( setup );
	}
	const page = await context.newPage();
	page.problems = [];
	page.on( 'console', ( message ) => [ 'error', 'warning' ].includes( message.type() ) && page.problems.push( message.text() ) );
	page.on( 'pageerror', ( error ) => page.problems.push( error.message ) );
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

console.log( 'Night train browser check' );
const problems = [];

for ( const screen of SCREENS ) {
	const [ width, height ] = screen;
	const name = `${ width } by ${ height }`;
	console.log( `\n${ name }` );
	const page = await open( screen );

	const play = await box( page, '#play' );
	const art = await box( page, '#title-art' );
	bar( play.bottom <= height && play.top >= 0 && play.height >= 48, 'Play button', `${ Math.round( play.height ) } px tall, bottom at ${ Math.round( play.bottom ) }`, `at least 48 px, inside ${ height }` );
	bar( art.height >= 60 || height < 500, 'room for the picture on the title', `${ Math.round( art.height ) } px`, 'at least 60 px on a screen 500 px tall or more' );

	await page.tap( '#play' );
	await page.waitForTimeout( 300 );
	let now = await state( page );
	bar( now.mode === 'playing' && now.layout.ahead >= now.layout.need, 'line in view ahead of the engine', `${ now.layout.ahead } art px`, `at least ${ now.layout.need }` );
	const hud = await box( page, '#hud' );
	const pause = await box( page, '#pause' );
	bar( hud.right <= width + 0.5 && pause.right <= width + 0.5 && pause.height >= 48 && pause.width >= 48, 'HUD and its pause button', `right edge ${ Math.round( pause.right ) }, ${ Math.round( pause.width ) } by ${ Math.round( pause.height ) }`, `inside ${ width }, at least 48 by 48` );

	// Every line that can show under the sky, measured as the page sets it.
	const widest = await page.evaluate( () => {
		const hint = document.getElementById( 'hint' );
		const was = [ hint.textContent, hint.hidden ];
		hint.hidden = false;
		let most = 0;
		for ( const line of window.__game.lines ) {
			hint.textContent = line;
			const range = document.createRange();
			range.selectNodeContents( hint );
			most = Math.max( most, range.getBoundingClientRect().width );
		}
		[ hint.textContent, hint.hidden ] = was;
		return most;
	} );
	bar( widest <= width - 8, 'widest line of coaching or news', `${ Math.round( widest ) } px`, `at most ${ width - 8 } px` );

	// A finger on each half, then on a junction further up the line.
	await page.evaluate( () => window.__game.freeze( true ) );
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

	// On through the night: signs stay on the canvas, and a far junction can be tapped.
	let outside = 0;
	let seen = 0;
	let far = null;
	for ( let share = 0.03; share < 0.97; share += 0.012 ) {
		now = await page.evaluate( ( to ) => {
			window.__game.reach( to );
			return window.__game.state;
		}, share );
		if ( now.mode !== 'playing' ) {
			break;
		}
		for ( const junction of now.junctions ) {
			seen++;
			outside += junction.signs0 < 0 || junction.signs1 > canvas.width ? 1 : 0;
		}
		if ( ! far && share > 0.2 ) {
			const beyond = now.junctions.find( ( junction ) => junction.id !== now.next?.id && junction.y > now.layout.sky * now.layout.pixel + 30 && junction.y < now.layout.headY * now.layout.pixel - 60 );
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
	bar( far && far.after === far.want && far.next[ 0 ] === far.next[ 1 ], 'a finger on the arrow of a junction further up the line', far ? `its lever ${ far.before } to ${ far.after }, the next junction's ${ far.next[ 0 ] } to ${ far.next[ 1 ] }` : 'none found', 'its lever a notch towards the side tapped, the next junction untouched' );

	await page.evaluate( () => window.__game.freeze( false ) );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const paused = await page.evaluate( () => [ window.__game.state.mode, document.getElementById( 'paused' ).open ] );
	const pausedBox = await box( page, '#paused' );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 150 );
	bar( paused[ 0 ] === 'paused' && paused[ 1 ] && ( await state( page ) ).mode === 'playing' && pausedBox.top >= 0 && pausedBox.bottom <= height && pausedBox.left >= 0 && pausedBox.right <= width, 'Escape pauses, Enter goes on, and the dialog fits', `${ paused[ 0 ] }, ${ Math.round( pausedBox.width ) } by ${ Math.round( pausedBox.height ) }`, 'paused, inside the screen' );

	problems.push( ...page.problems.map( ( text ) => `${ name }: ${ text }` ) );
	await page.context().close();

	// Buffers, the result, and one tap to go again.
	const crash = await open( screen, '?debug=1&seed=7' );
	await crash.tap( '#play' );
	await crash.evaluate( () => window.__game.skip( 20 ) );
	await crash.waitForTimeout( 900 );
	const result = await box( crash, '#result' );
	const again = await box( crash, '#result-go' );
	const ended = await state( crash );
	bar( ended.mode === 'result' && result.top >= 0 && result.bottom <= height && result.left >= 0 && result.right <= width && again.height >= 48, 'the result after buffers', `${ ended.mode }, ${ Math.round( result.width ) } by ${ Math.round( result.height ) }, button ${ Math.round( again.height ) } px`, 'on screen, button at least 48 px' );
	const began = Date.now();
	await crash.touchscreen.tap( again.left + again.width / 2, again.top + again.height / 2 );
	await crash.waitForFunction( () => window.__game.state.mode === 'playing' && window.__game.state.time < 1, null, { timeout: 3000 } ).catch( () => {} );
	const restarted = await state( crash );
	bar( restarted.mode === 'playing' && restarted.time < 1 && Date.now() - began < 1000, 'one tap on the result', `${ restarted.mode } after ${ Date.now() - began } ms`, 'playing again inside a second' );
	problems.push( ...crash.problems.map( ( text ) => `${ name }: ${ text }` ) );
	await crash.context().close();
}

console.log( '\nAll screens' );
bar( problems.length === 0, 'errors and warnings logged', problems.length ? problems.slice( 0, 3 ).join( ' | ' ) : 'none', 'none' );

if ( args.full ) {
	console.log( '\nA whole night, in real time, by taps alone' );
	const page = await open( SCREENS[ 0 ], '' );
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
	bar( ended.phase === 'arrived', 'the night ended', `${ ended.phase } after ${ ended.time.toFixed( 0 ) } s of play and ${ taps } taps, ${ ended.score } passengers`, 'arrived' );
	bar( ended.time >= 160 && ended.time <= 200, 'the night took', `${ ended.time.toFixed( 0 ) } s`, '160 to 200 s' );
	const dialog = await box( page, '#result' );
	bar( dialog.bottom <= height && dialog.top >= 0, 'the terminus result fits', `${ Math.round( dialog.top ) } to ${ Math.round( dialog.bottom ) }`, `inside ${ height }` );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const kept = await page.evaluate( () => ( { best: window.__game.state.best, terminus: window.__game.state.terminus, tag: document.getElementById( 'best-title' ).textContent, hidden: document.getElementById( 'best-title' ).hidden } ) );
	bar( kept.best === ended.score && kept.terminus && ! kept.hidden, 'kept after a reload', `best ${ kept.best }, terminus ${ kept.terminus }, "${ kept.tag }"`, `best ${ ended.score }, terminus reached, shown on the title` );
	bar( page.problems.length === 0, 'errors and warnings logged', page.problems.length ? page.problems[ 0 ] : 'none', 'none' );
	await page.context().close();
}

await browser.close();
console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
