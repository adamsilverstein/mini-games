/**
 * One thumb, two gestures. A finger going down is a hold, reported at once,
 * so the crab is in its shell on the same frame. If the finger lifts again
 * within TAP_TIME without sliding far, the press was a tap, and a dash is
 * reported at the lift. Neither gesture waits on the other.
 *
 * The hold lasts while any finger is down, so a second finger landing and
 * the first lifting leaves the crab tucked. A press made alone can be a tap;
 * so can the first of two quick taps that overlap, and then the second too.
 *
 * No DOM here: the game feeds it pointer events and acts on what it returns,
 * and the checks feed it made-up ones.
 */

// A press this short, in seconds, is a tap.
export const TAP_TIME = 0.3;
// A finger that slides further than this, in CSS pixels, is not tapping.
export const TAP_SLIDE = 24;

/**
 * @return {Object} Feed it presses; each call returns the actions to take:
 *                  { type: 'hold', on } and { type: 'dash', x, y }.
 */
export function createThumb() {
	// Every finger that is down, by id.
	const fingers = new Map();

	const lift = ( id, time, tapping ) => {
		const was = fingers.get( id );
		if ( ! was ) {
			return [];
		}
		fingers.delete( id );
		const quick = tapping && ! was.quiet && time - was.time <= TAP_TIME && was.slid <= TAP_SLIDE;
		if ( fingers.size ) {
			if ( quick && was.first ) {
				// Two quick taps that overlap: the first still counts, and the
				// second carries on as a press of its own.
				for ( const other of fingers.values() ) {
					other.alone = fingers.size === 1;
					other.first = true;
				}
				return [ { type: 'hold', on: false }, { type: 'dash', x: was.x, y: was.y }, { type: 'hold', on: true } ];
			}
			// Another finger is still holding.
			return [];
		}
		const actions = [ { type: 'hold', on: false } ];
		if ( quick && was.alone ) {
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
			const first = fingers.size === 0;
			for ( const other of fingers.values() ) {
				other.alone = false;
			}
			fingers.set( id, { x, y, time, at, slid: 0, quiet, alone: first, first } );
			return first ? [ { type: 'hold', on: true } ] : [];
		},
		move( id, at ) {
			const finger = fingers.get( id );
			if ( finger ) {
				finger.slid = Math.max( finger.slid, Math.hypot( at.x - finger.at.x, at.y - finger.at.y ) );
			}
		},
		up: ( id, time ) => lift( id, time, true ),
		cancel: ( id ) => lift( id, 0, false ),
		/** Lets go of everything, as when the game pauses. */
		reset() {
			if ( ! fingers.size ) {
				return [];
			}
			fingers.clear();
			return [ { type: 'hold', on: false } ];
		},
		isDown: () => fingers.size > 0,
	};
}
