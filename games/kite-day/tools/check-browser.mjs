/**
 * Flies Kite day in a real browser, at the sizes of real phones, with real
 * fingers and keys, and fails if something is clipped, covered, an error
 * is logged or a drag does not do what it should.
 *
 * The other checks run headless in Node. This one cannot: what it checks is
 * where the browser puts boxes and what a finger on the glass does. It needs
 * the game served over HTTP, Chrome installed, and the playwright-core
 * package, which the repository does not depend on, so say where it is:
 *
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core \
 *   node --experimental-default-type=module games/kite-day/tools/check-browser.mjs --url=http://127.0.0.1:8751/games/kite-day/
 *
 * The browser is always started muted, and every page it opens sends its
 * sound through a gain of zero before the speakers: nothing this check
 * does is heard, even if the browser's own mute fails.
 * --quick goes over one phone instead of five; --full adds a whole afternoon.
 * --chromium uses the Chromium that Playwright installs instead of Chrome.
 *
 * On each upright phone screen in SCREENS:
 *
 *   1. The title fits: the Play button is on screen and at least 48 CSS
 *      pixels tall, the picture is drawn inside its room and above the
 *      button, and the words say how for a finger.
 *   2. The HUD is inside the screen and no taller than the layout check
 *      allows for, its pause button 48 by 48, and its words at least 4.5
 *      to 1 against the band they sit on, which is painted in the page's
 *      ground. It shows three hearts, and a hollow one for each that is lost,
 *      and the spare heart of the first half minute after them, touching
 *      none of them and inside its box (also on a 568 by 320 screen).
 *   3. The sky the kite flies in starts below the line of coaching and
 *      ends above the two thirds line of the screen.
 *   4. Every line of coaching fits its row on one line, at 15 px or more.
 *   5. No text on the playing screen or in a dialog is under 15 px, and
 *      every number is set in Jersey 10.
 *   6. A finger does what it should: landing far from the kite moves
 *      nothing; dragging right moves the aim right by the drag's gain and
 *      the kite follows a moment behind and swings past; up lets line out
 *      and down reels it in; a second finger moves nothing.
 *   7. A pause under a held finger lets go of it: the finger moves
 *      nothing after, until it is lifted and set down again. The pause
 *      button, Escape and a hidden tab all pause, and nothing moves on
 *      while paused.
 *   8. The tail grows with the streak.
 *   9. The result fits on the screen with its three numbers and a button
 *      of 48 px, a press a fifth of a second after it opens and the finger that was
 *      flying the kite lifting from it do not start a new day, and one tap
 *      after that does, in under a second.
 *  10. What is stored is not trusted: a best that is not a whole number
 *      in range reads as none, and a real one is shown on the title.
 *
 * And once each:
 *
 *  11. On a phone lying down the sky still fits, the note to turn the
 *      phone shows, and the Play button is in reach.
 *  12. On a desktop the words say keys, the arrow keys steer and reel and
 *      stop when let go, and a mouse dragged off the side of the playfield
 *      goes on steering.
 *  13. With reduced motion asked for the game says so to itself, the title
 *      picture holds still, and a day still plays.
 *  14. Sound: no audio context is made before the first tap; the music is
 *      off until it is asked for; turning sound off is remembered.
 *  15. Nothing is logged as an error or a warning, on any screen.
 *  16. With --full, a robot that only reads what the screen shows and
 *      drags a real pointer flies one whole afternoon in real time, about
 *      three minutes: it must see the sun go down, and the best score and
 *      the longest chain must be there after a reload.
 *
 * To see that the check can fail, break the page on purpose: the check
 * rewrites the game's files as the browser asks for them. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=notitle    the title's picture has no room                  (1)
 *   --break=mum        the lean is never taught                         (4)
 *   --break=faintlink  the line from the cross to the kite is dim       (2)
 *   --break=linger     the lull's arrows stay up behind the result      (9)
 *   --break=anybutton  the pause button answers any button, lifted anywhere (12)
 *   --break=shytag     a lost multiplier is not shown once it is back to one (9)
 *   --break=frozen     a kite that comes down on the last heart hangs in the air (9)
 *   --break=wrap       the count of days played runs past what is believed (10)
 *   --break=cramped    the hearts crowd the HUD on a phone lying down   (11)
 *   --break=pinned     the spare heart is pinned over the hearts       (2)
 *   --break=thumby     the thumb shows on a desktop told to use keys   (12)
 *   --break=clicky     the pause button only answers a click            (7)
 *   --break=stale      a turned screen keeps the finger's old place     (6)
 *   --break=plainkite  the kite has no rim                              (2)
 *   --break=mousekeys  a mouse that drags is still told about keys      (12)
 *   --break=hasty      a day is counted the moment it starts            (10)
 *   --break=misnamed   every day cut short is called Tangled            (9)
 *   --break=ponly      P pauses and does not go on                      (12)
 *   --break=abrupt     the day ends without the kite being reeled in    (9)
 *   --break=squat      the Play button is 30 px tall                    (1)
 *   --break=keyed      the words are for a keyboard, on a phone         (1)
 *   --break=bare       the band under the HUD is not painted            (2)
 *   --break=tiny       the pause button is 30 px                        (2)
 *   --break=tallhud    the HUD is twice as tall                         (2, 3)
 *   --break=faint      the HUD's words are dim                          (2)
 *   --break=heartless  a lost heart looks like any other                (2)
 *   --break=lowsky     the sky hangs 70 pixels lower                    (3)
 *   --break=wordy      a line of coaching is a paragraph                (4)
 *   --break=small      the coaching is set at 11 px                     (5)
 *   --break=serif      numbers are set in the face for words            (5)
 *   --break=absolute   a finger that lands moves the aim                (6)
 *   --break=jumpy      a finger that lands is counted from the corner   (6)
 *   --break=mirror     dragging right steers left                       (6)
 *   --break=glued      the kite goes where the aim is at once           (6)
 *   --break=reelless   dragging up and down does nothing                (6)
 *   --break=twohands   any finger steers                                (6)
 *   --break=cling      a pause does not let go of the finger            (7)
 *   --break=tabby      a hidden tab does not pause                      (7)
 *   --break=restless   the day goes on behind the pause dialog          (7)
 *   --break=fineprint  the pause dialog's note is set at 11 px          (7)
 *   --break=bald       the tail never grows                             (8)
 *   --break=sunk       the result is off the foot of the screen         (9)
 *   --break=instant    the result goes on at a press in its first moments (9)
 *   --break=slowgo     the result ignores taps for five seconds         (9)
 *   --break=fibber     the result shows a score one too many            (9)
 *   --break=smallresult the result's labels are set at 11 px            (9)
 *   --break=trusting   whatever is stored is believed                   (10)
 *   --break=noturn     no note to turn the phone                        (11)
 *   --break=deaf       the arrow keys do nothing                        (12)
 *   --break=keyless    the words are for a finger, on a desktop         (12)
 *   --break=fenced     a mouse off the playfield is not followed        (12)
 *   --break=shaky      reduced motion is ignored                        (13)
 *   --break=stillborn  a day with reduced motion throws                 (13, 15)
 *   --break=eager      sound is started as the page loads               (14)
 *   --break=tuneful    the music is on from the start                   (14)
 *   --break=amnesia    the music switch is not remembered               (14)
 *   --break=noisy      the page logs a warning                          (15)
 *   --break=forgetful  nothing is stored (needs --full)                 (16)
 *   --break=becalmed   the wind never lifts the kite (needs --full)     (16)
 */

import { createRequire } from 'node:module';
import { createBot, decide, PROFILES } from '../bot.js';

