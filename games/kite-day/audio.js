/**
 * The game's own sounds, all very low key: sine and triangle waves, a few
 * short notes for each thing that happens, and never louder than 0.05
 * with everything that is sounding added up. Nothing loops. The wind is
 * not a drone: a gust is one soft swell as it is announced and a lull one
 * falling pair, and that is all the wind says. The music is off until the
 * player turns it on in the pause dialog.
 *
 * Everything obeys the shared mute and goes through one mixer, so that
 * sounds landing together are kept to the same limit: the chime of a ring
 * is always heard whole, and the rest make way for it. Nothing here tells
 * the player anything the screen does not.
 */

import { isMuted } from '../../design-system/sfx.js';

// The chime of a ring climbs this scale through a chain, and stays on its top note after that.
export const CHIME = [ 659, 740, 831, 988, 1109, 1319, 1480, 1661 ];

/*
 * Each sound is a list of notes: a frequency, then its delay, how long it
 * lasts, its wave (a triangle unless it says sine), its volume, and how
 * long it takes to come up to that. No sound's notes may add up to more
 * than 0.05 at any instant, which the fairness check works out from this
 * table. A phone's speaker gives nothing much under about 200 Hz, so the
 * low notes each carry a quiet one higher up that says the same thing.
 */
export const SOUNDS = {
	// The kite thrown up: three quick flutters of cloth.
	launch: [
		[ 220, { duration: 0.04, volume: 0.012 } ],
		[ 262, { delay: 0.07, duration: 0.04, volume: 0.012 } ],
		[ 330, { delay: 0.14, duration: 0.05, volume: 0.012 } ],
	],
	// A whole chain flown: three notes up, over the last ring's chime.
	sweep: [
		[ 1047, { wave: 'sine', delay: 0.1, duration: 0.09, volume: 0.016 } ],
		[ 1319, { wave: 'sine', delay: 0.19, duration: 0.09, volume: 0.016 } ],
		[ 1568, { wave: 'sine', delay: 0.28, duration: 0.16, volume: 0.016 } ],
	],
	// A ribbon: two soft notes, close together.
	ribbon: [
		[ 880, { wave: 'sine', duration: 0.08, volume: 0.018 } ],
		[ 1175, { wave: 'sine', delay: 0.07, duration: 0.12, volume: 0.018 } ],
	],
	// A set of rings gone by: one low note.
	miss: [ [ 294, { wave: 'sine', duration: 0.16, volume: 0.018 } ] ],
	// A gust announced: one swell that comes up slowly and dies away. Never more than this, however long it blows.
	gust: [
		[ 233, { wave: 'sine', duration: 0.6, volume: 0.011, attack: 0.25 } ],
		[ 349, { wave: 'sine', delay: 0.12, duration: 0.5, volume: 0.007, attack: 0.2 } ],
	],
	// The wind dropping: two notes down.
	lull: [
		[ 392, { wave: 'sine', duration: 0.2, volume: 0.018 } ],
		[ 262, { wave: 'sine', delay: 0.18, duration: 0.3, volume: 0.018 } ],
	],
	// A bird on its way: two chirps.
	bird: [
		[ 1568, { wave: 'sine', duration: 0.05, volume: 0.012 } ],
		[ 1865, { wave: 'sine', delay: 0.08, duration: 0.05, volume: 0.012 } ],
	],
	// Another kite coming in: two notes, the second lower.
	rival: [
		[ 587, { duration: 0.07, volume: 0.014 } ],
		[ 494, { delay: 0.1, duration: 0.09, volume: 0.014 } ],
	],
	// A storm cloud drifting in: a low murmur, with a quiet note a phone can play.
	storm: [
		[ 110, { wave: 'sine', duration: 0.4, volume: 0.014, attack: 0.1 } ],
		[ 220, { wave: 'sine', duration: 0.3, volume: 0.007, attack: 0.1 } ],
	],
	// Lightning: a crack and a thump.
	strike: [
		[ 98, { wave: 'sine', duration: 0.26, volume: 0.018 } ],
		[ 392, { duration: 0.05, volume: 0.014 } ],
		[ 196, { delay: 0.05, duration: 0.14, volume: 0.012 } ],
	],
	// A hit: two notes down.
	hit: [
		[ 294, { duration: 0.1, volume: 0.022 } ],
		[ 196, { delay: 0.1, duration: 0.18, volume: 0.022 } ],
	],
	// A hit that was forgiven: the same, softer.
	spared: [
		[ 294, { duration: 0.08, volume: 0.012 } ],
		[ 247, { delay: 0.09, duration: 0.12, volume: 0.012 } ],
	],
	// The day moving on: two notes, a fifth apart.
	phase: [
		[ 523, { wave: 'sine', duration: 0.14, volume: 0.016 } ],
		[ 784, { wave: 'sine', delay: 0.14, duration: 0.2, volume: 0.016 } ],
	],
	// The sun down: three notes, each begun as the last dies.
	sundown: [
		[ 784, { wave: 'sine', duration: 0.16, volume: 0.03 } ],
		[ 659, { wave: 'sine', delay: 0.15, duration: 0.16, volume: 0.03 } ],
		[ 523, { wave: 'sine', delay: 0.3, duration: 0.3, volume: 0.03 } ],
	],
	// Three hearts gone: two notes down, the second begun as the first dies.
	over: [
		[ 330, { wave: 'sine', duration: 0.2, volume: 0.03 } ],
		[ 247, { wave: 'sine', delay: 0.19, duration: 0.24, volume: 0.03 } ],
	],
	// The shell's own sounds, note for note as the shared ones, but played
	// here so that they are counted with everything else.
	tap: [ [ 520, { duration: 0.035, volume: 0.02 } ] ],
	start: [
		[ 523, { duration: 0.07, volume: 0.03 } ],
		[ 784, { delay: 0.06, duration: 0.07, volume: 0.03 } ],
	],
	// A new best: two notes up, apart.
	best: [
		[ 784, { wave: 'sine', delay: 0.5, duration: 0.1, volume: 0.03 } ],
		[ 1047, { wave: 'sine', delay: 0.62, duration: 0.2, volume: 0.03 } ],
	],
};

