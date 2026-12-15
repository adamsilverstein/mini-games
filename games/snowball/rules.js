/**
 * Snowball: the numbers the game is tuned by, and the words it teaches
 * with. Nothing here touches the page, so Node can read all of it.
 *
 * The slope is measured in art pixels. x runs across the course, from 0
 * on the left bank to COURSE.width on the right; s runs down the slope
 * from the top of the run. Downhill is up the screen: the ball sits low
 * and what is coming shows above it.
 *
 * A ball's size is its width, in the same units. A sign that says 24 is
 * a gap 24 wide, so the number on the sign and the number in the HUD can
 * be compared at a glance.
 */

// The simulation's fixed step, in seconds.
export const STEP = 1 / 60;

// The course between its banks. A ball is kept off the banks without harm; it only slows a little against them.
export const COURSE = { width: 180, bank: 6, drag: 0.9 };

export const BALL = {
	// How wide it starts, the least it holds together at, and the most it can grow to.
	start: 12,
	least: 6,
	most: 64,
	// A rock or a tree knocks off a quarter of it.
	chip: 0.75,
	// After a knock it cannot be knocked again for a moment, so one rock is one chunk.
	safe: 0.45,
	// How hard a knock throws it sideways, and how much of its speed it keeps, then gets back over `recover` seconds.
	push: 70,
	slow: 0.55,
	recover: 1.1,
	// Under this it is one knock from breaking apart: the HUD says so.
	fragile: 8,
};

// Growth, in size for each unit rolled by a ball of size `ref`: fresh powder a lot, the packed slope a little, ice
// nothing. Bare ground wears it down. A bigger ball grows more slowly, as the snow it picks up is spread round more of
// it: growth goes as ref over its size, and never more than `most` times what it is at ref.
// Deep powder, laid in ribbons among the rocks, grows it more than twice as fast as powder. A bigger ball grows more
// slowly, as the snow it picks up is spread round more of it, but not much more slowly: growth goes as the square
// root of ref over its size, so a brave line late in the run is still worth taking.
export const GROW = { powder: 0.0048, deep: 0.035, packed: 0.0008, ice: 0, bare: -0.012, ref: 20, most: 1.6, falloff: 0.5 };

/** @return {number} How much a ball of this size grows for each unit it rolls over a kind of ground. */
export function growth( kind, size ) {
	const rate = GROW[ kind ] ?? 0;
	return rate > 0 ? rate * Math.min( GROW.most, ( GROW.ref / Math.max( 1, size ) ) ** GROW.falloff ) : rate;
}

// How fast it rolls: faster for a bigger ball, and faster in each zone of the mountain.
export const SPEED = { base: 48, per: 1.15, most: 116, zones: [ 0, 3, 6, 18 ] };

/** @return {number} How fast a ball of this size cruises in a zone, in units a second. */
export function cruise( size, zone = 0 ) {
	return Math.min( SPEED.most, SPEED.base + SPEED.per * size + SPEED.zones[ zone ] );
}

// Steering: the ball is pulled towards where the thumb is, as a spring with damping would pull it. A small ball
// is stiff and quick; a big one is soft, slow to answer and carries on past. On ice it slides.
export const STEER = {
	quick: [ 13, 2.3 ],
	damp: [ 0.95, 0.48 ],
	fastest: [ 240, 90 ],
	curve: 0.7,
	ice: { quick: 0.45, damp: 0.5 },
};

/** @return {number} How far a size is from the smallest to the biggest ball, from 0 to 1, along the steering curve. */
export function heft( size ) {
	return clamp( ( size - BALL.least ) / ( BALL.most - BALL.least ), 0, 1 ) ** STEER.curve;
}

/** @return {{quick: number, damp: number, fastest: number}} How a ball of this size answers the thumb. */
export function handling( size, ice = false ) {
	const share = heft( size );
	const mix = ( [ small, big ] ) => small + ( big - small ) * share;
	return {
		quick: mix( STEER.quick ) * ( ice ? STEER.ice.quick : 1 ),
		damp: mix( STEER.damp ) * ( ice ? STEER.ice.damp : 1 ),
		fastest: mix( STEER.fastest ),
	};
}

// The four zones of the mountain, in order, and about how long each is.
export const ZONES = [
	{ key: 'upper', name: 'Upper slope', length: 2700 },
	{ key: 'forest', name: 'Forest', length: 3000 },
	{ key: 'rocky', name: 'Rocky pass', length: 2900 },
	{ key: 'final', name: 'Final descent', length: 3300 },
];

// What is in the way, and what can be rolled up.
export const THINGS = {
	// How much of a tree's drawn crown stops a ball.
	tree: { radius: 6, drawn: 9 },
	// A row of boulders across the course, each this big.
	boulder: 8,
	// A ramp throws the ball into the air for this long; landing in powder grows it by `burst` and a share of itself.
	ramp: { air: 0.75, burst: 6, share: 0.1, worth: 60 },
	// A knock throws the chunk it took off out ahead, to one side: rolled over within `time` seconds, `give` of it
	// sticks back on.
	loose: { time: 1.8, give: 0.5, ahead: 34, aside: 16 },
	// A fence stops a ball smaller than its sign; a ball that slides off its end gets back this share of its speed.
	fence: { slide: 75, worth: 60, after: 0.35 },
	// A ball too big for a bridge, or off it, drops to the gully under it: slower, and nothing to grow on.
	fall: { time: 1.4, slow: 0.5 },
	// Things that can be rolled up: the size it takes, what each is worth, and how much bigger it makes the ball.
	pickups: {
		skier: { least: 16, worth: 50, grow: 1.2, radius: 4 },
		snowman: { least: 24, worth: 80, grow: 1.8, radius: 5 },
		sledge: { least: 32, worth: 120, grow: 2.2, radius: 6 },
	},
	// A thing too big to roll up knocks the ball back a little and falls over. It costs no snow.
	bump: 0.75,
};

