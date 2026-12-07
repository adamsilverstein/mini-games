/**
 * The bakery's sounds, all very low key: sine and triangle waves, never
 * louder than 0.05 with everything sounding at once counted, a few short
 * notes per event. Nothing loops, and the tune is off until the player
 * turns it on in the pause dialog. Everything obeys the shared mute and
 * goes through one mixer, so that sounds landing together are kept to the
 * same limit: a pastry going in the box is always heard whole, and the rest
 * make way for it. Nothing here tells the player anything the screen does
 * not.
 *
 * Every bake has a note of its own, so an order is a little tune: it is
 * played once as the bubble opens, as shown but for a crossed bake, and
 * as loud as a tap, and again by the player's own taps as the box fills.
 * The backward kid's is played as shown: the taps play it back reversed.
 */

import { isMuted } from '../../design-system/sfx.js';

/*
 * One note for each bake, by its number in PASTRIES: two octaves of a five
 * note scale from C5, which a phone's speaker plays well and in which no
 * two notes clash, whatever order they come in.
 */
export const NOTES = [ 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51 ];

// A pastry going in the box: its note, and a soft "pomf" under it.
const pomf = ( id ) => [
	[ NOTES[ id ], { duration: 0.11, volume: 0.022 } ],
	[ 196, { wave: 'sine', duration: 0.06, volume: 0.012 } ],
];

/*
 * Each sound is a list of notes: a frequency, then what a note takes. No
 * sound's notes may add up to more than 0.05 at any instant, which the
 * fairness check works out from this table.
 */
export const SOUNDS = {
	// The door bell: two notes down, as a customer steps up.
	door: [
		[ 988, { wave: 'sine', duration: 0.1, volume: 0.016 } ],
		[ 784, { wave: 'sine', delay: 0.09, duration: 0.14, volume: 0.016 } ],
	],
	// The last pastry comes back out of the box: two notes down.
	undo: [
		[ 440, { duration: 0.04, volume: 0.016 } ],
		[ 330, { delay: 0.04, duration: 0.06, volume: 0.016 } ],
	],
	// The counter bell.
	bell: [
		[ 1568, { wave: 'sine', duration: 0.22, volume: 0.022 } ],
		[ 784, { duration: 0.03, volume: 0.012 } ],
	],
	// The till: a click and a ring.
	paid: [
		[ 1319, { delay: 0.05, duration: 0.04, volume: 0.02 } ],
		[ 1760, { wave: 'sine', delay: 0.11, duration: 0.16, volume: 0.024 } ],
	],
	// The multiplier steps up: one more note on top of the till.
	streak: [ [ 2093, { wave: 'sine', delay: 0.24, duration: 0.12, volume: 0.02 } ] ],
	// A wrong box: two notes down.
	wrong: [
		[ 311, { wave: 'sine', duration: 0.13, volume: 0.03 } ],
		[ 233, { wave: 'sine', delay: 0.12, duration: 0.2, volume: 0.03 } ],
	],
	// A tap that does nothing: one dull knock.
	knock: [
		[ 220, { duration: 0.03, volume: 0.014 } ],
		[ 440, { duration: 0.02, volume: 0.008 } ],
	],
	// The shelf has changed: three quick notes up.
	shelf: [
		[ 659, { duration: 0.04, volume: 0.014 } ],
		[ 880, { delay: 0.05, duration: 0.04, volume: 0.014 } ],
		[ 1175, { delay: 0.1, duration: 0.06, volume: 0.014 } ],
	],
	// Closing time: three notes up, each begun as the last dies.
	closed: [
		[ 523, { wave: 'sine', duration: 0.12, volume: 0.03 } ],
		[ 659, { wave: 'sine', delay: 0.11, duration: 0.12, volume: 0.03 } ],
		[ 784, { wave: 'sine', delay: 0.22, duration: 0.2, volume: 0.03 } ],
	],
	// Three hearts gone: two notes down, the second begun as the first dies.
	over: [
		[ 330, { wave: 'sine', duration: 0.16, volume: 0.035 } ],
		[ 247, { wave: 'sine', delay: 0.15, duration: 0.2, volume: 0.035 } ],
	],
	// The shell's own sounds, note for note as the shared ones, but played
	// here so that they are counted with everything else.
	tap: [ [ 520, { duration: 0.035, volume: 0.02 } ] ],
	start: [
		[ 523, {} ],
		[ 784, { delay: 0.06 } ],
	],
	// A new best: two notes up, apart.
	best: [
		[ 523, { duration: 0.07, volume: 0.03 } ],
		[ 784, { delay: 0.08, duration: 0.09, volume: 0.03 } ],
	],
};

