/**
 * Every number that shapes a level of Comet Gardener. Distances are field
 * units (one art pixel each), times are seconds unless they say steps.
 */

// One step of the simulation. A seed in flight, the dotted preview and the
// solver all move by exactly this, so they cannot disagree.
export const STEP = 1 / 60;

// The garden is the same size on every screen, so a level is the same level
// everywhere. A seed is lost once it is `out` beyond the edge.
export const FIELD = { width: 180, height: 270, out: 6 };

// Aim is a whole number of half degrees and power a whole number of steps, so
// a shot is two small integers and the same two always fly the same path.
export const ANGLES = 720;
export const POWERS = 50;

export const SEED = {
	radius: 1.5,
	// Launch speed at power 0 and at full power.
	slow: 60,
	fast: 175,
	// A seed still flying after this many steps (8 seconds) drifts off to sleep,
	// and so does one that has slowed to `stall` out in the open.
	life: 480,
	stall: 10,
};

// Pull toward a body at distance d inside its ring: G * mass * (1/d² - 1/ring²).
// It fades to nothing at the ring, so crossing the dotted line never jerks.
export const G = 1350;
// Out in the open a seed loses this share of its speed each second, so how
// hard it is thrown is how far it goes.
export const DRAG = 0.55;

/*
 * The bodies. `mass` and `ring` are worked out from the radius.
 *
 * rock    bare until a seed lands; then a garden, and an obstacle
 * ice     a seed bounces off it once, and sticks the second time it touches
 * puff    a cloud with no surface: pure pull, for swinging round
 * pebble  small, heavy and hungry: it swallows any seed that touches it
 *
 * Inside a ring the open drag gives way to the body's own air. It is `thin`
 * for a seed going round, and leans much harder (`settle`) on one that is
 * falling in or climbing out. So a seed that skims past is caught, laps the
 * rock on a shrinking loop and lands; one that passes wide swings by and
 * keeps most of its speed. A cloud has no air at all: whatever goes in comes
 * out as fast as it went in, flung round by as much as a whole turn. A seed
 * that starts too deep in a cloud to climb out is let go after a lap and a
 * half (TRICK.fling), so nothing circles a cloud until it falls asleep.
 */
export const KINDS = {
	rock: { solid: true, blooms: true, thin: 0.2, settle: 10, mass: ( r ) => r * r, ring: ( r ) => Math.round( r * 2.2 + 14 ) },
	ice: { solid: true, blooms: true, thin: 0.2, settle: 10, mass: ( r ) => r * r, ring: ( r ) => Math.round( r * 2.2 + 14 ) },
	puff: { solid: false, blooms: false, thin: 0, settle: 0, mass: ( r ) => r * r * 0.8, ring: ( r ) => Math.round( r * 2.2 + 12 ) },
	// The pebble has no air either: it only swallows what touches it, and slings the rest.
	pebble: { solid: true, blooms: false, thin: 0, settle: 0, mass: () => 170, ring: () => 36 },
};

export const ICE = {
	// The share of its speed a seed keeps along the bounce, and across it.
	bounce: 0.6,
	slide: 0.9,
};

// A moonlet goes round its parent one station per seed thrown: `stations` to
// a lap, taking `steps` steps of the flight to get to the next one.
export const MOON = { stations: 6, steps: 120 };

export const TRICK = {
	// A body has swung a seed when the seed leaves that body's ring heading at
	// least a sixth of a turn from how it came in: this is the cosine of that.
	swing: 0.5,
	// Quarter turns round one body that count as a full orbit.
	orbit: 5,
	// A cloud or a pebble, having no air to bring a seed down, lets go of one
	// that has gone this many quarter turns round it, and the seed flies on.
	fling: 6,
};

// After a seed comes to rest: the hop to the new rock, or the pause after a miss.
export const SETTLE = { bloom: 30, miss: 18 };

// What the solver and the check call a shot a thumb can make: it must still
// land when the aim is this far off either way, and the power too.
export const TOLERANCE = { angle: 4, power: 2 };

export const LEVELS_PER_GARDEN = 8;

/*
 * Sine and cosine from sums and products only, so that they come out the same
 * to the last bit in every browser. Math.sin makes no such promise.
 */
const TAU = 6.283185307179586;
function sine( x ) {
	// x is between -pi/2 and pi/2.
	const x2 = x * x;
	return x * ( 1 + x2 * ( -1 / 6 + x2 * ( 1 / 120 + x2 * ( -1 / 5040 + x2 * ( 1 / 362880 + x2 * ( -1 / 39916800 + x2 * ( 1 / 6227020800 ) ) ) ) ) ) );
}
const COS = new Float64Array( ANGLES );
const SIN = new Float64Array( ANGLES );
for ( let index = 0; index < ANGLES; index++ ) {
	// Each quarter turn is read from the first, so the table is exactly symmetric.
	const quarter = ANGLES / 4;
	const within = index % quarter;
	const s = sine( ( within / ANGLES ) * TAU );
	const c = sine( ( ( quarter - within ) / ANGLES ) * TAU );
	const turn = Math.floor( index / quarter );
	COS[ index ] = [ c, -s, -c, s ][ turn ];
	SIN[ index ] = [ s, c, -s, -c ][ turn ];
}

/** Wraps any whole number to an angle index. */
export const wrap = ( angle ) => ( ( angle % ANGLES ) + ANGLES ) % ANGLES;
/** The x of a unit vector at this angle index. Angle 0 points right; they turn clockwise on screen. */
export const cosOf = ( angle ) => COS[ wrap( angle ) ];
export const sinOf = ( angle ) => SIN[ wrap( angle ) ];

/** Launch speed for a power step. */
export const speedOf = ( power ) => SEED.slow + ( ( SEED.fast - SEED.slow ) * power ) / POWERS;

/** The angle index nearest to a direction. Only ever used on what the thumb did, never inside a flight. */
export function angleOf( x, y ) {
	return wrap( Math.round( ( Math.atan2( y, x ) / TAU ) * ANGLES ) );
}

/** A small seeded random number generator: whole-number sums, the same everywhere. */
export function seeded( seed ) {
	let state = seed | 0;
	return () => {
		state = ( state + 0x6d2b79f5 ) | 0;
		let value = Math.imul( state ^ ( state >>> 15 ), 1 | state );
		value = ( value + Math.imul( value ^ ( value >>> 7 ), 61 | value ) ) ^ value;
		return ( ( value ^ ( value >>> 14 ) ) >>> 0 ) / 4294967296;
	};
}

/**
 * Stars for a cleared level. Three mean no seed was lost. Two mean the level
 * ended within one seed of its spares, which a trick's seed back can make up.
 * A level that ran out and was finished on a seed given then earns one.
 *
 * @param {number} seedsLeft Seeds in hand at the end.
 * @param {number} spares    Seeds the level gives beyond one a rock.
 * @param {number} lost      Seeds that bloomed nothing.
 * @param {number} mercy     Seeds given after running out.
 */
export function starsFor( seedsLeft, spares, lost = 0, mercy = 0 ) {
	if ( mercy > 0 ) {
		return 1;
	}
	if ( lost === 0 ) {
		return 3;
	}
	return seedsLeft >= spares - 1 ? 2 : 1;
}
