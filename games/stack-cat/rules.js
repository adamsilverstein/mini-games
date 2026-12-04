/**
 * The numbers that shape a run of Stack Cat. Lengths are art pixels, times
 * are seconds, angles are radians.
 */

/** The room, measured from the middle of the cushion at floor level. */
export const FIELD = {
	// Half the width the game is played in. Wider screens show more wall.
	half: 90,
	cushionHalf: 44,
	cushionHeight: 8,
};

/**
 * The cats. Each has its own outline, so they can be told apart with no
 * color at all, and its own weight. A loaf weighs 1.
 */
export const CATS = {
	loaf: { shape: 'box', width: 22, height: 13, mass: 1 },
	long: { shape: 'box', width: 38, height: 9, mass: 1.2 },
	round: { shape: 'circle', radius: 9, mass: 0.9 },
	kitten: { shape: 'box', width: 14, height: 9, mass: 0.4 },
	chonk: { shape: 'box', width: 28, height: 20, mass: 3 },
};

/**
 * A round cat rolls until it falls asleep. Then it curls up into this squat
 * shape, which stays put and can be built on.
 */
export const CURLED = { width: 18, height: 15 };

export const COATS = [ 'ginger', 'tabby', 'tuxedo', 'calico' ];

// The first cats of every run, so the opening is always gentle.
export const OPENING = [ 'loaf', 'loaf', 'loaf', 'loaf' ];

/**
 * How often each cat is dealt once the opening is over, and the tower height
 * at which it first appears.
 */
export const DEAL = {
	loaf: { weight: 5, from: 0 },
	kitten: { weight: 1.5, from: 20 },
	long: { weight: 2, from: 30 },
	chonk: { weight: 1.3, from: 55 },
	round: { weight: 1.5, from: 85 },
};

export const RULES = {
	gravity: 1200,
	lives: 3,
	// Pixels of tower for one point of height.
	unit: 2,

	// The cat on the yarn swings this far each side of the middle.
	swingReach: 50,
	// Seconds for a full swing there and back: at the start, and once the
	// tower is swingFastAt pixels tall. See the README for the timing windows.
	swingSlow: 3.4,
	swingFast: 2.3,
	swingFastAt: 360,

	// The cat hangs this far above the top of the tower, and never lower
	// than hangStart above the floor.
	hangGap: 110,
	hangStart: 140,
	// How fast the yarn is hauled up as the tower grows.
	hangRate: 90,
	// After a cat lands, this long until the next is on the yarn.
	rest: 0.55,

	// On the way down a cat makes up this share of the distance to the middle
	// of the cat below it, and no more than steerMost pixels.
	steerShare: 0.5,
	steerMost: 4,
	// A landing within this many pixels of the middle of what it lands on is
	// perfect. With the twist above, that is a drop within 3 pixels.
	perfect: 1.5,
	// Every this many perfect drops in a row gives back a lost life.
	healEvery: 3,

	// The lean of the whole tower. It rocks like a weight on a spring: this
	// many radians a second for a short tower, slowing to leanSlow at leanSlowAt.
	leanQuick: 7,
	leanSlow: 2,
	leanSlowAt: 400,
	leanDamping: 0.09,
	// Radians of lean for each pixel the pile's weight sits off the middle,
	// for a tower 300 pixels tall. A taller tower leans more, in proportion,
	// and more again as it nears leanSoftAt.
	leanPerPixel: 0.006,
	leanSoftAt: 800,
	// Knocks and gusts move a tower shorter than this less, in proportion.
	leanFullAt: 160,
	// The slow sway of a tower left alone, at 300 pixels tall, and how fast it goes.
	leanIdle: 0.012,
	leanIdleRate: 1.1,
	// The rock set off by a loaf landing ten pixels off the middle of a
	// tower 300 pixels tall, and the most any one landing can cause.
	leanKick: 0.08,
	leanKickMost: 0.05,
	// A perfect drop calms the rocking to this share.
	calm: 0.35,
	// Below leanDead the lean pushes nothing. At leanWarn the warning shows,
	// at leanSlip waking cats start to slide, and past leanTopple it all goes.
	leanDead: 0.035,
	leanWarn: 0.055,
	leanSlip: 0.09,
	leanTopple: 0.13,
	// Seconds between the top sleepers being shaken awake by a slipping lean.
	slipEvery: 0.6,

	// Disturbances start once the tower is this tall.
	disturbFrom: 110,
	barkFrom: 190,
	// Seconds of warning before one hits, and between one ending and the next warning.
	disturbWarn: 1.6,
	disturbGap: [ 8, 14 ],
	windSpan: 1.5,
	// The lean a full gust would hold the tower at, at full height.
	windLean: 0.025,
	// How far a gust carries a falling cat, in pixels a second.
	windDrift: 10,
	mouseSpan: 1.2,
	barkSpan: 0.6,
};

/** Seconds for one full swing when the tower's best height is this many pixels. */
export function swingPeriod( peak ) {
	const part = Math.min( 1, Math.max( 0, peak / RULES.swingFastAt ) );
	return RULES.swingSlow + ( RULES.swingFast - RULES.swingSlow ) * part;
}

/** The points of height for a tower this many pixels tall. */
export function heightOf( pixels ) {
	return Math.max( 0, Math.floor( pixels / RULES.unit ) );
}
