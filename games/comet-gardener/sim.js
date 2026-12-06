/**
 * The simulation: seeds, pull, landings and blooms.
 *
 * Everything moves in whole steps of STEP and is worked out from sums,
 * products and square roots only, so the same level and the same shots give
 * the same flight on every device. One function, flyStep(), moves a seed. The
 * real flight, the dotted preview and the solver all call it, so what the
 * preview shows is what the seed does. No DOM here: the same code runs in the
 * browser and in Node.
 *
 * y grows down the screen.
 */

import { STEP, FIELD, SEED, G, DRAG, KINDS, ICE, MOON, TRICK, SETTLE, cosOf, sinOf, speedOf, starsFor } from './rules.js';

// What flyStep() reports.
export const FLYING = 0;
export const HIT = 1;
export const OUT = 2;
export const TIRED = 3;

/** Makes the body a level describes ready to fly past. */
function makeBody( spec, index ) {
	const kind = KINDS[ spec.kind ];
	const ring = spec.ring ?? kind.ring( spec.r );
	const reach = spec.r + SEED.radius;
	return {
		index,
		kind: spec.kind,
		x: spec.x ?? 0,
		y: spec.y ?? 0,
		r: spec.r,
		ring,
		ring2: ring * ring,
		invRing2: 1 / ( ring * ring ),
		gm: G * kind.mass( spec.r ),
		// The pull stops growing this close in, so a cloud's middle is calm.
		core2: ( spec.r * 0.6 ) * ( spec.r * 0.6 ),
		hit2: reach * reach,
		thin: kind.thin,
		settle: kind.settle,
		// One over the depth of its air, ring to surface.
		invAir: 1 / Math.max( 1, ring - spec.r ),
		solid: kind.solid,
		blooms: kind.blooms,
		bounces: spec.kind === 'ice',
		// With no air of its own it cannot bring a seed down, so it lets go of one that keeps circling.
		flings: ! kind.thin && ! kind.settle,
		bloomed: false,
		// Which flower grows here: a shape as well as a colour.
		flower: 0,
		// For a moonlet: { parent, radius, start, dir }.
		orbit: spec.orbit ? { ...spec.orbit } : null,
	};
}

/** Puts each moonlet where it is `moved` steps after leaving `station`. */
export function placeMoons( run, station, moved ) {
	for ( const moon of run.moons ) {
		const { parent, radius, start, dir } = moon.orbit;
		const along = moved < MOON.steps ? moved : MOON.steps;
		const angle = start + dir * ( ( station * MOON.steps + along ) * ( 720 / ( MOON.stations * MOON.steps ) ) );
		moon.x = run.bodies[ parent ].x + radius * cosOf( angle );
		moon.y = run.bodies[ parent ].y + radius * sinOf( angle );
	}
}

/** A seed, with room to remember each body it passes. */
export function makeSeed( count ) {
	return {
		x: 0,
		y: 0,
		vx: 0,
		vy: 0,
		// Steps flown, and the way it was thrown.
		n: 0,
		dirX: 1,
		dirY: 0,
		home: 0,
		// False until it has left the ring of the rock it was thrown from.
		free: false,
		bounced: false,
		bouncedOn: -1,
		hit: -1,
		swings: 0,
		orbited: false,
		// Every ring it has been inside, a bit each, and every body that has let go of it.
		rings: 0,
		flung: 0,
		// Per body: is it inside the ring, how it came in, and how far round it has gone.
		inside: new Uint8Array( count ),
		inX: new Float64Array( count ),
		inY: new Float64Array( count ),
		quad: new Int8Array( count ),
		turns: new Int8Array( count ),
	};
}

