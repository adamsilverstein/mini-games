/**
 * Where the dungeon goes on a screen of a given size. Nothing here touches
 * the page, so Node can check that on every phone the whole floor sits
 * between the HUD and the pockets, with nothing cut off.
 *
 * From the top: the HUD (the page's, in CSS pixels), the floor in its
 * ring of wall, one line of coaching straight under it, and the foot of the screen, where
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
// Of the height left over, one part in this many goes above the floor and the rest below it, where the thumb is.
// `drop` is set by the check, to see that it notices a floor that hangs too low.
export const SAG = { drop: 0, share: 3 };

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
	// What is left over is shared one to two, above and below the floor: the floor sits up towards the clock,
	// and the line of coaching goes straight under it, clear of the thumb.
	const spare = bottom - top - BOARD.height;
	const oy = top + Math.max( 0, Math.floor( spare / SAG.share ) ) + SAG.drop;
	const ox = Math.floor( ( width - BOARD.width ) / 2 );
	return {
		width,
		height,
		pixel,
		top,
		bottom,
		ox,
		oy,
		// Where the floor ends and the line of coaching begins, and where the foot of the screen begins.
		foot: oy + BOARD.height,
		ground: height - Math.ceil( foot / pixel ),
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
