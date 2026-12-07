/**
 * Kite day: the rules, with no page in them. A run is one afternoon. The
 * page and the check both fly it the same way: steer() and hold() say what
 * the hand is doing, advance() moves everything on by one step, and look()
 * says what a player can see.
 *
 * The kite is a weight on a line. The wind lifts it and pushes it
 * sideways, the air slows it, the aim pulls it across and the line stops
 * it going further from the hand than it has been let out. That is all:
 * the lag, the swing and the overshoot come out of those four.
 */

import { STEP, DAY, WORLD, AIM, LINE, KITE, PULL, KEYS, WIND, RING, ZONE, SCORE, RIBBON, BIRD, TREES, STORM, RIVAL, SPARE, phaseAt, band, times, afterMiss, rng, clamp, between } from './rules.js';
import { createPlan, windAt, forecast, stormX, birdAt, rivalAt } from './plan.js';

// Set by the check, to see that it notices: see tools/check-fair.mjs.
export const SIM = { limp: false, harsh: false, sticky: false, armour: false, glass: false, hurry: false, flat: false, thin: false, far: false, blunt: false, endless: false, lessonless: false, crowd: false, tangle: false, grabby: false, ruin: false, gullible: false, mingle: false, handout: false };
// Not a sabotage: lets the check fly a kite through the birds and the clouds, to look at the wind alone.
export const TEST = { ghost: false };

const { anchor } = WORLD;
const far = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y );

/** How far a point is from the line between two others. */
export function toLine( point, from, to ) {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const along = clamp( ( ( point.x - from.x ) * dx + ( point.y - from.y ) * dy ) / ( dx * dx + dy * dy || 1 ), 0, 1 );
	return Math.hypot( point.x - from.x - dx * along, point.y - from.y - dy * along );
}

/**
 * Whether a ring may be at a place: inside the sky, on a line the kite can
 * reach, and clear of the trees. `spare` asks for a little more line than
 * the least, for a ring that will drift between the places it is looked at.
 */
export function flyable( x, y, spare = 0 ) {
	if ( SIM.far ) {
		return true;
	}
	const line = Math.hypot( x - anchor.x, y - anchor.y );
	return x >= ZONE.left && x <= ZONE.right && y >= ZONE.top && y <= ZONE.bottom && line >= ZONE.least + spare && line <= ZONE.most && TREES.every( ( tree ) => Math.hypot( x - tree.x, y - tree.y ) >= tree.radius + ZONE.tree );
}

/**
 * @param {Object} options
 * @param {number} options.seed
 * @param {number} options.spare Hits forgiven in the first seconds: a first day gets SPARE.hits.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, spare = 0 } = {} ) {
	const run = {
		seed,
		plan: createPlan( seed ),
		time: 0,
		phase: 0,
		over: false,
		// 'sundown' or 'tangled', once it is over.
		ended: '',
		hearts: DAY.hearts,
		score: 0,
		// Rings and ribbons in a row, which the multiplier and the tail are made from.
		streak: 0,
		// Rings in a row with none missed, and the most there have been.
		chain: 0,
		longest: 0,
		spare,
		aim: { ...AIM.start },
		line: far( AIM.start, anchor ),
		kite: { x: 0, y: 0, vx: 0, vy: 0, tumble: 0, safe: 0, taut: false, tension: 0, pull: 0 },
		// What the hand has asked for since the last step, and which keys are held.
		input: { dx: 0, dy: 0 },
		held: { x: 0, y: 0 },
		set: null,
		sets: 0,
		nextSet: 1.2,
		ribbon: null,
		nextRibbon: 0,
		roll: rng( ( seed * 31 + 17 ) >>> 0 ),
		// How far along each list of the plan the news has got.
		told: { gust: 0, lull: 0, bird: 0, storm: {}, rival: 0 },
		events: [],
		stats: { sets: 0, rings: 0, missed: 0, sweeps: 0, chains: 0, ribbons: 0, spared: 0, hits: { tree: 0, bird: 0, storm: 0, rival: 0, land: 0 }, phases: [ 0, 1, 2 ].map( () => ( { rings: 0, sets: 0, missed: 0, hits: 0, score: 0 } ) ) },
	};
	run.nextRibbon = RIBBON.first + run.roll() * 6;
	launch( run );
	return run;
}

/** Throws the kite up from the child's hands. */
function launch( run, safe = KITE.launch.safe ) {
	Object.assign( run.kite, { x: KITE.launch.x, y: KITE.launch.y, vx: 0, vy: KITE.launch.speed, tumble: 0, safe: SIM.glass ? 0 : safe, taut: false, tension: 0, pull: 0 } );
	run.aim = { ...AIM.start };
	run.line = far( AIM.start, anchor );
	run.events.push( { type: 'launch' } );
}

