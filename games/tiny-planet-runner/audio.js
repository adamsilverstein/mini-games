/**
 * The game's own sounds, and the optional music box.
 *
 * Sound is kept very low key: sine and triangle waves, never louder than
 * 0.04, one or two short notes per event. The music is off until the player
 * turns it on, and everything here goes through note(), so it all obeys the
 * shared mute.
 */

import { sfx, note } from '../../design-system/sfx.js';
import { RULES, speedFor } from './rules.js';

const soft = ( frequency, options ) => note( frequency, { wave: 'sine', volume: 0.03, ...options } );

export const sound = {
	// A small "boing": two notes, the second higher.
	jump() {
		soft( 330, { duration: 0.05, volume: 0.025 } );
		soft( 494, { delay: 0.045, duration: 0.08, volume: 0.025 } );
	},
	duck: () => note( 196, { duration: 0.06, volume: 0.02 } ),
	graze: () => soft( 1319, { duration: 0.05, volume: 0.02 } ),
	// A warm chime for each lap.
	lap() {
		soft( 659, { duration: 0.16, volume: 0.04 } );
		soft( 988, { delay: 0.1, duration: 0.24, volume: 0.04 } );
	},
	landmark: sfx.win,
	hit: sfx.lose,
	best: sfx.win,
};

const MUSIC_KEY = 'mg-tiny-planet-runner-music';
const hertz = ( midi ) => 440 * 2 ** ( ( midi - 69 ) / 12 );

// Four bars of eight steps. 0 is a rest.
const MELODY = [
	76, 0, 79, 0, 81, 79, 76, 0,
	74, 0, 76, 79, 74, 0, 72, 0,
	76, 0, 79, 0, 84, 81, 79, 0,
	81, 0, 79, 76, 74, 0, 72, 0,
];
// One row per bar: the two bass notes, then the broken chord above them.
const BARS = [
	{ bass: [ 48, 55 ], chord: [ 60, 64, 67, 64 ] },
	{ bass: [ 43, 50 ], chord: [ 59, 62, 67, 62 ] },
	{ bass: [ 45, 52 ], chord: [ 57, 60, 64, 60 ] },
	{ bass: [ 41, 48 ], chord: [ 57, 60, 65, 60 ] },
];
// The lap each layer joins on.
const LAYERS = { bass: 2, chord: 4, shimmer: 7 };
const STEP = 0.3;

let musicOn = false;
try {
	musicOn = localStorage.getItem( MUSIC_KEY ) === '1';
} catch {}
let position = 0;
let until = 0;

function playStep( lap ) {
	const index = position % MELODY.length;
	const bar = BARS[ index >> 3 ];
	const beat = index & 7;
	if ( MELODY[ index ] ) {
		soft( hertz( MELODY[ index ] ), { duration: 0.32, volume: 0.022 } );
		if ( lap >= LAYERS.shimmer && beat % 4 === 0 ) {
			soft( hertz( MELODY[ index ] + 12 ), { duration: 0.2, volume: 0.008 } );
		}
	}
	if ( lap >= LAYERS.bass && beat % 4 === 0 ) {
		note( hertz( bar.bass[ beat >> 2 ] ), { duration: 0.4, volume: 0.02 } );
	}
	if ( lap >= LAYERS.chord && beat % 2 === 1 ) {
		soft( hertz( bar.chord[ beat >> 1 ] ), { duration: 0.2, volume: 0.012 } );
	}
	position++;
}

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

	/** Starts the tune from the top, for a new run. */
	rewind() {
		position = 0;
		until = 0;
	},

	/**
	 * Call once per update while the run is going. The tune keeps the run's
	 * pace, so it quickens with the later laps, and gains a layer as laps pass.
	 *
	 * @param {number} step Seconds.
	 * @param {number} lap  The lap being run.
	 */
	tick( step, lap ) {
		if ( ! musicOn ) {
			return;
		}
		until -= step;
		if ( until <= 0 ) {
			until += ( STEP * RULES.baseSpeed ) / speedFor( lap );
			playStep( lap );
		}
	},
};
