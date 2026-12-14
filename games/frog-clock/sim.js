/**
 * One session on the clock face, with no page in it: a seed and the
 * player's taps in, everything that happens out. It runs on a fixed step,
 * so the same seed and the same taps are the same session anywhere, and a
 * bot can play a whole one in Node.
 *
 * A round goes through three phases:
 *
 *   play   the hour: flies land and leave as the minute hand goes round
 *   swarm  the clock has struck: a swarm, bigger for every life kept
 *   rest   a breath before the next hour
 *
 * A flick lasts FLICK ticks. In every one of them the whole sweep of each
 * hand is tested against the tongue (clock.js), so a hand that comes in
 * while the tongue is on its way back counts as much as one in its way
 * out. The tip reaches the ring after TONGUE.extend ticks, and what it
 * finds there is settled then; the points are scored when the tongue is
 * home with the fly.
 */

import { TAU, DEG, SESSION, ROUND, HANDS, TONGUE, FLICK, OUT, FLIES, KINDS, SWARM, COMBO, CLOSE, SNAP, CATCH, SPARED, RESTLESS, comboTimes, tongueReach, wrap } from './rules.js';
import { createPlan, flyAngle, isLit } from './plan.js';
import { handAngles, strike, turnAt } from './clock.js';

/**
 * @param {Object}  options
 * @param {number}  options.seed
 * @param {boolean} options.coached  A player's first sessions: the first pinch of the first hour costs no life.
 * @param {string}  options.sabotage A rule to break on purpose, for the checks.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, coached = false, sabotage = '' } = {} ) {
	const plan = createPlan( seed, sabotage );
	return {
		seed,
		coached,
		sabotage,
		plan,
		clock: plan.clock,
		tick: 0,
		round: 0,
		// play, swarm, rest or over.
		phase: 'play',
		// Everything on the face now, and how far through the round's list the landings have got.
		flies: [],
		next: 0,
		swarm: [],
		swarmNext: 0,
		lives: sabotage === 'cat' ? 9 : SESSION.lives,
		score: 0,
		combo: 0,
		comboLeft: 0,
		bestCombo: 0,
		// The flick in the air: { angle, from, target, carry, clear }.
		tongue: null,
		// A tap made as the tongue was nearly home, to be fired when it is.
		buffer: null,
		// A tap on a fly that is still flying in, kept until the tongue can reach it as it lands: { angle, at }.
		held: null,
		// The place a fly has just been taken from, and until when a tap there is let go: { angle, until }.
		took: null,
		daze: 0,
		caught: Object.fromEntries( KINDS.map( ( kind ) => [ kind, 0 ] ) ),
		shots: 0,
		misses: 0,
		pinches: 0,
		stings: 0,
		closes: 0,
		spared: 0,
		mended: 0,
		escaped: 0,
		// Why it ended: 'twelve' or 'lives'.
		ended: '',
		events: [ { type: 'round', round: 0 } ],
		// One line per fly that has come and gone, for the checks.
		log: [],
	};
}

// How long after the tongue is home with a fly a tap on the place it sat is let go.
const AGAIN = 30;

const present = ( fly, tick ) => fly.land <= tick && tick < fly.leave;

/**
 * Whether a tongue at this angle has a fly at its tip at this tick. For a
 * dragonfly the room is lopsided: more of it on the side the dragonfly is
 * flying to, since a tap on something that moves lands behind it.
 */
function reaches( run, fly, tick, angle ) {
	const gap = wrap( flyAngle( fly, tick ) - angle );
	if ( ! fly.speed ) {
		return Math.abs( gap ) <= CATCH.still;
	}
	// How far on past the tongue the dragonfly has flown: under zero, it has yet to get there.
	const past = gap * Math.sign( fly.speed );
	const ahead = run.sabotage === 'evenhanded' ? CATCH.dragon : CATCH.ahead;
	return past <= ahead * ( run.sabotage === 'magnet' ? 6 : 1 ) && past >= -CATCH.dragon * ( run.sabotage === 'magnet' ? 6 : 1 );
}

