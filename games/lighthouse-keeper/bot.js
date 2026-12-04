/**
 * A simple keeper. It sees what a player sees, the danger marks, and turns
 * the lamp to the marked ship with the least time left. It is slow to react
 * and it aims a little off, like a person.
 *
 * The spawner plays every night with a clumsy keeper before sending it,
 * the check tool plays them again with a different one, and ?autoplay=1
 * lets it play the real game.
 */

import { RULES, KINDS } from './rules.js';
import { aim, angleTo } from './sim.js';
import { seeded } from './world.js';

const DEGREE = Math.PI / 180;

/**
 * @param {Object} options
 * @param {number} options.reaction Seconds before it starts toward a new ship.
 * @param {number} options.error    Furthest it aims off, in radians.
 * @param {number} options.hand     Share of the lamp's top speed its hand manages.
 * @param {number} options.seed     For the aiming errors.
 * @return {Object} The keeper. Plain data, so structuredClone() copies it.
 */
export function createBot( { reaction = 0.35, error = 4 * DEGREE, hand = 0.9, seed = 1 } = {} ) {
	return { reaction, error, hand, seed, draws: 0, wanted: null, since: 0, target: null, off: 0, held: 0 };
}

/** Time a ship has before light stops helping; the smaller, the more urgent. */
const slack = ( ship ) => ship.impact - KINDS[ ship.kind ].lead;

/**
 * Moves the lamp for one step.
 *
 * @param {Object} night
 * @param {Object} state
 * @param {Object} bot
 * @param {number} step Seconds.
 */
export function drive( night, state, bot, step = RULES.step ) {
	// Who needs light most. A ship already past saving is let go.
	let pick = null;
	let least = Infinity;
	for ( const ship of state.ships ) {
		if ( ! ship.inDanger || ship.impact < 0.25 ) {
			continue;
		}
		// Stay with the ship in hand unless another is clearly worse off.
		const value = slack( ship ) - ( ship.id === bot.target ? 0.6 : 0 );
		if ( value < least ) {
			least = value;
			pick = ship;
		}
	}

	const wanted = pick ? pick.id : null;
	if ( wanted !== bot.wanted ) {
		bot.wanted = wanted;
		bot.since = state.time;
	}
	if ( wanted !== null && wanted !== bot.target && state.time - bot.since >= bot.reaction ) {
		bot.target = wanted;
		// One aiming error per ship, drawn in a repeatable order.
		const random = seeded( bot.seed * 7919 + bot.draws++ );
		bot.off = ( random() * 2 - 1 ) * bot.error;
	}
	if ( wanted === null ) {
		// Linger on a ship just made safe, as a hand does.
		bot.held += step;
		if ( bot.held > 0.2 ) {
			bot.target = null;
		}
	} else {
		bot.held = 0;
	}

	const ship = state.ships.find( ( item ) => item.id === bot.target );
	if ( ! ship ) {
		return;
	}
	const goal = angleTo( night.world, ship.x, ship.y ) + bot.off;
	// The hand moves the target no faster than it can.
	const most = RULES.beam.maxRate * bot.hand * step;
	const next = state.beam.target + Math.max( -most, Math.min( most, goal - state.beam.target ) );
	aim( state, next );
}
