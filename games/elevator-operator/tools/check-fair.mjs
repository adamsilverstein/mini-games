/**
 * Plays Elevator Operator headless, many times, and checks that it is fair
 * and that sessions come out the shape they should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/elevator-operator/tools/check-fair.mjs
 *
 * It runs the real simulation (sim.js) with players made of numbers (bot.js),
 * seeded as the page seeds them, so a failing run can be watched: open
 * ?debug=1&seed=N&autoplay=1&bot=NAME.
 *
 *   1. The same seed and commands give the same run.
 *   2. Every strike was avoidable. This is not worked out from the game's own
 *      forecast (plan.js): for each strike the session is played again up to
 *      the moment that passenger appeared, and from there a person with a
 *      HUMAN_REACTION reaction takes over the real simulation, with the car
 *      where it was, whoever was aboard still aboard and everyone else still
 *      waiting. Going straight for that passenger must always save them
 *      ("alone"), and in nearly every case some reference player must save
 *      them without losing anyone else who could still be saved ("together").
 *   3. Every strike was warned: the fuming mark was up for WARNING seconds
 *      first, and from the moment it went up a person who drops everything
 *      would still, nearly always, have got there.
 *   4. One mistake does not cascade: strikes are never closer than STRIKE_GAP
 *      seconds, nobody storms off in the first FIRST_SAFE seconds, and a
 *      first-time player loses nobody before their first delivery.
 *   5. Sessions have their shape: a sloppy player is out in about 1.5 to 2.5
 *      minutes, an average one usually finishes inside 5 minutes with a
 *      strike or two, a sharp one finishes clean far more often and earns
 *      much more. Parking the car loses, and so does wandering.
 *   6. Planning pays: a planner clearly out-earns nearest-first with the same
 *      hands, and combos and sweeps are a real share of a good score.
 *   7. Never nothing to do: the first passenger comes at once, and the
 *      building is never empty for long while a round is on.
 *   8. Nothing throws and nothing sticks, whatever is sent: wild commands,
 *      junk passengers, events never read.
 *
 * To see that the check can fail, break a rule on purpose:
 *
 *   --break=flood     the spawner sends everyone, without asking if they can be served
 *   --break=forecast  the spawner's forecast believes the car is three times as fast
 *   --break=courier   couriers have four seconds of patience
 *   --break=grace     no calm after a strike
 *   --break=warn      the warning shows for one second
 *   --break=lesson    a first-time player is not sheltered
 *   --break=easy      everyone is twice as patient
 *
 * Each of those must end with failures and exit code 1.
 */

import { STEP, CAR, TYPES, PATIENCE, STRIKES, SHIFT, ROUNDS, SESSION } from '../rules.js';
import { createRun, cloneRun, advance, nextRound, goTo, hold, steer, release, addPassenger, boardersAt } from '../sim.js';
import { ADMIT } from '../spawner.js';
import { createBot, drive, PROFILES } from '../bot.js';

/* The promises, written out here so that changing rules.js cannot quietly weaken them. */
const HUMAN_REACTION = 0.4;
const WARNING = 5;
const STRIKE_GAP = 4;
const FIRST_SAFE = 20;
const LESSON_SAFE = 70;
// Seconds a player spends on each round summary, for session lengths.
const SUMMARY = 4;
const FIVE_MINUTES = 300;

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const SEEDS = Number( args.seeds ) || 120;

switch ( args.break ) {
	case undefined:
		break;
	case 'flood':
		ADMIT.on = false;
		ROUNDS.forEach( ( round ) => ( round.every *= 0.5 ) );
		break;
	case 'forecast':
		ADMIT.slow = 0.33;
		ADMIT.think = 0;
		ADMIT.spare = 0;
		ROUNDS.forEach( ( round ) => ( round.every *= 0.5 ) );
		break;
	case 'courier':
		TYPES.courier.patience = 4;
		break;
	case 'grace':
		STRIKES.grace = 0;
		break;
	case 'warn':
		PATIENCE.warn = 1;
		break;
	case 'lesson':
		STRIKES.lessonSafe = 0;
		STRIKES.firstSafe = 0;
		break;
	case 'easy':
		ROUNDS.forEach( ( round ) => ( round.patience *= 2 ) );
		break;
	default:
		console.error( `Unknown --break=${ args.break }` );
		process.exit( 2 );
}