// How far apart the notes of an order are when the bubble plays it, in seconds, how long each lasts,
// and how loud each is: as loud as the note of a pastry going in the box.
export const TUNE = { gap: 0.2, hurry: 0.12, duration: 0.16, hurryDuration: 0.11, volume: 0.022 };

/**
 * The notes of an order, as the bubble plays them: as shown, with the
 * crossed one left out, which the page works out from the bubble.
 *
 * @param {number[]} items The bakes, in the order their notes are played.
 * @param {boolean}  hurry Played quicker for someone in a hurry.
 * @return {Array} Notes as in SOUNDS.
 */
export function melody( items, hurry = false ) {
	const gap = hurry ? TUNE.hurry : TUNE.gap;
	return items.map( ( id, place ) => [ NOTES[ id ], { wave: 'sine', delay: place * gap, duration: hurry ? TUNE.hurryDuration : TUNE.duration, volume: TUNE.volume } ] );
}

/** @return {Array} The notes of one pastry going in the box. */
export function pickNotes( id ) {
	return pomf( id );
}

/** @return {Array} The notes of an item changing in the bubble: a blip, then the new bake's note. */
export function swapNotes( id ) {
	return [
		[ 392, { duration: 0.03, volume: 0.012 } ],
		[ NOTES[ id ], { wave: 'sine', delay: 0.04, duration: TUNE.duration, volume: TUNE.volume } ],
	];
}

// How loud everything sounding at once may be, and how the game keeps to it.
export const MIX = {
	limit: 0.05,
	headroom: 0.94,
	// A sound that would have to be turned down below this share of itself is left out instead.
	least: 0.25,
	// Set false by the check, to hear what happens without it.
	duck: true,
	// The sounds that are never turned down or left out: what is already sounding makes way for them.
	first: [ 'pick' ],
};

/**
 * How loud one note is at a moment: up to its volume in 8 ms, then down in a
 * straight line, and turned down again from each moment it had to make way.
 */