/** Sets a seed on the rim of its rock, thrown at this angle and power. */
export function throwSeed( seed, body, angle, power ) {
	const reach = body.r + SEED.radius + 1;
	const speed = speedOf( power );
	seed.x = body.x + cosOf( angle ) * reach;
	seed.y = body.y + sinOf( angle ) * reach;
	seed.dirX = cosOf( angle );
	seed.dirY = sinOf( angle );
	seed.vx = seed.dirX * speed;
	seed.vy = seed.dirY * speed;
	seed.n = 0;
	seed.home = body.index;
	seed.free = false;
	seed.bounced = false;
	seed.bouncedOn = -1;
	seed.hit = -1;
	seed.swings = 0;
	seed.orbited = false;
	seed.rings = 0;
	seed.flung = 0;
	seed.inside.fill( 0 );
	seed.turns.fill( 0 );
}

/** Has this body turned the seed far enough to call it a swing? */
function swung( seed, index ) {
	const dot = seed.inX[ index ] * seed.vx + seed.inY[ index ] * seed.vy;
	const sizes = ( seed.inX[ index ] * seed.inX[ index ] + seed.inY[ index ] * seed.inY[ index ] ) * ( seed.vx * seed.vx + seed.vy * seed.vy );
	return sizes > 0 && dot < TRICK.swing * Math.sqrt( sizes );
}

/**
 * Moves a seed by one step.
 *
 * @param {Object} run     The level: its bodies, and where its moonlets are.
 * @param {Object} seed    From makeSeed() and throwSeed().
 * @param {number} station Where the moonlets set out from.
 * @return {number} FLYING, or how the flight ended: HIT (seed.hit says what), OUT or TIRED.
 */
