/**
 * The game's own sounds, all very low key: sine and triangle waves, never
 * louder than 0.05 with every note of a sound counted, a few short notes
 * per event. The rail clatter and
 * the music are off until the player turns them on in the pause dialog.
 * Everything goes through note(), so it all obeys the shared mute, and
 * through one mixer, so that sounds landing together are turned down to
 * the same limit. Nothing here tells the player anything the screen does not.
 */

import { note } from '../../design-system/sfx.js';

/*
 * Each sound is a list of notes: a frequency, then what note() takes. No
 * sound's notes may add up to more than 0.05 at any instant, which the
 * fairness check works out from this table. A phone's speaker gives nothing
 * much under about 200 Hz, so the low thumps each carry a quiet note higher
 * up that says the same thing.
 */
export const SOUNDS = {
	// The lever: a low knock, a click in the middle where a phone can be heard, and the blades landing.
	clunk: [
		[ 165, { duration: 0.07, volume: 0.018 } ],
		[ 82, { wave: 'sine', duration: 0.09, volume: 0.014 } ],
		[ 660, { duration: 0.03, volume: 0.016 } ],
		[ 494, { delay: 0.06, duration: 0.03, volume: 0.02 } ],
	],
	// A lever already where it was asked to go: one dull knock.
	held: [
		[ 147, { duration: 0.03, volume: 0.015 } ],
		[ 588, { duration: 0.02, volume: 0.01 } ],
	],
	// The station bell, and a tick for the doors.
	board: [
		[ 1175, { wave: 'sine', duration: 0.22, volume: 0.025 } ],
		[ 587, { delay: 0.06, duration: 0.04, volume: 0.015 } ],
	],
	// The multiplier steps up: two rising notes.
	streak: [
		[ 784, { wave: 'sine', delay: 0.12, duration: 0.08, volume: 0.025 } ],
		[ 1047, { wave: 'sine', delay: 0.2, duration: 0.12, volume: 0.025 } ],
	],
	cool: [ [ 330, { wave: 'sine', duration: 0.14, volume: 0.02 } ] ],
	// The whistle: two notes a third apart, held a moment, and quiet enough that a lever thrown under it is still heard.
	whistle: [
		[ 587, { wave: 'sine', duration: 0.3, volume: 0.018 } ],
		[ 740, { wave: 'sine', duration: 0.3, volume: 0.014 } ],
	],
	coal: [
		[ 220, { duration: 0.04, volume: 0.025 } ],
		[ 262, { delay: 0.07, duration: 0.04, volume: 0.025 } ],
	],
	// Buffers: one low thud, with its octaves so that it is heard on a phone.
	crash: [
		[ 58, { wave: 'sine', duration: 0.32, volume: 0.018 } ],
		[ 116, { duration: 0.3, volume: 0.016 } ],
		[ 233, { duration: 0.2, volume: 0.014 } ],
	],
	// The terminus: three notes up, each begun as the last dies.
	arrive: [
		[ 523, { wave: 'sine', duration: 0.12, volume: 0.03 } ],
		[ 659, { wave: 'sine', delay: 0.11, duration: 0.12, volume: 0.03 } ],
		[ 784, { wave: 'sine', delay: 0.22, duration: 0.2, volume: 0.03 } ],
	],
	// The end of the line: two notes down, the second begun as the first dies.
	over: [
		[ 330, { wave: 'sine', duration: 0.16, volume: 0.035 } ],
		[ 247, { wave: 'sine', delay: 0.15, duration: 0.2, volume: 0.035 } ],
	],
	// A new best: two notes up, apart.
	best: [
		[ 523, { duration: 0.07, volume: 0.03 } ],
		[ 784, { delay: 0.08, duration: 0.09, volume: 0.03 } ],
	],
	// A rail joint: two soft ticks, one for each axle.
	clatter: [
		[ 180, { duration: 0.025, volume: 0.012 } ],
		[ 150, { delay: 0.07, duration: 0.025, volume: 0.01 } ],
	],
};

