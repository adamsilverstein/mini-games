/**
 * The game's own sounds, and the optional music.
 *
 * Sound is kept very low key: sine and triangle waves, never louder than
 * 0.045, one or two short notes per event. Nothing here carries news the
 * screen does not also show. The music is off until the player turns it on,
 * and everything goes through note(), so it all obeys the shared mute.
 */

import { note } from '../../design-system/sfx.js';

const hertz = ( midi ) => 440 * 2 ** ( ( midi - 69 ) / 12 );
const soft = ( midi, options ) => note( hertz( midi ), { wave: 'sine', volume: 0.03, ...options } );

// Each bloom adds the next note of this chord: a major ninth, climbing, so a
// finished level has spelled the whole chord and the last note sits on top.
const CHORD = [ 60, 64, 67, 71, 74, 76, 79 ];

export const sound = {
	launch: () => note( hertz( 55 ), { duration: 0.05, volume: 0.02 } ),
	/** One soft note per bloom. @param {number} order Which bloom of the level this is, from 1. */
	bloom( order ) {
		soft( CHORD[ ( order - 1 ) % CHORD.length ], { duration: 0.5, volume: 0.04 } );
	},
	// The level is whole: the root comes back under the chord, an octave up.
	resolve: () => soft( 72, { delay: 0.28, duration: 0.7, volume: 0.035 } ),
	trick: () => soft( 88, { delay: 0.12, duration: 0.12, volume: 0.025 } ),
	bounce: () => note( hertz( 84 ), { duration: 0.04, volume: 0.02 } ),
	// A miss is a sigh: two soft falling notes, quieter than anything else.
	sigh() {
		soft( 62, { duration: 0.16, volume: 0.018 } );
		soft( 57, { delay: 0.14, duration: 0.26, volume: 0.018 } );
	},
	gulp: () => note( hertz( 43 ), { duration: 0.18, volume: 0.03 } ),
	hop: () => note( hertz( 67 ), { duration: 0.04, volume: 0.015 } ),
};

const MUSIC_KEY = 'mg-comet-gardener-music';

// Slow and floaty: one note every 0.9 seconds, drifting over the bloom chord. 0 is a rest.
const DRIFT = [ 48, 0, 55, 0, 64, 0, 59, 62, 0, 55, 0, 67, 0, 60, 0, 0 ];
const STEP = 0.9;

let musicOn = false;
try {
	musicOn = localStorage.getItem( MUSIC_KEY ) === '1';
} catch {}
let position = 0;
let until = 0;

export const music = {
	/** @return {boolean} Whether the player has the music on. */
	isOn: () => musicOn,

	/** @param {boolean} value */
	setOn( value ) {
		musicOn = Boolean( value );
		try {
			localStorage.setItem( MUSIC_KEY, musicOn ? '1' : '0' );
		} catch {}
	},

	/**
	 * Call once per update while a level is being played.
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
		const midi = DRIFT[ position % DRIFT.length ];
		if ( midi ) {
			soft( midi, { duration: 1.4, volume: 0.014 } );
		}
		position++;
	},
};
