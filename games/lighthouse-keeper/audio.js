/**
 * The game's own sounds, and the optional storm.
 *
 * Sound is kept very low key: sine and triangle waves, never louder than
 * 0.05, one or two short notes per event. The storm is off until the player
 * turns it on. Everything goes through note(), so it all obeys the shared
 * mute, and nothing here tells the player anything the screen does not.
 */

import { sfx, note } from '../../design-system/sfx.js';

const soft = ( frequency, options ) => note( frequency, { wave: 'sine', volume: 0.03, ...options } );

let lastCreak = -10;

export const sound = {
	/**
	 * The harbor bell: one struck note and a faint octave over it. Ships
	 * that come home close together ring it a note higher each time, no
	 * louder.
	 *
	 * @param {number} step How many notes up, from 0.
	 */
	bell( step = 0 ) {
		const pitch = 784 * 2 ** ( [ 0, 2, 4, 7, 9 ][ Math.min( 4, step ) ] / 12 );
		soft( pitch, { duration: 0.5, volume: 0.035 } );
		soft( pitch * 2, { duration: 0.22, volume: 0.01 } );
	},
	// A low creak for a ship in trouble. At most one every two seconds.
	creak() {
		const now = performance.now() / 1000;
		if ( now - lastCreak < 2 ) {
			return;
		}
		lastCreak = now;
		note( 98, { duration: 0.3, volume: 0.03 } );
		note( 92, { delay: 0.2, duration: 0.35, volume: 0.025 } );
	},
	// A soft thud.
	wreck: () => soft( 65, { duration: 0.3, volume: 0.05 } ),
	// Thunder, some way off: one low note, a moment after the flash.
	thunder: () => soft( 55, { delay: 0.5, duration: 0.9, volume: 0.035 } ),
	// A ship turned clear: one soft note.
	safe: () => soft( 880, { duration: 0.09, volume: 0.02 } ),
	// Saved at the last moment: two rising notes.
	close() {
		soft( 659, { duration: 0.12, volume: 0.03 } );
		soft( 988, { delay: 0.09, duration: 0.22, volume: 0.03 } );
	},
	foghorn: () => soft( 98, { duration: 1.1, volume: 0.03 } ),
	dawn: sfx.win,
	over: sfx.lose,
	best: sfx.win,
};

const AMBIENCE_KEY = 'mg-lighthouse-keeper-ambience';
let ambienceOn = false;
try {
	ambienceOn = localStorage.getItem( AMBIENCE_KEY ) === '1';
} catch {}
let untilWind = 0;
let untilRain = 0;

/** Wind and rain, very quiet, built from the same short notes as everything else. */
export const ambience = {
	/** @return {boolean} Whether the player has the storm on. */
	isOn: () => ambienceOn,

	/** @param {boolean} value */
	setOn( value ) {
		ambienceOn = Boolean( value );
		try {
			localStorage.setItem( AMBIENCE_KEY, ambienceOn ? '1' : '0' );
		} catch {}
	},

	/**
	 * Call once per update while a night is being played.
	 *
	 * @param {number} step Seconds.
	 */
	tick( step ) {
		if ( ! ambienceOn ) {
			return;
		}
		untilWind -= step;
		untilRain -= step;
		if ( untilWind <= 0 ) {
			// A gust: a long low note that swells and dies.
			untilWind = 2.2 + Math.random() * 2;
			soft( 110 + Math.random() * 45, { duration: 2.4, volume: 0.01 } );
		}
		if ( untilRain <= 0 ) {
			untilRain = 0.07 + Math.random() * 0.12;
			note( 2400 + Math.random() * 2600, { duration: 0.014, volume: 0.004 } );
		}
	},
};
