/**
 * The building, with no screen: the car, the doors, who is waiting and who
 * is riding, patience, tips and strikes. It runs on a fixed step and is
 * deterministic for a seed and the same commands, so Node can play it.
 *
 * A run is plain data, so structuredClone() copies it. Things the screen
 * should show or sound are pushed to run.events; reading them is optional.
 */

import { STEP, CAR, TYPES, PATIENCE, TIPS, STRIKES, SHIFT, SESSION, roundRules, draw, secondsLeft, tipOf } from './rules.js';
import { boarders } from './plan.js';
import { arrivals, beginShift } from './spawner.js';

/**
 * @param {Object}  options
 * @param {number}  options.seed
 * @param {number}  options.round  The round to start on, from 1.
 * @param {boolean} options.lesson A first-time player: nobody storms off until the first delivery.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, round = 1, lesson = false } = {} ) {
	const run = {
		seed,
		rng: ( seed * 2654435761 ) | 0,
		time: 0,
		round: 0,
		floors: 0,
		// How long this round has been played.
		clock: 0,
		// play (passengers arriving), last (none arriving, some left), between
		// (round done, waiting for nextRound), over (three strikes) or done.
		phase: 'play',
		lesson,
		car: {
			pos: 0,
			vel: 0,
			goal: 0,
			held: false,
			// The floor the car is level with and stopped at, or -1.
			floor: 0,
			// shut, opening, open or closing, and how far open from 0 to 1.
			doors: 'opening',
			door: 0,
			// Seconds until the next person steps out or in.
			busy: 0,
			// Who is stepping in: { id, left }.
			boarding: null,
			// Whether this stop has already said why someone was left behind.
			told: false,
			// A kid's stop: seconds left of it, and the floor last stopped at.
			pause: 0,
			stopped: 0,
			// Deliveries at stops in a row without turning back.
			sweep: { count: 0, dir: 0, last: 0 },
			// Whether anything happened at this stop.
			useful: false,
		},
		riders: [],
		waiting: [],
		nextId: 1,
		strikes: 0,
		tips: 0,
		delivered: 0,
		// Seconds left of the calm after a strike.
		calm: 0,
		lastStrikeAt: -Infinity,
		roundTips: 0,
		roundStrikes: 0,
		roundDelivered: 0,
		// What the play has added up to, for summaries and the check tool.
		stats: { combos: 0, comboTips: 0, sweeps: 0, sweepTips: 0, happy: 0, spawned: 0, cleanRounds: 0, wasted: 0, stops: 0 },
		spawn: null,
		events: [],
	};
	startRound( run, round );
	return run;
}

/** Copies a run, events and all. */
export const cloneRun = ( run ) => structuredClone( run );

function startRound( run, round ) {
	const rules = roundRules( round );
	run.round = round;
	run.floors = rules.floors;
	run.clock = 0;
	run.phase = 'play';
	run.roundTips = 0;
	run.roundStrikes = 0;
	run.roundDelivered = 0;
	run.calm = 0;
	const car = run.car;
	car.goal = Math.round( Math.max( 0, Math.min( run.floors - 1, car.pos ) ) );
	car.held = false;
	car.sweep = { count: 0, dir: 0, last: car.goal };
	beginShift( run );
	run.events.push( { type: 'round', round, floors: run.floors, intro: rules.intro || null } );
}

/** Moves on from the pause between rounds. */
export function nextRound( run ) {
	if ( run.phase === 'between' ) {
		startRound( run, run.round + 1 );
	}
}

/*
 * Commands. These are all the operator can do.
 */

const clampFloor = ( run, value ) => Math.max( 0, Math.min( run.floors - 1, value ) );
const playing = ( run ) => run.phase === 'play' || run.phase === 'last';

/** The thumb takes the car: it will follow steer() until release(). */
export function hold( run ) {
	if ( ! playing( run ) || run.car.held ) {
		return;
	}
	run.car.held = true;
	// From where the car is, or is stopped, so nothing jumps.
	run.car.goal = run.car.floor >= 0 ? run.car.floor : run.car.pos;
}

/** Moves the point the car follows, by floors. Up is positive. */
export function steer( run, floors ) {
	if ( ! playing( run ) || ! Number.isFinite( floors ) ) {
		return;
	}
	hold( run );
	run.car.goal = clampFloor( run, run.car.goal + floors );
}

/** Lets go: the car goes level with the floor nearest the thumb. */
export function release( run ) {
	if ( ! playing( run ) || ! run.car.held ) {
		return;
	}
	run.car.held = false;
	run.car.goal = Math.round( clampFloor( run, run.car.goal ) );
}

