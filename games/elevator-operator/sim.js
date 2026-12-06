/**
 * The building, with no screen: the car, the doors, who is waiting and who
 * is riding, patience, tips and strikes. It runs on a fixed step and is
 * deterministic for a seed and the same commands, so Node can play it.
 *
 * A run is plain data, so structuredClone() copies it. Things the screen
 * should show or sound are pushed to run.events; reading them is optional.
 */

import { STEP, CAR, TYPES, PATIENCE, TIPS, STRIKES, SHIFT, SESSION, roundRules, patienceOf, draw, secondsLeft, rideRateOf, payStop, chainStop } from './rules.js';
import { boarders, leadFor, starStruck, staring, STAR_RULES } from './plan.js';
import { arrivals, beginShift } from './spawner.js';

/**
 * @param {Object}  options
 * @param {number}  options.seed
 * @param {number}  options.round  The round to start on, from 1.
 * @param {boolean} options.lesson A first-time player: a gentle first round, and nobody storms off until the first delivery.
 * @param {boolean} options.novice One of a player's first sessions: a more patient second round.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, round = 1, lesson = false, novice = false } = {} ) {
	const run = {
		seed,
		rng: ( seed * 2654435761 ) | 0,
		time: 0,
		// Steps played, for things done every few steps.
		tick: 0,
		round: 0,
		floors: 0,
		// How long this round has been played, and how much of that came
		// before a first-timer's first delivery, which the round does not count.
		clock: 0,
		late: 0,
		// play (passengers arriving), last (none arriving, some left), between
		// (round done, waiting for nextRound), over (three strikes) or done.
		phase: 'play',
		lesson,
		// One of a player's first sessions: the second round is more patient.
		novice,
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
			// Seconds before the next person may step in.
			busy: 0,
			// Who is stepping in: { id, left, full }.
			boarding: null,
			// Whether this stop has already said why someone was left behind.
			told: false,
			// A kid's stop: seconds left of it, and the floor last stopped at.
			pause: 0,
			stopped: 0,
			// Delivering stops in a row without turning back.
			chain: { count: 0, dir: 0, last: 0 },
			// Whether anything happened at this stop.
			useful: false,
		},
		riders: [],
		waiting: [],
		nextId: 1,
		strikes: 0,
		tips: 0,
		delivered: 0,
		// Full tips in a row.
		streak: 0,
		// Seconds left of the calm after a strike.
		calm: 0,
		lastStrikeAt: -Infinity,
		lastWarnAt: -Infinity,
		roundTips: 0,
		roundStrikes: 0,
		roundDelivered: 0,
		// Stars who gave up and took the stairs this round.
		roundStarsLeft: 0,
		// What the play has added up to, for summaries and the check tool.
		stats: { combos: 0, comboTips: 0, chains: 0, chainTips: 0, bestStreak: 0, bestChain: 0, bonus: 0, full: 0, spawned: 0, cleanRounds: 0, wasted: 0, stops: 0, kidStops: 0, kidHops: 0, starsLeft: 0 },
		spawn: null,
		events: [],
	};
	startRound( run, round );
	return run;
}

/** Copies a run, events and all. */
export const cloneRun = ( run ) => structuredClone( run );

/** The rules of the round a run is in. */
export const rulesOf = ( run ) => roundRules( run.round, run.lesson );

function startRound( run, round ) {
	run.round = round;
	const rules = rulesOf( run );
	run.floors = rules.floors;
	run.clock = 0;
	run.late = 0;
	run.phase = 'play';
	run.roundTips = 0;
	run.roundStrikes = 0;
	run.roundDelivered = 0;
	run.roundStarsLeft = 0;
	const car = run.car;
	car.goal = Math.round( Math.max( 0, Math.min( run.floors - 1, car.pos ) ) );
	car.held = false;
	car.chain = { count: 0, dir: 0, last: car.goal };
	beginShift( run );
	run.events.push( { type: 'round', round, floors: run.floors, intro: rules.intro || null } );
}

/** Moves on from the pause between rounds. */
export function nextRound( run ) {
	if ( run.phase === 'between' ) {
		startRound( run, run.round + 1 );
	}
}

