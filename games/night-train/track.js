/**
 * Lays the line for one night: a main line that splits at junctions into
 * branches, which hold stations, coal, crossings or buffers and then join the
 * main line again. A branch may fork a second time before it rejoins.
 *
 * The same seed and night always give the same line. Nothing here touches the
 * page.
 *
 * A piece is one run of rail: where it starts and ends, the path it takes
 * across the screen as [ s, x ] knots, what stands beside it, and what its
 * far end leads to (a junction, another piece, a buffer or the terminus).
 */

import { GEO, JOURNEY, CROWDS, FORK, cruise, rng } from './rules.js';

/**
 * Where a piece is across the screen at a place along the line.
 *
 * @param {Object} piece
 * @param {number} s
 * @return {number} Art pixels from the middle of the screen.
 */
export function pieceX( piece, s ) {
	const knots = piece.knots;
	if ( s <= knots[ 0 ][ 0 ] ) {
		return knots[ 0 ][ 1 ];
	}
	for ( let index = 1; index < knots.length; index++ ) {
		if ( s <= knots[ index ][ 0 ] ) {
			const [ fromS, fromX ] = knots[ index - 1 ];
			const [ toS, toX ] = knots[ index ];
			return toS === fromS ? toX : fromX + ( ( toX - fromX ) * ( s - fromS ) ) / ( toS - fromS );
		}
	}
	return knots[ knots.length - 1 ][ 1 ];
}

/** What the sign for a branch must say: what stands on it, and whether it forks again. */
export function signOf( branch ) {
	return {
		icon: branch.kind,
		pips: branch.kind === 'station' ? CROWDS.findIndex( ( range ) => range && branch.crowd >= range[ 0 ] && branch.crowd <= range[ 1 ] ) : 0,
		fork: branch.end.type === 'junction',
	};
}

/** Whether a branch can be taken and lived through, whatever follows on it. */
export function survivable( branch ) {
	if ( branch.end.type === 'buffer' ) {
		return false;
	}
	return branch.end.type !== 'junction' || branch.end.junction.branches.some( survivable );
}

const pick = ( random, list ) => list[ Math.floor( random() * list.length ) ];
const between = ( random, [ low, high ] ) => low + Math.floor( random() * ( high - low + 1 ) );
const blend = ( from, to, share ) => from + ( to - from ) * Math.max( 0, Math.min( 1, share ) );

/** Picks one name from a table of weights. */
function weighted( random, table ) {
	const total = Object.values( table ).reduce( ( sum, weight ) => sum + weight, 0 );
	let roll = random() * total;
	for ( const [ name, weight ] of Object.entries( table ) ) {
		roll -= weight;
		if ( roll < 0 ) {
			return name;
		}
	}
	return Object.keys( table )[ 0 ];
}

const station = ( random, pips ) => ( { kind: 'station', crowd: between( random, CROWDS[ pips ] ) } );
// The junctions whose rich branch forks again onto a buffer.
const BUFFERED = [ 'greedFork', 'escape', 'threeFork' ];
const BUFFER = { kind: 'buffer' };
const PLAIN = { kind: 'plain' };

/**
 * What one junction and its branches hold, before any of it is laid.
 *
 * @param {Function} random
 * @param {number}   progress Share of the journey done.
 * @param {number}   index    Which junction of the night, from 0.
 * @param {Object}   memo     What recent junctions were, so the mix stays varied.
 * @param {string}   sabotage A rule to break on purpose, for the check.
 * @param {number}   night    Counted from 1.
 * @return {Object} { name, branches, lever, tunnel, lead, tail }
 */
