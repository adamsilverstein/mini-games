/**
 * Checks the thumb: node games/tide-pool/tools/check-input.mjs
 *
 * Two gestures share one finger, and neither may wait on the other:
 *
 *   1. Every press is reported as a hold at the moment it lands, and put
 *      through the real simulation the crab is tucked on that same step.
 *   2. A press that lifts within TAP_TIME without sliding is a tap: a dash
 *      to where it landed, reported at the lift. A longer or sliding press
 *      never dashes.
 *   3. A cancelled press, a press let go by a pause, and the press that ends
 *      a pause never dash.
 *   4. The hold lasts while any finger is down; only a press made alone can
 *      be a tap; lifting a finger that was never followed does nothing.
 *   5. Quick taps chain: each one still moves the crab on.
 *
 * It drives input.js with made-up presses of every length and slide, and
 * fails if any breaks a rule.
 */

import { STEP } from '../rules.js';
import { createRun, advance, setHold, dash, fillMeter } from '../sim.js';
import { createThumb, TAP_TIME, TAP_SLIDE } from '../input.js';

const failures = [];
const fail = ( message ) => failures.push( message );
const kinds = ( actions ) => actions.map( ( action ) => ( action.type === 'hold' ? `hold:${ action.on }` : 'dash' ) ).join( ',' );

let presses = 0;
for ( let length = 0.01; length <= 0.6; length += 0.01 ) {
	for ( const slide of [ 0, 4, TAP_SLIDE - 1, TAP_SLIDE + 1, 40 ] ) {
		const thumb = createThumb();
		const down = thumb.down( 1, 50, 60, 10, { x: 100, y: 120 } );
		presses++;
		if ( kinds( down ) !== 'hold:true' ) {
			fail( `a press of ${ length.toFixed( 2 ) } s was not a hold at once: ${ kinds( down ) }` );
		}
		thumb.move( 1, { x: 100 + slide, y: 120 } );
		const up = thumb.up( 1, 10 + length );
		const tap = length <= TAP_TIME && slide <= TAP_SLIDE;
		const want = tap ? 'hold:false,dash' : 'hold:false';
		if ( kinds( up ) !== want ) {
			fail( `a press of ${ length.toFixed( 2 ) } s sliding ${ slide } px gave ${ kinds( up ) }, not ${ want }` );
		}
		if ( tap && ( up[ 1 ].x !== 50 || up[ 1 ].y !== 60 ) ) {
			fail( 'a tap dashed somewhere other than where it landed' );
		}
	}
}

{
	const thumb = createThumb();
	thumb.down( 1, 50, 60, 0 );
	if ( kinds( thumb.cancel( 1 ) ) !== 'hold:false' ) {
		fail( 'a cancelled press did more than let go' );
	}
	thumb.down( 2, 50, 60, 0 );
	if ( kinds( thumb.reset() ) !== 'hold:false' || thumb.isDown() ) {
		fail( 'a pause did not let go of the press' );
	}
	if ( kinds( thumb.up( 2, 0.05 ) ) !== '' ) {
		fail( 'lifting a finger after a pause did something' );
	}
	thumb.down( 3, 50, 60, 0, { x: 0, y: 0 }, true );
	if ( kinds( thumb.up( 3, 0.05 ) ) !== 'hold:false' ) {
		fail( 'the press that ends a pause dashed' );
	}
	thumb.down( 4, 50, 60, 0 );
	if ( kinds( thumb.down( 5, 90, 90, 0.01 ) ) !== '' || kinds( thumb.up( 5, 0.02 ) ) !== '' ) {
		fail( 'a second finger did something while the first was down' );
	}
	if ( kinds( thumb.up( 4, 0.05 ) ) !== 'hold:false' ) {
		fail( 'a press that shared the screen with another finger was taken for a tap' );
	}
	// Two quick taps that overlap: both count, in order.
	thumb.down( 8, 10, 10, 0 );
	thumb.down( 9, 20, 20, 0.07 );
	const one = thumb.up( 8, 0.1 );
	const two = thumb.up( 9, 0.17 );
	if ( kinds( one ) !== 'hold:false,dash,hold:true' || one[ 1 ].x !== 10 || kinds( two ) !== 'hold:false,dash' || two[ 1 ].x !== 20 ) {
		fail( `two overlapping taps gave ${ kinds( one ) } then ${ kinds( two ) }` );
	}
	// One finger holds, a second lands, the first lifts: still held.
	thumb.down( 6, 50, 60, 0 );
	thumb.down( 7, 90, 90, 0.5 );
	if ( kinds( thumb.up( 6, 0.6 ) ) !== '' || ! thumb.isDown() ) {
		fail( 'lifting the first of two fingers let go of the hold' );
	}
	if ( kinds( thumb.up( 7, 0.65 ) ) !== 'hold:false' ) {
		fail( 'lifting the last finger did not let go, or dashed' );
	}
}