/** Seconds of this round's arrivals gone, from 0 to SHIFT.length. */
export const shiftGone = ( run ) => Math.max( 0, Math.min( SHIFT.length, run.clock - run.late ) );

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
	const full = Number.isFinite( patience ) && patience > 0 ? patience : patienceOf( type, run.round, run.lesson, run.novice );
	// stepped: seconds of stepping in already done, kept if the car leaves mid-step.
	const passenger = { id: run.nextId++, type, from, to, patience: full, full, bornAt: run.time, riding: false, warnedAt: null, lead: undefined, boardedAt: null, stepped: 0, stared: 0 };
	run.waiting.push( passenger );
	run.stats.spawned++;
	run.events.push( { type: 'spawn', id: passenger.id, kind: type, from, to } );
	return passenger;
}

/** Whether nobody may storm off yet: the opening seconds, and a first-timer's first delivery. */
export function sheltered( run ) {
	return run.time < STRIKES.firstSafe || ( run.lesson && run.delivered === 0 && run.time < STRIKES.lessonSafe );
}

/** Whether a star is in the building. While one is, nobody else steps into the car. */
export const starHere = ( run ) => starStruck( run.riders, run.waiting );

/** Whether everyone else has stopped to stare at a star, their clocks with them. */
export const gawping = ( run ) => staring( run.riders, run.waiting );

/** Who would step in now if the doors were open on a floor, in order. */
export const boardersAt = ( run, floor ) => boarders( run.riders, run.waiting, floor );

function strike( run, passenger, list ) {
	list.splice( list.indexOf( passenger ), 1 );
	run.strikes++;
	run.roundStrikes++;
	run.streak = 0;
	run.calm = STRIKES.grace;
	run.lastStrikeAt = run.time;
	// The car takes nobody aboard while they stamp.
	run.car.busy = Math.max( run.car.busy, STRIKES.stamp );
	if ( run.car.boarding?.id === passenger.id ) {
		run.car.boarding = null;
	}
	// A second chance for everyone else: nobody is closer than this to going too.
	for ( const other of [ ...run.waiting, ...run.riders ] ) {
		if ( secondsLeft( other ) < STRIKES.second ) {
			other.patience = Math.min( other.full, STRIKES.second * ( other.riding ? rideRateOf( other ) : 1 ) );
		}
	}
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
	if ( run.strikes >= STRIKES.most ) {
		run.phase = 'over';
		run.car.held = false;
		run.car.goal = Math.round( clampFloor( run, run.car.goal ) );
		run.events.push( { type: 'over', tips: run.tips, round: run.round } );
	}
}

/** One passenger's patience for one step. Returns true if it has run out. */
function tick( run, passenger, rate, safe, atDoor ) {
	if ( TYPES[ passenger.type ].alone ) {
		// A star's patience is only their tip running down: they never storm
		// off, so they are never warned. The time they have been stared at counts up.
		passenger.patience = Math.max( 0, passenger.patience - STEP * rate );
		passenger.stared += STEP;
		return false;
	}
	const before = passenger.patience;
	if ( ! atDoor || ! atDoor.includes( passenger ) ) {
		passenger.patience -= STEP * rate;
	}
	if ( safe ) {
		// The least patience anyone is taken to while nobody may storm off.
		const least = PATIENCE.warn * 0.5 * ( passenger.riding ? rideRateOf( passenger ) : 1 );
		passenger.patience = Math.max( passenger.patience, Math.min( least, passenger.full ) );
	}
	// The warning goes up while a rescue still fits: sooner when the car has
	// people to let out first, or a long way to come. Worked out ten times a
	// second, each passenger on their own beat.
	if ( passenger.warnedAt === null ) {
		if ( passenger.lead === undefined || ( run.tick + passenger.id ) % 6 === 0 ) {
			passenger.lead = leadFor( run, passenger );
		}
		if ( secondsLeft( passenger ) <= passenger.lead ) {
			if ( run.time - run.lastWarnAt < PATIENCE.warnGap ) {
				// One emergency at a time: someone else's warning has only just
				// gone up, so this one holds on the brink a moment longer.
				passenger.patience = before;
			} else {
				passenger.warnedAt = run.time;
				run.lastWarnAt = run.time;
				run.events.push( { type: 'warn', id: passenger.id, kind: passenger.type, riding: passenger.riding } );
			}
		}
	}
	return passenger.patience <= 0;
}

