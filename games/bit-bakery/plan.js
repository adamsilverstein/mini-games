/**
 * Who comes into the bakery, in what order, and what each one asks for.
 *
 * A shift is planned from its seed before the door opens: which customer
 * is the hurried one, when the regular first calls and when they come back,
 * when the shelf grows. Only how long an order is depends on how the player
 * is doing, so the same seed is the same morning for everyone.
 *
 * The shape of every shift:
 *
 *   0 to 2   three gentle customers: three different bakes, a long look
 *   3        a plain one
 *   4        the first twist: someone in a hurry
 *   5 to 16  the other three twists, each met alone with a plain customer
 *            after it; the regular's first visit and, two customers later,
 *            their return for "the usual"; two more bakes on the shelf.
 *            Whoever finds the shelf changed asks for nothing tricky
 *   17       the regular once more
 *   18 to 20 three customers with two twists at once: the same number
 *            every shift, so no morning is worth more than another
 *   21 on    single twists; the shelf moved about now and then
 */

import { PASTRIES, STARTERS, ORDER, rng } from './rules.js';

// Enough customers for any shift: the quickest visit takes over four seconds.
export const QUEUE = 60;

// Who has which twist. The three with none are told apart only by their looks.
export const CAST = {
	hurry: 'student',
	change: 'chef',
	reverse: 'kid',
	no: 'fusser',
	regular: 'dog',
	plain: [ 'postie', 'granny', 'builder' ],
};

// From here on a customer may have two twists at once, and the shelf may be moved about.
export const FREE = 17;
// The share of customers from then on who have a twist, the regular and the days the shelf changes aside.
const TWISTY = 0.85;
// The regular comes back for the usual this many customers after their first visit...
export const RETURN = 3;
// ...and then once more, from this few to this many customers later.
export const AGAIN = [ 4, 6 ];
// How many times in a shift they ask for the usual.
export const USUALS = 2;
// The twists that come in pairs once each has been met alone, how many pairs a shift has, and where the first is.
const PAIR_KINDS = [ 'hurry+reverse', 'hurry+no' ];
export const PAIRS = 3;
export const PAIRS_AT = [ FREE + 1 ];
const SINGLES = [ 'hurry', 'change', 'reverse', 'no' ];

/**
 * @param {number} seed
 * @param {string} sabotage A rule to break on purpose, for the checks.
 * @return {{customers: Array<Object>, usual: number[]}} One spec per customer: { who, twists, shelf }.
 */
