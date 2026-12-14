/**
 * Kite day: the numbers the game is tuned by, and the words it teaches
 * with. Nothing here touches the page, so Node can read all of it.
 *
 * Everything is measured in the units of the sky: one unit is one art
 * pixel, x runs right and y runs down from the top of the part of the sky
 * the kite may fly in.
 */

// The simulation's fixed step, in seconds.
export const STEP = 1 / 60;

// An afternoon: three parts, then the sun is down. Three hearts.
export const DAY = {
	length: 180,
	hearts: 3,
	// When each part begins, and what it is called.
	phases: [
		{ name: 'calm', from: 0 },
		{ name: 'gusty', from: 45 },
		{ name: 'sunset', from: 120 },
	],
	// Nothing new arrives this close to a change of part, either side of it.
	quiet: 3,
	// The last light: from when the day's last long chain is dealt, or this moment if there is none, every ring is
	// worth this many times over.
	light: { at: 170, worth: 2 },
};

/** @return {number} Which part of the day a moment is in: 0, 1 or 2. */
export function phaseAt( time ) {
	return time >= DAY.phases[ 2 ].from ? 2 : time >= DAY.phases[ 1 ].from ? 1 : 0;
}

// The sky the kite flies in, the hand that holds the line, and the ground a sinking kite lands on.
export const WORLD = {
	width: 180,
	height: 152,
	anchor: { x: 90, y: 206 },
	// A kite that sinks to the foot of the sky has come down: nothing that matters happens lower than that.
	floor: 152,
};

// Where the player's aim may go. The kite is pulled towards it and the line is let out to reach it.
// It may be put past the sides of the sky by `over`, to lean the kite into a wind that is pushing it the other way.
export const AIM = { left: 6, right: 174, top: 6, bottom: 146, over: 100, start: { x: 90, y: 100 } };

// The line: how short and how long, and how fast it is let out and reeled in, in units a second.
// The line gives a little when the kite comes up hard against it: so stiff, so damped, and never more than `give` units.
export const LINE = { least: 84, most: 224, out: 90, in: 165, ease: 7, spring: 80, damp: 4, give: 6 };
// The hand stops sharply: the line is at the length asked for before the kite is, so the kite arrives with its speed on.
LINE.ease = 15;

export const KITE = {
	// What pulls it down, and what a full wind lifts it with.
	gravity: 140,
	lift: 340,
	// What the air takes off its speed, per second.
	drag: 3.2,
	// How hard it is pulled sideways for each unit the aim is away, and the most that counts.
	steer: 17,
	reach: 100,
	// How hard a full wind pushes it sideways: a gust is a shove that has to be leaned into, not a nudge.
	wind: 440,
	// The kite itself, for what it touches, and how close it may come to the sides and the top.
	radius: 4,
	edge: 5,
	// After a hit it tumbles, out of the player's hands, then cannot be hit again for a while: longer after a tangle,
	// which takes a moment to come clear of.
	tumble: 0.8,
	safe: 2.2,
	tangled: 3.2,
	// A kite that has landed is thrown up again from the child's hands.
	launch: { x: 90, y: 140, speed: -90, safe: 3 },
	// A kite that has come down flutters to the child's hands for this long before it is thrown up again.
	down: 0.45,
};

// Reeling in makes its own wind. Dragging down at `ref` units a second or faster gives all of it;
// it fades in `fade` seconds once the hand stops.
// No pull counts for more than `most` times that, so one hard flick does not last: the line has to be kept coming.
export const PULL = { ref: 30, lift: 0.72, fade: 0.45, most: 1.2 };

// A held key moves the aim this fast, in units a second.
export const KEYS = { steer: 110, reel: 80 };

export const WIND = {
	// How much more of the wind there is at the top of the sky than at the bottom.
	low: 0.55,
	high: 1.5,
	// How much the wind wanders by itself at the top of the sky, by part of the day.
	rough: [ 0.14, 0.34, 0.5 ],
	// A gust is a band of wind that sweeps across. It is announced at the edge it comes from first.
	gust: {
		warn: 1.1,
		// Where its front is when it sets off, outside the sky, and how soft its edges are.
		lead: 16,
		soft: 26,
		lift: 0.2,
		// By part of the day: how strong, how fast across, how long it blows, and how far apart they come.
		strength: [ [ 0.5, 0.7 ], [ 0.8, 1.15 ], [ 1.05, 1.45 ] ],
		speed: [ 80, 92, 108 ],
		blow: [ [ 1.6, 2.2 ], [ 1.7, 2.5 ], [ 1.8, 2.6 ] ],
		every: [ [ 12, 16 ], [ 7.5, 11 ], [ 4.5, 6.5 ] ],
		first: 22,
	},
	// A lull: the wind drops everywhere and the kite sinks unless it is reeled in.
	lull: {
		warn: 1.7,
		ramp: 0.5,
		// What is left of the wind's lift.
		left: 0,
		length: [ 2.4, 3.3 ],
		// The day's last one is this share as long.
		last: 0.6,
		// The windows each one falls in, in seconds.
		windows: [ [ 30, 38 ], [ 62, 76 ], [ 92, 110 ], [ 127, 140 ], [ 150, 161 ] ],
	},
};