// The avalanche: it sets off this far into the final descent, this far behind, and keeps to this share of the
// ball's own pace, so a ball that keeps rolling stays ahead and one that is knocked about is caught.
// It never rolls faster than a ball of size `outrun`. After a knock it surges, at `surge` times its pace for `after`
// seconds. A ball it gets within `shave` of that pulls `clear` further away again, or reaches the village still that
// close, has had a close shave, and is paid for it.
export const AVALANCHE = { from: 240, behind: 102, pace: 1, outrun: 34, surge: 1.15, after: 1.5, shave: 55, clear: 30, reward: { size: 1.5, worth: 40 } };

// The village: how far past the finish line it is, and where the ball comes to rest for each ending.
export const VILLAGE = { length: 300, stop: 150 };

// How the score is made: the final size times ten, and what was rolled up and smashed on the way.
export const SCORE = { size: 10 };

/** @return {number} The size counted for a ball, as the HUD shows it. */
export const shown = ( size ) => Math.round( size );

/**
 * Whether a ball gets past a gate's sign: at most its number, for a gap or a bridge, or at least, for a fence or
 * something to roll up. The size the HUD shows is what counts, so the sign's tick or cross, the HUD and what happens
 * all agree.
 *
 * @param {boolean} most  Whether the sign is an at most.
 * @param {number}  size  The ball's size.
 * @param {number}  limit The number on the sign.
 */
export function passes( most, size, limit, raw = false ) {
	const seen = raw ? size : shown( size );
	return most ? seen <= limit : seen >= limit;
}

// The endings, smallest first. A ball at the village gets the last whose `least` it reaches.
export const ENDINGS = [
	{ key: 'pebble', least: 0, title: 'A gentle stop', note: ( size ) => `Size ${ size }. It rolls to a stop at a small child's boots.`, brief: () => 'It stops at a child\'s boots.' },
	{ key: 'snowman', least: 30, short: 'Snowman', title: 'A fine snowman', note: ( size ) => `Size ${ size }. The village gives it a head, a hat and a scarf.`, brief: () => 'Now it has a hat and a scarf.' },
	{ key: 'door', least: 41, short: 'Doorstop', title: 'Doorstop', note: ( size ) => `Size ${ size }. It wedges in the inn door, and everyone cheers from the windows.`, brief: () => 'Stuck in the inn door. Cheers!' },
	{ key: 'giant', least: 52, short: 'Giant', title: 'Giant snowman', note: ( size ) => `Size ${ size }. It flattens the town sign and becomes the base of an enormous snowman.`, brief: () => 'Sign flattened. A giant snowman!' },
];

// What a run that never reached the village is called.
export const FAILS = {
	broke: { title: 'Broke apart', note: ( size, way ) => `Too small to hold together, ${ way }% of the way down.`, brief: ( size, way ) => `In pieces, ${ way }% of the way down.` },
	buried: { title: 'Buried', note: ( size, way ) => `The avalanche caught it at size ${ size }, ${ way }% of the way down.`, brief: ( size, way ) => `Caught, ${ way }% of the way down.` },
};

/** @return {Object} The ending a ball of this size reaches at the village. */
export function endingFor( size ) {
	return ENDINGS.reduce( ( got, each ) => ( size >= each.least ? each : got ), ENDINGS[ 0 ] );
}

// The lines of coaching and of news. Short enough to read at a glance, on one line of the narrowest phone.
export const LINES = {
	drag: ( keys ) => ( keys ? 'Left and Right steer.' : 'Drag left or right to steer.' ),
	powder: () => 'Bright powder makes it grow.',
	signs: () => 'Signs give the size. A tick: you fit.',
	gap: ( keys, size ) => `Gap: size ${ size } or less fits.`,
	bridge: ( keys, size ) => `Bridge holds size ${ size } or less.`,
	fence: ( keys, size ) => `Size ${ size } or more smashes it.`,
	ramp: () => 'Ramp! Land in powder.',
	pickup: ( keys, size ) => `Size ${ size } rolls up skiers.`,
	bare: () => 'Bare ground wears it down.',
	hit: () => 'Crunch! Roll over the chunk.',
	fragile: () => 'One more knock breaks it!',
	bump: () => 'Too small to roll that up.',
	blocked: () => 'Too small: slide round it.',
	fell: () => 'Too big! Down to the gully.',
	gully: () => 'Off the bridge: down to the gully.',
	smash: () => 'Smashed through!',
	landing: () => 'Powder landing!',
	forest: () => 'Forest: weave through the pines.',
	rocky: () => 'Rocky pass: mind the gaps.',
	final: () => 'Final descent!',
	avalanche: () => 'Avalanche! Keep rolling!',
	close: () => 'It is right behind you!',
	village: () => 'The village!',
	shave: () => 'Close shave! Pulled away.',
	regain: () => 'Got some back!',
	milestone: ( keys, title ) => `${ title } size!`,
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
