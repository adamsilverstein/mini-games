/**
 * Checks that every generated lap can be cleared.
 *
 * Run from the repository root, Node 20.10 or later:
 *
 *   node --experimental-default-type=module games/tiny-planet-runner/tools/check-course.mjs
 *
 * It does three things:
 *   1. measures the jump from the rules and derives the smallest safe gap,
 *   2. checks thousands of generated laps against the spacing rules,
 *   3. plays those laps with a bot whose timing is off by up to 60 ms.
 */

import { RULES, KINDS, lapSeconds, radiusFor, speedFor } from '../rules.js';
import { buildCourse, isFair, SPACING } from '../course.js';
import { createRun, jumpToLap, advance, press, release, seeded } from '../sim.js';
import { createBot } from '../bot.js';

const STEP = 1 / 60;
const LAPS = 30;
const SEEDS = 400;
const JITTER = 0.06;

/** Flies one jump and reports its shape. */
function measureJump( held ) {
	const run = createRun();
	run.obstacles = [];
	press( run, 'jump' );
	let time = 0;
	let apex = 0;
	let above = null;
	let below = null;
	while ( ! run.grounded ) {
		if ( time >= held ) {
			release( run, 'jump' );
		}
		advance( run, STEP );
		time += STEP;
		apex = Math.max( apex, run.height );
		if ( above === null && run.height >= KINDS.low.top ) {
			above = time;
		}
		if ( above !== null && below === null && run.height < KINDS.low.top ) {
			below = time;
		}
	}
	return { air: time, apex, above, below: below ?? time };
}

const tap = measureJump( 0 );
const full = measureJump( 1 );
const lowHalf = ( KINDS.low.half + RULES.halfWidth ) / RULES.baseSpeed;
const highHalf = ( KINDS.high.half + RULES.halfWidth ) / RULES.baseSpeed;
// The latest jump that is still above a low obstacle when it arrives.
const latestJump = lowHalf + tap.above;
const worstLanding = full.air - latestJump;
const needed = worstLanding + highHalf;

console.log( `tap jump:  apex ${ tap.apex.toFixed( 1 ) }, ${ tap.air.toFixed( 2 ) } s in the air` );
console.log( `held jump: apex ${ full.apex.toFixed( 1 ) }, ${ full.air.toFixed( 2 ) } s in the air` );
console.log( `a low obstacle is under the traveller for ${ ( lowHalf * 2 ).toFixed( 2 ) } s; a tap clears its height for ${ ( tap.below - tap.above ).toFixed( 2 ) } s` );
console.log( `worst case between two obstacles: ${ needed.toFixed( 2 ) } s; the floor is ${ SPACING.minGap } s` );

let failures = 0;
const fail = ( message ) => {
	failures++;
	if ( failures <= 10 ) {
		console.error( `FAIL ${ message }` );
	}
};

if ( needed >= SPACING.minGap ) {
	fail( 'the floor is shorter than the worst case' );
}
if ( full.apex >= KINDS.high.top ) {
	// Above the top for a moment is fine; long enough to clear it is not.
	const run = createRun();
	run.obstacles = [];
	press( run, 'jump' );
	let over = 0;
	while ( ! run.grounded ) {
		advance( run, STEP );
		over += run.height >= KINDS.high.top ? STEP : 0;
	}
	if ( over >= highHalf * 2 ) {
		fail( 'a held jump can clear a high obstacle' );
	}
}

let laps = 0;
let obstacles = 0;
let closest = Infinity;
const perLap = [];
for ( let lap = 1; lap <= LAPS; lap++ ) {
	let count = 0;
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		// 1. The spacing rules, on the generator alone.
		const course = buildCourse( lap, seeded( seed * 7919 + lap ) );
		if ( ! isFair( course, lap ) ) {
			fail( `lap ${ lap } seed ${ seed } breaks the spacing rules` );
		}
		course.forEach( ( obstacle, index ) => {
			if ( index ) {
				closest = Math.min( closest, obstacle.at - course[ index - 1 ].at );
			}
		} );
		count += course.length;

		// 2. The same lap, played by a bot with unsteady timing.
		const run = createRun( { seed: seed * 31 + lap } );
		jumpToLap( run, lap );
		const drive = createBot( { jitter: JITTER, random: seeded( seed + lap * 101 ) } );
		const limit = lapSeconds( lap ) + 1;
		while ( run.alive && run.lap === lap && run.lapTime < limit ) {
			drive( run );
			advance( run, STEP );
		}
		if ( ! run.alive ) {
			const hit = run.events.find( ( event ) => event.type === 'hit' );
			fail( `lap ${ lap } seed ${ seed }: the bot hit a ${ hit.obstacle.kind } obstacle at ${ hit.obstacle.at.toFixed( 2 ) } s` );
		}
		laps++;
	}
	obstacles += count;
	perLap.push( `lap ${ String( lap ).padStart( 2 ) }: radius ${ radiusFor( lap ).toFixed( 0 ).padStart( 3 ) }, speed ${ speedFor( lap ).toFixed( 1 ) }, ${ lapSeconds( lap ).toFixed( 1 ).padStart( 4 ) } s, ${ ( count / SEEDS ).toFixed( 1 ).padStart( 4 ) } obstacles` );
}

console.log( perLap.join( '\n' ) );
let total = 0;
const minutes = [ 5, 8, 12, 16, 20 ].map( ( lap ) => {
	total = 0;
	for ( let index = 1; index <= lap; index++ ) {
		total += lapSeconds( index );
	}
	return `${ lap } laps in ${ ( total / 60 ).toFixed( 1 ) } min`;
} );
console.log( minutes.join( ', ' ) );
console.log( `${ laps } laps, ${ obstacles } obstacles, closest pair ${ closest.toFixed( 3 ) } s apart` );
console.log( failures ? `${ failures } failures` : 'All laps can be cleared.' );
process.exit( failures ? 1 : 0 );
