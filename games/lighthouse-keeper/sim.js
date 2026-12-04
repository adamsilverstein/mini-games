/**
 * The night itself: the lamp, the ships and what happens to them. No page,
 * no drawing, no randomness: the same night and the same lamp movements
 * always play out the same way, on a fixed step.
 *
 * The one rule of steering: a marked ship in the light turns away, and a
 * ship in the dark holds its course. Light never makes a ship worse off:
 *
 *   - a ship whose course is clear, or not yet marked, is not moved by it,
 *     and neither is one the light only brushes: the helm answers after a
 *     moment in the light, so a sweeping beam saves nobody;
 *   - a marked ship only begins a turn it has sailed through in its head
 *     first, step by step, to a course that is clear all the way home;
 *   - if there is no such turn it holds its course, exactly as in the dark;
 *   - and every moment of the turn still points it at the danger it is
 *     turning from, never at another and never sooner, so light that
 *     leaves halfway leaves it no worse off.
 */

import { RULES, KINDS } from './rules.js';
import { cast, onWater, fogAt, angleTo, lightReaches } from './world.js';

const clamp = ( value, low, high ) => Math.max( low, Math.min( high, value ) );
// Steps a marked ship must be lit for, without a break, before it turns.
const NOTICE = Math.round( RULES.notice / RULES.step );

/**
 * Starts a night.
 *
 * @param {Object} night         From createNight() in spawner.js.
 * @param {Object} carry
 * @param {number} carry.lives   Lives left in the session.
 * @param {number} carry.score   Ships saved so far.
 * @param {number} carry.angle   Where the lamp points.
 * @param {Array}  carry.ships   The ships to send, instead of the night's own.
 * @return {Object} The state. Plain data, so structuredClone() copies it.
 */
export function createState( night, { lives = RULES.lives, score = 0, angle = night.startAngle ?? 0, ships = night.ships } = {} ) {
	return {
		// Steps taken. Time is always a whole number of steps, so two runs of
		// the same night agree to the last digit.
		tick: 0,
		time: 0,
		lives,
		score,
		saved: 0,
		lost: 0,
		beam: { angle, target: angle },
		queue: ships.slice().sort( ( a, b ) => a.at - b.at ),
		next: 0,
		ships: [],
		wrecks: [],
		puffs: fogAt( night.world, night.fog, 0 ),
		flash: 0,
		strike: 0,
		// Set once every ship is home or lost.
		done: false,
		idle: 0,
		events: [],
		// For checks only: light every ship from this time, as if the beam were on it.
		solo: null,
	};
}

/** Points the lamp's target; the lamp follows at its own pace. */
export function aim( state, angle ) {
	state.beam.target = clamp( angle, -RULES.beam.limit, RULES.beam.limit );
}

/** Whether the beam, as it points now, lights a ship. */
export function isLit( night, state, ship ) {
	const { world } = night;
	const dx = ship.x - world.lampX;
	const dy = world.lampY - ship.y;
	const distance = Math.hypot( dx, dy );
	if ( distance <= RULES.beam.glow ) {
		return true;
	}
	const off = Math.abs( Math.atan2( dx, dy ) - state.beam.angle );
	if ( off > night.rules.half + Math.atan2( RULES.beam.grace, distance ) ) {
		return false;
	}
	return lightReaches( world, state.puffs, ship.x, ship.y );
}

/** The speed of a kind of ship on this night, in pixels a second. */
export function speedOf( night, kind ) {
	return KINDS[ kind ].speed * night.world.scale * night.rules.speed;
}

/** A ship as it sets out. */
export function launch( night, spec ) {
	const kind = KINDS[ spec.kind ];
	return {
		id: spec.id,
		kind: spec.kind,
		x: spec.x,
		y: spec.y,
		heading: spec.heading,
		// A ship may be sent slower than its kind, or more wary, for a lesson.
		speed: speedOf( night, spec.kind ) * ( spec.pace ?? 1 ),
		sense: spec.sense ?? kind.sense * ( night.rules.sense ?? 1 ),
		lead: kind.lead,
		// Its mark blinks once the wreck is this close. The spawner sets it to
		// the last third of the time light can help; a ship sent without
		// one uses its kind's own figure.
		blinkLead: spec.blinkLead ?? kind.lead + RULES.urgent,
		lit: false,
		// Steps it has been lit for without a break.
		litFor: 0,
		// When its mark showed, and whether the light has been on it since.
		markAt: 0,
		shone: false,
		// Whether, since then, it has been lit long enough for its helm to answer.
		held: false,
		// Seconds until the ship's course, held, ends on something.
		impact: Infinity,
		threat: null,
		rock: null,
		// The course the figures above were worked out for.
		plotted: null,
		inDanger: false,
		urgent: false,
		// When its mark began to blink.
		blinkAt: 0,
		// Whether this spell of danger came close to the last moment.
		tight: false,
		// When the wreck it is marked for would happen, if it held its
		// course, and what it would be wrecked on.
		doom: Infinity,
		fear: null,
		fearRock: null,
		// The way it is turning (-1, 0 or 1) and for how many more steps.
		side: 0,
		turn: 0,
		// Whether it is lit and marked but has found no turn that works.
		stuck: false,
		// The side it turns to in the danger it was sent into: -1 or 1, or 0
		// for whichever is shorter.
		bias: spec.bias ?? 0,
	};
}

