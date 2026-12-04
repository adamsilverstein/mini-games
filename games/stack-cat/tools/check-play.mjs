/**
 * Checks that the game is fair and the right length, by letting bots play
 * the real game with no screen. From the repository root, Node 20.10 or later:
 *
 *   node --experimental-default-type=module games/stack-cat/tools/check-play.mjs
 *
 * A bot watches the swinging cat close on the spot it is aiming for and taps
 * when it gets there, early or late by up to its timing error. It thinks for
 * 0.8 s before each tap, which is a quick player's pace.
 *
 *   1. The timing windows at each stage are printed from the rules.
 *   2. A careful bot (80 ms of error) must reach a healthy height in a run
 *      of a sensible length, a precise one must do better, and a sloppy one
 *      (200 ms, aiming anywhere near the pile) must lose soon.
 *   3. Across the runs, the things the game promises must all happen: both
 *      ways of ending, all three disturbances, perfect drops and streaks,
 *      a life won back, and every kind of cat.
 *
 * Exits with a failure if anything is wrong.
 */

import { CATS, RULES, swingPeriod, heightOf } from '../rules.js';
import { createRun, advance, height, seeded } from '../sim.js';
import { createBot } from '../bot.js';

const SEEDS = 200;
const failures = [];
const fail = ( message ) => failures.push( message );
const percentile = ( values, part ) => [ ...values ].sort( ( a, b ) => a - b )[ Math.min( values.length - 1, Math.floor( part * values.length ) ) ];
const spread = ( values, digits = 0 ) => [ 0.1, 0.5, 0.9 ].map( ( part ) => percentile( values, part ).toFixed( digits ) ).join( ' / ' );

/* 1. Timing windows. */

console.log( 'Timing windows (the swing is fastest in the middle, so these are the tightest):' );
console.log( '  tower    swing   speed    on a loaf (11 px)   on a kitten (7 px)   perfect (3 px)' );
for ( const tall of [ 0, 120, 240, RULES.swingFastAt ] ) {
	const period = swingPeriod( tall );
	const speed = ( RULES.swingReach * Math.PI * 2 ) / period;
	const window = ( pixels ) => `+-${ Math.round( ( pixels / speed ) * 1000 ) } ms`.padEnd( 10 );
	// The twist in the air halves an error of up to steerMost * 2 pixels.
	const loaf = CATS.loaf.width / 2 + RULES.steerMost;
	const kitten = CATS.kitten.width / 2 + RULES.steerMost;
	console.log(
		`  ${ String( heightOf( tall ) ).padStart( 3 ) } pts  ${ period.toFixed( 1 ) } s   ${ speed.toFixed( 0 ).padStart( 3 ) } px/s  ${ window( CATS.loaf.width / 2 ) } (${ window( loaf ).trim() } with the twist)  ${ window(
			CATS.kitten.width / 2
		) } (${ window( kitten ).trim() })  ${ window( RULES.perfect / RULES.steerShare ) }`
	);
}

/* 2 and 3. Bots. */

function play( seed, options ) {
	const run = createRun( { seed } );
	const bot = createBot( { think: 0.8, ...options, random: seeded( seed * 7 + 1 ) } );
	const seen = { kinds: new Set(), cats: new Set(), heals: 0, bestStreak: 0, recoveries: 0 };
	let leaning = false;
	while ( ! run.ended && run.time < 900 ) {
		bot( run );
		advance( run );
		for ( const event of run.events ) {
			if ( event.type === 'hit' ) {
				seen.kinds.add( event.kind );
			} else if ( event.type === 'heal' ) {
				seen.heals++;
			} else if ( event.type === 'land' ) {
				seen.cats.add( event.cat.type );
				seen.bestStreak = Math.max( seen.bestStreak, event.streak );
			}
		}
		run.events.length = 0;
		// A lean past the warning that settles back is a near miss the player lived through.
		const lean = Math.abs( run.lean.angle );
		if ( lean > RULES.leanWarn ) {
			leaning = true;
		} else if ( leaning && lean < RULES.leanDead ) {
			leaning = false;
			seen.recoveries++;
		}
	}
	return { run, seen, time: run.time, height: height( run ) };
}

const BOTS = [
	{ name: 'precise (0 ms)', aim: 'steady', error: 0 },
	{ name: 'good (40 ms)', aim: 'steady', error: 0.04 },
	{ name: 'careful (80 ms)', aim: 'steady', error: 0.08 },
	{ name: 'shaky (120 ms)', aim: 'top', error: 0.12 },
	{ name: 'sloppy (200 ms)', aim: 'wild', error: 0.2 },
];

