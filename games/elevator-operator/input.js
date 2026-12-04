/**
 * One thumb. Dragging up or down anywhere on the screen moves the car by the
 * same amount; letting go lets the car settle on the nearest floor. A press
 * that does not move is a tap, which sends the car to the floor under it.
 *
 * The drag is relative: the car does not have to be grabbed. The shaft is
 * in the middle of a busy building, and a thumb on the car would cover the
 * riders' signs and the queue beside it, which are exactly what has to be
 * read. So the thumb works from wherever it rests, and nothing jumps on touch.
 *
 * createThumb() is the pure part: it takes pointer positions and times and
 * returns commands, so Node can test it with finger-like movements.
 * bindThumb() feeds it from the page.
 */

export const THUMB = {
	// A press that travels less than this, in CSS pixels, is still a tap. A
	// thumb rolls a good few pixels as it presses.
	slop: 14,
};

/**
 * @param {Object} options
 * @param {number} options.perFloor CSS pixels of travel that move the car one floor.
 * @return {Object} The thumb: down(), move(), up(), cancel(), drop(), each returning a list of commands.
 */
export function createThumb( { perFloor = 48 } = {} ) {
	// Every pointer that is down: where it was last seen and how far it has strayed.
	const held = new Map();
	// The one pointer steering, or null. A second finger never takes over.
	let steering = null;
	const thumb = {
		perFloor,
		/** @return {boolean} Whether a drag is under way. */
		get dragging() {
			return steering !== null && held.get( steering )?.dragging === true;
		},
		/** @return {number} How many pointers are down. */
		get count() {
			return held.size;
		},
		down( id, x, y ) {
			held.set( id, { x, y, startX: x, startY: y, dragging: false } );
			if ( steering === null || ! held.has( steering ) ) {
				steering = id;
			}
			return [];
		},
		/**
		 * @param {*}       id
		 * @param {number}  x
		 * @param {number}  y
		 * @param {boolean} live Whether play is on. Movement made while it is not is followed but dropped.
		 */
		move( id, x, y, live = true ) {
			const pointer = held.get( id );
			if ( ! pointer || ! Number.isFinite( y ) ) {
				return [];
			}
			if ( ! live ) {
				// Follow the finger so that nothing jumps when play resumes.
				Object.assign( pointer, { x, y, startX: x, startY: y, dragging: false } );
				return [];
			}
			if ( id !== steering ) {
				pointer.x = x;
				pointer.y = y;
				return [];
			}
			let from = pointer.y;
			if ( ! pointer.dragging ) {
				if ( Math.hypot( x - pointer.startX, y - pointer.startY ) < THUMB.slop ) {
					pointer.x = x;
					pointer.y = y;
					return [];
				}
				// The drag begins: the travel so far counts, so the car is not left behind.
				pointer.dragging = true;
				from = pointer.startY;
			}
			pointer.x = x;
			pointer.y = y;
			const floors = ( from - y ) / thumb.perFloor;
			return floors ? [ { type: 'steer', floors } ] : [];
		},
		up( id, x, y, live = true ) {
			const pointer = held.get( id );
			held.delete( id );
			if ( ! pointer ) {
				return [];
			}
			const wasSteering = id === steering;
			if ( wasSteering ) {
				steering = null;
			}
			if ( ! live || ! wasSteering ) {
				return [];
			}
			if ( pointer.dragging ) {
				return [ { type: 'release' } ];
			}
			return [ { type: 'tap', x: pointer.startX, y: pointer.startY } ];
		},
		cancel( id ) {
			const pointer = held.get( id );
			held.delete( id );
			if ( id === steering ) {
				steering = null;
				if ( pointer?.dragging ) {
					return [ { type: 'release' } ];
				}
			}
			return [];
		},
		/** Ends any drag without lifting the finger: for a pause. The finger is still followed. */
		drop() {
			let was = false;
			held.forEach( ( pointer ) => {
				was ||= pointer.dragging;
				pointer.dragging = false;
				pointer.startX = pointer.x;
				pointer.startY = pointer.y;
			} );
			return was ? [ { type: 'release' } ] : [];
		},
	};
	return thumb;
}

const KEYS = { ArrowUp: 1, KeyW: 1, ArrowDown: -1, KeyS: -1 };

/**
 * Feeds a thumb from the page's pointers and keys.
 *
 * @param {Object}   options
 * @param {Object}   options.thumb    From createThumb().
 * @param {Function} options.isLive   Whether play is on.
 * @param {Function} options.onCommand Called with each command.
 * @param {Function} options.onStep   Called with +1 or -1 for an arrow key.
 */
export function bindThumb( { thumb, isLive, onCommand, onStep } ) {
	const send = ( commands ) => commands.forEach( onCommand );
	// A pointer is followed from the moment it goes down, whatever the game
	// is doing, so a thumb that lands during a pause steers once play goes on.
	document.addEventListener( 'pointerdown', ( event ) => {
		if ( event.target?.closest?.( 'button, dialog, label, a, input' ) ) {
			return;
		}
		send( thumb.down( event.pointerId, event.clientX, event.clientY ) );
	} );
	document.addEventListener( 'pointermove', ( event ) => {
		const live = isLive();
		// Every sample the browser gathered, so a fast flick is not cut short.
		const samples = event.getCoalescedEvents?.() ?? [];
		for ( const sample of samples.length ? samples : [ event ] ) {
			send( thumb.move( event.pointerId, sample.clientX, sample.clientY, live ) );
		}
	} );
	document.addEventListener( 'pointerup', ( event ) => send( thumb.up( event.pointerId, event.clientX, event.clientY, isLive() ) ) );
	document.addEventListener( 'pointercancel', ( event ) => send( thumb.cancel( event.pointerId ) ) );
	document.addEventListener( 'keydown', ( event ) => {
		if ( KEYS[ event.code ] && isLive() && ! event.repeat ) {
			event.preventDefault();
			onStep( KEYS[ event.code ] );
		}
	} );
}
