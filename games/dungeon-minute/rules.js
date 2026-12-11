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
	// What arriving on a floor adds: 8 for the second floor, then less and less, down to 2.
	bonus: [ 8, 7, 6, 5, 5, 4, 4, 3, 3, 2 ],
	least: 2,
};

/** @return {number} Seconds added for arriving on a floor, counted from 1. */
export function bonusFor( depth ) {
	const index = depth - 2;
	return index < 0 ? 0 : index < CLOCK.bonus.length ? CLOCK.bonus[ index ] : CLOCK.least;
}

// A turn: how many steps of the clock pass before the next one may begin. Five is 83 ms, so nothing blocks play
// for a tenth of a second. A swipe into a wall costs no turn, and less of a wait.
export const TURN = { ticks: 5, bump: 3 };

// Holding a swipe runs on. It stops when a monster is this near, counted in steps.
export const RUN = { near: 2 };

export const HERO = { hearts: 3, attack: 1, sword: 1, slots: 2 };

// Who can go down. One track of unlocks: gold banked over every run.
export const HEROES = {
	scout: { name: 'Scout', hearts: 3, keys: 0, gold: 0, says: 'Three hearts and quick feet.' },
	thief: { name: 'Thief', hearts: 3, keys: 1, gold: 100, says: 'Starts with a skeleton key: one door opens without its key.' },
	knight: { name: 'Knight', hearts: 4, keys: 0, gold: 300, says: 'An extra heart.' },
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
 * the first floor it is met on.
 */
export const MONSTERS = {
	slime: { hp: 1, period: 2, path: 'seek', gold: [ 0.4, 1 ], from: 1 },
	bat: { hp: 1, period: 1, path: 'flit', gold: [ 0.4, 1 ], from: 2, flies: true },
	skeleton: { hp: 2, period: 1, path: 'straight', gold: [ 0.6, 2 ], from: 4 },
	mimic: { hp: 2, period: 1, path: 'seek', gold: [ 1, 4 ], from: 4 },
	ghost: { hp: 1, period: 1, path: 'ghost', gold: [ 0.6, 2 ], from: 5 },
	// The mini-boss of every third floor. It holds the key, takes a lot of felling, and gives a heart back when it falls.
	keeper: { hp: 4, period: 2, path: 'seek', gold: [ 1, 5 ], boss: true, heals: 1 },
};

export const BOSS = { every: 3, hp: [ 4, 5, 6 ] };
// How often a bat goes for the hero rather than anywhere.
export const BAT = { aim: 0.5 };
export const BOMB = { damage: 2 };

/** @return {boolean} Whether a floor has the keeper on it. */
export const isBossFloor = ( depth ) => depth % BOSS.every === 0;

/**
 * How much trouble a floor has on it. A slime or a bat is 1, a skeleton, a
 * ghost or a mimic 2, the keeper 3; a floor never has more than six monsters.
 *
 * @return {number}
 */
export function troubleFor( depth ) {
	return Math.min( 10, Math.floor( 1 + ( depth - 1 ) * 0.75 ) );
}
export const TROUBLE = { slime: 1, bat: 1, skeleton: 2, ghost: 2, mimic: 2, keeper: 3, most: 6 };
// No floor has more than this many of the kinds that hunt in packs.
export const PACK = { skeleton: 2, ghost: 2 };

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
	fight: ( keys ) => ( keys ? 'Walk into a monster to hit it.' : 'Swipe into a monster to hit it.' ),
	door: () => 'Got the key! Now the door.',
	locked: () => 'Locked. Find the key first.',
	first: () => 'Let monsters come to you, then hit first.',
	slime: () => 'A sleepy slime will not bite.',
	keeper: () => 'The keeper holds the key. Step up while it rests.',
	ghost: () => 'A faded ghost cannot be hit. Wait for it.',
	mimic: () => 'That chest has teeth!',
	spikes: ( keys ) => ( keys ? 'Spikes drop every turn. Space waits.' : 'Spikes drop every turn. Tap to wait.' ),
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
