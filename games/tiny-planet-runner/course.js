/**
 * Lays out the obstacles for one lap.
 *
 * Fair spacing is a rule of construction, not a filter. Obstacles are placed
 * by time, never by distance, and no two are ever closer than SPACING.minGap
 * seconds. That gap is longer than the worst case between them:
 *
 *   a jump is a 0.05 s crouch and then up to 0.72 s in the air. The latest
 *   press that still clears a low obstacle is 0.24 s before it, so the
 *   landing is at most 0.52 s after it. A high obstacle next starts to
 *   matter 0.21 s before its center (0.74 s in all); a low one next needs
 *   its own press 0.24 s before (0.77 s in all). The floor is 0.85 s.
 *
 * Ducking needs no landing, and a jump cancels a duck, so every other pair
 * is easier than those. Keeping obstacles off the scenery only ever moves
 * one later, which widens a gap. tools/check-course.mjs measures these
 * numbers from the rules and plays thousands of laps with a sloppy bot.
 */

import { lapSeconds, radiusFor, speedFor } from './rules.js';

export const SPACING = Object.freeze( {
	// Hard floor between any two obstacles, in seconds.
	minGap: 0.85,
	// Quiet stretch after the flag, while the planet grows.
	startClear: 1.7,
	// Quiet stretch before the flag.
	endClear: 0.8,
	// World units an obstacle keeps from a tree, a house or the like.
	keepOff: 13,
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
	// Laps 2 to 6 are a touch tighter, so the game finds its pace sooner.
	const trim = lap <= 6 ? 0.85 : 1;
	const least = Math.max( 1.15, ( 2 - 0.1 * ( lap - 1 ) ) * trim );
	const spread = Math.max( 0.4, ( 1 - 0.06 * lap ) * trim );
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
 * @param {number}   lap             The lap being run, from 1.
 * @param {Function} random          Returns 0 to 1.
 * @param {Object}   options
 * @param {boolean}  options.lesson  Make lap 1 the scripted lesson. Without it, lap 1 is laid out like lap 3.
 * @param {number[]} options.blocked Angles of scenery to keep off.
 * @return {{kind: string, look: string, at: number}[]} Obstacles in order;
 *         "at" is seconds of running from the flag.
 */
export function buildCourse( lap, random, { lesson = true, blocked = [] } = {} ) {
	const end = lapSeconds( lap ) - SPACING.endClear;
	const radius = radiusFor( lap );
	const perSecond = speedFor( lap ) / radius;
	const course = [];

	// Moves a time later until it is clear of the scenery. Later only, so a
	// gap can grow but never shrink.
	const clear = ( at ) => {
		for ( let tries = 0; tries <= blocked.length; tries++ ) {
			const near = blocked.find( ( angle ) => Math.abs( angle - at * perSecond ) * radius < SPACING.keepOff );
			if ( near === undefined ) {
				break;
			}
			at = ( near + SPACING.keepOff / radius ) / perSecond + 0.01;
		}
		return at;
	};

	// The first lap is a lesson: two jumps, then one duck, with time to look.
	if ( lap === 1 && lesson ) {
		const first = clear( 2.2 + random() * 0.3 );
		const second = clear( Math.max( 4.2 + random() * 0.3, first + SPACING.minGap ) );
		const third = clear( Math.max( 6.3 + random() * 0.4, second + SPACING.minGap ) );
		course.push( make( 'low', first, random ), make( 'low', second, random ), make( 'high', third, random ) );
		course[ 0 ].look = 'rock';
		course[ 2 ].look = 'bird';
		return course;
	}

	// A returning player's first lap is as busy as lap 3, on the small planet.
	const pace = lap === 1 ? 3 : lap;
	let at = SPACING.startClear + random() * 0.6;
	for ( ;; ) {
		const pattern = pickPattern( pace, random );
		const times = [ clear( at ) ];
		for ( let index = 1; index < pattern.kinds.length; index++ ) {
			times.push( clear( times[ index - 1 ] + SPACING.minGap + random() * 0.12 ) );
		}
		if ( times[ times.length - 1 ] > end ) {
			// A long pattern may not fit where a single obstacle still would.
			if ( times[ 0 ] <= end && course.length === 0 ) {
				course.push( make( 'low', times[ 0 ], random ) );
			}
			break;
		}
		pattern.kinds.forEach( ( kind, index ) => course.push( make( kind, times[ index ], random ) ) );
		at = times[ times.length - 1 ] + restAfter( pace, random );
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

/**
 * Whether every obstacle keeps off the scenery.
 *
 * @param {{at: number}[]} course
 * @param {number}         lap
 * @param {number[]}       blocked Angles of scenery.
 * @return {boolean}
 */
export function keepsOff( course, lap, blocked ) {
	const radius = radiusFor( lap );
	const perSecond = speedFor( lap ) / radius;
	return course.every( ( obstacle ) => blocked.every( ( angle ) => Math.abs( angle - obstacle.at * perSecond ) * radius >= SPACING.keepOff - 1e-6 ) );
}
