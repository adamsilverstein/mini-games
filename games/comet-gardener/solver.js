/**
 * Proves a level can be finished by shots a thumb can make.
 *
 * A flight does not depend on which rocks have bloomed, only on where the
 * gardener stands and where the moonlets are. So for each such standpoint the
 * solver flies a grid of shots once (every 2 degrees, every 4% of power) and
 * notes what each lands on. Everything else is looked up from those tables.
 *
 * A shot is "steady" if it and its eight neighbours on the grid all land on
 * the same bare rock: the aim can be 2 degrees off either way and the power
 * 4% off, and the seed still gets there. Only steady shots count as a way
 * through a level. No DOM here.
 */

import { ANGLES, POWERS, TOLERANCE, MOON, angleOf } from './rules.js';
import { createRun, launch, settleShot, makeSeed, throwSeed, flyStep, placeMoons, tricksOf, FLYING, HIT } from './sim.js';

export const GRID = {
	angles: ANGLES / TOLERANCE.angle,
	powers: POWERS / TOLERANCE.power + 1,
};
const SHOTS = GRID.angles * GRID.powers;

export const shotAngle = ( shot ) => Math.floor( shot / GRID.powers ) * TOLERANCE.angle;
export const shotPower = ( shot ) => ( shot % GRID.powers ) * TOLERANCE.power;

const tables = new WeakMap();

/** Sets which bodies count as bloomed, from a bit each, and returns how they were. */
function wear( run, mask ) {
	let was = 0;
	for ( const body of run.bodies ) {
		if ( body.bloomed ) {
			was |= 1 << body.index;
		}
		body.bloomed = Boolean( mask & ( 1 << body.index ) );
	}
	return was;
}

/**
 * What every shot on the grid lands on, thrown from one rock with the
 * moonlets at one station and these bodies in bloom. A garden's air is still,
 * so a flight changes once a rock on its way has bloomed; but only then, so
 * most of a table is copied from the one where nothing but the standpoint
 * had bloomed, and only the shots that pass through a garden's ring are flown again.
 *
 * @return {{final: Int8Array, steps: Uint16Array, tricks: Uint8Array, rings: Uint16Array}} Per shot: the body hit or -1, the steps flown, whether it did a trick, and the rings it went through.
 */
export function tableFor( run, home = run.home, station = run.station, mask = 1 << home ) {
	if ( ! tables.has( run.level ) ) {
		tables.set( run.level, new Map() );
	}
	const cache = tables.get( run.level );
	mask |= 1 << home;
	const place = home * MOON.stations + ( run.moons.length ? station : 0 );
	const key = `${ place }/${ mask }`;
	if ( cache.has( key ) ) {
		return cache.get( key );
	}
	const plain = mask === 1 << home ? null : tableFor( run, home, station, 1 << home );
	const others = mask & ~( 1 << home );
	const table = { final: new Int8Array( SHOTS ), steps: new Uint16Array( SHOTS ), tricks: new Uint8Array( SHOTS ), rings: new Uint16Array( SHOTS ) };
	const seed = makeSeed( run.bodies.length );
	const was = wear( run, mask );
	for ( let shot = 0; shot < SHOTS; shot++ ) {
		if ( plain && ! ( plain.rings[ shot ] & others ) ) {
			// It never came near a garden: it flies just as it did.
			table.final[ shot ] = plain.final[ shot ];
			table.steps[ shot ] = plain.steps[ shot ];
			table.tricks[ shot ] = plain.tricks[ shot ];
			table.rings[ shot ] = plain.rings[ shot ];
			continue;
		}
		placeMoons( run, station, 0 );
		throwSeed( seed, run.bodies[ home ], shotAngle( shot ), shotPower( shot ) );
		let code = FLYING;
		// No flight lasts this long; one that does counts as landing nowhere.
		while ( code === FLYING && seed.n < 1200 ) {
			code = flyStep( run, seed, station );
		}
		table.final[ shot ] = code === HIT ? seed.hit : -1;
		table.steps[ shot ] = seed.n;
		table.tricks[ shot ] = code === HIT && tricksOf( seed ).length ? 1 : 0;
		table.rings[ shot ] = seed.rings;
	}
	wear( run, was );
	placeMoons( run, run.station, run.moved );
	cache.set( key, table );
	return table;
}

