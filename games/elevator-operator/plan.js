/**
 * A rough forecast of the building, worked out with sums instead of the
 * simulation: how long a trip takes, who gets in at a stop, who would run
 * out of patience on the way.
 *
 * The spawner uses it to decide whether one more passenger is fair to send,
 * and the planning bot uses it to look a few stops ahead. The check tool does
 * not: it proves fairness by playing the real simulation.
 */

import { CAR, TYPES, PATIENCE, TIPS, secondsLeft, tipFor } from './rules.js';

/** Seconds to travel a distance in floors from rest to rest. */
export function travelTime( distance, kidAboard = false ) {
	if ( distance <= 0 ) {
		return 0;
	}
	// The distance used up reaching full speed and braking from it.
	const ramp = ( CAR.maxSpeed * CAR.maxSpeed ) / ( 2 * CAR.accel ) + ( CAR.maxSpeed * CAR.maxSpeed ) / ( 2 * CAR.brake );
	let time;
	if ( distance >= ramp ) {
		time = ( distance - ramp ) / CAR.maxSpeed + CAR.maxSpeed / CAR.accel + CAR.maxSpeed / CAR.brake;
	} else {
		// Never reaches full speed: a triangle.
		const peak = Math.sqrt( ( 2 * distance * CAR.accel * CAR.brake ) / ( CAR.accel + CAR.brake ) );
		time = peak / CAR.accel + peak / CAR.brake;
	}
	if ( kidAboard ) {
		// A stop at every floor passed, each from rest.
		const hops = Math.max( 0, Math.round( distance ) - 1 );
		time = travelTime( 1 ) * Math.round( distance ) + hops * CAR.kidPause;
	}
	return time;
}

/**
 * A light copy of the run for forecasting.
 *
 * @param {Object} run   The real run.
 * @param {Object} extra An extra waiting passenger to imagine, if any.
 * @return {Object}
 */
export function sketch( run, extra ) {
	const person = ( passenger ) => ( {
		id: passenger.id,
		type: passenger.type,
		from: passenger.from,
		to: passenger.to,
		// Patience in its own units, and what it was at the start.
		patience: passenger.patience,
		full: passenger.full,
	} );
	const car = run.car;
	const waiting = run.waiting.map( person );
	if ( extra ) {
		waiting.push( person( extra ) );
	}
	return {
		t: 0,
		// Where the car will next be at rest, near enough.
		pos: car.floor >= 0 ? car.floor : Math.round( car.pos ),
		// Whether the doors are already open on that floor.
		open: car.floor >= 0 && car.doors !== 'shut' && car.doors !== 'closing',
		floors: run.floors,
		calm: run.calm,
		riders: run.riders.map( person ),
		waiting,
		lost: [],
		earned: 0,
		picked: 0,
	};
}

/** Lets time pass in a sketch: patience drains, and those out of it are lost. */
function pass( plan, seconds ) {
	// Nobody's patience drains during the calm after a strike.
	const calm = Math.min( plan.calm, seconds );
	plan.calm -= calm;
	const drain = seconds - calm;
	plan.t += seconds;
	for ( const rider of plan.riders ) {
		rider.patience -= drain * PATIENCE.rideRate;
	}
	for ( const waiter of plan.waiting ) {
		waiter.patience -= drain;
	}
	const gone = ( passenger ) => {
		if ( passenger.patience <= 0 ) {
			plan.lost.push( passenger.id );
			return false;
		}
		return true;
	};
	plan.riders = plan.riders.filter( gone );
	plan.waiting = plan.waiting.filter( gone );
}

/** Who would step in at a floor, in order, by the game's boarding rules. */
export function boarders( riders, waiting, floor ) {
	if ( riders.some( ( rider ) => TYPES[ rider.type ].alone ) ) {
		return [];
	}
	const here = waiting.filter( ( waiter ) => waiter.from === floor );
	const star = here.find( ( waiter ) => TYPES[ waiter.type ].alone );
	if ( riders.length === 0 && star ) {
		return [ star ];
	}
	return here
		.filter( ( waiter ) => ! TYPES[ waiter.type ].alone )
		.sort( ( a, b ) => a.patience - b.patience || a.id - b.id )
		.slice( 0, Math.max( 0, CAR.capacity - riders.length ) );
}

