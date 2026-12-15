/**
 * Plays Snowball in a real browser, at the sizes of real phones, with real
 * fingers and keys, and fails if something is clipped, covered, an error
 * is logged or a finger does not do what it should.
 *
 * The other checks run headless in Node. This one cannot: what it checks is
 * where the browser puts boxes and what a finger on the glass does. It needs
 * the game served over HTTP and the playwright-core package with its own
 * Chromium (or --channel=chrome for the installed Chrome). The repository
 * does not depend on playwright-core, so say where it is:
 *
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core \
 *   node --experimental-default-type=module games/snowball/tools/check-browser.mjs --url=http://127.0.0.1:8793/games/snowball/
 *
 * The browser is always started muted, and every page it opens sends its
 * sound through a gain of zero before the speakers: nothing this check
 * does is heard, even if the browser's own mute fails.
 * --quick goes over one phone instead of five; --full adds a whole run.
 *
 * On each upright phone screen in SCREENS:
 *
 *   1. The title fits: the Play button is on screen and at least 48 CSS
 *      pixels tall, the picture is drawn inside its room and above the
 *      button, and the words say how for a finger.
 *   2. The HUD is inside the screen and no taller than the layout allows
 *      for, its pause button 48 by 48, its words at least 4.5 to 1 against
 *      the page's ground, on a solid band of that ground with the line of
 *      coaching. It shows the ball's size, which follows the ball,
 *      and says so in words and in the colour of danger when one more
 *      knock would break it.
 *   3. The slope ahead of the ball, under the HUD and its line of
 *      coaching, is as long as every gate needs to be read in time, the
 *      course fits from bank to bank, and the ball is drawn where it is.
 *   4. Every line of coaching fits its row on one line, at 15 px or more.
 *   5. No text on the playing screen or in a dialog is under 15 px, and
 *      every number is set in Jersey 10.
 *   6. A finger steers: the ball leans to where the thumb is, and follows
 *      it across; a second finger does nothing.
 *   7. The pause button, pressed by a second finger while the first
 *      steers, Escape and a hidden tab all pause, nothing moves on while
 *      paused, and a pause under a held finger lets go of it.
 *   8. A gate ahead has its sign drawn, on the screen, on its paper face,
 *      with digits at least 14 CSS pixels tall.
 *   9. The avalanche: it shows along the foot of the screen from the
 *      moment it sets off, however far behind, the HUD says so in the
 *      colour of danger, and a line says to keep rolling.
 *  10. A ball knocked under the least size breaks apart without an error,
 *      and the result says so. The result says which ending the size reached, with the size, the
 *      score and the best, fits on the screen with a button of 48 px; a
 *      press in its first moments does not start a new run, and one tap
 *      after that does, in under a second, with the ball back at its
 *      starting size.
 *  11. What is stored is not trusted: a best that is not a whole number
 *      in range reads as none, and a real one is shown on the title with
 *      the endings found.
 *
 * And once each:
 *
 *  12. On a phone lying down the note to turn the phone shows, and the
 *      Play button is in reach.
 *  13. On a desktop the words say keys, the arrow keys steer, and P
 *      pauses and goes on.
 *  14. With reduced motion asked for the game says so to itself, the title
 *      picture holds still, a knock does not shake the screen, and a run
 *      still plays. Without it, a knock does shake the screen.
 *  15. Sound: no audio context is made before the first tap; the music is
 *      off until it is asked for; the switches are remembered.
 *  16. The sepia look repaints the canvas in its own palette.
 *  17. Nothing is logged as an error or a warning, on any screen.
 *  18. With --full, a robot rolls a whole run in real time with a real
 *      finger, steering by what the screen shows, on whatever mountain
 *      the page picks: it must reach the village, rolling again up to
 *      three times if a mountain gets the better of it, see its ending,
 *      and find its best size and the ending there after a reload.
 *
 * To see that the check can fail, break the page on purpose: the check
 * rewrites the game's files as the browser asks for them. Each must end
 * with the failure named and exit code 1: see REWRITES and STYLES below,
 * and check-breaks.mjs, which runs every one of them.
 */

import { createRequire } from 'node:module';
import { createRun } from '../sim.js';
import { tryOut, PROFILES } from '../bot.js';
import { COURSE, STEP, ENDINGS, BALL } from '../rules.js';
import { DRAG } from '../input.js';
import { AHEAD_LEAST } from '../layout.js';
import { signReach } from '../render.js';

