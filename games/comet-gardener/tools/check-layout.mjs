/**
 * Measures the strips of Comet Gardener in a real browser, at the sizes of
 * real phones, and fails if one spills or sits on the gardener.
 *
 * The other checks run headless in Node. This one cannot: what it checks is
 * where the browser puts boxes. It needs the game served over HTTP, Chrome
 * installed, and the playwright-core package, which the repository does not
 * depend on, so say where it is:
 *
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core \
 *   node --experimental-default-type=module games/comet-gardener/tools/check-layout.mjs --url=http://127.0.0.1:8747/games/comet-gardener/
 *
 * It drives the game through its ?debug=1 hook and fails if any of these does not hold.
 *
 *   1. The strip that ends a level fits. At every width in WIDTHS, for a
 *      level cleared short of three stars (so that Again is there), with
 *      Next and with Finish, and for a level out of seeds: the title, the
 *      stars, the line and each button lie wholly inside the strip, the
 *      strip lies inside the screen, and no button's words wrap.
 *   2. Out of seeds, the strip does not cover the gardener or the rock stood
 *      on: tried on the smallest screen with the gardener on the lowest rock
 *      and on the highest of a level.
 *   3. The line that says the gardener is in an alley never covers the
 *      gardener or the rock stood on, hat to foot, nor does the band around
 *      it that takes a tap. Every alley of every level in proved.js is stood
 *      in, on each screen in SCREENS. The line with that band is at least
 *      TAP pixels tall, and the line itself no taller than LINE.
 *   4. Coaching can be read while the line is up: the two do not overlap.
 *   5. After the screen changes size the line is where a fresh one would be.
 */

import { createRequire } from 'node:module';

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const URL = ( args.url || 'http://127.0.0.1:8747/games/comet-gardener/' ) + '?debug=1';
const WIDTHS = [];
for ( let width = 320; width <= 430; width += 5 ) {
	WIDTHS.push( width );
}
WIDTHS.push( 432, 433, 440, 480 );
const SCREENS = [ [ 320, 568 ], [ 390, 844 ] ];
const TAP = 44;
const LINE = 32;
// Art pixels from the top of the gardener's hat to the feet: sprites.js, GARDENER_SIZE.
const GARDENER = 12;

let chromium;
try {
	( { chromium } = createRequire( import.meta.url )( process.env.PLAYWRIGHT_CORE || 'playwright-core' ) );
} catch {
	console.error( 'This check needs playwright-core. Set PLAYWRIGHT_CORE to where it is installed.' );
	process.exit( 2 );
}

let failures = 0;
const fail = ( message ) => {
	failures++;
	if ( failures <= 30 ) {
		console.error( `FAIL ${ message }` );
	}
};

const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ '--mute-audio' ] } );
const context = await browser.newContext( { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } );
const page = await context.newPage();
const errors = [];
page.on( 'pageerror', ( error ) => errors.push( String( error ) ) );
page.on( 'console', ( message ) => message.type() === 'error' && errors.push( message.text() ) );
await page.goto( URL );
await page.waitForFunction( () => window.__game );
await page.click( '#play' );
const frame = () => page.evaluate( () => new Promise( ( done ) => requestAnimationFrame( () => requestAnimationFrame( done ) ) ) );
const size = async ( width, height ) => {
	await page.setViewportSize( { width, height } );
	await frame();
};

