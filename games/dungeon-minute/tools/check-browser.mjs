/**
 * Plays Dungeon minute in a real browser, at the sizes of real phones,
 * with real fingers and keys, and fails if something is clipped, covered,
 * an error is logged or a swipe does not do what it should.
 *
 * The other checks run headless in Node. This one cannot: what it checks is
 * where the browser puts boxes and what a finger on the glass does. It needs
 * the game served over HTTP and the playwright-core package with its own
 * Chromium (or --channel=chrome for the installed Chrome). The repository
 * does not depend on playwright-core, so say where it is:
 *
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core \
 *   node --experimental-default-type=module games/dungeon-minute/tools/check-browser.mjs --url=http://127.0.0.1:8770/games/dungeon-minute/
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
 *      the page's ground. It shows three hearts, and a hollow one for each
 *      that is lost. The foot of the screen is no taller than allowed for
 *      and its two pockets are at least 48 by 48, inside the screen.
 *   3. The whole floor is below the HUD and above the line of coaching,
 *      which sits straight under it and clear of the pockets.
 *   4. Every line of coaching fits its row on one line, at 15 px or more.
 *   5. No text on the playing screen or in a dialog is under 15 px, and
 *      every number is set in Jersey 10.
 *   6. A finger does what it should: a swipe moves the hero one tile that
 *      way, while the finger is still down; a swipe held runs on; a tap
 *      waits a turn, and is seen to; a second finger does nothing. A step is drawn in
 *      under a tenth of a second.
 *   7. A pocket: what is in it is drawn in its button and named to a
 *      screen reader, and a tap on it uses it. A swipe that starts on
 *      it, full or empty, moves the hero and spends nothing.
 *   8. The clock waits for the first swipe, says Ready while it does, and
 *      then runs. The pause
 *      button, Escape and a hidden tab all pause, nothing moves on while
 *      paused, and a pause under a held finger lets go of it.
 *   9. The last ten seconds: the clock turns to the colour of danger and
 *      pulses without its digits ever being hidden, a frame round the
 *      screen, closed along the top, beats in ember, and a line says to
 *      hurry.
 *  10. The result says how the run ended, with its depth, gold, score and
 *      best, fits on the screen with a button of 48 px; a press in its
 *      first moments does not start a new run, and one tap after that
 *      does, in under a second, with the clock back at 60.
 *  11. What is stored is not trusted: a best that is not a whole number
 *      in range reads as none, and a real one is shown on the title.
 *      Banked gold unlocks the thief and the knight, the choice is kept,
 *      and each plays as it should. The choice is offered again on the
 *      result, where the next run starts.
 *
 * And once each:
 *
 *   -   A run a slime ends says Out of hearts and what got the hero; on a
 *       short phone, where the note has no room, the title says it. A
 *       sword in hand is marked beside the hearts.
 *   -   Taps before the first swipe take no turn and do not start the
 *       clock, and two of them bring back the line that says how to move.
 *  12. On a phone lying down the floor still fits, the note to turn the
 *      phone shows, and the Play button is in reach.
 *  13. On a desktop the words say keys, the arrow keys move and run when
 *      held, Space waits, 1 uses a pocket, P pauses and goes on, and a
 *      mouse dragged across the floor is a swipe.
 *  14. With reduced motion asked for the game says so to itself, the title
 *      picture and the lit edges hold still, and a run still plays.
 *  15. Sound: no audio context is made before the first tap; the music is
 *      off until it is asked for; the switches are remembered.
 *  16. The sepia look repaints the floor in its own palette.
 *  17. Nothing is logged as an error or a warning, on any screen.
 *  18. With --full, a robot that only reads what the screen shows and
 *      swipes a real finger plays one whole run in real time: it must get
 *      down at least two floors, see the run end, and find its best score
 *      and its banked gold there after a reload.
 *
 * To see that the check can fail, break the page on purpose: the check
 * rewrites the game's files as the browser asks for them. Each must end
 * with the failure named and exit code 1: see REWRITES and STYLES below,
 * and check-breaks.mjs, which runs every one of them.
 */

import { createRequire } from 'node:module';
import { createBot, decide } from '../bot.js';

