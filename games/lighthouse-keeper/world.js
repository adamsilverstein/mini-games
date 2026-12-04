/**
 * The bay's geometry: where the coast is, what a straight course runs into,
 * and how far the beam reaches through fog. Pure functions, no page.
 */

import { RULES } from './rules.js';

/** A small seeded random number generator. */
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
 * Lays the bay out for a playfield. The simulation runs in art pixels, so
 * what is drawn is exactly what is simulated.
 *
 * @param {Object} size
 * @param {number} size.width  Playfield width in art pixels.
 * @param {number} size.height Playfield height.
 * @param {number} size.top    Height of the HUD; rocks keep below it.
 * @return {Object} The world.
 */
export function createWorld( { width, height, top = 38 } ) {
	const harborY = height - RULES.shore;
	const arriveY = harborY - RULES.arriveGap;
	const bayHeight = arriveY - top;
	return {
		width,
		height,
		top,
		harborY,
		arriveY,
		bayHeight,
		// Ship speeds scale with this, so a crossing takes the same time anywhere.
		scale: bayHeight / 300,
		lampX: Math.floor( width / 2 ),
		lampY: harborY - RULES.lampRise,
		coastTop: top + bayHeight * RULES.coastStart,
	};
}

/**
 * How far the coast reaches in from each side at a height. It is convex,
 * so the water between the two coasts is a convex shape: a straight course
 * between two points on the water never crosses land.
 */
export function coast( world, y ) {
	if ( y <= world.coastTop ) {
		return 0;
	}
	const share = ( y - world.coastTop ) / ( world.harborY - world.coastTop );
	return RULES.coastMax * share * share;
}

/**
 * Follows a straight course until it hits something or reaches the harbor.
 *
 * @param {Object} world
 * @param {Array}  rocks
 * @param {number} x       Where the course starts.
 * @param {number} y
 * @param {number} heading From straight down, positive to the right.
 * @param {number} pad     Room to keep from rocks and coast.
 * @param {number} limit   How far to look.
 * @return {{distance: number, cause: ?string, rock: ?number}} Distance is Infinity when the way is clear.
 */
export function cast( world, rocks, x, y, heading, pad, limit = Infinity ) {
	const dx = Math.sin( heading );
	const dy = Math.cos( heading );
	const home = ( world.arriveY - y ) / dy;
	if ( home <= 0 ) {
		return CLEAR;
	}
	const reach = Math.min( home, limit );
	let distance = Infinity;
	let rock = null;
	for ( let index = 0; index < rocks.length; index++ ) {
		const item = rocks[ index ];
		const ox = x - item.x;
		const oy = y - item.y;
		const radius = item.r + pad;
		const c = ox * ox + oy * oy - radius * radius;
		let at;
		if ( c <= 0 ) {
			at = 0;
		} else {
			const b = ox * dx + oy * dy;
			const inside = b * b - c;
			if ( b > 0 || inside < 0 ) {
				continue;
			}
			at = -b - Math.sqrt( inside );
		}
		if ( at <= reach && at < distance ) {
			distance = at;
			rock = index;
		}
	}

	// The coast. The water is convex, so if both ends are on it, all is.
	const end = Math.min( reach, distance );
	if ( ! onWater( world, x + dx * end, y + dy * end, pad ) ) {
		let low = 0;
		// A ship hugging the coast may start inside the padding; step out of it.
		while ( low < end && low < 24 && ! onWater( world, x + dx * low, y + dy * low, pad ) ) {
			low += 2;
		}
		if ( low >= end || ! onWater( world, x + dx * low, y + dy * low, pad ) ) {
			return { distance: 0, cause: 'coast', rock: null };
		}
		let high = end;
		for ( let pass = 0; pass < 16; pass++ ) {
			const middle = ( low + high ) / 2;
			if ( onWater( world, x + dx * middle, y + dy * middle, pad ) ) {
				low = middle;
			} else {
				high = middle;
			}
		}
		return { distance: low, cause: 'coast', rock: null };
	}
	return rock === null ? CLEAR : { distance, cause: 'rock', rock };
}

const CLEAR = Object.freeze( { distance: Infinity, cause: null, rock: null } );

/** Whether a place is on the water, keeping some room from the coast. */
export function onWater( world, x, y, pad = RULES.hitPad ) {
	const margin = coast( world, y ) + pad - 1;
	return x >= margin && x <= world.width - margin;
}

/** Where a fog bank's puffs are at a time. Banks drift and turn at the edges. */
export function fogAt( world, banks, time ) {
	const puffs = [];
	const low = -12;
	const span = world.width + 24;
	for ( const bank of banks ) {
		const along = ( ( ( bank.x - low + bank.drift * time ) % ( span * 2 ) ) + span * 2 ) % ( span * 2 );
		const x = low + ( along < span ? along : span * 2 - along );
		for ( const puff of bank.puffs ) {
			puffs.push( { x: x + puff.dx, y: bank.y + puff.dy, r: puff.r } );
		}
	}
	return puffs;
}

/**
 * How far light gets along one ray from the lamp. Fog uses the light up:
 * the beam crosses RULES.fogReach pixels of fog and no more, and where two
 * puffs overlap the fog is twice as thick.
 *
 * @param {Object} world
 * @param {Array}  puffs From fogAt().
 * @param {number} angle From straight up, positive to the right.
 * @param {number} limit The furthest the ray could go.
 * @return {number} The distance the light reaches.
 */
export function reach( world, puffs, angle, limit ) {
	if ( ! puffs.length ) {
		return limit;
	}
	const dx = Math.sin( angle );
	const dy = -Math.cos( angle );
	// Where the ray enters and leaves each puff.
	const marks = [];
	for ( const puff of puffs ) {
		const ox = world.lampX - puff.x;
		const oy = world.lampY - puff.y;
		const b = ox * dx + oy * dy;
		const inside = b * b - ( ox * ox + oy * oy - puff.r * puff.r );
		if ( inside <= 0 ) {
			continue;
		}
		const root = Math.sqrt( inside );
		const enter = Math.max( 0, -b - root );
		const leave = Math.min( limit, -b + root );
		if ( leave > enter ) {
			marks.push( [ enter, 1 ], [ leave, -1 ] );
		}
	}
	if ( ! marks.length ) {
		return limit;
	}
	marks.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
	let left = RULES.fogReach;
	let depth = 0;
	let from = 0;
	for ( const [ at, change ] of marks ) {
		const used = ( at - from ) * depth;
		if ( used >= left ) {
			return from + left / depth;
		}
		left -= used;
		from = at;
		depth += change;
	}
	return limit;
}

/** The beam angle that points at a place. */
export function angleTo( world, x, y ) {
	return Math.atan2( x - world.lampX, world.lampY - y );
}

/** Whether light on this ray would reach a place: no fog in the way. */
export function lightReaches( world, puffs, x, y ) {
	const distance = Math.hypot( x - world.lampX, y - world.lampY );
	return reach( world, puffs, angleTo( world, x, y ), distance + 1 ) >= distance;
}
