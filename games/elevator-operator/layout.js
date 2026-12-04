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
	floorMin: 30,
	floorMax: 44,
	slab: 3,
	ground: 9,
	roof: 7,
	shaft: 56,
	car: 52,
	// Each waiting passenger's share of the wing, at most.
	queue: 11,
	plate: 10,
	// A thumb moves the car one floor for at most this many CSS pixels,
	// and the whole building for about this many.
	thumbFloor: 56,
	thumbSpan: 300,
};

/**
 * @param {Object} options
 * @param {number} options.width  Playfield width in art pixels.
 * @param {number} options.height Playfield height.
 * @param {number} options.top    Art pixels the HUD covers at the top.
 * @param {number} options.bottom Art pixels to keep clear at the bottom (the safe area).
 * @param {number} options.floors How many floors the building has.
 * @param {number} options.pixel  CSS pixels per art pixel.
 * @return {Object}
 */
export function createLayout( { width, height, top = 30, bottom = 0, floors, pixel = 2 } ) {
	const baseY = height - bottom - SIZES.ground;
	const room = baseY - top - SIZES.roof;
	const floorH = Math.max( SIZES.floorMin, Math.min( SIZES.floorMax, Math.floor( room / floors ) ) );
	const shaftX = Math.floor( ( width - SIZES.shaft ) / 2 );
	const left = 2;
	const right = width - 2;
	const wing = shaftX - left;
	const queue = Math.max( 9, Math.min( SIZES.queue, Math.floor( ( wing - SIZES.plate ) / SHIFT.perFloor ) ) );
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
		// The y of the top of the building, under the roof.
		roofY: baseY - floors * floorH,
		// CSS pixels of thumb travel that move the car one floor.
		thumbFloor: Math.min( floorH * pixel, SIZES.thumbFloor, SIZES.thumbSpan / Math.max( 1, floors - 1 ) ),
	};
	/** The y a figure's feet stand on, for a floor counted from 0. Fractions are fine, for the car. */
	layout.feetY = ( floor ) => baseY - floor * floorH - SIZES.slab;
	/** The top of a floor's row. */
	layout.rowTop = ( floor ) => baseY - ( floor + 1 ) * floorH;
	/** Where the n-th person in a floor's queue stands (0 is nearest the doors): the x of their left edge. */
	layout.queueX = ( index ) => shaftX - 1 - ( index + 1 ) * queue + Math.floor( ( queue - 9 ) / 2 );
	/** Where the n-th place in the car is, from the car's left edge. */
	layout.seatX = ( index ) => layout.carX + 11 + index * 10;
	/**
	 * The floor under a point, or -1 above the roof or below the ground. The
	 * top floor's band reaches up over the roof and the lowest reaches the
	 * bottom of the screen, since a thumb aiming at either often lands outside.
	 */
	layout.floorAt = ( y ) => {
		if ( y < layout.roofY - SIZES.roof - 12 ) {
			return -1;
		}
		return Math.max( 0, Math.min( floors - 1, Math.floor( ( baseY - y ) / floorH ) ) );
	};
	return layout;
}
