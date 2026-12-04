/**
 * Checks the puzzle pack and the physics: node games/pocket-puzzle/tools/check.mjs
 *
 * 1. Every puzzle in the pack is legal for its tier, and its stored answer,
 *    replayed through the physics, clears the table within par without a
 *    scratch and with room for a near miss on every shot.
 * 2. The aim line agrees with the table: the first contact it predicts is the
 *    first contact of the real shot, to the last bit.
 * 3. The physics is deterministic: the same shots give the same table, bit
 *    for bit, however the steps are batched into frames, whether or not
 *    events are collected, and with aim previews running in between.
 *
 * Exits with a failure if anything is wrong. For a check across engines,
 * see print-digest.mjs.
 */

import { ANGLES, EVENT_BALL, POWERS, cloneState, createState, isFree, preview, respotCue, settle, step, strike } from '../physics.js';
import { TIERS } from '../generator.js';
import { replay } from '../solver.js';
import { PACK } from '../puzzles.js';
import { packDigest } from './digest.mjs';

const failures = [];
const fail = ( message ) => failures.push( message );
const toBalls = ( puzzle ) => puzzle.balls.map( ( [ x, y ] ) => ( { x: x / 2, y: y / 2 } ) );

/* 1. The pack. */

let puzzles = 0;
let doubles = 0;
for ( const [ tier, list ] of Object.entries( PACK ) ) {
	const rules = TIERS[ tier ];
	const seeds = new Set();
	const layouts = new Set();
	if ( ! rules ) {
		fail( `${ tier }: not a tier` );
		continue;
	}
	for ( const puzzle of list ) {
		const name = `${ tier } ${ puzzle.seed }`;
		puzzles++;
		if ( seeds.has( puzzle.seed ) ) {
			fail( `${ name }: seed used twice` );
		}
		seeds.add( puzzle.seed );
		const layout = JSON.stringify( puzzle.balls );
		if ( layouts.has( layout ) ) {
			fail( `${ name }: layout used twice` );
		}
		layouts.add( layout );

		const count = puzzle.balls.length - 1;
		if ( rules.limits[ count ] !== puzzle.par ) {
			fail( `${ name }: ${ count } balls with par ${ puzzle.par } does not fit the tier` );
		}
		if ( puzzle.solution.length !== puzzle.best ) {
			fail( `${ name }: best is ${ puzzle.best } but the answer has ${ puzzle.solution.length } shots` );
		}
		if ( puzzle.par - puzzle.best < 0 || puzzle.par - puzzle.best > 1 ) {
			fail( `${ name }: par ${ puzzle.par } is not the best (${ puzzle.best }) plus zero or one` );
		}
		for ( const [ angle, power ] of puzzle.solution ) {
			if ( ! Number.isInteger( angle ) || angle < 0 || angle >= ANGLES || ! Number.isInteger( power ) || power < 1 || power > POWERS ) {
				fail( `${ name }: shot ${ angle }, ${ power } is off the aim grid` );
			}
		}

		const balls = toBalls( puzzle );
		const state = createState( balls );
		balls.forEach( ( ball, index ) => {
			if ( ! isFree( state, ball.x, ball.y, index ) ) {
				fail( `${ name }: ball ${ index } starts off the bed, in a pocket or on another ball` );
			}
		} );

		const result = replay( state, puzzle.solution, true );
		if ( result.scratched ) {
			fail( `${ name }: the answer scratches` );
		} else if ( ! result.cleared ) {
			fail( `${ name }: the answer does not clear the table` );
		} else if ( ! result.forgiving ) {
			fail( `${ name }: the answer needs a pixel-perfect shot` );
		}
		if ( result.sunk.some( ( sunk ) => sunk > 1 ) ) {
			doubles++;
		}
	}
}

/* 2. The aim line. */

let previews = 0;
for ( const [ tier, list ] of Object.entries( PACK ) ) {
	for ( const puzzle of list ) {
		const state = createState( toBalls( puzzle ) );
		const work = cloneState( state );
		for ( const [ angle, power ] of puzzle.solution ) {
			const path = preview( state, work, angle, power );
			strike( state, angle, power );
			const events = [];
			let contact = null;
			for ( let guard = 0; guard < 5000; guard++ ) {
				const moving = step( state, events );
				contact ??= events.find( ( event ) => event.type === EVENT_BALL );
				if ( ! moving ) {
					break;
				}
			}
			const end = path.points.length - 2;
			if ( ! contact || path.end !== 'ball' || path.hit !== contact.other || ! Object.is( path.points[ end ], contact.x ) || ! Object.is( path.points[ end + 1 ], contact.y ) ) {
				fail( `${ tier } ${ puzzle.seed }: the aim line for ${ angle }, ${ power } does not match the shot` );
			}
			previews++;
		}
	}
}