/**
 * Moves the aim, as a finger dragged this far would. Asking for more than
 * there is room for still counts as a pull on the line.
 *
 * @param {Object} run
 * @param {number} dx Units right.
 * @param {number} dy Units down: down reels in, up lets out.
 */
export function steer( run, dx, dy ) {
	if ( SIM.gullible || ( Number.isFinite( dx ) && Number.isFinite( dy ) ) ) {
		run.input.dx += dx;
		run.input.dy += dy;
	}
}

/**
 * Says which keys are held: -1, 0 or 1 across, and -1 (up, let out), 0 or 1 (down, reel in).
 */
export function hold( run, x, y ) {
	run.held.x = Math.sign( x ) || 0;
	run.held.y = Math.sign( y ) || 0;
}

/** @return {boolean} Whether a lull is announced, on, or only just over: the rings wait for it. */
function lulled( run ) {
	return run.plan.wind.lulls.some( ( lull ) => run.time >= lull.at && run.time < lull.end + 1.2 );
}

function fly( run ) {
	const { kite, aim, input, held } = run;
	const dx = input.dx + held.x * KEYS.steer * STEP;
	const dy = input.dy + held.y * KEYS.reel * STEP;
	input.dx = 0;
	input.dy = 0;
	aim.x = clamp( aim.x + dx, AIM.left, AIM.right );
	aim.y = clamp( aim.y + dy, AIM.top, AIM.bottom );
	// A pull is felt at once and fades when the hand stops.
	const down = Math.max( 0, dy ) / STEP;
	kite.pull = down > kite.pull ? kite.pull + ( down - kite.pull ) * 0.25 : kite.pull * Math.exp( -STEP / PULL.fade );

	const wind = windAt( run.plan.wind, kite.x, kite.y, run.time );
	const lifted = KITE.lift * ( wind.lift + ( SIM.limp ? 0 : PULL.lift * Math.min( 1, kite.pull / PULL.ref ) ) );
	const pulled = kite.tumble > 0 ? 0 : KITE.steer * clamp( aim.x - kite.x, -KITE.reach, KITE.reach );
	const forceX = pulled + KITE.wind * wind.x;
	const forceY = KITE.gravity - lifted;
	kite.vx += ( forceX - KITE.drag * kite.vx ) * STEP;
	kite.vy += ( forceY - KITE.drag * kite.vy ) * STEP;
	kite.x += kite.vx * STEP;
	kite.y += kite.vy * STEP;

	// The line is let out or reeled in towards what the aim asks for, no faster than hands can.
	const want = clamp( far( aim, anchor ), LINE.least, LINE.most );
	const rate = clamp( ( want - run.line ) * LINE.ease, -LINE.in, LINE.out );
	run.line += rate * STEP;

	// The line holds the kite: no further from the hand than it has been let out.
	let awayX = kite.x - anchor.x;
	let awayY = kite.y - anchor.y;
	const out = Math.hypot( awayX, awayY ) || 1;
	awayX /= out;
	awayY /= out;
	if ( out > run.line ) {
		kite.x = anchor.x + awayX * run.line;
		kite.y = anchor.y + awayY * run.line;
		const leaving = kite.vx * awayX + kite.vy * awayY;
		const most = Math.min( 0, rate );
		if ( leaving > most ) {
			kite.vx -= ( leaving - most ) * awayX;
			kite.vy -= ( leaving - most ) * awayY;
		}
		kite.taut = true;
		kite.tension = clamp( ( forceX * awayX + forceY * awayY ) / KITE.gravity, 0, 2 );
	} else {
		kite.taut = false;
		kite.tension = 0;
	}

	// The sides and the top of the sky.
	if ( kite.x < KITE.edge || kite.x > WORLD.width - KITE.edge ) {
		kite.x = clamp( kite.x, KITE.edge, WORLD.width - KITE.edge );
		kite.vx = 0;
	}
	if ( kite.y < KITE.edge ) {
		kite.y = KITE.edge;
		kite.vy = Math.max( 0, kite.vy );
	}
	kite.tumble = Math.max( 0, kite.tumble - STEP );
	kite.safe = Math.max( 0, kite.safe - STEP );
}

