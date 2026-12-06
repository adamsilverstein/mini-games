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
 * ?debug=1&seed=N&autoplay=1&bot=NAME. Sessions are a returning player's;
 * a first-timer's gentler first round is checked on its own.
 *
 *   1. The same seed and commands give the same run.
 *   2. Every warning is actionable. At a sample of the moments a warning
 *      goes up, the run is copied and a person with a HUMAN_REACTION
 *      reaction takes over the real simulation, with the car where it was
 *      and whoever was aboard still aboard. Going straight for that
 *      passenger must save them ("alone"), and for the players who answer
 *      warnings some reference player must save them without losing anyone
 *      else who could still be saved ("together"). This is not worked out
 *      from the game's own forecast (plan.js).
 *   3. The gate is there, and is right. The spawner only sends a passenger
 *      its forecast says a plain operator can still serve, which is what
 *      eases the pace for a player who is behind. Random busy buildings are
 *      set up: the gate must hold some arrivals back, never from an empty
 *      building, and whoever it lets in the reference players must be able
 *      to serve on the real simulation.
 *   4. Every strike was warned WARNING seconds ahead, strikes are never
 *      closer than STRIKE_GAP, nobody storms off in the first FIRST_SAFE
 *      seconds, and a first-time player loses nobody before a delivery.
 *   5. Sessions have their shape: sloppy is out in about 1.5 to 2.5
 *      minutes, a slow but sensible player finishes more often than not,
 *      average usually finishes with a strike or so and is in some danger
 *      early, sharp finishes clean most of the time. Parking loses.
 *   6. The score tells players apart: sharp earns 1.5 times average and
 *      average 1.5 times sloppy, each round pays at least what the one
 *      before did, a clean session beats the same session with a strike, the quicker player out-earns the slower in
 *      every round, the last round pays the most a second, and a planner
 *      out-earns nearest-first with the same hands.
 *   7. The star is a treat: everyone who reaches its round meets one within
 *      STAR_BY seconds, two or three a round, none late, and it is rarely lost.
 *      The building stares for STARE_MOST seconds and no longer, so making a
 *      star wait does not pay.
 *   8. The kid is a tool: its stops let people hop out and in.
 *   9. Never nothing to do, rounds of the right length, sessions inside
 *      five minutes.
 *  10. A sharp player dragging through the real thumb (input.js) does as
 *      well as one whose car is sent by taps.
 *  11. The best score stored is the total shown, bonuses and all.
 *  12. Nothing throws and nothing sticks, whatever is sent.
 *  13. The ending is told truly: the celebration needs a last round really
 *      worked, and nobody is called served who stormed off or gave up.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=flood     the spawner sends everyone without asking      (3)
 *   --break=forecast  the spawner's forecast is three times too fast  (3)
 *   --break=lead      the warning is a flat 5.5 s whatever the car is doing (2)
 *   --break=warn      the warning shows for one second                (4)
 *   --break=grace     no calm and no second chance after a strike     (4)
 *   --break=lesson    a first-time player is not sheltered            (4)
 *   --break=easy      everyone is twice as patient                    (5)
 *   --break=flat      no streak, no round worth, no clean bonus       (6)
 *   --break=novice    no patient second round for a first session     (4)
 *   --break=peak      the streak is uncapped and ends on a slow tip   (6)
 *   --break=star      no star is scheduled                            (7)
 *   --break=stare     the building stares at a star for as long as it is there (7)
 *   --break=rope      people crowd into the car while a star waits    (7)
 *   --break=kid       a kid's stop lets nobody in or out              (8)
 *   --break=best      only a delivery saves the best                  (11)
 *   --break=ending    one passenger served makes a last round worked  (13)
 */

import { STEP, CAR, TYPES, PATIENCE, TIPS, STRIKES, SHIFT, ROUNDS, SESSION, NOVICE, patienceOf } from '../rules.js';
import { createRun, cloneRun, advance, nextRound, goTo, hold, steer, release, addPassenger, boardersAt, ending, ENDING } from '../sim.js';
import { ADMIT, admits } from '../spawner.js';
import { LEAD, STAR_RULES } from '../plan.js';
import { createBot, drive, driveByThumb } from '../bot.js';
import { createThumb } from '../input.js';
import { createLayout } from '../layout.js';
import { createLedger, LEDGER } from '../ledger.js';

/* The promises, written out here so that changing rules.js cannot quietly weaken them. */
const HUMAN_REACTION = 0.4;
const WARNING = 5;
const STRIKE_GAP = 10;
const FIRST_SAFE = 20;
const LESSON_SAFE = 70;
const STAR_BY = 8;
// The building stares at a star, everyone else's clocks stopped, for this long and no longer.
const STARE_MOST = 8;
// Sessions the patient second round is measured over, whatever --seeds is:
// round 2 strikes come about one session in two, and fewer cannot show a tenth.
const FIRST_SESSIONS = 1000;
// Seconds a player spends on each round summary, for session lengths.
const SUMMARY = 4;
const FIVE_MINUTES = 300;
// A last round counts as worked with this many served, the same as a clean round needs.
const WORKED = 5;

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const SEEDS = Number( args.seeds ) || 120;

switch ( args.break ) {
	case undefined:
		break;
	case 'flood':
		ADMIT.on = false;
		break;
	case 'forecast':
		ADMIT.slow = 0.33;
		ADMIT.think = 0;
		ADMIT.spare = 0;
		SHIFT.clearBy = 99;
		break;
	case 'lead':
		LEAD.on = false;
		break;
	case 'warn':
		LEAD.on = false;
		PATIENCE.warn = 1;
		break;
	case 'grace':
		STRIKES.grace = 0;
		STRIKES.second = 0;
		break;
	case 'lesson':
		STRIKES.lessonSafe = 0;
		STRIKES.firstSafe = 0;
		break;
	case 'easy':
		ROUNDS.forEach( ( round ) => ( round.patience *= 2 ) );
		break;
	case 'flat':
		TIPS.streakStep = 0;
		TIPS.worth = TIPS.worth.map( () => 1 );
		TIPS.cleanRound = 0;
		TIPS.cleanShift = 0;
		break;
	case 'novice':
		NOVICE.patience = 0;
		break;
	case 'peak':
		TIPS.streakCap = [ 4, 4, 4 ];
		break;
	case 'star':
		ROUNDS.forEach( ( round ) => ( round.stars = 0 ) );
		break;
	case 'stare':
		STAR_RULES.stare = Infinity;
		break;
	case 'rope':
		STAR_RULES.rope = false;
		break;
	case 'kid':
		CAR.kidHops = false;
		break;
	case 'best':
		LEDGER.onlyDeliveries = true;
		break;
	case 'ending':
		ENDING.needs = 1;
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
	const kind = message.replace( /^[a-z-]+ seed \d+( lesson)?: /, '' ).replace( /-?\d+(\.\d+)?/g, 'N' );
	const seen = kinds.get( kind ) || { count: 0, first: message };
	seen.count++;
	kinds.set( kind, seen );
};
const need = ( ok, message ) => {
	if ( ! ok ) {
		fail( message );
	}
};

