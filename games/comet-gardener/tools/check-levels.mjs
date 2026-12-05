/**
 * Plays Comet Gardener headless and checks that it is fair, that every level
 * can be finished by a thumb, and that a sitting comes out the length it should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/comet-gardener/tools/check-levels.mjs
 *
 * It runs the real simulation (sim.js), the real levels (levels.js) and
 * players made of numbers (bot.js), and fails if any of these does not hold.
 * A level that fails can be watched: open ?debug=1&level=G-N, where G is the
 * garden and N the place in it, and add &autoplay=1&bot=NAME for a bot.
 *
 *   1. The same level and the same shots give the same flight, to the last
 *      bit, and sine and cosine are worked out without Math.sin.
 *   2. The dotted preview is the flight: for every step it shows, the seed is
 *      at exactly that spot, and looking ahead leaves the level untouched.
 *   3. Every level can be finished with no seed wasted, by a route found by
 *      the solver and then flown for real, where each shot still lands with
 *      the aim up to TOLERANCE_DEGREES off either way and the power up to
 *      TOLERANCE_POWER off. So no level asks for a pixel-perfect shot.
 *   4. No blind alleys: nowhere a player can get to, by any shot at all, is
 *      a place the level cannot be finished from.
 *   5. Levels are built as the brief says: three rocks on the first, four to
 *      seven after, seeds for every bare rock and two or three to spare, the
 *      preview never longer than the level before, bodies inside the garden
 *      and clear of each other's rings, and at least three special bodies met.
 *   6. There is something to decide: on every level the route has standpoints
 *      with two or more rocks in steady reach, and on at least DECIDE_SHARE
 *      of grown levels a perfect thumb that only throws straight at the
 *      nearest rock wastes a seed.
 *   7. Sloppy, average and sharp players get the results they should (see
 *      TARGETS), an average sitting is SITTING seconds long, and no level is
 *      a trap for the eye: the average player, who aims by the dotted preview
 *      alone, clears every level first try at least NO_TRAP of the time.
 *   8. A flight always ends, tricks give a seed back and never more seeds
 *      than the level began with, a level tried again gets one more seed
 *      that earns no star, and nothing throws whatever is thrown.
 *
 * To see that the check can fail, break a rule on purpose:
 *
 *   --break=drift     square roots come out a hair different each time
 *   --break=preview   the seed is thrown a touch harder than the preview showed
 *   --break=tight     a level is slipped in whose last rock is a speck far away
 *   --break=alley     a level with a blind alley is slipped in
 *   --break=seeds     a level is given fewer seeds than it has bare rocks
 *   --break=orbit     a seed is let fly for ever
 *
 * Each of those must end with failures and exit code 1.
 */

import { STEP, FIELD, SEED, ANGLES, POWERS, TOLERANCE, MOON, LEVELS_PER_GARDEN, MERCY, cosOf, sinOf, seeded, starsFor } from '../rules.js';
import { createRun, launch, advance, settleShot, previewPath, placeMoons, starsOf } from '../sim.js';
import { levelAt, generate, GARDEN_COUNT, MADE } from '../levels.js';
import { solve, verifyRoute } from '../solver.js';
import { createBot, playLevel, PROFILES } from '../bot.js';

/* The promises, written out here so that changing rules.js cannot quietly weaken them. */
const TOLERANCE_DEGREES = 2;
const TOLERANCE_POWER = 4; // percent of full power
const LONGEST_FLIGHT = 8; // seconds
const DECIDE_SHARE = 0.6;
// An average sitting: a garden of eight levels, in seconds.
const SITTING = [ 180, 300 ];
/*
 * What each player should manage. `first` is the share of levels cleared at
 * the first try; `stars` the mean stars for a level, between these two;
 * `longest` the most seconds a sitting may take.
 */
