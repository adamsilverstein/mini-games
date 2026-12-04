/**
 * Every number that shapes a run of Tide Pool. Distances are world units
 * (one art pixel each), times are seconds.
 */

export const STEP = 1 / 60;

// The pool is always this wide. Its height follows the screen, inside these
// limits, and distances that are travelled scale with it. Shells and anemones
// keep `headroom` below the top edge, clear of the line of coaching; the game
// asks for more where that line is taller.
export const WORLD = { width: 176, minHeight: 248, maxHeight: 372, baseHeight: 272, margin: 9, headroom: 40 };

export const SIZES = 5;
export const SHELL_NAMES = [ '', 'Periwinkle', 'Whelk', 'Pagoda', 'Murex', 'Conch' ];

export const CRAB = {
	radius: 5,
	// One tap is one hop of this length, at the base pool height.
	hop: 28,
	// A bigger shell is slower to carry and harder for a wave to shift.
	hopTime: [ 0, 0.27, 0.285, 0.3, 0.315, 0.33 ],
	sturdy: [ 0, 1, 0.9, 0.8, 0.7, 0.6 ],
	// The pause on landing before the next hop can begin.
	rest: 0.07,
	// A shell that is too tight shortens every hop: by this much, for each
	// shell worn. The first two crossings are kinder.
	tightHop: [ 0, 0.55, 0.55, 0.34, 0.34, 0.34 ],
	// The moment the shell stops fitting: the crab bulges out and cannot hop
	// for this long. Shorter than `keepTap`, so a tap made then is still taken.
	burst: 0.35,
	// A press held this long while outgrown shows that the shell will not fit.
	strainAfter: 0.15,
	eat: 9,
	// It stops to chew each bite.
	munch: 0.35,
	// Bites eaten in a row without hiding are worth more: this much extra for
	// the first, second, third... A tuck, a tumble or a yoink starts again.
	streak: [ 0, 0, 1, 1, 1 ],
	// A press held this long shows that the player knows how to hide.
	learnTime: 0.35,
	// Only a tuck held this long ends a streak: a quick duck under the
	// shadow or the wave keeps the roll, and hiding early and long loses it.
	streakTuck: 1,
	// The weeds give one breather: the streak outlasts this many waves or
	// shadows sat out there between bites, and the next one ends it.
	breathers: 1,
	// A tap kept while the crab cannot move is dropped if it waits longer than this.
	keepTap: 0.5,
	swap: 10,
	swapTime: 0.9,
	// The gull has the crab for this long, then drops it.
	yoinkTime: 1.5,
	// Nothing can catch the crab for this long after it is dropped.
	grace: 2.5,
	lives: 3,
};

export const WAVE = {
	// The foam line shows for this long before the water moves.
	warn: 1.5,
	surge: 1,
	back: 1.3,
	first: 7,
	firstLesson: 8,
	// How fast a pushed thing is carried.
	carry: 80,
	// A tucked crab keeps most of its footing.
	tuckedShare: 0.3,
	// The water pulls back with less force than it came in.
	backShare: 0.4,
	// An exposed crab tumbles for this long and cannot act.
	stun: 0.7,
	// A tumble knocks this many bites out of the crab, and the water takes them.
	spill: 2,
	shellShare: 0.6,
	shellJitter: 7,
};

export const GULL = {
	// Anything in the open within this of the middle of the shadow is caught.
	half: 13,
	// The wings trail behind the middle by this much per unit of height.
	sweepBack: 0.16,
	// The shadow starts and ends this far outside the pool.
	out: 30,
	// An outgrown crab is only hunted when a person could still reach a rock
	// or the shell: this long to react, and this much to spare.
	reaction: 0.45,
	spare: 0.35,
	// It is also given this much longer between the cry and the shadow, to
	// get there, and the shadow that hunts it flies this much slower.
	longer: 0.6,
	slower: 0.8,
	// Off, the gull hunts such a crab wherever it stands. Only the check turns it off, to see that it notices.
	fairHunt: true,
	// For such a crab the pool is clear of waves from the cry, not only from
	// when the shadow arrives, so nothing knocks it down while it runs.
	clearFromCry: true,
	// And for such a crab the water must have drained back and the shells
	// come to rest: this long after a surge, not just `waveAfter`.
	settleAfter: 1.9,
	first: 13,
	// A first-time player meets the gull only after tucking once, or by this
	// time, or when the meter is within this many bites of full: the gull's
	// lesson is over before the shell stops fitting.
	lessonBy: 26,
	lessonBites: 7,
	// In a first run every catch before this many seconds is free.
	lessonSafe: 30,
	// No pass is announced for this long after a catch.
	afterCatch: 6,
	// The shadow is never over the pool from this long before a wave moves
	// until this long after it has finished surging.
	waveBefore: 0.4,
	waveAfter: 0.8,
	// An outgrown crab draws the gull: the next cry comes this long after the
	// shell stops fitting, and passes come this much more often.
	attract: 2,
	// The new shell gets a moment of calm: no cry for this long after a swap.
	afterSwap: 4,
	outgrownPeriod: 0.7,
};

