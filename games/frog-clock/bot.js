/**
 * Players made of numbers, for the fairness check and for ?autoplay=1.
 *
 * A bot sees only what look() gives it, which is what a person sees: where
 * the hands are and which way each is going, and the flies on the face. It
 * never reads the plan, so it does not know when a hand will turn back or
 * when a fly will leave. What it does with what it sees is a model:
 *
 *   noise    how far off, in degrees, it judges where a hand is
 *   margin   how much room, in degrees, it wants between a hand and its tongue
 *   react    seconds between deciding to tap and the tap landing
 *   foresee  how much of a hand's travel, in that time and through the
 *            flick, it allows for: none of it is a player who aims at where
 *            the hand is, all of it one who aims at where it will be
 *   pace     seconds it rests between flicks
 *   aim      how far off, in degrees, its tap lands
 *   wasp     how often it takes a wasp for a fly
 *   glow     how often it waits for a firefly to glow
 *   lead     how much of a dragonfly's travel it leads the tap by
 *   patience how often it waits for the hand to clear a golden fly
 *   blind    it never looks at the hands at all
 *
 * The profiles are assumptions about people, not measurements of them.
 */

import { DEG, TONGUE, FLICK, FLIES, rng, wrap } from './rules.js';
import { look, fire } from './sim.js';

const FLAWLESS = { noise: 0, margin: 0.3, react: 0, foresee: 1, pace: 0, aim: 0, wasp: 0, glow: 1, lead: 1, patience: 1 };

export const PROFILES = {
	// Never touches the screen.
	never: { taps: false },
	// Taps whatever lands, as it lands, and never looks at the hands.
	masher: { ...FLAWLESS, blind: true, react: 0.2, pace: 0.25, aim: 3, glow: 0 },
	// Slow to tap, a poor judge of the hands, and easily fooled.
	sloppy: { noise: 7, margin: 4, react: 0.33, foresee: 0.35, pace: 0.9, aim: 4, wasp: 0.25, glow: 0.5, lead: 0.3, patience: 0.4 },
	// The player the game is built around.
	average: { noise: 4, margin: 7, react: 0.26, foresee: 0.8, pace: 0.6, aim: 3, wasp: 0.07, glow: 0.85, lead: 0.7, patience: 0.75 },
	// Quick, and reads the hands well.
	sharp: { noise: 1.8, margin: 3, react: 0.2, foresee: 0.97, pace: 0.3, aim: 1.5, wasp: 0.01, glow: 0.98, lead: 0.95, patience: 0.95 },
	// Sees exactly and taps at once: what every session must allow.
	perfect: { ...FLAWLESS },
	// Sees exactly, but takes its time between flicks.
	patient: { ...FLAWLESS, pace: 1.4 },
	// Sees exactly, but goes for a golden fly the moment it lands.
	greedy: { ...FLAWLESS, patience: 0 },
	// Sees exactly, and eats everything, wasps too.
	glutton: { ...FLAWLESS, wasp: 1 },
	// Sees exactly, but taps a dragonfly where it is, not where it is going.
	chaser: { ...FLAWLESS, lead: -0.6 },
	// Sees exactly, but does not wait for a firefly to glow.
	moth: { ...FLAWLESS, glow: 0 },
};

const WORTH = { golden: 4, dragon: 3, firefly: 2, house: 1, wasp: 0 };

/**
 * @param {string|Object} profile A name from PROFILES, or a profile.
 * @param {number}        seed
 * @return {Object} The bot.
 */
export function createBot( profile, seed = 1 ) {
	const traits = { taps: true, ...( typeof profile === 'string' ? PROFILES[ profile ] : profile ) };
	return {
		traits,
		random: rng( Math.imul( seed | 0, 31 ) + 17 ),
		// The tap on its way: { at, angle }.
		pending: null,
		nextAt: 0,
		// What it has made up its mind about, by fly: whether a wasp fooled it, whether it will wait.
		minds: new Map(),
		// When each firefly it is watching last lit up.
		glows: new Map(),
		// How fast the second hand was going when it last moved.
		sweep: 0,
	};
}

/** About a bell curve, one wide. */
const bell = ( random ) => ( random() + random() + random() + random() - 2 ) * 1.73;

