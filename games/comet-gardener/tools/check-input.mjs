/**
 * Checks the sling: the one gesture the game has.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/comet-gardener/tools/check-input.mjs
 *
 * It feeds made-up fingers to input.js and fails if any of these does not hold.
 *
 *   1. A tap throws nothing, even one that wobbles a few pixels.
 *   2. Only the drag matters, not where it began: the same drag from two
 *      places gives the same aim.
 *   3. The seed flies the opposite way to the drag, and harder the longer it
 *      is, up to full power and no further.
 *   4. Dragging back to where the finger went down and letting go cancels.
 *   5. A second finger neither takes over nor throws.
 *   6. After reset(), as when the game pauses, the finger still down throws
 *      nothing when it moves or lifts.
 *   7. Every aim is a whole angle step and a whole power step, in range.
 *   8. The keyboard turns and strengthens the aim within the same limits.
 *   9. The aim is steady: at any pull, long or short, a twitch of one pixel
 *      turns it by no more than STEADY degrees, and once the thumb stops
 *      twitching and pulls on, the aim comes back to exactly opposite the drag.
 *  10. Full power is there wherever the drag begins. On every screen in
 *      SCREENS, from every place a finger can go down (a grid, right out to
 *      EDGE_START pixels from each side and corner), dragged each of 32 ways
 *      as far as the screen lets a finger go, the aim reaches full power; it
 *      never passes it; power still grows with the drag; a tap there still
 *      throws nothing; and away from the edges the screen changes nothing.
 *
 * To see that the check can fail:
 *
 *   --break=tap      no dead zone, so any touch is a throw
 *   --break=twitch   the aim follows the finger exactly, however short the pull
 *   --break=edge     the sling is not told where the screen ends
 *
 * Each must end with failures and exit code 1.
 */

import { ANGLES, POWERS, seeded } from '../rules.js';
import { createSling, SLING } from '../input.js';

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
// The most a one-pixel twitch may turn the aim, in degrees.
const STEADY = 2;
// Screens a drag must reach full power on, in CSS pixels, and how near a side a finger may go down.
const SCREENS = [ [ 320, 568 ], [ 360, 640 ], [ 390, 844 ], [ 844, 390 ] ];
const EDGE_START = 18;
// A finger's middle cannot be nearer the side of the screen than this.
const FINGER = 6;

if ( args.break === 'tap' ) {
	SLING.dead = 0;
} else if ( args.break === 'twitch' ) {
	SLING.lever = 0;
} else if ( args.break === 'edge' ) {
	// Handled where the fingers are made up: they go down with no screen given.
} else if ( args.break ) {
	console.error( `Unknown --break=${ args.break }` );
	process.exit( 2 );
}

let failures = 0;
const expect = ( truth, message ) => {
	if ( ! truth ) {
		failures++;
		console.error( `FAIL ${ message }` );
	}
};
const same = ( one, other ) => JSON.stringify( one ) === JSON.stringify( other );

/** One whole drag: down, through the points, up. */
function drag( sling, from, ...points ) {
	sling.down( 1, from[ 0 ], from[ 1 ] );
	for ( const point of points ) {
		sling.move( 1, point[ 0 ], point[ 1 ] );
	}
	return sling.up( 1 );
}

// 1. Taps.
expect( drag( createSling(), [ 100, 400 ] ) === null, 'a tap threw a seed' );
expect( drag( createSling(), [ 100, 400 ], [ 102, 401 ], [ 101, 403 ] ) === null, 'a tap that wobbled 3 pixels threw a seed' );

// 2. Relative.
expect( same( drag( createSling(), [ 50, 100 ], [ 20, 160 ] ), drag( createSling(), [ 300, 700 ], [ 270, 760 ] ) ), 'the same drag from two places gave two aims' );