const TARGETS = {
	sharp: { first: 0.95, stars: [ 2.7, 3 ], longest: 300 },
	average: { first: 0.8, stars: [ 2, 2.8 ], longest: 330 },
	sloppy: { first: 0.5, stars: [ 1.3, 2.4 ], longest: 480 },
};
// Seconds a player looks at the strip after a level, and after running out.
const CLEAR_PAUSE = 2.5;
const FAIL_PAUSE = 2;
// And the seconds a player looks a new level over before the first throw.
const FIRST_LOOK = 2.5;
// No level is a trap for the eye: the average player clears each one first try at least this often.
const NO_TRAP = 0.65;

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const SITTINGS = Number( args.sittings ) || 25;
const BREAKS = [ 'drift', 'preview', 'tight', 'alley', 'seeds', 'orbit' ];
if ( args.break && ! BREAKS.includes( args.break ) ) {
	console.error( `Unknown --break=${ args.break }` );
	process.exit( 2 );
}

let failures = 0;
const kinds = new Map();
/** Counts a failure under its kind: the message with its names and numbers taken out. */
const fail = ( message ) => {
	failures++;
	const kind = message.replace( /^level [\w-]+: /, '' ).replace( /-?\d+(\.\d+)?/g, 'N' );
	const seen = kinds.get( kind ) || { count: 0, first: message };
	seen.count++;
	kinds.set( kind, seen );
};

if ( TOLERANCE.angle / 2 !== TOLERANCE_DEGREES || ( TOLERANCE.power / POWERS ) * 100 !== TOLERANCE_POWER ) {
	fail( `the solver's tolerance is ${ TOLERANCE.angle / 2 } degrees and ${ ( TOLERANCE.power / POWERS ) * 100 }% power, not ${ TOLERANCE_DEGREES } and ${ TOLERANCE_POWER }` );
}

/* Every level in the game, in order. */
const levels = [];
for ( let garden = 0; garden < GARDEN_COUNT; garden++ ) {
	for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
		levels.push( levelAt( garden, index ) );
	}
}

if ( args.break === 'drift' ) {
	const root = Math.sqrt;
	Math.sqrt = ( value ) => root( value ) * ( 1 + ( Math.random() - 0.5 ) * 1e-12 );
} else if ( args.break === 'tight' ) {
	// The first level, with its far rock shrunk to a speck with almost no pull.
	const bodies = MADE[ 0 ].bodies.map( ( body ) => ( { ...body } ) );
	bodies[ 2 ] = { kind: 'rock', x: 150, y: 40, r: 2, ring: 4 };
	levels.push( { ...MADE[ 0 ], bodies, id: 'tight', garden: 0, index: 0, made: true } );
} else if ( args.break === 'alley' ) {
	// The first grown level that has a blind alley in it.
	for ( let seed = 1; seed < 400; seed++ ) {
		const level = generate( seed, 2, 5 );
		if ( level && solve( createRun( level ) ).deadEnds ) {
			levels.push( { ...level, id: 'alley', garden: 2, index: 5, made: false } );
			break;
		}
	}
	if ( levels[ levels.length - 1 ].id !== 'alley' ) {
		console.error( 'Could not grow a level with a blind alley to slip in.' );
		process.exit( 2 );
	}
} else if ( args.break === 'seeds' ) {
	levels[ 5 ] = { ...levels[ 5 ], spares: -1 };
} else if ( args.break === 'orbit' ) {
	SEED.life = 1e9;
	SEED.stall = 0;
}

/** A level's flight log: every position of every seed of a fixed list of shots. */
function flightLog( level, shots ) {
	const run = createRun( level );
	const log = [];
	for ( const [ angle, power ] of shots ) {
		if ( ! launch( run, angle, power ) ) {
			break;
		}
		// Capped, so a seed that never lands is reported below rather than hanging the check.
		for ( let steps = 0; steps < 3000 && ( run.mode === 'flight' || run.mode === 'settle' ); steps++ ) {
			advance( run );
			log.push( run.flight.x, run.flight.y, run.flight.vx, run.flight.vy );
			for ( const moon of run.moons ) {
				log.push( moon.x, moon.y );
			}
		}
		log.push( run.home, run.seeds, run.bare );
	}
	return log;
}