const sorted = ( list ) => list.slice().sort( ( a, b ) => a - b );
const at = ( list, part ) => ( list.length ? sorted( list )[ Math.min( list.length - 1, Math.floor( list.length * part ) ) ] : NaN );
const mean = ( list ) => ( list.length ? list.reduce( ( sum, value ) => sum + value, 0 ) / list.length : NaN );
const minutes = ( seconds ) => `${ Math.floor( Math.round( seconds ) / 60 ) }:${ String( Math.round( seconds ) % 60 ).padStart( 2, '0' ) }`;
const percent = ( part ) => `${ ( part * 100 ).toFixed( 0 ) }%`;
const share = ( part, whole ) => ( whole ? part / whole : 1 );

/**
 * Plays a session with a named bot.
 *
 * @param {string}  name
 * @param {number}  seed
 * @param {Object}  options
 * @param {boolean} options.lesson   A first-time player's session.
 * @param {boolean} options.novice   One of a player's first two sessions.
 * @param {number}  options.slip     A round in which one passenger is lost whatever is done, to compare with the same session clean.
 * @param {boolean} options.thumb    Drag through input.js instead of sending the car.
 * @param {number}  options.snapWarn Keep a copy of the run at every n-th warning.
 * @param {number}  options.snapSpawn Keep a copy of the run at every n-th arrival.
 * @param {Object}  options.ledger   A ledger to note the score in, as the page does.
 * @param {number}  options.upTo     Stop once this round is over: the later rounds are not wanted.
 * @return {Object} The run and what happened in it.
 */
function play( name, seed, { lesson = false, novice = false, thumb = false, snapWarn = 0, snapSpawn = 0, ledger = null, slip = null, upTo = 0 } = {} ) {
	const run = createRun( { seed, lesson, novice } );
	const bot = createBot( name, seed );
	const finger = thumb ? createThumb() : null;
	const log = { strikes: [], rounds: [], summaries: 0, firstSpawn: null, firstDelivery: null, longestIdle: 0, crowd: 0, stars: [], starsLost: 0, starsHome: 0, snaps: [], warnings: 0, earlyWarnings: 0, arrivals: 0, crowded: 0, unsaved: 0, slipped: false };
	let idle = 0;
	let floors = 0;
	for ( let step = 0; step < 60 * 900 && run.phase !== 'over' && run.phase !== 'done'; step++ ) {
		if ( run.phase === 'between' ) {
			if ( upTo && run.round >= upTo ) {
				break;
			}
			log.summaries++;
			nextRound( run );
		}
		if ( finger ) {
			if ( run.floors !== floors ) {
				floors = run.floors;
				finger.perFloor = createLayout( { width: 195, height: 422, top: 53, floors, pixel: 2 } ).thumbFloor;
			}
			driveByThumb( run, bot, finger );
		} else {
			drive( run, bot );
		}
		if ( slip === run.round && ! log.slipped && run.clock - run.late >= 15 ) {
			// Someone with no patience at all, at the far end: one strike, and nothing else changed.
			log.slipped = true;
			const from = run.car.pos > ( run.floors - 1 ) / 2 ? 0 : run.floors - 1;
			addPassenger( run, { type: 'clerk', from, to: from === 0 ? 1 : 0, patience: 0.2 } );
		}
		advance( run );
		const events = run.events.slice();
		run.events.length = 0;
		ledger?.note( run, events, false );
		for ( const event of events ) {
			if ( event.type === 'strike' ) {
				log.strikes.push( { ...event, time: run.time, round: run.round } );
				log.starsLost += event.kind === 'star' ? 1 : 0;
			} else if ( event.type === 'spawn' ) {
				log.firstSpawn ??= run.time;
				log.arrivals++;
				if ( event.kind === 'star' ) {
					log.stars.push( { round: run.round, clock: run.clock - run.late } );
				}
				if ( snapSpawn && log.arrivals % snapSpawn === 0 ) {
					log.snaps.push( { kind: 'spawn', id: event.id, run: cloneRun( run ) } );
				}
			} else if ( event.type === 'warn' ) {
				log.warnings++;
				log.earlyWarnings += run.round <= 2 ? 1 : 0;
				if ( snapWarn && log.warnings % snapWarn === 0 ) {
					log.snaps.push( { kind: 'warn', id: event.id, type: event.kind, run: cloneRun( run ) } );
				}
			} else if ( event.type === 'deliver' ) {
				log.firstDelivery ??= run.time;
				log.starsHome += event.kind === 'star' ? 1 : 0;
			} else if ( event.type === 'board' && event.kind !== 'star' && run.waiting.some( ( waiter ) => TYPES[ waiter.type ].alone ) ) {
				// Someone stepped in while a star was waiting.
				log.crowded++;
			} else if ( event.type === 'roundEnd' || event.type === 'done' ) {
				// As each round is settled, the best on record is the total on screen.
				log.unsaved += ledger && ledger.best !== run.tips ? 1 : 0;
				log.rounds.push( { round: event.round, length: run.clock, tips: event.tips, strikes: event.strikes, sent: run.spawn.count } );
			}
		}
		// The building with nobody in it, while passengers are still due.
		if ( run.phase === 'play' && run.clock - run.late < SHIFT.length && run.waiting.length + run.riders.length === 0 ) {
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
 * Reference players for the proofs. They act on the real simulation only.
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
		// Never walk out on them stepping through the door.
		if ( car.boarding ) {
			return;
		}
		const rider = run.riders.find( ( passenger ) => passenger.id === id );
		if ( rider ) {
			goTo( run, rider.to );
			return;
		}
		let waiter = run.waiting.find( ( passenger ) => passenger.id === id );
		if ( ! waiter ) {
			return;
		}
		// A star in the building has the car first: see them home, then come back.
		const star = [ ...run.riders, ...run.waiting ].find( ( passenger ) => TYPES[ passenger.type ].alone );
		if ( star && star.id !== id ) {
			if ( star.riding ) {
				goTo( run, star.to );
				return;
			}
			waiter = star;
		}
		// Would they get in if the car stopped there now, once those for that floor are out?
		const staying = run.riders.filter( ( passenger ) => passenger.to !== waiter.from );
		const fits = boardersAt( { riders: staying, waiting: run.waiting }, waiter.from ).includes( waiter );
		if ( fits ) {
			if ( car.floor !== waiter.from ) {
				goTo( run, waiter.from );
			}
			return;
		}
		// The car must make room first: let riders out where that leaves most
		// room, counting whoever would step in there; the nearest such stop.
		const here = car.floor >= 0 ? car.floor : car.pos;
		let best = null;
		let most = -Infinity;
		// Only those who would still be aboard at that floor need letting out.
		for ( const passenger of staying ) {
			const left = run.riders.filter( ( other ) => other.to !== passenger.to );
			const room = CAR.capacity - left.length - boardersAt( { riders: left, waiting: run.waiting }, passenger.to ).length - Math.abs( passenger.to - here ) * 0.01;
			if ( room > most ) {
				most = room;
				best = passenger.to;
			}
		}
		if ( best === null ) {
			goTo( run, waiter.from );
		} else if ( car.floor !== best ) {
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
 * Hands a copied run to a reference player and follows one passenger.
 *
 * @return {{saved: boolean, others: number[]}} Whether they were delivered, and who else stormed off first.
 */
function follow( fork, player, id ) {
	const run = cloneRun( fork );
	run.events.length = 0;
	// A returning player: the lesson's shelter must not do the reference's work.
	run.lesson = false;
	const from = run.time;
	const others = [];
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
					return { saved: false, others };
				}
				others.push( event.id );
			} else if ( event.type === 'deliver' && event.id === id ) {
				return { saved: true, others };
			}
		}
	}
	// Three other strikes ended the session first: this passenger was not the one lost.
	return { saved: run.phase === 'over', others };
}

