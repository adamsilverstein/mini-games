/**
 * The game's own sounds, all very low key: sine and triangle waves, one to
 * four short notes for each thing that happens, and never louder than
 * 0.05 with everything that is sounding added up. Nothing loops and
 * nothing drones. The rumble of the ball is one soft low note for each
 * turn it makes: deeper, softer and further apart as it grows, and it can
 * be turned off on its own. The music is off until the player turns it on
 * in the pause dialog, and then it quickens with the ball.
 *
 * Everything obeys the shared mute and goes through one mixer, so that
 * sounds landing together are kept to the same limit: a knock is always
 * heard whole, and the rest make way. Nothing here tells the player
 * anything the screen does not.
 */

import { isMuted } from '../../design-system/sfx.js';
import { heft } from './rules.js';

/*
 * Each sound is a list of notes: a frequency, then its delay, how long it
 * lasts, its wave (a triangle unless it says sine), its volume, and how
 * long it takes to come up to that. No sound's notes may add up to more
 * than 0.05 at any instant, which the fairness check works out from this
 * table. A phone's speaker gives nothing much under about 200 Hz, so the
 * low notes each carry a quiet one higher up that says the same thing.
 */
export const SOUNDS = {
	// A rock or a tree: a crunch, two notes close together and falling.
	hit: [
		[ 196, { duration: 0.06, volume: 0.022 } ],
		[ 392, { duration: 0.03, volume: 0.01 } ],
		[ 147, { delay: 0.05, duration: 0.12, volume: 0.02 } ],
	],
	// Something rolled up: a comic little yelp that goes up.
	skier: [
		[ 880, { wave: 'sine', duration: 0.05, volume: 0.014 } ],
		[ 1175, { wave: 'sine', delay: 0.05, duration: 0.05, volume: 0.014 } ],
		[ 1568, { wave: 'sine', delay: 0.1, duration: 0.08, volume: 0.012 } ],
	],
	snowman: [
		[ 523, { wave: 'sine', duration: 0.07, volume: 0.016 } ],
		[ 659, { wave: 'sine', delay: 0.07, duration: 0.1, volume: 0.014 } ],
	],
	sledge: [
		[ 784, { wave: 'sine', duration: 0.06, volume: 0.014 } ],
		[ 1047, { wave: 'sine', delay: 0.06, duration: 0.06, volume: 0.014 } ],
		[ 1319, { wave: 'sine', delay: 0.12, duration: 0.06, volume: 0.012 } ],
		[ 1047, { wave: 'sine', delay: 0.18, duration: 0.08, volume: 0.01 } ],
	],
	// Too small to roll it up: a soft bump.
	bump: [ [ 247, { wave: 'sine', duration: 0.06, volume: 0.014 } ] ],
	// Held up by a fence: a dull knock on wood.
	blocked: [
		[ 220, { duration: 0.05, volume: 0.016 } ],
		[ 440, { duration: 0.02, volume: 0.008 } ],
	],
	// A fence smashed: a crack, then the planks.
	smash: [
		[ 330, { duration: 0.04, volume: 0.018 } ],
		[ 262, { delay: 0.05, duration: 0.05, volume: 0.014 } ],
		[ 392, { delay: 0.1, duration: 0.05, volume: 0.012 } ],
	],
	// Off a ramp: two notes up.
	ramp: [
		[ 392, { wave: 'sine', duration: 0.08, volume: 0.014 } ],
		[ 587, { wave: 'sine', delay: 0.07, duration: 0.12, volume: 0.012 } ],
	],
	// Into powder from the air: a soft fwump, and a bright note for the burst.
	landing: [
		[ 165, { wave: 'sine', duration: 0.12, volume: 0.02, attack: 0.02 } ],
		[ 330, { wave: 'sine', duration: 0.08, volume: 0.01, attack: 0.02 } ],
		[ 988, { wave: 'sine', delay: 0.08, duration: 0.1, volume: 0.01 } ],
	],
	// Down on hard snow: just the fwump.
	land: [
		[ 165, { wave: 'sine', duration: 0.1, volume: 0.016, attack: 0.02 } ],
		[ 330, { wave: 'sine', duration: 0.06, volume: 0.008, attack: 0.02 } ],
	],
	// Into fresh powder: the softest fwump of all.
	powder: [
		[ 220, { wave: 'sine', duration: 0.09, volume: 0.008, attack: 0.03 } ],
		[ 440, { wave: 'sine', duration: 0.05, volume: 0.004, attack: 0.02 } ],
	],
	// Down into a gully: two notes falling away.
	fell: [
		[ 392, { wave: 'sine', duration: 0.1, volume: 0.016 } ],
		[ 262, { wave: 'sine', delay: 0.1, duration: 0.18, volume: 0.014 } ],
	],
	// A new zone: two notes, a fifth apart.
	zone: [
		[ 523, { wave: 'sine', duration: 0.12, volume: 0.014 } ],
		[ 784, { wave: 'sine', delay: 0.12, duration: 0.18, volume: 0.014 } ],
	],
	// The avalanche let go: a low swell, with a quiet note a phone can play.
	avalanche: [
		[ 98, { wave: 'sine', duration: 0.7, volume: 0.016, attack: 0.25 } ],
		[ 196, { wave: 'sine', duration: 0.6, volume: 0.008, attack: 0.2 } ],
	],
	// It is close: two low notes.
	close: [
		[ 131, { wave: 'sine', duration: 0.14, volume: 0.016 } ],
		[ 262, { wave: 'sine', duration: 0.1, volume: 0.008 } ],
		[ 123, { wave: 'sine', delay: 0.16, duration: 0.18, volume: 0.016 } ],
	],
	// A lost chunk rolled back up: one soft note.
	regain: [ [ 784, { wave: 'sine', duration: 0.07, volume: 0.012 } ] ],
	// Pulled away from the avalanche: two notes up, quick.
	shave: [
		[ 659, { wave: 'sine', duration: 0.08, volume: 0.016 } ],
		[ 988, { wave: 'sine', delay: 0.08, duration: 0.14, volume: 0.016 } ],
	],
	// Big enough for another ending: two soft notes, a fourth apart.
	milestone: [
		[ 587, { wave: 'sine', duration: 0.09, volume: 0.014 } ],
		[ 784, { wave: 'sine', delay: 0.09, duration: 0.16, volume: 0.014 } ],
	],
	// The village: three notes up.
	village: [
		[ 523, { wave: 'sine', duration: 0.12, volume: 0.024 } ],
		[ 659, { wave: 'sine', delay: 0.12, duration: 0.12, volume: 0.024 } ],
		[ 784, { wave: 'sine', delay: 0.24, duration: 0.26, volume: 0.024 } ],
	],
	// Broken apart, or buried: two notes down, the second begun as the first dies.
	over: [
		[ 330, { wave: 'sine', duration: 0.2, volume: 0.026 } ],
		[ 247, { wave: 'sine', delay: 0.19, duration: 0.26, volume: 0.026 } ],
	],
	// The shell's own sounds, note for note as the shared ones, but played here so that they are counted with
	// everything else.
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
 * One turn of the ball: a soft low note, deeper and quieter the bigger it is, with a fainter one an octave up.
 *
 * @param {number} size
 * @return {Array} Notes as in SOUNDS.
 */
export function rumble( size ) {
	const share = heft( size );
	const low = 196 - share * RUMBLE.deepen;
	return [
		[ low, { wave: 'triangle', duration: 0.14 + share * 0.1, volume: 0.008 - share * 0.002, attack: 0.03 } ],
		[ low * 2, { wave: 'sine', duration: 0.08, volume: 0.003, attack: 0.02 } ],
	];
}

/** @return {number} How far the ball rolls between two notes of its rumble: a turn, and never less than a small ball's. */
export const rumbleEvery = ( size ) => Math.PI * Math.max( size, 10 ) * RUMBLE.turn;

// How far apart the rumble's notes are, in turns of the ball, and how far it falls from a small ball to the biggest, in Hz.
// Set by the check, to see that it notices.
export const RUMBLE = { turn: 1, deepen: 106 };

// How loud everything sounding at once may be, and how the game keeps to it.
export const MIX = {
	limit: 0.05,
	headroom: 0.94,
	// A sound that would have to be turned down below this share of itself is left out instead.
	least: 0.25,
	// Set false by the check, to hear what happens without it.
	duck: true,
	// The sounds that are never turned down or left out: what is already sounding makes way for them.
	first: [ 'strike', 'hurt' ],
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
 * sound that comes first, a blow or a bite, is played whole, and what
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
 * that it can keep hold of each one and turn it down when a blow needs the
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
			// The wall clock is only taken again when the audio clock has moved, so a stall is timed from its start.
			if ( ! last || clock.currentTime > last.clock ) {
				last = { clock: clock.currentTime, wall };
			}
			return fitter.add( notes, clock.currentTime, first );
		},
	};
}

