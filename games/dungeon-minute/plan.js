/**
 * Dungeon minute: lays out a floor. The same seed and depth always give
 * the same floor, and nothing here touches the page.
 *
 * What a floor promises, whatever else is on it:
 *
 *   - Every tile that is not wall can be walked to.
 *   - The start, the key (or the keeper who holds it) and the tile in
 *     front of the door are joined by plain floor: a way that crosses no
 *     spikes, no crumbling floor, no crate and no chest, and never passes
 *     beside a sleeping mimic, which bites whoever does. Traps and chests
 *     are only ever a shorter way or a prize, never the only way.
 *   - Nothing that bites starts within three steps of the hero, and no
 *     spikes are beside where the hero arrives.
 *   - Crumbling floor can never strand the hero: see firm().
 *
 * Tiles: '.' floor, '#' wall, '^' spikes, '~' crumbling floor, 'o' a pit
 * where floor has crumbled.
 */

import { GRID, MONSTERS, BOSS, LOOT, TROUBLE, rng, mix, isBossFloor, troubleFor, packFor } from './rules.js';

const W = GRID.w;
const H = GRID.h;
const N = W * H;

// Set by the checks, to see that they notice.
export const PLAN = { sealed: false, ambush: false, same: false, trapdoor: false, crowd: false, bossless: false, maze: false, bare: false, keyless: false, hard: false, far: false, barren: false, walled: false, spiky: false, quicksand: false, toothless: false, pairs: false };

export const at = ( x, y ) => y * W + x;
export const xOf = ( index ) => index % W;
export const yOf = ( index ) => Math.floor( index / W );
export const inside = ( x, y ) => x >= 0 && x < W && y >= 0 && y < H;
export const STEPS = [ [ 0, -1 ], [ 1, 0 ], [ 0, 1 ], [ -1, 0 ] ];
export const NEAR = Array.from( { length: N }, ( unused, index ) =>
	STEPS.map( ( [ dx, dy ] ) => [ xOf( index ) + dx, yOf( index ) + dy ] ).filter( ( [ x, y ] ) => inside( x, y ) ).map( ( [ x, y ] ) => at( x, y ) )
);
export const steps = ( a, b ) => Math.abs( xOf( a ) - xOf( b ) ) + Math.abs( yOf( a ) - yOf( b ) );

/**
 * How many steps every tile is from one, over the tiles that are open.
 *
 * @param {Function} open Whether a tile may be walked on, by its index.
 * @param {number}   from
 * @return {Int16Array} Steps, or -1 where there is no way.
 */
export function spread( open, from ) {
	const far = new Int16Array( N ).fill( -1 );
	far[ from ] = 0;
	const queue = [ from ];
	for ( let head = 0; head < queue.length; head++ ) {
		const here = queue[ head ];
		for ( const next of NEAR[ here ] ) {
			if ( far[ next ] < 0 && open( next ) ) {
				far[ next ] = far[ here ] + 1;
				queue.push( next );
			}
		}
	}
	return far;
}

/** Whether a tile of a floor is plain floor with nothing standing on it that has to be dealt with. */
export function plain( floor, index ) {
	// A sleeping mimic bites whoever steps beside it: its own tile and the four beside it are not plain floor.
	const teeth = ( each ) => each.kind === 'mimic' && ! each.awake && steps( at( each.x, each.y ), index ) <= ( PLAN.toothless ? 0 : 1 );
	return floor.tiles[ index ] === '.' && ! floor.blocks.has( index ) && ! floor.monsters.some( teeth );
}

/**
 * Whether crumbling floor can ever strand the hero. It cannot if the floor
 * that never falls (plain floor and spikes) is all one piece, and every
 * crumbling tile has such a tile beside it: wherever the hero stands,
 * there is firm floor to step to, and from firm floor everything firm
 * can be walked to, whatever has fallen in.
 */