let failures = 0;
const kinds = new Map();
/** Counts a failure under its kind: the message with its names and numbers taken out. */
const fail = ( message ) => {
	failures++;
	const kind = message.replace( /^[a-z]+ seed \d+( lesson)?: /, '' ).replace( /-?\d+(\.\d+)?/g, 'N' );
	const seen = kinds.get( kind ) || { count: 0, first: message };
	seen.count++;
	kinds.set( kind, seen );
};

const sorted = ( list ) => list.slice().sort( ( a, b ) => a - b );
const at = ( list, part ) => ( list.length ? sorted( list )[ Math.min( list.length - 1, Math.floor( list.length * part ) ) ] : NaN );
const mean = ( list ) => ( list.length ? list.reduce( ( sum, value ) => sum + value, 0 ) / list.length : NaN );
const minutes = ( seconds ) => `${ Math.floor( Math.round( seconds ) / 60 ) }:${ String( Math.round( seconds ) % 60 ).padStart( 2, '0' ) }`;
const percent = ( part ) => `${ ( part * 100 ).toFixed( 0 ) }%`;

/**
 * Plays a session with a named bot.
 *
 * @param {string}  name
 * @param {number}  seed
 * @param {Object}  options
 * @param {boolean} options.lesson A first-time player's session.
 * @param {number}  options.until  Stop as soon as this passenger exists (to fork there).
 * @param {number}  options.untilTime Stop at this time.
 * @return {Object} The run and what happened in it.
 */
function play( name, seed, { lesson = false, until = null, untilTime = Infinity } = {} ) {
	const run = createRun( { seed, lesson } );
	const bot = createBot( name, seed );
	const log = { strikes: [], rounds: [], summaries: 0, firstSpawn: null, firstDelivery: null, longestIdle: 0, crowd: 0 };
	let idle = 0;
	for ( let step = 0; step < 60 * 900 && run.phase !== 'over' && run.phase !== 'done'; step++ ) {
		if ( run.phase === 'between' ) {
			log.summaries++;
			nextRound( run );
		}
		drive( run, bot );
		advance( run );
		let forked = false;
		for ( const event of run.events ) {
			if ( event.type === 'strike' ) {
				log.strikes.push( { ...event, time: run.time, round: run.round } );
			} else if ( event.type === 'spawn' ) {
				log.firstSpawn ??= run.time;
				forked ||= event.id === until;
			} else if ( event.type === 'deliver' ) {
				log.firstDelivery ??= run.time;
			} else if ( event.type === 'roundEnd' || event.type === 'done' ) {
				log.rounds.push( { length: run.clock, tips: event.tips, strikes: event.strikes } );
			}
		}
		run.events.length = 0;
		if ( forked || run.time >= untilTime ) {
			return { run, bot, log };
		}
		// The building with nobody in it, while passengers are still due.
		if ( run.phase === 'play' && run.clock < SHIFT.length && run.waiting.length + run.riders.length === 0 ) {
			idle += STEP;
			log.longestIdle = Math.max( log.longestIdle, idle );
		} else {
			idle = 0;
		}
		log.crowd = Math.max( log.crowd, run.waiting.length );
	}
	return { run, bot, log, length: run.time + log.summaries * SUMMARY };
}

/*
 * Reference players for the proof. They act on the real simulation only.
 */

/** Drops everything for one passenger: fetch them as soon as the car can take them, then take them home. */
function devoted( id ) {
	let until = -Infinity;
	return ( run, events ) => {
		for ( const event of events ) {
			if ( event.type === 'open' ) {
				// A person looks at the stop before deciding again.
				until = Math.max( until, run.time + HUMAN_REACTION );
			}
		}
		if ( run.time < until ) {
			return;
		}
		const car = run.car;
		// Never walk out on someone stepping through the door.
		if ( car.exits.length || car.boarding?.id === id ) {
			return;
		}
		const rider = run.riders.find( ( passenger ) => passenger.id === id );
		if ( rider ) {
			goTo( run, rider.to );
			return;
		}
		const waiter = run.waiting.find( ( passenger ) => passenger.id === id );
		if ( ! waiter ) {
			return;
		}
		// Would they get in if the car stopped there now, once those for that floor are out?
		const staying = run.riders.filter( ( passenger ) => passenger.to !== waiter.from );
		const fits = boardersAt( { riders: staying, waiting: run.waiting }, waiter.from ).some( ( passenger ) => passenger.id === id );
		if ( fits ) {
			if ( car.floor === waiter.from && car.doors !== 'closing' ) {
				return;
			}
			goTo( run, waiter.from );
			return;
		}
		// The car must make room first: let out whoever is nearest.
		const here = car.floor >= 0 ? car.floor : car.pos;
		let best = null;
		for ( const passenger of run.riders ) {
			if ( best === null || Math.abs( passenger.to - here ) < Math.abs( best - here ) ) {
				best = passenger.to;
			}
		}
		if ( best === null ) {
			// Crowded out at their own floor by people in more of a hurry: keep the doors there.
			goTo( run, waiter.from );
			return;
		}
		if ( car.floor !== best ) {
			goTo( run, best );
		}
	};
}

