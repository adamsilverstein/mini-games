/**
 * Plays Comet Gardener headless and checks that it is fair, that every level
 * can be finished by a thumb, that the bend is the game, and that a sitting
 * comes out the length it should.
 *
 * Run from the repository root, Node 22 (it takes about two minutes):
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
 *   4. No alley is blind. An alley is a place a player can get to, by any
 *      shot, that has no slack: with the moonlets where they are, the level
 *      cannot be finished from it by steady shots without throwing away more
 *      seeds, waiting for a moonlet, than the level has to spare.
 *        - In the first garden there are no alleys at all.
 *        - After it, at most ALLEY_SHARE of the places a player can get to
 *          in any one level are alleys.
 *        - No level begins in an alley, and the first seed cannot land in
 *          one by any throw the sling can make: every angle and every
 *          power is flown here, not only the solver's grid.
 *        - Everywhere else there is slack, and it is flown: at every place
 *          that is not an alley, the steady shot the solver counts on blooms
 *          its rock with the aim and the power off, after no more seeds
 *          thrown away than the level has to spare, and lands the gardener
 *          somewhere that is not an alley either.
 *        - The game's marks are right both ways. Its list of alleys
 *          (proved.js) has every alley worked out here and nothing else,
 *          and so has its list of the alleys no shot at all leads on from.
 *          And what it draws for a throw (solver.js, lookAhead) is held to
 *          flights flown here from scratch: every rock it links from the
 *          rock aimed at can be bloomed from there by a throw that holds
 *          with aim and power off, no rock it leaves out can, and its cross
 *          is there if and only if the landing is an alley.
 *   5. Levels are built as the brief says: three rocks on the first, four to
 *      seven after, seeds for every bare rock and two or three to spare (two
 *      in the later half of the last two gardens), the preview never longer
 *      than the level before and by the end under half what it began as,
 *      bodies inside the garden and clear of each other, at least three
 *      special bodies met, and no two levels with the same bodies.
 *   6. There is something to decide: on every grown level the route has
 *      standpoints with two or more rocks in steady reach, and on at least
 *      DECIDE_SHARE of grown levels a perfect thumb that only throws straight
 *      at the nearest rock wastes a seed.
 *   7. Sloppy, average and sharp players get the results they should (see
 *      TARGETS), an average sitting is SITTING seconds long, and no level is
 *      a trap for the eye: the average player, who aims by the dotted preview
 *      alone, clears every level first try at least NO_TRAP of the time.
 *   8. A flight always ends, even one that ends as it bounces off ice; tricks
 *      give a seed back and never more seeds than the level began with;
 *      three stars mean no seed was lost; a level finished on a seed given
 *      after running out earns one star; and nothing throws whatever is thrown.
 *   9. Orbits are easy. Over every shot on the solver's grid from every rock
 *      of every level, of those that land on a bare rock at least LAP_SHARE
 *      lap a body first and at least BEND_SHARE come in heading more than a
 *      quarter turn from the way they were thrown; no more than LIMIT_SHARE
 *      of all flights end by the 8 second limit; and the average player
 *      lands a trick on at least TRICK_SHARE of its blooms.
 *  10. The bend is the answer. Every level that is meant to have a swing
 *      rock (levels.js, wantsSwing) has one: a rock a dead-straight throw
 *      can reach from at most TUCKED_FROM other rocks, and that is out of
 *      straight reach from at least SWING_SHARE of them; on 1-4 it can be
 *      reached straight from none. From the fourth level on, at least
 *      TUCKED_SHARE of levels have such a rock; and at the standpoints the
 *      average player stands at, a dead-straight throw at the nearest bare
 *      rock blooms less than STRAIGHT_SHARE of the time.
 *  11. It gets harder. The sloppy player's stars for a garden fall with each
 *      garden, by GARDEN_DROP or more from the first to the last; the level
 *      the average player finds hardest is in the last garden; and after the
 *      first garden no garden opens with a level the sloppy player always
 *      clears clean (FIRST_NOT_FREE).
 *  12. A trick shown is a trick had. The game shows a player who has never
 *      landed a trick a throw that is one (solver.js, trickOnOffer),
 *      wherever one is to be had. On the steady route through the first
 *      garden such a throw is on offer by level LESSON_BY at the latest;
 *      and every throw it offers along every level's steady route, flown
 *      for real with the aim and the power a grid square off each way,
 *      blooms its rock with a swing or a lap every time.
 *
 * To see that the check can fail, break a rule on purpose:
 *
 *   --break=drift     square roots come out a hair different each time
 *   --break=preview   the seed is thrown a touch harder than the preview showed
 *   --break=tight     a level is slipped in whose last rock is a speck far away
 *   --break=alley     a level riddled with alleys is slipped in
 *   --break=marks     the game's list of alleys loses an entry
 *   --break=extra     the game's list of alleys gains a place that is not one
 *   --break=links     the game's look ahead forgets a rock it should link
 *   --break=first     a level is slipped in whose first seed can land in an alley
 *   --break=seeds     a level is given fewer seeds than it has bare rocks
 *   --break=stars     stars go by seeds in hand alone, as they once did
 *   --break=forever   a seed is let fly for ever
 *   --break=laps      a bare rock's air no longer catches a seed, so nothing orbits
 *   --break=straight  clouds and pebbles lose their pull, so the straight throw works
 *   --break=curve     the first and last gardens change places
 *   --break=offer     a swing must turn right round and a lap go round 25 times, so the early tricks go
 *
 * Each of those must end with failures and exit code 1.
 */

