/**
 * One thumb. A tap on the left or right half of the screen moves the next
 * junction's lever one notch that way. A tap on a junction itself moves that
 * junction's lever, so one further up the line can be set ahead of time.
 *
 * readTap() is the pure part: a point and the junctions on screen in, a
 * command out, so Node can test it. bindTaps() feeds it from the page.
 */

import { GRACE } from './rules.js';

export const TOUCH = {
	// A tap within this many CSS pixels of a junction's points is a tap on it.
	reach: 26,
	// And never less than this many art pixels, however small the pixels are.
	least: 9,
	// The share of the screen's width that is the left half.
	middle: 0.5,
};

/**
 * The junctions that can be tapped: every one still ahead and on screen, and
 * the one just passed while the engine is on its blades.
 *
 * @param {Object} run
 * @param {Object} layout
 * @return {Array<{id: number, x: number, y: number}>} In art pixels.
 */
export function targets( run, layout ) {
	const list = [];
	for ( const junction of run.track.junctions ) {
		const y = layout.y( junction.at, run.s );
		if ( y < layout.sky ) {
			break;
		}
		const live = junction.passed ? junction === run.passed && run.s - junction.at <= GRACE.px : true;
		if ( live && y <= layout.headY + GRACE.px ) {
			list.push( { id: junction.id, x: layout.x( junction.x ), y } );
		}
	}
	return list;
}

/**
 * @param {{x: number, y: number}} point   In art pixels.
 * @param {Object}                 layout
 * @param {Array}                  spots   From targets().
 * @return {Object} { type: 'junction', id } or { type: 'side', side }.
 */
export function readTap( point, layout, spots = [] ) {
	const reach = Math.max( TOUCH.least, TOUCH.reach / layout.pixel );
	let best = null;
	let nearest = reach;
	for ( const spot of spots ) {
		const distance = Math.hypot( spot.x - point.x, spot.y - point.y );
		if ( distance <= nearest ) {
			nearest = distance;
			best = spot;
		}
	}
	if ( best ) {
		return { type: 'junction', id: best.id };
	}
	return { type: 'side', side: point.x < layout.width * TOUCH.middle ? -1 : 1 };
}

const KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

/**
 * Feeds taps and keys from the page.
 *
 * @param {Object}   options
 * @param {Object}   options.stage  From createStage().
 * @param {Function} options.isLive Whether play is on.
 * @param {Function} options.onTap  Called with a point in art pixels.
 * @param {Function} options.onSide Called with -1 or 1 for an arrow key.
 * @param {Function} options.onNext Called for the up arrow: the next junction's lever, one notch round.
 */
export function bindTaps( { stage, isLive, onTap, onSide, onNext } ) {
	document.addEventListener( 'pointerdown', ( event ) => {
		if ( ! isLive() || event.target?.closest?.( 'button, dialog, label, a, input' ) ) {
			return;
		}
		event.preventDefault();
		onTap( stage.point( event ) );
	} );
	document.addEventListener( 'keydown', ( event ) => {
		if ( ! isLive() || event.repeat || event.target?.closest?.( 'dialog' ) ) {
			return;
		}
		if ( KEYS[ event.code ] ) {
			event.preventDefault();
			onSide( KEYS[ event.code ] );
		} else if ( event.code === 'ArrowUp' || event.code === 'KeyW' ) {
			event.preventDefault();
			onNext();
		}
	} );
}
