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

import { STEP, DAY, WORLD, AIM, LINE, KITE, PULL, KEYS, WIND, RING, ZONE, SCORE, RIBBON, BIRD, TREES, STORM, RIVAL, SPARE, phaseAt, band, times, gained, afterMiss, afterHit, afterHitTail, homeBonus, rng, clamp, between } from './rules.js';
import { createPlan, windAt, forecast, stormX, birdAt, rivalAt } from './plan.js';

// Set by the check, to see that it notices: see tools/check-fair.mjs.
export const SIM = { limp: false, harsh: false, sticky: false, armour: false, glass: false, hurry: false, flat: false, thin: false, far: false, blunt: false, endless: false, lessonless: false, crowd: false, tangle: false, grabby: false, ruin: false, gullible: false, mingle: false, handout: false, spent: false, flick: false, rigid: false, perch: false, late: false, anon: false, deadzone: false, wipe: false, dry: false, bank: false, echo: false, grudge: false, shear: false, homeless: false, dusk: false, grudging: false, windless: false, lofty: false };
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
export function flyable( x, y, spare = 0, phase = 0 ) {
	if ( SIM.far ) {
		return true;
	}
	const line = Math.hypot( x - anchor.x, y - anchor.y );
	return x >= ZONE.left && x <= ZONE.right && y >= ZONE.top && y <= ZONE.bottom && line >= ZONE.least + spare && line <= ZONE.most && TREES.every( ( tree ) => Math.hypot( x - tree.x, y - tree.y ) >= tree.radius + ZONE.tree[ phase ] );
}