/** Sends the car to a floor, as a tap on that floor does. */
export function goTo( run, floor ) {
	if ( ! playing( run ) || ! Number.isFinite( floor ) ) {
		return;
	}
	run.car.held = false;
	run.car.goal = Math.round( clampFloor( run, floor ) );
}

/** The floor the car would stop at if the thumb let go now. */
export const aimedFloor = ( run ) => Math.round( clampFloor( run, run.car.goal ) );

/*
 * Passengers.
 */

/**
 * Puts a passenger on a floor. The spawner calls this; so does the debug hook.
 *
 * @return {Object|null} The passenger, or null if the floors make no sense.
 */
export function addPassenger( run, { type = 'clerk', from = 0, to = 1, patience } ) {
	if ( ! TYPES[ type ] || from === to || from < 0 || to < 0 || from >= run.floors || to >= run.floors || ! Number.isInteger( from ) || ! Number.isInteger( to ) ) {
		return null;
	}
	const full = patience ?? TYPES[ type ].patience * roundRules( run.round ).patience;
	const passenger = { id: run.nextId++, type, from, to, patience: full, full, bornAt: run.time, riding: false, warnedAt: null, boardedAt: null };
	run.waiting.push( passenger );
	run.stats.spawned++;
	run.events.push( { type: 'spawn', id: passenger.id, kind: type, from, to } );
	return passenger;
}

/** Whether nobody may storm off yet: the opening seconds, and a first-timer's first delivery. */
export function sheltered( run ) {
	return run.time < STRIKES.firstSafe || ( run.lesson && run.delivered === 0 && run.time < STRIKES.lessonSafe );
}

/** Who would step in now if the doors were open on a floor, in order. */
export const boardersAt = ( run, floor ) => boarders( run.riders, run.waiting, floor );

function strike( run, passenger, list ) {
	list.splice( list.indexOf( passenger ), 1 );
	run.strikes++;
	run.roundStrikes++;
	run.calm = STRIKES.grace;
	run.lastStrikeAt = run.time;
	run.events.push( {
		type: 'strike',
		id: passenger.id,
		kind: passenger.type,
		floor: passenger.riding ? Math.round( run.car.pos ) : passenger.from,
		riding: passenger.riding,
		warnedAt: passenger.warnedAt,
		bornAt: passenger.bornAt,
		strikes: run.strikes,
	} );
	if ( run.car.boarding?.id === passenger.id ) {
		run.car.boarding = null;
	}
	if ( run.strikes >= STRIKES.most ) {
		run.phase = 'over';
		run.events.push( { type: 'over', tips: run.tips, round: run.round } );
	}
}

function drain( run ) {
	if ( run.calm > 0 ) {
		// The calm after a strike: every clock in the building stops.
		run.calm = Math.max( 0, run.calm - STEP );
		return;
	}
	const car = run.car;
	const safe = sheltered( run );
	// The least patience anyone is taken to while nobody may storm off.
	const least = PATIENCE.warn * 0.5;
	// Nobody about to step in loses patience at an open door.
	const atDoor = car.floor >= 0 && ( car.doors === 'open' || car.doors === 'opening' ) ? boardersAt( run, car.floor ) : [];
	let lost = null;
	let lostFrom = null;
	const tick = ( passenger, list, rate ) => {
		if ( ! atDoor.includes( passenger ) ) {
			passenger.patience -= STEP * rate;
		}
		if ( safe ) {
			passenger.patience = Math.max( passenger.patience, Math.min( least * rate, passenger.full ) );
		}
		if ( passenger.warnedAt === null && secondsLeft( passenger ) <= PATIENCE.warn ) {
			passenger.warnedAt = run.time;
			run.events.push( { type: 'warn', id: passenger.id, kind: passenger.type, riding: passenger.riding } );
		}
		if ( passenger.patience <= 0 && ! lost ) {
			lost = passenger;
			lostFrom = list;
		}
	};
	for ( const passenger of run.waiting ) {
		tick( passenger, run.waiting, 1 );
	}
	for ( const passenger of run.riders ) {
		tick( passenger, run.riders, PATIENCE.rideRate );
	}
	// One strike at a time: the calm that follows covers everyone else.
	if ( lost ) {
		strike( run, lost, lostFrom );
	}
}

/*
 * The car.
 */