const MODES = [ 'squat', 'notitle', 'keyed', 'tiny', 'tallhud', 'faint', 'wordy', 'small', 'serif', 'fineprint', 'sizeless', 'unfragile', 'cramped', 'offball', 'mirror', 'twohands', 'cling', 'tabby', 'restless', 'clicky', 'unsigned', 'calm', 'mum', 'instant', 'slowgo', 'misnamed', 'fibber', 'smallresult', 'shortbtn', 'sunk', 'trusting', 'nobest', 'endless', 'noturn', 'keyless', 'ponly', 'shaky', 'steady', 'tinysign', 'samesign', 'nofound', 'roundup', 'liftall', 'highsign', 'bandless', 'unseenwall', 'leakyhook', 'stuckstill', 'shatter', 'eagersound', 'tuneful', 'tonedeaf', 'onelook', 'noisy', 'forgetful', 'unseen', 'uncounted', 'wrongend' ];
// The breaks that only a whole run shows up.
const WHOLE = [ 'forgetful', 'unseen', 'uncounted', 'wrongend' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const FULL = 'full' in args || WHOLE.includes( sabotage );
const BASE = args.url || 'http://127.0.0.1:8793/games/snowball/';
const SCREENS = [
	[ 390, 844, 3 ],
	[ 320, 568, 2 ],
	[ 360, 640, 3 ],
	[ 430, 932, 3 ],
	[ 320, 480, 2 ],
	// A small phone at one device pixel to a CSS pixel, where an art pixel is a single CSS pixel.
	[ 320, 568, 1 ],
];
if ( 'quick' in args ) {
	SCREENS.length = 1;
}
if ( args.screen ) {
	SCREENS.splice( 0, SCREENS.length, args.screen.split( 'x' ).map( Number ) );
}
const KEYS = { best: 'mg-snowball-best', score: 'mg-snowball-score', endings: 'mg-snowball-endings', played: 'mg-snowball-played' };
// The tallest the HUD may be, in CSS pixels: what check-input.mjs lays every screen out with.
const HUD = 58;

// Each break: a file of the game, and what to change in it as it is served; or a rule of CSS to add to the page.
const REWRITES = {
	keyed: [ 'game.js', "keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,", 'keys: true,' ],
	keyless: [ 'input.js', 'ArrowLeft: -1, KeyA: -1,', 'KeyA: -1,' ],
	wordy: [ 'rules.js', "avalanche: () => 'Avalanche! Keep rolling!',", "avalanche: () => 'An avalanche has broken loose behind you, so keep on rolling!'," ],
	sizeless: [ 'game.js', '		elements.size.textContent = size;', '' ],
	unfragile: [ 'game.js', "elements[ 'size-box' ].classList.toggle( 'is-fragile', fragile );", '' ],
	cramped: [ 'layout.js', 'PLACE = { ball: 0.74 }', 'PLACE = { ball: 0.44 }' ],
	offball: [ 'render.js', '	const cx = X( ball.x );', '	const cx = X( ball.x ) + 30;' ],
	mirror: [ 'input.js', 'mirror: false', 'mirror: true' ],
	twohands: [ 'input.js', 'twohands: false', 'twohands: true' ],
	cling: [ 'input.js', 'cling: false', 'cling: true' ],
	tabby: [ 'game.js', "document.addEventListener( 'visibilitychange', () => document.hidden && pause() );", '' ],
	restless: [ 'game.js', "if ( game.mode === 'title' || game.frozen || ! game.run ) {", "if ( game.mode === 'paused' ) {\n\t\tadvance( game.run );\n\t\tgame.run.events.length = 0;\n\t}\n\tif ( game.mode === 'title' || game.frozen || ! game.run ) {" ],
	clicky: [ 'game.js', "elements.pause.addEventListener( 'pointerup', ( event ) => {", "elements.pause.addEventListener( 'pointerupx', ( event ) => {" ],
	unsigned: [ 'render.js', "		if ( part.type === 'gap' ) {\n			const y = Y( part.s );", "		if ( part.type === 'gapx' ) {\n			const y = Y( part.s );" ],
	calm: [ 'game.js', "const label = chased ? 'Avalanche!' :", "const label = false ? 'Avalanche!' :" ],
	mum: [ 'game.js', "tell( 'avalanche', 3 );", '' ],
	instant: [ 'game.js', 'const DIALOG_GUARD = 600;', 'const DIALOG_GUARD = 0;' ],
	slowgo: [ 'game.js', 'const DIALOG_GUARD = 600;', 'const DIALOG_GUARD = 5000;' ],
	misnamed: [ 'game.js', "elements[ 'result-title' ].textContent = ending.title;", "elements[ 'result-title' ].textContent = 'The village';" ],
	fibber: [ 'game.js', "elements[ 'result-score' ].textContent = run.score;", "elements[ 'result-score' ].textContent = run.score + 1;" ],
	trusting: [ 'game.js', 'return kept !== null && /^\\d+$/.test( kept ) && Number.isInteger( value ) && value >= 0 && value <= most ? value : 0;', 'return kept === null ? 0 : value;' ],
	nobest: [ 'game.js', "	elements[ 'best-title' ].hidden = ! game.best;", "	elements[ 'best-title' ].hidden = true;" ],
	endless: [ 'sim.js', 'endless: false', 'endless: true' ],
	ponly: [ 'game.js', "} else if ( event.code === 'KeyP' && ! event.repeat && elements.paused.open ) {", '} else if ( false ) {' ],
	shaky: [ 'game.js', 'const still = () => stillness.matches ||', 'const still = () => false && stillness.matches ||' ],
	shatter: [ 'render.js', '				const at = event.at || { x: event.x, s: event.s + 1 };', '				const at = event.at;' ],
	stuckstill: [ 'game.js', "	if ( game.mode === 'playing' ) {\n		if ( game.autoplay ) {", "	if ( game.mode === 'playing' && ! still() ) {\n		if ( game.autoplay ) {" ],
	leakyhook: [ 'game.js', "const DEBUG = query.get( 'debug' ) === '1';", 'const DEBUG = true;' ],
	unseenwall: [ 'render.js', "	if ( view.avalanche && ( ! view.over || view.ended === 'buried' ) ) {", '	if ( false ) {' ],
	bandless: [ 'render.js', '	ctx.fillRect( 0, 0, width, layout.top );', '' ],
	liftall: [ 'input.js', "		document.addEventListener( name, ( event ) => steerTo( dragUp( drag, event.pointerId ) ) );", "		document.addEventListener( name, () => dragEnd( drag ) );" ],
	highsign: [ 'render.js', 'y - SIGN_AT.gap.lift, part.size,', 'y - SIGN_AT.gap.lift - 20, part.size,' ],
	roundup: [ 'sim.js', "run.finalSize = how === 'broke' ? Math.min( BALL.least - 1, Math.floor( run.ball.size ) ) : shown( run.ball.size );", 'run.finalSize = shown( run.ball.size );' ],
	tinysign: [ 'render.js', '	glyphScale = glyphFor( layout.pixel || 2 );', '	glyphScale = 1;' ],
	samesign: [ 'render.js', "	const face = most ? palette.paper : palette.volt;", '	const face = palette.volt;' ],
	steady: [ 'render.js', "				scene.shake = SHAKE.time;\n				scene.amp = clamp(", "				scene.shake = 0;\n				scene.amp = clamp(" ],
	eagersound: [ 'game.js', 'loop.start();', 'sound.tap();\nloop.start();' ],
	tuneful: [ 'audio.js', "musicOn = localStorage.getItem( MUSIC_KEY ) === '1';", "musicOn = localStorage.getItem( MUSIC_KEY ) !== '0';" ],
	tonedeaf: [ 'audio.js', "localStorage.setItem( MUSIC_KEY, musicOn ? '1' : '0' );", '' ],
	onelook: [ 'game.js', "onLook( () => {\n	palette = readPalette();", 'onLook( () => {' ],
	noisy: [ 'game.js', 'loop.start();', "console.warn( 'A warning, on purpose.' );\nloop.start();" ],
	forgetful: [ 'game.js', '		localStorage.setItem( key, value );', '' ],
	unseen: [ 'game.js', '		game.endings |= 1 << index;', '' ],
	wrongend: [ 'game.js', '		game.endings |= 1 << index;', '		game.endings |= 1;' ],
	uncounted: [ 'game.js', "game.assisted = DEBUG && ( query.has( 'seed' ) || game.autoplay );", 'game.assisted = DEBUG;' ],
};
const STYLES = {
	notitle: '#title-art { display: none; }',
	squat: '#play { min-height: 0 !important; height: 30px !important; padding-block: 0 !important; }',
	tiny: '#pause { width: 30px !important; height: 30px !important; min-width: 0 !important; min-height: 0 !important; }',
	tallhud: '.mg-hud { padding-top: 64px !important; }',
	faint: '.mg-hud .mg-stat__label { color: var(--haze) !important; }',
	small: '.sb-hint { font-size: 11px !important; }',
	serif: '.mg-num, .mg-stat__value { font-family: var(--font-body) !important; }',
	fineprint: '#paused p { font-size: 11px !important; }',
	smallresult: '#result .mg-stat__label { font-size: 11px !important; }',
	shortbtn: '.mg-dialog .mg-btn, .mg-dialog .mg-switch { min-height: 40px !important; height: 40px !important; }',
	sunk: '#result { margin-bottom: -220px !important; }',
	noturn: '.sb-turn { display: none !important; }',
	nofound: '#result .sb-found { display: none !important; }',
};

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
	if ( args.bars ) {
		console.log( `#bar\t${ ok ? 'ok' : 'FAIL' }\t${ label.replace( /\d+(\.\d+)?/g, '#' ) }` );
	}
	failures += ok ? 0 : 1;
};

// Muted, always: the person at this machine must not hear a check.
const browser = await chromium.launch( { ...( args.channel ? { channel: args.channel } : {} ), args: [ '--mute-audio' ] } );

/** Run in every page before the game: whatever is connected to the speakers goes through a gain of zero first. */
function silence() {
	const connect = AudioNode.prototype.connect;
	const quiet = new WeakMap();
	AudioNode.prototype.connect = function ( target, ...rest ) {
		if ( typeof AudioDestinationNode !== 'undefined' && target instanceof AudioDestinationNode ) {
			let gain = quiet.get( target );
			if ( ! gain ) {
				gain = target.context.createGain();
				gain.gain.value = 0;
				connect.call( gain, target );
				quiet.set( target, gain );
			}
			return connect.call( this, gain, ...rest );
		}
		return connect.call( this, target, ...rest );
	};
}
const problems = [];

