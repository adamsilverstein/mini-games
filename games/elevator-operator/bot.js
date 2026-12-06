/**
 * Players made of numbers. Each sees what a person sees (who is waiting
 * where, for which floor, and who is showing the warning) and sends the car
 * to a floor, a little late and sometimes to the wrong one, like a person.
 *
 * The check tool plays whole sessions with them and ?debug=1&autoplay=1&bot=NAME
 * lets one play the real game. Both seed them the same way, so a run seen in
 * the check can be watched on the page.
 */

import { STEP, CAR, TYPES, PATIENCE, draw, secondsLeft, tipFor } from './rules.js';
import { goTo, steer, release, boardersAt } from './sim.js';
import { sketch, visit, forecast, travelTime, boarders } from './plan.js';

/**
 * policy: how the next floor is chosen. react: seconds to decide once a stop
 * is done. slip: how often the thumb lands a floor off. hasty: how often it
 * leaves before a slow passenger is in.
 */
export const PROFILES = {
	// Goes to whatever is nearest, slowly, and often misses.
	sloppy: { policy: 'nearest', react: 1.15, slip: 0.2, hasty: 0.3 },
	// Thinks like the average player but takes as long as the sloppy one.
	slow: { policy: 'urgent', react: 1.15, slip: 0.07, hasty: 0.08 },
	// Serves whoever is showing the warning, otherwise the nearest; a fair thumb.
	average: { policy: 'urgent', react: 0.68, slip: 0.07, hasty: 0.08 },
	// Looks three stops ahead, quickly, and almost never misses.
	sharp: { policy: 'planner', react: 0.34, slip: 0.012, hasty: 0 },
	// The comparison set: the same quick hands, different heads.
	greedy: { policy: 'nearest', react: 0.34, slip: 0, hasty: 0 },
	fifo: { policy: 'fifo', react: 0.34, slip: 0, hasty: 0 },
	planner: { policy: 'planner', react: 0.34, slip: 0, hasty: 0 },
	// Plays like the sharp one, but makes every star wait and wait, to keep the clocks stopped.
	staller: { policy: 'staller', react: 0.34, slip: 0, hasty: 0 },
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
	return { name, ...profile, rng: ( seed * 40503 + 977 ) | 0, since: null, wait: 0, target: null, hastyNow: false, hand: null };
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

/** Where to go for one passenger: to them if they would get in, otherwise to let the nearest rider out first. */
function toward( run, passenger ) {
	if ( passenger.riding ) {
		return passenger.to;
	}
	// A star in the building has the car first.
	const star = run.riders.find( ( rider ) => TYPES[ rider.type ].alone ) || run.waiting.find( ( waiter ) => TYPES[ waiter.type ].alone );
	if ( star && star !== passenger ) {
		return toward( run, star );
	}
	const staying = run.riders.filter( ( rider ) => rider.to !== passenger.from );
	if ( boarders( staying, run.waiting, passenger.from ).includes( passenger ) ) {
		return passenger.from;
	}
	// Make room: let riders out where that leaves most room, counting whoever
	// would step in there; the nearest such stop.
	const from = here( run );
	let best = null;
	let most = -Infinity;
	for ( const rider of staying ) {
		const left = run.riders.filter( ( other ) => other.to !== rider.to );
		const room = CAR.capacity - left.length - boarders( left, run.waiting, rider.to ).length - Math.abs( rider.to - from ) * 0.01;
		if ( room > most ) {
			most = room;
			best = rider.to;
		}
	}
	return best ?? passenger.from;
}

/**
 * Whoever is showing the warning and has least time left: fetch them, or
 * make room for them. Otherwise the nearest thing to do.
 */
function urgent( run ) {
	let pick = null;
	for ( const passenger of [ ...run.riders, ...run.waiting ] ) {
		if ( passenger.warnedAt === null ) {
			continue;
		}
		if ( ! pick || secondsLeft( passenger ) < secondsLeft( pick ) ) {
			pick = passenger;
		}
	}
	if ( pick ) {
		const floor = toward( run, pick );
		if ( floor !== run.car.floor ) {
			return floor;
		}
	}
	return nearest( run );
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

/** What a sketch is worth after some stops: tips in hand, people aboard, and those about to be lost. */
function worth( plan ) {
	let value = plan.earned;
	value -= plan.lost.length * 160;
	// People aboard are tips on the way.
	for ( const rider of plan.riders ) {
		value += tipFor( rider.type, rider.patience / rider.full ) * 0.4;
		const need = travelTime( Math.abs( rider.to - plan.pos ) ) + 1.2;
		if ( secondsLeft( rider ) < need ) {
			value -= 120;
		}
	}
	// Anyone left who could no longer be reached is as good as lost.
	for ( const waiter of plan.waiting ) {
		const need = travelTime( Math.abs( waiter.from - plan.pos ) ) + 1.4 + ( TYPES[ waiter.type ].alone && plan.riders.length ? 2.5 : 0 );
		if ( waiter.patience < need ) {
			value -= 130;
		} else if ( waiter.patience < need + 4 ) {
			value -= ( 30 * ( need + 4 - waiter.patience ) ) / 4;
		}
	}
	// Tips sooner are worth more than tips later.
	return value - plan.t * 3;
}

function planner( run, bot ) {
	const from = here( run );
	const first = sketch( run );
	let options = useful( run );
	// Floors where someone waits who would not get in yet are worth weighing too.
	for ( const waiter of run.waiting ) {
		if ( ! options.includes( waiter.from ) ) {
			options.push( waiter.from );
		}
	}
	// Anyone showing the warning comes first: only moves toward one of them are weighed.
	const warned = [ ...run.riders, ...run.waiting ].filter( ( passenger ) => passenger.warnedAt !== null );
	if ( warned.length ) {
		const answers = [ ...new Set( warned.map( ( passenger ) => toward( run, passenger ) ) ) ].filter( ( floor ) => floor !== from );
		if ( answers.length ) {
			options = answers;
		}
	}
	const pressed = [ ...run.riders, ...run.waiting ].some( ( passenger ) => secondsLeft( passenger ) < 14 );
	let best = null;
	let most = -Infinity;
	const stopsOf = ( plan ) => {
		const floors = new Set( plan.riders.map( ( rider ) => rider.to ) );
		plan.waiting.forEach( ( waiter ) => floors.add( waiter.from ) );
		floors.delete( plan.pos );
		return [ ...floors ];
	};
	const copy = ( plan ) => ( { ...plan, chain: { ...plan.chain }, riders: plan.riders.map( ( rider ) => ( { ...rider } ) ), waiting: plan.waiting.map( ( waiter ) => ( { ...waiter } ) ), lost: plan.lost.slice() } );
	const go = ( plan, floor ) => {
		const next = copy( plan );
		visit( next, floor, bot.react );
		return next;
	};
	for ( const a of options ) {
		if ( a === from ) {
			continue;
		}
		const planA = go( first, a );
		let value = worth( planA );
		// Whatever else it earns, a move after which someone can no longer be
		// reached is a bad move. Only worth working out when someone is short of time.
		const doomed = pressed ? forecast( copy( planA ), { think: bot.react, slow: 1.1 } ).length - planA.lost.length : 0;
		for ( const b of stopsOf( planA ) ) {
			const planB = go( planA, b );
			value = Math.max( value, worth( planB ) );
			for ( const c of stopsOf( planB ) ) {
				value = Math.max( value, worth( go( planB, c ) ) );
			}
		}
		value -= doomed * 400;
		if ( value > most ) {
			most = value;
			best = a;
		}
	}
	return best;
}

/** A planner that sits on its hands while a star has been about for less than a quarter of a minute. */
function staller( run, bot ) {
	const star = [ ...run.riders, ...run.waiting ].find( ( passenger ) => TYPES[ passenger.type ].alone );
	return star && star.stared < 15 ? null : planner( run, bot );
}

const POLICIES = {
	nearest,
	staller,
	fifo,
	urgent,
	planner,
	parked: () => null,
	random: ( run, bot ) => ( here( run ) + 1 + Math.floor( draw( bot ) * ( run.floors - 1 ) ) ) % run.floors,
};

/**
 * Decides where the car goes next, if it is time to decide.
 *
 * @return {number|null} A floor, or null for "nothing yet".
 */
function decide( run, bot ) {
	const car = run.car;
	if ( run.phase !== 'play' && run.phase !== 'last' ) {
		bot.since = null;
		return null;
	}
	if ( car.floor < 0 || car.doors !== 'open' ) {
		// On the way, or the doors are moving: hands off.
		bot.since = null;
		return null;
	}
	// Wait for people to step in. A hasty player does not wait for the slow ones.
	const next = car.boarding ? run.waiting.find( ( waiter ) => waiter.id === car.boarding.id ) : boardersAt( run, car.floor )[ 0 ];
	const slow = next && TYPES[ next.type ].board > 0.5;
	if ( next && ! ( bot.hastyNow && slow ) ) {
		bot.since = null;
		return null;
	}
	// Is there anything to go for? The pause before deciding starts when there is.
	const elsewhere = run.riders.some( ( rider ) => rider.to !== car.floor ) || run.waiting.some( ( waiter ) => waiter.from !== car.floor );
	if ( ! elsewhere || bot.policy === 'parked' ) {
		bot.since = null;
		return null;
	}
	if ( bot.since === null ) {
		bot.since = run.time;
		bot.wait = bot.react * ( 0.7 + 0.6 * draw( bot ) );
		bot.hastyNow = draw( bot ) < bot.hasty;
	}
	if ( run.time - bot.since < bot.wait ) {
		return null;
	}
	bot.since = null;
	const pick = POLICIES[ bot.policy ]( run, bot );
	if ( pick === null || pick === car.floor ) {
		return null;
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
	return floor;
}

/**
 * Plays one step: decides, after a pause, where the car goes next, and
 * sends it there as a tap on that floor would.
 *
 * @param {Object} run
 * @param {Object} bot
 */
export function drive( run, bot ) {
	const floor = decide( run, bot );
	if ( floor !== null ) {
		goTo( run, floor );
	}
}

/**
 * Plays one step with a thumb: the same decisions, but made by dragging.
 * Each trip is a press, a drag of about a fifth of a second with a little
 * wobble, a short hold and a lift, all sent through the real classifier
 * (input.js), so what is tested is what a finger does.
 *
 * @param {Object} run
 * @param {Object} bot
 * @param {Object} thumb From createThumb(); its perFloor says how far a floor is.
 */
export function driveByThumb( run, bot, thumb ) {
	const apply = ( commands ) => {
		for ( const command of commands ) {
			if ( command.type === 'steer' ) {
				steer( run, command.floors );
			} else if ( command.type === 'release' ) {
				release( run );
			}
		}
	};
	if ( bot.hand ) {
		const hand = bot.hand;
		hand.step++;
		if ( run.phase !== 'play' && run.phase !== 'last' ) {
			apply( thumb.cancel( 1 ) );
			bot.hand = null;
			return;
		}
		if ( hand.step <= hand.steps ) {
			const part = hand.step / hand.steps;
			// Ease out, as a thumb slows into its target, with a pixel or two of wobble.
			const eased = 1 - ( 1 - part ) * ( 1 - part );
			const wobble = hand.step === hand.steps ? 0 : ( draw( bot ) - 0.5 ) * 3;
			apply( thumb.move( 1, 100 + ( draw( bot ) - 0.5 ) * 6, hand.y0 - hand.travel * eased + wobble ) );
		} else if ( hand.step > hand.steps + hand.rest ) {
			apply( thumb.up( 1, 100, hand.y0 - hand.travel ) );
			bot.hand = null;
		}
		return;
	}
	const floor = decide( run, bot );
	if ( floor === null ) {
		return;
	}
	// Let go up to a third of a floor off, either way: snapping makes up for it.
	const off = ( draw( bot ) - 0.5 ) * 0.66;
	const from = run.car.floor >= 0 ? run.car.floor : run.car.pos;
	bot.hand = { step: 0, steps: 8 + Math.floor( draw( bot ) * 8 ), rest: 2, y0: 500, travel: ( floor + off - from ) * thumb.perFloor };
	apply( thumb.down( 1, 100, 500 ) );
}

export { STEP, CAR, PATIENCE };
