/**
 * A rough forecast of the building, worked out with sums instead of the
 * simulation: how long a trip takes, who gets in at a stop, who would run
 * out of patience on the way.
 *
 * The game uses it three ways: the spawner asks whether one more passenger
 * is fair to send, the warning asks how long a rescue would take from where
 * the car is, and the planning bot looks a few stops ahead. The check tool
 * does not use it for any verdict: it proves fairness by playing the real
 * simulation.
 */

import { CAR, TYPES, PATIENCE, secondsLeft, rideRateOf, payStop, chainStop } from './rules.js';

/** Seconds to travel a distance in floors from rest to rest. */
export function travelTime( distance, kidAboard = false ) {
	if ( distance <= 0 ) {
		return 0;
	}
	if ( kidAboard ) {
		// A stop at every floor passed, each hop from rest.
		const hops = Math.max( 1, Math.round( distance ) );
		return travelTime( 1 ) * hops + ( hops - 1 ) * CAR.kidPause;
	}
	// The distance used up reaching full speed and braking from it.
	const ramp = ( CAR.maxSpeed * CAR.maxSpeed ) / ( 2 * CAR.accel ) + ( CAR.maxSpeed * CAR.maxSpeed ) / ( 2 * CAR.brake );
	if ( distance >= ramp ) {
		return ( distance - ramp ) / CAR.maxSpeed + CAR.maxSpeed / CAR.accel + CAR.maxSpeed / CAR.brake;
	}
	// Never reaches full speed: a triangle.
	const peak = Math.sqrt( ( 2 * distance * CAR.accel * CAR.brake ) / ( CAR.accel + CAR.brake ) );
	return peak / CAR.accel + peak / CAR.brake;
}

/** Exported so the check tool can break the rule on purpose. */
export const STAR_RULES = {
	// While a star waits, nobody else steps into the car.
	rope: true,
	// Seconds the building stops to stare at each star.
	stare: 8,
	// A star nobody has seen home after this long takes the stairs: no tip,
	// no strike, and the building gets on with its day.
	leave: 30,
};

/** Whether a type rides alone. */
const alone = ( passenger ) => Boolean( TYPES[ passenger.type ]?.alone );

/**
 * Whether a star is in the building, waiting or riding. While one is,
 * everyone else stops to stare: they do not lose patience, and they do not
 * step into the car, which is the star's.
 */
export const starStruck = ( riders, waiting ) => riders.some( alone ) || waiting.some( alone );

/**
 * Whether everyone else's clocks are stopped for the star. They are, but
 * only for so long: a star kept hanging about stops being a wonder, and
 * the building goes back to minding the wait.
 */
export function staring( riders, waiting ) {
	const star = riders.find( alone ) || waiting.find( alone );
	return Boolean( star ) && ( star.stared || 0 ) < STAR_RULES.stare;
}

/** Who would step in at a floor, in order, by the game's boarding rules. */
export function boarders( riders, waiting, floor ) {
	if ( riders.some( alone ) ) {
		return [];
	}
	const star = waiting.find( alone );
	if ( star && STAR_RULES.rope ) {
		// After you: only the star steps in, and only into an empty car.
		return star.from === floor && riders.length === 0 ? [ star ] : [];
	}
	if ( star && star.from === floor && riders.length === 0 ) {
		return [ star ];
	}
	return waiting
		.filter( ( waiter ) => waiter.from === floor && ! alone( waiter ) )
		.sort( ( a, b ) => a.patience - b.patience || a.id - b.id )
		.slice( 0, Math.max( 0, CAR.capacity - riders.length ) );
}

/** The margins the warning is given. Exported so the check tool can break them on purpose. */
export const LEAD = {
	on: true,
	// Seconds a person takes to see the mark and move.
	react: 0.5,
	// A scale on the trip, and seconds on top.
	slow: 1.2,
	spare: 0.7,
};

