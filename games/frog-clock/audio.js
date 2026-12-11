/**
 * The clock's sounds, all very low key: sine and triangle waves, never
 * louder than 0.05 with everything sounding at once counted, one or two
 * short notes per event. Nothing loops and there is no music: the tick of
 * the second hand is the only thing heard all the time, it is the quietest
 * sound in the game, and it has a switch of its own in the pause dialog.
 * Everything obeys the shared mute and goes through one mixer, so that
 * sounds landing together are kept to the same limit. Nothing here tells
 * the player anything the screen does not.
 *
 * The clock is the instrument. The second hand ticks as it passes each
 * numeral, so the tick is as fast as the hand, and it stops when the hand
 * halts to turn back. Each catch in a row plays the next note up a five
 * note scale, so a good run climbs.
 */

import { isMuted } from '../../design-system/sfx.js';

/*
 * The notes a row of catches climbs: two octaves of a five note scale from
 * C5, which a phone's speaker plays well and in which no two notes clash.
 */
export const NOTES = [ 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760 ];

/*
 * Each sound is a list of notes: a frequency, then what a note takes. No
 * sound's notes may add up to more than 0.05 at any instant, which the
 * fairness check works out from this table.
 */
export const SOUNDS = {
	// The second hand passing a numeral: a tick, then a tock a little lower.
	tick: [ [ 1760, { duration: 0.018, volume: 0.007 } ] ],
	tock: [ [ 1320, { duration: 0.018, volume: 0.007 } ] ],
	// The tongue going out: a quick wet "thwip", two notes up.
	thwip: [
		[ 620, { duration: 0.03, volume: 0.012 } ],
		[ 990, { delay: 0.025, duration: 0.035, volume: 0.012 } ],
	],
	// The tongue came back with nothing.
	miss: [ [ 233, { wave: 'sine', duration: 0.05, volume: 0.012 } ] ],
	// A hand on the tongue: two notes down, a comic "boing".
	pinch: [
		[ 370, { wave: 'sine', duration: 0.1, volume: 0.028 } ],
		[ 220, { wave: 'sine', delay: 0.09, duration: 0.2, volume: 0.028 } ],
	],
	// A wasp lands: a low double buzz, nothing like a fly.
	buzz: [
		[ 147, { duration: 0.05, volume: 0.014 } ],
		[ 139, { delay: 0.07, duration: 0.05, volume: 0.014 } ],
	],
	// Stung: the buzz, louder, and a third note down.
	sting: [
		[ 185, { duration: 0.06, volume: 0.026 } ],
		[ 175, { delay: 0.07, duration: 0.06, volume: 0.026 } ],
		[ 131, { wave: 'sine', delay: 0.14, duration: 0.16, volume: 0.026 } ],
	],
	// A golden fly lands: two high notes.
	glint: [
		[ 1568, { wave: 'sine', duration: 0.06, volume: 0.014 } ],
		[ 2093, { wave: 'sine', delay: 0.07, duration: 0.1, volume: 0.014 } ],
	],
	// A close shave, over the note of the catch.
	close: [ [ 2093, { wave: 'sine', delay: 0.12, duration: 0.1, volume: 0.016 } ] ],
	// The multiplier steps up.
	step: [ [ 2349, { wave: 'sine', delay: 0.2, duration: 0.1, volume: 0.016 } ] ],
	// The second hand halts, and sets off the other way.
	halt: [ [ 131, { duration: 0.05, volume: 0.02 } ] ],
	reverse: [
		[ 392, { duration: 0.04, volume: 0.014 } ],
		[ 330, { delay: 0.05, duration: 0.05, volume: 0.014 } ],
	],
	// The clock strikes: two soft bells, the second begun as the first dies.
	chime: [
		[ 784, { wave: 'sine', duration: 0.3, volume: 0.03 } ],
		[ 587, { wave: 'sine', delay: 0.28, duration: 0.4, volume: 0.03 } ],
	],
	// A life comes back.
	mend: [
		[ 659, { wave: 'sine', duration: 0.08, volume: 0.02 } ],
		[ 880, { wave: 'sine', delay: 0.08, duration: 0.12, volume: 0.02 } ],
	],
	// Twelve o'clock: three notes up, each begun as the last dies.
	twelve: [
		[ 523, { wave: 'sine', duration: 0.12, volume: 0.03 } ],
		[ 659, { wave: 'sine', delay: 0.11, duration: 0.12, volume: 0.03 } ],
		[ 784, { wave: 'sine', delay: 0.22, duration: 0.2, volume: 0.03 } ],
	],
	// Three lives gone: two notes down, the second begun as the first dies.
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

/**
 * The notes of a catch: the next note of the scale for each catch in the
 * row, and a soft gulp under it.
 *
 * @param {number} combo How many catches in a row this one makes.
 * @return {Array} Notes as in SOUNDS.
 */
export function gulpNotes( combo ) {
	return [
		[ NOTES[ Math.max( 0, Math.min( NOTES.length, combo ) - 1 ) ], { duration: 0.1, volume: 0.022 } ],
		[ 175, { wave: 'sine', delay: 0.02, duration: 0.06, volume: 0.012 } ],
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
	first: [ 'gulp' ],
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
 * comes first, the note of a catch, is played whole, and what is already
 * sounding is turned down under it instead.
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
 * that it can keep hold of each one and turn it down when a catch needs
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

/**
 * What a thing that happens on the clock sounds like. The page plays what
 * this gives, and the fairness check adds the same notes up, so what is
 * checked is what is heard.
 *
 * @param {Object}  event   From the run.
 * @param {boolean} ticking Whether the second hand's tick is on.
 * @return {Array} Sounds to play at once: { name, notes, first }, where a first sound is never turned down.
 */
export function heard( event, ticking = true ) {
	const named = ( name ) => ( { name, notes: SOUNDS[ name ], first: false } );
	switch ( event.type ) {
		case 'land':
			return event.fly.type === 'wasp' ? [ named( 'buzz' ) ] : event.fly.type === 'golden' ? [ named( 'glint' ) ] : [];
		case 'tick':
			return ticking ? [ named( event.beat % 2 ? 'tock' : 'tick' ) ] : [];
		case 'fire':
			return [ named( 'thwip' ) ];
		case 'gulp':
			return [ { name: 'gulp', notes: gulpNotes( event.combo ), first: MIX.first.includes( 'gulp' ) }, ...( event.close ? [ named( 'close' ) ] : [] ), ...( event.next > event.times ? [ named( 'step' ) ] : [] ) ];
		case 'miss':
		case 'pinch':
		case 'sting':
		case 'halt':
		case 'reverse':
		case 'chime':
		case 'mend':
			return [ named( event.type ) ];
		case 'over':
			return event.why === 'twelve' ? [ named( 'twelve' ) ] : [];
	}
	return [];
}

const TICK_KEY = 'mg-frog-clock-tick';
let ticking = true;
try {
	ticking = localStorage.getItem( TICK_KEY ) !== '0';
} catch {}

export const sound = {
	...Object.fromEntries( Object.keys( SOUNDS ).map( ( name ) => [ name, () => play( name ) ] ) ),
	/** Whatever a thing that happens on the clock sounds like. */
	event: ( event ) => heard( event, ticking ).forEach( ( each ) => send( each.notes, each.first ) ),
	/** Whether anything has been played yet: there is no audio context before the first sound. */
	awake: () => Boolean( context ),
};

export const ticks = {
	isOn: () => ticking,
	setOn( value ) {
		ticking = Boolean( value );
		try {
			localStorage.setItem( TICK_KEY, ticking ? '1' : '0' );
		} catch {}
	},
};
