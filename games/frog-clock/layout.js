/**
 * Where things go on a screen of a given size. Nothing here touches the
 * page, so Node can check that every phone has a fair-sized target on
 * every fly, and that the clock never sits under the HUD.
 *
 * From the top: the HUD and two lines for coaching (the page's, in CSS
 * pixels), then the clock, as wide as the screen allows, with what room
 * is left over shared above and below it. The pond fills the rest.
 */

import { TAU, FACE, SNAP } from './rules.js';

// What a thumb needs, in CSS pixels.
export const TOUCH = { least: 48 };
// The rows under the HUD kept for a line of coaching, in CSS pixels.
export const NOTICE = 40;
// The brass rim round the face, in art pixels.
export const RIM = 5;
// The widest the clock is drawn, in art pixels, unless a fly would then get less than a thumb (in CSS pixels) of
// the ring; and how much of the spare height goes above it: the rest is below, where a thumb rests. The check
// changes these to see that it would notice.
export const FIT = { widest: 118, thumb: TOUCH.least, above: 0.45 };
// The arch over the dial: the least height worth drawing, and the least sky to leave over a line of coaching.
export const ARCH = { least: 24, sky: 22 };

/**
 * The stage the page makes on a screen of this size, as createStage() in
 * the design system works it out: a column no wider than six tenths of
 * the height, in whole device pixels to the art pixel.
 *
 * @param {number} width  The window, in CSS pixels.
 * @param {number} height
 * @param {number} ratio  Device pixels to a CSS pixel.
 * @return {{width: number, height: number, pixel: number}} The stage in art pixels, and CSS pixels to one of them.
 */
export function stageFor( width, height, ratio = 2 ) {
	const column = Math.min( width, height * 0.6 );
	const deviceWidth = Math.round( column * ratio );
	const deviceHeight = Math.round( height * ratio );
	const scale = Math.max( 1, Math.floor( Math.min( deviceWidth / 180, deviceHeight / 320 ) ) );
	return { width: Math.floor( deviceWidth / scale ), height: Math.floor( deviceHeight / scale ), pixel: scale / ratio };
}

/**
 * @param {Object} options
 * @param {number} options.width  The stage, in art pixels.
 * @param {number} options.height
 * @param {number} options.pixel  CSS pixels to one art pixel.
 * @param {number} options.hud    Height of the HUD in CSS pixels.
 * @param {number} options.notice Height of the rows of coaching under it, in CSS pixels.
 * @param {number} options.foot   Room to keep clear at the bottom, in CSS pixels: the home indicator.
 * @return {Object} The layout, in art pixels.
 */
export function createLayout( { width, height, pixel = 2, hud = 0, notice = NOTICE, foot = 0 } ) {
	const top = Math.ceil( ( hud + notice ) / pixel );
	const bottom = height - Math.ceil( foot / pixel ) - 1;
	const room = bottom - top;
	// Where an art pixel is a small one, as on a screen of one device pixel to the CSS pixel, the clock may be
	// drawn wider than FIT.widest, as far as the screen has room, to keep a thumb's width of the ring for a fly.
	const thumb = Math.ceil( RIM + ( FACE.radius * FIT.thumb ) / ( 2 * Math.sin( SNAP ) * FACE.ring * pixel ) );
	const radius = Math.max( 30, Math.min( Math.floor( width / 2 ) - 1, Math.floor( room / 2 ) - 1, Math.max( FIT.widest, thumb ) ) );
	const centre = { x: Math.floor( width / 2 ), y: top + 1 + radius + Math.floor( Math.max( 0, room - 2 - radius * 2 ) * FIT.above ) };
	// Art pixels to one unit of the face: the face proper is inside the rim.
	const unit = ( radius - RIM ) / FACE.radius;
	// The square dial plate behind the round face, and the arch over it: a half round window of night sky, its
	// height given here, drawn only when there is room for one worth having.
	const plate = { x: centre.x - radius - 1, y: centre.y - radius - 1, size: radius * 2 + 3 };
	const span = Math.min( Math.round( radius * 0.6 ), plate.y - top - 8 );
	const arch = span >= ARCH.least ? span : 0;
	// The rows the line of coaching takes, in art pixels. Over a tall arch it lies along the arch's foot,
	// which is kept plain for it; a low arch has no room for that, and the line goes above it.
	const rows = Math.ceil( ( notice + 4 ) / pixel );
	const plaque = arch - rows >= ARCH.sky ? rows : 0;
	return {
		width,
		height,
		pixel,
		top,
		bottom,
		centre,
		radius,
		unit,
		plate,
		arch,
		plaque,
		// How far above the top of the clock the line of coaching starts, in art pixels.
		lift: rows + ( plaque ? 0 : arch ),
		// The square the clock is drawn in.
		face: { x: centre.x - radius, y: centre.y - radius, width: radius * 2, height: radius * 2 },
		// What is left under the clock, for the pond.
		pond: { x: 0, y: centre.y + radius, width, height: height - centre.y - radius },

		/**
		 * A place on the face.
		 *
		 * @param {number} angle Clockwise from twelve.
		 * @param {number} reach How far out, in units of the face.
		 * @return {{x: number, y: number}} In art pixels, not rounded.
		 */
		point( angle, reach ) {
			return { x: centre.x + Math.sin( angle ) * reach * unit, y: centre.y - Math.cos( angle ) * reach * unit };
		},

		/**
		 * How wide the slice of the ring that belongs to one fly is, where
		 * the flies sit: any tap in it goes to that fly.
		 *
		 * @return {number} CSS pixels.
		 */
		target() {
			return 2 * Math.sin( SNAP ) * FACE.ring * unit * pixel;
		},
	};
}

/**
 * Where a point on the screen is on the face.
 *
 * @param {Object}                 layout
 * @param {{x: number, y: number}} point  In art pixels.
 * @return {{angle: number, reach: number}} Clockwise from twelve, from 0 up to a whole turn; and how far out, in units of the face.
 */
export function onFace( layout, point ) {
	const across = point.x - layout.centre.x;
	const down = point.y - layout.centre.y;
	return { angle: ( Math.atan2( across, -down ) + TAU ) % TAU, reach: Math.hypot( across, down ) / layout.unit };
}