/**
 * Whether some reference player, from a copied run, gets one passenger home
 * without losing anyone else who was there and could still have been saved.
 */
function rescuable( fork, id, seed ) {
	const present = new Set( [ ...fork.waiting, ...fork.riders ].map( ( passenger ) => passenger.id ) );
	const doomed = new Map();
	const players = [ devoted( id ), steady( 'planner', seed ), steady( 'urgent', seed ) ];
	return players.some( ( player ) => {
		const result = follow( fork, player, id );
		return (
			result.saved &&
			result.others.every( ( other ) => {
				if ( ! doomed.has( other ) ) {
					// Someone who arrived later is the next proof's business; someone
					// already there counts unless nobody could have saved them.
					doomed.set( other, present.has( other ) ? ! follow( fork, devoted( other ), other ).saved : true );
				}
				return doomed.get( other );
			} )
		);
	} );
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

/* Sessions. */

const BOTS = [ 'sloppy', 'slow', 'average', 'sharp', 'greedy', 'fifo', 'planner', 'staller', 'parked', 'random' ];
// Whose warnings are put to the proof: the players who leave the car in a state.
const PROVED = { sloppy: 9, slow: 3, average: 3, sharp: 3 };
const results = {};
const warned = {};

for ( const name of BOTS ) {
	const rows = [];
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		const { run, log, length } = play( name, seed, { snapWarn: PROVED[ name ] || 0 } );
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
		// 4. Strikes: warned, spaced, and not too soon.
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
		}
		// 2. From the warning, a rescue still fits.
		for ( const snap of log.snaps ) {
			const tally = ( warned[ name ] ??= { tried: 0, alone: 0, together: 0, hard: [], lost: [] } );
			tally.tried++;
			if ( follow( snap.run, devoted( snap.id ), snap.id ).saved ) {
				tally.alone++;
			} else {
				tally.lost.push( `${ label } passenger ${ snap.id } (${ snap.type }) at ${ snap.run.time.toFixed( 1 ) } s` );
			}
			if ( rescuable( snap.run, snap.id, seed ) ) {
				tally.together++;
			} else {
				tally.hard.push( `${ label } passenger ${ snap.id } (${ snap.type }) at ${ snap.run.time.toFixed( 1 ) } s` );
			}
		}
		// 7. A star waiting has the car to itself.
		if ( log.crowded ) {
			fail( `${ label }: ${ log.crowded } passengers stepped in while a star was waiting` );
		}
	}
	results[ name ] = rows;
}

/* A first-time player's session: nobody is lost before the first delivery. */

const lessons = { runs: 0, safeStrikes: 0, early: 0, second: [], secondPlain: [] };
// A slow thumb in its first session: the second round is where it used to fall off.
for ( let seed = 1; seed <= FIRST_SESSIONS; seed++ ) {
	for ( const [ list, novice ] of [ [ lessons.second, true ], [ lessons.secondPlain, false ] ] ) {
		const { log } = play( 'slow', seed, { lesson: true, novice, upTo: NOVICE.round } );
		if ( log.rounds.length >= 1 ) {
			// Only sessions that got to the second round say anything about it.
			list.push( log.strikes.filter( ( strike ) => strike.round === 2 ).length );
		}
	}
}
for ( const name of [ 'sloppy', 'parked', 'random' ] ) {
	for ( let seed = 1; seed <= Math.min( SEEDS, 60 ); seed++ ) {
		const { log, run } = play( name, seed, { lesson: true } );
		lessons.runs++;
		for ( const strike of log.strikes ) {
			const before = log.firstDelivery === null || strike.time <= log.firstDelivery;
			if ( before && strike.time < LESSON_SAFE ) {
				lessons.safeStrikes++;
				fail( `${ name } seed ${ seed } lesson: a strike at ${ strike.time.toFixed( 1 ) } s, before the first delivery` );
			}
		}
		// A round nobody played is not a round done.
		if ( name === 'parked' && ( log.rounds.length || run.stats.cleanRounds ) ) {
			lessons.early++;
			fail( `${ name } seed ${ seed } lesson: round 1 was called done with no delivery` );
		}
	}
}

/* Report and judge the shapes. */

const stats = {};
for ( const name of BOTS ) {
	const rows = results[ name ];
	const finished = rows.filter( ( row ) => row.finished );
	const perRound = Array.from( { length: SESSION }, ( unused, index ) => rows.flatMap( ( row ) => row.log.rounds.filter( ( round ) => round.round === index + 1 ).map( ( round ) => round.tips / round.length ) ) );
	stats[ name ] = {
		rows,
		finished: finished.length / rows.length,
		clean: rows.filter( ( row ) => row.finished && row.strikes === 0 ).length / rows.length,
		lengths: rows.map( ( row ) => row.length ),
		tips: mean( rows.map( ( row ) => row.tips ) ),
		strikes: mean( rows.map( ( row ) => row.strikes ) ),
		delivered: mean( rows.map( ( row ) => row.run.delivered ) ),
		combos: mean( rows.map( ( row ) => row.run.stats.combos ) ),
		streak: mean( rows.map( ( row ) => row.run.stats.bestStreak ) ),
		chain: mean( rows.map( ( row ) => row.run.stats.chainTips ) ),
		bonus: mean( rows.map( ( row ) => row.run.stats.bonus ) ),
		// Tips a second in each round, over the sessions that finished that round.
		perRound: perRound.map( ( list ) => ( list.length >= 8 ? mean( list ) : NaN ) ),
		// And tips in each round.
		roundTips: Array.from( { length: SESSION }, ( unused, index ) => {
			const list = rows.flatMap( ( row ) => row.log.rounds.filter( ( round ) => round.round === index + 1 ).map( ( round ) => round.tips ) );
			return list.length >= 8 ? mean( list ) : NaN;
		} ),
		earlyWarnings: mean( rows.map( ( row ) => row.log.earlyWarnings ) ),
		earlyStrikes: rows.filter( ( row ) => row.log.strikes.some( ( strike ) => strike.round <= 2 ) ).length / rows.length,
		stars: rows.reduce( ( sum, row ) => sum + row.log.stars.length, 0 ),
		starsLost: rows.reduce( ( sum, row ) => sum + row.log.starsLost, 0 ),
		strikeCount: rows.reduce( ( sum, row ) => sum + row.strikes, 0 ),
		arrivals: rows.reduce( ( sum, row ) => sum + row.log.arrivals, 0 ),
		// What the last round paid, finished or not.
		lastRound: mean( rows.filter( ( row ) => row.run.round === SESSION ).map( ( row ) => row.run.roundTips ) ),
		lastStrikes: mean( rows.filter( ( row ) => row.run.round === SESSION ).map( ( row ) => row.run.roundStrikes ) ),
		kidHops: mean( rows.map( ( row ) => row.run.stats.kidHops ) ),
		kidStops: mean( rows.map( ( row ) => row.run.stats.kidStops ) ),
	};
}

