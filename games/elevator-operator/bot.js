/**
 * Players made of numbers. Each sees what a person sees (who is waiting
 * where, for which floor, and how cross they are) and sends the car to a
 * floor, a little late and sometimes to the wrong one, like a person.
 *
 * The check tool plays whole sessions with them and ?debug=1&autoplay=1&bot=NAME
 * lets one play the real game. Both seed them the same way, so a run seen in
 * the check can be watched on the page.
 */

import { CAR, TYPES, PATIENCE, TIPS, draw, secondsLeft, tipFor } from './rules.js';
import { goTo, boardersAt } from './sim.js';
import { sketch, visit, travelTime } from './plan.js';

/**
 * policy: how the next floor is chosen. react: seconds to decide once a stop
 * is done. slip: how often the thumb lands a floor off. hasty: how often it
 * leaves before a slow passenger is in. blind: seconds of patience someone
 * must be down to before this player notices they are urgent.
 */
export const PROFILES = {
	// Goes to whatever is nearest, slowly, and often misses.
	sloppy: { policy: 'nearest', react: 1.15, slip: 0.2, hasty: 0.3 },
	// Serves whoever is fuming, otherwise the nearest; a fair thumb.
	average: { policy: 'urgent', react: 0.68, slip: 0.07, hasty: 0.08 },
	// Looks three stops ahead, quickly, and almost never misses.
	sharp: { policy: 'planner', react: 0.34, slip: 0.012, hasty: 0 },
	// The comparison pair: the same quick hands, different heads.
	greedy: { policy: 'nearest', react: 0.34, slip: 0, hasty: 0 },
	planner: { policy: 'planner', react: 0.34, slip: 0, hasty: 0 },
	// First come, first served, with the same quick hands: no planning at all.
	fifo: { policy: 'fifo', react: 0.34, slip: 0, hasty: 0 },
	// A planner that does not see that shared floors pay more.
	solo: { policy: 'planner', react: 0.34, slip: 0, hasty: 0, comboBlind: true },
	// Not really playing.
	parked: { policy: 'parked', react: 1, slip: 0, hasty: 0 },
	random: { policy: 'random', react: 0.5, slip: 0, hasty: 0 },
};

/**
 * @param {string} name A key of PROFILES.
 * @param {number} seed The run's seed.
 * @return {Object} Plain data.
 */
export function createBot( name = 'sharp', seed = 1 ) {
	const profile = PROFILES[ name ] || PROFILES.sharp;
	return { name, ...profile, rng: ( seed * 40503 + 977 ) | 0, since: null, wait: 0, target: null };
}

/** Floors where stopping would do something: someone to let out, or someone who would get in. */
function useful( run ) {
	const floors = new Set();
	for ( const rider of run.riders ) {
		floors.add( rider.to );
	}
	for ( let floor = 0; floor < run.floors; floor++ ) {
		if ( boardersAt( run, floor ).length ) {
			floors.add( floor );
		}
	}
	return [ ...floors ];
}

const here = ( run ) => ( run.car.floor >= 0 ? run.car.floor : Math.round( run.car.pos ) );

function nearest( run ) {
	const from = here( run );
	let best = null;
	let least = Infinity;
	for ( const floor of useful( run ) ) {
		const distance = Math.abs( floor - from );
		if ( floor !== from && distance < least ) {
			least = distance;
			best = floor;
		}
	}
	return best;
}

/** Whoever is showing the warning and has least time left; otherwise the nearest. */
function urgent( run ) {
	const from = here( run );
	let best = null;
	let least = PATIENCE.warn + 2.5;
	const alone = run.riders.some( ( rider ) => TYPES[ rider.type ].alone );
	for ( const rider of run.riders ) {
		if ( secondsLeft( rider ) < least && rider.to !== from ) {
			least = secondsLeft( rider );
			best = rider.to;
		}
	}
	if ( ! alone && run.riders.length < CAR.capacity ) {
		for ( const waiter of run.waiting ) {
			if ( TYPES[ waiter.type ].alone && run.riders.length ) {
				continue;
			}
			if ( secondsLeft( waiter ) < least && waiter.from !== from ) {
				least = secondsLeft( waiter );
				best = waiter.from;
			}
		}
	}
	return best ?? nearest( run );
}

/** What a sketch is worth after some stops: tips in hand, people aboard, and those about to be lost. */
function worth( plan, start, comboBlind ) {
	let value = comboBlind ? plan.flat : plan.earned;
	value -= plan.lost.length * 70;
	// People aboard are tips on the way.
	for ( const rider of plan.riders ) {
		value += tipFor( rider.type, rider.patience / rider.full ) * 0.35;
		const need = travelTime( Math.abs( rider.to - plan.pos ) ) + 1.2;
		if ( rider.patience / PATIENCE.rideRate < need ) {
			value -= 50;
		}
	}
	// Anyone left who could no longer be reached is as good as lost.
	for ( const waiter of plan.waiting ) {
		const need = travelTime( Math.abs( waiter.from - plan.pos ) ) + 1.4;
		if ( waiter.patience < need ) {
			value -= 55;
		} else if ( waiter.patience < need + 4 ) {
			value -= ( 12 * ( need + 4 - waiter.patience ) ) / 4;
		}
	}
	// Tips sooner are worth more than tips later.
	return value - ( plan.t - start ) * 2.2;
}

