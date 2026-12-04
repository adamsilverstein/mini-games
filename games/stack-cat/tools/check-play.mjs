/**
 * Checks that the game is fair and the right length, by letting bots play
 * the real game with no screen. From the repository root, Node 20.10 or later:
 *
 *   node --experimental-default-type=module games/stack-cat/tools/check-play.mjs
 *
 * A bot watches the swinging cat close on the spot it is aiming for and taps
 * when it gets there, early or late by up to its timing error. It thinks for
 * 0.8 s before each tap, which is a quick player's pace. The good and careful
 * bots aim at the top cat until the lean warning shows, then at its high side,
 * which is what the warning asks of a player.
 *
 *   1. The timing windows at each stage are printed from the rules.
 *   2. A careful bot (80 ms of error) must reach a healthy height in a run
 *      of a sensible length, a precise one must do better, and a sloppy one
 *      (200 ms, aiming anywhere near the pile) must lose soon.
 *   3. The lean is the drama. Good and careful bots must see the warning
 *      and recover several times a run, and a fair share of their runs must
 *      end in the tower toppling, not in cats dribbling off.
 *   4. Losing is fair. One accident costs one life however many cats go with
 *      it, a run almost never goes from three lives to none in four seconds,
 *      and no cat that had settled is lost unless the lean warning had been
 *      showing for a second, a disturbance had been announced, or the
 *      player's own drop had just knocked it.
 *   5. Missing is not free. A bot that builds a little and then only drops
 *      cats on the cushion beside the pile must lose quickly, and the sloppy
 *      bot must not last as long as the shaky one.
 *   6. Across the runs, the things the game promises must all happen: both
 *      ways of ending, all three disturbances, perfect drops and streaks,
 *      a life won back, and every kind of cat.
 *
 * Exits with a failure if anything is wrong.
 */

import { FIELD, CATS, RULES, swingPeriod, heightOf } from '../rules.js';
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
console.log(
	`  first ${ RULES.openDrops }  ${ swingPeriod( 0 ).toFixed( 1 ) } s   ${ ( ( RULES.swingOpen * Math.PI * 2 ) / swingPeriod( 0 ) ).toFixed( 0 ).padStart( 3 ) } px/s  any tap lands on the cushion: the swing reaches ${ RULES.swingOpen } px, the cushion ${ FIELD.cushionHalf }`
);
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
	let bot = createBot( { think: 0.8, ...options, random: seeded( seed * 7 + 1 ) } );
	const seen = { kinds: new Set(), cats: new Set(), heals: 0, bestStreak: 0, recoveries: 0, losses: [], unwarned: 0, settledLost: 0, leads: [], stalledAt: 0 };
	// When the last disturbance was announced, for telling what a fall followed.
	let warnedAt = -99;
	let leaning = false;
	while ( ! run.ended && run.time < 900 ) {
		bot( run );
		advance( run );
		for ( const event of run.events ) {
			if ( event.type === 'warn' ) {
				warnedAt = run.time;
			} else if ( event.type === 'fall' && ! event.spared ) {
				seen.losses.push( run.time );
				// A cat that had settled, and that the player's last drop did not knock off.
				if ( ! event.fresh && ! event.stray && event.sinceLanding > 2 ) {
					seen.settledLost++;
					const announced = run.time - warnedAt >= 1 && run.time - warnedAt < 8;
					if ( event.warnFor >= 1 ) {
						seen.leads.push( event.warnFor );
					} else if ( event.sinceSlip < 6 ) {
						// It was shaken loose a moment ago and has only now reached the floor.
						seen.leads.push( event.slipLead );
					} else if ( ! announced ) {
						seen.unwarned++;
					}
				}
			} else if ( event.type === 'collapse' && event.cause === 'lean' ) {
				seen.leads.push( run.warnFor );
			} else if ( event.type === 'hit' ) {
				seen.kinds.add( event.kind );
			} else if ( event.type === 'heal' ) {
				seen.heals++;
			} else if ( event.type === 'land' ) {
				seen.cats.add( event.cat.type );
				seen.bestStreak = Math.max( seen.bestStreak, event.streak );
			}
		}
		run.events.length = 0;
		if ( options.stallAfter && ! seen.stalledAt && run.drops >= options.stallAfter ) {
			seen.stalledAt = run.time;
			bot = createBot( { think: 0.8, aim: 'beside', error: 0, random: seeded( seed ) } );
		}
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
	{ name: 'good (40 ms)', aim: 'heed', error: 0.04 },
	{ name: 'careful (80 ms)', aim: 'heed', error: 0.08 },
	{ name: 'shaky (120 ms)', aim: 'top', error: 0.12 },
	{ name: 'sloppy (200 ms)', aim: 'wild', error: 0.2 },
];