export const RING = {
	// How big, by part of the day. A ring in the top band is this much smaller.
	radius: [ 15, 13, 12 ],
	highLess: 1,
	// The kite's middle must come this far inside it.
	inside: 3,
	// How long a single ring stays, and a chain: so long, and so long again for each ring in it.
	single: [ 7, 5.5, 4.5 ],
	chain: [ [ 4.5, 1.1 ], [ 3.6, 0.9 ], [ 3, 0.7 ] ],
	// Seconds between one set being over and the next appearing, by part of the day; after a chain swept whole, a
	// longer beat, so the sweep is seen before anything new is asked for.
	gap: [ 0.9, 0.8, 0.6 ],
	swept: 1.4,
	// How likely a set is to be one ring alone, and to be a hook if it is a chain, by part of the day.
	singles: [ 0.5, 0.25, 0.1 ],
	hooks: [ 1, 0.65, 0.45 ],
	// How many rings a chain has, fewest and most, by part of the day: at sunset they are long sweeps.
	count: [ [ 3, 3 ], [ 3, 4 ], [ 5, 6 ] ],
	// The rings of a chain are a little smaller than one alone, and this far apart along its curve: closer at sunset.
	linked: [ 14, 13, 12 ],
	spacing: [ [ 40, 55 ], [ 40, 55 ], [ 30, 38 ] ],
	// A chain keeps within this much line of the length it is dealt at.
	band: 42,
	// No two rings of a chain are nearer than this, however it winds.
	apart: 28,
	// A kite flown low is dealt chains that keep close to its height, none that climb, and nothing over `top`: low is
	// where it has been, on the whole, over the last `for` seconds.
	low: { y: 95, for: 5, band: 18, top: 85 },
	// A set the kite never came within this far of is let go when its time is up: it ends the run of rings and costs nothing else.
	letGo: 40,
	// The day's last chain: a long curve across the sky, dealt from this moment on while there is time to fly it.
	// The birds have gone home and the clouds hold their fire by then, so that it can be laid and flown.
	// For a kite flown low, or one the long curve cannot be laid for, it is laid low: fewer rings, `least` if there
	// is no room for more, closer strung, and none of them within `clear` of the kite when it appears. It keeps within
	// `band` of the kite's line and under RING.low.top, or for a kite that was not low, `over` above it if that is higher.
	finale: { at: 166, count: [ 6, 7 ], again: [ 4, 4 ], least: 4, low: { count: [ 5, 5 ], least: 4, spacing: [ 25, 30 ], apart: 25, clear: 15, band: 24, over: 22 } },
	// No ring is dealt this near the row a bird is flying along, or under a storm cloud.
	birdRow: 18,
	// The first rings of a day are single, big and stay a long time.
	lessons: 3,
	lessonLife: 12,
	// How fast a set drifts with the wind, in units a second.
	drift: [ 3, 7 ],
	// The last seconds of a set, when its rings drain like a clock.
	last: 2.4,
};

// Where a ring may be: inside the sky by a margin, on a line the kite can be let out or reeled in to.
// A ring keeps further from the trees as the gusts get stronger: so far, by part of the day.
export const ZONE = { left: 30, right: 150, top: 16, bottom: 134, least: 104, most: 214, tree: [ 18, 22, 27 ] };

export const SCORE = {
	ring: 10,
	// A ring is worth this many times over by how high it is: under `bands[ 0 ]` units from the top, under `bands[ 1 ]`, or lower.
	bands: [ 50, 98 ],
	worth: [ 4, 2, 1 ],
	// The streak is counted in twelfths of a step of the multiplier. A ring is worth so many of them by part of
	// the day: a step every six rings, and every four at sunset, when there is furthest to climb.
	rung: 12,
	gain: [ 2, 2, 3 ],
	// The multiplier goes no higher than the part of the day allows: there is always a step still to climb to until sunset.
	tops: [ 4, 5, 8 ],
	// For every ring of a chain flown whole.
	sweep: 5,
	ribbon: 15,
	// A day flown to sundown is paid this share of its score again for each heart brought home.
	home: 0.1,
};

