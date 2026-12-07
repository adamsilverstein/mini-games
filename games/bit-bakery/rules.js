/**
 * Bit bakery: the numbers the game is tuned by, and the words it teaches
 * with. Nothing here touches the page, so Node can read all of it.
 */

// The simulation's fixed step, in seconds.
export const STEP = 1 / 60;

// A shift: no new customer steps up after last call, and three unhappy ones end it early.
export const SHIFT = { length: 180, lastCall: 170, hearts: 3 };

// Every bake, by the number the shelf and the orders know it by. The first six are on the shelf from the start.
export const PASTRIES = [ 'croissant', 'doughnut', 'cupcake', 'pretzel', 'baguette', 'cookie', 'pie', 'waffle' ];
export const STARTERS = 6;

export const ORDER = {
	// Orders start this long, and never get longer than a bubble can show.
	first: 3,
	most: 7,
	// One longer for every this many orders got right.
	every: 3,
	// A miss makes the next order one shorter, and it takes this many right to grow back.
	regain: 5,
	// The customer who finds the shelf changed asks for one fewer, while the player finds their way about it.
	restock: 1,
	// The backward kid asks for one fewer: saying a thing backwards is harder than it sounds.
	kid: 1,
	// The regular's order never changes and is always this long.
	usual: 3,
	// The customers at the start of a shift who ask for nothing tricky.
	gentle: 3,
};

// How long an order shows, in seconds.
export const VIEW = {
	base: 1,
	perItem: 0.55,
	// By the end of the shift an order shows for this share of what it did at the start.
	tightTo: 0.72,
	// Someone in a hurry shows theirs for this share again.
	hurry: 0.72,
	// The gentle customers and the regular's first visit show theirs at least this long.
	gentle: 3.2,
	// One who changes their mind swaps an item this long before the bubble closes, and gets this much longer in all.
	swapTail: 1.2,
	swapExtra: 0.8,
	// "The usual" is a heart in a bubble: there is nothing to read.
	usual: 1.2,
};

// How long a customer waits once the bubble has closed, in seconds.
export const PATIENCE = {
	base: 5,
	perItem: 1.6,
	tightTo: 0.7,
	gentle: 12,
};

// The beats between the parts of a visit, in seconds.
export const BEAT = {
	enter: 0.7,
	// Stepping up takes longer when there is news to read: a new kind of customer, or a changed shelf.
	news: 1.5,
	// A full box waits this long before it is handed over, so the last pastry can still be taken back.
	settle: 1,
	happy: 1,
	unhappy: 1.8,
	// A tap this close to the end of the bubble is kept and counts the moment it closes.
	early: 0.25,
};

export const TIP = {
	// For each pastry in the box, and as much again for handing it over at once.
	perItem: 10,
	speed: 10,
	// The regular tips this many times over for "the usual", and mends a lost heart.
	usual: 2,
	// A customer with two twists at once tips this many times over: the hardest order is worth the most.
	pair: 2,
	// One in a hurry, and one who changes their mind, tip this much more: a twist handled is worth something.
	single: 1.25,
};

// The tip is multiplied by one more for every `step` orders right in a row, up to `top`. A miss takes one step back.
export const STREAK = { step: 3, top: 4 };

/** @return {number} What tips are multiplied by after this many right in a row. */
export function streakTimes( streak ) {
	return Math.min( STREAK.top, 1 + Math.floor( streak / STREAK.step ) );
}

/** @return {number} What is left of a streak after a miss: the multiplier goes down one step, not back to one. */
export function streakAfterMiss( streak ) {
	return Math.max( 0, ( streakTimes( streak ) - 2 ) * STREAK.step );
}

/**
 * How many pastries a customer's bubble shows.
 *
 * @param {number}  going   How long orders are by now.
 * @param {Object}  twists  The customer's twists.
 * @param {boolean} restock Whether the shelf changed as they walked in.
 * @return {number}
 */
export function shownLength( going, twists = {}, restock = false ) {
	return Math.max( ORDER.first, going - ( twists.reverse ? ORDER.kid : 0 ) - ( restock ? ORDER.restock : 0 ) );
}

/** @return {boolean} Whether a customer has two twists at once. */
export function isPair( twists ) {
	return Boolean( twists.hurry && ( twists.reverse || twists.no ) );
}

const blend = ( from, to, share ) => from + ( to - from ) * Math.max( 0, Math.min( 1, share ) );

/**
 * How long an order shows.
 *
 * @param {number} length How many pastries the bubble holds.
 * @param {number} share  How far through the shift, 0 to 1.
 * @param {Object} twists The customer's twists.
 * @return {number} Seconds.
 */
