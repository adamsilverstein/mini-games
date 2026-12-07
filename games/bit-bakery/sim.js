/**
 * One shift at the counter, with no page in it: a seed and the player's
 * taps in, everything that happens out. It runs on a fixed step, so the
 * same seed and the same taps are the same shift anywhere, and a bot can
 * work a whole morning in Node.
 *
 * A visit goes through these phases:
 *
 *   enter    the customer steps up; any change to the shelf happens now
 *   show     the order is in the bubble
 *   fill     the bubble has closed and patience runs down; taps fill the box
 *   settle   the box is full; it is handed over after a beat, or at once on
 *            the bell, and the last pastry can still be taken back
 *   happy    the order was right: a tip, and from the regular a heart back
 *   unhappy  it was wrong, or too slow: a heart, a step off the multiplier, a
 *            shorter order next, and the right order is shown
 *   over     the shift has ended
 *
 * The shelf only ever changes as "enter" begins, and whoever finds it
 * changed gets a longer walk to the counter and asks for nothing tricky.
 */

import { STEP, SHIFT, PASTRIES, STARTERS, ORDER, BEAT, VIEW, shownLength, streakAfterMiss, viewTime, patienceTime, tipFor, streakTimes, twistLine, rng } from './rules.js';
import { createPlan, createOrder, QUEUE } from './plan.js';

/**
 * @param {Object} options
 * @param {number} options.seed
 * @param {boolean} options.coached A player's first shifts: a miss on one of the first three customers costs no heart.
 * @param {string} options.sabotage A rule to break on purpose, for the checks.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, coached = false, sabotage = '' } = {} ) {
	const run = {
		seed,
		coached,
		sabotage,
		plan: createPlan( seed, sabotage ),
		random: rng( Math.imul( seed | 0, 2654435761 ) + 99 ),
		time: 0,
		phase: 'enter',
		// Seconds left of the phase, where a phase has a length.
		clock: 0,
		index: -1,
		customer: null,
		// The bakes on the shelf, by cell: left to right, top row first.
		shelf: PASTRIES.slice( 0, STARTERS ).map( ( name, id ) => id ),
		box: [],
		// Cells tapped a moment before the bubble closed.
		held: [],
		// The cells of the shelf that have just changed.
		marked: [],
		// Only ever filled when a check breaks the rule that no tap is carried over.
		carried: [],
		hearts: SHIFT.hearts,
		tips: 0,
		// What the multiplier is counted from: orders right in a row, less a step for each miss.
		streak: 0,
		// Orders right in a row, and the most there have been.
		row: 0,
		bestRow: 0,
		// How long orders are by now, and how many more right it takes for them to grow.
		length: ORDER.first,
		need: ORDER.every,
		longest: 0,
		served: 0,
		// Hearts lost in all, and hearts the regular gave back.
		missed: 0,
		mended: 0,
		// Why the shift ended: 'closed' or 'hearts'.
		ended: '',
		// Which twists have been met, so that each is only news once.
		met: {},
		events: [],
		// One line per customer, for the checks.
		log: [],
	};
	nextCustomer( run );
	return run;
}

/** Brings the next customer to the counter. */
function nextCustomer( run ) {
	run.index++;
	const spec = run.plan.customers[ run.index % QUEUE ];
	let news = '';
	const shelfWas = run.shelf;
	if ( spec.shelf === 'expand' && run.shelf.length < PASTRIES.length ) {
		// Two more bakes, in two new cells: the six already there keep their cells and their keys.
		if ( run.sabotage === 'reflow' ) {
			const half = run.shelf.length / 2;
			run.shelf = [ ...run.shelf.slice( 0, half ), STARTERS, ...run.shelf.slice( half ), STARTERS + 1 ];
		} else {
			run.shelf = [ ...run.shelf, STARTERS, STARTERS + 1 ];
		}
		news = 'expand';
	} else if ( spec.shelf ) {
		run.shelf = run.sabotage === 'scramble' ? run.shelf.slice().reverse() : moved( run.shelf, run.random );
		news = 'shuffle';
	}
	// The cells that are new or hold another bake now: marked on the shelf until the bubble opens.
	run.marked = news && run.sabotage !== 'blank' ? run.shelf.map( ( id, cell ) => cell ).filter( ( cell ) => run.shelf[ cell ] !== shelfWas[ cell ] ) : [];
	if ( news ) {
		run.events.push( { type: 'shelf', kind: news, cells: run.marked.slice() } );
	}

	const share = run.time / SHIFT.length;
	const twists = spec.twists;
	const made = createOrder( {
		seed: run.seed,
		index: run.index,
		twists,
		length: run.sabotage === 'hard' && run.index < 3 ? 5 : shownLength( run.length, twists, Boolean( spec.shelf ) && run.sabotage !== 'full' ),
		shelf: run.shelf,
		usual: run.plan.usual,
		sabotage: run.sabotage,
	} );
	const line = twistLine( twists );
	// A twist is news the first time it is met.
	const fresh = line && ! run.met[ line ];
	if ( line ) {
		run.met[ line ] = true;
	}
	let view = viewTime( made.order.length, share, twists );
	if ( run.sabotage === 'blink' ) {
		view *= 0.2;
	}
	if ( run.sabotage === 'glance' && twists.regular ) {
		view = 1;
	}
	run.customer = {
		index: run.index,
		who: spec.who,
		twists,
		line: line || news,
		order: made.order,
		shown: made.order.slice(),
		crossed: made.crossed,
		swap: made.swap,
		swapped: false,
		answer: made.answer,
		view,
		patience: patienceTime( made.answer.length, share, twists ),
		left: 0,
		// Filled in when the visit is judged.
		right: null,
		late: false,
		tip: 0,
		startedAt: run.time,
		// How long orders were when this one was made, and whether the shelf changed for it.
		going: run.length,
		restock: Boolean( spec.shelf ),
	};
	run.customer.left = run.customer.patience;
	run.box = [];
	run.held = run.carried.splice( 0 );
	run.phase = 'enter';
	// A changed shelf is given a beat to be looked over before the bubble opens.
	run.clock = news && run.sabotage === 'rush' ? 0.2 : fresh || news ? BEAT.news : BEAT.enter;
	run.events.push( { type: 'door', who: spec.who, line: run.customer.line } );
}

