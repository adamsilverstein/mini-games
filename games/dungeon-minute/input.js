/**
 * Dungeon minute: what a thumb and a keyboard ask of the hero.
 *
 * A swipe is read while the finger is still moving: the moment it has
 * gone far enough to have a direction, the step is asked for. Nothing
 * waits for the finger to lift. Any angle is taken for the nearest of the
 * four ways. A long swipe is still one step; a swipe that turns a square
 * corner is two, and one that only curls, as a thumb's arc does, is one. A finger that rests on the glass after its swipe runs on that
 * way. A tap, which goes nowhere, waits a turn; a flick of a few pixels
 * is a step, read when the finger lifts.
 *
 * The first half of this file is plain arithmetic that Node can check.
 * Distances are in CSS pixels, which is what a thumb is measured in.
 */

import { press, hold } from './sim.js';

export const SWIPE = {
	// How far a finger must go to have a direction, and how far the other way to turn a corner. A corner is
	// turned squarely: the new leg may stray sideways by no more than `square` of its length. The curl at the
	// end of a thumb's arc strays more than that, and is part of the swipe it ends.
	reach: 12,
	turn: 24,
	square: 0.35,
	// A tap goes less far than this, and lasts no longer. A finger lifted further off than a tap but short of a
	// swipe was a flick: it is a step too, read from where it landed to where it lifted.
	tap: 8,
	tapTime: 0.35,
	flickTime: 0.5,
	// How long after a swipe the finger must rest on the glass for the hero to run on, in seconds. A slow swipe
	// that is still moving is not a hold: the time is counted from when the finger last moved.
	holdAfter: 0.2,
	rest: 3,
};
// Set by the check, to see that it notices: see tools/check-input.mjs.
Object.assign( SWIPE, { lazy: false, twohands: false, cling: false, mirror: false, greedy: false, fussy: false, hurried: false, noflick: false, grabby: false } );

export const KEYMAP = {
	ArrowUp: 'up', KeyW: 'up',
	ArrowRight: 'right', KeyD: 'right',
	ArrowDown: 'down', KeyS: 'down',
	ArrowLeft: 'left', KeyA: 'left',
	Space: 'wait', Period: 'wait',
	Digit1: 0, KeyZ: 0,
	Digit2: 1, KeyX: 1,
};

/** Which of the four ways a movement is nearest to. */
export function wayOf( dx, dy ) {
	if ( SWIPE.fussy && Math.min( Math.abs( dx ), Math.abs( dy ) ) > Math.max( Math.abs( dx ), Math.abs( dy ) ) * 0.2 ) {
		// Broken on purpose: only a swipe dead along an axis counts.
		return null;
	}
	if ( Math.abs( dx ) >= Math.abs( dy ) ) {
		return dx > 0 !== SWIPE.mirror ? 'right' : 'left';
	}
	return dy > 0 ? 'down' : 'up';
}

/** @return {Object} A swipe that has not begun. */
export function createSwipe() {
	return { id: null, x: 0, y: 0, fromX: 0, fromY: 0, at: 0, way: null, firedAt: 0, far: 0, lastX: 0, lastY: 0, movedAt: 0 };
}

/** A finger lands. Only the first one counts. */
export function swipeDown( swipe, id, point, time ) {
	if ( swipe.id !== null ) {
		return;
	}
	Object.assign( swipe, { id, x: point.x, y: point.y, fromX: point.x, fromY: point.y, at: time, way: null, firedAt: 0, far: 0, lastX: point.x, lastY: point.y, movedAt: time } );
}

/** Counts how far from where it landed the finger has been, this point included. */
function reach( swipe, point ) {
	swipe.far = Math.max( swipe.far, Math.hypot( point.x - swipe.fromX, point.y - swipe.fromY ) );
}

/**
 * A finger moves.
 *
 * @return {string[]} The ways asked for by this movement: none, or one.
 */
