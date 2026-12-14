/**
 * Frog clock: the numbers the game is tuned by, and the words it teaches
 * with. Nothing here touches the page, so Node can read all of it.
 *
 * Time is counted in ticks of the simulation, sixty to a second, so that
 * every moment the rules name is a whole number. Angles are in radians,
 * clockwise from twelve o'clock. Lengths are in units of the face, whose
 * radius is 100.
 */

// The simulation's fixed step, in seconds, and how many of them a number of seconds is.
export const STEP = 1 / 60;
export const ticks = ( seconds ) => Math.round( seconds * 60 );

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

/** @return {number} An angle brought into the half turn either side of zero. */
export function wrap( angle ) {
	const turned = ( ( angle % TAU ) + TAU ) % TAU;
	return turned > Math.PI ? turned - TAU : turned;
}

/*
 * A session is three rounds, and a round is one hour by the clock: the
 * minute hand goes once round in sixty seconds. Then the clock strikes, a
 * swarm comes for a few seconds, and there is a breath before the next
 * hour. It starts at nine and ends as the clock strikes twelve.
 */
export const SESSION = {
	rounds: 3,
	lives: 3,
	// A life lost comes back when the clock strikes, at the end of the first two hours.
	mend: 1,
	firstHour: 9,
	hour: ticks( 60 ),
	swarm: ticks( 6 ),
	rest: ticks( 2.2 ),
	// Nothing lands for this long at the start of an hour.
	lead: ticks( 1.5 ),
};
export const ROUND = SESSION.hour + SESSION.swarm + SESSION.rest;

/*
 * The face. The frog sits on a lily pad on the centre pin; the hands come
 * out from under the pad and the tongue goes out over it, so a hand and
 * the tongue can only touch outside the pad. Flies land on one ring near
 * the rim, and the tongue always reaches that ring.
 */
export const FACE = { radius: 100, pad: 26, ring: 86, numerals: 60 };

// The three hands, shortest first. Widths are across the hand.
export const HANDS = [
	{ name: 'hour', length: 50, width: 8 },
	{ name: 'minute', length: 78, width: 5 },
	{ name: 'second', length: 93, width: 2 },
];

export const TONGUE = {
	width: 3,
	// Out in a tenth of a second, back in a little more: about a quarter of a second in all.
	extend: 6,
	retract: 8,
	// A tap in the last moments of a flick is kept and fired as the tongue comes home.
	buffer: 6,
	// How long the frog is out of action after a pinch, and after a wasp.
	daze: ticks( 0.9 ),
	stung: ticks( 0.7 ),
};
export const FLICK = TONGUE.extend + TONGUE.retract;

/** How far out the tip is, in units of the face, this many ticks into a flick: out fast and slowing, back slow and quickening. */
export function tongueReach( age ) {
	if ( age <= TONGUE.extend ) {
		const share = age / TONGUE.extend;
		return FACE.ring * ( 1 - ( 1 - share ) * ( 1 - share ) );
	}
	const share = Math.min( 1, ( age - TONGUE.extend ) / TONGUE.retract );
	return FACE.ring * ( 1 - share * share );
}

// The ticks of a flick, from the first, in which some of the tongue is out past the lily pad, where a hand can touch
// it. In the last of them the tip comes back under the frog, and a hand going over the pad then misses it.
export const OUT = Array.from( { length: FLICK }, ( unused, tick ) => Math.max( tongueReach( tick ), tongueReach( tick + 1 ) ) > FACE.pad ).lastIndexOf( true ) + 1;

/**
 * How near, in angle, a hand's middle may come to the tongue's before they
 * touch. Both are straight bars out of the same centre, so they are closest
 * where they leave the pad, and whether they touch there depends only on the
 * angle between them. That makes the rule one a player can learn: each hand
 * blocks a fixed slice of the face, the thick ones a wider slice.
 *
 * @param {Object} hand One of HANDS.
 * @return {number} Radians.
 */
export function blockAngle( hand ) {
	return 2 * Math.asin( ( hand.width + TONGUE.width ) / 2 / ( 2 * FACE.pad ) );
}

