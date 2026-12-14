/**
 * Snowball: the rules, with no page in them. A run is one trip down the
 * mountain. The page and the check both roll it the same way: aim() and
 * hold() say where the thumb is, advance() moves everything on by one
 * step, and look() says what a player can see.
 *
 * The ball rolls downhill by itself, at a pace set by its size. Across,
 * it is pulled towards where the thumb is, like a weight on a spring: a
 * small ball is stiff and answers at once, a big one is soft and slow and
 * carries on past. What it rolls over grows it or wears it down; what it
 * runs into knocks a chunk off it.
 *
 * stepBall() is the whole of the physics for one step, with nothing in it
 * but the ball and the slope, so the bots can try a move out before they
 * make it and the check can search a chunk for a way through.
 */

import { STEP, COURSE, BALL, growth, THINGS, AVALANCHE, VILLAGE, SCORE, STEER, ENDINGS, cruise, handling, endingFor, shown, passes, rng, clamp } from './rules.js';
import { createPlan, near, zoneAt, pickupX, groundAt } from './plan.js';

// Set by the check, to see that it notices: see tools/check-fair.mjs and check-input.mjs.
export const SIM = { armour: false, glass: false, greedy: false, starved: false, flat: false, rigid: false, sprint: false, idle: false, wall: false, flimsy: false, unbreakable: false, forgetful: false, endless: false, numb: false, slippery: false, grabby: false, ghostly: false, harsh: false, dull: false, floaty: false, swift: false, mirror: false, leaky: false, padded: false, lost: false, unpaid: false, rawgate: false, shallowland: false, grind: false, overfirst: false };

const W = COURSE.width;

// A held key moves where the ball is steered to this fast, in units a second.
export const KEYS = { speed: 150 };

/** @return {Object} A ball at the top of the run. */
export function createBall( x = W / 2, size = BALL.start, s = 0 ) {
	return { x, s, vx: 0, size, slow: 1, safe: 0, air: 0, fall: 0, fell: -1, blocked: null, roll: 0, speed: 0, ground: 'packed', broke: false, knocked: -1, knockedRow: null, fenced: -1 };
}

/**
 * Moves a ball on by one step.
 *
 * @param {Object}  ball
 * @param {Object}  plan
 * @param {number}  target Where across the thumb is steering it to.
 * @param {number}  time   The run's clock, for the skiers that sway.
 * @param {Map}     taken  What has been rolled up, knocked over, smashed or fallen through, by id: changed as it happens.
 * @param {Array}   events What happened, added to.
 * @param {Object}  probe  If given, its `clear` is lowered to the closest the ball comes to a rock or a tree, for the bots;
 *                         and if it has `seen`, nothing that starts further down the slope than that is there.
 * @return {Object} The ball.
 */
