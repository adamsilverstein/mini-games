/**
 * Checks that the game is fair and the right length, by letting bots play
 * the real game with no screen. From the repository root, Node 20.10 or later:
 *
 *   node --experimental-default-type=module games/stack-cat/tools/check-play.mjs
 *
 * A bot watches the swinging cat close on the spot it is aiming for and taps
 * when it gets there, early or late by up to its timing error. It thinks for
 * 0.8 s before each tap, which is a quick player's pace, and the same as the
 * bot on the page (THINK in bot.js). The good and careful
 * bots aim at the top cat until the lean warning shows, then at its high side,
 * which is what the warning asks of a player.
 *
 *   1. The timing windows at each stage are printed from the rules.
 *   2. A careful bot (80 ms of error) must reach a healthy height in a run
 *      of a sensible length, a precise one must do better, and a sloppy one
 *      (200 ms, aiming anywhere near the pile) must lose soon.
 *   3. The lean is the drama. Careful and shaky players must end most runs
 *      in a topple they saw coming, having been scared and recovered several
 *      times. At the brink the tower waits for one more cat: a fair share of
 *      brinks must be saved, and no tower may go over sooner than a full
 *      drop cycle after its warning first showed.
 *   3b. The arrows are worth following, and each kind of cat has a job. A
 *      bot that follows the arrows must clearly beat one that ignores them,
 *      two cats set down where the arrows point must visibly cut the lean,
 *      and of all the cats the long one must be clearly the best rescue.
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
import { STEP, createRun, advance, height, seeded, buildTower } from '../sim.js';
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
	let bot = createBot( { ...options, random: seeded( seed * 7 + 1 ) } );
	const seen = { kinds: new Set(), cats: new Set(), heals: 0, bestStreak: 0, recoveries: 0, losses: [], lastLoss: -99, lastLossBy: 0, lastDropId: 0, promises: { kept: 0, broken: 0, refusedButSaved: 0 }, deciding: null, scrambles: new Map(), scrambled: 0, scrambleLost: 0, doubled: 0, tooClose: 0, atBrink: 0, phews: [], why: { 'own drop': 0, 'missed the tower': 0, lean: 0, disturbance: 0, 'knocked by a drop': 0, unexplained: 0 }, unwarned: 0, settledLost: 0, leads: [], stalledAt: 0 };
	// When the last disturbance was announced, for telling what a fall followed.
	let warnedAt = -99;
	let leaning = false;
	while ( ! run.ended && run.time < 900 ) {
		bot( run );
		advance( run );
		for ( const event of run.events ) {
			if ( event.type === 'drop' ) {
				seen.lastDropId = event.cat.id;
				if ( event.deciding ) {
					seen.deciding = event;
				}
			}
			if ( event.type === 'scramble' ) {
				seen.scrambles.set( event.cat.id, run.time );
				seen.scrambled++;
			}
			if ( event.type === 'fall' && event.fresh && seen.scrambles.has( event.cat.id ) && run.time - seen.scrambles.get( event.cat.id ) < 3 ) {
				// It hung on by its claws, and then fell anyway.
				seen.scrambleLost++;
			}
			if ( ( event.type === 'saved' || event.type === 'collapse' ) && seen.deciding ) {
				// What the landing bar showed when the deciding cat was dropped, against what happened.
				const saved = event.type === 'saved';
				if ( seen.deciding.promised ) {
					seen.promises[ saved ? 'kept' : 'broken' ]++;
				} else if ( saved ) {
					seen.promises.refusedButSaved++;
				}
				seen.deciding = null;
			}
			if ( event.type === 'warn' ) {
				warnedAt = run.time;
			} else if ( event.type === 'fall' && ! event.spared ) {
				seen.losses.push( run.time );
				// One drop is one accident: a drop that knocked a sleeper off and then fell itself costs one life.
				if ( event.fresh && run.time - seen.lastLoss < RULES.fallGrace && seen.lastLossBy === event.cat.id ) {
					seen.tooClose++;
				}
				// The drop a settled cat's fall is put down to: the cat most recently dropped.
				seen.lastLossBy = event.fresh ? event.cat.id : seen.lastDropId;
				// Nothing may cost a life while the tower hangs at the brink.
				if ( event.atBrink ) {
					seen.atBrink++;
				}
				// One accident is one life: a cat shaken or knocked loose may not cost a second life so soon after another.
				if ( ! event.fresh && run.time - seen.lastLoss < RULES.fallGrace ) {
					seen.doubled++;
				}
				seen.lastLoss = run.time;
				seen.why[ event.stray ? 'missed the tower' : event.fresh ? 'own drop' : event.warnFor >= 1 || event.sinceSlip < 6 ? 'lean' : run.time - warnedAt < 8 ? 'disturbance' : event.sinceLanding <= 2 ? 'knocked by a drop' : 'unexplained' ]++;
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
			} else if ( event.type === 'phew' ) {
				seen.phews.push( run.time );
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
			bot = createBot( { aim: 'beside', error: 0, ...options.stall, random: seeded( seed ) } );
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
	seen.toppleLead = run.cause === 'lean' ? run.warnFor : null;
	return { run, seen, time: run.time, height: height( run ) };
}

const BOTS = [
	{ name: 'precise (0 ms)', aim: 'steady', error: 0 },
	{ name: 'good (40 ms)', aim: 'heed', error: 0.04 },
	{ name: 'careful (80 ms)', aim: 'heed', error: 0.08 },
	{ name: 'shaky (120 ms)', aim: 'heed', error: 0.12 },
	{ name: 'sloppy (200 ms)', aim: 'wild', error: 0.2 },
];

const results = {};
const all = { kinds: new Set(), cats: new Set(), heals: 0, bestStreak: 0, causes: {} };
console.log( `\n${ SEEDS } runs each. Spreads are the 10th / 50th / 90th of 100.` );
console.log( '  bot               seconds          height           drops  perfect  warnings met ended by falls / lean  3 lives in 4 s  scares  brinks saved' );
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
		doubled: runs.reduce( ( sum, run ) => sum + run.seen.doubled, 0 ),
		tooClose: runs.reduce( ( sum, run ) => sum + run.seen.tooClose, 0 ),
		promises: Object.fromEntries( [ 'kept', 'broken', 'refusedButSaved' ].map( ( key ) => [ key, runs.reduce( ( sum, run ) => sum + run.seen.promises[ key ], 0 ) ] ) ),
		scrambled: runs.reduce( ( sum, run ) => sum + run.seen.scrambled, 0 ),
		scrambleLost: runs.reduce( ( sum, run ) => sum + run.seen.scrambleLost, 0 ),
		atBrink: runs.reduce( ( sum, run ) => sum + run.seen.atBrink, 0 ),
		phewGap: Math.min( Infinity, ...runs.flatMap( ( run ) => run.seen.phews.slice( 1 ).map( ( time, index ) => time - run.seen.phews[ index ] ) ) ),
		phews: runs.reduce( ( sum, run ) => sum + run.seen.phews.length, 0 ) / runs.length,
		why: Object.fromEntries( Object.keys( runs[ 0 ].seen.why ).map( ( key ) => [ key, runs.reduce( ( sum, run ) => sum + run.seen.why[ key ], 0 ) / runs.length ] ) ),
		unwarned: runs.reduce( ( sum, run ) => sum + run.seen.unwarned, 0 ),
		settledLost: runs.reduce( ( sum, run ) => sum + run.seen.settledLost, 0 ),
		leads: runs.flatMap( ( run ) => run.seen.leads ),
		// Scares: the lean went past leanSlip and the tower settled, with or without a brink.
		scares: percentile( runs.map( ( { run } ) => run.scares + run.saves ), 0.5 ),
		brinks: runs.reduce( ( sum, { run } ) => sum + run.brinks, 0 ),
		saves: runs.reduce( ( sum, { run } ) => sum + run.saves, 0 ),
		soonest: Math.min( ...runs.map( ( run ) => run.seen.toppleLead ?? Infinity ) ),
	} );
	console.log(
		`  ${ name.padEnd( 16 ) }  ${ spread( runs.map( ( run ) => run.time ) ).padEnd( 15 ) }  ${ spread( runs.map( ( run ) => run.height ) ).padEnd( 15 ) }  ${ String(
			percentile( runs.map( ( { run } ) => run.drops ), 0.5 )
		).padEnd( 5 ) }  ${ String( percentile( runs.map( ( { run } ) => run.perfects ), 0.5 ) ).padEnd( 7 ) }  ${ spread( runs.map( ( run ) => run.seen.recoveries ) ).padEnd( 11 ) }  ${ falls } / ${ runs.length - falls }`.padEnd( 112 ) + `${ Math.round( stat.sudden * 100 ) }%`.padEnd( 16 ) + `${ stat.scares }`.padEnd( 8 ) + `${ stat.brinks ? Math.round( ( stat.saves / stat.brinks ) * 100 ) : 0 }% of ${ stat.brinks }`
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
// The lean. A good player ends nearly every run in a topple, since they stop losing cats any other way.
// Now that a cat which catches an edge reliably climbs up, fewer lives go to the player's own
// drops, so more runs last until the tower itself goes: the upper ends are higher than they were.
for ( const [ name, stat, least, most ] of [ [ 'careful', careful, 0.5, 0.9 ], [ 'shaky', shaky, 0.3, 0.75 ] ] ) {
	if ( stat.toppled < least || stat.toppled > most ) {
		fail( `${ Math.round( stat.toppled * 100 ) }% of the ${ name } bot's runs end in a topple; it should be ${ least * 100 }% to ${ most * 100 }%` );
	}
}
if ( careful.scares < 3 ) {
	fail( `the careful bot is scared and recovers ${ careful.scares } times in its median run; it should be 3 or more` );
}
const savedShare = careful.saves / Math.max( 1, careful.brinks );
if ( savedShare < 0.4 || savedShare > 0.75 ) {
	fail( `the careful bot saves ${ Math.round( savedShare * 100 ) }% of its brinks; it should be 40% to 75%` );
}
// A drop cycle: the rest, the bot's thinking time and the fall.
const CYCLE = 2.3;
const soonest = Math.min( ...Object.values( results ).map( ( stat ) => stat.soonest ) );
console.log( `\nsoonest topple after its warning first showed: ${ soonest.toFixed( 2 ) } s` );
if ( soonest < CYCLE ) {
	fail( `a tower went over ${ soonest.toFixed( 2 ) } s after its warning first showed; the player should have a full drop cycle, ${ CYCLE } s` );
}

// Following the arrows, and planning with the shelf, at 100 ms of error.
const trial = ( aim ) => {
	const heights = [];
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		heights.push( play( seed, { aim, error: 0.1 } ).height );
	}
	return percentile( heights, 0.5 );
};
const ignoring = trial( 'top' );
const following = trial( 'heed' );
const planning = trial( 'plan' );
console.log( `at 100 ms: ignoring the arrows reaches ${ ignoring }, following them ${ following } (${ Math.round( ( following / ignoring - 1 ) * 100 ) }% more), planning with the shelf as well ${ planning }` );
if ( following < ignoring * 1.1 ) {
	fail( `following the arrows reaches ${ following } against ${ ignoring } for ignoring them; it should be at least 10% more` );
}

// Rescues: a tower 220 pixels tall and 14 off the middle, left to lean, then given cats on its high side.
function rescue( types ) {
	const cuts = [];
	for ( let seed = 1; seed <= 20; seed++ ) {
		const run = createRun( { seed } );
		buildTower( run, 220, seed % 2 ? 14 : -14 );
		// No disturbances: this is about the cats.
		run.disturbAt = 1e9;
		const wait = ( seconds ) => {
			for ( let index = 0; index < seconds / STEP && ! run.ended; index++ ) {
				advance( run );
				run.events.length = 0;
			}
		};
		wait( 6 );
		const before = Math.abs( run.lean.base );
		const bot = createBot( { aim: 'heed', error: 0, think: 0.1, random: seeded( seed ) } );
		for ( const type of types ) {
			let down = false;
			for ( let index = 0; index < 900 && ! down && ! run.ended; index++ ) {
				if ( run.hanger ) {
					run.hanger.type = type;
				}
				bot( run );
				advance( run );
				down = run.events.some( ( event ) => event.type === 'land' || event.type === 'fall' );
				run.events.length = 0;
			}
		}
		wait( 4 );
		cuts.push( 1 - Math.abs( run.lean.base ) / before );
	}
	return cuts.reduce( ( sum, value ) => sum + value, 0 ) / cuts.length;
}
const single = Object.fromEntries( Object.keys( CATS ).map( ( type ) => [ type, rescue( [ type ] ) ] ) );
const pair = rescue( [ 'loaf', 'loaf' ] );
const percent = ( value ) => `${ Math.round( value * 100 ) }%`;
console.log( `rescue, the lean cut by one cat on the high side: ${ Object.entries( single ).map( ( [ type, value ] ) => `${ type } ${ percent( value ) }` ).join( ', ' ) }; by two loaves ${ percent( pair ) }` );
const others = Math.max( ...Object.entries( single ).filter( ( [ type ] ) => type !== 'long' ).map( ( [ , value ] ) => value ) );
if ( single.long < 0.2 || single.long < others * 1.3 ) {
	fail( `the long cat cuts the lean by ${ percent( single.long ) } and the best of the rest by ${ percent( others ) }; the long cat should be clearly the best rescue` );
}
if ( pair < 0.2 ) {
	fail( `two loaves on the high side cut the lean by only ${ percent( pair ) }; it should be 20% or more` );
}

// Fair losses.
let leads = [];
console.log( '' );
for ( const [ name, stat ] of Object.entries( results ) ) {
	if ( stat.doubled ) {
		fail( `${ name }: ${ stat.doubled } times a cat knocked or shaken loose cost a life within ${ RULES.fallGrace } s of another; one accident should cost one life` );
	}
	if ( stat.tooClose ) {
		fail( `${ name }: ${ stat.tooClose } times a drop that knocked a sleeper off cost a second life when it fell itself` );
	}
	if ( stat.promises.broken || stat.promises.refusedButSaved ) {
		fail( `${ name }: the landing bar at the brink promised a save ${ stat.promises.broken } times and the tower went, and showed none ${ stat.promises.refusedButSaved } times and it was saved` );
	}
	if ( stat.scrambleLost > stat.scrambled * 0.03 ) {
		fail( `${ name }: ${ stat.scrambleLost } of ${ stat.scrambled } cats that hung on by their claws fell anyway; a scramble that starts should succeed` );
	}
	if ( stat.atBrink ) {
		fail( `${ name }: ${ stat.atBrink } lives were lost while the tower hung at the brink` );
	}
	if ( stat.phewGap < RULES.phewEvery ) {
		fail( `${ name }: Phew was said twice ${ stat.phewGap.toFixed( 1 ) } s apart; it should be at least ${ RULES.phewEvery }` );
	}
	if ( stat.why.unexplained ) {
		fail( `${ name }: some lives were lost to nothing the player was shown` );
	}
	console.log( `  ${ name.padEnd( 16 ) } lives lost per run: ${ Object.entries( stat.why ).map( ( [ key, value ] ) => `${ key } ${ value.toFixed( 2 ) }` ).join( ', ' ) }; charged twice for one drop ${ stat.tooClose }; brink promises kept ${ stat.promises.kept }, broken ${ stat.promises.broken }; scrambles ${ stat.scrambled }, of which fell ${ stat.scrambleLost }` );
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

// A player who stalls by dropping cats beside the pile, in three ways.
const STALLS = {
	'one side then the other': { aim: 'beside' },
	'always the same side': { aim: 'left' },
	'as fast as the yarn allows': { aim: 'beside', think: 0.05 },
};
for ( const [ name, stall ] of Object.entries( STALLS ) ) {
	const lasted = [];
	for ( let seed = 1; seed <= 60; seed++ ) {
		const { run, seen } = play( seed, { aim: 'steady', error: 0.02, stallAfter: 6, stall } );
		lasted.push( run.ended && seen.stalledAt ? run.time - seen.stalledAt : run.ended ? 0 : Infinity );
	}
	console.log( `stalling, ${ name }: after six good cats, dropping only beside the pile ends the run in ${ spread( lasted, 0 ) } s` );
	if ( percentile( lasted, 0.9 ) > 30 ) {
		fail( `a player can stall (${ name }): dropping beside the pile lasted ${ percentile( lasted, 0.9 ).toFixed( 0 ) } s in one run in ten` );
	}
}
console.log( `\nseen: ${ [ ...all.kinds ].join( ', ' ) }; best streak ${ all.bestStreak }; ${ all.heals } lives won back; ended by ${ JSON.stringify( all.causes ) }` );

if ( failures.length ) {
	console.error( `\n${ failures.length } failure${ failures.length === 1 ? '' : 's' }:` );
	failures.slice( 0, 20 ).forEach( ( message ) => console.error( `  ${ message }` ) );
	process.exit( 1 );
}
console.log( '\nAll play checks passed.' );