function openDoors( run ) {
	const car = run.car;
	const floor = car.floor;
	car.doors = 'open';
	car.door = 1;
	car.busy = 0;
	car.useful = false;
	car.told = false;
	run.stats.stops++;
	// Everyone for this floor steps out, and their tips are settled now.
	const out = run.riders.filter( ( rider ) => rider.to === floor );
	const combo = Math.min( out.length, TIPS.combo.length - 1 );
	// They are out and paid the moment the doors are open, so a thumb that
	// leaves early never carries anyone off again. The screen staggers them.
	out.forEach( ( passenger, index ) => {
		const base = tipOf( passenger );
		const tip = Math.round( base * TIPS.combo[ combo ] );
		const happy = passenger.patience / passenger.full >= TIPS.fullAbove;
		run.riders.splice( run.riders.indexOf( passenger ), 1 );
		run.tips += tip;
		run.roundTips += tip;
		run.delivered++;
		run.roundDelivered++;
		if ( happy ) {
			run.stats.happy++;
		}
		run.stats.comboTips += tip - base;
		car.useful = true;
		run.events.push( { type: 'deliver', id: passenger.id, kind: passenger.type, floor, tip, happy, combo: out.length, index, share: passenger.patience / passenger.full } );
	} );
	const sweep = car.sweep;
	if ( out.length ) {
		const dir = Math.sign( floor - sweep.last );
		if ( sweep.count === 0 || dir === 0 ) {
			sweep.count = Math.max( 1, sweep.count );
		} else if ( sweep.dir === 0 || dir === sweep.dir ) {
			sweep.count++;
			sweep.dir = dir;
		} else {
			// Turned back: this stop and the one before start a new sweep.
			sweep.count = 2;
			sweep.dir = dir;
		}
		sweep.last = floor;
		if ( out.length > 1 ) {
			run.stats.combos++;
			run.events.push( { type: 'combo', floor, count: out.length, times: TIPS.combo[ combo ] } );
		}
		if ( sweep.count >= TIPS.sweepFrom ) {
			const bonus = Math.min( TIPS.sweepMost, TIPS.sweepBonus * ( sweep.count - TIPS.sweepFrom + 1 ) );
			run.tips += bonus;
			run.roundTips += bonus;
			run.stats.sweeps++;
			run.stats.sweepTips += bonus;
			run.events.push( { type: 'sweep', floor, count: sweep.count, bonus } );
		}
	}
	run.events.push( { type: 'open', floor } );
}

/** One person steps out, or in, when the last has cleared the door. */
function exchange( run ) {
	const car = run.car;
	if ( car.boarding ) {
		car.boarding.left -= STEP;
		if ( car.boarding.left > 0 ) {
			return;
		}
		const index = run.waiting.findIndex( ( waiter ) => waiter.id === car.boarding.id );
		car.boarding = null;
		if ( index >= 0 ) {
			const [ passenger ] = run.waiting.splice( index, 1 );
			passenger.riding = true;
			passenger.boardedAt = run.time;
			passenger.patience = Math.max( passenger.patience, passenger.full * PATIENCE.relief );
			// A fresh warning for the ride, if it comes to that.
			passenger.warnedAt = secondsLeft( passenger ) <= PATIENCE.warn ? passenger.warnedAt : null;
			run.riders.push( passenger );
			car.useful = true;
			run.events.push( { type: 'board', id: passenger.id, kind: passenger.type, floor: car.floor } );
		}
		return;
	}
	car.busy -= STEP;
	if ( car.busy > 0 ) {
		return;
	}
	const [ next ] = boardersAt( run, car.floor );
	if ( next ) {
		car.boarding = { id: next.id, left: TYPES[ next.type ].board, full: TYPES[ next.type ].board };
		return;
	}
	if ( ! car.told ) {
		// Someone is left on the landing: say why, once a stop.
		const here = run.waiting.filter( ( waiter ) => waiter.from === car.floor );
		const reason = ! here.length
			? null
			: run.riders.some( ( rider ) => TYPES[ rider.type ].alone ) || ( run.riders.length && here.every( ( waiter ) => TYPES[ waiter.type ].alone ) )
				? 'alone'
				: run.riders.length >= CAR.capacity
					? 'full'
					: null;
		if ( reason ) {
			car.told = true;
			run.events.push( { type: 'refused', floor: car.floor, reason } );
		}
	}
}

/** Whether the stop is finished: nobody left to step out or in. */
export function settled( run ) {
	const car = run.car;
	return car.floor >= 0 && car.doors === 'open' && ! car.boarding && boardersAt( run, car.floor ).length === 0;
}

