/**
 * The night itself: the lamp, the ships and what happens to them. No page,
 * no drawing, no randomness: the same night and the same lamp movements
 * always play out the same way, on a fixed step.
 *
 * The one rule of steering: a ship in the light whose course is blocked
 * turns to the nearest clear course, and a ship in the dark holds its
 * course. Light never moves a ship that is already safe.
 */

import { RULES, KINDS } from './rules.js';
import { cast, onWater, fogAt, reach, angleTo, lightReaches } from './world.js';

const clamp = ( value, low, high ) => Math.max( low, Math.min( high, value ) );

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
	return {
		id: spec.id,
		kind: spec.kind,
		x: spec.x,
		y: spec.y,
		heading: spec.heading,
		speed: speedOf( night, spec.kind ),
		lit: false,
		// Seconds until the ship's course, held, ends on something.
		impact: Infinity,
		threat: null,
		rock: null,
		// The course the figures above were worked out for.
		plotted: null,
		inDanger: false,
		urgent: false,
		// Whether this spell of danger came close to the last moment.
		tight: false,
		// The way it is turning: -1, 0 or 1.
		side: 0,
	};
}

/**
 * The nearest heading to the ship's own with nothing in the way: all the
 * way to the harbor if there is such a course, and failing that as far as
 * the ship can see. Once a ship has begun to turn one way it keeps to that
 * side while it can, so it never dithers in front of a rock.
 */
function clearCourse( night, ship, look ) {
	const { world, rocks } = night;
	const pad = KINDS[ ship.kind ].clear;
	// On a tie, turn toward the middle of the bay.
	const first = ship.side || ( ship.x < world.width / 2 ? 1 : -1 );
	let near = null;
	let best = ship.heading;
	let furthest = -1;
	// A side already chosen is searched to its end before the other, and
	// any way through on it will do.
	const passes = ship.side ? 2 : 1;
	for ( let pass = 0; pass < passes; pass++ ) {
		for ( let step = 1; step * RULES.search <= RULES.fan * 2; step++ ) {
			for ( let turn = 0; turn < 2; turn++ ) {
				const side = turn ? -first : first;
				if ( ship.side && side !== ( pass ? -first : first ) ) {
					continue;
				}
				const heading = ship.heading + side * step * RULES.search;
				if ( Math.abs( heading ) > RULES.fan ) {
					continue;
				}
				const { distance } = cast( world, rocks, ship.x, ship.y, heading, pad );
				if ( distance === Infinity ) {
					return heading;
				}
				if ( near === null && distance > look ) {
					near = heading;
				}
				if ( distance > furthest ) {
					furthest = distance;
					best = heading;
				}
			}
		}
		if ( near !== null ) {
			return near;
		}
	}
	return best;
}

function plot( night, ship ) {
	const hit = cast( night.world, night.rocks, ship.x, ship.y, ship.heading, RULES.hitPad );
	ship.impact = hit.distance / ship.speed;
	ship.threat = hit.cause;
	ship.rock = hit.rock;
	ship.plotted = ship.heading;
}

function moveShip( night, state, ship, step ) {
	const { world, rocks } = night;
	const kind = KINDS[ ship.kind ];
	ship.lit = state.solo ? state.time >= state.solo.from && lightReaches( world, state.puffs, ship.x, ship.y ) : isLit( night, state, ship );

	// A lit ship starts to turn when its course ends on something it can
	// see, and keeps turning until the new course leaves it room.
	let turned = 0;
	if ( ship.lit ) {
		const look = ship.speed * kind.sense * RULES.lookAhead;
		const blocked = ship.side
			? cast( world, rocks, ship.x, ship.y, ship.heading, kind.clear, look ).distance !== Infinity
			: ship.impact * ship.speed <= look;
		if ( blocked ) {
			const wanted = clearCourse( night, ship, look );
			const turn = clamp( wanted - ship.heading, -kind.turn * step, kind.turn * step );
			ship.heading += turn;
			turned = Math.sign( turn );
		}
	}
	// The side is kept while the turn lasts, and forgotten when it ends or
	// the light goes.
	ship.side = turned;

	ship.x += Math.sin( ship.heading ) * ship.speed * step;
	ship.y += Math.cos( ship.heading ) * ship.speed * step;

	if ( ship.plotted !== ship.heading ) {
		plot( night, ship );
	} else {
		ship.impact -= step;
	}

	const wasInDanger = ship.inDanger;
	ship.inDanger = ship.impact <= kind.sense;
	ship.urgent = ship.impact <= kind.lead + RULES.urgent;
	if ( ship.inDanger && ! wasInDanger ) {
		ship.tight = false;
		state.events.push( { type: 'danger', id: ship.id } );
	}
	if ( ship.inDanger && ship.impact <= kind.lead + RULES.close ) {
		if ( ! ship.tight ) {
			state.events.push( { type: 'urgent', id: ship.id } );
		}
		ship.tight = true;
	}
	if ( wasInDanger && ! ship.inDanger ) {
		state.events.push( { type: ship.tight ? 'close' : 'safe', id: ship.id, x: ship.x, y: ship.y } );
	}

	// Home, or on the rocks.
	if ( ship.y >= world.arriveY ) {
		return 'home';
	}
	for ( let index = 0; index < rocks.length; index++ ) {
		const rock = rocks[ index ];
		if ( Math.hypot( ship.x - rock.x, ship.y - rock.y ) < rock.r + RULES.hitPad ) {
			ship.rock = index;
			return 'rock';
		}
	}
	if ( ! onWater( world, ship.x, ship.y ) ) {
		return 'coast';
	}
	return null;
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
			const wreck = { id: ship.id, kind: ship.kind, x: ship.x, y: ship.y, cause: fate, rock: fate === 'rock' ? ship.rock : null, wasLit: ship.lit, time: state.time, heading: ship.heading };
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
 * @param {Object} spec  The ship as queued, or a ship already under way.
 * @param {number} from  When the light comes on. Infinity for never.
 * @param {number} start The time the ship is at, for one already under way.
 * @return {{fate: string, time: number, dangerAt: ?number}} Fate is "home", "rock" or "coast".
 */
export function fateOf( night, spec, from, start = null ) {
	const state = createState( night, { ships: start === null ? [ spec ] : [] } );
	state.solo = { from };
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

/** The lit shape's far edge along one ray, for drawing. Same rule as isLit(). */
export function beamReach( night, state, angle, limit ) {
	return reach( night.world, state.puffs, angle, limit );
}

export { angleTo };
