/**
 * Players made of numbers, for the fairness check and for ?autoplay=1.
 *
 * A bot sees only what a person could: a junction's signs once its gantry is
 * in view and the train is not in a tunnel, and then only after a reaction
 * time. It taps the two halves of the screen like anyone else, one notch at
 * a time, and may only start on a junction a beat after it becomes the next
 * one. Some bots also tap a junction directly to set it ahead of time.
 *
 * The profiles are assumptions about people, not measurements of them.
 */

import { VIEW, REACTION, rng } from './rules.js';
import { readable, tapSide, tapAhead } from './sim.js';

export const PROFILES = {
	// Never touches the screen.
	never: { taps: false },
	// Slow and scattered: reads late, misreads now and then, fumbles taps, chases every rich station.
	sloppy: { react: 0.85, spread: 0.4, misread: 0.05, slip: 0.06, forget: 0.3, nerve: 0.6, direct: false },
	// The player the game is built around.
	average: { react: REACTION, spread: 0.3, misread: 0.006, slip: 0.015, forget: 0.08, nerve: 0.5, direct: false },
	// Quick, accurate, sets forks ahead by tapping them, and goes for nearly everything.
	sharp: { react: 0.38, spread: 0.15, misread: 0.002, slip: 0.004, forget: 0.01, nerve: 0.92, direct: true },
	// Average hands that never take a risk, and average hands that always do.
	careful: { react: REACTION, spread: 0.3, misread: 0.006, slip: 0.015, forget: 0.08, nerve: 0, direct: false },
	greedy: { react: REACTION, spread: 0.3, misread: 0.006, slip: 0.015, forget: 0.08, nerve: 1, direct: false },
	// A steady 0.6 s reaction and no mistakes: what the line must always allow.
	steady: { react: REACTION, spread: 0, misread: 0, slip: 0, forget: 0, nerve: 0, direct: false },
	bold: { react: REACTION, spread: 0, misread: 0, slip: 0, forget: 0, nerve: 1, direct: false },
	// Sharp eyes that tap for a junction the instant it becomes the next one: the engine is still on the last one's blades.
	planner: { react: 0.38, spread: 0.15, misread: 0, slip: 0, forget: 0, nerve: 0.92, direct: false, cue: 0 },
	// Average hands that tap once more "to be sure" when a lever is already hard over the way they want.
	fidget: { react: REACTION, spread: 0.3, misread: 0.006, slip: 0.015, forget: 0.08, nerve: 0.5, direct: false, insure: true },
	// Steady, but never takes coal: to see what the steam is worth.
	dry: { react: REACTION, spread: 0, misread: 0, slip: 0, forget: 0, nerve: 0, direct: false, coal: false },
};

// A tap takes this long after the last one.
const TAP_GAP = 0.14;
// The share of a reaction it takes to act on a junction becoming the next one.
const CUE = 0.75;

/**
 * @param {string|Object} profile A name from PROFILES, or a profile.
 * @param {number}        seed
 * @return {Object} The bot.
 */
export function createBot( profile, seed = 1 ) {
	const traits = { taps: true, coal: true, ...( typeof profile === 'string' ? PROFILES[ profile ] : profile ) };
	return {
		traits,
		random: rng( seed * 31 + 17 ),
		// Junction id to what the bot believes about it.
		seen: new Map(),
		target: -1,
		mayTapAt: 0,
		idleUntil: 0,
		wasDark: false,
	};
}

/** A reaction time: the bot's usual one, spread log-normally. */
function reaction( bot ) {
	const { react, spread } = bot.traits;
	if ( ! spread ) {
		return react;
	}
	// Two uniform rolls to a bell curve.
	const bell = Math.sqrt( -2 * Math.log( 1 - bot.random() ) ) * Math.cos( 2 * Math.PI * bot.random() );
	return react * Math.exp( spread * bell );
}

const WORTH = { buffer: -Infinity, plain: 0, crossing: 2, coal: 1 };
const CROWD = [ 0, 2.5, 5, 8 ];

/** What a sign promises, as the bot counts it. */
function worth( bot, run, sign ) {
	if ( sign.icon === 'station' ) {
		return CROWD[ sign.pips ];
	}
	if ( sign.icon === 'coal' ) {
		return bot.traits.coal ? ( run.steam < 0.5 ? 7 : 1 ) : -1;
	}
	return WORTH[ sign.icon ];
}