/* 1. Determinism. */
{
	let worst = 0;
	for ( let angle = 0; angle < ANGLES; angle++ ) {
		worst = Math.max( worst, Math.abs( cosOf( angle ) - Math.cos( ( angle / ANGLES ) * Math.PI * 2 ) ), Math.abs( sinOf( angle ) - Math.sin( ( angle / ANGLES ) * Math.PI * 2 ) ) );
		if ( cosOf( angle ) !== -cosOf( angle + ANGLES / 2 ) || sinOf( angle ) !== cosOf( angle - ANGLES / 4 ) ) {
			fail( `the angle table is not symmetric at ${ angle }` );
		}
	}
	if ( worst > 1e-8 ) {
		fail( `the angle table is ${ worst } away from true sine and cosine` );
	}
	let flights = 0;
	for ( const level of levels ) {
		const random = seeded( 7 );
		const shots = Array.from( { length: 12 }, () => [ Math.floor( random() * ANGLES ), Math.floor( random() * ( POWERS + 1 ) ) ] );
		const one = flightLog( level, shots );
		const two = flightLog( level, shots );
		flights += shots.length;
		if ( one.length !== two.length || one.some( ( value, at ) => value !== two[ at ] ) ) {
			fail( `level ${ level.id }: the same shots flew two different ways` );
		}
	}
	console.log( `determinism: ${ flights } flights flown twice, bit for bit the same; angle table within ${ worst.toExponential( 1 ) } of true` );
}

/* 2. The preview is the flight. */
{
	let compared = 0;
	let steps = 0;
	for ( const level of levels ) {
		const random = seeded( 11 );
		const run = createRun( level );
		for ( let shot = 0; shot < 40 && run.mode === 'aim'; shot++ ) {
			const angle = Math.floor( random() * ANGLES );
			const power = Math.floor( random() * ( POWERS + 1 ) );
			const before = JSON.stringify( run.bodies.map( ( body ) => [ body.x, body.y, body.bloomed ] ) ) + run.seeds + run.home + run.station;
			const shown = previewPath( run, angle, power );
			const after = JSON.stringify( run.bodies.map( ( body ) => [ body.x, body.y, body.bloomed ] ) ) + run.seeds + run.home + run.station;
			if ( before !== after ) {
				fail( `level ${ level.id }: looking ahead changed the level` );
			}
			if ( shown.length / 2 > run.preview ) {
				fail( `level ${ level.id }: the preview shows ${ shown.length / 2 } steps, more than its ${ run.preview }` );
			}
			if ( args.break === 'preview' ) {
				SEED.slow += 0.5;
			}
			launch( run, angle, power );
			let wrong = false;
			for ( let step = 0; step < shown.length / 2; step++ ) {
				advance( run );
				steps++;
				if ( run.flight.x !== shown[ step * 2 ] || run.flight.y !== shown[ step * 2 + 1 ] ) {
					wrong = true;
				}
			}
			if ( wrong ) {
				fail( `level ${ level.id }: a seed thrown at ${ angle / 2 } degrees, power ${ power }, left the path the preview showed` );
			}
			if ( shown.length / 2 < run.preview && run.mode === 'flight' ) {
				// A preview that stops short says the flight ends there.
				advance( run );
				if ( run.mode === 'flight' ) {
					fail( `level ${ level.id }: the preview stopped after ${ shown.length / 2 } steps but the seed flew on` );
				}
			}
			if ( args.break === 'preview' ) {
				SEED.slow -= 0.5;
			}
			settleShot( run );
			compared++;
		}
	}
	console.log( `preview: ${ compared } shots, ${ steps } steps, each one where the dots said` );
}