/** What a ship at a place is on: a rock (its number, from 1), the coast (-1) or nothing (0). */
function aground( night, x, y ) {
	const { rocks } = night;
	for ( let index = 0; index < rocks.length; index++ ) {
		const rock = rocks[ index ];
		const dx = x - rock.x;
		const dy = y - rock.y;
		const reach = rock.r + RULES.hitPad;
		if ( dx * dx + dy * dy < reach * reach ) {
			return index + 1;
		}
	}
	return onWater( night.world, x, y ) ? 0 : -1;
}

/**
 * Sails a turn through ahead of time, one way, with the same arithmetic the
 * ship itself will use, so what is found here is what will happen.
 *
 * The turn it looks for ends on a course that is clear all the way home
 * with a wide berth. A course that only scrapes through will do if the
 * wide one cannot be reached; the ship then stops in the middle of the gap.
 *
 * @param {Object} night
 * @param {Object} ship
 * @param {number} side -1 to turn left, 1 to turn right.
 * @param {number} now  The time, in seconds.
 * @return {number} How many steps to turn for, or Infinity if no turn this way works.
 */
function rehearse( night, ship, side, now ) {
	const { world, rocks } = night;
	const kind = KINDS[ ship.kind ];
	const step = RULES.step;
	const narrow = RULES.hitPad + RULES.graze;
	let { x, y, heading } = ship;
	// The run of steps on which the course scrapes through.
	let first = 0;
	let last = 0;
	for ( let count = 1; count <= 900; count++ ) {
		heading += side * kind.turn * step;
		if ( Math.abs( heading ) > RULES.fan ) {
			break;
		}
		x += Math.sin( heading ) * ship.speed * step;
		y += Math.cos( heading ) * ship.speed * step;
		if ( y >= world.arriveY ) {
			return count;
		}
		if ( aground( night, x, y ) ) {
			break;
		}
		if ( cast( world, rocks, x, y, heading, kind.clear ).distance === Infinity ) {
			return count;
		}
		if ( cast( world, rocks, x, y, heading, narrow ).distance === Infinity ) {
			first ||= count;
			last = count;
			continue;
		}
		if ( first ) {
			// The gap has closed again; it was the way through.
			break;
		}
		// Held from here, the course must still end on the thing the
		// ship was marked for, and no sooner than it would have. A turn
		// never swings a ship across some other rock on its way to clear
		// water, so a turn cut short leaves it facing the same danger,
		// further round.
		const held = cast( world, rocks, x, y, heading, RULES.hitPad );
		if ( held.cause && ( held.cause !== ship.fear || ( held.cause === 'rock' && held.rock !== ship.fearRock ) ) ) {
			break;
		}
		if ( now + count * step + held.distance / ship.speed < ship.doom - RULES.sooner ) {
			break;
		}
	}
	return first ? ( first + last ) >> 1 : Infinity;
}

/**
 * Decides how a marked ship should turn. A ship is sent with one side it
 * will turn to in the danger it was sent into, and turns that way or not
 * at all, so a turn cut short is never a turn the wrong way. A ship with no
 * such side takes the shorter turn that works. Sets ship.side to 0 when no
 * turn works.
 */
export function chooseTurn( night, ship, now ) {
	if ( ship.bias ) {
		const count = rehearse( night, ship, ship.bias, now );
		ship.side = count === Infinity ? 0 : ship.bias;
		ship.turn = count === Infinity ? 0 : count;
		return;
	}
	const right = rehearse( night, ship, 1, now );
	const left = rehearse( night, ship, -1, now );
	ship.turn = Math.min( right, left );
	if ( ship.turn === Infinity ) {
		ship.side = 0;
		ship.turn = 0;
	} else if ( right === left ) {
		// On a tie, turn toward the middle of the bay.
		ship.side = ship.x < night.world.width / 2 ? 1 : -1;
	} else {
		ship.side = right < left ? 1 : -1;
	}
}