/**
 * Lets the bot look, and tap if it is time to. Call once before each step.
 *
 * @param {Object} bot
 * @param {Object} run
 */
export function drive( bot, run ) {
	const { traits, random } = bot;
	if ( ! traits.taps || run.phase === 'over' ) {
		return;
	}
	const seen = look( run );
	for ( const fly of seen.flies ) {
		if ( fly.type === 'firefly' ) {
			// A glow it saw begin is one it can time; one that was already lit when it looked might end at any moment.
			const glow = bot.glows.get( fly.id );
			if ( ! glow ) {
				bot.glows.set( fly.id, { lit: fly.lit, since: seen.tick, timed: false } );
			} else if ( glow.lit !== fly.lit ) {
				bot.glows.set( fly.id, { lit: fly.lit, since: seen.tick, timed: true } );
			}
		}
	}
	const second = seen.hands[ seen.hands.length - 1 ];
	if ( second.speed !== 0 ) {
		bot.sweep = Math.abs( second.speed );
	}
	if ( bot.pending ) {
		if ( seen.tick >= bot.pending.at && ! seen.dazed ) {
			fire( run, bot.pending.angle );
			bot.pending = null;
			bot.nextAt = seen.tick + FLICK + Math.round( traits.pace * 60 );
		}
		return;
	}
	if ( seen.dazed || seen.tongue || seen.tick < bot.nextAt ) {
		return;
	}
	const delay = Math.round( traits.react * 60 );
	const wanted = seen.flies
		.filter( ( fly ) => fly.landed )
		.sort( ( one, two ) => WORTH[ two.type ] - WORTH[ one.type ] || Number( two.restless ) - Number( one.restless ) || one.id - two.id );
	for ( const fly of wanted ) {
		if ( ! bot.minds.has( fly.id ) ) {
			bot.minds.set( fly.id, { fooled: random() < traits.wasp, waits: random() < ( fly.type === 'golden' ? traits.patience : traits.glow ) } );
		}
		const mind = bot.minds.get( fly.id );
		if ( fly.type === 'wasp' && ! mind.fooled ) {
			continue;
		}
		if ( fly.type === 'firefly' && mind.waits ) {
			// Only when it glows, and has glowed for little enough that it will still glow when the tongue gets there.
			const glow = bot.glows.get( fly.id );
			if ( ! fly.lit || ! glow.timed || seen.tick - glow.since + delay + TONGUE.extend > FLIES.firefly.lit - 3 ) {
				continue;
			}
		}
		const angle = fly.angle + fly.speed * ( delay + TONGUE.extend ) * traits.lead;
		// A dragonfly passing something that sits still is left until it is past: a tap that near would be taken for the other.
		if ( fly.speed && ! traits.blind && seen.flies.some( ( other ) => ! other.speed && Math.abs( wrap( other.angle - angle ) ) < 20 * DEG ) ) {
			continue;
		}
		const safe = traits.blind || seen.hands.every( ( hand ) => {
			if ( fly.type === 'golden' && ! mind.waits && hand.name === 'minute' ) {
				return true;
			}
			const from = wrap( hand.angle + bell( random ) * traits.noise * DEG - angle );
			const room = hand.block + traits.margin * DEG;
			let low;
			let high;
			if ( hand.name === 'second' && hand.speed === 0 ) {
				// Halted: it may set off either way, so allow for both.
				const reach = bot.sweep * ( delay + FLICK ) * traits.foresee;
				low = from - reach;
				high = from + reach;
			} else {
				const start = from + hand.speed * delay * traits.foresee;
				const end = start + hand.speed * FLICK * traits.foresee;
				low = Math.min( from, start, end );
				high = Math.max( from, start, end );
				if ( traits.foresee >= 1 ) {
					low = Math.min( start, end );
					high = Math.max( start, end );
				}
			}
			return ! ( low < room && high > -room );
		} );
		if ( ! safe ) {
			continue;
		}
		bot.pending = { at: seen.tick + delay, angle: angle + bell( random ) * traits.aim * DEG };
		if ( delay === 0 ) {
			fire( run, bot.pending.angle );
			bot.pending = null;
			bot.nextAt = seen.tick + FLICK + Math.round( traits.pace * 60 );
		}
		return;
	}
}
