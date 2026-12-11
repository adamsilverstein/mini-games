/**
 * Where the dungeon goes on a screen of a given size. Nothing here touches
 * the page, so Node can check that on every phone the whole floor sits
 * between the HUD and the pockets, with nothing cut off.
 *
 * From the top: the HUD (the page's, in CSS pixels), the floor in its
 * ring of wall, one line of coaching, and the foot of the screen, where
 * the gold, the two pockets and the key are, under the thumb.
 */

import { GRID } from './rules.js';

// One tile, in art pixels, and the floor with the ring of wall round it.
export const TILE = 16;
export const BOARD = { width: ( GRID.w + 2 ) * TILE, height: ( GRID.h + 2 ) * TILE };
// What the stage is asked for: enough for the floor across and the floor, the HUD and the foot down.
// A smaller stage than the arcade's usual 180 by 320 means bigger pixels: a tile is 32 CSS pixels on a small phone.
export const STAGE = { safeWidth: 148, safeHeight: 264 };
// The tallest the HUD may be, the line of coaching, and the foot, in CSS pixels.
export const HUD = 58;
export const HINT = 22;
export const FOOT = 60;
// Set by the check, to see that it notices a floor that hangs too low.
export const SAG = { drop: 0 };

/**
 * @param {Object} options
 * @param {number} options.width  The stage, in art pixels.
 * @param {number} options.height
 * @param {number} options.pixel  CSS pixels to one art pixel.
 * @param {number} options.hud    Height of the HUD in CSS pixels.
 * @param {number} options.foot   Height of the foot of the screen in CSS pixels, the line of coaching not counted.
 * @return {Object} The layout.
 */
export function createLayout( { width, height, pixel = 2, hud = HUD, foot = FOOT } ) {
	const top = Math.ceil( hud / pixel );
	const bottom = height - Math.ceil( ( foot + HINT ) / pixel );
	// What is left over is shared above and below the floor.
	const spare = bottom - top - BOARD.height;
	const oy = top + Math.max( 0, Math.floor( spare / 2 ) ) + SAG.drop;
	const ox = Math.floor( ( width - BOARD.width ) / 2 );
	return {
		width,
		height,
		pixel,
		top,
		bottom,
		ox,
		oy,
		// Whether the whole floor, ring and all, is on the screen and between the HUD and the coaching.
		fits: ox >= 0 && ox + BOARD.width <= width && oy >= top && oy + BOARD.height <= bottom,
		/** The corner of a tile, in art pixels: the ring is at -1 and at the grid's width and height. */
		x: ( column ) => ox + ( column + 1 ) * TILE,
		y: ( row ) => oy + ( row + 1 ) * TILE,
	};
}

/**
 * The stage the page would make for a screen, as createStage() does.
 *
 * @param {number} cssWidth
 * @param {number} cssHeight
 * @param {number} ratio Device pixels to one CSS pixel.
 * @return {{width: number, height: number, pixel: number}}
 */
export function stageFor( cssWidth, cssHeight, ratio ) {
	// The playfield is upright even on a wide screen.
	const fieldWidth = Math.min( cssWidth, cssHeight * 0.6 );
	const deviceWidth = Math.round( fieldWidth * ratio );
	const deviceHeight = Math.round( cssHeight * ratio );
	const scale = Math.max( 1, Math.floor( Math.min( deviceWidth / STAGE.safeWidth, deviceHeight / STAGE.safeHeight ) ) );
	return { width: Math.floor( deviceWidth / scale ), height: Math.floor( deviceHeight / scale ), pixel: scale / ratio };
}
