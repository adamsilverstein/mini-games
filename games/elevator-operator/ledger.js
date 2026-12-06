/**
 * The best score, and when it is saved. Kept apart from the page so that
 * Node can test the whole path from a run's total to what is stored.
 *
 * The total is compared after everything that can change it: a delivery, a
 * chain, a round's bonus, the shift's bonus. So what is stored is what the
 * result shows.
 */

/** Exported so the check tool can bring an old bug back on purpose. */
export const LEDGER = {
	// The bug: only a delivery saved the best, so a bonus paid after the last
	// delivery never reached storage.
	onlyDeliveries: false,
};

/**
 * @param {Object}   options
 * @param {Function} options.read  Returns the stored best, or nothing.
 * @param {Function} options.write Stores a number.
 * @return {{best: number, note: Function}}
 */
export function createLedger( { read, write } ) {
	const ledger = {
		best: Number( read() ) || 0,
		/**
		 * Call whenever something has happened in the run.
		 *
		 * @param {Object}   run      The run, for its total.
		 * @param {Object[]} events   What just happened.
		 * @param {boolean}  assisted A helped session never sets a best.
		 * @return {boolean} Whether a new best was stored.
		 */
		note( run, events, assisted ) {
			if ( assisted || ! events.length ) {
				return false;
			}
			if ( LEDGER.onlyDeliveries && ! events.some( ( event ) => event.type === 'deliver' ) ) {
				return false;
			}
			if ( run.tips > ledger.best ) {
				ledger.best = run.tips;
				write( ledger.best );
				return true;
			}
			return false;
		},
	};
	return ledger;
}