// How fast the second hand turns in each round, in radians a tick: once round in 9, 6 and 5 seconds.
export const SECOND = {
	speed: [ 40, 60, 72 ].map( ( degrees ) => ( degrees * DEG ) / 60 ),
	// In the last round it turns back on each quarter hour and on the hour: it halts first, so the turn is seen coming.
	reverse: [ [], [], [ 15, 30, 45, 60 ].map( ticks ) ],
	halt: ticks( 0.5 ),
};

// How far a tap may be from a fly, in angle, and still be meant for it: the tongue goes to the fly, not the finger.
export const SNAP = 11 * DEG;
// No two things that can be tapped sit closer than this, so every tap means one of them.
export const APART = 23 * DEG;
// How near the tongue's tip must come to a fly that sits still. A dragonfly is caught if, when the tip
// arrives, it has flown no more than `ahead` on past the tongue, or is no more than `dragon` short of
// it: a finger put on it lands a moment late, so a tap on it or a little ahead of it both get it, and
// only a tap well behind it finds nothing.
export const CATCH = { still: 6 * DEG, dragon: 8 * DEG, ahead: 22 * DEG };

// A fly flies in for this long before it can be caught, and fidgets for this long before it leaves.
export const ARRIVE = ticks( 0.25 );
export const RESTLESS = ticks( 0.8 );

/*
 * The five kinds. `life` is how long each stays once landed, by round, and
 * `window` how long a stretch there must be, somewhere in that life, in
 * which a flick at it gets through the hands.
 */
export const FLIES = {
	house: { points: 1, life: [ 3.6, 3, 2.6 ].map( ticks ), window: ticks( 0.6 ) },
	// Blinks: lit, then dark. Only caught while lit.
	firefly: { points: 3, life: [ 5.6, 5.4, 5.2 ].map( ticks ), window: ticks( 0.4 ), lit: ticks( 1 ), dark: ticks( 0.7 ) },
	// Circles the rim, so the tap has to lead it.
	dragon: { points: 5, life: [ 7, 7, 7 ].map( ticks ), window: ticks( 0.6 ), speed: ( 70 * DEG ) / 60 },
	// Not to be eaten: costs a life.
	wasp: { points: 0, life: [ 4, 4, 4 ].map( ticks ), window: 0 },
	// Lands right behind the minute hand and does not stay long.
	golden: { points: 10, life: [ 2.6, 2.6, 2.6 ].map( ticks ), window: ticks( 0.45 ), trail: 2 * DEG },
};
export const KINDS = Object.keys( FLIES );

/*
 * What lands in each round. `gap` is the seconds between landings at the
 * start and at the end of the hour; `mix` the share of each kind; `from`
 * the second of the hour a kind is first seen.
 */
// Flies come in bursts: once an hour is under way, this often the next one lands a moment after the last, so
// that there is a choice to make and not one fly at a time to wait for.
export const BURST = { chance: [ 0.3, 0.35, 0.4 ], gap: 0.3, after: 8 };
// No fly that sits still lands this near the slice the hour hand blocks: the hour hand is a short stub, and a fly
// a degree inside its slice looks clear of it.
export const STUB = 6 * DEG;
export const ROUNDS = [
	{ gap: [ 1.7, 1.25 ], mix: { house: 1, firefly: 0.3 }, from: { firefly: 28 }, golden: [], gentle: 3 },
	{ gap: [ 1.1, 0.9 ], mix: { house: 0.5, firefly: 0.25, wasp: 0.25 }, from: { wasp: 6 }, first: { wasp: 6 }, golden: [ 40 ], gentle: 0 },
	{ gap: [ 1.05, 0.85 ], mix: { house: 0.36, firefly: 0.2, wasp: 0.22, dragon: 0.22 }, from: { dragon: 4, wasp: 8 }, first: { dragon: 4 }, golden: [ 11, 24, 38, 51 ], gentle: 0 },
];

// The very first flies of a session land well clear of every hand and stay a good while.
export const GENTLE = { clear: 45 * DEG, window: ticks( 2 ), life: ticks( 6 ) };

/*
 * The swarm when the clock strikes: `flies` of them with every life left,
 * fewer for each life lost, so that it pays to have kept them. Some blink,
 * and in the later rounds a wasp or two sits among them.
 */