const gate = createGate();
// How long the first sound waits for its context to start, in seconds; and which sound is waiting.
export const WAKE = { wait: 0.3 };
let waking = 0;

function send( notes, first = false ) {
	const AudioContextClass = window.AudioContext || window.webkitAudioContext;
	if ( isMuted() || ! AudioContextClass ) {
		return;
	}
	context ??= new AudioContextClass();
	if ( context.state !== 'running' ) {
		// Asked to start, as a gesture allows. A context that has only just been made takes a moment to: the one
		// sound that asked for it is played if it starts within `WAKE.wait` seconds, so that the tap that turns
		// sound on is heard. Any other sound is let go rather than kept for later.
		const asked = performance.now();
		const mine = ++waking;
		context.resume?.().then( () => {
			if ( mine === waking && WAKE.wait > 0 && performance.now() - asked < WAKE.wait * 1000 && context.state === 'running' ) {
				send( notes, first );
			}
		} ).catch( () => {} );
		return;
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
	...Object.fromEntries( Object.keys( SOUNDS ).map( ( name ) => [ name, () => send( SOUNDS[ name ], MIX.first.includes( name ) ) ] ) ),
	/** Whether anything has been played yet: there is no audio context before the first sound. */
	awake: () => Boolean( context ),
	/** Silences every note still sounding or waiting to, as when Sound is turned off. They stay silent. */
	hush() {
		if ( ! context ) {
			return;
		}
		for ( const each of voices ) {
			each.share = 0;
			each.way.gain.setValueAtTime( each.way.gain.value, context.currentTime );
			each.way.gain.linearRampToValueAtTime( 0, context.currentTime + 0.004 );
		}
		voices = [];
	},
};

const MUSIC_KEY = 'mg-snowball-music';
const RUMBLE_KEY = 'mg-snowball-rumble';
let musicOn = false;
let rumbleOn = true;
try {
	musicOn = localStorage.getItem( MUSIC_KEY ) === '1';
	rumbleOn = localStorage.getItem( RUMBLE_KEY ) !== '0';
} catch {}
// Seconds since the tune's last step, which step is next, and how far the ball has rolled since its last rumble.
let since = 0;
let beat = 0;
let rolled = 0;

// A jaunty tune over a bass that bounces: semitones from C4, a step every `pace` seconds at the ball's slowest and
// `quick` at its fastest. Off until asked for.
export const TUNE = {
	pace: 0.22,
	quick: 0.13,
	bass: [ 0, null, 7, null, 5, null, 7, null, 0, null, 7, null, 9, null, 7, null ],
	lead: [ 12, 16, 19, null, 17, 16, 14, null, 12, 16, 19, 21, 19, null, 16, null ],
	volume: { bass: 0.01, lead: 0.007 },
};
const pitch = ( semitones ) => 261.63 * 2 ** ( semitones / 12 );

/** @return {Array} The notes of one step of the tune, as in SOUNDS; none for a rest. */
export function tuneStep( step ) {
	const bars = [];
	const low = TUNE.bass[ step % TUNE.bass.length ];
	const high = TUNE.lead[ step % TUNE.lead.length ];
	if ( low !== null ) {
		bars.push( [ pitch( low - 12 ), { duration: 0.16, volume: TUNE.volume.bass } ] );
	}
	if ( high !== null ) {
		bars.push( [ pitch( high ), { wave: 'sine', duration: 0.1, volume: TUNE.volume.lead } ] );
	}
	return bars;
}

/** @return {number} Seconds between steps of the tune for a ball rolling this fast, as a share of its fastest. */
export const tunePace = ( share ) => TUNE.pace + ( TUNE.quick - TUNE.pace ) * Math.max( 0, Math.min( 1, share ) );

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
	rumble: {
		isOn: () => rumbleOn,
		setOn( value ) {
			rumbleOn = Boolean( value );
			try {
				localStorage.setItem( RUMBLE_KEY, rumbleOn ? '1' : '0' );
			} catch {}
		},
	},

	/**
	 * Call once per update while the ball is rolling. The tune and the
	 * rumble keep time with the run, not the wall, so they stop when the
	 * game is paused.
	 *
	 * @param {number} step  Seconds.
	 * @param {Object} ball  Its size, its speed and whether it is on the ground.
	 * @param {number} quick How fast it is going, as a share of the fastest a ball goes.
	 */
	tick( step, ball, quick ) {
		if ( rumbleOn && ball.air <= 0 ) {
			rolled += ball.speed * step;
			if ( rolled >= rumbleEvery( ball.size ) ) {
				rolled = 0;
				send( rumble( ball.size ) );
			}
		}
		if ( ! musicOn ) {
			return;
		}
		since += step;
		const pace = tunePace( quick );
		if ( since < pace ) {
			return;
		}
		since -= pace;
		const bars = tuneStep( beat++ );
		if ( bars.length ) {
			send( bars );
		}
	},
};
