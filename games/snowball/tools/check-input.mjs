/**
 * Checks what a thumb and a keyboard do to the ball (input.js), how the
 * ball answers at each size (sim.js), and where the slope sits on real
 * screens (layout.js).
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/snowball/tools/check-input.mjs
 *
 * Every bar was set for what a thumb needs before anything was measured.
 *
 *   1. The ball is steered to where the thumb is across the screen: the
 *      middle of the screen is the middle of the course, right is right,
 *      and both banks are in reach of a thumb that stays well inside the
 *      screen, without one pixel of thumb ever being more than two units
 *      of course.
 *   2. One thumb steers. A second finger does nothing; if the first lifts,
 *      the second takes over from where it is. After a pause the finger
 *      that was down does nothing until it is set down again.
 *   3. The keys give the same commands: the arrows and A and D, opposite
 *      keys cancel, and a held key takes the ball across the course in
 *      under a second and a half.
 *   4. The ball's weight is felt and never gets out of hand: a small ball
 *      is 90% of the way to where it is steered in 0.12 to 0.45 s and
 *      hardly overshoots; a big one takes 0.55 to 1.3 s and carries on
 *      past by 3% to 20%, then settles; it is slower at every size up; on
 *      ice it is slower still.
 *   5. On every screen the course fits from bank to bank, the ball sits
 *      in the lower part of the screen with room under even the biggest
 *      ball for a thumb, and enough of the slope ahead shows under the HUD
 *      and its line of coaching for every gate to be read in time.
 *
 * To see that the check can fail, break one rule on purpose with
 * --break=NAME. Each must end with the failure named and exit code 1.
 */

import { STEP, COURSE, BALL } from '../rules.js';
import { aimFor, createDrag, dragDown, dragMove, dragUp, dragEnd, readKeys, KEYMAP, DRAG } from '../input.js';
import { stepBall, createBall, createRun, advance, hold, KEYS, SIM } from '../sim.js';
import { planOf } from '../plan.js';
import { createLayout, stageFor, PLACE, AHEAD_LEAST } from '../layout.js';

const MODES = [ 'mirror', 'twitchy', 'numb', 'twohands', 'cling', 'offcentre', 'orphan', 'keyswap', 'crawl', 'rigid', 'sprint', 'stuck', 'slippery', 'high', 'low', 'tight' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const BREAKS = {
	mirror: () => ( DRAG.mirror = true ),
	twitchy: () => ( DRAG.gain = 4 ),
	numb: () => ( DRAG.gain = 0.5 ),
	twohands: () => ( DRAG.twohands = true ),
	cling: () => ( DRAG.cling = true ),
	offcentre: () => ( DRAG.shift = 20 ),
	orphan: () => ( DRAG.orphan = true ),
	keyswap: () => Object.assign( KEYMAP, { ArrowLeft: 1, ArrowRight: -1 } ),
	crawl: () => ( KEYS.speed = 40 ),
	rigid: () => ( SIM.rigid = true ),
	sprint: () => ( SIM.sprint = true ),
	stuck: () => ( SIM.numb = true ),
	slippery: () => ( SIM.slippery = true ),
	high: () => ( PLACE.ball = 0.45 ),
	low: () => ( PLACE.ball = 0.93 ),
	tight: () => ( PLACE.ball = 0.4 ),
};
BREAKS[ sabotage ]?.();

let failures = 0;
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( args.bars ) {
		console.log( `#bar\t${ ok ? 'ok' : 'FAIL' }\t${ label.replace( /\d+(\.\d+)?/g, '#' ) }` );
	}
	failures += ok ? 0 : 1;
};
const fixed = ( value, places = 2 ) => ( Number.isFinite( value ) ? value.toFixed( places ) : String( value ) );

// Phones held upright, in CSS pixels and device pixels to one.
const SCREENS = [ [ 390, 844, 3 ], [ 320, 568, 2 ], [ 360, 640, 3 ], [ 430, 932, 3 ], [ 320, 480, 2 ], [ 375, 667, 2 ], [ 412, 915, 2.625 ] ];
// The tallest the HUD is, in CSS pixels.
const HUD = 58;