/** A bot from bot.js with a person's reaction and a steady thumb. */
function steady( policy, seed ) {
	const bot = createBot( 'planner', seed );
	// The bot's pause varies from 0.7 to 1.3 of this, so it is never quicker than a person.
	Object.assign( bot, { policy, react: HUMAN_REACTION / 0.7, slip: 0, hasty: 0 } );
	return ( run ) => drive( run, bot );
}

/**
 * Hands a forked run to a reference player and follows one passenger.
 *
 * @return {{saved: boolean, boarded: boolean, others: number[]}} Whether they were delivered, and who else stormed off first.
 */
function follow( fork, player, id ) {
	const run = cloneRun( fork );
	run.events.length = 0;
	// A returning player: the lesson's shelter must not do the reference's work.
	run.lesson = false;
	const from = run.time;
	const others = [];
	let boarded = run.riders.some( ( passenger ) => passenger.id === id );
	let seen = [];
	for ( let step = 0; step < 60 * 120 && run.phase !== 'over' && run.phase !== 'done'; step++ ) {
		if ( run.phase === 'between' ) {
			nextRound( run );
		}
		if ( run.time - from >= HUMAN_REACTION ) {
			player( run, seen );
		}
		advance( run );
		seen = run.events.slice();
		run.events.length = 0;
		for ( const event of seen ) {
			if ( event.type === 'strike' ) {
				if ( event.id === id ) {
					return { saved: false, boarded, others };
				}
				others.push( event.id );
			} else if ( event.type === 'board' && event.id === id ) {
				boarded = true;
			} else if ( event.type === 'deliver' && event.id === id ) {
				return { saved: true, boarded: true, others };
			}
		}
	}
	// Three other strikes ended the session first: this passenger was not the one lost.
	return { saved: run.phase === 'over', boarded, others };
}

/** Whether a passenger can be saved at all from a fork, by a player devoted to them. */
const savable = ( fork, id ) => follow( fork, devoted( id ), id ).saved;

/** Runs the avoidable-strike proof for one strike. */
function prove( name, seed, lesson, strike, tally ) {
	const label = `${ name } seed ${ seed }${ lesson ? ' lesson' : '' }`;
	const { run: fork } = play( name, seed, { lesson, until: strike.id } );
	if ( ! fork.waiting.some( ( passenger ) => passenger.id === strike.id ) ) {
		fail( `${ label }: could not find passenger ${ strike.id } to replay` );
		return;
	}
	tally.strikes++;
	// Alone: going straight for them saves them.
	const alone = follow( fork, devoted( strike.id ), strike.id );
	if ( ! alone.saved ) {
		fail( `${ label }: the ${ strike.kind } (passenger ${ strike.id }) lost at ${ strike.time.toFixed( 1 ) } s could not have been saved from the moment they appeared (${ strike.bornAt.toFixed( 1 ) } s)` );
		return;
	}
	tally.alone++;
	// Together: some reference player saves them and loses nobody who could still be saved.
	const players = [ devoted( strike.id ), steady( 'planner', seed ), steady( 'urgent', seed ) ];
	const doomed = new Map();
	const together = players.some( ( player ) => {
		const result = follow( fork, player, strike.id );
		return (
			result.saved &&
			result.others.every( ( other ) => {
				// Only people already there count against it, and only if they could have been saved.
				const present = [ ...fork.waiting, ...fork.riders ].some( ( passenger ) => passenger.id === other );
				if ( ! doomed.has( other ) ) {
					doomed.set( other, present ? ! savable( fork, other ) : false );
				}
				return doomed.get( other );
			} )
		);
	} );
	if ( together ) {
		tally.together++;
	} else {
		tally.hard.push( `${ label } passenger ${ strike.id } (${ strike.kind }) at ${ strike.time.toFixed( 1 ) } s` );
	}
	// From the warning: a person who drops everything still gets them aboard.
	if ( strike.warnedAt !== null && ! strike.riding ) {
		const { run: late } = play( name, seed, { lesson, untilTime: strike.warnedAt } );
		if ( late.waiting.some( ( passenger ) => passenger.id === strike.id ) ) {
			tally.warned++;
			if ( follow( late, devoted( strike.id ), strike.id ).boarded ) {
				tally.reached++;
			}
		}
	}
}