export function flyStep( run, seed, station ) {
	const { bodies } = run;
	if ( run.moons.length ) {
		placeMoons( run, station, seed.n );
	}
	let ax = 0;
	let ay = 0;
	// The thickest air the seed is in, or -1 out in the open.
	let drag = -1;
	let pulled = false;
	for ( let index = 0; index < bodies.length; index++ ) {
		const body = bodies[ index ];
		const dx = body.x - seed.x;
		const dy = body.y - seed.y;
		const d2 = dx * dx + dy * dy;
		if ( index === seed.home && ! seed.free ) {
			// Its own rock lets a seed go: no pull, no landing, until it is out of the ring.
			if ( d2 > body.ring2 ) {
				seed.free = true;
			}
			continue;
		}
		if ( d2 >= body.ring2 || ( seed.flung & ( 1 << index ) ) ) {
			if ( seed.inside[ index ] ) {
				seed.inside[ index ] = 0;
				if ( swung( seed, index ) ) {
					seed.swings++;
				}
			}
			continue;
		}
		if ( body.solid && d2 < body.hit2 ) {
			if ( body.bounces && ! seed.bounced ) {
				// Ice: off it goes, once.
				const d = Math.sqrt( d2 ) || 1;
				const nx = -dx / d;
				const ny = -dy / d;
				const along = seed.vx * nx + seed.vy * ny;
				if ( along < 0 ) {
					const tx = seed.vx - along * nx;
					const ty = seed.vy - along * ny;
					seed.vx = tx * ICE.slide - along * ICE.bounce * nx;
					seed.vy = ty * ICE.slide - along * ICE.bounce * ny;
				}
				const reach = body.r + SEED.radius;
				seed.x = body.x + nx * reach;
				seed.y = body.y + ny * reach;
				seed.bounced = true;
				seed.bouncedOn = index;
				seed.n++;
				// A bounce is a step like any other: the seed still tires at the end of its life.
				return seed.n >= SEED.life ? TIRED : FLYING;
			}
			seed.hit = index;
			return HIT;
		}
		// Which quarter of the body's sky the seed is in, counted round.
		const quad = dx > 0 ? ( dy > 0 ? 0 : 3 ) : dy > 0 ? 1 : 2;
		if ( ! seed.inside[ index ] ) {
			seed.inside[ index ] = 1;
			seed.rings |= 1 << index;
			seed.inX[ index ] = seed.vx;
			seed.inY[ index ] = seed.vy;
			seed.quad[ index ] = quad;
			seed.turns[ index ] = 0;
		} else if ( quad !== seed.quad[ index ] ) {
			const change = ( quad - seed.quad[ index ] + 4 ) % 4;
			seed.turns[ index ] += change === 1 ? 1 : change === 3 ? -1 : 0;
			seed.quad[ index ] = quad;
			if ( seed.turns[ index ] >= TRICK.orbit || seed.turns[ index ] <= -TRICK.orbit ) {
				seed.orbited = true;
			}
			if ( body.flings && ( seed.turns[ index ] >= TRICK.fling || seed.turns[ index ] <= -TRICK.fling ) ) {
				// Round and round a cloud: it lets go, and from here the seed is out of its pull.
				seed.flung |= 1 << index;
				seed.inside[ index ] = 0;
				continue;
			}
		}
		const near = d2 > body.core2 ? d2 : body.core2;
		const d = Math.sqrt( d2 ) || 1;
		const pull = ( body.gm * ( 1 / near - body.invRing2 ) ) / d;
		ax += dx * pull;
		ay += dy * pull;
		pulled = true;
		const depth = ( body.ring - d ) * body.invAir;
		if ( body.settle && ! body.bloomed ) {
			// Its air leans on a seed that is falling or climbing, and lets one going round slip
			// by. Only a bare rock does this: a garden's air is still, and a seed swings round it.
			const fall = ( ( seed.vx * dx + seed.vy * dy ) / ( d * d ) ) * body.settle * depth;
			ax -= dx * fall;
			ay -= dy * fall;
		}
		// A body with no air of its own still shelters a seed from the drag of the open.
		if ( body.thin > drag ) {
			drag = body.thin;
		}
	}
	seed.vx += ax * STEP;
	seed.vy += ay * STEP;
	const keep = 1 - ( drag < 0 ? DRAG : drag ) * STEP;
	seed.vx *= keep;
	seed.vy *= keep;
	seed.x += seed.vx * STEP;
	seed.y += seed.vy * STEP;
	seed.n++;
	if ( seed.x < -FIELD.out || seed.x > FIELD.width + FIELD.out || seed.y < -FIELD.out || seed.y > FIELD.height + FIELD.out ) {
		return OUT;
	}
	if ( ! pulled && seed.vx * seed.vx + seed.vy * seed.vy < SEED.stall * SEED.stall ) {
		return TIRED;
	}
	return seed.n >= SEED.life ? TIRED : FLYING;
}

/** Did the seed come in heading more than a quarter turn from the way it was thrown, or lap something? */
export function bentOf( seed ) {
	return seed.orbited || seed.vx * seed.dirX + seed.vy * seed.dirY < 0;
}

/** The tricks a landed seed did on its way, best first. */
export function tricksOf( seed ) {
	let swings = seed.swings;
	// A body it was still rounding when it landed on another counts too.
	for ( let index = 0; index < seed.inside.length; index++ ) {
		if ( seed.inside[ index ] && index !== seed.hit && swung( seed, index ) ) {
			swings++;
		}
	}
	const tricks = [];
	if ( seed.orbited ) {
		tricks.push( 'orbit' );
	}
	if ( seed.bounced && seed.bouncedOn !== seed.hit ) {
		tricks.push( 'ricochet' );
	}
	if ( swings >= 2 ) {
		tricks.push( 'double' );
	} else if ( swings === 1 ) {
		tricks.push( 'swing' );
	}
	return tricks;
}

/**
 * Starts a level.
 *
 * @param {Object} level From levels.js: { bodies, home, spares, preview }.
 * @return {Object} The run.
 */