export function firm( tiles ) {
	const solid = ( index ) => tiles[ index ] === '.' || tiles[ index ] === '^';
	const first = tiles.findIndex( ( tile, index ) => solid( index ) );
	const far = spread( solid, first );
	return tiles.every( ( tile, index ) => ( solid( index ) ? far[ index ] >= 0 : tile !== '~' || NEAR[ index ].some( solid ) ) );
}

/**
 * What a floor promises, measured. Used here to throw away a floor that
 * breaks a promise, and by the fairness check on every floor it sees.
 *
 * @return {{joined: boolean, safe: boolean, clear: boolean, route: number}}
 */
export function survey( floor ) {
	const start = at( floor.start.x, floor.start.y );
	const front = at( floor.exit.front.x, floor.exit.front.y );
	const holder = floor.monsters.find( ( each ) => each.holds );
	const key = [ ...floor.items ].find( ( [ , item ] ) => item.kind === 'key' )?.[ 0 ];
	const all = spread( ( index ) => floor.tiles[ index ] !== '#', start );
	const joined = floor.tiles.every( ( tile, index ) => tile === '#' || all[ index ] >= 0 );
	const safe = spread( ( index ) => plain( floor, index ), start );
	// The keeper stands on plain floor: reaching its tile is reaching it.
	const target = holder ? at( holder.x, holder.y ) : key;
	const goal = target === undefined || safe[ target ] < 0 ? 999 : safe[ target ];
	const whole = floor.tiles.every( ( tile, index ) => ! plain( floor, index ) || safe[ index ] >= 0 );
	const from = spread( ( index ) => plain( floor, index ), target ?? start );
	const out = from[ front ] < 0 ? 999 : from[ front ];
	const nearest = Math.min( 99, ...floor.monsters.map( ( each ) => steps( at( each.x, each.y ), start ) ) );
	return {
		joined,
		safe: goal < 999 && safe[ front ] >= 0 && whole,
		clear: nearest >= 3,
		// Crumbling floor can strand nobody, and no spikes are up beside the hero on arrival.
		firm: firm( floor.tiles ),
		calm: ! NEAR[ start ].some( ( index ) => floor.tiles[ index ] === '^' ),
		nearest,
		// Steps from the start to the key and on to the door, by the safe way.
		route: goal + out,
		toKey: goal,
	};
}

const pick = ( rand, list ) => list[ Math.floor( rand() * list.length ) ];
const between = ( rand, least, most ) => least + Math.floor( rand() * ( most - least + 1 ) );

function shuffle( rand, list ) {
	for ( let index = list.length - 1; index > 0; index-- ) {
		const other = Math.floor( rand() * ( index + 1 ) );
		[ list[ index ], list[ other ] ] = [ list[ other ], list[ index ] ];
	}
	return list;
}

/** Whether every tile that is not wall is still joined to every other. */
function joined( tiles ) {
	const first = tiles.findIndex( ( tile ) => tile !== '#' );
	const far = spread( ( index ) => tiles[ index ] !== '#', first );
	return tiles.every( ( tile, index ) => tile === '#' || far[ index ] >= 0 );
}

/** Builds a wall on a tile, unless that would cut the floor in two or leave too little of it. */
function wall( tiles, index, most ) {
	if ( tiles[ index ] === '#' || tiles.filter( ( tile ) => tile === '#' ).length >= most ) {
		return false;
	}
	tiles[ index ] = '#';
	if ( ! PLAN.sealed && ! joined( tiles ) ) {
		tiles[ index ] = '.';
		return false;
	}
	return true;
}