export function swipeMove( swipe, id, point, time ) {
	if ( id !== swipe.id && ! ( SWIPE.twohands && swipe.id !== null ) ) {
		return [];
	}
	reach( swipe, point );
	if ( Math.hypot( point.x - swipe.lastX, point.y - swipe.lastY ) >= SWIPE.rest ) {
		// Still on the move: not at rest yet.
		Object.assign( swipe, { lastX: point.x, lastY: point.y, movedAt: time } );
	}
	const dx = point.x - swipe.x;
	const dy = point.y - swipe.y;
	const gone = Math.hypot( dx, dy );
	const way = wayOf( dx, dy );
	if ( SWIPE.lazy ) {
		// Broken on purpose: nothing is asked for until the finger lifts.
		swipe.lazyWay = gone >= SWIPE.reach ? way : swipe.lazyWay;
		return [];
	}
	if ( ! swipe.way ) {
		if ( gone < SWIPE.reach || ! way ) {
			return [];
		}
	} else if ( way === swipe.way && ! SWIPE.greedy ) {
		// Further the same way is the same swipe: where it turns from moves along with the finger.
		if ( gone >= 3 ) {
			swipe.x = point.x;
			swipe.y = point.y;
		}
		return [];
	} else if ( gone < SWIPE.turn || ! way || Math.min( Math.abs( dx ), Math.abs( dy ) ) > SWIPE.square * Math.max( Math.abs( dx ), Math.abs( dy ) ) ) {
		return [];
	}
	Object.assign( swipe, { way, x: point.x, y: point.y, firedAt: time } );
	return [ way ];
}

/**
 * A finger lifts.
 *
 * @return {?string} 'wait' if it was a tap, a way if it was a flick too short to have been read already, and otherwise nothing.
 */
export function swipeUp( swipe, id, point, time ) {
	if ( id !== swipe.id ) {
		return null;
	}
	reach( swipe, point );
	const tapped = ! swipe.way && swipe.far < SWIPE.tap && time - swipe.at <= SWIPE.tapTime;
	// A flick too short to have been read on the way: no shorter than a tap is long, and quick.
	const [ dx, dy ] = [ point.x - swipe.fromX, point.y - swipe.fromY ];
	const flicked = ! swipe.way && ! tapped && ! SWIPE.noflick && Math.hypot( dx, dy ) >= SWIPE.tap && time - swipe.at <= SWIPE.flickTime ? wayOf( dx, dy ) : null;
	const late = SWIPE.lazy ? swipe.lazyWay : null;
	swipe.lazyWay = null;
	if ( ! SWIPE.cling ) {
		swipe.id = null;
		swipe.way = null;
	}
	return late || flicked || ( tapped ? 'wait' : null );
}

/**
 * What a finger that lifts asks for, given where it landed. On the floor
 * it is whatever the swipe says. On a pocket, a finger that went nowhere
 * uses what is in it, however long it rested; one that swiped moves the
 * hero as it would from anywhere else, and spends nothing.
 *
 * @param {?number} pocket Which pocket the finger landed on, or null.
 * @param {boolean} still  Whether it lifted without having gone as far as a swipe.
 * @param {?string} asked  What swipeUp() made of it.
 * @return {?string|number}
 */
export function onLift( pocket, still, asked ) {
	if ( pocket === null ) {
		return asked;
	}
	if ( still || SWIPE.grabby ) {
		return pocket;
	}
	return asked === 'wait' ? null : asked;
}

/** @return {?string} The way being held: the finger is still down, and has rested there a while since its swipe. */
export function swipeHeld( swipe, time ) {
	const since = SWIPE.hurried ? swipe.firedAt : Math.max( swipe.firedAt, swipe.movedAt );
	return swipe.id !== null && swipe.way && time - since >= SWIPE.holdAfter ? swipe.way : null;
}

/** Lets go of everything, as when the game is paused under a finger. */
export function swipeEnd( swipe ) {
	if ( SWIPE.cling ) {
		return;
	}
	swipe.id = null;
	swipe.way = null;
}

/**
 * Feeds fingers and keys from the page to the run.
 *
 * @param {Object}   options
 * @param {Function} options.isLive Whether the hero can be moved just now.
 * @param {Function} options.run    The run just now.
 * @param {Function} options.onUse  Called with how the player is playing: 'touch', 'mouse', 'pen' or 'key'.
 * @return {{swipe: Object, keys: Map, drop: Function, poll: Function}} drop() lets go of everything; poll( seconds ) is called every frame.
 */