/* 1. The same seed and commands give the same run. */

for ( const name of [ 'sloppy', 'sharp', 'random' ] ) {
	for ( let seed = 1; seed <= 4; seed++ ) {
		const first = play( name, seed );
		const second = play( name, seed );
		if ( JSON.stringify( first.run ) !== JSON.stringify( second.run ) ) {
			fail( `${ name } seed ${ seed }: two runs of the same seed differ` );
		}
	}
}

/* 2 to 7. Sessions. */

const results = {};
const tally = { strikes: 0, alone: 0, together: 0, hard: [], warned: 0, reached: 0 };
const BOTS = [ 'sloppy', 'average', 'sharp', 'greedy', 'fifo', 'planner', 'solo', 'parked', 'random' ];

for ( const name of BOTS ) {
	const rows = [];
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		const { run, log, length } = play( name, seed );
		const label = `${ name } seed ${ seed }`;
		rows.push( { seed, run, log, length, finished: run.phase === 'done', tips: run.tips, strikes: run.strikes } );
		if ( run.phase !== 'done' && run.phase !== 'over' ) {
			fail( `${ label }: the session never ended` );
		}
		if ( length > FIVE_MINUTES ) {
			fail( `${ label }: the session took ${ minutes( length ) }` );
		}
		if ( log.firstSpawn === null || log.firstSpawn > 2 ) {
			fail( `${ label }: the first passenger came at ${ log.firstSpawn } s` );
		}
		let last = -Infinity;
		for ( const strike of log.strikes ) {
			if ( strike.time < FIRST_SAFE ) {
				fail( `${ label }: a strike at ${ strike.time.toFixed( 1 ) } s, inside the first ${ FIRST_SAFE }` );
			}
			if ( strike.time - last < STRIKE_GAP ) {
				fail( `${ label }: strikes ${ ( strike.time - last ).toFixed( 2 ) } s apart` );
			}
			last = strike.time;
			if ( strike.warnedAt === null || strike.time - strike.warnedAt < WARNING - 0.02 ) {
				fail( `${ label }: a ${ strike.kind } stormed off ${ strike.warnedAt === null ? 'unwarned' : `${ ( strike.time - strike.warnedAt ).toFixed( 2 ) } s after the warning` }` );
			}
			// The proof is the slow part: every strike of the players who are really playing.
			if ( name !== 'parked' && name !== 'random' && name !== 'solo' ) {
				prove( name, seed, false, strike, tally );
			}
		}
	}
	results[ name ] = rows;
}

/* A first-time player's session: nobody is lost before the first delivery. */

const lessons = { runs: 0, safeStrikes: 0 };
for ( const name of [ 'sloppy', 'parked', 'random' ] ) {
	for ( let seed = 1; seed <= Math.min( SEEDS, 60 ); seed++ ) {
		const { log } = play( name, seed, { lesson: true } );
		lessons.runs++;
		for ( const strike of log.strikes ) {
			const before = log.firstDelivery === null || strike.time <= log.firstDelivery;
			if ( before && strike.time < LESSON_SAFE ) {
				lessons.safeStrikes++;
				fail( `${ name } seed ${ seed } lesson: a strike at ${ strike.time.toFixed( 1 ) } s, before the first delivery` );
			}
		}
	}
}

/* Report and judge the shapes. */