const results = {};
const all = { kinds: new Set(), cats: new Set(), heals: 0, bestStreak: 0, causes: {} };
console.log( `\n${ SEEDS } runs each. Spreads are the 10th / 50th / 90th of 100.` );
console.log( '  bot               seconds          height           drops  perfect  near misses  ended by falls / lean' );
for ( const { name, ...options } of BOTS ) {
	const runs = [];
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		const result = play( seed, options );
		runs.push( result );
		if ( ! result.run.ended ) {
			fail( `${ name }, seed ${ seed }: still going after 15 minutes` );
		}
		result.seen.kinds.forEach( ( kind ) => all.kinds.add( kind ) );
		result.seen.cats.forEach( ( cat ) => all.cats.add( cat ) );
		all.heals += result.seen.heals;
		all.bestStreak = Math.max( all.bestStreak, result.seen.bestStreak );
		all.causes[ result.run.cause ] = ( all.causes[ result.run.cause ] || 0 ) + 1;
	}
	const stat = {
		time: percentile( runs.map( ( run ) => run.time ), 0.5 ),
		height: percentile( runs.map( ( run ) => run.height ), 0.5 ),
		longest: Math.max( ...runs.map( ( run ) => run.time ) ),
	};
	results[ name ] = stat;
	const falls = runs.filter( ( { run } ) => run.cause === 'falls' ).length;
	console.log(
		`  ${ name.padEnd( 16 ) }  ${ spread( runs.map( ( run ) => run.time ) ).padEnd( 15 ) }  ${ spread( runs.map( ( run ) => run.height ) ).padEnd( 15 ) }  ${ String(
			percentile( runs.map( ( { run } ) => run.drops ), 0.5 )
		).padEnd( 5 ) }  ${ String( percentile( runs.map( ( { run } ) => run.perfects ), 0.5 ) ).padEnd( 7 ) }  ${ spread( runs.map( ( run ) => run.seen.recoveries ) ).padEnd( 11 ) }  ${ falls } / ${ runs.length - falls }`
	);
}

const careful = results[ 'careful (80 ms)' ];
const precise = results[ 'precise (0 ms)' ];
const sloppy = results[ 'sloppy (200 ms)' ];
if ( careful.height < 100 ) {
	fail( `the careful bot's median height is ${ careful.height }; it should reach at least 100` );
}
if ( careful.time < 45 || careful.time > 240 ) {
	fail( `the careful bot's median run is ${ careful.time.toFixed( 0 ) } s; it should be between 45 and 240` );
}
if ( precise.height < careful.height * 1.25 ) {
	fail( `precision is not rewarded: the precise bot reaches ${ precise.height }, the careful one ${ careful.height }` );
}
if ( sloppy.height > careful.height / 2 || sloppy.time > 90 ) {
	fail( `the sloppy bot is not punished: height ${ sloppy.height } in ${ sloppy.time.toFixed( 0 ) } s` );
}
if ( precise.longest > 480 ) {
	fail( `the longest precise run is ${ precise.longest.toFixed( 0 ) } s; a run should not pass 8 minutes` );
}
for ( const kind of [ 'wind', 'mouse', 'bark' ] ) {
	if ( ! all.kinds.has( kind ) ) {
		fail( `no run met the ${ kind }` );
	}
}
for ( const type of Object.keys( CATS ) ) {
	if ( ! all.cats.has( type ) ) {
		fail( `no ${ type } ever landed` );
	}
}
if ( ! all.causes.falls || ! all.causes.lean ) {
	fail( `runs ended by ${ JSON.stringify( all.causes ) }; both three falls and a toppling lean should happen` );
}
if ( all.bestStreak < RULES.healEvery || ! all.heals ) {
	fail( `streaks are not paying: the best was ${ all.bestStreak }, with ${ all.heals } lives won back` );
}
console.log( `\nseen: ${ [ ...all.kinds ].join( ', ' ) }; best streak ${ all.bestStreak }; ${ all.heals } lives won back; ended by ${ JSON.stringify( all.causes ) }` );

if ( failures.length ) {
	console.error( `\n${ failures.length } failure${ failures.length === 1 ? '' : 's' }:` );
	failures.slice( 0, 20 ).forEach( ( message ) => console.error( `  ${ message }` ) );
	process.exit( 1 );
}
console.log( '\nAll play checks passed.' );
