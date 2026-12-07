/**
 * Players made of numbers, for the fairness check and for ?autoplay=1.
 *
 * A bot sees only what look() gives it, which is what a person at the
 * counter sees: the bubble while it is open, the marks beside the customer,
 * the shelf and the box. It never reads the answer. What it boxes is what
 * it remembers of what it saw, and its memory is a model:
 *
 *   read    seconds it needs to take in each pastry; what the bubble closed
 *           on before it got there is a guess
 *   span    how many pastries it holds without trouble; each one past that
 *           makes every pastry more likely to slip (boxing backwards counts
 *           as one more, leaving one out as half a one)
 *   twist   how often it forgets to do what the customer's mark asks
 *   swap    how often it misses an item changing in the bubble
 *   keep    how well the regular's order lasts, per customer in between
 *   think   seconds before its first tap; tap: seconds between taps
 *   slip    how often a tap lands on the cell beside the one meant;
 *           notice: how often it sees that and takes the pastry back
 *   bell    whether it rings the bell on a full box, or lets the box go by
 *           itself
 *
 * The profiles are assumptions about people, not measurements of them.
 */

import { STEP, rng } from './rules.js';
import { look, pick, undo, bell } from './sim.js';

const FLAWLESS = { read: 0, span: 99, twist: 0, swap: 0, keep: 1, think: 0.5, tap: 0.4, slip: 0, notice: 1, bell: true };

export const PROFILES = {
	// Never touches the screen.
	never: { taps: false },
	// A weak memory and unsure hands.
	sloppy: { read: 0.5, span: 3.7, twist: 0.2, swap: 0.3, keep: 0.75, think: 1.1, tap: 0.75, slip: 0.05, notice: 0.5, bell: false },
	// The player the game is built around.
	average: { read: 0.38, span: 5.3, twist: 0.05, swap: 0.08, keep: 0.94, think: 0.7, tap: 0.55, slip: 0.02, notice: 0.8, bell: false },
	// A long memory, quick hands, and the bell.
	sharp: { read: 0.26, span: 6.9, twist: 0.01, swap: 0.02, keep: 0.99, think: 0.4, tap: 0.36, slip: 0.006, notice: 0.95, bell: true },
	// Forgets nothing and fumbles nothing: what every shift must allow.
	perfect: { ...FLAWLESS },
	// Forgets nothing, but takes its time over every tap and never rings the bell.
	slow: { ...FLAWLESS, think: 1.6, tap: 1.1, bell: false },
	// Forgets nothing, but boxes exactly what the bubble said, whatever the customer's mark asks.
	literal: { ...FLAWLESS, twist: 1, swap: 1 },
	// Forgets nothing in front of it, and everything about the regular.
	goldfish: { ...FLAWLESS, keep: 0 },
};

// How much likelier each pastry is to slip, for every pastry held past the span.
const OVER = 0.12;
// And how likely one is to slip anyway.
const BASE = 0.006;
// A shelf that has just changed has to be searched: this much longer on every tap, for one customer.
const SEARCH = 0.35;

/**
 * @param {string|Object} profile A name from PROFILES, or a profile.
 * @param {number}        seed
 * @return {Object} The bot.
 */
export function createBot( profile, seed = 1 ) {
	const traits = { taps: true, ...( typeof profile === 'string' ? PROFILES[ profile ] : profile ) };
	return {
		traits,
		random: rng( Math.imul( seed | 0, 31 ) + 17 ),
		index: -1,
		visit: null,
		// The regular's order as the bot last saw it, and which customer that was.
		usual: null,
		shelf: '',
		nextAt: 0,
	};
}

