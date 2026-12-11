/**
 * Dungeon minute: the numbers the game is tuned by, and the words it
 * teaches with. Nothing here touches the page, so Node can read all of it.
 *
 * A floor is a grid of 7 by 9 tiles inside a ring of wall. x runs right
 * and y runs down, from 0. The exit is a door in the ring.
 */

// The simulation's fixed step, in seconds. The clock runs on it; turns do not.
export const STEP = 1 / 60;

export const GRID = { w: 7, h: 9 };

// The run's one clock, in seconds.
export const CLOCK = {
	start: 60,
	// It never shows more than two digits.
	most: 99,
	// The last seconds, when everything hurries.
	low: 10,
	hourglass: 5,
	// What arriving on a floor adds: 4 for the second floor, then 3, then 2. The door hands out little:
	// time is earned by fighting cleanly, a second for every monster felled.
	bonus: [ 4, 3, 3, 3, 2, 2, 2, 2 ],
	// A heart picked up with none missing is worth this many seconds instead.
	heart: 3,
	least: 2,
};

/** @return {number} Seconds added for arriving on a floor, counted from 1. */
export function bonusFor( depth ) {
	const index = depth - 2;
	return index < 0 ? 0 : index < CLOCK.bonus.length ? CLOCK.bonus[ index ] : CLOCK.least;
}

// A turn: how many steps of the clock pass before the next one may begin. Five is 83 ms, so nothing blocks play
// for a tenth of a second. A swipe into a wall costs no turn, and less of a wait.
// On a new floor nothing is taken for `arrive` steps, 250 ms, which is how long the new floor takes to be shown: a swipe made at the door is not played out on a floor nobody has seen yet.
export const TURN = { ticks: 5, bump: 3, arrive: 15 };

// Holding a swipe runs on. It stops when a monster is this near, counted in steps.
export const RUN = { near: 2 };

export const HERO = { hearts: 3, attack: 1, sword: 1, slots: 2 };

// Who can go down. One track of unlocks: gold banked over every run.
export const HEROES = {
	scout: { name: 'Scout', hearts: 3, keys: 0, gold: 0, says: 'Three hearts and quick feet.' },
	// `every`: a fresh skeleton key on the first floor and every so many floors after. `sword`: one in hand on every floor.
	thief: { name: 'Thief', hearts: 3, keys: 1, every: 3, gold: 100, says: 'A skeleton key every third floor.' },
	knight: { name: 'Knight', hearts: 3, keys: 0, sword: true, gold: 300, says: 'A sword on every floor.' },
};

/** @return {string[]} The heroes that so much banked gold has unlocked, in order. */
export function unlocked( banked ) {
	return Object.keys( HEROES ).filter( ( name ) => banked >= HEROES[ name ].gold );
}

/** @return {?string} The next hero to unlock, if any. */
export function nextUnlock( banked ) {
	return Object.keys( HEROES ).find( ( name ) => banked < HEROES[ name ].gold ) || null;
}

/*
 * The monsters. `period` 2 acts every other turn; `path` is how it comes:
 * seek finds its way round walls, straight walks at the hero and stops at
 * whatever is in the way, flit is half at random, ghost goes through
 * walls. `gold` is the chance of a drop and what it is worth. `from` is
 * the first floor it is met on. `time` is the seconds felling it earns.
 */
export const MONSTERS = {
	slime: { hp: 1, period: 2, path: 'seek', gold: [ 0.4, 1 ], from: 1, time: 1 },
	bat: { hp: 1, period: 1, path: 'flit', gold: [ 0.4, 1 ], from: 2, flies: true, time: 1 },
	skeleton: { hp: 2, period: 1, path: 'straight', gold: [ 0.6, 2 ], from: 4, time: 1 },
	mimic: { hp: 2, period: 1, path: 'seek', gold: [ 1, 4 ], from: 4, time: 1 },
	ghost: { hp: 1, period: 1, path: 'ghost', gold: [ 0.6, 2 ], from: 5, time: 1 },
	// The mini-boss of every third floor. It holds the key, takes a lot of felling, and gives a heart back when it falls.
	keeper: { hp: 4, period: 2, path: 'seek', gold: [ 1, 5 ], boss: true, heals: 1, time: 3 },
};

