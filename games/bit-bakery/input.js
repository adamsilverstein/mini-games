/**
 * One thumb. A tap on a pastry on the shelf puts it in the box, a tap on
 * the box takes the last one back, and a tap on the bell hands a full box
 * over at once. A tap anywhere else does nothing.
 *
 * readTap() is the pure part: a point in, a command out, so Node can test
 * it. bindInput() feeds it from the page. A keyboard gives the same
 * commands: 1 to 8 for the cells of the shelf, Backspace for the box, B
 * for the bell, and Enter for the bell once the box is full.
 */

import { pick, undo, bell } from './sim.js';

// Set by the check to read every tap one cell to the right.
export const SLIP = { cells: 0 };

const inside = ( point, rect ) => point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height;

/**
 * Everything that can be tapped, and where.
 *
 * @param {Object} layout From createLayout().
 * @param {number} count  How many bakes are on the shelf.
 * @return {Array<Object>} { type, cell, rect } for each: the cells of the shelf, the box and the bell.
 */
export function targets( layout, count ) {
	return [
		...layout.cells( count ).map( ( rect, cell ) => ( { type: 'pick', cell, rect } ) ),
		{ type: 'undo', rect: layout.box },
		{ type: 'bell', rect: layout.bell },
	];
}

/**
 * @param {{x: number, y: number}} point  In art pixels.
 * @param {Object}                 layout
 * @param {number}                 count  How many bakes are on the shelf.
 * @return {Object} { type: 'pick', cell }, { type: 'undo' }, { type: 'bell' } or { type: 'none' }.
 */
export function readTap( point, layout, count ) {
	const hit = targets( layout, count ).find( ( each ) => inside( point, each.rect ) );
	if ( ! hit ) {
		return { type: 'none' };
	}
	return hit.type === 'pick' ? { type: 'pick', cell: ( hit.cell + SLIP.cells ) % count } : { type: hit.type };
}

const KEYS = { Backspace: 'undo', Delete: 'undo', KeyZ: 'undo', KeyU: 'undo', KeyB: 'bell' };

// Set by the check to let Enter ring the bell on a box that is not full.
export const ENTER = { always: false };

/**
 * @param {string}  code  A key, as KeyboardEvent.code.
 * @param {number}  count How many bakes are on the shelf.
 * @param {boolean} full  Whether the box is full and waiting to go.
 * @return {Object} A command, as readTap() gives.
 */
export function readKey( code, count, full = false ) {
	if ( code === 'Enter' || code === 'NumpadEnter' ) {
		// Enter is the bell only when there is a full box to ring for: otherwise it is left to whatever has the focus.
		return { type: full || ENTER.always ? 'bell' : 'none' };
	}
	const digit = /^(?:Digit|Numpad)([1-9])$/.exec( code );
	if ( digit ) {
		return Number( digit[ 1 ] ) <= count ? { type: 'pick', cell: Number( digit[ 1 ] ) - 1 } : { type: 'none' };
	}
	return { type: KEYS[ code ] || 'none' };
}

/**
 * Does what a tap or a key asks of the run.
 *
 * @param {Object} run
 * @param {Object} command From readTap() or readKey().
 * @return {string} What the simulation made of it.
 */
export function applyTap( run, command ) {
	switch ( command.type ) {
		case 'pick':
			return pick( run, command.cell );
		case 'undo':
			return undo( run );
		case 'bell':
			return bell( run );
	}
	return 'ignored';
}

/**
 * Feeds taps and keys from the page.
 *
 * @param {Object}   options
 * @param {Object}   options.stage     From createStage().
 * @param {Function} options.isLive    Whether a shift is on.
 * @param {Function} options.onCommand Called with a command and how it came: 'touch', 'mouse', 'pen' or 'key'.
 * @param {Function} options.count     How many bakes are on the shelf.
 * @param {Function} options.layout    The layout now.
 * @param {Function} options.full      Whether Enter is the bell just now: the box is full and the focus is not on the box, or the focus is on nothing.
 */
export function bindInput( { stage, isLive, onCommand, count, layout, full } ) {
	document.addEventListener( 'pointerdown', ( event ) => {
		// Only a finger, a pen or the main mouse button is a tap.
		if ( ! isLive() || event.button > 0 || event.target?.closest?.( 'button:not(.bb-key), dialog, label, a, input' ) ) {
			return;
		}
		event.preventDefault();
		onCommand( readTap( stage.point( event ), layout(), count() ), event.pointerType || 'mouse' );
	} );
	// The secondary button's menu would cover the shelf.
	document.addEventListener( 'contextmenu', ( event ) => isLive() && event.preventDefault() );
	document.addEventListener( 'keydown', ( event ) => {
		if ( ! isLive() || event.ctrlKey || event.metaKey || event.altKey || event.target?.closest?.( 'dialog' ) ) {
			return;
		}
		if ( event.repeat ) {
			// A key held down is one press: it must not go on pressing the button that has the focus.
			if ( event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space' ) {
				event.preventDefault();
			}
			return;
		}
		const command = readKey( event.code, count(), full() );
		if ( command.type !== 'none' ) {
			event.preventDefault();
			onCommand( command, 'key' );
		}
	} );
}