const MODES = [ 'mum', 'faintlink', 'linger', 'anybutton', 'shytag', 'frozen', 'wrap', 'cramped', 'clicky', 'stale', 'plainkite', 'mousekeys', 'hasty', 'misnamed', 'ponly', 'abrupt', 'squat', 'keyed', 'bare', 'absolute', 'fineprint', 'fibber', 'smallresult', 'keyless', 'stillborn', 'amnesia', 'notitle', 'tiny', 'tallhud', 'faint', 'heartless', 'lowsky', 'wordy', 'small', 'serif', 'jumpy', 'mirror', 'glued', 'reelless', 'twohands', 'cling', 'tabby', 'restless', 'bald', 'sunk', 'instant', 'slowgo', 'trusting', 'noturn', 'deaf', 'fenced', 'shaky', 'eager', 'tuneful', 'noisy', 'forgetful', 'becalmed', 'pinned', 'thumby' ];
// The breaks that only a whole afternoon shows up.
const WHOLE = [ 'forgetful', 'becalmed' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const FULL = 'full' in args || WHOLE.includes( sabotage );
const BASE = args.url || 'http://127.0.0.1:8751/games/kite-day/';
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
const BEST_KEY = 'mg-kite-day-best';
const CHAIN_KEY = 'mg-kite-day-chain';
// The tallest the HUD may be, in CSS pixels: what check-input.mjs lays every screen out with.
const HUD = 58;

// Each break: a file of the game, and what to change in it as it is served; or a rule of CSS to add to the page.
const REWRITES = {
	clicky: [ 'game.js', "elements.pause.addEventListener( 'pointerup', ( event ) => {", "elements.pause.addEventListener( 'pointerupx', ( event ) => {" ],
	mum: [ 'game.js', 'if ( game.short >= 1 ) {', 'if ( game.short >= 99 ) {' ],
	faintlink: [ 'render.js', "export const LINK = [ 'ink', 'paper' ];", "export const LINK = [ 'mist', 'mist' ];" ],
	linger: [ 'game.js', "	} else if ( game.mode === 'ending' ) {\n		game.view.lull = null;", "	} else if ( game.mode === 'ending' ) {" ],
	anybutton: [ 'game.js', 'if ( event.pointerId === game.pausing && event.button <= 0 && inside ) {', 'if ( true ) {' ],
	shytag: [ 'game.js', 'const tag = lost ? game.lostWas : now;', 'const tag = now;' ],
	frozen: [ 'game.js', "			if ( run.cause === 'land' ) {", '			if ( false ) {' ],
	wrap: [ 'game.js', 'game.played = Math.min( 999999, game.played + 1 );', 'game.played = game.played + 1;' ],
	stale: [ 'input.js', 'stale: false', 'stale: true' ],
	plainkite: [ 'sprites.js', "export const KITE_RIM = [ 'ink', 'ink', 'paper' ];", "export const KITE_RIM = [ 'hot', 'hot', 'hot' ];" ],
	mousekeys: [ 'game.js', 'if ( keys !== game.keys ) {', "if ( ( keys || how === 'touch' ) && keys !== game.keys ) {" ],
	hasty: [ 'game.js', 'const PLAYED_AFTER = 30;', 'const PLAYED_AFTER = 0;' ],
	misnamed: [ 'game.js', "ENDINGS[ sundown ? 'sundown' : run.cause ] || ENDINGS.rival", "sundown ? 'Sundown' : 'Tangled'" ],
	ponly: [ 'game.js', "} else if ( event.code === 'KeyP' && ! event.repeat && elements.paused.open ) {", '} else if ( false ) {' ],
	abrupt: [ 'game.js', 'const FINALE = 2.2;', 'const FINALE = 0.05;' ],
	lowsky: [ 'layout.js', 'SKY = { drop: 0 }', 'SKY = { drop: 70 }' ],
	wordy: [ 'rules.js', "rings: () => 'Fly through the rings.'", "rings: () => 'Steer the kite so that it passes through the middle of each of the rings in turn.'" ],
	jumpy: [ 'input.js', 'jumpy: false', 'jumpy: true' ],
	mirror: [ 'input.js', 'DRAG = { x: 1.5,', 'DRAG = { x: -1.5,' ],
	glued: [ 'rules.js', 'steer: 17,', 'steer: 4000,' ],
	reelless: [ 'input.js', 'return { dx: dx * DRAG.x, dy: dy * DRAG.y };', 'return { dx: dx * DRAG.x, dy: 0 };' ],
	twohands: [ 'input.js', 'twohands: false', 'twohands: true' ],
	cling: [ 'input.js', 'cling: false', 'cling: true' ],
	tabby: [ 'game.js', "document.addEventListener( 'visibilitychange', () => document.hidden && pause() );", '' ],
	restless: [ 'game.js', "if ( game.mode === 'title' || game.frozen || ! game.run ) {", "if ( game.mode === 'paused' ) {\n\t\tadvance( game.run );\n\t\tgame.run.events.length = 0;\n\t}\n\tif ( game.mode === 'title' || game.frozen || ! game.run ) {" ],
	bald: [ 'rules.js', 'TAIL = { most: 40,', 'TAIL = { most: 2,' ],
	instant: [ 'game.js', 'const DIALOG_GUARD = 600;', 'const DIALOG_GUARD = 0;' ],
	slowgo: [ 'game.js', 'const DIALOG_GUARD = 600;', 'const DIALOG_GUARD = 5000;' ],
	trusting: [ 'game.js', "return kept !== null && /^\\d+$/.test( kept ) && Number.isInteger( value ) && value >= 0 && value <= most ? value : 0;", 'return kept === null ? 0 : value;' ],
	deaf: [ 'input.js', 'ArrowRight: [ 1, 0 ]', 'ArrowRight: [ 0, 0 ]' ],
	fenced: [ 'input.js', 'const { dx, dy } = dragMove( drag, event.pointerId, stage.point( report ) );', 'if ( stage.point( report ).x < 0 ) {\n\t\t\t\tcontinue;\n\t\t\t}\n\t\t\tconst { dx, dy } = dragMove( drag, event.pointerId, stage.point( report ) );' ],
	keyed: [ 'game.js', "keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,", 'keys: true,' ],
	keyless: [ 'game.js', "keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,", 'keys: false,' ],
	bare: [ 'render.js', 'ctx.fillRect( 0, 0, layout.width, layout.top );', '' ],
	absolute: [ 'input.js', "onUse( event.pointerType || 'mouse' );", "steer( run(), 30, 0 );\n\t\tonUse( event.pointerType || 'mouse' );" ],
	fibber: [ 'game.js', "elements[ 'result-score' ].textContent = run.score;", "elements[ 'result-score' ].textContent = run.score + 1;" ],
	stillborn: [ 'render.js', "	if ( ! still ) {\n		for ( const cloud of scene.clouds ) {", "	if ( still ) {\n		throw new Error( 'Nothing moves, on purpose.' );\n	}\n	if ( ! still ) {\n		for ( const cloud of scene.clouds ) {" ],
	amnesia: [ 'audio.js', "localStorage.setItem( MUSIC_KEY, musicOn ? '1' : '0' );", '' ],
	shaky: [ 'game.js', 'const still = () => stillness.matches ||', 'const still = () => false && stillness.matches ||' ],
	eager: [ 'game.js', 'loop.start();', 'sound.tap();\nloop.start();' ],
	tuneful: [ 'audio.js', "musicOn = localStorage.getItem( MUSIC_KEY ) === '1';", "musicOn = localStorage.getItem( MUSIC_KEY ) !== '0';" ],
	noisy: [ 'game.js', 'loop.start();', "console.warn( 'A warning, on purpose.' );\nloop.start();" ],
	heartless: [ 'game.js', "#${ lost ? 'heart-empty' : 'heart' }", '#heart' ],
	forgetful: [ 'game.js', 'localStorage.setItem( key, value );', '' ],
	becalmed: [ 'rules.js', 'lift: 340,', 'lift: 120,' ],
	thumby: [ 'game.js', 'game.thumb = game.coached && ! game.flown && ! game.keys &&', 'game.thumb = game.coached && ! game.flown &&' ],
};
const STYLES = {
	notitle: '#title-art { display: none; }',
	cramped: '.kd-day { flex: 0 0 9rem !important; max-width: none !important; }',
	squat: '#play { min-height: 0 !important; height: 30px !important; padding-block: 0 !important; }',
	fineprint: '#paused p { font-size: 11px !important; }',
	smallresult: '#result .mg-stat__label { font-size: 11px !important; }',
	tiny: '#pause { width: 30px !important; height: 30px !important; min-width: 0 !important; min-height: 0 !important; }',
	tallhud: '.mg-hud { padding-top: 64px !important; }',
	faint: '.mg-hud .mg-stat__label { color: var(--haze) !important; }',
	small: '.kd-hint { font-size: 11px !important; }',
	serif: '.mg-num { font-family: var(--font-body) !important; }',
	sunk: '#result { margin-bottom: -220px !important; }',
	pinned: '.kd-day { position: relative; } .kd-spare { position: absolute !important; top: 6px; left: 6px; }',
	noturn: '.kd-turn { display: none !important; }',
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
const browser = await chromium.launch( { ...( 'chromium' in args ? {} : { channel: 'chrome' } ), args: [ '--mute-audio' ] } );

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
let rewrote = 0;

async function open( [ width, height, ratio ], { search = '?debug=1&seed=7', setup, touch = true, still = false } = {} ) {
	const context = await browser.newContext( { viewport: { width, height }, deviceScaleFactor: ratio, hasTouch: touch, isMobile: touch, reducedMotion: still ? 'reduce' : 'no-preference' } );
	await context.addInitScript( silence );
	if ( setup ) {
		await context.addInitScript( setup );
	}
	if ( REWRITES[ sabotage ] ) {
		const [ file, from, to ] = REWRITES[ sabotage ];
		await context.route( `**/kite-day/${ file }`, async ( route ) => {
			const response = await route.fetch();
			const body = await response.text();
			if ( ! body.includes( from ) ) {
				console.error( `--break=${ sabotage }: nothing to change in ${ file }` );
				process.exit( 2 );
			}
			rewrote++;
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

/** The spare heart against the hearts before it and the box it is in, in CSS pixels: { shown, gap, over }. */
const spareFit = ( page ) => page.evaluate( () => {
	const spare = document.getElementById( 'spare' );
	const icons = [ ...document.querySelectorAll( '#lives .mg-icon' ) ].map( ( icon ) => icon.getBoundingClientRect() );
	const own = spare.getBoundingClientRect();
	const day = document.querySelector( '.kd-day' ).getBoundingClientRect();
	const shown = ! spare.hasAttribute( 'hidden' ) && own.width > 0;
	const gap = Math.min( ...icons.map( ( icon ) => ( own.left >= icon.right || own.right <= icon.left || own.top >= icon.bottom || own.bottom <= icon.top ? Math.max( own.left - icon.right, icon.left - own.right ) : -1 ) ) );
	return { shown, gap, over: Math.max( own.right - day.right, day.left - own.left ) };
} );
const box = ( page, selector ) => page.evaluate( ( query ) => {
	const rect = document.querySelector( query ).getBoundingClientRect();
	return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
}, selector );
const round = ( value ) => Math.round( value );

/** Starts a day. */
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
		async move( id, x, y, steps = 6 ) {
			const [ fromX, fromY ] = down.get( id );
			for ( let step = 1; step <= steps; step++ ) {
				down.set( id, [ fromX + ( ( x - fromX ) * step ) / steps, fromY + ( ( y - fromY ) * step ) / steps ] );
				await send( 'touchMove' );
				await page.waitForTimeout( 16 );
			}
		},
		async lift( id ) {
			// The browser is told which fingers are still down: the one that is not has lifted.
			down.delete( id );
			await send( 'touchEnd' );
		},
		async clear() {
			down.clear();
			await session.send( 'Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] } ).catch( () => {} );
		},
	};
}

console.log( `Kite day browser check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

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
	bar( ( inRoom || ( height < 500 && picture && picture.height === 0 ) ) && art.bottom <= button.top + 0.5 && ( art.height >= 60 || height < 500 ), 'the picture on the title', picture && picture.height ? `${ picture.height } art px tall in a room of ${ room.height }, which ends ${ round( button.top - art.bottom ) } px above the Play button` : `not drawn, in a room ${ round( art.height ) } px tall`, 'drawn inside its room, clear of the Play button; on a screen under 500 px tall it may be left out' );
	bar( /^Drag/.test( how ), 'the title says how, for a finger', `"${ how.slice( 0, 28 ) }..."`, 'says Drag' );

	// 2. The HUD.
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
		// The HUD and the coaching sit on a band at the top of the canvas, which is painted in the page's ground.
		const ground = getComputedStyle( document.body ).backgroundColor;
		return [ '.mg-stat__label', '#score', '#hint' ].map( ( query ) => {
			const [ high, low ] = [ light( getComputedStyle( document.querySelector( query ) ).color ), light( ground ) ].sort( ( a, b ) => b - a );
			return ( high + 0.05 ) / ( low + 0.05 );
		} );
	} );
	bar( Math.min( ...contrast ) >= 4.5, 'HUD and coaching words against the band under them', `${ Math.min( ...contrast ).toFixed( 1 ) } to 1`, 'at least 4.5 to 1' );
	const band = await page.evaluate( () => {
		// The band itself, as it is painted: the pixel under the middle of the score.
		const canvas = document.getElementById( 'game' );
		const rect = canvas.getBoundingClientRect();
		const at = document.getElementById( 'score' ).getBoundingClientRect();
		const scale = canvas.width / rect.width;
		// Read from a copy made for reading, so that the game's own canvas is left as it is.
		const copy = new OffscreenCanvas( 1, 1 ).getContext( '2d', { willReadFrequently: true } );
		copy.drawImage( canvas, -Math.floor( ( at.right + 2 - rect.left ) * scale ), -Math.floor( ( at.top + at.height / 2 - rect.top ) * scale ) );
		const data = copy.getImageData( 0, 0, 1, 1 ).data;
		const ground = getComputedStyle( document.body ).backgroundColor.match( /\d+/g ).slice( 0, 3 ).map( Number );
		return { painted: [ ...data ].slice( 0, 3 ), ground };
	} );
	bar( band.painted.join() === band.ground.join(), 'the band the HUD sits on is painted in the page\'s ground', `rgb ${ band.painted.join( ' ' ) }`, `rgb ${ band.ground.join( ' ' ) }` );
	const hearts = async () => page.evaluate( () => [ ...document.querySelectorAll( '#lives use' ) ].map( ( use ) => use.getAttribute( 'href' ).split( '#' )[ 1 ] ).join( ' ' ) );
	const spare = await spareFit( page );
	bar( spare.shown && spare.gap >= 0 && spare.over <= 0.5, 'the spare heart, its gap to the nearest heart, and how far it runs out of its box (set first, round 5)', `${ spare.shown ? 'shown' : 'not shown' }, ${ spare.gap.toFixed( 1 ) } px, ${ Math.max( 0, spare.over ).toFixed( 1 ) } px`, 'shown, touching no heart, inside' );
	const three = await hearts();
	await page.evaluate( () => window.__game.hearts( 1 ) );
	const one = await hearts();
	bar( three === 'heart heart heart' && one === 'heart heart-empty heart-empty', 'the hearts shown with three left, and with one', `${ three }; ${ one }`, 'three whole; one whole and two hollow' );

	// The kite's rim against every band of the sky, in both looks: whichever of its tones stands out more.
	const rim = await page.evaluate( () => {
		const light = ( colour ) => {
			const [ red, green, blue ] = colour.match( /[0-9a-f]{2}/gi ).map( ( pair ) => {
				const share = parseInt( pair, 16 ) / 255;
				return share <= 0.03928 ? share / 12.92 : ( ( share + 0.055 ) / 1.055 ) ** 2.4;
			} );
			return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
		};
		const was = document.documentElement.dataset.look;
		let worst = Infinity;
		let where = '';
		for ( const look of [ 'neon', 'sepia' ] ) {
			document.documentElement.dataset.look = look;
			const style = getComputedStyle( document.documentElement );
			const tone = ( role ) => light( style.getPropertyValue( `--${ role }` ).trim() );
			for ( const band of [ 'ultra-deep', 'ice-deep', 'ice', 'hot-deep', 'volt-deep' ] ) {
				const best = Math.max( ...window.__game.state.kiteRim.map( ( role ) => {
					const [ high, low ] = [ tone( role ), tone( band ) ].sort( ( a, b ) => b - a );
					return ( high + 0.05 ) / ( low + 0.05 );
				} ) );
				if ( best < worst ) {
					worst = best;
					where = `${ look } ${ band }`;
				}
			}
		}
		document.documentElement.dataset.look = was;
		// The same for the dashes that join the cross to the kite.
		let faint = Infinity;
		for ( const look of [ 'neon', 'sepia' ] ) {
			document.documentElement.dataset.look = look;
			const style = getComputedStyle( document.documentElement );
			const tone = ( role ) => light( style.getPropertyValue( `--${ role }` ).trim() );
			for ( const band of [ 'ultra-deep', 'ice-deep', 'ice', 'hot-deep', 'volt-deep' ] ) {
				faint = Math.min( faint, Math.max( ...window.__game.state.link.map( ( role ) => {
					const [ high, low ] = [ tone( role ), tone( band ) ].sort( ( a, b ) => b - a );
					return ( high + 0.05 ) / ( low + 0.05 );
				} ) ) );
			}
		}
		document.documentElement.dataset.look = was;
		return { worst, where, rim: window.__game.state.kiteRim.join( ', ' ), faint, link: window.__game.state.link.join( ', ' ) };
	} );
	bar( rim.worst >= 3, 'the least the kite\'s rim stands out from a band of the sky, in either look (set first, round 2)', `${ rim.worst.toFixed( 1 ) } to 1 (${ rim.where }; rim of ${ rim.rim })`, 'at least 3 to 1' );

	bar( rim.faint >= 3, 'the least the dashes from the cross to the kite stand out from a band of the sky, in either look (set first, round 4)', `${ rim.faint.toFixed( 1 ) } to 1 (dashes of ${ rim.link })`, 'at least 3 to 1' );

	// 3. The sky.
	now = await state( page );
	const notice = await box( page, '#notice' );
	const sky = { top: now.origin.top + now.layout.oy * now.layout.pixel, bottom: now.origin.top + now.layout.foot * now.layout.pixel, left: now.origin.left + now.layout.ox * now.layout.pixel, right: now.origin.left + ( now.layout.ox + 180 ) * now.layout.pixel };
	bar( sky.top >= notice.bottom - 0.5 && sky.bottom <= ( height * 2 ) / 3 + 0.5 && sky.left >= -0.5 && sky.right <= width + 0.5 && now.layout.fits, 'the sky the kite flies in', `from ${ round( sky.top ) } to ${ round( sky.bottom ) } px down, ${ round( sky.left ) } to ${ round( sky.right ) } across`, `below the coaching at ${ round( notice.bottom ) }, above two thirds at ${ round( ( height * 2 ) / 3 ) }, inside ${ width }` );

	// 4. Every line of coaching.
	const lines = await page.evaluate( () => {
		const hint = document.getElementById( 'hint' );
		const row = document.getElementById( 'notice' ).getBoundingClientRect();
		const was = [ hint.innerHTML, hint.hidden ];
		hint.hidden = false;
		const out = { lines: 0, spill: 0, tallest: 0, size: parseFloat( getComputedStyle( hint ).fontSize ), worst: '' };
		const one = parseFloat( getComputedStyle( hint ).lineHeight ) || out.size * 1.2;
		for ( const line of window.__game.lines ) {
			hint.textContent = line;
			const words = hint.getBoundingClientRect();
			out.lines++;
			const spills = words.left < row.left - 0.5 || words.right > row.right + 0.5 || words.top < row.top - 0.5 || words.bottom > row.bottom + 0.5 || words.height > one * 1.5;
			if ( spills && ! out.worst ) {
				out.worst = line;
			}
			out.spill += spills ? 1 : 0;
		}
		[ hint.innerHTML, hint.hidden ] = was;
		return out;
	} );
	bar( lines.lines >= 20 && lines.spill === 0 && lines.size >= 15, 'lines of coaching that do not fit their row on one line, and the size they are set at', `${ lines.spill } of ${ lines.lines }${ lines.worst ? ` ("${ lines.worst }")` : '' }, ${ lines.size.toFixed( 1 ) } px`, '0, at least 15 px' );

	// 5. Text sizes and the face for numbers.
	const text = async () => page.evaluate( () => {
		let smallest = Infinity;
		let where = '';
		let plain = 0;
		const visible = ( element ) => element.getClientRects().length && getComputedStyle( element ).visibility !== 'hidden';
		for ( const element of document.querySelectorAll( 'body *' ) ) {
			if ( ! visible( element ) || element.closest( '#title' ) ) {
				continue;
			}
			const own = [ ...element.childNodes ].some( ( node ) => node.nodeType === 3 && node.textContent.trim() );
			if ( own ) {
				const size = parseFloat( getComputedStyle( element ).fontSize );
				if ( size < smallest ) {
					smallest = size;
					where = element.id || element.className || element.tagName;
				}
				if ( /\d/.test( [ ...element.childNodes ].filter( ( node ) => node.nodeType === 3 ).map( ( node ) => node.textContent ).join( '' ) ) && ! /Jersey/.test( getComputedStyle( element ).fontFamily.split( ',' )[ 0 ] ) ) {
					plain++;
				}
			}
		}
		return { smallest, where, plain };
	} );
	await page.evaluate( () => window.__game.streak( 9 ) );
	await page.waitForTimeout( 120 );
	const playing = await text();
	bar( playing.smallest >= 15 && playing.plain === 0, 'smallest text while playing, and numbers not in Jersey 10', `${ playing.smallest.toFixed( 1 ) } px (${ playing.where }), ${ playing.plain }`, 'at least 15 px, 0' );

	// 8. The tail grows with the streak. (Here, while the streak is set.)
	const short = now.tail;
	await page.waitForTimeout( 300 );
	const long = ( await state( page ) ).tail;
	bar( short <= 3 && long >= short + 8, 'ribbons in the tail with no streak, and with a streak of 9', `${ short } and ${ long }`, 'at most 3, and at least 8 more' );
	await page.context().close();

	// 6. A finger. A fresh day, so the first seconds are quiet.
	page = await open( screen );
	await play( page );
	const touch = await fingers( page );
	now = await state( page );
	const gainX = now.drag.x / now.layout.pixel;
	const gainY = now.drag.y / now.layout.pixel;
	await page.waitForTimeout( 900 );
	let before = await state( page );
	// It lands in the bottom corner, far from the kite.
	await touch.land( 1, width - 30, height - 60 );
	await page.waitForTimeout( 120 );
	let after = await state( page );
	const landing = Math.hypot( after.view.aim.x - before.view.aim.x, after.view.aim.y - before.view.aim.y );
	bar( landing < 0.01 && after.dragging, 'the aim moves when a finger lands far from the kite', `${ landing.toFixed( 2 ) } units`, '0' );
	// It drags 40 px left, quickly, while the page writes down where the aim and the kite are at every frame.
	before = after;
	await page.evaluate( () => {
		const trace = ( window.__trace = [] );
		const from = window.__game.state.view.time;
		window.__traced = false;
		// By the game's own clock, a second and a half of it, however fast this machine draws.
		const note = () => {
			const { view } = window.__game.state;
			trace.push( [ view.aim.x, view.kite.x ] );
			if ( view.time - from < 1.5 ) {
				requestAnimationFrame( note );
			} else {
				window.__traced = true;
			}
		};
		note();
	} );
	await touch.move( 1, width - 70, height - 60, 3 );
	await page.waitForFunction( () => window.__traced, null, { timeout: 20000 } );
	after = await state( page );
	const trace = await page.evaluate( () => window.__trace );
	const dragged = after.view.aim.x - before.view.aim.x;
	bar( Math.abs( dragged + 40 * gainX ) < 1.5, 'the aim moves for a finger dragged 40 px left', `${ dragged.toFixed( 1 ) } units`, `${ ( -40 * gainX ).toFixed( 1 ) } units, the drag's gain` );
	// The frame the aim got to where it was going, and how far the kite had come by then.
	const there = trace.find( ( [ aim ] ) => Math.abs( aim - after.view.aim.x ) < 0.5 ) || trace[ trace.length - 1 ];
	const lag = ( there[ 1 ] - trace[ 0 ][ 1 ] ) / ( there[ 0 ] - trace[ 0 ][ 0 ] || 1 );
	const follow = after.view.kite.x - before.view.kite.x;
	const past = Math.min( ...trace.map( ( [ , kite ] ) => kite ) ) - trace[ trace.length - 1 ][ 1 ];
	bar( lag < 0.6 && follow < -0.6 * 40 * gainX && past < -0.5, 'how far the kite has followed when the aim arrives, how far it has gone a second and a half later, and how far past that it swung', `${ ( lag * 100 ).toFixed( 0 ) }% of the way, ${ follow.toFixed( 1 ) } units, ${ ( -past ).toFixed( 1 ) } units past`, `under 60%: it lags; at least ${ ( -0.6 * 40 * gainX ).toFixed( 1 ) } units; more than 0.5 past: it overshoots` );
	// Up lets line out, down reels it in.
	before = after;
	await touch.move( 1, width - 70, height - 90 );
	await page.waitForTimeout( 500 );
	const up = await state( page );
	await touch.move( 1, width - 70, height - 50 );
	await page.waitForTimeout( 500 );
	const down = await state( page );
	bar( Math.abs( up.view.aim.y - before.view.aim.y + 30 * gainY ) < 1.5 && up.line > before.line + 5 && down.line < up.line - 5, 'the aim and the line for a finger dragged 30 px up, then the line for 40 px down', `${ ( up.view.aim.y - before.view.aim.y ).toFixed( 1 ) } units, line ${ before.line.toFixed( 0 ) } to ${ up.line.toFixed( 0 ) }, then ${ down.line.toFixed( 0 ) }`, `${ ( -30 * gainY ).toFixed( 1 ) } units, let out, then reeled in` );
	// A second finger lands and wanders.
	before = await state( page );
	await touch.land( 2, 60, height - 200 );
	await touch.move( 2, 160, height - 120 );
	await page.waitForTimeout( 100 );
	after = await state( page );
	const second = Math.hypot( after.view.aim.x - before.view.aim.x, after.view.aim.y - before.view.aim.y );
	bar( second < 0.01, 'the aim moves while a second finger wanders', `${ second.toFixed( 2 ) } units`, '0' );
	await touch.clear();

	// The phone is turned under a finger that is down, and turned back: the next report moves nothing.
	await touch.land( 1, width / 2, height - 80 );
	await touch.move( 1, width / 2 + 6, height - 80, 2 );
	await page.setViewportSize( { width: width - 40, height: height - 60 } );
	await page.waitForTimeout( 250 );
	before = await state( page );
	await touch.move( 1, width / 2 + 8, height - 80, 1 );
	await page.waitForTimeout( 80 );
	after = await state( page );
	const turned = Math.hypot( after.view.aim.x - before.view.aim.x, after.view.aim.y - before.view.aim.y );
	await touch.clear();
	await page.setViewportSize( { width, height } );
	await page.waitForTimeout( 250 );
	bar( turned < 0.01, 'the aim moves for the first report after the screen changes size under a finger (set first, round 2)', `${ turned.toFixed( 1 ) } units`, '0' );

	// The pause button with another finger resting on the screen.
	const where = await box( page, '#pause' );
	await touch.land( 1, 60, height - 60 );
	await touch.land( 2, where.left + where.width / 2, where.top + where.height / 2 );
	// Both lift together: with two fingers down the browser sends no click, only each finger coming up.
	await touch.clear();
	await page.waitForTimeout( 200 );
	const both = ( await state( page ) ).mode;
	bar( both === 'paused', 'the game after the pause button is tapped while another finger is on the screen (set first, round 2)', both, 'paused' );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 150 );

	// 7. Pause under a held finger.
	await touch.land( 1, width / 2, height - 80 );
	await touch.move( 1, width / 2 + 10, height - 80, 2 );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const paused = await state( page );
	const open1 = await page.evaluate( () => document.getElementById( 'paused' ).open );
	await page.waitForTimeout( 400 );
	const held = await state( page );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 150 );
	before = await state( page );
	await touch.move( 1, width / 2 - 60, height - 140 );
	await page.waitForTimeout( 100 );
	after = await state( page );
	const stray = Math.hypot( after.view.aim.x - before.view.aim.x, after.view.aim.y - before.view.aim.y );
	await touch.clear();
	await touch.land( 1, 40, height - 40 );
	await touch.move( 1, 60, height - 40, 2 );
	await page.waitForTimeout( 100 );
	const again = ( await state( page ) ).view.aim.x - after.view.aim.x;
	await touch.clear();
	bar( open1 && paused.mode === 'paused' && before.mode === 'playing' && stray < 0.01 && Math.abs( again - 20 * gainX ) < 1.5, 'the aim moves for a finger held through a pause and then moved, and for one set down afresh and moved 20 px', `${ stray.toFixed( 2 ) } and ${ again.toFixed( 1 ) } units`, `0 and ${ ( 20 * gainX ).toFixed( 1 ) }` );
	bar( Math.abs( held.time - paused.time ) < 1e-9, 'seconds the day moves on in 0.4 s of pause', ( held.time - paused.time ).toFixed( 3 ), '0' );
	await page.tap( '#pause' );
	await page.waitForTimeout( 150 );
	const byButton = ( await state( page ) ).mode;
	const focus = await page.evaluate( () => document.activeElement?.textContent || '' );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 150 );
	await page.evaluate( () => {
		Object.defineProperty( document, 'hidden', { configurable: true, get: () => true } );
		document.dispatchEvent( new Event( 'visibilitychange' ) );
		delete document.hidden;
	} );
	await page.waitForTimeout( 150 );
	const byTab = ( await state( page ) ).mode;
	bar( byButton === 'paused' && /Keep flying/.test( focus ) && byTab === 'paused', 'the game after the pause button, where the focus is, and after the tab is hidden', `${ byButton }, on "${ focus.trim() }", ${ byTab }`, 'paused, on Keep flying, paused' );
	const dialog = await text();
	bar( dialog.smallest >= 15, 'smallest text in the pause dialog', `${ dialog.smallest.toFixed( 1 ) } px (${ dialog.where })`, 'at least 15 px' );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 150 );

	// 9. The result. A finger is down as the day ends, as the one flying the kite would be, where the result will come up.
	await touch.land( 1, width / 2, height - 110 );
	// And the page itself presses the result's button a fifth of a second after it opens, by its own clock, as a
	// thumb still tapping at the sky would: timed there so that a busy machine cannot make it late.
	await page.evaluate( () => new MutationObserver( ( changes, watcher ) => {
		if ( document.getElementById( 'result' ).open ) {
			watcher.disconnect();
			setTimeout( () => {
				document.dispatchEvent( new PointerEvent( 'pointerdown', { bubbles: true } ) );
				document.getElementById( 'result-go' ).click();
			}, 200 );
			// And looks, a fifth of a second after that, at whether the result is still up.
			setTimeout( () => ( window.__early = window.__game.state.mode ), 400 );
		}
	} ).observe( document.getElementById( 'result' ), { attributes: true } ) );
	// The page times the end of the day itself: from the sun going down to the result, and where the kite is drawn just before.
	await page.evaluate( () => {
		window.__end = { from: null, took: null, gap: null };
		const look = () => {
			const now = window.__game.state;
			if ( now.mode === 'ending' ) {
				window.__end.from ??= performance.now();
				window.__end.gap = Math.hypot( now.shownAt.x - now.handAt.x, now.shownAt.y - now.handAt.y );
			}
			if ( now.mode === 'result' ) {
				window.__end.took = performance.now() - ( window.__end.from ?? performance.now() );
				return;
			}
			requestAnimationFrame( look );
		};
		look();
	} );
	// Flown to the last half second, then left to end by itself, as it does for a player.
	await page.evaluate( () => window.__game.seek( 179.5, 'sharp' ) );
	await page.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 30000 } ).catch( () => {} );
	// The card steps open over a quarter of a second: it is measured once it has.
	await page.waitForTimeout( 320 );
	const ended = await state( page );
	const card = await box( page, '#result' );
	const go = await box( page, '#result-go' );
	const shown = await page.evaluate( () => [ 'result-score', 'result-chain', 'result-best' ].map( ( id ) => document.getElementById( id ).textContent ) );
	bar( ended.mode === 'result' && card.top >= 0 && card.bottom <= height + 0.5 && card.left >= 0 && card.right <= width + 0.5 && go.height >= 48, 'the result', `${ ended.mode }, from ${ round( card.top ) } to ${ round( card.bottom ) } px down, its button ${ round( go.height ) } px tall`, `on the screen of ${ height }, the button at least 48 px` );
	bar( shown[ 0 ] === String( ended.score ) && shown[ 1 ] === String( ended.longest ) && shown[ 2 ] === String( ended.best ) && ended.score > 0, 'the score, the longest chain and the best on the result', shown.join( ', ' ), `${ ended.score }, ${ ended.longest }, ${ ended.best }` );
	const finale = await page.evaluate( () => window.__end );
	bar( ended.ended === 'sundown' && finale.took >= 1500 && finale.gap * 1 <= 60 * ended.layout.pixel, 'how long the day takes to end at sundown, and how far from the child\'s hand the kite is drawn at the last (set first, round 2)', `${ ended.ended }, ${ Math.round( finale.took ) } ms, ${ Math.round( finale.gap ) } px`, `sundown, at least 1500 ms, within ${ 60 * ended.layout.pixel } px: it is reeled down` );
	const card5 = await text();
	bar( card5.smallest >= 15 && card5.plain === 0, 'smallest text on the result, and numbers not in Jersey 10', `${ card5.smallest.toFixed( 1 ) } px (${ card5.where }), ${ card5.plain }`, 'at least 15 px, 0' );
	// The finger that was flying lifts. On a machine slow enough for that to come after the result's first
	// moments it is a press in its own right and may go on: either way the next day must start cleanly.
	await page.waitForFunction( () => window.__early !== undefined, null, { timeout: 5000 } ).catch( () => {} );
	const early = await page.evaluate( () => window.__early );
	await touch.clear();
	await page.waitForTimeout( 850 );
	// Timed by the page itself, from the finger landing to the new day, so that a busy machine does not count against the game.
	await page.evaluate( () => {
		window.__took = null;
		document.addEventListener( 'pointerdown', () => {
			const from = performance.now();
			const look = () => ( window.__game.state.mode === 'playing' ? ( window.__took = performance.now() - from ) : requestAnimationFrame( look ) );
			look();
		}, { capture: true, once: true } );
	} );
	const already = ( await state( page ) ).mode === 'playing';
	if ( ! already ) {
		await page.touchscreen.tap( width / 2, card.top + 20 );
		await page.waitForFunction( () => window.__took !== null, null, { timeout: 15000 } ).catch( () => {} );
	}
	const took = already ? 0 : await page.evaluate( () => window.__took ?? Infinity );
	const fresh = await state( page );
	bar( early === 'result' && fresh.mode === 'playing' && fresh.time < 1 && took < 1000, 'the result 0.4 s after it opens, its button having been pressed at 0.2 s, and a tap once its first moments are over', `${ early }; ${ fresh.mode } after ${ Math.round( took ) } ms`, 'still the result; a new day inside a second' );
	await page.context().close();

	// A day cut short: left alone, the kite comes down or is hit, and the result is named for what ended it.
	page = await open( screen );
	await play( page );
	const linesSeen = new Set();
	for ( let step = 0; step < 200 && ( await state( page ) ).mode === 'playing'; step++ ) {
		await page.evaluate( () => window.__game.skip( 1 ) );
		await page.waitForTimeout( 30 );
		linesSeen.add( ( await state( page ) ).hint );
	}
	await page.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 5000 } ).catch( () => {} );
	const cut = await state( page );
	const names = { tree: 'Snagged', bird: 'Knocked down', storm: 'Struck', rival: 'Tangled', land: 'Kite down' };
	bar( cut.mode === 'result' && cut.ended === 'tangled' && cut.title === names[ cut.cause ] && cut.stats.hits.land >= 1 && linesSeen.has( 'Kite down.' ), 'a day left alone: how it ended, what the result is called, and whether a kite coming down was said (set first, round 2)', `${ cut.ended } by ${ cut.cause }, "${ cut.title }", ${ linesSeen.has( 'Kite down.' ) ? 'said' : 'not said' }`, 'cut short, named for what ended it, said' );
	await page.context().close();

	// A first day, flown by a pilot who parks the aim on each ring and never leans: the lean is taught the first
	// time the wind holds the kite off, before many sets have gone by.
	page = await open( screen, { search: '?debug=1&seed=11' } );
	await play( page );
	let taught = null;
	for ( let step = 0; step < 340 && ! taught; step++ ) {
		await page.evaluate( () => window.__game.skip( 0.5, 'parker' ) );
		await page.waitForTimeout( 25 );
		const seen = await state( page );
		if ( seen.mode !== 'playing' ) {
			break;
		}
		if ( seen.hint === 'Wind holds it off: aim past.' ) {
			taught = { time: seen.time, missed: seen.stats.missed };
		}
	}
	bar( taught && taught.missed <= 3, 'when a pilot who never leans is first told to, on a first day, and the sets missed by then (set first, round 4)', taught ? `${ taught.time.toFixed( 0 ) } s, ${ taught.missed } missed` : 'never', 'told, with at most 3 sets missed' );
	await page.context().close();

	// A set of rings missed at x2: the tag shows the multiplier that was lost, struck through, though what is left has no tag.
	page = await open( screen );
	await play( page );
	await page.evaluate( () => window.__game.streak( 7 ) );
	let lostTag = '';
	let lostLine = '';
	for ( let step = 0; step < 80 && ! lostTag; step++ ) {
		await page.evaluate( () => window.__game.skip( 0.25 ) );
		await page.waitForTimeout( 40 );
		const seen = await page.evaluate( () => ( { tag: document.getElementById( 'times' ).classList.contains( 'is-lost' ) && ! document.getElementById( 'times' ).hidden ? document.getElementById( 'times' ).textContent : '', hint: window.__game.state.hint } ) );
		lostTag = seen.tag;
		lostLine = seen.hint;
	}
	bar( lostTag === 'x2' && /^Missed: down to x1/.test( lostLine ), 'the tag and the line when a set is missed at x2 (set first, round 3)', `"${ lostTag }" struck through, "${ lostLine }"`, 'x2 struck through, and Missed: down to x1' );
	await page.context().close();

	// The last heart lost by coming down: the kite is drawn fluttering to the child, not hanging where it stopped.
	page = await open( screen, { search: '?debug=1&seed=3' } );
	await play( page );
	await page.evaluate( () => window.__game.hearts( 1 ) );
	for ( let step = 0; step < 120 && ( await state( page ) ).mode === 'playing'; step++ ) {
		await page.evaluate( () => window.__game.skip( 0.5 ) );
	}
	const fell = await state( page );
	await page.waitForTimeout( 800 );
	const caught = await state( page );
	const drop = Math.hypot( caught.shownAt.x - caught.handAt.x, caught.shownAt.y - caught.handAt.y );
	await page.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 5000 } ).catch( () => {} );
	const named = ( await state( page ) ).title;
	bar( ! caught.shownLull && ! caught.tagLost, 'what is left up behind the result after the last heart is lost by coming down in a lull (set first, round 4)', `${ caught.shownLull ? 'the lull\'s arrows' : 'no arrows' }, ${ caught.tagLost ? 'a red tag' : 'no red tag' }`, 'no arrows, no red tag' );
	bar( fell.cause === 'land' && drop <= 30 * caught.layout.pixel && named === 'Kite down', 'where the kite is drawn 0.8 s after the last heart is lost by coming down, and what the result is called (set first, round 3)', `${ fell.cause }, ${ Math.round( drop ) } px from the child's hand, "${ named }"`, `come down, within ${ 30 * caught.layout.pixel } px, Kite down` );
	await page.context().close();

	// The count of days never runs past what is believed when it is read back.
	page = await open( screen, { search: '?debug=1', setup: "if ( ! sessionStorage.getItem( 'kd-once' ) ) { sessionStorage.setItem( 'kd-once', '1' ); localStorage.setItem( 'mg-kite-day-played', '999999' ); }" } );
	await play( page );
	await page.evaluate( () => window.__game.skip( 31, 'average' ) );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const most = ( await state( page ) ).played;
	bar( most === 999999, 'days counted after one more is flown on top of 999999 (set first, round 3)', most, '999999' );
	await page.context().close();

	// A day is counted once it has been flown for half a minute, not when it starts.
	page = await open( screen, { search: '?debug=1' } );
	await play( page );
	await page.waitForTimeout( 300 );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const abandoned = ( await state( page ) ).played;
	await play( page );
	await page.evaluate( () => window.__game.skip( 31, 'average' ) );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const flownDay = ( await state( page ) ).played;
	bar( abandoned === 0 && flownDay === 1, 'days counted after one is abandoned in its first second, and after one is flown for 31 s (set first, round 2)', `${ abandoned } and ${ flownDay }`, '0 and 1' );
	await page.context().close();

	// 10. What is stored.
	const reads = [];
	for ( const kept of [ 'abc', '-5', '12.5', '1e9', '99999999', '', '1234' ] ) {
		page = await open( screen, { setup: `localStorage.setItem( '${ BEST_KEY }', '${ kept }' ); localStorage.setItem( '${ CHAIN_KEY }', '${ kept }' );` } );
		const read = await page.evaluate( () => ( { best: window.__game.state.best, chain: window.__game.state.chain, tag: document.getElementById( 'best-title' ).hidden ? '' : document.getElementById( 'best-title' ).textContent } ) );
		reads.push( `${ kept || 'nothing' }: ${ read.best }/${ read.chain }${ read.tag ? ` "${ read.tag }"` : '' }` );
		await page.context().close();
	}
	bar( reads.slice( 0, 6 ).every( ( read ) => / 0\/0$/.test( read ) ) && /1234\/1234 "Best 1234, 1234 in a row"/.test( reads[ 6 ] ), 'what is read of a stored best and chain', reads.join( '; ' ), 'none unless a whole number in range; then it is shown on the title' );
}