/**
 * The fly a tap at this angle is meant for: the nearest, if it is near
 * enough and sits still. The tongue goes to that fly, not to the finger.
 *
 * Two taps are left where they were. One that is nearer a dragonfly than
 * anything that sits still, counting the dragonfly as everywhere between
 * where it is and where it will be when the tongue gets there: a tap on
 * it or leading it is never pulled aside to something that happens to sit
 * near its path. And one near a wasp: nobody means to eat a wasp, so a
 * careless tap beside one is not drawn onto it, and only a tap on the wasp
 * itself is stung.
 */
function snap( run, angle ) {
	let found = null;
	let nearest = run.sabotage === 'loose' ? 60 * DEG : SNAP;
	for ( const fly of run.flies ) {
		let off = Math.abs( wrap( flyAngle( fly, run.tick ) - angle ) );
		if ( fly.speed && fly.land <= run.tick && run.sabotage !== 'sidetrack' ) {
			// How far the tap is ahead of the dragonfly, the way it flies: none of that counts, up to where it will be.
			const ahead = wrap( angle - flyAngle( fly, run.tick ) ) * Math.sign( fly.speed );
			const reach = Math.abs( fly.speed ) * TONGUE.extend;
			off = ahead < 0 ? -ahead : Math.max( 0, ahead - reach );
		}
		if ( off <= nearest ) {
			found = fly;
			nearest = off;
		}
	}
	// A dragonfly on its way in has not set off round the rim yet: until it lands it is tapped like anything else.
	return found && ! ( found.speed && found.land <= run.tick ) && ( found.type !== 'wasp' || run.sabotage === 'lure' ) && run.sabotage !== 'nosnap' ? found : null;
}

/**
 * Flicks the tongue.
 *
 * @param {Object} run
 * @param {number} angle Where the tap was, as an angle from the centre.
 * @return {string} 'fired', 'queued' for a tap kept until the tongue is home, 'held' for a tap on a fly still flying in, kept until it lands, or why nothing happened: 'busy', 'dazed', 'over', or 'spent' for a second tap on a fly just taken.
 */
export function fire( run, angle ) {
	if ( run.phase === 'over' ) {
		return 'over';
	}
	if ( ! Number.isFinite( angle ) && run.sabotage !== 'nan' ) {
		return 'ignored';
	}
	if ( run.daze > 0 ) {
		return 'dazed';
	}
	if ( run.tongue ) {
		if ( run.tick - run.tongue.from >= FLICK - TONGUE.buffer ) {
			run.buffer = angle;
			return 'queued';
		}
		return 'busy';
	}
	const target = snap( run, angle );
	// A second tap on a fly that has just been taken, with nothing there now and nothing coming by that will still be
	// there when the tongue would be: it is let go. Not a flick, so not a miss, and it costs no row of catches.
	const impact = run.tick + TONGUE.extend;
	if ( ! target && run.took && run.tick <= run.took.until && run.sabotage !== 'echo' && Math.abs( wrap( angle - run.took.angle ) ) <= SNAP && ! run.flies.some( ( fly ) => fly.speed && present( fly, impact ) && reaches( run, fly, impact, angle ) ) ) {
		return 'spent';
	}
	run.held = null;
	if ( target && target.land - TONGUE.extend > run.tick && run.sabotage !== 'hasty' ) {
		// The fly is still flying in. The tongue waits, a quarter of a second at the most, and goes out so
		// as to meet it as it lands: the hands are judged then, when the tongue is really out.
		run.held = { angle: target.angle, at: target.land - TONGUE.extend };
		run.events.push( { type: 'hold', angle: target.angle, target: target.id } );
		return 'held';
	}
	run.tongue = { angle: ( ( ( target ? target.angle : angle ) % TAU ) + TAU ) % TAU, from: run.tick, target: target ? target.id : -1, carry: null, clear: Infinity };
	run.shots++;
	run.events.push( { type: 'fire', angle: run.tongue.angle, target: run.tongue.target } );
	return 'fired';
}

function gone( run, fly, fate ) {
	run.log.push( { id: fly.id, type: fly.type, round: fly.round, swarm: fly.swarm, fate, tick: run.tick } );
}

function lose( run ) {
	run.combo = 0;
	run.comboLeft = 0;
}

function hurt( run ) {
	run.lives--;
	if ( run.lives <= 0 ) {
		run.phase = 'over';
		run.ended = 'lives';
		run.events.push( { type: 'over', why: 'lives' } );
	}
}

