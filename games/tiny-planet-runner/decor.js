/**
 * What grows on the planet as the laps go by. Every item has a fixed place
 * and the number of completed laps it first appears at, so the planet at any
 * lap is always the same planet with more on it.
 */

import { MILESTONES } from './rules.js';

/**
 * The landmark each milestone adds, in the order of MILESTONES. They stand
 * together a little way past the flag, so each new one is run past in the
 * quiet stretch right after the lap that earned it.
 */
export const LANDMARKS = [
	{ type: 'tree', news: 'A tree grew', angle: 0.55 },
	{ type: 'house', news: 'A house appeared', angle: 0.85 },
	{ type: 'tower', news: 'A lighthouse appeared', angle: 1.15 },
	{ type: 'moon', news: 'A moon rose', angle: 0 },
];

// Smaller things that fill the laps between milestones.
const EXTRAS = [
	{ type: 'bush', angle: 4.55, from: 2 },
	{ type: 'bush', angle: 2.75, from: 6 },
	{ type: 'tree', angle: 3.6, from: 10 },
	{ type: 'bush', angle: 5.65, from: 14 },
];

// Scenery big enough that an obstacle in front of it would be hard to read.
const BIG = [ 'tree', 'bush', 'house', 'tower' ];

/**
 * @param {Object[]} decor From layDecor().
 * @param {number}   laps  Completed laps.
 * @return {number[]} Angles that obstacles must keep off on the next lap.
 */
export function blockedAngles( decor, laps ) {
	return decor.filter( ( item ) => item.from <= laps && BIG.includes( item.type ) ).map( ( item ) => item.angle );
}

/**
 * @param {Function} random Returns 0 to 1.
 * @return {Object[]} Items with a type, an angle on the planet, and "from":
 *         the completed laps at which the item appears.
 */
export function layDecor( random ) {
	const items = [];
	// Keep clear of the flag at angle 0.
	const anywhere = () => 0.35 + random() * 5.6;

	// Craters on the face of the planet. They turn with it, which is what
	// shows the planet turning at all.
	for ( let index = 0; index < 14; index++ ) {
		items.push( {
			type: 'crater',
			angle: random() * Math.PI * 2,
			depth: 0.15 + random() * 0.6,
			size: 2 + Math.floor( random() * 3 ),
			from: Math.max( 0, index - 2 ),
		} );
	}
	for ( let index = 0; index < 30; index++ ) {
		items.push( { type: 'tuft', angle: anywhere(), from: Math.floor( Math.max( 0, index - 1 ) / 2 ) } );
	}
	for ( let index = 0; index < 10; index++ ) {
		items.push( { type: 'flower', angle: anywhere(), from: index + 1 } );
	}
	EXTRAS.forEach( ( extra ) => items.push( { ...extra } ) );
	LANDMARKS.forEach( ( landmark, index ) => items.push( { type: landmark.type, angle: landmark.angle, from: MILESTONES[ index ], landmark: true } ) );
	return items;
}
