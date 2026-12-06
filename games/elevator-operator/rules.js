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
	// And at each of those stops, people hop out and in.
	kidHops: true,
};

/**
 * Who rides. Each has one rule of its own that changes what the operator
 * should do.
 *
 * patience: seconds they will wait, before the round's scale. least: the
 * shortest that is ever scaled to. tip: coins at full speed. board: seconds
 * they take to step in.
 */
export const TYPES = {
	// The standard.
	clerk: { name: 'Clerk', patience: 24, tip: 10, board: 0.16, note: '' },
	// In a hurry: half the patience, more than three times the tip.
	courier: { name: 'Courier', patience: 13, least: 9.5, tip: 36, board: 0.12, note: 'In a hurry, tips big' },
	// Waits for ages, tips little, and takes a full second to step in.
	granny: { name: 'Granny', patience: 44, tip: 12, board: 1, note: 'Patient, boards slowly' },
	// Presses every button: the car stops at each floor it passes, and at
	// each of those stops people hop out and in at once.
	kid: { name: 'Kid', patience: 22, tip: 16, board: 0.16, note: 'Stops at every floor, and all hop in' },
	// Rides alone or not at all, tips a fortune, and while they ride the
	// whole building stops to stare: nobody else loses patience.
	star: { name: 'Star', patience: 36, tip: 100, tipLeast: 50, board: 0.2, alone: true, note: 'Rides alone, tips a fortune' },
};

export const PATIENCE = {
	// A rider's patience drains this much slower than a waiter's. A star's does not.
	rideRate: 0.4,
	// The warning shows for at least the last seconds of a wait, measured in
	// real time, and for longer when a rescue would take longer (plan.js).
	warn: 5.5,
	// Warnings never go up closer together than this: one emergency at a time.
	warnGap: 2.5,
	// Stepping into the car is a relief: patience is topped up to this share
	// if it was lower, so a last-second rescue is a rescue.
	relief: 0.25,
	// A passenger is "fidgeting" below this share of their patience.
	fidget: 0.55,
	// Once nobody else is arriving, patience drains this much slower.
	lastRate: 0.6,
};

export const TIPS = {
	// The full tip is paid while this share of patience is still left.
	fullAbove: 0.7,
	// And nothing but a token coin once it is down to this share.
	noneBelow: 0.15,
	// Full tips for k passengers let out at one floor in one stop are multiplied.
	combo: [ 1, 1, 2, 3, 4 ],
	// What each round's tips are worth. A taller building spreads people over
	// more floors, so combos come less easily; the worth more than makes up
	// for it, so that each round pays at least what the one before did.
	worth: [ 1, 1, 1.6, 2.3, 2.4 ],
	// A streak: each full tip in a row adds this much to the next. A slow
	// delivery halves it and a strike ends it. What it can multiply a tip by
	// is capped by the round, so it grows with the building and does not
	// peak in the first round.
	streakStep: 0.15,
	streakCap: [ 2, 3, 4 ],
	// A chain: delivering stops in a row without turning back. The second,
	// third and fourth-and-later stops of one pay this, times the round's worth.
	chain: [ 0, 0, 12, 24, 40 ],
	// A round with no strike pays this times the round's number, if at least
	// this many were delivered in it.
	cleanRound: 150,
	cleanNeeds: 5,
	// A whole shift with no strike.
	cleanShift: 3000,
};

export const STRIKES = {
	most: 3,
	// After a strike nobody's patience drains for this long, so one mistake
	// cannot take a second strike before the operator can answer it.
	grace: 4.5,
	// And everyone else is given at least this many seconds from then.
	second: 6,
	// The car takes nobody aboard while the one who stormed off stamps.
	stamp: 0.45,
	// Nobody storms off this early in a session, whatever happens.
	firstSafe: 22,
	// A first-time player is safe until their first delivery, up to this long.
	lessonSafe: 75,
};

