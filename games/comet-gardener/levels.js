/**
 * The levels. A garden is eight of them, played in one sitting.
 *
 * The first four of the first garden are made by hand, and each shows one
 * thing without a word. All the rest are grown from a number by generate(),
 * and the numbers kept in proved.js are ones that tools/find-levels.mjs has
 * proved can be finished by shots a thumb can make. Where no number grows a
 * level that passes, tools/shape-levels.mjs takes a grown one and moves its
 * bodies until it does, and proved.js keeps the bodies. tools/check-levels.mjs
 * proves everything again for every level here, each time it runs.
 */

import { FIELD, KINDS, MOON, LEVELS_PER_GARDEN, seeded, cosOf, sinOf } from './rules.js';
import { GARDENS, SHAPED, STRANDS, LOST } from './proved.js';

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
	// 4. A cloud has no ground, only pull. The far rock sits behind one: no straight throw gets there, and a seed sent round the cloud does.
	{ bodies: [ rock( 76, 209, 10 ), puff( 129, 69, 16 ), rock( 88, 70, 9 ), rock( 129, 123, 10 ), rock( 150, 34, 8 ) ], home: 0, spares: 3, preview: 1.3 },
];

/*
 * What a grown level holds, by garden and place in it. `rocks` counts every
 * body that blooms, the ice, the moonlet and the gardener's own included.
 * Later gardens have a shorter preview and, from the third, fewer spare seeds
 * in their second half. They are made harder by how the rocks lie, not by
 * having more of them: a harder garden costs more seeds a rock, so the last
 * two have a rock or two fewer, and a sitting stays about the same length.
 */
const ROCKS = [ [ 3, 4, 4, 5, 5, 5, 6, 6 ], [ 5, 5, 5, 5, 6, 6, 6, 6 ], [ 5, 5, 5, 5, 5, 6, 6, 6 ], [ 5, 5, 5, 5, 5, 5, 6, 6 ] ];
const PREVIEW = [ [ 1.6, 1.5, 1.4, 1.3, 1.2, 1.1, 1, 1 ], [ 1, 1, 0.95, 0.95, 0.9, 0.9, 0.85, 0.85 ], [ 0.8, 0.8, 0.75, 0.75, 0.7, 0.7, 0.65, 0.65 ], [ 0.6, 0.6, 0.55, 0.55, 0.5, 0.5, 0.45, 0.45 ] ];
// The first garden brings the special bodies in one at a time.
const FIRST = [ null, null, null, null, { pebbles: 1 }, { moon: 1, puffs: 1 }, { ice: 1, puffs: 1 }, { ice: 1, puffs: 1, pebbles: 1 } ];

/**
 * Whether the level at this place must have a swing rock: one meant to be
 * reached by bending a seed round something. The finder demands one here and
 * the check looks for it. Every other level has one; the last level of the
 * last two gardens is its biggest and is left to be hard in its own way, and
 * the third level of each later garden has one as well. 1-4 is made by hand
 * around its own.
 */
export function wantsSwing( garden, index ) {
	if ( garden === 0 ) {
		return index === 3 || index === 5 || index === 7;
	}
	return index % 2 === 1 ? garden < 2 || index < LEVELS_PER_GARDEN - 1 : index === 2;
}

function recipe( garden, index, random ) {
	const row = Math.min( garden, ROCKS.length - 1 );
	const made = { rocks: ROCKS[ row ][ index ], ice: 0, puffs: 0, pebbles: 0, moon: 0, spares: garden >= 2 && index >= 4 ? 2 : 3, preview: PREVIEW[ row ][ index ] };
	if ( garden === 0 ) {
		return { ...made, ...FIRST[ index ], tuck: index === 5 || index === 7 };
	}
	// Every other level tucks one rock away in a corner behind a cloud or a pebble.
	made.tuck = index % 2 === 1;
	let extras = index < 4 ? 2 : 3;
	while ( extras > 0 ) {
		const pick = [ 'ice', 'puffs', 'puffs', 'pebbles', 'moon' ][ Math.floor( random() * 5 ) ];
		const most = { ice: 2, puffs: 2, pebbles: 2, moon: 1 }[ pick ];
		if ( made[ pick ] < most ) {
			made[ pick ]++;
			extras--;
		}
	}
	if ( made.tuck && ! made.puffs && ! made.pebbles ) {
		made.puffs = 1;
	}
	return made;
}

export const EDGE = 12;
// Nothing sits this near the top, where a line of coaching may show.
export const TOP = 22;
// A cloud or a pebble may sit with a rock inside its ring, bending every seed
// thrown from it or at it, but never nearer than this to the rock's surface.
export const NEAR = { puff: 16, pebble: 22 };

const pulls = ( kind ) => kind === 'puff' || kind === 'pebble';