console.log( `Elevator Operator, ${ SEEDS } seeds a bot${ args.break ? `, with --break=${ args.break }` : '' }` );
console.log( `  car ${ CAR.maxSpeed } floors/s, doors ${ CAR.doorOpen } s to open (they shut on the move), ${ CAR.capacity } places, rounds of ${ SHIFT.length } s plus last calls, ${ SESSION } rounds` );
console.log( '' );
console.log( '  bot       finished  clean   length 10/50/90%     tips  strikes  delivered  combos  streak  chains  bonuses   tips in rounds 1 to 5' );
for ( const name of BOTS ) {
	const s = stats[ name ];
	console.log(
		`  ${ name.padEnd( 9 ) } ${ percent( s.finished ).padStart( 6 ) }  ${ percent( s.clean ).padStart( 6 ) }   ${ [ 0.1, 0.5, 0.9 ].map( ( part ) => minutes( at( s.lengths, part ) ) ).join( ' / ' ) }  ${ s.tips.toFixed( 0 ).padStart( 6 ) }   ${ s.strikes.toFixed( 2 ).padStart( 5 ) }   ${ s.delivered.toFixed( 0 ).padStart( 7 ) }   ${ s.combos.toFixed( 1 ).padStart( 5 ) }   ${ s.streak.toFixed( 0 ).padStart( 5 ) }   ${ s.chain.toFixed( 0 ).padStart( 5 ) }   ${ s.bonus.toFixed( 0 ).padStart( 6 ) }   ${ s.roundTips.map( ( value ) => ( Number.isNaN( value ) ? '    -' : value.toFixed( 0 ).padStart( 5 ) ) ).join( ' ' ) }`
	);
}

const { sloppy, slow, average, sharp, greedy, fifo, planner, staller, parked, random } = stats;

// 5. Shapes.
need( sloppy.finished <= 0.1, `sloppy: finished ${ percent( sloppy.finished ) } of sessions, should lose at least 90%` );
need( at( sloppy.lengths, 0.5 ) >= 90 && at( sloppy.lengths, 0.5 ) <= 150, `sloppy: the median session is ${ minutes( at( sloppy.lengths, 0.5 ) ) }, should be 1:30 to 2:30` );
need( at( sloppy.lengths, 0.1 ) >= 60, `sloppy: one session in ten is over by ${ minutes( at( sloppy.lengths, 0.1 ) ) }, too soon` );
need( slow.finished >= 0.5 && slow.finished <= 0.78, `slow: a player 1.15 s behind finished ${ percent( slow.finished ) } of sessions, should be more often than not, and not nearly always` );
need( average.finished >= 0.85, `average: finished ${ percent( average.finished ) } of sessions, should usually finish` );
need( at( average.lengths, 0.5 ) >= 210 && at( average.lengths, 0.9 ) <= FIVE_MINUTES, `average: sessions run ${ minutes( at( average.lengths, 0.5 ) ) } to ${ minutes( at( average.lengths, 0.9 ) ) }, should be 3:30 to 5:00` );
need( average.strikes >= 0.45 && average.strikes <= 2.2, `average: ${ average.strikes.toFixed( 2 ) } strikes a session, should be about one` );
need( average.earlyWarnings >= 3, `average: only ${ average.earlyWarnings.toFixed( 1 ) } warnings in rounds 1 and 2; the early rounds carry no danger` );
need( sharp.finished >= 0.95, `sharp: finished ${ percent( sharp.finished ) } of sessions` );
need( sharp.clean >= 0.6, `sharp: only ${ percent( sharp.clean ) } of sessions were clean` );
need( sharp.clean >= average.clean + 0.2, `sharp: clean in ${ percent( sharp.clean ) } of sessions against average's ${ percent( average.clean ) }` );
need( parked.finished === 0 && at( parked.lengths, 0.9 ) <= 75, `parked: finished ${ percent( parked.finished ) }, 90% over by ${ minutes( at( parked.lengths, 0.9 ) ) }; parking must lose within 1:15` );
need( random.finished === 0 && at( random.lengths, 0.5 ) <= 135, `random: finished ${ percent( random.finished ) }, median ${ minutes( at( random.lengths, 0.5 ) ) }; wandering must lose` );

// 6. The score tells players apart.
need( sharp.tips >= average.tips * 1.5, `score: sharp ${ sharp.tips.toFixed( 0 ) } against average ${ average.tips.toFixed( 0 ) }, should be half as much again` );
need( average.tips >= sloppy.tips * 1.5, `score: average ${ average.tips.toFixed( 0 ) } against sloppy ${ sloppy.tips.toFixed( 0 ) }, should be half as much again` );
for ( let round = 0; round < SESSION; round++ ) {
	const [ quick, middle, lazy ] = [ sharp.perRound[ round ], average.perRound[ round ], sloppy.perRound[ round ] ];
	need( quick > middle * 1.03, `score: in round ${ round + 1 } sharp earns ${ quick.toFixed( 1 ) } a second against average's ${ middle.toFixed( 1 ) }` );
	if ( ! Number.isNaN( lazy ) ) {
		need( middle > lazy * 1.03, `score: in round ${ round + 1 } average earns ${ middle.toFixed( 1 ) } a second against sloppy's ${ lazy.toFixed( 1 ) }` );
	}
}
for ( const [ name, s ] of [ [ 'sharp', sharp ], [ 'average', average ] ] ) {
	const best = Math.max( ...s.perRound.slice( 0, SESSION - 1 ) );
	need( s.perRound[ SESSION - 1 ] > best * 1.05, `score: for ${ name } round 5 pays ${ s.perRound[ SESSION - 1 ].toFixed( 1 ) } a second and an earlier round ${ best.toFixed( 1 ) }; the last should pay most` );
}
// A round is worth at least what the one before it was, within 5%.
for ( const [ name, s ] of [ [ 'sharp', sharp ], [ 'average', average ] ] ) {
	for ( let round = 1; round < SESSION; round++ ) {
		need( s.roundTips[ round ] >= s.roundTips[ round - 1 ] * 0.95, `score: for ${ name } round ${ round + 1 } pays ${ s.roundTips[ round ].toFixed( 0 ) } after round ${ round }'s ${ s.roundTips[ round - 1 ].toFixed( 0 ) }; rounds should not pay less as they go` );
	}
}
// A clean session beats the same session with one strike in it.
const pairs = { tried: 0, won: 0 };
for ( let seed = 1; seed <= SEEDS; seed++ ) {
	const clean = results.sharp[ seed - 1 ];
	if ( ! clean.finished || clean.strikes !== 0 ) {
		continue;
	}
	const { run } = play( 'sharp', seed, { slip: 2 + ( seed % 3 ) } );
	if ( run.phase === 'done' && run.strikes === 1 ) {
		pairs.tried++;
		pairs.won += clean.tips > run.tips ? 1 : 0;
	}
}
need( pairs.tried >= SEEDS / 4 && share( pairs.won, pairs.tried ) >= 0.9, `score: a clean session out-earned the same session with one strike in ${ pairs.won } of ${ pairs.tried } pairs, should be at least 90%` );
need( planner.tips >= greedy.tips * 1.25, `score: a planner earns ${ planner.tips.toFixed( 0 ) } against nearest-first's ${ greedy.tips.toFixed( 0 ) } with the same hands, should be clearly more` );
need( planner.strikes <= greedy.strikes - 0.5, `planner: ${ planner.strikes.toFixed( 2 ) } strikes against nearest-first's ${ greedy.strikes.toFixed( 2 ) }` );
need( planner.tips >= fifo.tips * 1.3, `score: a planner earns ${ planner.tips.toFixed( 0 ) } against first-come-first-served's ${ fifo.tips.toFixed( 0 ) }` );