export const SHIFT = {
	// Seconds passengers keep arriving in a round. The round ends once the
	// building is empty after that.
	length: 40,
	// If nobody is waiting or riding, the next passenger comes this soon.
	idle: 0.5,
	first: 0.7,
	// Most people waiting on one floor: as many as fit a wing with their signs readable.
	perFloor: 4,
	// A rush is announced this long before the lobby fills.
	rushWarn: 3,
	rushGap: 0.55,
	// Nobody is sent so late that a competent operator could not have the
	// building empty this long after arrivals stop.
	clearBy: 9,
	// No star turns up this close to the end of arrivals.
	starCutoff: 10,
};

/**
 * The session: one entry per round. every: nominal seconds between arrivals.
 * patience: a scale on everyone's patience. mix: how often each type turns
 * up. pairs: how often an arrival has a companion's floors. rush: when the
 * lobby fills, and with how many. stars: how many stars the round sends.
 */
export const ROUNDS = [
	{ floors: 4, every: 1.39, patience: 0.65, pairs: 0.34, mix: { clerk: 1 } },
	{ floors: 5, every: 1.09, patience: 0.54, pairs: 0.22, mix: { clerk: 0.8, courier: 0.2 }, intro: 'courier' },
	{ floors: 6, every: 1.26, patience: 0.58, pairs: 0.22, mix: { clerk: 0.5, courier: 0.24, granny: 0.26 }, intro: 'granny', rush: { at: 20, count: 4 } },
	{ floors: 7, every: 1.35, patience: 0.64, pairs: 0.22, mix: { clerk: 0.4, courier: 0.24, granny: 0.18, kid: 0.18 }, intro: 'kid', rush: { at: 18, count: 5 } },
	{ floors: 8, every: 1.12, patience: 0.6, pairs: 0.22, mix: { clerk: 0.42, courier: 0.26, granny: 0.16, kid: 0.16 }, intro: 'star', rush: { at: 18, count: 5 }, stars: 3 },
	// Past the session: only reached through the debug hook.
	{ floors: 9, every: 1.21, patience: 0.64, pairs: 0.22, mix: { clerk: 0.44, courier: 0.24, granny: 0.16, kid: 0.16 }, rush: { at: 16, count: 6 }, stars: 3 },
];

// A first-time player's first round: slow, patient, one thing at a time.
export const LESSON_ROUND = { floors: 4, every: 2.4, patience: 1.1, pairs: 0.22, mix: { clerk: 1 } };

// The second round is where a slow thumb first meets couriers. For a
// player's first sessions everyone in it is this patient instead.
export const NOVICE = { round: 2, patience: 0.65, sessions: 2 };

// How many rounds make a session.
export const SESSION = 5;
export const MAX_FLOORS = 9;

/**
 * The rules of a round, counted from 1. Rounds past the list repeat the last.
 *
 * @param {number}  round
 * @param {boolean} lesson A first-time player's session: its first round is the gentle one.
 */
export const roundRules = ( round, lesson = false ) => ( lesson && round <= 1 ? LESSON_ROUND : ROUNDS[ Math.max( 0, Math.min( ROUNDS.length, round ) - 1 ) ] );

/**
 * How long a type waits in a round: its patience scaled by the round, but
 * never under the type's own least, so nobody is on the brink as they arrive.
 */
export const patienceOf = ( type, round, lesson = false, novice = false ) => {
	const rules = roundRules( round, lesson );
	// A player's first two sessions meet the second round with more patience.
	const scale = novice && round === NOVICE.round ? Math.max( rules.patience, NOVICE.patience ) : rules.patience;
	return Math.max( TYPES[ type ].least || 0, TYPES[ type ].patience * scale );
};

/** How much more a round's tips are worth than the first round's. */
export const roundWorth = ( round ) => TIPS.worth[ Math.max( 0, Math.min( TIPS.worth.length, round ) - 1 ) ];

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

