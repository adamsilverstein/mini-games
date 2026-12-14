/**
 * Players made of numbers, for the fairness check, for ?autoplay=1 and for
 * the robot that plays the real page.
 *
 * A bot sees what look() gives it, which is what is on the screen: the
 * ball and the slope ahead of it, as far as the top of the smallest
 * phone. Every so often it tries out a handful of places to steer to,
 * rolling a copy of the ball a little way ahead for each with the real
 * physics, and steers to the one that went best. It is a model of a
 * person:
 *
 *   every   seconds between one decision and the next: how often it looks
 *   horizon how far ahead it looks, in seconds of rolling
 *   noise   how far off its thumb is from where it meant, in units
 *   hand    the fastest its thumb moves across, in units a second
 *   choices how many places across it considers
 *   greed   how much it wants to grow
 *   fear    how much it minds a knock
 *   berth   how wide a berth it likes to give a rock or a tree, in units
 *
 * The profiles are assumptions about people, not measurements of them.
 */

import { STEP, COURSE, BALL, rng, clamp } from './rules.js';
import { stepBall, copyBall, aim, AHEAD } from './sim.js';

// Set by the check, to see that it notices a bot that sees past the screen.
export const SIGHT = { limited: true };

const AVERAGE = { every: 0.24, horizon: 1.1, noise: 6, hand: 300, choices: 9, greed: 0.8, fear: 1, berth: 6 };

export const PROFILES = {
	// Never touches the screen.
	never: { hands: false },
	// Slow to look, a short way ahead, and an unsure thumb.
	sloppy: { every: 0.3, horizon: 0.8, noise: 9, hand: 200, choices: 7, greed: 1, fear: 1, berth: 3 },
	// The player the game is built around.
	average: { ...AVERAGE },
	// Quick eyes, a long look ahead and a steady thumb.
	sharp: { every: 0.1, horizon: 1.1, noise: 1.5, hand: 500, choices: 15, greed: 1, fear: 1.2, berth: 5 },
	// An average player who goes for every patch of powder and hardly minds a knock.
	greedy: { ...AVERAGE, greed: 3.2, fear: 1, berth: 2 },
	// An average player who keeps clear of everything and does not care about growing.
	timid: { ...AVERAGE, greed: 0, fear: 2.5, berth: 12 },
	// Sweeps from bank to bank and back, looking at nothing.
	wild: { wild: true },
};

/**
 * @param {string|Object} profile A name from PROFILES, or a profile.
 * @param {number}        seed
 * @return {Object} The bot.
 */
export function createBot( profile, seed = 1 ) {
	return {
		profile: typeof profile === 'string' ? PROFILES[ profile ] : profile,
		roll: rng( ( seed * 2654435761 + 99 ) >>> 0 ),
		// Seconds to its next decision, where it means to steer, and where its thumb is now.
		wait: 0,
		want: null,
		thumb: null,
	};
}

/**
 * How well steering to a place across would go, rolled out on a copy of the ball.
 *
 * @return {number} Higher is better.
 */
export function tryOut( run, target, profile, steps ) {
	const ball = copyBall( run.ball );
	const taken = new Map( run.taken );
	const events = [];
	const start = ball.size;
	// It knows only what was on the smallest screen when it decided, which shows that far ahead of the ball's front.
	const probe = { clear: Infinity, seen: SIGHT.limited ? run.ball.s + run.ball.size / 2 + AHEAD : Infinity };
	let value = 0;
	let time = run.time;
	for ( let step = 0; step < steps; step++ ) {
		time += STEP;
		stepBall( ball, run.plan, target, time, taken, events, probe );
		if ( ball.broke ) {
			return -1e6 + step;
		}
	}
	for ( const event of events ) {
		switch ( event.type ) {
			case 'hit':
				// A knock costs what it takes, and more for a ball that is nearly too small to hold together.
				value -= profile.fear * ( 60 + 4 * event.was + ( event.size < BALL.fragile + 2 ? 400 : 0 ) ) * ( run.avalanche ? 3 : 1 );
				break;
			case 'blocked':
				value -= 120 * profile.fear * ( run.avalanche ? 2 : 1 );
				break;
			case 'fell':
				value -= 50 * ( run.avalanche ? 2 : 1 );
				break;
			case 'bump':
				value -= 25;
				break;
			case 'pickup':
			case 'smash':
			case 'landing':
				value += event.worth * 0.8;
				break;
			case 'regain':
				value += event.give * 14 * profile.greed;
				break;
		}
	}
	value += profile.greed * ( ball.size - start ) * 14;
	// A close shave is worth avoiding, as its thumb is never quite where it means: more so for a careful player.
	if ( probe.clear < profile.berth ) {
		value -= profile.fear * 40 * ( profile.berth - Math.max( 0, probe.clear ) ) / profile.berth;
	}
	return value;
}

/**
 * Steers, as a thumb would. Call once a step, before advance().
 *
 * @param {Object} bot
 * @param {Object} run
 */
export function drive( bot, run ) {
	const { profile } = bot;
	if ( profile.hands === false || run.over ) {
		return;
	}
	const { ball } = run;
	if ( profile.wild ) {
		const sweep = COURSE.width / 2 + Math.sin( run.time * 1.3 ) * COURSE.width * 0.45;
		aim( run, sweep );
		return;
	}
	bot.thumb ??= ball.x;
	bot.wait -= STEP;
	if ( bot.wait <= 0 ) {
		bot.wait = profile.every;
		const steps = Math.round( profile.horizon / STEP );
		const radius = ball.size / 2;
		const low = COURSE.bank + radius;
		const high = COURSE.width - COURSE.bank - radius;
		const places = [ bot.want ?? ball.x, ball.x ];
		for ( let index = 0; index < profile.choices; index++ ) {
			places.push( low + ( ( high - low ) * index ) / ( profile.choices - 1 ) );
		}
		let best = -Infinity;
		let chosen = ball.x;
		for ( const place of places ) {
			// A small preference for keeping on as it is, so it does not dither between two that are as good.
			const value = tryOut( run, place, profile, steps ) - Math.abs( place - ( bot.want ?? ball.x ) ) * 0.08;
			if ( value > best ) {
				best = value;
				chosen = place;
			}
		}
		// Its thumb is never quite where it meant.
		const wobble = ( bot.roll() + bot.roll() + bot.roll() - 1.5 ) * 2 * profile.noise;
		bot.want = clamp( chosen + wobble, COURSE.bank, COURSE.width - COURSE.bank );
	}
	const most = profile.hand * STEP;
	bot.thumb += clamp( bot.want - bot.thumb, -most, most );
	aim( run, bot.thumb );
}