export function bindInput( { isLive, run, onUse } ) {
	const swipe = createSwipe();
	// The keys that are down and when each went down: the last of them is the one that is held.
	const keys = new Map();
	// Which pocket the finger that is down landed on, if it landed on one.
	let pocket = null;
	const now = () => performance.now() / 1000;
	const at = ( event ) => ( { x: event.clientX, y: event.clientY } );
	const drop = () => {
		swipeEnd( swipe );
		keys.clear();
		if ( run() ) {
			hold( run(), null );
		}
	};
	document.addEventListener( 'pointerdown', ( event ) => {
		// Only a finger, a pen or the main mouse button moves the hero.
		// A pocket is a place a swipe may start, like the floor; any other button is its own business.
		const slot = event.target?.closest?.( '[data-pocket]' );
		if ( ! isLive() || event.button > 0 || ( ! slot && event.target?.closest?.( 'button, dialog, label, a, input' ) ) ) {
			return;
		}
		event.preventDefault();
		if ( swipe.id === null ) {
			pocket = slot ? Number( slot.dataset.pocket ) : null;
		}
		swipeDown( swipe, event.pointerId, at( event ), now() );
		onUse( event.pointerType || 'mouse' );
		// A mouse that leaves the window is still followed, and its button coming up is still heard.
		try {
			document.getElementById( 'game' ).setPointerCapture( event.pointerId );
		} catch {}
	} );
	document.addEventListener( 'pointermove', ( event ) => {
		if ( swipe.id === null ) {
			return;
		}
		// Every report since the last frame, not only the last of them, so that a quick flick is read whole.
		const reports = event.getCoalescedEvents?.() || [];
		for ( const report of reports.length ? reports : [ event ] ) {
			for ( const way of swipeMove( swipe, event.pointerId, at( report ), now() ) ) {
				if ( isLive() ) {
					hold( run(), null );
					press( run(), way );
				}
			}
		}
	} );
	document.addEventListener( 'pointerup', ( event ) => {
		if ( event.pointerId !== swipe.id ) {
			return;
		}
		reach( swipe, at( event ) );
		const still = ! swipe.way && swipe.far < SWIPE.tap;
		const asked = onLift( pocket, still, swipeUp( swipe, event.pointerId, at( event ), now() ) );
		pocket = null;
		if ( asked !== null && isLive() ) {
			press( run(), asked );
		}
	} );
	document.addEventListener( 'pointercancel', ( event ) => event.pointerId === swipe.id && swipeEnd( swipe ) );
	// The secondary button's menu would cover the floor.
	document.addEventListener( 'contextmenu', ( event ) => isLive() && event.preventDefault() );
	document.addEventListener( 'keydown', ( event ) => {
		const action = KEYMAP[ event.code ];
		if ( action === undefined || event.ctrlKey || event.metaKey || event.altKey || event.target?.closest?.( 'dialog' ) ) {
			return;
		}
		// Space on a button the keyboard has reached presses that button, as it does anywhere else.
		if ( event.code === 'Space' && event.target?.closest?.( 'button' ) ) {
			return;
		}
		if ( ! isLive() ) {
			return;
		}
		event.preventDefault();
		if ( event.repeat ) {
			return;
		}
		onUse( 'key' );
		if ( typeof action === 'string' && action !== 'wait' ) {
			keys.set( event.code, now() );
			hold( run(), null );
		}
		press( run(), action );
	} );
	document.addEventListener( 'keyup', ( event ) => keys.delete( event.code ) );
	window.addEventListener( 'blur', drop );
	/** Every frame: whatever has been held long enough is run on. */
	const poll = () => {
		if ( ! run() || ! isLive() ) {
			return;
		}
		let held = swipeHeld( swipe, now() );
		let latest = 0;
		for ( const [ code, since ] of keys ) {
			if ( now() - since >= SWIPE.holdAfter && since > latest ) {
				latest = since;
				held = KEYMAP[ code ];
			}
		}
		hold( run(), held );
	};
	return { swipe, keys, drop, poll };
}