/** A shelf with two or three of its bakes moved about: the rest stay where they were. */
function moved( shelf, random ) {
	const cells = shelf.map( ( id, cell ) => cell );
	for ( let index = cells.length - 1; index > 0; index-- ) {
		const other = Math.floor( random() * ( index + 1 ) );
		[ cells[ index ], cells[ other ] ] = [ cells[ other ], cells[ index ] ];
	}
	const picked = cells.slice( 0, random() < 0.5 ? 2 : 3 );
	const out = shelf.slice();
	// Each of them goes to the next one's cell, round in a ring.
	picked.forEach( ( cell, place ) => ( out[ picked[ ( place + 1 ) % picked.length ] ] = shelf[ cell ] ) );
	return out;
}

/** Judges the box and pays or takes a heart. */
function handOver( run, late = false ) {
	const customer = run.customer;
	const right = ( ! late && run.box.length === customer.answer.length && run.box.every( ( id, place ) => id === customer.answer[ place ] ) ) || ( run.sabotage === 'echo' && Boolean( customer.twists.usual ) && ! late );
	customer.right = right;
	customer.late = late;
	// What a tip is multiplied by as the box is handed over.
	const times = streakTimes( run.streak );
	if ( right ) {
		const tip = tipFor( customer.answer.length, customer.left / customer.patience, run.streak, customer.twists );
		customer.tip = tip;
		run.tips += tip;
		run.streak++;
		run.row++;
		run.bestRow = Math.max( run.bestRow, run.row );
		run.served++;
		// Orders grow by one for every few got right, up to what a bubble can show.
		run.need--;
		if ( run.need <= 0 && run.length < ORDER.most ) {
			run.length++;
			run.need = ORDER.every;
		}
		run.longest = Math.max( run.longest, customer.answer.length );
		run.phase = 'happy';
		run.clock = BEAT.happy;
		// The regular is so pleased to be remembered that a lost heart comes back.
		const mended = Boolean( customer.twists.usual ) && run.hearts < SHIFT.hearts && run.sabotage !== 'thankless';
		if ( mended ) {
			run.hearts++;
			run.mended++;
		}
		run.events.push( { type: 'paid', tip, times, next: streakTimes( run.streak ), length: customer.answer.length, mended, hearts: run.hearts } );
	} else {
		// On a player's first shifts the first three customers forgive a wrong box.
		const spared = run.coached && customer.index < ORDER.gentle && run.sabotage !== 'unspared';
		if ( ! spared ) {
			run.hearts--;
			run.missed++;
		}
		customer.spared = spared;
		run.row = 0;
		// The multiplier goes down a step, not back to one.
		run.streak = run.sabotage === 'sticky' ? run.streak : run.sabotage === 'harsh' ? 0 : streakAfterMiss( run.streak );
		if ( run.sabotage !== 'cruel' ) {
			// The next orders are one shorter, and it takes a few right for them to grow back.
			run.length = Math.max( ORDER.first, run.length - 1 );
			run.need = ORDER.regain;
		}
		run.phase = 'unhappy';
		run.clock = BEAT.unhappy;
		// The first place where the box and the order part ways.
		const at = customer.answer.findIndex( ( id, place ) => run.box[ place ] !== id );
		run.events.push( { type: 'wrong', late, at, hearts: run.hearts, spared } );
	}
	run.log.push( {
		index: customer.index,
		who: customer.who,
		twists: customer.twists,
		shown: customer.order.length,
		length: customer.answer.length,
		view: customer.view,
		patience: customer.patience,
		took: customer.patience - customer.left,
		right,
		late,
		tip: customer.tip,
		at: run.time,
		startedAt: customer.startedAt,
		shelf: run.shelf.length,
		times,
		going: customer.going,
		restock: customer.restock,
		spared: Boolean( customer.spared ),
		hearts: run.hearts,
	} );
}