import { STEP, FIELD, SEED, KINDS, ANGLES, POWERS, TOLERANCE, MOON, TRICK, LEVELS_PER_GARDEN, cosOf, sinOf, seeded } from '../rules.js';
import { createRun, launch, advance, settleShot, previewPath, placeMoons, makeSeed, throwSeed, flyStep, bentOf, starsOf, takeMercy, FLYING, HIT, TIRED } from '../sim.js';
import { levelAt, generate, leastGap, wantsSwing, GARDEN_COUNT, MADE, SHAPED, STRANDS, LOST } from '../levels.js';
import { solve, verifyRoute, straightReach, swingRock, firstLandings, lookAhead, trickOnOffer, plannerFor, placeKey, GRID, shotAngle, shotPower } from '../solver.js';
import { createBot, playLevel, PROFILES } from '../bot.js';
import { playSittings, straightShare } from './measure.mjs';

/* The promises, written out here so that changing rules.js cannot quietly weaken them. */
const TOLERANCE_DEGREES = 2;
const TOLERANCE_POWER = 4; // percent of full power
const LONGEST_FLIGHT = 8; // seconds
const DECIDE_SHARE = 0.6;
const ALLEY_SHARE = 0.15;
const LAP_SHARE = 0.05;
const BEND_SHARE = 0.25;
const LIMIT_SHARE = 0.01;
const TRICK_SHARE = 0.15;
const TUCKED_SHARE = 0.5;
const TUCKED_FROM = 1;
const SWING_SHARE = 0.5;
// The level of the first garden by which the steady route has come to a trick the game can show.
const LESSON_BY = 4;
const STRAIGHT_SHARE = 0.5;
// Stars, of the 24 in a garden.
const GARDEN_DROP = 2;
// Mean stars a level; three would be clean every time.
const FIRST_NOT_FREE = 2.8;
// An average sitting: a garden of eight levels, in seconds.
const SITTING = [ 180, 300 ];
/*
 * What each player should manage. `first` is the share of levels cleared at
 * the first try; `stars` the mean stars for a level, between these two;
 * `longest` the most seconds a sitting may take.
 */
const TARGETS = {
	sharp: { first: 0.95, stars: [ 2.7, 3 ], longest: 300 },
	average: { first: 0.8, stars: [ 2, 2.8 ], longest: 300 },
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
const BREAKS = [ 'drift', 'preview', 'tight', 'alley', 'marks', 'extra', 'links', 'first', 'seeds', 'stars', 'forever', 'laps', 'straight', 'curve', 'offer' ];
if ( args.break && ! BREAKS.includes( args.break ) ) {
	console.error( `Unknown --break=${ args.break }` );
	process.exit( 2 );
}
// The sabotages that are caught by playing, so the players must still be run.
const PLAYED = [ 'straight', 'curve' ];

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
const percent = ( share ) => `${ ( share * 100 ).toFixed( 1 ) }%`;

if ( TOLERANCE.angle / 2 !== TOLERANCE_DEGREES || ( TOLERANCE.power / POWERS ) * 100 !== TOLERANCE_POWER ) {
	fail( `the solver's tolerance is ${ TOLERANCE.angle / 2 } degrees and ${ ( TOLERANCE.power / POWERS ) * 100 }% power, not ${ TOLERANCE_DEGREES } and ${ TOLERANCE_POWER }` );
}

if ( args.break === 'laps' ) {
	KINDS.rock.settle = 0;
	KINDS.ice.settle = 0;
} else if ( args.break === 'offer' ) {
	TRICK.swing = -0.99;
	TRICK.orbit = 99;
} else if ( args.break === 'straight' ) {
	KINDS.puff.mass = () => 0;
	KINDS.pebble.mass = () => 0;
}

/* Every level in the game, in order. */
const levels = [];
for ( let garden = 0; garden < GARDEN_COUNT; garden++ ) {
	for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
		levels.push( levelAt( garden, index ) );
	}
}
const marks = Object.fromEntries( Object.entries( STRANDS ).map( ( [ id, list ] ) => [ id, [ ...list ] ] ) );
const lostMarks = Object.fromEntries( Object.entries( LOST ).map( ( [ id, list ] ) => [ id, [ ...list ] ] ) );