export function stepBall( ball, plan, target, time, taken, events, probe = null ) {
	const radius = ball.size / 2;
	const zone = zoneAt( plan, ball.s );
	// A bot trying a move out sees only what was on the screen when it decided: nothing past `probe.seen`.
	const seen = probe?.seen ?? Infinity;
	const nearby = near( plan, ball.s - radius - 12, ball.s + radius + 12 );
	const list = seen === Infinity ? nearby : nearby.filter( ( part ) => part.s0 <= seen );
	const ground = ball.air > 0 ? 'air' : ball.fall > 0 ? 'gully' : groundAt( plan, ball.x, ball.s, list );
	ball.ground = ground;

	// Across: pulled towards the thumb. In the air it hardly answers; on ice it slides.
	const feel = handling( SIM.rigid ? BALL.start : ball.size, ground === 'ice' || SIM.slippery );
	const quick = ball.air > 0 ? feel.quick * 0.35 : feel.quick;
	if ( ball.blocked ) {
		// Held up by a fence: it slides along it to the open end, whatever the thumb says.
		ball.vx = ball.blocked.dir * THINGS.fence.slide;
	} else {
		const aimAt = SIM.mirror ? W - target : target;
		const pull = SIM.numb ? 0 : quick * quick * ( aimAt - ball.x ) - 2 * feel.damp * quick * ball.vx;
		ball.vx = clamp( ball.vx + pull * STEP, -feel.fastest * ( SIM.sprint ? 4 : 1 ), feel.fastest * ( SIM.sprint ? 4 : 1 ) );
	}
	ball.x += ball.vx * STEP;
	const low = COURSE.bank + radius;
	const high = W - COURSE.bank - radius;
	ball.banked = ( ball.x < low || ball.x > high ) && ! SIM.leaky;
	if ( ball.banked ) {
		// The deep snow of the bank holds it in and slows it a little, and costs nothing.
		ball.x = clamp( ball.x, low, high );
		ball.vx = 0;
		ball.slow = Math.min( ball.slow, 1 - ( 1 - COURSE.drag ) * 0.5 );
	}

	// Down: at its size's pace, less what a knock took, which it gets back.
	ball.slow = Math.min( 1, ball.slow + ( ( 1 - BALL.slow ) / BALL.recover ) * STEP );
	let speed = cruise( SIM.flat ? BALL.start : ball.size, zone ) * ball.slow;
	if ( ball.fall > 0 ) {
		speed *= THINGS.fall.slow;
		ball.fall = Math.max( 0, ball.fall - STEP );
	}
	if ( ball.blocked ) {
		speed = 0;
	}
	ball.speed = speed;
	const front = ball.s + radius;
	ball.s += speed * STEP;
	ball.roll += ( speed * STEP ) / Math.max( 1, radius );
	ball.safe = Math.max( 0, ball.safe - ( SIM.glass ? 1 : STEP ) );
	ball.eased = Math.max( 0, ( ball.eased || 0 ) - STEP );

	if ( ball.air > 0 ) {
		ball.air = Math.max( 0, ball.air - STEP * ( SIM.floaty ? 0.2 : 1 ) );
		if ( ball.air === 0 ) {
			const landed = seen === Infinity ? groundAt( plan, ball.x, ball.s ) : groundAt( plan, ball.x, ball.s, near( plan, ball.s, ball.s ).filter( ( part ) => part.s0 <= seen ) );
			// Into powder of either depth: the burst.
			if ( landed === 'powder' || ( landed === 'deep' && ! SIM.shallowland ) ) {
				const grow = THINGS.ramp.burst + ball.size * THINGS.ramp.share;
				ball.size = Math.min( BALL.most, ball.size + grow );
				events.push( { type: 'landing', x: ball.x, s: ball.s, worth: THINGS.ramp.worth, grow } );
				keepOffBanks( ball );
			} else {
				events.push( { type: 'land', x: ball.x, s: ball.s } );
			}
		}
		return ball;
	}

	// What it rolls over.
	if ( ball.fall <= 0 ) {
		const rate = SIM.starved ? 0 : growth( ground, ball.size ) * ( SIM.greedy && ground === 'powder' ? 4 : 1 );
		ball.size = Math.min( BALL.most, ball.size + rate * speed * STEP );
		if ( ground === 'bare' && ! ball.bare ) {
			events.push( { type: 'bare', x: ball.x, s: ball.s } );
		}
		ball.bare = ground === 'bare';
	}

	const r = ball.size / 2;
	for ( const part of list ) {
		switch ( part.type ) {
			case 'rock':
			case 'tree': {
				// It can knock the ball again only once the ball has gone on past it. A row of boulders or pines counts as
				// one: a ball too big for every opening loses one chunk to the row and is through.
				const mine = part.id === ball.knocked || ( part.row && part.s === ball.knockedRow );
				if ( mine && ball.s - part.s > r + part.r ) {
					ball.knocked = -1;
					ball.knockedRow = null;
				}
				if ( ball.safe > 0 || ball.fall > 0 || SIM.ghostly ) {
					break;
				}
				const dx = ball.x - part.x;
				const ds = ball.s - part.s;
				// A ball fits an opening in a row of boulders as wide as its sign says, by the size the HUD shows.
				const reach = ( part.row && ! SIM.rawgate ? Math.min( r, shown( ball.size ) / 2 ) : r ) + part.r;
				if ( probe && Math.abs( ds ) < reach ) {
					probe.clear = Math.min( probe.clear, Math.abs( dx ) - reach );
				}
				// One rock is one chunk: a ball still touching the one that knocked it is not knocked by it again.
				if ( dx * dx + ds * ds < reach * reach && ( ! ( part.id === ball.knocked || ( part.row && part.s === ball.knockedRow ) ) || SIM.glass ) ) {
					knock( ball, part, events );
				}
				break;
			}
			case 'fence': {
				// A ball that has slid off the end of a fence is done with it.
				if ( taken.has( part.id ) || ball.blocked || ball.fenced === part.id ) {
					break;
				}
				const crossed = front <= part.s && ball.s + r > part.s;
				const over = ball.x + r * 0.7 > part.x0 && ball.x - r * 0.7 < part.x1;
				if ( crossed && over ) {
					if ( passes( false, ball.size, part.least, SIM.rawgate ) && ! SIM.wall ) {
						taken.set( part.id, 'smashed' );
						ball.slow = Math.min( ball.slow, 0.85 );
						events.push( { type: 'smash', x: ball.x, s: part.s, worth: THINGS.fence.worth, least: part.least } );
					} else {
						// Too small: stopped, and slid to whichever end is open and nearer.
						const room = ball.size + 2;
						const left = part.x0 - COURSE.bank >= room;
						const right = W - COURSE.bank - part.x1 >= room;
						const nearer = ball.x - part.x0 < part.x1 - ball.x ? -1 : 1;
						const dir = left && right ? nearer : left ? -1 : 1;
						ball.blocked = { id: part.id, dir };
						ball.s = part.s - r;
						events.push( { type: 'blocked', x: ball.x, s: part.s, least: part.least } );
					}
				}
				break;
			}
			case 'crevasse': {
				// A ball beside the crevasse, on the solid ground left at its end, goes on by.
				if ( ball.fell === part.id || ball.s < part.s || ball.s > part.s + part.depth || ball.x < ( part.cx0 ?? 0 ) || ball.x > ( part.cx1 ?? W ) ) {
					break;
				}
				const fits = passes( true, ball.size, part.most, SIM.rawgate ) || SIM.flimsy;
				const on = ball.x - r >= part.x0 - 2 && ball.x + r <= part.x1 + 2 && ! taken.has( part.id );
				if ( on && fits ) {
					break;
				}
				ball.fell = part.id;
				ball.fall = THINGS.fall.time;
				if ( on ) {
					taken.set( part.id, 'collapsed' );
				}
				events.push( { type: 'fell', x: ball.x, s: ball.s, collapsed: on, most: part.most } );
				break;
			}
			case 'ramp': {
				if ( ball.fall > 0 ) {
					break;
				}
				if ( Math.abs( ball.x - part.x ) <= part.w / 2 && ball.s >= part.s && ball.s <= part.s + part.h ) {
					ball.air = THINGS.ramp.air;
					events.push( { type: 'ramp', x: ball.x, s: ball.s } );
				}
				break;
			}
			case 'pickup': {
				if ( taken.has( part.id ) || ball.fall > 0 ) {
					break;
				}
				const spec = THINGS.pickups[ part.kind ];
				const dx = ball.x - pickupX( part, time );
				const ds = ball.s - part.s;
				const reach = r + spec.radius + ( SIM.grabby ? 40 : 0 );
				if ( dx * dx + ds * ds < reach * reach ) {
					if ( passes( false, ball.size, spec.least, SIM.rawgate ) ) {
						taken.set( part.id, 'got' );
						ball.size = Math.min( BALL.most, ball.size + spec.grow );
						events.push( { type: 'pickup', kind: part.kind, x: ball.x, s: ball.s, worth: spec.worth } );
					} else {
						taken.set( part.id, 'fell' );
						ball.slow = Math.min( ball.slow, THINGS.bump );
						events.push( { type: 'bump', kind: part.kind, x: ball.x, s: ball.s, least: spec.least, id: part.id, at: pickupX( part, time ) } );
					}
				}
				break;
			}
		}
	}

	// The chunk a knock took off, lying ahead: rolled over in time, some of it sticks back on.
	if ( ball.loose ) {
		ball.loose.left -= STEP;
		const reach = r + ball.loose.r;
		if ( ( ball.x - ball.loose.x ) ** 2 + ( ball.s - ball.loose.s ) ** 2 < reach * reach && ! SIM.lost ) {
			ball.size = Math.min( BALL.most, ball.size + ball.loose.give );
			events.push( { type: 'regain', x: ball.loose.x, s: ball.loose.s, give: ball.loose.give } );
			ball.loose = null;
		} else if ( ball.loose.left <= 0 || ball.s - ball.loose.s > reach ) {
			ball.loose = null;
		}
	}

	if ( ball.blocked ) {
		const fence = plan.parts[ ball.blocked.id ];
		const r2 = ball.size / 2;
		if ( ball.x - r2 * 0.7 >= fence.x1 || ball.x + r2 * 0.7 <= fence.x0 || ball.x <= low + 0.01 || ball.x >= high - 0.01 ) {
			ball.fenced = ball.blocked.id;
			ball.blocked = null;
			// While it gets its speed back from the fence, the avalanche holds off too.
			ball.eased = BALL.recover;
			ball.vx *= 0.3;
			ball.slow = THINGS.fence.after;
		}
	}

	// Grown against a bank, it is pushed back off it.
	keepOffBanks( ball );
	if ( ball.size < BALL.least && ! SIM.unbreakable ) {
		ball.broke = true;
	}
	return ball;
}