// 11. A phone lying down.
{
	console.log( '\n844 by 390, lying down' );
	const page = await open( [ 844, 390, 3 ] );
	const button = await box( page, '#play' );
	const turn = await page.evaluate( () => getComputedStyle( document.querySelector( '.kd-turn' ) ).display !== 'none' );
	await play( page );
	const now = await state( page );
	const pause = await box( page, '#pause' );
	const foot = now.origin.top + now.layout.foot * now.layout.pixel;
	bar( turn && button.bottom <= 390 && button.height >= 48, 'the note to turn the phone, and the Play button', `${ turn ? 'shown' : 'not shown' }, ${ round( button.height ) } px tall, bottom at ${ round( button.bottom ) }`, 'shown, at least 48 px, inside 390' );
	const fit = await page.evaluate( () => {
		const hint = document.getElementById( 'hint' );
		const row = document.getElementById( 'notice' ).getBoundingClientRect();
		const was = [ hint.innerHTML, hint.hidden ];
		hint.hidden = false;
		let spill = 0;
		let worst = '';
		for ( const line of window.__game.lines ) {
			hint.textContent = line;
			const words = hint.getBoundingClientRect();
			if ( words.left < row.left - 0.5 || words.right > row.right + 0.5 ) {
				spill++;
				worst ||= line;
			}
		}
		[ hint.innerHTML, hint.hidden ] = was;
		// The parts of the HUD, side by side: none may run into the next.
		const parts = [ '.kd-score', '.kd-day', '#pause' ].map( ( query ) => document.querySelector( query ).getBoundingClientRect() );
		const gaps = [ parts[ 1 ].left - parts[ 0 ].right, parts[ 2 ].left - parts[ 1 ].right ];
		const inner = [ document.querySelector( '.kd-row' ).getBoundingClientRect().right, document.getElementById( 'lives' ).getBoundingClientRect().left ];
		// And the last of them ends inside the playfield.
		const field = document.getElementById( 'game' ).getBoundingClientRect();
		return { spill, worst, gaps, tag: inner[ 1 ] - inner[ 0 ], over: parts[ 2 ].right - field.right };
	} );
	bar( fit.spill === 0, 'lines of coaching wider than the playfield, lying down (set first, round 2)', `${ fit.spill }${ fit.worst ? ` ("${ fit.worst }")` : '' }`, '0' );
	bar( Math.min( ...fit.gaps ) >= 2 && fit.over <= 0.5, 'the least gap between the score, the hearts and the pause button, lying down, and how far the button runs past the playfield (set first, round 2)', `${ fit.gaps.map( ( gap ) => gap.toFixed( 0 ) ).join( ' and ' ) } px, ${ Math.max( 0, fit.over ).toFixed( 0 ) } px`, 'at least 2 px, and 0' );
	bar( now.mode === 'playing' && now.layout.fits && foot <= 260.5 && pause.width >= 48 && pause.height >= 48, 'the sky and the pause button', `sky to ${ round( foot ) } px, pause ${ round( pause.width ) } by ${ round( pause.height ) }`, 'above two thirds at 260, at least 48 by 48' );
	const lying = await spareFit( page );
	await page.context().close();
	// And on a small phone lying down, where the hearts have the least room.
	const small = await open( [ 568, 320, 2 ] );
	await play( small );
	const tight = await spareFit( small );
	await small.context().close();
	bar( lying.shown && tight.shown && Math.min( lying.gap, tight.gap ) >= 0 && Math.max( lying.over, tight.over ) <= 0.5, 'the spare heart, lying down at 844 by 390 and at 568 by 320: its least gap to a heart, and how far it runs out of its box (set first, round 5)', `${ Math.min( lying.gap, tight.gap ).toFixed( 1 ) } px, ${ Math.max( 0, lying.over, tight.over ).toFixed( 1 ) } px`, 'touching no heart, inside' );
}

