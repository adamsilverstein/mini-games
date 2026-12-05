/**
 * The levels. A garden is eight of them, played in one sitting.
 *
 * The first four of the first garden are made by hand, and each shows one
 * thing without a word. All the rest are grown from a number by generate(),
 * and the numbers kept in GARDENS are ones that tools/find-levels.mjs has
 * proved can be finished by shots a thumb can make. tools/check-levels.mjs
 * proves it again for every level here, each time it runs.
 */

import { FIELD, KINDS, MOON, LEVELS_PER_GARDEN, seeded, cosOf, sinOf } from './rules.js';

const rock = ( x, y, r ) => ( { kind: 'rock', x, y, r } );
const ice = ( x, y, r ) => ( { kind: 'ice', x, y, r } );
const puff = ( x, y, r ) => ( { kind: 'puff', x, y, r } );

/*
 * Made by hand. The gardener starts on `home`, which is already a garden, so
 * the first screen shows what a bare rock is meant to become.
 */
const MADE = [
	// 1. Drag back, let go: two rocks close by, straight up the screen.
	{ bodies: [ rock( 90, 218, 11 ), rock( 52, 150, 10 ), rock( 124, 92, 10 ) ], home: 0, spares: 3, preview: 1.6 },
	// 2. Pull bends a path: the big rock in the middle leans on any seed thrown past it at the far one.
	{ bodies: [ rock( 90, 226, 10 ), rock( 150, 150, 9 ), rock( 84, 128, 13 ), rock( 40, 52, 9 ) ], home: 0, spares: 3, preview: 1.5 },
	// 3. Ice: a seed bounces off once. A gentle throw falls back and takes.
	{ bodies: [ rock( 90, 226, 10 ), ice( 90, 128, 12 ), rock( 36, 70, 9 ), rock( 146, 62, 9 ) ], home: 0, spares: 3, preview: 1.4 },
	// 4. A cloud has no ground, only pull: aim to one side of it and the seed comes round.
	{ bodies: [ rock( 40, 222, 10 ), puff( 90, 140, 13 ), rock( 128, 218, 9 ), rock( 138, 60, 10 ), rock( 38, 76, 9 ) ], home: 0, spares: 3, preview: 1.3 },
];

/*
 * What a grown level holds, by garden and place in it. `rocks` counts every
 * body that blooms, the ice, the moonlet and the gardener's own included.
 */
function recipe( garden, index, random ) {
	if ( garden === 0 ) {
		return [
			null, null, null, null,
			// 5 meets the hungry pebble, 6 the moonlet, and the last two mix what came before.
			{ rocks: 5, ice: 0, puffs: 0, pebbles: 1, moon: 0, spares: 3, preview: 1.2 },
			{ rocks: 5, ice: 0, puffs: 0, pebbles: 0, moon: 1, spares: 3, preview: 1.1 },
			{ rocks: 6, ice: 1, puffs: 1, pebbles: 0, moon: 0, spares: 3, preview: 1 },
			{ rocks: 6, ice: 1, puffs: 0, pebbles: 1, moon: 1, spares: 3, preview: 1 },
		][ index ];
	}
	const made = { rocks: [ 4, 5, 5, 6, 6, 6, 7, 7 ][ index ], ice: 0, puffs: 0, pebbles: 0, moon: 0, spares: index < 5 ? 3 : 2, preview: Math.max( 0.7, [ 1.2, 1.15, 1.1, 1, 0.95, 0.9, 0.85, 0.8 ][ index ] - 0.05 * ( garden - 1 ) ) };
	let extras = [ 1, 1, 2, 2, 2, 3, 3, 3 ][ index ];
	while ( extras > 0 ) {
		const pick = [ 'ice', 'puffs', 'pebbles', 'moon' ][ Math.floor( random() * 4 ) ];
		const most = { ice: 2, puffs: 2, pebbles: 2, moon: 1 }[ pick ];
		if ( made[ pick ] < most ) {
			made[ pick ]++;
			extras--;
		}
	}
	return made;
}

const EDGE = 12;
// Nothing sits this near the top, where a line of coaching may show.
const TOP = 22;

/** Whether a body may sit here: inside the garden and clear of the others' rings. */
function fits( spec, placed ) {
	if ( spec.x < spec.r + EDGE || spec.x > FIELD.width - spec.r - EDGE || spec.y < spec.r + TOP || spec.y > FIELD.height - spec.r - EDGE ) {
		return false;
	}
	const ring = KINDS[ spec.kind ].ring( spec.r );
	for ( const other of placed ) {
		const otherRing = KINDS[ other.kind ].ring( other.r );
		const gap = Math.max( ring + other.r, otherRing + spec.r ) + 3 + ( other.sweep || 0 );
		const dx = spec.x - other.x;
		const dy = spec.y - other.y;
		if ( dx * dx + dy * dy < gap * gap ) {
			return false;
		}
	}
	return true;
}

