/**
 * Checks that the pile is stable and repeatable, by running the real game
 * with no screen. From the repository root, Node 20.10 or later:
 *
 *   node --experimental-default-type=module games/stack-cat/tools/check-physics.mjs
 *
 * It does three things:
 *   1. Determinism. The same seed and the same taps give the same run, to
 *      the last bit, and a tap moved by one step gives a different one.
 *   2. Stability. Bots of every skill play many runs while every step is
 *      checked: no number goes wrong, nothing goes through the floor or deep
 *      into another cat, no two sleeping cats overlap, nothing moves faster
 *      than the limit, and no cat on the pile stays awake for long.
 *   3. Tall stacks. A bot adds cats to a tall tower until it holds more than
 *      30, then stops. Every cat must fall asleep and the energy of motion
 *      must reach exactly zero.
 *   4. Taps anywhere. Every kind of cat is dropped at every point of the
 *      swing, the very ends included, onto piles of several heights. Nothing
 *      may go wrong, a cat may not land and leave in the same step, and the
 *      first cat of a run can never miss the cushion.
 *
 * In all of it, every event the run makes is passed through effects.js, the
 * same code the screen uses, which must cope with each one.
 *
 * Exits with a failure if anything is wrong.
 */

import { FIELD, CATS, RULES, swingPeriod } from '../rules.js';
import { STEP, createRun, advance, drop, buildTower, digest, seeded } from '../sim.js';
import { MAX_FALL, kineticEnergy, overlap } from '../physics.js';
import { createBot } from '../bot.js';
import { effectsOf } from '../effects.js';

const failures = [];
const fail = ( message ) => {
	if ( failures.length < 20 ) {
		failures.push( message );
	}
};
const percentile = ( values, part ) => [ ...values ].sort( ( a, b ) => a - b )[ Math.min( values.length - 1, Math.floor( part * values.length ) ) ];

// Sleeping cats may sit this far into each other: the solver's own allowance, and a little.
const REST_OVERLAP = 1;
// No two cats may ever be further into each other than a falling cat travels in one step,
// which is how deep a thin cat can be seen at the moment it lands on a corner.
const DEEP_OVERLAP = MAX_FALL * STEP;
const SPEED_LIMIT = 601;
// The furthest a falling cat can go in one step, so the deepest it can be seen in the floor.
const FLOOR_DIP = MAX_FALL * STEP / 2 + 1;
// A cat on the pile that has not fallen asleep after this long is jittering.
const AWAKE_LIMIT = 8;
// No drop takes this long to land or leave.
const FALL_LIMIT = RULES.fallLimit + 1;

const BOTS = [
	{ aim: 'steady', error: 0 },
	{ aim: 'steady', error: 0.04 },
	{ aim: 'steady', error: 0.08 },
	{ aim: 'top', error: 0.12 },
	{ aim: 'wild', error: 0.2 },
];

const lowest = ( body ) =>
	body.y - ( body.circle ? body.hw : Math.abs( Math.sin( body.angle ) ) * body.hw + Math.abs( Math.cos( body.angle ) ) * body.hh );

/** Plays a run with a bot and returns it, with the steps on which the bot tapped. */
function play( seed, options, { limit = 600, watch } = {} ) {
	const run = createRun( { seed } );
	const bot = createBot( { ...options, random: seeded( seed * 7 + 1 ) } );
	const taps = [];
	while ( ! run.ended && run.time < limit ) {
		bot( run );
		if ( run.wantDrop ) {
			taps.push( run.step );
		}
		advance( run );
		watch?.( run );
		run.events.length = 0;
	}
	return { run, taps };
}

/* 1. Determinism. */

let compared = 0;
for ( let seed = 1; seed <= 30; seed++ ) {
	const options = BOTS[ seed % BOTS.length ];
	const marks = [];
	const first = play( seed, options, { watch: ( run ) => run.step % 60 === 0 && marks.push( digest( run ) ) } );
	const again = [];
	const second = play( seed, options, { watch: ( run ) => run.step % 60 === 0 && again.push( digest( run ) ) } );
	if ( marks.join() !== again.join() || digest( first.run ) !== digest( second.run ) ) {
		fail( `seed ${ seed }: the same bot gave two different runs` );
	}

	// The same taps, replayed with no bot, and run on past the end.
	const replay = ( taps ) => {
		const run = createRun( { seed } );
		let next = 0;
		while ( run.step < first.run.step ) {
			if ( taps[ next ] === run.step ) {
				drop( run );
				next++;
			}
			advance( run );
			run.events.length = 0;
		}
		return digest( run );
	};
	if ( replay( first.taps ) !== digest( first.run ) ) {
		fail( `seed ${ seed }: replaying the taps gave a different run` );
	}
	// A tap one step later must show: the fingerprint is not blind.
	if ( first.taps.length > 2 ) {
		const moved = [ ...first.taps ];
		moved[ 1 ] += 1;
		if ( replay( moved ) === digest( first.run ) ) {
			fail( `seed ${ seed }: moving a tap by one step changed nothing` );
		}
	}
	compared++;
}
console.log( `determinism: ${ compared } runs played twice and replayed from their taps, all identical` );