// From floor `firm` on a blow no longer staggers the keeper: it bites back unless it is resting, so it is
// fought to its rhythm, a blow while it rests and a step away before it wakes.
export const BOSS = { every: 3, hp: [ 4, 5, 6 ], firm: 6 };
// How often a bat goes for the hero rather than anywhere.
export const BAT = { aim: 0.5 };
export const BOMB = { damage: 2 };

/** @return {boolean} Whether a floor has the keeper on it. */
export const isBossFloor = ( depth ) => depth % BOSS.every === 0;

/**
 * How much trouble a floor has on it: as much as its depth, up to 10. A
 * slime or a bat is 1, a skeleton, a ghost or a mimic 2, the keeper 3; a
 * floor never has more than six monsters.
 *
 * @return {number}
 */
export function troubleFor( depth ) {
	return Math.min( 10, depth );
}
export const TROUBLE = { slime: 1, bat: 1, skeleton: 2, ghost: 2, mimic: 2, keeper: 3, most: 6 };
// No floor has more than this many of the kinds that hunt in packs.
export const PACK = { skeleton: 2, ghost: 2 };
// And until this floor, never two skeletons: a pair of them corners a player who is still learning.
export const PAIRS = { skeleton: 6 };

/** @return {number} How many of a kind a floor may have. */
export function packFor( kind, depth ) {
	return PAIRS[ kind ] && depth < PAIRS[ kind ] ? 1 : PACK[ kind ] ?? 9;
}

// What a thing picked up is worth, and what a chest may hold: its name and how likely.
export const LOOT = {
	coin: 1,
	chest: [ [ 'gold', 0.46 ], [ 'hourglass', 0.18 ], [ 'heart', 0.12 ], [ 'bomb', 0.11 ], [ 'scroll', 0.08 ], [ 'sword', 0.05 ] ],
	chestGold: [ 3, 5 ],
	// A sword or a heart that is no use, taken anyway.
	spare: 2,
};

// The score: ten a floor, and the gold.
export const SCORE = { floor: 10 };
export const scoreOf = ( depth, gold ) => depth * SCORE.floor + gold;

/** A small seeded generator: the same seed, the same numbers. */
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

/** Mixes whole numbers into one seed. */
export function mix( ...numbers ) {
	let hash = 2166136261;
	for ( const number of numbers ) {
		hash = Math.imul( hash ^ ( number >>> 0 ), 16777619 );
		hash ^= hash >>> 13;
	}
	return hash >>> 0;
}

export const clamp = ( value, least, most ) => Math.max( least, Math.min( most, value ) );

// What the game says under the board, a line at a time. `keys` is whether the player is on a keyboard.
export const LINES = {
	move: ( keys ) => ( keys ? 'Arrow keys move. Find the key.' : 'Swipe to move. Find the key.' ),
	door: () => 'Got the key! Now the door.',
	locked: () => 'Locked. Find the key first.',
	first: () => 'Hit it first, before it bites.',
	keeper: () => 'The keeper has the key.',
	firm: () => 'It bites back: hit, then step away.',
	ghost: () => 'Faded ghosts cannot be hit.',
	mimic: () => 'That chest has teeth!',
	spikes: ( keys ) => ( keys ? 'Space waits for spikes to drop.' : 'Tap to wait for spikes to drop.' ),
	full: () => 'Both pockets are full.',
	slot: ( keys ) => ( keys ? 'Press 1 or 2 to use an item.' : 'Tap an item to use it.' ),
	hold: ( keys ) => ( keys ? 'Hold a key to run.' : 'Hold a swipe to run.' ),
	spare: () => 'The skeleton key opens it.',
	hurry: () => 'Hurry!',
};

// What ended the run, as the result's title.
export const ENDINGS = { time: 'Out of time', hearts: 'Out of hearts' };

// What each thing is called, for the pops and for a screen reader.
export const NAMES = {
	gold: 'gold', heart: 'heart', hourglass: 'hourglass', sword: 'sword', bomb: 'bomb', scroll: 'scroll', potion: 'potion', key: 'key',
	slime: 'slime', bat: 'bat', skeleton: 'skeleton', mimic: 'mimic', ghost: 'ghost', keeper: 'keeper', spikes: 'spikes',
};
