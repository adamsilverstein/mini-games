/**
 * Pocket Puzzle solver: searches over aim and power for a way to clear a
 * table. Pure, like the physics it drives. It is used offline to build and
 * check the puzzle pack; the game itself only replays stored answers.
 *
 * A shot only counts if it is forgiving: the same balls must drop when the
 * aim is a quarter of a degree off either way or the power one notch off.
 * That keeps answers findable by a thumb rather than by luck.
 */

import { ANGLES, POWERS, STEPS_PER_SECOND, cloneState, copyState, step, strike, wrapAngle } from './physics.js';

/** The sweep tries every half degree at these strengths. */
export const SWEEP_STEP = 4;
export const SWEEP_POWERS = [ 5, 8, 11, 14, 17, 20 ];

const SWEEP_ANGLES = ANGLES / SWEEP_STEP;
const MAX_STEPS = STEPS_PER_SECOND * 20;

/**
 * Plays one shot from a state into a scratch state.
 *
 * @param {Object} base  The table before the shot, left untouched.
 * @param {Object} work  Receives the table after the shot.
 * @param {number} angle
 * @param {number} power
 * @return {number} Bit i set for each ball i that dropped, or -1 for a scratch.
 */
export function playShot( base, work, angle, power ) {
	copyState( base, work );
	strike( work, angle, power );
	for ( let steps = 0; steps < MAX_STEPS; steps++ ) {
		const moving = step( work );
		if ( ! work.on[ 0 ] ) {
			return -1;
		}
		if ( ! moving ) {
			break;
		}
	}
	return work.potted;
}

/**
 * @param {Object} base
 * @param {Object} work
 * @param {number} angle
 * @param {number} power
 * @param {number} mask  What the shot should sink.
 * @return {boolean} Whether near misses of the aim and power sink the same balls.
 */
export function isForgiving( base, work, angle, power, mask ) {
	for ( const turn of [ -1, 1, -2, 2 ] ) {
		if ( playShot( base, work, wrapAngle( angle + turn ), power ) !== mask ) {
			return false;
		}
	}
	for ( const notch of [ -1, 1 ] ) {
		const other = power + notch;
		if ( other >= 1 && other <= POWERS && playShot( base, work, angle, other ) !== mask ) {
			return false;
		}
	}
	return true;
}

/**
 * Tries every direction at several strengths and groups the shots that sink
 * something by what they sink.
 *
 * @param {Object} base
 * @param {Object} work
 * @return {Map<number, Array<{angle: number, power: number, run: number}>>}
 *         Mask to candidate shots, widest window first. Not yet checked with isForgiving().
 */
export function sweep( base, work ) {
	const groups = new Map();
	const masks = new Int32Array( SWEEP_ANGLES );
	for ( const power of SWEEP_POWERS ) {
		for ( let index = 0; index < SWEEP_ANGLES; index++ ) {
			masks[ index ] = playShot( base, work, index * SWEEP_STEP, power );
		}
		// Start scanning at a boundary so a run that wraps past zero stays whole.
		let start = 0;
		while ( start < SWEEP_ANGLES && masks[ start ] === masks[ ( start + SWEEP_ANGLES - 1 ) % SWEEP_ANGLES ] ) {
			start++;
		}
		if ( start === SWEEP_ANGLES ) {
			continue; // Every direction does the same thing, which is nothing useful.
		}
		let index = 0;
		while ( index < SWEEP_ANGLES ) {
			const at = ( start + index ) % SWEEP_ANGLES;
			const mask = masks[ at ];
			let run = 1;
			while ( index + run < SWEEP_ANGLES && masks[ ( start + index + run ) % SWEEP_ANGLES ] === mask ) {
				run++;
			}
			if ( mask > 0 ) {
				const middle = ( at + ( ( run - 1 ) >> 1 ) ) % SWEEP_ANGLES;
				if ( ! groups.has( mask ) ) {
					groups.set( mask, [] );
				}
				groups.get( mask ).push( { angle: middle * SWEEP_STEP, power, run } );
			}
			index += run;
		}
	}
	for ( const list of groups.values() ) {
		list.sort( ( a, b ) => b.run - a.run || a.power - b.power || a.angle - b.angle );
	}
	return groups;
}

/**
 * @param {number} mask
 * @return {number} How many bits are set.
 */
export function countBits( mask ) {
	let count = 0;
	for ( let bits = mask; bits; bits &= bits - 1 ) {
		count++;
	}
	return count;
}

/**
 * @param {Object} state
 * @return {number} Object balls still on the table.
 */
export function ballsLeft( state ) {
	let left = 0;
	for ( let index = 1; index < state.count; index++ ) {
		left += state.on[ index ];
	}
	return left;
}

/**
 * Looks for a way to clear the table in a given number of shots.
 *
 * @param {Object}   state            The table, left untouched.
 * @param {number}   shots            Shots allowed.
 * @param {Object}   options
 * @param {number}   options.perGroup Forgiving shots to follow up for each set of balls sunk.
 * @param {number}   options.maxPot   The most balls one shot is assumed able to sink, for pruning.
 * @param {Function} options.allow    Optional filter on the number of balls a shot sinks.
 * @return {Array<number[]>|null} Shots as [ angle, power ] pairs, or null.
 */
export function findSolution( state, shots, { perGroup = 2, maxPot = 3, allow } = {} ) {
	const work = cloneState( state );

	const search = ( table, left ) => {
		const remaining = ballsLeft( table );
		if ( remaining === 0 ) {
			return [];
		}
		if ( left === 0 || remaining > left * maxPot ) {
			return null;
		}
		const groups = sweep( table, work );
		const masks = [ ...groups.keys() ].sort( ( a, b ) => countBits( b ) - countBits( a ) || a - b );
		for ( const mask of masks ) {
			const sunk = countBits( mask );
			if ( remaining - sunk > ( left - 1 ) * maxPot || ( allow && ! allow( sunk ) ) ) {
				continue;
			}
			let followed = 0;
			for ( const shot of groups.get( mask ) ) {
				if ( followed >= perGroup ) {
					break;
				}
				if ( ! isForgiving( table, work, shot.angle, shot.power, mask ) ) {
					continue;
				}
				followed++;
				playShot( table, work, shot.angle, shot.power );
				const rest = search( cloneState( work ), left - 1 );
				if ( rest ) {
					return [ [ shot.angle, shot.power ], ...rest ];
				}
			}
		}
		return null;
	};

	return search( state, shots );
}

/**
 * Replays a list of shots.
 *
 * @param {Object}          state     The table, left untouched.
 * @param {Array<number[]>} shots     [ angle, power ] pairs.
 * @param {boolean}         forgiving Also require every shot to pass isForgiving().
 * @return {{cleared: boolean, scratched: boolean, forgiving: boolean, sunk: number[]}}
 */
export function replay( state, shots, forgiving = false ) {
	let table = cloneState( state );
	const work = cloneState( state );
	const result = { cleared: false, scratched: false, forgiving: true, sunk: [] };
	for ( const [ angle, power ] of shots ) {
		const mask = playShot( table, work, angle, power );
		if ( mask < 0 ) {
			result.scratched = true;
			return result;
		}
		result.sunk.push( countBits( mask ) );
		const after = cloneState( work );
		if ( forgiving && ! isForgiving( table, work, angle, power, mask ) ) {
			result.forgiving = false;
		}
		table = after;
	}
	result.cleared = ballsLeft( table ) === 0;
	return result;
}
