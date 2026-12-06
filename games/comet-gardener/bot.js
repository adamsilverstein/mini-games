/**
 * Players made of numbers. Each has a way of choosing a shot and a thumb
 * that is a little off, in aim and in power. They throw through the same
 * launch() the sling does. They drive the checks and ?autoplay=1.
 */

import { POWERS, DRAG, SEED, angleOf, wrap } from './rules.js';
import { plannerFor, maskOf, inAlley, shotAngle, shotPower, GRID } from './solver.js';
import { launch, settleShot, flyAhead, tricksOf, bentOf, FLYING, HIT } from './sim.js';

/*
 * plan    how it picks a shot:
 *           route     the solver's steadiest way through the whole level: someone who knows it by heart
 *           eye       what a person does: swing the dotted preview about until it lands on a
 *                     bare rock or points straight at one, and let go. What the path does
 *                     after the dots run out is a surprise, and a miss is not tried twice.
 *           straight  a straight line at the nearest bare rock, never mind what is in the way
 * aim     how far off its angle is, as a spread in half degrees
 * power   how far off its power is, as a spread in power steps
 * loose   for `eye`: how far wide of the rock's middle the dots may point and still look
 *         good enough, in rock radiuses
 * heeds   for `eye`: how often it heeds the cross the game draws on a rock that would
 *         leave the gardener in an alley. One who heeds it aims at such a rock only
 *         when no other looks reachable. The average player always does; the sloppy
 *         one looks half the time, and the rest of the time goes for the nearest.
 * showy   for `eye`: given two landings the dots show whole, it takes the one with a trick in it
 * think   seconds it spends lining a shot up
 */
export const PROFILES = {
	sharp: { plan: 'route', aim: 1.4, power: 0.8, think: 2.2 },
	average: { plan: 'eye', aim: 3, power: 2, loose: 0.6, heeds: 1, showy: true, think: 3.2 },
	sloppy: { plan: 'eye', aim: 7, power: 4, loose: 1.4, heeds: 0.5, think: 3.6 },
	// Perfect hands and no thought: what aiming straight at the nearest rock is worth.
	naive: { plan: 'straight', aim: 0, power: 0, think: 2 },
};

/** The straight shot at a body: the angle to its middle, and power enough to get there. */
export function straightAt( run, body ) {
	const from = run.bodies[ run.home ];
	const dx = body.x - from.x;
	const dy = body.y - from.y;
	// A seed sheds DRAG of its speed each second, so it needs this much to arrive still moving well.
	const speed = Math.hypot( dx, dy ) * DRAG + 45;
	const power = Math.round( ( ( speed - SEED.slow ) / ( SEED.fast - SEED.slow ) ) * POWERS );
	return { angle: angleOf( dx, dy ), power: Math.max( 0, Math.min( POWERS, power ) ) };
}

const glances = new WeakMap();

/**
 * What the preview shows for every shot on the solver's grid, from one
 * standpoint: where the dots end, which way they are heading, and what they
 * landed on if the flight ends inside them.
 */
function glanceFor( run ) {
	if ( ! glances.has( run.level ) ) {
		glances.set( run.level, new Map() );
	}
	const cache = glances.get( run.level );
	const key = `${ run.home * 8 + run.station }/${ maskOf( run ) }`;
	if ( ! cache.has( key ) ) {
		const seen = [];
		for ( let shot = 0; shot < GRID.angles * GRID.powers; shot++ ) {
			const { code, seed } = flyAhead( run, shotAngle( shot ), shotPower( shot ), run.preview );
			// How good the landing looks, if the dots show one: a trick, a bend, or plain.
			const pretty = code !== HIT ? 0 : tricksOf( seed ).length ? 2 : bentOf( seed ) ? 1 : 0;
			seen.push( { shot, code, hit: code === HIT ? seed.hit : -1, pretty, x: seed.x, y: seed.y, vx: seed.vx, vy: seed.vy } );
		}
		cache.set( key, seen );
	}
	return cache.get( key );
}

/** Is there something solid on the straight line from where the dots end to the rock? Anyone can see that. */
function blocked( run, glance, target, ahead, speed ) {
	for ( const body of run.bodies ) {
		if ( body === target || ! body.solid ) {
			continue;
		}
		const dx = body.x - glance.x;
		const dy = body.y - glance.y;
		const along = ( dx * glance.vx + dy * glance.vy ) / speed;
		// A pebble is given a wider berth than a rock.
		const berth = body.kind === 'pebble' ? body.ring * 0.6 : body.r + 3;
		if ( along > 0 && along < ahead && Math.abs( dx * glance.vy - dy * glance.vx ) / speed < berth ) {
			return true;
		}
	}
	return false;
}