// 3. Opposite, and harder with length.
const up = drag( createSling(), [ 200, 300 ], [ 200, 380 ] );
expect( up && up.angle === ( ANGLES * 3 ) / 4, `dragging straight down aims at ${ up?.angle / 2 } degrees, not 270 (up)` );
const right = drag( createSling(), [ 200, 300 ], [ 120, 300 ] );
expect( right && right.angle === 0, `dragging left aims at ${ right?.angle / 2 } degrees, not 0 (right)` );
let last = -1;
let grows = true;
for ( let length = SLING.dead + 2; length <= SLING.full; length += 6 ) {
	const shot = drag( createSling(), [ 200, 300 ], [ 200, 300 + length ] );
	grows &&= Boolean( shot ) && shot.power >= last;
	last = shot ? shot.power : last;
}
expect( grows, 'a longer drag did not always throw at least as hard' );
expect( drag( createSling(), [ 200, 300 ], [ 200, 300 + SLING.full ] )?.power === POWERS, 'a full drag is not full power' );
expect( drag( createSling(), [ 200, 300 ], [ 200, 300 + SLING.full * 3 ] )?.power === POWERS, 'a drag past full went over full power' );
const narrow = createSling();
narrow.full = 70;
expect( drag( narrow, [ 200, 300 ], [ 200, 370 ] )?.power === POWERS, 'on a narrow screen a full drag is not full power' );

// 4. Cancel.
expect( drag( createSling(), [ 200, 300 ], [ 200, 400 ], [ 201, 303 ] ) === null, 'dragging back to the start and letting go still threw' );

// 5. A second finger.
{
	const sling = createSling();
	sling.down( 1, 200, 300 );
	sling.move( 1, 200, 380 );
	const before = { ...sling.aim };
	sling.down( 2, 50, 50 );
	sling.move( 2, 50, 250 );
	expect( same( before, sling.aim ), 'a second finger changed the aim' );
	expect( sling.up( 2 ) === null, 'lifting the second finger threw' );
	expect( same( sling.up( 1 ), before ), 'the first finger lost its aim to the second' );
}

// 6. Pause with a finger down.
{
	const sling = createSling();
	sling.down( 1, 200, 300 );
	sling.move( 1, 200, 380 );
	sling.reset();
	sling.move( 1, 200, 420 );
	expect( sling.aim === null, 'a finger held through a pause went on aiming' );
	expect( sling.up( 1 ) === null, 'a finger held through a pause threw when it lifted' );
	expect( drag( sling, [ 200, 300 ], [ 200, 380 ] ) !== null, 'after a pause the next drag did not work' );
}

// 7 and 8. Whole steps, in range, whatever the fingers and keys do.
{
	const random = seeded( 3 );
	const sling = createSling();
	let whole = true;
	for ( let turn = 0; turn < 4000; turn++ ) {
		const roll = random();
		if ( roll < 0.3 ) {
			sling.down( 1, random() * 400, random() * 800 );
		} else if ( roll < 0.8 ) {
			sling.move( 1, random() * 400, random() * 800 );
		} else if ( roll < 0.9 ) {
			sling.nudge( Math.round( ( random() - 0.5 ) * 40 ), Math.round( ( random() - 0.5 ) * 20 ) );
		} else {
			sling.up( 1 );
		}
		const { aim } = sling;
		if ( aim && ! ( Number.isInteger( aim.angle ) && aim.angle >= 0 && aim.angle < ANGLES && Number.isInteger( aim.power ) && aim.power >= 0 && aim.power <= POWERS ) ) {
			whole = false;
		}
	}
	expect( whole, 'an aim was not a whole step in range' );
	const keys = createSling();
	for ( let press = 0; press < 400; press++ ) {
		keys.nudge( 2, 2 );
	}
	expect( keys.aim.power === POWERS && keys.aim.angle < ANGLES, 'the keyboard pushed the aim out of range' );
}

// 9. Steady at any pull.
{
	let worst = 0;
	for ( let pull = SLING.dead + 1; pull <= SLING.full; pull += 3 ) {
		for ( const [ sx, sy ] of [ [ 1, 0 ], [ -1, 0 ], [ 0, 1 ], [ 0.7, 0.7 ] ] ) {
			const sling = createSling();
			sling.down( 1, 200, 300 );
			// Straight back in small steps, so the aim has settled before the twitch.
			for ( let at = 2; at <= pull; at += 2 ) {
				sling.move( 1, 200, 300 + at );
			}
			sling.move( 1, 200, 300 + pull );
			const before = sling.turn;
			sling.move( 1, 200 + sx, 300 + pull + sy );
			worst = Math.max( worst, Math.abs( sling.turn - before ) / 2 );
		}
	}
	expect( worst <= STEADY, `a one-pixel twitch turned the aim ${ worst.toFixed( 2 ) } degrees, more than ${ STEADY }` );
	// A sideways sweep at a short pull, then a long pull on the same line: the aim catches up.
	const sling = createSling();
	sling.down( 1, 200, 300 );
	sling.move( 1, 200, 320 );
	sling.move( 1, 214, 314 );
	for ( let step = 1; step <= 12; step++ ) {
		sling.move( 1, 200 + 14 * ( 1 + step / 3 ), 300 + 14 * ( 1 + step / 3 ) );
	}
	const true45 = ( Math.atan2( -1, -1 ) / ( 2 * Math.PI ) ) * ANGLES + ANGLES;
	expect( Math.abs( sling.aim.angle - true45 ) <= 1, `after pulling on, the aim is ${ sling.aim.angle / 2 } degrees, not the ${ true45 / 2 } opposite the drag` );
	console.log( `steady: a one-pixel twitch turns the aim at most ${ worst.toFixed( 2 ) } degrees` );
}

