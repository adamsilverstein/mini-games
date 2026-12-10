/**
 * Players made of numbers, for the fairness check, for ?autoplay=1 and for
 * the robot that flies the real page.
 *
 * A bot sees only what look() gives it, which is what is on the screen:
 * where the kite and the aim are, the rings, the hazards from the moment
 * each is announced, and the wind's warnings. It flies by moving the aim,
 * as a thumb does, no faster than a hand can, and it is a model of a
 * person:
 *
 *   react   seconds before it acts on anything new: a ring, a warning
 *   hand    the fastest it moves the aim, in units a second
 *   noise   how far off its idea of where a ring is, in units
 *   lead    how well it leans the aim past the kite to hold it in a wind
 *   read    how much of the wind it leans into before it is blown: 1 reads the streaks and the leaves
 *           and has the aim over by all the wind will ask for; 0 waits to be pushed
 *   notice  how often it sees a hazard's warning at all
 *   margin  how wide a berth it gives a hazard, in units
 *   home    the height it likes to fly at, in units from the top
 *   ceiling the height it will not fly above: a ring higher than that is let go
 *   pull    how fast it reels in when the wind drops, and `late`, how long it dithers first
 *   reel    false for a player who steers and never touches the line
 *   rings   false for a player who only keeps the kite safe
 *   fearless true for one that takes no notice of anything that can hurt it: only for skies with nothing in them
 *
 * The profiles are assumptions about people, not measurements of them.
 */

import { STEP, WORLD, AIM, KITE, STORM, RIVAL, BIRD, TREES, rng, clamp } from './rules.js';
import { aloft } from './plan.js';
import { look, steer, toLine } from './sim.js';

const AVERAGE = { react: 0.42, hand: 170, noise: 6.5, lead: 0.8, read: 0.55, notice: 0.9, margin: 5, home: 84, pull: 30, late: 0.15, reel: true, rings: true, ribbons: true };
const SHARP = { react: 0.24, hand: 250, noise: 2.5, lead: 1.6, read: 0.9, notice: 0.99, margin: 7, home: 68, pull: 36, late: 0, reel: true, rings: true, ribbons: true };

export const PROFILES = {
	// Never touches the screen.
	never: { hands: false },
	// Slow to see things, unsure hands, and a guess at where the ring is.
	sloppy: { react: 0.65, hand: 120, noise: 11, lead: 0.4, read: 0.15, notice: 0.72, margin: 3, home: 96, pull: 22, late: 0.6, reel: true, rings: true, ribbons: false },
	// The player the game is built around.
	average: { ...AVERAGE },
	// Quick eyes, quick hands, and holds the kite where it wants it.
	sharp: { ...SHARP },
	// An average player who keeps the kite low, where it is quiet.
	timid: { ...AVERAGE, home: 124 },
	// One who keeps it low and never takes it up for a ring: the smaller game flying low must still be.
	lowly: { ...AVERAGE, home: 124, ceiling: 85 },
	// An average player who flies high, just under where the storm clouds drift.
	bold: { ...AVERAGE, home: 46 },
	// Ordinary reactions and nothing on its mind but keeping the kite whole: what every hazard must allow.
	careful: { ...SHARP, react: 0.4, hand: 200, notice: 1, noise: 0, margin: 11, home: 90, rings: false, ribbons: false },
	// A sharp player's eyes and hands, but the aim is parked on each ring and left there: no leaning into the wind.
	parker: { ...SHARP, noise: 0, lead: 0, read: 0 },
	// An average player who steers and never touches the line.
	drifter: { ...AVERAGE, reel: false },
	// Sees everything at once and never fumbles: what every chain of rings must allow. It is flown
	// through a sky with nothing in it but the wind, so it takes no notice of birds and clouds.
	ace: { ...SHARP, react: 0.08, hand: 300, noise: 0, notice: 1, lead: 2.2, fearless: true },
};

const { anchor } = WORLD;
const far = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y );

/**
 * @param {string|Object} profile A name from PROFILES, or a profile.
 * @param {number}        seed
 * @return {Object} The bot.
 */
export function createBot( profile, seed = 1 ) {
	return {
		profile: typeof profile === 'string' ? PROFILES[ profile ] : profile,
		roll: rng( ( seed * 2654435761 + 99 ) >>> 0 ),
		// What it has seen announced, and when.
		seen: new Map(),
		// The ring it is after, how far off it thinks it is, and how far it is leaning the aim past it.
		target: '',
		bias: { x: 0, y: 0 },
		lean: 0,
		// Where it wants the aim, and how fast it is reeling in.
		want: { ...AIM.start },
		pull: 0,
		thought: -1,
		tick: 0,
	};
}

/** Whether the bot knows of a thing yet: it was noticed, and long enough ago to act on. */
function knows( bot, key, time, extra = 0, plain = false ) {
	let entry = bot.seen.get( key );
	if ( ! entry ) {
		// What is plain to see, a ring or the wind dropping, is missed half as often as a warning at the edge.
		entry = { at: time, heeded: bot.roll() < ( plain ? ( 1 + bot.profile.notice ) / 2 : bot.profile.notice ) };
		bot.seen.set( key, entry );
	}
	return entry.heeded && time >= entry.at + bot.profile.react + extra;
}

