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
		{ name: 'gusty', from: 56 },
		{ name: 'sunset', from: 120 },
	],
	// Nothing new arrives this close to a change of part, either side of it.
	quiet: 3,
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
export const AIM = { left: 6, right: 174, top: 6, bottom: 146, start: { x: 90, y: 100 } };

// The line: how short and how long, and how fast it is let out and reeled in, in units a second.
export const LINE = { least: 84, most: 224, out: 90, in: 120, ease: 7 };

export const KITE = {
	// What pulls it down, and what a full wind lifts it with.
	gravity: 140,
	lift: 340,
	// What the air takes off its speed, per second.
	drag: 3.2,
	// How hard it is pulled sideways for each unit the aim is away, and the most that counts.
	steer: 17,
	reach: 46,
	// How hard a full wind pushes it sideways.
	wind: 90,
	// The kite itself, for what it touches, and how close it may come to the sides and the top.
	radius: 4,
	edge: 5,
	// After a hit it tumbles, out of the player's hands, then cannot be hit again for a while.
	tumble: 0.8,
	safe: 2.2,
	// A kite that has landed is thrown up again from the child's hands.
	launch: { x: 90, y: 140, speed: -90, safe: 3 },
};

// Reeling in makes its own wind. Dragging down at `ref` units a second or faster gives all of it;
// it fades in `fade` seconds once the hand stops.
export const PULL = { ref: 14, lift: 0.66, fade: 0.45 };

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
		left: 0.1,
		length: [ 2.4, 3.3 ],
		// The windows each one falls in, in seconds.
		windows: [ [ 36, 46 ], [ 64, 78 ], [ 92, 110 ], [ 127, 142 ], [ 153, 170 ] ],
	},
};

export const RING = {
	// How big, by part of the day. A ring in the top band is this much smaller.
	radius: [ 15, 13, 12 ],
	highLess: 1,
	// The kite's middle must come this far inside it.
	inside: 2,
	// How long a single ring stays, and a chain: so long, and so long again for each ring in it.
	single: [ 7.5, 6.5, 6 ],
	chain: [ [ 5.5, 1.3 ], [ 5, 1.2 ], [ 4.6, 1.1 ] ],
	// Seconds between one set being over and the next appearing.
	gap: 0.9,
	// The rings of a chain are a little smaller than one alone, and this far apart along its curve.
	linked: [ 13, 12, 11 ],
	spacing: [ 25, 28 ],
	// The first rings of a day are single, big and stay a long time.
	lessons: 3,
	lessonLife: 12,
	// How fast a set drifts with the wind, in units a second.
	drift: [ 3, 7 ],
	// The last seconds of a ring, when it is drawn broken.
	last: 1.6,
};

// Where a ring may be: inside the sky by a margin, on a line the kite can be let out or reeled in to.
export const ZONE = { left: 30, right: 150, top: 14, bottom: 134, least: 94, most: 214, tree: 18 };

export const SCORE = {
	ring: 10,
	// A ring is worth this many times over by how high it is: under `bands[ 0 ]` units from the top, under `bands[ 1 ]`, or lower.
	bands: [ 50, 98 ],
	// The multiplier goes up one for every this many in a row, as far as `top`.
	step: 4,
	top: 5,
	// For every ring of a chain flown whole.
	sweep: 5,
	ribbon: 15,
};

/** @return {number} 3, 2 or 1: how many times over a ring at this height is worth. */
export function band( y ) {
	return y < SCORE.bands[ 0 ] ? 3 : y < SCORE.bands[ 1 ] ? 2 : 1;
}

/** @return {number} The multiplier for a streak. */
export function times( streak ) {
	return Math.min( SCORE.top, 1 + Math.floor( streak / SCORE.step ) );
}

// How many steps of the multiplier a missed set costs.
export const MISS = { steps: 1 };

/** @return {number} What a missed set leaves of a streak: the multiplier goes down one step, never more. */
export function afterMiss( streak ) {
	return Math.max( 0, ( times( streak ) - 1 - MISS.steps ) * SCORE.step );
}

// The tail: a ribbon for each ring of the streak, up to this many.
export const TAIL = { most: 18 };

/** @return {number} How many ribbons the tail has for a streak. */
export function tailFor( streak ) {
	return Math.min( TAIL.most, 2 + streak );
}

export const RIBBON = { every: [ 13, 19 ], life: 7, radius: 9, first: 26 };

export const BIRD = {
	// Shown at the edge it will come from this long before it does.
	warn: 1.7,
	radius: 6,
	speed: [ [ 46, 56 ], [ 58, 72 ], [ 70, 86 ] ],
	every: [ [ 9, 13 ], [ 6, 9 ], [ 4, 6 ] ],
	first: 17,
	// How likely a flight is to be two or three birds, by part of the day, and how they are spaced.
	flock: [ 0, 0.3, 0.6 ],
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
	every: [ 3.6, 5 ],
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
	// How near a kite may come to the other's line.
	line: 3,
	// Where it wanders, for a rival on the right; one on the left is the mirror of it.
	home: { x: 142, y: 72 },
	roam: { x: 20, y: 30 },
	from: { x: 204, y: 112 },
	anchor: { x: 216, y: 240 },
};

// A first day forgives this many hits in its first seconds.
export const SPARE = { hits: 1, until: 30 };

// The lines of coaching and of news. Short enough to read at a glance.
export const LINES = {
	drag: ( keys ) => ( keys ? 'Arrow keys steer the kite.' : 'Drag to steer the kite.' ),
	rings: () => 'Fly through the rings.',
	reel: ( keys ) => ( keys ? 'Up lets out line. Down reels in.' : 'Drag up to climb, down to reel in.' ),
	high: () => 'Higher rings are worth more.',
	lull: ( keys ) => ( keys ? 'Wind dropping: hold Down!' : 'Wind dropping: drag down!' ),
	gust: () => 'Gust coming. Steer into it.',
	bird: () => 'Bird! Fly over or under.',
	storm: () => 'Lightning strikes after the flicker.',
	rival: () => 'Keep clear of the other line.',
	spared: () => 'Snagged. That one was free.',
	gusty: () => 'The wind is getting up.',
	sunset: () => 'Sunset. Storm clouds about.',
	sweep: () => 'Clean sweep!',
};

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
