/**
 * Plans a whole session from a seed: every fly, where and when it lands
 * and when it leaves. The hands are fixed by the seed too (clock.js), so
 * the plan can try a flick at each fly at every moment of its life and
 * only keep the fly if there is a fair stretch in which the flick gets
 * through. No fly is ever put where it cannot be reached.
 *
 * Wasps are the exception: nobody should reach for one, so they may sit
 * anywhere, and they like to sit beside something worth eating.
 */

import { TAU, DEG, SESSION, ROUND, HANDS, TONGUE, FLICK, OUT, FLIES, ROUNDS, GENTLE, SWARM, BURST, STUB, APART, ARRIVE, ticks, wrap, rng } from './rules.js';
import { createClock, handAngles, strike } from './clock.js';

/** @return {number} Where a fly is on the ring: a dragonfly moves once it has arrived. */
export function flyAngle( fly, tick ) {
	return fly.speed ? fly.angle + fly.speed * Math.max( 0, tick - fly.land ) : fly.angle;
}

/** @return {boolean} Whether a firefly glows at this tick. Everything else always counts as lit. */
export function isLit( fly, tick ) {
	if ( fly.type !== 'firefly' ) {
		return true;
	}
	const span = FLIES.firefly.lit + FLIES.firefly.dark;
	return ( ( ( tick - fly.land + fly.phase ) % span ) + span ) % span < FLIES.firefly.lit;
}

/** @return {number} Where to point a flick begun at this tick: at where the fly will be when the tongue gets there. */
export function aimAt( fly, tick ) {
	return flyAngle( fly, tick + TONGUE.extend );
}

/**
 * Whether a flick begun at this tick and aimed well gets the fly: the fly
 * is there and lit when the tongue arrives, and no hand touches the tongue
 * on its way out or back. It asks the question the simulation asks, with
 * the same test.
 *
 * @param {Object} clock
 * @param {Object} fly
 * @param {number} tick
 * @return {boolean}
 */
export function shotLands( clock, fly, tick ) {
	const arrive = tick + TONGUE.extend;
	if ( arrive < fly.land || arrive >= fly.leave || ! isLit( fly, arrive ) ) {
		return false;
	}
	const angle = aimAt( fly, tick );
	for ( let each = tick; each < tick + OUT; each++ ) {
		if ( strike( clock, each, angle ).hand >= 0 ) {
			return false;
		}
	}
	return true;
}

/**
 * The stretches of a fly's life in which a flick at it gets through.
 *
 * @param {Object} clock
 * @param {Object} fly
 * @return {{longest: number, total: number, shut: number, spans: Array}} In ticks: the longest stretch, all of them added up, how long from landing until the first, and each as [ from, to ).
 */
export function openings( clock, fly ) {
	const first = fly.land - TONGUE.extend;
	const last = fly.leave - TONGUE.extend;
	// For a fly that sits still, which ticks a hand is on it: worked out once, then read for every flick.
	let struck = null;
	if ( ! fly.speed ) {
		struck = [ 0 ];
		for ( let tick = first; tick < last + FLICK; tick++ ) {
			struck.push( struck[ struck.length - 1 ] + ( strike( clock, tick, fly.angle ).hand >= 0 ? 1 : 0 ) );
		}
	}
	const spans = [];
	let from = -1;
	for ( let tick = first; tick <= last; tick++ ) {
		const open = tick < last && ( struck ? struck[ tick - first + OUT ] === struck[ tick - first ] && isLit( fly, tick + TONGUE.extend ) : shotLands( clock, fly, tick ) );
		if ( open && from < 0 ) {
			from = tick;
		} else if ( ! open && from >= 0 ) {
			spans.push( [ from, tick ] );
			from = -1;
		}
	}
	const lengths = spans.map( ( [ start, end ] ) => end - start );
	return {
		longest: Math.max( 0, ...lengths ),
		total: lengths.reduce( ( sum, each ) => sum + each, 0 ),
		shut: spans.length ? spans[ 0 ][ 0 ] - first : Infinity,
		spans,
	};
}

// How long after landing a dragonfly's place of entry is still kept clear.
const ENTRY = ticks( 0.5 );

const blend = ( from, to, share ) => from + ( to - from ) * Math.max( 0, Math.min( 1, share ) );

function pick( random, weights ) {
	const kinds = Object.keys( weights );
	let roll = random() * kinds.reduce( ( sum, kind ) => sum + weights[ kind ], 0 );
	for ( const kind of kinds ) {
		roll -= weights[ kind ];
		if ( roll < 0 ) {
			return kind;
		}
	}
	return kinds[ 0 ] || 'house';
}

/**
 * @param {number} seed
 * @param {string} sabotage A rule to break on purpose, for the checks.
 * @return {Object} The plan: the clock, and for each round its flies and its swarm, in the order they land.
 */