/** What the bot believes should go in the box, from what it saw. */
function recall( bot, seen ) {
	const { traits, random, visit } = bot;
	const any = () => seen.shelf[ Math.floor( random() * seen.shelf.length ) ];
	if ( seen.marks.includes( 'usual' ) ) {
		const between = bot.usual ? seen.index - bot.usual.at - 1 : 99;
		return bot.usual && random() < traits.keep ** Math.max( 0, between ) ? bot.usual.items.slice() : Array.from( { length: seen.slots }, any );
	}
	if ( ! visit.first ) {
		return Array.from( { length: seen.slots }, any );
	}
	// What it read: the bubble as it closed, unless it missed a change.
	const missed = random() < traits.swap;
	const source = missed ? visit.first : visit.last;
	let items = source.items.slice();
	const read = traits.read > 0 ? Math.floor( visit.shownFor / traits.read + 1e-6 ) : items.length;
	for ( let place = read; place < items.length; place++ ) {
		items[ place ] = any();
	}
	// What the mark asks.
	const heeds = random() >= traits.twist;
	const leaveOut = heeds && seen.marks.includes( 'no' ) && source.crossed >= 0;
	const backwards = heeds && seen.marks.includes( 'reverse' );
	if ( leaveOut ) {
		items.splice( source.crossed, 1 );
	}
	if ( backwards ) {
		items.reverse();
	}
	// What it kept: past its span, pastries slip out of place or turn into others.
	const load = items.length + ( backwards ? 1 : 0 ) + ( leaveOut ? 0.5 : 0 );
	const chance = Math.min( 0.9, BASE + OVER * Math.max( 0, load - traits.span ) );
	if ( traits.span < 99 ) {
		for ( let place = 0; place < items.length; place++ ) {
			if ( random() < chance ) {
				if ( random() < 0.5 && place + 1 < items.length ) {
					[ items[ place ], items[ place + 1 ] ] = [ items[ place + 1 ], items[ place ] ];
				} else {
					items[ place ] = any();
				}
			}
		}
	}
	return items;
}

/**
 * Lets the bot look, and tap if it is time to. Call once before each step.
 *
 * @param {Object} bot
 * @param {Object} run
 */
export function drive( bot, run ) {
	const { traits, random } = bot;
	if ( ! traits.taps || run.phase === 'over' ) {
		return;
	}
	const seen = look( run );
	if ( seen.index !== bot.index ) {
		bot.index = seen.index;
		const shelf = seen.shelf.join();
		bot.visit = { first: null, last: null, shownFor: 0, want: null, slipped: false, searching: Boolean( bot.shelf ) && shelf !== bot.shelf };
		bot.shelf = shelf;
	}
	const visit = bot.visit;
	if ( seen.bubble ) {
		visit.first ??= seen.bubble;
		visit.last = seen.bubble;
		visit.shownFor += STEP;
		if ( seen.marks.includes( 'regular' ) ) {
			bot.usual = { items: seen.bubble.items.slice(), at: seen.index };
		}
		return;
	}
	// A wrong box for the regular shows what the usual is: learn it again.
	if ( seen.reveal && ( seen.marks.includes( 'usual' ) || seen.marks.includes( 'regular' ) ) ) {
		bot.usual = { items: seen.reveal.slice(), at: seen.index };
	}
	if ( seen.phase !== 'fill' && seen.phase !== 'settle' ) {
		return;
	}
	if ( ! visit.want ) {
		visit.want = recall( bot, seen );
		bot.nextAt = run.time + traits.think;
		return;
	}
	if ( run.time < bot.nextAt ) {
		return;
	}
	const pace = traits.tap + ( visit.searching ? SEARCH : 0 );
	if ( visit.slipped ) {
		// It saw its own slip: the pastry goes back.
		visit.slipped = false;
		undo( run );
		bot.nextAt = run.time + pace;
		return;
	}
	if ( seen.phase === 'settle' ) {
		if ( traits.bell ) {
			bell( run );
		}
		// A regular got right is one remembered.
		if ( seen.marks.includes( 'usual' ) && bot.usual ) {
			bot.usual.at = seen.index;
		}
		bot.nextAt = Infinity;
		return;
	}
	const wanted = visit.want[ seen.box.length ];
	let cell = seen.shelf.indexOf( wanted );
	if ( cell < 0 ) {
		cell = Math.floor( random() * seen.shelf.length );
	}
	if ( random() < traits.slip ) {
		cell = ( cell + ( random() < 0.5 ? 1 : seen.shelf.length - 1 ) ) % seen.shelf.length;
		visit.slipped = random() < traits.notice;
	}
	pick( run, cell );
	bot.nextAt = run.time + pace;
}