export function createPlan( seed, sabotage = '' ) {
	const random = rng( Math.imul( seed | 0, 7919 ) + 13 );
	const pick = ( list ) => list[ Math.floor( random() * list.length ) ];
	const shuffled = ( list ) => {
		const out = list.slice();
		for ( let index = out.length - 1; index > 0; index-- ) {
			const other = Math.floor( random() * ( index + 1 ) );
			[ out[ index ], out[ other ] ] = [ out[ other ], out[ index ] ];
		}
		return out;
	};

	const [ second, third, fourth ] = shuffled( [ 'no', 'change', 'reverse' ] );
	// Two ways round for the middle of the morning.
	const early = random() < 0.5;
	const kinds = early
		? [ '', '', '', '', 'hurry', '', second, '', 'regular', '', '', 'usual', 'shelf', third, '', fourth, '' ]
		: [ '', '', '', '', 'hurry', '', second, '', third, '', 'regular', 'shelf', '', 'usual', '', fourth, '' ];
	if ( sabotage === 'stale' ) {
		// The regular's return is put off until the first visit is long forgotten.
		kinds[ kinds.indexOf( 'usual' ) ] = '';
		kinds.push( '', '', '', 'usual' );
	}

	let last = '';
	if ( sabotage === 'lucky' || sabotage === 'stale' ) {
		// As it used to be: pairs fall where the dice put them, so one morning has more of them than another.
		let usualAt = kinds.indexOf( 'usual' );
		let usuals = 1;
		for ( let index = kinds.length; index < PAIRS_AT[ 0 ] + PAIRS; index++ ) {
			let kind = '';
			if ( usuals < USUALS && index >= usualAt + AGAIN[ 0 ] && ( index >= usualAt + AGAIN[ 1 ] || random() < 0.4 ) ) {
				kind = 'usual';
				usuals++;
			} else if ( random() < TWISTY ) {
				kind = pick( [ ...SINGLES, ...PAIR_KINDS ].filter( ( each ) => each !== last ) );
			}
			kinds.push( kind );
			last = kind;
		}
	} else {
		// The regular's second and last call, then the pairs: the same number every morning, in the same
		// places, so that no morning is worth more than another. Which pair comes where is the seed's.
		kinds.push( 'usual', ...shuffled( [ ...PAIR_KINDS, pick( PAIR_KINDS ) ] ) );
	}
	let shuffleAt = kinds.length + Math.floor( random() * 2 );
	for ( let index = kinds.length; index < QUEUE; index++ ) {
		let kind = '';
		if ( sabotage === 'clingy' && index % 5 === 0 ) {
			kind = 'usual';
		} else if ( index >= shuffleAt ) {
			kind = 'shelf';
			shuffleAt = index + 4 + Math.floor( random() * 2 );
		} else if ( random() < TWISTY ) {
			kind = pick( SINGLES.filter( ( each ) => each !== last ) );
		}
		kinds.push( kind );
		last = kind;
	}
	if ( sabotage === 'combo' ) {
		// Two twists at once, before either has been met alone.
		kinds[ 4 ] = 'hurry+reverse';
	}
	if ( sabotage === 'hard' ) {
		kinds[ 1 ] = 'reverse';
	}
	if ( sabotage === 'early' ) {
		kinds[ 2 ] = 'shelf';
	}
	if ( sabotage === 'crowd' ) {
		// No plain customer after the first twist: another follows at once.
		kinds[ 5 ] = second;
	}
	if ( sabotage === 'few' || sabotage === 'bare' ) {
		// One twist never comes, or the shelf never changes.
		kinds.forEach( ( kind, index ) => ( kinds[ index ] = ( sabotage === 'few' ? kind.includes( 'reverse' ) : kind === 'shelf' ) ? '' : kind ) );
	}

	let grown = false;
	let lastPlain = '';
	const customers = kinds.map( ( kind, index ) => {
		const twists = {};
		let shelf = '';
		if ( kind === 'shelf' ) {
			// The first change is two more bakes; after that the shelf is moved about.
			shelf = grown ? 'shuffle' : 'expand';
			grown = true;
			if ( sabotage === 'busy' ) {
				// The shelf changes and the customer is in a hurry as well.
				twists.hurry = true;
			}
		} else {
			for ( const name of kind.split( '+' ).filter( Boolean ) ) {
				twists[ name ] = true;
			}
		}
		if ( index < ORDER.gentle && sabotage !== 'hard' ) {
			twists.gentle = true;
		}
		let who = twists.usual || twists.regular ? CAST.regular : CAST[ [ 'change', 'reverse', 'no', 'hurry' ].find( ( name ) => twists[ name ] ) ];
		if ( ! who ) {
			who = pick( CAST.plain.filter( ( each ) => each !== lastPlain ) );
			lastPlain = who;
		}
		return { who, twists, shelf };
	} );

	// The regular's order: three different bakes that are on the shelf from the start.
	const usual = shuffled( PASTRIES.slice( 0, STARTERS ).map( ( name, id ) => id ) ).slice( 0, ORDER.usual );
	return { customers, usual };
}

