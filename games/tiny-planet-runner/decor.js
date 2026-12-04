/**
 * What grows on the planet as the laps go by. Every item has a fixed place
 * and the number of completed laps it first appears at, so the planet at any
 * lap is always the same planet with more on it.
 */

import { MILESTONES } from './rules.js';

/** The landmark each milestone adds, in the order of MILESTONES. */
export const LANDMARKS = [
	{ type: 'tree', name: 'Tree', angle: 1.95 },
	{ type: 'house', name: 'House', angle: 3.75 },
	{ type: 'tower', name: 'Lighthouse', angle: 5.1 },
	{ type: 'moon', name: 'Moon', angle: 0.6 },
];

// Smaller things that fill the laps between milestones.
const EXTRAS = [
	{ type: 'bush', angle: 4.55, from: 2 },
	{ type: 'bush', angle: 2.75, from: 6 },
	{ type: 'tree', angle: 0.95, from: 10 },
	{ type: 'bush', angle: 5.65, from: 14 },
];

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