/* 3 to 6. Each level: built right, a steady way through, no blind alleys, something to decide. */
const solved = new Map();
{
	const met = new Set();
	let tightest = 99;
	let longest = 0;
	let naiveWastes = 0;
	let grown = 0;
	for ( const level of levels ) {
		const run = createRun( level );
		const blooming = run.bodies.filter( ( body ) => body.blooms ).length;
		for ( const body of run.bodies ) {
			if ( body.kind !== 'rock' ) {
				met.add( body.kind );
			}
			if ( body.orbit ) {
				met.add( 'moonlet' );
			}
		}
		/* 5. Built as the brief says. */
		const first = level.garden === 0 && level.index === 0;
		if ( first ? blooming !== 3 : blooming < 4 || blooming > 7 ) {
			fail( `level ${ level.id }: ${ blooming } rocks to bloom` );
		}
		if ( run.seeds !== run.bare + level.spares || level.spares < 2 || level.spares > 3 ) {
			fail( `level ${ level.id }: ${ run.seeds } seeds for ${ run.bare } bare rocks, ${ level.spares } to spare` );
		}
		if ( level.index > 0 && level.preview > levelAt( level.garden, level.index - 1 ).preview ) {
			fail( `level ${ level.id }: a longer preview than the level before` );
		}
		for ( let station = 0; station < ( run.moons.length ? MOON.stations : 1 ); station++ ) {
			placeMoons( run, station, 0 );
			for ( const body of run.bodies ) {
				if ( body.x < body.r + 2 || body.x > FIELD.width - body.r - 2 || body.y < body.r + 2 || body.y > FIELD.height - body.r - 2 ) {
					fail( `level ${ level.id }: a ${ body.kind } pokes out of the garden` );
				}
				for ( const other of run.bodies ) {
					// A moonlet may pass through its own rock's ring; nothing else sits in a ring.
					// A moonlet's lap takes it through rings; it must only keep clear of the bodies themselves.
					const gap = body.orbit || other.orbit ? body.r + other.r + 5 : Math.max( body.ring + other.r, other.ring + body.r );
					if ( other.index > body.index && Math.hypot( body.x - other.x, body.y - other.y ) < gap ) {
						fail( `level ${ level.id }: bodies ${ body.index } and ${ other.index } sit inside each other's rings` );
					}
				}
			}
		}
		placeMoons( run, 0, 0 );

		/* 3. A steady way through, flown for real. */
		const answer = solve( run );
		solved.set( level.id, answer );
		if ( ! answer.solvable ) {
			fail( `level ${ level.id }: no way through by steady shots` );
			continue;
		}
		if ( answer.route.length !== run.bare ) {
			fail( `level ${ level.id }: the route takes ${ answer.route.length } seeds for ${ run.bare } rocks` );
		}
		for ( const problem of verifyRoute( level, answer.route ) ) {
			fail( `level ${ level.id }: ${ problem }` );
		}
		tightest = Math.min( tightest, answer.margin );
		for ( const shot of answer.route ) {
			const fresh = createRun( level );
			for ( const earlier of answer.route ) {
				if ( earlier === shot ) {
					break;
				}
				launch( fresh, earlier.angle, earlier.power );
				settleShot( fresh );
			}
			launch( fresh, shot.angle, shot.power );
			const from = fresh.stats.steps;
			while ( fresh.mode === 'flight' && fresh.stats.steps - from < 3000 ) {
				advance( fresh );
			}
			longest = Math.max( longest, ( fresh.stats.steps - from ) * STEP );
		}
		/* 4. No blind alleys. */
		if ( answer.deadEnds ) {
			fail( `level ${ level.id }: ${ answer.deadEnds } of ${ answer.states } places a player can reach are blind alleys` );
		}
		/* 6. Something to decide. */
		if ( ! level.made && answer.forks < 2 ) {
			fail( `level ${ level.id }: only ${ answer.forks } standpoints on the route offer a choice` );
		}
		if ( ! level.made && level.index >= 2 ) {
			grown++;
			const naive = createRun( level );
			playLevel( naive, createBot( PROFILES.naive, () => 0.5 ), PROFILES.naive );
			if ( naive.mode !== 'won' || naive.stats.misses > 0 ) {
				naiveWastes++;
			}
		}
	}
	const special = [ ...met ];
	if ( special.length < 3 ) {
		fail( `only ${ special.length } kinds of special body are met: ${ special.join( ', ' ) }` );
	}
	if ( grown && naiveWastes / grown < DECIDE_SHARE ) {
		fail( `throwing straight at the nearest rock wastes a seed on only ${ naiveWastes } of ${ grown } grown levels` );
	}
	console.log( `levels: ${ levels.length } checked; special bodies met: ${ special.join( ', ' ) }` );
	console.log( `routes: every level has a no-waste route that holds with the aim ${ TOLERANCE_DEGREES } degrees and the power ${ TOLERANCE_POWER }% off; tightest slack ${ tightest } grid squares; longest flight on a route ${ longest.toFixed( 1 ) }s` );
	console.log( `decisions: straight-at-the-nearest wastes a seed on ${ naiveWastes } of ${ grown } grown levels from the third place on` );
}

