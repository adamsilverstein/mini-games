/**
 * The sling. A finger goes down anywhere, drags back, and lets go: the seed
 * flies the other way, harder the further the drag. Only the drag matters,
 * never where it started, so the thumb need not cover the gardener.
 *
 * No DOM here: the game feeds it pointer positions in CSS pixels and reads
 * the aim, and the checks feed it made-up ones.
 */

import { POWERS, ANGLES, wrap } from './rules.js';

const TURN = ANGLES / ( 2 * Math.PI );

// `dead`: a drag shorter than this, in CSS pixels, is not a shot, and letting
// go cancels. `full`: the drag that gives full power, where the screen has the
// room. `lever`: the aim turns as if the pull were never shorter than this, so
// on a short pull a twitch of the thumb does not swing it about. `edge`: a
// finger's middle gets no nearer the side of the screen than this. `tight`:
// the shortest drag that full power is ever squeezed into, for a finger that
// went down almost on the edge it is dragged toward.
export const SLING = { dead: 14, full: 120, lever: 32, edge: 6, tight: 12 };

/**
 * @return {Object} Feed it one finger; read `aim` for what letting go would throw.
 */
export function createSling() {
	const sling = {
		// The finger that is aiming, or null.
		id: null,
		startX: 0,
		startY: 0,
		// Where the finger last was, and the aim as an unrounded angle.
		lastX: 0,
		lastY: 0,
		turn: null,
		// How long a drag gives full power: set from the width of the screen.
		full: SLING.full,
		// The screen the finger is on, { width, height }, or null if it has no edges to run into.
		screen: null,
		// What would be thrown: { angle, power }, or null while the drag is too short.
		aim: null,
		// The last aim thrown or held, kept for the keyboard to adjust.
		kept: { angle: ( ANGLES * 3 ) / 4, power: POWERS / 2 },

		down( id, x, y, screen = null ) {
			if ( sling.id !== null ) {
				// A second finger does not take over.
				return;
			}
			sling.id = id;
			sling.screen = screen;
			sling.startX = x;
			sling.startY = y;
			sling.lastX = x;
			sling.lastY = y;
			sling.turn = null;
			sling.aim = null;
		},

		move( id, x, y ) {
			if ( id !== sling.id ) {
				return;
			}
			const dx = sling.startX - x;
			const dy = sling.startY - y;
			const length = Math.hypot( dx, dy );
			const moved = Math.hypot( x - sling.lastX, y - sling.lastY );
			sling.lastX = x;
			sling.lastY = y;
			// Full power is a drag of `full`, or of as far as the finger can go this way before the
			// screen ends, if that is less: a drag begun near an edge can still throw its hardest.
			const reach = Math.max( SLING.tight, Math.min( sling.full, sling.room( x - sling.startX, y - sling.startY ) ) );
			const dead = Math.min( SLING.dead, reach / 2 );
			if ( length < dead ) {
				sling.aim = null;
				sling.turn = null;
				return;
			}
			const wanted = Math.atan2( dy, dx ) * TURN;
			if ( sling.turn === null ) {
				sling.turn = wanted;
			} else {
				// The aim follows the finger, but turns no faster than a pull of
				// `lever` would: on a long pull that is exactly the finger, and
				// on a short one it is steadier than the finger.
				const most = ( moved / Math.max( length, SLING.lever ) ) * TURN;
				const gap = ( ( ( wanted - sling.turn ) % ANGLES ) + ANGLES * 1.5 ) % ANGLES - ANGLES / 2;
				sling.turn += Math.max( -most, Math.min( most, gap ) );
			}
			const share = Math.min( 1, ( length - dead ) / ( reach - dead ) );
			sling.aim = { angle: wrap( Math.round( sling.turn ) ), power: Math.round( share * POWERS ) };
			sling.kept = sling.aim;
		},

		/** How far the finger can go from where it went down, heading this way, before it meets the edge of the screen. */
		room( dx, dy ) {
			const { screen } = sling;
			const length = Math.hypot( dx, dy );
			if ( ! screen || ! length ) {
				return Infinity;
			}
			const across = dx > 0 ? screen.width - SLING.edge - sling.startX : sling.startX - SLING.edge;
			const down = dy > 0 ? screen.height - SLING.edge - sling.startY : sling.startY - SLING.edge;
			return Math.max( 0, Math.min( dx ? ( across * length ) / Math.abs( dx ) : Infinity, dy ? ( down * length ) / Math.abs( dy ) : Infinity ) );
		},

		/** The finger lifts. @return {Object|null} The shot to throw, if the drag was long enough. */
		up( id ) {
			if ( id !== sling.id ) {
				return null;
			}
			const shot = sling.aim;
			sling.id = null;
			sling.aim = null;
			sling.turn = null;
			return shot;
		},

		/** Lets go without throwing, as when the game pauses. The finger is forgotten until it lifts. */
		reset() {
			sling.id = null;
			sling.aim = null;
			sling.turn = null;
		},

		/** Turns or strengthens the aim from the keyboard, and shows it. */
		nudge( turn, push ) {
			const from = sling.aim || sling.kept;
			sling.aim = { angle: wrap( from.angle + turn ), power: Math.max( 0, Math.min( POWERS, from.power + push ) ) };
			sling.kept = sling.aim;
		},

		isDown: () => sling.id !== null,
	};
	return sling;
}