/**
 * What one customer asks for. It depends on the seed, on which customer it
 * is, on how long orders are by now and on what is on the shelf, and on
 * nothing else.
 *
 * @param {Object}   options
 * @param {number}   options.seed
 * @param {number}   options.index    Which customer of the shift.
 * @param {Object}   options.twists
 * @param {number}   options.length   How many pastries to show.
 * @param {number[]} options.shelf    The bakes on the shelf.
 * @param {number[]} options.usual    The regular's order.
 * @param {string}   options.sabotage
 * @return {{order: number[], crossed: number, swap: ?{at: number, to: number}, answer: number[]}}
 *   order is what the bubble first shows; crossed is the place of the one
 *   to leave out, or -1; swap says which place changes and to what; answer
 *   is what must go in the box.
 */
export function createOrder( { seed, index, twists, length, shelf, usual, sabotage = '' } ) {
	const random = rng( Math.imul( seed | 0, 104729 ) + Math.imul( index + 1, 15485863 ) );
	const pick = ( list ) => list[ Math.floor( random() * list.length ) ];
	if ( twists.usual ) {
		if ( sabotage === 'amnesia' ) {
			// "The usual" is something they never ordered.
			return { order: [], crossed: -1, swap: null, answer: usual.map( ( id ) => shelf[ ( shelf.indexOf( id ) + 1 ) % shelf.length ] ) };
		}
		return { order: [], crossed: -1, swap: null, answer: usual.slice() };
	}
	if ( twists.regular ) {
		return { order: usual.slice(), crossed: -1, swap: null, answer: usual.slice() };
	}

	const order = [];
	const count = ( id, list = order ) => list.filter( ( each ) => each === id ).length;
	for ( let place = 0; place < length; place++ ) {
		// Never the same bake twice running, never more than two of one, and all different for the gentle start.
		const most = twists.gentle ? 1 : 2;
		const choices = shelf.filter( ( id ) => id !== order[ place - 1 ] && count( id ) < most );
		order.push( pick( choices.length ? choices : shelf ) );
	}
	if ( sabotage === 'ghost' && index === 5 ) {
		// Something that is not on the shelf.
		order[ 1 ] = PASTRIES.length - 1;
	}

	let crossed = -1;
	if ( twists.no ) {
		// The crossed one is the only one of its kind in the bubble, so there is no doubt which is meant.
		// Never the last one either: the box has a slot too few for it, so leaving it out would take no thought.
		const alone = order.map( ( id, place ) => place ).filter( ( place ) => place < length - 1 && count( order[ place ] ) === 1 );
		if ( alone.length ) {
			crossed = pick( alone );
		} else {
			crossed = Math.floor( random() * ( length - 1 ) );
			order[ crossed ] = pick( shelf.filter( ( id ) => ! order.includes( id ) ) );
		}
		if ( sabotage === 'twin' ) {
			order[ ( crossed + 2 ) % length ] = order[ crossed ];
		}
	}

	let swap = null;
	const last = order.slice();
	if ( twists.change ) {
		const at = Math.floor( random() * length );
		// Never to the bake beside it, and never the crossed one.
		const to = pick( shelf.filter( ( id ) => id !== order[ at ] && id !== order[ at - 1 ] && id !== order[ at + 1 ] ) );
		swap = { at, to };
		if ( sabotage !== 'liar' ) {
			last[ at ] = to;
		}
	}

	let answer = last.filter( ( id, place ) => place !== crossed || sabotage === 'cross' );
	if ( twists.reverse ) {
		// An order that reads the same both ways would be no twist at all: its two ends are made to differ.
		if ( answer[ 0 ] === answer[ answer.length - 1 ] && sabotage !== 'mirror' ) {
			const end = order.length - 1;
			const other = pick( shelf.filter( ( id ) => id !== order[ 0 ] && id !== order[ end - 1 ] && count( id ) < 2 ) );
			order[ end ] = other;
			answer[ answer.length - 1 ] = other;
		}
		if ( sabotage !== 'forward' ) {
			answer = answer.reverse();
		}
	}
	return { order, crossed, swap, answer };
}