function drain( run ) {
	if ( run.calm > 0 ) {
		// The calm after a strike: every clock in the building stops.
		run.calm = Math.max( 0, run.calm - STEP );
		return;
	}
	const car = run.car;
	const safe = sheltered( run );
	// A star in the building: everyone else is too busy staring to mind the wait.
	const stare = gawping( run );
	const pace = run.phase === 'last' ? PATIENCE.lastRate : 1;
	// Nobody about to step in loses patience at an open door.
	const atDoor = car.floor >= 0 && car.doors !== 'shut' ? boardersAt( run, car.floor ) : null;
	let lost = null;
	let lostFrom = null;
	for ( let index = 0; index < run.waiting.length; index++ ) {
		const passenger = run.waiting[ index ];
		if ( ( ! stare || TYPES[ passenger.type ].alone ) && tick( run, passenger, pace, safe, atDoor ) && ! lost ) {
			lost = passenger;
			lostFrom = run.waiting;
		}
	}
	for ( let index = 0; index < run.riders.length; index++ ) {
		const passenger = run.riders[ index ];
		if ( ( ! stare || TYPES[ passenger.type ].alone ) && tick( run, passenger, rideRateOf( passenger ) * pace, safe, null ) && ! lost ) {
			lost = passenger;
			lostFrom = run.riders;
		}
	}
	// One strike at a time: the calm that follows covers everyone else.
	if ( lost ) {
		strike( run, lost, lostFrom );
	}
	// A star nobody saw home takes the stairs in the end: no tip and no
	// strike, but the building is not held up for ever.
	for ( const list of [ run.waiting, run.riders ] ) {
		const star = list.find( ( passenger ) => TYPES[ passenger.type ].alone && passenger.stared >= STAR_RULES.leave );
		if ( star ) {
			list.splice( list.indexOf( star ), 1 );
			if ( car.boarding?.id === star.id ) {
				car.boarding = null;
			}
			run.roundStarsLeft++;
			run.stats.starsLeft++;
			run.events.push( { type: 'starLeft', id: star.id, floor: star.riding ? Math.round( car.pos ) : star.from, riding: star.riding } );
		}
	}
}

/*
 * The car.
 */

/** Takes a waiting passenger aboard. */
function stepIn( run, passenger, hop = false ) {
	const index = run.waiting.indexOf( passenger );
	if ( index < 0 ) {
		return;
	}
	run.waiting.splice( index, 1 );
	passenger.riding = true;
	passenger.boardedAt = run.time;
	// A relief: topped up to a share of their patience, and never to less
	// than a ride's warning plus a moment, so a rescue is a rescue.
	passenger.patience = Math.max( passenger.patience, passenger.full * PATIENCE.relief, ( PATIENCE.warn + 1.5 ) * rideRateOf( passenger ) );
	// A fresh warning for the ride, if it comes to that.
	passenger.warnedAt = null;
	passenger.lead = undefined;
	run.riders.push( passenger );
	run.car.useful = true;
	run.events.push( { type: 'board', id: passenger.id, kind: passenger.type, floor: passenger.from, hop } );
}

/**
 * Lets out everyone for a floor and settles their tips. They are out and
 * paid at once, so a thumb that leaves early never carries anyone off
 * again; the screen staggers them.
 *
 * @return {number} How many stepped out.
 */