/**
 * The bare rock a preview is headed for, as anyone would read it: the one it
 * lands on, or the nearest one the last dots point at with nothing in the way.
 *
 * @param {Object} run
 * @param {Object} glance Where the dots end: { code, hit, x, y, vx, vy }.
 * @param {number} loose  How far wide of the middle still counts, in rock radiuses.
 * @return {number} A body index, or -1.
 */
export function headedFor( run, glance, loose = 0.8 ) {
	if ( glance.code === HIT ) {
		const body = run.bodies[ glance.hit ];
		return body.blooms && ! body.bloomed ? glance.hit : -1;
	}
	if ( glance.code !== FLYING ) {
		return -1;
	}
	const speed = Math.hypot( glance.vx, glance.vy ) || 1;
	let pick = -1;
	let least = Infinity;
	for ( const target of run.bodies ) {
		if ( ! target.blooms || target.bloomed ) {
			continue;
		}
		const dx = target.x - glance.x;
		const dy = target.y - glance.y;
		const ahead = ( dx * glance.vx + dy * glance.vy ) / speed;
		if ( ahead <= 0 || ahead >= least || ( speed - SEED.stall ) / DRAG < ahead - target.ring ) {
			continue;
		}
		if ( Math.abs( dx * glance.vy - dy * glance.vx ) / speed / target.r <= loose && ! blocked( run, glance, target, ahead, speed ) ) {
			least = ahead;
			pick = target.index;
		}
	}
	return pick;
}

/** Picks a shot by eye, from the preview alone. `tried` holds shots that have already missed from here. */
function byEye( run, loose, tried, showy, heed ) {
	const from = run.bodies[ run.home ];
	const seen = glanceFor( run );
	// The rocks the game marks with a cross, if this throw is one the player looks before: landing there leaves no slack to finish.
	const mask = maskOf( run );
	const crossed = new Set();
	for ( const body of run.bodies ) {
		if ( heed && body.blooms && ! body.bloomed && inAlley( run, body.index, mask | ( 1 << body.index ), run.station + 1 ) ) {
			crossed.add( body.index );
		}
	}
	if ( showy ) {
		// First choice: a landing the dots show whole, with a loop or a swing in it. Who could resist?
		let pick = null;
		for ( const glance of seen ) {
			const body = glance.hit >= 0 ? run.bodies[ glance.hit ] : null;
			if ( ! body || ! body.blooms || body.bloomed || crossed.has( body.index ) || glance.pretty <= ( pick ? pick.pretty : 0 ) || tried.has( `${ run.home }/${ glance.shot }` ) ) {
				continue;
			}
			// But only one with room for a thumb: a hair either way, in aim or power, must still land there.
			const angle = Math.floor( glance.shot / GRID.powers );
			const power = glance.shot % GRID.powers;
			let roomy = true;
			for ( let da = -1; da <= 1 && roomy; da++ ) {
				for ( let dp = -1; dp <= 1 && roomy; dp++ ) {
					const near = seen[ ( ( angle + da + GRID.angles ) % GRID.angles ) * GRID.powers + Math.max( 0, Math.min( GRID.powers - 1, power + dp ) ) ];
					roomy = near.hit === glance.hit;
				}
			}
			if ( roomy ) {
				pick = glance;
			}
		}
		if ( pick ) {
			return pick.shot;
		}
	}
	// Nearest first; but every rock without a cross comes before any rock with one.
	const bare = run.bodies
		.filter( ( body ) => body.blooms && ! body.bloomed )
		.sort( ( one, other ) => ( crossed.has( one.index ) ? 1 : 0 ) - ( crossed.has( other.index ) ? 1 : 0 ) || Math.hypot( one.x - from.x, one.y - from.y ) - Math.hypot( other.x - from.x, other.y - from.y ) );
	for ( const target of bare ) {
		let pick = null;
		let least = Infinity;
		for ( const glance of seen ) {
			if ( tried.has( `${ run.home }/${ glance.shot }` ) ) {
				continue;
			}
			let off;
			if ( glance.code === HIT ) {
				// The dots end on a rock: that is as sure as it gets, if it is this rock.
				if ( glance.hit !== target.index ) {
					continue;
				}
				off = -1;
			} else if ( glance.code !== FLYING ) {
				continue;
			} else {
				// The dots stop in the open. Carry on straight, as the eye does: how wide of the rock?
				const speed = Math.hypot( glance.vx, glance.vy ) || 1;
				const dx = target.x - glance.x;
				const dy = target.y - glance.y;
				const ahead = ( dx * glance.vx + dy * glance.vy ) / speed;
				// It must be heading there, with pace enough left to arrive.
				if ( ahead <= 0 || ( speed - SEED.stall ) / DRAG < ahead - target.ring ) {
					continue;
				}
				off = Math.abs( dx * glance.vy - dy * glance.vx ) / speed / target.r;
				if ( off > loose || blocked( run, glance, target, ahead, speed ) ) {
					continue;
				}
				// Of shots that look as good, the gentler one: nobody throws harder than they need.
				off += shotPower( glance.shot ) * 0.004;
			}
			if ( off < least ) {
				least = off;
				pick = glance;
			}
		}
		if ( pick ) {
			return pick.shot;
		}
	}
	return -1;
}