/** The bare rock a shot blooms, given which bodies have bloomed (a bit each), or -1. */
export function blooms( run, table, shot, mask ) {
	const hit = table.final[ shot ];
	return hit >= 0 && run.bodies[ hit ].blooms && ! ( mask & ( 1 << hit ) ) ? hit : -1;
}

/**
 * How far a shot can be off, in grid squares each way, and still bloom the
 * same rock: 0 if a neighbour misses, 1 if it is steady, more if there is room to spare.
 */
export function slack( run, table, shot, mask, most = 4 ) {
	const target = blooms( run, table, shot, mask );
	if ( target < 0 ) {
		return -1;
	}
	const angle = Math.floor( shot / GRID.powers );
	const power = shot % GRID.powers;
	for ( let reach = 1; reach <= most; reach++ ) {
		for ( let da = -reach; da <= reach; da++ ) {
			for ( let dp = -reach; dp <= reach; dp++ ) {
				if ( Math.max( Math.abs( da ), Math.abs( dp ) ) !== reach ) {
					continue;
				}
				// The thumb cannot pull past full power or under none, so those squares are the edge ones.
				const p = Math.max( 0, Math.min( GRID.powers - 1, power + dp ) );
				const a = ( angle + da + GRID.angles ) % GRID.angles;
				if ( blooms( run, table, a * GRID.powers + p, mask ) !== target ) {
					return reach - 1;
				}
			}
		}
	}
	return most;
}

/**
 * The rocks that can be bloomed from a standpoint, each with its steadiest
 * shot and how many steady shots there are.
 *
 * @return {Map<number,{shot: number, slack: number, steady: number, any: number}>} By body index.
 */
export function targetsFrom( run, home, station, mask ) {
	const table = tableFor( run, home, station, mask );
	const found = new Map();
	for ( let shot = 0; shot < SHOTS; shot++ ) {
		const target = blooms( run, table, shot, mask );
		if ( target < 0 ) {
			continue;
		}
		if ( ! found.has( target ) ) {
			found.set( target, { shot: -1, slack: 0, steady: 0, any: 0 } );
		}
		const entry = found.get( target );
		entry.any++;
		const room = slack( run, table, shot, mask );
		if ( room >= 1 ) {
			entry.steady++;
		}
		// The steadiest shot; between equals, the gentler one, which is easier to judge.
		if ( room > entry.slack ) {
			entry.slack = room;
			entry.shot = shot;
		}
	}
	return found;
}

const planners = new WeakMap();

/**
 * Everything worked out about a level, kept so that it is only worked out once.
 *
 * @return {Object} { all, stations, optionsAt, finish, waits, hopeful, possible, placeOf }.
 */