/** A hand has caught the tongue. */
function pinch( run, hand ) {
	const tongue = run.tongue;
	if ( tongue.carry ) {
		// The fly gets away.
		run.escaped++;
		gone( run, tongue.carry, 'dropped' );
		// From where the tongue had it: the tip, not the place on the ring it was caught at.
		run.events.push( { type: 'drop', fly: tongue.carry, angle: tongue.angle, reach: tongueReach( run.tick - tongue.from ) } );
	}
	const spared = run.coached && run.round === 0 && run.spared < SPARED && run.sabotage !== 'unspared';
	run.pinches++;
	run.tongue = null;
	run.buffer = null;
	run.held = null;
	run.daze = TONGUE.daze;
	lose( run );
	if ( spared ) {
		run.spared++;
	}
	run.events.push( { type: 'pinch', hand: HANDS[ hand ].name, angle: tongue.angle, age: run.tick - tongue.from, spared, lives: run.lives - ( spared ? 0 : 1 ) } );
	if ( ! spared ) {
		hurt( run );
	}
}

/**
 * How far a flick at this angle is from a fly. A dragonfly counts as
 * everywhere it has flown since the flick began, as in snap(): a tap on it
 * is not handed to a wasp it has since flown past.
 */
function offBy( fly, from, at, angle ) {
	if ( ! fly.speed ) {
		return Math.abs( wrap( flyAngle( fly, at ) - angle ) );
	}
	const way = Math.sign( fly.speed );
	const ahead = wrap( angle - flyAngle( fly, from ) ) * way;
	const flown = wrap( flyAngle( fly, at ) - flyAngle( fly, from ) ) * way;
	return ahead < 0 ? -ahead : Math.max( 0, ahead - flown );
}

/** The tip is at the ring: what is there? */
function arrive( run ) {
	const tongue = run.tongue;
	const at = run.tick + 1;
	let found = null;
	let nearest = Infinity;
	for ( const fly of run.flies ) {
		const off = offBy( fly, tongue.from, at, tongue.angle );
		// As near as a wasp, a fly that can be eaten is the one meant.
		const nearer = off < nearest || ( off === nearest && found && found.type === 'wasp' && fly.type !== 'wasp' );
		if ( present( fly, at ) && reaches( run, fly, at, tongue.angle ) && nearer ) {
			found = fly;
			nearest = off;
		}
	}
	if ( ! found || ( ! isLit( found, at ) && run.sabotage !== 'glowless' ) ) {
		run.misses++;
		lose( run );
		run.events.push( { type: 'miss', dark: Boolean( found ), angle: tongue.angle } );
		return;
	}
	run.flies.splice( run.flies.indexOf( found ), 1 );
	if ( found.type === 'wasp' && run.sabotage !== 'honey' ) {
		run.stings++;
		run.tongue = null;
		run.buffer = null;
		run.daze = TONGUE.stung;
		lose( run );
		gone( run, found, 'stung' );
		run.events.push( { type: 'sting', fly: found, lives: run.lives - 1 } );
		hurt( run );
		return;
	}
	tongue.carry = found;
	// For half a second after the tongue is home with it, a tap where it sat is the second of a double tap.
	run.took = { angle: tongue.angle, until: run.tick + TONGUE.retract + AGAIN };
	run.events.push( { type: 'catch', fly: found } );
}

/** The tongue is home, with or without a fly. */
function home( run ) {
	const tongue = run.tongue;
	run.tongue = null;
	const fly = tongue.carry;
	if ( ! fly ) {
		return;
	}
	const close = tongue.clear >= 0 && tongue.clear < CLOSE.within && run.sabotage !== 'thankless';
	const times = run.sabotage === 'plain' ? 1 : comboTimes( run.combo );
	const points = run.sabotage === 'handout' ? 0 : FLIES[ fly.type ].points * times * ( close ? CLOSE.times : 1 );
	run.score += points;
	run.combo++;
	run.comboLeft = COMBO.hold;
	run.bestCombo = Math.max( run.bestCombo, run.combo );
	run.caught[ fly.type ]++;
	run.closes += close ? 1 : 0;
	gone( run, fly, 'caught' );
	run.events.push( { type: 'gulp', fly, points, times, close, combo: run.combo, next: comboTimes( run.combo ) } );
}