export function createRun( level ) {
	const bodies = level.bodies.map( makeBody );
	let flower = 0;
	for ( const body of bodies ) {
		if ( body.blooms ) {
			body.flower = flower++;
		}
	}
	const run = {
		level,
		bodies,
		moons: bodies.filter( ( body ) => body.orbit ),
		home: level.home,
		spares: level.spares,
		// Seeds given after running out, one at a time: see takeMercy().
		extra: 0,
		// Steps of flight the dotted preview shows.
		preview: Math.round( level.preview / STEP ),
		seeds: 0,
		total: 0,
		bare: 0,
		shots: 0,
		// How many stations the moonlets have gone, and how far toward the next.
		station: 0,
		moved: 0,
		// aim, flight, settle, won or failed.
		mode: 'aim',
		flight: makeSeed( bodies.length ),
		settle: 0,
		// What the last seed did: bloom, wilt, swallowed, out or tired.
		last: '',
		events: [],
		stats: { blooms: 0, misses: 0, tricks: 0, refunds: 0, steps: 0 },
	};
	bodies[ run.home ].bloomed = true;
	run.bare = bodies.filter( ( body ) => body.blooms && ! body.bloomed ).length;
	run.total = run.bare + run.spares;
	run.seeds = run.total;
	placeMoons( run, 0, 0 );
	return run;
}

/** Stars for a level as it stands: three with no seed lost, one at most once a seed was given for running out. */
export function starsOf( run ) {
	return starsFor( run.seeds, run.spares, run.stats.misses, run.extra );
}

/**
 * Out of seeds is gentle: the level gives one seed more and goes on from
 * where the gardener stands. A level finished that way earns one star.
 *
 * @return {boolean} False if the level had not run out.
 */
export function takeMercy( run ) {
	if ( run.mode !== 'failed' ) {
		return false;
	}
	run.extra++;
	run.total++;
	run.seeds = 1;
	run.mode = 'aim';
	run.events.push( { type: 'ready' } );
	return true;
}

/** Throws a seed. Returns false if this is not the moment for one. */
export function launch( run, angle, power ) {
	if ( run.mode !== 'aim' || run.seeds <= 0 ) {
		return false;
	}
	run.seeds--;
	run.shots++;
	run.moved = 0;
	throwSeed( run.flight, run.bodies[ run.home ], angle, power );
	run.mode = 'flight';
	run.events.push( { type: 'launch', angle, power, x: run.flight.x, y: run.flight.y } );
	return true;
}

/** The seed has stopped: bloom, or say gently why not. */
function land( run, code ) {
	const seed = run.flight;
	const body = code === HIT ? run.bodies[ seed.hit ] : null;
	run.mode = 'settle';
	if ( body && body.blooms && ! body.bloomed ) {
		body.bloomed = true;
		run.bare--;
		const from = run.home;
		run.home = body.index;
		run.last = 'bloom';
		run.stats.blooms++;
		const tricks = tricksOf( seed );
		// A trick shot gives its seed back.
		const refund = tricks.length > 0 && run.seeds < run.total;
		if ( tricks.length ) {
			run.stats.tricks++;
		}
		if ( refund ) {
			run.seeds++;
			run.stats.refunds++;
		}
		run.settle = SETTLE.bloom;
		run.events.push( { type: 'bloom', body: body.index, from, x: seed.x, y: seed.y, tricks, refund, order: run.stats.blooms, last: run.bare === 0 } );
		return;
	}
	run.last = code === OUT ? 'out' : code === TIRED ? 'tired' : body.kind === 'pebble' ? 'swallowed' : 'wilt';
	run.stats.misses++;
	run.settle = SETTLE.miss;
	run.events.push( { type: 'lost', why: run.last, body: body ? body.index : -1, x: seed.x, y: seed.y } );
}