/** @return {number} 4, 2 or 1: how many times over a ring at this height is worth. */
export function band( y ) {
	return SCORE.worth[ y < SCORE.bands[ 0 ] ? 0 : y < SCORE.bands[ 1 ] ? 1 : 2 ];
}

/** @return {number} What the hearts brought home at sundown add to a score. */
export function homeBonus( score, hearts ) {
	return Math.round( score * SCORE.home * hearts );
}

/** @return {number} The multiplier for a streak, in a part of the day. */
export function times( streak, phase = 2 ) {
	return Math.min( SCORE.tops[ phase ], 1 + Math.floor( streak / SCORE.rung ) );
}

/**
 * @return {number} The streak after one more ring or ribbon. It is never banked past the top of the part of
 * the day it is in, so nothing is paid out when the day moves on and no ring has been flown.
 */
export function gained( streak, phase ) {
	return Math.min( SCORE.tops[ phase ] * SCORE.rung - 1, streak + SCORE.gain[ phase ] );
}

// How many steps of the multiplier a missed set costs, and a hit.
export const MISS = { steps: 1, hit: 2 };

/** @return {number} What a missed set leaves of a streak: the multiplier goes down one step, never more. */
export function afterMiss( streak, phase = 2 ) {
	return Math.max( 0, ( times( streak, phase ) - 1 - MISS.steps ) * SCORE.rung );
}

/** @return {number} What a hit leaves of a streak: the multiplier goes down two steps, and the tail with it. */
export function afterHit( streak, phase = 2 ) {
	return Math.max( 0, ( times( streak, phase ) - 1 - MISS.hit ) * SCORE.rung );
}

// The tail: a ribbon for every ring and ribbon flown since the last hit, up to this many. A miss costs it nothing;
// a hit shakes half of it loose. It is not the multiplier, which stops at the top of each part of the day: the tail
// goes on growing until the sun is down.
export const TAIL = { most: 40, full: 78, tips: 3 };

/**
 * @return {number} How many ribbons the tail has for so many rings and ribbons flown since the last hit. Each ribbon
 * costs more as it grows: one a ring to twenty, one for every two to thirty, one for every four to forty, so it is
 * full at 78 rings: late in the day for an average player.
 */
export function tailFor( flown ) {
	const rings = Math.max( 0, Math.floor( flown ) );
	return Math.min( TAIL.most, 2 + Math.min( 18, rings ) + Math.floor( clamp( rings - 18, 0, 20 ) / 2 ) + Math.floor( Math.max( 0, rings - 38 ) / 4 ) );
}

/** @return {number} How many gold tips a full tail wears: one for every twenty rings past what filled it, up to three. */
export function tipsFor( flown ) {
	return Math.max( 0, Math.min( TAIL.tips, Math.floor( ( Math.floor( flown ) - TAIL.full ) / 20 ) ) );
}

/** @return {number} What a hit leaves of the rings and ribbons the tail is made from: half. */
export function afterHitTail( flown ) {
	return Math.floor( flown / 2 );
}

// A ribbon now and then. In a lull one is hung a little way along the line from the kite, towards the top of the
// sky, so that a kite reeled in and steered to it collects it: so far along, and it stays a second past the lull.
export const RIBBON = { every: [ 13, 19 ], life: 7, radius: 9, first: 26, lull: 18 };

export const BIRD = {
	// Shown at the edge it will come from this long before it does.
	warn: 1.7,
	// What touches, and how close a bird may pass without touching to be a near miss, worth a ring at that height.
	radius: 4,
	near: 20,
	// A bird that will be where the kite is this soon is marked, so a hit is never a surprise.
	mark: 0.9,
	speed: [ [ 46, 56 ], [ 58, 72 ], [ 70, 86 ] ],
	every: [ [ 9, 13 ], [ 7, 10.5 ], [ 4.4, 6.2 ] ],
	first: 17,
	// How likely a flight is to be two or three birds, by part of the day, and how they are spaced.
	flock: [ 0, 0.3, 0.4 ],
	spread: { x: 22, y: 15 },
	// Where they fly: mostly up where the points are.
	top: 14,
	bottom: 118,
};

