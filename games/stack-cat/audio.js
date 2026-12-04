/**
 * Stack Cat's own sounds, the optional purring and the optional lullaby.
 *
 * Sound is kept very low key: sine and triangle waves, never louder than
 * 0.05, one or two short notes per event. The purring and the lullaby are off
 * until the player turns them on in the pause dialog. Everything goes through
 * note(), so it all obeys the shared mute.
 */

import { sfx, note } from '../../design-system/sfx.js';

const soft = ( frequency, options ) => note( frequency, { wave: 'sine', volume: 0.03, ...options } );

export const sound = {
	drop: () => note( 620, { duration: 0.03, volume: 0.015 } ),
	// A soft "mrrp": two quick notes, the second higher. A heavy cat is lower.
	land( mass ) {
		const pitch = 560 / Math.sqrt( Math.max( 0.4, mass ) );
		soft( pitch, { duration: 0.045, volume: 0.03 } );
		soft( pitch * 1.26, { delay: 0.04, duration: 0.07, volume: 0.03 } );
	},
	// A bright little chime; it climbs with the streak.
	perfect( streak ) {
		const step = Math.min( streak, 6 ) - 1;
		soft( 880 * 2 ** ( ( step * 2 ) / 12 ), { delay: 0.09, duration: 0.09, volume: 0.03 } );
		soft( 1320 * 2 ** ( ( step * 2 ) / 12 ), { delay: 0.16, duration: 0.14, volume: 0.025 } );
	},
	// A startled "mrow!": up, then down.
	fall() {
		note( 520, { duration: 0.06, volume: 0.035 } );
		note( 700, { delay: 0.05, duration: 0.07, volume: 0.035 } );
		note( 440, { delay: 0.12, duration: 0.14, volume: 0.03 } );
	},
	heal: sfx.win,
	warn: () => soft( 392, { duration: 0.08, volume: 0.025 } ),
	// The tower at the brink: two low notes, held breath.
	brink() {
		soft( 294, { duration: 0.12, volume: 0.035 } );
		soft( 277, { delay: 0.16, duration: 0.2, volume: 0.035 } );
	},
	// A breath out: a soft fall of two notes.
	phew() {
		soft( 660, { duration: 0.1, volume: 0.03 } );
		soft( 523, { delay: 0.09, duration: 0.18, volume: 0.03 } );
	},
	scramble: () => note( 740, { duration: 0.04, volume: 0.02 } ),
	saved: sfx.win,
	gust: () => soft( 180, { duration: 0.3, volume: 0.03 } ),
	squeak: () => note( 1560, { duration: 0.04, volume: 0.02 } ),
	bark() {
		note( 150, { duration: 0.09, volume: 0.045 } );
		note( 130, { delay: 0.14, duration: 0.11, volume: 0.045 } );
	},
	collapse: sfx.lose,
	best: sfx.win,
};

const stored = ( key ) => {
	try {
		return localStorage.getItem( key ) === '1';
	} catch {
		return false;
	}
};
const store = ( key, value ) => {
	try {
		localStorage.setItem( key, value ? '1' : '0' );
	} catch {}
};

const PURR_KEY = 'mg-stack-cat-purr';
const MUSIC_KEY = 'mg-stack-cat-music';
let purrOn = stored( PURR_KEY );
let musicOn = stored( MUSIC_KEY );
let untilPurr = 0;
let untilNote = 0;
let position = 0;

const hertz = ( midi ) => 440 * 2 ** ( ( midi - 69 ) / 12 );
// A lullaby in three, eight bars long. 0 is a rest.
const TUNE = [ 67, 0, 64, 67, 0, 64, 67, 72, 71, 69, 0, 0, 65, 0, 62, 65, 0, 62, 65, 71, 69, 67, 0, 0 ];
const BASS = [ 48, 48, 53, 53, 50, 50, 43, 48 ];
const BEAT = 0.42;

export const purr = {
	isOn: () => purrOn,
	setOn( value ) {
		purrOn = Boolean( value );
		store( PURR_KEY, purrOn );
	},
	/**
	 * Call once per update while the tower stands. More sleeping cats, more purrs layered.
	 *
	 * @param {number} step     Seconds.
	 * @param {number} sleepers How many cats are asleep.
	 */
	tick( step, sleepers ) {
		if ( ! purrOn || ! sleepers ) {
			return;
		}
		untilPurr -= step;
		if ( untilPurr > 0 ) {
			return;
		}
		untilPurr = 2.6;
		const layers = Math.min( 3, 1 + Math.floor( sleepers / 8 ) );
		for ( let layer = 0; layer < layers; layer++ ) {
			// A breath in and a breath out, each a low rumble.
			note( 58 + layer * 7, { delay: layer * 0.35, duration: 0.7, volume: 0.03 } );
			note( 52 + layer * 7, { delay: layer * 0.35 + 0.9, duration: 0.9, volume: 0.025 } );
		}
	},
};

export const music = {
	isOn: () => musicOn,
	setOn( value ) {
		musicOn = Boolean( value );
		store( MUSIC_KEY, musicOn );
	},
	rewind() {
		position = 0;
		untilNote = 0;
	},
	/** Call once per update while the tower stands. */
	tick( step ) {
		if ( ! musicOn ) {
			return;
		}
		untilNote -= step;
		if ( untilNote > 0 ) {
			return;
		}
		untilNote += BEAT;
		const index = position % TUNE.length;
		if ( TUNE[ index ] ) {
			soft( hertz( TUNE[ index ] ), { duration: 0.4, volume: 0.02 } );
		}
		if ( index % 3 === 0 ) {
			note( hertz( BASS[ index / 3 ] ), { duration: 0.6, volume: 0.016 } );
		}
		position++;
	},
};
