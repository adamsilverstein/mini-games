/**
 * What a level must be to go in the game: the tests tools/find-levels.mjs
 * and tools/shape-levels.mjs pick levels by. check-levels.mjs then proves
 * the same things again, on its own, for whatever proved.js holds; where a
 * test goes by how players made of numbers fare, the demand here is a little
 * stiffer than the check's, so that a level picked on one set of thumbs
 * still passes on another.
 *
 *   - Where the place wants one (levels.js, wantsSwing), it has a swing
 *     rock: one a dead-straight throw reaches from at most TUCKED_FROM other
 *     rocks, and is out of straight reach from at least SWING_SHARE of them.
 *   - It can be finished with no seed wasted, by steady shots only, with
 *     slack to spare (margin 2 or more), and the route flown for real holds
 *     up with the aim and power off (verifyRoute).
 *   - There is something to decide: at two standpoints or more on the route
 *     there are at least two rocks that can be hit steadily.
 *   - No alley is blind. An alley is a place a player can get to that has
 *     no slack: with the moonlets where they are, the level cannot be
 *     finished from it by steady shots within its spare seeds. In the first
 *     garden there are none at all. After it, at most ALLEY_SHARE of the
 *     places a player can get to are alleys. Nowhere does the level begin in
 *     one, and nowhere can the first seed land in one, by any throw the
 *     sling can make. The alleys are written to proved.js, and the game
 *     marks them.
 *   - It is no trap for the eye: the average player, who aims by the dotted
 *     preview and knows nothing else, clears it first try nearly always
 *     (AVERAGE_FIRST), and the last level of all a little less often, so
 *     that the hardest level is there.
 *   - A dead-straight throw at the nearest bare rock blooms at no more than
 *     STRAIGHT of the standpoints that player stands at: the bend is the answer.
 *   - It is as hard as its garden should be: the sloppy player's stars fall
 *     in the band for that garden (SLOPPY_STARS).
 *   - It does not run long: neither the average player nor the sloppy one
 *     takes more seconds over it than a level with that many rocks should
 *     (timeCap), on the mean or in any one sitting, and neither gives it up.
 */

import { MOON } from '../rules.js';
import { wantsSwing, LEVELS_PER_GARDEN } from '../levels.js';
import { createRun } from '../sim.js';
import { solve, verifyRoute, swingRock, firstLandings, plannerFor, maskOf } from '../solver.js';
import { playSittings, straightShare } from './measure.mjs';
import { PROFILES } from '../bot.js';

export const GARDENS = 4;
export const STRAIGHT = 0.5;
export const TUCKED_FROM = 1;
export const SWING_SHARE = 0.5;
export const ALLEY_SHARE = 0.15;
// Sittings cleared first try by the average player, of 16: at least this many, by garden.
const AVERAGE_FIRST = [ 15, 15, 15, 14 ];
const LAST_FIRST = 12;
// The last level of the last garden is the hardest for that player: cleared first try this often, of 32.
const HARDEST = [ 22, 25 ];
// Mean stars for the sloppy player over 16 sittings, played as the game is: from, to.
const SLOPPY_STARS = [ [ 1.7, 3 ], [ 1.7, 2.25 ], [ 1.5, 2 ], [ 1.25, 1.75 ] ];
// Seconds a player looks a level over, at the strip after it, and at the strip on running out: as the check counts them.
const PAUSES = { retry: true, look: 2.5, clear: 2.5, fail: 2 };
// How many throws a rock the two players may take, on the mean, and how far over the mean any one sitting may run.
const THROWS = { average: 1.15, sloppy: 1.7 };
const OVER = { average: 15, sloppy: 30 };
const LAST_ROCKS = 1.5;

/** The most seconds a player may take over a level with this many rocks to bloom, on the mean. */
const timeCap = ( name, bare ) => PAUSES.look + PAUSES.clear + bare * THROWS[ name ] * ( PROFILES[ name ].think + 1.7 );

/** @return {string} Why a level will not do, or '' if it will. */
export function reject( level, garden, index ) {
	const run = createRun( level );
	if ( wantsSwing( garden, index ) && ! swingRock( run, TUCKED_FROM, SWING_SHARE ) ) {
		return 'no swing rock';
	}
	// The most places a level with this many rocks can have: more alleys than its share of
	// those is more than its share of however many it does have, so the solver may stop there.
	const rocks = run.bodies.filter( ( body ) => body.blooms ).length;
	const places = ( ( rocks - 1 ) * 2 ** ( rocks - 2 ) + 1 ) * ( run.moons.length ? MOON.stations : 1 );
	const solved = solve( run, garden === 0 ? 0 : Math.floor( ALLEY_SHARE * places ) );
	if ( solved.tooMany ) {
		return garden === 0 ? 'an alley in the first garden' : 'too many alleys';
	}
	if ( ! solved.solvable ) {
		return 'no steady way through';
	}
	if ( solved.margin < 2 ) {
		return 'too tight';
	}
	if ( solved.forks < 2 ) {
		return 'nothing to decide';
	}
	if ( ! solved.firstSafe ) {
		return 'the first seed can strand';
	}
	if ( garden === 0 ? solved.deadEnds > 0 : solved.deadEnds / solved.states > ALLEY_SHARE ) {
		return garden === 0 ? 'an alley in the first garden' : 'too many alleys';
	}
	const { hopeful } = plannerFor( run );
	const start = maskOf( run );
	for ( const landing of firstLandings( run ) ) {
		if ( ! hopeful( landing, start | ( 1 << landing ), 1 ) ) {
			return 'the first seed can strand';
		}
	}
	const bare = run.bare;
	const average = playSittings( level, 'average', 16, 500, PAUSES );
	// The last level of all is meant to be the hardest: it is held to HARDEST below, and here only to a floor.
	const last = garden === GARDENS - 1 && index === LEVELS_PER_GARDEN - 1;
	if ( average.first < ( last ? LAST_FIRST : AVERAGE_FIRST[ garden ] ) ) {
		return 'a trap for the eye';
	}
	if ( straightShare( average.places ) > STRAIGHT ) {
		return 'straight at the nearest is enough';
	}
	// The last level, being the hardest, is given the time of a level one rock bigger, and twice the run over.
	const cap = timeCap( 'average', bare + ( last ? LAST_ROCKS : 0 ) );
	if ( average.stuck || average.seconds / 16 > cap || Math.max( ...average.times ) > cap + OVER.average * ( last ? 2 : 1 ) ) {
		return 'runs long for the average player';
	}
	const sloppy = playSittings( level, 'sloppy', 16, 900, PAUSES );
	const stars = sloppy.stars / 16;
	if ( stars < SLOPPY_STARS[ garden ][ 0 ] ) {
		return 'too hard for its garden';
	}
	if ( stars > SLOPPY_STARS[ garden ][ 1 ] ) {
		return 'too easy for its garden';
	}
	if ( sloppy.stuck || sloppy.seconds / 16 > timeCap( 'sloppy', bare ) || Math.max( ...sloppy.times ) > timeCap( 'sloppy', bare ) + OVER.sloppy ) {
		return 'runs long for the sloppy player';
	}
	if ( last ) {
		// Twice over, on thumbs of different luck: the check has thumbs of its own.
		for ( const luck of [ 1300, 2600 ] ) {
			const more = playSittings( level, 'average', 32, luck, PAUSES ).first;
			if ( more < HARDEST[ 0 ] || more > HARDEST[ 1 ] ) {
				return 'not the hardest level';
			}
		}
	}
	if ( verifyRoute( level, solved.route ).length ) {
		return 'route fails when flown';
	}
	return '';
}