export const SWARM = {
	flies: [ 12, 13, 13 ],
	firefly: [ 0, 2, 3 ],
	wasp: [ 0, 1, 2 ],
	// The share of the swarm that comes with three, two and one lives left.
	share: [ 0, 0.45, 0.7, 1 ],
	// They land over this long, and leave this long before the swarm is over.
	stagger: ticks( 1 ),
	tail: ticks( 0.3 ),
};

// The multiplier: one more for every `step` catches in a row, up to `top`. A miss, a pinch or a sting ends the row,
// and so does going this long without a catch while there is something on the face to catch: short enough that
// waiting for the safest moment costs something.
export const COMBO = { step: 4, top: 8, hold: ticks( 2.5 ) };

/** @return {number} What a catch is multiplied by after this many in a row. */
export function comboTimes( combo ) {
	return Math.min( COMBO.top, 1 + Math.floor( combo / COMBO.step ) );
}

// A catch made with the second hand this near the tongue, in angle past touching, is a close shave: worth four times as much.
export const CLOSE = { within: 7 * DEG, times: 4 };

// A player's first sessions: the first pinch of the first hour costs no life.
export const SPARED = 1;

export const HOURS = [ 'Nine', 'Ten', 'Eleven', 'Twelve' ];

// What a score is called on the result, from the least it takes: something to climb.
export const RANKS = [ [ 0, 'Tadpole' ], [ 300, 'Froglet' ], [ 900, 'Pond frog' ], [ 1600, 'Bullfrog' ], [ 2400, 'Clock keeper' ] ];

/** @return {string} The rank a score earns. */
export function rankFor( score ) {
	return RANKS.reduce( ( name, [ least, rank ] ) => ( score >= least ? rank : name ), RANKS[ 0 ][ 1 ] );
}

// A score this share of the best or more, and under it, is told how far short it fell.
export const NEAR = 0.85;

/**
 * The line under the result's title: the rank, and the one thing most
 * worth saying about the session. It gives a reason to go again.
 *
 * @param {Object}  told
 * @param {number}  told.score
 * @param {number}  told.best    The best before this session.
 * @param {boolean} told.beaten  Whether this session set a new best.
 * @param {number}  told.flies   How many were caught.
 * @param {number}  told.closes  Close shaves.
 * @param {boolean} told.twelve  Whether the clock struck twelve.
 * @param {number}  told.hour    Which hour it ended in, from 1.
 * @return {string}
 */
export function resultNote( { score, best, beaten, flies, closes, twelve, hour } ) {
	if ( flies === 0 ) {
		return LINES.tap;
	}
	const rank = rankFor( score );
	if ( beaten && best > 0 ) {
		return `${ rank }. A new best!`;
	}
	if ( best > score && score >= best * NEAR ) {
		return `${ rank }. ${ best - score } short of your best.`;
	}
	if ( closes > 0 ) {
		return `${ rank }. ${ closes } close ${ closes === 1 ? 'shave' : 'shaves' }.`;
	}
	return twelve ? `${ rank }. The clock struck twelve.` : `${ rank }. Hour ${ hour } of ${ SESSION.rounds }.`;
}

// What is said in the line under the HUD. Each is short enough to read at a glance.
export const LINES = {
	tap: 'Tap a fly to catch it.',
	tapKeys: 'Arrows aim. Space flicks the tongue.',
	hands: 'Mind the hands. They pinch!',
	pinchHour: 'Pinched by the hour hand!',
	pinchMinute: 'Pinched by the minute hand!',
	pinchSecond: 'Pinched by the second hand!',
	spared: 'Pinched by a hand! No heart lost this once.',
	firefly: 'A firefly. Catch it while it glows.',
	dark: 'Too dark. Wait for the glow.',
	wasp: 'A wasp! Do not eat it.',
	sting: 'Stung! Leave the wasps alone.',
	dragon: 'A dragonfly. Tap it as it flies.',
	golden: 'A golden fly, behind the hand. Wait...',
	reverse: 'The second hand turns back!',
	swarm: 'The clock strikes. A swarm!',
	close: 'Close shave! Four times the points.',
	mend: 'The hour is done. A heart back.',
	round1: 'Nine o\'clock. Hour 1 of 3.',
	round2: 'Ten o\'clock. Faster hands, and wasps.',
	round3: 'Eleven o\'clock. The second hand reverses.',
	last: 'Twelve! The last swarm.',
};

/**
 * A small seeded generator, so that a session can be played again exactly.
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
