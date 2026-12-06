/**
 * Shapes a level for a place where growing them from numbers finds none.
 *
 * Run from the repository root, Node 22, with the places to shape:
 *
 *   node --experimental-default-type=module games/comet-gardener/tools/shape-levels.mjs --places=1-6,1-8
 *
 * tools/find-levels.mjs grows a level from one number after another and
 * keeps the first that passes every test in demands.mjs. Where the tests are
 * stiff, as in the first garden, which may have no alley at all, thousands
 * of numbers pass none. This tool starts from a grown level and moves its
 * bodies a few pixels at a time, keeping a move whenever the level has no
 * more alleys than before, until it has few enough; then it goes on moving
 * them, keeping any move that leaves few enough and does not make the
 * straight throw work more often, until the level passes every other test too.
 * The tests are the finder's own. What it finds is written to proved.js as
 * the bodies themselves (SHAPED), since no number grows them, and
 * check-levels.mjs holds a shaped level to everything it holds a grown one to.
 *
 * Add --tries=N to give up on a starting level after N moves (default 600)
 * and --starts=N to give up on a place after N starting levels a process.
 */

import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { FIELD, KINDS, MOON, seeded } from '../rules.js';
import { generate, leastGap, wantsSwing, EDGE, TOP, LEVELS_PER_GARDEN, GARDENS as KEPT, SHAPED } from '../levels.js';
import { createRun } from '../sim.js';
import { solve, swingRock } from '../solver.js';
import { reject, GARDENS, ALLEY_SHARE, TUCKED_FROM, SWING_SHARE, STRAIGHT } from './demands.mjs';
import { playSittings, straightShare } from './measure.mjs';
import { writeProved } from './write-proved.mjs';

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ).map( ( [ key, value = '1' ] ) => [ key, value ] ) );
const MOVES = Number( args.tries ) || 600;
const STARTS = Number( args.starts ) || 40;
// The finder tries the numbers before this one.
const FIRST = 3001;

/** The number a place starts from: no two places are ever offered the same one. */
const numberFor = ( garden, index, count ) => count * GARDENS * LEVELS_PER_GARDEN + garden * LEVELS_PER_GARDEN + index;
// The radiuses a body of each kind may have, as the generator gives them.
const SIZES = { rock: [ 7, 11 ], ice: [ 9, 12 ], puff: [ 10, 16 ], pebble: [ 4, 4 ] };

/** Whether every body stands where the generator would have let it: inside the garden and clear of the others. */
function wellPlaced( level ) {
	const moon = level.bodies.find( ( body ) => body.orbit );
	const specs = level.bodies
		.filter( ( body ) => ! body.orbit )
		.map( ( body, at ) => {
			if ( ! moon || at !== moon.orbit.parent ) {
				return body;
			}
			// The moonlet's rock keeps its whole lap clear.
			const lap = moon.orbit.radius;
			return { ...body, lap, sweep: lap + 5 - KINDS.rock.ring( body.r ) + 4 };
		} );
	for ( const spec of specs ) {
		if ( spec.x < spec.r + EDGE || spec.x > FIELD.width - spec.r - EDGE || spec.y < spec.r + TOP || spec.y > FIELD.height - spec.r - EDGE ) {
			return false;
		}
		if ( spec.lap && ( spec.x < spec.lap + 14 || spec.x > FIELD.width - spec.lap - 14 || spec.y < spec.lap + TOP + 6 || spec.y > FIELD.height - spec.lap - 14 ) ) {
			return false;
		}
		for ( const other of specs ) {
			if ( other !== spec && Math.hypot( spec.x - other.x, spec.y - other.y ) < leastGap( spec, other ) ) {
				return false;
			}
		}
	}
	return true;
}