/** Where the strip and its parts are, and where the gardener is, in CSS pixels. */
const boxes = () =>
	page.evaluate( ( gardener ) => {
		const rect = ( element ) => {
			const box = element.getBoundingClientRect();
			return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, height: box.height };
		};
		// How many lines an element's words are set on.
		const lines = ( element ) => {
			const range = document.createRange();
			range.selectNodeContents( element );
			return new Set( [ ...range.getClientRects() ].map( ( box ) => Math.round( box.top ) ) ).size;
		};
		const state = window.__game.state;
		const banner = document.getElementById( 'banner' );
		const canvas = document.getElementById( 'game' ).getBoundingClientRect();
		const rock = state.bodies[ state.home ];
		const down = ( y ) => canvas.top + ( state.view.y + y ) / state.view.perCss;
		const hint = document.getElementById( 'hint' );
		return {
			shown: ! banner.hidden,
			at: banner.dataset.at,
			strip: rect( banner ),
			parts: [ ...banner.querySelectorAll( '#banner-title, #banner-stars, #banner-line, button' ) ]
				.filter( ( part ) => part.getClientRects().length )
				.map( ( part ) => ( { id: part.id, text: part.textContent.trim(), ...rect( part ), lines: lines( part ) } ) ),
			gardener: { top: down( rock.y - rock.r - gardener ), bottom: down( rock.y + rock.r ) },
			hint: hint.hidden ? null : { text: hint.textContent, ...rect( hint ) },
			screen: { width: innerWidth, height: innerHeight },
			stuck: state.stuck,
			title: state.bannerTitle,
		};
	}, GARDENER );

/** Fails for each part of the strip that is not wholly inside it, and for a strip off the screen. */
function fits( seen, what ) {
	const { strip, screen } = seen;
	if ( strip.left < 0 || strip.right > screen.width || strip.top < 0 || strip.bottom > screen.height ) {
		fail( `${ what }: the strip runs off the screen (${ Math.round( strip.left ) } to ${ Math.round( strip.right ) } of ${ screen.width })` );
	}
	for ( const part of seen.parts ) {
		if ( part.left < strip.left - 0.5 || part.right > strip.right + 0.5 || part.top < strip.top - 0.5 || part.bottom > strip.bottom + 0.5 ) {
			fail( `${ what }: "${ part.text || part.id }" (${ Math.round( part.left ) } to ${ Math.round( part.right ) }) lies outside the strip (${ Math.round( strip.left ) } to ${ Math.round( strip.right ) })` );
		}
	}
	for ( const part of seen.parts.filter( ( one ) => one.id === 'banner-go' || one.id === 'banner-again' ) ) {
		if ( part.lines > 1 ) {
			fail( `${ what }: the words of "${ part.text }" wrap` );
		}
	}
}

const covered = ( seen, reach = 0 ) => seen.strip.top - reach < seen.gardener.bottom && seen.strip.bottom + reach > seen.gardener.top;

/** Plays the level on show to its end: seeds thrown away first, then the steady route. */
async function play( garden, index, wasted, clear ) {
	await page.evaluate(
		( [ g, i, lost, win ] ) => {
			const game = window.__game;
			game.setLevel( g, i );
			const { route } = game.solve();
			const home = game.state.bodies[ game.state.home ];
			// Thrown at the nearest edge of the garden, hard: it lands on nothing.
			const away = home.y > 135 ? 180 : 540;
			const waste = () => {
				game.shoot( away, 50 );
				game.skip( 10 );
			};
			for ( let seed = 0; seed < lost; seed++ ) {
				waste();
			}
			for ( const shot of win ? route : [] ) {
				game.shoot( shot.angle, shot.power );
				game.skip( 10 );
			}
			for ( let seed = 0; ! win && seed < 12 && game.state.mode === 'playing'; seed++ ) {
				waste();
			}
		},
		[ garden, index, wasted, clear ]
	);
	await frame();
}