// 10. Full power wherever the drag begins.
{
	let drags = 0;
	let short = 0;
	let least = Infinity;
	let worst = '';
	for ( const [ width, height ] of SCREENS ) {
		const screen = args.break === 'edge' ? null : { width, height };
		const columns = [ EDGE_START, 40, 80, width / 2, width - 80, width - 40, width - EDGE_START ];
		const rows = [ EDGE_START, 40, 80, height / 2, height - 80, height - 40, height - EDGE_START ];
		for ( const startX of columns ) {
			for ( const startY of rows ) {
				// A tap, with a wobble, throws nothing here either.
				const tap = createSling();
				tap.down( 1, startX, startY, screen );
				tap.move( 1, startX + 2, startY - 2 );
				expect( tap.up( 1 ) === null, `a tap at ${ startX }, ${ startY } on a ${ width } by ${ height } screen threw a seed` );
				for ( let way = 0; way < 32; way++ ) {
					const ux = Math.cos( ( way / 32 ) * Math.PI * 2 );
					const uy = Math.sin( ( way / 32 ) * Math.PI * 2 );
					// As far as a finger can go this way: to the side of the screen, or far enough for any sling.
					const room = Math.min( ux > 0 ? ( width - FINGER - startX ) / ux : ux < 0 ? ( startX - FINGER ) / -ux : Infinity, uy > 0 ? ( height - FINGER - startY ) / uy : uy < 0 ? ( startY - FINGER ) / -uy : Infinity, SLING.full );
					const sling = createSling();
					sling.down( 1, startX, startY, screen );
					let last = -1;
					let grows = true;
					for ( let along = 1; along < room; along += 3 ) {
						sling.move( 1, startX + ux * along, startY + uy * along );
						const power = sling.aim ? sling.aim.power : -1;
						grows &&= power >= last && power <= POWERS;
						last = power;
					}
					sling.move( 1, startX + ux * room, startY + uy * room );
					const shot = sling.up( 1 );
					drags++;
					expect( grows, `a drag from ${ startX }, ${ startY } on a ${ width } by ${ height } screen did not throw harder the longer it was` );
					if ( ! shot || shot.power !== POWERS ) {
						short++;
						if ( ( shot ? shot.power : 0 ) < least ) {
							least = shot ? shot.power : 0;
							worst = `from ${ startX }, ${ startY } on a ${ width } by ${ height } screen, dragged ${ room.toFixed( 0 ) } pixels to the edge, the power was ${ least } of ${ POWERS }`;
						}
					}
				}
			}
		}
		// Away from the edges, a screen changes nothing: the same drag, the same aim.
		const free = drag( createSling(), [ width / 2, height / 2 ], [ width / 2 - 20, height / 2 + 45 ] );
		const held = createSling();
		held.down( 1, width / 2, height / 2, { width, height } );
		held.move( 1, width / 2 - 20, height / 2 + 45 );
		expect( same( free, held.up( 1 ) ), `in the middle of a ${ width } by ${ height } screen the same drag gave another aim` );
	}
	expect( short === 0, `${ short } of ${ drags } drags to the edge of the screen fell short of full power; the worst: ${ worst }` );
	console.log( `edges: ${ drags } drags, begun as near as ${ EDGE_START } pixels to a side; ${ drags - short } reached full power by the edge of the screen` );
}

console.log( failures ? `\n${ failures } failures` : 'All checks passed.' );
if ( args.break ) {
	console.log( failures ? `--break=${ args.break } was caught, as it should be.` : `--break=${ args.break } was NOT caught: the check is too weak.` );
}
process.exit( failures ? 1 : 0 );