/* Through the real simulation: tucked on the step of the press, in every state a press can find the crab in. */
const act = ( run, actions ) => actions.forEach( ( action ) => ( action.type === 'hold' ? setHold( run, action.on ) : dash( run, action.x, action.y ) ) );
let tucks = 0;
for ( let seed = 1; seed <= 40; seed++ ) {
	const run = createRun( { seed } );
	const thumb = createThumb();
	// Let it get going, hop once, and press at a different moment each time.
	dash( run, run.crab.x + 30, run.crab.y - 30 );
	for ( let step = 0; step < seed; step++ ) {
		advance( run, STEP );
	}
	const state = run.crab.state;
	act( run, thumb.down( 1, 20, 20, run.time ) );
	advance( run, STEP );
	tucks++;
	if ( ! run.crab.tucked ) {
		fail( `seed ${ seed }: a press while the crab was in "${ state }" did not tuck it on that step` );
	}
	act( run, thumb.up( 1, run.time + 1 ) );
	advance( run, STEP );
	if ( run.crab.tucked ) {
		fail( `seed ${ seed }: lifting the finger left the crab tucked` );
	}
}

/* Quick taps chain, and a tap never leaves the crab tucked or stuck. */
{
	const run = createRun( { seed: 3 } );
	const thumb = createThumb();
	const from = { x: run.crab.x, y: run.crab.y };
	let moved = 0;
	for ( let tap = 0; tap < 6; tap++ ) {
		const before = { x: run.crab.x, y: run.crab.y };
		act( run, thumb.down( 1, run.crab.x - 60, run.crab.y - 90, run.time ) );
		for ( let step = 0; step < 4; step++ ) {
			advance( run, STEP );
		}
		act( run, thumb.up( 1, run.time ) );
		for ( let step = 0; step < 14; step++ ) {
			advance( run, STEP );
		}
		moved += Math.hypot( run.crab.x - before.x, run.crab.y - before.y ) > 3 ? 1 : 0;
	}
	for ( let step = 0; step < 60; step++ ) {
		advance( run, STEP );
	}
	if ( moved < 5 || run.crab.tucked ) {
		fail( `six quick taps moved the crab only ${ moved } times` );
	}
	if ( Math.hypot( run.crab.x - from.x, run.crab.y - from.y ) < 60 ) {
		fail( 'six quick taps did not carry the crab across the pool' );
	}
	// Outgrown: a press cannot tuck, and a tap still hops.
	fillMeter( run );
	run.events.length = 0;
	const at = { x: run.crab.x, y: run.crab.y };
	act( run, thumb.down( 1, at.x + 40, at.y, run.time ) );
	advance( run, STEP );
	if ( run.crab.tucked ) {
		fail( 'an outgrown crab tucked' );
	}
	act( run, thumb.up( 1, run.time ) );
	// The tap lands in the beat when the crab bulges out, and is taken after it.
	for ( let step = 0; step < 50; step++ ) {
		advance( run, STEP );
	}
	if ( Math.hypot( run.crab.x - at.x, run.crab.y - at.y ) < 5 ) {
		fail( 'an outgrown crab did not hop on a tap' );
	}
	if ( run.events.some( ( event ) => event.type === 'strain' ) ) {
		fail( 'a tap while outgrown was shown as a failed tuck' );
	}
}

failures.slice( 0, 10 ).forEach( ( message ) => console.error( `FAIL ${ message }` ) );
console.log( `${ presses } presses of every length and slide; ${ tucks } presses through the simulation; a tap is ${ TAP_TIME } s or less and slides ${ TAP_SLIDE } px or less` );
console.log( failures.length ? `${ failures.length } failures` : 'The thumb does what it should.' );
process.exit( failures.length ? 1 : 0 );