/** A hit: a heart, the streak, and the kite out of hand for a moment. */
function hit( run, kind, from ) {
	const { kite } = run;
	if ( kite.safe > 0 || SIM.armour || ( TEST.ghost && kind !== 'land' ) ) {
		return;
	}
	run.stats.hits[ kind ]++;
	run.stats.phases[ run.phase ].hits++;
	const spared = run.spare > 0 && run.time < SPARE.until;
	if ( spared ) {
		run.spare--;
		run.stats.spared++;
	} else {
		run.hearts -= SIM.tangle ? 2 : 1;
		run.score = SIM.ruin ? Math.floor( run.score / 4 ) : run.score;
		run.streak = 0;
		run.chain = 0;
	}
	kite.tumble = KITE.tumble;
	kite.safe = SIM.glass ? 0 : KITE.tumble + KITE.safe;
	// Knocked away from whatever it met.
	const away = Math.hypot( kite.x - from.x, kite.y - from.y ) || 1;
	kite.vx = ( ( kite.x - from.x ) / away ) * 50;
	kite.vy = ( ( kite.y - from.y ) / away ) * 30;
	run.events.push( { type: spared ? 'spared' : 'hit', kind, hearts: run.hearts, x: kite.x, y: kite.y } );
	if ( kind === 'land' ) {
		// Up again from the child's hands, and safe until any lull is well over.
		const lull = run.plan.wind.lulls.find( ( each ) => run.time >= each.at && run.time < each.end );
		launch( run, Math.max( KITE.launch.safe, lull ? lull.end - run.time + 1.4 : 0 ) );
	}
	if ( run.hearts <= 0 ) {
		run.hearts = 0;
		run.over = true;
		run.ended = 'tangled';
		run.events.push( { type: 'over', ended: run.ended } );
	}
}

/** The lightning's reach under and inside a cloud that is striking. */
export function struck( storm, time, x, y, grow = 0 ) {
	const middle = stormX( storm, time );
	const half = STORM.height / 2;
	const inCloud = Math.abs( x - middle ) <= STORM.width / 2 + 1 + grow && Math.abs( y - storm.y ) <= half + 1 + grow;
	const strike = storm.strikes.find( ( each ) => time >= each.at && time < each.end );
	const bolt = strike ? middle + strike.shift : middle;
	const inBolt = Math.abs( x - bolt ) <= STORM.bolt.half + 1 + grow && y >= storm.y && y <= storm.y + half + STORM.bolt.reach + grow;
	return inCloud || inBolt;
}

function meet( run ) {
	const { kite, plan, time } = run;
	if ( kite.y >= WORLD.floor ) {
		if ( kite.safe > 0 ) {
			launch( run, kite.safe );
		} else {
			hit( run, 'land', { x: kite.x, y: kite.y + 10 } );
		}
		return;
	}
	for ( const tree of TREES ) {
		if ( far( kite, tree ) < tree.radius + 1 ) {
			return hit( run, 'tree', tree );
		}
	}
	for ( const flight of plan.birds ) {
		if ( time >= flight.enter && time <= flight.exit ) {
			for ( const bird of flight.each ) {
				const at = birdAt( flight, bird, time );
				if ( far( kite, at ) < BIRD.radius + KITE.radius - 1 ) {
					return hit( run, 'bird', { x: at.x - flight.dir * 6, y: at.y } );
				}
			}
		}
	}
	for ( const storm of plan.storms ) {
		if ( time >= storm.at && time <= storm.exit && storm.strikes.some( ( each ) => time >= each.hit && time < each.end ) && struck( storm, time, kite.x, kite.y ) ) {
			return hit( run, 'storm', { x: kite.x, y: kite.y - 10 } );
		}
	}
	for ( const rival of plan.rivals ) {
		const other = rivalAt( rival, time );
		if ( other && ( far( kite, other ) < RIVAL.radius + KITE.radius || toLine( kite, other.anchor, other ) < RIVAL.line + 1 || toLine( other, anchor, kite ) < RIVAL.line + 1 ) ) {
			return hit( run, 'rival', other );
		}
	}
}