/**
 * Whether a check's own light is on a ship. It comes on at a moment and
 * may go off again at another, for a short pass of light; it may then come
 * back, for good, at a set moment or a while after the ship's mark starts
 * to blink.
 */
function shines( solo, time, ship ) {
	if ( solo.back || ( time >= solo.from && time < ( solo.until ?? Infinity ) ) || time >= ( solo.again ?? Infinity ) ) {
		return true;
	}
	if ( solo.blink !== undefined && time >= solo.until && ship.urgent && time >= ship.blinkAt + solo.blink ) {
		solo.back = true;
	}
	return Boolean( solo.back );
}

/** Works out where a ship's course, held, ends. */
export function plot( night, ship ) {
	const hit = cast( night.world, night.rocks, ship.x, ship.y, ship.heading, RULES.hitPad );
	ship.impact = hit.distance / ship.speed;
	ship.threat = hit.cause;
	ship.rock = hit.rock;
	ship.plotted = ship.heading;
}

/**
 * Moves one ship by one step. The night's own loop calls it, and so does
 * the spawner when it studies a ship alone.
 *
 * @param {Object} night
 * @param {Object} state Needs time, puffs, events and, for a check, solo.
 * @param {Object} ship
 * @param {number} step  Seconds.
 * @return {?string} "home", "rock" or "coast" when the voyage ends.
 */
export function moveShip( night, state, ship, step = RULES.step ) {
	const { world } = night;
	const kind = KINDS[ ship.kind ];
	ship.lit = state.solo ? shines( state.solo, state.time, ship ) && lightReaches( world, state.puffs, ship.x, ship.y ) : isLit( night, state, ship );

	// A marked ship that has been in the light for a moment picks a way to
	// turn, and keeps to it while the light lasts. In the dark it forgets,
	// and holds its course.
	if ( ! ship.lit ) {
		ship.side = 0;
		ship.litFor = 0;
		ship.stuck = false;
	} else {
		ship.litFor++;
		ship.shone ||= ship.inDanger;
		ship.held ||= ship.inDanger && ship.litFor >= NOTICE;
		if ( ship.side === 0 && ship.inDanger && ship.litFor >= NOTICE ) {
			chooseTurn( night, ship, state.time - step );
			// With no turn that works it holds its course, and tries again.
			ship.stuck = ship.side === 0;
			if ( ship.side ) {
				state.events.push( { type: 'turn', id: ship.id, x: ship.x, y: ship.y, blinking: ship.urgent, markAt: ship.markAt, blinkAt: ship.blinkAt } );
			}
		}
	}
	if ( ship.side ) {
		ship.heading += ship.side * kind.turn * step;
		ship.turn--;
	}

	ship.x += Math.sin( ship.heading ) * ship.speed * step;
	ship.y += Math.cos( ship.heading ) * ship.speed * step;

	if ( ship.plotted !== ship.heading ) {
		plot( night, ship );
	} else {
		ship.impact -= step;
	}
	if ( ship.turn <= 0 ) {
		ship.side = 0;
	}

	const wasInDanger = ship.inDanger;
	ship.inDanger = ship.impact <= ship.sense;
	const wasUrgent = ship.urgent;
	ship.urgent = ship.impact <= ship.blinkLead;
	if ( ship.urgent && ! wasUrgent ) {
		ship.blinkAt = state.time;
	}
	if ( ship.inDanger && ! wasInDanger ) {
		ship.tight = false;
		ship.doom = state.time + ship.impact;
		ship.fear = ship.threat;
		ship.fearRock = ship.rock;
		ship.markAt = state.time;
		ship.shone = false;
		ship.held = false;
		state.events.push( { type: 'danger', id: ship.id } );
	}
	if ( ship.inDanger && ship.impact <= ship.lead + RULES.close ) {
		if ( ! ship.tight ) {
			state.events.push( { type: 'urgent', id: ship.id } );
		}
		ship.tight = true;
	}
	if ( wasInDanger && ! ship.inDanger ) {
		// Out of the danger it was sent into, it may turn either way.
		ship.bias = 0;
		state.events.push( { type: ship.tight ? 'close' : 'safe', id: ship.id, x: ship.x, y: ship.y } );
	}

	// Home, or on the rocks.
	if ( ship.y >= world.arriveY ) {
		return 'home';
	}
	const under = aground( night, ship.x, ship.y );
	if ( under > 0 ) {
		ship.rock = under - 1;
		return 'rock';
	}
	return under ? 'coast' : null;
}