// 7. The star.
const finalists = [ 'average', 'sharp', 'slow', 'greedy' ].flatMap( ( name ) => results[ name ].filter( ( row ) => row.finished ) );
const starless = finalists.filter( ( row ) => ! row.log.stars.some( ( star ) => star.round === SESSION && star.clock <= STAR_BY ) ).length;
const starCounts = finalists.map( ( row ) => row.log.stars.filter( ( star ) => star.round === SESSION ).length );
const lateStars = BOTS.flatMap( ( name ) => results[ name ].flatMap( ( row ) => row.log.stars ) ).filter( ( star ) => star.clock > SHIFT.length - 10 + 0.5 ).length;
need( finalists.length > 0 && starless === 0, `star: ${ starless } of ${ finalists.length } finished sessions met no star in the first ${ STAR_BY } s of round ${ SESSION }` );
need( at( starCounts, 0.1 ) >= 2 && Math.max( ...starCounts, 0 ) <= 3, `star: ${ at( starCounts, 0.1 ) } to ${ Math.max( ...starCounts, 0 ) } stars in round ${ SESSION }, should be two or three` );
need( lateStars === 0, `star: ${ lateStars } arrived in the last 10 s of a round's arrivals` );
need( share( average.starsLost, average.stars ) <= 0.05, `star: the average player lost ${ percent( share( average.starsLost, average.stars ) ) } of stars, should be under 5%` );
for ( const [ name, s ] of [ [ 'average', average ], [ 'slow', slow ], [ 'sharp', sharp ] ] ) {
	const ofStrikes = share( s.starsLost, s.strikeCount );
	const ofPeople = share( s.stars, s.arrivals );
	need( s.strikeCount === 0 || ofStrikes <= ofPeople * 2 + 0.02, `star: stars are ${ percent( ofPeople ) } of ${ name }'s passengers and ${ percent( ofStrikes ) } of its strikes` );
}

// Making a star wait to keep the clocks stopped does not pay: the building only stares for so long.
need( staller.lastRound <= sharp.lastRound * 0.5, `star: a player who stalls every star earns ${ staller.lastRound.toFixed( 0 ) } in round ${ SESSION } against ${ sharp.lastRound.toFixed( 0 ) } for one who does not` );

// And the stare itself, on the real simulation: a star left waiting with the
// car parked. Someone else waiting loses nothing while the building stares,
// and is losing patience again once it has stared for STARE_MOST seconds.
{
	const run = createRun( { seed: 1, round: SESSION } );
	run.spawn.closed = true;
	run.time = 60;
	addPassenger( run, { type: 'star', from: run.floors - 1, to: 1 } );
	const other = addPassenger( run, { type: 'clerk', from: run.floors - 2, to: 1, patience: 40 } );
	const leftAt = {};
	for ( let step = 1; step <= Math.round( ( STARE_MOST + 6 ) / STEP ); step++ ) {
		advance( run );
		run.events.length = 0;
		if ( step === Math.round( ( STARE_MOST - 2 ) / STEP ) ) {
			leftAt.staring = other.patience;
		}
	}
	leftAt.after = other.patience;
	need( leftAt.staring === 40, `star: ${ STARE_MOST - 2 } s into a star's wait someone else had lost ${ ( 40 - leftAt.staring ).toFixed( 1 ) } s of patience; the building should be staring` );
	need( leftAt.after <= 40 - 5, `star: ${ STARE_MOST + 6 } s into a star's wait someone else had lost ${ ( 40 - leftAt.after ).toFixed( 1 ) } s of patience, should be about 6; the building only stares for ${ STARE_MOST } s` );
	console.log( `  a star left waiting: the clocks start again after ${ ( STARE_MOST + 6 - ( 40 - leftAt.after ) ).toFixed( 1 ) } s` );
}

// 8. The kid.
need( sharp.kidStops >= 2 && sharp.kidHops >= 0.8, `kid: ${ sharp.kidHops.toFixed( 1 ) } people hopped out or in at ${ sharp.kidStops.toFixed( 1 ) } kid stops a session; the stops should be worth something` );

// 9. Never nothing to do, and rounds of the right length.
const idle = Math.max( ...BOTS.filter( ( name ) => name !== 'parked' ).flatMap( ( name ) => results[ name ].map( ( row ) => row.log.longestIdle ) ) );
need( idle <= 1.5, `the building stood empty for ${ idle.toFixed( 2 ) } s with a round on` );
const roundLengths = [ 'average', 'sharp' ].flatMap( ( name ) => results[ name ].flatMap( ( row ) => row.log.rounds.map( ( round ) => round.length ) ) );
need( at( roundLengths, 0.5 ) >= 43 && at( roundLengths, 0.5 ) <= 55 && at( roundLengths, 0.95 ) <= 62, `rounds ran ${ at( roundLengths, 0.5 ).toFixed( 0 ) } s (median) to ${ at( roundLengths, 0.95 ).toFixed( 0 ) } s, should be about 45 to 60` );
const crowd = Math.max( ...BOTS.flatMap( ( name ) => results[ name ].map( ( row ) => row.log.crowd ) ) );

console.log( '' );
console.log( `  rounds last ${ at( roundLengths, 0.05 ).toFixed( 0 ) } / ${ at( roundLengths, 0.5 ).toFixed( 0 ) } / ${ at( roundLengths, 0.95 ).toFixed( 0 ) } s (5 / 50 / 95%); the building was never empty for more than ${ idle.toFixed( 2 ) } s; most waiting at once ${ crowd }` );
console.log( `  score: sharp ${ ( sharp.tips / average.tips ).toFixed( 2 ) }x average, average ${ ( average.tips / sloppy.tips ).toFixed( 2 ) }x sloppy, planner ${ ( planner.tips / greedy.tips ).toFixed( 2 ) }x nearest-first and ${ ( planner.tips / fifo.tips ).toFixed( 2 ) }x first-come-first-served` );
console.log( `  a clean session out-earned the same seed with one strike in ${ pairs.won } of ${ pairs.tried } pairs; tips a second by round, sharp: ${ sharp.perRound.map( ( value ) => value.toFixed( 0 ) ).join( ' ' ) }` );
console.log( `  a 1.15 s player (slow) finishes ${ percent( slow.finished ) }; in rounds 1 and 2 average sees ${ average.earlyWarnings.toFixed( 1 ) } warnings and has a strike in ${ percent( average.earlyStrikes ) } of sessions` );
console.log( `  stars: ${ at( starCounts, 0.1 ) } to ${ Math.max( ...starCounts, 0 ) } in round ${ SESSION }; lost by average ${ average.starsLost } of ${ average.stars }, slow ${ slow.starsLost } of ${ slow.stars }, sloppy ${ sloppy.starsLost } of ${ sloppy.stars }` );
console.log( `  stalling every star: ${ staller.lastRound.toFixed( 0 ) } tips and ${ staller.lastStrikes.toFixed( 2 ) } strikes in round ${ SESSION }, against ${ sharp.lastRound.toFixed( 0 ) } and ${ sharp.lastStrikes.toFixed( 2 ) } for sharp` );
console.log( `  kid: ${ sharp.kidHops.toFixed( 1 ) } hops at ${ sharp.kidStops.toFixed( 1 ) } kid stops a sharp session` );

