/**
 * The game's own sounds, and the optional tune.
 *
 * Sound is kept very low key: sine and triangle waves, never louder than
 * 0.045, one or two short notes per event. Every warning is drawn before it
 * is heard, so the game plays the same with the sound off. The tune is off
 * until the player turns it on, and everything here goes through note(), so
 * it all obeys the shared mute.
 */

import { sfx, note } from '../../design-system/sfx.js';

const soft = ( frequency, options ) => note( frequency, { wave: 'sine', volume: 0.03, ...options } );

export const sound = {
	// A bubble: two quick rising notes, a little higher for a bite worth more.
	eat( worth = 1 ) {
		const lift = 1 + ( Math.min( worth, 3 ) - 1 ) * 0.12;
		soft( 700 * lift, { duration: 0.04, volume: 0.022 } );
		soft( 1050 * lift, { delay: 0.04, duration: 0.05, volume: 0.022 } );
	},
	tuck: () => note( 196, { duration: 0.04, volume: 0.014 } ),
	// The meter is full: the shell is too tight.
	outgrown() {
		soft( 523, { duration: 0.09, volume: 0.035 } );
		soft( 466, { delay: 0.1, duration: 0.14, volume: 0.035 } );
	},
	strain: () => note( 233, { duration: 0.06, volume: 0.02 } ),
	// A low swell as the foam line appears, and a lower one as the water moves.
	waveWarn: () => soft( 147, { duration: 0.3, volume: 0.03 } ),
	surge: () => note( 110, { duration: 0.35, volume: 0.03 } ),
	tumble: () => note( 262, { duration: 0.08, volume: 0.022 } ),
	// The gull's cry: two falling notes.
	gull() {
		soft( 1175, { duration: 0.12, volume: 0.045 } );
		soft( 880, { delay: 0.13, duration: 0.18, volume: 0.045 } );
	},
	// The shadow has passed over a hidden crab: a little pop.
	relief() {
		soft( 660, { duration: 0.05, volume: 0.03 } );
		soft( 880, { delay: 0.06, duration: 0.07, volume: 0.03 } );
	},
	// A comic swoop up.
	yoink() {
		note( 392, { duration: 0.08, volume: 0.04 } );
		note( 784, { delay: 0.09, duration: 0.16, volume: 0.04 } );
	},
	dropped: () => soft( 330, { duration: 0.08, volume: 0.03 } ),
	swap() {
		soft( 659, { duration: 0.12, volume: 0.04 } );
		soft( 988, { delay: 0.1, duration: 0.2, volume: 0.04 } );
	},
	held: () => note( 185, { duration: 0.1, volume: 0.025 } ),
	stolen() {
		note( 330, { duration: 0.1, volume: 0.03 } );
		note( 262, { delay: 0.11, duration: 0.16, volume: 0.03 } );
	},
	rival: () => note( 440, { duration: 0.06, volume: 0.02 } ),
	win: sfx.win,
	lose: sfx.lose,
};

const MUSIC_KEY = 'mg-tide-pool-music';
const hertz = ( midi ) => 440 * 2 ** ( ( midi - 69 ) / 12 );

// A bouncing seaside tune: four bars of eight steps. 0 is a rest.
const MELODY = [
	72, 0, 76, 79, 0, 76, 72, 0,
	74, 0, 77, 81, 0, 77, 74, 0,
	76, 0, 79, 84, 0, 79, 76, 0,
	74, 77, 76, 0, 72, 0, 67, 0,
];
const BASS = [ 48, 55, 50, 57, 52, 55, 43, 48 ];
const STEP = 0.22;

let musicOn = false;
try {
	musicOn = localStorage.getItem( MUSIC_KEY ) === '1';
} catch {}
let position = 0;
let until = 0;

export const music = {
	/** @return {boolean} Whether the player has the tune on. */
	isOn: () => musicOn,

	/** @param {boolean} value */
	setOn( value ) {
		musicOn = Boolean( value );
		try {
			localStorage.setItem( MUSIC_KEY, musicOn ? '1' : '0' );
		} catch {}
	},

	/** Starts the tune from the top, for a new run. */
	rewind() {
		position = 0;
		until = 0;
	},

	/**
	 * Call once per update while the run is going.
	 *
	 * @param {number} step Seconds.
	 */
	tick( step ) {
		if ( ! musicOn ) {
			return;
		}
		until -= step;
		if ( until > 0 ) {
			return;
		}
		until += STEP;
		const index = position % MELODY.length;
		if ( MELODY[ index ] ) {
			soft( hertz( MELODY[ index ] ), { duration: 0.2, volume: 0.02 } );
		}
		if ( index % 4 === 0 ) {
			note( hertz( BASS[ index >> 2 ] ), { duration: 0.3, volume: 0.018 } );
		}
		position++;
	},
};