/** Picks the notch for a junction from what the bot believes its signs say. */
function choose( bot, run, junction, belief ) {
	const options = belief.signs.map( ( sign, way ) => {
		let value = worth( bot, run, sign );
		let risky = false;
		if ( sign.fork && value > -Infinity ) {
			const fork = junction.branches[ way ].end.junction;
			const known = fork && bot.seen.get( fork.id );
			if ( known && known.readyAt <= run.time ) {
				const subs = known.signs.map( ( sub ) => worth( bot, run, sub ) );
				value += Math.max( ...subs.filter( ( sub ) => sub > -Infinity ), 0 );
				risky = subs.some( ( sub ) => sub === -Infinity );
			} else {
				// Not read yet: it might hold anything.
				value += 3;
				risky = true;
			}
		}
		return { way, value, risky };
	} );
	const alive = options.filter( ( option ) => option.value > -Infinity );
	if ( ! alive.length ) {
		return junction.lever;
	}
	if ( ! bot.traits.coal ) {
		// Never coal, unless it is that or the buffers.
		const others = alive.filter( ( option ) => belief.signs[ option.way ].icon !== 'coal' );
		if ( others.length ) {
			return others.reduce( ( best, option ) => ( option.value > best.value ? option : best ) ).way;
		}
	}
	const calm = alive.filter( ( option ) => ! option.risky );
	const pool = belief.bold || ! calm.length ? alive : calm;
	return pool.reduce( ( best, option ) => ( option.value > best.value ? option : best ) ).way;
}

/**
 * Lets the bot look and tap. Call once a step, before advance().
 *
 * @param {Object} bot
 * @param {Object} run
 */
export function drive( bot, run ) {
	const { traits } = bot;
	if ( ! traits.taps || run.phase !== 'run' ) {
		return;
	}
	const now = run.time;

	// Read whatever signs have come into view.
	for ( const junction of run.track.junctions ) {
		if ( junction.gantryAt > run.s + VIEW.look ) {
			break;
		}
		if ( bot.seen.has( junction.id ) || ! readable( run, junction ) ) {
			continue;
		}
		const signs = junction.signs.map( ( sign ) => {
			if ( bot.random() >= traits.misread ) {
				return sign;
			}
			// A misread: a buffer taken for a station, or anything else taken for a buffer.
			return sign.icon === 'buffer' ? { icon: 'station', pips: 2, fork: false } : { icon: 'buffer', pips: 0, fork: false };
		} );
		bot.seen.set( junction.id, { readyAt: now + reaction( bot ), signs, bold: bot.random() < traits.nerve, want: null } );
	}

	// In a tunnel, what was read may slip the mind.
	if ( run.dark && ! bot.wasDark ) {
		const belief = run.next && bot.seen.get( run.next.id );
		if ( belief && bot.random() < traits.forget ) {
			belief.want = Math.floor( bot.random() * run.next.branches.length );
			belief.fixed = true;
		}
	}
	bot.wasDark = run.dark;

	const junction = run.next;
	if ( ! junction ) {
		return;
	}
	if ( junction.id !== bot.target ) {
		// A new junction is the next one: it takes a moment to turn to it.
		bot.target = junction.id;
		bot.mayTapAt = now + reaction( bot ) * ( traits.cue ?? CUE );
	}
	const belief = bot.seen.get( junction.id );
	if ( ! belief || belief.readyAt > now ) {
		return;
	}
	if ( ! belief.fixed ) {
		belief.want = choose( bot, run, junction, belief );
	}

	// Quick hands set the fork beyond this junction by tapping it.
	if ( traits.direct && now >= bot.idleUntil ) {
		const beyond = junction.branches[ belief.want ].end;
		const fork = beyond.type === 'junction' ? beyond.junction : null;
		const known = fork && bot.seen.get( fork.id );
		if ( known && known.readyAt <= now && fork.at - run.s <= VIEW.look ) {
			const want = choose( bot, run, fork, known );
			if ( fork.lever !== want ) {
				tapAhead( run, fork.id, Math.sign( want - fork.lever ) );
				bot.idleUntil = now + TAP_GAP;
				return;
			}
		}
	}

	if ( junction.lever === belief.want && traits.insure && ! belief.insured && now >= bot.mayTapAt && now >= bot.idleUntil ) {
		// One more tap the same way, if the lever is at an end.
		belief.insured = true;
		const end = belief.want === 0 ? -1 : belief.want === junction.branches.length - 1 ? 1 : 0;
		if ( end ) {
			tapSide( run, end );
			bot.idleUntil = now + TAP_GAP;
		}
		return;
	}
	if ( junction.lever === belief.want || now < bot.mayTapAt || now < bot.idleUntil ) {
		return;
	}
	const side = Math.sign( belief.want - junction.lever );
	// Close to the points, a lever that is somewhere safe is left alone rather
	// than walked through a buffer's notch with no time to finish.
	const left = ( junction.at - run.s ) / Math.max( 1, run.speed );
	const via = belief.signs[ junction.lever + side ];
	if ( via.icon === 'buffer' && belief.signs[ junction.lever ].icon !== 'buffer' && left < 0.6 ) {
		return;
	}
	if ( bot.random() < traits.slip ) {
		// A fumble: the tap does not land, and it takes a reaction to notice.
		bot.idleUntil = now + reaction( bot );
		return;
	}
	tapSide( run, side );
	if ( bot.random() < traits.slip ) {
		// A double tap, which on a three way lever goes one notch too far.
		tapSide( run, side );
		bot.idleUntil = now + reaction( bot );
		return;
	}
	bot.idleUntil = now + TAP_GAP;
}
