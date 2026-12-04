/**
 * One thumb, two gestures. A finger going down is a hold, reported at once,
 * so the crab is in its shell on the same frame. If the finger lifts again
 * quickly without sliding, the press was a tap, and a dash is reported at the
 * lift. Neither gesture waits on the other.
 *
 * No DOM here: the game feeds it pointer events and acts on what it returns,
 * and the check feeds it made-up ones.
 */

// A press this short, in seconds, is a tap.
export const TAP_TIME = 0.22;
// A finger that slides further than this, in CSS pixels, is not tapping.
export const TAP_SLIDE = 16;

/**
 * @return {Object} Feed it presses; each call returns the actions to take:
 *                  { type: 'hold', on } and { type: 'dash', x, y }.
 */
export function createThumb() {
	// The one finger being followed, or null.
	let finger = null;

	const lift = ( id, time, tapping ) => {
		if ( ! finger || finger.id !== id ) {
			return [];
		}
		const was = finger;
		finger = null;
		const actions = [ { type: 'hold', on: false } ];
		if ( tapping && ! was.quiet && time - was.time <= TAP_TIME && was.slid <= TAP_SLIDE ) {
			actions.push( { type: 'dash', x: was.x, y: was.y } );
		}
		return actions;
	};

	return {
		/**
		 * @param {*}       id    Which finger.
		 * @param {number}  x     Where in the pool the press landed.
		 * @param {number}  y
		 * @param {number}  time  Seconds.
		 * @param {Object}  at    The same place in CSS pixels, to measure sliding.
		 * @param {boolean} quiet True for a press that can only hold, never dash.
		 */
		down( id, x, y, time, at = { x, y }, quiet = false ) {
			if ( finger ) {
				// A second finger changes nothing while the first is down.
				return [];
			}
			finger = { id, x, y, time, at, slid: 0, quiet };
			return [ { type: 'hold', on: true } ];
		},
		move( id, at ) {
			if ( finger && finger.id === id ) {
				finger.slid = Math.max( finger.slid, Math.hypot( at.x - finger.at.x, at.y - finger.at.y ) );
			}
		},
		up: ( id, time ) => lift( id, time, true ),
		cancel: ( id ) => lift( id, 0, false ),
		/** Lets go of everything, as when the game pauses. */
		reset() {
			if ( ! finger ) {
				return [];
			}
			finger = null;
			return [ { type: 'hold', on: false } ];
		},
		isDown: () => finger !== null,
	};
}