/** Whether a set drifting this fast stays where it can be flown for as long as it lasts. */
function stays( rings, drift, life ) {
	// Looked at every two units of the way: the part of the sky a ring may be in is not all in one piece.
	const looks = Math.max( 1, Math.ceil( ( Math.abs( drift ) * life ) / 2 ) );
	return rings.every( ( ring ) => {
		for ( let look = 1; look <= looks; look++ ) {
			if ( ! flyable( ring.x + ( drift * life * look ) / looks, ring.y, 1 ) ) {
				return false;
			}
		}
		return true;
	} );
}

/** A rival kite's side of the sky is kept clear of rings while it is about. */
function crowded( run, x ) {
	return ! SIM.mingle && run.plan.rivals.some( ( rival ) => run.time > rival.warnAt - 2 && run.time < rival.end && ( rival.side > 0 ? x > WORLD.width / 2 + 14 : x < WORLD.width / 2 - 14 ) );
}

/**
 * Deals the next set of rings. They come to wherever the kite is flying: on
 * a line about as long as the one that is out, so a kite flown high is
 * offered high rings and one flown low is offered low ones.
 */
function deal( run ) {
	const { roll, kite, phase } = run;
	const place = ( line, angle ) => ( { x: anchor.x + line * Math.sin( angle ), y: anchor.y - line * Math.cos( angle ) } );
	const size = ( y ) => ( SIM.thin ? 4 : RING.radius[ phase ] - ( band( y ) === 3 ? RING.highLess : 0 ) );
	const ok = ( spot ) => flyable( spot.x, spot.y ) && ! crowded( run, spot.x );
	let rings = null;
	let kind = 'single';
	let life = RING.single[ phase ];
	if ( run.sets < RING.lessons && ! SIM.lessonless ) {
		// The first three: beside the kite, then across, then up. Big, and in no hurry.
		const side = roll() < 0.5 ? -1 : 1;
		const lesson = [ { x: 90 + side * 36, y: 96 }, { x: 90 - side * 42, y: 84 }, { x: 90 + side * 22, y: 58 } ][ run.sets ];
		rings = [ { ...lesson, radius: RING.radius[ 0 ] + 1 } ];
		life = RING.lessonLife;
	} else {
		const chance = roll();
		const [ singles, arcs ] = [ [ 0.6, 1 ], [ 0.35, 0.72 ], [ 0.2, 0.5 ] ][ phase ];
		// Two plain rings more after the lessons, then chains: arcs first, then ones that climb, then ones that weave.
		kind = run.sets < RING.lessons + 2 || chance < singles ? 'single' : chance < arcs ? 'arc' : phase === 2 && roll() < 0.6 ? 'wave' : 'rise';
		const reach = clamp( run.line + between( roll(), [ -20, 20 ] ), ZONE.least + 4, ZONE.most - 4 );
		if ( kind !== 'single' ) {
			const most = [ 3, 4, 5 ][ phase ];
			const least = [ 3, 3, 4 ][ phase ];
			const linked = ( y ) => ( SIM.thin ? 4 : RING.linked[ phase ] - ( band( y ) === 3 ? RING.highLess : 0 ) );
			// A chain is laid so that the way from the kite to its nearer end crosses none of its other rings: it is
			// flown from one end to the other in a single curve, never from the middle outwards.
			for ( let tries = 0; tries < 120 && ! rings; tries++ ) {
				const count = Math.max( 3, Math.round( between( roll(), [ least, most ] ) ) - Math.floor( tries / 40 ) );
				// How far its shape strays from the line it is laid on, so that all of it fits under the top of the sky.
				const stray = kind === 'rise' ? ( ( count - 1 ) / 2 ) * 11 : kind === 'wave' ? 14 : 0;
				const line0 = clamp( reach + ( tries > 8 ? between( roll(), [ -18, 18 ] ) : 0 ), ZONE.least + 4 + stray, ZONE.most - 4 - stray );
				const step = between( roll(), RING.spacing ) / line0;
				// Its middle is put where the whole of it fits between the sides of the sky.
				const room = Math.asin( Math.min( 1, ( ZONE.right - anchor.x ) / line0 ) ) - ( ( count - 1 ) / 2 ) * step;
				if ( room < 0 ) {
					continue;
				}
				const middle = between( roll(), [ -room, room ] );
				const way = roll() < 0.5 ? -1 : 1;
				const lean = roll() < 0.5 ? -1 : 1;
				const made = [];
				for ( let index = 0; index < count; index++ ) {
					const along = index - ( count - 1 ) / 2;
					const line = line0 + ( kind === 'rise' ? along * 11 * lean : kind === 'wave' ? 14 * lean * Math.sin( ( index * Math.PI ) / 2 ) : 0 );
					made.push( place( line, middle + way * along * step ) );
				}
				const near = far( made[ 0 ], kite ) <= far( made[ count - 1 ], kite ) ? 0 : count - 1;
				const flows = made.every( ( spot, index ) => index === near || ( toLine( spot, kite, made[ near ] ) >= RING.radius[ phase ] + 7 && far( spot, kite ) >= far( made[ near ], kite ) + 4 ) );
				if ( made.every( ok ) && far( made[ near ], kite ) >= 20 && ( flows || SIM.thin ) ) {
					rings = made.map( ( spot ) => ( { ...spot, radius: linked( spot.y ) } ) );
					life = RING.chain[ phase ][ 0 ] + RING.chain[ phase ][ 1 ] * count;
				}
			}
			if ( ! rings ) {
				kind = 'single';
			}
		}
		for ( let tries = 0; tries < 40 && ! rings; tries++ ) {
			const spot = place( reach + ( tries > 20 ? between( roll(), [ -20, 20 ] ) : 0 ), between( roll(), [ -1, 1 ] ) );
			if ( ok( spot ) && far( spot, kite ) >= 32 && far( spot, kite ) <= ( tries > 20 ? 400 : 90 ) ) {
				rings = [ { ...spot, radius: size( spot.y ) } ];
			}
		}
		// Nowhere else would do: straight above the hand, which is always in reach.
		rings ||= [ { x: anchor.x, y: anchor.y - clamp( reach, ZONE.least, ZONE.most - 22 ), radius: RING.radius[ phase ] } ];
	}
	// It drifts with the wind the afternoon leans on, if there is room for it to.
	const lean = windAt( run.plan.wind, anchor.x, WORLD.height, run.time ).x;
	let drift = Math.sign( lean ) * between( roll(), RING.drift );
	if ( ! stays( rings, drift, life ) ) {
		drift = stays( rings, -drift, life ) ? -drift : 0;
	}
	if ( SIM.hurry ) {
		life = 0.8;
	}
	run.set = { id: run.sets, kind: rings.length > 1 ? kind : 'single', rings: rings.map( ( ring, index ) => ( { ...ring, index, got: false } ) ), drift, life, left: life, born: run.time, got: 0 };
	run.sets++;
	run.stats.sets++;
	run.stats.phases[ phase ].sets++;
	if ( rings.length > 1 ) {
		run.stats.chains++;
	}
	run.events.push( { type: 'set', kind: run.set.kind, count: rings.length, id: run.set.id, life, rings: run.set.rings.map( ( ring ) => ( { x: ring.x, y: ring.y, radius: ring.radius } ) ) } );
}

