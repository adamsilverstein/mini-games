/**
 * The game's own sounds. All of it is kept very low key: sine and triangle
 * waves, never louder than 0.05, one or two short notes per event. The motor
 * and the music are off until the player turns them on in the pause dialog.
 * Everything goes through note(), so it all obeys the shared mute, and
 * nothing here tells the player anything the screen does not.
 */

import { sfx, note } from '../../design-system/sfx.js';

const soft = ( frequency, options ) => note( frequency, { wave: 'sine', volume: 0.03, ...options } );

let lastWarn = -10;
const now = () => performance.now() / 1000;

export const sound = {
	// The arrival bell: one struck note and a faint octave over it.
	ding() {
		soft( 1175, { duration: 0.28, volume: 0.028 } );
		soft( 2350, { duration: 0.12, volume: 0.008 } );
	},
	// Someone steps in: a soft tick.
	board: () => note( 440, { duration: 0.04, volume: 0.015 } ),
	/**
	 * A tip in the jar. Each one of a combo is a note higher, no louder.
	 *
	 * @param {number} step How many notes up, from 0.
	 */
	tip( step = 0 ) {
		soft( 880 * 2 ** ( [ 0, 4, 7, 12 ][ Math.min( 3, step ) ] / 12 ), { delay: step * 0.11, duration: 0.09, volume: 0.03 } );
	},
	sweep() {
		soft( 784, { duration: 0.1 } );
		soft( 1175, { delay: 0.08, duration: 0.2 } );
	},
	// Someone is about to storm off: two low notes, at most every two seconds.
	warn() {
		if ( now() - lastWarn < 2 ) {
			return;
		}
		lastWarn = now();
		note( 196, { duration: 0.1, volume: 0.03 } );
		note( 185, { delay: 0.12, duration: 0.14, volume: 0.03 } );
	},
	// A strike: a low thud.
	strike: () => soft( 82, { duration: 0.32, volume: 0.05 } ),
	rush() {
		soft( 659, { duration: 0.08 } );
		soft( 659, { delay: 0.14, duration: 0.12 } );
	},
	// A star walks in: two quick bright notes.
	star() {
		soft( 988, { duration: 0.07, volume: 0.025 } );
		soft( 1319, { delay: 0.08, duration: 0.07, volume: 0.025 } );
	},
	// The new floor lands.
	thud: () => soft( 58, { duration: 0.3, volume: 0.05 } ),
	round: sfx.win,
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

const MOTOR_KEY = 'mg-elevator-operator-motor';
const MUSIC_KEY = 'mg-elevator-operator-music';
let motorOn = stored( MOTOR_KEY );
let musicOn = stored( MUSIC_KEY );
let untilHum = 0;
let beat = 0;
let untilBeat = 0;

// A two-bar swing: a walking bass and a few notes over it. Semitones from A2.
const BASS = [ 0, 4, 7, 9, 10, 9, 7, 4 ];
const TUNE = [ 12, null, 16, 19, null, 21, 19, null, 16, null, 12, 14, null, 16, null, null ];
// Between rounds, something slower and sweeter: elevator music.
const LIFT = [ 12, 16, 19, 23, 21, 19, 16, 14 ];
const pitch = ( semitones ) => 110 * 2 ** ( semitones / 12 );

export const extras = {
	motor: { isOn: () => motorOn, setOn: ( value ) => store( MOTOR_KEY, ( motorOn = Boolean( value ) ) ) },
	music: { isOn: () => musicOn, setOn: ( value ) => store( MUSIC_KEY, ( musicOn = Boolean( value ) ) ) },

	/**
	 * Call once per update.
	 *
	 * @param {number}  step  Seconds.
	 * @param {Object}  state
	 * @param {number}  state.speed   The car's speed in floors a second.
	 * @param {boolean} state.playing A round is on.
	 * @param {boolean} state.between The summary is up.
	 * @param {boolean} state.hurry   The last ten seconds of the round.
	 */
	tick( step, { speed = 0, playing = false, between = false, hurry = false } ) {
		if ( motorOn && playing && speed > 0.3 ) {
			// The whirr: short notes whose pitch rises with the car's speed.
			untilHum -= step;
			if ( untilHum <= 0 ) {
				untilHum = 0.07;
				note( 70 + speed * 22, { duration: 0.09, volume: 0.012 } );
			}
		}
		if ( ! musicOn || ! ( playing || between ) ) {
			return;
		}
		untilBeat -= step;
		if ( untilBeat > 0 ) {
			return;
		}
		if ( between ) {
			untilBeat = 0.42;
			soft( pitch( LIFT[ beat % LIFT.length ] ), { duration: 0.36, volume: 0.012 } );
		} else {
			// Swung eighths, quicker when the round is nearly out.
			const pace = hurry ? 0.15 : 0.19;
			untilBeat = beat % 2 ? pace * 0.7 : pace * 1.3;
			if ( beat % 2 === 0 ) {
				note( pitch( BASS[ ( beat / 2 ) % BASS.length ] ), { duration: 0.16, volume: 0.014 } );
			}
			const high = TUNE[ beat % TUNE.length ];
			if ( high !== null ) {
				note( pitch( high ), { duration: 0.1, volume: 0.01 } );
			}
		}
		beat++;
	},
};