function planner( run, bot ) {
	const from = here( run );
	const first = sketch( run );
	const options = useful( run );
	// A waiting star needs an empty car: its floor is worth heading for too.
	for ( const waiter of run.waiting ) {
		if ( ! options.includes( waiter.from ) ) {
			options.push( waiter.from );
		}
	}
	let best = null;
	let most = -Infinity;
	const stopsOf = ( plan ) => {
		const floors = new Set( plan.riders.map( ( rider ) => rider.to ) );
		plan.waiting.forEach( ( waiter ) => floors.add( waiter.from ) );
		floors.delete( plan.pos );
		return [ ...floors ];
	};
	const copy = ( plan ) => ( { ...plan, riders: plan.riders.map( ( rider ) => ( { ...rider } ) ), waiting: plan.waiting.map( ( waiter ) => ( { ...waiter } ) ), lost: plan.lost.slice() } );
	const go = ( plan, floor ) => {
		const next = copy( plan );
		const before = next.earned;
		const count = next.riders.filter( ( rider ) => rider.to === floor ).length;
		visit( next, floor, bot.react );
		// What the stop paid without the combo, for the planner that cannot see it.
		const paid = next.earned - before;
		const times = TIPS.combo[ Math.min( TIPS.combo.length - 1, count ) ];
		next.flat = ( plan.flat || 0 ) + paid / times;
		return next;
	};
	for ( const a of options ) {
		if ( a === from && ! first.open ) {
			continue;
		}
		if ( a === from ) {
			continue;
		}
		const planA = go( first, a );
		let value = worth( planA, 0, bot.comboBlind );
		for ( const b of stopsOf( planA ) ) {
			const planB = go( planA, b );
			value = Math.max( value, worth( planB, 0, bot.comboBlind ) );
			for ( const c of stopsOf( planB ) ) {
				value = Math.max( value, worth( go( planB, c ), 0, bot.comboBlind ) );
			}
		}
		if ( value > most ) {
			most = value;
			best = a;
		}
	}
	return best;
}

/** Whoever has been in the building longest: fetch them, or take them home. */
function fifo( run ) {
	let oldest = null;
	for ( const passenger of [ ...run.riders, ...run.waiting ] ) {
		const reachable = passenger.riding || boardersAt( run, passenger.from ).includes( passenger );
		if ( reachable && ( ! oldest || passenger.id < oldest.id ) ) {
			oldest = passenger;
		}
	}
	if ( ! oldest ) {
		return nearest( run );
	}
	return oldest.riding ? oldest.to : oldest.from;
}

const POLICIES = {
	nearest,
	fifo,
	urgent,
	planner,
	parked: () => null,
	random: ( run, bot ) => ( here( run ) + 1 + Math.floor( draw( bot ) * ( run.floors - 1 ) ) ) % run.floors,
};

/**
 * Plays one step: decides, after a pause, where the car goes next.
 *
 * @param {Object} run
 * @param {Object} bot
 */
export function drive( run, bot ) {
	const car = run.car;
	if ( run.phase !== 'play' && run.phase !== 'last' ) {
		bot.since = null;
		return;
	}
	if ( car.floor < 0 || car.doors !== 'open' ) {
		// On the way, or the doors are moving: hands off.
		bot.since = null;
		return;
	}
	// Wait for people to step out and in. A hasty player does not wait for the slow ones.
	const next = car.boarding ? run.waiting.find( ( waiter ) => waiter.id === car.boarding.id ) : boardersAt( run, car.floor )[ 0 ];
	const slow = next && TYPES[ next.type ].board > 0.5;
	if ( car.exits.length > 0 || ( next && ! ( bot.hastyNow && slow ) ) ) {
		bot.since = null;
		return;
	}
	// Is there anything to go for? The pause before deciding starts when there is.
	const elsewhere = run.riders.some( ( rider ) => rider.to !== car.floor ) || run.waiting.some( ( waiter ) => waiter.from !== car.floor );
	if ( ! elsewhere || bot.policy === 'parked' ) {
		bot.since = null;
		return;
	}
	if ( bot.since === null ) {
		bot.since = run.time;
		bot.wait = bot.react * ( 0.7 + 0.6 * draw( bot ) );
		bot.hastyNow = draw( bot ) < bot.hasty;
	}
	if ( run.time - bot.since < bot.wait ) {
		return;
	}
	bot.since = null;
	const pick = POLICIES[ bot.policy ]( run, bot );
	if ( pick === null || pick === car.floor ) {
		return;
	}
	let floor = pick;
	if ( draw( bot ) < bot.slip ) {
		// The thumb lets go a floor off.
		const off = floor + ( draw( bot ) < 0.5 ? -1 : 1 );
		if ( off >= 0 && off < run.floors && off !== car.floor ) {
			floor = off;
		}
	}
	bot.target = floor;
	goTo( run, floor );
}