// 12. A desktop: keys and a mouse.
{
	console.log( '\n1280 by 800, a desktop' );
	const page = await open( [ 1280, 800, 1 ], { touch: false } );
	const how = await page.evaluate( () => document.getElementById( 'how' ).textContent );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 900 );
	let before = await state( page );
	await page.keyboard.down( 'ArrowRight' );
	await page.waitForTimeout( 300 );
	await page.keyboard.up( 'ArrowRight' );
	const right = await state( page );
	await page.waitForTimeout( 250 );
	const rest = await state( page );
	await page.keyboard.down( 'ArrowUp' );
	await page.waitForTimeout( 300 );
	await page.keyboard.up( 'ArrowUp' );
	const up = await state( page );
	await page.keyboard.down( 'KeyS' );
	await page.waitForTimeout( 300 );
	await page.keyboard.up( 'KeyS' );
	const down = await state( page );
	const hint = await page.evaluate( () => document.getElementById( 'paused-how' ).textContent );
	bar( before.coached && ! before.thumb, 'the thumb that shows a first day how to drag, on a desktop told to use keys (set first, round 5)', before.coached ? ( before.thumb ? 'shown' : 'not shown' ) : 'not a first day', 'not shown' );
	bar( /Arrow keys/.test( how ) && /hold Down/.test( hint ) && before.mode === 'playing' && before.keys, 'the words, on a desktop', `"${ how.slice( 0, 24 ) }...", "...${ hint.slice( 38, 70 ) }..."`, 'say keys' );
	bar( right.view.aim.x - before.view.aim.x > 20 && Math.abs( rest.view.aim.x - right.view.aim.x ) < 0.01 && up.view.aim.y < rest.view.aim.y - 12 && down.view.aim.y > up.view.aim.y + 12, 'the aim after 0.3 s of Right, 0.25 s after it is let go, after Up and after S', `${ ( right.view.aim.x - before.view.aim.x ).toFixed( 0 ) } right, ${ ( rest.view.aim.x - right.view.aim.x ).toFixed( 1 ) } more, ${ ( up.view.aim.y - rest.view.aim.y ).toFixed( 0 ) } and ${ ( down.view.aim.y - up.view.aim.y ).toFixed( 0 ) } down`, 'right by more than 20, then still, then up and down by more than 12' );
	// A mouse dragged off the left of the playfield, into the bar beside it.
	const field = await box( page, '#game' );
	before = await state( page );
	await page.mouse.move( field.left + 40, 600 );
	await page.mouse.down();
	await page.mouse.move( field.left + 10, 600, { steps: 3 } );
	const inside = await state( page );
	await page.mouse.move( field.left - 40, 600, { steps: 5 } );
	await page.waitForTimeout( 60 );
	const outside = await state( page );
	await page.mouse.up();
	await page.mouse.move( field.left - 90, 600, { steps: 3 } );
	await page.waitForTimeout( 60 );
	const let1 = await state( page );
	const gain = before.drag.x / before.layout.pixel;
	bar( Math.abs( inside.view.aim.x - before.view.aim.x + 30 * gain ) < 1.5 && Math.abs( outside.view.aim.x - inside.view.aim.x + 50 * gain ) < 1.5 && Math.abs( let1.view.aim.x - outside.view.aim.x ) < 0.01, 'the aim for a mouse dragged 30 px left inside the playfield, 50 px more off the side of it, and 50 more with the button up', `${ ( inside.view.aim.x - before.view.aim.x ).toFixed( 1 ) }, ${ ( outside.view.aim.x - inside.view.aim.x ).toFixed( 1 ) } and ${ ( let1.view.aim.x - outside.view.aim.x ).toFixed( 1 ) } units`, `${ ( -30 * gain ).toFixed( 1 ) }, ${ ( -50 * gain ).toFixed( 1 ) } and 0` );
	const dragHow = await page.evaluate( () => document.getElementById( 'paused-how' ).textContent );
	bar( /drag down/.test( dragHow ), 'the words after a mouse has dragged the kite (set first, round 2)', `"...${ dragHow.slice( 38 ) }"`, 'say drag' );
	// The pause button with the other mouse button, and with a press that slides off it before it lifts.
	const spot = await box( page, '#pause' );
	const [ px, py ] = [ spot.left + spot.width / 2, spot.top + spot.height / 2 ];
	await page.mouse.click( px, py, { button: 'right' } );
	await page.waitForTimeout( 120 );
	const righted = ( await state( page ) ).mode;
	await page.mouse.move( px, py );
	await page.mouse.down();
	await page.mouse.move( px - 200, py + 200, { steps: 4 } );
	await page.mouse.up();
	await page.waitForTimeout( 120 );
	const slid = ( await state( page ) ).mode;
	bar( righted === 'playing' && slid === 'playing', 'the game after the pause button is clicked with the other mouse button, and after a press that slides off it (set first, round 3)', `${ righted }, ${ slid }`, 'playing, playing' );
	await page.keyboard.press( 'KeyP' );
	await page.waitForTimeout( 150 );
	const stopped = ( await state( page ) ).mode;
	await page.keyboard.press( 'KeyP' );
	await page.waitForTimeout( 150 );
	const going = ( await state( page ) ).mode;
	bar( stopped === 'paused' && going === 'playing', 'the game after P, and after P again (set first, round 2)', `${ stopped }, ${ going }`, 'paused, playing' );
	await page.context().close();
}