// The tide. A run has this long: the water starts to go at `warn`, is nearly
// gone at `low`, and at `out` the pool is dry and the run is over. A crab that
// is outgrown then is given up to `wait` more to finish its dash.
export const TIDE = { warn: 285, low: 300, out: 330, wait: 25 };

export const ANEMONE = {
	radius: 8,
	// A bud is harmless for this long before it opens.
	bud: 3,
	hold: 1.2,
	// Each tap while held shakes this much off the hold.
	wriggle: 0.3,
	// It cannot grab again for this long after letting go.
	immune: 1.5,
};

export const RIVAL = {
	// Seconds the rival stays under its shell after a wave or a shadow.
	pause: 0.5,
	stealTime: 0.8,
};

// A wave tops the pool up to `max`; there are never fewer than `min`, and a
// bite that drifts in between waves lands at least `far` from the crab. Each
// wave carries a speck `washShare` of its push up the pool, and a speck still
// uneaten at its second wave (`waves`) goes out with the water.
export const FOOD = { max: 3, min: 1, far: 110, apart: 44, shrimpSpeed: 12, washShare: 0.6, waves: 2 };

/*
 * One row per shell worn. `need` is the food that fills the meter. `near` is
 * how far the next shell starts from the crab and `foodAway` how far food
 * lands from it, both as shares of the pool height. With two shells, the
 * spare lies at the same end as the first but on the other side. `rival` is how long a
 * rival takes to walk to the shell, or 0 for none.
 */
export const STAGES = [
	null,
	{ need: 18, near: [ 0.55, 0.7 ], shells: 1, foodAway: 0.5, wave: { period: [ 7.6, 8.4 ], push: 22 }, gull: { period: [ 10, 12 ], warn: 1.8, speed: 80 }, anemones: 0, rival: 0, shrimp: 0 },
	{ need: 31, near: [ 0.72, 0.92 ], shells: 1, foodAway: 0.64, wave: { period: [ 7.2, 8 ], push: 28 }, gull: { period: [ 8, 9.5 ], warn: 1.6, speed: 95 }, anemones: 1, rival: 0, shrimp: 1 },
	{ need: 41, near: [ 0.7, 0.95 ], shells: 2, foodAway: 0.62, wave: { period: [ 6.8, 7.6 ], push: 34 }, gull: { period: [ 6.5, 8 ], warn: 1.4, speed: 110 }, anemones: 2, rival: 8.4, shrimp: 1 },
	{ need: 46, near: [ 0.7, 0.95 ], shells: 2, foodAway: 0.62, wave: { period: [ 6.4, 7.2 ], push: 40 }, gull: { period: [ 5.5, 6.5 ], warn: 1.25, speed: 125 }, anemones: 3, rival: 11, shrimp: 2 },
	// Wearing the conch: the run is won, and these are only read while it ends.
	{ need: 99, near: [ 0, 1 ], shells: 0, foodAway: 0, wave: { period: [ 7, 8 ], push: 22 }, gull: { period: [ 99, 99 ], warn: 1.8, speed: 80 }, anemones: 0, rival: 0, shrimp: 0 },
];

/** The least time between a gull being announced and its shadow touching the pool. */
export function gullTelegraph( stage ) {
	return stage.gull.warn + ( GULL.out - GULL.half ) / stage.gull.speed;
}

/** Minutes and seconds, for a finished run. */
export function clock( seconds ) {
	const whole = Math.floor( seconds );
	return `${ Math.floor( whole / 60 ) }:${ String( whole % 60 ).padStart( 2, '0' ) }`;
}