function rings( run ) {
	const { kite, set } = run;
	const waiting = lulled( run ) && ! SIM.crowd;
	if ( ! set ) {
		if ( run.time >= run.nextSet && ! waiting && run.time < DAY.length - 4 ) {
			deal( run );
		}
	} else {
		const flying = kite.tumble <= 0;
		if ( ! waiting && flying ) {
			// The clock of a set only runs while the kite can be flown at it.
			set.left -= STEP;
			for ( const ring of set.rings ) {
				ring.x += set.drift * STEP;
			}
		}
		for ( const ring of set.rings ) {
			if ( ! ring.got && flying && far( kite, ring ) <= ( SIM.grabby ? 999 : ring.radius - RING.inside ) ) {
				ring.got = true;
				set.got++;
				const worth = SIM.handout ? 0 : SCORE.ring * ( SIM.flat ? 1 : band( ring.y ) ) * times( run.streak );
				run.streak++;
				run.chain++;
				run.longest = Math.max( run.longest, run.chain );
				run.score += worth;
				run.stats.rings++;
				run.stats.phases[ run.phase ].rings++;
				run.stats.phases[ run.phase ].score += worth;
				run.events.push( { type: 'ring', x: ring.x, y: ring.y, index: ring.index, worth, times: times( run.streak - 1 ), chain: run.chain, got: set.got, of: set.rings.length, band: band( ring.y ) } );
			}
		}
		if ( set.got === set.rings.length ) {
			if ( set.rings.length > 1 ) {
				// For each ring of it, as many times over as that ring was worth: a chain flown high is worth the most.
				const bonus = SIM.blunt ? 0 : SCORE.sweep * set.rings.reduce( ( sum, ring ) => sum + ( SIM.flat ? 1 : band( ring.y ) ), 0 ) * times( run.streak );
				run.score += bonus;
				run.stats.sweeps++;
				run.stats.phases[ run.phase ].score += bonus;
				run.events.push( { type: 'sweep', worth: bonus, count: set.rings.length, x: kite.x, y: kite.y } );
			}
			run.set = null;
			run.nextSet = run.time + RING.gap;
		} else if ( set.left <= 0 ) {
			// A miss takes the multiplier down a step, never more, and ends the chain.
			const was = times( run.streak );
			run.streak = SIM.sticky ? run.streak : SIM.harsh ? 0 : afterMiss( run.streak );
			run.chain = 0;
			run.stats.missed++;
			run.stats.phases[ run.phase ].missed++;
			run.events.push( { type: 'miss', lost: set.rings.length - set.got, was, now: times( run.streak ) } );
			run.set = null;
			run.nextSet = run.time + RING.gap;
		}
	}

	// A ribbon now and then, a little higher than the kite is flying: worth the climb, and nothing lost if it is left.
	if ( ! run.ribbon ) {
		if ( run.time >= run.nextRibbon && ! waiting && run.time < DAY.length - RIBBON.life ) {
			for ( let tries = 0; tries < 30 && ! run.ribbon; tries++ ) {
				const line = clamp( run.line + between( run.roll(), [ 8, 44 ] ), ZONE.least, ZONE.most );
				const angle = between( run.roll(), [ -0.9, 0.9 ] );
				const spot = { x: anchor.x + line * Math.sin( angle ), y: anchor.y - line * Math.cos( angle ) };
				if ( flyable( spot.x, spot.y ) && ! crowded( run, spot.x ) && far( spot, kite ) >= 36 ) {
					run.ribbon = { ...spot, left: RIBBON.life };
					run.events.push( { type: 'ribboned' } );
				}
			}
			run.nextRibbon = run.time + between( run.roll(), RIBBON.every );
		}
	} else {
		if ( ! waiting ) {
			run.ribbon.left -= STEP;
		}
		if ( kite.tumble <= 0 && far( kite, run.ribbon ) <= RIBBON.radius ) {
			const worth = SCORE.ribbon * times( run.streak );
			run.streak++;
			run.score += worth;
			run.stats.ribbons++;
			run.stats.phases[ run.phase ].score += worth;
			run.events.push( { type: 'ribbon', x: run.ribbon.x, y: run.ribbon.y, worth } );
			run.ribbon = null;
		} else if ( run.ribbon.left <= 0 ) {
			run.ribbon = null;
		}
	}
}