export function createPlan( seed = 1, sabotage = '' ) {
	const clock = createClock( seed, sabotage );
	const random = sabotage === 'dice' ? Math.random : rng( Math.imul( seed | 0, 2246822519 ) + 5 );
	const rounds = [];

	for ( let round = 0; round < SESSION.rounds; round++ ) {
		const spec = ROUNDS[ sabotage === 'sameround' ? 0 : round ];
		const start = round * ROUND;
		const end = start + SESSION.hour;
		const flies = [];
		// Whether two lives overlap, and whether a place on the ring is far enough from everything that sits still while it is taken.
		const together = ( one, from, to ) => one.at < to && from < one.leave;
		// A dragonfly counts where it flies in, and until it has set off: nothing lands on top of it there, and it comes in on top of nothing.
		const settled = ( one ) => ( one.speed ? { at: one.at, leave: one.land + ENTRY } : one );
		const free = ( list, angle, from, to ) => sabotage === 'crowd' || list.every( ( one ) => ! together( settled( one ), from, to ) || Math.abs( wrap( one.angle - angle ) ) >= APART );

		/** Whether a fly sits in the hour hand's slice or within a little of it, when it lands or when it leaves. */
		const besideStub = ( fly ) => ! [ 'stubby', 'wall' ].includes( sabotage ) && [ fly.land, fly.leave ].some( ( when ) => Math.abs( wrap( handAngles( clock, when )[ 0 ] - fly.angle ) ) < clock.block[ 0 ] + STUB );

		/** Finds a fair place for one fly landing from `at`, or gives up. */
		const place = ( type, at ) => {
			const kind = FLIES[ type ];
			const gentle = type !== 'wasp' && flies.filter( ( one ) => one.type !== 'wasp' ).length < spec.gentle && sabotage !== 'rough';
			const land = at + ARRIVE;
			const leave = Math.min( end, land + ( gentle ? GENTLE.life : kind.life[ round ] ) );
			if ( leave - land < kind.window + ticks( 1 ) ) {
				return null;
			}
			const hands = handAngles( clock, land );
			for ( let attempt = 0; attempt < ( type === 'golden' ? 3 : 60 ); attempt++ ) {
				let angle = random() * TAU;
				if ( type === 'golden' && sabotage !== 'open' ) {
					// Right behind the minute hand: it has to move on before the fly can be had.
					angle = hands[ 1 ] - random() * kind.trail;
				} else if ( type === 'wasp' ) {
					// Beside something worth eating, when there is something.
					const near = flies.filter( ( one ) => one.type !== 'wasp' && ! one.speed && one.at < leave - ticks( 2 ) && land < one.leave - ticks( 2 ) );
					if ( near.length && attempt < 30 ) {
						angle = near[ Math.floor( random() * near.length ) ].angle + ( random() < 0.5 ? -1 : 1 ) * ( APART + random() * 8 * DEG );
					}
				} else if ( sabotage === 'wall' && type === 'house' && flies.length % 6 === 5 ) {
					angle = hands[ 0 ];
				} else if ( sabotage === 'rough' && flies.length < 3 ) {
					angle = hands[ 2 ] + 20 * DEG;
				}
				const fly = {
					id: 0,
					type,
					round,
					swarm: false,
					at,
					land,
					leave: sabotage === 'buried' && type === 'golden' ? land + ticks( 1 ) : leave,
					angle: ( ( angle % TAU ) + TAU ) % TAU,
					speed: type === 'dragon' ? ( random() < 0.5 ? -1 : 1 ) * kind.speed : 0,
					phase: type === 'firefly' ? Math.floor( random() * ( FLIES.firefly.lit + FLIES.firefly.dark ) ) : 0,
					gentle,
				};
				if ( ! free( flies, fly.angle, at, fly.speed ? fly.land + ENTRY : fly.leave ) ) {
					continue;
				}
				// Not where the hour hand's slice is, or nearly: not as it lands, and not as it leaves.
				if ( ! fly.speed && type !== 'golden' && besideStub( fly ) ) {
					continue;
				}
				if ( type !== 'wasp' && ! [ 'wall', 'buried', 'rough' ].includes( sabotage ) ) {
					const open = openings( clock, fly );
					if ( open.longest < ( gentle ? GENTLE.window : kind.window ) ) {
						continue;
					}
					if ( gentle && hands.some( ( hand ) => Math.abs( wrap( hand - fly.angle ) ) < GENTLE.clear ) ) {
						continue;
					}
				}
				flies.push( fly );
				return fly;
			}
			return null;
		};

		// The golden flies, each at about its second of the hour: a little later if there is no fair place for it then.
		// They are placed first, and everything else finds room around them.
		for ( const second of spec.golden ) {
			for ( let shift = 0; shift < 30; shift++ ) {
				if ( place( 'golden', start + ticks( second ) + shift * 12 ) ) {
					break;
				}
			}
		}

		// The ordinary run of the hour.
		const met = {};
		let last = '';
		let at = start + SESSION.lead;
		while ( at < end - ticks( 2.5 ) ) {
			const second = ( at - start ) / 60;
			const alive = ( type ) => flies.filter( ( one ) => one.type === type && one.at <= at && one.leave > at ).length;
			let type = Object.keys( spec.first || {} ).find( ( kind ) => ! met[ kind ] && second >= spec.first[ kind ] ) || '';
			if ( ! type ) {
				const weights = {};
				for ( const kind of Object.keys( spec.mix ) ) {
					const late = second < ( spec.from[ kind ] || 0 );
					const full = ( kind === 'dragon' && alive( 'dragon' ) > 0 ) || ( kind === 'wasp' && ( alive( 'wasp' ) >= 2 || last === 'wasp' ) );
					if ( ! late && ! full ) {
						weights[ kind ] = spec.mix[ kind ];
					}
				}
				type = pick( random, weights );
			}
			if ( place( type, at ) ) {
				met[ type ] = true;
				last = type;
			}
			// The next one comes after the hour's gap, or, in a burst, a moment after this one.
			const burst = sabotage !== 'trickle' && at - start > ticks( BURST.after ) && random() < BURST.chance[ round ];
			at += ticks( ( burst ? BURST.gap : blend( spec.gap[ 0 ], spec.gap[ 1 ], ( at - start ) / SESSION.hour ) ) * ( 0.8 + 0.4 * random() ) );
		}
		flies.sort( ( one, two ) => one.at - two.at );

		/*
		 * The swarm: places a fair way apart round the ring, less the slice
		 * the hour hand rests in through the swarm and a little either side
		 * of it, so that every place is one a fly may have. The list is in
		 * the order they land, wasps and fireflies spread through it, so
		 * that any first part of it is a smaller swarm of the same kind. A
		 * place no fly can be flicked at, under the minute hand, is kept for
		 * a wasp.
		 */
		const swarm = [];
		const wanted = SWARM.flies[ round ] + SWARM.wasp[ round ];
		const ring = sabotage === 'fullring';
		const gap = ring ? APART : 2 * ( clock.block[ 0 ] + STUB ) + DEG;
		const arc = TAU - gap;
		// One place to spare where there is room for it, for a place that turns out to be no good.
		const places = Math.min( Math.floor( arc / APART + 1e-9 ) + 1, wanted + 1 );
		const step = APART + random() * ( arc / ( places - 1 ) - APART );
		const first = ( ring ? random() * TAU : handAngles( clock, end )[ 0 ] + gap / 2 ) + random() * ( arc - step * ( places - 1 ) );
		const shuffled = Array.from( { length: places }, ( unused, index ) => index );
		for ( let index = places - 1; index > 0; index-- ) {
			const other = Math.floor( random() * ( index + 1 ) );
			[ shuffled[ index ], shuffled[ other ] ] = [ shuffled[ other ], shuffled[ index ] ];
		}
		const wasps = new Set( Array.from( { length: SWARM.wasp[ round ] }, ( unused, index ) => 2 + index * 5 ) );
		const fireflies = new Set( Array.from( { length: SWARM.firefly[ round ] }, ( unused, index ) => 3 + index * 3 ) );
		const make = ( slot, type, index ) => {
			const landing = end + Math.floor( ( index / wanted ) * SWARM.stagger );
			return {
				id: 0,
				type,
				round,
				swarm: true,
				at: landing,
				land: landing + ARRIVE,
				leave: end + SESSION.swarm - SWARM.tail,
				angle: ( ( ( first + slot * step ) % TAU ) + TAU ) % TAU,
				speed: 0,
				phase: 0,
				gentle: false,
			};
		};
		const fits = ( fly ) => ! besideStub( fly ) && ( fly.type === 'wasp' || openings( clock, fly ).longest >= FLIES[ fly.type ].window );
		// The places only a wasp can have go where the wasps come in the list.
		const waspOnly = shuffled.filter( ( slot ) => ! fits( make( slot, 'house', 0 ) ) );
		const order = shuffled.filter( ( slot ) => ! waspOnly.includes( slot ) );
		for ( const index of [ ...wasps ].sort( ( one, two ) => one - two ) ) {
			if ( waspOnly.length && index <= order.length ) {
				order.splice( index, 0, waspOnly.shift() );
			}
		}
		order.push( ...waspOnly );
		for ( const slot of order ) {
			if ( swarm.length >= wanted ) {
				break;
			}
			const index = swarm.length;
			const type = wasps.has( index ) ? 'wasp' : fireflies.has( index ) ? 'firefly' : 'house';
			const fly = make( slot, type, index );
			fly.phase = type === 'firefly' ? Math.floor( random() * ( FLIES.firefly.lit + FLIES.firefly.dark ) ) : 0;
			if ( fits( fly ) ) {
				swarm.push( fly );
			}
		}
		rounds.push( { flies, swarm } );
	}

	let id = 0;
	for ( const round of rounds ) {
		for ( const fly of [ ...round.flies, ...round.swarm ] ) {
			fly.id = id++;
		}
	}
	return { seed, sabotage, clock, rounds, hands: HANDS.length };
}