/** Pushes a ball that has grown against a bank back off it. */
function keepOffBanks( ball ) {
	if ( ! SIM.leaky ) {
		const edge = COURSE.bank + ball.size / 2;
		ball.x = clamp( ball.x, edge, W - edge );
	}
}

/** A rock or a tree: a chunk knocked off, thrown aside, and slowed. */
function knock( ball, part, events ) {
	const was = ball.size;
	if ( ! SIM.armour ) {
		ball.size *= SIM.harsh ? 0.4 : BALL.chip;
	}
	ball.safe = BALL.safe;
	ball.knocked = part.id;
	ball.knockedRow = part.row ? part.s : null;
	const dir = Math.sign( ball.x - part.x ) || ( ball.x < W / 2 ? 1 : -1 );
	ball.vx = dir * BALL.push + ball.vx * 0.3;
	ball.slow = BALL.slow;
	// The chunk it lost is thrown out ahead, to the side away from what it hit.
	const lost = was - ball.size;
	const r = ball.size / 2;
	ball.loose = lost > 0.5 ? {
		x: clamp( ball.x + dir * THINGS.loose.aside, COURSE.bank + 3, W - COURSE.bank - 3 ),
		s: ball.s + r + THINGS.loose.ahead,
		r: clamp( lost / 2, 2, 6 ),
		give: lost * THINGS.loose.give,
		left: THINGS.loose.time,
	} : null;
	events.push( { type: 'hit', kind: part.type, x: ball.x, s: ball.s, was, size: ball.size, at: { x: part.x, s: part.s }, loose: ball.loose && { ...ball.loose } } );
}

