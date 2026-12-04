/**
 * Pocket Puzzle input: one-thumb slingshot pulls, the keyboard, and buttons
 * that repeat while held. It reports what the player is asking for; game.js
 * decides what that does.
 *
 * Only an angle index and a power index ever leave this file, so nothing here
 * can make the table behave differently between devices.
 */

import { ANGLES, POWERS, wrapAngle } from './physics.js';

/** Letting go within this many CSS pixels of where the pull began cancels the shot. */
export const CANCEL_RADIUS = 20;
/** CSS pixels of pull for each notch of power beyond the cancel ring: full power near 115. */
const PULL_PER_POWER = 5;
/** The thumb's position is smoothed over about this long, so a steady hand can aim between pixels. */
const SMOOTH_MS = 70;
/** A steady pull fires with the aim from this long before the lift, so lifting cannot jog the shot. */
const REWIND_MS = 80;
/** How far the thumb may move in that time and still count as steady, in CSS pixels. */
const STEADY = 8;

/**
 * @param {number} dx
 * @param {number} dy Screen direction, y down.
 * @return {number} The nearest angle index.
 */
export function angleToward( dx, dy ) {
	return wrapAngle( Math.round( ( Math.atan2( dy, dx ) / ( Math.PI * 2 ) ) * ANGLES ) );
}

const powerFor = ( pull ) => Math.max( 1, Math.min( POWERS, 1 + Math.floor( ( pull - CANCEL_RADIUS ) / PULL_PER_POWER ) ) );

/**
 * Listens for pulls and keys.
 *
 * A pull can start anywhere on the surface, so the thumb never has to cover
 * the cue ball. Pulling away from the start point aims the opposite way, like
 * a slingshot, and pulling further adds power.
 *
 * @param {Object}      options
 * @param {HTMLElement} options.surface   Receives the pulls.
 * @param {Object}      options.stage     From createStage(), to convert to art pixels.
 * @param {Function}    options.canStart  Whether a pull may begin right now.
 * @param {Function}    options.onDrag    Called with the pull as it starts and as it changes.
 * @param {Function}    options.onRelease Called with the pull when the thumb lifts.
 * @param {Function}    options.onKey     Called with "left", "right", "up", "down", "shoot", "free" or "pause", and whether Shift is held.
 * @return {{tick: Function, drop: Function}}
 */