/**
 * Sends the sketched car to a floor and works the stop.
 *
 * @param {Object} plan  From sketch(). Changed in place.
 * @param {number} floor Where to stop.
 * @param {number} think Seconds the operator takes to decide, before leaving.
 * @param {number} slow  A scale on every duration, for a margin.
 */
export function visit( plan, floor, think = 0, slow = 1 ) {
	const distance = Math.abs( floor - plan.pos );
	let time = think;
	if ( distance > 0 || ! plan.open ) {
		const kid = plan.riders.some( ( rider ) => rider.type === 'kid' );
		time += ( plan.open ? CAR.doorClose : 0 ) + travelTime( distance, kid ) + CAR.doorOpen;
	}
	pass( plan, time * slow );
	plan.pos = floor;
	plan.open = true;
	// Out first.
	const out = plan.riders.filter( ( rider ) => rider.to === floor );
	if ( out.length ) {
		const combo = TIPS.combo[ Math.min( out.length, TIPS.combo.length - 1 ) ];
		for ( const rider of out ) {
			plan.earned += tipFor( rider.type, rider.patience / rider.full ) * combo;
		}
		plan.riders = plan.riders.filter( ( rider ) => rider.to !== floor );
		pass( plan, out.length * CAR.exitTime * slow );
	}
	// Then in. Nobody about to step in loses patience at the door.
	const stepping = boarders( plan.riders, plan.waiting, floor );
	if ( stepping.length ) {
		const ids = new Set( stepping.map( ( waiter ) => waiter.id ) );
		plan.waiting = plan.waiting.filter( ( waiter ) => ! ids.has( waiter.id ) );
		let boarding = 0;
		for ( const waiter of stepping ) {
			boarding += TYPES[ waiter.type ].board;
		}
		pass( plan, boarding * slow );
		plan.riders.push( ...stepping );
		plan.picked += stepping.length;
	}
}

/** Real seconds a sketched passenger has left. */
const left = ( passenger, riding ) => ( riding ? passenger.patience / PATIENCE.rideRate : passenger.patience );

/**
 * Plays a sketch forward with a plain, competent operator: always serve
 * whoever has the least time left, and when the car cannot take them, empty
 * it first. Returns the ids of everyone who would be lost.
 *
 * @param {Object} plan    From sketch(). Used up.
 * @param {Object} options
 * @param {number} options.think Seconds per decision.
 * @param {number} options.slow  A scale on every duration.
 * @return {number[]} Ids lost.
 */
export function forecast( plan, { think = 0.5, slow = 1.15 } = {} ) {
	for ( let stops = 0; stops < 60 && plan.waiting.length + plan.riders.length > 0; stops++ ) {
		const alone = plan.riders.some( ( rider ) => TYPES[ rider.type ].alone );
		const full = plan.riders.length >= CAR.capacity;
		let best = null;
		let least = Infinity;
		for ( const rider of plan.riders ) {
			const time = left( rider, true );
			if ( time < least ) {
				least = time;
				best = rider.to;
			}
		}
		let pick = null;
		let urgent = Infinity;
		if ( ! alone && ! full ) {
			for ( const waiter of plan.waiting ) {
				if ( TYPES[ waiter.type ].alone && plan.riders.length > 0 ) {
					continue;
				}
				const time = left( waiter, false );
				if ( time < urgent ) {
					urgent = time;
					pick = waiter.from;
				}
			}
		}
		if ( pick !== null && urgent < least ) {
			best = pick;
		}
		if ( best === null ) {
			// Only a star is left waiting and the car is not empty: cannot happen
			// with riders gone, so this is the star with an empty car.
			best = plan.waiting[ 0 ].from;
		}
		visit( plan, best, think, slow );
	}
	return plan.lost;
}

export { secondsLeft };
