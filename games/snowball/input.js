/**
 * Snowball: what a thumb and a keyboard ask of the ball.
 *
 * The ball leans towards wherever the thumb is across the screen. The
 * thumb does not have to be on the ball: anywhere below it, or above it,
 * steers the same, and the middle of the screen is the middle of the
 * course. A thumb a little way off the middle reaches the banks, so it
 * never has to stretch to the edge of the glass.
 *
 * The first half of this file is plain arithmetic that Node can check.
 */

import { COURSE } from './rules.js';
import { aim, hold } from './sim.js';

// How much farther across the course the ball is steered than the thumb moves. Set by the check, to see that it notices.
export const DRAG = { gain: 1.3, mirror: false, twohands: false, cling: false, shift: 0, orphan: false };

export const KEYMAP = {
	ArrowLeft: -1, KeyA: -1,
	ArrowRight: 1, KeyD: 1,
};

/** @return {Object} A drag that has not begun. */
export function createDrag() {
	return { id: null, x: 0, others: new Map() };
}

/**
 * Where across the course a thumb at a place on the stage steers to.
 *
 * @param {Object} layout From createLayout().
 * @param {number} x      Across the stage, in art pixels.
 * @return {number} Across the course.
 */
export function aimFor( layout, x ) {
	const middle = layout.ox + COURSE.width / 2 + DRAG.shift;
	const along = ( x - middle ) * DRAG.gain * ( DRAG.mirror ? -1 : 1 );
	return Math.max( COURSE.bank, Math.min( COURSE.width - COURSE.bank, COURSE.width / 2 + along ) );
}

/**
 * A finger lands. The first one is the one that steers; any other is
 * remembered, in case the first is lifted while it is still down.
 *
 * @return {number|null} Where across to steer to, or null if this finger does not steer.
 */
export function dragDown( drag, id, point ) {
	if ( drag.id === null ) {
		drag.id = id;
		drag.x = point.x;
		return point.x;
	}
	if ( id !== drag.id ) {
		drag.others.set( id, point.x );
	}
	return DRAG.twohands ? point.x : null;
}

/** @return {number|null} Where across to steer to, or null if it is not the steering finger. */
export function dragMove( drag, id, point ) {
	if ( id !== drag.id ) {
		if ( drag.others.has( id ) ) {
			drag.others.set( id, point.x );
		}
		return DRAG.twohands && drag.id !== null ? point.x : null;
	}
	drag.x = point.x;
	return point.x;
}

/** A finger lifts. If it was the steering one, another that is still down takes over from where it is. */
export function dragUp( drag, id ) {
	if ( id !== drag.id ) {
		drag.others.delete( id );
		return null;
	}
	const next = drag.others.entries().next();
	if ( next.done || DRAG.orphan ) {
		drag.id = null;
		return null;
	}
	const [ other, x ] = next.value;
	drag.others.delete( other );
	drag.id = other;
	drag.x = x;
	return x;
}

/** Lets go of everything, as when the game is paused under a finger. */
export function dragEnd( drag ) {
	if ( DRAG.cling ) {
		return;
	}
	drag.id = null;
	drag.others.clear();
}

/** @return {number} Which way the held keys steer: -1, 0 or 1. */
export function readKeys( codes ) {
	let way = 0;
	for ( const code of codes ) {
		way += KEYMAP[ code ] || 0;
	}
	return Math.sign( way );
}

/** @return {boolean} Whether a key is one that steers. */
export const isKey = ( code ) => code in KEYMAP;

/**
 * Feeds fingers and keys from the page to the run.
 *
 * @param {Object}   options
 * @param {Object}   options.stage  From createStage().
 * @param {Function} options.layout The layout just now.
 * @param {Function} options.isLive Whether the ball can be steered just now.
 * @param {Function} options.run    The run just now.
 * @param {Function} options.onUse  Called with how the player is steering: 'touch', 'mouse', 'pen' or 'key'.
 * @return {Object} drop() lets go of everything.
 */
export function bindInput( { stage, layout, isLive, run, onUse } ) {
	const drag = createDrag();
	const keys = new Set();
	const steerTo = ( x ) => {
		if ( x !== null && isLive() && run() ) {
			aim( run(), aimFor( layout(), x ) );
		}
	};
	const drop = () => {
		dragEnd( drag );
		keys.clear();
		if ( run() ) {
			hold( run(), 0 );
		}
	};
	document.addEventListener( 'pointerdown', ( event ) => {
		// Only a finger, a pen or the main mouse button steers.
		if ( ! isLive() || event.button > 0 || event.target?.closest?.( 'button, dialog, label, a, input' ) ) {
			return;
		}
		event.preventDefault();
		steerTo( dragDown( drag, event.pointerId, stage.point( event ) ) );
		onUse( event.pointerType || 'mouse' );
		try {
			stage.canvas.setPointerCapture( event.pointerId );
		} catch {}
	} );
	document.addEventListener( 'pointermove', ( event ) => {
		if ( drag.id === null && ! drag.others.size ) {
			return;
		}
		steerTo( dragMove( drag, event.pointerId, stage.point( event ) ) );
	} );
	for ( const name of [ 'pointerup', 'pointercancel' ] ) {
		document.addEventListener( name, ( event ) => steerTo( dragUp( drag, event.pointerId ) ) );
	}
	document.addEventListener( 'contextmenu', ( event ) => isLive() && event.preventDefault() );
	const held = () => {
		if ( run() ) {
			hold( run(), isLive() ? readKeys( keys ) : 0 );
		}
	};
	document.addEventListener( 'keydown', ( event ) => {
		if ( ! isKey( event.code ) || event.ctrlKey || event.metaKey || event.altKey || event.target?.closest?.( 'dialog' ) ) {
			return;
		}
		if ( isLive() ) {
			event.preventDefault();
			if ( ! event.repeat ) {
				onUse( 'key' );
			}
		}
		keys.add( event.code );
		held();
	} );
	document.addEventListener( 'keyup', ( event ) => {
		keys.delete( event.code );
		held();
	} );
	window.addEventListener( 'blur', drop );
	return { drag, keys, drop, held };
}