/**
 * Grows a level from a number. The same number always grows the same level.
 *
 * @param {number} seed
 * @param {number} garden 0 for the first.
 * @param {number} index  Place in the garden, 0 to 7.
 * @return {Object|null} A level, or null if this number makes nothing that fits.
 */
export function generate( seed, garden, index ) {
	const random = seeded( seed );
	const want = recipe( garden, index, random );
	const between = ( low, high ) => low + Math.floor( random() * ( high - low + 1 ) );
	for ( let attempt = 0; attempt < 40; attempt++ ) {
		const placed = [];
		const list = [];
		if ( want.moon ) {
			// The moonlet's rock first, with the whole lap kept clear for it.
			list.push( { kind: 'rock', r: between( 10, 12 ), parent: true } );
		}
		for ( let count = want.rocks - want.ice - want.moon * 2; count > 0; count-- ) {
			list.push( { kind: 'rock', r: between( 7, 11 ) } );
		}
		for ( let count = want.ice; count > 0; count-- ) {
			list.push( { kind: 'ice', r: between( 9, 12 ) } );
		}
		for ( let count = want.puffs; count > 0; count-- ) {
			list.push( { kind: 'puff', r: between( 10, 13 ) } );
		}
		for ( let count = want.pebbles; count > 0; count-- ) {
			list.push( { kind: 'pebble', r: 4 } );
		}
		let ok = true;
		for ( const spec of list ) {
			let done = false;
			for ( let tries = 0; tries < 80 && ! done; tries++ ) {
				spec.x = between( 0, FIELD.width );
				spec.y = between( 0, FIELD.height );
				if ( spec.parent ) {
					const lap = KINDS.rock.ring( spec.r ) + 5 + 3;
					// The lap must fit in the garden, and nothing else may sit on it.
					if ( spec.x < lap + 14 || spec.x > FIELD.width - lap - 14 || spec.y < lap + TOP + 6 || spec.y > FIELD.height - lap - 14 ) {
						continue;
					}
					spec.lap = lap;
					spec.sweep = lap + 5 - KINDS.rock.ring( spec.r ) + 4;
				}
				done = fits( spec, placed );
			}
			if ( ! done ) {
				ok = false;
				break;
			}
			placed.push( spec );
		}
		if ( ! ok ) {
			continue;
		}
		const bodies = placed.map( ( { kind, x, y, r } ) => ( { kind, x, y, r } ) );
		if ( want.moon ) {
			bodies.push( { kind: 'rock', r: 5, orbit: { parent: 0, radius: placed[ 0 ].lap, start: between( 0, MOON.stations - 1 ) * MOON.steps + between( 0, 119 ), dir: random() < 0.5 ? 1 : -1 } } );
		}
		// The gardener starts on a plain rock that stays put.
		const plain = bodies.map( ( body, at ) => ( body.kind === 'rock' && ! body.orbit ? at : -1 ) ).filter( ( at ) => at >= 0 );
		const home = plain[ Math.floor( random() * plain.length ) ];
		return { bodies, home, spares: want.spares, preview: want.preview, seed };
	}
	return null;
}

/*
 * The numbers each garden grows from, found by tools/find-levels.mjs. A 0 in
 * the first garden is a level made by hand.
 */
export const GARDENS = [
	[ 0, 0, 0, 0, 401, 501, 613, 702 ],
	[ 1001, 1101, 1202, 1310, 1415, 1507, 1601, 1709 ],
	[ 2001, 2102, 2202, 2301, 2401, 2509, 2604, 2710 ],
	[ 3001, 3101, 3206, 3323, 3401, 3503, 3613, 3701 ],
];

/** @return {Object} The level at this place: { id, garden, index, bodies, home, spares, preview }. */
export function levelAt( garden, index ) {
	const made = garden === 0 && index < MADE.length;
	const level = made ? MADE[ index ] : generate( GARDENS[ garden ][ index ], garden, index );
	return { ...level, id: `${ garden + 1 }-${ index + 1 }`, garden, index, made };
}

export const GARDEN_COUNT = GARDENS.length;
export { LEVELS_PER_GARDEN, MADE };

/** Where a moonlet stands at one of its stations: for drawing its lap. */
export function stationPoint( parent, orbit, station ) {
	const angle = orbit.start + orbit.dir * station * MOON.steps;
	return { x: parent.x + orbit.radius * cosOf( angle ), y: parent.y + orbit.radius * sinOf( angle ) };
}
