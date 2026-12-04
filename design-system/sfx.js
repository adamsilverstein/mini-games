/**
 * Shared interface sounds, synthesised so there are no audio files to load.
 * Games add their own effects but use these for the shell, so a button
 * sounds the same everywhere.
 *
 * Sound is kept low key: soft waves, low volume, one or two short notes per
 * event. Nothing loops.
 */

const KEY = 'mg-muted';
let context;
let muted = false;

try {
	muted = localStorage.getItem( KEY ) === '1';
} catch {}

/** @return {boolean} Whether sound is off. */
export function isMuted() {
	return muted;
}

/** @param {boolean} value True to silence everything. */
export function setMuted( value ) {
	muted = Boolean( value );
	try {
		localStorage.setItem( KEY, muted ? '1' : '0' );
	} catch {}
}

/**
 * Plays one note. Call from a tap or key handler the first time, since
 * browsers only start audio after a gesture.
 *
 * @param {number} frequency In hertz.
 * @param {Object} options
 * @param {number} options.delay    Seconds from now.
 * @param {number} options.duration Seconds.
 * @param {string} options.wave     "sine" or "triangle". Square is too harsh for the shell.
 * @param {number} options.volume   0 to 1. Stay at or under 0.05.
 */
export function note( frequency, { delay = 0, duration = 0.07, wave = 'triangle', volume = 0.03 } = {} ) {
	if ( muted ) {
		return;
	}
	const AudioContextClass = window.AudioContext || window.webkitAudioContext;
	if ( ! AudioContextClass ) {
		return;
	}
	context ??= new AudioContextClass();
	if ( context.state === 'suspended' ) {
		context.resume();
	}
	const start = context.currentTime + delay;
	const oscillator = context.createOscillator();
	const gain = context.createGain();
	oscillator.type = wave;
	oscillator.frequency.value = frequency;
	// A short fade in and out, so notes never click.
	gain.gain.setValueAtTime( 0, start );
	gain.gain.linearRampToValueAtTime( volume, start + 0.008 );
	gain.gain.linearRampToValueAtTime( 0, start + duration );
	oscillator.connect( gain ).connect( context.destination );
	oscillator.start( start );
	oscillator.stop( start + duration );
}

const sequence = ( frequencies, gap, options ) =>
	frequencies.forEach( ( frequency, index ) => note( frequency, { ...options, delay: index * gap } ) );

export const sfx = {
	tap: () => note( 520, { duration: 0.035, volume: 0.02 } ),
	confirm: () => sequence( [ 523, 784 ], 0.06 ),
	back: () => sequence( [ 392, 294 ], 0.06 ),
	score: () => note( 880, { duration: 0.06 } ),
	win: () => sequence( [ 523, 659, 784 ], 0.09, { duration: 0.14, wave: 'sine', volume: 0.04 } ),
	lose: () => sequence( [ 330, 247 ], 0.14, { duration: 0.2, wave: 'sine', volume: 0.04 } ),
};
