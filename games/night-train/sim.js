/**
 * The night train itself: where the train is, which way the points lie, who
 * has boarded. It runs on a fixed step and never touches the page, so the
 * same seed and the same taps always give the same night, and Node can play.
 *
 * The shell and the bots do three things: advance() once a step, tapSide()
 * for a tap on the left or right half of the screen, and tapAhead() for a
 * tap on a junction further up the line. What happened is read from run.events.
 */

import { STEP, VIEW, SPEED, JOURNEY, STEAM, STREAK, GRACE, WHISTLE, cruise, nightPace, streakTimes } from './rules.js';
import { createNight, pieceX } from './track.js';

/**
 * @param {Object} options
 * @param {number} options.seed
 * @param {number} options.night    Counted from 1.
 * @param {number} options.carried  Passengers delivered on earlier nights.
 * @param {string} options.sabotage A rule to break on purpose, for the check.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, night = 1, carried = 0, sabotage = '' } = {} ) {
	const track = createNight( { seed, night, sabotage } );
	const run = {
		seed,
		night,
		sabotage,
		track,
		phase: 'run',
		time: 0,
		s: 0,
		speed: cruise( 0, night ),
		steam: 1,
		piece: track.first,
		// Pieces the engine has run over, oldest first, so the carriages can follow.
		trail: [ track.first ],
		next: null,
		// The junction just gone over, while a late tap may still move it.
		passed: null,
		dark: false,
		block: -1,
		blockBoarded: false,
		// Passengers aboard tonight, and delivered on the nights before.
		passengers: 0,
		carried,
		bonus: 0,
		streak: 0,
		onTime: null,
		crashedAt: null,
		events: [],
		stats: { taps: 0, switches: 0, late: 0, stolen: 0, onBlades: 0, passedOn: 0, passedOnto: 0, passedBlocked: 0, direct: 0, stations: 0, missed: 0, whistles: 0, crossings: 0, coal: 0, dry: 0, junctions: 0 },
	};
	run.next = ahead( run.piece );
	return run;
}

// A streak is not banked past the top multiplier, so a station passed up there always costs a step.
const streakMost = () => ( STREAK.top - 1 ) * STREAK.step;

/** The first junction down the line from a piece, the way the points lie now. */
function ahead( from ) {
	let piece = from;
	while ( piece ) {
		if ( piece.end.type === 'junction' ) {
			return piece.end.junction;
		}
		piece = piece.end.type === 'piece' ? piece.end.piece : null;
	}
	return null;
}

/** Everything delivered and aboard: the score. */
export function score( run ) {
	return run.carried + run.passengers + run.bonus;
}

/** Seconds from departure to sunrise this night. */
export function sunrise( run ) {
	return JOURNEY.sunrise / nightPace( run.night );
}

/** Share of the journey done, 0 to 1. */
export function progress( run ) {
	return Math.max( 0, Math.min( 1, run.s / run.track.length ) );
}

/**
 * Whether a junction's signs can be read now: in view ahead, not under a
 * hill, and not in the dark. The view is the least any screen shows, unless
 * the caller knows how much this one does.
 */
export function readable( run, junction, look = VIEW.look ) {
	if ( run.dark || junction.passed || junction.gantryAt - run.s > look || junction.gantryAt < run.s ) {
		return false;
	}
	return ! run.track.tunnels.some( ( tunnel ) => junction.gantryAt >= tunnel.s0 && junction.gantryAt <= tunnel.s1 );
}

/** Where the engine's nose is across the screen. */
export function headX( run ) {
	return pieceX( run.piece, run.s );
}

/**
 * Where the train is across the screen at a place behind the nose.
 *
 * @param {Object} run
 * @param {number} s
 * @return {number}
 */
export function trailX( run, s ) {
	for ( let index = run.trail.length - 1; index >= 0; index-- ) {
		if ( s >= run.trail[ index ].s0 || index === 0 ) {
			return pieceX( run.trail[ index ], s );
		}
	}
	return 0;
}

function throwLever( run, junction, lever, late, direct ) {
	const from = junction.lever;
	junction.touched = true;
	junction.touchedAt = run.time;
	run.stats.taps++;
	if ( lever === from ) {
		// Already there: the lever is tried and stays put.
		run.events.push( { type: 'held', id: junction.id, lever } );
		return { id: junction.id, changed: false, late };
	}
	junction.lever = lever;
	junction.setS = run.s;
	run.stats.switches++;
	if ( late ) {
		// The engine is still on the blades: it takes the other branch after all.
		run.stats.late++;
		// A late tap that moved a train which was in no danger was not meant for this junction.
		run.stats.stolen += run.piece.end.type === 'buffer' ? 0 : 1;
		run.piece = junction.branches[ lever ];
		run.trail[ run.trail.length - 1 ] = run.piece;
	}
	if ( direct ) {
		run.stats.direct++;
	}
	run.next = ahead( run.piece );
	run.events.push( { type: 'switch', id: junction.id, lever, from, late, direct, ways: junction.branches.length } );
	return { id: junction.id, changed: true, late };
}