function design( random, progress, index, memo, sabotage, night ) {
	// The modest branch: a few passengers, coal, a crossing, or nothing at all.
	const modest = () => {
		if ( memo.sinceCoal >= 3 && sabotage !== 'dry' ) {
			return { kind: 'coal' };
		}
		const name = weighted( random, { station: 6, coal: sabotage === 'dry' ? 0 : 4, crossing: 4, plain: 6 } );
		return name === 'station' ? station( random, 1 ) : { kind: name };
	};
	const rich = () => ( sabotage === 'even' ? station( random, 1 ) : station( random, 3 ) );
	// How far the second junction of a fork is from the first. It is set in
	// seconds at the speed the train will be doing, some forks tighter than
	// others, and never closer than its own signs need.
	const reach = () => {
		const tightest = blend( FORK.gentle, FORK.tight, ( progress - 0.1 ) / 0.5 );
		const seconds = sabotage === 'rush' ? 0.4 : tightest + Math.max( 0, FORK.loose - tightest ) * random() ** 3;
		return Math.max( FORK.room, seconds * cruise( progress, night ) );
	};
	const trap = () => ( sabotage === 'tame' ? { ...PLAIN } : { ...BUFFER } );
	// A branch that forks to a rich station on one side and a buffer on the other.
	const greedFork = () => {
		const first = random() < 0.5;
		const subs = first ? [ rich(), trap() ] : [ trap(), rich() ];
		const toBuffer = random() < FORK.toBuffer;
		return { kind: 'plain', fork: { reach: reach(), branches: subs, lever: ( first ? 1 : 0 ) ^ ( toBuffer ? 0 : 1 ) } };
	};
	// A station on the branch itself, then a fork: one way out, one buffer.
	const escape = () => {
		const first = random() < 0.5;
		const subs = first ? [ { ...PLAIN }, trap() ] : [ trap(), { ...PLAIN } ];
		const toBuffer = random() < FORK.toBuffer;
		return { ...station( random, sabotage === 'even' ? 1 : 2 ), kind: 'station', fork: { reach: 0, branches: subs, lever: ( first ? 1 : 0 ) ^ ( toBuffer ? 0 : 1 ) } };
	};
	const shuffle = ( list ) => {
		for ( let at = list.length - 1; at > 0; at-- ) {
			const other = Math.floor( random() * ( at + 1 ) );
			[ list[ at ], list[ other ] ] = [ list[ other ], list[ at ] ];
		}
		return list;
	};

	const spec = { tunnel: false, lead: 10, tail: Math.round( blend( 40, 10, progress ) + random() * 20 ) };

	// The first three junctions are the same every night: a station, a buffer, a fork.
	if ( index === 0 ) {
		const left = random() < 0.5;
		const branches = left ? [ station( random, 1 ), { ...PLAIN } ] : [ { ...PLAIN }, station( random, 1 ) ];
		return { ...spec, name: 'pick', branches, lever: left ? 1 : 0, lead: 200 };
	}
	if ( index === 1 ) {
		const left = random() < 0.5;
		const branches = left ? [ { ...BUFFER }, station( random, 1 ) ] : [ station( random, 1 ), { ...BUFFER } ];
		return { ...spec, name: 'danger', branches, lever: sabotage === 'default' ? ( left ? 1 : 0 ) : left ? 0 : 1 };
	}
	if ( index === 2 ) {
		const left = random() < 0.5;
		const first = random() < 0.5;
		// The first fork is a kind one: its points are already set for the station.
		const fork = { kind: 'plain', fork: { reach: 120, branches: first ? [ rich(), trap() ] : [ trap(), rich() ], lever: first ? 0 : 1 } };
		const branches = left ? [ fork, station( random, 1 ) ] : [ station( random, 1 ), fork ];
		return { ...spec, name: 'greedFork', branches, lever: left ? 1 : 0 };
	}

	let table;
	if ( sabotage === 'flat' ) {
		table = { pick: 1, danger: 1 };
	} else if ( progress < 0.14 ) {
		table = { pick: 1, danger: 2, treat: 2, greedFork: 4 };
	} else if ( progress < 0.3 ) {
		table = { danger: 1, treat: 2, greedFork: 4, escape: 2, safeFork: 1 };
	} else {
		table = { three: 1, threeFork: 3, greedFork: 3.5, escape: 2, treat: 1.5, safeFork: 1 };
	}
	// Never the same thing three times running.
	if ( memo.last === memo.before && table[ memo.last ] && Object.keys( table ).length > 1 ) {
		table = { ...table };
		delete table[ memo.last ];
	}
	// Never more than two forks with a buffer running: the third junction is
	// something else, so crossings, coal and three ways come between them.
	if ( memo.buffered >= 2 && sabotage !== 'run' ) {
		table = { ...table };
		BUFFERED.forEach( ( kind ) => delete table[ kind ] );
	}
	const name = weighted( random, table );
	let branches;
	switch ( name ) {
		case 'pick':
			branches = shuffle( [ station( random, 1 ), { ...PLAIN } ] );
			break;
		case 'danger':
			branches = shuffle( [ { ...BUFFER }, modest() ] );
			break;
		case 'treat':
			branches = shuffle( [ station( random, 2 ), random() < 0.5 ? { kind: 'crossing' } : modest() ] );
			if ( branches[ 0 ].kind === branches[ 1 ].kind ) {
				branches[ 1 ] = { kind: 'crossing' };
			}
			break;
		case 'greedFork':
			branches = shuffle( [ greedFork(), modest() ] );
			break;
		case 'escape':
			branches = shuffle( [ escape(), modest() ] );
			break;
		case 'safeFork': {
			const subs = shuffle( [ station( random, 2 ), modest() ] );
			branches = shuffle( [ { kind: 'plain', fork: { reach: reach(), branches: subs, lever: Math.floor( random() * 2 ) } }, station( random, 1 ) ] );
			break;
		}
		case 'three':
			branches = shuffle( [ { ...BUFFER }, station( random, 2 ), modest() ] );
			break;
		default: {
			// A fork may only hang off an outer branch: the middle one has no room.
			const outer = random() < 0.5 ? 0 : 2;
			const rest = shuffle( [ modest(), station( random, 1 ) ] );
			if ( rest[ 0 ].kind === 'station' ) {
				rest[ 0 ] = { kind: 'crossing' };
			}
			branches = [ null, null, null ];
			branches[ outer ] = greedFork();
			branches[ 1 ] = rest[ 0 ];
			branches[ 2 - outer ] = rest[ 1 ];
			break;
		}
	}
	spec.name = name;
	spec.branches = branches;
	spec.lever = Math.floor( random() * branches.length );
	if ( sabotage === 'default' ) {
		spec.lever = branches.findIndex( ( branch ) => branch.kind !== 'buffer' );
		branches.forEach( ( branch ) => {
			if ( branch.fork ) {
				branch.fork.lever = branch.fork.branches.findIndex( ( sub ) => sub.kind !== 'buffer' );
			}
		} );
	}
	if ( sabotage !== 'flat' ) {
		const odds = progress < 0.5 ? 0 : progress < 0.68 ? 0.25 : progress < 0.86 ? 0.45 : 0.15;
		// Every night has its tunnels: two at the least.
		// The first comes early, before the night gets quick, so the dark can be learned.
		// And one more comes soon after the middle, where the night would otherwise go quiet.
		spec.tunnel = random() < odds || ( progress > ( sabotage === 'late' ? 0.6 : 0.37 ) && memo.tunnels < 1 ) || ( progress > 0.58 && ! memo.middle && sabotage !== 'gap' ) || ( progress > 0.8 && memo.tunnels < 2 );
		memo.tunnels += spec.tunnel ? 1 : 0;
		memo.middle ||= spec.tunnel && progress >= 0.55;
		if ( spec.tunnel && sabotage !== 'blind' ) {
			// A fork out of a tunnel is set back, so its signs are in the light long enough to read.
			const room = FORK.afterTunnel * cruise( progress, night );
			branches.forEach( ( branch ) => branch.fork && ( branch.fork.reach = Math.max( branch.fork.reach, room ) ) );
		}
		// Back to back: later in the night, some junctions follow hard on the last.
		if ( progress > 0.5 && random() < 0.3 ) {
			spec.tail = 8;
		}
	}
	return spec;
}

