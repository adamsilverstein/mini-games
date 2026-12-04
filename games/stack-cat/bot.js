/**
 * Bots that play by watching, as a player does. They drive the ?autoplay=1
 * debug mode and the checks. A bot picks a spot to aim at, watches the
 * swinging cat close on it, and taps as it gets there, give or take its
 * timing error.
 */

import { swingPeriod } from './rules.js';
import { STEP, drop, sway, swingX } from './sim.js';

const TURN = Math.PI * 2;
// Seconds a bot looks at a new cat before it may tap: a quick player's pace. The page and the checks use the same.
export const THINK = 0.8;

/**
 * @param {Object}   options
 * @param {string}   options.aim    "top" for the middle of the highest cat, "heed" for the same
 *                                  until the lean warning shows and then its high side, "plan" for
 *                                  that and a look at the cat coming next, "steady" for a spot
 *                                  on it nearer the middle of the cushion, "middle" for the
 *                                  middle of the tower, "wild" for anywhere near it, "beside"
 *                                  for the cushion next to the pile.
 * @param {number}   options.error  Seconds of timing error, each way.
 * @param {number}   options.think  Seconds the bot needs after a cat appears before it can tap.
 * @param {Function} options.random Returns 0 to 1.
 * @return {Function} Call with the run before each step.
 */
export function createBot( { aim = 'top', error = 0, think = THINK, random = () => 0.5 } = {} ) {
	// For the cat on the yarn: when the bot may tap, and how early or late it will be.
	let plan = null;

	return function play( run ) {
		if ( run.phase !== 'swing' || ! run.hanger ) {
			plan = null;
			return;
		}
		if ( plan === null ) {
			plan = { from: run.time + think, late: ( random() * 2 - 1 ) * error, wild: ( random() * 2 - 1 ) * 34, gap: 0, tapAt: null };
		}

		// Where to aim, in the tower's own frame, then where that is on the screen now.
		let x = 0;
		let y = run.reach;
		const highest = run.cats
			.filter( ( cat ) => cat.state === 'asleep' || cat.state === 'awake' )
			.sort( ( a, b ) => b.body.y - a.body.y || a.id - b.id )[ 0 ];
		if ( aim === 'beside' || aim === 'left' ) {
			// On the cushion next to the pile, one side then the other or always the same: a player stalling.
			x = aim === 'left' || run.drops % 2 === 0 ? -36 : 36;
			y = 0;
		} else if ( aim === 'wild' ) {
			x = plan.wild;
		} else if ( highest && aim !== 'middle' ) {
			const { body } = highest;
			x = body.x;
			y = body.y;
			const heeds = aim === 'heed' || aim === 'plan';
			const next = aim === 'plan' ? run.next?.type : '';
			if ( next === 'chonk' && ! run.warned ) {
				// A chonk is coming, and it will sit wherever this cat does: make its seat near the middle.
				const room = body.hw * 0.4;
				x += Math.max( -room, Math.min( room, -body.x ) );
			} else if ( next === 'long' && run.warned && ! run.brink ) {
				// A long cat is coming and will do the rescue: this one can go safely in the middle.
			} else if ( heeds && run.warned ) {
				// As a player does: on the top cat until the warning shows, then on its high side,
				// and well onto it when the tower is at the brink. A long cat can go further out.
				// With a round cat next, which rolls off a leaning tower, the lean must be fixed now.
				const far = run.hanger.type === 'long' ? 0.6 : run.brink || next === 'round' ? 0.55 : 0.45;
				x -= run.arrow * body.hw * far;
			} else if ( aim === 'steady' ) {
				// On the highest cat, but as far back toward the middle of the cushion as is safe.
				const room = body.hw * 0.4;
				x += Math.max( -room, Math.min( room, -body.x ) );
			}
		}
		const reach = run.swingReach - 1;
		const target = Math.max( -reach, Math.min( reach, x + sway( run, y ) ) );

		// How fast the cat is closing on the spot, and how long until it is there.
		const speed = run.swingReach * Math.cos( run.swing ) * ( TURN / swingPeriod( run.peak ) ) - run.lean.speed * y;
		const gap = target - swingX( run );
		const wait = Math.abs( speed ) > 1 ? gap / speed : Infinity;
		const crossed = plan.gap !== 0 && Math.sign( gap ) !== Math.sign( plan.gap );
		plan.gap = gap;
		if ( run.time < plan.from ) {
			return;
		}
		if ( plan.tapAt === null ) {
			// A tap takes effect on the step after it is made, so the bot goes a step and a half early.
			if ( plan.late <= 0 && wait >= 0 && wait - STEP * 1.5 + plan.late <= 0 ) {
				plan.tapAt = run.time;
			} else if ( plan.late > 0 && crossed ) {
				plan.tapAt = run.time + plan.late - STEP * 1.5;
			}
		}
		if ( plan.tapAt !== null && run.time >= plan.tapAt ) {
			drop( run );
			plan = null;
		}
	};
}
