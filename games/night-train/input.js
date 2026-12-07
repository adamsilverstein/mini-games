/**
 * One thumb. A tap on the left or right half of the screen moves the next
 * junction's lever one notch that way. A tap on a junction further up the
 * line moves that junction's lever instead, one notch towards the side of
 * it the tap landed on, so it can be set ahead of time.
 *
 * Nothing cycles: a tap always says left or right. A second tap the same
 * way on a lever already hard over goes on to the fork beyond it, if there
 * is one and it would not be set for a buffer; otherwise it does nothing.
 *
 * readTap() is the pure part: a point and the junctions on screen in, a
 * command out, so Node can test it. bindTaps() feeds it from the page.
 */

import { GEO } from './rules.js';
import { tapSide, tapAhead, tapJunction } from './sim.js';

export const TOUCH = {
	// A junction's target reaches at least this many CSS pixels either side of it.
	reach: 24,
	// And at least this many art pixels, so that it covers the arrow drawn on
	// it: a junction on the main line, and a fork.
	root: 22,
	fork: 14,
	// A tap this many CSS pixels outside a far junction's target is a miss, and does nothing.
	slop: 12,
	// The share of the screen's width that is the left half.
	middle: 0.5,
	// Set by the check to bring back the old tap that moved the next junction round a notch.
	cycle: false,
};

/**
 * The junctions on screen that are still ahead. Each has a target that runs
 * from its points up to the tip of its arrow.
 *
 * @param {Object} run
 * @param {Object} layout
 * @return {Array<Object>} { id, x, heel, tip, half, next } in art pixels; heel is lower on the screen than tip.
 */
export function targets( run, layout ) {
	const list = [];
	for ( const junction of run.track.junctions ) {
		const heel = layout.y( junction.at, run.s );
		if ( heel < layout.sky ) {
			break;
		}
		// Not one the train has passed, nor a fork on a branch it did not take.
		if ( junction.passed || ( junction.parent && junction.parent.passed && run.piece.end.junction !== junction ) ) {
			continue;
		}
		const reach = ( junction.root ? GEO.arrow : GEO.arrowFork ) + 8;
		list.push( {
			id: junction.id,
			x: layout.x( junction.x ),
			heel,
			tip: Math.max( layout.sky, heel - reach ),
			half: Math.max( TOUCH.reach / layout.pixel, junction.root ? TOUCH.root : TOUCH.fork ),
			next: junction === run.next,
		} );
	}
	return list;
}

/** How far a point is from a target's middle line, which runs from heel to tip. */
function distance( point, spot ) {
	const y = Math.max( spot.tip, Math.min( spot.heel, point.y ) );
	return Math.hypot( point.x - spot.x, point.y - y );
}

/**
 * @param {{x: number, y: number}} point   In art pixels.
 * @param {Object}                 layout
 * @param {Array}                  spots   From targets().
 * @return {Object} { type: 'side', side }, { type: 'ahead', id, side } or { type: 'miss' }.
 */
export function readTap( point, layout, spots = [] ) {
	let best = null;
	let nearest = Infinity;
	let grazed = false;
	for ( const spot of spots ) {
		const away = distance( point, spot );
		if ( away <= spot.half && away / spot.half < nearest ) {
			nearest = away / spot.half;
			best = spot;
		} else if ( ! spot.next && away <= spot.half + TOUCH.slop / layout.pixel ) {
			grazed = true;
		}
	}
	if ( best ) {
		const side = point.x < best.x ? -1 : 1;
		// On the next junction itself, a tap is a tap on a half, read from the junction's own middle.
		if ( best.next ) {
			return TOUCH.cycle ? { type: 'cycle', id: best.id } : { type: 'side', side };
		}
		return { type: 'ahead', id: best.id, side };
	}
	if ( grazed ) {
		// Just outside a junction further up: more likely a miss than a tap on a half.
		return { type: 'miss' };
	}
	return { type: 'side', side: point.x < layout.width * TOUCH.middle ? -1 : 1 };
}

/**
 * Does what a tap asks of the run.
 *
 * @param {Object} run
 * @param {Object} command From readTap().
 * @return {?Object} What the simulation made of it, or null for a miss.
 */
export function applyTap( run, command ) {
	if ( command.type === 'ahead' ) {
		return tapAhead( run, command.id, command.side );
	}
	if ( command.type === 'cycle' ) {
		return tapJunction( run, command.id );
	}
	return command.type === 'side' ? tapSide( run, command.side ) : null;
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
		// Only a finger, a pen or the main mouse button is a tap.
		if ( ! isLive() || event.button > 0 || event.target?.closest?.( 'button, dialog, label, a, input' ) ) {
			return;
		}
		event.preventDefault();
		onTap( stage.point( event ), event.pointerType );
	} );
	// The secondary button's menu would cover the line.
	document.addEventListener( 'contextmenu', ( event ) => isLive() && event.preventDefault() );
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