/** The walls of a floor, in one of a few manners, so floors do not all look alike. */
function walls( rand, depth, tiles ) {
	const most = depth === 1 ? 7 : 16;
	const stroke = () => {
		let x = between( rand, 0, W - 1 );
		let y = between( rand, 0, H - 1 );
		const [ dx, dy ] = pick( rand, STEPS );
		for ( let length = between( rand, 1, 4 ); length > 0 && inside( x, y ); length-- ) {
			wall( tiles, at( x, y ), most );
			x += dx;
			y += dy;
		}
	};
	const manner = depth === 1 ? pick( rand, [ 'strokes', 'pillars' ] ) : pick( rand, [ 'strokes', 'strokes', 'across', 'down', 'pillars', 'block' ] );
	if ( manner === 'across' ) {
		// A wall from side to side, with a gap or two.
		const y = between( rand, 2, H - 3 );
		const gaps = shuffle( rand, [ 0, 1, 2, 3, 4, 5, 6 ] ).slice( 0, between( rand, 1, 2 ) );
		for ( let x = 0; x < W; x++ ) {
			if ( ! gaps.includes( x ) ) {
				wall( tiles, at( x, y ), most );
			}
		}
	} else if ( manner === 'down' ) {
		const x = between( rand, 2, W - 3 );
		const gaps = shuffle( rand, [ 0, 1, 2, 3, 4, 5, 6, 7, 8 ] ).slice( 0, between( rand, 1, 2 ) );
		for ( let y = 0; y < H; y++ ) {
			if ( ! gaps.includes( y ) ) {
				wall( tiles, at( x, y ), most );
			}
		}
	} else if ( manner === 'pillars' ) {
		const share = depth === 1 ? 0.3 : 0.6;
		for ( let y = 1; y < H; y += 2 ) {
			for ( let x = 1; x < W; x += 2 ) {
				if ( rand() < share ) {
					wall( tiles, at( x, y ), most );
				}
			}
		}
	} else if ( manner === 'block' ) {
		// A block in the middle to go round, with a hole or two knocked in it.
		const left = between( rand, 1, 2 );
		const top = between( rand, 2, 3 );
		for ( let y = top; y < top + 3; y++ ) {
			for ( let x = left; x < left + 4 && x < W - 1; x++ ) {
				if ( rand() < 0.8 ) {
					wall( tiles, at( x, y ), most );
				}
			}
		}
	}
	for ( let count = depth === 1 ? between( rand, 1, 2 ) : manner === 'strokes' ? between( rand, 3, 5 ) : between( rand, 1, 3 ); count > 0; count-- ) {
		stroke();
	}
	if ( PLAN.maze ) {
		// Broken on purpose: the first floor is as walled as any.
		for ( let count = 0; count < 12; count++ ) {
			stroke();
		}
	}
}