function level( [ , { delay = 0, duration = 0.07, volume = 0.03, cuts } ], time ) {
	const into = time - delay;
	if ( into <= 0 || into >= duration ) {
		return 0;
	}
	const shape = into < 0.008 ? ( volume * into ) / 0.008 : ( volume * ( duration - into ) ) / ( duration - 0.008 );
	return cuts ? cuts.reduce( ( loud, [ from, share ] ) => ( time >= from ? loud * share : loud ), shape ) : shape;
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
 * out if that would leave too little of it to be worth hearing. A sound that
 * comes first, a pastry going in the box, is played whole, and what is already sounding is
 * turned down under it instead.
 *
 * @return {{add: Function, notes: Array}} add( notes, now, first ) returns { notes, duck }: the notes to play, and the share everything already sounding is turned down to.
 */
export function createMixer() {
	// Every note still sounding, its delay counted from the mixer's own zero.
	let sounding = [];
	const others = ( time ) => sounding.reduce( ( sum, each ) => sum + level( each, time ), 0 );
	return {
		get notes() {
			return sounding;
		},
		add( notes, now, first = false ) {
			sounding = sounding.filter( ( [ , { delay = 0, duration = 0.07 } ] ) => delay + duration > now );
			const fresh = notes.map( ( [ frequency, options ] ) => [ frequency, { ...options, delay: now + ( options.delay || 0 ) } ] );
			const end = Math.max( ...fresh.map( ( [ , { delay, duration = 0.07 } ] ) => delay + duration ) );
			// A little under the limit, for what falls between the moments looked at.
			const limit = MIX.limit * MIX.headroom;
			let share = 1;
			let duck = 1;
			if ( MIX.duck ) {
				for ( let time = now; time < end; time += 0.0005 ) {
					const own = fresh.reduce( ( sum, each ) => sum + level( each, time ), 0 );
					const rest = others( time );
					if ( first && rest > 0 ) {
						duck = Math.min( duck, Math.max( 0, limit - own ) / rest );
					} else if ( ! first && own > 0 ) {
						share = Math.min( share, Math.max( 0, limit - rest ) / own );
					}
				}
			}
			if ( share < MIX.least ) {
				return { notes: [], duck: 1 };
			}
			if ( duck < 1 ) {
				sounding = sounding.map( ( [ frequency, options ] ) => [ frequency, { ...options, cuts: [ ...( options.cuts || [] ), [ now, duck ] ] } ] );
			}
			const fitted = fresh.map( ( [ frequency, options ] ) => [ frequency, { ...options, volume: ( options.volume ?? 0.03 ) * share } ] );
			sounding.push( ...fitted );
			// Back to delays counted from now, for the voices.
			return { notes: fitted.map( ( [ frequency, options ] ) => [ frequency, { ...options, delay: options.delay - now } ] ), duck };
		},
	};
}

/*
 * The game plays its notes itself, the same way the shared note() does, so
 * that it can keep hold of each one and turn it down when a pastry needs
 * the room. It obeys the shared mute.
 */
let context;
// The gain every note sounding goes through on its way out, so they can be turned down together.
let voices = [];

function voice( frequency, { delay = 0, duration = 0.07, wave = 'triangle', volume = 0.03 } ) {
	const start = context.currentTime + delay;
	const oscillator = context.createOscillator();
	const shape = context.createGain();
	const way = context.createGain();
	oscillator.type = wave;
	oscillator.frequency.value = frequency;
	// A short fade in and out, so notes never click.
	shape.gain.setValueAtTime( 0, start );
	shape.gain.linearRampToValueAtTime( volume, start + 0.008 );
	shape.gain.linearRampToValueAtTime( 0, start + duration );
	oscillator.connect( shape ).connect( way ).connect( context.destination );
	oscillator.start( start );
	oscillator.stop( start + duration );
	voices.push( { way, until: start + duration, share: 1 } );
}

const mixer = createMixer();

function send( notes, first = false ) {
	const AudioContextClass = window.AudioContext || window.webkitAudioContext;
	if ( isMuted() || ! AudioContextClass ) {
		return;
	}
	context ??= new AudioContextClass();
	if ( context.state === 'suspended' ) {
		context.resume();
	}
	const fitted = mixer.add( notes, performance.now() / 1000, first );
	voices = voices.filter( ( each ) => each.until > context.currentTime );
	if ( fitted.duck < 1 ) {
		// Everything already sounding makes way, over a few milliseconds so that it does not click.
		for ( const each of voices ) {
			each.share *= fitted.duck;
			each.way.gain.setValueAtTime( each.way.gain.value, context.currentTime );
			each.way.gain.linearRampToValueAtTime( each.share, context.currentTime + 0.004 );
		}
	}
	fitted.notes.forEach( ( [ frequency, options ] ) => voice( frequency, options ) );
}


const play = ( name ) => send( SOUNDS[ name ] );

export const sound = {
	...Object.fromEntries( Object.keys( SOUNDS ).map( ( name ) => [ name, () => play( name ) ] ) ),
	/** A pastry going in the box: never turned down, never left out. */
	pick: ( id ) => send( pickNotes( id ), MIX.first.includes( 'pick' ) ),
	order: ( items, hurry ) => items.length && send( melody( items, hurry ) ),
	swap: ( id ) => send( swapNotes( id ) ),
	/** Whether anything has been played yet: there is no audio context before the first sound. */
	awake: () => Boolean( context ),
};

const MUSIC_KEY = 'mg-bit-bakery-music';
let musicOn = false;
try {
	musicOn = localStorage.getItem( MUSIC_KEY ) === '1';
} catch {}
// Seconds since the tune's last step, and which step is next.
let since = 0;
let beat = 0;

// A bouncy tune over a walking bass, in semitones from C4, a step every 0.2 s. Off until asked for.
const PACE = 0.2;
const BASS = [ 0, 7, 4, 7, 5, 9, 7, 2 ];
const LEAD = [ 12, null, 16, 19, null, 16, 12, null, 14, null, 17, 21, null, 19, 16, null ];
const pitch = ( semitones ) => 261.63 * 2 ** ( semitones / 12 );

export const extras = {
	music: {
		isOn: () => musicOn,
		setOn( value ) {
			musicOn = Boolean( value );
			try {
				localStorage.setItem( MUSIC_KEY, musicOn ? '1' : '0' );
			} catch {}
		},
	},

	/**
	 * Call once per update while the shift is on. The tune keeps time with
	 * the shift, not the clock, so it stops when the game is paused.
	 *
	 * @param {number} step Seconds.
	 */
	tick( step ) {
		if ( ! musicOn ) {
			return;
		}
		since += step;
		if ( since < PACE ) {
			return;
		}
		since -= PACE;
		const bars = [];
		if ( beat % 2 === 0 ) {
			bars.push( [ pitch( BASS[ ( beat / 2 ) % BASS.length ] ), { duration: 0.16, volume: 0.011 } ] );
		}
		const high = LEAD[ beat % LEAD.length ];
		if ( high !== null ) {
			bars.push( [ pitch( high ), { duration: 0.1, volume: 0.008 } ] );
		}
		if ( bars.length ) {
			send( bars );
		}
		beat++;
	},
};