// 2. The proof.
console.log( '' );
console.log( `  proof from the moment a warning went up, a ${ HUMAN_REACTION } s reaction on the real simulation:` );
console.log( '    player     warnings   saved by going straight for them   saved without losing anyone else savable' );
for ( const [ name, tally ] of Object.entries( warned ) ) {
	console.log( `    ${ name.padEnd( 9 ) } ${ String( tally.tried ).padStart( 8 ) }   ${ `${ tally.alone } (${ ( share( tally.alone, tally.tried ) * 100 ).toFixed( 1 ) }%)`.padStart( 20 ) }   ${ `${ tally.together } (${ ( share( tally.together, tally.tried ) * 100 ).toFixed( 1 ) }%)`.padStart( 30 ) }` );
}
// The players who answer warnings must never meet one they cannot answer.
const answering = [ 'slow', 'average', 'sharp' ].map( ( name ) => warned[ name ] ).filter( Boolean );
const tried = answering.reduce( ( sum, tally ) => sum + tally.tried, 0 );
const together = answering.reduce( ( sum, tally ) => sum + tally.together, 0 );
need( tried >= 300 || args.break || SEEDS < 60, `only ${ tried } warnings to prove; the proof needs more` );
const alone = answering.reduce( ( sum, tally ) => sum + tally.alone, 0 );
const lostAlone = answering.flatMap( ( tally ) => tally.lost );
if ( lostAlone.length ) {
	console.log( `    not saved even by dropping everything: ${ lostAlone.slice( 0, 3 ).join( '; ' ) }` );
}
// Going straight for them is all but always enough. The exception is a car
// the player filled in the seconds before the warning, which no warning can foresee.
need( share( alone, tried ) >= 0.99, `warning: for players who answer warnings, only ${ ( share( alone, tried ) * 100 ).toFixed( 1 ) }% could be saved by dropping everything` );
need( share( together, tried ) >= 0.97, `warning: for players who answer warnings, only ${ ( share( together, tried ) * 100 ).toFixed( 1 ) }% could still be answered without losing someone else` );

// 2b. The warning in the hard states: a full car, a kid aboard, the car at
// the far end, and a star in the building, who has the car first and needs
// it emptied. Each scene is built, left alone until the passenger's warning
// goes up, and then handed to a person who drops everything for them. The
// star's is the one a flat warning cannot answer.
{
	const scenes = { tried: 0, saved: 0, byKind: {} };
	for ( let seed = 1; seed <= 240; seed++ ) {
		const dice = { rng: seed * 104729 };
		const roll = () => {
			dice.rng = ( Math.imul( dice.rng, 1103515245 ) + 12345 ) | 0;
			return ( ( dice.rng >>> 8 ) & 0xffff ) / 0x10000;
		};
		const run = createRun( { seed, round: 5 } );
		// Nobody else arrives: the scene is the whole building.
		run.spawn.closed = true;
		run.time = 60;
		const kind = [ 'full car', 'kid aboard', 'far away', 'star' ][ seed % 4 ];
		const floors = run.floors;
		const riders = kind === 'far away' ? 1 : kind === 'kid aboard' ? 2 + Math.floor( roll() * 2 ) : 4;
		const start = roll() < 0.5 ? 0 : floors - 1;
		goTo( run, start );
		for ( let step = 0; step < 300; step++ ) {
			advance( run );
		}
		for ( let index = 0; index < riders; index++ ) {
			let to = Math.floor( roll() * floors );
			if ( to === start ) {
				to = ( start + 1 + Math.floor( roll() * ( floors - 1 ) ) ) % floors;
			}
			addPassenger( run, { type: kind === 'kid aboard' && index === 0 ? 'kid' : 'clerk', from: start, to, patience: 200 } );
		}
		for ( let step = 0; step < 200; step++ ) {
			advance( run );
		}
		// The one to rescue, at the other end of the building.
		const from = start === 0 ? floors - 1 - Math.floor( roll() * 2 ) : Math.floor( roll() * 2 );
		let to = Math.floor( roll() * floors );
		if ( to === from ) {
			to = ( from + 2 ) % floors;
		}
		let star = null;
		if ( kind === 'star' ) {
			// A star has been waiting so long the building has stopped staring: they still have the car first.
			star = addPassenger( run, { type: 'star', from: Math.floor( floors / 2 ), to: start === 0 ? 1 : floors - 2 } );
			star.stared = STARE_MOST;
		}
		// With a star about, short enough that the warning comes before the star gives up and goes.
		const one = addPassenger( run, { type: roll() < 0.5 ? 'courier' : 'clerk', from, to, patience: star ? 16 : 30 } );
		run.events.length = 0;
		let warnedNow = false;
		for ( let step = 0; step < 60 * 40 && ! warnedNow; step++ ) {
			advance( run );
			warnedNow = run.events.some( ( event ) => event.type === 'warn' && event.id === one.id );
			run.events.length = 0;
		}
		if ( ! warnedNow ) {
			fail( `scene ${ seed } (${ kind }): the passenger was never warned` );
			continue;
		}
		if ( star && ! run.waiting.includes( star ) ) {
			// Without the star in the way this is only the full car again.
			fail( `scene ${ seed } (${ kind }): the star had gone before the warning went up, so the scene shows nothing` );
			continue;
		}
		const tally = ( scenes.byKind[ kind ] ??= { tried: 0, saved: 0 } );
		scenes.tried++;
		tally.tried++;
		if ( follow( run, devoted( one.id ), one.id ).saved ) {
			scenes.saved++;
			tally.saved++;
		} else {
			fail( `scene ${ seed } (${ kind }): warned with ${ one.patience.toFixed( 1 ) } s left and ${ run.riders.length } aboard, and dropping everything was not enough` );
		}
	}
	console.log( `  warning in hard states: ${ Object.entries( scenes.byKind ).map( ( [ kind, tally ] ) => `${ kind } ${ tally.saved }/${ tally.tried }` ).join( ', ' ) }` );
}