/** Whether the engine's nose is still on the blades of the junction it just went over. */
function onBlades( run ) {
	const junction = run.passed;
	return Boolean( junction ) && run.phase === 'run' && run.piece === junction.branches[ junction.lever ] && run.s - junction.at <= ( run.sabotage === 'grace' ? 0 : GRACE.px );
}

/**
 * A tap on one half of the screen: the next junction's lever moves one notch
 * that way. If that lever is already hard over that way and its branch forks
 * again, the tap passes on to the fork, unless that would set the fork for a
 * buffer: then nothing moves.
 *
 * A tap a fraction late still counts for the junction just passed, but only
 * when the train is on its way to a buffer and the tap takes it off: a tap
 * that could have been meant for the junction ahead always goes there.
 *
 * @param {Object} run
 * @param {number} side -1 for left, 1 for right.
 * @return {?Object} { id, changed, late }, or null if there was nothing to set.
 */
export function tapSide( run, side ) {
	if ( run.phase !== 'run' || ( side !== -1 && side !== 1 ) ) {
		return null;
	}
	const notch = ( junction ) => Math.max( 0, Math.min( junction.branches.length - 1, junction.lever + side ) );
	if ( onBlades( run ) ) {
		run.stats.onBlades++;
		const junction = run.passed;
		const lever = notch( junction );
		const doomed = run.piece.end.type === 'buffer' || run.sabotage === 'steal';
		if ( doomed && lever !== junction.lever && junction.branches[ lever ].end.type !== 'buffer' ) {
			return throwLever( run, junction, lever, true, false );
		}
	}
	let junction = run.next;
	if ( ! junction ) {
		return null;
	}
	if ( notch( junction ) === junction.lever && run.sabotage !== 'deaf' ) {
		// Passed on to the fork beyond, but never onto a buffer: a fork that is
		// set for its station stays set, and the lever here only rattles.
		const beyond = junction.branches[ junction.lever ].end;
		const fork = beyond.type === 'junction' ? beyond.junction : null;
		if ( fork && notch( fork ) !== fork.lever ) {
			const deadly = fork.branches[ notch( fork ) ].end.type === 'buffer';
			run.stats.passedBlocked += deadly ? 1 : 0;
			if ( ! deadly || run.sabotage === 'through' ) {
				run.stats.passedOn++;
				run.stats.passedOnto += deadly ? 1 : 0;
				junction = fork;
			}
		}
	}
	return throwLever( run, junction, notch( junction ), false, false );
}

/**
 * A tap on a junction further up the line, to one side of it: that
 * junction's lever moves one notch that way, like a tap on a half.
 *
 * @param {Object} run
 * @param {number} id
 * @param {number} side -1 for left, 1 for right.
 * @return {?Object} { id, changed, late }, or null.
 */
export function tapAhead( run, id, side ) {
	const junction = run.track.junctions[ id ];
	if ( run.phase !== 'run' || ! junction || junction.passed || ( side !== -1 && side !== 1 ) ) {
		return null;
	}
	return throwLever( run, junction, Math.max( 0, Math.min( junction.branches.length - 1, junction.lever + side ) ), false, true );
}

/**
 * Moves a junction's lever to the next notch, and round again: the up arrow
 * key, for the junction ahead.
 *
 * @param {Object} run
 * @param {number} id
 * @return {?Object} { id, changed, late }, or null.
 */
export function tapJunction( run, id ) {
	const junction = run.track.junctions[ id ];
	if ( run.phase !== 'run' || ! junction || junction.passed ) {
		return null;
	}
	return throwLever( run, junction, ( junction.lever + 1 ) % junction.branches.length, false, true );
}

function board( run, item ) {
	const times = streakTimes( run.streak );
	const count = item.crowd * times;
	run.passengers += count;
	run.streak = Math.min( streakMost(), run.streak + 1 );
	run.blockBoarded = true;
	run.stats.stations++;
	run.events.push( { type: 'board', count, crowd: item.crowd, times, s: item.s, x: pieceX( run.piece, item.s ), side: item.side } );
	if ( streakTimes( run.streak ) > times ) {
		run.events.push( { type: 'streak', times: streakTimes( run.streak ) } );
	}
}

function meet( run, item ) {
	if ( item.type === 'station' ) {
		board( run, item );
	} else if ( item.type === 'coal' ) {
		run.steam = Math.min( 1, run.steam + STEAM.coal );
		// Coal is a choice, not a station passed up: it does not cool the streak.
		run.blockBoarded = true;
		run.stats.coal++;
		run.events.push( { type: 'coal', s: item.s, x: pieceX( run.piece, item.s ) } );
	} else if ( item.type === 'crossing' ) {
		// The whistle blows if the points were set for this branch in good time.
		const junction = run.piece.from;
		const early = junction.setS <= junction.at - WHISTLE.early;
		run.stats.crossings++;
		if ( early ) {
			const times = streakTimes( run.streak );
			run.streak = Math.min( streakMost(), run.streak + STREAK.whistle );
			run.passengers += WHISTLE.fare;
			run.blockBoarded = true;
			run.stats.whistles++;
			run.events.push( { type: 'whistle', count: WHISTLE.fare, s: item.s, x: pieceX( run.piece, item.s ), side: item.side } );
			if ( streakTimes( run.streak ) > times ) {
				run.events.push( { type: 'streak', times: streakTimes( run.streak ) } );
			}
		} else {
			run.events.push( { type: 'crossing', s: item.s } );
		}
	}
}