/** Moves the level on by one step. */
export function advance( run ) {
	if ( run.mode === 'flight' ) {
		run.stats.steps++;
		const before = run.flight.bounced;
		const code = flyStep( run, run.flight, run.station );
		run.moved = Math.min( MOON.steps, run.flight.n );
		if ( run.flight.bounced && ! before ) {
			run.events.push( { type: 'bounce', body: run.flight.bouncedOn, x: run.flight.x, y: run.flight.y } );
		}
		if ( code !== FLYING ) {
			land( run, code );
		}
		return;
	}
	if ( run.mode !== 'settle' ) {
		return;
	}
	run.stats.steps++;
	run.settle--;
	if ( run.moons.length && run.moved < MOON.steps ) {
		// A short flight: the moonlets hurry on to their next station.
		run.moved = Math.min( MOON.steps, run.moved + 4 );
		placeMoons( run, run.station, run.moved );
	}
	if ( run.settle > 0 || ( run.moons.length && run.moved < MOON.steps ) ) {
		return;
	}
	if ( run.moons.length ) {
		run.station = ( run.station + 1 ) % MOON.stations;
	}
	run.moved = 0;
	placeMoons( run, run.station, 0 );
	if ( run.bare === 0 ) {
		run.mode = 'won';
		run.events.push( { type: 'won', seeds: run.seeds, stars: starsOf( run ) } );
	} else if ( run.seeds <= 0 ) {
		run.mode = 'failed';
		run.events.push( { type: 'failed' } );
	} else {
		run.mode = 'aim';
		run.events.push( { type: 'ready' } );
	}
}

const scratch = new Map();
/** A spare seed for looking ahead, so the real one is left alone. */
function spareSeed( count ) {
	if ( ! scratch.has( count ) ) {
		scratch.set( count, makeSeed( count ) );
	}
	return scratch.get( count );
}

/**
 * Flies a shot from where the gardener stands without throwing it, calling
 * `each` after every step. The level is left exactly as it was.
 *
 * @param {Object}   run
 * @param {number}   angle
 * @param {number}   power
 * @param {number}   steps Most steps to fly.
 * @param {Function} each  Optional; receives the seed after each step.
 * @return {{code: number, seed: Object}} How it ended (FLYING if the steps ran out) and the seed.
 */
export function flyAhead( run, angle, power, steps = SEED.life, each = null ) {
	const seed = spareSeed( run.bodies.length );
	throwSeed( seed, run.bodies[ run.home ], angle, power );
	let code = FLYING;
	while ( code === FLYING && seed.n < steps ) {
		code = flyStep( run, seed, run.station );
		if ( each ) {
			each( seed, code );
		}
	}
	if ( run.moons.length ) {
		placeMoons( run, run.station, run.moved );
	}
	return { code, seed };
}

/**
 * The dotted preview: where the seed will be after each of the first steps
 * of its flight, as [ x, y, x, y, ... ]. It stops where the flight would.
 */
export function previewPath( run, angle, power, steps = run.preview ) {
	const points = [];
	flyAhead( run, angle, power, steps, ( seed, code ) => {
		if ( code === FLYING ) {
			points.push( seed.x, seed.y );
		}
	} );
	return points;
}

/**
 * The preview with where it leaves off: the dots, how the flight ends if it
 * ends inside them (FLYING if not), what it lands on, and the seed's place
 * and heading at the last dot.
 */
export function previewLook( run, angle, power, steps = run.preview ) {
	const path = [];
	const { code, seed } = flyAhead( run, angle, power, steps, ( flying, how ) => {
		if ( how === FLYING ) {
			path.push( flying.x, flying.y );
		}
	} );
	return { path, code, hit: code === HIT ? seed.hit : -1, x: seed.x, y: seed.y, vx: seed.vx, vy: seed.vy };
}

/** Runs a thrown seed to rest: until the level wants the next shot, or is over. */
export function settleShot( run ) {
	for ( let steps = 0; steps < 4000 && ( run.mode === 'flight' || run.mode === 'settle' ); steps++ ) {
		advance( run );
	}
	return run;
}

/** Bodies still to bloom. */
export function bareBodies( run ) {
	return run.bodies.filter( ( body ) => body.blooms && ! body.bloomed );
}
