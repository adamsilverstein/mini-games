/**
 * Plays Frog clock in a real browser, at the sizes of real phones, with
 * real fingers and keys, and fails if something is clipped, covered, an
 * error is logged or a tap does not do what it should.
 *
 * The other checks run headless in Node. This one cannot: what it checks is
 * where the browser puts boxes and what a finger on the glass does. It needs
 * the game served over HTTP, Chrome installed, and the playwright-core
 * package, which the repository does not depend on, so say where it is:
 *
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core \
 *   node --experimental-default-type=module games/frog-clock/tools/check-browser.mjs --url=http://127.0.0.1:8763/games/frog-clock/
 *
 * The browser is always started muted, and every page it opens sends its
 * sound through a gain of zero before the speakers: nothing this check
 * does is heard, even if the browser's own mute fails.
 * --quick goes over one phone instead of six; --full adds a whole session.
 * --chromium uses the Chromium that Playwright installs instead of the
 * Chrome on this machine, for when that Chrome will not stay up headless.
 *
 * On each upright phone screen in SCREENS:
 *
 *   1. The title fits: the Play button is on screen and at least 48 CSS
 *      pixels tall, the picture is drawn inside its room and above the
 *      button, and the words say how for a finger, in two lines.
 *   2. The HUD is inside the screen and no taller than the layout check
 *      allows for, its pause button 48 by 48, its words at least 4.5 to 1
 *      against the ground. It shows three hearts, and a hollow one for
 *      each that is lost.
 *   3. The clock is below the line of coaching and inside the screen, the
 *      line sits just above the clock and never over the HUD, what it
 *      says is said aloud too, and one fly's slice of the ring is at least
 *      48 pixels wide on a phone of 320 by 568 or more.
 *   4. Every line of coaching fits its two rows, at 15 px or more.
 *   5. No text on the playing screen or in a dialog is under 15 px, and
 *      every number is set in Jersey 10.
 *   6. A finger does what it should: on a fly it catches that fly, and so
 *      does one half way between the frog and the fly; on the frog or in
 *      the HUD it does nothing.
 *   7. A flick at a hand is pinched: the frog is dazed, the line says which
 *      hand, a beginner's first costs nothing and the next costs a heart.
 *   8. The pause button and a hidden tab pause, the focus goes to the
 *      button that goes on, and nothing moves while paused.
 *   9. The result fits on the screen with its numbers and a button of
 *      48 px, says how the session ended, a press in its first moments
 *      does not start a new session and one tap after that does, inside a
 *      second.
 *  10. What is stored is not trusted: a best that is not a whole number in
 *      range reads as none, and a real one is shown on the title.
 *
 * And once each:
 *
 *  11. On a phone lying down the clock still fits, the note to turn the
 *      phone shows, the Play button is in reach, the score, the hearts
 *      and the pause button keep clear of one another with a real score
 *      up, and every line of coaching fits its two rows.
 *  12. On a desktop the words say keys, the arrows aim and Space flicks,
 *      a mouse click on a fly catches it, Escape and P each pause and go
 *      on, Space on the pause button presses it and does not flick, and
 *      what the page says of where things are stays true when the window
 *      is made narrower, and Enter or Space on the result starts a new
 *      session.
 *  13. With reduced motion asked for the game says so to itself, the title
 *      picture holds still, and a session still plays.
 *  14. Sound: no audio context is made before the first tap; sound and the
 *      tick are on until turned off, turning them off is remembered, and
 *      with the sound off the tick's switch is disabled.
 *  15. Nothing is logged as an error or a warning, on any screen.
 *  16. With --full, a robot that only reads what the screen shows and taps
 *      a real finger plays one whole session in real time, about three and
 *      a half minutes: it must see twelve o'clock, and the best score must
 *      be there after a reload.
 *
 * To see that the check can fail, break the page on purpose: the check
 * rewrites the game's files as the browser asks for them. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=squat       the Play button is 30 px tall                    (1)
 *   --break=notitle     the title's picture has no room                  (1)
 *   --break=longhow     how to play runs to three lines on the title     (1)
 *   --break=keyed       the words are for a keyboard, on a phone         (1)
 *   --break=tiny        the pause button is 30 px                        (2)
 *   --break=tallhud     the HUD is twice as tall                         (2, 3)
 *   --break=bigscore    the HUD's numbers and multiplier are too big for five digits (2, 11)
 *   --break=faint       the HUD's words are dim                          (2)
 *   --break=heartless   a lost heart looks like any other                (2)
 *   --break=lowclock    the clock hangs off the foot of the screen       (3)
 *   --break=smallclock  the clock is drawn half as wide                  (3)
 *   --break=tinypops    the points for a catch are 7 art pixels tall     (3)
 *   --break=farnotice   the line of coaching is up under the HUD         (3)
 *   --break=hushed      the coaching is not said aloud                   (3)
 *   --break=coldgrey    a multiplier going cold is a grey box            (2)
 *   --break=wordy       a line of coaching is a paragraph                (4)
 *   --break=clipped     the coaching is cut to one line inside its box   (4)
 *   --break=aside       the result goes beside the playfield on any short wide screen (11)
 *   --break=small       the coaching is set at 11 px                     (5)
 *   --break=serif       numbers are set in the face for words            (5)
 *   --break=mirror      a tap is read mirrored                           (6)
 *   --break=frogtap     a tap on the frog is a flick                     (6)
 *   --break=ontarget    only a tap out by the rim is a flick             (6)
 *   --break=hudtap      a tap in the HUD is a flick                      (6)
 *   --break=unforgiving a beginner's first pinch costs a heart           (7)
 *   --break=mute        a pinch is not said                              (7)
 *   --break=painless    a heart lost is not shown beside the frog        (7)
 *   --break=tabby       a hidden tab does not pause                      (8)
 *   --break=restless    the session goes on behind the pause dialog      (8)
 *   --break=fineprint   the pause dialog's note is set at 11 px          (8)
 *   --break=sunk        the result is off the foot of the screen         (9)
 *   --break=instant     the result goes on at a press in its first moments (9)
 *   --break=keystuck    a key press on the result is counted twice       (12)
 *   --break=spammy      a run of taps goes straight through the result   (9)
 *   --break=slowgo      the result ignores taps for five seconds         (9)
 *   --break=fibber      the result shows a score one too many            (9)
 *   --break=overwritten the halt on the hour is said over the last swarm (9)
 *   --break=nonear      a near miss on the best is not told              (9)
 *   --break=widegrid    the result's four numbers are too wide for it    (9)
 *   --break=misnamed    every session is said to end at twelve           (9)
 *   --break=nohelp      a result with nothing caught does not say how    (9)
 *   --break=trusting    whatever is stored is believed                   (10)
 *   --break=cramped     the HUD is not made to fit a phone lying down    (11)
 *   --break=noturn      no note to turn the phone                        (11)
 *   --break=deaf        Space does nothing                               (12)
 *   --break=mousekeys   a mouse that clicks is still shown the keys' aim (12)
 *   --break=nomouse     a mouse click is not a tap                       (12)
 *   --break=keyless     the words are for a finger, on a desktop         (12)
 *   --break=ponly       P pauses and does not go on                      (12)
 *   --break=spacey      Space on the pause button flicks                 (12)
 *   --break=adrift      where things are is not measured again           (12)
 *   --break=stuck       Escape does not pause                            (12)
 *   --break=shaky       reduced motion is ignored                        (13)
 *   --break=stillborn   a session with reduced motion throws             (13, 15)
 *   --break=eager       sound is started as the page loads               (14)
 *   --break=tickless    the tick is off until asked for                  (14)
 *   --break=ticktock    the tick's switch stays live with the sound off  (14)
 *   --break=amnesia     the tick's switch is not remembered              (14)
 *   --break=noisy       the page logs a warning                          (15)
 *   --break=forgetful   nothing is stored (needs --full)                 (16)
 *   --break=helped      every session counts as helped (needs --full)    (16)
 *   --break=shorthour   an hour is twenty seconds (needs --full)         (16)
 */

import { createRequire } from 'node:module';