function intend( run, profile, tried, heed ) {
	const from = run.bodies[ run.home ];
	if ( profile.plan === 'eye' ) {
		const shot = byEye( run, profile.loose, tried, profile.showy, heed );
		if ( shot >= 0 ) {
			// If this misses, the same throw is not made again, nor one a hair different.
			for ( let da = -1; da <= 1; da++ ) {
				for ( let dp = -1; dp <= 1; dp++ ) {
					const near = shot + da * GRID.powers + dp;
					if ( Math.floor( ( shot + dp ) / GRID.powers ) === Math.floor( shot / GRID.powers ) ) {
						tried.add( `${ run.home }/${ ( near + GRID.angles * GRID.powers ) % ( GRID.angles * GRID.powers ) }` );
					}
				}
			}
			return { angle: shotAngle( shot ), power: shotPower( shot ) };
		}
	}
	if ( profile.plan !== 'straight' ) {
		const planner = plannerFor( run );
		const mask = maskOf( run );
		const here = planner.optionsAt( run.home, run.station, mask );
		let pick = -1;
		if ( profile.plan === 'route' ) {
			pick = planner.finish( run.home, run.station, mask ).next;
		}
		if ( pick < 0 ) {
			// Nothing looks right, or the route is lost: the steadiest rock from here.
			let most = 0;
			for ( const [ target, entry ] of here ) {
				const worth = entry.slack * 10000 + entry.steady + ( planner.hopeful( target, mask | ( 1 << target ), run.station + 1 ) ? 100000 : 0 );
				if ( entry.shot >= 0 && worth > most ) {
					most = worth;
					pick = target;
				}
			}
		}
		if ( pick >= 0 ) {
			const { shot } = here.get( pick );
			return { angle: shotAngle( shot ), power: shotPower( shot ) };
		}
	}
	let nearest = null;
	let least = Infinity;
	for ( const body of run.bodies ) {
		const away = Math.hypot( body.x - from.x, body.y - from.y );
		if ( body.blooms && ! body.bloomed && away < least ) {
			least = away;
			nearest = body;
		}
	}
	return nearest ? straightAt( run, nearest ) : { angle: 0, power: 0 };
}

/**
 * @param {Object}   profile One of PROFILES.
 * @param {Function} random  A seeded stream, for the thumb's error.
 * @return {Function} Call with a run that is waiting for a shot; returns { angle, power }.
 */
export function createBot( profile, random ) {
	// A bell curve from two flat draws.
	const spread = () => Math.sqrt( -2 * Math.log( 1 - random() ) ) * Math.cos( 2 * Math.PI * random() );
	// What has missed already on this level: a person does not throw the same miss twice.
	let tried = new Set();
	let level = null;
	return ( run ) => {
		if ( run.level !== level ) {
			level = run.level;
			tried = new Set();
		}
		// One who always looks, or never, draws nothing: its thumb's luck is the same either way.
		const heeds = profile.heeds ?? 0;
		const heed = heeds >= 1 || ( heeds > 0 && random() < heeds );
		const want = intend( run, profile, tried, heed );
		return {
			angle: wrap( Math.round( want.angle + spread() * profile.aim ) ),
			power: Math.max( 0, Math.min( POWERS, Math.round( want.power + spread() * profile.power ) ) ),
		};
	};
}

/**
 * Plays a level to its end, won or out of seeds.
 *
 * @return {{shots: number, seconds: number}} Seeds thrown, and how long a person with this thumb would have taken.
 */
export function playLevel( run, bot, profile ) {
	let shots = 0;
	const before = run.stats.steps;
	while ( run.mode === 'aim' && shots < 60 ) {
		const shot = bot( run );
		launch( run, shot.angle, shot.power );
		settleShot( run );
		shots++;
	}
	return { shots, seconds: shots * profile.think + ( run.stats.steps - before ) / 60 };
}