async function open( [ width, height, ratio ], { search = '?debug=1&seed=7', setup, touch = true, still = false, context: given } = {} ) {
	const context = given || await browser.newContext( { viewport: { width, height }, deviceScaleFactor: ratio, hasTouch: touch, isMobile: touch, reducedMotion: still ? 'reduce' : 'no-preference' } );
	if ( ! given ) {
		await context.addInitScript( silence );
		if ( setup ) {
			await context.addInitScript( setup );
		}
		if ( REWRITES[ sabotage ] ) {
			const [ file, from, to ] = REWRITES[ sabotage ];
			await context.route( `**/snowball/${ file }*`, async ( route ) => {
				const response = await route.fetch();
				const body = await response.text();
				if ( ! body.includes( from ) ) {
					console.error( `--break=${ sabotage }: nothing to change in ${ file }` );
					process.exit( 2 );
				}
				await route.fulfill( { response, body: body.replace( from, to ) } );
			} );
		}
	}
	const page = await context.newPage();
	// Chrome's own complaint about this machine's sound card, word for word, is not the page's: the browser is muted and
	// may have no device at all. Anything else is.
	page.on( 'console', ( message ) => [ 'error', 'warning' ].includes( message.type() ) && ! /^The AudioContext encountered an error from the audio device or the WebAudio renderer\.$/.test( message.text() ) && problems.push( `${ width } by ${ height }: ${ message.text() }` ) );
	page.on( 'pageerror', ( error ) => problems.push( `${ width } by ${ height }: ${ error.message }` ) );
	await page.goto( BASE + search );
	if ( STYLES[ sabotage ] ) {
		await page.addStyleTag( { content: STYLES[ sabotage ] } );
	}
	await page.waitForFunction( () => window.__game );
	await page.evaluate( () => document.fonts.ready );
	await page.waitForTimeout( 500 );
	return page;
}

const state = ( page ) => page.evaluate( () => window.__game.state );
const box = ( page, selector ) => page.evaluate( ( query ) => {
	const rect = document.querySelector( query ).getBoundingClientRect();
	return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
}, selector );
const round = ( value ) => Math.round( value );

/** The colour the canvas shows at a place on the page, as "r g b". */
const pixel = ( page, x, y ) => page.evaluate( ( [ px, py ] ) => {
	const canvas = document.getElementById( 'game' );
	const rect = canvas.getBoundingClientRect();
	const scale = canvas.width / rect.width;
	const copy = new OffscreenCanvas( 1, 1 ).getContext( '2d', { willReadFrequently: true } );
	copy.drawImage( canvas, -Math.floor( ( px - rect.left ) * scale ), -Math.floor( ( py - rect.top ) * scale ) );
	return [ ...copy.getImageData( 0, 0, 1, 1 ).data ].slice( 0, 3 ).join( ' ' );
}, [ x, y ] );
/** A role of the palette as the page has it now, as "r g b". */
const role = ( page, name ) => page.evaluate( ( wanted ) => {
	const hex = getComputedStyle( document.documentElement ).getPropertyValue( `--${ wanted }` ).trim();
	return [ 1, 3, 5 ].map( ( from ) => parseInt( hex.slice( from, from + 2 ), 16 ) ).join( ' ' );
}, name );
/** The canvas as a short fingerprint, to tell whether two moments look the same. */
const picture = ( page ) => page.evaluate( () => {
	const canvas = document.getElementById( 'game' );
	const copy = new OffscreenCanvas( canvas.width, canvas.height ).getContext( '2d', { willReadFrequently: true } );
	copy.drawImage( canvas, 0, 0 );
	const data = copy.getImageData( 0, 0, canvas.width, canvas.height ).data;
	let sum = 0;
	for ( let index = 0; index < data.length; index += 7 ) {
		sum = ( sum * 31 + data[ index ] ) % 1000000007;
	}
	return sum;
} );

async function play( page, touch = true ) {
	if ( touch ) {
		await page.tap( '#play' );
	} else {
		await page.click( '#play' );
	}
	await page.waitForTimeout( 250 );
}