/** The least distance between the middles of two bodies. */
export function leastGap( one, other ) {
	if ( pulls( one.kind ) && pulls( other.kind ) ) {
		return 40;
	}
	if ( pulls( one.kind ) !== pulls( other.kind ) && ! one.sweep && ! other.sweep ) {
		const puller = pulls( one.kind ) ? one : other;
		const rock = pulls( one.kind ) ? other : one;
		return NEAR[ puller.kind ] + puller.r + rock.r;
	}
	// Two rocks: neither sits inside the other's ring.
	return Math.max( KINDS[ one.kind ].ring( one.r ) + other.r, KINDS[ other.kind ].ring( other.r ) + one.r ) + 3 + ( one.sweep || 0 ) + ( other.sweep || 0 );
}

/** Whether a body may sit here: inside the garden and clear of the others. */
function fits( spec, placed ) {
	if ( spec.x < spec.r + EDGE || spec.x > FIELD.width - spec.r - EDGE || spec.y < spec.r + TOP || spec.y > FIELD.height - spec.r - EDGE ) {
		return false;
	}
	for ( const other of placed ) {
		const gap = leastGap( spec, other );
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
		if ( want.tuck ) {
			// One rock goes in a corner, and the first cloud or pebble will stand guard in front of it.
			const tucked = list.find( ( spec ) => ! spec.parent );
			tucked.corner = [ random() < 0.5 ? 0 : 1, random() < 0.5 ? 0 : 1 ];
			tucked.r = between( 7, 9 );
		}
		let guard = want.tuck;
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
				if ( spec.corner ) {
					spec.x = spec.corner[ 0 ] ? FIELD.width - spec.r - EDGE - between( 0, 12 ) : spec.r + EDGE + between( 0, 12 );
					spec.y = spec.corner[ 1 ] ? FIELD.height - spec.r - EDGE - between( 0, 14 ) : spec.r + TOP + between( 0, 14 );
				}
				const tucked = placed.find( ( other ) => other.corner );
				if ( pulls( spec.kind ) && guard && tucked && tries < 40 ) {
					// The guard: between the tucked rock and the middle of the garden, as near as it
					// may stand. A cloud on guard is a big one.
					if ( spec.kind === 'puff' ) {
						spec.r = between( 13, 16 );
					}
					const tx = FIELD.width / 2 - tucked.x + between( -24, 24 );
					const ty = FIELD.height / 2 - tucked.y + between( -30, 30 );
					const length = Math.hypot( tx, ty ) || 1;
					const out = NEAR[ spec.kind ] + spec.r + tucked.r + 1 + random() * 6;
					spec.x = Math.round( tucked.x + ( tx / length ) * out );
					spec.y = Math.round( tucked.y + ( ty / length ) * out );
				} else if ( pulls( spec.kind ) && tries < 60 ) {
					// A cloud or a pebble hugs a rock on the side its nearest neighbour is, a
					// little off the line between them: the obvious throw, either way, bends.
					const rocks = placed.filter( ( other ) => ! pulls( other.kind ) );
					const one = rocks[ between( 0, rocks.length - 1 ) ];
					let two = null;
					for ( const other of rocks ) {
						if ( other !== one && ( ! two || Math.hypot( other.x - one.x, other.y - one.y ) < Math.hypot( two.x - one.x, two.y - one.y ) ) ) {
							two = other;
						}
					}
					if ( ! two ) {
						continue;
					}
					const length = Math.hypot( two.x - one.x, two.y - one.y ) || 1;
					const out = NEAR[ spec.kind ] + spec.r + one.r + 1 + random() * 8;
					const aside = ( random() < 0.5 ? -1 : 1 ) * ( 4 + random() * 12 );
					spec.x = Math.round( one.x + ( ( two.x - one.x ) / length ) * out - ( ( two.y - one.y ) / length ) * aside );
					spec.y = Math.round( one.y + ( ( two.y - one.y ) / length ) * out + ( ( two.x - one.x ) / length ) * aside );
				}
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
			if ( done && pulls( spec.kind ) ) {
				guard = false;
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

/**
 * @return {Object} The level at this place: { id, garden, index, bodies, home, spares, preview, strands, lost }.
 *                  `strands` lists its alleys and `lost` those no shot leads on from; see proved.js.
 */
export function levelAt( garden, index ) {
	const made = garden === 0 && index < MADE.length;
	const id = `${ garden + 1 }-${ index + 1 }`;
	// Made by hand, or shaped by tools/shape-levels.mjs, or grown from its number.
	const level = made ? MADE[ index ] : SHAPED[ id ] || generate( GARDENS[ garden ][ index ], garden, index );
	return { ...level, id, garden, index, made, strands: STRANDS[ id ] || [], lost: LOST[ id ] || [] };
}

export const GARDEN_COUNT = GARDENS.length;
export { LEVELS_PER_GARDEN, MADE, GARDENS, SHAPED, STRANDS, LOST };

/** Where a moonlet stands at one of its stations: for drawing its lap. */
export function stationPoint( parent, orbit, station ) {
	const angle = orbit.start + orbit.dir * station * MOON.steps;
	return { x: parent.x + orbit.radius * cosOf( angle ), y: parent.y + orbit.radius * sinOf( angle ) };
}