/* 1 and 2. The strip that ends a level. */
let measured = 0;
for ( const [ garden, index, wasted, clear, what ] of [
	[ 0, 0, 1, true, 'a level cleared with a seed lost' ],
	[ 0, 7, 1, true, 'the last level of a garden cleared with a seed lost' ],
	[ 0, 0, 0, true, 'a level cleared in full bloom' ],
	[ 0, 0, 0, false, 'a level out of seeds' ],
] ) {
	await size( 390, 844 );
	await play( garden, index, wasted, clear );
	const mode = await page.evaluate( () => window.__game.state.mode );
	if ( mode !== ( clear ? 'clear' : 'failed' ) ) {
		fail( `${ what }: could not be set up, the game is ${ mode }` );
		continue;
	}
	for ( const width of WIDTHS ) {
		for ( const height of width <= 375 ? [ 568, 667, 844 ] : [ 844 ] ) {
			await size( width, height );
			const seen = await boxes();
			measured++;
			fits( seen, `${ what }, ${ width } by ${ height }` );
			if ( ! clear && covered( seen ) ) {
				fail( `${ what }, ${ width } by ${ height }: the strip covers the gardener` );
			}
		}
	}
}
// Out of seeds on the smallest screen, on the highest rock of a level and on the lowest.
for ( const lowest of [ true, false ] ) {
	await size( 320, 568 );
	await play( 1, 0, 0, false );
	await page.evaluate( ( low ) => {
		const game = window.__game;
		const rocks = game.state.bodies.map( ( body, at ) => ( { ...body, at } ) ).filter( ( body ) => body.kind === 'rock' && ! body.moon );
		rocks.sort( ( one, other ) => ( low ? other.y - one.y : one.y - other.y ) );
		game.setLevel( 1, 0 );
		game.stand( rocks[ 0 ].at, ( 1 << game.state.home ) | ( 1 << rocks[ 0 ].at ), 0 );
		for ( let seed = 0; seed < 12 && game.state.mode === 'playing'; seed++ ) {
			game.shoot( rocks[ 0 ].y > 135 ? 180 : 540, 50 );
			game.skip( 10 );
		}
	}, lowest );
	await frame();
	const seen = await boxes();
	measured++;
	fits( seen, `out of seeds on the ${ lowest ? 'lowest' : 'highest' } rock, 320 by 568` );
	if ( seen.title !== 'Out of seeds' || covered( seen ) ) {
		fail( `out of seeds on the ${ lowest ? 'lowest' : 'highest' } rock, 320 by 568: the strip (${ seen.title }, at the ${ seen.at }) covers the gardener` );
	}
}
console.log( `strips: ${ measured } measured, at ${ WIDTHS.length } widths from ${ WIDTHS[ 0 ] } to ${ WIDTHS[ WIDTHS.length - 1 ] }; every part inside its strip, no button's words wrapped, the gardener never covered` );

/* 3. The alley line, in every alley of every level. */
const alleys = await page.evaluate( async () => {
	const { STRANDS } = await import( './levels.js' );
	return Object.entries( STRANDS ).flatMap( ( [ id, keys ] ) => keys.map( ( key ) => ( { id, garden: Number( id[ 0 ] ) - 1, index: Number( id[ 2 ] ) - 1, station: key % 8, home: Math.floor( key / 8 ) % 16, mask: Math.floor( key / 128 ) } ) ) );
} );
let stood = 0;
let tallest = 0;
let least = Infinity;
const ends = { top: 0, bottom: 0 };
for ( const [ width, height ] of SCREENS ) {
	await size( width, height );
	let on = '';
	for ( const alley of alleys ) {
		await page.evaluate(
			( [ place, fresh ] ) => {
				if ( fresh ) {
					window.__game.setLevel( place.garden, place.index );
				}
				window.__game.stand( place.home, place.mask, place.station );
			},
			[ alley, on !== alley.id ]
		);
		on = alley.id;
		const seen = await boxes();
		stood++;
		const where = `level ${ alley.id }, rock ${ alley.home }, ${ width } by ${ height }`;
		if ( ! seen.stuck || ! seen.shown ) {
			fail( `${ where }: in an alley, and no line says so` );
			continue;
		}
		ends[ seen.at ]++;
		tallest = Math.max( tallest, seen.strip.height );
		const reach = ( TAP - seen.strip.height ) / 2;
		least = Math.min( least, seen.strip.height + 2 * Math.max( 0, Math.ceil( reach ) ) );
		if ( covered( seen, Math.max( 0, reach ) ) ) {
			fail( `${ where }: the line (${ Math.round( seen.strip.top ) } to ${ Math.round( seen.strip.bottom ) }) covers the gardener (${ Math.round( seen.gardener.top ) } to ${ Math.round( seen.gardener.bottom ) })` );
		}
		if ( seen.strip.height > LINE ) {
			fail( `${ where }: the line is ${ Math.round( seen.strip.height ) } pixels tall, over ${ LINE }` );
		}
		fits( seen, where );
	}
}
// The band that takes a tap: a tap just above and just below the line starts the level over.
{
	await size( 320, 568 );
	const alley = alleys[ 0 ];
	for ( const side of [ -1, 1 ] ) {
		await page.evaluate( ( place ) => {
			window.__game.setLevel( place.garden, place.index );
			window.__game.stand( place.home, place.mask, place.station );
		}, alley );
		const seen = await boxes();
		const reach = ( TAP - seen.strip.height ) / 2 - 1;
		await page.mouse.click( ( seen.strip.left + seen.strip.right ) / 2 - 60, side < 0 ? seen.strip.top - reach : seen.strip.bottom + reach );
		const after = await page.evaluate( () => window.__game.state );
		if ( after.stuck || after.shots !== 0 || after.stats.blooms !== 0 ) {
			fail( `a tap ${ Math.round( reach ) } pixels ${ side < 0 ? 'above' : 'below' } the line did not start the level over: its tap area is under ${ TAP } pixels tall` );
		}
	}
}
console.log( `alley line: stood in ${ stood } alleys (${ alleys.length } on each of ${ SCREENS.length } screens); the line is at most ${ Math.round( tallest ) } pixels tall, takes a tap over ${ TAP }, sat under the HUD ${ ends.top } times and at the bottom ${ ends.bottom }, and never covered the gardener` );

