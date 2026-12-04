/**
 * Pocket Puzzle generator: turns a seed into a layout with a known answer.
 *
 * A layout is built one shot at a time. The balls for a shot are placed, a
 * forgiving shot that sinks exactly those balls is found by sweeping, and the
 * cue ball's resting place becomes the start of the next shot. Balls for
 * later shots must sit untouched through the earlier ones. The solver then
 * looks for a shorter answer; whatever is shortest becomes the stored one.
 *
 * Pure and deterministic: the same seed always gives the same puzzle.
 */

import { HEIGHT, POCKETS, RADIUS, WIDTH, createState, cloneState, isFree } from './physics.js';
import { ballsLeft, countBits, findSolution, isForgiving, playShot, replay, sweep } from './solver.js';

/**
 * Each tier: the most shots an answer may take for a ball count, and the
 * shapes an answer is built around (balls sunk per shot, in any order).
 *
 * In the game the player always gets the shortest answer found plus one shot,
 * and earns a star for matching it.
 */
export const TIERS = {
	easy: {
		limits: { 3: 3 },
		shapes: [ [ 2, 1 ] ],
	},
	medium: {
		limits: { 4: 3, 5: 4 },
		shapes: [ [ 2, 1, 1 ], [ 2, 1, 1, 1 ], [ 2, 2, 1 ] ],
	},
	hard: {
		limits: { 6: 4 },
		shapes: [ [ 2, 2, 1, 1 ] ],
	},
};

export const TIER_NAMES = Object.keys( TIERS );

/**
 * A small seeded generator (mulberry32). Integer math only.
 *
 * @param {number} seed
 * @return {Function} Returns a number from 0 up to 1.
 */
export function seeded( seed ) {
	let state = seed | 0;
	return () => {
		state = ( state + 0x6d2b79f5 ) | 0;
		let value = Math.imul( state ^ ( state >>> 15 ), 1 | state );
		value = ( value + Math.imul( value ^ ( value >>> 7 ), 61 | value ) ) ^ value;
		return ( ( value ^ ( value >>> 14 ) ) >>> 0 ) / 4294967296;
	};
}

// Positions snap to half units, so a layout stores as small whole numbers.
const snap = ( value ) => Math.round( value * 2 ) / 2;

function shuffle( list, random ) {
	const copy = list.slice();
	for ( let index = copy.length - 1; index > 0; index-- ) {
		const other = Math.floor( random() * ( index + 1 ) );
		[ copy[ index ], copy[ other ] ] = [ copy[ other ], copy[ index ] ];
	}
	return copy;
}

// Somewhere on the bed, away from the cushions.
function openSpot( random ) {
	return {
		x: snap( RADIUS + 3 + random() * ( WIDTH - 2 * RADIUS - 6 ) ),
		y: snap( RADIUS + 3 + random() * ( HEIGHT - 2 * RADIUS - 6 ) ),
	};
}

// A ball waiting near a pocket, the kind a passing ball can knock in.
function pocketSpot( random ) {
	const pocket = POCKETS[ Math.floor( random() * POCKETS.length ) ];
	const reach = pocket.r + 3 + random() * 22;
	// Pick a point at that distance, toward the middle of the table, with some spread.
	const towardX = WIDTH / 2 - pocket.x + ( random() - 0.5 ) * 70;
	const towardY = HEIGHT / 2 - pocket.y + ( random() - 0.5 ) * 140;
	const length = Math.sqrt( towardX * towardX + towardY * towardY ) || 1;
	return {
		x: snap( pocket.x + ( towardX / length ) * reach ),
		y: snap( pocket.y + ( towardY / length ) * reach ),
	};
}

// Close beside another ball, for kisses and combinations.
function besideSpot( random, anchor ) {
	const gap = 2 * RADIUS + 1 + random() * 10;
	const dx = random() - 0.5;
	const dy = random() - 0.5;
	const length = Math.sqrt( dx * dx + dy * dy ) || 1;
	return { x: snap( anchor.x + ( dx / length ) * gap ), y: snap( anchor.y + ( dy / length ) * gap ) };
}

/**
 * Builds a puzzle from a seed, or gives up on that seed.
 *
 * @param {number} seed
 * @param {string} tier One of TIER_NAMES.
 * @return {Object|null} { seed, tier, balls, best, solution } or null.
 *                       balls is [ x, y ] pairs in half units, cue ball first.
 */
