/**
 * Where things go on a screen of a given size. Nothing here touches the
 * page, so Node can check that every phone has room for a thumb on every
 * pastry, and that nothing that is tapped sits under anything that is read.
 *
 * From the top: the HUD and two lines for coaching (the page's, in CSS
 * pixels), then the shop, where the customer stands under their bubble,
 * then the counter with the box and the bell, then the shelf.
 */

import { STARTERS } from './rules.js';

// What a thumb needs, in CSS pixels, and the strip between two cells of the shelf that belongs to neither.
export const TOUCH = { least: 48, gutter: 4, margin: 3 };
// Set by the check to number the cells of a grown shelf along its rows, which moves the bakes that were there.
export const GRID = { rowMajor: false };

/**
 * Which column and row a cell of the shelf is in. The bakes the shelf
 * starts with fill two rows from the left; bakes added later go in new
 * columns to the right, so no cell ever moves when the shelf grows.
 *
 * @param {number} cell
 * @param {number} count How many bakes are on the shelf.
 * @return {{column: number, row: number}}
 */
export function spot( cell, count ) {
	const first = STARTERS / 2;
	if ( GRID.rowMajor ) {
		return { column: cell % Math.ceil( count / 2 ), row: Math.floor( cell / Math.ceil( count / 2 ) ) };
	}
	return cell < STARTERS ? { column: cell % first, row: Math.floor( cell / first ) } : { column: first + Math.floor( ( cell - STARTERS ) / 2 ), row: ( cell - STARTERS ) % 2 };
}
// The rows under the HUD kept for a line of coaching, in CSS pixels.
export const NOTICE = 40;
// Art pixels: a pastry, a slot of the bubble or the box, a customer, and the least the shop needs.
export const ICON = 16;
export const PITCH = 18;
// A customer is drawn at twice the size of their art and stands behind the counter, which hides
// their legs: this is the part of them that shows, and how far below the counter top their feet are.
export const FIGURE = { width: 32, height: 28, scale: 2, sink: 18, least: 24 };

/**
 * How much of a customer shows above the counter, in art pixels. Their
 * feet are `sink` below its top, but the short ones stand on a step, so
 * that every one of them shows a face and shoulders.
 *
 * @param {number} rows How many rows tall their art is.
 * @return {number}
 */
export function shows( rows ) {
	const tall = rows * FIGURE.scale;
	return Math.min( tall, Math.max( FIGURE.least, tall - FIGURE.sink ) );
}

// Set by the check to draw the right order out of line with the slots of the box, or up over the customer.
export const TICKET = { askew: 0, lift: 0 };
const BUBBLE = { height: 26, tail: 5, pad: 4 };
const SHOP = 84;
// The widest an order can be, for making room.
const MOST = 7;

/**
 * @param {Object} options
 * @param {number} options.width  The stage, in art pixels.
 * @param {number} options.height
 * @param {number} options.pixel  CSS pixels to one art pixel.
 * @param {number} options.hud    Height of the HUD in CSS pixels.
 * @param {number} options.notice Height of the rows of coaching under it, in CSS pixels.
 * @param {number} options.foot   Room to keep clear at the bottom, in CSS pixels: the home indicator.
 * @return {Object} The layout. Every rectangle is { x, y, width, height } in art pixels.
 */
