/**
 * The sling. A finger goes down anywhere, drags back, and lets go: the seed
 * flies the other way, harder the further the drag. Only the drag matters,
 * never where it started, so the thumb need not cover the gardener.
 *
 * No DOM here: the game feeds it pointer positions in CSS pixels and reads
 * the aim, and the checks feed it made-up ones.
 */

import { POWERS, ANGLES, angleOf, wrap } from './rules.js';

// `dead`: a drag shorter than this, in CSS pixels, is not a shot, and letting
// go cancels. `full`: the drag that gives full power, where the screen has the room.
export const SLING = { dead: 14, full: 120 };

/**
 * @return {Object} Feed it one finger; read `aim` for what letting go would throw.
 */
export function createSling() {
	const sling = {
		// The finger that is aiming, or null.
		id: null,
		startX: 0,
		startY: 0,
		// How long a drag gives full power: set from the width of the screen.
		full: SLING.full,
		// What would be thrown: { angle, power }, or null while the drag is too short.
		aim: null,
		// The last aim thrown or held, kept for the keyboard to adjust.
		kept: { angle: ( ANGLES * 3 ) / 4, power: POWERS / 2 },

		down( id, x, y ) {
			if ( sling.id !== null ) {
				// A second finger does not take over.
				return;
			}
			sling.id = id;
			sling.startX = x;
			sling.startY = y;
			sling.aim = null;
		},

		move( id, x, y ) {
			if ( id !== sling.id ) {
				return;
			}
			const dx = sling.startX - x;
			const dy = sling.startY - y;
			const length = Math.hypot( dx, dy );
			if ( length < SLING.dead ) {
				sling.aim = null;
				return;
			}
			const share = Math.min( 1, ( length - SLING.dead ) / ( sling.full - SLING.dead ) );
			sling.aim = { angle: angleOf( dx, dy ), power: Math.round( share * POWERS ) };
			sling.kept = sling.aim;
		},

		/** The finger lifts. @return {Object|null} The shot to throw, if the drag was long enough. */
		up( id ) {
			if ( id !== sling.id ) {
				return null;
			}
			const shot = sling.aim;
			sling.id = null;
			sling.aim = null;
			return shot;
		},

		/** Lets go without throwing, as when the game pauses. The finger is forgotten until it lifts. */
		reset() {
			sling.id = null;
			sling.aim = null;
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