/** Says what has just been announced, for the page to sound and to coach. */
function news( run ) {
	const { plan, time, told, events } = run;
	const { gusts, lulls } = plan.wind;
	while ( told.gust < gusts.length && gusts[ told.gust ].at <= time ) {
		events.push( { type: 'gust', dir: gusts[ told.gust ].dir, strength: gusts[ told.gust ].strength } );
		told.gust++;
	}
	while ( told.lull < lulls.length && lulls[ told.lull ].at <= time ) {
		events.push( { type: 'lull' } );
		told.lull++;
	}
	while ( told.bird < plan.birds.length && plan.birds[ told.bird ].at <= time ) {
		events.push( { type: 'bird', dir: plan.birds[ told.bird ].dir, count: plan.birds[ told.bird ].each.length } );
		told.bird++;
	}
	while ( told.rival < plan.rivals.length && plan.rivals[ told.rival ].warnAt <= time ) {
		events.push( { type: 'rival', side: plan.rivals[ told.rival ].side } );
		told.rival++;
	}
	for ( const storm of plan.storms ) {
		const count = told.storm[ storm.id ] ?? -1;
		if ( count < 0 && storm.at <= time ) {
			told.storm[ storm.id ] = 0;
			events.push( { type: 'storm' } );
		}
		const next = storm.strikes[ Math.max( 0, count ) ];
		if ( count >= 0 && next && next.hit <= time ) {
			told.storm[ storm.id ] = count + 1;
			events.push( { type: 'strike', x: stormX( storm, time ) + next.shift, y: storm.y } );
		}
	}
}

