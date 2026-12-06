/**
 * Where everything is on the playfield, in art pixels. Pure sums, so the
 * check tool can test that nine floors fit a small phone and that a tap
 * lands on the floor under it.
 *
 * The whole building is always on screen: planning a route needs every
 * floor in view, so the camera never scrolls. Floors get shorter as the
 * building grows instead, down to the least a sign, a patience bar and a
 * figure need.
 */

import { SHIFT } from './rules.js';

export const SIZES = {
	// The least and most a floor is tall.
	// The least a floor is tall with nothing overlapping: a sign, a bar, a figure and the slab.
	floorFull: 32,
	// The very least, on a short screen with nine floors: signs then sit a little over hats.
	floorMin: 30,
	floorMax: 52,
	slab: 3,
	ground: 9,
	roof: 7,
	// The same, when every row counts.
	groundTight: 6,
	roofTight: 4,
	shaft: 62,
	car: 58,
	// Each waiting passenger's share of the wing, at least and at most.
	queueMin: 11,
	queue: 13,
	plate: 12,
	// The most a thumb travels, in CSS pixels, to take the car from the
	// bottom of the building to the top. Up to that, the car moves exactly
	// as far as the thumb does.
	thumbSpan: 420,
};

/**
 * @param {Object} options
 * @param {number} options.width  Playfield width in art pixels.
 * @param {number} options.height Playfield height.
 * @param {number} options.top    Art pixels kept clear of floors at the top: the HUD and the row for news.
 * @param {number} options.bottom Art pixels to keep clear at the bottom (the safe area).
 * @param {number} options.floors How many floors the building has.
 * @param {number} options.pixel  CSS pixels per art pixel.
 * @return {Object}
 */
export function createLayout( { width, height, top = 30, bottom = 0, floors, pixel = 2 } ) {
	// The floors keep clear of the row under the HUD where the news goes; the
	// roof's crown is only decoration and may stand in that row. A building
	// that would not fit gives up some pavement and some of its crown first.
	const tight = Math.floor( ( height - bottom - SIZES.ground - top ) / floors ) < SIZES.floorFull;
	const ground = tight ? SIZES.groundTight : SIZES.ground;
	const roof = tight ? SIZES.roofTight : SIZES.roof;
	const baseY = height - bottom - ground;
	const room = baseY - top;
	const floorH = Math.max( SIZES.floorMin, Math.min( SIZES.floorMax, Math.floor( room / floors ) ) );
	const shaftX = Math.floor( ( width - SIZES.shaft ) / 2 );
	const left = 2;
	const right = width - 2;
	const wing = shaftX - left;
	const queue = Math.max( SIZES.queueMin, Math.min( SIZES.queue, Math.floor( ( wing - SIZES.plate ) / SHIFT.perFloor ) ) );
	const layout = {
		width,
		height,
		top,
		floors,
		pixel,
		baseY,
		floorH,
		shaftX,
		shaftW: SIZES.shaft,
		carX: shaftX + ( SIZES.shaft - SIZES.car ) / 2,
		carW: SIZES.car,
		left,
		right,
		queue,
		roof,
		// The y of the top of the building, under the roof.
		roofY: baseY - floors * floorH,
		// CSS pixels of thumb travel that move the car one floor. While the
		// building is short the car moves one for one with the thumb, so a
		// player who puts a thumb on the car and drags it is right. Only when
		// that would take more than a thumb's reach does the car gain on it.
		thumbFloor: Math.min( floorH * pixel, SIZES.thumbSpan / Math.max( 1, floors - 1 ) ),
	};
	/** The y a figure's feet stand on, for a floor counted from 0. Fractions are fine, for the car. */
	layout.feetY = ( floor ) => baseY - floor * floorH - SIZES.slab;
	/** The top of a floor's row. */
	layout.rowTop = ( floor ) => baseY - ( floor + 1 ) * floorH;
	/** Where the n-th person in a floor's queue stands (0 is nearest the doors): the x of the left edge of their sign. */
	layout.queueX = ( index ) => shaftX - 1 - ( index + 1 ) * queue + Math.floor( ( queue - SIZES.queueMin ) / 2 );
	/** Where the n-th place in the car is: the x of the left edge of that rider's sign. */
	layout.seatX = ( index ) => layout.carX + 12 + index * 11;
	/**
	 * The floor under a point, or -1 above the roof or below the ground. The
	 * top floor's band reaches up over the roof and the lowest reaches the
	 * bottom of the screen, since a thumb aiming at either often lands outside.
	 */
	layout.floorAt = ( y ) => {
		if ( y < layout.roofY - roof - 12 ) {
			return -1;
		}
		return Math.max( 0, Math.min( floors - 1, Math.floor( ( baseY - y ) / floorH ) ) );
	};
	return layout;
}