export function viewTime( length, share, twists = {} ) {
	if ( twists.usual ) {
		return VIEW.usual;
	}
	let seconds = ( VIEW.base + VIEW.perItem * length ) * blend( 1, VIEW.tightTo, share );
	if ( twists.hurry ) {
		seconds *= VIEW.hurry;
	}
	if ( twists.change ) {
		seconds += VIEW.swapExtra;
	}
	if ( twists.gentle || twists.regular ) {
		seconds = Math.max( seconds, VIEW.gentle );
	}
	return seconds;
}

/**
 * How long a customer waits for a box.
 *
 * @param {number} length How many pastries go in the box.
 * @param {number} share  How far through the shift, 0 to 1.
 * @param {Object} twists The customer's twists.
 * @return {number} Seconds.
 */
export function patienceTime( length, share, twists = {} ) {
	const seconds = ( PATIENCE.base + PATIENCE.perItem * length ) * blend( 1, PATIENCE.tightTo, share );
	return twists.gentle ? Math.max( seconds, PATIENCE.gentle ) : seconds;
}

/**
 * What a right order pays.
 *
 * @param {number} length How many pastries were boxed.
 * @param {number} left   The share of the customer's patience still left, 0 to 1.
 * @param {number} streak Orders right in a row before this one.
 * @param {Object} twists The customer's twists.
 * @return {number} Tips, a whole number.
 */
export function tipFor( length, left, streak, twists = {} ) {
	const plain = TIP.perItem * length + Math.round( TIP.speed * length * Math.max( 0, Math.min( 1, left ) ) );
	const extra = isPair( twists ) ? TIP.pair : twists.hurry || twists.change ? TIP.single : 1;
	return Math.round( plain * streakTimes( streak ) * ( twists.usual ? TIP.usual : 1 ) * extra );
}

/*
 * One short line for each thing a customer can do, said as they step up.
 * Each twist also has a mark of its own, drawn beside the customer for as
 * long as they stand there, so the line never has to be remembered.
 */
export const LINES = {
	hurry: 'In a hurry. Look fast!',
	change: 'Watch: one of these will change.',
	reverse: 'Backwards! Box it last to first.',
	no: 'Leave out the crossed one.',
	regular: 'A regular. Remember this order.',
	// Once the first shifts have taught it, the star says the rest.
	regularBrief: 'A regular.',
	usual: 'The usual, please!',
	hurryReverse: 'In a hurry, and backwards!',
	hurryNo: 'In a hurry. Skip the crossed one.',
	expand: 'Two new bakes on the shelf.',
	shuffle: 'The shelf has been moved about.',
	// The first shifts are coached through the first three customers.
	look: 'Remember this order.',
	box: 'Now box it, in the same order.',
	undo: 'Tap the box to take one back.',
	undoKeys: 'Backspace takes one back.',
	bell: 'Box full? Tap the bell to send it.',
	bellKeys: 'Box full? Enter rings the bell.',
	fillFirst: 'Fill the box first.',
	spared: 'Not quite. No harm done this time.',
	sparedLate: 'Too slow! No harm done this time.',
	wait: 'Wait for the bubble to close.',
	late: 'Too slow!',
	mend: 'Good dog. A heart back!',
	closing: 'Last customer!',
};

/** @return {string} The name in LINES of the line for a customer's twists, or '' for none. */
export function twistLine( twists ) {
	if ( twists.usual ) {
		return 'usual';
	}
	if ( twists.regular ) {
		return 'regular';
	}
	if ( twists.hurry && twists.reverse ) {
		return 'hurryReverse';
	}
	if ( twists.hurry && twists.no ) {
		return 'hurryNo';
	}
	return [ 'change', 'reverse', 'no', 'hurry' ].find( ( name ) => twists[ name ] ) || '';
}

/**
 * A small seeded random number generator (mulberry32).
 *
 * @param {number} seed
 * @return {Function} Returns a number from 0 up to, not including, 1.
 */
export function rng( seed ) {
	let state = seed >>> 0;
	return () => {
		state = ( state + 0x6d2b79f5 ) >>> 0;
		let mixed = state;
		mixed = Math.imul( mixed ^ ( mixed >>> 15 ), mixed | 1 );
		mixed ^= mixed + Math.imul( mixed ^ ( mixed >>> 7 ), mixed | 61 );
		return ( ( mixed ^ ( mixed >>> 14 ) ) >>> 0 ) / 4294967296;
	};
}