/**
 * Lays one night's line.
 *
 * @param {Object} options
 * @param {number} options.seed
 * @param {number} options.night    Counted from 1.
 * @param {string} options.sabotage A rule to break on purpose, for the check.
 * @return {Object} { seed, night, length, arriveAt, first, pieces, junctions, blocks, tunnels }
 */
export function createNight( { seed = 1, night = 1, sabotage = '' } = {} ) {
	const random = rng( ( seed * 7919 + night * 104729 ) | 0 );
	const track = { seed, night, length: 0, arriveAt: 0, first: null, pieces: [], junctions: [], blocks: [], tunnels: [] };
	const piece = ( props ) => {
		const made = { id: track.pieces.length, s0: 0, s1: 0, knots: [], items: [], end: null, from: null, index: 0, kind: 'main', crowd: 0, block: -1, ...props };
		track.pieces.push( made );
		return made;
	};
	const junction = ( props ) => {
		const made = { id: track.junctions.length, at: 0, x: 0, gantryAt: 0, side: 0, branches: [], signs: [], lever: 0, root: true, tunnel: null, block: -1, parent: null, touched: false, touchedAt: -10, setS: -Infinity, passed: false, ...props };
		track.junctions.push( made );
		return made;
	};
	// From a place on the line out to a branch: slowly over the blades, then straight across.
	const swing = ( from, x, dx, length ) => [
		[ from, x ],
		[ from + GEO.blade, x + dx * GEO.bladeShare ],
		[ from + length, x + dx ],
	];

	let main = piece( { s0: -260 } );
	track.first = main;
	let cursor = 0;
	const memo = { last: '', before: '', sinceCoal: 0, tunnels: 0, middle: false, buffered: 0 };

	/** Puts what a branch holds beside it, and returns where its contents end. */
	const furnish = ( rail, spec, from, side ) => {
		rail.kind = spec.kind;
		rail.crowd = spec.crowd || 0;
		if ( spec.kind === 'buffer' ) {
			rail.s1 = from + GEO.buffer;
			rail.knots.push( [ rail.s1, rail.knots[ rail.knots.length - 1 ][ 1 ] ] );
			rail.items.push( { type: 'buffer', s: rail.s1 } );
			rail.end = { type: 'buffer' };
			return rail.s1 + 12;
		}
		if ( spec.kind === 'plain' ) {
			return from + 20;
		}
		const item = { type: spec.kind, s: from + GEO.content / 2, side };
		if ( spec.kind === 'station' ) {
			item.crowd = spec.crowd;
			item.length = GEO.station;
		}
		rail.items.push( item );
		return from + GEO.content;
	};

	for ( let index = 0; cursor < JOURNEY.length - 480; index++ ) {
		const spec = design( random, cursor / JOURNEY.length, index, memo, sabotage, night );
		const block = { index, name: spec.name, s0: cursor, s1: 0, stations: 0, junctions: [], tunnel: null };
		track.blocks.push( block );

		let gantryAt = cursor + spec.lead;
		let at = gantryAt + GEO.gantry;
		if ( spec.tunnel ) {
			const from = gantryAt + GEO.beforeTunnel;
			block.tunnel = { s0: from, s1: from + 70 + Math.floor( random() * 30 ) };
			track.tunnels.push( block.tunnel );
			at = block.tunnel.s1 + GEO.afterTunnel;
			if ( sabotage === 'tunnel' ) {
				// The signs stand inside the tunnel, where nobody can read them.
				gantryAt = block.tunnel.s0 + 20;
			}
		}
		main.s1 = at;
		main.knots = [ [ main.s0, 0 ], [ at, 0 ] ];
		const root = junction( { at, gantryAt, lever: spec.lever, tunnel: block.tunnel, block: index } );
		block.junctions.push( root );
		main.end = { type: 'junction', junction: root };

		if ( sabotage === 'trap' && index === 6 ) {
			spec.branches = spec.branches.map( () => ( { ...BUFFER } ) );
		}

		const offsets = spec.branches.length === 2 ? GEO.two : GEO.three;
		const leaves = [];
		// How far up the line the furthest thing in this block stands.
		let far = at + GEO.diverge + 20;
		spec.branches.forEach( ( branchSpec, way ) => {
			const dx = offsets[ way ];
			const rail = piece( { s0: at, from: root, index: way, block: index, knots: dx ? swing( at, 0, dx, GEO.diverge ) : [ [ at, 0 ] ] } );
			root.branches.push( rail );
			let reached = furnish( rail, branchSpec, at + GEO.diverge, Math.sign( dx ) || 1 );
			far = Math.max( far, reached );
			if ( branchSpec.kind === 'buffer' ) {
				return;
			}
			if ( ! branchSpec.fork ) {
				leaves.push( { rail, reached } );
				return;
			}
			// The branch forks again. Its own signs need room before its points.
			const second = Math.round( Math.max( branchSpec.kind === 'plain' ? at : reached + GEO.gantryFork + 2, at + branchSpec.fork.reach ) );
			const fork = junction( { at: second, x: dx, gantryAt: second - GEO.gantryFork, side: Math.sign( dx ), lever: branchSpec.fork.lever, root: false, block: index, parent: root } );
			block.junctions.push( fork );
			rail.s1 = second;
			rail.knots.push( [ second, dx ] );
			rail.end = { type: 'junction', junction: fork };
			branchSpec.fork.branches.forEach( ( subSpec, subWay ) => {
				const subDx = GEO.fork[ subWay ];
				const sub = piece( { s0: second, from: fork, index: subWay, block: index, knots: swing( second, dx, subDx, GEO.divergeFork ) } );
				fork.branches.push( sub );
				reached = furnish( sub, subSpec, second + GEO.divergeFork, Math.sign( subDx ) );
				far = Math.max( far, reached );
				if ( subSpec.kind !== 'buffer' ) {
					leaves.push( { rail: sub, reached } );
				}
			} );
		} );

		const mergeFrom = far + 6;
		const mergeTo = mergeFrom + GEO.merge;
		const onward = piece( { s0: mergeTo } );
		for ( const { rail } of leaves ) {
			const x = rail.knots[ rail.knots.length - 1 ][ 1 ];
			rail.knots.push( [ mergeFrom, x ] );
			if ( x ) {
				rail.knots.push( [ mergeTo - GEO.blade, x * GEO.bladeShare ] );
			}
			rail.knots.push( [ mergeTo, 0 ] );
			rail.s1 = mergeTo;
			rail.end = { type: 'piece', piece: onward };
		}
		for ( const each of block.junctions ) {
			each.signs = each.branches.map( signOf );
		}
		if ( sabotage === 'liar' && index === 5 ) {
			// One sign is swapped for a lie.
			const lied = root.signs.find( ( sign ) => sign.icon === 'buffer' ) || root.signs[ 0 ];
			Object.assign( lied, lied.icon === 'buffer' ? { icon: 'station', pips: 2 } : { icon: 'buffer', pips: 0 } );
		}
		const rails = track.pieces.filter( ( rail ) => rail.block === index );
		block.rails = rails;
		block.stations = rails.filter( ( rail ) => rail.kind === 'station' ).length;
		const coal = rails.some( ( rail ) => rail.kind === 'coal' );
		memo.sinceCoal = coal ? 0 : memo.sinceCoal + 1;
		memo.before = memo.last;
		memo.last = spec.name;
		memo.buffered = BUFFERED.includes( spec.name ) ? memo.buffered + 1 : 0;
		block.s1 = mergeTo;
		cursor = mergeTo + spec.tail;
		main = onward;
	}

	// The terminus: a long straight into a station by the sea.
	track.length = cursor + 330;
	track.arriveAt = track.length - JOURNEY.arrive;
	main.s1 = track.length;
	main.knots = [ [ main.s0, 0 ], [ track.length, 0 ] ];
	main.end = { type: 'terminus' };
	main.items.push( { type: 'terminus', s: track.length - 70, length: 140 } );
	return track;
}