/** Puts one pastry in the box. */
function put( run, cell ) {
	const pastry = run.shelf[ cell ];
	run.box.push( pastry );
	run.events.push( { type: 'pick', pastry, cell, slot: run.box.length - 1 } );
	if ( run.box.length >= run.customer.answer.length ) {
		run.phase = 'settle';
		run.clock = BEAT.settle;
		run.events.push( { type: 'full' } );
	}
}

/**
 * Moves the shift on by one step.
 *
 * @param {Object} run
 */
export function advance( run ) {
	if ( run.phase === 'over' ) {
		return;
	}
	run.time += STEP;
	const customer = run.customer;
	if ( run.phase === 'fill' ) {
		customer.left -= STEP;
		if ( customer.left <= 0 ) {
			customer.left = 0;
			handOver( run, true );
		}
		return;
	}
	run.clock -= STEP;
	if ( run.phase === 'settle' && run.sabotage === 'tick' ) {
		customer.left -= STEP;
	}
	if ( run.phase === 'show' && customer.swap && ! customer.swapped && run.clock <= ( run.sabotage === 'snap' ? 0.15 : VIEW.swapTail ) ) {
		customer.swapped = true;
		customer.shown[ customer.swap.at ] = customer.swap.to;
		run.events.push( { type: 'swap', at: customer.swap.at, to: customer.swap.to } );
	}
	if ( run.clock > 1e-9 ) {
		return;
	}
	switch ( run.phase ) {
		case 'enter':
			run.marked = [];
			run.phase = 'show';
			run.clock = customer.view;
			run.events.push( { type: 'order', items: customer.shown.slice(), usual: Boolean( customer.twists.usual ) } );
			break;
		case 'show':
			run.phase = 'fill';
			if ( run.sabotage === 'shuffle' && run.index === 6 ) {
				run.shelf = moved( run.shelf, run.random );
			}
			run.events.push( { type: 'hide' } );
			// Taps that came a moment early count now.
			for ( const cell of run.held.splice( 0 ) ) {
				if ( run.phase === 'fill' ) {
					put( run, cell );
				}
			}
			break;
		case 'settle':
			handOver( run );
			break;
		case 'happy':
		case 'unhappy':
			if ( run.hearts <= 0 || run.time >= SHIFT.lastCall ) {
				run.ended = run.hearts <= 0 ? 'hearts' : 'closed';
				run.phase = 'over';
				run.events.push( { type: 'over', why: run.ended } );
			} else {
				nextCustomer( run );
			}
			break;
	}
}

/**
 * A tap on a cell of the shelf.
 *
 * @param {Object} run
 * @param {number} cell
 * @return {string} 'picked', 'kept' (a moment early: it counts when the bubble closes), 'wait', 'full' or 'ignored'.
 */
