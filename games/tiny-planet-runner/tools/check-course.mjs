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
 *   3. plays those laps with a bot whose timing is off by up to 80 ms.
 *
 * Lap 0 in the output is a returning player's first lap, which skips the lesson.
 */

import { RULES, KINDS, lapSeconds, radiusFor, speedFor } from '../rules.js';
import { buildCourse, isFair, keepsOff, SPACING } from '../course.js';
import { layDecor, blockedAngles } from '../decor.js';
import { createRun, jumpToLap, advance, press, release, seeded } from '../sim.js';
import { createBot } from '../bot.js';

const STEP = 1 / 60;
const LAPS = 30;
const SEEDS = 400;
const JITTER = 0.08;
// The same scenery the game lays, so obstacles are checked against it.
const decor = layDecor( seeded( 11 ) );

/** Makes one jump and reports its shape. Times are from the press, so they include the crouch. */
function measureJump( held ) {
	const run = createRun();
	run.obstacles = [];
	press( run, 'jump' );
	let time = 0;
	let apex = 0;
	let above = null;
	let below = null;
	let lifted = null;
	do {
		if ( time >= held ) {
			release( run, 'jump' );
		}
		advance( run, STEP );
		time += STEP;
		if ( lifted === null && ! run.grounded ) {
			lifted = time;
		}
		apex = Math.max( apex, run.height );
		if ( above === null && run.height >= KINDS.low.top ) {
			above = time;
		}
		if ( above !== null && below === null && run.height < KINDS.low.top ) {
			below = time;
		}
	} while ( lifted === null || ! run.grounded );
	return { total: time, air: time - lifted, apex, above, below: below ?? time };
}

const tap = measureJump( 0 );
const full = measureJump( 1 );
const lowHalf = ( KINDS.low.half + RULES.halfWidth ) / RULES.baseSpeed;
const highHalf = ( KINDS.high.half + RULES.halfWidth ) / RULES.baseSpeed;
// The latest press that is still above a low obstacle when it arrives.
const latestPress = lowHalf + tap.above;
const worstLanding = full.total - latestPress;
// After a low obstacle: a high one needs a duck on landing, a low one needs
// a whole new press.
const beforeHigh = worstLanding + highHalf;
const beforeLow = worstLanding + latestPress;
const needed = Math.max( beforeHigh, beforeLow );

console.log( `crouch before lift-off: ${ RULES.windup.toFixed( 2 ) } s` );
console.log( `tap jump:  apex ${ tap.apex.toFixed( 1 ) }, ${ tap.air.toFixed( 2 ) } s in the air` );
console.log( `held jump: apex ${ full.apex.toFixed( 1 ) }, ${ full.air.toFixed( 2 ) } s in the air` );
console.log( `a low obstacle is under the traveller for ${ ( lowHalf * 2 ).toFixed( 2 ) } s; a tap clears its height for ${ ( tap.below - tap.above ).toFixed( 2 ) } s` );
console.log( `latest press before a low obstacle: ${ latestPress.toFixed( 2 ) } s; latest landing after it: ${ worstLanding.toFixed( 2 ) } s` );
console.log( `worst case, low then high: ${ beforeHigh.toFixed( 2 ) } s; low then low: ${ beforeLow.toFixed( 2 ) } s; the floor is ${ SPACING.minGap } s` );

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
	for ( let time = 0; time < 2; time += STEP ) {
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
for ( let lap = 0; lap <= LAPS; lap++ ) {
	// Lap 0 stands for lap 1 without the lesson.
	const real = Math.max( 1, lap );
	const lesson = lap !== 0;
	const blocked = blockedAngles( decor, real - 1 );
	let count = 0;
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		// 1. The spacing rules, on the generator alone.
		const course = buildCourse( real, seeded( seed * 7919 + lap ), { lesson, blocked } );
		if ( ! isFair( course, real ) ) {
			fail( `lap ${ lap } seed ${ seed } breaks the spacing rules` );
		}
		if ( ! keepsOff( course, real, blocked ) ) {
			fail( `lap ${ lap } seed ${ seed } puts an obstacle on the scenery` );
		}
		course.forEach( ( obstacle, index ) => {
			if ( index ) {
				closest = Math.min( closest, obstacle.at - course[ index - 1 ].at );
			}
		} );
		count += course.length;

		// 2. The same kind of lap, played by a bot with unsteady timing.
		const run = createRun( { seed: seed * 31 + lap, lesson, scenery: ( laps ) => blockedAngles( decor, laps ) } );
		jumpToLap( run, real );
		const drive = createBot( { jitter: JITTER, random: seeded( seed + lap * 101 ) } );
		const limit = lapSeconds( real ) + 1;
		while ( run.alive && run.lap === real && run.lapTime < limit ) {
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
	perLap.push( `lap ${ String( lap ).padStart( 2 ) }: radius ${ radiusFor( real ).toFixed( 0 ).padStart( 3 ) }, speed ${ speedFor( real ).toFixed( 1 ) }, ${ lapSeconds( real ).toFixed( 1 ).padStart( 4 ) } s, ${ ( count / SEEDS ).toFixed( 1 ).padStart( 4 ) } obstacles` );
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