export function plannerFor( run ) {
	if ( planners.has( run.level ) ) {
		return planners.get( run.level );
	}
	const stations = run.moons.length ? MOON.stations : 1;
	let all = 0;
	for ( const body of run.bodies ) {
		if ( body.blooms ) {
			all |= 1 << body.index;
		}
	}
	const options = new Map();
	const optionsAt = ( home, station, mask ) => {
		const key = ( mask * 16 + home ) * 8 + ( station % stations );
		if ( ! options.has( key ) ) {
			options.set( key, targetsFrom( run, home, station % stations, mask ) );
		}
		return options.get( key );
	};

	// The best way on from here with no seed wasted: the route whose tightest shot is loosest.
	const best = new Map();
	const finish = ( home, station, mask ) => {
		if ( mask === all ) {
			return { margin: 99, next: -1 };
		}
		const key = ( mask * 16 + home ) * 8 + ( station % stations );
		if ( best.has( key ) ) {
			return best.get( key );
		}
		let found = { margin: 0, next: -1 };
		for ( const [ target, entry ] of optionsAt( home, station, mask ) ) {
			if ( entry.slack < 1 ) {
				continue;
			}
			const rest = finish( target, ( station + 1 ) % stations, mask | ( 1 << target ) );
			const margin = Math.min( entry.slack, rest.margin );
			if ( margin > found.margin ) {
				found = { margin, next: target };
			}
		}
		best.set( key, found );
		return found;
	};

	// The fewest seeds that must be thrown away, waiting for a moonlet to come round, to
	// finish from here by steady shots: Infinity if no wait is long enough.
	const cost = new Map();
	const waits = ( home, station, mask ) => {
		if ( mask === all ) {
			return 0;
		}
		const key = ( mask * 16 + home ) * 8 + ( station % stations );
		if ( cost.has( key ) ) {
			return cost.get( key );
		}
		let least = Infinity;
		for ( let wait = 0; wait < stations && wait < least; wait++ ) {
			for ( const [ target, entry ] of optionsAt( home, station + wait, mask ) ) {
				if ( entry.slack >= 1 ) {
					least = Math.min( least, wait + waits( target, ( station + wait + 1 ) % stations, mask | ( 1 << target ) ) );
				}
			}
		}
		cost.set( key, least );
		return least;
	};

	// Is there slack here? With the moonlets where they are, the level can be finished
	// from this place by steady shots, with no more seeds spent waiting than the level
	// has to spare. A place where that fails is an alley: the game marks it.
	const hopeful = ( home, mask, station = 0 ) => waits( home, station, mask ) <= run.spares;

	// Could it be finished from here by any shots at all, the narrowest included, and seeds without end?
	const chance = new Map();
	const possible = ( home, mask ) => {
		if ( mask === all ) {
			return true;
		}
		const key = mask * 16 + home;
		if ( chance.has( key ) ) {
			return chance.get( key );
		}
		let can = false;
		for ( let station = 0; station < stations && ! can; station++ ) {
			for ( const target of optionsAt( home, station, mask ).keys() ) {
				if ( possible( target, mask | ( 1 << target ) ) ) {
					can = true;
					break;
				}
			}
		}
		chance.set( key, can );
		return can;
	};

	// A place as one number, and back again.
	const placeOf = ( key ) => ( { station: key % 8, home: Math.floor( key / 8 ) % 16, mask: Math.floor( key / 128 ) } );

	const planner = { all, stations, optionsAt, finish, waits, hopeful, possible, placeOf };
	planners.set( run.level, planner );
	return planner;
}

/**
 * A place as one number: the rock stood on, the bodies in bloom (a bit each)
 * and the station the moonlets are at, which is 0 on a level with none.
 */
export function placeKey( run, home, mask, station ) {
	return ( mask * 16 + home ) * 8 + ( run.moons.length ? station % MOON.stations : 0 );
}

/** Which bodies have bloomed, a bit each. */
export function maskOf( run ) {
	let mask = 0;
	for ( const body of run.bodies ) {
		if ( body.blooms && body.bloomed ) {
			mask |= 1 << body.index;
		}
	}
	return mask;
}

/**
 * Works a level right through.
 *
 * @param {Object} run  A fresh run of the level.
 * @param {number} most Give up once more alleys than this are found, and return { tooMany: true }
 *                      alone. For the finder, which has no use for a level with too many.
 * @return {Object} { solvable, route, margin, states, places, deadEnds, strands, lost, firstSafe, forks }.
 *                  route is the steadiest way to bloom everything with no seed
 *                  wasted; margin is the slack of its tightest shot; deadEnds
 *                  counts the alleys: places a player can get to that have no
 *                  slack (see hopeful() above), listed in strands; lost lists
 *                  those of them that no shot at all leads on from; forks
 *                  counts standpoints on the route with a real choice.
 */