/**
 * Advances the night by one step.
 *
 * @param {Object} night
 * @param {Object} state
 */
export function advance( night, state ) {
	const step = RULES.step;
	const { beam } = state;
	state.tick++;
	state.time = state.tick * RULES.step;

	// The lamp chases its target, but only so fast.
	const rate = clamp( ( beam.target - beam.angle ) * RULES.beam.follow, -RULES.beam.maxRate, RULES.beam.maxRate );
	beam.angle = clamp( beam.angle + rate * step, -RULES.beam.limit, RULES.beam.limit );

	if ( night.fog.length ) {
		state.puffs = fogAt( night.world, night.fog, state.time );
	}

	state.flash = Math.max( 0, state.flash - step );
	if ( state.strike < night.lightning.length && state.time >= night.lightning[ state.strike ] ) {
		state.strike++;
		state.flash = RULES.flash;
		state.events.push( { type: 'lightning' } );
	}

	while ( state.next < state.queue.length && state.queue[ state.next ].at <= state.time ) {
		const ship = launch( night, state.queue[ state.next++ ] );
		plot( night, ship );
		state.ships.push( ship );
		state.events.push( { type: 'spawn', id: ship.id } );
	}

	for ( let index = state.ships.length - 1; index >= 0; index-- ) {
		const ship = state.ships[ index ];
		const fate = moveShip( night, state, ship, step );
		if ( ! fate ) {
			continue;
		}
		state.ships.splice( index, 1 );
		if ( fate === 'home' ) {
			state.score++;
			state.saved++;
			state.events.push( { type: 'home', id: ship.id, kind: ship.kind, x: ship.x, y: ship.y, heading: ship.heading } );
		} else {
			state.lives--;
			state.lost++;
			const rock = fate === 'rock' ? night.rocks[ ship.rock ] : null;
			const wreck = { id: ship.id, kind: ship.kind, x: ship.x, y: ship.y, cause: fate, rock: fate === 'rock' ? ship.rock : null, wasLit: ship.lit || ship.shone, wasHeld: ship.held, time: state.time, heading: ship.heading };
			state.wrecks.push( wreck );
			state.events.push( { type: 'wreck', ...wreck, rockAt: rock } );
		}
	}

	if ( ! state.done && state.next >= state.queue.length && ! state.ships.length ) {
		state.idle += step;
		if ( state.idle >= RULES.dawn ) {
			state.done = true;
			state.events.push( { type: 'dawn' } );
		}
	}
}

/**
 * Plays one ship alone, with light on it from a given moment for as long as
 * fog allows, and says how it ends. This is the test every ship must pass
 * before it is sent.
 *
 * @param {Object} night
 * @param {Object} spec         The ship as queued, or a ship already under way.
 * @param {number} from         When the light comes on. Infinity for never.
 * @param {?number} start       The time the ship is at, for one already under way.
 * @param {Object} light
 * @param {number} light.until  When the light goes off again, for a short pass of light.
 * @param {number} light.blink  How long after the ship's mark starts to blink it comes back for good.
 * @param {number} light.again  Or the moment it comes back for good.
 * @return {{fate: string, time: number, dangerAt: ?number}} Fate is "home", "rock" or "coast".
 */
export function fateOf( night, spec, from, start = null, { until = Infinity, blink, again = Infinity } = {} ) {
	const state = createState( night, { ships: start === null ? [ spec ] : [] } );
	state.solo = { from, until, blink, again };
	if ( start === null ) {
		// Nothing happens before the ship sets out.
		state.tick = Math.max( 0, Math.ceil( spec.at / RULES.step ) - 1 );
	} else {
		state.tick = Math.round( start / RULES.step );
		state.ships.push( { ...spec, plotted: null } );
	}
	state.time = state.tick * RULES.step;
	let dangerAt = null;
	const limit = state.tick + 3600;
	while ( state.tick < limit ) {
		advance( night, state );
		for ( const event of state.events ) {
			if ( event.type === 'danger' && dangerAt === null ) {
				dangerAt = state.time;
			}
			if ( event.type === 'home' ) {
				return { fate: 'home', time: state.time, dangerAt };
			}
			if ( event.type === 'wreck' ) {
				return { fate: event.cause, time: state.time, dangerAt };
			}
		}
		state.events.length = 0;
	}
	return { fate: 'lost', time: state.time, dangerAt };
}

export { angleTo };
