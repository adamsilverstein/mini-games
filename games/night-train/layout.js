/**
 * Where things go on a screen of a given size. Nothing here touches the
 * page, so Node can check that every phone shows enough of the line ahead.
 */

import { VIEW } from './rules.js';

// The lever frame at the bottom of the screen, in art pixels.
export const LEVER = { width: 64, height: 33, notch: 20, tail: 76 };
// The row under the HUD for the multiplier and a line of news, in CSS pixels.
export const NOTICE = 20;

/**
 * @param {Object} options
 * @param {number} options.width  The stage, in art pixels.
 * @param {number} options.height
 * @param {number} options.pixel  CSS pixels to one art pixel.
 * @param {number} options.hud    Height of the HUD in CSS pixels.
 * @param {number} options.notice Height of the row of news under the HUD, in CSS pixels.
 * @param {number} options.headFromBottom Art pixels from the engine's nose to the bottom, if not the usual.
 * @return {Object} The layout.
 */
export function createLayout( { width, height, pixel = 2, hud = 0, notice = 0, headFromBottom = VIEW.headFromBottom } ) {
	const centre = Math.round( width / 2 );
	// The sky is at least as tall as the HUD that sits on it and the row of news under that.
	const sky = Math.max( VIEW.sky, Math.ceil( ( hud + notice ) / pixel ) );
	// On a very short screen the engine sits lower, so that the line ahead is
	// still all there, and the lever frame gives up its place to the train.
	const tight = height - headFromBottom - sky < VIEW.look;
	const headY = tight ? Math.min( sky + VIEW.look, height - LEVER.tail ) : height - headFromBottom;
	return {
		tight,
		width,
		height,
		pixel,
		centre,
		sky,
		headY,
		// Art pixels of line in view ahead of the engine, clear of the sky.
		ahead: headY - sky,
		lever: { x: centre - LEVER.width / 2, y: height - LEVER.height - 2, width: LEVER.width, height: LEVER.height },
		/** Where a place on the line is down the screen, with the engine's nose at "head". */
		y: ( s, head ) => Math.round( headY - ( s - head ) ),
		/** Where a place across the line is on the screen. */
		x: ( offset ) => centre + Math.round( offset ),
	};
}