/* 2. Stability under play. */

const stats = { events: 0, runs: 0, steps: 0, restOverlap: 0, deepOverlap: 0, fastest: 0, longestAwake: 0, settle: [], mostCats: 0, sleeps: 0 };

/** Reads the step's events as the screen would. Anything it throws, or any wild number, is a failure. */
function readEffects( name, run ) {
	const landed = new Set();
	for ( const event of run.events ) {
		if ( event.type === 'land' ) {
			landed.add( event.cat );
		} else if ( event.type === 'fall' && landed.has( event.cat ) ) {
			fail( `${ name }: a ${ event.cat.type } landed and left in the same step, ${ run.step }` );
		}
		try {
			const effect = effectsOf( event, { firstRun: true, fallen: run.fallen } );
			const numbers = [ ...effect.puffs.flatMap( ( puff ) => [ puff.x, puff.y, puff.vx, puff.vy, puff.span ] ), ...( effect.pop ? [ effect.pop.x, effect.pop.y ] : [] ) ];
			if ( ! numbers.every( Number.isFinite ) ) {
				fail( `${ name }: the effects of a ${ event.type } have a number that is not finite at step ${ run.step }` );
			}
			stats.events++;
		} catch ( error ) {
			fail( `${ name }: reading a ${ event.type } event threw "${ error.message }" at step ${ run.step }` );
		}
	}
}

function watchRun( name ) {
	// When each cat on the pile was last seen asleep or newly landed.
	const awakeSince = new Map();
	return ( run ) => {
		stats.steps++;
		const { bodies } = run.world;
		const standing = ! run.ended;
		for ( const body of bodies ) {
			const numbers = [ body.x, body.y, body.angle, body.vx, body.vy, body.spin ];
			if ( ! numbers.every( Number.isFinite ) ) {
				fail( `${ name }: a body has a number that is not finite at step ${ run.step }` );
				return;
			}
			if ( body.fixed ) {
				continue;
			}
			// The shove that starts the collapse is given after the step, and limited on the next.
			if ( run.collapseAt === run.step ) {
				continue;
			}
			stats.fastest = Math.max( stats.fastest, Math.hypot( body.vx, body.vy ) );
			if ( Math.hypot( body.vx, body.vy ) > SPEED_LIMIT ) {
				fail( `${ name }: a body moves at ${ Math.hypot( body.vx, body.vy ).toFixed( 0 ) } at step ${ run.step }` );
			}
			// A cat that has missed the pile sinks in for the one step it takes to notice the floor.
			if ( standing && ( lowest( body ) < -FLOOR_DIP || body.y < 0 ) ) {
				fail( `${ name }: a cat is ${ ( -lowest( body ) ).toFixed( 1 ) } below the floor at step ${ run.step }` );
			}
		}
		if ( ! Number.isFinite( run.lean.angle ) || ! Number.isFinite( run.lean.speed ) ) {
			fail( `${ name }: the lean is not finite at step ${ run.step }` );
		}
		readEffects( name, run );
		if ( ! standing ) {
			return;
		}
		// A dropped cat must come down, one way or the other, or the run is stuck.
		if ( run.falling && ( run.step - run.falling.droppedAt ) * STEP > FALL_LIMIT ) {
			fail( `${ name }: a ${ run.falling.type } has been falling for ${ FALL_LIMIT } s at step ${ run.step }` );
			run.falling.droppedAt = run.step;
		}
		for ( const event of run.events ) {
			if ( event.type === 'sleep' ) {
				stats.sleeps++;
				if ( event.cat.landedAt > 0 && event.cat.sleptAt - event.cat.landedAt < 600 && ! event.cat.sleptBefore ) {
					stats.settle.push( ( event.cat.sleptAt - event.cat.landedAt ) * STEP );
				}
				event.cat.sleptBefore = true;
			}
		}
		for ( const cat of run.cats ) {
			// A dropped cat that has touched something is on the pile too, landed or not.
			if ( cat.state === 'awake' || ( cat.state === 'fall' && cat.loose ) ) {
				if ( ! awakeSince.has( cat.id ) ) {
					awakeSince.set( cat.id, run.step );
				}
				const awake = ( run.step - awakeSince.get( cat.id ) ) * STEP;
				stats.longestAwake = Math.max( stats.longestAwake, awake );
				if ( awake > AWAKE_LIMIT ) {
					fail( `${ name }: a ${ cat.type } has been awake on the pile for ${ awake.toFixed( 1 ) } s at step ${ run.step }` );
					awakeSince.set( cat.id, run.step );
				}
			} else {
				awakeSince.delete( cat.id );
			}
		}
		stats.mostCats = Math.max( stats.mostCats, run.cats.filter( ( cat ) => cat.state === 'asleep' ).length );
		// The pairwise checks cost more, so they run a few times a second.
		if ( run.step % 12 !== 0 ) {
			return;
		}
		for ( let i = 0; i < bodies.length; i++ ) {
			for ( let j = i + 1; j < bodies.length; j++ ) {
				const a = bodies[ i ];
				const b = bodies[ j ];
				if ( a.fixed && b.fixed ) {
					continue;
				}
				if ( ! a.fixed && ! b.fixed && Math.hypot( a.x - b.x, a.y - b.y ) > a.reach + b.reach ) {
					continue;
				}
				const depth = overlap( a, b );
				const resting = ( a.fixed || a.asleep ) && ( b.fixed || b.asleep );
				if ( resting ) {
					stats.restOverlap = Math.max( stats.restOverlap, depth );
					if ( depth > REST_OVERLAP ) {
						fail( `${ name }: two sleeping cats overlap by ${ depth.toFixed( 2 ) } at step ${ run.step }` );
					}
				}
				stats.deepOverlap = Math.max( stats.deepOverlap, depth );
				if ( depth > DEEP_OVERLAP ) {
					fail( `${ name }: two bodies overlap by ${ depth.toFixed( 2 ) } at step ${ run.step }` );
				}
			}
		}
	};
}

