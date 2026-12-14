/**
 * Where the slope goes on a screen of a given size. Nothing here touches
 * the page, so Node can check on every phone that the ball sits low, the
 * slope ahead of it shows far enough to read every gate in time, and the
 * course is all on the screen from bank to bank.
 *
 * From the top: the HUD and a row for one line of coaching (the page's,
 * in CSS pixels), then the slope ahead, then the ball, then the slope
 * behind it, where the thumb rests and the avalanche comes from.
 */

import { COURSE } from './rules.js';

// The row under the HUD kept for a line of coaching, in CSS pixels.
export const NOTICE = 22;
// How far down the screen the front of the ball sits, as a share of its height: the camera follows the front, so the
// slope ahead of the point where a ball first meets a gate is the same for every size. Set by the check, to see that it
// notices a ball that sits too high.
export const PLACE = { ball: 0.74 };
// The least of the slope ahead of the ball that must show, in units: a gate at the top of the screen is this far off.
export const AHEAD_LEAST = 160;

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
	const top = Math.ceil( ( hud + notice ) / pixel );
	const ballY = Math.floor( height * PLACE.ball );
	const ox = Math.floor( ( width - COURSE.width ) / 2 );
	return {
		width,
		height,
		pixel,
		// Where the HUD ends, and where the slope that can be read begins.
		band: Math.ceil( hud / pixel ),
		top,
		ox,
		ballY,
		// How much slope shows ahead of the ball, under the coaching, and behind it.
		ahead: ballY - top,
		behind: height - ballY,
		// Whether the course fits across and enough of the slope ahead shows.
		fits: ox >= 0 && ballY - top >= AHEAD_LEAST,
		/** Where a place on the slope is on the stage, with the ball at `at`. */
		x: ( across ) => ox + Math.round( across ),
		y: ( s, at ) => ballY - Math.round( s - at ),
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
