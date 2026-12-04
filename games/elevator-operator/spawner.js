/**
 * Who turns up, where and when.
 *
 * Arrivals follow the round's pace, but a passenger is only sent if the
 * building can still be served: a forecast of a plain, competent operator
 * (plan.js) must get to them in time without losing anyone who would
 * otherwise have been reached. An operator who falls behind is not buried;
 * one who keeps up gets more customers, and more tips.
 */

import { TYPES, PATIENCE, SHIFT, roundRules, draw } from './rules.js';
import { sketch, forecast } from './plan.js';

/** The margins the forecast is given. Exported so the check tool can break them on purpose. */
export const ADMIT = {
	on: true,
	// Seconds the forecast's operator thinks at each stop.
	think: 0.55,
	// A scale on every duration in the forecast.
	slow: 1.2,
	// Seconds of patience everyone must still have when they are reached.
	spare: 1.5,
	// Candidates tried each time an arrival is due.
	tries: 4,
	// Seconds before trying again when none could be sent.
	retry: 0.35,
};

export function beginShift( run ) {
	const rules = roundRules( run.round );
	const upper = run.floors - 1;
	// Two floors the round's crowd tends to head for.
	const hot = 1 + Math.floor( draw( run ) * upper );
	let other = 1 + Math.floor( draw( run ) * upper );
	if ( other === hot ) {
		other = 1 + ( hot % upper );
	}
	run.spawn = {
		due: SHIFT.first,
		hot,
		other,
		// When the lobby fills, a little either side of the round's time.
		rushAt: rules.rush ? rules.rush.at + Math.round( ( draw( run ) * 2 - 1 ) * 3 ) : null,
		rushWarned: false,
		rushBegun: false,
		rushLeft: 0,
		rushDue: 0,
		count: 0,
		// Arrivals put off because the building could not take them.
		held: 0,
	};
}

/** Whether one more passenger could still be served, and nobody else lost to them. */
export function admits( run, candidate ) {
	if ( ! ADMIT.on ) {
		return true;
	}
	const trim = ( plan ) => {
		for ( const waiter of plan.waiting ) {
			waiter.patience -= ADMIT.spare;
		}
		for ( const rider of plan.riders ) {
			rider.patience -= ADMIT.spare * PATIENCE.rideRate;
		}
		return plan;
	};
	const options = { think: ADMIT.think, slow: ADMIT.slow };
	const lostWith = forecast( trim( sketch( run, candidate ) ), options );
	if ( lostWith.length === 0 ) {
		return true;
	}
	if ( lostWith.includes( candidate.id ) ) {
		return false;
	}
	// Someone is lost either way. The newcomer must not add to them.
	const lostWithout = forecast( trim( sketch( run ) ), options );
	return lostWith.every( ( id ) => lostWithout.includes( id ) );
}

function pickType( run, mix ) {
	let roll = draw( run );
	for ( const [ type, weight ] of Object.entries( mix ) ) {
		roll -= weight;
		if ( roll < 0 ) {
			return type;
		}
	}
	return 'clerk';
}

function candidate( run, rules, attempt ) {
	const upper = run.floors - 1;
	const anyUpper = () => 1 + Math.floor( draw( run ) * upper );
	// Later tries fall back to the plainest passenger.
	let type = attempt < 2 ? pickType( run, rules.mix ) : 'clerk';
	const present = [ ...run.waiting, ...run.riders ];
	if ( TYPES[ type ].alone && present.some( ( passenger ) => TYPES[ passenger.type ].alone ) ) {
		type = 'clerk';
	}
	if ( type === 'kid' && present.filter( ( passenger ) => passenger.type === 'kid' ).length >= 2 ) {
		type = 'clerk';
	}
	let from;
	let to;
	const roll = draw( run );
	const last = run.waiting[ run.waiting.length - 1 ];
	if ( roll < 0.22 && last && ! TYPES[ last.type ].alone && ! TYPES[ type ].alone ) {
		// A companion: same floor, same way. The makings of a combo.
		from = last.from;
		to = last.to;
	} else if ( roll < 0.55 ) {
		from = 0;
		const pick = draw( run );
		to = pick < 0.4 ? run.spawn.hot : pick < 0.6 ? run.spawn.other : anyUpper();
	} else if ( roll < 0.84 || upper < 2 ) {
		from = anyUpper();
		to = 0;
	} else {
		from = anyUpper();
		to = draw( run ) < 0.5 ? run.spawn.hot : anyUpper();
		if ( to === from ) {
			to = 1 + ( from % upper );
		}
	}
	return { id: -1, type, from, to };
}