/** The level with one body moved a little, or made a little bigger or smaller. */
function moved( level, random ) {
	const bodies = level.bodies.map( ( body ) => ( { ...body, orbit: body.orbit ? { ...body.orbit } : undefined } ) );
	const moon = bodies.find( ( body ) => body.orbit );
	const free = bodies.filter( ( body ) => ! body.orbit );
	const body = free[ Math.floor( random() * free.length ) ];
	const roll = random();
	const between = ( low, high ) => low + Math.floor( random() * ( high - low + 1 ) );
	if ( roll < 0.12 && ! ( moon && bodies[ moon.orbit.parent ] === body ) && SIZES[ body.kind ][ 0 ] < SIZES[ body.kind ][ 1 ] ) {
		body.r = Math.max( SIZES[ body.kind ][ 0 ], Math.min( SIZES[ body.kind ][ 1 ], body.r + ( random() < 0.5 ? -1 : 1 ) ) );
	} else if ( roll < 0.18 && moon ) {
		// The moonlet starts its lap somewhere else.
		moon.orbit.start = between( 0, MOON.stations - 1 ) * MOON.steps + between( 0, 119 );
	} else {
		const far = roll > 0.85 ? 18 : 6;
		body.x += between( -far, far );
		body.y += between( -far, far );
	}
	for ( const one of bodies ) {
		if ( ! one.orbit ) {
			delete one.orbit;
		}
	}
	return { ...level, bodies };
}

/** The most alleys a level at this place may have. */
function allowed( level, garden ) {
	if ( garden === 0 ) {
		return 0;
	}
	const run = createRun( level );
	const rocks = run.bodies.filter( ( body ) => body.blooms ).length;
	// Its share of the most places it could have. demands.mjs then goes by the places it does have.
	return Math.floor( ALLEY_SHARE * ( ( rocks - 1 ) * 2 ** ( rocks - 2 ) + 1 ) * ( run.moons.length ? MOON.stations : 1 ) );
}

/**
 * How far a level is from fit to test. `alleys` is its alleys, and a little
 * for each thing the solver can say is wrong with its route: Infinity if it
 * has no swing rock where one is wanted, or more alleys than `most`.
 * `straight` is how often a dead-straight throw at the nearest rock works
 * for the average player, which is only worth asking of a level whose
 * alleys are `enough` or fewer; a level short of that is given 1.
 */
function weigh( level, garden, index, most, enough ) {
	const run = createRun( level );
	if ( wantsSwing( garden, index ) && ! swingRock( run, TUCKED_FROM, SWING_SHARE ) ) {
		return { alleys: Infinity, straight: 1 };
	}
	const solved = solve( run, most );
	if ( solved.tooMany ) {
		return { alleys: Infinity, straight: 1 };
	}
	const alleys = solved.deadEnds + ( solved.solvable ? 0 : 0.5 ) + ( solved.margin < 2 ? 0.2 : 0 ) + ( solved.firstSafe ? 0 : 0.2 ) + ( solved.forks < 2 ? 0.1 : 0 );
	return { alleys, straight: alleys > enough ? 1 : straightShare( playSittings( level, 'average', 2, 500 ).places ) };
}

if ( args.only !== undefined ) {
	// One place, in a process of its own: shape levels until one passes, and report it.
	const [ garden, index ] = args.only.split( '-' ).map( Number );
	const worker = Number( args.worker ) || 0;
	const workers = Number( args.workers ) || 1;
	const why = {};
	let found = null;
	let moves = 0;
	let starts = 0;
	// Each process starts from numbers of its own, past the ones the finder tries.
	for ( let count = FIRST + worker; starts < STARTS && ! found; count += workers ) {
		const seed = numberFor( garden, index, count );
		const first = generate( seed, garden, index );
		if ( ! first ) {
			continue;
		}
		let level = { ...first, grownFrom: first.seed };
		const enough = allowed( level, garden );
		let now = weigh( level, garden, index, Infinity, enough );
		if ( now.alleys === Infinity ) {
			continue;
		}
		starts++;
		if ( args.loud !== undefined ) {
			console.error( `start ${ starts } from ${ first.seed }: ${ JSON.stringify( now ) }` );
		}
		const random = seeded( seed + 5 );
		let untested = true;
		for ( let move = 0; move < MOVES && ! found; move++ ) {
			if ( untested && now.alleys <= enough && now.alleys === Math.floor( now.alleys ) && now.straight <= STRAIGHT ) {
				// Few enough alleys, a sound route and a bend needed: does it pass everything else?
				untested = false;
				const reason = reject( level, garden, index );
				if ( ! reason ) {
					found = level;
					break;
				}
				why[ reason ] = ( why[ reason ] || 0 ) + 1;
			}
			const next = moved( level, random );
			moves++;
			if ( ! wellPlaced( next ) ) {
				continue;
			}
			// Downhill while there are too many alleys. After that, anywhere there are few enough,
			// so that the level is not walked on until it has none and is too easy to pass; and
			// downhill again in how often the straight throw works, until that is seldom enough.
			const most = Math.max( now.alleys, enough );
			const then = weigh( next, garden, index, Math.floor( most ), enough );
			if ( then.alleys <= most && ( then.alleys > enough || then.straight <= Math.max( now.straight, STRAIGHT ) ) ) {
				if ( args.loud !== undefined && ( then.alleys < now.alleys || then.straight < now.straight ) ) {
					console.error( `  move ${ move }: ${ JSON.stringify( now ) } -> ${ JSON.stringify( then ) }` );
				}
				level = next;
				now = then;
				untested = true;
			}
		}
		console.error( `garden ${ garden + 1 } level ${ index + 1 }, process ${ worker }: start ${ starts } (grown from ${ first.seed }) ${ found ? 'passed' : `ended with ${ now.alleys } alleys and the straight throw working ${ Math.round( now.straight * 100 ) }% of the time` } after ${ moves } moves in all; turned down so far: ${ JSON.stringify( why ) }` );
	}
	process.send?.( { garden, index, level: found, why, moves, starts } );
	process.exit( 0 );
}