const stat = ( name ) => {
	const rows = results[ name ];
	const finished = rows.filter( ( row ) => row.finished );
	return {
		rows,
		finished: finished.length / rows.length,
		clean: rows.filter( ( row ) => row.finished && row.strikes === 0 ).length / rows.length,
		lengths: rows.map( ( row ) => row.length ),
		tips: mean( rows.map( ( row ) => row.tips ) ),
		tipsFinished: mean( finished.map( ( row ) => row.tips ) ),
		strikes: mean( rows.map( ( row ) => row.strikes ) ),
		extras: mean( rows.map( ( row ) => ( row.run.stats.comboTips + row.run.stats.sweepTips ) / Math.max( 1, row.tips ) ) ),
		combos: mean( rows.map( ( row ) => row.run.stats.combos ) ),
		sweeps: mean( rows.map( ( row ) => row.run.stats.sweeps ) ),
		delivered: mean( rows.map( ( row ) => row.run.delivered ) ),
	};
};

console.log( `Elevator Operator, ${ SEEDS } seeds a bot${ args.break ? `, with --break=${ args.break }` : '' }` );
console.log( `  car ${ CAR.maxSpeed } floors/s, doors ${ CAR.doorOpen } s open and ${ CAR.doorClose } s shut, ${ CAR.capacity } places, rounds of ${ SHIFT.length } s plus last calls, ${ SESSION } rounds` );
console.log( '' );
console.log( '  bot       finished  clean   length 10/50/90%     tips   strikes  delivered  combos  sweeps  from combos+sweeps' );
const stats = {};
for ( const name of BOTS ) {
	const s = ( stats[ name ] = stat( name ) );
	console.log(
		`  ${ name.padEnd( 9 ) } ${ percent( s.finished ).padStart( 6 ) }  ${ percent( s.clean ).padStart( 6 ) }   ${ [ 0.1, 0.5, 0.9 ].map( ( part ) => minutes( at( s.lengths, part ) ) ).join( ' / ' ) }   ${ s.tips.toFixed( 0 ).padStart( 5 ) }   ${ s.strikes.toFixed( 2 ).padStart( 5 ) }   ${ s.delivered.toFixed( 0 ).padStart( 7 ) }   ${ s.combos.toFixed( 1 ).padStart( 5 ) }   ${ s.sweeps.toFixed( 1 ).padStart( 5 ) }   ${ percent( s.extras ).padStart( 5 ) }`
	);
}

const need = ( ok, message ) => {
	if ( ! ok ) {
		fail( message );
	}
};

// 5. Shapes.
const { sloppy, average, sharp, greedy, fifo, planner, solo, parked, random } = stats;
need( sloppy.finished <= 0.1, `sloppy: finished ${ percent( sloppy.finished ) } of sessions, should lose at least 90%` );
need( at( sloppy.lengths, 0.5 ) >= 90 && at( sloppy.lengths, 0.5 ) <= 150, `sloppy: the median session is ${ minutes( at( sloppy.lengths, 0.5 ) ) }, should be 1:30 to 2:30` );
need( at( sloppy.lengths, 0.1 ) >= 60, `sloppy: one session in ten is over by ${ minutes( at( sloppy.lengths, 0.1 ) ) }, too soon` );
need( average.finished >= 0.7, `average: finished ${ percent( average.finished ) } of sessions, should usually finish` );
need( at( average.lengths, 0.5 ) >= 210 && at( average.lengths, 0.9 ) <= FIVE_MINUTES, `average: sessions run ${ minutes( at( average.lengths, 0.5 ) ) } to ${ minutes( at( average.lengths, 0.9 ) ) }, should be 3:30 to 5:00` );
need( average.strikes >= 0.7 && average.strikes <= 2.2, `average: ${ average.strikes.toFixed( 2 ) } strikes a session, should be a strike or two` );
need( sharp.finished >= 0.95, `sharp: finished ${ percent( sharp.finished ) } of sessions` );
need( sharp.clean >= 0.6, `sharp: only ${ percent( sharp.clean ) } of sessions were clean` );
need( sharp.clean >= average.clean + 0.3, `sharp: clean in ${ percent( sharp.clean ) } of sessions against average's ${ percent( average.clean ) }` );
need( sharp.tips >= average.tips * 1.2, `sharp: ${ sharp.tips.toFixed( 0 ) } tips against average's ${ average.tips.toFixed( 0 ) }, should be a fifth more` );
need( average.tips >= sloppy.tips * 1.4, `average: ${ average.tips.toFixed( 0 ) } tips against sloppy's ${ sloppy.tips.toFixed( 0 ) }` );
need( parked.finished === 0 && at( parked.lengths, 0.9 ) <= 75, `parked: finished ${ percent( parked.finished ) }, 90% over by ${ minutes( at( parked.lengths, 0.9 ) ) }; parking must lose within 1:15` );
need( random.finished === 0 && at( random.lengths, 0.5 ) <= 135, `random: finished ${ percent( random.finished ) }, median ${ minutes( at( random.lengths, 0.5 ) ) }; wandering must lose` );