/** How many of a swarm come, for the lives that are left. */
export function swarmSize( listed, lives ) {
	return Math.ceil( listed * SWARM.share[ Math.max( 0, Math.min( SESSION.lives, lives ) ) ] );
}

/**
 * Moves the session on by one tick.
 *
 * @param {Object} run
 */
export function advance( run ) {
	if ( run.phase === 'over' ) {
		return;
	}
	const { clock } = run;
	const tick = run.tick;
	const start = run.round * ROUND;
	const into = tick - start;
	const listed = run.plan.rounds[ run.round ];

	if ( into === SESSION.hour ) {
		// The clock strikes, and the swarm comes: all of it for a frog with every life.
		run.phase = 'swarm';
		run.swarm = listed.swarm.slice( 0, run.sabotage === 'flatswarm' ? listed.swarm.length : swarmSize( listed.swarm.length, run.lives ) );
		run.swarmNext = 0;
		run.events.push( { type: 'chime', hour: SESSION.firstHour + run.round + 1, round: run.round, swarm: run.swarm.length } );
	} else if ( into === SESSION.hour + SESSION.swarm ) {
		if ( run.round + 1 >= SESSION.rounds && run.sabotage !== 'linger' ) {
			// Twelve has struck and the last swarm is over: there is no breath after it to wait through.
			run.phase = 'over';
			run.ended = 'twelve';
			run.events.push( { type: 'over', why: 'twelve' } );
			return;
		}
		run.phase = 'rest';
		// The hour is done: a lost life comes back, so that one bad hour is not the whole session.
		if ( run.lives < SESSION.lives && run.round + 1 < SESSION.rounds && run.sabotage !== 'grudge' ) {
			run.lives = Math.min( SESSION.lives, run.lives + SESSION.mend );
			run.mended++;
			run.events.push( { type: 'mend', lives: run.lives } );
		}
	}

	// Leavings, then landings.
	for ( let index = run.flies.length - 1; index >= 0; index-- ) {
		const fly = run.flies[ index ];
		if ( fly.leave <= tick ) {
			run.flies.splice( index, 1 );
			run.escaped += fly.type === 'wasp' ? 0 : 1;
			gone( run, fly, 'left' );
			run.events.push( { type: 'left', fly, at: tick } );
		}
	}
	while ( run.next < listed.flies.length && listed.flies[ run.next ].at <= tick ) {
		const fly = listed.flies[ run.next++ ];
		run.flies.push( fly );
		run.events.push( { type: 'land', fly } );
	}
	while ( run.phase === 'swarm' && run.swarmNext < run.swarm.length && run.swarm[ run.swarmNext ].at <= tick ) {
		const fly = run.swarm[ run.swarmNext++ ];
		run.flies.push( fly );
		run.events.push( { type: 'land', fly } );
	}

	// The second hand: a tick as it passes each numeral, and word of a halt and of a turn back.
	const turn = turnAt( clock, tick );
	if ( turn.from === tick && tick > start ) {
		run.events.push( { type: turn.speed === 0 ? 'halt' : 'reverse', way: Math.sign( turn.speed ) } );
	}
	const numeral = ( angle ) => Math.floor( angle / ( TAU / 12 ) + 1e-9 );
	const beat = numeral( handAngles( clock, tick + 1 )[ 2 ] );
	if ( beat !== numeral( handAngles( clock, tick )[ 2 ] ) ) {
		run.events.push( { type: 'tick', beat: ( ( beat % 12 ) + 12 ) % 12 } );
	}

	const tongue = run.tongue;
	const row = run.combo;
	if ( tongue ) {
		const age = tick - tongue.from + 1;
		// A hand can only touch the tongue while some of it is out past the pad: not as the tip comes home under the frog.
		const struck = age <= OUT || run.sabotage === 'underpad' ? strike( clock, tick, tongue.angle ) : { hand: -1, clear: Infinity };
		tongue.clear = Math.min( tongue.clear, struck.clear );
		if ( struck.hand >= 0 && run.sabotage !== 'ghost' ) {
			pinch( run, struck.hand );
		} else if ( age === TONGUE.extend ) {
			arrive( run );
		} else if ( age >= FLICK * ( run.sabotage === 'lazy' ? 3 : 1 ) ) {
			home( run );
		}
	} else if ( run.daze > 0 ) {
		run.daze--;
	}
	if ( run.phase === 'over' ) {
		return;
	}

	// The last swarm ends on a beat: as soon as all of it has come and there is nothing left of it to eat, with the
	// tongue home, the session is over. Nobody waits on a dial with only wasps on it. A tap kept as the tongue came
	// home with the last of it is let go: there is nothing left it could be for, and it must not cost a heart.
	if ( run.round + 1 >= SESSION.rounds && run.phase === 'swarm' && run.sabotage !== 'linger' && ! run.tongue && ! run.held && ( run.buffer === null || run.sabotage !== 'lastgasp' ) && run.swarmNext >= run.swarm.length && ! run.flies.some( ( fly ) => fly.type !== 'wasp' ) ) {
		run.phase = 'over';
		run.ended = 'twelve';
		run.events.push( { type: 'over', why: 'twelve' } );
		return;
	}

	// A row of catches goes cold if nothing is caught for a while, but only while there is something to catch: a
	// fly on the face that would still be there, and lit, when a tongue flicked now got to it. The tick of a catch
	// is not one of the while.
	const impact = tick + TONGUE.extend;
	if ( run.combo > 0 && run.combo === row && run.sabotage !== 'warm' && run.flies.some( ( fly ) => fly.type !== 'wasp' && present( fly, tick ) && present( fly, impact ) && isLit( fly, impact ) ) ) {
		run.comboLeft--;
		if ( run.comboLeft <= 0 ) {
			run.events.push( { type: 'cold', combo: run.combo } );
			lose( run );
		}
	}

	run.tick++;
	if ( run.sabotage === 'handout' && run.tick % 6 === 0 ) {
		run.score++;
	}
	if ( run.tick - start >= ROUND ) {
		if ( run.round + 1 >= SESSION.rounds - ( run.sabotage === 'early' ? 1 : 0 ) ) {
			run.phase = 'over';
			run.ended = 'twelve';
			run.events.push( { type: 'over', why: 'twelve' } );
			return;
		}
		run.round++;
		run.phase = 'play';
		run.next = 0;
		run.events.push( { type: 'round', round: run.round } );
	}
	if ( run.held && run.tick >= run.held.at ) {
		const { angle } = run.held;
		run.held = null;
		fire( run, angle );
	}
	if ( run.buffer !== null && ! run.tongue && run.daze <= 0 ) {
		const angle = run.buffer;
		run.buffer = null;
		// A double tap on the fly the first one has just taken is let go there, as 'spent'. One after a miss is
		// fired: the fly is still to be had.
		fire( run, angle );
	}
}