const MODES = [ 'keystuck', 'overwritten', 'nonear', 'widegrid', 'bigscore', 'tinypops', 'cramped', 'ponly', 'spacey', 'adrift', 'spammy', 'longhow', 'farnotice', 'hushed', 'coldgrey', 'painless', 'nohelp', 'ticktock', 'mousekeys', 'ontarget', 'nomouse', 'tickless', 'helped', 'shorthour', 'squat', 'notitle', 'keyed', 'tiny', 'tallhud', 'faint', 'heartless', 'lowclock', 'smallclock', 'wordy', 'small', 'serif', 'mirror', 'frogtap', 'hudtap', 'unforgiving', 'mute', 'tabby', 'restless', 'fineprint', 'sunk', 'instant', 'slowgo', 'fibber', 'misnamed', 'trusting', 'noturn', 'deaf', 'keyless', 'stuck', 'shaky', 'stillborn', 'eager', 'amnesia', 'noisy', 'forgetful', 'clipped', 'aside' ];
// The breaks that only a whole session shows up.
const WHOLE = [ 'forgetful', 'helped', 'shorthour' ];
// Each --name=value, split at the first = only, so that a --url= keeps its own query.
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => {
	const [ name, ...value ] = arg.replace( /^--/, '' ).split( '=' );
	return [ name, value.length ? value.join( '=' ) : undefined ];
} ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const FULL = 'full' in args || WHOLE.includes( sabotage );
const BASE = args.url || 'http://127.0.0.1:8763/games/frog-clock/';
const SCREENS = [
	[ 390, 844, 3 ],
	[ 320, 568, 2 ],
	[ 360, 640, 3 ],
	[ 430, 932, 3 ],
	[ 320, 480, 2 ],
	[ 320, 568, 1 ],
];
// With --quick only the first screen is gone over, and then everything that is checked once: enough to see a break noticed.
if ( 'quick' in args ) {
	SCREENS.length = 1;
}
const BEST_KEY = 'mg-frog-clock-best';
// The tallest the HUD may be, in CSS pixels: what check-input.mjs lays every screen out with.
const HUD = 66;