// 13. Reduced motion.
{
	console.log( '\nReduced motion' );
	const grab = ( page ) => page.evaluate( () => {
		const canvas = document.getElementById( 'game' );
		const copy = new OffscreenCanvas( canvas.width, canvas.height ).getContext( '2d', { willReadFrequently: true } );
		copy.drawImage( canvas, 0, 0 );
		const data = copy.getImageData( 0, 0, canvas.width, canvas.height ).data;
		let sum = 0;
		for ( let index = 0; index < data.length; index += 4 ) {
			sum = ( sum * 31 + data[ index ] + data[ index + 1 ] * 3 + data[ index + 2 ] * 7 ) >>> 0;
		}
		return sum;
	} );
	const moving = await open( SCREENS[ 0 ] );
	const [ first, second ] = [ await grab( moving ), ( await moving.waitForTimeout( 500 ), await grab( moving ) ) ];
	await moving.context().close();
	const page = await open( SCREENS[ 0 ], { still: true } );
	const [ third, fourth ] = [ await grab( page ), ( await page.waitForTimeout( 500 ), await grab( page ) ) ];
	const told = ( await state( page ) ).still;
	await play( page );
	await page.evaluate( () => window.__game.skip( 30, 'average' ) ).catch( () => {} );
	await page.waitForTimeout( 300 );
	const now = await state( page );
	bar( told && third === fourth && first !== second, 'the title\'s picture over half a second, with reduced motion asked for and without', `${ third === fourth ? 'still' : 'moving' } and ${ first === second ? 'still' : 'moving' }`, 'still and moving' );
	bar( now.mode === 'playing' && now.time > 30 && now.score > 0, 'a day with reduced motion', `${ now.mode } at ${ now.time.toFixed( 0 ) } s, score ${ now.score }`, 'playing past 30 s with a score' );
	await page.context().close();
}