/**
 * How long before a passenger storms off their warning must go up, so that
 * a rescue still fits: the time to let out whoever has to be let out first,
 * get to them (or get them home), and open the doors. Never less than
 * PATIENCE.warn.
 *
 * @param {Object} run
 * @param {Object} passenger
 * @return {number} Seconds.
 */
export function leadFor( run, passenger ) {
	if ( ! LEAD.on ) {
		return PATIENCE.warn;
	}
	const car = run.car;
	let pos = car.floor >= 0 ? car.floor : car.pos;
	let time = LEAD.react;
	let aboard = run.riders;
	let waiting = run.waiting;
	// Whoever is stepping in at the stop the car is at will be aboard before it can leave.
	if ( car.floor >= 0 && car.doors !== 'shut' ) {
		const stepping = boarders( aboard, waiting, car.floor ).filter( ( waiter ) => waiter !== passenger );
		if ( stepping.length ) {
			aboard = aboard.concat( stepping );
			waiting = waiting.filter( ( waiter ) => ! stepping.includes( waiter ) );
		}
	}
	const kid = () => aboard.some( ( rider ) => rider.type === 'kid' );
	const go = ( floor ) => {
		time += travelTime( Math.abs( floor - pos ), kid() ) + CAR.doorOpen;
		pos = floor;
	};
	/** Lets riders out until someone waiting would get in: each stop the one that leaves most room, the nearest of those. */
	const makeRoomFor = ( one ) => {
		const fits = () => boarders( aboard.filter( ( rider ) => rider.to !== one.from ), waiting, one.from ).includes( one );
		for ( let stops = 0; stops < CAR.capacity + 2 && ! fits(); stops++ ) {
			const staying = aboard.filter( ( rider ) => rider.to !== one.from );
			if ( ! staying.length ) {
				break;
			}
			let next = null;
			let most = -Infinity;
			let joining = [];
			for ( const rider of staying ) {
				const left = aboard.filter( ( other ) => other.to !== rider.to );
				const stepping = boarders( left, waiting, rider.to );
				const room = CAR.capacity - left.length - stepping.length - Math.abs( rider.to - pos ) * 0.01;
				if ( room > most ) {
					most = room;
					next = rider.to;
					joining = stepping;
				}
			}
			go( next );
			time += LEAD.react;
			for ( const stepping of joining ) {
				time += TYPES[ stepping.type ].board;
			}
			aboard = aboard.filter( ( rider ) => rider.to !== next ).concat( joining );
			waiting = waiting.filter( ( waiter ) => ! joining.includes( waiter ) );
		}
	};
	/** Fetches someone waiting, making room first if need be. */
	const fetch = ( one ) => {
		makeRoomFor( one );
		if ( ! ( car.floor === one.from && pos === one.from ) ) {
			go( one.from );
		}
		time += TYPES[ one.type ].board;
		aboard = aboard.filter( ( rider ) => rider.to !== one.from ).concat( [ one ] );
		waiting = waiting.filter( ( waiter ) => waiter !== one );
	};
	if ( passenger.riding ) {
		go( passenger.to );
	} else {
		// A star in the building has the car first: nobody else gets in until they are home.
		const star = aboard.find( alone ) || waiting.find( alone );
		if ( star && star !== passenger ) {
			if ( ! aboard.includes( star ) ) {
				fetch( star );
			}
			go( star.to );
			time += LEAD.react;
			aboard = aboard.filter( ( rider ) => rider !== star );
		}
		fetch( passenger );
	}
	return Math.max( PATIENCE.warn, time * LEAD.slow + LEAD.spare );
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
		riding: passenger.riding,
		// Patience in its own units, and what it was at the start.
		patience: passenger.patience,
		full: passenger.full,
		stepped: passenger.stepped || 0,
		stared: passenger.stared || 0,
	} );
	const car = run.car;
	const waiting = run.waiting.map( person );
	if ( extra ) {
		waiting.push( person( { riding: false, ...extra } ) );
	}
	return {
		t: 0,
		// Where the car will next be at rest, near enough.
		pos: car.floor >= 0 ? car.floor : Math.round( car.pos ),
		// Whether the doors are already open on that floor.
		open: car.floor >= 0,
		floors: run.floors,
		round: run.round,
		calm: run.calm,
		// Once nobody else is arriving, patience drains slower.
		pace: run.phase === 'last' ? PATIENCE.lastRate : 1,
		streak: run.streak,
		chain: { ...car.chain },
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
	const drain = ( seconds - calm ) * plan.pace;
	plan.t += seconds;
	// Nor does anyone's but the star's while the building is staring at one.
	const star = plan.riders.find( alone ) || plan.waiting.find( alone );
	const stare = star ? Math.min( drain, Math.max( 0, STAR_RULES.stare - star.stared ) ) : 0;
	if ( star ) {
		star.stared += seconds;
	}
	for ( const passenger of plan.riders ) {
		passenger.patience -= ( alone( passenger ) ? drain : drain - stare ) * rideRateOf( passenger );
	}
	for ( const passenger of plan.waiting ) {
		passenger.patience -= alone( passenger ) ? drain : drain - stare;
	}
	const gone = ( passenger ) => {
		// A star's tip runs down, but a star does not storm off.
		if ( alone( passenger ) ) {
			return passenger.stared < STAR_RULES.leave;
		}
		if ( passenger.patience <= 0 ) {
			plan.lost.push( passenger.id );
			return false;
		}
		return true;
	};
	plan.riders = plan.riders.filter( gone );
	plan.waiting = plan.waiting.filter( gone );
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
		time += travelTime( distance, kid ) + CAR.doorOpen;
	}
	pass( plan, time * slow );
	plan.pos = floor;
	plan.open = true;
	// Out first, paid as the game pays.
	const out = plan.riders.filter( ( rider ) => rider.to === floor );
	if ( out.length ) {
		const pay = payStop( out, plan.round, plan.streak );
		plan.streak = pay.streak;
		plan.earned += pay.tips.reduce( ( sum, tip ) => sum + tip, 0 ) + chainStop( plan.chain, floor, plan.round );
		plan.riders = plan.riders.filter( ( rider ) => rider.to !== floor );
	}
	// Then in. Nobody about to step in loses patience at the door.
	const stepping = boarders( plan.riders, plan.waiting, floor );
	if ( stepping.length ) {
		const ids = new Set( stepping.map( ( waiter ) => waiter.id ) );
		plan.waiting = plan.waiting.filter( ( waiter ) => ! ids.has( waiter.id ) );
		let boarding = 0;
		for ( const waiter of stepping ) {
			boarding += Math.max( 0.05, TYPES[ waiter.type ].board - waiter.stepped );
		}
		pass( plan, boarding * slow );
		for ( const waiter of stepping ) {
			waiter.riding = true;
			waiter.patience = Math.max( waiter.patience, waiter.full * PATIENCE.relief, ( PATIENCE.warn + 1.5 ) * rideRateOf( waiter ) );
		}
		plan.riders.push( ...stepping );
		plan.picked += stepping.length;
	}
}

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
		const riding = plan.riders.some( alone );
		const star = plan.waiting.find( alone );
		const full = plan.riders.length >= CAR.capacity;
		let best = null;
		let least = Infinity;
		for ( const rider of plan.riders ) {
			const time = secondsLeft( rider );
			if ( time < least ) {
				least = time;
				best = rider.to;
			}
		}
		if ( star ) {
			// A star is waiting: empty the car, then fetch them. Nobody else gets in meanwhile.
			if ( best === null ) {
				best = star.from;
			}
		} else if ( ! riding && ! full ) {
			let pick = null;
			let urgent = Infinity;
			for ( const waiter of plan.waiting ) {
				if ( waiter.patience < urgent ) {
					urgent = waiter.patience;
					pick = waiter.from;
				}
			}
			if ( pick !== null && urgent < least ) {
				best = pick;
			}
		}
		if ( best === null ) {
			best = plan.waiting[ 0 ].from;
		}
		visit( plan, best, think, slow );
	}
	return plan.lost;
}