// 6. Planning pays.
need( planner.tips >= greedy.tips * 1.12, `planner: ${ planner.tips.toFixed( 0 ) } tips against nearest-first's ${ greedy.tips.toFixed( 0 ) }, should be clearly more` );
need( planner.strikes <= greedy.strikes - 0.8, `planner: ${ planner.strikes.toFixed( 2 ) } strikes against nearest-first's ${ greedy.strikes.toFixed( 2 ) }` );
need( planner.extras >= 0.25, `planner: only ${ percent( planner.extras ) } of tips came from combos and sweeps` );
need( planner.tips >= fifo.tips * 1.25, `planner: ${ planner.tips.toFixed( 0 ) } tips against first-come-first-served's ${ fifo.tips.toFixed( 0 ) }, should be far more` );
need( planner.tips >= solo.tips * 1.03, `planner: ${ planner.tips.toFixed( 0 ) } tips against ${ solo.tips.toFixed( 0 ) } for a planner blind to combos` );
need( planner.combos >= 15 && planner.sweeps >= 6, `planner: ${ planner.combos.toFixed( 1 ) } combos and ${ planner.sweeps.toFixed( 1 ) } sweeps a session` );

// 7. Never nothing to do, and rounds of the right length.
const idle = Math.max( ...BOTS.filter( ( name ) => name !== 'parked' ).flatMap( ( name ) => results[ name ].map( ( row ) => row.log.longestIdle ) ) );
need( idle <= 1.5, `the building stood empty for ${ idle.toFixed( 2 ) } s with a round on` );
const roundLengths = [ 'average', 'sharp' ].flatMap( ( name ) => results[ name ].flatMap( ( row ) => row.log.rounds.map( ( round ) => round.length ) ) );
need( at( roundLengths, 0.5 ) >= 45 && at( roundLengths, 0.5 ) <= 55 && at( roundLengths, 0.95 ) <= 62, `rounds ran ${ at( roundLengths, 0.5 ).toFixed( 0 ) } s (median) to ${ at( roundLengths, 0.95 ).toFixed( 0 ) } s, should be about 45 to 60` );
const crowd = Math.max( ...BOTS.flatMap( ( name ) => results[ name ].map( ( row ) => row.log.crowd ) ) );

console.log( '' );
console.log( `  rounds last ${ at( roundLengths, 0.05 ).toFixed( 0 ) } / ${ at( roundLengths, 0.5 ).toFixed( 0 ) } / ${ at( roundLengths, 0.95 ).toFixed( 0 ) } s (5 / 50 / 95%); the building was never empty for more than ${ idle.toFixed( 2 ) } s; most waiting at once ${ crowd }` );

// 2 and 3. The proof.
const share = ( part, whole ) => ( whole ? part / whole : 1 );
console.log( '' );
console.log( `  avoidable-strike proof over ${ tally.strikes } strikes, a ${ HUMAN_REACTION } s reaction on the real simulation:` );
console.log( `    saved by going straight for them:               ${ tally.alone } (${ percent( share( tally.alone, tally.strikes ) ) })` );
console.log( `    saved without losing anyone else savable:       ${ tally.together } (${ percent( share( tally.together, tally.strikes ) ) })` );
console.log( `    still reachable when the warning went up:       ${ tally.reached } of ${ tally.warned } (${ percent( share( tally.reached, tally.warned ) ) })` );
if ( tally.hard.length ) {
	console.log( `    not saved together, first few: ${ tally.hard.slice( 0, 3 ).join( '; ' ) }` );
}
need( tally.strikes >= 200 || args.break, `only ${ tally.strikes } strikes to prove; the proof needs more` );
need( share( tally.together, tally.strikes ) >= 0.97, `only ${ percent( share( tally.together, tally.strikes ) ) } of strikes could have been avoided without losing someone else` );
need( share( tally.reached, tally.warned ) >= 0.9, `only ${ percent( share( tally.reached, tally.warned ) ) } of those lost were still reachable when their warning went up` );
console.log( `  first-time sessions: ${ lessons.runs } played, ${ lessons.safeStrikes } strikes before a first delivery` );