function moveCar( run ) {
	const car = run.car;
	car.goal = clampFloor( run, car.goal );
	if ( car.floor >= 0 ) {
		// Stopped at a floor. The moment the thumb asks, the car is away: the
		// operator pulls the gates shut on the move, so a drag never waits.
		const leaving = car.held ? Math.abs( car.goal - car.floor ) > CAR.nudge : car.goal !== car.floor;
		if ( ! leaving ) {
			if ( car.doors === 'open' ) {
				exchange( run );
			} else {
				car.doors = 'opening';
				car.door = Math.min( 1, car.door + STEP / CAR.doorOpen );
				if ( car.door >= 1 ) {
					openDoors( run );
				}
			}
			return;
		}
		if ( car.doors === 'open' ) {
			car.boarding = null;
			if ( ! car.useful ) {
				run.stats.wasted++;
				car.sweep.count = 0;
				car.sweep.dir = 0;
			}
			run.events.push( { type: 'close', floor: car.floor } );
		}
		car.doors = 'closing';
		car.stopped = car.floor;
		car.floor = -1;
		run.events.push( { type: 'depart', floor: car.stopped } );
	}
	if ( car.doors === 'closing' ) {
		car.door = Math.max( 0, car.door - STEP / CAR.doorClose );
		if ( car.door <= 0 ) {
			car.doors = 'shut';
		}
	}
	if ( car.pause > 0 ) {
		car.pause -= STEP;
		return;
	}
	const gap = car.goal - car.pos;
	const wanted = Math.sign( gap ) * Math.min( CAR.maxSpeed, Math.sqrt( 2 * CAR.brake * Math.abs( gap ) ) );
	const rate = Math.abs( wanted ) < Math.abs( car.vel ) || Math.sign( wanted ) !== Math.sign( car.vel ) ? CAR.brake : CAR.accel;
	const change = wanted - car.vel;
	car.vel += Math.sign( change ) * Math.min( Math.abs( change ), rate * STEP );
	const before = car.pos;
	car.pos += car.vel * STEP;
	const passed = Math.sign( car.goal - car.pos ) !== Math.sign( gap ) && gap !== 0;
	if ( passed || ( Math.abs( car.goal - car.pos ) < 0.012 && Math.abs( car.vel ) < 0.8 ) ) {
		// There, or a hair past: the car stops dead on the mark and never overshoots.
		car.pos = car.goal;
		car.vel = 0;
	}
	const top = run.floors - 1;
	if ( car.pos < 0 || car.pos > top ) {
		// The buffers: the car never leaves the shaft.
		car.pos = Math.max( 0, Math.min( top, car.pos ) );
		car.vel = 0;
	}
	// A kid aboard has pressed every button: the car stops at each floor it reaches.
	if ( car.pos !== before && run.riders.some( ( rider ) => rider.type === 'kid' ) ) {
		// The floor reached or passed this step, if any.
		const crossed = car.pos > before ? Math.floor( car.pos ) : Math.ceil( car.pos );
		const reached = car.pos > before ? crossed > before : crossed < before;
		if ( reached && crossed !== car.stopped && ! ( ! car.held && crossed === car.goal ) ) {
			car.pos = crossed;
			car.vel = 0;
			car.pause = CAR.kidPause;
			car.stopped = crossed;
			run.events.push( { type: 'kidstop', floor: crossed } );
			return;
		}
	}
	if ( ! car.held && car.pos === car.goal && car.vel === 0 ) {
		// Level with a floor and let go: the doors open.
		car.floor = car.goal;
		car.stopped = car.floor;
		// From however far shut the gates had got.
		car.doors = 'opening';
		car.boarding = null;
		run.events.push( { type: 'arrive', floor: car.floor } );
	}
}

/**
 * Advances the run by one step.
 *
 * @param {Object} run
 */
export function advance( run ) {
	if ( ! playing( run ) ) {
		return;
	}
	if ( run.events.length > 600 ) {
		// Nobody is reading: keep the newest and let the rest go.
		run.events.splice( 0, run.events.length - 200 );
	}
	run.time += STEP;
	run.clock += STEP;
	arrivals( run, addPassenger );
	moveCar( run );
	drain( run );
	if ( run.phase === 'play' && run.clock >= SHIFT.length && run.spawn.rushLeft === 0 ) {
		run.phase = 'last';
		run.events.push( { type: 'last' } );
	}
	if ( run.phase === 'last' && run.waiting.length === 0 && run.riders.length === 0 ) {
		// The building is empty: the round is done.
		if ( run.roundStrikes === 0 ) {
			run.tips += TIPS.cleanRound;
			run.roundTips += TIPS.cleanRound;
			run.stats.cleanRounds++;
		}
		const last = run.round >= SESSION;
		run.phase = last ? 'done' : 'between';
		run.car.held = false;
		run.events.push( { type: last ? 'done' : 'roundEnd', round: run.round, tips: run.roundTips, strikes: run.roundStrikes, delivered: run.roundDelivered, clean: run.roundStrikes === 0 } );
	}
}

export { STEP, draw };