/** Whether a place is one the bot would keep the kite out of, by what it knows. */
function danger( bot, view, spot, known ) {
	const { margin } = bot.profile;
	for ( const tree of TREES ) {
		if ( far( spot, tree ) < tree.radius + 2 + margin ) {
			return true;
		}
	}
	for ( const bird of known.birds ) {
		// Everywhere it will be in the next second and a half.
		const ahead = bird.x + bird.dir * bird.speed * Math.max( 0, 1.5 - bird.in );
		const low = Math.min( bird.x, ahead ) - 8 - margin;
		const high = Math.max( bird.x, ahead ) + 8 + margin;
		if ( Math.abs( spot.y - bird.y ) < BIRD.radius + KITE.radius + margin && spot.x > low && spot.x < high ) {
			return true;
		}
	}
	for ( const storm of known.storms ) {
		const inCloud = Math.abs( spot.x - storm.x ) < STORM.width / 2 + 3 + margin && Math.abs( spot.y - storm.y ) < STORM.height / 2 + 3 + margin;
		const inBolt = Math.abs( spot.x - storm.bolt ) < STORM.bolt.half + 3 + margin && spot.y > storm.y && spot.y < storm.y + STORM.height / 2 + STORM.bolt.reach + margin;
		if ( inCloud || inBolt ) {
			return true;
		}
	}
	for ( const rival of known.rivals ) {
		// It wanders, so it is given room to.
		if ( far( spot, rival ) < RIVAL.radius + KITE.radius + 10 + margin || toLine( spot, rival.anchor, rival ) < RIVAL.line + 4 + margin || toLine( rival, anchor, spot ) < RIVAL.line + 9 + margin ) {
			return true;
		}
	}
	return false;
}

/**
 * Decides where the aim should be, from what can be seen.
 *
 * @param {Object} bot
 * @param {Object} view From look().
 * @return {{x: number, y: number, pull: number}} Where it wants the aim,
 * and how fast it wants to reel in, in units a second.
 */