/**
 * What a player can see: the hands and which way each is going, the flies
 * on the face, the frog. A bot plays from this alone; it never reads the
 * plan, so it never knows what a hand or a fly will do next.
 *
 * @param {Object} run
 * @return {Object}
 */
export function look( run ) {
	const { clock, tick } = run;
	const now = handAngles( clock, tick );
	const next = handAngles( clock, tick + 1 );
	return {
		tick,
		time: tick / 60,
		round: run.round,
		phase: run.phase,
		// Seconds of the hour gone, up to sixty.
		second: Math.min( SESSION.hour, tick - run.round * ROUND ) / 60,
		lives: run.lives,
		score: run.score,
		combo: run.combo,
		times: comboTimes( run.combo ),
		hands: HANDS.map( ( hand, index ) => ( { name: hand.name, angle: now[ index ], speed: wrap( next[ index ] - now[ index ] ), block: clock.block[ index ] } ) ),
		flies: run.flies.map( ( fly ) => ( {
			id: fly.id,
			type: fly.type,
			angle: flyAngle( fly, tick ),
			speed: fly.speed,
			landed: fly.land <= tick,
			lit: isLit( fly, tick ),
			// It fidgets when it is about to go.
			restless: fly.leave - tick <= RESTLESS,
			swarm: fly.swarm,
		} ) ),
		tongue: run.tongue ? { angle: run.tongue.angle, age: tick - run.tongue.from, carry: run.tongue.carry ? run.tongue.carry.type : '' } : null,
		dazed: run.daze > 0,
	};
}

/** @return {number} How far through the session, 0 to 1. */
export function progress( run ) {
	return Math.min( 1, run.tick / ( ROUND * SESSION.rounds ) );
}