// The two trees: the part of each that snags a kite.
export const TREES = [
	{ x: 4, y: 128, radius: 24 },
	{ x: 177, y: 131, radius: 21 },
];

export const STORM = {
	width: 46,
	height: 16,
	speed: [ 7, 10 ],
	top: 14,
	bottom: 36,
	// It flickers for this long, then strikes for this long.
	warn: 1.8,
	strike: 0.45,
	every: [ 4.2, 5.8 ],
	// The bolt falls this far under the cloud, this wide.
	bolt: { reach: 44, half: 7 },
	// Not until all of it has been in the sky this long.
	settle: 1.5,
};

export const RIVAL = {
	warn: 1.6,
	// How long it takes to come in and to go, and how long it stays.
	enter: 7,
	stay: [ 14, 18 ],
	radius: 7,
	// How near a kite may come to the other's line, and how far from it, or from the other kite, rings are kept.
	line: 3,
	clear: 16,
	// Where it wanders, for a rival on the right; one on the left is the mirror of it.
	home: { x: 142, y: 88 },
	roam: { x: 20, y: 26 },
	from: { x: 204, y: 112 },
	anchor: { x: 216, y: 240 },
};

// Every day forgives this many hits in its first seconds: a spare heart, shown beside the others until it is used or the time is up.
export const SPARE = { hits: 1, until: 30 };
// On a player's first days the afternoon leans this much as hard in its first part.
export const GENTLE_DAY = { share: 0.5 };

// The lines of coaching and of news. Short enough to read at a glance.
export const LINES = {
	drag: ( keys ) => ( keys ? 'Arrow keys move the cross.' : 'Drag the cross. Kite follows.' ),
	rings: () => 'Fly through the rings.',
	reel: ( keys ) => ( keys ? 'Up lets out. Down reels in.' : 'Drag down: reel in. Up: let out.' ),
	high: () => 'Higher rings are worth more.',
	lull: ( keys ) => ( keys ? 'Wind dropping: hold Down!' : 'Wind dropping: drag down!' ),
	lean: () => 'Wind holds it off: aim past.',
	taken: () => 'A cloud took a ring.',
	gust: () => 'Gust coming. Lean into it.',
	bird: () => 'Bird! Fly over or under.',
	storm: () => 'Flicker, then lightning.',
	rival: () => 'Keep off the other line.',
	spared: ( keys, kind ) => `${ { tree: 'Snagged', bird: 'Bird', storm: 'Struck', rival: 'Tangled', land: 'Down' }[ kind ] || 'Hit' }. Spare heart used.`,
	gusty: () => 'The wind is getting up.',
	sunset: () => 'Sunset. Storm clouds about.',
	sweep: () => 'Clean sweep!',
	light: () => 'Last light! Rings count double.',
	again: () => 'One more curve!',
	letgo: () => 'Rings let go. Nothing lost.',
	missed: ( keys, now ) => ( now ? `Missed: down to x${ now }` : 'Missed' ),
	tree: () => 'Snagged in a tree.',
	struck: () => 'Struck by lightning.',
	pecked: () => 'Knocked by a bird.',
	close: () => 'Close one!',
	tangled: () => 'Tangled lines.',
	down: () => 'Kite down.',
};

// What the end of a day is called, by what took the last heart.
export const ENDINGS = { sundown: 'Sundown', tree: 'Snagged', bird: 'Knocked down', storm: 'Struck', rival: 'Tangled', land: 'Kite down' };

/**
 * A stream of numbers from 0 up to 1, made from a seed alone.
 *
 * @param {number} seed
 * @return {Function}
 */
export function rng( seed ) {
	let state = ( seed >>> 0 ) || 1;
	return () => {
		state = ( state + 0x6d2b79f5 ) >>> 0;
		let mixed = state;
		mixed = Math.imul( mixed ^ ( mixed >>> 15 ), mixed | 1 );
		mixed ^= mixed + Math.imul( mixed ^ ( mixed >>> 7 ), mixed | 61 );
		return ( ( mixed ^ ( mixed >>> 14 ) ) >>> 0 ) / 4294967296;
	};
}

export const clamp = ( value, least, most ) => Math.max( least, Math.min( most, value ) );
export const between = ( roll, [ least, most ] ) => least + ( most - least ) * roll;
export const smooth = ( share ) => {
	const held = clamp( share, 0, 1 );
	return held * held * ( 3 - 2 * held );
};
