/**
 * Lays out the obstacles for one lap.
 *
 * Fair spacing is a rule of construction, not a filter. Obstacles are placed
 * by time, never by distance, and no two are ever closer than SPACING.minGap
 * seconds. That gap is longer than the worst case between them:
 *
 *   the latest jump that still clears a low obstacle leaves 0.19 s before it,
 *   the longest jump is 0.72 s in the air, so the landing is at most 0.53 s
 *   after it; the next obstacle starts to matter 0.21 s before its center.
 *   0.53 + 0.21 = 0.74 s, which leaves 0.11 s to spare in a gap of 0.85 s.
 *
 * Ducking needs no landing, and a jump cancels a duck, so every other pair
 * is easier than that one. tools/check-course.mjs measures these numbers
 * from the rules and plays thousands of laps with a sloppy bot to prove it.
 */

import { lapSeconds } from './rules.js';

export const SPACING = Object.freeze( {
	// Hard floor between any two obstacles, in seconds.
	minGap: 0.85,
	// Quiet stretch after the flag, while the planet grows.
	startClear: 1.7,
	// Quiet stretch before the flag.
	endClear: 0.8,
} );

const LOW_LOOKS = [ 'rock', 'sprout' ];
const HIGH_LOOKS = [ 'bird', 'star' ];

// Each pattern is a run of kinds, the first lap it may appear on, and how
// often it is picked. Obstacles inside a pattern sit close to the floor.
const PATTERNS = [
	{ kinds: [ 'low' ], from: 1, weight: 5 },
	{ kinds: [ 'high' ], from: 1, weight: 3 },
	{ kinds: [ 'low', 'low' ], from: 3, weight: 2 },
	{ kinds: [ 'low', 'high' ], from: 4, weight: 3 },
	{ kinds: [ 'high', 'low' ], from: 6, weight: 2 },
	{ kinds: [ 'low', 'low', 'high' ], from: 9, weight: 1 },
];

const pick = ( list, random ) => list[ Math.floor( random() * list.length ) ];

function pickPattern( lap, random ) {
	const open = PATTERNS.filter( ( pattern ) => lap >= pattern.from );
	let roll = random() * open.reduce( ( sum, pattern ) => sum + pattern.weight, 0 );
	for ( const pattern of open ) {
		roll -= pattern.weight;
		if ( roll < 0 ) {
			return pattern;
		}
	}
	return open[ 0 ];
}

/** Rest between patterns: long on early laps, shorter as the laps go by. */
function restAfter( lap, random ) {
	const least = Math.max( 1.15, 2 - 0.1 * ( lap - 1 ) );
	const spread = Math.max( 0.4, 1 - 0.06 * lap );
	return least + random() * spread;
}

const make = ( kind, at, random ) => ( {
	kind,
	look: pick( kind === 'low' ? LOW_LOOKS : HIGH_LOOKS, random ),
	at,
} );

/**
 * Builds one lap.
 *
 * @param {number}   lap    The lap being run, from 1.
 * @param {Function} random Returns 0 to 1.
 * @return {{kind: string, look: string, at: number}[]} Obstacles in order;
 *         "at" is seconds of running from the flag.
 */
export function buildCourse( lap, random ) {
	const end = lapSeconds( lap ) - SPACING.endClear;
	const course = [];

	// The first lap is a lesson: two jumps, then one duck, with time to look.
	if ( lap === 1 ) {
		course.push( make( 'low', 2.2 + random() * 0.3, random ) );
		course.push( make( 'low', 4.2 + random() * 0.3, random ) );
		course.push( make( 'high', 6.3 + random() * 0.4, random ) );
		course[ 0 ].look = 'rock';
		course[ 2 ].look = 'bird';
		return course;
	}

	let at = SPACING.startClear + random() * 0.6;
	for ( ;; ) {
		const pattern = pickPattern( lap, random );
		const times = [ at ];
		for ( let index = 1; index < pattern.kinds.length; index++ ) {
			times.push( times[ index - 1 ] + SPACING.minGap + random() * 0.12 );
		}
		if ( times[ times.length - 1 ] > end ) {
			// A long pattern may not fit where a single obstacle still would.
			if ( at <= end && course.length === 0 ) {
				course.push( make( 'low', at, random ) );
			}
			break;
		}
		pattern.kinds.forEach( ( kind, index ) => course.push( make( kind, times[ index ], random ) ) );
		at = times[ times.length - 1 ] + restAfter( lap, random );
	}
	return course;
}

/**
 * Whether a course keeps the spacing rules. buildCourse() always does; this
 * is the independent check used by the tool and by the debug hook.
 *
 * @param {{at: number}[]} course
 * @param {number}         lap
 * @return {boolean}
 */
export function isFair( course, lap ) {
	const end = lapSeconds( lap ) - SPACING.endClear;
	return course.every( ( obstacle, index ) => {
		const previous = index ? course[ index - 1 ].at : -Infinity;
		// A hair of tolerance for rounding in the sums above.
		return obstacle.at >= SPACING.startClear && obstacle.at <= end + 1e-9 && obstacle.at - previous >= SPACING.minGap - 1e-9;
	} );
}