/**
 * @param {Object} options
 * @param {number} options.seed
 * @param {Array}  options.only Chunks to lay out instead of a random draw: see createPlan().
 * @param {number} options.size How big the ball starts, for the check.
 * @param {number} options.x    Where across it starts.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, only = null, size = BALL.start, x = W / 2 } = {} ) {
	const plan = createPlan( seed, { only } );
	return {
		seed,
		plan,
		time: 0,
		ball: createBall( x, size ),
		target: x,
		held: 0,
		taken: new Map(),
		fellAt: new Map(),
		// What the ball has rolled up: each sticks where it hit, and turns with the ball.
		stuck: [],
		roll: rng( ( seed * 31 + 17 ) >>> 0 ),
		zone: 0,
		avalanche: null,
		bonus: 0,
		score: 0,
		over: false,
		// 'village', 'broke' or 'buried', and for the village which ending.
		ended: '',
		ending: '',
		finalSize: 0,
		// What has been pointed out ahead, by id, so each thing is told once.
		told: new Set(),
		events: [],
		stats: { hits: 0, trees: 0, rocks: 0, pickups: { skier: 0, snowman: 0, sledge: 0 }, bumps: 0, smashed: 0, blocked: 0, fell: 0, collapsed: 0, landings: 0, ramps: 0, most: size, least: size, zoneTime: [ 0, 0, 0, 0 ], zoneHits: [ 0, 0, 0, 0 ], zoneSize: [ 0, 0, 0, 0 ], ground: { powder: 0, deep: 0, packed: 0, ice: 0, bare: 0 }, closest: Infinity, avalanche: 0, shaves: 0, regained: 0, milestones: [] },
	};
}

/** Steers to a place across the course, as a thumb there does. */
export function aim( run, x ) {
	if ( Number.isFinite( x ) ) {
		run.target = clamp( x, COURSE.bank, W - COURSE.bank );
	}
}