// Each break: a file of the game, and what to change in it as it is served; or a rule of CSS to add to the page.
const REWRITES = {
	keyed: [ 'game.js', "keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,", 'keys: true,' ],
	keyless: [ 'game.js', "keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,", 'keys: false,' ],
	heartless: [ 'game.js', "#${ lost ? 'heart-empty' : 'heart' }", '#heart' ],
	lowclock: [ 'layout.js', 'above: 0.45', 'above: 4' ],
	smallclock: [ 'layout.js', 'widest: 118, thumb: TOUCH.least', 'widest: 50, thumb: 0' ],
	wordy: [ 'rules.js', "hands: 'Mind the hands. They pinch!'", "hands: 'Mind the three hands of the clock as they sweep round the face, because every one of them will pinch the tongue of the frog if it is in the way.'" ],
	mirror: [ 'input.js', 'mirror: false', 'mirror: true' ],
	frogtap: [ 'input.js', 'frog: FACE.pad', 'frog: 0' ],
	hudtap: [ 'input.js', 'hud: true', 'hud: false' ],
	unforgiving: [ 'game.js', 'const LESSONS = 2;', 'const LESSONS = 0;' ],
	mute: [ 'game.js', "tell( `pinch${ event.hand[ 0 ].toUpperCase() }${ event.hand.slice( 1 ) }` );", '' ],
	tabby: [ 'game.js', "document.addEventListener( 'visibilitychange', () => document.hidden && pause() );", '' ],
	restless: [ 'game.js', "	if ( game.mode === 'title' || game.frozen || ! game.run ) {", "	if ( game.mode === 'paused' ) {\n		advance( game.run );\n		game.run.events.length = 0;\n	}\n	if ( game.mode === 'title' || game.frozen || ! game.run ) {" ],
	instant: [ 'game.js', 'const DIALOG_GUARD = 600;', 'const DIALOG_GUARD = 0;' ],
	slowgo: [ 'game.js', 'const DIALOG_GUARD = 600;', 'const DIALOG_GUARD = 5000;' ],
	fibber: [ 'game.js', "elements[ 'result-score' ].textContent = run.score;", "elements[ 'result-score' ].textContent = run.score + 1;" ],
	misnamed: [ 'game.js', "const twelve = run.ended === 'twelve';", 'const twelve = true;' ],
	trusting: [ 'game.js', "return text !== null && /^\\d{1,6}$/.test( text ) && Number.isInteger( value ) && value >= 0 && value <= most ? value : 0;", 'return text === null ? 0 : value;' ],
	deaf: [ 'input.js', "	Space: { type: 'flick' },", '' ],
	stuck: [ 'game.js', "if ( ( event.code === 'Escape' || event.code === 'KeyP' ) &&", "if ( ( event.code === 'KeyP' ) &&" ],
	shaky: [ 'game.js', 'const still = () => stillness.matches ||', 'const still = () => false && stillness.matches ||' ],
	stillborn: [ 'render.js', '	const beat = still ? 0 : Math.floor( time * 12 );', "	if ( still ) {\n		throw new Error( 'Nothing moves, on purpose.' );\n	}\n	const beat = still ? 0 : Math.floor( time * 12 );" ],
	eager: [ 'game.js', 'loop.start();', 'sound.tap();\nloop.start();' ],
	amnesia: [ 'audio.js', "localStorage.setItem( TICK_KEY, ticking ? '1' : '0' );", '' ],
	noisy: [ 'game.js', 'loop.start();', "console.warn( 'A warning, on purpose.' );\nloop.start();" ],
	overwritten: [ 'game.js', "				if ( run.phase === 'play' ) {\n					tell( 'reverse', 1.4 );", "				if ( true ) {\n					tell( 'reverse', 1.4 );" ],
	nonear: [ 'rules.js', '	if ( best > score && score >= best * NEAR ) {', '	if ( false ) {' ],
	tinypops: [ 'render.js', 'const POP_TALL = 15;', 'const POP_TALL = 1;' ],
	farnotice: [ 'game.js', '`${ Math.max( under, above ) }px`', '`${ under }px`' ],
	hushed: [ 'game.js', '			elements.said.textContent = LINES[ line ];', '' ],
	painless: [ 'render.js', '			scene.hurt = event.spared ? scene.hurt : { age: 0 };', '' ],
	nohelp: [ 'rules.js', '	if ( flies === 0 ) {\n		return LINES.tap;', '	if ( false ) {\n		return LINES.tap;' ],
	ticktock: [ 'game.js', '	elements.ticking.disabled = isMuted();\n	sound.tap();', '	sound.tap();' ],
	ponly: [ 'game.js', "	} else if ( event.code === 'KeyP' && ! event.repeat && elements.paused.open ) {", '	} else if ( false ) {' ],
	spacey: [ 'input.js', "if ( event.target?.closest?.( 'button, input, a, [role=\"button\"]' ) && [ 'Space', 'Enter', 'NumpadEnter' ].includes( event.code ) ) {", 'if ( false ) {' ],
	adrift: [ 'game.js', "window.addEventListener( 'resize', () => relayout() );", '' ],
	keystuck: [ 'game.js', ' && performance.now() - ( game.keyAt || 0 ) > KEY_CLICK ) {', ' ) {' ],
	spammy: [ 'game.js', 'const QUIET = 350;', 'const QUIET = 0;' ],
	mousekeys: [ 'game.js', '	if ( keys !== game.keys ) {', "	if ( ( keys || how === 'touch' ) && keys !== game.keys ) {" ],
	ontarget: [ 'input.js', '	if ( reach < SLIP.frog ) {', '	if ( reach < 70 ) {' ],
	nomouse: [ 'input.js', 'if ( ! isLive() || event.button > 0 ||', "if ( ! isLive() || event.pointerType === 'mouse' || event.button > 0 ||" ],
	tickless: [ 'audio.js', "ticking = localStorage.getItem( TICK_KEY ) !== '0';", "ticking = localStorage.getItem( TICK_KEY ) === '1';" ],
	helped: [ 'game.js', "game.assisted = DEBUG && ( query.has( 'seed' ) || game.autoplay );", 'game.assisted = true;' ],
	shorthour: [ 'rules.js', 'hour: ticks( 60 ),', 'hour: ticks( 20 ),' ],
	forgetful: [ 'game.js', 'localStorage.setItem( key, value );', '' ],
};
const STYLES = {
	coldgrey: '.mg-tag.fc-times.is-cold { background: var(--surface-raised) !important; color: var(--ink) !important; box-shadow: none !important; }',
	longhow: '#how { max-width: 12rem !important; }',
	cramped: '.fc-hour { flex: 1 !important; margin-inline: 0 !important; } .fc-hour .mg-lives .mg-icon { width: 18px !important; height: 18px !important; } .fc-word { display: inline !important; } .fc-score { min-width: 0 !important; }',
	widegrid: '#result .mg-result > * { min-width: 9rem !important; }',
	bigscore: '.mg-hud { --text-score: 2.6rem !important; } .fc-times { min-width: 12rem !important; }',
	squat: '#play { min-height: 0 !important; height: 30px !important; padding-block: 0 !important; }',
	notitle: '#title-art { display: none; }',
	tiny: '#pause { width: 30px !important; height: 30px !important; min-width: 0 !important; min-height: 0 !important; }',
	tallhud: '.mg-hud { padding-top: 64px !important; }',
	faint: '.mg-hud .mg-stat__label { color: var(--haze) !important; }',
	small: '.fc-hint { font-size: 11px !important; }',
	clipped: '.fc-hint { height: 1.1em !important; overflow: hidden !important; }',
	serif: '.mg-num, .mg-stat__value { font-family: var(--font-body) !important; }',
	aside: '@media (orientation: landscape) and (max-height: 30rem) { #result { width: min(21rem, calc(100vw - 2rem)) !important; margin: auto auto auto calc(50vw + min(50vw, 30dvh) + 0.5rem) !important; } }',
	fineprint: '#paused p { font-size: 11px !important; }',
	sunk: '#result { margin-bottom: -220px !important; }',
	noturn: '.fc-turn { display: none !important; }',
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

/** Waits for the game's hook, and if it never comes, says what the page threw and stops. */
async function ready( page ) {
	try {
		await page.waitForFunction( () => window.__game, null, { timeout: 15000 } );
	} catch {
		console.error( `The game never started: ${ problems.length ? problems.join( '; ' ) : 'nothing was thrown' }` );
		await browser.close();
		process.exit( 1 );
	}
}

async function open( [ width, height, ratio ], { search = '?debug=1&seed=7', setup, touch = true, still = false } = {} ) {
	const context = await browser.newContext( { viewport: { width, height }, deviceScaleFactor: ratio, hasTouch: touch, isMobile: touch, reducedMotion: still ? 'reduce' : 'no-preference' } );
	await context.addInitScript( silence );
	if ( setup ) {
		await context.addInitScript( setup );
	}
	if ( REWRITES[ sabotage ] ) {
		const [ file, from, to ] = REWRITES[ sabotage ];
		await context.route( `**/frog-clock/${ file }`, async ( route ) => {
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
	// The check's own settings go in beside whatever the address already asks; with none, it is opened as given.
	const url = new URL( BASE );
	new URLSearchParams( search ).forEach( ( value, name ) => url.searchParams.set( name, value ) );
	await page.goto( url.href );
	if ( STYLES[ sabotage ] ) {
		await page.addStyleTag( { content: STYLES[ sabotage ] } );
	}
	await ready( page );
	await page.waitForTimeout( 400 );
	return page;
}

const state = ( page ) => page.evaluate( () => window.__game.state );
const box = ( page, selector ) => page.evaluate( ( query ) => {
	const rect = document.querySelector( query ).getBoundingClientRect();
	return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
}, selector );
const round = ( value ) => Math.round( value );

/** Starts a session. */
async function play( page, touch = true ) {
	if ( touch ) {
		await page.tap( '#play' );
	} else {
		await page.click( '#play' );
	}
	await page.waitForTimeout( 250 );
}

/**
 * Holds the game still at a moment when something that sits still has
 * landed well clear of every hand, or (for 'hour') when nothing is near
 * the hour hand, and gives back the state then. The game is left frozen:
 * thaw it and tap.
 */
const find = ( page, what = 'house' ) => page.evaluate( ( kind ) => {
	const hook = window.__game;
	const apart = ( one, two ) => Math.abs( Math.atan2( Math.sin( one - two ), Math.cos( one - two ) ) );
	hook.freeze();
	for ( let guard = 0; guard < 60 * 50; guard++ ) {
		const now = hook.state;
		if ( now.mode !== 'playing' ) {
			return null;
		}
		if ( kind === 'hour' ) {
			if ( ! now.tongue && ! now.dazed && now.flies.every( ( fly ) => apart( fly.angle, now.hands[ 0 ].angle ) > 0.6 ) && now.hands.slice( 1 ).every( ( hand ) => apart( hand.angle, now.hands[ 0 ].angle ) > 0.5 ) ) {
				return now;
			}
		} else {
			const fly = now.flies.find( ( each ) => each.type === kind && each.landed && ! each.restless && now.hands.every( ( hand ) => apart( hand.angle, each.angle ) > 1 ) );
			if ( fly && ! now.tongue && ! now.dazed ) {
				return { ...now, fly };
			}
		}
		hook.skip( 1 / 60 );
	}
	return null;
}, what );
const thaw = ( page ) => page.evaluate( () => window.__game.freeze( false ) );

/** How the HUD's three parts sit: the score and multiplier, the hearts over the hour, the pause button. */
const hudFit = ( page ) => page.evaluate( () => {
	const rect = ( query ) => document.querySelector( query ).getBoundingClientRect();
	const [ score, lives, hour, button, field ] = [ rect( '.fc-score .fc-row' ), rect( '#lives' ), rect( '#hour' ), rect( '#pause' ), rect( '#game' ) ];
	const middle = { left: Math.min( lives.left, hour.left ), right: Math.max( lives.right, hour.right ) };
	return { score: document.getElementById( 'score' ).textContent, times: document.getElementById( 'times' ).textContent, gaps: [ middle.left - score.right, button.left - middle.right ], over: button.right - field.right };
} );

console.log( `Frog clock browser check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

for ( const screen of SCREENS ) {
	const [ width, height ] = screen;
	console.log( `\n${ width } by ${ height }` );
	let page = await open( screen );

	// 1. The title.
	const button = await box( page, '#play' );
	const art = await box( page, '#title-art' );
	const { picture, pictureRoom: room, pixel: unused } = await state( page );
	const how = await page.textContent( '#how' );
	bar( button.bottom <= height && button.top >= 0 && button.height >= 48, 'Play button', `${ round( button.height ) } px tall, bottom at ${ round( button.bottom ) }`, `at least 48 px, inside ${ height }` );
	const inRoom = picture && room && picture.height >= 48 && picture.x >= room.x - 1 && picture.y >= room.y - 1 && picture.x + picture.width <= room.x + room.width + 1 && picture.y + picture.height <= room.y + room.height + 1;
	bar( inRoom && art.bottom <= button.top + 0.5, 'the picture on the title', picture ? `${ picture.height } art px tall in a room of ${ room.height }, which ends ${ round( button.top - art.bottom ) } px above the Play button` : 'not drawn', 'at least 48 art px, drawn inside its room, clear of the Play button' );
	const howLines = await page.evaluate( () => {
		const words = document.getElementById( 'how' );
		return Math.round( words.getBoundingClientRect().height / parseFloat( getComputedStyle( words ).lineHeight ) );
	} );
	bar( /^Tap/.test( how ) && ( howLines === 2 || height < 568 ), 'the title says how, for a finger, and in how many lines', `"${ how.slice( 0, 22 ) }", ${ howLines }`, 'says Tap, in 2 lines on a phone of 320 by 568 or more' );

	// 2. The HUD.
	await play( page );
	let now = await state( page );
	const hud = await box( page, '#hud' );
	const pause = await box( page, '#pause' );
	const canvas = await box( page, '#game' );
	bar( now.mode === 'playing' && hud.left >= 0 && pause.right <= width + 0.5 && pause.height >= 48 && pause.width >= 48 && pause.top >= 0, 'the HUD\'s pause button', `right edge ${ round( pause.right ) }, ${ round( pause.width ) } by ${ round( pause.height ) }`, `inside ${ width }, at least 48 by 48` );
	bar( hud.bottom - canvas.top <= HUD + 0.5, 'how tall the HUD is', `${ ( hud.bottom - canvas.top ).toFixed( 1 ) } px`, `at most ${ HUD } px, which every screen is laid out for` );
	const contrast = await page.evaluate( () => {
		const light = ( colour ) => {
			const [ red, green, blue ] = colour.match( /[\d.]+/g ).slice( 0, 3 ).map( ( value ) => {
				const share = value / 255;
				return share <= 0.03928 ? share / 12.92 : ( ( share + 0.055 ) / 1.055 ) ** 2.4;
			} );
			return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
		};
		// The HUD and the coaching sit on the sky at the top of the canvas, which is painted in the page's ground.
		const ground = getComputedStyle( document.body ).backgroundColor;
		return [ '.mg-stat__label', '#score', '#hour' ].map( ( query ) => {
			const [ high, low ] = [ light( getComputedStyle( document.querySelector( query ) ).color ), light( ground ) ].sort( ( a, b ) => b - a );
			return ( high + 0.05 ) / ( low + 0.05 );
		} );
	} );
	bar( Math.min( ...contrast ) >= 4.5, 'HUD words against the ground under them', `${ Math.min( ...contrast ).toFixed( 1 ) } to 1`, 'at least 4.5 to 1' );
	const icons = () => page.evaluate( () => [ ...document.querySelectorAll( '#lives use' ) ].map( ( use ) => use.getAttribute( 'href' ).split( '#' )[ 1 ] ).join( ' ' ) );
	const three = await icons();
	await page.evaluate( () => window.__game.lives( 1 ) );
	const one = await icons();
	await page.evaluate( () => window.__game.lives( 3 ) );
	bar( three === 'heart heart heart' && one === 'heart heart-empty heart-empty', 'the hearts shown with three left, and with one', `${ three }; ${ one }`, 'three whole; one whole and two hollow' );

	// The biggest numbers the HUD can be asked to hold: a five digit score, and the top multiplier.
	await page.evaluate( () => {
		window.__game.freeze();
		window.__game.tally( 12345, 40 );
	} );
	await page.waitForTimeout( 150 );
	const big = await hudFit( page );
	await page.evaluate( () => {
		window.__game.tally( 0, 0 );
		window.__game.freeze( false );
	} );
	bar( big.score === '12345' && big.times === 'x8' && Math.min( ...big.gaps ) >= 2 && big.over <= 0.5, 'the gaps between a score of 12345 with x8 beside it, the hearts over the hour, and the pause button', `${ big.gaps.map( ( gap ) => gap.toFixed( 0 ) ).join( ' and ' ) } px, the button ${ Math.max( 0, big.over ).toFixed( 0 ) } px past the playfield`, 'at least 2 px each, and 0 past' );
	const cold = await page.evaluate( () => {
		const tag = document.getElementById( 'times' );
		const probe = document.createElement( 'span' );
		probe.style.color = 'var(--reward)';
		document.body.append( probe );
		const reward = getComputedStyle( probe ).color;
		probe.remove();
		const was = [ tag.hidden, tag.className ];
		tag.hidden = false;
		tag.classList.add( 'is-cold' );
		const style = getComputedStyle( tag );
		const out = { clear: /rgba\(.*, 0\)|transparent/.test( style.backgroundColor ), reward: style.color === reward, ring: style.boxShadow !== 'none' };
		[ tag.hidden, tag.className ] = was;
		return out;
	} );
	bar( cold.clear && cold.reward && cold.ring, 'a multiplier about to go cold', `${ cold.clear ? 'a clear face' : 'a filled face' }, ${ cold.reward ? 'words in the colour of reward' : 'words in another colour' }, ${ cold.ring ? 'outlined' : 'no outline' }`, 'a clear face, words in the colour of reward, outlined' );

	// 3. The clock.
	now = await state( page );
	const notice = await box( page, '#notice' );
	const face = now.face;
	const roomy = height < 568 || now.target >= 48;
	bar( face.top >= notice.bottom - 0.5 && face.bottom <= height + 0.5 && face.x - face.radius >= -0.5 && face.x + face.radius <= width + 0.5, 'the clock', `from ${ round( face.top ) } to ${ round( face.bottom ) } px down, ${ round( face.x - face.radius ) } to ${ round( face.x + face.radius ) } across`, `below the coaching at ${ round( notice.bottom ) }, inside ${ width } by ${ height }` );
	// Along the foot of a tall arch, or with no arch, it is just above the clock; above a low arch it is just above the arch.
	const gap = face.top - notice.bottom;
	const nearby = now.arch && ! now.plaque ? Math.abs( gap - now.arch ) <= 8 : gap <= 8;
	bar( notice.top >= hud.bottom - 0.5 && gap >= 0 && ( nearby || ( face.top - ( now.arch && ! now.plaque ? now.arch : 0 ) - notice.height - 8 < hud.bottom && notice.top - hud.bottom <= 1 ) ), 'the line of coaching', `from ${ round( notice.top ) } px, ${ round( gap ) } px above the clock, the arch ${ round( now.arch ) } px tall${ now.plaque ? ' with the line along its foot' : '' }, ${ round( notice.top - hud.bottom ) } px below the HUD`, 'within 8 px of the clock, or of the top of an arch too low to hold it, or right under the HUD if there is no room; never over the HUD' );
	bar( now.pop >= 15, 'how tall the points for a catch are drawn', `${ now.pop.toFixed( 1 ) } px`, 'at least 15 px' );
	bar( now.coached && now.said === 'Tap a fly to catch it.' && now.hint === now.said, 'what a first session is told as it starts, and what is said aloud', `"${ now.hint }" and "${ now.said }"`, 'Tap a fly to catch it, both' );
	bar( roomy && now.target >= 40, 'how wide one fly\'s slice of the ring is', `${ now.target.toFixed( 0 ) } px`, height < 568 ? 'at least 40 px on a screen this short' : 'at least 48 px' );

	// 4. Every line of coaching.
	const lines = await page.evaluate( () => {
		const hint = document.getElementById( 'hint' );
		const row = document.getElementById( 'notice' ).getBoundingClientRect();
		const was = [ hint.innerHTML, hint.hidden ];
		hint.hidden = false;
		const out = { lines: 0, spill: 0, size: parseFloat( getComputedStyle( hint ).fontSize ), worst: '' };
		for ( const line of window.__game.lines ) {
			hint.textContent = line;
			const words = hint.getBoundingClientRect();
			out.lines++;
			// Words that run out of the line's own box, though the box itself fits, are cut off or spill all the same.
			const cut = hint.scrollWidth > hint.clientWidth + 2 || hint.scrollHeight > hint.clientHeight + 2;
			const spills = cut || words.left < row.left - 0.5 || words.right > row.right + 0.5 || words.top < row.top - 0.5 || words.bottom > row.bottom + 0.5;
			if ( spills && ! out.worst ) {
				out.worst = line;
			}
			out.spill += spills ? 1 : 0;
		}
		[ hint.innerHTML, hint.hidden ] = was;
		return out;
	} );
	bar( lines.lines >= 20 && lines.spill === 0, 'lines of coaching that do not fit the two rows kept for them', `${ lines.spill } of ${ lines.lines }${ lines.worst ? ` ("${ lines.worst.slice( 0, 30 ) }...")` : '' }`, '0' );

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
				if ( /\d/.test( [ ...element.childNodes ].filter( ( node ) => node.nodeType === 3 ).map( ( node ) => node.textContent ).join( '' ) ) && getComputedStyle( element ).fontFamily.split( ',' )[ 0 ].trim().replace( /^["']|["']$/g, '' ) !== 'Jersey 10' ) {
					plain++;
				}
			}
		}
		return { smallest, where, plain };
	} );
	// With a line of coaching and a multiplier up.
	await page.evaluate( () => window.__game.skip( 8, 'perfect' ) );
	await page.waitForTimeout( 120 );
	const playing = await text();
	bar( playing.smallest >= 15 && playing.plain === 0, 'smallest text while playing, and numbers not in Jersey 10', `${ playing.smallest.toFixed( 1 ) } px (${ playing.where }), ${ playing.plain }`, 'at least 15 px, 0' );

	// 6. A finger.
	let before = await find( page, 'house' );
	let got = 'no fly to tap';
	if ( before ) {
		await thaw( page );
		await page.touchscreen.tap( before.fly.x, before.fly.y );
		await page.waitForTimeout( 450 );
		const after = await state( page );
		got = `${ after.caught - before.caught } caught, ${ after.shots - before.shots } flick, ${ after.flies.some( ( fly ) => fly.id === before.fly.id ) ? 'still there' : 'gone' }`;
	}
	bar( got === '1 caught, 1 flick, gone', 'a finger on a housefly well clear of the hands', got, '1 caught, 1 flick, gone' );
	before = await find( page, 'house' );
	got = 'no fly to tap';
	if ( before ) {
		await thaw( page );
		await page.touchscreen.tap( before.face.x + ( before.fly.x - before.face.x ) * 0.55, before.face.y + ( before.fly.y - before.face.y ) * 0.55 );
		await page.waitForTimeout( 450 );
		const after = await state( page );
		got = `${ after.caught - before.caught } caught, ${ after.shots - before.shots } flick`;
	}
	bar( got === '1 caught, 1 flick', 'a finger half way between the frog and a housefly', got, '1 caught, 1 flick' );
	before = await state( page );
	await page.touchscreen.tap( before.face.x + 4, before.face.y + before.pad * 0.5 );
	await page.waitForTimeout( 120 );
	const onFrog = ( await state( page ) ).shots - before.shots;
	const score = await box( page, '#score' );
	await page.touchscreen.tap( score.right + 30, score.top + 4 );
	await page.touchscreen.tap( width / 2, hud.bottom + 12 );
	await page.waitForTimeout( 120 );
	const inHud = ( await state( page ) ).shots - before.shots - onFrog;
	bar( onFrog === 0, 'flicks for a finger on the frog', onFrog, '0' );
	bar( inHud === 0, 'flicks for a finger in the HUD and just under it', inHud, '0' );
	await page.context().close();

	// 7. A pinch. A first session: the first is forgiven.
	// With a big best stored, for the result further down to fall a little short of.
	page = await open( screen, { setup: `localStorage.setItem( '${ BEST_KEY }', '99999' );` } );
	await play( page );
	const pinches = [];
	for ( let flick = 0; flick < 2; flick++ ) {
		before = await find( page, 'hour' );
		if ( ! before ) {
			break;
		}
		await thaw( page );
		await page.touchscreen.tap( before.tips[ 0 ].x, before.tips[ 0 ].y );
		await page.waitForTimeout( 200 );
		const after = await state( page );
		pinches.push( { lives: after.lives, dazed: after.dazed, pinches: after.pinches, hint: after.hint, hearts: await icons(), lost: after.lost } );
		await page.waitForTimeout( 1100 );
	}
	const [ first, second ] = pinches;
	bar( Boolean( second ) && first.pinches === 1 && first.dazed && first.lives === 3 && first.lost === null && /No heart lost/.test( first.hint ), 'a beginner\'s first flick at the hour hand', first ? `${ first.pinches } pinch, ${ first.dazed ? 'dazed' : 'not dazed' }, ${ first.lives } hearts, ${ first.lost === null ? 'no heart shown lost' : 'a heart shown lost' }, "${ first.hint.slice( 0, 24 ) }..."` : 'never made', '1 pinch, dazed, 3 hearts, no heart shown lost, told that no heart is lost' );
	bar( Boolean( second ) && second.pinches === 2 && second.lives === 2 && second.hearts === 'heart heart heart-empty' && second.hint === 'Pinched by the hour hand!' && second.lost !== null, 'the second', second ? `${ second.pinches } pinches, ${ second.lives } hearts (${ second.hearts }), ${ second.lost === null ? 'no heart shown lost' : 'a heart shown lost beside the frog' }, "${ second.hint }"` : 'never made', '2 pinches, 2 hearts with one hollow, a heart shown lost beside the frog, told which hand' );

	// 8. Pausing.
	await page.tap( '#pause' );
	await page.waitForTimeout( 150 );
	const paused = await state( page );
	const focus = await page.evaluate( () => document.activeElement?.textContent || '' );
	await page.waitForTimeout( 400 );
	const held = await state( page );
	const dialog = await text();
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 150 );
	const resumed = ( await state( page ) ).mode;
	await page.evaluate( () => {
		Object.defineProperty( document, 'hidden', { configurable: true, get: () => true } );
		document.dispatchEvent( new Event( 'visibilitychange' ) );
		delete document.hidden;
	} );
	await page.waitForTimeout( 150 );
	const byTab = ( await state( page ) ).mode;
	bar( paused.mode === 'paused' && /Keep playing/.test( focus ) && resumed === 'playing' && byTab === 'paused', 'the game after the pause button, where the focus is, after going on, and after the tab is hidden', `${ paused.mode }, on "${ focus.trim() }", ${ resumed }, ${ byTab }`, 'paused, on Keep playing, playing, paused' );
	bar( held.tick === paused.tick, 'ticks the session moves on in 0.4 s of pause', held.tick - paused.tick, '0' );
	bar( dialog.smallest >= 15, 'smallest text in the pause dialog', `${ dialog.smallest.toFixed( 1 ) } px (${ dialog.where })`, 'at least 15 px' );
	await page.keyboard.press( 'Enter' );
	await page.waitForTimeout( 150 );

	// 9. The result: out of hearts. A quiet moment first, so that the press on it below is judged on the result's own first moments alone.
	await page.waitForTimeout( 500 );
	await page.evaluate( () => {
		window.__game.freeze( false );
		window.__game.skip( 400, 'masher' );
	} );
	await page.waitForTimeout( 150 );
	const ended = await state( page );
	// A press a fifth of a second after it opens, in the middle of its button.
	const press = await box( page, '#result-go' );
	await page.touchscreen.tap( press.left + press.width / 2, press.top + press.height / 2 );
	await page.waitForTimeout( 250 );
	const early = ( await state( page ) ).mode;
	// Measured once it has finished opening.
	const card = await box( page, '#result' );
	const go = await box( page, '#result-go' );
	const shown = await page.evaluate( () => [ 'result-score', 'result-flies', 'result-combo', 'result-title' ].map( ( id ) => document.getElementById( id ).textContent ) );
	bar( ended.mode === 'result' && card.top >= 0 && card.bottom <= height + 0.5 && card.left >= 0 && card.right <= width + 0.5 && go.height >= 48, 'the result', `${ ended.mode }, from ${ round( card.top ) } to ${ round( card.bottom ) } px down, its button ${ round( go.height ) } px tall`, `on the screen of ${ height }, the button at least 48 px` );
	bar( shown[ 0 ] === String( ended.score ) && shown[ 1 ] === String( ended.caught ) && shown[ 2 ] === String( ended.bestCombo ) && ended.caught > 0, 'the score, the flies and the longest row on the result', shown.slice( 0, 3 ).join( ', ' ), `${ ended.score }, ${ ended.caught }, ${ ended.bestCombo }` );
	const card5 = await text();
	bar( card5.smallest >= 15 && card5.plain === 0, 'smallest text on the result, and numbers not in Jersey 10', `${ card5.smallest.toFixed( 1 ) } px (${ card5.where }), ${ card5.plain }`, 'at least 15 px, 0' );
	await page.waitForTimeout( 450 );
	// Timed by the page itself, from the finger landing to the new session, so that a busy machine does not count against the game.
	await page.evaluate( () => {
		window.__took = null;
		document.addEventListener( 'pointerdown', () => {
			const from = performance.now();
			const look = () => ( window.__game.state.mode === 'playing' ? ( window.__took = performance.now() - from ) : requestAnimationFrame( look ) );
			look();
		}, { capture: true, once: true } );
	} );
	// Still the result just before the tap: a session that began without it is not one the tap began.
	const waiting = ( await state( page ) ).mode;
	if ( waiting === 'result' ) {
		await page.touchscreen.tap( width / 2, card.top + 16 );
		await page.waitForFunction( () => window.__took !== null, null, { timeout: 6000 } ).catch( () => {} );
	}
	const took = waiting === 'result' ? await page.evaluate( () => window.__took ?? Infinity ) : Infinity;
	const fresh = await state( page );
	bar( early === 'result' && waiting === 'result' && fresh.mode === 'playing' && fresh.time < 1.5 && took < 1000, 'the result 0.2 s after its button is pressed in its first moments, and after one tap on it once they are over', `${ early }; ${ waiting } before the tap, ${ fresh.mode } ${ Number.isFinite( took ) ? `${ Math.round( took ) } ms` : 'never' } after it`, 'still the result; the result before the tap, a new session inside a second after it' );
	// And at twelve. On the way, what is said as the clock strikes it: the second hand halts on the hour too.
	await page.evaluate( () => {
		const hook = window.__game;
		hook.skip( 140, 'patient' );
		hook.seek( 'swarm', 'patient' );
		hook.skip( 0.2, 'patient' );
		hook.freeze();
	} );
	// A frame, for the line to be put up.
	await page.waitForTimeout( 150 );
	const struck = await page.evaluate( () => ( { round: window.__game.state.round, hint: window.__game.state.hint } ) );
	await page.evaluate( () => window.__game.freeze( false ) );
	bar( struck.round === 2 && struck.hint === 'Twelve! The last swarm.', 'what is said as the clock strikes twelve', `"${ struck.hint }"`, 'Twelve! The last swarm.' );
	// A big score, a little short of a bigger best.
	await page.evaluate( () => window.__game.tally( 95000, 0 ) );
	await page.evaluate( () => window.__game.skip( 400, 'patient' ) );
	await page.waitForTimeout( 450 );
	const near = await page.evaluate( () => {
		const card = document.getElementById( 'result' ).getBoundingClientRect();
		const grid = document.querySelector( '#result .mg-result' );
		const note = document.getElementById( 'result-note' );
		const go = document.getElementById( 'result-go' ).getBoundingClientRect();
		return { note: note.getClientRects().length ? note.textContent : '', left: card.left, right: card.right, top: card.top, bottom: card.bottom, spill: Math.max( grid.scrollWidth - grid.clientWidth, document.getElementById( 'result' ).scrollWidth - document.getElementById( 'result' ).clientWidth, grid.getBoundingClientRect().right - card.right ), go: go.height, score: document.getElementById( 'result-score' ).textContent };
	} );
	bar( /^Clock keeper\. \d+ short of your best\.$/.test( near.note ), 'what the result says of a score a little short of the best', `"${ near.note }"`, 'its rank, and how far short it fell' );
	bar( near.score.length >= 5 && near.left >= 0 && near.right <= width + 0.5 && near.top >= 0 && near.bottom <= height + 0.5 && near.spill <= 0 && near.go >= 48, 'the result with a five digit score and its note', `${ near.score }, from ${ round( near.left ) } to ${ round( near.right ) } px across and ${ round( near.top ) } to ${ round( near.bottom ) } down, ${ Math.max( 0, near.spill ) } px too wide inside`, `inside ${ width } by ${ height }, nothing spilling` );
	const twelve = await state( page );
	const named = await page.textContent( '#result-title' );
	bar( ended.ended === 'lives' && shown[ 3 ] === 'Out of hearts' && twelve.ended === 'twelve' && named === 'Twelve o\'clock' && twelve.lives >= 1, 'what the result is called when the hearts run out, and when the clock strikes twelve', `"${ shown[ 3 ] }" and "${ named }"`, 'Out of hearts, and Twelve o\'clock' );
	// A run of taps carried on across the end, as from the last swarm: one every 100 ms from a few taps before the
	// session ends until well after the result's first moments.
	await page.waitForTimeout( 700 );
	await page.touchscreen.tap( width / 2, ( await box( page, '#result' ) ).top + 16 );
	await page.waitForTimeout( 300 );
	const burst = [];
	for ( let tap = 0; tap < 16; tap++ ) {
		if ( tap === 4 ) {
			await page.evaluate( () => window.__game.skip( 400, 'masher' ) );
		}
		burst.push( ( await state( page ) ).mode );
		await page.touchscreen.tap( width / 2, height - 60 );
		await page.waitForTimeout( 100 );
	}
	// Once the last of them has had time to do anything, still the result: the tap after the pause is the one that goes on.
	await page.waitForTimeout( 150 );
	burst.push( ( await state( page ) ).mode );
	await page.waitForTimeout( 300 );
	await page.touchscreen.tap( width / 2, height - 60 );
	await page.waitForTimeout( 250 );
	const after = ( await state( page ) ).mode;
	const playedOn = burst.slice( 0, 4 ).every( ( mode ) => mode === 'playing' );
	const stayed = burst.slice( 4 ).every( ( mode ) => mode === 'result' );
	bar( playedOn && stayed && after === 'playing', 'twelve taps a tenth of a second apart on the result, carried on from four in the session it ends, and after a pause one more', `${ playedOn ? 'playing' : burst.slice( 0, 4 ).join( ' ' ) } for the first four; ${ burst.slice( 4 ).filter( ( mode ) => mode !== 'result' ).length } on the result went on, the last ${ burst.at( -1 ) } once it could; then ${ after }`, 'playing; none went on, the last still the result; then a new session' );
	await page.evaluate( () => window.__game.skip( 400, 'masher' ) );
	await page.waitForTimeout( 300 );

	// And with nothing caught at all.
	await page.waitForTimeout( 700 );
	await page.touchscreen.tap( width / 2, ( await box( page, '#result' ) ).top + 16 );
	await page.waitForTimeout( 300 );
	await page.evaluate( () => window.__game.skip( 400, 'never' ) );
	await page.waitForTimeout( 450 );
	const empty = await page.evaluate( () => {
		const note = document.getElementById( 'result-note' );
		const card = document.getElementById( 'result' ).getBoundingClientRect();
		return { note: note.getClientRects().length ? note.textContent : '', bottom: card.bottom, top: card.top, pause: getComputedStyle( document.getElementById( 'pause' ) ).visibility, label: document.querySelector( '#result-combo' ).previousElementSibling.textContent };
	} );
	bar( empty.note === 'Tap a fly to catch it.' && empty.top >= 0 && empty.bottom <= height + 0.5 && empty.pause === 'hidden' && empty.label === 'Streak', 'the result of a session with nothing caught: its note, where it ends, the pause button behind it, and what the longest row is called', `"${ empty.note }", ${ round( empty.bottom ) } px, ${ empty.pause }, ${ empty.label }`, `says how to play, inside ${ height }, hidden, Streak` );
	await page.context().close();

	// 10. What is stored.
	const reads = [];
	for ( const kept of [ 'abc', '-5', '12.5', '1e9', '99999999', '', '1234' ] ) {
		page = await open( screen, { setup: `localStorage.setItem( '${ BEST_KEY }', '${ kept }' );` } );
		const read = await page.evaluate( () => ( { best: window.__game.state.best, tag: document.getElementById( 'best-title' ).hidden ? '' : document.getElementById( 'best-title' ).textContent } ) );
		reads.push( `${ kept || 'nothing' }: ${ read.best }${ read.tag ? ` "${ read.tag }"` : '' }` );
		await page.context().close();
	}
	bar( reads.slice( 0, 6 ).every( ( read ) => /: 0$/.test( read ) ) && /1234 "Best 1234"/.test( reads[ 6 ] ), 'what is read of a stored best', reads.join( '; ' ), 'none unless a whole number in range; then it is shown on the title' );
}

// 11. Lying down.
{
	console.log( '\n844 by 390, lying down' );
	const page = await open( [ 844, 390, 3 ] );
	const turn = await page.evaluate( () => getComputedStyle( document.querySelector( '.fc-turn' ) ).display !== 'none' );
	const button = await box( page, '#play' );
	bar( turn && button.bottom <= 390 && button.height >= 48, 'the note to turn the phone, and the Play button', `${ turn ? 'shown' : 'not shown' }, ${ round( button.height ) } px tall, bottom at ${ round( button.bottom ) }`, 'shown, at least 48 px, inside 390' );
	await play( page );
	const now = await state( page );
	const pause = await box( page, '#pause' );
	const notice = await box( page, '#notice' );
	bar( now.mode === 'playing' && now.face.top >= notice.bottom - 0.5 && now.face.bottom <= 390.5 && pause.width >= 48 && pause.height >= 48, 'the clock and the pause button', `clock from ${ round( now.face.top ) } to ${ round( now.face.bottom ) } px, pause ${ round( pause.width ) } by ${ round( pause.height ) }`, `below the coaching at ${ round( notice.bottom ) }, inside 390, at least 48 by 48` );
	await page.context().close();
	// The smallest phone, lying down: the narrowest the playfield gets.
	const small = await open( [ 568, 320, 2 ] );
	await play( small );
	await small.evaluate( () => {
		window.__game.skip( 150, 'perfect' );
		window.__game.freeze();
		window.__game.tally( 12345, 40 );
	} );
	await small.waitForTimeout( 150 );
	const fit = await small.evaluate( () => {
		const rect = ( query ) => document.querySelector( query ).getBoundingClientRect();
		const [ score, lives, hour, button, field ] = [ rect( '.fc-score .fc-row' ), rect( '#lives' ), rect( '#hour' ), rect( '#pause' ), rect( '#game' ) ];
		const middle = { left: Math.min( lives.left, hour.left ), right: Math.max( lives.right, hour.right ) };
		const hint = document.getElementById( 'hint' );
		const row = rect( '#notice' );
		hint.hidden = false;
		let spill = 0;
		let worst = '';
		for ( const line of window.__game.lines ) {
			hint.textContent = line;
			const words = hint.getBoundingClientRect();
			if ( hint.scrollWidth > hint.clientWidth + 2 || hint.scrollHeight > hint.clientHeight + 2 || words.left < field.left - 0.5 || words.right > field.right + 0.5 || words.top < row.top - 0.5 || words.bottom > row.bottom + 0.5 ) {
				spill++;
				worst ||= line;
			}
		}
		hint.hidden = true;
		return { score: document.getElementById( 'score' ).textContent, times: document.getElementById( 'times' ).textContent, gaps: [ middle.left - score.right, button.left - middle.right ], over: button.right - field.right, spill, worst };
	} );
	// Phones lying down, from the smallest to the largest: the playfield is at its narrowest, or just wider than that.
	const lying = [];
	for ( const size of [ [ 667, 375, 2 ], [ 844, 390, 3 ], [ 932, 430, 3 ] ] ) {
		const other = await open( size );
		await play( other );
		await other.evaluate( () => {
			window.__game.freeze();
			window.__game.tally( 12345, 40 );
		} );
		await other.waitForTimeout( 150 );
		lying.push( { size, ...( await hudFit( other ) ) } );
		await other.context().close();
	}
	const tight = lying.filter( ( each ) => Math.min( ...each.gaps ) < 2 || each.over > 0.5 || each.times !== 'x8' );
	bar( tight.length === 0, 'phones lying down, of 667 by 375, 844 by 390 and 932 by 430, on which a score of 12345 with x8, the hearts over the hour and the pause button do not keep 2 px apart', `${ tight.length }${ tight.length ? ` (${ tight[ 0 ].size[ 0 ] } by ${ tight[ 0 ].size[ 1 ] }: ${ tight[ 0 ].gaps.map( ( gap ) => gap.toFixed( 0 ) ).join( ' and ' ) } px)` : '' }; the least gap ${ Math.min( ...lying.flatMap( ( each ) => each.gaps ) ).toFixed( 0 ) } px`, '0' );
	bar( fit.score === '12345' && fit.times === 'x8' && Math.min( ...fit.gaps ) >= 2 && fit.over <= 0.5, 'the gaps between a score of 12345 with x8 beside it, the hearts over the hour, and the pause button, on 568 by 320', `${ fit.gaps.map( ( gap ) => gap.toFixed( 0 ) ).join( ' and ' ) } px, the button ${ Math.max( 0, fit.over ).toFixed( 0 ) } px past the playfield (score ${ fit.score } ${ fit.times })`, 'at least 2 px each, and 0 past' );
	// The result on short screens either side of where it moves beside the playfield: all of it on the screen, a
	// five digit score inside it, and a tap on Play again goes on.
	const sides = [];
	for ( const size of [ [ 481, 480, 2 ], [ 500, 400, 2 ], [ 600, 480, 2 ], [ 568, 320, 2 ], [ 700, 400, 2 ], [ 853, 480, 2 ] ] ) {
		const other = await open( size );
		await play( other );
		await other.evaluate( () => {
			window.__game.tally( 95000, 0 );
			window.__game.skip( 400, 'masher' );
		} );
		await other.waitForTimeout( 900 );
		const seen = await other.evaluate( () => {
			const card = document.getElementById( 'result' );
			const grid = card.querySelector( '.mg-result' );
			const sized = card.getBoundingClientRect();
			const go = document.getElementById( 'result-go' ).getBoundingClientRect();
			return { left: sized.left, right: sized.right, top: sized.top, bottom: sized.bottom, go: { x: go.left + go.width / 2, y: go.top + go.height / 2, height: go.height }, spill: Math.max( card.scrollWidth - card.clientWidth, grid.scrollWidth - grid.clientWidth, grid.getBoundingClientRect().right - sized.right ), score: document.getElementById( 'result-score' ).textContent };
		} );
		await other.touchscreen.tap( seen.go.x, seen.go.y );
		await other.waitForTimeout( 300 );
		const went = ( await state( other ) ).mode;
		const [ width, height ] = size;
		const ok = seen.left >= 0 && seen.right <= width + 0.5 && seen.top >= 0 && seen.bottom <= height + 0.5 && seen.spill <= 0 && seen.go.height >= 48 && seen.score.length >= 5 && went === 'playing';
		sides.push( { size, ok, seen, went } );
		await other.context().close();
	}
	const off = sides.filter( ( each ) => ! each.ok );
	bar( off.length === 0, 'short screens, of 481 by 480, 500 by 400, 600 by 480, 568 by 320, 700 by 400 and 853 by 480, on which the result with a five digit score is not all on the screen, spills, or does not go on for a tap on Play again', `${ off.length }${ off.length ? ` (${ off[ 0 ].size[ 0 ] } by ${ off[ 0 ].size[ 1 ] }: from ${ round( off[ 0 ].seen.left ) } to ${ round( off[ 0 ].seen.right ) } px across, ${ Math.max( 0, off[ 0 ].seen.spill ) } px spilling, then ${ off[ 0 ].went })` : '' }`, '0' );
	bar( fit.spill === 0, 'lines of coaching that do not fit their two rows, on 568 by 320', `${ fit.spill }${ fit.worst ? ` ("${ fit.worst.slice( 0, 30 ) }...")` : '' }`, '0' );
	await small.context().close();
}

// 12. A desktop.
{
	console.log( '\n1280 by 800, a desktop with a keyboard and a mouse' );
	const page = await open( [ 1280, 800, 1 ], { touch: false } );
	const how = await page.textContent( '#how' );
	await play( page, false );
	let before = await find( page, 'house' );
	await thaw( page );
	const hint = before ? before.hint : '';
	await page.keyboard.press( 'ArrowRight' );
	await page.waitForTimeout( 80 );
	const aimed = await state( page );
	await page.keyboard.press( 'Space' );
	await page.waitForTimeout( 80 );
	const flicked = await state( page );
	bar( /Arrow keys/.test( how ) && /Arrows aim/.test( hint ) && aimed.keys, 'the words, on a desktop', `"${ how.slice( 0, 24 ) }...", "${ hint }"`, 'say keys' );
	bar( Boolean( before ) && aimed.aim >= 0 && aimed.flies.some( ( fly ) => fly.id === aimed.aim ) && flicked.shots === aimed.shots + 1, 'the aim after Right, and flicks after Space', `${ aimed.aim >= 0 ? 'on a fly' : 'on nothing' }, ${ flicked.shots - aimed.shots }`, 'on a fly, 1' );
	await page.waitForTimeout( 500 );
	before = await find( page, 'house' );
	let got = 'no fly to click';
	if ( before ) {
		await thaw( page );
		await page.mouse.click( before.fly.x, before.fly.y );
		await page.waitForTimeout( 450 );
		const after = await state( page );
		got = `${ after.caught - before.caught } caught, ${ after.keys || after.aim >= 0 ? 'still aiming for the keys' : 'no aim shown' }`;
	}
	bar( got === '1 caught, no aim shown', 'a mouse click on a housefly well clear of the hands, and whether the keys\' aim is still shown after it', got, '1 caught, no aim shown' );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const stopped = ( await state( page ) ).mode;
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	const going = ( await state( page ) ).mode;
	await page.keyboard.press( 'KeyP' );
	await page.waitForTimeout( 150 );
	const stoppedP = ( await state( page ) ).mode;
	await page.keyboard.press( 'KeyP' );
	await page.waitForTimeout( 150 );
	const goingP = ( await state( page ) ).mode;
	bar( stopped === 'paused' && going === 'playing' && stoppedP === 'paused' && goingP === 'playing', 'the game after Escape, after Escape again, after P and after P again', `${ stopped }, ${ going }, ${ stoppedP }, ${ goingP }`, 'paused, playing, paused, playing' );
	// The focus on the pause button, and Space.
	const shots = ( await state( page ) ).shots;
	await page.focus( '#pause' );
	await page.keyboard.press( 'Space' );
	await page.waitForTimeout( 200 );
	const spaced = await state( page );
	bar( spaced.mode === 'paused' && spaced.shots === shots, 'the game after Space with the focus on the pause button, and flicks made by it', `${ spaced.mode }, ${ spaced.shots - shots }`, 'paused, 0' );
	await page.keyboard.press( 'Escape' );
	await page.waitForTimeout( 150 );
	// The window is made narrower: the playfield moves on the page and keeps its size.
	await page.setViewportSize( { width: 900, height: 800 } );
	await page.waitForTimeout( 250 );
	const moved = await state( page );
	const field = await box( page, '#game' );
	bar( Math.abs( moved.face.x - ( field.left + field.width / 2 ) ) <= 2, 'how far the middle of the clock, as the page tells it, is from the middle of the playfield after the window is made narrower', `${ Math.abs( moved.face.x - ( field.left + field.width / 2 ) ).toFixed( 0 ) } px`, 'at most 2 px' );
	// A keyboard on the result: one press of Enter, and of Space, after its first moments, goes on.
	const keyed = [];
	for ( const key of [ 'Enter', 'Space' ] ) {
		await page.evaluate( () => window.__game.skip( 400, 'masher' ) );
		await page.waitForTimeout( 1100 );
		const shown = ( await state( page ) ).mode;
		await page.keyboard.press( key, { delay: 60 } );
		await page.waitForTimeout( 300 );
		keyed.push( `${ shown } then ${ ( await state( page ) ).mode }` );
	}
	// And a run of key presses carried on across the end, from a few in the session it ends, does not.
	const run = [];
	for ( let press = 0; press < 14; press++ ) {
		if ( press === 4 ) {
			await page.evaluate( () => window.__game.skip( 400, 'masher' ) );
		}
		run.push( ( await state( page ) ).mode );
		await page.keyboard.press( 'Enter', { delay: 30 } );
		await page.waitForTimeout( 90 );
	}
	// And once the last press has had time to do anything.
	await page.waitForTimeout( 250 );
	run.push( ( await state( page ) ).mode );
	const pressedOn = run.slice( 0, 4 ).every( ( mode ) => mode === 'playing' );
	const held = run.slice( 4 ).every( ( mode ) => mode === 'result' );
	bar( keyed.join() === 'result then playing,result then playing' && pressedOn && held, 'the result after one press of Enter, and of Space, a second after it opens; and under ten presses of Enter a tenth of a second apart, carried on from four in the session it ends', `${ keyed.join( '; ' ) }; ${ pressedOn ? 'playing' : run.slice( 0, 4 ).join( ' ' ) } for the first four, ${ run.slice( 4 ).filter( ( mode ) => mode !== 'result' ).length } on the result went on, the last ${ run.at( -1 ) } once it could`, 'each starts a new session; playing, then none of the run goes on, the last still the result' );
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
	bar( problems.length === 0 && now.mode === 'playing' && now.time >= 30 && now.score > 0, 'a session with reduced motion', `${ now.mode } at ${ ( now.time || 0 ).toFixed( 0 ) } s, score ${ now.score }, ${ problems.length } errors`, 'playing at 30 s with a score, no errors' );
	await page.context().close();
}

// 14. Sound.
{
	console.log( '\nSound' );
	const page = await open( SCREENS[ 0 ] );
	const before = await state( page );
	await play( page );
	const after = await state( page );
	bar( ! before.audio && after.audio, 'an audio context before the first tap, and after it', `${ before.audio ? 'made' : 'none' }, ${ after.audio ? 'made' : 'none' }`, 'none, made' );
	await page.tap( '#pause' );
	await page.waitForTimeout( 150 );
	const switches = await page.evaluate( () => ( { sound: document.getElementById( 'sound' ).checked, ticking: document.getElementById( 'ticking' ).checked } ) );
	bar( switches.sound && switches.ticking && ! before.muted, 'the sound and the tick, before anything is asked for', `${ switches.sound ? 'on' : 'off' } and ${ switches.ticking ? 'on' : 'off' }`, 'on and on' );
	await page.tap( '#ticking' );
	await page.tap( '#sound' );
	const dead = await page.evaluate( () => document.getElementById( 'ticking' ).disabled );
	bar( dead, 'the tick\'s switch, with the sound off', dead ? 'disabled' : 'live', 'disabled: there is no tick to turn on' );
	await page.reload();
	await ready( page );
	const kept = await state( page );
	bar( kept.muted && ! kept.ticking, 'sound and tick turned off, after a reload', `${ kept.muted ? 'off' : 'on' } and ${ kept.ticking ? 'on' : 'off' }`, 'off and off: both remembered' );
	await page.context().close();
}

// 16. A whole session, by a robot that reads the screen and taps a real finger.
if ( FULL ) {
	console.log( '\nA whole session in real time, on 390 by 844 (about three and a half minutes)' );
	const page = await open( SCREENS[ 0 ], { search: '' } );
	await play( page );
	const apart = ( one, two ) => Math.abs( Math.atan2( Math.sin( one - two ), Math.cos( one - two ) ) );
	const DEG = Math.PI / 180;
	// Ticks between looking and the finger landing, and of the flick; and the room wanted round a hand.
	const LAG = 4;
	const FLICK = 14;
	const ROOM = 5 * DEG;
	const glow = new Map();
	let taps = 0;
	let now = await state( page );
	const began = Date.now();
	while ( now.mode === 'playing' && Date.now() - began < 260000 ) {
		for ( const fly of now.flies ) {
			if ( fly.type === 'firefly' ) {
				const was = glow.get( fly.id );
				if ( ! was || was.lit !== fly.lit ) {
					glow.set( fly.id, { lit: fly.lit, since: now.tick, timed: Boolean( was ) } );
				}
			}
		}
		let target = null;
		if ( ! now.tongue && ! now.dazed ) {
			const worth = { golden: 4, dragon: 3, firefly: 2, house: 1 };
			for ( const fly of now.flies.filter( ( each ) => each.landed && each.type !== 'wasp' ).sort( ( one, two ) => worth[ two.type ] - worth[ one.type ] ) ) {
				if ( fly.type === 'firefly' ) {
					const lit = glow.get( fly.id );
					if ( ! fly.lit || ! lit.timed || now.tick - lit.since > 30 ) {
						continue;
					}
				}
				const angle = fly.angle + fly.speed * ( LAG + 6 );
				// Not when the tap could be taken for something else, a wasp above all.
				if ( now.flies.some( ( other ) => other.id !== fly.id && apart( other.angle, angle ) < ( fly.speed ? 20 : 14 ) * DEG ) ) {
					continue;
				}
				const safe = now.hands.every( ( hand ) => {
					const from = Math.atan2( Math.sin( hand.angle - angle ), Math.cos( hand.angle - angle ) );
					// A halted hand may set off either way at its last pace: about six degrees a tick at the most.
					const reach = hand.name === 'second' && hand.speed === 0 ? 1.3 * DEG * ( LAG + FLICK + 4 ) : 0;
					const to = from + hand.speed * ( LAG + FLICK + 4 );
					return Math.min( from, to ) - reach > hand.block + ROOM || Math.max( from, to ) + reach < -hand.block - ROOM;
				} );
				if ( safe ) {
					target = { x: now.face.x + Math.sin( angle ) * Math.hypot( fly.x - now.face.x, fly.y - now.face.y ), y: now.face.y - Math.cos( angle ) * Math.hypot( fly.x - now.face.x, fly.y - now.face.y ) };
					break;
				}
			}
		}
		if ( target ) {
			await page.touchscreen.tap( target.x, target.y );
			taps++;
			await page.waitForTimeout( 60 );
		} else {
			await page.waitForTimeout( 12 );
		}
		now = await state( page );
	}
	await page.waitForTimeout( 1500 );
	const ended = await state( page );
	bar( ended.mode === 'result' && ended.ended === 'twelve' && ended.lives >= 1 && ! ended.assisted, 'the session ended', `${ ended.ended || 'not ended' } after ${ ( ended.time || 0 ).toFixed( 0 ) } s and ${ taps } taps: ${ ended.lives } hearts, ${ ended.caught } flies, ${ ended.pinches } pinches, ${ ended.stings } stings, score ${ ended.score }, longest row ${ ended.bestCombo }`, 'at twelve, with a heart left, with no help' );
	bar( ended.time >= 190 && ended.time <= 203 && ended.caught >= 60 && ended.score >= 200 && ended.round === 2, 'how long it took, and what was caught', `${ ( ended.time || 0 ).toFixed( 0 ) } s, ${ ended.caught } flies, score ${ ended.score }`, '190 to 203 s, at least 60 flies and 200 points' );
	await page.reload();
	await ready( page );
	await page.waitForTimeout( 300 );
	const kept = await page.evaluate( () => ( { best: window.__game.state.best, played: window.__game.state.played, hidden: document.getElementById( 'best-title' ).hidden, tag: document.getElementById( 'best-title' ).textContent } ) );
	bar( kept.best === ended.score && kept.best > 0 && ! kept.hidden && kept.played === 1, 'kept after a reload', `best ${ kept.best }, "${ kept.tag }", ${ kept.played } played`, `best ${ ended.score }, shown on the title, 1 played` );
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
// For check-breaks.mjs: the check got to its end, so its bars are all there is to it.
if ( args.bars ) {
	console.log( '#done' );
}
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