/** One try at a floor; null if this roll of the dice cannot keep the promises. */
function build( rand, depth ) {
	const tiles = new Array( N ).fill( '.' );
	walls( rand, PLAN.maze ? 9 : depth, tiles );
	const boss = isBossFloor( depth ) && ! PLAN.bossless;
	const floor = { depth, tiles, spikesUp: true, blocks: new Map(), items: new Map(), monsters: [], boss, ids: 0 };
	const open = ( index ) => tiles[ index ] !== '#';

	// The door: somewhere in the ring, with floor in front of it.
	const doors = [];
	for ( let x = 0; x < W; x++ ) {
		doors.push( { x, y: -1, front: { x, y: 0 }, side: 'up' }, { x, y: H, front: { x, y: H - 1 }, side: 'down' } );
	}
	for ( let y = 0; y < H; y++ ) {
		doors.push( { x: -1, y, front: { x: 0, y }, side: 'left' }, { x: W, y, front: { x: W - 1, y }, side: 'right' } );
	}
	floor.exit = pick( rand, doors.filter( ( door ) => open( at( door.front.x, door.front.y ) ) ) );
	const front = at( floor.exit.front.x, floor.exit.front.y );
	const fromDoor = spread( open, front );
	if ( PLAN.walled ) {
		// Broken on purpose: the door is put in the middle of the floor, not in the wall round it.
		floor.exit = { ...floor.exit, x: 3, y: 4 };
	}

	// The hero starts well away from the door.
	const starts = tiles.map( ( tile, index ) => index ).filter( ( index ) => open( index ) && fromDoor[ index ] >= ( depth === 1 ? 4 : 5 ) );
	if ( ! starts.length ) {
		return null;
	}
	const start = pick( rand, starts );
	floor.start = { x: xOf( start ), y: yOf( start ) };
	const fromStart = spread( open, start );

	const taken = new Set( [ start, front ] );
	const free = ( index ) => tiles[ index ] === '.' && ! taken.has( index );
	const spots = ( test ) => tiles.map( ( tile, index ) => index ).filter( ( index ) => free( index ) && test( index ) );
	const monster = ( kind, index, more = {} ) => {
		const made = { id: ++floor.ids, kind, x: xOf( index ), y: yOf( index ), hp: MONSTERS[ kind ].hp, ready: rand() < 0.5, solid: rand() < 0.5, awake: kind !== 'mimic', ...more };
		floor.monsters.push( made );
		taken.add( index );
		return made;
	};

	// The key, or the keeper who holds it: not on the doorstep, and not a long walk on the first floor.
	let key;
	if ( boss ) {
		const lairs = spots( ( index ) => fromStart[ index ] >= 4 && fromDoor[ index ] >= 2 );
		if ( ! lairs.length ) {
			return null;
		}
		key = pick( rand, lairs );
		monster( 'keeper', key, { hp: BOSS.hp[ Math.min( BOSS.hp.length - 1, Math.floor( depth / BOSS.every ) - 1 ) ], holds: true, ready: false, firm: depth >= BOSS.firm } );
	} else {
		const places = spots( ( index ) => fromStart[ index ] >= 3 && fromDoor[ index ] >= 2 && ( PLAN.far || depth > 1 || fromStart[ index ] + fromDoor[ index ] <= 13 ) && ( ! PLAN.far || fromStart[ index ] + fromDoor[ index ] >= 16 ) );
		if ( ! places.length ) {
			return null;
		}
		key = pick( rand, places );
		if ( ! PLAN.keyless ) {
			floor.items.set( key, { kind: 'key' } );
		}
		taken.add( key );
	}

	// The promise: with this tile no longer plain, is all the plain floor still one piece?
	const whole = () => {
		const safe = spread( ( index ) => plain( floor, index ), start );
		return tiles.every( ( tile, index ) => ! plain( floor, index ) || safe[ index ] >= 0 );
	};

	// Traps. Most are put where a wall was, between two tiles a long walk apart: a shorter way, with a price.
	const hard = PLAN.hard || PLAN.maze ? 9 : depth;
	const shortcuts = () => shuffle( rand, tiles.map( ( tile, index ) => index ).filter( ( index ) => {
		if ( tiles[ index ] !== '#' ) {
			return false;
		}
		const [ x, y ] = [ xOf( index ), yOf( index ) ];
		const pairs = [ [ [ x - 1, y ], [ x + 1, y ] ], [ [ x, y - 1 ], [ x, y + 1 ] ] ];
		return pairs.some( ( [ a, b ] ) => inside( ...a ) && inside( ...b ) && tiles[ at( ...a ) ] === '.' && tiles[ at( ...b ) ] === '.' && spread( open, at( ...a ) )[ at( ...b ) ] >= 6 );
	} ) );
	// A trap may go on a tile if the promises still hold with it there: no spikes beside where the hero arrives,
	// and no crumbling floor that could strand anybody.
	const allowed = ( index, tile ) => {
		const before = tiles[ index ];
		tiles[ index ] = tile;
		const ok = ( PLAN.spiky || tile !== '^' || steps( index, start ) > 1 ) && ( PLAN.quicksand || firm( tiles ) ) && ( PLAN.trapdoor || PLAN.quicksand || whole() );
		tiles[ index ] = before;
		return ok;
	};
	const trap = ( tile, count ) => {
		for ( ; count > 0; count-- ) {
			const gap = rand() < 0.7 ? shortcuts().find( ( index ) => allowed( index, tile ) ) : undefined;
			if ( gap !== undefined ) {
				tiles[ gap ] = tile;
				continue;
			}
			const spot = shuffle( rand, spots( () => true ) ).slice( 0, 6 ).find( ( index ) => allowed( index, tile ) );
			if ( spot !== undefined ) {
				tiles[ spot ] = tile;
			}
		}
	};
	if ( hard >= 2 ) {
		trap( '^', between( rand, hard >= 4 ? 1 : 0, Math.min( 4, 1 + Math.floor( hard / 2 ) ) ) );
	}
	if ( hard >= 3 ) {
		trap( '~', PLAN.quicksand ? 9 : between( rand, 0, Math.min( 3, Math.floor( hard / 2 ) ) ) );
	}

	// Crates and chests stand on the floor, and may never be the only way.
	const block = ( kind, more ) => {
		for ( const index of shuffle( rand, spots( () => true ) ).slice( 0, 8 ) ) {
			floor.blocks.set( index, { kind, ...more } );
			if ( PLAN.trapdoor || whole() ) {
				taken.add( index );
				return index;
			}
			floor.blocks.delete( index );
		}
		return -1;
	};
	if ( hard >= 2 ) {
		for ( let count = between( rand, 0, Math.min( 3, 1 + Math.floor( hard / 3 ) ) ); count > 0; count-- ) {
			block( 'crate' );
		}
	}
	const holds = () => {
		let roll = rand();
		for ( const [ kind, share ] of LOOT.chest ) {
			roll -= share;
			if ( roll < 0 ) {
				return kind === 'gold' ? { holds: 'gold', worth: between( rand, ...LOOT.chestGold ) } : { holds: kind };
			}
		}
		return { holds: 'gold', worth: LOOT.chestGold[ 0 ] };
	};
	const chests = PLAN.bare ? 0 : depth === 1 ? ( rand() < 0.7 ? 1 : 0 ) : pick( rand, [ 0, 1, 1, 1, 2, 2 ] );
	for ( let count = 0; count < chests; count++ ) {
		// From the fourth floor a chest may be a mimic, which is a monster that has not woken.
		const trouble = floor.monsters.reduce( ( sum, each ) => sum + TROUBLE[ each.kind ], 0 );
		if ( depth >= MONSTERS.mimic.from && rand() < 0.28 && trouble + TROUBLE.mimic <= troubleFor( depth ) ) {
			const places = shuffle( rand, spots( ( index ) => steps( index, start ) >= 3 ) );
			for ( const index of places.slice( 0, 8 ) ) {
				const made = monster( 'mimic', index );
				// It may not sit beside the start, the key or the doorstep, nor cut the plain floor in two with its teeth.
				if ( PLAN.trapdoor || ( [ start, key, front ].every( ( spot ) => plain( floor, spot ) ) && whole() ) ) {
					break;
				}
				floor.monsters.splice( floor.monsters.indexOf( made ), 1 );
				taken.delete( index );
			}
		} else {
			block( 'chest', depth === 1 ? { holds: 'gold', worth: 3 } : holds() );
		}
	}

	// The monsters: more of them and tougher kinds the deeper it goes, and none near the start.
	const safe = spread( ( index ) => plain( floor, index ), start );
	const reach = PLAN.ambush ? 1 : depth === 1 ? 4 : 3;
	const lair = () => spots( ( index ) => safe[ index ] >= reach && steps( index, start ) >= reach );
	const kinds = [];
	const weigh = ( kind, weight ) => depth >= MONSTERS[ kind ].from && kinds.push( [ kind, weight ] );
	weigh( 'slime', Math.max( 1.5, 5 - depth * 0.4 ) );
	weigh( 'bat', 2.5 );
	weigh( 'skeleton', 1.5 + depth * 0.4 );
	weigh( 'ghost', 1 + ( depth - 5 ) * 0.4 );
	// So much trouble to a floor: what is on it already counts, and what is left is spent a monster at a time.
	let left = ( PLAN.crowd ? 14 : troubleFor( depth ) ) - floor.monsters.reduce( ( sum, each ) => sum + TROUBLE[ each.kind ], 0 );
	while ( left > 0 && floor.monsters.length < ( PLAN.crowd ? 9 : TROUBLE.most ) ) {
		const places = lair();
		if ( ! places.length ) {
			break;
		}
		const fits = kinds.filter( ( [ kind ] ) => TROUBLE[ kind ] <= left && ( PLAN.crowd || floor.monsters.filter( ( each ) => each.kind === kind ).length < packFor( kind, PLAN.pairs ? 9 : depth ) ) );
		let roll = rand() * fits.reduce( ( sum, [ , weight ] ) => sum + weight, 0 );
		const kind = fits.find( ( [ , weight ] ) => ( roll -= weight ) < 0 )?.[ 0 ] || 'slime';
		// The first floor's slime is asleep when the hero arrives: a first blow that cannot go wrong.
		monster( kind, pick( rand, places ), depth === 1 ? { ready: false } : {} );
		left -= TROUBLE[ kind ];
	}

	// Things to pick up, each on its own tile of plain floor.
	const drop = ( kind, more = {} ) => {
		const places = spots( ( index ) => safe[ index ] >= 0 );
		if ( places.length ) {
			const index = pick( rand, places );
			floor.items.set( index, { kind, ...more } );
			taken.add( index );
		}
	};
	if ( ! PLAN.bare ) {
		for ( let count = between( rand, 2, 4 ); count > 0; count-- ) {
			drop( 'gold', { worth: LOOT.coin } );
		}
		const maybe = ( kind, share ) => rand() < share && drop( kind );
		maybe( 'hourglass', boss ? 1 : depth === 1 ? 0 : 0.34 );
		maybe( 'heart', depth === 1 ? 0 : 0.3 );
		maybe( 'sword', boss ? 0.7 : depth === 1 ? 0 : 0.16 );
		maybe( 'bomb', depth === 1 ? 0 : 0.2 );
		maybe( 'scroll', depth === 1 ? 0 : 0.14 );
	}

	floor.chests = [ ...floor.blocks.values() ].filter( ( block ) => block.kind === 'chest' ).length;

	// Torches on the wall round the floor, away from the door: only to look at.
	floor.torches = [];
	for ( const x of shuffle( rand, [ 0, 1, 2, 3, 4, 5, 6 ] ).slice( 0, 3 ) ) {
		if ( ! ( floor.exit.y === -1 && Math.abs( floor.exit.x - x ) < 1 ) ) {
			floor.torches.push( { x, y: -1 } );
		}
	}
	return floor;
}