/** Fingers on the glass, by way of the browser's own input, so that two can be down at once. */
async function fingers( page ) {
	const session = await page.context().newCDPSession( page );
	const down = new Map();
	const send = ( type ) => session.send( 'Input.dispatchTouchEvent', { type, touchPoints: [ ...down ].map( ( [ id, [ x, y ] ] ) => ( { x, y, id } ) ) } );
	return {
		async land( id, x, y ) {
			down.set( id, [ x, y ] );
			await send( 'touchStart' );
		},
		async move( id, x, y, steps = 4 ) {
			const [ fromX, fromY ] = down.get( id );
			for ( let step = 1; step <= steps; step++ ) {
				down.set( id, [ fromX + ( ( x - fromX ) * step ) / steps, fromY + ( ( y - fromY ) * step ) / steps ] );
				await send( 'touchMove' );
				await page.waitForTimeout( 12 );
			}
		},
		// The browser is told which finger has lifted; the others stay down. Playwright's own Chromium takes a touchEnd
		// naming one finger of several and lifts only that one, which the bar after the second finger checks. A browser
		// that will not take it stops the check, saying why, rather than going on with the wrong fingers down.
		async lift( id ) {
			const [ x, y ] = down.get( id );
			down.delete( id );
			try {
				await session.send( 'Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [ { x, y, id } ] } );
			} catch ( error ) {
				throw new Error( `This browser will not lift one finger of several (${ error.message }). Run the check with Playwright's own Chromium.` );
			}
		},
		async clear() {
			down.clear();
			await session.send( 'Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] } ).catch( () => {} );
		},
	};
}

/** Where on the page a thumb goes to steer to a place across the course. */
const thumbFor = ( now, across ) => now.origin.left + ( now.layout.ox + COURSE.width / 2 + ( across - COURSE.width / 2 ) / DRAG.gain ) * now.layout.pixel;

console.log( `Snowball browser check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

for ( const screen of SCREENS ) {
	const [ width, height ] = screen;
	console.log( `\n${ width } by ${ height }` );
	let page = await open( screen );

	// 1. The title.
	const button = await box( page, '#play' );
	const art = await box( page, '#title-art' );
	const how = await page.evaluate( () => document.getElementById( 'how' ).textContent );
	bar( button.bottom <= height && button.top >= 0 && button.height >= 48, 'Play button', `${ round( button.height ) } px tall, bottom at ${ round( button.bottom ) }`, `at least 48 px, inside ${ height }` );
	const drawn = await state( page );
	const { picture: shown, pictureRoom: room } = drawn;
	const inRoom = shown && shown.height > 20 && shown.x >= room.x - 1 && shown.y >= room.y - 1 && shown.x + shown.width <= room.x + room.width + 1 && shown.y + shown.height <= room.y + room.height + 1;
	bar( ( inRoom || ( height < 500 && shown && shown.height === 0 ) ) && art.bottom <= button.top + 0.5, 'the picture on the title', shown && shown.height ? `${ shown.height } art px tall in a room of ${ room.height }, which ends ${ round( button.top - art.bottom ) } px above the Play button` : `not drawn, in a room ${ round( art.height ) } px tall`, 'drawn inside its room, clear of the Play button; on a screen under 500 px tall it may be left out' );
	bar( /^Drag/.test( how ), 'the title says how, for a finger', `"${ how.slice( 0, 28 ) }..."`, 'says Drag' );

	// 2. The HUD.
	await play( page );
	await page.evaluate( () => window.__game.freeze( true ) );
	let now = await state( page );
	const hud = await box( page, '#hud' );
	const pause = await box( page, '#pause' );
	bar( now.mode === 'playing' && hud.left >= 0 && pause.right <= width + 0.5 && pause.height >= 48 && pause.width >= 48 && pause.top >= 0, 'the HUD\'s pause button', `right edge ${ round( pause.right ) }, ${ round( pause.width ) } by ${ round( pause.height ) }`, `inside ${ width }, at least 48 by 48` );
	bar( hud.bottom - now.origin.top <= HUD + 0.5, 'how tall the HUD is', `${ ( hud.bottom - now.origin.top ).toFixed( 1 ) } px`, `at most ${ HUD } px, which every screen is laid out for` );
	const contrast = await page.evaluate( () => {
		const light = ( colour ) => {
			const [ red, green, blue ] = colour.match( /[\d.]+/g ).slice( 0, 3 ).map( ( value ) => {
				const part = value / 255;
				return part <= 0.03928 ? part / 12.92 : ( ( part + 0.055 ) / 1.055 ) ** 2.4;
			} );
			return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
		};
		const ground = getComputedStyle( document.body ).backgroundColor;
		return [ '.mg-hud .mg-stat__label', '#size', '#trip-label' ].map( ( query ) => {
			const [ high, low ] = [ light( getComputedStyle( document.querySelector( query ) ).color ), light( ground ) ].sort( ( a, b ) => b - a );
			return ( high + 0.05 ) / ( low + 0.05 );
		} );
	} );
	const band = [ await pixel( page, pause.left - 6, hud.top + 8 ), await pixel( page, width / 2, ( await box( page, '#notice' ) ).top + 11 ) ];
	const ground = await role( page, 'void' );
	bar( Math.min( ...contrast ) >= 4.5 && band.every( ( each ) => each === ground ), 'HUD words against the page\'s ground, and the band under the HUD and coaching painted that ground', `${ Math.min( ...contrast ).toFixed( 1 ) } to 1, rgb ${ band.join( ' and ' ) }`, 'at least 4.5 to 1, on a solid band of the page\'s own ground' );
	await page.evaluate( () => window.__game.size( 31 ) );
	await page.waitForTimeout( 80 );
	const grown = await state( page );
	await page.evaluate( () => window.__game.size( 7 ) );
	await page.waitForTimeout( 80 );
	const fragile = await page.evaluate( () => ( { on: document.getElementById( 'size-box' ).classList.contains( 'is-fragile' ), label: getComputedStyle( document.querySelector( '#size-box .mg-stat__label' ), '::after' ).content, colour: getComputedStyle( document.getElementById( 'size' ) ).color, danger: getComputedStyle( document.documentElement ).getPropertyValue( '--ember' ).trim() } ) );
	const ember = fragile.danger.replace( '#', '' ).match( /../g ).map( ( hex ) => parseInt( hex, 16 ) ).join( ', ' );
	bar( grown.sizeShown === '31' && fragile.on && /!/.test( fragile.label ) && fragile.colour === `rgb(${ ember })`, 'the size in the HUD, at 31 and at 7', `${ grown.sizeShown }; at 7 ${ fragile.on ? `marked "${ fragile.label.replace( /"/g, '' ).trim() }" in ${ fragile.colour }` : 'not marked' }`, 'follows the ball, and at 7 says ! in the colour of danger' );
	await page.evaluate( () => window.__game.size( 12 ) );
	await page.waitForTimeout( 80 );

	// 3. The slope.
	const notice = await box( page, '#notice' );
	now = await state( page );
	const ahead = ( now.layout.ballY * now.layout.pixel + now.origin.top - notice.bottom ) / now.layout.pixel;
	bar( now.layout.fits && ahead >= AHEAD_LEAST - 1 && now.layout.ox >= 0, 'the slope ahead of the ball, under the coaching', `${ round( ahead ) } units, the course ${ now.layout.ox >= 0 ? 'inside' : 'wider than' } the screen`, `at least ${ AHEAD_LEAST } units, the course inside the screen` );
	const middle = await pixel( page, now.ballAt.x - 1, now.ballAt.y - 1 );
	const whites = [ await role( page, 'paper' ), await role( page, 'mist' ) ];
	bar( whites.includes( middle ), 'the canvas where the ball is said to be', `rgb ${ middle }`, 'the paper or mist of the ball' );

	// 4. Every line of coaching on one line.
	const lines = await page.evaluate( () => {
		const hint = document.getElementById( 'hint' );
		const row = document.getElementById( 'notice' );
		const before = [ hint.textContent, hint.hidden ];
		hint.hidden = false;
		const found = window.__game.lines.map( ( line ) => {
			hint.textContent = line;
			const rect = hint.getBoundingClientRect();
			return { line, width: rect.width, height: rect.height, room: row.getBoundingClientRect().width, size: parseFloat( getComputedStyle( hint ).fontSize ) };
		} );
		[ hint.textContent, hint.hidden ] = before;
		return found;
	} );
	const widest = lines.reduce( ( most, each ) => ( each.width > most.width ? each : most ) );
	bar( lines.every( ( each ) => each.width <= each.room && each.height <= 22.5 && each.size >= 15 ), 'the longest line of coaching', `"${ widest.line.slice( 0, 30 ) }" is ${ round( widest.width ) } px in a row of ${ round( widest.room ) }, at ${ widest.size } px`, 'on one line, inside its row, at 15 px or more' );

	// 5. Sizes of type, and the face numbers are set in.
	const type = ( selector ) => page.evaluate( ( query ) => {
		const seen = [];
		for ( const element of document.querySelectorAll( query ) ) {
			const walker = document.createTreeWalker( element, NodeFilter.SHOW_TEXT );
			while ( walker.nextNode() ) {
				const text = walker.currentNode.textContent.trim();
				const parent = walker.currentNode.parentElement;
				const rect = parent.getBoundingClientRect();
				if ( ! text || ! rect.width || parent.closest( '[hidden], .sb-said' ) ) {
					continue;
				}
				const style = getComputedStyle( parent );
				seen.push( { text: text.slice( 0, 20 ), size: parseFloat( style.fontSize ), face: style.fontFamily.split( ',' )[ 0 ].replace( /"/g, '' ), digits: /\d/.test( text ) } );
			}
		}
		return seen;
	}, selector );
	const onScreen = await type( '#hud, #notice' );
	const least = onScreen.reduce( ( low, each ) => ( each.size < low.size ? each : low ), { size: 99 } );
	const digits = onScreen.filter( ( each ) => each.digits );
	bar( least.size >= 15 && digits.length >= 1 && digits.every( ( each ) => each.face === 'Jersey 10' ), 'the smallest type on the playing screen, and the face of its numbers', `${ least.size } px ("${ least.text }"); ${ digits.filter( ( each ) => each.face === 'Jersey 10' ).length } of ${ digits.length } in Jersey 10`, 'at least 15 px; every number in Jersey 10' );
	await page.keyboard.press( 'Escape' );
	// The dialog pops open over a few frames: it is measured once it has.
	await page.waitForTimeout( 600 );
	const inPause = await type( '#paused' );
	const leastPause = inPause.reduce( ( low, each ) => ( each.size < low.size ? each : low ), { size: 99 } );
	const switches = await page.evaluate( () => [ ...document.querySelectorAll( '#paused .mg-switch, #paused .mg-btn' ) ].map( ( each ) => each.getBoundingClientRect().height ) );
	bar( leastPause.size >= 15 && Math.min( ...switches ) >= 48, 'the pause dialog: its smallest type, and its switches and button', `${ leastPause.size } px ("${ leastPause.text }"), ${ round( Math.min( ...switches ) ) } px tall at the least`, 'at least 15 px, and 48 px' );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );

	// 6. A finger.
	await page.context().close();
	page = await open( screen );
	await play( page );
	const touch = await fingers( page );
	now = await state( page );
	const y = now.ballAt.y + 60;
	await touch.land( 1, thumbFor( now, 140 ), y );
	await page.waitForTimeout( 60 );
	let after = await state( page );
	await page.waitForTimeout( 600 );
	const rolled = await state( page );
	bar( Math.abs( after.target - 140 ) < 3 && rolled.x > now.x + 25, 'a thumb landing towards the right', `steers to ${ round( after.target ) }, and the ball goes from ${ round( now.x ) } to ${ round( rolled.x ) } in 0.6 s`, 'steers to 140, and the ball follows' );
	await touch.move( 1, thumbFor( now, 40 ), y, 6 );
	await page.waitForTimeout( 60 );
	after = await state( page );
	bar( Math.abs( after.target - 40 ) < 3, 'the thumb dragged across to the left', `steers to ${ round( after.target ) }`, 'steers to 40' );
	await touch.land( 2, thumbFor( now, 160 ), y - 80 );
	await touch.move( 2, thumbFor( now, 170 ), y - 60 );
	await page.waitForTimeout( 60 );
	after = await state( page );
	bar( Math.abs( after.target - 40 ) < 3, 'a second finger, landing and moving, while the first rests', `steers to ${ round( after.target ) }`, 'does nothing: still 40' );
	await touch.lift( 2 );
	// The second finger has lifted and the first is still down: it steers on.
	await touch.move( 1, thumbFor( now, 120 ), y, 4 );
	await page.waitForTimeout( 60 );
	after = await state( page );
	bar( Math.abs( after.target - 120 ) < 3 && after.dragging, 'the first finger, once the second has lifted', `${ after.dragging ? 'still down' : 'lifted too' }, steers to ${ round( after.target ) }`, 'still down, and steers to 120' );

	// 7. Pausing: a second finger on the pause button while the first steers, which brings no click with it.
	const pauseAt = await box( page, '#pause' );
	await touch.land( 3, pauseAt.left + pauseAt.width / 2, pauseAt.top + pauseAt.height / 2 );
	await page.waitForTimeout( 40 );
	await touch.lift( 3 );
	await page.waitForTimeout( 150 );
	const paused = await state( page );
	await page.waitForTimeout( 400 );
	const later = await state( page );
	bar( paused.mode === 'paused' && ! paused.dragging && Math.abs( later.s - paused.s ) < 0.01, 'the pause button, under a held finger', `${ paused.mode }, ${ paused.dragging ? 'still steering' : 'let go' }, the ball moved ${ ( later.s - paused.s ).toFixed( 2 ) } in 0.4 s`, 'paused, let go, nothing moves' );
	await touch.clear();
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const going = await state( page );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const escaped = await state( page );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	await page.evaluate( () => {
		Object.defineProperty( document, 'hidden', { configurable: true, get: () => true } );
		document.dispatchEvent( new Event( 'visibilitychange' ) );
	} );
	await page.waitForTimeout( 100 );
	const hidden = await state( page );
	bar( going.mode === 'playing' && escaped.mode === 'paused' && hidden.mode === 'paused', 'Escape goes on and pauses, and a hidden tab pauses', `${ going.mode }, ${ escaped.mode }, ${ hidden.mode }`, 'playing, paused, paused' );

	// 8. A gate's sign.
	await page.context().close();
	page = await open( screen );
	await play( page );
	await page.evaluate( () => window.__game.freeze( true ) );
	now = await state( page );
	// The first gap on this mountain, put a little way ahead of the ball.
	const gap = await page.evaluate( async () => {
		const { createPlan } = await import( './plan.js' );
		const plan = createPlan( window.__game.state.seed );
		const found = plan.parts.find( ( part ) => part.type === 'gap' );
		// Every opening in its row, each with its own sign.
		return found && { s: found.s, x0: found.x0, x1: found.x1, size: found.size, ids: plan.parts.filter( ( part ) => part.type === 'gap' && part.s === found.s ).map( ( part ) => part.id ) };
	} );
	await page.evaluate( ( [ s ] ) => window.__game.jump( s ), [ gap.s - 110 ] );
	await page.waitForTimeout( 120 );
	now = await state( page );
	const signs = now.signs.filter( ( each ) => each.type === 'gap' && gap.ids.includes( each.id ) );
	const signColour = signs[ 0 ] && await pixel( page, signs[ 0 ].face.x, signs[ 0 ].face.y );
	bar( signs.length && signs.every( ( each ) => each.y >= now.origin.top + now.layout.top * now.layout.pixel - 2 && each.x >= 0 && each.x + each.width <= width ) && signColour === await role( page, 'paper' ), `the sign of a gap ${ gap.size } wide, 110 ahead of the ball`, signs.length ? `${ signs.length } drawn, the first at ${ round( signs[ 0 ].x ) }, ${ round( signs[ 0 ].y ) } on rgb ${ signColour }` : 'not drawn', 'drawn on the screen below the coaching, on paper' );
	// And the sign stands no further above its gate than the fairness check allows for when it times how long it shows.
	const gateY = now.ballAt.y - ( gap.s - now.s ) * now.layout.pixel;
	const scale = signs.length ? Math.round( signs[ 0 ].glyph / now.layout.pixel / 5 ) : 2;
	const allowed = signReach( 'gap', scale ) * now.layout.pixel;
	const reach = signs.length ? Math.max( ...signs.map( ( each ) => gateY - each.y ) ) : Infinity;
	bar( reach <= allowed + now.layout.pixel, 'how far above its row a gap\'s sign reaches', `${ round( reach ) } CSS px`, `at most ${ round( allowed ) } px, as the fairness check times it` );
	const glyph = signs.length ? Math.min( ...signs.map( ( each ) => each.glyph ) ) : 0;
	bar( glyph >= 14, 'how tall the digits on a sign are', `${ glyph.toFixed( 1 ) } CSS px`, 'at least 14 px' );

	// 9. The avalanche.
	await page.evaluate( () => window.__game.freeze( false ) );
	const final = await page.evaluate( async () => {
		const { createPlan } = await import( './plan.js' );
		return createPlan( window.__game.state.seed ).zones[ 3 ].from;
	} );
	await page.evaluate( ( [ s ] ) => window.__game.jump( s, 90 ), [ final + 245 ] );
	await page.evaluate( () => window.__game.skip( 0.3 ) );
	await page.waitForTimeout( 120 );
	const chased = await page.evaluate( () => ( { label: document.getElementById( 'trip-label' ).textContent, colour: getComputedStyle( document.getElementById( 'trip-label' ) ).color, hint: document.getElementById( 'hint' ).hidden ? '' : document.getElementById( 'hint' ).textContent } ) );
	const behind = await state( page );
	const snow = [ await role( page, 'paper' ), await role( page, 'mist' ) ];
	const foot = [];
	for ( const share of [ 0.1, 0.3, 0.5, 0.7, 0.9 ] ) {
		foot.push( await pixel( page, width * share, behind.origin.top + ( behind.layout.height - 3 ) * behind.layout.pixel ) );
	}
	const snowy = foot.filter( ( each ) => snow.includes( each ) ).length;
	bar( behind.avalanche > 0 && snowy >= 3, 'the avalanche as it sets off', `${ round( behind.avalanche ) } units behind, ${ snowy } of 5 places along the foot of the screen snow`, 'its snow shows along the foot of the screen' );
	const danger = ( await role( page, 'ember' ) ).replace( / /g, ', ' );
	bar( /Avalanche/.test( chased.label ) && chased.colour === `rgb(${ danger })` && /Keep rolling/.test( chased.hint ), 'the HUD and the coaching with the avalanche behind', `"${ chased.label }" in ${ chased.colour }, "${ chased.hint }"`, 'says Avalanche in the colour of danger, and to keep rolling' );

	// 10. The result.
	const finish = ( await state( page ) ).finish;
	// A little over the giant's size, whatever it is set to.
	const giant = ENDINGS.at( -1 ).least + 2;
	await page.evaluate( ( [ s, size ] ) => {
		window.__game.size( size );
		window.__game.jump( s, 90 );
	}, [ finish - 20, giant ] );
	await page.evaluate( () => window.__game.skip( 6 ) );
	await page.waitForTimeout( 300 );
	now = await state( page );
	const result = await box( page, '#result' );
	const go = await box( page, '#result-go' );
	const words = await page.evaluate( () => ( { title: document.getElementById( 'result-title' ).textContent, size: document.getElementById( 'result-size' ).textContent, score: document.getElementById( 'result-score' ).textContent, note: document.getElementById( 'result-note' ).textContent } ) );
	bar( now.mode === 'result' && words.title === ENDINGS.at( -1 ).title && words.size === String( now.finalSize ) && words.score === String( now.score ), `the result of a run that reaches the village at size ${ giant }`, `${ now.mode }: "${ words.title }", size ${ words.size }, score ${ words.score }`, `"${ ENDINGS.at( -1 ).title }", with the size and score of the run` );
	const told = await page.evaluate( () => {
		const shown = [ 'result-note', 'result-brief' ].map( ( id ) => document.getElementById( id ) ).find( ( each ) => getComputedStyle( each ).display !== 'none' );
		const found = document.getElementById( 'result-found' );
		return { note: shown ? shown.textContent : '', whole: shown ? shown.scrollHeight <= shown.clientHeight + 1 && shown.scrollWidth <= shown.clientWidth + 1 : false, found: getComputedStyle( found ).display !== 'none' && found.getBoundingClientRect().height > 0 };
	} );
	bar( told.note && told.whole && told.found, 'the ending\'s words and the endings found, on the result', `"${ told.note.slice( 0, 34 ) }", ${ told.whole ? 'whole' : 'cut' }, endings found ${ told.found ? 'shown' : 'hidden' }`, 'the punchline whole, and the endings found shown' );
	bar( result.top >= 0 && result.bottom <= height + 0.5 && go.height >= 48 && go.bottom <= height, 'the result on the screen, and its button', `from ${ round( result.top ) } to ${ round( result.bottom ) }, the button ${ round( go.height ) } px`, `inside ${ height }, the button at least 48 px` );
	const inResult = await type( '#result' );
	const leastResult = inResult.reduce( ( low, each ) => ( each.size < low.size ? each : low ), { size: 99 } );
	const resultDigits = inResult.filter( ( each ) => each.digits );
	bar( leastResult.size >= 15 && resultDigits.every( ( each ) => each.face === 'Jersey 10' ), 'the result\'s smallest type, and its numbers', `${ leastResult.size } px ("${ leastResult.text }"), ${ resultDigits.filter( ( each ) => each.face === 'Jersey 10' ).length } of ${ resultDigits.length } in Jersey 10`, 'at least 15 px; every number in Jersey 10' );
	// A run that ends at another size has another ending.
	await page.evaluate( () => window.__game.dismiss() );
	await page.evaluate( () => window.__game.start() );
	const finish2 = ( await state( page ) ).finish;
	await page.evaluate( ( [ s ] ) => {
		window.__game.size( 14 );
		window.__game.jump( s, 90 );
		window.__game.skip( 6 );
	}, [ finish2 - 20 ] );
	await page.waitForTimeout( 300 );
	const small = await page.evaluate( () => document.getElementById( 'result-title' ).textContent );
	bar( small === ENDINGS[ 0 ].title, 'the result of a run that reaches the village at size 14', `"${ small }"`, `"${ ENDINGS[ 0 ].title }"` );
	// A run that breaks apart says so, and goes to pieces without an error.
	await page.evaluate( () => window.__game.dismiss() );
	await page.evaluate( () => window.__game.start() );
	const rock = await page.evaluate( async () => {
		const { createPlan } = await import( './plan.js' );
		return createPlan( window.__game.state.seed ).parts.find( ( part ) => part.type === 'rock' && part.s > 400 );
	} );
	const before = problems.length;
	await page.evaluate( ( [ s, x ] ) => {
		// 7.6, so that what is left after the knock, 5.7, would round up to the least size that holds together.
		window.__game.size( 7.6 );
		window.__game.jump( s - 30, x );
		window.__game.aim( x );
		window.__game.skip( 3 );
	}, [ rock.s, rock.x ] ).catch( ( error ) => problems.push( `${ width } by ${ height }: ${ error.message.split( '\n' )[ 0 ] }` ) );
	await page.waitForTimeout( 300 );
	const broken = await page.evaluate( () => ( { mode: window.__game.state.mode, ended: window.__game.state.ended, title: document.getElementById( 'result-title' ).textContent, size: Number( document.getElementById( 'result-size' ).textContent ), hud: Number( document.getElementById( 'size' ).textContent ) } ) );
	bar( broken.ended === 'broke' && broken.mode === 'result' && broken.title === 'Broke apart' && broken.size < BALL.least && broken.hud === broken.size && problems.length === before, 'a ball of size 7.6 run into a rock', `${ broken.ended || broken.mode }: "${ broken.title }" at size ${ broken.size }, the HUD ${ broken.hud }, ${ problems.length - before } errors`, `breaks apart, the result says so at a size under ${ BALL.least }, as does the HUD, and nothing is logged` );
	// A press in its first moments, then a tap.
	await page.evaluate( () => window.__game.dismiss() );
	await page.evaluate( () => window.__game.start() );
	const finish3 = ( await state( page ) ).finish;
	await page.evaluate( ( [ s ] ) => {
		window.__game.jump( s, 90 );
		window.__game.skip( 6 );
	}, [ finish3 - 20 ] );
	const shownAt = Date.now();
	// A result that never came is said in the bar, and the taps are not waited on for ever.
	const opened = ( await state( page ) ).mode === 'result';
	let early = { mode: 'no result' };
	let fresh = { mode: 'no result', size: 0 };
	let tapped = Date.now();
	if ( opened ) {
		await page.waitForTimeout( 250 );
		await page.tap( '#result-go', { timeout: 2000 } ).catch( () => {} );
		await page.waitForTimeout( 100 );
		early = await state( page );
		await page.waitForTimeout( Math.max( 0, 750 - ( Date.now() - shownAt ) ) );
		tapped = Date.now();
		// If the first tap went on, there is no result left to tap: that is for the bar to say, not to stop the check.
		await page.tap( '#result-go', { timeout: 2000 } ).catch( () => {} );
		await page.waitForFunction( () => window.__game.state.mode === 'playing', null, { timeout: 3000 } ).catch( () => {} );
		fresh = await state( page );
	}
	bar( opened && early.mode === 'result' && fresh.mode === 'playing' && Date.now() - tapped < 1000 && Math.round( fresh.size ) === 12, 'a tap on the result a quarter of a second after it shows, and one after that', opened ? `${ early.mode }, then ${ fresh.mode } in ${ Date.now() - tapped } ms at size ${ Math.round( fresh.size ) }` : 'no result came', 'stays, then a new run in under a second, at size 12' );
	await page.context().close();

	// 11. What is stored is not trusted.
	page = await open( screen, { search: '', setup: () => {
		try {
			localStorage.setItem( 'mg-snowball-best', 'twelve' );
			localStorage.setItem( 'mg-snowball-endings', '99' );
		} catch {}
	} } );
	const junk = await state( page );
	const junkTag = await page.evaluate( () => document.getElementById( 'best-title' ).hidden );
	await page.context().close();
	page = await open( screen, { search: '', setup: () => {
		try {
			localStorage.setItem( 'mg-snowball-best', '37' );
			localStorage.setItem( 'mg-snowball-endings', '5' );
		} catch {}
	} } );
	const kept = await page.evaluate( () => ( { tag: document.getElementById( 'best-title' ).hidden ? '' : document.getElementById( 'best-title' ).textContent, seen: document.querySelectorAll( '#title-ends svg.is-seen' ).length, shown: ! document.getElementById( 'title-ends' ).hidden } ) );
	bar( junk.best === 0 && junk.endings === 0 && junkTag, 'a stored best of "twelve" and endings of 99', `best ${ junk.best }, endings ${ junk.endings }, ${ junkTag ? 'nothing shown' : 'shown' }`, 'read as none' );
	bar( /37/.test( kept.tag ) && kept.seen === 2 && kept.shown, 'a stored best of 37 and two endings found', `"${ kept.tag }", ${ kept.seen } endings marked`, 'the best on the title, and two endings marked' );
	await page.context().close();
}

console.log( '\nOnce each' );

// 12. A phone lying down.
{
	const page = await open( [ 844, 390, 3 ] );
	const turn = await page.evaluate( () => getComputedStyle( document.querySelector( '.sb-turn' ) ).display );
	const button = await box( page, '#play' );
	bar( turn !== 'none' && button.bottom <= 390 && button.height >= 48, 'a phone lying down', `the note to turn it ${ turn === 'none' ? 'hidden' : 'shown' }, Play ${ round( button.height ) } px, bottom at ${ round( button.bottom ) }`, 'note shown, Play in reach' );
	await page.context().close();
}

// 13. A desktop.
{
	const page = await open( [ 1280, 800, 1 ], { touch: false } );
	const how = await page.evaluate( () => document.getElementById( 'how' ).textContent );
	await play( page, false );
	const before = await state( page );
	await page.keyboard.down( 'ArrowLeft' );
	await page.waitForTimeout( 500 );
	await page.keyboard.up( 'ArrowLeft' );
	const left = await state( page );
	await page.keyboard.down( 'ArrowRight' );
	await page.waitForTimeout( 700 );
	await page.keyboard.up( 'ArrowRight' );
	const right = await state( page );
	bar( /Left and Right/.test( how ) && left.x < before.x - 10 && right.x > left.x + 10, 'the arrow keys', `the words say "${ how.slice( 0, 20 ) }...", Left takes the ball from ${ round( before.x ) } to ${ round( left.x ) }, Right back to ${ round( right.x ) }`, 'words for keys; Left steers left, Right steers right' );
	await page.keyboard.press( 'KeyP' );
	await page.waitForTimeout( 120 );
	const paused = await state( page );
	await page.keyboard.press( 'KeyP' );
	await page.waitForTimeout( 120 );
	const going = await state( page );
	bar( paused.mode === 'paused' && going.mode === 'playing', 'P, and P again', `${ paused.mode }, then ${ going.mode }`, 'paused, then playing' );
	await page.context().close();
}

// 14. Reduced motion.
{
	const page = await open( [ 390, 844, 3 ], { still: true } );
	const first = await picture( page );
	await page.waitForTimeout( 500 );
	const second = await picture( page );
	const says = await state( page );
	await play( page );
	await page.evaluate( () => window.__game.freeze( true ) );
	const now = await state( page );
	// Put a rock right in front of the ball and see whether the screen shakes when it is hit.
	const rock = await page.evaluate( async () => {
		const { createPlan } = await import( './plan.js' );
		return createPlan( window.__game.state.seed ).parts.find( ( part ) => part.type === 'rock' && part.s > 400 );
	} );
	await page.evaluate( ( [ s, x ] ) => {
		window.__game.jump( s - 30, x );
		window.__game.aim( x );
	}, [ rock.s, rock.x ] );
	let thrown = 0;
	for ( let step = 0; step < 40; step++ ) {
		await page.evaluate( () => window.__game.skip( 1 / 60 ) );
		await page.waitForTimeout( 20 );
		const shake = ( await state( page ) ).shake;
		thrown = Math.max( thrown, Math.abs( shake.x ) + Math.abs( shake.y ) );
	}
	const hit = await state( page );
	void now;
	bar( says.still && first === second && hit.stats.hits >= 1 && thrown === 0, 'with reduced motion', `${ says.still ? 'known' : 'not known' }, the title ${ first === second ? 'still' : 'moving' }, ${ hit.stats.hits } knock, the screen thrown ${ thrown } px by it`, 'known, the title still, and a knock does not shake the screen' );
	await page.evaluate( () => window.__game.freeze( false ) );
	await page.waitForTimeout( 1000 );
	const rolling = await state( page );
	bar( rolling.mode === 'playing' && rolling.s > hit.s, 'a run with reduced motion', `${ rolling.mode }, the ball rolled ${ round( rolling.s - hit.s ) }`, 'still plays' );
	await page.context().close();
}

// And with motion, a knock does shake the screen.
{
	const page = await open( [ 390, 844, 3 ] );
	await play( page );
	await page.evaluate( () => window.__game.freeze( true ) );
	const rock = await page.evaluate( async () => {
		const { createPlan } = await import( './plan.js' );
		return createPlan( window.__game.state.seed ).parts.find( ( part ) => part.type === 'rock' && part.s > 400 );
	} );
	let shook = false;
	await page.evaluate( ( [ s, x ] ) => {
		window.__game.jump( s - 30, x );
		window.__game.aim( x );
	}, [ rock.s, rock.x ] );
	for ( let step = 0; step < 40 && ! shook; step++ ) {
		await page.evaluate( () => window.__game.skip( 1 / 60 ) );
		await page.waitForTimeout( 20 );
		const shake = ( await state( page ) ).shake;
		shook = Boolean( shake.x || shake.y );
	}
	bar( shook, 'a knock, with motion', shook ? 'shakes the screen' : 'leaves it still', 'shakes the screen' );
	await page.context().close();
}

// 15. Sound.
{
	const page = await open( [ 390, 844, 3 ], { search: '' } );
	const before = await state( page );
	await play( page );
	const after = await state( page );
	// And a page as a player opens it, with no help to be had from the hook: it plays.
	await page.waitForTimeout( 1200 );
	const plain = await page.evaluate( () => ( { debug: window.__game.debug, helped: typeof window.__game.skip, ...window.__game.state } ) );
	bar( ! plain.debug && plain.helped === 'undefined' && plain.mode === 'playing' && plain.s > after.s + 30 && ! plain.assisted, 'a page opened as a player opens it', `${ plain.mode }, the ball rolled ${ round( plain.s - after.s ) } in 1.2 s, ${ plain.debug ? 'with' : 'without' } the debug hook`, 'plays, rolling, with no debug hook' );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const switches = await page.evaluate( () => ( { music: document.getElementById( 'music' ).checked, rumble: document.getElementById( 'rumble' ).checked } ) );
	await page.click( '#music' );
	await page.click( '#rumble' );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	await page.waitForTimeout( 300 );
	const again = await page.evaluate( () => ( { music: document.getElementById( 'music' ).checked, rumble: document.getElementById( 'rumble' ).checked } ) );
	bar( ! before.awake && after.awake && ! switches.music && switches.rumble && again.music && ! again.rumble, 'sound before and after the first tap, and the switches', `${ before.awake ? 'awake' : 'asleep' } before, ${ after.awake ? 'awake' : 'asleep' } after; music ${ switches.music ? 'on' : 'off' } and rumble ${ switches.rumble ? 'on' : 'off' } at first, ${ again.music ? 'on' : 'off' } and ${ again.rumble ? 'on' : 'off' } after turning them and reloading`, 'asleep then awake; music off and rumble on, both remembered' );
	await page.context().close();
}

// 16. Sepia.
{
	const page = await open( [ 390, 844, 3 ] );
	await play( page );
	await page.evaluate( () => window.__game.freeze( true ) );
	const now = await state( page );
	// The band under the HUD, at the left edge, where nothing else is drawn.
	const at = [ now.origin.left + 2, now.origin.top + 2 ];
	const neon = await pixel( page, ...at );
	await page.evaluate( () => window.__game.look( 'sepia' ) );
	await page.waitForTimeout( 150 );
	const sepia = await pixel( page, ...at );
	const want = await role( page, 'void' );
	bar( neon !== sepia && sepia === want, 'the band under the HUD in the sepia look', `rgb ${ neon } in neon, rgb ${ sepia } in sepia`, `sepia's own void, rgb ${ want }` );
	await page.evaluate( () => window.__game.look( 'neon' ) );
	await page.context().close();
}

// 18. A whole run, by a robot with a real finger.
if ( FULL ) {
	console.log( '\nA whole run' );
	const context = await browser.newContext( { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } );
	await context.addInitScript( silence );
	if ( REWRITES[ sabotage ] ) {
		const [ file, from, to ] = REWRITES[ sabotage ];
		await context.route( `**/snowball/${ file }*`, async ( route ) => {
			const response = await route.fetch();
			const body = await response.text();
			await route.fulfill( { response, body: body.replace( from, to ) } );
		} );
	}
	// Reading the hook is allowed without help: this run counts, as a player's would. The page picks its own mountain, as
	// it does for a player, so the robot may meet one it cannot get down whole: it rolls again, up to three times, and
	// the bar asks for one run to the village. Each mountain it rolled is said, so a failed one can be replayed.
	let page = await open( [ 390, 844, 3 ], { search: '?debug=1', context } );
	await play( page );
	const touch = await fingers( page );
	let now = await state( page );
	const tries = [];
	for ( let attempt = 0; attempt < 3; attempt++ ) {
		if ( attempt ) {
			// Roll again, with a fresh tap once the result has been up long enough to take one.
			await page.waitForTimeout( 900 );
			await page.tap( '#result-go' );
			await page.waitForFunction( () => window.__game.state.mode === 'playing', null, { timeout: 5000 } ).catch( () => {} );
			now = await state( page );
		}
		// The robot lays the same mountain out from the seed the page shows, and keeps a copy of the ball in step with the screen.
		const mirror = createRun( { seed: now.seed } );
		const profile = PROFILES.average;
		let down = false;
		const began = Date.now();
		while ( now.mode === 'playing' && Date.now() - began < 260000 ) {
			Object.assign( mirror.ball, now.ball );
			mirror.time = now.time;
			mirror.taken = new Map( now.taken );
			const radius = now.size / 2;
			let best = -Infinity;
			let chosen = now.x;
			for ( let index = 0; index < 13; index++ ) {
				const place = COURSE.bank + radius + ( ( COURSE.width - 2 * COURSE.bank - 2 * radius ) * index ) / 12;
				const value = tryOut( mirror, place, profile, Math.round( 1.1 / STEP ) ) - Math.abs( place - now.target ) * 0.05;
				if ( value > best ) {
					best = value;
					chosen = place;
				}
			}
			const x = thumbFor( now, chosen );
			const y = now.ballAt.y + 90;
			if ( ! down ) {
				await touch.land( 1, x, y );
				down = true;
			} else {
				await touch.move( 1, x, y, 2 );
			}
			await page.waitForTimeout( 60 );
			now = await state( page );
		}
		await touch.clear();
		await page.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 15000 } ).catch( () => {} );
		now = await state( page );
		tries.push( `seed ${ now.seed }: ${ now.ended || now.mode }` );
		if ( now.ended === 'village' || now.mode !== 'result' ) {
			break;
		}
	}
	console.log( `    mountains rolled: ${ tries.join( '; ' ) }` );
	const title = await page.evaluate( () => document.getElementById( 'result-title' ).textContent );
	bar( now.mode === 'result' && now.ended === 'village' && ! now.assisted, 'a whole run by a robot with a real finger', `${ now.ended || now.mode } after ${ round( now.time ) } s, at size ${ now.finalSize }: "${ title }"`, 'reaches the village, and is counted' );
	await page.close();
	page = await open( [ 390, 844, 3 ], { search: '', context } );
	const after = await page.evaluate( () => ( { tag: document.getElementById( 'best-title' ).hidden ? '' : document.getElementById( 'best-title' ).textContent, seen: document.querySelectorAll( '#title-ends svg.is-seen' ).length, kept: localStorage.getItem( 'mg-snowball-endings' ) } ) );
	// The ending kept is the one this run reached, by its place in the list.
	const bit = String( 1 << ENDINGS.findIndex( ( ending ) => ending.key === now.ending ) );
	bar( now.ended === 'village' && after.tag.includes( String( now.finalSize ) ) && after.seen === 1 && after.kept === bit, 'after a reload', `"${ after.tag }", ${ after.seen } ending marked, kept as ${ after.kept }`, `best size ${ now.finalSize } on the title, and its ending, ${ now.ending }, kept as ${ bit }` );
	await context.close();
}

// 17. Nothing logged.
bar( ! problems.length, 'errors and warnings logged', problems.length ? `${ problems.length }: ${ problems[ 0 ] }` : 'none', 'none' );

await browser.close();
console.log( '' );
// Every bar has been weighed: a check that stopped part way never says so, and check-breaks does not count it.
if ( args.bars ) {
	console.log( '#done' );
}
if ( failures ) {
	console.log( `FAILED: ${ failures }` );
	process.exit( 1 );
}
console.log( 'All good.' );