export function solve( run, most = Infinity ) {
	const { all, stations, optionsAt, finish, hopeful, possible } = plannerFor( run );
	const start = maskOf( run );

	// Everywhere a player can get to, by any shot at all, lucky ones included. A seed
	// that blooms nothing moves the moonlets on a station too, so the same rock with the
	// same gardens is a different place for each station.
	const seen = new Set();
	const queue = [ [ run.home, start, run.station ] ];
	let deadEnds = 0;
	// The alleys, each as placeKey() makes it, and those of them no shot at all leads on from.
	const strands = [];
	const lost = [];
	while ( queue.length ) {
		const [ home, mask, station ] = queue.pop();
		const key = placeKey( run, home, mask, station );
		if ( seen.has( key ) ) {
			continue;
		}
		seen.add( key );
		if ( mask !== all && ! hopeful( home, mask, station ) ) {
			deadEnds++;
			strands.push( key );
			if ( deadEnds > most ) {
				return { tooMany: true };
			}
			if ( ! possible( home, mask ) ) {
				lost.push( key );
			}
		}
		if ( mask === all ) {
			continue;
		}
		const next = ( station + 1 ) % stations;
		queue.push( [ home, mask, next ] );
		for ( const target of optionsAt( home, station, mask ).keys() ) {
			queue.push( [ target, mask | ( 1 << target ), next ] );
		}
	}

	const route = [];
	let forks = 0;
	let at = { home: run.home, station: run.station, mask: start };
	const first = finish( at.home, at.station, at.mask );
	let step = first;
	while ( step.next >= 0 ) {
		const here = optionsAt( at.home, at.station, at.mask );
		const entry = here.get( step.next );
		const steady = [ ...here.values() ].filter( ( other ) => other.slack >= 1 ).length;
		if ( steady >= 2 ) {
			forks++;
		}
		route.push( { from: at.home, station: at.station, target: step.next, angle: shotAngle( entry.shot ), power: shotPower( entry.shot ), slack: entry.slack, steady: entry.steady, choices: steady } );
		at = { home: step.next, station: ( at.station + 1 ) % stations, mask: at.mask | ( 1 << step.next ) };
		step = finish( at.home, at.station, at.mask );
	}
	// Does the level begin in an alley, or can the very first seed, wherever it lands, put the gardener in one?
	let firstSafe = hopeful( run.home, start, run.station );
	for ( const target of optionsAt( run.home, run.station, start ).keys() ) {
		firstSafe &&= hopeful( target, start | ( 1 << target ), ( run.station + 1 ) % stations );
	}
	strands.sort( ( one, other ) => one - other );
	lost.sort( ( one, other ) => one - other );
	return { solvable: at.mask === all, route, margin: first.margin, states: seen.size, places: [ ...seen ], deadEnds, strands, lost, firstSafe, forks };
}

/**
 * Flies a route for real, shot by shot, and each shot again with the aim and
 * the power pushed every way a thumb might be off. Nothing is looked up here:
 * every seed is thrown through launch() as the game throws it.
 *
 * @param {Object} level
 * @param {Array}  route From solve().
 * @return {string[]} What went wrong; empty if every throw bloomed the rock it was meant for.
 */
export function verifyRoute( level, route ) {
	const problems = [];
	for ( let upTo = 0; upTo < route.length; upTo++ ) {
		for ( let da = -TOLERANCE.angle; da <= TOLERANCE.angle; da += TOLERANCE.angle / 2 ) {
			for ( let dp = -TOLERANCE.power; dp <= TOLERANCE.power; dp++ ) {
				const run = createRun( level );
				for ( let shot = 0; shot < upTo; shot++ ) {
					launch( run, route[ shot ].angle, route[ shot ].power );
					settleShot( run );
				}
				const { angle, power, target } = route[ upTo ];
				const before = run.bare;
				launch( run, ( angle + da + ANGLES ) % ANGLES, Math.max( 0, Math.min( POWERS, power + dp ) ) );
				settleShot( run );
				if ( run.home !== target || run.bare !== before - 1 ) {
					problems.push( `shot ${ upTo + 1 } at rock ${ target } misses when the aim is ${ da / 2 } degrees and the power ${ dp * 2 }% off` );
				}
			}
		}
	}
	return problems;
}