function fits( run, person ) {
	if ( person.from === person.to ) {
		return false;
	}
	if ( run.waiting.filter( ( waiter ) => waiter.from === person.from ).length >= SHIFT.perFloor ) {
		return false;
	}
	return run.waiting.length < run.floors + 3;
}

function trySend( run, add, person ) {
	const full = TYPES[ person.type ].patience * roundRules( run.round ).patience;
	const imagined = { ...person, patience: full, full };
	if ( ! fits( run, imagined ) || ! admits( run, imagined ) ) {
		return false;
	}
	add( run, { type: person.type, from: person.from, to: person.to } );
	run.spawn.count++;
	return true;
}

/**
 * Sends whoever is due this step.
 *
 * @param {Object}   run
 * @param {Function} add addPassenger from sim.js.
 */
export function arrivals( run, add ) {
	if ( run.phase !== 'play' ) {
		return;
	}
	const rules = roundRules( run.round );
	const spawn = run.spawn;
	const open = run.clock < SHIFT.length;

	// The rush: announced, then the lobby fills with people for two floors.
	if ( spawn.rushAt !== null && open ) {
		if ( ! spawn.rushWarned && run.clock >= spawn.rushAt - SHIFT.rushWarn ) {
			spawn.rushWarned = true;
			run.events.push( { type: 'rushwarn', seconds: SHIFT.rushWarn } );
		}
		if ( ! spawn.rushBegun && run.clock >= spawn.rushAt ) {
			spawn.rushBegun = true;
			spawn.rushLeft = rules.rush.count;
			spawn.rushDue = run.clock;
			run.events.push( { type: 'rush', count: rules.rush.count } );
		}
	}
	if ( spawn.rushLeft > 0 ) {
		if ( run.clock > spawn.rushAt + 12 ) {
			// The building never had room: the rest of the crowd went elsewhere.
			spawn.rushLeft = 0;
		} else if ( run.clock >= spawn.rushDue ) {
			const type = rules.mix.granny && draw( run ) < 0.25 ? 'granny' : 'clerk';
			const to = draw( run ) < 0.6 ? spawn.hot : spawn.other;
			if ( trySend( run, add, { type, from: 0, to } ) ) {
				spawn.rushLeft--;
				spawn.rushDue = run.clock + SHIFT.rushGap;
			} else {
				spawn.rushDue = run.clock + ADMIT.retry;
			}
		}
	}

	if ( ! open ) {
		return;
	}
	const present = run.waiting.length + run.riders.length;
	if ( present === 0 && spawn.due > run.clock + SHIFT.idle ) {
		// Never nothing to do for long.
		spawn.due = run.clock + SHIFT.idle;
	}
	if ( run.clock < spawn.due ) {
		return;
	}
	// A first-timer meets one passenger at a time until the first delivery.
	if ( run.lesson && run.delivered === 0 && present >= 1 ) {
		spawn.due = run.clock + ADMIT.retry;
		return;
	}
	let sent = false;
	if ( spawn.count === 0 && run.round === 1 ) {
		// The first of a session is in the lobby, where the car is waiting.
		sent = trySend( run, add, { type: 'clerk', from: 0, to: 1 + Math.floor( draw( run ) * ( run.floors - 1 ) ) } );
	}
	for ( let attempt = 0; attempt < ADMIT.tries && ! sent; attempt++ ) {
		sent = trySend( run, add, candidate( run, rules, attempt ) );
	}
	if ( sent ) {
		spawn.due = run.clock + rules.every * ( 0.65 + 0.7 * draw( run ) );
	} else {
		spawn.held++;
		spawn.due = run.clock + ADMIT.retry;
	}
}
