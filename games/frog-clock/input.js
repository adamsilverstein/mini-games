/**
 * One thumb. A tap flicks the tongue from the centre toward where the tap
 * was: only its direction counts, so a tap anywhere in line with a fly,
 * nearer the frog or right out past the rim, is a tap on that fly, and a
 * finger need not cover what it is aimed at. A tap on the frog itself, or
 * up among the HUD, does nothing.
 *
 * readTap() is the pure part: a point in, a command out, so Node can test
 * it. bindInput() feeds it from the page. A keyboard gives the same
 * command another way: the arrow keys move an aim from fly to fly round
 * the face, and Space flicks at the one it is on.
 */

import { TAU, FACE, TONGUE } from './rules.js';
import { fire } from './sim.js';
import { onFace } from './layout.js';

// Changed by the check, to see that it would notice: every tap read a little further round the face, or mirrored,
// taps on the frog or the HUD let through, the arrow keys going the wrong way round, a dragonfly not led.
export const SLIP = { turn: 0, mirror: false, frog: FACE.pad, hud: true, way: 1, lead: 1 };

/**
 * @param {{x: number, y: number}} point  In art pixels.
 * @param {Object}                 layout
 * @return {Object} { type: 'fire', angle } or { type: 'none', why }.
 */
export function readTap( point, layout ) {
	if ( SLIP.hud && point.y < layout.top ) {
		return { type: 'none', why: 'hud' };
	}
	const { angle, reach } = onFace( layout, point );
	if ( reach < SLIP.frog ) {
		// On the lily pad there is no telling which way a tap points.
		return { type: 'none', why: 'frog' };
	}
	const read = SLIP.mirror ? TAU - angle : angle + SLIP.turn;
	return { type: 'fire', angle: ( ( read % TAU ) + TAU ) % TAU };
}

export const KEYS = {
	ArrowRight: { type: 'aim', step: 1 },
	ArrowDown: { type: 'aim', step: 1 },
	ArrowLeft: { type: 'aim', step: -1 },
	ArrowUp: { type: 'aim', step: -1 },
	Space: { type: 'flick' },
	Enter: { type: 'flick' },
	NumpadEnter: { type: 'flick' },
	KeyF: { type: 'flick' },
};

/**
 * @param {string} code A key, as KeyboardEvent.code.
 * @return {Object} { type: 'aim', step }, { type: 'flick' } or { type: 'none' }.
 */
export function readKey( code ) {
	return KEYS[ code ] || { type: 'none' };
}

/**
 * Which fly the aim moves to: the next one round the face, the way the
 * key points.
 *
 * @param {Array}  flies From look(): each has an id and an angle.
 * @param {number} from  The id the aim is on, or -1.
 * @param {number} step  1 for clockwise, -1 for the other way.
 * @return {number} The id to aim at, or -1 if there is nothing.
 */
export function nextAim( flies, from, step ) {
	if ( ! flies.length ) {
		return -1;
	}
	const now = flies.find( ( fly ) => fly.id === from );
	// With no aim yet, start from twelve and go the way the key points.
	const angle = now ? now.angle : 0;
	let found = -1;
	let nearest = Infinity;
	for ( const fly of flies ) {
		if ( fly === now ) {
			continue;
		}
		const round = ( ( ( fly.angle - angle ) * step * SLIP.way ) % TAU + TAU ) % TAU;
		if ( round < nearest ) {
			nearest = round;
			found = fly.id;
		}
	}
	return found < 0 ? from : found;
}

/**
 * Where a flick from the keyboard goes: at the fly aimed at, and for one
 * that is moving, at where it will be when the tongue gets there, since
 * a key cannot lead it.
 *
 * @param {Object} fly From look().
 * @return {number}
 */
export function aimAngle( fly ) {
	return ( ( ( fly.angle + fly.speed * TONGUE.extend * SLIP.lead ) % TAU ) + TAU ) % TAU;
}

/**
 * What a key's flick asks of the run: a flick at the fly the aim is on,
 * led as aimAngle() leads it; with no fly there, nothing.
 *
 * @param {Array}  flies From look().
 * @param {number} aim   The id the aim is on, or -1.
 * @return {Object} A command for applyTap().
 */
export function keyFlick( flies, aim ) {
	const fly = flies.find( ( each ) => each.id === aim );
	return fly ? { type: 'fire', angle: aimAngle( fly ) } : { type: 'none' };
}

/**
 * Does what a tap or a key asks of the run.
 *
 * @param {Object} run
 * @param {Object} command From readTap(), or { type: 'fire', angle } from a key.
 * @return {string} What the simulation made of it.
 */
export function applyTap( run, command ) {
	return command.type === 'fire' ? fire( run, command.angle ) : 'ignored';
}

/**
 * Feeds taps and keys from the page.
 *
 * @param {Object}   options
 * @param {Object}   options.stage     From createStage().
 * @param {Function} options.isLive    Whether a session is on.
 * @param {Function} options.onCommand Called with a command and how it came: 'touch', 'mouse', 'pen' or 'key'.
 * @param {Function} options.layout    The layout now.
 */
export function bindInput( { stage, isLive, onCommand, layout } ) {
	document.addEventListener( 'pointerdown', ( event ) => {
		// Only a finger, a pen or the main mouse button is a tap.
		if ( ! isLive() || event.button > 0 || event.target?.closest?.( 'button, dialog, label, a, input' ) ) {
			return;
		}
		event.preventDefault();
		onCommand( readTap( stage.point( event ), layout() ), event.pointerType || 'mouse' );
	} );
	// The secondary button's menu would cover the clock.
	document.addEventListener( 'contextmenu', ( event ) => isLive() && event.preventDefault() );
	document.addEventListener( 'keydown', ( event ) => {
		if ( ! isLive() || event.ctrlKey || event.metaKey || event.altKey || event.target?.closest?.( 'dialog' ) ) {
			return;
		}
		// Space and Enter on a button or a switch that has the focus press it: they are not a flick.
		if ( event.target?.closest?.( 'button, input, a, [role="button"]' ) && [ 'Space', 'Enter', 'NumpadEnter' ].includes( event.code ) ) {
			return;
		}
		const command = readKey( event.code );
		if ( command.type === 'none' ) {
			return;
		}
		event.preventDefault();
		// A key held down aims on, but is one flick.
		if ( ! event.repeat || command.type === 'aim' ) {
			onCommand( command, 'key' );
		}
	} );
}