/**
 * The chime of a ring: one note, higher for each ring of a set, with a
 * faint one an octave up.
 *
 * @param {number} step Which ring of the set this is, from 0.
 * @return {Array} Notes as in SOUNDS.
 */
export function chime( step ) {
	const note = CHIME[ Math.max( 0, Math.min( CHIME.length - 1, step ) ) ];
	return [
		[ note, { wave: 'sine', duration: 0.16, volume: 0.022 } ],
		[ note * 2, { wave: 'sine', duration: 0.08, volume: 0.006 } ],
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
	first: [ 'ring' ],
};

/**
 * How loud one note is at a moment: up to its volume over its attack, 8 ms
 * unless it says otherwise, then down in a straight line, and turned down
 * again from each moment it had to make way.
 */
export function level( [ , { delay = 0, duration = 0.07, volume = 0.03, attack = 0.008, cuts } ], time ) {
	const into = time - delay;
	if ( into <= 0 || into >= duration ) {
		return 0;
	}
	const shape = into < attack ? ( volume * into ) / attack : ( volume * ( duration - into ) ) / ( duration - attack );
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
	const start = Math.min( 0, ...notes.map( ( [ , { delay = 0 } ] ) => delay ) );
	let most = 0;
	for ( let time = start; time < end; time += 0.00025 ) {
		most = Math.max( most, notes.reduce( ( sum, each ) => sum + level( each, time ), 0 ) );
	}
	return most;
}

/**
 * Keeps the sum of everything sounding under the limit. A new sound is
 * turned down by just enough to fit over what is already sounding, and
 * left out if that would leave too little of it to be worth hearing. A
 * sound that comes first, the chime of a ring, is played whole, and what
 * is already sounding is turned down under it instead.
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
 * that it can keep hold of each one and turn it down when a ring needs the
 * room. It obeys the shared mute.
 */
let context;
// The gain every note sounding goes through on its way out, so they can be turned down together.
let voices = [];

function voice( frequency, { delay = 0, duration = 0.07, wave = 'triangle', volume = 0.03, attack = 0.008 } ) {
	const start = context.currentTime + delay;
	const oscillator = context.createOscillator();
	const shape = context.createGain();
	const way = context.createGain();
	oscillator.type = wave;
	oscillator.frequency.value = frequency;
	// A fade in and out, so notes never click.
	shape.gain.setValueAtTime( 0, start );
	shape.gain.linearRampToValueAtTime( volume, start + attack );
	shape.gain.linearRampToValueAtTime( 0, start + duration );
	oscillator.connect( shape ).connect( way ).connect( context.destination );
	oscillator.start( start );
	oscillator.stop( start + duration );
	voices.push( { way, until: start + duration, share: 1 } );
}

// Set by the check, to hear what happens without it: sounds are fitted by the wall clock and played whatever the audio clock is doing.
export const GATE = { on: true };

/**
 * Decides what of a sound may be played, on an audio clock that may not be
 * running. The mixer keeps its limit by the audio clock itself, the one the
 * notes are scheduled on, so that whatever that clock does, notes that
 * land together are counted together. And nothing is scheduled at all
 * unless the context is running and its clock has moved on since the last
 * sound: a device that has stalled, or a context the system has
 * interrupted, would otherwise pile every sound of the stall onto one
 * instant and play them all at once when it came back. A sound that
 * cannot be played is dropped, never kept for later.
 *
 * @return {{fit: Function}} fit( clock, wall, notes, first ) takes the
 * context (its state and currentTime), the wall clock in seconds and the
 * notes, and returns { notes, duck } as the mixer does: no notes if the
 * sound is dropped.
 */
export function createGate() {
	const fitter = createMixer();
	// The audio clock and the wall clock at the last sound that was let through.
	let last = null;
	return {
		fit( clock, wall, notes, first = false ) {
			if ( ! GATE.on ) {
				return fitter.add( notes, wall, first );
			}
			if ( clock.state !== 'running' ) {
				return { notes: [], duck: 1 };
			}
			// The same audio instant as the last sound is fine within one frame; after that it means the clock has stopped.
			if ( last && clock.currentTime <= last.clock && wall - last.wall > 0.1 ) {
				return { notes: [], duck: 1 };
			}
			last = { clock: clock.currentTime, wall };
			return fitter.add( notes, clock.currentTime, first );
		},
	};
}

const gate = createGate();

function send( notes, first = false ) {
	const AudioContextClass = window.AudioContext || window.webkitAudioContext;
	if ( isMuted() || ! AudioContextClass ) {
		return;
	}
	context ??= new AudioContextClass();
	if ( context.state !== 'running' ) {
		// Asked to start, as a gesture allows; this sound is let go rather than kept for when it does.
		context.resume?.().catch( () => {} );
	}
	const fitted = gate.fit( context, performance.now() / 1000, notes, first );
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

export const sound = {
	...Object.fromEntries( Object.keys( SOUNDS ).map( ( name ) => [ name, () => send( SOUNDS[ name ] ) ] ) ),
	/** A ring flown through: never turned down, never left out. */
	ring: ( step ) => send( chime( step ), MIX.first.includes( 'ring' ) ),
	/** Whether anything has been played yet: there is no audio context before the first sound. */
	awake: () => Boolean( context ),
};

const MUSIC_KEY = 'mg-kite-day-music';
let musicOn = false;
try {
	musicOn = localStorage.getItem( MUSIC_KEY ) === '1';
} catch {}
// Seconds since the tune's last step, and which step is next.
let since = 0;
let beat = 0;

// A lilting tune in six, over a bass that rocks between two notes: semitones from C4, a step every 0.22 s. Off until asked for.
export const TUNE = {
	pace: 0.22,
	bass: [ 0, null, null, 7, null, null, 5, null, null, 7, null, null ],
	lead: [ 16, null, 19, 24, null, 19, 21, null, 17, 19, null, 14, 16, null, 12, 14, null, 16, 19, null, 14, 12, null, null ],
	volume: { bass: 0.011, lead: 0.008 },
};
const pitch = ( semitones ) => 261.63 * 2 ** ( semitones / 12 );

/** @return {Array} The notes of one step of the tune, as in SOUNDS; none for a rest. */
export function tuneStep( step ) {
	const bars = [];
	const low = TUNE.bass[ step % TUNE.bass.length ];
	const high = TUNE.lead[ step % TUNE.lead.length ];
	if ( low !== null ) {
		bars.push( [ pitch( low ), { duration: 0.3, volume: TUNE.volume.bass } ] );
	}
	if ( high !== null ) {
		bars.push( [ pitch( high ), { wave: 'sine', duration: 0.14, volume: TUNE.volume.lead } ] );
	}
	return bars;
}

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
	 * Call once per update while the kite is flying. The tune keeps time
	 * with the afternoon, not the clock, so it stops when the game is paused.
	 *
	 * @param {number} step Seconds.
	 */
	tick( step ) {
		if ( ! musicOn ) {
			return;
		}
		since += step;
		if ( since < TUNE.pace ) {
			return;
		}
		since -= TUNE.pace;
		const bars = tuneStep( beat++ );
		if ( bars.length ) {
			send( bars );
		}
	},
};
