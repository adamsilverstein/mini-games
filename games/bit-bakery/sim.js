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
 *   unhappy  it was wrong, or too slow: a heart, and the right order is shown
 *   over     the shift has ended
 *
 * The shelf only ever changes in "enter".
 */

import { STEP, SHIFT, PASTRIES, STARTERS, BEAT, VIEW, shownLength, levelAfterMiss, viewTime, patienceTime, tipFor, streakTimes, twistLine, rng } from './rules.js';
import { createPlan, createOrder, QUEUE } from './plan.js';

/**
 * @param {Object} options
 * @param {number} options.seed
 * @param {string} options.sabotage A rule to break on purpose, for the checks.
 * @return {Object} The run.
 */
export function createRun( { seed = 1, sabotage = '' } = {} ) {
	const run = {
		seed,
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
		// Only ever filled when a check breaks the rule that no tap is carried over.
		carried: [],
		hearts: SHIFT.hearts,
		tips: 0,
		streak: 0,
		level: 0,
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
	if ( spec.shelf === 'expand' && run.shelf.length < PASTRIES.length ) {
		// Two more bakes, at the right hand end of each row: the six already there keep their order.
		const half = run.shelf.length / 2;
		run.shelf = [ ...run.shelf.slice( 0, half ), STARTERS, ...run.shelf.slice( half ), STARTERS + 1 ];
		news = 'expand';
	} else if ( spec.shelf ) {
		run.shelf = moved( run.shelf, run.random );
		news = 'shuffle';
	}
	if ( news ) {
		run.events.push( { type: 'shelf', kind: news } );
	}

	const share = run.time / SHIFT.length;
	const twists = spec.twists;
	const made = createOrder( {
		seed: run.seed,
		index: run.index,
		twists,
		length: run.sabotage === 'hard' && run.index < 3 ? 5 : shownLength( run.level, twists ),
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
	};
	run.customer.left = run.customer.patience;
	run.box = [];
	run.held = run.carried.splice( 0 );
	run.phase = 'enter';
	run.clock = fresh || news ? BEAT.news : BEAT.enter;
	run.events.push( { type: 'door', who: spec.who, line: run.customer.line } );
}

/** A shelf with its bakes moved about: every one of them in a new cell. */
function moved( shelf, random ) {
	for ( let tries = 0; tries < 50; tries++ ) {
		const out = shelf.slice();
		for ( let index = out.length - 1; index > 0; index-- ) {
			const other = Math.floor( random() * ( index + 1 ) );
			[ out[ index ], out[ other ] ] = [ out[ other ], out[ index ] ];
		}
		if ( out.filter( ( id, cell ) => id !== shelf[ cell ] ).length >= shelf.length - 2 ) {
			return out;
		}
	}
	return shelf.slice().reverse();
}

/** Judges the box and pays or takes a heart. */
function handOver( run, late = false ) {
	const customer = run.customer;
	const right = ( ! late && run.box.length === customer.answer.length && run.box.every( ( id, place ) => id === customer.answer[ place ] ) ) || ( run.sabotage === 'echo' && Boolean( customer.twists.usual ) && ! late );
	customer.right = right;
	customer.late = late;
	if ( right ) {
		const tip = tipFor( customer.answer.length, customer.left / customer.patience, run.streak, customer.twists );
		const times = streakTimes( run.streak );
		customer.tip = tip;
		run.tips += tip;
		run.streak++;
		run.level++;
		run.served++;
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
		run.hearts--;
		run.missed++;
		run.streak = run.sabotage === 'sticky' ? run.streak : 0;
		if ( run.sabotage !== 'cruel' ) {
			run.level = levelAfterMiss( run.level );
		}
		run.phase = 'unhappy';
		run.clock = BEAT.unhappy;
		// The first place where the box and the order part ways.
		const at = customer.answer.findIndex( ( id, place ) => run.box[ place ] !== id );
		run.events.push( { type: 'wrong', late, at, hearts: run.hearts } );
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
		patience: customer.left / customer.patience,
		hearts: run.hearts,
		tips: run.tips,
		streak: run.streak,
		time: run.time,
	};
}

/** @return {number} How far through the shift, 0 to 1. */
export function progress( run ) {
	return Math.min( 1, run.time / SHIFT.lastCall );
}