/* 8. Nothing throws and nothing sticks. */

let fuzzed = 0;
for ( let seed = 1; seed <= 60; seed++ ) {
	const run = createRun( { seed, round: 1 + ( seed % 6 ), lesson: seed % 5 === 0 } );
	const dice = { rng: seed * 7919 };
	const roll = () => {
		dice.rng = ( Math.imul( dice.rng, 1103515245 ) + 12345 ) | 0;
		return ( ( dice.rng >>> 8 ) & 0xffff ) / 0x10000;
	};
	const wild = [ NaN, Infinity, -Infinity, -5, 99, 0.5, undefined, null, 'three', 1e9 ];
	const anything = () => ( roll() < 0.25 ? wild[ Math.floor( roll() * wild.length ) ] : Math.floor( roll() * 12 ) - 2 );
	const reads = seed % 3 !== 0;
	try {
		for ( let step = 0; step < 60 * 400 && run.phase !== 'over' && run.phase !== 'done'; step++ ) {
			const dice1 = roll();
			if ( dice1 < 0.02 ) {
				goTo( run, anything() );
			} else if ( dice1 < 0.05 ) {
				steer( run, roll() < 0.1 ? anything() : ( roll() - 0.5 ) * 3 );
			} else if ( dice1 < 0.06 ) {
				release( run );
			} else if ( dice1 < 0.065 ) {
				hold( run );
			} else if ( dice1 < 0.07 ) {
				addPassenger( run, { type: roll() < 0.2 ? 'ghost' : Object.keys( TYPES )[ Math.floor( roll() * 5 ) ], from: anything(), to: anything(), patience: roll() < 0.3 ? roll() * 3 : undefined } );
			} else if ( dice1 < 0.072 ) {
				nextRound( run );
			}
			if ( step > 60 * 200 ) {
				// Whatever was sent, a player who then just plays must be able to end it.
				goTo( run, Math.floor( roll() * run.floors ) );
			}
			if ( run.phase === 'between' && roll() < 0.02 ) {
				nextRound( run );
			}
			advance( run );
			if ( reads ) {
				run.events.length = 0;
			}
			const car = run.car;
			if ( ! Number.isFinite( car.pos ) || car.pos < -0.001 || car.pos > run.floors - 1 + 0.001 || ! Number.isFinite( car.vel ) || ! Number.isFinite( car.goal ) ) {
				fail( `fuzz seed ${ seed }: the car left the shaft (pos ${ car.pos }, goal ${ car.goal })` );
				break;
			}
			if ( run.riders.length > CAR.capacity ) {
				fail( `fuzz seed ${ seed }: ${ run.riders.length } riders in a car for ${ CAR.capacity }` );
				break;
			}
			if ( run.riders.length > 1 && run.riders.some( ( rider ) => TYPES[ rider.type ].alone ) ) {
				fail( `fuzz seed ${ seed }: a star is riding with company` );
				break;
			}
			if ( run.strikes > STRIKES.most || ! Number.isFinite( run.tips ) || run.events.length > 700 ) {
				fail( `fuzz seed ${ seed }: bad totals (strikes ${ run.strikes }, tips ${ run.tips }, events ${ run.events.length })` );
				break;
			}
		}
		// Left alone from here, every session ends: nothing waits forever.
		for ( let step = 0; step < 60 * 400 && run.phase !== 'over' && run.phase !== 'done'; step++ ) {
			if ( run.phase === 'between' ) {
				nextRound( run );
			}
			advance( run );
		}
		if ( run.phase !== 'over' && run.phase !== 'done' ) {
			fail( `fuzz seed ${ seed }: the session never ended once left alone (phase ${ run.phase })` );
		}
		fuzzed++;
	} catch ( error ) {
		fail( `fuzz seed ${ seed }: threw ${ error.message }` );
	}
}
console.log( `  fuzz: ${ fuzzed } of 60 sessions of wild commands and junk passengers ran clean and ended` );

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } failures of ${ kinds.size } kinds` );
	for ( const [ kind, seen ] of [ ...kinds ].sort( ( a, b ) => b[ 1 ].count - a[ 1 ].count ) ) {
		console.log( `  ${ String( seen.count ).padStart( 4 ) } x  ${ kind }` );
		console.log( `          first: ${ seen.first }` );
	}
	process.exit( 1 );
}
console.log( 'All checks passed.' );