/**
 * @param {Object} options
 * @param {number} options.seed
 * @param {number} options.spare Hits forgiven in the first seconds: the page gives every day SPARE.hits.
 * @param {boolean} options.gentle Whether the afternoon leans less hard in its first part: the first days do.
 * @param {boolean} options.lessons Whether the day begins with its three patient rings: the first days do.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, spare = 0, lessons = true, gentle = false } = {} ) {
	const run = {
		seed,
		plan: createPlan( seed, { gentle } ),
		time: 0,
		phase: 0,
		over: false,
		// 'sundown' or 'tangled', once it is over, and what the last hit was.
		ended: '',
		cause: '',
		lessons,
		hearts: DAY.hearts,
		score: 0,
		// Rings and ribbons in a row, which the multiplier and the tail are made from.
		streak: 0,
		// Rings in a row with none missed, and the most there have been.
		chain: 0,
		// Rings and ribbons flown since the last hit, which the tail is made from.
		tail: 0,
		// How high the kite has been flown, on the whole, lately: a moment up through a ring does not count for much.
		height: KITE.launch.y,
		// What the hearts brought home added at sundown, and when the last light came.
		home: 0,
		light: 0,
		longest: 0,
		spare,
		aim: { ...AIM.start },
		line: far( AIM.start, anchor ),
		kite: { x: 0, y: 0, vx: 0, vy: 0, tumble: 0, safe: 0, taut: false, tension: 0, pull: 0, down: 0, from: null },
		// What the hand has asked for since the last step, and which keys are held.
		input: { dx: 0, dy: 0 },
		held: { x: 0, y: 0 },
		set: null,
		sets: 0,
		nextSet: 1.2,
		ribbon: null,
		nextRibbon: 0,
		roll: rng( ( seed * 31 + 17 ) >>> 0 ),
		// Each bird the kite has come near, by flight and place in it: whether it is still to be paid for or done with.
		near: {},
		marks: {},
		// How far along each list of the plan the news has got.
		told: { gust: 0, lull: 0, bird: 0, storm: {}, rival: 0 },
		events: [],
		stats: { sets: 0, rings: 0, missed: 0, sweeps: 0, clean: 0, blown: 0, top: 1, chains: 0, ribbons: 0, spared: 0, close: 0, bestSweep: 0, letGo: 0, hits: { tree: 0, bird: 0, storm: 0, rival: 0, land: 0 }, phases: [ 0, 1, 2 ].map( () => ( { rings: 0, sets: 0, missed: 0, hits: 0, score: 0 } ) ) },
	};
	run.nextRibbon = RIBBON.first + run.roll() * 6;
	launch( run );
	return run;
}

/** Throws the kite up from the child's hands. */
function launch( run, safe = KITE.launch.safe ) {
	Object.assign( run.kite, { x: KITE.launch.x, y: KITE.launch.y, vx: 0, vy: KITE.launch.speed, tumble: 0, safe: SIM.glass ? 0 : safe, taut: false, tension: 0, pull: 0, down: 0, from: null } );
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
	if ( kite.down > 0 ) {
		// Come down: it flutters to the child's hands, out of anyone's control, and is thrown up again.
		kite.down -= STEP;
		const share = clamp( 1 - kite.down / KITE.down, 0, 1 );
		kite.x = kite.from.x + ( anchor.x - kite.from.x ) * share + Math.sin( share * 9 ) * 5 * ( 1 - share );
		kite.y = kite.from.y + ( anchor.y - 8 - kite.from.y ) * share;
		kite.taut = false;
		kite.tension = 0;
		if ( kite.down <= 0 ) {
			launch( run, kite.safe );
		}
		return;
	}
	// Coming back from past the side of the sky the aim moves twice as fast: the lean is let go of quickly.
	const back = ! SIM.deadzone && ( ( aim.x > AIM.right && dx < 0 ) || ( aim.x < AIM.left && dx > 0 ) ) ? 2 : 1;
	aim.x = clamp( aim.x + dx * back, AIM.left - AIM.over, AIM.right + AIM.over );
	// While the wind is down, reeling in is hand over hand: it lifts the kite and gives up no line, so the
	// kite is where it was when the wind comes back.
	const becalmed = ! SIM.spent && run.plan.wind.lulls.some( ( lull ) => run.time >= lull.at && run.time < lull.end + WIND.lull.ramp );
	aim.y = clamp( aim.y + ( becalmed && dy > 0 ? 0 : dy ), AIM.top, AIM.bottom );
	// A pull is felt at once and fades when the hand stops. However hard, it counts for no more than a steady reel.
	const down = Math.min( Math.max( 0, dy ) / STEP, SIM.flick ? Infinity : PULL.ref * PULL.most );
	kite.pull = down > kite.pull ? kite.pull + ( down - kite.pull ) * 0.25 : kite.pull * Math.exp( -STEP / PULL.fade );

	// The line is let out or reeled in towards what the aim asks for, no faster than hands can.
	const want = clamp( far( { x: clamp( aim.x, AIM.left, AIM.right ), y: aim.y }, anchor ), LINE.least, LINE.most );
	const rate = clamp( ( want - run.line ) * LINE.ease, -LINE.in, LINE.out );
	run.line += rate * STEP;

	const wind = windAt( run.plan.wind, kite.x, kite.y, run.time );
	const lifted = KITE.lift * ( wind.lift + ( SIM.limp ? 0 : PULL.lift * Math.min( 1, kite.pull / PULL.ref ) ) );
	const pulled = kite.tumble > 0 ? 0 : KITE.steer * clamp( aim.x - kite.x, -KITE.reach, KITE.reach );
	let forceX = pulled + KITE.wind * wind.x;
	let forceY = KITE.gravity - lifted;

	// The line holds the kite, with a little give: past its length it pulls back like a spring, so a kite that
	// comes up hard against it bounces, and one that is reeled in fast keeps coming after the hand has stopped.
	let awayX = kite.x - anchor.x;
	let awayY = kite.y - anchor.y;
	const out = Math.hypot( awayX, awayY ) || 1;
	awayX /= out;
	awayY /= out;
	const stretch = out - run.line;
	if ( stretch > 0 ) {
		const leaving = kite.vx * awayX + kite.vy * awayY - rate;
		const tug = SIM.rigid ? 0 : LINE.spring * stretch + LINE.damp * leaving;
		kite.taut = true;
		kite.tension = clamp( ( forceX * awayX + forceY * awayY ) / KITE.gravity, 0, 2 );
		forceX -= tug * awayX;
		forceY -= tug * awayY;
	} else {
		kite.taut = false;
		kite.tension = 0;
	}
	kite.vx += ( forceX - KITE.drag * kite.vx ) * STEP;
	kite.vy += ( forceY - KITE.drag * kite.vy ) * STEP;
	kite.x += kite.vx * STEP;
	kite.y += kite.vy * STEP;

	// And it never gives more than a few units: past that the line is as hard as it ever was.
	const give = SIM.rigid ? 0 : LINE.give;
	awayX = kite.x - anchor.x;
	awayY = kite.y - anchor.y;
	const far2 = Math.hypot( awayX, awayY ) || 1;
	awayX /= far2;
	awayY /= far2;
	if ( far2 > run.line + give ) {
		kite.x = anchor.x + awayX * ( run.line + give );
		kite.y = anchor.y + awayY * ( run.line + give );
		const leaving = kite.vx * awayX + kite.vy * awayY;
		const most = Math.min( 0, rate );
		if ( leaving > most ) {
			kite.vx -= ( leaving - most ) * awayX;
			kite.vy -= ( leaving - most ) * awayY;
		}
		kite.taut = true;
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

/** The last light comes: every ring from now on is worth more. Said once. */
function lastLight( run ) {
	if ( ! run.light ) {
		run.light = run.time;
		run.events.push( { type: 'light' } );
	}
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
	let was = times( run.streak, run.phase );
	if ( spared ) {
		run.spare--;
		run.stats.spared++;
	} else {
		run.hearts -= SIM.tangle ? 2 : 1;
		run.score = SIM.ruin ? Math.floor( run.score / 4 ) : run.score;
		// A hit takes the multiplier down two steps, and the tail with it: it stings, and the afternoon goes on.
		was = times( run.streak, run.phase );
		run.echo = SIM.echo ? run.streak : 0;
		run.streak = SIM.wipe ? 0 : afterHit( run.streak, run.phase );
		run.chain = 0;
		run.tail = afterHitTail( run.tail );
		run.cause = SIM.anon ? '' : kind;
		if ( run.set ) {
			run.set.hurt = true;
		}
	}
	kite.tumble = KITE.tumble;
	kite.safe = SIM.glass ? 0 : KITE.tumble + ( kind === 'rival' ? KITE.tangled : KITE.safe );
	// Knocked away from whatever it met.
	const away = Math.hypot( kite.x - from.x, kite.y - from.y ) || 1;
	kite.vx = ( ( kite.x - from.x ) / away ) * 50;
	kite.vy = ( ( kite.y - from.y ) / away ) * 30;
	run.events.push( { type: spared ? 'spared' : 'hit', kind, hearts: run.hearts, x: kite.x, y: kite.y, was, now: times( run.streak, run.phase ), tail: run.tail, marked: kind === 'bird' ? run.marked : null, by: kind === 'bird' ? run.hitBy : null } );
	if ( kind === 'land' ) {
		// It flutters down to the child, who throws it up again: safe until any lull is well over.
		const lull = run.plan.wind.lulls.find( ( each ) => run.time >= each.at && run.time < each.end );
		kite.down = KITE.down;
		kite.from = { x: kite.x, y: kite.y };
		kite.tumble = 0;
		kite.safe = SIM.glass ? 0 : KITE.down + Math.max( KITE.launch.safe, lull ? lull.end - run.time + 1.4 : 0 );
	}
	if ( run.hearts <= 0 ) {
		run.hearts = 0;
		run.over = true;
		run.ended = 'tangled';
		run.events.push( { type: 'over', ended: run.ended } );
	}
}

/**
 * Whether a bird will be where the kite is, or is going, within BIRD.mark seconds: such a bird is marked with a "!".
 * The kite's own way counts, so a kite flown up into a bird's row marks it as surely as one that waits there.
 */
export function marked( kite, bird ) {
	const closing = Math.max( 1, bird.speed - ( kite.vx || 0 ) * bird.dir );
	const soon = ( ( kite.x - bird.x ) * bird.dir ) / closing;
	const then = kite.y + ( kite.vy || 0 ) * clamp( soon, 0, BIRD.mark );
	return kite.down <= 0 && soon >= -0.05 && soon <= BIRD.mark && ( Math.abs( kite.y - bird.y ) < BIRD.near || Math.abs( then - bird.y ) < BIRD.near );
}

/**
 * A bird that passes close to the kite and does not touch it is a near miss, paid once it has gone by: points, never
 * the multiplier. Only a kite that could have been hit counts.
 */
function closeCalls( run ) {
	const { kite, plan, time } = run;
	const able = kite.safe <= 0 && kite.tumble <= 0 && kite.down <= 0;
	for ( const flight of plan.birds ) {
		if ( time < flight.enter || time > flight.exit + STEP ) {
			continue;
		}
		for ( const [ place, bird ] of flight.each.entries() ) {
			const key = `${ flight.id }/${ place }`;
			const at = birdAt( flight, bird, time );
			// Marked, and once marked it stays so until it has gone by or the kite is well clear of its row: a mark that
			// came and went as the kite swayed would be no warning. Since when, for the check.
			const was = run.marks[ key ] !== undefined;
			const still = was && ( kite.x - at.x ) * flight.dir > -4 && Math.abs( kite.y - at.y ) < BIRD.near * 2;
			const mark = still || marked( kite, { ...at, dir: flight.dir, speed: flight.speed } );
			run.marks[ key ] = mark ? run.marks[ key ] ?? time : undefined;
			if ( run.near[ key ] === 'done' ) {
				continue;
			}
			if ( able && far( kite, at ) < BIRD.near ) {
				run.near[ key ] = 'near';
			}
			const gone = ( at.x - kite.x ) * flight.dir > BIRD.near * 1.5 || time + STEP > flight.exit;
			if ( run.near[ key ] === 'near' && gone ) {
				run.near[ key ] = 'done';
				// Worth a ring at that height: a dare worth taking.
				const worth = SIM.handout ? 0 : SCORE.ring * band( at.y ) * times( run.streak, run.phase );
				run.score += worth;
				run.stats.close++;
				run.stats.phases[ run.phase ].score += worth;
				run.events.push( { type: 'close', x: at.x, y: at.y, dir: flight.dir, worth, key } );
			}
		}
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
	if ( kite.down > 0 ) {
		return;
	}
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
			for ( const [ place, bird ] of flight.each.entries() ) {
				const at = birdAt( flight, bird, time );
				if ( far( kite, at ) < BIRD.radius + KITE.radius - 1 ) {
					const key = `${ flight.id }/${ place }`;
					run.near[ key ] = 'done';
					run.marked = run.marks[ key ] === undefined ? 0 : time - run.marks[ key ];
					run.hitBy = key;
					return hit( run, 'bird', { x: at.x - flight.dir * 6, y: at.y } );
				}
			}
		}
	}
	closeCalls( run );
	for ( const storm of plan.storms ) {
		if ( time >= storm.at && time <= storm.exit && storm.strikes.some( ( each ) => time >= each.hit && time < each.end ) && struck( storm, time, kite.x, kite.y ) ) {
			return hit( run, 'storm', { x: kite.x, y: kite.y - 10 } );
		}
	}
	for ( const rival of plan.rivals ) {
		const other = rivalAt( rival, time );
		if ( other && ( far( kite, other ) < RIVAL.radius + KITE.radius || toLine( kite, other.anchor, other ) < RIVAL.line + 1 || toLine( other, anchor, kite ) < RIVAL.line + 1 ) ) {
			// Knocked off the other kite's line, not only away from the kite: so it is not still on it when it can be hit again.
			const across = other.x - other.anchor.x;
			const down = other.y - other.anchor.y;
			const along = clamp( ( ( kite.x - other.anchor.x ) * across + ( kite.y - other.anchor.y ) * down ) / ( across * across + down * down || 1 ), 0, 1 );
			return hit( run, 'rival', { x: other.anchor.x + across * along, y: other.anchor.y + down * along } );
		}
	}
}

/** Whether a set drifting this fast stays where it can be flown for as long as it lasts. */
function stays( rings, drift, life, phase ) {
	// Looked at every two units of the way: the part of the sky a ring may be in is not all in one piece.
	const looks = Math.max( 1, Math.ceil( ( Math.abs( drift ) * life ) / 2 ) );
	return rings.every( ( ring ) => {
		for ( let look = 1; look <= looks; look++ ) {
			if ( ! flyable( ring.x + ( drift * life * look ) / looks, ring.y, 1, phase ) ) {
				return false;
			}
		}
		return true;
	} );
}

/**
 * A rival kite's side of the sky is kept clear of rings while it is about, and so is anywhere within `RIVAL.clear` of its
 * line, or where the kite's own line to the ring would pass that near the rival kite, while the ring lasts.
 */
function crowded( run, spot, life = 0 ) {
	if ( SIM.mingle ) {
		return false;
	}
	return run.plan.rivals.some( ( rival ) => {
		if ( run.time <= rival.warnAt - 2 || run.time >= rival.end ) {
			return false;
		}
		if ( rival.side > 0 ? spot.x > WORLD.width / 2 + 14 : spot.x < WORLD.width / 2 - 14 ) {
			return true;
		}
		for ( let ahead = 0; ahead <= life; ahead += 0.5 ) {
			const other = rivalAt( rival, Math.max( rival.at, run.time + ahead ) );
			if ( other && ( toLine( spot, other.anchor, other ) < RIVAL.clear || toLine( other, anchor, spot ) < RIVAL.clear ) ) {
				return true;
			}
		}
		return false;
	} );
}

/**
 * Whether a ring here would sit on the row of a bird that has yet to pass it, or where a storm cloud or its bolt will
 * reach while the cloud flickers or strikes in the ring's time: clouds and strikes that are already planned count, and so
 * does the ring's drift. A cloud that is only drifting harms nothing, so a ring may sit beside it. `from` is the ring
 * before it in a chain: the way between them must not cross a bird's row either.
 */
export function perched( run, spot, life, slide = 0, from = null ) {
	const { plan, time } = run;
	const [ low, high ] = from ? [ Math.min( from.y, spot.y ), Math.max( from.y, spot.y ) ] : [ spot.y, spot.y ];
	for ( const flight of plan.birds ) {
		// A bird that has already flown past where the ring is is no longer coming through it.
		if ( time >= flight.at && time <= flight.exit && flight.each.some( ( bird ) => bird.y > low - RING.birdRow && bird.y < high + RING.birdRow && ( time < flight.enter || ( from ? [ from.x, spot.x ] : [ spot.x ] ).some( ( x ) => ( x - birdAt( flight, bird, time ).x ) * flight.dir > -RING.birdRow ) ) ) ) {
			return true;
		}
	}
	for ( const storm of plan.storms ) {
		if ( time + life + 1 >= storm.at && time <= storm.exit && spot.y < storm.y + STORM.height / 2 + STORM.bolt.reach + 6 ) {
			for ( const strike of storm.strikes ) {
				// From a little before it flickers to when it is over, looked at every quarter second.
				const from = Math.max( time, strike.at - 0.5 );
				const to = Math.min( time + life + 1, strike.end );
				for ( let when = from; when <= to; when += 0.25 ) {
					const share = clamp( ( when - time ) / life, 0, 1 );
					if ( Math.abs( spot.x + slide * life * share - stormX( storm, when ) ) < STORM.width / 2 + 12 ) {
						return true;
					}
				}
			}
		}
	}
	return false;
}

/**
 * Deals the next set of rings. They come to wherever the kite is flying: on
 * a line about as long as the one that is out, so a kite flown high is
 * offered high rings and one flown low is offered low ones.
 *
 * @return {boolean} Whether there was time left in the day for one.
 */
function deal( run ) {
	const { roll, kite, phase } = run;
	const place = ( line, angle ) => ( { x: anchor.x + line * Math.sin( angle ), y: anchor.y - line * Math.cos( angle ) } );
	const size = ( y, linked ) => ( SIM.thin ? 4 : ( linked ? RING.linked : RING.radius )[ phase ] - ( band( y ) === 3 ? RING.highLess : 0 ) );
	let rings = null;
	let kind = 'single';
	let life = RING.single[ phase ];
	let still = false;
	// Which way it will drift is settled first, so that where it is put can allow for where it will be.
	let drift = Math.sign( windAt( run.plan.wind, anchor.x, WORLD.height, run.time ).x ) * between( roll(), RING.drift );
	const taught = run.lessons && ! SIM.lessonless;
	if ( run.sets < RING.lessons && taught ) {
		// The first three: beside the kite, then across, then up. Big, in no hurry, and they stay where they are put.
		const side = roll() < 0.5 ? -1 : 1;
		const lesson = [ { x: 90 + side * 36, y: 96 }, { x: 90 - side * 42, y: 84 }, { x: 90 + side * 22, y: 58 } ][ run.sets ];
		rings = [ { ...lesson, radius: RING.radius[ 0 ] + 1 } ];
		life = RING.lessonLife;
		still = true;
	} else {
		const chance = roll();
		const singles = RING.singles[ phase ];
		const arcs = singles + ( 1 - singles ) * RING.hooks[ phase ];
		// A plain ring or two first, then chains: hooks first, then ones that climb, then ones that weave.
		const plain = taught ? RING.lessons + 2 : 1;
		kind = run.sets < plain || chance < singles ? 'single' : chance < arcs ? 'arc' : phase === 2 && roll() < 0.6 ? 'wave' : 'rise';
		// Late in the day, once, while there is light enough to fly it: the long last curve.
		// Missed, it is dealt once more, shorter, if there is light enough for it.
		// A kite that has been kept low is offered chains at its own height that do not climb: flying low is a smaller game, not a broken one.
		const low = run.height > RING.low.y;
		// Its last curve is laid low too: the low sky is a thin strip, so it is shorter and closer strung, from one side
		// across to the other. A kite a little higher is dealt the long curve if there is room for it, and this one if not.
		const lowly = SIM.lofty ? null : RING.finale.low;
		const finaleCount = () => ( run.again ? RING.finale.again : close ? lowly.count : RING.finale.count );
		// The second is given what light is left, down to RING.finale.least seconds.
		const finale = ! SIM.dusk && ! run.finaled && phase === 2 && run.time >= RING.finale.at && run.time + ( run.again ? RING.finale.least : RING.chain[ 2 ][ 0 ] + RING.chain[ 2 ][ 1 ] * ( low && lowly ? lowly.count : RING.finale.count )[ 1 ] ) < DAY.length - 0.5;
		// Just before it, only single rings: nothing long is still out when it is due.
		kind = finale ? 'finale' : ! run.finaled && phase === 2 && run.time >= RING.finale.at - 6 ? 'single' : kind;
		kind = low && kind === 'rise' ? 'arc' : kind;
		let close = Boolean( finale && low && lowly );
		const kept = () => low || close;
		const wide = () => ( close ? lowly.band : low ? RING.low.band : RING.band );
		// And nothing higher in the sky than a little above it. The low curve of a kite that was not flown low goes over it.
		const top = () => ( close && ! low ? Math.min( RING.low.top, run.height - lowly.over ) : RING.low.top );
		const under = ( spot ) => ! kept() || spot.y >= top();
		const reach = clamp( run.line + between( roll(), kept() ? [ -8, 8 ] : [ -20, 20 ] ), ZONE.least + 4, ZONE.most - 4 );
		if ( kind !== 'single' ) {
			// The long last curve is tried first; a kite it cannot be laid for is dealt the low one.
			for ( let pass = 0; pass < 2 && ! rings && ( pass === 0 || ( finale && lowly && ! close && ! run.again ) ); pass++ ) {
			close ||= pass === 1;
			const [ least, most ] = finale ? finaleCount() : RING.count[ phase ];
			const band = wide();
			const [ spacing, apart ] = close ? [ lowly.spacing, lowly.apart ] : [ RING.spacing[ phase ], RING.apart ];
			// A chain is a path: each ring a stride on from the last, turning as it goes, so that it has to be flown
			// with both hands of the kite, across and up and down. It is laid so that the way from the kite to its
			// nearer end crosses none of its other rings: it is flown from one end to the other, never from the middle.
			for ( let tries = 0; tries < 600 && ! rings; tries++ ) {
				const count = Math.max( finale ? Math.min( close ? lowly.least : 5, least ) : 3, Math.round( between( roll(), [ least, most ] ) ) - Math.floor( tries / 200 ) );
				const lasts = RING.chain[ phase ][ 0 ] + RING.chain[ phase ][ 1 ] * count;
				const made = [ place( clamp( reach + between( roll(), [ -band, band ] ), ZONE.least, ZONE.most ), between( roll(), [ -0.7, 0.7 ] ) ) ];
				// A hook keeps turning one way, a climb goes up or down in short tacks, a weave swings from side to side.
				// A long one sets off towards the middle of the sky, where there is room for all of it.
				const inward = Math.atan2( close ? 0 : 75 - made[ 0 ].y, WORLD.width / 2 - made[ 0 ].x ) + between( roll(), [ -0.9, 0.9 ] );
				let heading = kind === 'rise' ? ( roll() < 0.5 ? -1 : 1 ) * between( roll(), [ 0.9, 1.4 ] ) + ( roll() < 0.5 ? 0 : Math.PI ) : count >= 5 ? inward : roll() * Math.PI * 2;
				let turn = ( roll() < 0.5 ? -1 : 1 ) * between( roll(), { arc: [ 0.5, 0.9 ], rise: [ 0.5, 0.8 ], wave: [ 0.9, 1.4 ], finale: [ 0.12, 0.32 ] }[ kind ] );
				// It winds, but it keeps to the height the kite is flying at, give or take: how high to fly is the player's choice.
				const ok = ( spot, from ) => flyable( spot.x, spot.y, 0, phase ) && Math.abs( far( spot, anchor ) - reach ) <= band && under( spot ) && ! crowded( run, spot, lasts ) && ( SIM.perch || ! ( perched( run, spot, lasts, drift, from ) || perched( run, spot, lasts, 0 ) ) );
				if ( ! ok( made[ 0 ] ) ) {
					continue;
				}
				for ( let index = 1; index < count && made.length === index; index++ ) {
					const stride = between( roll(), spacing );
					const last = made[ index - 1 ];
					// The stride goes the way the curve asks if there is sky that way, and bends as little as it must if not.
					for ( const bend of [ 0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2 ] ) {
						const spot = { x: last.x + stride * Math.cos( heading + bend ), y: last.y + stride * Math.sin( heading + bend ) };
						if ( ok( spot, last ) && made.every( ( other ) => far( spot, other ) >= apart ) ) {
							made.push( spot );
							heading += bend;
							break;
						}
					}
					heading += turn;
					turn = kind === 'arc' || kind === 'finale' ? turn : -turn;
				}
				if ( made.length < count ) {
					continue;
				}
				const near = far( made[ 0 ], kite ) <= far( made[ count - 1 ], kite ) ? 0 : count - 1;
				// The low curve crosses the whole strip, so the kite may be under the middle of it: all that is asked is that it is in none of its rings.
				const flows = close ? made.every( ( spot ) => far( spot, kite ) >= lowly.clear ) : made.every( ( spot, index ) => index === near || ( toLine( spot, kite, made[ near ] ) >= RING.radius[ phase ] + 7 && far( spot, kite ) >= far( made[ near ], kite ) + 4 ) );
				if ( far( made[ near ], kite ) >= 20 && far( made[ near ], kite ) <= ( finale ? 100 : 80 ) && ( flows || SIM.thin ) ) {
					rings = made.map( ( spot ) => ( { ...spot, radius: size( spot.y, true ) } ) );
					life = finale && run.again ? clamp( DAY.length - 0.5 - run.time, RING.finale.least, lasts ) : lasts;
				}
			}
			}
			if ( ! rings ) {
				kind = 'single';
			} else if ( finale ) {
				run.finaled = true;
				lastLight( run );
			}
		}
		const ok = ( spot ) => flyable( spot.x, spot.y, 0, phase ) && under( spot ) && ! crowded( run, spot, life ) && ( SIM.perch || ! ( perched( run, spot, life, drift ) || perched( run, spot, life, 0 ) ) );
		for ( let tries = 0; tries < 90 && ! rings; tries++ ) {
			// Near the height the kite is at if there is room there; anywhere it can be flown if not.
			const spot = place( tries > 45 ? between( roll(), [ ZONE.least, ZONE.most ] ) : reach + ( tries > 20 ? between( roll(), [ -30, 30 ] ) : 0 ), between( roll(), [ -1, 1 ] ) );
			if ( ok( spot ) && far( spot, kite ) >= 32 && far( spot, kite ) <= ( tries > 20 ? 400 : 90 ) ) {
				rings = [ { ...spot, radius: size( spot.y, false ) } ];
			}
		}
		// Nowhere the dice fell would do: the whole of the sky is gone over, nearest the kite's height first.
		for ( let step = 0; step < 14 && ! rings; step++ ) {
			for ( const line of [ reach + step * 8, reach - step * 8 ] ) {
				for ( let angle = -0.66; angle <= 0.67 && ! rings && line >= ZONE.least && line <= ZONE.most; angle += 0.11 ) {
					const spot = place( line, angle );
					if ( ok( spot ) && far( spot, kite ) >= 24 ) {
						rings = [ { ...spot, radius: size( spot.y, false ) } ];
					}
				}
			}
		}
		if ( ! rings ) {
			// The whole sky is taken: the rings wait a moment for it to clear.
			run.nextSet = run.time + 0.25;
			return true;
		}
	}
	// No ring is cut off by sundown. A set that could not be flown out before the light goes is not dealt; if
	// there is still room for one quick ring, the day ends on that.
	if ( run.time + life > DAY.length - 0.5 && ! SIM.late ) {
		const left = DAY.length - 0.5 - run.time;
		if ( left < 2.5 ) {
			return false;
		}
		rings = [ rings[ 0 ] ];
		kind = 'single';
		life = left;
	}
	// It drifts with the wind the afternoon leans on, if there is room for it to.
	if ( still ) {
		drift = 0;
	} else if ( ! stays( rings, drift, life, phase ) ) {
		drift = 0;
	}
	if ( SIM.hurry ) {
		life = 0.8;
	}
	run.set = { id: run.sets, kind: rings.length > 1 ? kind : 'single', rings: rings.map( ( ring, index ) => ( { ...ring, index, got: false } ) ), drift, life, left: life, born: run.time, got: 0, hurt: false, nearest: Infinity };
	run.sets++;
	run.stats.sets++;
	run.stats.phases[ phase ].sets++;
	if ( rings.length > 1 ) {
		run.stats.chains++;
	}
	run.events.push( { type: 'set', kind: run.set.kind, count: rings.length, id: run.set.id, life, rings: run.set.rings.map( ( ring ) => ( { x: ring.x, y: ring.y, radius: ring.radius } ) ) } );
	return true;
}

function rings( run ) {
	const { kite, set } = run;
	const waiting = lulled( run ) && ! SIM.crowd;
	if ( ! set ) {
		if ( run.time >= run.nextSet && ! waiting && ! run.dealt && ! deal( run ) ) {
			// The day's last set has been flown.
			run.dealt = true;
		}
	} else {
		// A cloud that begins to flicker over a ring takes the ring with it: nothing to fly through is ever left
		// in a strike's reach. It costs nothing.
		for ( const storm of run.plan.storms ) {
			const strike = storm.strikes.find( ( each ) => run.time >= each.at && run.time < each.end );
			if ( strike && ! SIM.perch && ! TEST.ghost ) {
				const before = set.rings.length;
				const taken = set.rings.filter( ( ring ) => ! ring.got && ( struck( storm, strike.at, ring.x, ring.y, 6 ) || struck( storm, strike.hit, ring.x, ring.y, 6 ) ) );
				set.rings = set.rings.filter( ( ring ) => ! taken.includes( ring ) );
				if ( set.rings.length < before ) {
					// It costs nothing: not the multiplier, not the chain, not the clean sweep of what is left.
					run.stats.blown += before - set.rings.length;
					set.hurt ||= SIM.grudge;
					run.events.push( { type: 'taken', rings: taken.map( ( ring ) => ( { x: ring.x, y: ring.y } ) ) } );
				}
			}
		}
		if ( set.rings.length === 0 ) {
			// Every ring of it went: the next set comes as if this one had not been.
			run.set = null;
			run.nextSet = run.time + RING.gap[ run.phase ];
			return;
		}
		const flying = kite.tumble <= 0 && kite.down <= 0;
		if ( ! waiting && flying ) {
			// The clock of a set only runs while the kite can be flown at it.
			set.left -= STEP;
			for ( const ring of set.rings ) {
				ring.x += set.drift * STEP;
			}
		}
		for ( const ring of set.rings ) {
			set.nearest = ring.got ? set.nearest : Math.min( set.nearest, far( kite, ring ) );
			if ( ! ring.got && flying && far( kite, ring ) <= ( SIM.grabby ? 999 : ring.radius - RING.inside ) ) {
				ring.got = true;
				set.got++;
				// Paid at the multiplier there is now: after a hit, at what the hit left.
				const paid = times( Math.max( run.streak, run.echo || 0 ), run.phase );
				run.echo = 0;
				const light = run.light ? DAY.light.worth : 1;
				const worth = SIM.handout ? 0 : SCORE.ring * ( SIM.flat ? 1 : band( ring.y ) ) * paid * light;
				run.streak = SIM.bank ? run.streak + SCORE.gain[ run.phase ] : gained( run.streak, run.phase );
				run.stats.top = Math.max( run.stats.top, times( run.streak, run.phase ) );
				run.chain++;
				run.tail++;
				run.longest = Math.max( run.longest, run.chain );
				run.score += worth;
				run.stats.rings++;
				run.stats.phases[ run.phase ].rings++;
				run.stats.phases[ run.phase ].score += worth;
				run.events.push( { type: 'ring', x: ring.x, y: ring.y, index: ring.index, worth, times: paid, light, chain: run.chain, got: set.got, of: set.rings.length, band: band( ring.y ) } );
			}
		}
		if ( set.got === set.rings.length ) {
			if ( set.rings.length > 1 ) {
				// For each ring of it, as many times over as that ring was worth: a chain flown high is worth the most.
				const bonus = SIM.blunt ? 0 : SCORE.sweep * set.rings.reduce( ( sum, ring ) => sum + ( SIM.flat ? 1 : band( ring.y ) ), 0 ) * times( run.streak, run.phase ) * ( run.light ? DAY.light.worth : 1 );
				run.score += bonus;
				run.stats.sweeps++;
				run.stats.bestSweep = Math.max( run.stats.bestSweep, set.rings.length );
				run.stats.clean += set.hurt ? 0 : 1;
				run.stats.phases[ run.phase ].score += bonus;
				run.events.push( { type: 'sweep', worth: bonus, count: set.rings.length, x: kite.x, y: kite.y, clean: ! set.hurt, rings: set.rings.map( ( ring ) => ( { x: ring.x, y: ring.y, index: ring.index } ) ) } );
				}
				run.set = null;
				run.nextSet = run.time + ( SIM.dry ? 9 : set.rings.length > 1 ? RING.swept : RING.gap[ run.phase ] );
		} else if ( set.left <= 0 && set.kind === 'finale' && ! run.again && set.got < set.rings.length ) {
			// The last long curve, missed: one more chance at a shorter one, if the light allows. Not charged as a miss.
			run.again = true;
			run.finaled = false;
			run.chain = 0;
			run.events.push( { type: 'letgo', was: times( run.streak, run.phase ), now: times( run.streak, run.phase ), tail: run.tail, again: true } );
			run.set = null;
			run.nextSet = run.time + RING.gap[ run.phase ];
		} else if ( set.left <= 0 && set.got === 0 && ( set.nearest > RING.letGo || set.kind === 'finale' ) && ! SIM.grudging ) {
			// Never gone near, or the second last curve with none of it flown: let go. It ends the run of rings and costs nothing else, and nothing is said of it.
			run.chain = 0;
			run.stats.letGo++;
			run.events.push( { type: 'letgo', was: times( run.streak, run.phase ), now: times( run.streak, run.phase ), tail: run.tail } );
			run.set = null;
			run.nextSet = run.time + ( SIM.dry ? 9 : RING.gap[ run.phase ] );
		} else if ( set.left <= 0 ) {
			// A miss takes the multiplier down a step, never more, and ends the chain.
			const was = times( run.streak, run.phase );
			run.streak = SIM.sticky ? run.streak : SIM.harsh ? 0 : afterMiss( run.streak, run.phase );
			run.chain = 0;
			// The tail is kept: only a hit shakes it.
			run.tail = SIM.shear ? 0 : run.tail;
			run.stats.missed++;
			run.stats.phases[ run.phase ].missed++;
			run.events.push( { type: 'miss', lost: set.rings.length - set.got, was, now: times( run.streak, run.phase ), tail: run.tail, nearest: set.got ? 0 : set.nearest } );
			run.set = null;
			run.nextSet = run.time + ( SIM.dry ? 9 : RING.gap[ run.phase ] );
		}
	}

	// When the wind drops a ribbon is hung beside the kite, a little way up along its line: reel in, steer to it.
	const lull = run.plan.wind.lulls.find( ( each ) => run.time >= each.start && run.time < each.end );
	if ( lull && ! run.ribbon && run.lullRibbon !== lull.at && kite.down <= 0 && kite.tumble <= 0 && ! SIM.crowd && ! SIM.windless ) {
		run.lullRibbon = lull.at;
		const line = far( kite, anchor );
		const angle = Math.atan2( kite.x - anchor.x, anchor.y - kite.y );
		const turn = RIBBON.lull / line;
		// Up the line towards the top of the sky; from near the top, over it to one side or the other.
		const toward = Math.abs( angle ) > turn * 1.2 ? angle - Math.sign( angle ) * turn : angle + ( run.roll() < 0.5 ? -turn : turn );
		const spot = { x: anchor.x + line * Math.sin( toward ), y: anchor.y - line * Math.cos( toward ) };
		if ( flyable( spot.x, spot.y ) && ! crowded( run, spot, RIBBON.life ) ) {
			run.ribbon = { ...spot, left: lull.end - run.time + 1, lull: true };
			run.events.push( { type: 'ribboned', lull: true } );
		}
	}

	// A ribbon now and then, a little higher than the kite is flying: worth the climb, and nothing lost if it is left.
	if ( ! run.ribbon ) {
		if ( run.time >= run.nextRibbon && ! waiting && run.time < DAY.length - RIBBON.life ) {
			for ( let tries = 0; tries < 30 && ! run.ribbon; tries++ ) {
				const line = clamp( run.line + between( run.roll(), [ 8, 44 ] ), ZONE.least, ZONE.most );
				const angle = between( run.roll(), [ -0.9, 0.9 ] );
				const spot = { x: anchor.x + line * Math.sin( angle ), y: anchor.y - line * Math.cos( angle ) };
				if ( flyable( spot.x, spot.y ) && ! crowded( run, spot, RIBBON.life ) && far( spot, kite ) >= 36 ) {
					run.ribbon = { ...spot, left: RIBBON.life };
					run.events.push( { type: 'ribboned' } );
				}
			}
			run.nextRibbon = run.time + between( run.roll(), RIBBON.every );
		}
	} else {
		if ( ! waiting || run.ribbon.lull ) {
			run.ribbon.left -= STEP;
		}
		if ( kite.tumble <= 0 && kite.down <= 0 && far( kite, run.ribbon ) <= RIBBON.radius ) {
			const worth = SCORE.ribbon * times( run.streak, run.phase );
			run.streak = gained( run.streak, run.phase );
			run.tail++;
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
	if ( run.time >= DAY.light.at ) {
		lastLight( run );
	}
	fly( run );
	run.height += ( run.kite.y - run.height ) * ( STEP / RING.low.for );
	news( run );
	meet( run );
	if ( ! run.over ) {
		rings( run );
	}
	// The sun goes down on time, unless a set of rings is still out: it is given a few seconds more.
	if ( ! run.over && run.time >= DAY.length && ( ! run.set || run.time >= DAY.length + 4 ) && ! SIM.endless ) {
		run.over = true;
		run.ended = 'sundown';
		// Every heart brought home is worth a tenth of the day's score again.
		run.home = SIM.homeless ? 0 : homeBonus( run.score, run.hearts );
		run.score += run.home;
		run.events.push( { type: 'home', worth: run.home, hearts: run.hearts } );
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
				const at = birdAt( flight, bird, Math.max( time, flight.enter ) );
				birds.push( { id: flight.id, dir: flight.dir, speed: flight.speed, in: Math.max( 0, flight.enter - time ), ...at, mark: run.marks[ `${ flight.id }/${ flight.each.indexOf( bird ) }` ] !== undefined } );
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
		times: times( run.streak, run.phase ),
		chain: run.chain,
		tail: run.tail,
		light: run.light,
		kite: { x: kite.x, y: kite.y, vx: kite.vx, vy: kite.vy, tumble: kite.tumble, safe: kite.safe, taut: kite.taut, tension: kite.tension, pull: kite.pull, down: kite.down },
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