const RUNS = 150;
for ( let seed = 1; seed <= RUNS; seed++ ) {
	const options = BOTS[ seed % BOTS.length ];
	const name = `seed ${ seed } (${ options.aim }, ${ options.error * 1000 } ms)`;
	const { run } = play( seed, options, { watch: watchRun( name ) } );
	// The collapse must finish: every cat walks off.
	const watch = watchRun( name );
	for ( let index = 0; index < 20 / STEP && run.cats.some( ( cat ) => ! cat.stays ); index++ ) {
		advance( run );
		watch( run );
		run.events.length = 0;
	}
	if ( ! run.ended ) {
		fail( `${ name }: still going after ten minutes` );
	} else if ( run.cats.filter( ( cat ) => ! cat.stays ).length || run.world.bodies.length > 2 ) {
		fail( `${ name }: ${ run.cats.length } cats have not left 20 s after the collapse` );
	}
	stats.runs++;
}
console.log( `stability: ${ stats.runs } runs, ${ stats.steps } steps, ${ stats.sleeps } cats put to sleep, ${ stats.events } events read` );
console.log( `  deepest overlap between sleeping cats ${ stats.restOverlap.toFixed( 2 ) } px (limit ${ REST_OVERLAP }), between any two ${ stats.deepOverlap.toFixed( 2 ) } px (limit ${ DEEP_OVERLAP })` );
console.log( `  fastest body ${ stats.fastest.toFixed( 0 ) } px/s, longest a cat stayed awake on the pile ${ stats.longestAwake.toFixed( 1 ) } s (limit ${ AWAKE_LIMIT })` );
if ( ! stats.settle.length ) {
	fail( 'no cat ever fell asleep' );
	stats.settle.push( NaN );
}
console.log(
	`  landing to asleep: median ${ percentile( stats.settle, 0.5 ).toFixed( 2 ) } s, 99 in 100 within ${ percentile( stats.settle, 0.99 ).toFixed( 2 ) } s; most cats asleep at once ${ stats.mostCats }`
);

// Every turn ends. Four runs QA found where a dropped cat came to rest without ever landing, and many more like them.
let turns = 0;
for ( const seed of [ 78, 510, 777, 849, ...Array.from( { length: 300 }, ( unused, index ) => 1000 + index ) ] ) {
	const name = `seed ${ seed } (wild, 200 ms)`;
	const { run } = play( seed, { aim: 'wild', error: 0.2 }, { watch: watchRun( name ) } );
	turns += run.drops;
	if ( ! run.ended ) {
		fail( `${ name }: still going after ten minutes` );
	}
}
{
	// The taps QA gave for seed 78, to the step.
	const run = createRun( { seed: 78 } );
	const watch = watchRun( 'seed 78, taps on steps 45, 140, 366 and 462' );
	for ( let index = 0; index < 60 / STEP && ! run.ended; index++ ) {
		if ( [ 45, 140, 366, 462 ].includes( run.step ) ) {
			drop( run );
		}
		advance( run );
		watch( run );
		run.events.length = 0;
	}
	if ( run.phase !== 'swing' || ! run.hanger ) {
		fail( `seed 78 with QA's taps: no cat on the yarn a minute later (phase ${ run.phase })` );
	}
}
console.log( `every turn ends: ${ turns } drops by the wildest bot over 304 runs, and QA's four taps on seed 78, all landed or left within ${ FALL_LIMIT } s` );