/** Says which way a held key steers: -1, 0 or 1. */
export function hold( run, way ) {
	run.held = Math.sign( way ) || 0;
}

// How far ahead a gate, a ramp or something to roll up is pointed out, in units: well before it reaches the top of the smallest screen.
export const AHEAD = 160;

/** Moves the run on by one step. */
export function advance( run ) {
	if ( run.over ) {
		return;
	}
	const { ball, plan } = run;
	if ( run.held ) {
		// A held key moves where the ball is steered to, starting from where the ball is.
		if ( ! run.keyed ) {
			run.target = ball.x;
		}
		aim( run, run.target + run.held * KEYS.speed * STEP );
	}
	run.keyed = Boolean( run.held );
	run.time += STEP;
	const events = [];
	stepBall( ball, plan, run.target, run.time, run.taken, events );
	const zone = zoneAt( plan, ball.s );
	run.stats.zoneTime[ zone ] += STEP;
	run.stats.zoneSize[ zone ] = ball.size;
	if ( ball.ground in run.stats.ground ) {
		run.stats.ground[ ball.ground ] += ball.speed * STEP;
	}
	if ( zone !== run.zone ) {
		run.zone = zone;
		events.push( { type: 'zone', zone } );
	}
	for ( const event of events ) {
		switch ( event.type ) {
			case 'hit':
				run.stats.hits++;
				run.stats[ event.kind === 'tree' ? 'trees' : 'rocks' ]++;
				run.stats.zoneHits[ zone ]++;
				break;
			case 'pickup': {
				run.stats.pickups[ event.kind ]++;
				run.bonus += event.worth;
				if ( ! SIM.forgetful ) {
					// Where on the ball it stuck: round the way it rolls, and across it.
					run.stuck.push( { kind: event.kind, turn: ball.roll, across: ( run.roll() - 0.5 ) * 1.3, wave: run.roll() * 6 } );
				}
				break;
			}
			case 'bump':
				run.stats.bumps++;
				// Where it was knocked over, for it to lie there.
				run.fellAt.set( event.id, event.at );
				break;
			case 'smash':
				run.stats.smashed++;
				run.bonus += event.worth;
				break;
			case 'blocked':
				run.stats.blocked++;
				break;
			case 'fell':
				run.stats.fell++;
				run.stats.collapsed += event.collapsed ? 1 : 0;
				break;
			case 'regain':
				run.stats.regained += event.give;
				break;
			case 'landing':
				run.stats.landings++;
				run.bonus += event.worth;
				break;
			case 'ramp':
				run.stats.ramps++;
				break;
		}
	}
	run.stats.most = Math.max( run.stats.most, ball.size );
	// Each ending's size, the first time the ball reaches it.
	for ( const ending of ENDINGS.slice( 1 ) ) {
		if ( shown( ball.size ) >= ending.least && ! run.stats.milestones.includes( ending.key ) ) {
			run.stats.milestones.push( ending.key );
			events.push( { type: 'milestone', key: ending.key, title: ending.short, x: ball.x, s: ball.s } );
		}
	}
	run.stats.least = Math.min( run.stats.least, ball.size );

	// Gates, ramps and things to roll up are pointed out once each, as they come in sight.
	for ( const part of near( plan, ball.s + AHEAD - 40, ball.s + AHEAD ) ) {
		if ( [ 'gap', 'fence', 'crevasse', 'ramp', 'pickup' ].includes( part.type ) && ! run.told.has( part.id ) && part.s0 <= ball.s + AHEAD ) {
			run.told.add( part.id );
			const size = part.type === 'gap' ? part.size : part.type === 'fence' ? part.least : part.type === 'crevasse' ? part.most : part.type === 'pickup' ? THINGS.pickups[ part.kind ].least : 0;
			events.push( { type: 'ahead', kind: part.type === 'pickup' ? part.kind : part.type, size, id: part.id, s: part.s, x: part.x ?? ( part.x0 + part.x1 ) / 2 } );
		}
	}

	// The avalanche, in the final descent.
	const final = plan.zones[ 3 ]?.from ?? Infinity;
	if ( ! run.avalanche && ! SIM.idle && ball.s >= final + AVALANCHE.from && ball.s < plan.finish ) {
		run.avalanche = { s: ball.s - AVALANCHE.behind, close: false, surge: 0, nearest: Infinity };
		events.push( { type: 'avalanche' } );
	}
	if ( run.avalanche ) {
		// It keeps pace with a ball that is down in a gully or held up by a fence, and gains only on one that rolls,
		// so a ball is caught by being knocked about, never by taking the slow way round.
		// Nor does it gain on a ball dragging along a bank: that costs the ball a little speed, never a burial.
		const held = ( ball.fall > 0 || ball.blocked || ball.eased > 0 || ( ball.banked && ! SIM.grind ) ) && ! SIM.swift;
		// A knock sets it surging for a moment.
		if ( events.some( ( event ) => event.type === 'hit' ) ) {
			run.avalanche.surge = AVALANCHE.after;
		}
		run.avalanche.surge = Math.max( 0, ( run.avalanche.surge || 0 ) - STEP );
		const surge = run.avalanche.surge > 0 ? AVALANCHE.surge : 1;
		// It never rolls faster than a ball of size `outrun`, nor than this ball when it is clean: a big ball pulls away
		// from it, a small one only keeps its distance, and only knocks let it close.
		const pace = held ? ball.speed : Math.min( cruise( ball.size, 3 ), cruise( AVALANCHE.outrun, 3 ) ) * AVALANCHE.pace * surge * ( SIM.swift ? 1.15 : 1 );
		run.avalanche.s += pace * STEP;
		const gap = ball.s - run.avalanche.s;
		// How close it came this time, and a close shave paid for once the ball is clear of it again.
		run.avalanche.nearest = Math.min( run.avalanche.nearest ?? Infinity, gap );
		if ( run.avalanche.nearest < AVALANCHE.shave && gap > run.avalanche.nearest + AVALANCHE.clear ) {
			run.avalanche.nearest = Infinity;
			const reward = SIM.unpaid ? { size: 0, worth: 0 } : AVALANCHE.reward;
			ball.size = Math.min( BALL.most, ball.size + reward.size );
			keepOffBanks( ball );
			run.bonus += reward.worth;
			run.stats.shaves++;
			events.push( { type: 'shave', x: ball.x, s: ball.s, worth: reward.worth, grow: reward.size } );
		} else if ( gap > AVALANCHE.shave + AVALANCHE.clear ) {
			run.avalanche.nearest = Infinity;
		}
		run.stats.closest = Math.min( run.stats.closest, gap );
		run.stats.avalanche += STEP;
		if ( gap < 70 && ! run.avalanche.close ) {
			run.avalanche.close = true;
			events.push( { type: 'close' } );
		} else if ( gap > 110 ) {
			run.avalanche.close = false;
		}
		if ( gap <= ball.size / 4 ) {
			end( run, 'buried', events );
		}
	}

	if ( ball.broke && ! run.over ) {
		end( run, 'broke', events );
	}
	if ( ball.s >= plan.finish && ! run.over && ! SIM.endless ) {
		end( run, 'village', events );
	}
	run.events.push( ...events );
}