/**
 * For each rock still to bloom at the start, how many other rocks a gardener
 * could stand on and hit it with a dead-straight throw: aimed right at its
 * middle, at any power, with the moonlets at any station, and with everything
 * else in bloom so that nothing but the rock itself can catch the seed (the
 * kindest case). A rock with few such standpoints is tucked away: getting a
 * seed to it takes a bend.
 *
 * @param {Object} run A fresh run of the level.
 * @return {Map<number,number>} Body index to count of standpoints.
 */
export function straightReach( run ) {
	const stations = run.moons.length ? MOON.stations : 1;
	const seed = makeSeed( run.bodies.length );
	const reach = new Map();
	for ( const target of run.bodies ) {
		if ( ! target.blooms || target.index === run.level.home ) {
			continue;
		}
		const was = wear( run, ~( 1 << target.index ) );
		let count = 0;
		for ( const from of run.bodies ) {
			if ( ! from.blooms || from === target ) {
				continue;
			}
			let reached = false;
			for ( let station = 0; station < stations && ! reached; station++ ) {
				for ( let power = 0; power <= POWERS && ! reached; power += TOLERANCE.power ) {
					placeMoons( run, station, 0 );
					throwSeed( seed, from, angleOf( target.x - from.x, target.y - from.y ), power );
					let code = FLYING;
					while ( code === FLYING && seed.n < 1200 ) {
						code = flyStep( run, seed, station );
					}
					reached = code === HIT && seed.hit === target.index;
				}
			}
			count += reached ? 1 : 0;
		}
		wear( run, was );
		reach.set( target.index, count );
	}
	placeMoons( run, run.station, run.moved );
	return reach;
}

/**
 * A level's swing rock, if it has one: a rock meant to be reached by bending
 * a seed round something. It is the rock a dead-straight throw reaches from
 * the fewest other rocks, and it counts only if that is at most `from` of
 * them and it is out of straight reach from at least `share` of them.
 *
 * @param {Object} run   A fresh run of the level.
 * @param {number} from  The most rocks it may be hit straight from.
 * @param {number} share The least share of the other rocks it must be out of straight reach from.
 * @return {{rock: number, reach: number, others: number}|null}
 */
export function swingRock( run, from, share ) {
	const others = run.bodies.filter( ( body ) => body.blooms ).length - 1;
	let found = null;
	for ( const [ rock, reach ] of straightReach( run ) ) {
		if ( reach <= from && others - reach >= others * share && ( ! found || reach < found.reach ) ) {
			found = { rock, reach, others };
		}
	}
	return found;
}

/**
 * Every rock the first seed of a level can land on, by any throw the sling
 * can make: each angle and each power, not only the solver's grid.
 *
 * @param {Object} run A fresh run of the level.
 * @return {Set<number>} Body indexes.
 */
export function firstLandings( run ) {
	const seed = makeSeed( run.bodies.length );
	const landings = new Set();
	for ( let angle = 0; angle < ANGLES; angle++ ) {
		for ( let power = 0; power <= POWERS; power++ ) {
			placeMoons( run, run.station, 0 );
			throwSeed( seed, run.bodies[ run.home ], angle, power );
			let code = FLYING;
			while ( code === FLYING && seed.n < 1200 ) {
				code = flyStep( run, seed, run.station );
			}
			if ( code === HIT && run.bodies[ seed.hit ].blooms && ! run.bodies[ seed.hit ].bloomed ) {
				landings.add( seed.hit );
			}
		}
	}
	placeMoons( run, run.station, run.moved );
	return landings;
}

/**
 * A trick on offer from where the gardener stands: a throw that swings or
 * laps on its way to a bare rock, and still blooms that rock with a trick
 * when the aim or the power is a grid square off, which is what the solver
 * calls steady. Of all such throws, one with the most room around it. The
 * game goes by this to show a trick when one is there to be had, and
 * check-levels.mjs flies what it offers.
 *
 * @param {Object} run A level waiting for a throw.
 * @return {{target: number, angle: number, power: number, room: number}|null}
 */