if ( args.break === 'drift' ) {
	const root = Math.sqrt;
	Math.sqrt = ( value ) => root( value ) * ( 1 + ( Math.random() - 0.5 ) * 1e-12 );
} else if ( args.break === 'tight' ) {
	// The first level, with its far rock shrunk to a speck with almost no pull.
	const bodies = MADE[ 0 ].bodies.map( ( body ) => ( { ...body } ) );
	bodies[ 2 ] = { kind: 'rock', x: 150, y: 40, r: 2, ring: 4 };
	levels.push( { ...MADE[ 0 ], bodies, id: 'tight', garden: 0, index: 0, made: true, extra: true, strands: [] } );
} else if ( args.break === 'alley' ) {
	// The first grown level that is more than half alleys.
	for ( let seed = 1; seed < 400; seed++ ) {
		const level = generate( seed, 2, 5 );
		const found = level && solve( createRun( level ) );
		if ( found && found.solvable && found.deadEnds / found.states > 0.5 ) {
			levels.push( { ...level, id: 'alley', garden: 2, index: 5, made: false, extra: true, strands: found.strands, lost: found.lost } );
			break;
		}
	}
	if ( levels[ levels.length - 1 ].id !== 'alley' ) {
		console.error( 'Could not grow a level riddled with alleys to slip in.' );
		process.exit( 2 );
	}
} else if ( args.break === 'marks' ) {
	const id = Object.keys( marks ).find( ( key ) => marks[ key ].length );
	if ( ! id ) {
		console.error( 'No level has an alley to drop from the list.' );
		process.exit( 2 );
	}
	marks[ id ].pop();
} else if ( args.break === 'extra' ) {
	// The place a level begins is never an alley: on the list it goes.
	const run = createRun( levels[ 0 ] );
	marks[ levels[ 0 ].id ] = [ placeKey( run, run.home, 1 << run.home, 0 ) ];
} else if ( args.break === 'first' ) {
	// The first grown level where a rock the first seed can land on is an alley.
	for ( let seed = 1; seed < 600; seed++ ) {
		const level = generate( seed, 2, 5 );
		const found = level && solve( createRun( level ) );
		if ( found && found.solvable && ! found.firstSafe ) {
			levels.push( { ...level, id: 'first', garden: 2, index: 5, made: false, extra: true, strands: found.strands, lost: found.lost } );
			break;
		}
	}
	if ( levels[ levels.length - 1 ].id !== 'first' ) {
		console.error( 'Could not grow a level whose first seed can strand to slip in.' );
		process.exit( 2 );
	}
} else if ( args.break === 'seeds' ) {
	levels[ 5 ] = { ...levels[ 5 ], spares: -1 };
} else if ( args.break === 'forever' ) {
	SEED.life = 1e9;
	SEED.stall = 0;
} else if ( args.break === 'curve' ) {
	// The last garden is played first and the first last, each level keeping its own place in line.
	for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
		const last = ( GARDEN_COUNT - 1 ) * LEVELS_PER_GARDEN + index;
		const first = levels[ index ];
		levels[ index ] = { ...levels[ last ], garden: 0 };
		levels[ last ] = { ...first, garden: GARDEN_COUNT - 1 };
	}
}
/** The levels of the game proper: not one slipped in to be caught. */
const own = levels.filter( ( level ) => ! level.extra );
/** Whether a level comes at or after the fourth: where the first lessons are over. */
const past = ( level ) => level.garden > 0 || level.index >= 3;

/** A level with the gardener set down on one rock, these bodies in bloom and the moonlets at one station. */
function standAt( level, home, mask, station ) {
	const run = createRun( level );
	for ( const body of run.bodies ) {
		body.bloomed = Boolean( mask & ( 1 << body.index ) );
	}
	run.home = home;
	run.station = station;
	run.bare = run.bodies.filter( ( body ) => body.blooms && ! body.bloomed ).length;
	placeMoons( run, station, 0 );
	return run;
}

/**
 * The bare rocks in steady reach of a standpoint, worked out here from
 * scratch: every shot on the grid is flown, and a rock counts if some shot
 * and its eight neighbours all bloom it. Nothing is taken from the solver's tables.
 */
