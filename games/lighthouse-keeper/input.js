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

// A press that moves less than this, in CSS pixels, is a tap.
const TAP = 8;

/**
 * @param {Object}   options
 * @param {Element}  options.field    The playfield, for its width.
 * @param {Function} options.isActive Whether drags should turn the lamp now.
 * @param {Function} options.onTurn   Called with radians to turn by.
 * @param {Function} options.onTap    Called when a press ends without having moved.
 * @return {{keys: Function, clear: Function}}
 */
export function createInput( { field, isActive, onTurn, onTap } ) {
	// Pointers that are down: where each was last seen, and how far it has gone.
	const held = new Map();
	const pressed = new Set();

	// A pointer is followed from the moment it goes down, whatever the game
	// is doing, so a thumb that lands during a pause in play still turns
	// the lamp once play goes on. Movement made meanwhile is dropped.
	document.addEventListener( 'pointerdown', ( event ) => {
		if ( event.target.closest( 'button, dialog, label, a' ) ) {
			return;
		}
		held.set( event.pointerId, { x: event.clientX, moved: 0 } );
	} );

	document.addEventListener( 'pointermove', ( event ) => {
		const pointer = held.get( event.pointerId );
		if ( ! pointer ) {
			return;
		}
		const moved = event.clientX - pointer.x;
		pointer.x = event.clientX;
		pointer.moved += Math.abs( moved );
		if ( isActive() && moved ) {
			onTurn( ( moved / ( field.clientWidth * SWEEP ) ) * RULES.beam.limit * 2 );
		}
	} );

	document.addEventListener( 'pointerup', ( event ) => {
		const pointer = held.get( event.pointerId );
		held.delete( event.pointerId );
		if ( pointer && pointer.moved < TAP && isActive() ) {
			onTap?.();
		}
	} );
	document.addEventListener( 'pointercancel', ( event ) => held.delete( event.pointerId ) );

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
		/** Lets go of the keys, for a pause or a new night. Fingers are still followed. */
		clear() {
			pressed.clear();
		},
	};
}