/** Leaving a block: a station on offer and none taken counts against the streak. */
function leaveBlock( run ) {
	const block = run.track.blocks[ run.block ];
	if ( block && block.stations && ! run.blockBoarded ) {
		run.stats.missed++;
		if ( run.streak > 0 ) {
			const from = streakTimes( run.streak );
			run.streak = Math.max( 0, run.streak - STREAK.miss );
			run.events.push( { type: 'cool', times: streakTimes( run.streak ), from, streak: run.streak } );
		}
	}
	run.blockBoarded = false;
}

/**
 * Moves the night on by one step.
 *
 * @param {Object} run
 */
export function advance( run ) {
	if ( run.phase !== 'run' && run.phase !== 'arriving' ) {
		return;
	}
	const { track } = run;
	run.time += STEP;
	let goal = cruise( progress( run ), run.night );
	if ( run.phase === 'arriving' ) {
		// Braking into the terminus: slower and slower, but never quite stopped until the end.
		goal = Math.max( 9, run.arriveSpeed * ( ( track.length - run.s ) / JOURNEY.arrive ) );
		run.speed = goal;
	} else {
		run.steam = Math.max( 0, run.steam - STEP / STEAM.lasts );
		if ( run.steam <= 0 ) {
			goal *= SPEED.noSteam;
			run.stats.dry += STEP;
		}
		run.speed += Math.max( -SPEED.accel * STEP, Math.min( SPEED.accel * STEP, goal - run.speed ) );
	}
	const from = run.s;
	run.s += run.speed * STEP;

	// Walk the line from where the nose was to where it is now.
	for ( let guard = 0; guard < 8; guard++ ) {
		const piece = run.piece;
		const upTo = Math.min( run.s, piece.s1 );
		for ( const item of piece.items ) {
			if ( item.s > from && item.s <= upTo && item.type !== 'buffer' && item.type !== 'terminus' && ! item.met ) {
				item.met = true;
				meet( run, item );
			}
		}
		if ( run.s < piece.s1 ) {
			break;
		}
		const end = piece.end;
		if ( end.type === 'buffer' ) {
			run.s = piece.s1;
			run.speed = 0;
			run.phase = 'crashed';
			run.crashedAt = run.time;
			run.events.push( { type: 'crash', id: piece.from.id, s: run.s, x: pieceX( piece, run.s ) } );
			break;
		}
		if ( end.type === 'terminus' ) {
			run.s = piece.s1;
			run.speed = 0;
			run.phase = 'arrived';
			run.onTime = run.time <= sunrise( run );
			run.bonus += run.onTime ? Math.ceil( run.passengers * JOURNEY.onTime ) : 0;
			run.events.push( { type: 'arrive', onTime: run.onTime, passengers: run.passengers, bonus: run.onTime ? Math.ceil( run.passengers * JOURNEY.onTime ) : 0 } );
			break;
		}
		if ( end.type === 'junction' ) {
			const junction = end.junction;
			junction.passed = true;
			run.piece = junction.branches[ junction.lever ];
			run.passed = junction;
			run.stats.junctions++;
			if ( junction.root ) {
				run.block = junction.block;
			}
			run.events.push( { type: 'points', id: junction.id, lever: junction.lever, kind: run.piece.kind, root: junction.root } );
		} else {
			leaveBlock( run );
			run.piece = end.piece;
		}
		run.trail.push( run.piece );
		if ( run.trail.length > 12 ) {
			run.trail.shift();
		}
		run.next = ahead( run.piece );
	}

	if ( run.phase === 'run' && run.s >= track.arriveAt ) {
		run.phase = 'arriving';
		run.arriveSpeed = run.speed;
		run.events.push( { type: 'arriving' } );
	}
	const dark = track.tunnels.some( ( tunnel ) => run.s >= tunnel.s0 && run.s <= tunnel.s1 );
	if ( dark !== run.dark ) {
		run.dark = dark;
		run.events.push( { type: dark ? 'dark' : 'light' } );
	}
}

/**
 * The night after a terminus: a new line, a little quicker, with everything
 * delivered so far kept.
 *
 * @param {Object} run A run that has arrived.
 * @return {Object} The next night's run.
 */
export function nextNight( run ) {
	return createRun( { seed: run.seed, night: run.night + 1, carried: score( run ), sabotage: run.sabotage } );
}
