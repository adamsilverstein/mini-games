/**
 * Night train: every number the game is tuned by, in one place. Nothing here
 * touches the page, so Node can read it too.
 *
 * Distances are art pixels along the line, measured up the screen. The train
 * only ever moves forward, so a place on the line is one number, "s".
 */

export const STEP = 1 / 60;

// What the player can see. The layout must give at least this much line ahead
// of the engine on every screen, and the fairness check assumes no more.
export const VIEW = {
	// Art pixels of line ahead of the engine that are always in view.
	look: 170,
	// The engine's nose sits this far above the bottom of the screen.
	headFromBottom: 106,
	// The band of sky at the top, which the HUD sits on.
	sky: 34,
};

// Art pixels a second.
export const SPEED = {
	start: 44,
	end: 88,
	// How quickly the train takes up a new speed.
	accel: 30,
	// Each night after the first is this much quicker, up to the cap.
	nightGain: 0.06,
	nightCap: 1.18,
	// With the steam gone the train runs at this share of its speed.
	noSteam: 0.8,
};

export const JOURNEY = {
	// Where the generator stops adding junctions and lays the terminus.
	length: 10700,
	// Seconds from departure to sunrise on the first night. Arriving sooner is on time.
	sunrise: 184,
	// The train brakes over this much line into the terminus.
	arrive: 150,
	// A share of the night's passengers, added for arriving on time.
	onTime: 0.2,
};

export const STEAM = {
	// Seconds a full boiler lasts.
	lasts: 45,
	// What a coal siding adds.
	coal: 0.7,
	// Under this the gauge shows low.
	low: 0.25,
};

export const STREAK = {
	// Stations in a row that raise the multiplier one step.
	step: 3,
	// The highest multiplier.
	top: 5,
	// What passing up a station that was on offer takes off the streak.
	miss: 2,
	// What an early whistle at a level crossing adds to the streak.
	whistle: 2,
};

export const GRACE = {
	// A late tap can still save the train while the engine's nose is this far past the points.
	px: 14,
};

// The points must have been set for the crossing's branch this far ahead for the whistle.
// And the whistle brings this many more to the next platform, whatever the multiplier.
export const WHISTLE = { early: 90, fare: 5 };

// The reaction time the game is built around: an average player, in seconds.
export const REACTION = 0.6;

export const GEO = {
	// The gantry of signs stands this far before its points.
	gantry: 44,
	// A fork's signs hang on a bracket beside the line, this far before its points.
	gantryFork: 12,
	// Branches of a two way and a three way junction sit this far from the line.
	two: [ -32, 32 ],
	three: [ -44, 0, 44 ],
	fork: [ -20, 20 ],
	// Line taken to swing out to a branch, and back in.
	diverge: 44,
	divergeFork: 28,
	merge: 46,
	// The blades: the first stretch of a branch, where it has barely left the line.
	blade: 14,
	bladeShare: 0.1,
	// The arrow that shows which way the points lie sits this far past them.
	arrow: 26,
	arrowFork: 18,
	// Room a station, a coal stage or a crossing takes on its branch.
	content: 52,
	station: 36,
	// A buffer stop stands this far along its branch.
	buffer: 24,
	// From the mouth of a tunnel to the points after it.
	afterTunnel: 26,
	// From the gantry to the mouth of its tunnel.
	beforeTunnel: 28,
};

// The second junction of a fork, measured from the first.
export const FORK = {
	// Seconds between the two sets of points, for the tightest fork and the loosest.
	// Early forks are no tighter than "gentle"; by the middle of the night the tightest is "tight".
	gentle: 1.3,
	tight: 0.74,
	loose: 1.3,
	// Art pixels the first branch needs to swing clear before it can fork.
	room: 46,
	// Seconds from a tunnel's mouth to a fork beyond it.
	afterTunnel: 1.35,
	// How often a fork with a buffer starts with its points set for the buffer.
	toBuffer: 0.8,
};

// People waiting at a station, by how many marks its sign shows.
export const CROWDS = [ null, [ 2, 3 ], [ 4, 6 ], [ 7, 9 ] ];

// The landscape, by how far along the journey it ends.
export const REGIONS = [
	{ name: 'city', until: 0.14 },
	{ name: 'suburbs', until: 0.3 },
	{ name: 'fields', until: 0.5 },
	{ name: 'forest', until: 0.68 },
	{ name: 'mountains', until: 0.86 },
	{ name: 'seaside', until: 2 },
];

/** @return {string} The landscape at a share of the journey. */
export function regionAt( progress ) {
	return REGIONS.find( ( region ) => progress < region.until ).name;
}

/** How much quicker a night is than the first. */
export function nightPace( night ) {
	return Math.min( SPEED.nightCap, 1 + SPEED.nightGain * ( night - 1 ) );
}

/**
 * The train's speed with steam up.
 *
 * @param {number} progress Share of the journey done, 0 to 1.
 * @param {number} night    Counted from 1.
 * @return {number} Art pixels a second.
 */
export function cruise( progress, night = 1 ) {
	const share = Math.max( 0, Math.min( 1, progress ) );
	return ( SPEED.start + ( SPEED.end - SPEED.start ) * share ) * nightPace( night );
}

/**
 * How far through its timetable a train at full steam is, 0 to 1, for a
 * share of the line done. The train speeds up as it goes, so the first half
 * of the line takes more than half the night.
 */
export function timetable( progress ) {
	const gain = ( SPEED.end - SPEED.start ) / SPEED.start;
	return Math.log( 1 + gain * Math.max( 0, Math.min( 1, progress ) ) ) / Math.log( 1 + gain );
}

/** The multiplier a streak earns. */
export function streakTimes( streak ) {
	return 1 + Math.min( STREAK.top - 1, Math.floor( streak / STREAK.step ) );
}

// Windows on the train, and how many passengers light each one.
export const TRAIN = { carriages: 4, windows: 8 };
export const WINDOWS = TRAIN.carriages * TRAIN.windows;

/** How many windows are lit with this many aboard: quick at first, a full train for a fine night. */
export function litWindows( passengers ) {
	let lit = 0;
	while ( lit < WINDOWS && passengers >= Math.round( 0.9 * ( lit + 1 ) ** 2 ) ) {
		lit++;
	}
	return lit;
}

/**
 * A small seeded random number generator.
 *
 * @param {number} seed
 * @return {Function} Returns a number from 0 up to 1.
 */
export function rng( seed ) {
	let state = seed | 0;
	return () => {
		state = ( state + 0x6d2b79f5 ) | 0;
		let value = Math.imul( state ^ ( state >>> 15 ), 1 | state );
		value = ( value + Math.imul( value ^ ( value >>> 7 ), 61 | value ) ) ^ value;
		return ( ( value ^ ( value >>> 14 ) ) >>> 0 ) / 4294967296;
	};
}