/* 8. Flights end, seeds add up, nothing throws. */
{
	let flights = 0;
	let longest = 0;
	try {
		for ( const level of levels ) {
			const random = seeded( 23 );
			for ( let game = 0; game < 6; game++ ) {
				const run = createRun( level, game % 3 );
				while ( run.mode === 'aim' ) {
					launch( run, Math.floor( random() * ANGLES ), Math.floor( random() * ( POWERS + 1 ) ) );
					let steps = 0;
					while ( run.mode === 'flight' && steps < 3000 ) {
						advance( run );
						steps++;
					}
					flights++;
					longest = Math.max( longest, steps * STEP );
					if ( run.mode === 'flight' ) {
						fail( `level ${ level.id }: a seed was still flying after ${ steps * STEP } seconds` );
						break;
					}
					settleShot( run );
					if ( run.seeds > run.total || run.seeds < 0 ) {
						fail( `level ${ level.id }: ${ run.seeds } seeds in hand of ${ run.total }` );
					}
					// Read like the game does on some levels, never on others.
					if ( game % 2 ) {
						run.events.length = 0;
					} else if ( run.events.length > 400 ) {
						fail( `level ${ level.id }: ${ run.events.length } unread events piled up` );
					}
				}
				if ( run.mode === 'won' && run.events.length && game % 2 === 0 ) {
					const won = run.events.find( ( event ) => event.type === 'won' );
					if ( ! won || won.stars !== starsFor( Math.max( 0, run.seeds - run.extra ), run.spares ) || won.stars < 1 || won.stars > 3 ) {
						fail( `level ${ level.id }: a win without its stars` );
					}
				}
			}
		}
		if ( longest > LONGEST_FLIGHT + STEP ) {
			fail( `a seed flew for ${ longest.toFixed( 2 ) } seconds, longer than ${ LONGEST_FLIGHT }` );
		}
		console.log( `fuzz: ${ flights } random throws without an error; the longest flew ${ longest.toFixed( 1 ) }s` );
	} catch ( error ) {
		fail( `random throws threw: ${ error.stack }` );
	}
}

