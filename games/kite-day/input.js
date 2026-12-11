/**
 * Kite day: what a thumb and a keyboard ask of the kite.
 *
 * A drag does not put the kite anywhere. It moves the aim by as far as the
 * finger moves, wherever on the screen the finger is, so a thumb that
 * lands far from the kite changes nothing until it moves, and can be
 * lifted and set down again like a hand on a line. Across steers; up lets
 * line out and down reels it in.
 *
 * The first half of this file is plain arithmetic that Node can check.
 */

import { steer, hold } from './sim.js';

// Units the aim moves for each art pixel the finger does. Up and down count for more: a thumb has less room that way.
export const DRAG = { x: 1.5, y: 1.9, most: 40 };
// Set by the check, to see that it notices: see tools/check-input.mjs.
Object.assign( DRAG, { jumpy: false, twohands: false, cling: false, stale: false } );

export const KEYMAP = {
	ArrowLeft: [ -1, 0 ], KeyA: [ -1, 0 ],
	ArrowRight: [ 1, 0 ], KeyD: [ 1, 0 ],
	ArrowUp: [ 0, -1 ], KeyW: [ 0, -1 ],
	ArrowDown: [ 0, 1 ], KeyS: [ 0, 1 ],
};

/** @return {Object} A drag that has not begun. */
export function createDrag() {
	return { id: null, x: 0, y: 0, others: new Map() };
}

/**
 * A finger lands. The first one is the one that flies the kite; any other
 * is remembered, in case the first is lifted and it is still there.
 *
 * @param {Object} drag
 * @param {*}      id    The pointer's id.
 * @param {{x: number, y: number}} point In art pixels.
 */
export function dragDown( drag, id, point ) {
	if ( drag.id === null ) {
		Object.assign( drag, { id, x: DRAG.jumpy ? 0 : point.x, y: DRAG.jumpy ? 0 : point.y, moved: false } );
	} else if ( id !== drag.id ) {
		drag.others.set( id, { x: point.x, y: point.y } );
	}
}

/**
 * A finger moves.
 *
 * @return {{dx: number, dy: number}} How far the aim should move, in units: nothing unless it is the flying finger.
 */
export function dragMove( drag, id, point ) {
	if ( id !== drag.id && ! ( DRAG.twohands && drag.id !== null ) ) {
		if ( drag.others.has( id ) ) {
			drag.others.set( id, { x: point.x, y: point.y } );
		}
		return { dx: 0, dy: 0 };
	}
	if ( drag.moved ) {
		// The playfield has changed size under the finger: this report only says where the finger is now.
		drag.moved = false;
		drag.x = point.x;
		drag.y = point.y;
		return { dx: 0, dy: 0 };
	}
	// One report is never worth more than a quick flick: a stalled page must not throw the aim across the sky.
	const dx = Math.max( -DRAG.most, Math.min( DRAG.most, point.x - drag.x ) );
	const dy = Math.max( -DRAG.most, Math.min( DRAG.most, point.y - drag.y ) );
	drag.x = point.x;
	drag.y = point.y;
	return { dx: dx * DRAG.x, dy: dy * DRAG.y };
}

/** A finger lifts. If it was the flying one, another that is still down takes over from where it is. */
export function dragUp( drag, id ) {
	if ( id !== drag.id ) {
		drag.others.delete( id );
		return;
	}
	const next = drag.others.entries().next();
	if ( next.done ) {
		drag.id = null;
	} else {
		const [ other, point ] = next.value;
		drag.others.delete( other );
		Object.assign( drag, { id: other, x: point.x, y: point.y } );
	}
}

/**
 * The playfield has been resized or turned under a finger that is down. Where the finger was is no longer
 * where it was: its next report is taken as a new place to start from, and moves nothing.
 */
export function dragRebase( drag ) {
	drag.moved = ! DRAG.stale && drag.id !== null;
}

/** Lets go of everything, as when the game is paused under a finger. */
export function dragEnd( drag ) {
	if ( DRAG.cling ) {
		return;
	}
	drag.id = null;
	drag.others.clear();
}

/**
 * Which way the held keys ask for.
 *
 * @param {Iterable<string>} codes The codes of the keys that are down.
 * @return {{x: number, y: number}} -1, 0 or 1 across, and -1 (let out), 0 or 1 (reel in).
 */
export function readKeys( codes ) {
	let x = 0;
	let y = 0;
	for ( const code of codes ) {
		const [ across, down ] = KEYMAP[ code ] || [ 0, 0 ];
		x += across;
		y += down;
	}
	return { x: Math.sign( x ), y: Math.sign( y ) };
}

/** @return {boolean} Whether a key is one that flies the kite. */
export function isKey( code ) {
	return Boolean( KEYMAP[ code ] );
}

/**
 * Feeds fingers and keys from the page to the run.
 *
 * @param {Object}   options
 * @param {Object}   options.stage  From createStage().
 * @param {Function} options.isLive Whether the kite can be flown just now.
 * @param {Function} options.run    The run just now.
 * @param {Function} options.onUse  Called with how the player is flying: 'touch', 'mouse', 'pen' or 'key'.
 * @return {{drag: Object, keys: Set, drop: Function}} drop() lets go of everything.
 */
export function bindInput( { stage, isLive, run, onUse } ) {
	const drag = createDrag();
	const keys = new Set();
	const drop = () => {
		dragEnd( drag );
		keys.clear();
		if ( run() ) {
			hold( run(), 0, 0 );
		}
	};
	document.addEventListener( 'pointerdown', ( event ) => {
		// Only a finger, a pen or the main mouse button flies the kite.
		if ( ! isLive() || event.button > 0 || event.target?.closest?.( 'button, dialog, label, a, input' ) ) {
			return;
		}
		event.preventDefault();
		dragDown( drag, event.pointerId, stage.point( event ) );
		onUse( event.pointerType || 'mouse' );
		// A mouse that leaves the window is still followed, and its button coming up is still heard.
		try {
			stage.canvas.setPointerCapture( event.pointerId );
		} catch {}
	} );
	document.addEventListener( 'pointermove', ( event ) => {
		if ( drag.id === null && ! drag.others.size ) {
			return;
		}
		// Every report since the last frame, not only the last of them, so that a quick pull down is all counted.
		const reports = event.getCoalescedEvents?.() || [];
		for ( const report of reports.length ? reports : [ event ] ) {
			const { dx, dy } = dragMove( drag, event.pointerId, stage.point( report ) );
			if ( isLive() && ( dx || dy ) ) {
				steer( run(), dx, dy );
			}
		}
	} );
	for ( const name of [ 'pointerup', 'pointercancel' ] ) {
		document.addEventListener( name, ( event ) => dragUp( drag, event.pointerId ) );
	}
	// The secondary button's menu would cover the sky.
	document.addEventListener( 'contextmenu', ( event ) => isLive() && event.preventDefault() );
	const held = () => {
		const { x, y } = readKeys( keys );
		if ( run() ) {
			hold( run(), isLive() ? x : 0, isLive() ? y : 0 );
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
	return { drag, keys, drop, held, rebase: () => dragRebase( drag ) };
}