const MODES = [ 'squat', 'notitle', 'keyed', 'tiny', 'tallhud', 'faint', 'heartless', 'tinyslot', 'tallfoot', 'lowfloor', 'farnotice', 'wordy', 'small', 'serif', 'fineprint', 'mirror', 'lazy', 'double', 'slowdraw', 'nohold', 'notap', 'noflick', 'silentwait', 'tapstart', 'untold', 'twohands', 'deafslot', 'grabby', 'blankslot', 'unnamed', 'eager', 'unready', 'stopped', 'tabby', 'restless', 'cling', 'clicky', 'calm', 'blinky', 'edgeless', 'openframe', 'slowdoor', 'mum', 'sunk', 'highresult', 'instant', 'slowgo', 'fibber', 'bestless', 'smallresult', 'misnamed', 'blameless', 'plural', 'seedbest', 'curt', 'unarmed', 'trusting', 'nobest', 'gift', 'miser', 'nochoice', 'resultpick', 'widepick', 'widetitle', 'rebuilt', 'noenter', 'pipless', 'mutekill', 'shortbtn', 'impatient', 'amnesia', 'squire', 'honest', 'noturn', 'deaf', 'nowait', 'keyless', 'ponly', 'nokeyhold', 'fenced', 'shaky', 'eagersound', 'tuneful', 'tonedeaf', 'onelook', 'noisy', 'forgetful', 'bankrupt', 'doorjam', 'plainbest', 'unchosen' ];
// The breaks that only a whole run shows up.
const WHOLE = [ 'forgetful', 'bankrupt', 'doorjam', 'plainbest', 'unchosen' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const FULL = 'full' in args || WHOLE.includes( sabotage );
const BASE = args.url || 'http://127.0.0.1:8770/games/dungeon-minute/';
const SCREENS = [
	[ 390, 844, 3 ],
	[ 320, 568, 2 ],
	[ 360, 640, 3 ],
	[ 430, 932, 3 ],
	[ 320, 480, 2 ],
];
// With --quick only the first screen is gone over, and then everything that is checked once: enough to see a break noticed.
if ( 'quick' in args ) {
	SCREENS.length = 1;
}
// --screen=320x568x2 goes over that screen alone.
if ( args.screen ) {
	SCREENS.splice( 0, SCREENS.length, args.screen.split( 'x' ).map( Number ) );
}
const KEYS = { best: 'mg-dungeon-minute-best', depth: 'mg-dungeon-minute-depth', bank: 'mg-dungeon-minute-bank', hero: 'mg-dungeon-minute-hero', played: 'mg-dungeon-minute-played' };
// The tallest the HUD and the foot may be, in CSS pixels: what check-input.mjs lays every screen out with.
const HUD = 58;
const FOOT = 60;

// Each break: a file of the game, and what to change in it as it is served; or a rule of CSS to add to the page.
const REWRITES = {
	keyed: [ 'game.js', "keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,", 'keys: true,' ],
	keyless: [ 'game.js', "keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,", 'keys: false,' ],
	heartless: [ 'game.js', "#${ lost ? 'heart-empty' : 'heart' }", '#heart' ],
	lowfloor: [ 'layout.js', 'SAG = { drop: 0, share: 3 }', 'SAG = { drop: 200, share: 3 }' ],
	wordy: [ 'rules.js', "door: () => 'Got the key! Now the door.',", "door: () => 'You have picked up the key, so now make your way over to the door in the wall.'," ],
	mirror: [ 'input.js', 'mirror: false', 'mirror: true' ],
	lazy: [ 'input.js', 'lazy: false', 'lazy: true' ],
	double: [ 'input.js', "					hold( run(), null );\n					press( run(), way );", "					hold( run(), null );\n					press( run(), way );\n					setTimeout( () => press( run(), way ), 120 );" ],
	slowdraw: [ 'render.js', 'export const MOVE = 0.08;', 'export const MOVE = 0.4;' ],
	nohold: [ 'input.js', 'holdAfter: 0.2,', 'holdAfter: 9,' ],
	notap: [ 'input.js', "return late || flicked || ( tapped ? 'wait' : null );", 'return late || flicked || null;' ],
	noflick: [ 'input.js', 'noflick: false', 'noflick: true' ],
	silentwait: [ 'game.js', "pop( event.x, event.y, '...', 'wait' );", '' ],
	tapstart: [ 'sim.js', 'tapstart: false', 'tapstart: true' ],
	untold: [ 'game.js', "tell( 'move', 3.2 );", '' ],
	twohands: [ 'input.js', 'twohands: false', 'twohands: true' ],
	deafslot: [ 'input.js', "const slot = event.target?.closest?.( '[data-pocket]' );", 'const slot = null;' ],
	grabby: [ 'input.js', 'grabby: false', 'grabby: true' ],
	blankslot: [ 'render.js', '		const item = run.slots[ index ];\n		if ( item ) {', '		const item = run.slots[ index ];\n		if ( item && false ) {' ],
	unnamed: [ 'game.js', "`Pocket ${ index + 1 }: ${ item ? NAMES[ item ] : 'empty' }`", '`Pocket ${ index + 1 }`' ],
	eager: [ 'sim.js', 'started: SIM.eager,', 'started: true,' ],
	unready: [ 'game.js', "const label = run.started ? 'Time' : 'Ready';", "const label = 'Time';" ],
	stopped: [ 'sim.js', 'run.time -= STEP;', 'run.time -= 0;' ],
	tabby: [ 'game.js', "document.addEventListener( 'visibilitychange', () => document.hidden && pause() );", '' ],
	restless: [ 'game.js', "if ( game.mode === 'title' || game.frozen || ! game.run ) {", "if ( game.mode === 'paused' ) {\n\t\tadvance( game.run );\n\t\tgame.run.events.length = 0;\n\t}\n\tif ( game.mode === 'title' || game.frozen || ! game.run ) {" ],
	cling: [ 'input.js', 'cling: false', 'cling: true' ],
	clicky: [ 'game.js', "elements.pause.addEventListener( 'pointerup', ( event ) => {", "elements.pause.addEventListener( 'pointerupx', ( event ) => {" ],
	calm: [ 'game.js', "elements[ 'clock-box' ].classList.toggle( 'is-low', low );", "elements[ 'clock-box' ].classList.toggle( 'is-low', false );" ],
	edgeless: [ 'render.js', 'if ( low && ! run.over ) {', 'if ( false ) {' ],
	openframe: [ 'render.js', '		ctx.fillRect( 0, layout.top, layout.width, wide );', '' ],
	slowdoor: [ 'render.js', 'leave: 0.08,', 'leave: 0.6,' ],
	mum: [ 'game.js', "tell( 'hurry', 1.6 );", '' ],
	instant: [ 'game.js', 'const DIALOG_GUARD = 500;', 'const DIALOG_GUARD = 0;' ],
	slowgo: [ 'game.js', 'const DIALOG_GUARD = 500;', 'const DIALOG_GUARD = 5000;' ],
	fibber: [ 'game.js', "elements[ 'result-score' ].textContent = score;", "elements[ 'result-score' ].textContent = score + 1;" ],
	bestless: [ 'game.js', "elements[ 'result-gap' ].hidden = false;", "elements[ 'result-gap' ].hidden = true;" ],
	misnamed: [ 'game.js', 'ENDINGS[ run.ended ] || ENDINGS.time', "'The end'" ],
	blameless: [ 'game.js', "`${ culprit( run.cause ) } got you on floor ${ run.depth }, with", "`Out of hearts on floor ${ run.depth }, with" ],
	plural: [ 'game.js', "${ Math.ceil( run.time ) === 1 ? 'second' : 'seconds' } left.`", 'seconds left.`' ],
	seedbest: [ 'game.js', ": ! before ? 'First best!' :", ": ! before && beaten ? 'First best!' :" ],
	curt: [ 'game.js', "run.ended === 'hearts' && short.matches ? `${ culprit( run.cause ) } got you` : ending", 'ending' ],
	unarmed: [ 'game.js', "elements.sword.toggleAttribute( 'hidden', ! armed );", '' ],
	trusting: [ 'game.js', "return kept !== null && /^\\d+$/.test( kept ) && Number.isInteger( value ) && value >= 0 && value <= most ? value : 0;", 'return kept === null ? 0 : value;' ],
	nobest: [ 'game.js', "elements[ 'best-title' ].hidden = false;", "elements[ 'best-title' ].hidden = true;" ],
	gift: [ 'rules.js', 'every: 3, gold: 100,', 'every: 3, gold: 0,' ],
	resultpick: [ 'game.js', "if ( event.target.closest( 'button, label, input, fieldset' ) ) {", "if ( event.target.closest( 'button' ) ) {" ],
	rebuilt: [ 'game.js', "		if ( box.dataset.heroes !== open.join() ) {", '		if ( true ) {' ],
	noenter: [ 'game.js', "	if ( event.code === 'Enter' && game.mode === 'title' ) {", '	if ( false ) {' ],
	pipless: [ 'render.js', '		if ( monster.hp > 1 && monster.awake ) {', '		if ( false ) {' ],
	mutekill: [ 'game.js', "there was no need of.\n				pop( event.x, event.y, `+${ event.worth }s`, 'time' );", 'there was no need of.' ],
	impatient: [ 'audio.js', 'WAKE = { wait: 0.3 }', 'WAKE = { wait: 0 }' ],
	miser: [ 'rules.js', 'sword: true, gold: 300,', 'sword: true, gold: 3000,' ],
	nowait: [ 'input.js', "Space: 'wait', Period: 'wait',", "Period: 'wait'," ],
	doorjam: [ 'sim.js', 'if ( hero.key || SIM.keyfree ) {', 'if ( SIM.keyfree ) {' ],
	amnesia: [ 'game.js', 'write( KEYS.hero, name );', '' ],
	squire: [ 'rules.js', 'keys: 0, sword: true,', 'keys: 0, sword: false,' ],
	honest: [ 'rules.js', "thief: { name: 'Thief', hearts: 3, keys: 1,", "thief: { name: 'Thief', hearts: 3, keys: 0," ],
	deaf: [ 'input.js', "ArrowRight: 'right', KeyD: 'right',", "KeyD: 'right'," ],
	ponly: [ 'game.js', "} else if ( event.code === 'KeyP' && ! event.repeat && elements.paused.open ) {", '} else if ( false ) {' ],
	nokeyhold: [ 'input.js', 'keys.set( event.code, now() );', '' ],
	fenced: [ 'input.js', "for ( const way of swipeMove( swipe, event.pointerId, at( report ), now() ) ) {", "for ( const way of event.pointerType === 'mouse' ? [] : swipeMove( swipe, event.pointerId, at( report ), now() ) ) {" ],
	shaky: [ 'game.js', 'const still = () => stillness.matches ||', 'const still = () => false && stillness.matches ||' ],
	eagersound: [ 'game.js', 'loop.start();', 'sound.tap();\nloop.start();' ],
	tuneful: [ 'audio.js', "musicOn = localStorage.getItem( MUSIC_KEY ) === '1';", "musicOn = localStorage.getItem( MUSIC_KEY ) !== '0';" ],
	tonedeaf: [ 'audio.js', "localStorage.setItem( MUSIC_KEY, musicOn ? '1' : '0' );", '' ],
	onelook: [ 'game.js', "onLook( () => {\n	palette = readPalette();", 'onLook( () => {' ],
	noisy: [ 'game.js', 'loop.start();', "console.warn( 'A warning, on purpose.' );\nloop.start();" ],
	forgetful: [ 'game.js', 'localStorage.setItem( key, value );', '' ],
	unchosen: [ 'game.js', '		game.hero = fresh;\n		write( KEYS.hero, fresh );', '' ],
	plainbest: [ 'game.js', ": ! before ? 'First best!' :", ': false ? 0 :' ],
	bankrupt: [ 'game.js', 'game.bank = Math.min( 999999, game.bank + run.gold );', '' ],
};
const STYLES = {
	notitle: '#title-art { display: none; }',
	squat: '#play { min-height: 0 !important; height: 30px !important; padding-block: 0 !important; }',
	tiny: '#pause { width: 30px !important; height: 30px !important; min-width: 0 !important; min-height: 0 !important; }',
	tallhud: '.mg-hud { padding-top: 64px !important; }',
	faint: '.mg-hud .mg-stat__label { color: var(--haze) !important; }',
	tinyslot: '.dm-slot { width: 36px !important; height: 36px !important; }',
	tallfoot: '.dm-foot { height: 110px !important; }',
	farnotice: '.dm-notice { top: auto !important; bottom: 60px !important; }',
	small: '.dm-hint { font-size: 11px !important; }',
	serif: '.mg-num, .mg-stat__value { font-family: var(--font-body) !important; }',
	fineprint: '#paused p { font-size: 11px !important; }',
	blinky: '.dm-clock.is-low .mg-stat__value { animation: mg-blink 500ms steps(1, end) infinite !important; }',
	sunk: '#result { margin-bottom: -220px !important; }',
	nochoice: '#result-heroes { display: none !important; }',
	widetitle: '#heroes label { min-width: 90px !important; }',
	widepick: '#result .dm-heroes label { flex: none !important; min-width: 84px !important; } #result.has-heroes .dm-next { grid-template-columns: none !important; }',
	shortbtn: '.mg-dialog .mg-btn, .mg-dialog .mg-switch { min-height: 40px !important; height: 40px !important; }',
	highresult: '#result { margin-bottom: 200px !important; }',
	smallresult: '#result .mg-stat__label { font-size: 11px !important; }',
	noturn: '.dm-turn { display: none !important; }',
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

// Muted, always: the person at this machine must not hear a check. Playwright's own Chromium unless --channel=chrome asks for
// the installed Chrome, which on some machines quits by itself half a minute after it is started this way.
const browser = await chromium.launch( { ...( args.channel ? { channel: args.channel } : {} ), args: [ '--mute-audio' ] } );
browser.on( 'disconnected', () => failures && console.error( 'The browser went away.' ) );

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

async function open( [ width, height, ratio ], { search = '?debug=1&seed=7', setup, touch = true, still = false } = {} ) {
	const context = await browser.newContext( { viewport: { width, height }, deviceScaleFactor: ratio, hasTouch: touch, isMobile: touch, reducedMotion: still ? 'reduce' : 'no-preference' } );
	await context.addInitScript( silence );
	if ( setup ) {
		await context.addInitScript( setup );
	}
	if ( REWRITES[ sabotage ] ) {
		const [ file, from, to ] = REWRITES[ sabotage ];
		await context.route( `**/dungeon-minute/${ file }`, async ( route ) => {
			const response = await route.fetch();
			const body = await response.text();
			if ( ! body.includes( from ) ) {
				console.error( `--break=${ sabotage }: nothing to change in ${ file }` );
				process.exit( 2 );
			}
			await route.fulfill( { response, body: body.replace( from, to ) } );
		} );
	}
	const page = await context.newPage();
	// Chrome's own complaint about this machine's sound card is not the page's: the browser is muted and may have no device at all.
	page.on( 'console', ( message ) => [ 'error', 'warning' ].includes( message.type() ) && ! /audio device or the WebAudio renderer/.test( message.text() ) && problems.push( `${ width } by ${ height }: ${ message.text() }` ) );
	page.on( 'pageerror', ( error ) => problems.push( `${ width } by ${ height }: ${ error.message }` ) );
	await page.goto( BASE + search );
	if ( STYLES[ sabotage ] ) {
		await page.addStyleTag( { content: STYLES[ sabotage ] } );
	}
	await page.waitForFunction( () => window.__game );
	await page.waitForTimeout( 400 );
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
	// Read from a copy made for reading, so that the game's own canvas is left as it is.
	const copy = new OffscreenCanvas( 1, 1 ).getContext( '2d', { willReadFrequently: true } );
	copy.drawImage( canvas, -Math.floor( ( px - rect.left ) * scale ), -Math.floor( ( py - rect.top ) * scale ) );
	return [ ...copy.getImageData( 0, 0, 1, 1 ).data ].slice( 0, 3 ).join( ' ' );
}, [ x, y ] );
/** A role of the palette as the page has it now, as "r g b". */
const role = ( page, name ) => page.evaluate( ( wanted ) => {
	const hex = getComputedStyle( document.documentElement ).getPropertyValue( `--${ wanted }` ).trim();
	return [ 1, 3, 5 ].map( ( from ) => parseInt( hex.slice( from, from + 2 ), 16 ) ).join( ' ' );
}, name );

/** Starts a run. */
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
		async lift( id ) {
			// The browser is told which finger has lifted; the others stay down.
			const [ x, y ] = down.get( id );
			down.delete( id );
			await session.send( 'Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [ { x, y, id } ] } );
		},
		async clear() {
			down.clear();
			await session.send( 'Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] } ).catch( () => {} );
		},
	};
}

const WAYS = { up: [ 0, -1 ], right: [ 1, 0 ], down: [ 0, 1 ], left: [ -1, 0 ] };
/** How many tiles of bare floor lie one way from the hero, as the screen shows them. */
function clearWay( now, way ) {
	const [ dx, dy ] = WAYS[ way ];
	const { floor } = now;
	let count = 0;
	for ( let x = now.at.x + dx, y = now.at.y + dy; x >= 0 && x < 7 && y >= 0 && y < 9; x += dx, y += dy ) {
		const taken = floor.tiles[ y * 7 + x ] !== '.' || floor.blocks.some( ( each ) => each.x === x && each.y === y ) || floor.monsters.some( ( each ) => Math.abs( each.x - x ) + Math.abs( each.y - y ) <= 2 ) || floor.blocks.some( ( each ) => each.kind === 'chest' && Math.abs( each.x - x ) + Math.abs( each.y - y ) <= 1 );
		if ( taken ) {
			break;
		}
		count++;
	}
	return count;
}
/** The way with the most bare floor in it, and how much. */
function longest( now ) {
	return Object.keys( WAYS ).map( ( way ) => [ way, clearWay( now, way ) ] ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] )[ 0 ];
}
/** A swipe of a real finger from the hero's tile, 50 px one way; lifted unless told to stay. */
async function swipe( page, touch, way, { stay = false, from } = {} ) {
	const now = await state( page );
	const start = from || now.heroAt;
	const [ dx, dy ] = WAYS[ way ];
	await touch.land( 1, start.x, start.y );
	await touch.move( 1, start.x + dx * 50, start.y + dy * 50 );
	if ( ! stay ) {
		await touch.lift( 1 );
	}
}

