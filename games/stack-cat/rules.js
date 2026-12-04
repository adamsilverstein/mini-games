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
	// Cats that leave within this many seconds of one that cost a life cost nothing more.
	fallGrace: 1.5,
	// Once the tower is this many pixels tall, about three cats, a dropped cat that comes to rest
	// on the cushion beside it has missed, and leaves. A cat resting on other cats never does.
	strayTall: 40,
	// No drop may take longer than this to land or leave.
	fallLimit: 4,
	// A falling cat this deep into the side of another has been jammed into a gap, and wriggles up out of it.
	squeeze: 2,
	// Pixels of tower for one point of height.
	unit: 2,

	// The cat on the yarn swings this far each side of the middle: swingOpen
	// for the first openDrops cats, so any tap lands on the cushion, then it
	// opens out to swingReach at swingOpenRate pixels a second.
	swingReach: 50,
	swingOpen: 33,
	openDrops: 4,
	swingOpenRate: 5,
	// Seconds for a full swing there and back: at the start, and once the
	// tower is swingFastAt pixels tall. The swing is fastest in the middle,
	// so these are the tightest windows a player meets (check-play.mjs
	// prints them from these numbers):
	//
	//   height  swing  speed     on a loaf, 11 px   perfect, 3 px
	//   first 4 3.4 s   61 px/s  any tap lands      +-49 ms
	//     0     3.4 s   92 px/s  +-119 ms           +-32 ms
	//    60     3.0 s  104 px/s  +-106 ms           +-29 ms
	//   120     2.7 s  118 px/s  +-93 ms            +-25 ms
	//   180+    2.3 s  137 px/s  +-81 ms            +-22 ms
	//
	// A falling cat also makes up half its error, up to 4 px, so a loaf
	// lands safely on a loaf from 15 px out: +-162 ms at first, +-110 ms late.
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
	// While the lean warning shows, a drop on the high side is not drawn back to the
	// middle, only back to within this share of the half width of the cat below.
	steerHigh: 0.45,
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
	// Radians of lean for each pixel the top of the pile sits off the middle,
	// for a tower 300 pixels tall. A taller tower leans more, in proportion,
	// and more again as it nears leanSoftAt. In working out where the top
	// sits, each cat down the tower counts leanFade as much as the one above.
	leanPerPixel: 0.0065,
	leanSoftAt: 800,
	leanFade: 0.5,
	// The weight of the pile tips it this slowly: seconds to get most of the way.
	leanCreep: 2.5,
	// Nothing slides or topples until the warning has been showing this long.
	warnLead: 1,
	// The warning comes on once the lean has held past leanWarn this long.
	warnHold: 0.5,
	// The arrow changes sides only once the settled lean is this far the other way.
	arrowHold: 0.012,
	// Past leanSlip the top of the tower bends over further: from curlFrom of
	// the way up, by up to curl times the lean again.
	curl: 0.6,
	// The height of tower at which the top's sideways travel stops growing.
	swayFull: 190,
	curlFrom: 0.66,
	// At leanTopple the tower hangs at the brink. The cat that decides it
	// must be dropped at least brinkAfter seconds after the warning came on,
	// and the tower waits brinkHold seconds for a player who does not drop.
	brinkAfter: 1.9,
	brinkHold: 2.5,
	// To save it, that cat's middle must land this far to the high side of the middle of the cat
	// below, as drawn. See brinkAimFor(): a long cat needs none, and a kitten is too light to save it.
	brinkAim: 2,
	// Phew is said only for a lean that got this far, and not within phewEvery seconds of the last.
	phewLean: 0.11,
	phewEvery: 15,
	// A save rocks the tower back by brinkSwing and takes its settled lean to brinkEase of what it was.
	brinkSwing: 0.09,
	brinkEase: 0.5,
	// Any cat set down on the high side of a leaning tower takes this much off the lean straight away.
	highEase: 0.02,
	// A long cat laid on the high side of a leaning tower takes this much off the lean: one level of warning.
	longRescue: 0.035,
	// A chonk landing within this many pixels of the middle calms the rocking.
	chonkCalm: 4,
	// After a third perfect with no life to give back, this many landings do not rock the tower.
	calmDrops: 2,
	// A cat landing with its middle up to clawReach pixels past the edge of
	// the cat below hangs on and scrambles back to clawGrip pixels inside it.
	clawReach: 7,
	clawReachLong: 13,
	// A round cat and a kitten hold on less far out: past these they fall, with no false hope.
	clawReachRound: 5,
	clawReachKitten: 4,
	clawGrip: 4,
	clawPace: 40,
	// How fast a cat lost in play floats down, in pixels a second.
	floatDown: 170,
	// The harmless sway of a tower of five cats or so.
	leanEarly: 0.016,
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
	// at leanSlip the top sleeper is shaken loose and slides, and past leanTopple it all goes.
	leanDead: 0.035,
	leanWarn: 0.055,
	leanSlip: 0.09,
	leanTopple: 0.13,
	// A lean held past leanSlip for slipAfter seconds shakes the top sleeper loose; the next goes slipEvery seconds later.
	slipAfter: 1.2,
	slipEvery: 4,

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

/**
 * How far past the edge of the cat below a cat of this type can land and still
 * hang on and scramble up. It is set to what really holds for each.
 *
 * @param {string} type
 * @return {number} Pixels.
 */
export function clawReachFor( type ) {
	return { long: RULES.clawReachLong, round: RULES.clawReachRound, kitten: RULES.clawReachKitten }[ type ] ?? RULES.clawReach;
}

/**
 * How far to the high side of the cat below a cat of this type must land to
 * save a tower at the brink. Each cat's job shows here: a long cat saves it
 * anywhere on the high half, and a kitten cannot save it at all.
 *
 * @param {string} type
 * @return {number} Pixels; Infinity for never.
 */
export function brinkAimFor( type ) {
	if ( type === 'kitten' ) {
		return Infinity;
	}
	return type === 'long' ? 0 : RULES.brinkAim;
}

/** Seconds for one full swing when the tower's best height is this many pixels. */
export function swingPeriod( peak ) {
	const part = Math.min( 1, Math.max( 0, peak / RULES.swingFastAt ) );
	return RULES.swingSlow + ( RULES.swingFast - RULES.swingSlow ) * part;
}

/** The points of height for a tower this many pixels tall. */
export function heightOf( pixels ) {
	return Math.max( 0, Math.floor( pixels / RULES.unit ) );
}