const results = {};
const all = { kinds: new Set(), cats: new Set(), heals: 0, bestStreak: 0, causes: {} };
console.log( `\n${ SEEDS } runs each. Spreads are the 10th / 50th / 90th of 100.` );
console.log( '  bot               seconds          height           drops  perfect  near misses  ended by falls / lean  3 lives in 4 s' );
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
	// Runs that went from three lives to none inside four seconds.
	const sudden = runs.filter( ( { seen } ) => seen.losses.some( ( time, index ) => seen.losses[ index + 2 ] - time < 4 ) ).length;
	const closest = Math.min( ...runs.flatMap( ( { seen } ) => seen.losses.slice( 1 ).map( ( time, index ) => time - seen.losses[ index ] ) ), Infinity );
	Object.assign( stat, {
		low: percentile( runs.map( ( run ) => run.time ), 0.1 ),
		recoveries: percentile( runs.map( ( run ) => run.seen.recoveries ), 0.5 ),
		toppled: ( runs.length - falls ) / runs.length,
		sudden: sudden / runs.length,
		closest,
		unwarned: runs.reduce( ( sum, run ) => sum + run.seen.unwarned, 0 ),
		settledLost: runs.reduce( ( sum, run ) => sum + run.seen.settledLost, 0 ),
		leads: runs.flatMap( ( run ) => run.seen.leads ),
	} );
	console.log(
		`  ${ name.padEnd( 16 ) }  ${ spread( runs.map( ( run ) => run.time ) ).padEnd( 15 ) }  ${ spread( runs.map( ( run ) => run.height ) ).padEnd( 15 ) }  ${ String(
			percentile( runs.map( ( { run } ) => run.drops ), 0.5 )
		).padEnd( 5 ) }  ${ String( percentile( runs.map( ( { run } ) => run.perfects ), 0.5 ) ).padEnd( 7 ) }  ${ spread( runs.map( ( run ) => run.seen.recoveries ) ).padEnd( 11 ) }  ${ falls } / ${ runs.length - falls }`.padEnd( 112 ) + `${ Math.round( stat.sudden * 100 ) }%`
	);
}

const careful = results[ 'careful (80 ms)' ];
const precise = results[ 'precise (0 ms)' ];
const sloppy = results[ 'sloppy (200 ms)' ];
const good = results[ 'good (40 ms)' ];
const shaky = results[ 'shaky (120 ms)' ];
if ( careful.height < 100 ) {
	fail( `the careful bot's median height is ${ careful.height }; it should reach at least 100` );
}
if ( careful.time < 90 || careful.time > 150 ) {
	fail( `the careful bot's median run is ${ careful.time.toFixed( 0 ) } s; it should be between 90 and 150` );
}
if ( careful.low < 60 ) {
	fail( `one careful run in ten is over within ${ careful.low.toFixed( 0 ) } s; it should last 60` );
}
if ( sloppy.time < 40 || sloppy.time > 70 ) {
	fail( `the sloppy bot's median run is ${ sloppy.time.toFixed( 0 ) } s; it should be between 40 and 70` );
}
if ( sloppy.time > shaky.time * 0.85 ) {
	fail( `missing is too cheap: the sloppy bot lasts ${ sloppy.time.toFixed( 0 ) } s, the shaky one ${ shaky.time.toFixed( 0 ) }` );
}

// The lean.
// The better the player, the more often the end is the topple: they stop losing cats to their own
// drops, and a tower left to grow always tips in the end. So the good bot's share may run higher.
for ( const [ name, stat, most ] of [ [ 'good', good, 0.85 ], [ 'careful', careful, 0.6 ] ] ) {
	if ( stat.recoveries < 4 ) {
		fail( `the ${ name } bot recovers from the lean warning ${ stat.recoveries } times in its median run; it should be 4 or more` );
	}
	if ( stat.toppled < 0.25 || stat.toppled > most ) {
		fail( `${ Math.round( stat.toppled * 100 ) }% of the ${ name } bot's runs end in a topple; it should be 25% to ${ most * 100 }%` );
	}
}

// Fair losses.
let leads = [];
for ( const [ name, stat ] of Object.entries( results ) ) {
	if ( stat.closest < RULES.fallGrace ) {
		fail( `${ name }: two lives were lost ${ stat.closest.toFixed( 2 ) } s apart; one accident should cost one life` );
	}
	if ( stat.sudden > 0.05 ) {
		fail( `${ name }: ${ Math.round( stat.sudden * 100 ) }% of runs went from three lives to none within 4 s` );
	}
	if ( stat.unwarned ) {
		fail( `${ name }: ${ stat.unwarned } of ${ stat.settledLost } settled cats were lost with no warning showing` );
	}
	leads = leads.concat( stat.leads );
}
const lead = leads.length ? percentile( leads, 0.05 ) : 0;
console.log( `\nlean warning before a loss it caused: ${ leads.length } losses, 5th percentile ${ lead.toFixed( 2 ) } s, median ${ percentile( leads.length ? leads : [ 0 ], 0.5 ).toFixed( 2 ) } s` );
if ( lead < RULES.warnLead ) {
	fail( `the lean warning showed for only ${ lead.toFixed( 2 ) } s before some losses; it should be at least ${ RULES.warnLead }` );
}

// A player who stalls by dropping cats beside the pile.
const stall = [];
for ( let seed = 1; seed <= 60; seed++ ) {
	const { run, seen } = play( seed, { aim: 'steady', error: 0.02, stallAfter: 6 } );
	stall.push( run.ended && seen.stalledAt ? run.time - seen.stalledAt : run.ended ? 0 : Infinity );
}
console.log( `stalling: after six good cats, dropping only beside the pile ends the run in ${ spread( stall, 0 ) } s` );
if ( percentile( stall, 0.9 ) > 30 ) {
	fail( `a player can stall: dropping beside the pile lasted ${ percentile( stall, 0.9 ).toFixed( 0 ) } s in one run in ten` );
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