function letOut( run, floor ) {
	const car = run.car;
	const out = run.riders.filter( ( rider ) => rider.to === floor );
	if ( ! out.length ) {
		return 0;
	}
	const before = run.streak;
	const pay = payStop( out, run.round, run.streak );
	out.forEach( ( passenger, index ) => {
		const tip = pay.tips[ index ];
		run.riders.splice( run.riders.indexOf( passenger ), 1 );
		run.tips += tip;
		run.roundTips += tip;
		run.delivered++;
		run.roundDelivered++;
		if ( pay.full[ index ] ) {
			run.stats.full++;
			run.stats.comboTips += Math.round( tip - tip / pay.combo );
		}
		run.events.push( { type: 'deliver', id: passenger.id, kind: passenger.type, floor, tip, happy: pay.full[ index ], combo: pay.full[ index ] ? pay.combo : 1, index, share: passenger.patience / passenger.full } );
	} );
	run.streak = pay.streak;
	run.stats.bestStreak = Math.max( run.stats.bestStreak, run.streak );
	if ( run.streak < before && before >= 3 ) {
		run.events.push( { type: 'streakEnd', was: before } );
	}
	car.useful = true;
	if ( pay.combo > 1 ) {
		run.stats.combos++;
		run.events.push( { type: 'combo', floor, count: pay.count, times: pay.combo, paid: pay.tips.reduce( ( sum, tip ) => sum + tip, 0 ) } );
	}
	// The chain: one more delivering stop in the same direction, or a new start.
	const had = car.chain.count;
	const bonus = chainStop( car.chain, floor, run.round );
	if ( bonus ) {
		run.tips += bonus;
		run.roundTips += bonus;
		run.stats.chains++;
		run.stats.chainTips += bonus;
	}
	run.stats.bestChain = Math.max( run.stats.bestChain, car.chain.count );
	run.events.push( { type: 'chain', floor, count: car.chain.count, bonus, lost: car.chain.count < had ? had : 0 } );
	return out.length;
}

function openDoors( run ) {
	const car = run.car;
	car.doors = 'open';
	car.door = 1;
	car.useful = false;
	car.told = false;
	run.stats.stops++;
	letOut( run, car.floor );
	run.events.push( { type: 'open', floor: car.floor } );
}