console.log( `Dungeon minute browser check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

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
	const { picture, pictureRoom: room } = drawn;
	const inRoom = picture && picture.height > 20 && picture.x >= room.x - 1 && picture.y >= room.y - 1 && picture.x + picture.width <= room.x + room.width + 1 && picture.y + picture.height <= room.y + room.height + 1;
	bar( ( inRoom || ( height < 500 && picture && picture.height === 0 ) ) && art.bottom <= button.top + 0.5, 'the picture on the title', picture && picture.height ? `${ picture.height } art px tall in a room of ${ room.height }, which ends ${ round( button.top - art.bottom ) } px above the Play button` : `not drawn, in a room ${ round( art.height ) } px tall`, 'drawn inside its room, clear of the Play button; on a screen under 500 px tall it may be left out' );
	bar( /^Swipe/.test( how ), 'the title says how, for a finger', `"${ how.slice( 0, 28 ) }..."`, 'says Swipe' );

	// 2. The HUD and the foot.
	await play( page );
	let now = await state( page );
	const hud = await box( page, '#hud' );
	const pause = await box( page, '#pause' );
	bar( now.mode === 'playing' && hud.left >= 0 && pause.right <= width + 0.5 && pause.height >= 48 && pause.width >= 48 && pause.top >= 0, 'the HUD\'s pause button', `right edge ${ round( pause.right ) }, ${ round( pause.width ) } by ${ round( pause.height ) }`, `inside ${ width }, at least 48 by 48` );
	bar( hud.bottom - now.origin.top <= HUD + 0.5, 'how tall the HUD is', `${ ( hud.bottom - now.origin.top ).toFixed( 1 ) } px`, `at most ${ HUD } px, which every screen is laid out for` );
	const contrast = await page.evaluate( () => {
		const light = ( colour ) => {
			const [ red, green, blue ] = colour.match( /[\d.]+/g ).slice( 0, 3 ).map( ( value ) => {
				const share = value / 255;
				return share <= 0.03928 ? share / 12.92 : ( ( share + 0.055 ) / 1.055 ) ** 2.4;
			} );
			return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
		};
		const ground = getComputedStyle( document.body ).backgroundColor;
		return [ '.mg-hud .mg-stat__label', '#clock', '#gold', '.dm-foot .mg-stat__label' ].map( ( query ) => {
			const [ high, low ] = [ light( getComputedStyle( document.querySelector( query ) ).color ), light( ground ) ].sort( ( a, b ) => b - a );
			return ( high + 0.05 ) / ( low + 0.05 );
		} );
	} );
	const ground = await pixel( page, pause.left - 6, hud.top + 8 );
	bar( Math.min( ...contrast ) >= 4.5 && ground === await role( page, 'void' ), 'HUD and foot words against the ground they sit on, and that ground painted', `${ Math.min( ...contrast ).toFixed( 1 ) } to 1, rgb ${ ground }`, 'at least 4.5 to 1, on the page\'s own ground' );
	const hearts = () => page.evaluate( () => [ ...document.querySelectorAll( '#lives use' ) ].map( ( use ) => use.getAttribute( 'href' ).split( '#' )[ 1 ] ).join( ' ' ) );
	const three = await hearts();
	await page.evaluate( () => window.__game.set( { hearts: 1 } ) );
	const one = await hearts();
	await page.evaluate( () => window.__game.set( { hearts: 3 } ) );
	bar( three === 'heart heart heart' && one === 'heart heart-empty heart-empty', 'the hearts shown with three left, and with one', `${ three }; ${ one }`, 'three whole; one whole and two hollow' );
	const foot = await box( page, '#foot' );
	const pockets = [ await box( page, '#slot-0' ), await box( page, '#slot-1' ) ];
	const smallest = Math.min( ...pockets.flatMap( ( each ) => [ each.width, each.height ] ) );
	bar( smallest >= 48 && pockets.every( ( each ) => each.left >= 0 && each.right <= width && each.bottom <= height && each.top >= height * 0.66 ) && pockets[ 0 ].right <= pockets[ 1 ].left, 'the two pockets', `${ round( smallest ) } px at the smallest, tops at ${ round( pockets[ 0 ].top ) }`, `at least 48 by 48, side by side, inside the screen and in its lowest third (below ${ round( height * 0.66 ) })` );
	bar( height - foot.top <= FOOT + 0.5, 'how tall the foot of the screen is', `${ ( height - foot.top ).toFixed( 1 ) } px`, `at most ${ FOOT } px, which every screen is laid out for` );

	// 3. The floor between the HUD and the coaching.
	const notice = await box( page, '#notice' );
	const top = now.origin.top + now.layout.oy * now.layout.pixel;
	const bottom = top + 176 * now.layout.pixel;
	const left = now.origin.left + now.layout.ox * now.layout.pixel;
	bar( now.layout.fits && top >= hud.bottom - 0.5 && bottom <= notice.top + 0.5 && left >= 0 && left + 144 * now.layout.pixel <= width + 0.5, 'the floor, ring of wall and all', `from ${ round( top ) } to ${ round( bottom ) }, HUD ends ${ round( hud.bottom ) }, coaching starts ${ round( notice.top ) }`, 'below the HUD, above the coaching, inside the screen' );
	bar( notice.top - bottom <= 6 && notice.bottom <= foot.top + 0.5, 'the line of coaching', `starts ${ ( notice.top - bottom ).toFixed( 1 ) } px under the floor and ends ${ round( foot.top - notice.bottom ) } px above the pockets`, 'straight under the floor, within 6 px, and clear of the pockets' );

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
	bar( lines.every( ( each ) => each.width <= each.room && each.height <= 22.5 && each.size >= 15 ), 'the longest line of coaching', `"${ widest.line.slice( 0, 30 ) }..." is ${ round( widest.width ) } px in a row of ${ round( widest.room ) }, at ${ widest.size } px`, 'on one line, inside its row, at 15 px or more' );

	// 5. Sizes of type, and the face numbers are set in.
	const type = ( selector ) => page.evaluate( ( query ) => {
		const seen = [];
		for ( const element of document.querySelectorAll( query ) ) {
			const walker = document.createTreeWalker( element, NodeFilter.SHOW_TEXT );
			while ( walker.nextNode() ) {
				const text = walker.currentNode.textContent.trim();
				const parent = walker.currentNode.parentElement;
				const rect = parent.getBoundingClientRect();
				if ( ! text || ! rect.width || parent.closest( '[hidden], .dm-said' ) ) {
					continue;
				}
				const style = getComputedStyle( parent );
				seen.push( { text: text.slice( 0, 20 ), size: parseFloat( style.fontSize ), face: style.fontFamily.split( ',' )[ 0 ].replace( /"/g, '' ), digits: /\d/.test( text ) } );
			}
		}
		return seen;
	}, selector );
	await page.evaluate( () => window.__game.set( { gold: 12 } ) );
	await page.waitForTimeout( 80 );
	const onScreen = await type( '#hud, #foot, #notice, #pop' );
	const least = onScreen.reduce( ( low, each ) => ( each.size < low.size ? each : low ), { size: 99 } );
	const digits = onScreen.filter( ( each ) => each.digits );
	bar( least.size >= 15 && digits.length >= 3 && digits.every( ( each ) => each.face === 'Jersey 10' ), 'the smallest type on the playing screen, and the face of its numbers', `${ least.size } px ("${ least.text }"); ${ digits.filter( ( each ) => each.face === 'Jersey 10' ).length } of ${ digits.length } in Jersey 10`, 'at least 15 px; every number in Jersey 10' );

	// 6. A finger.
	await page.context().close();
	page = await open( screen );
	await play( page );
	const touch = await fingers( page );
	now = await state( page );
	const [ way, room1 ] = longest( now );
	const [ dx, dy ] = WAYS[ way ];
	// The finger is still down, and still moving, when the hero has already stepped.
	const start = now.heroAt;
	await touch.land( 1, start.x, start.y );
	await touch.move( 1, start.x + dx * 30, start.y + dy * 30, 3 );
	await page.waitForTimeout( 30 );
	const during = await state( page );
	await touch.move( 1, start.x + dx * 60, start.y + dy * 60, 3 );
	await touch.lift( 1 );
	await page.waitForTimeout( 150 );
	let after = await state( page );
	const moved = ( a, b ) => ( b.at.x - a.at.x ) * dx + ( b.at.y - a.at.y ) * dy;
	bar( moved( now, during ) === 1 && moved( now, after ) === 1 && after.turn === now.turn + 1, `a swipe ${ way } moves the hero`, `${ moved( now, during ) } tiles with the finger still down, ${ moved( now, after ) } once it has lifted, in ${ after.turn - now.turn } turns`, '1 tile that way while the finger is still down, and no more after' );
	bar( after.move > 0 && after.move < 0.1 && after.show.leave > 0 && after.show.leave < 0.1 && after.show.flash < 0.1 && after.show.star < 0.1, 'how long a step takes to be drawn, and how long the old floor is held with its door open', `${ round( after.move * 1000 ) } ms, ${ round( after.show.leave * 1000 ) } ms`, 'each under 100 ms' );
	// Held: it runs on.
	now = await state( page );
	const ahead = clearWay( now, way );
	await swipe( page, touch, way, { stay: true } );
	await page.waitForTimeout( 900 );
	const running = await state( page );
	await touch.lift( 1 );
	await page.waitForTimeout( 200 );
	after = await state( page );
	bar( room1 >= 3 && moved( now, running ) >= Math.min( 2, ahead ) && moved( now, running ) <= ahead && moved( running, after ) <= 1 && after.hearts === 3, `a swipe ${ way } held for most of a second`, `${ moved( now, running ) } tiles of ${ ahead } clear, ${ after.hearts } hearts`, 'runs on, at least 2 tiles, no further than the clear floor, and stops when the finger lifts' );
	// A flick of 9 px is a step too.
	now = await state( page );
	const [ wayF ] = longest( now );
	await touch.land( 1, now.heroAt.x, now.heroAt.y + 50 );
	await touch.move( 1, now.heroAt.x + WAYS[ wayF ][ 0 ] * 9, now.heroAt.y + 50 + WAYS[ wayF ][ 1 ] * 9, 2 );
	await touch.lift( 1 );
	await page.waitForTimeout( 150 );
	after = await state( page );
	const flicked = ( after.at.x - now.at.x ) * WAYS[ wayF ][ 0 ] + ( after.at.y - now.at.y ) * WAYS[ wayF ][ 1 ];
	bar( flicked === 1 && after.turn === now.turn + 1, `a flick of 9 px ${ wayF }`, `${ flicked } tiles in ${ after.turn - now.turn } turns`, '1 tile that way: not lost, and not a wait' );
	// A tap waits a turn.
	now = await state( page );
	await touch.land( 1, now.heroAt.x, now.heroAt.y );
	await page.waitForTimeout( 40 );
	await touch.lift( 1 );
	await page.waitForTimeout( 150 );
	after = await state( page );
	bar( after.turn === now.turn + 1 && after.at.x === now.at.x && after.at.y === now.at.y && after.pop === '...', 'a tap on the floor, once the run is going', `${ after.turn - now.turn } turns, the hero ${ after.at.x === now.at.x && after.at.y === now.at.y ? 'stays' : 'moves' }, and over it "${ after.pop }"`, 'one turn passes, the hero stays where it is, and "..." shows that it waited' );
	// A second finger does nothing.
	now = await state( page );
	await touch.land( 1, now.heroAt.x, now.heroAt.y + 40 );
	await touch.land( 2, now.heroAt.x + 20, now.heroAt.y - 60 );
	await touch.move( 2, now.heroAt.x + 20 - dx * 60, now.heroAt.y - 60 - dy * 60 );
	await touch.lift( 2 );
	await page.waitForTimeout( 150 );
	after = await state( page );
	await touch.clear();
	bar( after.at.x === now.at.x && after.at.y === now.at.y && after.turn === now.turn, 'a second finger swiping while the first rests on the glass', `the hero ${ after.at.x === now.at.x && after.at.y === now.at.y ? 'stays' : 'moves' }, ${ after.turn - now.turn } turns`, 'nothing happens' );

	// A swipe that starts on an empty pocket, where the thumb rests, is still a swipe.
	now = await state( page );
	const [ wayP ] = longest( now );
	const empty = await box( page, '#slot-0' );
	await swipe( page, touch, wayP, { from: { x: empty.left + empty.width / 2, y: empty.top + empty.height / 2 } } );
	await page.waitForTimeout( 150 );
	after = await state( page );
	const through = ( after.at.x - now.at.x ) * WAYS[ wayP ][ 0 ] + ( after.at.y - now.at.y ) * WAYS[ wayP ][ 1 ];
	bar( through === 1, `a swipe ${ wayP } that starts on an empty pocket`, `${ through } tiles`, '1 tile: an empty pocket is not in the way' );

	// 7. A pocket.
	await page.waitForTimeout( 400 );
	await page.evaluate( () => window.__game.give( 'bomb', 0 ) );
	await page.waitForTimeout( 120 );
	const slot = await box( page, '#slot-0' );
	const named = await page.evaluate( () => document.getElementById( 'slot-0' ).getAttribute( 'aria-label' ) );
	// The bomb is drawn in the middle of the button: somewhere in it there is something that is not the pocket's own ground.
	const night = await role( page, 'night' );
	let painted = 0;
	for ( const [ ox, oy ] of [ [ 0, 0 ], [ -4, 4 ], [ 4, 4 ], [ 0, 8 ], [ -6, 0 ] ] ) {
		painted += ( await pixel( page, slot.left + slot.width / 2 + ox, slot.top + slot.height / 2 + oy ) ) !== night ? 1 : 0;
	}
	bar( painted >= 3, 'a bomb in the first pocket is drawn in its button', `${ painted } of 5 places in the middle of it are painted`, 'at least 3' );
	bar( named === 'Pocket 1: bomb', 'what the first pocket is called, for a screen reader', `"${ named }"`, '"Pocket 1: bomb"' );
	// A swipe that starts on the full pocket moves the hero and spends nothing.
	now = await state( page );
	const [ wayS ] = longest( now );
	await swipe( page, touch, wayS, { from: { x: slot.left + slot.width / 2, y: slot.top + slot.height / 2 } } );
	await page.waitForTimeout( 150 );
	after = await state( page );
	const swept = ( after.at.x - now.at.x ) * WAYS[ wayS ][ 0 ] + ( after.at.y - now.at.y ) * WAYS[ wayS ][ 1 ];
	bar( swept === 1 && after.slots[ 0 ] === 'bomb', `a swipe ${ wayS } that starts on a full pocket`, `${ swept } tiles, the bomb ${ after.slots[ 0 ] === 'bomb' ? 'kept' : 'used' }`, '1 tile, and the bomb kept: only a tap uses it' );
	now = await state( page );
	await page.tap( '#slot-0' );
	await page.waitForTimeout( 200 );
	after = await state( page );
	bar( now.slots[ 0 ] === 'bomb' && after.slots[ 0 ] === null && after.stats.used.bomb === 1, 'a tap on the pocket', `${ after.slots[ 0 ] === null ? 'the bomb is used' : 'the bomb is still there' }`, 'uses what is in it' );
	await page.context().close();

	// 8. The clock, and pausing.
	page = await open( screen );
	await play( page );
	const touch2 = await fingers( page );
	await page.waitForTimeout( 700 );
	now = await state( page );
	const [ way2 ] = longest( now );
	await swipe( page, touch2, way2 );
	await page.waitForTimeout( 1000 );
	after = await state( page );
	bar( now.time === 60 && ! now.started && after.started && after.time < 59.6 && after.time > 58.4, 'the clock before the first swipe, and a second after it', `${ now.time.toFixed( 1 ) }, ${ after.time.toFixed( 1 ) }`, '60, waiting; then about 59, running' );
	bar( now.clockLabel === 'Ready' && after.clockLabel === 'Time', 'what the clock is called before the first swipe, and after it', `"${ now.clockLabel }", then "${ after.clockLabel }"`, '"Ready" while it waits, then "Time"' );
	// Paused under a held finger.
	now = await state( page );
	const [ way3 ] = longest( now );
	await swipe( page, touch2, way3, { stay: true } );
	await page.waitForTimeout( 40 );
	await page.evaluate( () => document.getElementById( 'pause' ).click() );
	await page.waitForTimeout( 200 );
	const paused = await state( page );
	await page.waitForTimeout( 600 );
	const later = await state( page );
	bar( paused.mode === 'paused' && later.time === paused.time && later.turn === paused.turn, 'while paused, over 600 ms', `the clock moves on by ${ ( paused.time - later.time ).toFixed( 2 ) } s and ${ later.turn - paused.turn } turns`, 'nothing moves on' );
	await page.evaluate( () => document.getElementById( 'paused' ).close() );
	await page.waitForTimeout( 700 );
	const resumed = await state( page );
	await touch2.lift( 1 );
	bar( resumed.mode === 'playing' && ! resumed.swiping && resumed.held === null && resumed.turn - paused.turn <= 0, 'a finger that was held down through a pause', `${ resumed.swiping ? 'still swiping' : 'let go' }, ${ resumed.turn - paused.turn } turns since`, 'is let go: the hero does not run on when play goes on' );
	// The three ways to pause.
	const ways = [];
	// The dialog says it has closed a moment after it is closed: play has gone on once it has.
	const resume = async () => {
		await page.evaluate( () => document.getElementById( 'paused' ).open && document.getElementById( 'paused' ).close() );
		await page.waitForFunction( () => window.__game.state.mode !== 'paused', null, { timeout: 2000 } ).catch( () => {} );
	};
	const tapPause = await box( page, '#pause' );
	await page.touchscreen.tap( tapPause.left + tapPause.width / 2, tapPause.top + tapPause.height / 2 );
	await page.waitForTimeout( 150 );
	ways.push( ( await state( page ) ).mode === 'paused' ? 'button' : '' );
	await resume();
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	ways.push( ( await state( page ) ).mode === 'paused' ? 'Escape' : '' );
	await resume();
	// With another finger on the glass no click comes: the button must answer the finger itself.
	await touch2.land( 5, 30, height * 0.6 );
	await touch2.land( 6, tapPause.left + tapPause.width / 2, tapPause.top + tapPause.height / 2 );
	await touch2.lift( 6 );
	await page.waitForTimeout( 150 );
	ways.push( ( await state( page ) ).mode === 'paused' ? 'button with another finger down' : '' );
	await touch2.clear();
	await resume();
	await page.evaluate( () => {
		Object.defineProperty( document, 'hidden', { value: true, configurable: true } );
		document.dispatchEvent( new Event( 'visibilitychange' ) );
		delete document.hidden;
	} );
	await page.waitForTimeout( 150 );
	ways.push( ( await state( page ) ).mode === 'paused' ? 'a hidden tab' : '' );
	bar( ways.filter( Boolean ).length === 4, 'what pauses the game', ways.filter( Boolean ).join( ', ' ) || 'nothing', 'the button, Escape, the button with another finger down and a hidden tab' );
	// Once the dialog has finished opening: it pops up in steps, and is smaller on the way.
	await page.waitForTimeout( 400 );
	const controls = await page.evaluate( () => [ ...document.querySelectorAll( '#paused .mg-btn, #paused .mg-switch' ) ].map( ( each ) => each.getBoundingClientRect().height ) );
	bar( controls.length === 3 && Math.min( ...controls ) >= 48, 'the button and the two switches of the pause dialog', `${ controls.map( round ).join( ', ' ) } px tall`, 'each at least 48 px' );
	const fine = await type( '#paused' );
	const tiny = fine.reduce( ( low, each ) => ( each.size < low.size ? each : low ), { size: 99 } );
	bar( tiny.size >= 15, 'the smallest type in the pause dialog', `${ tiny.size } px ("${ tiny.text }")`, 'at least 15 px' );
	await page.evaluate( () => document.getElementById( 'paused' ).close() );

	// 9. The last ten seconds.
	await page.evaluate( () => window.__game.set( { time: 10.3 } ) );
	await page.waitForTimeout( 700 );
	const hurry = await state( page );
	// Looked at ten times over a second: the digits are always there, in ember or in paper, and ember is among them.
	const ember = await role( page, 'ember' );
	const paper = await role( page, 'paper' );
	const looks = [];
	for ( let look = 0; look < 10; look++ ) {
		looks.push( await page.evaluate( () => {
			const style = getComputedStyle( document.getElementById( 'clock' ) );
			return { low: document.getElementById( 'clock-box' ).classList.contains( 'is-low' ), colour: style.color.match( /\d+/g ).slice( 0, 3 ).join( ' ' ), shown: style.opacity !== '0' && style.visibility !== 'hidden' };
		} ) );
		await page.waitForTimeout( 90 );
	}
	const hidden = looks.filter( ( each ) => ! each.shown ).length;
	const colours = new Set( looks.map( ( each ) => each.colour ) );
	bar( hurry.low && looks.every( ( each ) => each.low ) && colours.has( ember ) && [ ...colours ].every( ( each ) => each === ember || each === paper ), 'the clock in the last ten seconds, looked at ten times', `${ looks[ 0 ].low ? 'marked low' : 'not marked' }, in rgb ${ [ ...colours ].join( ' and rgb ' ) }`, `marked low, in the colour of danger (rgb ${ ember }), or that and paper by turns` );
	bar( hidden === 0, 'looks at the low clock that found its digits hidden', `${ hidden } of 10`, 'none: it pulses, and can always be read' );
	// The frame round the screen beats with the clock: looked at fourteen times over a second and a bit, at its side and along its top.
	const edges = new Set();
	const tops = new Set();
	for ( let look = 0; look < 14; look++ ) {
		edges.add( await pixel( page, now.origin.left + 1, height * 0.5 ) );
		tops.add( await pixel( page, width / 2, now.origin.top + ( hurry.layout.top + 1 ) * hurry.layout.pixel ) );
		await page.waitForTimeout( 80 );
	}
	bar( edges.has( ember ) && edges.size >= 2 && tops.has( ember ), 'the frame round the screen in the last ten seconds, looked at fourteen times', `${ edges.size } colours at the side${ edges.has( ember ) ? ', ember among them' : '' }; along the top, under the HUD, ${ tops.has( ember ) ? 'ember too' : 'no ember' }`, 'lit in ember and beating, at the side and closed along the top' );
	bar( hurry.hint === 'Hurry!', 'the line of coaching as the last ten seconds begin', `"${ hurry.hint }"`, '"Hurry!"' );

	// 10. The result.
	await page.evaluate( () => window.__game.set( { time: 0.25, gold: 12 } ) );
	await page.waitForFunction( () => document.getElementById( 'result' ).open, null, { timeout: 5000 } ).catch( () => {} );
	const opened = Date.now();
	// A press in its first moments does not go on: the thumb was still swiping when the clock ran out.
	await page.touchscreen.tap( width / 2, height - 40 );
	const hasty = Date.now() - opened;
	await page.waitForTimeout( 120 );
	const still1 = await state( page );
	bar( still1.mode === 'result' || hasty > 450, 'a press on the result in its first moments', `${ still1.mode === 'result' ? 'does nothing' : 'starts a new run' } at ${ hasty } ms`, 'does not start a new run' );
	await page.waitForTimeout( 300 );
	const end = await state( page );
	const result = await box( page, '#result' );
	const go = await box( page, '#result-go' );
	const shown = await page.evaluate( () => ( {
		title: document.getElementById( 'result-title' ).textContent,
		depth: document.getElementById( 'result-depth' ).textContent,
		gold: document.getElementById( 'result-gold' ).textContent,
		score: document.getElementById( 'result-score' ).textContent,
		best: document.getElementById( 'result-gap' ).hidden ? '' : document.getElementById( 'result-gap' ).textContent,
	} ) );
	bar( end.mode === 'result' && result.top >= 0 && result.bottom <= height + 0.5 && result.left >= 0 && result.right <= width + 0.5 && go.height >= 48, 'the result', `from ${ round( result.top ) } to ${ round( result.bottom ) }, button ${ round( go.height ) } px`, `inside ${ height }, with a button of at least 48 px` );
	const floorEnd = end.origin.top + end.layout.foot * end.layout.pixel;
	const covered = Math.max( 0, floorEnd - result.top ) / ( 16 * end.layout.pixel );
	bar( covered <= ( height >= 800 ? 0 : height >= 560 ? 3.5 : 5 ), 'rows of the floor the result covers', covered.toFixed( 1 ), height >= 800 ? 'none on a tall phone' : height >= 560 ? 'no more than 3.5 of the 11' : 'no more than 5 of the 11: there is nowhere else for it on a screen this short' );
	bar( shown.title === 'Out of time' && end.ended === 'time', 'what the result is called when the clock runs out', `"${ shown.title }"`, '"Out of time"' );
	bar( Number( shown.depth ) === end.depth && Number( shown.gold ) === 12 && Number( shown.score ) === end.depth * 10 + 12, 'the result\'s depth, gold and score', `${ shown.depth }, ${ shown.gold }, ${ shown.score }`, `${ end.depth }, 12, ${ end.depth * 10 + 12 }: ten a floor and the gold` );
	bar( shown.best === 'First best!', 'what the result says of a first score, on a run with a fixed seed too', `"${ shown.best }"`, '"First best!"' );
	const small = await type( '#result' );
	const smallest2 = small.reduce( ( low, each ) => ( each.size < low.size ? each : low ), { size: 99 } );
	bar( smallest2.size >= 15, 'the smallest type in the result', `${ smallest2.size } px ("${ smallest2.text }")`, 'at least 15 px' );
	await page.waitForTimeout( Math.max( 0, 750 - ( Date.now() - opened ) ) );
	const tapped = Date.now();
	await page.touchscreen.tap( go.left + go.width / 2, go.top + go.height / 2 );
	await page.waitForFunction( () => window.__game.state.mode === 'playing', null, { timeout: 5000 } ).catch( () => {} );
	const took = Date.now() - tapped;
	const again = await state( page );
	bar( again.mode === 'playing' && took < 1000 && again.time === 60 && again.depth === 1 && again.hearts === 3, 'one tap on the result after that', again.mode === 'playing' ? `a new run in ${ took } ms, clock at ${ again.time.toFixed( 0 ) }` : `still ${ again.mode }`, 'a new run in under a second, with the clock back at 60' );
	await page.context().close();

	// 11. What is stored.
	const junk = [];
	for ( const kept of [ 'abc', '-5', '1e9', '12.5', '999999999' ] ) {
		page = await open( screen, { setup: `localStorage.setItem( '${ KEYS.best }', '${ kept }' ); localStorage.setItem( '${ KEYS.bank }', '${ kept }' );` } );
		const read = await state( page );
		junk.push( read.best === 0 && read.bank === 0 ? 0 : 1 );
		await page.context().close();
		if ( 'quick' in args ) {
			break;
		}
	}
	bar( junk.every( ( each ) => each === 0 ), 'bests and banks that are not whole numbers in range, believed', `${ junk.filter( Boolean ).length } of ${ junk.length }`, 'none' );
	page = await open( screen, { setup: `localStorage.setItem( '${ KEYS.best }', '120' ); localStorage.setItem( '${ KEYS.depth }', '7' ); localStorage.setItem( '${ KEYS.bank }', '99' );` } );
	let title = await page.evaluate( () => ( { best: document.getElementById( 'best-title' ).hidden ? '' : document.getElementById( 'best-title' ).textContent, heroes: ! document.getElementById( 'heroes' ).hidden, note: document.getElementById( 'unlock-note' ).hidden ? '' : document.getElementById( 'unlock-note' ).textContent } ) );
	bar( title.best === 'Best 120, floor 7', 'a real best, on the title', `"${ title.best }"`, '"Best 120, floor 7"' );
	bar( ! title.heroes && /99 of 100 gold banked for the Thief/.test( title.note ), 'with 99 gold banked, the title', `${ title.heroes ? 'offers a choice of hero' : 'offers no choice' }, and says "${ title.note }"`, 'offers no choice yet, and says how far the thief is' );
	await page.context().close();
	page = await open( screen, { setup: `localStorage.getItem( '${ KEYS.bank }' ) || localStorage.setItem( '${ KEYS.bank }', '300' );` } );
	title = await page.evaluate( () => [ ...document.querySelectorAll( '#heroes label' ) ].map( ( label ) => label.textContent ).join( ', ' ) );
	const fits = await page.evaluate( () => {
		const set = document.getElementById( 'heroes' ).getBoundingClientRect();
		const labels = [ ...document.querySelectorAll( '#heroes label' ) ].map( ( label ) => label.getBoundingClientRect() );
		return { left: set.left, right: set.right, least: Math.min( ...labels.map( ( each ) => each.height ) ), bottom: document.getElementById( 'play' ).getBoundingClientRect().bottom };
	} );
	bar( title === 'Scout, Thief, Knight' && fits.left >= 0 && fits.right <= width && fits.least >= 48 && fits.bottom <= height, 'with 300 gold banked, the heroes to choose from', `${ title || 'none' }; from ${ round( fits.left ) } to ${ round( fits.right ) }, ${ round( fits.least ) } px tall`, `Scout, Thief, Knight, each at least 48 px tall, inside ${ width }, with the Play button still on screen` );
	// Whichever is last of them: the knight, when the choice is as it should be.
	await page.tap( '#heroes label:last-child', { timeout: 3000 } ).catch( () => {} );
	await play( page );
	await page.waitForTimeout( 100 );
	const knight = await state( page );
	const four = await hearts();
	const blade = await page.evaluate( () => ! document.getElementById( 'sword' ).hasAttribute( 'hidden' ) );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	await page.waitForTimeout( 300 );
	const kept = await state( page );
	bar( knight.hero === 'knight' && knight.most === 3 && knight.attack === 2 && blade && four === 'heart heart heart', 'the knight, chosen and played', `${ knight.hero } with ${ knight.most } hearts and ${ knight.attack === 2 ? 'a sword' : 'no sword' }, its mark ${ blade ? 'shown' : 'not shown' }`, 'the knight, with 3 hearts and a sword in hand, marked beside the hearts' );
	bar( kept.hero === 'knight', 'the hero chosen, after a reload', kept.hero, 'still the knight' );
	await page.tap( '#heroes label:nth-child(2)', { timeout: 3000 } ).catch( () => {} );
	await play( page );
	const thief = await state( page );
	const keyName = await page.evaluate( () => document.getElementById( 'keybox' ).getAttribute( 'aria-label' ) );
	bar( thief.hero === 'thief' && thief.spare === 1 && keyName === 'A skeleton key', 'the thief, chosen and played', `${ thief.hero } with ${ thief.spare } skeleton ${ thief.spare === 1 ? 'key' : 'keys' }, the key shown as "${ keyName }"`, 'the thief, with one skeleton key, and the foot of the screen says so' );
	await page.context().close();
}

// The hero for the next run is chosen on the result: that is where the next run starts.
console.log( '\n320 by 568, choosing a hero on the result' );
{
	const page = await open( [ 320, 568, 2 ], { setup: `localStorage.getItem( '${ KEYS.bank }' ) || localStorage.setItem( '${ KEYS.bank }', '300' );` } );
	await play( page );
	const touch = await fingers( page );
	const [ way ] = longest( await state( page ) );
	await swipe( page, touch, way );
	await page.evaluate( () => window.__game.set( { time: 0.25 } ) );
	await page.waitForFunction( () => document.getElementById( 'result' ).open, null, { timeout: 5000 } ).catch( () => {} );
	await page.waitForTimeout( 800 );
	const choice = await page.evaluate( () => {
		const set = document.getElementById( 'result-heroes' );
		const labels = [ ...set.querySelectorAll( 'label' ) ];
		const inside = document.getElementById( 'result' ).getBoundingClientRect();
		const rect = set.getBoundingClientRect();
		return { names: set.hidden ? '' : labels.map( ( label ) => label.textContent ).join( ', ' ), least: Math.min( 99, ...labels.map( ( label ) => label.getBoundingClientRect().height ) ), fits: rect.width > 0 && rect.left >= inside.left && rect.right <= inside.right && inside.bottom <= innerHeight && inside.top >= 0 };
	} );
	bar( choice.names === 'Scout, Thief, Knight' && choice.least >= 48 && choice.fits, 'with three heroes unlocked, the result offers', `${ choice.names || 'no choice' }, ${ round( choice.least ) } px tall`, 'Scout, Thief, Knight, each at least 48 px tall, inside the result and the result inside the screen' );
	await page.tap( '#result-heroes label:last-child', { timeout: 3000 } ).catch( () => {} );
	await page.waitForTimeout( 200 );
	const picked = await state( page );
	bar( picked.mode === 'result' && picked.hero === 'knight', 'a tap on the knight, on the result', `${ picked.hero } chosen, ${ picked.mode === 'result' ? 'the result still up' : 'a new run started' }`, 'chooses the knight and does not start the run' );
	await page.tap( '#result-go' );
	await page.waitForFunction( () => window.__game.state.mode === 'playing', null, { timeout: 3000 } ).catch( () => {} );
	const next = await state( page );
	bar( next.mode === 'playing' && next.hero === 'knight' && next.attack === 2, 'the run after that', `${ next.hero } with ${ next.attack === 2 ? 'a sword' : 'no sword' }`, 'the knight, sword in hand: no reload needed' );
	await page.context().close();
}

// The result with three heroes to choose from: lying down, and on the shortest upright phone.
for ( const [ width, height, ratio ] of [ [ 568, 320, 2 ], [ 844, 390, 3 ], [ 320, 480, 2 ] ] ) {
	console.log( `\n${ width } by ${ height }, the result with three heroes unlocked` );
	const sizes = {};
	for ( const bank of [ 0, 400 ] ) {
		const page = await open( [ width, height, ratio ], { setup: `localStorage.setItem( '${ KEYS.bank }', '${ bank }' );` } );
		if ( bank ) {
			// The title's own choice of hero, first: inside the playfield, with the Play button on the screen.
			const title = await page.evaluate( () => {
				const frame = document.getElementById( 'frame' ).getBoundingClientRect();
				const set = document.getElementById( 'heroes' ).getBoundingClientRect();
				const button = document.getElementById( 'play' ).getBoundingClientRect();
				return { over: Math.max( 0, frame.left - set.left, set.right - frame.right ), least: Math.min( ...[ ...document.querySelectorAll( '#heroes label' ) ].map( ( each ) => each.getBoundingClientRect().height ) ), bottom: button.bottom, apart: button.top - set.bottom };
			} );
			bar( title.over <= 0.5 && title.least >= 48 && title.bottom <= height && title.apart >= 0, 'the title\'s three heroes', `${ title.over.toFixed( 1 ) } px outside the playfield, ${ round( title.least ) } px tall, the Play button ending at ${ round( title.bottom ) }`, `inside the playfield, at least 48 px tall, clear of a Play button that is on the screen (${ height })` );
		}
		await play( page );
		await page.evaluate( () => {
			window.__game.press( 'right' );
			window.__game.press( 'down' );
			window.__game.set( { time: 0.25 } );
		} );
		await page.waitForFunction( () => document.getElementById( 'result' ).open, null, { timeout: 5000 } ).catch( () => {} );
		await page.waitForTimeout( 800 );
		sizes[ bank ] = await page.evaluate( () => {
			const dialog = document.getElementById( 'result' );
			const outer = dialog.getBoundingClientRect();
			// Everything in it that can be seen, and how far any of it runs out of the dialog or the screen.
			const parts = [ ...dialog.querySelectorAll( '.mg-title, .mg-stat, #result-heroes label, #result-go, #result-gap' ) ].map( ( each ) => each.getBoundingClientRect() ).filter( ( rect ) => rect.width > 0 );
			const over = Math.max( 0, ...parts.map( ( rect ) => Math.max( rect.right - outer.right, outer.left - rect.left, rect.bottom - outer.bottom ) ) );
			const labels = [ ...dialog.querySelectorAll( '#result-heroes label' ) ].map( ( each ) => each.getBoundingClientRect() ).filter( ( rect ) => rect.width > 0 );
			return { top: outer.top, left: outer.left, right: outer.right, bottom: outer.bottom, height: outer.height, over, heroes: labels.length, least: Math.min( 99, ...labels.map( ( rect ) => rect.height ) ), go: document.getElementById( 'result-go' ).getBoundingClientRect().height };
		} );
		await page.context().close();
	}
	const [ one, three ] = [ sizes[ 0 ], sizes[ 400 ] ];
	bar( three.heroes === 3 && three.over <= 0.5 && three.left >= 0 && three.right <= width + 0.5 && three.top >= 0 && three.bottom <= height + 0.5 && three.least >= 48 && three.go >= 48, 'the result with three heroes to choose from', `${ three.heroes } heroes ${ round( three.least ) } px tall, from ${ round( three.left ) } to ${ round( three.right ) } across and ${ round( three.top ) } to ${ round( three.bottom ) } down, ${ three.over.toFixed( 1 ) } px of it outside its own border`, `all three at least 48 px tall, nothing outside the dialog, and the dialog inside ${ width } by ${ height }` );
	if ( height > width ) {
		bar( three.height <= one.height + 4, 'how tall the result is with one hero, and with three, on the shortest phone', `${ round( one.height ) } px, ${ round( three.height ) } px`, 'no taller with three: the choice shares a row with the button' );
	}
}

// The first sound after sound is turned on, on a device whose audio takes a moment to start.
console.log( '\n390 by 844, sound turned on after a visit with it off' );
{
	const page = await open( [ 390, 844, 3 ], { setup: `
		localStorage.setItem( 'mg-muted', '1' );
		window.__notes = 0;
		const start = OscillatorNode.prototype.start;
		OscillatorNode.prototype.start = function ( ...rest ) {
			window.__notes++;
			return start.apply( this, rest );
		};
		const Real = window.AudioContext;
		// A context that says it is suspended until it has been asked to start and a moment has passed, as on a phone.
		window.AudioContext = class extends Real {
			get state() {
				return this.woken ? super.state : 'suspended';
			}
			resume() {
				return new Promise( ( done ) => setTimeout( () => {
					this.woken = true;
					done();
				}, 80 ) );
			}
		};
	` } );
	await play( page );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 200 );
	const before = await page.evaluate( () => window.__notes );
	await page.tap( '#sound' );
	await page.waitForTimeout( 500 );
	const after = await page.evaluate( () => window.__notes );
	bar( before === 0 && after >= 1, 'notes played before sound is turned on, and by the tap that turns it on', `${ before }, ${ after }`, 'none, then at least one: the first tap is heard even if the audio takes a moment to start' );
	await page.context().close();
}

// Taps before the first swipe, by a player who is past the coached runs.
console.log( '\n390 by 844, taps before the first swipe' );
{
	const page = await open( [ 390, 844, 3 ], { setup: `localStorage.setItem( '${ KEYS.played }', '5' );` } );
	await play( page );
	const touch = await fingers( page );
	const before = await state( page );
	for ( let tap = 0; tap < 2; tap++ ) {
		await touch.land( 1, before.heroAt.x + 60, before.heroAt.y + 30 );
		await page.waitForTimeout( 40 );
		await touch.lift( 1 );
		await page.waitForTimeout( 200 );
	}
	const after = await state( page );
	bar( ! after.started && after.turn === 0 && after.time === 60 && after.hearts === 3, 'two taps on the floor before any swipe', `${ after.turn } turns, the clock ${ after.started ? 'running' : 'waiting' } at ${ after.time.toFixed( 1 ) }`, 'no turn passes and the clock still waits' );
	bar( before.hint === '' && /^Swipe to move/.test( after.hint ), 'the line of coaching before those taps, and after them', `"${ before.hint }", then "${ after.hint }"`, 'nothing, then how to move' );
	await page.context().close();
}

// A run that ends on hearts, on a tall phone and on a short one; and a sword in hand.
for ( const [ width, height, ratio ] of [ [ 390, 844, 3 ], [ 320, 568, 2 ] ] ) {
	console.log( `\n${ width } by ${ height }, out of hearts` );
	const page = await open( [ width, height, ratio ], { setup: `localStorage.setItem( '${ KEYS.best }', '500' );` } );
	await play( page );
	const touch = await fingers( page );
	const [ way ] = longest( await state( page ) );
	await swipe( page, touch, way );
	await page.waitForTimeout( 150 );
	const bare = await page.evaluate( () => document.getElementById( 'sword' ).hasAttribute( 'hidden' ) );
	await page.evaluate( () => window.__game.arm() );
	await page.waitForTimeout( 100 );
	const mark = await box( page, '#sword' );
	const lives = await box( page, '#lives' );
	bar( bare && mark.width >= 12 && mark.left >= lives.right && mark.right <= width, 'the mark of a sword beside the hearts, without one and with', `${ bare ? 'hidden' : 'shown' }, then ${ mark.width ? `${ round( mark.width ) } px wide, ${ round( mark.left - lives.right ) } px after the hearts` : 'still hidden' }`, 'hidden, then shown after the hearts, at least 12 px wide' );
	await page.evaluate( () => {
		window.__game.set( { hearts: 1, time: 0.9 } );
		window.__game.wound( 'slime' );
	} );
	await page.waitForFunction( () => document.getElementById( 'result' ).open, null, { timeout: 5000 } ).catch( () => {} );
	await page.waitForTimeout( 300 );
	const end = await state( page );
	const note = await page.evaluate( () => getComputedStyle( document.getElementById( 'result-note' ) ).display !== 'none' );
	const result = await box( page, '#result' );
	if ( height > 600 ) {
		bar( end.ended === 'hearts' && end.result.title === 'Out of hearts' && note && end.result.note === 'A slime got you on floor 1, with 1 second left.' && /^Best 500\. Only \d+ short\.$/.test( end.result.gap ), 'the result of a run a slime ended with a second to go, on a tall phone', `"${ end.result.title }", ${ note ? `"${ end.result.note }"` : 'no note' } and "${ end.result.gap }"`, '"Out of hearts", what got the hero, where, with "1 second" left, and how far short of the best of 500' );
	} else {
		bar( end.ended === 'hearts' && end.result.title === 'A slime got you' && result.bottom <= height + 0.5 && result.top >= 0, 'the result of a run a slime ended, on a short phone, where there is no room for the note', `"${ end.result.title }"${ note ? ', and the note as well' : '' }, from ${ round( result.top ) } to ${ round( result.bottom ) }`, `the title says what got the hero, and the result is inside ${ height }` );
	}
	await page.context().close();
}

// 12. A phone lying down.
console.log( '\n844 by 390, lying down' );
{
	const page = await open( [ 844, 390, 3 ] );
	const turn = await page.evaluate( () => getComputedStyle( document.querySelector( '.dm-turn' ) ).display !== 'none' );
	const button = await box( page, '#play' );
	await play( page );
	const now = await state( page );
	const hud = await box( page, '#hud' );
	const notice = await box( page, '#notice' );
	const top = now.origin.top + now.layout.oy * now.layout.pixel;
	bar( turn, 'the note to turn the phone', turn ? 'shown' : 'not shown', 'shown' );
	bar( now.mode === 'playing' && button.bottom <= 390 && button.height >= 48 && now.layout.fits && top >= hud.bottom - 0.5 && top + 176 * now.layout.pixel <= notice.top + 0.5, 'lying down, the Play button and the floor', `button ${ round( button.height ) } px ending at ${ round( button.bottom ) }; floor from ${ round( top ) } to ${ round( top + 176 * now.layout.pixel ) } between ${ round( hud.bottom ) } and ${ round( notice.top ) }`, 'the button in reach, and the floor between the HUD and the coaching' );
	await page.context().close();
}

// 13. A desktop.
console.log( '\n1280 by 800, a desktop' );
{
	const page = await open( [ 1280, 800, 1 ], { touch: false } );
	const how = await page.evaluate( () => document.getElementById( 'how' ).textContent );
	bar( /^Arrow keys/.test( how ), 'the title says how, for a keyboard', `"${ how.slice( 0, 28 ) }..."`, 'says Arrow keys' );
	await play( page, false );
	let now = await state( page );
	const numbered = await page.evaluate( () => getComputedStyle( document.querySelector( '.dm-slot__key' ) ).display !== 'none' );
	const steps = [];
	for ( const way of [ 'right', 'left', 'down', 'up' ] ) {
		const before = await state( page );
		if ( clearWay( before, way ) < 1 ) {
			continue;
		}
		await page.keyboard.press( `Arrow${ way[ 0 ].toUpperCase() }${ way.slice( 1 ) }` );
		await page.waitForTimeout( 150 );
		const after = await state( page );
		steps.push( `${ way } ${ ( after.at.x - before.at.x ) * WAYS[ way ][ 0 ] + ( after.at.y - before.at.y ) * WAYS[ way ][ 1 ] }` );
	}
	bar( steps.length >= 3 && steps.every( ( each ) => each.endsWith( ' 1' ) ) && steps.some( ( each ) => each.startsWith( 'right' ) ) && numbered, 'the arrow keys, one press each', steps.join( ', ' ), 'one tile each way, right among them; and the pockets show their keys' );
	now = await state( page );
	const [ way, ahead ] = longest( now );
	const code = { up: 'KeyW', right: 'KeyD', down: 'KeyS', left: 'KeyA' }[ way ];
	await page.keyboard.down( code );
	await page.waitForTimeout( 900 );
	const running = await state( page );
	await page.keyboard.up( code );
	await page.waitForTimeout( 200 );
	let after = await state( page );
	const far = ( running.at.x - now.at.x ) * WAYS[ way ][ 0 ] + ( running.at.y - now.at.y ) * WAYS[ way ][ 1 ];
	bar( ahead >= 3 && far >= 2 && far <= ahead && after.turn - running.turn <= 1, `a key held ${ way } for most of a second`, `${ far } tiles of ${ ahead } clear`, 'runs on, at least 2 tiles, and stops when it is let go' );
	now = await state( page );
	await page.keyboard.press( 'Space' );
	await page.waitForTimeout( 150 );
	const waited = await state( page );
	await page.evaluate( () => window.__game.give( 'bomb', 0 ) );
	await page.keyboard.press( 'Digit1' );
	await page.waitForTimeout( 150 );
	after = await state( page );
	bar( waited.turn === now.turn + 1 && waited.at.x === now.at.x && after.slots[ 0 ] === null && after.stats.used.bomb === 1, 'Space, and 1 with a bomb in the first pocket', `${ waited.turn - now.turn } turn waited, the bomb ${ after.slots[ 0 ] === null ? 'used' : 'still there' }`, 'a turn waited, and the bomb used' );
	await page.keyboard.press( 'KeyP' );
	await page.waitForTimeout( 150 );
	const paused = ( await state( page ) ).mode;
	await page.keyboard.press( 'KeyP' );
	await page.waitForTimeout( 150 );
	const resumed = ( await state( page ) ).mode;
	bar( paused === 'paused' && resumed === 'playing', 'P, and P again', `${ paused }, then ${ resumed }`, 'paused, then playing' );
	// How many blows a monster will still take, and the second that felling it earns.
	await page.evaluate( () => window.__game.set( { time: 30 } ) );
	let put = '';
	for ( const [ way, across, down ] of [ [ 'right', 1, 0 ], [ 'left', -1, 0 ], [ 'down', 0, 1 ], [ 'up', 0, -1 ] ] ) {
		if ( await page.evaluate( ( [ dx, dy ] ) => window.__game.spawn( 'skeleton', dx, dy ), [ across, down ] ) ) {
			put = way;
			break;
		}
	}
	await page.waitForTimeout( 120 );
	now = await state( page );
	const beast = now.floor.monsters.find( ( each ) => each.kind === 'skeleton' );
	const emberNow = await role( page, 'ember' );
	// The first pip of two: five and a half art pixels in from the tile's left, two and a half above its top.
	const pip = () => pixel( page, now.heroAt.x + ( ( beast.x - now.at.x ) * 16 - 8 + 5.5 ) * now.layout.pixel, now.heroAt.y + ( ( beast.y - now.at.y ) * 16 - 8 - 2.5 ) * now.layout.pixel );
	const whole = beast ? await pip() : '';
	const key = `Arrow${ put[ 0 ]?.toUpperCase() }${ put.slice( 1 ) }`;
	await page.keyboard.press( key );
	await page.waitForTimeout( 250 );
	const hurtOnce = beast ? await pip() : '';
	const clock = ( await state( page ) ).time;
	await page.keyboard.press( key );
	await page.waitForTimeout( 150 );
	after = await state( page );
	bar( Boolean( beast ) && whole === emberNow && hurtOnce !== emberNow, 'the pips over a skeleton with two blows left in it, and with one', `${ whole === emberNow ? 'shown' : 'not shown' }, then ${ hurtOnce === emberNow ? 'still shown' : 'gone' }`, 'shown while it will take more than one blow, and gone when it will take one' );
	bar( ! after.floor.monsters.some( ( each ) => each.kind === 'skeleton' ) && /\+1s/.test( after.pop ) && after.time > clock + 0.5, 'felling it', `the pop says "${ after.pop }" and the clock goes from ${ clock.toFixed( 1 ) } to ${ after.time.toFixed( 1 ) }`, 'a pop with "+1s" in it, and a second on the clock' );
	// A mouse dragged is a swipe.
	now = await state( page );
	const [ way2 ] = longest( now );
	await page.mouse.move( now.heroAt.x, now.heroAt.y );
	await page.mouse.down();
	await page.mouse.move( now.heroAt.x + WAYS[ way2 ][ 0 ] * 60, now.heroAt.y + WAYS[ way2 ][ 1 ] * 60, { steps: 5 } );
	await page.mouse.up();
	await page.waitForTimeout( 150 );
	after = await state( page );
	const dragged = ( after.at.x - now.at.x ) * WAYS[ way2 ][ 0 ] + ( after.at.y - now.at.y ) * WAYS[ way2 ][ 1 ];
	bar( dragged === 1, `a mouse dragged ${ way2 } across the floor`, `${ dragged } tiles`, '1 tile: a swipe' );
	await page.context().close();
}

// Choosing a hero with the keyboard, on the title.
console.log( '\n1280 by 800, choosing a hero with the keyboard' );
{
	const page = await open( [ 1280, 800, 1 ], { touch: false, setup: `localStorage.getItem( '${ KEYS.bank }' ) || localStorage.setItem( '${ KEYS.bank }', '400' );` } );
	await page.focus( '#heroes input' );
	await page.keyboard.press( 'ArrowRight' );
	await page.waitForTimeout( 80 );
	const first = await page.evaluate( () => ( { checked: document.querySelector( '#heroes input:checked' )?.value, focused: document.activeElement?.value || document.activeElement?.tagName } ) );
	await page.keyboard.press( 'ArrowRight' );
	await page.waitForTimeout( 80 );
	const second = await page.evaluate( () => ( { checked: document.querySelector( '#heroes input:checked' )?.value, focused: document.activeElement?.value || document.activeElement?.tagName } ) );
	const note = await page.evaluate( () => document.getElementById( 'unlock-note' ).textContent );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 300 );
	const playing = await state( page );
	bar( first.checked === 'thief' && first.focused === 'thief' && second.checked === 'knight' && second.focused === 'knight', 'the right arrow pressed twice on the heroes', `${ first.checked } chosen with ${ first.focused } in focus, then ${ second.checked } with ${ second.focused }`, 'the thief and then the knight, the keyboard keeping its place each time' );
	bar( playing.mode === 'playing' && playing.hero === 'knight' && note === 'A sword on every floor.', 'Enter after that, and what the title said of the knight', `${ playing.mode === 'playing' ? `playing as the ${ playing.hero }` : 'still on the title' }; "${ note }"`, 'plays as the knight; "A sword on every floor."' );
	await page.context().close();
}

// 14. Reduced motion.
console.log( '\n390 by 844, reduced motion' );
{
	const page = await open( [ 390, 844, 3 ], { still: true } );
	const before = await page.evaluate( () => document.getElementById( 'game' ).toDataURL() );
	await page.waitForTimeout( 450 );
	const same = before === await page.evaluate( () => document.getElementById( 'game' ).toDataURL() );
	const told = ( await state( page ) ).still;
	bar( told && same, 'with reduced motion, the game knows, and the title picture', `${ told ? 'knows' : 'does not know' }, ${ same ? 'holds still' : 'moves' }`, 'knows, and holds still' );
	await play( page );
	const touch = await fingers( page );
	let now = await state( page );
	const [ way ] = longest( now );
	await swipe( page, touch, way );
	await page.waitForTimeout( 200 );
	const after = await state( page );
	await page.evaluate( () => window.__game.set( { time: 9 } ) );
	await page.waitForTimeout( 200 );
	now = await state( page );
	const edges = new Set();
	for ( let look = 0; look < 8; look++ ) {
		edges.add( await pixel( page, now.origin.left + 1, 422 ) );
		await page.waitForTimeout( 70 );
	}
	const pulse = await page.evaluate( () => getComputedStyle( document.getElementById( 'clock' ) ).animationName );
	bar( after.turn === 1 && edges.size === 1 && edges.has( await role( page, 'ember' ) ) && pulse === 'none', 'with reduced motion, a swipe, the edges and the clock in the last ten seconds', `${ after.turn } turn; ${ edges.size } ${ edges.size === 1 ? 'colour' : 'colours' } at the edge; the clock ${ pulse === 'none' ? 'does not pulse' : 'pulses' }`, 'the swipe is a turn; the edges are lit and do not flicker; the clock does not pulse' );
	await page.context().close();
}

// 15. Sound.
console.log( '\n390 by 844, sound' );
{
	const page = await open( [ 390, 844, 3 ] );
	const before = await state( page );
	await play( page );
	const after = await state( page );
	bar( ! before.awake && after.awake, 'an audio context before the first tap, and after it', `${ before.awake ? 'made' : 'none' }, ${ after.awake ? 'made' : 'none' }`, 'none, then made' );
	bar( ! before.music && ! before.muted, 'the music and the sound, on a first visit', `music ${ before.music ? 'on' : 'off' }, sound ${ before.muted ? 'off' : 'on' }`, 'music off, sound on' );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const switches = await page.evaluate( () => [ ...document.querySelectorAll( '#paused .mg-switch' ) ].map( ( label ) => label.getBoundingClientRect().height ) );
	await page.tap( '#music' );
	await page.tap( '#sound' );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	await page.waitForTimeout( 300 );
	const kept = await state( page );
	bar( kept.music && kept.muted && switches.length === 2, 'the music turned on and the sound off, after a reload', `music ${ kept.music ? 'on' : 'off' }, sound ${ kept.muted ? 'off' : 'on' }`, 'music on, sound off: both remembered' );
	await page.context().close();
}

// 16. The sepia look.
console.log( '\n390 by 844, sepia' );
{
	const page = await open( [ 390, 844, 3 ] );
	await play( page );
	const now = await state( page );
	const neon = await pixel( page, brick( now ).x, brick( now ).y );
	await page.evaluate( () => window.__game.look( 'sepia' ) );
	await page.waitForTimeout( 200 );
	const sepia = await pixel( page, brick( now ).x, brick( now ).y );
	const want = await role( page, 'dusk' );
	bar( sepia === want && neon !== sepia, 'a brick of the wall, in neon and then in sepia', `rgb ${ neon }, then rgb ${ sepia }`, `repainted in sepia's own dusk (rgb ${ want })` );
	await page.context().close();
}
/** A place in the middle of a brick of the wall on the left of the floor. */
function brick( now ) {
	return { x: now.origin.left + ( now.layout.ox + 7 ) * now.layout.pixel, y: now.origin.top + ( now.layout.oy + 4 * 16 + 3 ) * now.layout.pixel };
}