/* 4. Coaching beside the line. */
for ( const [ width, height ] of SCREENS ) {
	await size( width, height );
	for ( const alley of [ alleys.find( ( one ) => one.id === alleys[ 0 ].id ), alleys[ alleys.length - 1 ] ] ) {
		await page.evaluate( ( place ) => {
			const game = window.__game;
			game.setLevel( place.garden, place.index );
			game.stand( place.home, place.mask, place.station );
			game.coach( 'Drifted off.' );
		}, alley );
		await frame();
		const seen = await boxes();
		if ( ! seen.hint || ! seen.stuck ) {
			fail( `level ${ alley.id }, ${ width } by ${ height }: no coaching came up beside the alley line to measure` );
		} else if ( seen.hint.top < seen.strip.bottom && seen.hint.bottom > seen.strip.top ) {
			fail( `level ${ alley.id }, ${ width } by ${ height }: "${ seen.hint.text }" (${ Math.round( seen.hint.top ) } to ${ Math.round( seen.hint.bottom ) }) is under the alley line (${ Math.round( seen.strip.top ) } to ${ Math.round( seen.strip.bottom ) })` );
		}
	}
}
console.log( 'coaching: read beside the alley line on each screen, at each end' );

/* 5. A change of size. */
{
	const alley = alleys[ 0 ];
	const stand = () =>
		page.evaluate( ( place ) => {
			window.__game.setLevel( place.garden, place.index );
			window.__game.stand( place.home, place.mask, place.station );
		}, alley );
	await size( 320, 568 );
	await stand();
	const fresh = await boxes();
	await size( 390, 844 );
	await stand();
	await size( 844, 390 );
	await size( 320, 568 );
	const turned = await boxes();
	if ( Math.abs( turned.strip.top - fresh.strip.top ) > 1 || turned.at !== fresh.at || covered( turned ) ) {
		fail( `after the screen changed size the alley line is at ${ Math.round( turned.strip.top ) }, and a fresh one is at ${ Math.round( fresh.strip.top ) }` );
	}
	console.log( 'resize: the alley line follows the screen' );
}

if ( errors.length ) {
	fail( `the page logged ${ errors.length } errors: ${ errors.slice( 0, 3 ).join( ' | ' ) }` );
}
await browser.close();
console.log( failures ? `\n${ failures } failures` : '\nAll checks passed.' );
process.exit( failures ? 1 : 0 );