export function createLayout( { width, height, pixel = 2, hud = 0, notice = NOTICE, foot = 0 } ) {
	const least = Math.ceil( TOUCH.least / pixel );
	// A whole, even number of art pixels, so that half of it is whole too.
	const gutter = Math.max( 2, 2 * Math.ceil( TOUCH.gutter / pixel / 2 ) );
	// Art pixels kept clear at each side of the screen.
	const margin = TOUCH.margin;
	const top = Math.ceil( ( hud + notice ) / pixel );
	const bottom = height - Math.ceil( foot / pixel ) - 2;

	// The counter: a strip for patience, then the box and the bell side by side.
	// The box is taller than its slots: the room above them is where the right order is laid after a wrong box.
	const boxHeight = Math.max( least, ICON + 20 );
	const counter = boxHeight + 9;
	// The shelf takes what the shop can spare, up to a comfortable size.
	const spare = bottom - top - counter - SHOP;
	const rowPitch = Math.max( least + gutter, Math.min( 56, Math.floor( ( spare - 2 ) / 2 ) ) );
	const shelf = { x: margin, y: bottom - rowPitch * 2 - 2, width: width - margin * 2, height: rowPitch * 2 + 2 };
	const counterY = shelf.y - counter;

	const bellSize = Math.max( least, 24 );
	const bell = { x: width - margin - bellSize, y: counterY + 6, width: bellSize, height: boxHeight };
	const box = { x: margin, y: counterY + 6, width: bell.x - gutter - margin, height: boxHeight };

	const centre = Math.round( width / 2 );
	const figure = { x: centre - FIGURE.width / 2, y: counterY - FIGURE.height, width: FIGURE.width, height: FIGURE.height };

	return {
		width,
		height,
		pixel,
		top,
		counterY,
		centre,
		shelf,
		box,
		bell,
		figure,
		gutter,
		// The strip along the top of the counter that shows how much patience is left.
		patience: { x: margin, y: counterY + 1, width: width - margin * 2, height: 3 },
		// The room between the coaching and the counter.
		shop: { x: 0, y: top, width, height: counterY - top },

		/**
		 * The cells of the shelf, in two rows, each where spot() puts it.
		 * Each is what is tapped, and a little less than its share of the
		 * shelf, so that no tap on the line between two is read as either.
		 *
		 * @param {number} count How many bakes are on the shelf.
		 * @return {Array<Object>}
		 */
		cells( count ) {
			const columns = Math.ceil( count / 2 );
			const pitch = Math.floor( shelf.width / columns );
			const left = shelf.x + Math.floor( ( shelf.width - pitch * columns ) / 2 );
			return Array.from( { length: count }, ( unused, cell ) => ( {
				x: left + spot( cell, count ).column * pitch + gutter / 2,
				y: shelf.y + 1 + spot( cell, count ).row * rowPitch + gutter / 2,
				width: pitch - gutter,
				height: rowPitch - gutter,
			} ) );
		},

		/**
		 * Where each pastry sits in the box: the slots are centred, to the
		 * right of the arrow that says a tap takes one back.
		 *
		 * @param {number} slots How many pastries the box takes.
		 * @return {Array<Object>}
		 */
		slots( slots ) {
			const tab = 13;
			const room = box.width - tab - 3;
			const pitch = Math.min( PITCH + 2, Math.floor( room / Math.max( slots, 1 ) ) );
			const left = box.x + tab + Math.floor( ( room - pitch * slots ) / 2 );
			return Array.from( { length: slots }, ( unused, slot ) => ( {
				x: left + slot * pitch + Math.floor( ( pitch - ICON ) / 2 ),
				y: box.y + box.height - ICON - 6,
				width: ICON,
				height: ICON,
			} ) );
		},

		/**
		 * After a wrong box, the right order on a ticket laid across the
		 * top of the box: each pastry directly over the slot it belonged
		 * in, no wider than the slots, and wholly below the counter top,
		 * so that it covers nothing of the customer.
		 *
		 * @param {number} slots How many pastries the box takes.
		 * @return {Object} The ticket, with `items`, where each pastry is drawn, and `tick`, the tab on its left edge.
		 */
		ticket( slots ) {
			const places = this.slots( slots );
			const first = places[ 0 ];
			const last = places[ places.length - 1 ];
			const y = first.y - ICON - 3 - TICKET.lift;
			return {
				x: first.x - 2,
				y,
				width: last.x + last.width + 4 - first.x,
				height: ICON + 2,
				items: places.map( ( slot ) => ( { x: slot.x + TICKET.askew, y: y + 1, width: ICON, height: ICON } ) ),
				tick: { x: first.x - 12, y: y + 3, width: 11, height: 11 },
			};
		},

		/**
		 * The speech bubble for an order of this many pastries, over the
		 * customer's head.
		 *
		 * @param {number} count
		 * @return {Object} The bubble, with `items`: where each pastry is drawn.
		 */
		bubble( count ) {
			const wide = Math.max( count, 2 ) * PITCH + BUBBLE.pad * 2;
			const x = Math.max( 2, Math.min( width - wide - 2, centre - Math.round( wide / 2 ) ) );
			const y = figure.y - 3 - BUBBLE.tail - BUBBLE.height;
			return {
				x,
				y,
				width: wide,
				height: BUBBLE.height,
				tail: BUBBLE.tail,
				items: Array.from( { length: count }, ( unused, place ) => ( {
					x: x + BUBBLE.pad + Math.floor( ( wide - BUBBLE.pad * 2 - count * PITCH ) / 2 ) + place * PITCH + 1,
					y: y + Math.floor( ( BUBBLE.height - ICON ) / 2 ),
					width: ICON,
					height: ICON,
				} ) ),
			};
		},

		// The widest bubble there can be: nothing that is tapped may sit under it.
		widest: MOST,
	};
}

/**
 * The stage createStage() makes for a window, worked out the same way, so
 * that Node can lay out the screens of real phones.
 *
 * @param {number} cssWidth  The window, in CSS pixels.
 * @param {number} cssHeight
 * @param {number} ratio     Device pixels to one CSS pixel.
 * @return {{width: number, height: number, pixel: number}} Art pixels, and CSS pixels to one of them.
 */
export function stageFor( cssWidth, cssHeight, ratio ) {
	// The playfield is upright even on a wide screen.
	const fieldWidth = Math.min( cssWidth, cssHeight * 0.6 );
	const deviceWidth = Math.round( fieldWidth * ratio );
	const deviceHeight = Math.round( cssHeight * ratio );
	const scale = Math.max( 1, Math.floor( Math.min( deviceWidth / 180, deviceHeight / 320 ) ) );
	return { width: Math.floor( deviceWidth / scale ), height: Math.floor( deviceHeight / scale ), pixel: scale / ratio };
}