{
	const places = String( args.places || '' ).split( ',' ).filter( Boolean ).map( ( place ) => place.split( '-' ).map( ( part ) => Number( part ) - 1 ) );
	if ( ! places.length ) {
		console.error( 'Say which places to shape: --places=1-6,1-8' );
		process.exit( 2 );
	}
	const each = Math.max( 1, Math.floor( ( availableParallelism() - 2 ) / places.length ) );
	const shaped = {};
	await Promise.all(
		places.map(
			( [ garden, index ] ) =>
				new Promise( ( done ) => {
					const children = [];
					let left = each;
					let moves = 0;
					let starts = 0;
					const why = {};
					for ( let worker = 0; worker < each; worker++ ) {
						const child = fork( fileURLToPath( import.meta.url ), [ `--only=${ garden }-${ index }`, `--worker=${ worker }`, `--workers=${ each }`, `--tries=${ MOVES }`, `--starts=${ STARTS }` ], { execArgv: [ '--experimental-default-type=module' ] } );
						children.push( child );
						child.on( 'message', ( message ) => {
							moves += message.moves;
							starts += message.starts;
							for ( const [ reason, count ] of Object.entries( message.why ) ) {
								why[ reason ] = ( why[ reason ] || 0 ) + count;
							}
							if ( message.level && ! shaped[ `${ garden + 1 }-${ index + 1 }` ] ) {
								shaped[ `${ garden + 1 }-${ index + 1 }` ] = message.level;
								// The first to pass will do: the others stop.
								children.forEach( ( other ) => other !== child && other.kill() );
							}
						} );
						child.on( 'exit', () => {
							left--;
							if ( ! left ) {
								console.log( `garden ${ garden + 1 } level ${ index + 1 }: ${ shaped[ `${ garden + 1 }-${ index + 1 }` ] ? 'shaped' : 'NOTHING FOUND' } after ${ starts } starting levels and ${ moves } moves reported; turned down on the way: ${ JSON.stringify( why ) }` );
								done();
							}
						} );
					}
				} )
		)
	);
	if ( args.dry !== undefined || ! Object.keys( shaped ).length ) {
		console.log( JSON.stringify( shaped ) );
		process.exit( Object.keys( shaped ).length === places.length ? 0 : 1 );
	}
	// Into proved.js they go, beside the numbers, and each level's alleys are worked out afresh.
	const all = { ...SHAPED };
	for ( const [ id, level ] of Object.entries( shaped ) ) {
		all[ id ] = { bodies: level.bodies, home: level.home, spares: level.spares, preview: level.preview, grownFrom: level.grownFrom };
	}
	const missing = writeProved( KEPT.map( ( row ) => [ ...row ] ), all );
	console.log( `proved.js written; ${ missing } places still have no level.` );
	process.exit( Object.keys( shaped ).length === places.length ? 0 : 1 );
}
