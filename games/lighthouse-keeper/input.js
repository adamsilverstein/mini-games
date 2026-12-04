/**
 * One thumb, anywhere on the screen: dragging sideways turns the lamp.
 *
 * The drag is relative. The lighthouse sits at the bottom of the screen,
 * right where a thumb rests, so "the beam points at the finger" would mean
 * tiny movements next to the pivot swinging the beam wildly, with the hand
 * over the harbor. Instead the far end of the beam goes the way the thumb
 * goes, from wherever the thumb happens to be, and nothing jumps on touch.
 */

import { RULES } from './rules.js';

// The share of the playfield's width a thumb crosses to swing the beam from
// one limit to the other.
const SWEEP = 0.62;
const KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

/**
 * @param {Object}   options
 * @param {Element}  options.field    The playfield, for its width.
 * @param {Function} options.isActive Whether drags should turn the lamp now.
 * @param {Function} options.onTurn   Called with radians to turn by.
 * @return {{keys: Function, clear: Function}}
 */
export function createInput( { field, isActive, onTurn } ) {
	// Pointers that are down, and where each was last seen.
	const held = new Map();
	const pressed = new Set();

	document.addEventListener( 'pointerdown', ( event ) => {
		if ( event.target.closest( 'button, dialog, label, a' ) || ! isActive() ) {
			return;
		}
		held.set( event.pointerId, event.clientX );
	} );

	document.addEventListener( 'pointermove', ( event ) => {
		if ( ! held.has( event.pointerId ) ) {
			return;
		}
		const moved = event.clientX - held.get( event.pointerId );
		held.set( event.pointerId, event.clientX );
		if ( isActive() && moved ) {
			onTurn( ( moved / ( field.clientWidth * SWEEP ) ) * RULES.beam.limit * 2 );
		}
	} );

	const lift = ( event ) => held.delete( event.pointerId );
	document.addEventListener( 'pointerup', lift );
	document.addEventListener( 'pointercancel', lift );

	document.addEventListener( 'keydown', ( event ) => {
		if ( KEYS[ event.code ] && isActive() ) {
			event.preventDefault();
			pressed.add( event.code );
		}
	} );
	document.addEventListener( 'keyup', ( event ) => pressed.delete( event.code ) );
	window.addEventListener( 'blur', () => pressed.clear() );

	return {
		/** @return {number} -1, 0 or 1: which way the arrow keys are turning the lamp. */
		keys() {
			let turn = 0;
			pressed.forEach( ( code ) => ( turn += KEYS[ code ] ) );
			return Math.sign( turn );
		},
		/** Forgets every finger and key, for a pause or a new night. */
		clear() {
			held.clear();
			pressed.clear();
		},
	};
}