/** How fast a rider's patience drains: slower than a waiter's, except a star's. */
export const rideRateOf = ( passenger ) => ( TYPES[ passenger.type ]?.alone ? 1 : PATIENCE.rideRate );

/** Real seconds until a passenger storms off if nothing changes. */
export const secondsLeft = ( passenger ) => ( passenger.riding ? passenger.patience / rideRateOf( passenger ) : passenger.patience );

/** The tip a type pays with a share of patience left, before anything is multiplied. Never less than one coin. */
export function tipFor( type, part ) {
	const least = TYPES[ type ].tipLeast;
	if ( least ) {
		// A star's tip ticks down from the moment they arrive, but never below a floor.
		return Math.max( least, Math.ceil( TYPES[ type ].tip * Math.max( 0, Math.min( 1, part ) ) ) );
	}
	const scale = Math.max( 0, Math.min( 1, ( part - TIPS.noneBelow ) / ( TIPS.fullAbove - TIPS.noneBelow ) ) );
	return Math.max( 1, Math.ceil( TYPES[ type ].tip * scale ) );
}

/** The tip a passenger would pay now, before anything is multiplied. */
export const tipOf = ( passenger ) => tipFor( passenger.type, share( passenger ) );

/** Whether a passenger would pay the full tip now. */
export const isFull = ( passenger ) => passenger.patience / passenger.full >= TIPS.fullAbove;

/** The most a streak can multiply a tip by in a round. */
export const streakCap = ( round ) => TIPS.streakCap[ Math.max( 0, Math.min( TIPS.streakCap.length, round ) - 1 ) ];

/** What a streak of full tips multiplies the next one by, in a round. */
export const streakTimes = ( streak, round ) => Math.min( streakCap( round ), 1 + TIPS.streakStep * streak );

/**
 * What a stop pays. Everyone stepping out at one floor is settled together:
 * those still paying the full tip multiply each other's (the combo), and
 * each full tip in a row, across stops, is worth a little more (the streak).
 * A slow one pays what is left of its tip and halves the streak.
 *
 * @param {Object[]} out    The passengers stepping out, in order.
 * @param {number}   round  For what the round is worth.
 * @param {number}   streak Full tips in a row before this stop.
 * @return {{tips: number[], full: boolean[], combo: number, streak: number}}
 */
export function payStop( out, round, streak ) {
	const full = out.map( isFull );
	const count = full.filter( Boolean ).length;
	const combo = TIPS.combo[ Math.min( count, TIPS.combo.length - 1 ) ];
	const worth = roundWorth( round );
	const tips = out.map( ( passenger, index ) => {
		if ( ! full[ index ] ) {
			// A lukewarm tip costs half the streak, not all of it.
			streak = Math.floor( streak / 2 );
			return Math.max( 1, Math.round( tipOf( passenger ) * worth ) );
		}
		const run = streakTimes( streak, round );
		streak++;
		return Math.round( tipOf( passenger ) * worth * combo * run );
	} );
	return { tips, full, combo: count > 1 ? combo : 1, count, streak };
}

/**
 * Moves a chain on by one delivering stop. Stops in one direction grow it;
 * turning back starts again from one.
 *
 * @param {{count: number, dir: number, last: number}} chain Changed in place.
 * @param {number} floor Where the stop is.
 * @param {number} round For what the round is worth.
 * @return {number} The bonus this stop earns.
 */
export function chainStop( chain, floor, round ) {
	const dir = Math.sign( floor - chain.last );
	if ( chain.count === 0 || dir === 0 ) {
		chain.count = Math.max( 1, chain.count );
	} else if ( chain.dir === 0 || dir === chain.dir ) {
		chain.count++;
		chain.dir = dir;
	} else {
		chain.count = 1;
		chain.dir = 0;
	}
	chain.last = floor;
	return Math.round( TIPS.chain[ Math.min( chain.count, TIPS.chain.length - 1 ) ] * roundWorth( round ) );
}