/** A floor with nothing on it but the key: what is used if no roll of the dice will do, which the check says never happens. */
function empty( depth ) {
	const floor = { depth, tiles: new Array( N ).fill( '.' ), spikesUp: true, blocks: new Map(), items: new Map(), monsters: [], boss: false, ids: 0, spare: true, chests: 0 };
	floor.exit = { x: 3, y: -1, front: { x: 3, y: 0 }, side: 'up' };
	floor.start = { x: 3, y: 8 };
	floor.items.set( at( 3, 4 ), { kind: 'key' } );
	floor.torches = [ { x: 1, y: -1 }, { x: 5, y: -1 } ];
	return floor;
}

/**
 * @param {number} seed  The run's seed.
 * @param {number} depth Which floor, from 1.
 * @return {Object} The floor.
 */
export function createFloor( seed, depth ) {
	for ( let attempt = 0; attempt < 60; attempt++ ) {
		const floor = PLAN.barren ? null : build( rng( mix( PLAN.same ? 1 : seed, depth, attempt ) ), depth );
		if ( ! floor ) {
			continue;
		}
		const found = survey( floor );
		const broken = PLAN.sealed || PLAN.trapdoor || PLAN.ambush || PLAN.keyless || PLAN.far || PLAN.walled || PLAN.spiky || PLAN.quicksand;
		if ( broken || ( found.joined && found.safe && found.clear && found.firm && found.calm && found.route <= ( depth === 1 ? 14 : 30 ) ) ) {
			floor.attempt = attempt;
			return floor;
		}
	}
	return empty( depth );
}