export function pick( run, cell ) {
	if ( ! Number.isInteger( cell ) || cell < 0 || cell >= run.shelf.length ) {
		if ( run.sabotage === 'throw' ) {
			throw new Error( `No cell ${ cell } on the shelf` );
		}
		return 'ignored';
	}
	if ( run.phase === 'fill' ) {
		put( run, cell );
		return 'picked';
	}
	if ( run.sabotage === 'buffer' && [ 'enter', 'happy', 'unhappy' ].includes( run.phase ) ) {
		run.carried.push( cell );
	}
	if ( run.phase === 'show' && run.sabotage === 'eager' ) {
		run.clock = 0;
	}
	if ( run.phase === 'show' ) {
		if ( run.clock <= BEAT.early && run.held.length < run.customer.answer.length ) {
			run.held.push( cell );
			return 'kept';
		}
		run.events.push( { type: 'wait' } );
		return 'wait';
	}
	if ( run.phase === 'settle' && run.sabotage === 'overfill' ) {
		run.box.push( run.shelf[ cell ] );
	}
	// A full box takes no more: the pastry in its last slot is never swapped for another.
	return run.phase === 'settle' ? 'full' : 'ignored';
}

/**
 * A tap on the box: the last pastry goes back on the shelf.
 *
 * @param {Object} run
 * @return {string} 'undone' or 'ignored'.
 */
export function undo( run ) {
	if ( run.phase === 'show' && run.held.length ) {
		run.held.pop();
		return 'undone';
	}
	if ( ( run.phase !== 'fill' && run.phase !== 'settle' ) || ! run.box.length || ( run.phase === 'settle' && run.sabotage === 'noundo' ) ) {
		return 'ignored';
	}
	const pastry = run.box.pop();
	run.phase = 'fill';
	run.events.push( { type: 'undo', pastry, slot: run.box.length } );
	return 'undone';
}

/**
 * A tap on the bell: a full box is handed over at once. A box that is not
 * full stays where it is, so a stray tap never gives away half an order.
 *
 * @param {Object} run
 * @return {string} 'rung' or 'ignored'.
 */
export function bell( run ) {
	if ( run.phase !== 'settle' && ! ( run.sabotage === 'halfbell' && run.phase === 'fill' ) ) {
		if ( run.phase === 'fill' ) {
			run.events.push( { type: 'refused' } );
		}
		return 'ignored';
	}
	run.events.push( { type: 'bell' } );
	handOver( run );
	return 'rung';
}

/**
 * What a person at the counter can see right now, and nothing more: the
 * bots, the page's debug hook and the words read out to a screen reader
 * all go through here, so none of them knows an order the bubble has not
 * shown.
 *
 * @param {Object} run
 * @return {Object}
 */
export function look( run ) {
	const customer = run.customer;
	const twists = customer.twists;
	return {
		phase: run.phase,
		index: run.index,
		who: customer.who,
		// The marks drawn beside the customer for as long as they stand there.
		marks: [ 'hurry', 'change', 'reverse', 'no', 'regular', 'usual' ].filter( ( name ) => twists[ name ] && ! ( name === 'reverse' && run.sabotage === 'unmarked' ) ),
		bubble: run.phase === 'show' ? { items: customer.shown.slice(), crossed: customer.crossed, usual: Boolean( twists.usual ) } : null,
		// After a wrong box, what should have been in it.
		reveal: run.phase === 'unhappy' ? customer.answer.slice() : null,
		slots: customer.answer.length,
		box: run.box.slice(),
		shelf: run.shelf.slice(),
		// The cells that changed as this customer walked in, until the bubble opens.
		marked: run.marked.slice(),
		patience: customer.left / customer.patience,
		hearts: run.hearts,
		tips: run.tips,
		streak: run.streak,
		time: run.time,
	};
}

// Set by a check to make the tune play the crossed pastry too, or to play it last to first for the backward kid.
export const TUNEFUL = { crossed: false, reversed: false };

/**
 * The places in a bubble in the order their notes are played as it opens,
 * worked out from what look() shows and nothing else: as shown, left to
 * right, with the crossed one left out. The backward kid's is played as
 * shown as well: playing it last to first would do the twist for the
 * player, whose own taps play it back reversed.
 *
 * @param {Object}   bubble From look().
 * @param {string[]} marks  From look().
 * @return {number[]}
 */
export function tuneOrder( bubble, marks = [] ) {
	const places = bubble.items.map( ( id, place ) => place ).filter( ( place ) => TUNEFUL.crossed || place !== bubble.crossed );
	return TUNEFUL.reversed && marks.includes( 'reverse' ) ? places.reverse() : places;
}

/** @return {number} How far through the shift, 0 to 1. */
export function progress( run ) {
	return Math.min( 1, run.time / SHIFT.lastCall );
}