/** One person steps in when the last has cleared the door. */
function exchange( run ) {
	const car = run.car;
	if ( car.busy > 0 ) {
		car.busy -= STEP;
		return;
	}
	if ( car.boarding ) {
		car.boarding.left -= STEP;
		if ( car.boarding.left > 0 ) {
			return;
		}
		const passenger = run.waiting.find( ( waiter ) => waiter.id === car.boarding.id );
		car.boarding = null;
		// Still welcome? A star may have turned up while they were stepping in.
		if ( passenger && boardersAt( run, car.floor ).includes( passenger ) ) {
			stepIn( run, passenger );
		}
		return;
	}
	const [ next ] = boardersAt( run, car.floor );
	if ( next ) {
		// Anyone who was part way in when the car last left picks up where they were.
		const full = TYPES[ next.type ].board;
		car.boarding = { id: next.id, left: Math.max( 0.05, full - next.stepped ), full };
		return;
	}
	if ( ! car.told ) {
		// Someone is left on the landing: say why, once a stop.
		const here = run.waiting.filter( ( waiter ) => waiter.from === car.floor );
		const reason = ! here.length
			? null
			: starHere( run )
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

/** Whether the stop is finished: nobody left to step in. */
export function settled( run ) {
	const car = run.car;
	return car.floor >= 0 && car.doors === 'open' && ! car.boarding && boardersAt( run, car.floor ).length === 0;
}

/**
 * A kid's stop: the doors pop, whoever is for this floor hops out and
 * whoever is waiting hops in, all at once. So a kid aboard turns the car
 * into a stopping service, which is a tool as well as a delay.
 */
function kidStop( run, floor ) {
	const car = run.car;
	car.pos = floor;
	car.vel = 0;
	car.pause = CAR.kidPause;
	car.stopped = floor;
	run.stats.kidStops++;
	const out = CAR.kidHops ? letOut( run, floor ) : 0;
	// Those hopping in leave the last place free, so the car can still take
	// whoever it was on its way to fetch.
	const room = Math.max( 0, CAR.capacity - 1 - run.riders.length );
	const stepping = CAR.kidHops ? boardersAt( run, floor ).slice( 0, room ) : [];
	for ( const passenger of stepping ) {
		stepIn( run, passenger, true );
	}
	run.stats.kidHops += out + stepping.length;
	run.events.push( { type: 'kidstop', floor, out, in: stepping.length } );
}

function moveCar( run ) {
	const car = run.car;
	const over = run.phase === 'over';
	car.goal = clampFloor( run, car.goal );
	if ( car.floor >= 0 ) {
		if ( over ) {
			return;
		}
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
			if ( car.boarding ) {
				// Left on the landing mid-step. They keep how far they had got.
				const passenger = run.waiting.find( ( waiter ) => waiter.id === car.boarding.id );
				if ( passenger ) {
					passenger.stepped = Math.max( passenger.stepped, car.boarding.full - car.boarding.left );
					run.events.push( { type: 'left', id: passenger.id, kind: passenger.type, floor: car.floor } );
				}
				car.boarding = null;
			}
			if ( ! car.useful ) {
				// A stop for nothing ends the chain.
				run.stats.wasted++;
				if ( car.chain.count > 1 ) {
					run.events.push( { type: 'chain', floor: car.floor, count: 0, bonus: 0, lost: car.chain.count } );
				}
				car.chain.count = 0;
				car.chain.dir = 0;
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
	if ( ! over && car.pos !== before && run.riders.some( ( rider ) => rider.type === 'kid' ) ) {
		// The floor reached or passed this step, if any.
		const crossed = car.pos > before ? Math.floor( car.pos ) : Math.ceil( car.pos );
		const reached = car.pos > before ? crossed > before : crossed < before;
		if ( reached && crossed !== car.stopped && ! ( ! car.held && crossed === car.goal ) ) {
			kidStop( run, crossed );
			return;
		}
	}
	if ( ! car.held && car.pos === car.goal && car.vel === 0 ) {
		// Level with a floor and let go: the doors open.
		car.floor = car.goal;
		car.stopped = car.floor;
		if ( over ) {
			return;
		}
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
	if ( run.phase === 'over' ) {
		// The shift is lost, but the car still comes to rest at a floor.
		moveCar( run );
		return;
	}
	if ( ! playing( run ) ) {
		return;
	}
	if ( run.events.length > 600 ) {
		// Nobody is reading: keep the newest and let the rest go.
		run.events.splice( 0, run.events.length - 200 );
	}
	run.time += STEP;
	run.clock += STEP;
	run.tick++;
	if ( run.lesson && run.round === 1 && run.delivered === 0 ) {
		// A first-timer's round does not start counting until their first delivery.
		run.late = run.clock;
	}
	arrivals( run, addPassenger );
	moveCar( run );
	drain( run );
	if ( run.phase === 'play' && run.clock - run.late >= SHIFT.length && run.spawn.rushLeft === 0 ) {
		run.phase = 'last';
		run.events.push( { type: 'last' } );
	}
	if ( run.phase === 'last' && run.waiting.length === 0 && run.riders.length === 0 ) {
		// The building is empty: the round is done.
		const last = run.round >= SESSION;
		const clean = run.roundStrikes === 0 && run.roundDelivered >= TIPS.cleanNeeds;
		let bonus = clean ? TIPS.cleanRound * run.round : 0;
		// A shift with no strike, worked to the end: not one that was sat out.
		const spotless = last && run.strikes === 0 && run.roundDelivered >= TIPS.cleanNeeds;
		if ( clean ) {
			run.stats.cleanRounds++;
		}
		if ( spotless ) {
			bonus += TIPS.cleanShift;
		}
		run.tips += bonus;
		run.roundTips += bonus;
		run.stats.bonus += bonus;
		run.phase = last ? 'done' : 'between';
		run.car.held = false;
		run.events.push( { type: last ? 'done' : 'roundEnd', round: run.round, tips: run.roundTips, strikes: run.roundStrikes, delivered: run.roundDelivered, clean, spotless, bonus } );
	}
}

/** How many must be served in the last round for the shift to count as worked to the end. Exported so the check tool can break the rule on purpose. */
export const ENDING = { needs: TIPS.cleanNeeds };

/**
 * How a session ended, so that what the result says is true.
 *
 * @param {Object} run
 * @return {{worked: boolean, kind: string}} worked: the last round was really
 *         played, which is what the celebration is for. kind: "lost" (three
 *         strikes, or not over), "satOut" (the last round ended with hardly
 *         anyone served), "spotless" (nobody lost all shift), "served" (nobody
 *         lost in the last round) or "worked" (finished, with someone lost at the end).
 */
export function ending( run ) {
	if ( run.phase !== 'done' ) {
		return { worked: false, kind: 'lost' };
	}
	if ( run.roundDelivered < ENDING.needs ) {
		return { worked: false, kind: 'satOut' };
	}
	if ( run.strikes === 0 && run.stats.starsLeft === 0 ) {
		return { worked: true, kind: 'spotless' };
	}
	return { worked: true, kind: run.roundStrikes === 0 && run.roundStarsLeft === 0 ? 'served' : 'worked' };
}

export { STEP, draw };