// 18. A whole run, by a robot with a real finger.
if ( FULL ) {
	console.log( '\n390 by 844, a whole run' );
	// One gold short of the thief, so that this run unlocks it.
	const page = await open( [ 390, 844, 3 ], { search: '?debug=1', setup: `localStorage.getItem( '${ KEYS.bank }' ) || localStorage.setItem( '${ KEYS.bank }', '99' );` } );
	await play( page );
	const touch = await fingers( page );
	const bot = createBot( 'average', 11 );
	const started = Date.now();
	let last = null;
	let deepest = 1;
	while ( Date.now() - started < 240000 ) {
		const now = await state( page );
		if ( now.mode !== 'playing' ) {
			if ( now.mode === 'result' ) {
				last = now;
				break;
			}
			await page.waitForTimeout( 100 );
			continue;
		}
		deepest = Math.max( deepest, now.depth );
		// What the screen shows, in the shape the bot reads.
		const view = {
			hero: { ...now.at, hearts: now.hearts, most: now.most, attack: now.attack, key: now.key, spare: now.spare },
			slots: now.slots,
			depth: now.depth,
			floor: {
				tiles: [ ...now.floor.tiles ],
				spikesUp: now.floor.spikesUp,
				exit: now.floor.exit,
				boss: now.floor.boss,
				monsters: now.floor.monsters,
				items: new Map( now.floor.items.map( ( each ) => [ each.y * 7 + each.x, { kind: each.kind } ] ) ),
				blocks: new Map( now.floor.blocks.map( ( each ) => [ each.y * 7 + each.x, { kind: each.kind } ] ) ),
			},
		};
		const action = decide( bot, view );
		if ( typeof action === 'number' ) {
			await page.tap( `#slot-${ action }` );
		} else if ( action === 'wait' ) {
			await touch.land( 1, now.heroAt.x, now.heroAt.y );
			await touch.lift( 1 );
		} else {
			// Not always from the hero's tile: a thumb swipes wherever it is.
			await swipe( page, touch, action, { from: { x: 195, y: 560 } } );
		}
		await page.waitForTimeout( 110 );
	}
	await page.waitForFunction( () => document.getElementById( 'result' ).open, null, { timeout: 5000 } ).catch( () => {} );
	const end = last || await state( page );
	bar( end.mode === 'result' && deepest >= 3 && ! end.assisted, 'a robot with a real finger plays a whole run', `${ end.mode === 'result' ? `over by ${ end.ended } on floor ${ end.depth } after ${ round( ( Date.now() - started ) / 1000 ) } s` : 'not over' }, ${ end.gold } gold`, 'gets down at least two floors, and the run ends' );
	// The thief has just been unlocked: it is chosen for the next run, there on the result.
	await page.waitForTimeout( 700 );
	const offer = await page.evaluate( () => ( { line: document.getElementById( 'result-unlock' ).textContent, chosen: document.querySelector( '#result-heroes input:checked' )?.value || 'nobody', shown: ! document.getElementById( 'result-heroes' ).hidden } ) );
	await page.tap( '#result-go' );
	await page.waitForFunction( () => window.__game.state.mode === 'playing', null, { timeout: 3000 } ).catch( () => {} );
	const next = await state( page );
	bar( end.gold >= 1 && /^Thief unlocked!/.test( offer.line ) && offer.shown && offer.chosen === 'thief' && next.hero === 'thief' && next.spare === 1, 'a run that banks the gold for the thief', `"${ offer.line.slice( 0, 15 ) }", ${ offer.chosen } chosen on the result, and the next run is the ${ next.hero }'s`, 'says so, chooses the thief there on the result, and the next run is the thief\'s with no reload' );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	await page.waitForTimeout( 300 );
	const kept = await state( page );
	bar( end.result.gap === 'First best!', 'what the result says of a first score', `"${ end.result.gap }"`, '"First best!"' );
	bar( kept.best === end.score && kept.best > 0 && kept.bestDepth === end.depth, 'its best score and deepest floor, after a reload', `${ kept.best } and floor ${ kept.bestDepth }`, `${ end.score } and floor ${ end.depth }` );
	bar( kept.bank === 99 + end.gold && kept.played === 1 && kept.hero === 'thief', 'its gold banked on top of the 99, its runs counted and its hero kept, after a reload', `${ kept.bank } gold, ${ kept.played } run, ${ kept.hero }`, `${ 99 + end.gold } gold, 1 run, thief` );
	await page.context().close();
}

// 17. Nothing logged.
console.log( '\nEvery screen' );
bar( problems.length === 0, 'errors and warnings logged', problems.length ? `${ problems.length }: ${ problems[ 0 ] }` : '0', 'none' );

await browser.close();
console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures }` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
