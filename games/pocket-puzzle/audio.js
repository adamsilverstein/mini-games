/**
 * Pocket Puzzle sounds. Kept very low key: soft sine and triangle waves, one
 * or two short notes per event, never louder than 0.05. All of it goes
 * through note(), so the shared mute setting silences everything.
 */

import { note } from '../../design-system/sfx.js';
import { MAX_SPEED, POWERS } from './physics.js';

let lastClick = 0;
let lastCushion = 0;

/** @param {number} power 1 to POWERS. */
export function strike( power ) {
	const part = power / POWERS;
	note( 150 + part * 60, { duration: 0.06, wave: 'sine', volume: 0.02 + part * 0.03 } );
	note( 700, { duration: 0.02, wave: 'triangle', volume: 0.012 + part * 0.012 } );
}

/** @param {number} speed Closing speed of the two balls, in table units a second. */
export function click( speed ) {
	const now = performance.now();
	if ( speed < 6 || now - lastClick < 45 ) {
		return;
	}
	lastClick = now;
	const part = Math.min( 1, speed / ( MAX_SPEED * 0.7 ) );
	note( 1250 + part * 350, { duration: 0.03, wave: 'triangle', volume: 0.008 + part * 0.037 } );
}

/** @param {number} speed Speed into the cushion. */
export function cushion( speed ) {
	const now = performance.now();
	if ( speed < 10 || now - lastCushion < 60 ) {
		return;
	}
	lastCushion = now;
	const part = Math.min( 1, speed / ( MAX_SPEED * 0.7 ) );
	note( 120, { duration: 0.07, wave: 'sine', volume: 0.008 + part * 0.027 } );
}

/** A deep plunk as a ball drops. */
export function pocket() {
	note( 175, { duration: 0.09, wave: 'sine', volume: 0.045 } );
	note( 98, { delay: 0.05, duration: 0.16, wave: 'sine', volume: 0.045 } );
}

/** A single low note when the cue ball drops. */
export function scratch() {
	note( 147, { delay: 0.12, duration: 0.2, wave: 'triangle', volume: 0.03 } );
}

/** A tiny tick for each nudge of the aim. */
export function tick() {
	note( 880, { duration: 0.02, wave: 'triangle', volume: 0.012 } );
}