// 3. The gate, against the truth. Random busy buildings are set up, and the
// spawner is asked whether one more passenger may be sent. Whenever it says
// yes, the passenger is sent and the scene is handed to the reference
// players on the real simulation: someone must get the newcomer home
// without losing anyone else who could be saved.
{
	const gate = { scenes: 0, admitted: 0, served: 0, empty: 0, emptyAdmitted: 0 };
	for ( let seed = 1; seed <= 500; seed++ ) {
		const dice = { rng: seed * 15485863 };
		const roll = () => {
			dice.rng = ( Math.imul( dice.rng, 1103515245 ) + 12345 ) | 0;
			return ( ( dice.rng >>> 8 ) & 0xffff ) / 0x10000;
		};
		const run = createRun( { seed, round: 2 + ( seed % 4 ) } );
		run.spawn.closed = true;
		run.time = 60;
		const floors = run.floors;
		const any = () => Math.floor( roll() * floors );
		const other = ( floor ) => ( floor + 1 + Math.floor( roll() * ( floors - 1 ) ) ) % floors;
		const quiet = seed % 5 === 0;
		goTo( run, any() );
		for ( let step = 0; step < 240; step++ ) {
			advance( run );
		}
		// Some aboard, some waiting with not long to go.
		const here = run.car.floor;
		const riders = quiet ? 0 : Math.floor( roll() * 5 );
		for ( let index = 0; index < riders; index++ ) {
			addPassenger( run, { type: roll() < 0.15 ? 'kid' : 'clerk', from: here, to: other( here ), patience: 12 + roll() * 20 } );
		}
		for ( let step = 0; step < 150; step++ ) {
			advance( run );
		}
		const waiting = quiet ? 0 : 2 + Math.floor( roll() * 7 );
		for ( let index = 0; index < waiting; index++ ) {
			const from = any();
			addPassenger( run, { type: roll() < 0.3 ? 'courier' : roll() < 0.2 ? 'granny' : 'clerk', from, to: other( from ), patience: 4 + roll() * 16 } );
		}
		const from = any();
		const type = [ 'clerk', 'courier', 'granny', 'kid' ][ Math.floor( roll() * 4 ) ];
		const full = patienceOf( type, run.round );
		const candidate = { id: -1, type, from, to: other( from ), patience: full, full };
		gate.scenes++;
		gate.empty += quiet ? 1 : 0;
		if ( ! admits( run, candidate ) ) {
			continue;
		}
		gate.admitted++;
		gate.emptyAdmitted += quiet ? 1 : 0;
		const sent = addPassenger( run, { type, from: candidate.from, to: candidate.to } );
		run.events.length = 0;
		if ( sent && rescuable( run, sent.id, seed ) ) {
			gate.served++;
		}
	}
	const refused = gate.scenes - gate.empty - ( gate.admitted - gate.emptyAdmitted );
	const busy = gate.scenes - gate.empty;
	console.log( `  gate: of ${ busy } busy buildings it held one more back at ${ refused } (${ percent( share( refused, busy ) ) }); what it let in could be served without losing anyone savable ${ gate.served } times of ${ gate.admitted } (${ ( share( gate.served, gate.admitted ) * 100 ).toFixed( 1 ) }%); it let everyone into ${ gate.emptyAdmitted } of ${ gate.empty } empty buildings` );
	// It must hold some back, or it is not there; not most, or there is no game; and never from an empty building.
	need( share( refused, busy ) >= 0.12 && share( refused, busy ) <= 0.5, `gate: it held an arrival back from ${ percent( share( refused, busy ) ) } of busy buildings, should be some and not most` );
	need( gate.emptyAdmitted === gate.empty, `gate: it held an arrival back from ${ gate.empty - gate.emptyAdmitted } empty buildings` );
	need( share( gate.served, gate.admitted ) >= 0.95, `gate: only ${ ( share( gate.served, gate.admitted ) * 100 ).toFixed( 1 ) }% of the arrivals it let into a busy building could be served without losing someone` );
}
const sentIn = ( name ) => mean( results[ name ].flatMap( ( row ) => row.log.rounds.filter( ( round ) => round.round >= 2 && round.round <= 4 ).map( ( round ) => round.sent ) ) );
console.log( `  in rounds 2 to 4 a sharp player is sent ${ sentIn( 'sharp' ).toFixed( 1 ) } passengers a round and a slow one ${ sentIn( 'slow' ).toFixed( 1 ) }` );
console.log( `  a slow thumb's first session: ${ mean( lessons.second ).toFixed( 2 ) } strikes in round 2 (${ mean( lessons.secondPlain ).toFixed( 2 ) } without the patient second round), over ${ lessons.second.length } and ${ lessons.secondPlain.length } of ${ FIRST_SESSIONS } sessions that reached it` );
need( mean( lessons.second ) <= 0.6, `first session: a slow thumb takes ${ mean( lessons.second ).toFixed( 2 ) } strikes in round 2, should be at most 0.6` );
need( mean( lessons.second ) <= mean( lessons.secondPlain ) * 0.9, `first session: the patient second round takes a slow thumb from ${ mean( lessons.secondPlain ).toFixed( 2 ) } strikes to ${ mean( lessons.second ).toFixed( 2 ) }; it should be a real help` );
console.log( `  first-time sessions: ${ lessons.runs } played, ${ lessons.safeStrikes } strikes before a first delivery, ${ lessons.early } rounds called done with nothing delivered` );

/* 10. A sharp player dragging through the real thumb. */

{
	const rows = [];
	for ( let seed = 1; seed <= Math.max( 20, Math.round( SEEDS / 3 ) ); seed++ ) {
		const { run } = play( 'sharp', seed, { thumb: true } );
		rows.push( { finished: run.phase === 'done', tips: run.tips, strikes: run.strikes, wasted: run.stats.wasted } );
	}
	const finished = rows.filter( ( row ) => row.finished ).length / rows.length;
	const tips = mean( rows.map( ( row ) => row.tips ) );
	const taps = mean( results.sharp.slice( 0, rows.length ).map( ( row ) => row.tips ) );
	console.log( `  by thumb: a sharp player dragging through input.js finished ${ percent( finished ) } of ${ rows.length } sessions with ${ tips.toFixed( 0 ) } tips (${ ( tips / taps ).toFixed( 2 ) }x the same seeds by taps)` );
	need( finished >= 0.9, `thumb: a sharp player dragging finished only ${ percent( finished ) } of sessions` );
	need( tips >= taps * 0.85, `thumb: dragging earned ${ tips.toFixed( 0 ) } against ${ taps.toFixed( 0 ) } by taps` );
}

/* 11. The best stored is the total shown. */