export function trickOnOffer( run ) {
	const mask = maskOf( run );
	const table = tableFor( run, run.home, run.station, mask );
	// How many grid squares each way a shot can be off and still bloom the same rock with a trick.
	const room = ( shot, target ) => {
		const angle = Math.floor( shot / GRID.powers );
		const power = shot % GRID.powers;
		for ( let reach = 1; reach <= 3; reach++ ) {
			for ( let da = -reach; da <= reach; da++ ) {
				for ( let dp = -reach; dp <= reach; dp++ ) {
					const near = ( ( angle + da + GRID.angles ) % GRID.angles ) * GRID.powers + Math.max( 0, Math.min( GRID.powers - 1, power + dp ) );
					if ( blooms( run, table, near, mask ) !== target || ! table.tricks[ near ] ) {
						return reach - 1;
					}
				}
			}
		}
		return 3;
	};
	const seed = makeSeed( run.bodies.length );
	let best = null;
	for ( let shot = 0; shot < SHOTS; shot++ ) {
		const target = blooms( run, table, shot, mask );
		if ( target < 0 || ! table.tricks[ shot ] ) {
			continue;
		}
		const wide = room( shot, target );
		if ( wide < 1 || ( best && wide <= best.room ) ) {
			continue;
		}
		// A swing or a lap, as the coaching says: not only a bounce off ice.
		placeMoons( run, run.station, 0 );
		throwSeed( seed, run.bodies[ run.home ], shotAngle( shot ), shotPower( shot ) );
		let code = FLYING;
		while ( code === FLYING && seed.n < 1200 ) {
			code = flyStep( run, seed, run.station );
		}
		if ( code === HIT && tricksOf( seed ).some( ( trick ) => trick !== 'ricochet' ) ) {
			best = { target, angle: shotAngle( shot ), power: shotPower( shot ), room: wide };
		}
	}
	placeMoons( run, run.station, run.moved );
	return best;
}

/**
 * Is this place an alley: one with no slack to finish the level from? A
 * level out of levels.js carries the list, from proved.js, and that is what
 * the game goes by; a level still being grown has none yet and is worked out.
 *
 * @param {Object} run
 * @param {number} home    The rock stood on.
 * @param {number} mask    The bodies in bloom, a bit each.
 * @param {number} station Where the moonlets are.
 */
export function inAlley( run, home = run.home, mask = maskOf( run ), station = run.station ) {
	if ( Array.isArray( run.level.strands ) ) {
		return run.level.strands.includes( placeKey( run, home, mask, station ) );
	}
	return ! plannerFor( run ).hopeful( home, mask, station );
}

/** Is this an alley that no shot at all leads on from? Only a level out of levels.js can say. */
export function isLost( run ) {
	return Array.isArray( run.level.lost ) && run.level.lost.includes( placeKey( run, run.home, maskOf( run ), run.station ) );
}

/**
 * What the game shows of a rock a throw is headed for: the rocks in steady
 * reach from it once it has bloomed, and whether landing there would leave
 * the gardener in an alley. The level's own list of alleys says that, from
 * proved.js; check-levels.mjs holds both to what the solver works out.
 *
 * @param {Object} run    A level waiting for a throw.
 * @param {number} target The bare rock the throw is headed for.
 * @return {{from: number, to: number[], stuck: boolean}}
 */
export function lookAhead( run, target ) {
	const mask = maskOf( run ) | ( 1 << target );
	const station = run.moons.length ? ( run.station + 1 ) % MOON.stations : 0;
	const to = [];
	for ( const [ index, entry ] of plannerFor( run ).optionsAt( target, station, mask ) ) {
		if ( entry.slack >= 1 ) {
			to.push( index );
		}
	}
	return { from: target, to, stuck: inAlley( run, target, mask, station ) };
}
