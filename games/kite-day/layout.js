/**
 * Where the sky goes on a screen of a given size. Nothing here touches the
 * page, so Node can check that on every phone the whole of the sky the
 * kite flies in sits in the upper two thirds, clear of the thumb.
 *
 * From the top: the HUD and a row for one line of coaching (the page's,
 * in CSS pixels), then the sky, then the hill with the child on it, which
 * is where the thumb goes.
 */

import { WORLD } from './rules.js';

// The row under the HUD kept for a line of coaching, in CSS pixels.
export const NOTICE = 22;
// Where the hill is, down from the top of the sky, at a place across: highest under the child.
export const hillAt = ( x ) => 222 + 0.0026 * ( x - WORLD.anchor.x ) ** 2;
// Set by the check, to see that it notices a sky that hangs too low.
export const SKY = { drop: 0 };

/**
 * @param {Object} options
 * @param {number} options.width  The stage, in art pixels.
 * @param {number} options.height
 * @param {number} options.pixel  CSS pixels to one art pixel.
 * @param {number} options.hud    Height of the HUD in CSS pixels.
 * @param {number} options.notice Height of the row of coaching under it, in CSS pixels.
 * @return {Object} The layout.
 */
export function createLayout( { width, height, pixel = 2, hud = 0, notice = NOTICE } ) {
	// The first row of art under the HUD and its line of coaching.
	const top = Math.ceil( ( hud + notice ) / pixel );
	const third = Math.floor( ( height * 2 ) / 3 );
	// What is left over above the two thirds line is shared between the top of the sky and the foot of it.
	const spare = Math.max( 0, third - WORLD.height - top );
	const oy = top + Math.floor( spare / 2 ) + SKY.drop;
	const ox = Math.floor( ( width - WORLD.width ) / 2 );
	return {
		width,
		height,
		pixel,
		// Where the HUD ends, in art pixels, and where the sky the kite flies in begins and ends.
		band: Math.ceil( hud / pixel ),
		top,
		ox,
		oy,
		third,
		foot: oy + WORLD.height,
		// Whether all of the sky is above the two thirds line and below the coaching.
		fits: oy >= top && oy + WORLD.height <= third,
		/** Where a place in the sky is on the stage. */
		x: ( across ) => ox + Math.round( across ),
		y: ( down ) => oy + Math.round( down ),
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
	const scale = Math.max( 1, Math.floor( Math.min( deviceWidth / 180, deviceHeight / 320 ) ) );
	return { width: Math.floor( deviceWidth / scale ), height: Math.floor( deviceHeight / scale ), pixel: scale / ratio };
}