// How loud everything sounding at once may be, and how the game keeps to it.
export const MIX = {
	limit: 0.05,
	headroom: 0.94,
	// A sound that would have to be turned down below this share of itself is left out instead.
	least: 0.25,
	// Set false by the check, to hear what happens without it.
	duck: true,
};

/** How loud one note is at a moment: up to its volume in 8 ms, then down in a straight line, as note() plays it. */
function level( [ , { delay = 0, duration = 0.07, volume = 0.03 } ], time ) {
	const into = time - delay;
	if ( into <= 0 || into >= duration ) {
		return 0;
	}
	return into < 0.008 ? ( volume * into ) / 0.008 : ( volume * ( duration - into ) ) / ( duration - 0.008 );
}

/**
 * The loudest a list of notes adds up to.
 *
 * @param {Array} notes Notes as in SOUNDS, their delays counted from one moment.
 * @return {number}
 */
export function peak( notes ) {
	const end = Math.max( 0, ...notes.map( ( [ , { delay = 0, duration = 0.07 } ] ) => delay + duration ) );
	let most = 0;
	const start = Math.min( 0, ...notes.map( ( [ , { delay = 0 } ] ) => delay ) );
	for ( let time = start; time < end; time += 0.00025 ) {
		most = Math.max( most, notes.reduce( ( sum, each ) => sum + level( each, time ), 0 ) );
	}
	return most;
}

/**
 * Keeps the sum of everything sounding under the limit. A new sound is
 * turned down by just enough to fit over what is already sounding, and left
 * out if that would leave too little of it to be worth hearing.
 *
 * @return {{add: Function, notes: Array}} add( notes, now ) returns the notes to play, their volumes turned down.
 */
export function createMixer() {
	// Every note still sounding, its delay counted from the mixer's own zero.
	let sounding = [];
	return {
		get notes() {
			return sounding;
		},
		add( notes, now ) {
			sounding = sounding.filter( ( [ , { delay = 0, duration = 0.07 } ] ) => delay + duration > now );
			const fresh = notes.map( ( [ frequency, options ] ) => [ frequency, { ...options, delay: now + ( options.delay || 0 ) } ] );
			let share = 1;
			if ( MIX.duck ) {
				const end = Math.max( ...fresh.map( ( [ , { delay, duration = 0.07 } ] ) => delay + duration ) );
				for ( let time = now; time < end; time += 0.0005 ) {
					const own = fresh.reduce( ( sum, each ) => sum + level( each, time ), 0 );
					if ( own > 0 ) {
						// A little under the limit, for what falls between the moments looked at.
						const room = MIX.limit * MIX.headroom - sounding.reduce( ( sum, each ) => sum + level( each, time ), 0 );
						share = Math.min( share, Math.max( 0, room ) / own );
					}
				}
			}
			if ( share < MIX.least ) {
				return [];
			}
			const fitted = fresh.map( ( [ frequency, options ] ) => [ frequency, { ...options, volume: ( options.volume ?? 0.03 ) * share } ] );
			sounding.push( ...fitted );
			// Back to delays counted from now, for note().
			return fitted.map( ( [ frequency, options ] ) => [ frequency, { ...options, delay: options.delay - now } ] );
		},
	};
}

const mixer = createMixer();
const send = ( notes ) => mixer.add( notes, performance.now() / 1000 ).forEach( ( [ frequency, options ] ) => note( frequency, options ) );
const play = ( name ) => send( SOUNDS[ name ] );

export const sound = Object.fromEntries( Object.keys( SOUNDS ).map( ( name ) => [ name, () => play( name ) ] ) );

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
			play( 'clatter' );
		}
		if ( musicOn ) {
			const bars = [];
			if ( beat % 2 === 0 ) {
				bars.push( [ pitch( BASS[ ( beat / 2 ) % BASS.length ] ), { duration: 0.18, volume: 0.014 } ] );
			}
			const high = TUNE[ beat % TUNE.length ];
			if ( high !== null ) {
				bars.push( [ pitch( high ), { duration: 0.12, volume: 0.01 } ] );
			}
			if ( bars.length ) {
				send( bars );
			}
		}
		beat++;
	},
};