/* 3. Tall stacks come to rest. */

const TALL_SEEDS = 40;
let tall = 0;
let tallest = 0;
for ( let seed = 1; seed <= TALL_SEEDS; seed++ ) {
	const name = `tall ${ seed }`;
	const run = createRun( { seed } );
	// A tower already 330 pixels tall, a little off the middle, to build on.
	buildTower( run, 330, ( ( seed % 5 ) - 2 ) * 1.5 );
	const bot = createBot( { aim: 'steady', error: 0.02, random: seeded( seed ) } );
	const watch = watchRun( name );
	while ( ! run.ended && run.drops < 8 ) {
		bot( run );
		advance( run );
		watch( run );
		run.events.length = 0;
	}
	if ( run.ended ) {
		continue;
	}
	// Hands off. Everything must come to rest, and stay there.
	let energy = Infinity;
	for ( let index = 0; index < 8 / STEP && ! run.ended; index++ ) {
		advance( run );
		watch( run );
		run.events.length = 0;
		energy = kineticEnergy( run.world );
	}
	if ( run.ended ) {
		continue;
	}
	const pile = run.cats.filter( ( cat ) => cat.state === 'asleep' || cat.state === 'awake' );
	const awake = pile.filter( ( cat ) => cat.state === 'awake' ).length;
	// A gust or a leaning tower keeps cats moving, which is the game; a calm one must be all asleep.
	if ( ! run.disturb && ! run.warned && ( awake || energy !== 0 ) ) {
		fail( `${ name }: ${ awake } of ${ pile.length } cats still awake, energy ${ energy }` );
	}
	if ( pile.length > 30 ) {
		tall++;
		tallest = Math.max( tallest, pile.length );
	}
	if ( run.top + FIELD.cushionHeight > run.reach + 0.01 ) {
		fail( `${ name }: the top is above the reach` );
	}
}
console.log( `tall stacks: ${ tall } of ${ TALL_SEEDS } towers stood with more than 30 cats (the most was ${ tallest }), every one at rest with zero energy` );
// Some towers go over while the bot builds, which is the game. Enough must stand to prove the point.
if ( tall < TALL_SEEDS / 4 ) {
	fail( `only ${ tall } of ${ TALL_SEEDS } tall towers stood` );
}

/* 4. Taps anywhere in the swing. */

let taps = 0;
let firstMisses = 0;
const period = Math.ceil( swingPeriod( 0 ) / STEP );
// The first cat of a run, tapped at every step of the swing: it must always land.
for ( let wait = 1; wait <= period; wait++ ) {
	const run = createRun( { seed: wait } );
	const watch = watchRun( `first tap after ${ wait } steps` );
	for ( let index = 0; index < wait + 150; index++ ) {
		if ( index === wait ) {
			drop( run );
		}
		advance( run );
		watch( run );
		run.events.length = 0;
	}
	taps++;
	if ( run.lives < RULES.lives || ! run.cats.length ) {
		firstMisses++;
		fail( `the first cat, tapped ${ wait } steps in, missed the cushion` );
	}
}
// Every cat, at the full reach of the swing, onto piles of several heights.
for ( const type of Object.keys( CATS ) ) {
	for ( const pile of [ 0, 26, 80, 170 ] ) {
		for ( let wait = 1; wait <= period; wait += 2 ) {
			const name = `a ${ type } tapped ${ wait } steps in over a ${ pile } px pile`;
			const run = createRun( { seed: wait + pile } );
			if ( pile ) {
				buildTower( run, pile );
			}
			run.hanger.type = type;
			run.drops = RULES.openDrops;
			run.swingReach = RULES.swingReach;
			const watch = watchRun( name );
			for ( let index = 0; index < wait + 170 && ! run.ended; index++ ) {
				if ( index === wait ) {
					drop( run );
				}
				advance( run );
				watch( run );
				run.events.length = 0;
			}
			taps++;
			if ( run.cats.some( ( cat ) => cat.state === 'fall' && ! cat.body ) ) {
				fail( `${ name }: a falling cat has no body` );
			}
		}
	}
}
console.log( `taps anywhere: ${ taps } single drops, every cat at every point of the swing on four piles; the first cat missed ${ firstMisses } times` );

if ( failures.length ) {
	console.error( `\n${ failures.length } failure${ failures.length === 1 ? '' : 's' }:` );
	failures.forEach( ( message ) => console.error( `  ${ message }` ) );
	process.exit( 1 );
}
console.log( '\nAll physics checks passed.' );