/* 7. Players made of numbers. */
if ( ! args.break ) {
	const rows = [];
	const results = {};
	for ( const name of [ 'sloppy', 'average', 'sharp' ] ) {
		const profile = PROFILES[ name ];
		const tally = { levels: 0, first: 0, tries: 0, fails: 0, seeds: 0, stars: 0, tricks: 0, times: [], stuck: 0, byGarden: [], firstBy: new Map() };
		for ( let garden = 0; garden < GARDEN_COUNT; garden++ ) {
			let gardenStars = 0;
			for ( let sitting = 0; sitting < SITTINGS; sitting++ ) {
				const bot = createBot( profile, seeded( 1000 * garden + sitting + 1 ) );
				let seconds = 0;
				for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
					const level = levels[ garden * LEVELS_PER_GARDEN + index ];
					tally.levels++;
					seconds += FIRST_LOOK;
					for ( let attempt = 1; ; attempt++ ) {
						// Each try after running out comes with one more seed, as in the game.
						const run = createRun( level, Math.min( MERCY, attempt - 1 ) );
						const played = playLevel( run, bot, profile );
						seconds += played.seconds;
						tally.tries++;
						tally.seeds += played.shots;
						tally.tricks += run.stats.tricks;
						if ( run.mode === 'won' ) {
							seconds += CLEAR_PAUSE;
							tally.stars += starsOf( run );
							gardenStars += starsOf( run );
							if ( attempt === 1 ) {
								tally.first++;
								tally.firstBy.set( level.id, ( tally.firstBy.get( level.id ) || 0 ) + 1 );
							}
							break;
						}
						seconds += FAIL_PAUSE;
						tally.fails++;
						if ( attempt >= 12 ) {
							tally.stuck++;
							break;
						}
					}
				}
				tally.times.push( seconds );
			}
			tally.byGarden.push( ( gardenStars / SITTINGS ).toFixed( 1 ) );
		}
		tally.times.sort( ( one, other ) => one - other );
		const median = tally.times[ Math.floor( tally.times.length / 2 ) ];
		const result = { first: tally.first / tally.levels, stars: tally.stars / tally.levels, median, longest: tally.times[ tally.times.length - 1 ], shortest: tally.times[ 0 ] };
		results[ name ] = result;
		rows.push( {
			player: name,
			'first try': `${ ( result.first * 100 ).toFixed( 0 ) }%`,
			'out of seeds': `${ ( ( tally.fails / tally.tries ) * 100 ).toFixed( 0 ) }%`,
			'seeds a level': ( tally.seeds / tally.levels ).toFixed( 1 ),
			'stars a level': result.stars.toFixed( 2 ),
			'stars by garden': tally.byGarden.join( ' ' ),
			'tricks a sitting': ( tally.tricks / ( SITTINGS * GARDEN_COUNT ) ).toFixed( 1 ),
			'sitting (s)': `${ result.shortest.toFixed( 0 ) } / ${ median.toFixed( 0 ) } / ${ result.longest.toFixed( 0 ) }`,
		} );
		const target = TARGETS[ name ];
		if ( result.first < target.first ) {
			fail( `the ${ name } player clears ${ ( result.first * 100 ).toFixed( 0 ) }% of levels first try, under ${ target.first * 100 }%` );
		}
		if ( result.stars < target.stars[ 0 ] || result.stars > target.stars[ 1 ] ) {
			fail( `the ${ name } player earns ${ result.stars.toFixed( 2 ) } stars a level, outside ${ target.stars[ 0 ] } to ${ target.stars[ 1 ] }` );
		}
		if ( result.longest > target.longest ) {
			fail( `the ${ name } player's longest sitting is ${ result.longest.toFixed( 0 ) }s, over ${ target.longest }s` );
		}
		if ( name === 'average' ) {
			let worst = { share: 1, id: '' };
			for ( const level of levels ) {
				const share = ( tally.firstBy.get( level.id ) || 0 ) / SITTINGS;
				if ( share < worst.share ) {
					worst = { share, id: level.id };
				}
				if ( share < NO_TRAP ) {
					fail( `level ${ level.id }: the average player clears it first try only ${ ( share * 100 ).toFixed( 0 ) }% of the time` );
				}
			}
			console.log( `traps: the level hardest on the average player is ${ worst.id }, cleared first try ${ ( worst.share * 100 ).toFixed( 0 ) }% of the time` );
		}
		if ( tally.stuck ) {
			fail( `the ${ name } player gave up on a level ${ tally.stuck } times` );
		}
	}
	console.log( `\nplayers: ${ SITTINGS } sittings of each garden, ${ GARDEN_COUNT } gardens (sitting: shortest / median / longest)` );
	console.table( rows );
	if ( results.average.median < SITTING[ 0 ] || results.average.median > SITTING[ 1 ] ) {
		fail( `an average sitting is ${ results.average.median.toFixed( 0 ) }s, outside ${ SITTING[ 0 ] } to ${ SITTING[ 1 ] }s` );
	}
	if ( ! ( results.sharp.stars > results.average.stars && results.average.stars > results.sloppy.stars ) ) {
		fail( 'a steadier thumb does not earn more stars' );
	}
}

if ( failures ) {
	console.error( `\n${ failures } failures, of ${ kinds.size } kinds:` );
	for ( const [ kind, seen ] of [ ...kinds ].sort( ( one, other ) => other[ 1 ].count - one[ 1 ].count ) ) {
		console.error( `${ String( seen.count ).padStart( 6 ) } x ${ kind }\n         first: ${ seen.first }` );
	}
}
console.log( failures ? `\n${ failures } failures` : '\nAll checks passed.' );
if ( args.break ) {
	console.log( failures ? `--break=${ args.break } was caught, as it should be.` : `--break=${ args.break } was NOT caught: the check is too weak.` );
}
process.exit( failures ? 1 : 0 );