/** The run is over: its last events go after those of the step that ended it, so a knock that broke the ball comes before the end. */
function end( run, how, events ) {
	run.over = true;
	run.ended = how;
	// A ball that broke apart was smaller than the least that holds together: its size is not rounded up to it.
	run.finalSize = how === 'broke' ? Math.min( BALL.least - 1, Math.floor( run.ball.size ) ) : shown( run.ball.size );
	if ( how === 'village' && run.avalanche && run.ball.s - run.avalanche.s < AVALANCHE.shave ) {
		// Into the village with the avalanche still that close: a close shave, paid as it would have been on pulling away.
		const reward = SIM.unpaid ? { size: 0, worth: 0 } : AVALANCHE.reward;
		run.ball.size = Math.min( BALL.most, run.ball.size + reward.size );
		keepOffBanks( run.ball );
		run.finalSize = shown( run.ball.size );
		run.bonus += reward.worth;
		run.stats.shaves++;
		events.push( { type: 'shave', x: run.ball.x, s: run.ball.s, worth: reward.worth, grow: reward.size, village: true } );
	}
	if ( how === 'village' ) {
		run.ending = endingFor( run.finalSize ).key;
		run.score = run.finalSize * SCORE.size + run.bonus + ( SIM.padded ? 100 : 0 );
		run.settle = { from: { x: run.ball.x, s: run.ball.s }, time: 0 };
	} else {
		run.score = run.bonus;
	}
	( SIM.overfirst ? run.events : events ).push( { type: 'over', ended: how, ending: run.ending, size: run.finalSize } );
}