export function buildPuzzle( seed, tier ) {
	const rules = TIERS[ tier ];
	const random = seeded( seed * 7919 + TIER_NAMES.indexOf( tier ) * 104729 + 1 );
	const shape = shuffle( rules.shapes[ Math.floor( random() * rules.shapes.length ) ], random );
	const total = shape.reduce( ( sum, count ) => sum + count, 0 );
	const limit = rules.limits[ total ];

	// The cue ball starts in open play, toward one end.
	const cue = { x: snap( 20 + random() * 60 ), y: snap( random() < 0.5 ? 25 + random() * 50 : 125 + random() * 50 ) };
	const layout = [ cue ];
	const shots = [];

	for ( const count of shape ) {
		let placed = false;
		for ( let attempt = 0; attempt < 40 && ! placed; attempt++ ) {
			const fresh = [];
			const trial = createState( layout );
			let fits = true;
			for ( let index = 0; index < count && fits; index++ ) {
				let spot;
				const pick = random();
				if ( index > 0 && pick < 0.3 ) {
					spot = besideSpot( random, fresh[ 0 ] );
				} else if ( pick < 0.75 ) {
					spot = pocketSpot( random );
				} else {
					spot = openSpot( random );
				}
				const sofar = createState( [ ...layout, ...fresh ] );
				fits = isFree( sofar, spot.x, spot.y );
				fresh.push( spot );
			}
			if ( ! fits || trial.count === 0 ) {
				continue;
			}

			// Replay the earlier shots with the new balls present: they must stay put.
			const all = [ ...layout, ...fresh ];
			let table = createState( all );
			const work = cloneState( table );
			let undisturbed = true;
			let expected = 1;
			for ( let index = 0; index < shots.length && undisturbed; index++ ) {
				const mask = playShot( table, work, shots[ index ][ 0 ], shots[ index ][ 1 ] );
				let want = 0;
				for ( let ball = 0; ball < shape[ index ]; ball++ ) {
					want |= 1 << ( expected + ball );
				}
				expected += shape[ index ];
				undisturbed = mask === want && isForgiving( table, work, shots[ index ][ 0 ], shots[ index ][ 1 ], mask );
				if ( undisturbed ) {
					playShot( table, work, shots[ index ][ 0 ], shots[ index ][ 1 ] );
					for ( let ball = layout.length; ball < all.length; ball++ ) {
						undisturbed = undisturbed && work.x[ ball ] === all[ ball ].x && work.y[ ball ] === all[ ball ].y;
					}
					table = cloneState( work );
				}
			}
			if ( ! undisturbed ) {
				continue;
			}

			// Now find a forgiving shot that sinks exactly the new balls.
			let want = 0;
			for ( let ball = layout.length; ball < all.length; ball++ ) {
				want |= 1 << ball;
			}
			const candidates = ( sweep( table, work ).get( want ) || [] ).filter( ( shot, index ) => index < 8 && isForgiving( table, work, shot.angle, shot.power, want ) );
			if ( ! candidates.length ) {
				continue;
			}
			const shot = candidates[ Math.floor( random() * Math.min( 3, candidates.length ) ) ];
			shots.push( [ shot.angle, shot.power ] );
			layout.push( ...fresh );
			placed = true;
		}
		if ( ! placed ) {
			return null;
		}
	}

	// Mix up the object balls, so their marks give no hint of the order to sink them in.
	return finishPuzzle( seed, tier, [ cue, ...shuffle( layout.slice( 1 ), random ) ], shots, limit );
}

/**
 * Checks a built layout as a whole, looks for a shorter answer, and decides
 * whether it is worth keeping.
 *
 * @param {number}          seed
 * @param {string}          tier
 * @param {Array}           layout Ball positions, cue ball first.
 * @param {Array<number[]>} built  The answer the layout was built around.
 * @param {number}          limit  The most shots an answer may take.
 * @return {Object|null} The puzzle, or null to discard.
 */
function finishPuzzle( seed, tier, layout, built, limit ) {
	const state = createState( layout );
	const check = replay( state, built, true );
	if ( ! check.cleared || check.scratched || ! check.forgiving ) {
		return null;
	}

	// Is there a quicker way? If it beats the limit by two, the puzzle is too easy.
	let solution = built;
	for ( let shots = built.length - 1; shots >= 1 && shots >= limit - 2; shots-- ) {
		const shorter = findSolution( state, shots );
		if ( ! shorter ) {
			break;
		}
		solution = shorter;
	}
	const best = solution.length;
	if ( best > limit || best < limit - 1 ) {
		return null;
	}

	// An easy table must also clear one ball at a time, so the double is a bonus, not a wall.
	if ( tier === 'easy' && ! findSolution( state, limit, { allow: ( sunk ) => sunk === 1 } ) ) {
		return null;
	}

	const final = replay( state, solution, true );
	if ( ! final.cleared || final.scratched || ! final.forgiving ) {
		return null;
	}
	return {
		seed,
		tier,
		balls: layout.map( ( ball ) => [ ball.x * 2, ball.y * 2 ] ),
		best,
		solution,
		sunk: final.sunk,
	};
}

/**
 * Turns stored ball positions back into table units.
 *
 * @param {Object} puzzle A puzzle from the pack.
 * @return {Array<{x: number, y: number}>}
 */
export function puzzleBalls( puzzle ) {
	return puzzle.balls.map( ( [ x, y ] ) => ( { x: x / 2, y: y / 2 } ) );
}

export { ballsLeft, countBits };