console.log( `Snowball input check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

// 1. Where the thumb is.
console.log( '\n1. Steered to the thumb' );
{
	const layout = createLayout( { ...stageFor( 390, 844, 3 ), hud: HUD } );
	const middle = layout.ox + COURSE.width / 2;
	bar( Math.abs( aimFor( layout, middle ) - COURSE.width / 2 ) < 0.01, 'the middle of the screen steers to', fixed( aimFor( layout, middle ), 1 ), `the middle of the course, ${ COURSE.width / 2 }` );
	bar( aimFor( layout, middle + 20 ) > aimFor( layout, middle ), 'a thumb right of the middle steers', aimFor( layout, middle + 20 ) > aimFor( layout, middle ) ? 'right' : 'left', 'right' );
	const gain = ( aimFor( layout, middle + 10 ) - aimFor( layout, middle - 10 ) ) / 20;
	bar( gain >= 1 && gain <= 2, 'units of course for each art pixel of thumb', fixed( gain ), '1 to 2' );
	let worst = 0;
	for ( const [ width, height, ratio ] of SCREENS ) {
		const each = createLayout( { ...stageFor( width, height, ratio ), hud: HUD } );
		const centre = each.ox + COURSE.width / 2;
		// How far from the middle a thumb goes to reach a bank, as a share of half the screen.
		let reach = Infinity;
		for ( let off = 0; off <= each.width; off += 0.5 ) {
			if ( aimFor( each, centre + off ) >= COURSE.width - COURSE.bank - 0.01 && aimFor( each, centre - off ) <= COURSE.bank + 0.01 ) {
				reach = off;
				break;
			}
		}
		worst = Math.max( worst, reach / ( each.width / 2 ) );
	}
	bar( worst <= 0.85, 'how far towards the edge of the screen a thumb goes to reach both banks', `${ Math.round( worst * 100 ) }% of the way`, 'at most 85%' );
}

// 2. One thumb steers.
console.log( '\n2. One thumb' );
{
	const drag = createDrag();
	const first = dragDown( drag, 1, { x: 60, y: 300 } );
	const second = dragDown( drag, 2, { x: 150, y: 300 } );
	const moved = dragMove( drag, 2, { x: 170, y: 300 } );
	bar( first === 60 && second === null && moved === null, 'a second finger, landing and moving', second === null && moved === null ? 'does nothing' : 'steers', 'does nothing' );
	const over = dragUp( drag, 1 );
	const after = dragMove( drag, 2, { x: 120, y: 300 } );
	bar( over === 170 && after === 120, 'when the first lifts, the second', over === 170 && after === 120 ? 'takes over from where it is' : `gives ${ over } then ${ after }`, 'takes over from where it is' );
	dragEnd( drag );
	const stale = dragMove( drag, 2, { x: 90, y: 300 } );
	bar( stale === null, 'a finger that was down through a pause, moving', stale === null ? 'does nothing' : 'steers', 'does nothing until set down again' );
}

// 3. The keys.
console.log( '\n3. Keys' );
{
	const ways = [ readKeys( [ 'ArrowLeft' ] ), readKeys( [ 'ArrowRight' ] ), readKeys( [ 'KeyA' ] ), readKeys( [ 'KeyD' ] ), readKeys( [ 'ArrowLeft', 'ArrowRight' ] ) ];
	bar( ways.join() === '-1,1,-1,1,0', 'Left, Right, A, D, and Left with Right', ways.join( ', ' ), '-1, 1, -1, 1, 0' );
	const run = createRun( { seed: 1, x: COURSE.bank + 10 } );
	run.plan = planOf( [], 4000 );
	hold( run, 1 );
	let time = 0;
	while ( run.ball.x < COURSE.width - COURSE.bank - 16 && time < 5 ) {
		advance( run );
		time += STEP;
	}
	bar( time <= 1.5, 'a held key, from one bank to the other, for a starting ball', `${ fixed( time ) } s`, 'under 1.5 s' );
}

// 4. The ball's weight.
console.log( '\n4. Weight' );
{
	/** A ball steered 60 units across at once: how long to 90%, how far past, and how long to settle. */
	const answer = ( size, ice = false ) => {
		const plan = planOf( ice ? [ { type: 'surface', kind: 'ice', x: 90, s: 1500, rx: 90, ry: 1500 } ] : [], 3000 );
		const ball = createBall( 60, size, 100 );
		let reached = Infinity;
		let most = 0;
		let settled = 0;
		for ( let step = 0; step < 300; step++ ) {
			stepBall( ball, plan, 120, step * STEP, new Map(), [] );
			const done = ( ball.x - 60 ) / 60;
			if ( done >= 0.9 && reached === Infinity ) {
				reached = ( step + 1 ) * STEP;
			}
			most = Math.max( most, done );
			if ( Math.abs( done - 1 ) > 0.03 ) {
				settled = ( step + 1 ) * STEP;
			}
		}
		return { reached, over: most - 1, settled };
	};
	const small = answer( BALL.start );
	const big = answer( 50 );
	bar( small.reached >= 0.12 && small.reached <= 0.45 && small.over <= 0.05, `a ball of size ${ BALL.start } steered 60 across`, `90% in ${ fixed( small.reached ) } s, ${ Math.round( small.over * 100 ) }% past`, '0.12 to 0.45 s, at most 5% past' );
	bar( big.reached >= 0.55 && big.reached <= 1.3 && big.over >= 0.03 && big.over <= 0.2 && big.settled <= 3, 'a ball of size 50 steered 60 across', `90% in ${ fixed( big.reached ) } s, ${ Math.round( big.over * 100 ) }% past, settled in ${ fixed( big.settled ) } s`, '0.55 to 1.3 s, 3% to 20% past, settled within 3 s' );
	const sizes = [ 8, 16, 24, 32, 40, 48, 56 ].map( ( size ) => answer( size ).reached );
	bar( sizes.every( ( time, index ) => ! index || time > sizes[ index - 1 ] ), 'time to 90% at sizes 8 to 56', sizes.map( ( time ) => fixed( time ) ).join( ', ' ), 'longer at every size up' );
	const ice = answer( 24, true );
	const snow = answer( 24 );
	bar( Number.isFinite( ice.reached ) && ice.reached > snow.reached * 1.2, 'a ball of size 24 on ice and on snow', `${ fixed( ice.reached ) } s and ${ fixed( snow.reached ) } s`, 'at least 20% slower on ice, and getting there' );
}

// 5. Where the slope sits.
console.log( '\n5. Every screen' );
{
	let wrong = '';
	let least = Infinity;
	for ( const [ width, height, ratio ] of SCREENS ) {
		const stage = stageFor( width, height, ratio );
		const layout = createLayout( { ...stage, hud: HUD } );
		least = Math.min( least, layout.ahead );
		if ( layout.ox < 0 ) {
			wrong ||= `${ width } by ${ height }: the course is wider than the screen`;
		}
		if ( layout.ballY < layout.height * 0.6 ) {
			wrong ||= `${ width } by ${ height }: the ball sits ${ Math.round( ( layout.ballY / layout.height ) * 100 ) }% down, above the lower part`;
		}
		// Under the biggest ball, room for a thumb: 30 CSS pixels. Its front is at ballY, so it reaches its whole width below.
		if ( layout.height - ( layout.ballY + BALL.most ) < 30 / layout.pixel ) {
			wrong ||= `${ width } by ${ height }: ${ Math.round( ( layout.height - layout.ballY - BALL.most ) * layout.pixel ) } px under the biggest ball`;
		}
	}
	bar( ! wrong, 'the course across, the ball low and room under it', wrong || `all ${ SCREENS.length } screens`, 'every screen' );
	bar( least >= AHEAD_LEAST, 'the least slope ahead of the ball, under the HUD and the coaching', `${ least } units`, `at least ${ AHEAD_LEAST }` );
}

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