/** Where a ball comes to rest in the village, for each ending: by the child, in the square, at the inn door, or past the sign it flattened. */
export function restingPlace( plan, ending, size ) {
	const at = plan.finish;
	switch ( ending ) {
		case 'pebble':
			return { x: 90, s: at + VILLAGE.stop + 20 };
		case 'door':
			// Wedged in the inn door: its top over the doorstep.
			return { x: 132, s: at + 214 - size * 0.3 };
		case 'giant':
			return { x: 72, s: at + VILLAGE.stop };
		default:
			return { x: 90, s: at + VILLAGE.stop };
	}
}

// How long the ball takes to come to rest in the village.
export const SETTLE = 2.2;

/**
 * Rolls the ball on through the village to where its ending puts it, slowing as it goes.
 *
 * @param {Object} run
 * @param {number} step Seconds.
 * @return {number} How far through, from 0 to 1.
 */
export function settle( run, step ) {
	if ( ! run.settle ) {
		return 1;
	}
	run.settle.time = Math.min( SETTLE, run.settle.time + step );
	const share = run.settle.time / SETTLE;
	// Easing out: fast where it came in, still at the end.
	const eased = 1 - ( 1 - share ) ** 2;
	const rest = restingPlace( run.plan, run.ending, run.ball.size );
	const { from } = run.settle;
	const was = run.ball.s;
	run.ball.x = from.x + ( rest.x - from.x ) * eased;
	run.ball.s = from.s + ( rest.s - from.s ) * eased;
	run.ball.roll += ( run.ball.s - was ) / Math.max( 1, run.ball.size / 2 );
	run.ball.speed = ( run.ball.s - was ) / Math.max( step, 1e-6 );
	return share;
}

/**
 * What a player can see: the ball, the slope near it and the avalanche.
 * The page draws this, and the bots steer by it.
 *
 * @param {Object} run
 * @return {Object}
 */
export function look( run ) {
	const { ball, plan } = run;
	return {
		time: run.time,
		ball,
		target: run.target,
		size: ball.size,
		zone: run.zone,
		plan,
		taken: run.taken,
		fellAt: run.fellAt,
		stuck: run.stuck,
		avalanche: run.avalanche && { s: run.avalanche.s, gap: ball.s - run.avalanche.s },
		over: run.over,
		ended: run.ended,
		ending: run.ending,
		finish: plan.finish,
		left: Math.max( 0, plan.finish - ball.s ),
		steer: STEER,
	};
}

/** @return {Object} A copy of a ball, to try a move out on. */
export function copyBall( ball ) {
	return { ...ball, blocked: ball.blocked && { ...ball.blocked }, loose: ball.loose && { ...ball.loose } };
}
