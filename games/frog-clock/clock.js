/**
 * The clock's three hands, as a function of time and nothing else. Where
 * each hand is at any tick is fixed by the seed before the session starts:
 * nothing the player does moves a hand. That is what lets the plan promise
 * that every fly can be reached, and lets a check ask the same question
 * the game does.
 *
 * The minute hand goes once round in each hour and rests on twelve while
 * the clock strikes. The hour hand creeps from one numeral to the next.
 * The second hand sweeps at the round's speed, and in the last round it
 * halts and turns back on each quarter.
 */

import { TAU, SESSION, ROUND, HANDS, SECOND, blockAngle, wrap, rng } from './rules.js';

/**
 * @param {number} seed
 * @param {string} sabotage A rule to break on purpose, for the checks.
 * @return {Object} The clock: where the second hand turns, and how wide a slice each hand blocks.
 */
export function createClock( seed = 1, sabotage = '' ) {
	const random = rng( Math.imul( seed | 0, 40503 ) + 7 );
	const turns = [];
	let angle = random() * TAU;
	let from = 0;
	let speed = 0;
	// From this tick the second hand turns at this speed: zero while it is halted.
	const turn = ( at, next ) => {
		angle += speed * ( at - from );
		from = at;
		speed = next;
		turns.push( { from: at, angle, speed: next } );
	};
	for ( let round = 0; round < SESSION.rounds; round++ ) {
		const start = round * ROUND;
		let going = SECOND.speed[ sabotage === 'steady' ? 0 : round ];
		turn( start, going );
		for ( const at of sabotage === 'still' ? [] : SECOND.reverse[ round ] ) {
			going = -going;
			if ( sabotage === 'lurch' ) {
				turn( start + at, going );
			} else {
				turn( start + at, 0 );
				turn( start + at + SECOND.halt, going );
			}
		}
	}
	return {
		seed,
		sabotage,
		turns,
		// How near each hand's middle may come to the tongue's, in angle, before they touch.
		block: HANDS.map( ( hand ) => blockAngle( hand ) * ( sabotage === 'fat' && hand.name === 'second' ? 3 : 1 ) ),
	};
}

/** @return {Object} The stretch of the second hand's travel that holds this tick: { from, angle, speed }. */
export function turnAt( clock, tick ) {
	let found = clock.turns[ 0 ];
	for ( const each of clock.turns ) {
		if ( each.from > tick ) {
			break;
		}
		found = each;
	}
	return found;
}

/**
 * Where the hands are.
 *
 * @param {Object} clock
 * @param {number} tick  May fall between two ticks, for drawing.
 * @return {number[]} The angle of the hour, minute and second hands, as in HANDS.
 */
export function handAngles( clock, tick ) {
	const round = Math.max( 0, Math.min( SESSION.rounds - 1, Math.floor( tick / ROUND ) ) );
	const share = clock.sabotage === 'stuck' ? 0 : Math.max( 0, Math.min( 1, ( tick - round * ROUND ) / SESSION.hour ) );
	const turn = turnAt( clock, tick );
	return [ ( ( SESSION.firstHour + round + share ) * TAU ) / 12, share * TAU, turn.angle + turn.speed * ( tick - turn.from ) ];
}

/**
 * Whether a hand touches the tongue at any moment of one tick. A hand moves
 * at one speed through a tick, so the angle between it and the tongue runs
 * straight from where it starts to where it ends, and the two touch if any
 * part of that run is inside the hand's slice: the whole sweep is tested,
 * not the two ends of it.
 *
 * @param {Object} clock
 * @param {number} tick  The tick that is about to pass.
 * @param {number} angle Where the tongue points.
 * @return {{hand: number, clear: number}} The hand that touches, by its place in HANDS, or -1; and how far past touching the second hand stayed, in angle.
 */
export function strike( clock, tick, angle ) {
	const before = handAngles( clock, tick );
	const after = handAngles( clock, tick + 1 );
	let hand = -1;
	let clear = Infinity;
	for ( let each = 0; each < before.length; each++ ) {
		const from = wrap( before[ each ] - angle );
		const to = from + wrap( after[ each ] - before[ each ] );
		const low = Math.min( from, to );
		const high = Math.max( from, to );
		const reach = clock.block[ each ];
		let touches = low < reach && high > -reach;
		if ( clock.sabotage === 'sample' ) {
			// Only where the hand is on every fourth tick, as a game that looked once a frame on a slow phone would.
			touches = tick % 4 === 0 && Math.abs( from ) < reach;
		}
		if ( touches && hand < 0 ) {
			hand = each;
		}
		if ( each === before.length - 1 ) {
			clear = ( low > 0 ? low : high < 0 ? -high : 0 ) - reach;
		}
	}
	return { hand, clear };
}