/**
 * Moves the afternoon on by one step.
 *
 * @param {Object} run
 */
export function advance( run ) {
	if ( run.over ) {
		return;
	}
	run.time += STEP;
	const phase = phaseAt( run.time );
	if ( phase !== run.phase ) {
		run.phase = phase;
		run.events.push( { type: 'phase', phase, name: DAY.phases[ phase ].name } );
	}
	if ( SIM.handout ) {
		run.score++;
	}
	fly( run );
	news( run );
	meet( run );
	if ( ! run.over ) {
		rings( run );
	}
	if ( ! run.over && run.time >= DAY.length && ! SIM.endless ) {
		run.over = true;
		run.ended = 'sundown';
		run.events.push( { type: 'over', ended: run.ended } );
	}
}

/**
 * What a player can see. Bots fly by this and nothing else.
 *
 * @param {Object} run
 * @return {Object}
 */
export function look( run ) {
	const { plan, time, kite } = run;
	const birds = [];
	for ( const flight of plan.birds ) {
		if ( time >= flight.at && time <= flight.exit ) {
			for ( const bird of flight.each ) {
				// Before it is in the sky it is a mark at the edge, at its height.
				birds.push( { id: flight.id, dir: flight.dir, speed: flight.speed, in: Math.max( 0, flight.enter - time ), ...birdAt( flight, bird, Math.max( time, flight.enter ) ) } );
			}
		}
	}
	const storms = [];
	for ( const storm of plan.storms ) {
		if ( time >= storm.at && time <= storm.exit ) {
			const strike = storm.strikes.find( ( each ) => time >= each.at && time < each.end );
			const x = stormX( storm, time );
			storms.push( { id: storm.id, x, y: storm.y, dir: storm.dir, speed: storm.speed, state: ! strike ? 'idle' : time >= strike.hit ? 'strike' : 'flicker', in: strike ? Math.max( 0, strike.hit - time ) : 0, bolt: strike ? x + strike.shift : null, hit: strike ? strike.hit : 0 } );
		}
	}
	const rivals = [];
	for ( const rival of plan.rivals ) {
		if ( time >= rival.warnAt && time <= rival.end ) {
			const other = rivalAt( rival, time );
			rivals.push( { id: rival.id, side: rival.side, in: Math.max( 0, rival.at - time ), ...( other || rivalAt( rival, rival.at ) ) } );
		}
	}
	return {
		time,
		phase: run.phase,
		over: run.over,
		hearts: run.hearts,
		score: run.score,
		streak: run.streak,
		times: times( run.streak ),
		chain: run.chain,
		kite: { x: kite.x, y: kite.y, vx: kite.vx, vy: kite.vy, tumble: kite.tumble, safe: kite.safe, taut: kite.taut, tension: kite.tension, pull: kite.pull },
		aim: { ...run.aim },
		line: run.line,
		set: run.set ? { id: run.set.id, kind: run.set.kind, left: run.set.left, life: run.set.life, rings: run.set.rings.filter( ( ring ) => ! ring.got ).map( ( ring ) => ( { x: ring.x, y: ring.y, radius: ring.radius, index: ring.index } ) ) } : null,
		ribbon: run.ribbon ? { ...run.ribbon } : null,
		birds,
		storms,
		rivals,
		...forecast( plan.wind, time ),
		// The wind where the kite is, which the leaves around it show.
		wind: windAt( plan.wind, kite.x, kite.y, time ),
	};
}
