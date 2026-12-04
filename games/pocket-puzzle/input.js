/**
 * Pocket Puzzle input: one-thumb slingshot drags, the keyboard, and buttons
 * that repeat while held. It reports what the player is asking for; game.js
 * decides what that does.
 */

import { ANGLES, POWERS, wrapAngle } from './physics.js';

/** Letting go within this many CSS pixels of where the drag began cancels the shot. */
export const CANCEL_RADIUS = 20;
/** CSS pixels of pull for each notch of power beyond the cancel zone. */
const PULL_PER_POWER = 7;

/**
 * @param {number} dx
 * @param {number} dy Screen direction, y down.
 * @return {number} The nearest angle index.
 */
export function angleToward( dx, dy ) {
	return wrapAngle( Math.round( ( Math.atan2( dy, dx ) / ( Math.PI * 2 ) ) * ANGLES ) );
}

/**
 * Listens for drags and keys.
 *
 * A drag can start anywhere on the surface, so the thumb never has to cover
 * the cue ball. Pulling away from the start point aims the opposite way, like
 * a slingshot, and pulling further adds power.
 *
 * @param {Object}      options
 * @param {HTMLElement} options.surface   Receives the drags.
 * @param {Object}      options.stage     From createStage(), to convert to art pixels.
 * @param {Function}    options.isActive  Whether input should be taken right now.
 * @param {Function}    options.onDrag    Called with the drag as it starts and moves.
 * @param {Function}    options.onRelease Called with the drag when the finger lifts.
 * @param {Function}    options.onKey     Called with "left", "right", "up", "down", "shoot" or "free", and whether Shift is held.
 * @return {{cancel: Function}}
 */
export function createInput( { surface, stage, isActive, onDrag, onRelease, onKey } ) {
	let drag = null;

	const read = ( event ) => {
		const point = stage.point( event );
		const dx = event.clientX - drag.clientX;
		const dy = event.clientY - drag.clientY;
		const pull = Math.hypot( dx, dy );
		drag.x = point.x;
		drag.y = point.y;
		drag.pull = pull;
		drag.cancel = pull < CANCEL_RADIUS;
		if ( ! drag.cancel ) {
			// The aim is opposite the pull.
			drag.angle = angleToward( -dx, -dy );
			drag.power = Math.max( 1, Math.min( POWERS, 1 + Math.floor( ( pull - CANCEL_RADIUS ) / PULL_PER_POWER ) ) );
			// Remember the aim at full stretch: it is what the player meant if they back out.
			if ( pull >= drag.peakPull ) {
				drag.peakPull = pull;
				drag.peakAngle = drag.angle;
			}
		}
	};

	surface.addEventListener( 'pointerdown', ( event ) => {
		if ( drag || ! isActive() || ( event.pointerType === 'mouse' && event.button !== 0 ) ) {
			return;
		}
		const point = stage.point( event );
		const box = stage.canvas.getBoundingClientRect();
		drag = {
			id: event.pointerId,
			clientX: event.clientX,
			clientY: event.clientY,
			startX: point.x,
			startY: point.y,
			x: point.x,
			y: point.y,
			// The cancel zone, in art pixels, for drawing.
			zone: ( CANCEL_RADIUS * stage.width ) / ( box.width || 1 ),
			pull: 0,
			cancel: true,
			angle: null,
			power: 1,
			peakPull: 0,
			peakAngle: null,
		};
		try {
			surface.setPointerCapture( event.pointerId );
		} catch {}
		onDrag( drag );
	} );

	surface.addEventListener( 'pointermove', ( event ) => {
		if ( drag && event.pointerId === drag.id ) {
			read( event );
			onDrag( drag );
		}
	} );

	const end = ( event ) => {
		if ( ! drag || event.pointerId !== drag.id ) {
			return;
		}
		if ( event.type === 'pointerup' ) {
			read( event );
		} else {
			drag.cancel = true;
		}
		const finished = drag;
		drag = null;
		onRelease( finished );
	};
	surface.addEventListener( 'pointerup', end );
	surface.addEventListener( 'pointercancel', end );

	const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ' ': 'shoot', Enter: 'shoot', Escape: 'free' };
	document.addEventListener( 'keydown', ( event ) => {
		const action = KEYS[ event.key ];
		if ( ! action || ! isActive() || event.altKey || event.ctrlKey || event.metaKey ) {
			return;
		}
		// A focused button keeps Space and Enter for itself.
		if ( action === 'shoot' && event.target instanceof Element && event.target.closest( 'button, input, a' ) ) {
			return;
		}
		event.preventDefault();
		onKey( action, event.shiftKey );
	} );

	return {
		/** Drops a drag in progress without shooting, for when the game pauses. */
		cancel() {
			if ( drag ) {
				const finished = drag;
				drag = null;
				finished.cancel = true;
				onRelease( finished );
			}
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
	for ( const type of [ 'pointerup', 'pointerleave', 'pointercancel' ] ) {
		button.addEventListener( type, stop );
	}
	button.addEventListener( 'click', () => {
		// The click after a long hold has already been acted on.
		if ( ! held ) {
			action();
		}
		held = false;
	} );
}
