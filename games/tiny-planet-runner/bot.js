/**
 * A bot that plays by the book: it jumps a fixed moment before each low
 * obstacle and ducks a fixed moment before each high one. It drives the title
 * screen demo, the ?autoplay=1 debug mode and the fairness check.
 */

import { RULES, KINDS } from './rules.js';
import { press, release, distanceTo } from './sim.js';

// Seconds before an obstacle's center that the bot acts. The jump lead
// includes the crouch before lift-off.
const JUMP_LEAD = 0.35;
const DUCK_LEAD = 0.42;
// How long the bot's thumb stays down for a jump: a plain tap.
const TAP = 0.08;

/**
 * @param {Object}   options
 * @param {number}   options.jitter Seconds of timing error, each way.
 * @param {Function} options.random Returns 0 to 1; needed when jitter is set.
 * @return {Function} Call with the run before each step.
 */
export function createBot( { jitter = 0, random = () => 0.5 } = {} ) {
	const plans = new WeakMap();
	let letGo = 0;

	return function drive( run ) {
		if ( letGo && run.time >= letGo ) {
			release( run, 'jump' );
			letGo = 0;
		}
		for ( const obstacle of run.obstacles ) {
			if ( ! plans.has( obstacle ) ) {
				plans.set( obstacle, { error: ( random() * 2 - 1 ) * jitter, acted: false, done: false } );
			}
			const plan = plans.get( obstacle );
			if ( plan.done ) {
				continue;
			}
			const distance = distanceTo( run, obstacle );
			const seconds = distance / run.speed;
			if ( obstacle.kind === 'low' ) {
				if ( seconds <= JUMP_LEAD + plan.error ) {
					press( run, 'jump' );
					letGo = run.time + TAP;
					plan.done = true;
				}
			} else if ( ! plan.acted ) {
				if ( seconds <= DUCK_LEAD + plan.error ) {
					press( run, 'duck' );
					plan.acted = true;
				}
			} else if ( distance < -( KINDS.high.half + RULES.halfWidth + 1 ) ) {
				release( run, 'duck' );
				plan.done = true;
			}
		}
	};
}
