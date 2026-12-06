/**
 * The game's own sounds, all very low key: sine and triangle waves, never
 * louder than 0.05, one or two short notes per event. The rail clatter and
 * the music are off until the player turns them on in the pause dialog.
 * Everything goes through note(), so it all obeys the shared mute, and
 * nothing here tells the player anything the screen does not.
 */

import { sfx, note } from '../../design-system/sfx.js';

const soft = ( frequency, options ) => note( frequency, { wave: 'sine', volume: 0.03, ...options } );

export const sound = {
	// The lever: a low knock and the click of the blades landing.
	clunk() {
		note( 98, { duration: 0.06, volume: 0.05 } );
		soft( 62, { duration: 0.09, volume: 0.05 } );
		note( 392, { delay: 0.05, duration: 0.025, volume: 0.02 } );
	},
	// A lever already where it was asked to go: one dull knock.
	held: () => note( 147, { duration: 0.03, volume: 0.015 } ),
	// The station bell, and a tick for the doors.
	board() {
		soft( 1175, { duration: 0.22, volume: 0.025 } );
		note( 587, { delay: 0.06, duration: 0.04, volume: 0.015 } );
	},
	// The multiplier steps up: two rising notes.
	streak() {
		soft( 784, { delay: 0.12, duration: 0.08, volume: 0.025 } );
		soft( 1047, { delay: 0.2, duration: 0.12, volume: 0.025 } );
	},
	cool: () => soft( 330, { duration: 0.14, volume: 0.02 } ),
	// The whistle: two notes a third apart, held a moment.
	whistle() {
		soft( 587, { duration: 0.3, volume: 0.028 } );
		soft( 740, { duration: 0.3, volume: 0.02 } );
	},
	coal() {
		note( 220, { duration: 0.04, volume: 0.025 } );
		note( 262, { delay: 0.07, duration: 0.04, volume: 0.025 } );
	},
	// Buffers: one low thud.
	crash: () => soft( 58, { duration: 0.32, volume: 0.05 } ),
	arrive: sfx.win,
	over: sfx.lose,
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

const CLATTER_KEY = 'mg-night-train-clatter';
const MUSIC_KEY = 'mg-night-train-music';
let clatterOn = stored( CLATTER_KEY );
let musicOn = stored( MUSIC_KEY );
// Art pixels run since the last rail joint, and which beat of the tune is next.
let sinceJoint = 0;
let beat = 0;

// A rail is this long: the wheels cross a joint, and the tune takes a step, every time.
const RAIL = 22;
// A slow tune over a two note bass, in semitones from A2.
const BASS = [ 0, 0, 7, 0, 5, 5, 7, 3 ];
const TUNE = [ 12, null, 15, null, 19, 17, null, 15, 12, null, 10, null, 15, null, 14, null ];
const pitch = ( semitones ) => 110 * 2 ** ( semitones / 12 );

export const extras = {
	clatter: { isOn: () => clatterOn, setOn: ( value ) => store( CLATTER_KEY, ( clatterOn = Boolean( value ) ) ) },
	music: { isOn: () => musicOn, setOn: ( value ) => store( MUSIC_KEY, ( musicOn = Boolean( value ) ) ) },

	/**
	 * Call once per update with how far the train ran. The clatter and the
	 * tune both keep time with the rail joints, so they speed up with the train.
	 *
	 * @param {number}  travelled Art pixels this step.
	 * @param {boolean} playing   The train is running.
	 */
	tick( travelled, playing ) {
		if ( ! playing || ( ! clatterOn && ! musicOn ) ) {
			return;
		}
		sinceJoint += travelled;
		if ( sinceJoint < RAIL ) {
			return;
		}
		sinceJoint -= RAIL;
		if ( clatterOn ) {
			// Click-clack: two soft ticks, one for each axle.
			note( 180, { duration: 0.025, volume: 0.012 } );
			note( 150, { delay: 0.07, duration: 0.025, volume: 0.01 } );
		}
		if ( musicOn ) {
			if ( beat % 2 === 0 ) {
				note( pitch( BASS[ ( beat / 2 ) % BASS.length ] ), { duration: 0.18, volume: 0.014 } );
			}
			const high = TUNE[ beat % TUNE.length ];
			if ( high !== null ) {
				note( pitch( high ), { duration: 0.12, volume: 0.01 } );
			}
		}
		beat++;
	},
};