export function createInput( { surface, stage, canStart, onDrag, onRelease, onKey } ) {
	let drag = null;

	// Works out the aim from a thumb position, in CSS pixels.
	const aimFrom = ( x, y ) => {
		const dx = x - drag.clientX;
		const dy = y - drag.clientY;
		const pull = Math.hypot( dx, dy );
		// The aim is opposite the pull.
		return pull < CANCEL_RADIUS ? null : { angle: angleToward( -dx, -dy ), power: powerFor( pull ) };
	};

	const track = ( event ) => {
		const point = stage.point( event );
		drag.x = point.x;
		drag.y = point.y;
		drag.rawX = event.clientX;
		drag.rawY = event.clientY;
		drag.cancel = Math.hypot( drag.rawX - drag.clientX, drag.rawY - drag.clientY ) < CANCEL_RADIUS;
		drag.moved = drag.moved || ! drag.cancel;
	};

	surface.addEventListener( 'pointerdown', ( event ) => {
		if ( drag || ! canStart() || ( event.pointerType === 'mouse' && event.button !== 0 ) ) {
			return;
		}
		const point = stage.point( event );
		const box = stage.canvas.getBoundingClientRect();
		drag = {
			id: event.pointerId,
			clientX: event.clientX,
			clientY: event.clientY,
			rawX: event.clientX,
			rawY: event.clientY,
			smoothX: event.clientX,
			smoothY: event.clientY,
			startX: point.x,
			startY: point.y,
			x: point.x,
			y: point.y,
			// The cancel ring, in art pixels, for drawing.
			zone: ( CANCEL_RADIUS * stage.width ) / ( box.width || 1 ),
			cancel: true,
			moved: false,
			angle: null,
			power: 1,
			history: [],
		};
		try {
			surface.setPointerCapture( event.pointerId );
		} catch {}
		onDrag( drag );
	} );

	surface.addEventListener( 'pointermove', ( event ) => {
		if ( drag && event.pointerId === drag.id ) {
			track( event );
		}
	} );

	const end = ( event ) => {
		if ( ! drag || event.pointerId !== drag.id ) {
			return;
		}
		if ( event.type === 'pointerup' ) {
			track( event );
		} else {
			drag.cancel = true;
		}
		if ( ! drag.cancel ) {
			const now = performance.now();
			const before = drag.history.findLast( ( sample ) => now - sample.time >= REWIND_MS );
			const steady = before && before.aim && Math.hypot( drag.rawX - before.rawX, drag.rawY - before.rawY ) < STEADY;
			// A steady thumb fires what it was showing just before the lift; a quick flick fires where it ended.
			const aim = steady ? before.aim : aimFrom( drag.rawX, drag.rawY );
			drag.angle = aim.angle;
			drag.power = aim.power;
		}
		const finished = drag;
		drag = null;
		onRelease( finished );
	};
	surface.addEventListener( 'pointerup', end );
	surface.addEventListener( 'pointercancel', end );

	const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ' ': 'shoot', Enter: 'shoot', Escape: 'free', p: 'pause', P: 'pause' };
	document.addEventListener( 'keydown', ( event ) => {
		const action = KEYS[ event.key ];
		if ( ! action || event.altKey || event.ctrlKey || event.metaKey ) {
			return;
		}
		// A focused button keeps Space and Enter for itself.
		if ( action === 'shoot' && event.target instanceof Element && event.target.closest( 'button, input, a' ) ) {
			return;
		}
		if ( onKey( action, event.shiftKey ) ) {
			event.preventDefault();
		}
	} );

	return {
		/**
		 * Call once a frame. Eases the smoothed thumb position toward the real
		 * one and reports the pull if the aim it gives has changed.
		 *
		 * @param {number} seconds Time since the last call.
		 */
		tick( seconds ) {
			if ( ! drag ) {
				return;
			}
			const ease = 1 - Math.exp( ( -seconds * 1000 ) / SMOOTH_MS );
			drag.smoothX += ( drag.rawX - drag.smoothX ) * ease;
			drag.smoothY += ( drag.rawY - drag.smoothY ) * ease;
			const aim = drag.cancel ? null : aimFrom( drag.smoothX, drag.smoothY );
			if ( aim ) {
				drag.angle = aim.angle;
				drag.power = aim.power;
			}
			drag.history.push( { time: performance.now(), rawX: drag.rawX, rawY: drag.rawY, aim } );
			if ( drag.history.length > 30 ) {
				drag.history.shift();
			}
			onDrag( drag );
		},
		/** Forgets a pull in progress without reporting it, so one gesture cannot shoot twice. */
		drop() {
			drag = null;
		},
	};
}

/**
 * Makes a button act once per press and repeat while held.
 *
 * @param {HTMLButtonElement} button
 * @param {Function}          action
 */
export function holdToRepeat( button, action ) {
	let wait = 0;
	let repeat = 0;
	let held = false;
	const stop = () => {
		clearTimeout( wait );
		clearInterval( repeat );
	};
	button.addEventListener( 'pointerdown', () => {
		held = false;
		stop();
		wait = setTimeout( () => {
			held = true;
			repeat = setInterval( () => ( button.disabled ? stop() : action() ), 70 );
		}, 350 );
	} );
	button.addEventListener( 'pointerup', () => {
		stop();
		// Focus stays off a button pressed by pointer, so Space still shoots afterwards.
		button.blur();
		// If no click follows, as when the pointer slid off, do not let the hold swallow a later one.
		setTimeout( () => ( held = false ), 0 );
	} );
	for ( const type of [ 'pointerleave', 'pointercancel' ] ) {
		button.addEventListener( type, () => {
			stop();
			setTimeout( () => ( held = false ), 0 );
		} );
	}
	button.addEventListener( 'click', () => {
		// The click after a long hold has already been acted on.
		if ( ! held ) {
			action();
		}
		held = false;
	} );
}