/* 3. Determinism. */

const sameBits = ( a, b ) => {
	const left = new BigUint64Array( a.buffer, a.byteOffset, a.length );
	const right = new BigUint64Array( b.buffer, b.byteOffset, b.length );
	return left.every( ( value, index ) => value === right[ index ] );
};
const sameTable = ( a, b ) => sameBits( a.x, b.x ) && sameBits( a.y, b.y ) && a.on.every( ( value, index ) => value === b.on[ index ] );

// A stand-in for the game loop: frames of uneven length, a fixed update, a varying number of steps per update.
function playInFrames( state, frameSeconds, stepsPerUpdate, extras ) {
	const work = extras ? cloneState( state ) : null;
	const events = extras ? [] : undefined;
	let owedTime = 0;
	let owedSteps = 0;
	let frame = 0;
	for ( let guard = 0; guard < 100000; guard++ ) {
		// Wobble the frame time, as a busy phone does.
		owedTime += frameSeconds * ( 1 + 0.4 * ( ( frame++ % 5 ) - 2 ) );
		while ( owedTime >= 1 / 60 ) {
			owedTime -= 1 / 60;
			owedSteps += stepsPerUpdate;
			while ( owedSteps >= 1 ) {
				owedSteps -= 1;
				if ( events ) {
					events.length = 0;
				}
				if ( ! step( state, events ) ) {
					return;
				}
			}
		}
		if ( extras ) {
			// The aim preview runs on a scratch copy and must not disturb the table.
			preview( state, work, ( frame * 37 ) % ANGLES, 1 + ( frame % POWERS ) );
		}
	}
}

const WAYS = [
	[ '30 fps', 1 / 30, 2, false ],
	[ '60 fps', 1 / 60, 2, false ],
	[ '144 fps', 1 / 144, 2, false ],
	[ '11 fps', 1 / 11, 2, false ],
	[ 'slow motion', 1 / 60, 0.6, false ],
	[ 'fast forward', 1 / 60, 7, false ],
	[ '60 fps with events and previews', 1 / 60, 2, true ],
];

let shots = 0;
for ( const [ tier, list ] of Object.entries( PACK ) ) {
	for ( const puzzle of list ) {
		// The stored answer, then a few wild shots, scratches included.
		const plan = [ ...puzzle.solution ];
		for ( let extra = 0; extra < 3; extra++ ) {
			plan.push( [ ( puzzle.seed * 7919 + extra * 977 ) % ANGLES, 1 + ( ( puzzle.seed + extra * 7 ) % POWERS ) ] );
		}
		const reference = createState( toBalls( puzzle ) );
		const tables = WAYS.map( () => cloneState( reference ) );
		for ( const [ angle, power ] of plan ) {
			strike( reference, angle, power );
			settle( reference );
			WAYS.forEach( ( [ label, frameSeconds, stepsPerUpdate, extras ], index ) => {
				strike( tables[ index ], angle, power );
				playInFrames( tables[ index ], frameSeconds, stepsPerUpdate, extras );
				if ( ! sameTable( reference, tables[ index ] ) ) {
					fail( `${ tier } ${ puzzle.seed }: shot ${ angle }, ${ power } ends differently at ${ label }` );
				}
			} );
			// Put a sunk cue ball back, as the game does, so later shots still run.
			for ( const table of [ reference, ...tables ] ) {
				if ( ! table.on[ 0 ] ) {
					respotCue( table, puzzle.balls[ 0 ][ 0 ] / 2, puzzle.balls[ 0 ][ 1 ] / 2 );
				}
			}
			shots++;
		}
	}
}

const { digest } = packDigest();
console.log( `${ puzzles } puzzles checked, ${ doubles } with a multi-ball shot in the answer.` );
console.log( `${ previews } aim lines matched against the real shot.` );
console.log( `${ shots } shots replayed ${ WAYS.length } ways each, compared bit for bit.` );
console.log( `Physics fingerprint: ${ digest }` );
if ( failures.length ) {
	console.error( `\n${ failures.length } problems:` );
	failures.slice( 0, 40 ).forEach( ( message ) => console.error( `  ${ message }` ) );
	process.exit( 1 );
}
console.log( 'All good.' );