function steadyReach( level, home, mask, station ) {
	const run = standAt( level, home, mask, station );
	const seed = makeSeed( run.bodies.length );
	const lands = new Int8Array( GRID.angles * GRID.powers );
	for ( let shot = 0; shot < lands.length; shot++ ) {
		placeMoons( run, station, 0 );
		throwSeed( seed, run.bodies[ home ], shotAngle( shot ), shotPower( shot ) );
		let code = FLYING;
		while ( code === FLYING && seed.n < 1200 ) {
			code = flyStep( run, seed, station );
		}
		lands[ shot ] = code === HIT && run.bodies[ seed.hit ].blooms && ! run.bodies[ seed.hit ].bloomed ? seed.hit : -1;
	}
	const reach = new Set();
	for ( let angle = 0; angle < GRID.angles; angle++ ) {
		for ( let power = 0; power < GRID.powers; power++ ) {
			const rock = lands[ angle * GRID.powers + power ];
			if ( rock < 0 || reach.has( rock ) ) {
				continue;
			}
			let steady = true;
			for ( let da = -1; da <= 1 && steady; da++ ) {
				for ( let dp = -1; dp <= 1 && steady; dp++ ) {
					// The thumb cannot pull past full power or under none.
					steady = lands[ ( ( angle + da + GRID.angles ) % GRID.angles ) * GRID.powers + Math.max( 0, Math.min( GRID.powers - 1, power + dp ) ) ] === rock;
				}
			}
			if ( steady ) {
				reach.add( rock );
			}
		}
	}
	return reach;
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

/* 3 to 6 and 10. Each level: built right, a steady way through, no blind alleys, something to decide, a tucked rock. */
{
	const met = new Set();
	let tightest = 99;
	let longest = 0;
	let naiveWastes = 0;
	let grown = 0;
	let alleys = 0;
	let places = 0;
	let worstShare = { share: 0, id: '' };
	let firstThrows = 0;
	let lostCount = 0;
	const slack = { places: 0, flown: 0, most: 0 };
	const links = { rocks: 0, drawn: 0 };
	let swings = 0;
	let swingLevels = 0;
	let worstSwing = 1;
	const tucked = { levels: 0, some: 0, none: 0 };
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
		if ( ! level.extra && level.garden >= GARDEN_COUNT - 2 && level.index >= LEVELS_PER_GARDEN / 2 && level.spares !== 2 ) {
			fail( `level ${ level.id }: ${ level.spares } spare seeds in the later half of a late garden, not 2` );
		}
		const at = own.indexOf( level );
		if ( at > 0 && level.preview > own[ at - 1 ].preview ) {
			fail( `level ${ level.id }: a longer preview than the level before` );
		}
		for ( let station = 0; station < ( run.moons.length ? MOON.stations : 1 ); station++ ) {
			placeMoons( run, station, 0 );
			for ( const body of run.bodies ) {
				if ( body.x < body.r + 2 || body.x > FIELD.width - body.r - 2 || body.y < body.r + 2 || body.y > FIELD.height - body.r - 2 ) {
					fail( `level ${ level.id }: a ${ body.kind } pokes out of the garden` );
				}
				for ( const other of run.bodies ) {
					// Two rocks keep out of each other's rings; a cloud or a pebble may hold a rock in its
					// ring but keeps a set way off its surface; a moonlet keeps clear of everything it passes.
					const gap = body.orbit || other.orbit ? body.r + other.r + 5 : leastGap( body, other ) - 3;
					if ( other.index > body.index && Math.hypot( body.x - other.x, body.y - other.y ) < gap ) {
						fail( `level ${ level.id }: bodies ${ body.index } and ${ other.index } are too close` );
					}
				}
			}
		}
		placeMoons( run, 0, 0 );

		/* 3. A steady way through, flown for real. */
		const answer = solve( run );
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
		/* 4. No alley is blind. */
		const share = answer.deadEnds / answer.states;
		alleys += answer.deadEnds;
		places += answer.states;
		if ( share > worstShare.share ) {
			worstShare = { share, id: level.id };
		}
		if ( level.garden === 0 && answer.deadEnds ) {
			fail( `level ${ level.id }: ${ answer.deadEnds } of ${ answer.states } places a player can reach are alleys, in the first garden, which may have none` );
		}
		if ( share > ALLEY_SHARE ) {
			fail( `level ${ level.id }: ${ answer.deadEnds } of ${ answer.states } places a player can reach are alleys, more than ${ ALLEY_SHARE * 100 }%` );
		}
		const planner = plannerFor( run );
		const begun = 1 << level.home;
		if ( ! planner.hopeful( level.home, begun, 0 ) ) {
			fail( `level ${ level.id }: it begins in an alley` );
		}
		if ( ! answer.firstSafe ) {
			fail( `level ${ level.id }: the first seed can leave the gardener in an alley, by a throw on the solver's grid` );
		}
		// Every throw the sling can make, not only those on the grid.
		const second = planner.stations > 1 ? 1 : 0;
		firstThrows += ANGLES * ( POWERS + 1 );
		for ( const landing of firstLandings( createRun( level ) ) ) {
			if ( ! planner.hopeful( landing, begun | ( 1 << landing ), second ) ) {
				fail( `level ${ level.id }: the first seed can land on rock ${ landing }, which is an alley` );
			}
		}
		/* Slack everywhere else, flown for real. */
		for ( const key of answer.places ) {
			const { home, mask, station } = planner.placeOf( key );
			if ( mask === planner.all || answer.strands.includes( key ) ) {
				continue;
			}
			slack.places++;
			const least = planner.waits( home, station, mask );
			if ( least > level.spares ) {
				fail( `level ${ level.id }: a place that is not called an alley needs ${ least } seeds thrown away, with ${ level.spares } to spare` );
				continue;
			}
			slack.most = Math.max( slack.most, least );
			// The way on the solver counts on: so many seeds thrown away, then a steady shot.
			let way = null;
			for ( let wait = 0; wait <= least && ! way; wait++ ) {
				for ( const [ target, entry ] of planner.optionsAt( home, station + wait, mask ) ) {
					if ( entry.slack >= 1 && wait + planner.waits( target, ( station + wait + 1 ) % planner.stations, mask | ( 1 << target ) ) === least ) {
						way = { wait, target, entry };
						break;
					}
				}
			}
			if ( ! way ) {
				fail( `level ${ level.id }: a place that is not called an alley has no steady shot on` );
				continue;
			}
			const from = ( station + way.wait ) % planner.stations;
			if ( answer.strands.includes( placeKey( run, way.target, mask | ( 1 << way.target ), ( from + 1 ) % planner.stations ) ) ) {
				fail( `level ${ level.id }: the steady shot on from a place with slack lands in an alley` );
			}
			for ( const da of [ -TOLERANCE.angle, 0, TOLERANCE.angle ] ) {
				for ( const dp of [ -TOLERANCE.power, 0, TOLERANCE.power ] ) {
					const there = standAt( level, home, mask, from );
					launch( there, ( shotAngle( way.entry.shot ) + da + ANGLES ) % ANGLES, Math.max( 0, Math.min( POWERS, shotPower( way.entry.shot ) + dp ) ) );
					settleShot( there );
					slack.flown++;
					if ( there.home !== way.target ) {
						fail( `level ${ level.id }: the steady shot on from a place with slack misses rock ${ way.target } when the aim is ${ da / 2 } degrees and the power ${ dp * 2 }% off` );
					}
				}
			}
		}
		/* The game's marks, both ways. */
		const marked = level.extra ? level.strands : marks[ level.id ] || [];
		const unmarked = answer.strands.filter( ( key ) => ! marked.includes( key ) );
		const mismarked = marked.filter( ( key ) => ! answer.strands.includes( key ) );
		if ( unmarked.length ) {
			fail( `level ${ level.id }: ${ unmarked.length } of the ${ answer.strands.length } alleys the solver finds are not on the game's list` );
		}
		if ( mismarked.length ) {
			fail( `level ${ level.id }: ${ mismarked.length } of the ${ marked.length } places on the game's list of alleys are not alleys` );
		}
		const gone = level.extra ? level.lost : lostMarks[ level.id ] || [];
		if ( answer.lost.some( ( key ) => ! gone.includes( key ) ) ) {
			fail( `level ${ level.id }: an alley no shot leads on from is not on the game's list of those` );
		}
		if ( gone.some( ( key ) => ! answer.lost.includes( key ) ) ) {
			fail( `level ${ level.id }: a place on the game's list of alleys no shot leads on from is not one` );
		}
		lostCount += answer.lost.length;
		// What the game draws for a throw, at the start and at each place along the steady route.
		if ( ! level.extra ) {
			let mask = begun;
			let home = level.home;
			let station = 0;
			for ( let step = 0; step < answer.route.length; step++ ) {
				const there = standAt( level, home, mask, station );
				const next = ( station + 1 ) % planner.stations;
				for ( const aimed of there.bodies ) {
					if ( ! aimed.blooms || aimed.bloomed ) {
						continue;
					}
					const shown = lookAhead( there, aimed.index );
					if ( args.break === 'links' && shown.to.length ) {
						shown.to.pop();
					}
					const reach = steadyReach( level, aimed.index, mask | ( 1 << aimed.index ), next );
					links.rocks++;
					for ( const rock of shown.to ) {
						links.drawn++;
						if ( ! reach.has( rock ) ) {
							fail( `level ${ level.id }: the game links rock ${ aimed.index } to rock ${ rock }, which no steady throw from there blooms` );
						}
					}
					for ( const rock of reach ) {
						if ( ! shown.to.includes( rock ) ) {
							fail( `level ${ level.id }: a steady throw from rock ${ aimed.index } blooms rock ${ rock }, and the game does not link them` );
						}
					}
					if ( shown.stuck !== answer.strands.includes( placeKey( run, aimed.index, mask | ( 1 << aimed.index ), next ) ) ) {
						fail( `level ${ level.id }: the game ${ shown.stuck ? 'draws a cross on' : 'draws no cross on' } rock ${ aimed.index }, and landing there ${ shown.stuck ? 'is no alley' : 'is an alley' }` );
					}
				}
				home = answer.route[ step ].target;
				mask |= 1 << home;
				station = next;
			}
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
		/* 10. A swing rock where one is meant, and a tucked rock on most levels. */
		if ( ! level.extra && wantsSwing( level.garden, level.index ) ) {
			swingLevels++;
			const swing = swingRock( createRun( level ), TUCKED_FROM, SWING_SHARE );
			if ( swing ) {
				swings++;
				worstSwing = Math.min( worstSwing, ( swing.others - swing.reach ) / swing.others );
			} else {
				const reach = straightReach( createRun( level ) );
				fail( `level ${ level.id }: no swing rock: the rock hardest to hit straight can be hit from ${ Math.min( ...reach.values() ) } of the ${ reach.size } other rocks` );
			}
		}
		if ( past( level ) && ! level.extra ) {
			const least = Math.min( ...straightReach( createRun( level ) ).values() );
			tucked.levels++;
			tucked.some += least <= TUCKED_FROM ? 1 : 0;
			tucked.none += least === 0 ? 1 : 0;
			if ( level.garden === 0 && level.index === 3 && least > 0 ) {
				fail( `level ${ level.id }: its far rock can be hit by a straight throw, from ${ least } rocks` );
			}
		}
	}
	const laid = new Map();
	for ( const level of own ) {
		const lie = JSON.stringify( level.bodies );
		if ( laid.has( lie ) ) {
			fail( `level ${ level.id }: the same bodies in the same places as level ${ laid.get( lie ) }` );
		}
		laid.set( lie, level.id );
	}
	const special = [ ...met ];
	if ( special.length < 3 ) {
		fail( `only ${ special.length } kinds of special body are met: ${ special.join( ', ' ) }` );
	}
	if ( own[ own.length - 1 ].preview > own[ 0 ].preview / 2 ) {
		fail( `the last preview is ${ own[ own.length - 1 ].preview }s, not under half the first, ${ own[ 0 ].preview }s` );
	}
	if ( grown && naiveWastes / grown < DECIDE_SHARE ) {
		fail( `throwing straight at the nearest rock wastes a seed on only ${ naiveWastes } of ${ grown } grown levels` );
	}
	if ( tucked.levels && tucked.some / tucked.levels < TUCKED_SHARE ) {
		fail( `only ${ tucked.some } of ${ tucked.levels } levels from the fourth on have a tucked rock` );
	}
	console.log( `levels: ${ levels.length } checked, ${ MADE.length } made by hand, ${ own.filter( ( level ) => SHAPED[ level.id ] && ! level.made ).length } shaped and the rest grown from a number, no two alike; special bodies met: ${ special.join( ', ' ) }; previews from ${ own[ 0 ].preview }s down to ${ own[ own.length - 1 ].preview }s` );
	console.log( `routes: every level has a no-waste route that holds with the aim ${ TOLERANCE_DEGREES } degrees and the power ${ TOLERANCE_POWER }% off; tightest slack ${ tightest } grid squares; longest flight on a route ${ longest.toFixed( 1 ) }s` );
	console.log( `alleys: ${ alleys } of ${ places } places a player can reach, ${ percent( alleys / ( places || 1 ) ) }; the most in one level is ${ percent( worstShare.share ) }, on ${ worstShare.id || 'none' }; ${ lostCount } of them have no shot on at all` );
	console.log( `first seed: ${ firstThrows } throws, every angle and power from where each level begins; none lands in an alley` );
	console.log( `slack: ${ slack.places } places that are not alleys; from each a steady shot leads on, after at most ${ slack.most } seeds thrown away waiting; ${ slack.flown } of those shots flown with the aim and power off` );
	console.log( `marks: the game's lists of alleys match the solver's both ways; its look ahead from ${ links.rocks } rocks draws ${ links.drawn } links, each one a steady throw flown here from scratch, and leaves out none` );
	console.log( `decisions: straight-at-the-nearest wastes a seed on ${ naiveWastes } of ${ grown } grown levels from the third place on` );
	console.log( `swing rocks: ${ swings } of the ${ swingLevels } levels meant to have one have one; the least out of straight reach is out of it from ${ percent( worstSwing ) } of the other rocks` );
	console.log( `tucked: ${ tucked.some } of ${ tucked.levels } levels from the fourth on have a rock a straight throw reaches from at most ${ TUCKED_FROM } other rock; ${ tucked.none } have one it reaches from none` );
}

/* 9. Orbits are easy: every shot on the grid, from every rock of every level. */
{
	let all = 0;
	let landed = 0;
	let lapped = 0;
	let bent = 0;
	let limit = 0;
	for ( const level of own ) {
		const run = createRun( level );
		const seed = makeSeed( run.bodies.length );
		for ( const home of run.bodies ) {
			if ( ! home.blooms ) {
				continue;
			}
			// Only the rock stood on is in bloom, as when the level begins.
			for ( const body of run.bodies ) {
				body.bloomed = body === home;
			}
			for ( let angle = 0; angle < ANGLES; angle += TOLERANCE.angle ) {
				for ( let power = 0; power <= POWERS; power += TOLERANCE.power ) {
					placeMoons( run, 0, 0 );
					throwSeed( seed, home, angle, power );
					let code = FLYING;
					while ( code === FLYING && seed.n < 1200 ) {
						code = flyStep( run, seed, 0 );
					}
					all++;
					if ( code === FLYING || ( code === TIRED && seed.n >= LONGEST_FLIGHT / STEP ) ) {
						limit++;
					}
					if ( code === HIT && run.bodies[ seed.hit ].blooms && seed.hit !== home.index ) {
						landed++;
						lapped += seed.orbited ? 1 : 0;
						bent += bentOf( seed ) ? 1 : 0;
					}
				}
			}
		}
	}
	if ( lapped / landed < LAP_SHARE ) {
		fail( `only ${ percent( lapped / landed ) } of landing shots lap a body first, under ${ LAP_SHARE * 100 }%` );
	}
	if ( bent / landed < BEND_SHARE ) {
		fail( `only ${ percent( bent / landed ) } of landing shots bend more than a quarter turn, under ${ BEND_SHARE * 100 }%` );
	}
	if ( limit / all > LIMIT_SHARE ) {
		fail( `${ percent( limit / all ) } of flights end by the ${ LONGEST_FLIGHT } second limit, over ${ LIMIT_SHARE * 100 }%` );
	}
	console.log( `orbits: ${ all } shots, ${ landed } land on a bare rock; of those ${ percent( lapped / landed ) } lap a body first and ${ percent( bent / landed ) } bend more than a quarter turn; ${ percent( limit / all ) } of flights end by the ${ LONGEST_FLIGHT } second limit` );
}

/* 8. Flights end, seeds add up, nothing throws. */
{
	let flights = 0;
	let longest = 0;
	let wins = 0;
	try {
		for ( const level of levels ) {
			const random = seeded( 23 );
			for ( let game = 0; game < 6; game++ ) {
				const run = createRun( level );
				// Some games stop when the seeds run out; the others take a seed more, once or twice.
				let mercies = game % 3;
				while ( run.mode === 'aim' || ( run.mode === 'failed' && mercies-- > 0 && takeMercy( run ) ) ) {
					if ( run.seeds < 1 ) {
						fail( `level ${ level.id }: asked for a throw with ${ run.seeds } seeds in hand` );
						break;
					}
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
				if ( run.mode === 'won' ) {
					wins++;
					const stars = starsOf( run );
					const won = run.events.find( ( event ) => event.type === 'won' );
					if ( game % 2 === 0 && ( ! won || won.stars !== stars ) ) {
						fail( `level ${ level.id }: a win without its stars` );
					}
					if ( stars < 1 || stars > 3 ) {
						fail( `level ${ level.id }: a win worth ${ stars } stars` );
					}
					if ( stars === 3 && ( run.stats.misses > 0 || run.extra > 0 ) ) {
						fail( `level ${ level.id }: three stars with ${ run.stats.misses } seeds lost and ${ run.extra } given` );
					}
					if ( run.extra > 0 && stars > 1 ) {
						fail( `level ${ level.id }: ${ stars } stars for a level finished on a seed given after running out` );
					}
				}
			}
		}
		// The first level, by its steady route, after throwing seeds away: wins of every kind, each with its stars.
		for ( const [ lost, given, most ] of [ [ 0, 0, 3 ], [ 1, 0, 2 ], [ 2, 0, 1 ], [ 3, 0, 1 ], [ 4, 1, 1 ], [ 5, 2, 1 ] ] ) {
			const level = own[ 0 ];
			const { route } = solve( createRun( level ) );
			const run = createRun( level );
			// Straight down off the screen from the bottom rock.
			for ( let waste = 0; waste < lost; waste++ ) {
				if ( run.mode === 'failed' ) {
					takeMercy( run );
				}
				launch( run, ANGLES / 4, POWERS );
				settleShot( run );
			}
			for ( const shot of route ) {
				if ( run.mode === 'failed' ) {
					takeMercy( run );
				}
				launch( run, shot.angle, shot.power );
				settleShot( run );
			}
			if ( args.break === 'stars' ) {
				// As it was: stars by seeds in hand alone.
				run.stats.misses = 0;
				run.extra = 0;
			}
			const stars = run.mode === 'won' ? starsOf( run ) : 0;
			if ( stars !== most || ( args.break !== 'stars' && run.extra !== given ) ) {
				fail( `level ${ level.id }: ${ lost } seeds lost and ${ run.extra } given earned ${ stars } stars, not ${ most }` );
			}
			wins++;
		}
		// A bounce off ice is a step like any other: a seed whose life ends on that very step tires there.
		{
			const level = { bodies: [ { kind: 'rock', x: 90, y: 220, r: 10 }, { kind: 'ice', x: 90, y: 150, r: 12 }, { kind: 'rock', x: 40, y: 60, r: 9 } ], home: 0, spares: 3, preview: 1 };
			const run = createRun( level );
			const seed = makeSeed( run.bodies.length );
			throwSeed( seed, run.bodies[ 0 ], ( ANGLES * 3 ) / 4, POWERS );
			let code = FLYING;
			while ( code === FLYING && ! seed.bounced && seed.n < 600 ) {
				code = flyStep( run, seed, 0 );
			}
			const life = SEED.life;
			// The same throw again, with a life that ends on the step of the bounce.
			SEED.life = seed.n;
			const at = seed.n;
			throwSeed( seed, run.bodies[ 0 ], ( ANGLES * 3 ) / 4, POWERS );
			code = FLYING;
			while ( code === FLYING && seed.n < 600 ) {
				code = flyStep( run, seed, 0 );
			}
			SEED.life = life;
			if ( ! seed.bounced || code !== TIRED || seed.n !== at ) {
				fail( `a seed whose life ended as it bounced off ice flew on for ${ seed.n - at } steps more` );
			}
		}
		if ( longest > LONGEST_FLIGHT + STEP ) {
			fail( `a seed flew for ${ longest.toFixed( 2 ) } seconds, longer than ${ LONGEST_FLIGHT }` );
		}
		console.log( `fuzz: ${ flights } random throws without an error; the longest flew ${ longest.toFixed( 1 ) }s; ${ wins } wins, each with the stars it should have` );
	} catch ( error ) {
		fail( `random throws threw: ${ error.stack }` );
	}
}

/* 7, 9, 10 and 11. Players made of numbers. */
if ( ! args.break || PLAYED.includes( args.break ) ) {
	const rows = [];
	const results = {};
	for ( const name of [ 'sloppy', 'average', 'sharp' ] ) {
		const total = { levels: 0, first: 0, tries: 0, fails: 0, shots: 0, stars: 0, tricks: 0, blooms: 0, stuck: 0, times: [] };
		const byGarden = [];
		const firstBy = new Map();
		const starsBy = new Map();
		const stood = new Map();
		for ( let garden = 0; garden < GARDEN_COUNT; garden++ ) {
			const here = { first: 0, stars: 0, tricks: 0, levels: 0, times: Array.from( { length: SITTINGS }, () => 0 ) };
			for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
				const level = levels[ garden * LEVELS_PER_GARDEN + index ];
				const played = playSittings( level, name, SITTINGS, 100000 + garden * 1000 + index * 37, { retry: true, look: FIRST_LOOK, clear: CLEAR_PAUSE, fail: FAIL_PAUSE } );
				here.levels += SITTINGS;
				here.first += played.first;
				here.stars += played.stars;
				here.tricks += played.tricks;
				played.times.forEach( ( seconds, sitting ) => ( here.times[ sitting ] += seconds ) );
				total.tries += played.tries;
				total.fails += played.fails;
				total.shots += played.shots;
				total.blooms += played.blooms;
				total.stuck += played.stuck;
				firstBy.set( level.id, played.first / SITTINGS );
				starsBy.set( level.id, played.stars / SITTINGS );
				if ( past( level ) ) {
					for ( const [ key, worked ] of played.places ) {
						stood.set( `${ level.id }/${ key }`, worked );
					}
				}
			}
			here.times.sort( ( one, other ) => one - other );
			total.levels += here.levels;
			total.first += here.first;
			total.stars += here.stars;
			total.tricks += here.tricks;
			total.times.push( ...here.times );
			byGarden.push( here );
		}
		total.times.sort( ( one, other ) => one - other );
		const median = total.times[ Math.floor( total.times.length / 2 ) ];
		const result = {
			first: total.first / total.levels,
			stars: total.stars / total.levels,
			tricks: total.tricks / total.blooms,
			median,
			longest: total.times[ total.times.length - 1 ],
			gardens: byGarden.map( ( here ) => ( here.stars / here.levels ) * LEVELS_PER_GARDEN ),
			firstBy,
			starsBy,
			straight: straightShare( stood ),
		};
		results[ name ] = result;
		rows.push( {
			player: name,
			'first try by garden': byGarden.map( ( here ) => `${ ( ( here.first / here.levels ) * 100 ).toFixed( 0 ) }%` ).join( ' ' ),
			'stars by garden': result.gardens.map( ( stars ) => stars.toFixed( 1 ) ).join( ' ' ),
			'tricks a level': byGarden.map( ( here ) => ( here.tricks / here.levels ).toFixed( 2 ) ).join( ' ' ),
			'sitting by garden (s)': byGarden.map( ( here ) => here.times[ Math.floor( here.times.length / 2 ) ].toFixed( 0 ) ).join( ' ' ),
			'out of seeds': `${ ( ( total.fails / total.tries ) * 100 ).toFixed( 0 ) }%`,
			'stars a level': result.stars.toFixed( 2 ),
			'longest (s)': result.longest.toFixed( 0 ),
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
		if ( total.stuck ) {
			fail( `the ${ name } player gave up on a level ${ total.stuck } times` );
		}
	}
	console.log( `\nplayers: ${ SITTINGS } sittings of each garden, ${ GARDEN_COUNT } gardens, by garden` );
	console.table( rows );

	/* 7. */
	const { average, sloppy, sharp } = results;
	let hardest = { share: 2, id: '', garden: -1 };
	for ( const level of levels ) {
		const share = average.firstBy.get( level.id );
		if ( share < hardest.share ) {
			hardest = { share, id: level.id, garden: level.garden };
		}
		if ( share < NO_TRAP ) {
			fail( `level ${ level.id }: the average player clears it first try only ${ ( share * 100 ).toFixed( 0 ) }% of the time` );
		}
	}
	console.log( `traps: the level hardest on the average player is ${ hardest.id }, cleared first try ${ ( hardest.share * 100 ).toFixed( 0 ) }% of the time` );
	if ( average.median < SITTING[ 0 ] || average.median > SITTING[ 1 ] ) {
		fail( `an average sitting is ${ average.median.toFixed( 0 ) }s, outside ${ SITTING[ 0 ] } to ${ SITTING[ 1 ] }s` );
	}
	if ( ! ( sharp.stars > average.stars && average.stars > sloppy.stars ) ) {
		fail( `a steadier thumb does not earn more stars: sharp ${ sharp.stars.toFixed( 2 ) }, average ${ average.stars.toFixed( 2 ) }, sloppy ${ sloppy.stars.toFixed( 2 ) }` );
	}
	/* 9. */
	if ( average.tricks < TRICK_SHARE ) {
		fail( `the average player lands a trick on ${ percent( average.tricks ) } of its blooms, under ${ TRICK_SHARE * 100 }%` );
	}
	console.log( `tricks: the average player lands one on ${ percent( average.tricks ) } of its blooms, the sloppy on ${ percent( sloppy.tricks ) }, the sharp on ${ percent( sharp.tricks ) }` );
	/* 10. */
	if ( average.straight >= STRAIGHT_SHARE ) {
		fail( `a dead-straight throw at the nearest bare rock blooms at ${ percent( average.straight ) } of the standpoints the average player stands at, not under ${ STRAIGHT_SHARE * 100 }%` );
	}
	console.log( `straight: from the fourth level on, a dead-straight throw at the nearest bare rock blooms at ${ percent( average.straight ) } of the standpoints the average player stands at` );
	/* 11. */
	for ( let garden = 1; garden < GARDEN_COUNT; garden++ ) {
		if ( sloppy.gardens[ garden ] >= sloppy.gardens[ garden - 1 ] ) {
			fail( `the sloppy player earns ${ sloppy.gardens[ garden ].toFixed( 1 ) } stars in garden ${ garden + 1 }, no fewer than the ${ sloppy.gardens[ garden - 1 ].toFixed( 1 ) } in the garden before` );
		}
		const opener = levels[ garden * LEVELS_PER_GARDEN ];
		if ( sloppy.starsBy.get( opener.id ) >= FIRST_NOT_FREE ) {
			fail( `level ${ opener.id }: the sloppy player earns ${ sloppy.starsBy.get( opener.id ).toFixed( 2 ) } stars on it, so it is a free one` );
		}
	}
	if ( sloppy.gardens[ 0 ] - sloppy.gardens[ GARDEN_COUNT - 1 ] < GARDEN_DROP ) {
		fail( `the sloppy player's stars fall only ${ ( sloppy.gardens[ 0 ] - sloppy.gardens[ GARDEN_COUNT - 1 ] ).toFixed( 1 ) } from the first garden to the last, under ${ GARDEN_DROP }` );
	}
	if ( hardest.garden !== GARDEN_COUNT - 1 ) {
		fail( `the level hardest on the average player, ${ hardest.id }, is not in the last garden` );
	}
}

/* 12. A trick shown is a trick had. */
{
	let offers = 0;
	let flown = 0;
	let firstAt = '';
	for ( const level of own ) {
		const { route } = solve( createRun( level ) );
		const run = createRun( level );
		for ( const shot of route ) {
			const offer = trickOnOffer( run );
			if ( offer ) {
				offers++;
				firstAt ||= level.id;
				const mask = run.bodies.reduce( ( bits, body ) => bits | ( body.bloomed ? 1 << body.index : 0 ), 0 );
				for ( const da of [ -TOLERANCE.angle, 0, TOLERANCE.angle ] ) {
					for ( const dp of [ -TOLERANCE.power, 0, TOLERANCE.power ] ) {
						const there = standAt( level, run.home, mask, run.station );
						there.events.length = 0;
						launch( there, ( offer.angle + da + ANGLES ) % ANGLES, Math.max( 0, Math.min( POWERS, offer.power + dp ) ) );
						settleShot( there );
						flown++;
						const bloom = there.events.find( ( event ) => event.type === 'bloom' );
						if ( ! bloom || bloom.body !== offer.target || ! bloom.tricks.some( ( trick ) => trick !== 'ricochet' ) ) {
							fail( `level ${ level.id }: the trick the game shows from rock ${ run.home } is no trick when the aim is ${ da / 2 } degrees and the power ${ dp * 2 }% off` );
						}
					}
				}
			}
			launch( run, shot.angle, shot.power );
			settleShot( run );
		}
	}
	const by = firstAt ? own.findIndex( ( level ) => level.id === firstAt ) + 1 : Infinity;
	if ( by > LESSON_BY ) {
		fail( `the steady route comes to no trick the game can show until ${ firstAt || 'never' }, later than level ${ LESSON_BY }` );
	}
	console.log( `trick lesson: the steady routes come to ${ offers } throws the game can show as tricks, the first on ${ firstAt || 'none' }; ${ flown } flown with aim and power off, each one a swing or a lap` );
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
