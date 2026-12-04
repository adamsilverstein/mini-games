/**
 * Every number the game is tuned by. The simulation, the spawner, the bots
 * and the check tools all read from here, so nothing is tuned in two places.
 *
 * Distances are in floors and times in seconds. Floors are counted from 0
 * here; the screen shows them from 1.
 */

export const STEP = 1 / 60;

export const CAR = {
	capacity: 4,
	// Floors a second at full speed, and how hard it speeds up and brakes.
	maxSpeed: 5.5,
	accel: 30,
	brake: 26,
	// The doors. Opening is what a stop costs: nobody steps through until they
	// are open. Closing costs nothing, because the car leaves at once and the
	// gates are pulled shut on the move.
	doorOpen: 0.35,
	doorClose: 0.2,
	// A thumb must steer this far, in floors, before open doors start to close.
	nudge: 0.12,
	// With a kid aboard the car stops this long at every floor it passes.
	kidPause: 0.3,
};

/**
 * Who rides. Each has one rule of its own that changes what the operator
 * should do.
 *
 * patience: seconds they will wait. tip: coins at full speed. board: seconds
 * they take to step in.
 */
export const TYPES = {
	// The standard.
	clerk: { name: 'Clerk', patience: 24, tip: 10, board: 0.16, note: '' },
	// In a hurry: half the patience, more than twice the tip.
	courier: { name: 'Courier', patience: 13, tip: 24, board: 0.12, note: 'In a hurry, tips big' },
	// Waits for ages, tips little, and takes a full second to step in.
	granny: { name: 'Granny', patience: 44, tip: 7, board: 1, note: 'Patient, boards slowly' },
	// Presses every button: the car stops at each floor it passes.
	kid: { name: 'Kid', patience: 22, tip: 9, board: 0.16, note: 'Stops the car at every floor' },
	// Rides alone or not at all.
	star: { name: 'Star', patience: 34, tip: 34, board: 0.2, alone: true, note: 'Only rides alone' },
};

export const PATIENCE = {
	// A rider's patience drains this much slower than a waiter's.
	rideRate: 0.4,
	// The warning shows for the last seconds of a wait, measured in real time.
	warn: 5.5,
	// Stepping into the car is a relief: patience is topped up to this share
	// if it was lower, so a last-second rescue is a rescue.
	relief: 0.25,
	// A passenger is "fidgeting" below this share of their patience.
	fidget: 0.55,
};

export const TIPS = {
	// The full tip is paid while this share of patience is still left.
	fullAbove: 0.7,
	// And nothing but a token coin once it is down to this share.
	noneBelow: 0.15,
	// Tips for k passengers let out at one floor in one stop are multiplied.
	combo: [ 1, 1, 2, 3, 4 ],
	// A sweep: deliveries at this many stops in a row without turning back.
	sweepFrom: 3,
	sweepBonus: 6,
	sweepMost: 18,
	// A round with no strike pays this on top.
	cleanRound: 30,
};

export const STRIKES = {
	most: 3,
	// After a strike nobody's patience drains for this long, so one mistake
	// cannot take a second strike before the operator can answer it.
	grace: 4.5,
	// Nobody storms off this early in a session, whatever happens.
	firstSafe: 22,
	// A first-time player is safe until their first delivery, up to this long.
	lessonSafe: 75,
};

export const SHIFT = {
	// Seconds passengers keep arriving in a round. The round ends once the
	// building is empty after that.
	length: 39,
	// If nobody is waiting or riding, the next passenger comes this soon.
	idle: 0.5,
	first: 0.7,
	// Most people waiting on one floor: as many as fit a wing with their signs readable.
	perFloor: 4,
	// A rush is announced this long before the lobby fills.
	rushWarn: 3,
	rushGap: 0.55,
};

/**
 * The session: one entry per round. every: nominal seconds between arrivals.
 * patience: a scale on everyone's patience. mix: how often each type turns
 * up. rush: when the lobby fills, and with how many.
 */
export const ROUNDS = [
	{ floors: 4, every: 2.2, patience: 1.05, mix: { clerk: 1 } },
	{ floors: 5, every: 1.3, patience: 0.72, mix: { clerk: 0.7, courier: 0.3 }, intro: 'courier' },
	{ floors: 6, every: 1.4, patience: 0.76, mix: { clerk: 0.5, courier: 0.22, granny: 0.28 }, intro: 'granny', rush: { at: 20, count: 4 } },
	{ floors: 7, every: 1.55, patience: 0.84, mix: { clerk: 0.42, courier: 0.2, granny: 0.2, kid: 0.18 }, intro: 'kid', rush: { at: 18, count: 5 } },
	{ floors: 8, every: 1.5, patience: 0.86, mix: { clerk: 0.4, courier: 0.2, granny: 0.16, kid: 0.14, star: 0.1 }, intro: 'star', rush: { at: 16, count: 5 } },
	// Past the session: only reached through the debug hook.
	{ floors: 9, every: 1.4, patience: 0.84, mix: { clerk: 0.4, courier: 0.22, granny: 0.14, kid: 0.14, star: 0.1 }, rush: { at: 16, count: 6 } },
];

// How many rounds make a session.
export const SESSION = 5;
export const MAX_FLOORS = 9;

/** The rules of a round, counted from 1. Rounds past the list repeat the last. */
export const roundRules = ( round ) => ROUNDS[ Math.max( 0, Math.min( ROUNDS.length, round ) - 1 ) ];

/**
 * A small repeatable random number generator kept as one integer, so a run
 * that holds it can be copied with structuredClone().
 *
 * @param {{rng: number}} holder Anything with an integer `rng` field.
 * @return {number} From 0 up to, but not including, 1.
 */
export function draw( holder ) {
	let value = ( holder.rng = ( holder.rng + 0x6d2b79f5 ) | 0 );
	value = Math.imul( value ^ ( value >>> 15 ), value | 1 );
	value ^= value + Math.imul( value ^ ( value >>> 7 ), value | 61 );
	return ( ( value ^ ( value >>> 14 ) ) >>> 0 ) / 4294967296;
}

/** The share of patience a passenger has left, from 0 to 1. */
export const share = ( passenger ) => Math.max( 0, passenger.patience / passenger.full );

/** Real seconds until a passenger storms off if nothing changes. */
export const secondsLeft = ( passenger ) => ( passenger.riding ? passenger.patience / PATIENCE.rideRate : passenger.patience );

/** The tip a type pays with a share of patience left, before any combo. Never less than one coin. */
export function tipFor( type, part ) {
	const scale = Math.max( 0, Math.min( 1, ( part - TIPS.noneBelow ) / ( TIPS.fullAbove - TIPS.noneBelow ) ) );
	return Math.max( 1, Math.ceil( TYPES[ type ].tip * scale ) );
}

/** The tip a passenger would pay now, before any combo. */
export function tipOf( passenger ) {
	return tipFor( passenger.type, share( passenger ) );
}