{
	let wrong = 0;
	let played = 0;
	for ( const name of [ 'sharp', 'average', 'sloppy' ] ) {
		for ( let seed = 1; seed <= 12; seed++ ) {
			let stored = null;
			const ledger = createLedger( { read: () => stored, write: ( value ) => ( stored = value ) } );
			const { run, log } = play( name, seed, { ledger } );
			played++;
			if ( stored !== run.tips || ledger.best !== run.tips ) {
				wrong++;
				fail( `${ name } seed ${ seed }: the session ended on ${ run.tips } and ${ stored } was stored as the best` );
			} else if ( log.unsaved ) {
				// A round's bonus can come a while after its last delivery.
				wrong++;
				fail( `${ name } seed ${ seed }: at the end of ${ log.unsaved } rounds the best stored was not the total shown` );
			}
			// A second, worse session must not lower it; a helped one must not raise it.
			const again = createLedger( { read: () => stored, write: ( value ) => ( stored = value ) } );
			again.note( { tips: run.tips - 1 }, [ { type: 'deliver' } ], false );
			again.note( { tips: run.tips + 999 }, [ { type: 'deliver' } ], true );
			if ( stored !== run.tips ) {
				wrong++;
				fail( `${ name } seed ${ seed }: a worse or a helped session changed the best to ${ stored }` );
			}
		}
	}
	// The case that was lost: the building stands empty when arrivals stop,
	// so the round's bonus comes on its own, long after the last delivery.
	for ( let seed = 1; seed <= 12; seed++ ) {
		let stored = null;
		const ledger = createLedger( { read: () => stored, write: ( value ) => ( stored = value ) } );
		const run = createRun( { seed } );
		const bot = createBot( 'greedy', seed );
		run.spawn.closed = true;
		for ( let index = 0; index < TIPS.cleanNeeds + 1; index++ ) {
			addPassenger( run, { type: 'clerk', from: index % 2 ? 3 : 0, to: index % 2 ? 0 : 2 } );
		}
		let bonusAlone = false;
		for ( let step = 0; step < 60 * 90 && run.phase === 'play' || run.phase === 'last'; step++ ) {
			drive( run, bot );
			advance( run );
			const events = run.events.splice( 0 );
			ledger.note( run, events, false );
			bonusAlone ||= events.some( ( event ) => event.type === 'roundEnd' && event.bonus > 0 ) && ! events.some( ( event ) => event.type === 'deliver' );
		}
		played++;
		if ( ! bonusAlone ) {
			wrong++;
			fail( `best scene ${ seed }: the scene did not end with a bonus on its own (phase ${ run.phase }, ${ run.delivered } delivered)` );
		} else if ( stored !== run.tips ) {
			wrong++;
			fail( `best scene ${ seed }: the round ended on ${ run.tips } with its bonus, and ${ stored } was stored as the best` );
		}
	}
	console.log( `  best: ${ played - wrong } of ${ played } sessions and scenes stored exactly the total shown, a late bonus included` );
}

/* 13. The ending is told truly. */

{
	/**
	 * Plays a last round with nobody arriving but those put there: so many
	 * served, with or without someone storming off or a star left to give up.
	 */
	const lastRound = ( { served, strike = false, star = false, earlier = 0 } ) => {
		const run = createRun( { seed: 1, round: SESSION } );
		const bot = createBot( 'greedy', 1 );
		run.spawn.closed = true;
		run.time = 60;
		run.strikes = earlier;
		if ( star ) {
			// Nobody comes for the star, who takes the stairs in the end.
			addPassenger( run, { type: 'star', from: run.floors - 1, to: 1 } );
			for ( let step = 0; step < 60 * 40 && run.roundStarsLeft === 0; step++ ) {
				advance( run );
			}
		}
		for ( let index = 0; index < served; index++ ) {
			addPassenger( run, { type: 'clerk', from: index % 2 ? 3 : 0, to: index % 2 ? 0 : 2, patience: 200 } );
		}
		if ( strike ) {
			addPassenger( run, { type: 'clerk', from: run.floors - 1, to: 0, patience: 0.2 } );
		}
		for ( let step = 0; step < 60 * 180 && ( run.phase === 'play' || run.phase === 'last' ); step++ ) {
			drive( run, bot );
			advance( run );
			run.events.length = 0;
		}
		return run;
	};
	const cases = [
		...Array.from( { length: WORKED }, ( unused, served ) => ( { served, worked: false, kind: 'satOut' } ) ),
		{ served: WORKED, worked: true, kind: 'spotless' },
		{ served: WORKED + 1, worked: true, kind: 'spotless' },
		{ served: WORKED + 1, earlier: 1, worked: true, kind: 'served' },
		{ served: WORKED + 1, strike: true, worked: true, kind: 'worked' },
		{ served: WORKED + 1, earlier: 1, strike: true, worked: true, kind: 'worked' },
		{ served: WORKED + 1, star: true, worked: true, kind: 'worked' },
		{ served: 2, star: true, worked: false, kind: 'satOut' },
		{ served: 2, strike: true, worked: false, kind: 'satOut' },
	];
	let right = 0;
	for ( const scene of cases ) {
		const run = lastRound( scene );
		const end = ending( run );
		const told = `ending: a last round with ${ scene.served } served${ scene.strike ? ', one stormed off' : '' }${ scene.star ? ', a star gone by the stairs' : '' }${ scene.earlier ? ', a strike earlier' : '' }`;
		if ( run.phase !== 'done' || run.roundDelivered !== scene.served || run.roundStrikes !== ( scene.strike ? 1 : 0 ) || run.roundStarsLeft !== ( scene.star ? 1 : 0 ) ) {
			fail( `${ told } did not come out as set up (phase ${ run.phase }, ${ run.roundDelivered } served, ${ run.roundStrikes } strikes, ${ run.roundStarsLeft } stars gone)` );
		} else if ( end.worked !== scene.worked || end.kind !== scene.kind ) {
			fail( `${ told } was told as "${ end.kind }"${ end.worked ? ' with the celebration' : '' }, should be "${ scene.kind }"${ scene.worked ? ' with the celebration' : ' without it' }` );
		} else {
			right++;
		}
	}
	// And three strikes is never a shift done.
	const over = ending( { phase: 'over', roundDelivered: 20, strikes: 3, roundStrikes: 1, roundStarsLeft: 0, stats: { starsLeft: 0 } } );
	need( ! over.worked && over.kind === 'lost', `ending: three strikes was told as "${ over.kind }"` );
	console.log( `  ending: ${ right } of ${ cases.length } last rounds told truly; fewer than ${ WORKED } served is never a shift worked to the end` );
}

/* 12. Nothing throws and nothing sticks. */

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
				addPassenger( run, { type: roll() < 0.2 ? 'ghost' : Object.keys( TYPES )[ Math.floor( roll() * 5 ) ], from: anything(), to: anything(), patience: roll() < 0.3 ? roll() * 3 : anything() } );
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
			if ( run.strikes > STRIKES.most || ! Number.isFinite( run.tips ) || run.events.length > 700 || [ ...run.waiting, ...run.riders ].some( ( passenger ) => ! Number.isFinite( passenger.patience ) ) ) {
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
		// And once it is lost, the car comes to rest at a floor.
		for ( let step = 0; step < 300; step++ ) {
			advance( run );
		}
		if ( run.phase === 'over' && ( run.car.floor < 0 || ! Number.isInteger( run.car.pos ) ) ) {
			fail( `fuzz seed ${ seed }: the shift ended with the car between floors at ${ run.car.pos }` );
		}
		fuzzed++;
	} catch ( error ) {
		fail( `fuzz seed ${ seed }: threw ${ error.message }` );
	}
}
console.log( `  fuzz: ${ fuzzed } of 60 sessions of wild commands and junk passengers ran clean and ended with the car at a floor` );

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