// 14. Sound.
{
	console.log( '\nSound' );
	let page = await open( SCREENS[ 0 ] );
	const before = await state( page );
	await play( page );
	const after = await state( page );
	bar( ! before.awake && after.awake, 'an audio context before the first tap, and after it', `${ before.awake ? 'made' : 'none' }, ${ after.awake ? 'made' : 'none' }`, 'none, made' );
	await page.tap( '#pause' );
	await page.waitForTimeout( 150 );
	const switches = await page.evaluate( () => ( { sound: document.getElementById( 'sound' ).checked, music: document.getElementById( 'music' ).checked } ) );
	bar( ! before.music && ! switches.music && switches.sound, 'the music and the sound, before anything is asked for', `${ switches.music ? 'on' : 'off' } and ${ switches.sound ? 'on' : 'off' }`, 'off and on' );
	await page.tap( '#sound' );
	await page.tap( '#music' );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const kept = await state( page );
	bar( kept.muted && kept.music, 'sound turned off and music turned on, after a reload', `${ kept.muted ? 'off' : 'on' } and ${ kept.music ? 'on' : 'off' }`, 'off and on: both remembered' );
	await page.context().close();
}

// 16. A whole afternoon, flown by a robot with a real pointer.
if ( FULL ) {
	console.log( '\nA whole afternoon, in real time' );
	// No seed and no help: this day counts, so its best is stored.
	const [ width, height ] = SCREENS[ 0 ];
	const page = await open( SCREENS[ 0 ], { search: '?debug=1', touch: false } );
	await page.click( '#play' );
	await page.waitForTimeout( 200 );
	// It sees what look() gives and nothing more, and decides as a sharp, wary player would.
	const bot = createBot( { ...PROFILES.sharp, margin: 9 }, 1 );
	const zone = { left: 30, right: width - 30, top: height * 0.62, bottom: height - 30 };
	let at = { x: width / 2, y: height * 0.8 };
	await page.mouse.move( at.x, at.y );
	await page.mouse.down();
	let last = Date.now();
	let moves = 0;
	const started = Date.now();
	for ( ;; ) {
		const now = await state( page );
		if ( now.mode !== 'playing' || Date.now() - started > 600000 ) {
			break;
		}
		const want = decide( bot, now.view );
		const passed = Math.min( 0.1, ( Date.now() - last ) / 1000 );
		last = Date.now();
		// As far as a hand goes in the time that has passed, in pixels of the screen.
		const most = bot.profile.hand * passed;
		const dx = Math.max( -most, Math.min( most, want.x - now.view.aim.x ) );
		const dy = want.pull > 0 ? want.pull * 1.3 * passed : Math.max( -most, Math.min( most, want.y - now.view.aim.y ) );
		let to = { x: at.x + ( dx / now.drag.x ) * now.layout.pixel, y: at.y + ( dy / now.drag.y ) * now.layout.pixel };
		if ( to.x < zone.left || to.x > zone.right || to.y < zone.top || to.y > zone.bottom ) {
			// The thumb has run out of room: it lifts, and lands again in the middle of where a thumb rests.
			await page.mouse.up();
			at = { x: width / 2 - Math.sign( dx ) * 60, y: dy > 0 ? zone.top + 20 : height * 0.8 };
			await page.mouse.move( at.x, at.y );
			await page.mouse.down();
			to = { x: at.x + ( dx / now.drag.x ) * now.layout.pixel, y: at.y + ( dy / now.drag.y ) * now.layout.pixel };
		}
		if ( Math.abs( to.x - at.x ) + Math.abs( to.y - at.y ) > 0.01 ) {
			await page.mouse.move( to.x, to.y );
			at = to;
			moves++;
		}
		await page.waitForTimeout( 12 );
	}
	await page.mouse.up();
	await page.waitForFunction( () => window.__game.state.mode === 'result', null, { timeout: 8000 } ).catch( () => {} );
	const ended = await state( page );
	bar( ended.mode === 'result' && ended.ended === 'sundown' && ended.hearts >= 1 && ! ended.assisted, 'the afternoon ended', `${ ended.ended || 'not ended' } after ${ ( ended.time || 0 ).toFixed( 0 ) } s and ${ moves } moves of the pointer: ${ ended.hearts } hearts, ${ ended.stats?.rings } rings, ${ ended.stats?.sweeps } sweeps, score ${ ended.score }, longest chain ${ ended.longest }`, 'at sundown, with a heart left, with no help' );
	bar( ended.time >= 175 && ended.time <= 185 && ended.stats.rings >= 25 && ended.score >= 1500, 'how long it took, and what was flown', `${ ended.time.toFixed( 0 ) } s, ${ ended.stats.rings } rings, score ${ ended.score }`, '175 to 185 s, at least 25 rings and 1500 points' );
	await page.reload();
	await page.waitForFunction( () => window.__game );
	const kept = await page.evaluate( () => ( { best: window.__game.state.best, chain: window.__game.state.chain, tag: document.getElementById( 'best-title' ).textContent, hidden: document.getElementById( 'best-title' ).hidden } ) );
	bar( kept.best === ended.score && kept.chain === ended.longest && kept.best > 0 && ! kept.hidden, 'kept after a reload', `best ${ kept.best }, chain ${ kept.chain }, "${ kept.tag }"`, `best ${ ended.score }, chain ${ ended.longest }, shown on the title` );
	await page.context().close();
}

// 15. Nothing logged.
console.log( '' );
bar( problems.length === 0, 'errors and warnings logged, on every screen, not counting Chrome\'s own complaint about this machine\'s sound device', problems.length ? `${ problems.length }: ${ problems[ 0 ] }` : 'none', 'none' );
if ( REWRITES[ sabotage ] && ! rewrote ) {
	console.error( `--break=${ sabotage }: the file it changes was never asked for` );
	process.exit( 2 );
}

await browser.close();
console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