export function decide( bot, view ) {
	const { profile } = bot;
	const { kite, time } = view;
	const since = bot.thought < 0 ? STEP : Math.max( STEP, time - bot.thought );
	bot.thought = time;

	const known = profile.fearless ? { birds: [], storms: [], rivals: [] } : {
		birds: view.birds.filter( ( bird ) => knows( bot, `bird ${ bird.id }`, time ) ),
		storms: view.storms.filter( ( storm ) => storm.state !== 'idle' && knows( bot, `storm ${ storm.id } ${ storm.hit.toFixed( 1 ) }`, time ) ),
		rivals: view.rivals.filter( ( rival ) => knows( bot, `rival ${ rival.id }`, time ) ),
	};
	const risky = ( spot ) => danger( bot, view, spot, known );

	// What it is flying at: the nearest end of the set, a ribbon that is close, or the height it likes.
	let goal = { x: anchor.x, y: profile.home };
	let name = 'home';
	if ( profile.rings && view.set && knows( bot, `set ${ view.set.id }`, time, 0, true ) ) {
		const rings = view.set.rings;
		// Once a chain is begun it is flown on from the ring just taken, not back to whichever end is nearer.
		if ( bot.chain !== view.set.id ) {
			bot.chain = view.set.id;
			bot.left = rings.map( ( ring ) => ring.index );
			bot.last = null;
		}
		const gone = bot.left.filter( ( index ) => ! rings.some( ( ring ) => ring.index === index ) );
		if ( gone.length ) {
			bot.last = gone[ gone.length - 1 ];
			bot.left = rings.map( ( ring ) => ring.index );
		}
		const next = bot.last === null ? null : rings.slice().sort( ( a, b ) => Math.abs( a.index - bot.last ) - Math.abs( b.index - bot.last ) )[ 0 ];
		const ends = ( next ? [ next, rings[ 0 ], rings[ rings.length - 1 ] ] : [ rings[ 0 ], rings[ rings.length - 1 ] ] ).filter( ( ring ) => ring && ! risky( ring ) && ring.y >= ( profile.ceiling || 0 ) );
		const ring = next && ends[ 0 ] === next ? next : ends.sort( ( a, b ) => far( a, kite ) - far( b, kite ) )[ 0 ];
		if ( ring ) {
			goal = { x: ring.x, y: ring.y };
			name = `ring ${ ring.index }`;
		}
	}
	if ( profile.ribbons && view.ribbon && ! risky( view.ribbon ) && ( name === 'home' || far( view.ribbon, kite ) < 26 ) ) {
		goal = { x: view.ribbon.x, y: view.ribbon.y };
		name = 'ribbon';
	}
	if ( name !== bot.target ) {
		bot.target = name;
		const wide = () => ( bot.roll() + bot.roll() + bot.roll() - 1.5 ) * 1.2 * profile.noise;
		bot.bias = name === 'home' ? { x: 0, y: 0 } : { x: wide(), y: wide() };
	}
	goal = { x: goal.x + bot.bias.x, y: goal.y + bot.bias.y };
	if ( ! profile.reel ) {
		goal.y = kite.y;
	}

	// Out of harm's way first. If the kite is somewhere it should not be, the nearest safe place; if
	// the way to the goal is not clear, it waits where it is.
	let urgent = false;
	// Where the kite will be in a third of a second if nothing is done: it does not stop when the hand does.
	const soon = { x: kite.x + kite.vx * 0.33, y: kite.y + kite.vy * 0.33 };
	if ( kite.tumble <= 0 && ( risky( kite ) || risky( soon ) ) ) {
		let best = null;
		for ( const reach of [ 14, 26, 40, 60 ] ) {
			for ( let turn = 0; turn < 12; turn++ ) {
				const spot = { x: clamp( kite.x + reach * Math.cos( ( turn * Math.PI ) / 6 ), 12, WORLD.width - 12 ), y: clamp( kite.y + reach * Math.sin( ( turn * Math.PI ) / 6 ), 10, WORLD.height - 20 ) };
				const cost = far( spot, kite ) + 0.15 * far( spot, goal );
				if ( ! risky( spot ) && far( spot, anchor ) > 88 && ( ! best || cost < best.cost ) ) {
					best = { spot, cost };
				}
			}
			if ( best ) {
				break;
			}
		}
		if ( best ) {
			goal = best.spot;
			urgent = true;
			bot.lean *= 0.5;
		}
	} else if ( risky( goal ) || risky( { x: ( goal.x + kite.x ) / 2, y: ( goal.y + kite.y ) / 2 } ) || risky( { x: goal.x * 0.75 + kite.x * 0.25, y: goal.y * 0.75 + kite.y * 0.25 } ) ) {
		goal = { x: kite.x, y: kite.y };
		name = 'wait';
	}

	// The wind dropping: reel in, and keep reeling until it is back. Reeling brings the kite down, so
	// it is brought in over the hill as it comes, away from the trees.
	const lull = view.lull && profile.reel && knows( bot, `lull ${ Math.round( time + view.lull.left ) }`, time, profile.late, true );
	if ( lull && ! urgent ) {
		goal.x = anchor.x + clamp( goal.x - anchor.x, -30, 30 );
	}

	// It leans the aim past the goal by as much as the kite keeps falling short, as a hand learns to.
	// Only once the kite is nearly there: on the way across, leaning further only throws it past.
	if ( ( name.startsWith( 'ring' ) || name === 'ribbon' || urgent ) && Math.abs( goal.x - kite.x ) < 24 ) {
		bot.lean = clamp( bot.lean + clamp( goal.x - kite.x, -18, 18 ) * profile.lead * since, -60, 60 );
	} else if ( name.startsWith( 'ring' ) || name === 'ribbon' ) {
		bot.lean *= Math.exp( -since / 2 );
	} else {
		bot.lean *= Math.exp( -since / 0.8 );
	}
	// And it leans into the wind it can see: what the leaves round the kite are doing now, and a gust whose
	// front is nearly on it.
	let blow = view.wind.x;
	for ( const gust of view.gusts ) {
		const gap = ( kite.x - gust.front ) * gust.dir;
		if ( gust.blowing && gap > 0 && gap < 40 ) {
			blow += gust.dir * gust.strength * aloft( kite.y );
		}
	}
	const into = name === 'home' && ! urgent ? 0 : ( -( profile.read || 0 ) * blow * KITE.wind ) / KITE.steer;
	const x = clamp( goal.x + bot.lean + into, AIM.left - AIM.over, AIM.right + AIM.over );
	// The aim that lets out as much line as the goal is far from the hand.
	const line = far( goal, anchor );
	const across = clamp( clamp( x, AIM.left, AIM.right ) - anchor.x, -line + 1, line - 1 );
	const y = clamp( anchor.y - Math.sqrt( line * line - across * across ), AIM.top, AIM.bottom );

	bot.pull = lull ? profile.pull : 0;
	bot.want = { x, y };
	return { x, y, pull: bot.pull };
}

/**
 * Flies one step of a run: looks now and then, as eyes do, and moves the aim
 * towards where it wants it, no faster than its hand.
 *
 * @param {Object} bot
 * @param {Object} run
 */
export function drive( bot, run ) {
	if ( bot.profile.hands === false ) {
		return;
	}
	if ( bot.tick++ % 3 === 0 ) {
		decide( bot, look( run ) );
	}
	const most = bot.profile.hand * STEP;
	const dx = clamp( bot.want.x - run.aim.x, -most, most );
	// While it reels in for a lull the line is all it thinks of.
	const dy = ! bot.profile.reel ? 0 : bot.pull > 0 ? bot.pull * STEP : clamp( bot.want.y - run.aim.y, -most, most );
	steer( run, dx, dy );
}
