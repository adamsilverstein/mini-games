/**
 * Snowball: the mountain. A run is laid out from pieces of slope designed
 * by hand, called chunks, drawn at random from each zone's own set and in
 * a random order, each one perhaps the mirror of itself. Nothing here
 * touches the page.
 *
 * Every chunk is laid out so that a ball of any size can get through it
 * without breaking apart: every row of boulders has an opening a small
 * ball fits and a wide way round for a big one, every fence has an open
 * end, and every bridge has a gully under it. tools/check-fair.mjs proves
 * that for every chunk, from every size and from either side.
 *
 * In a chunk, x is across the course (0 to 180) and y is how far into
 * the chunk, downhill.
 */

import { COURSE, ZONES, VILLAGE, THINGS, rng } from './rules.js';

const W = COURSE.width;

/*
 * The pieces a chunk is made of. Each takes chunk coordinates.
 */
// A patch of ground: fresh powder, ice or bare rock, as an ellipse.
const powder = ( x, y, rx, ry ) => ( { type: 'surface', kind: 'powder', x, y, rx, ry } );
// Deep powder: a narrow ribbon of it, laid close by the hazards, worth the risk.
const deep = ( x, y, rx, ry ) => ( { type: 'surface', kind: 'deep', x, y, rx, ry } );
const ice = ( x, y, rx, ry ) => ( { type: 'surface', kind: 'ice', x, y, rx, ry } );
const bare = ( x, y, rx, ry ) => ( { type: 'surface', kind: 'bare', x, y, rx, ry } );
const rock = ( x, y, r = 6 ) => ( { type: 'rock', x, y, r } );
const tree = ( x, y ) => ( { type: 'tree', x, y, r: THINGS.tree.radius } );
const fence = ( x0, x1, y, least ) => ( { type: 'fence', x0, x1, y, least } );
// A crevasse `depth` deep, from cx0 to cx1 across (the whole course unless it says), with a snow bridge from x0 to x1
// that holds a ball up to `most`.
const crevasse = ( y, depth, x0, x1, most, [ cx0, cx1 ] = [ 0, W ] ) => ( { type: 'crevasse', y, depth, x0, x1, most, cx0, cx1 } );
const ramp = ( x, y, w = 26, h = 16 ) => ( { type: 'ramp', x, y, w, h } );
// Someone or something to roll up. A skier sways across the slope by `sway` units.
const pickup = ( kind, x, y, sway = 0, rate = 0.8 ) => ( { type: 'pickup', kind, x, y, sway, rate } );
// A sign where the way splits: which side is the easy one.
const fork = ( x, y, easy ) => ( { type: 'fork', x, y, easy } );

/**
 * A row of boulders across the course, with openings in it. Each opening
 * is the clear space between two boulders' edges, so its width is the
 * biggest ball that fits, and that is what its sign says.
 *
 * @param {number}  y
 * @param {Array}   openings [ x0, x1 ] pairs, left to right.
 * @param {string}  kind     'rock' for boulders, 'tree' for a row of pines.
 * @return {Array} The pieces.
 */
function row( y, openings, kind = 'rock' ) {
	const r = kind === 'tree' ? THINGS.tree.radius : THINGS.boulder;
	const spacing = kind === 'tree' ? r * 2 + 2 : r * 2 - 2;
	const parts = [];
	const walls = [];
	let from = -r;
	for ( const [ x0, x1 ] of openings ) {
		walls.push( [ from, x0 ] );
		from = x1;
	}
	walls.push( [ from, W + r ] );
	for ( const [ a, b ] of walls ) {
		// From each side of the wall inwards, so the edges of the openings are exact.
		const span = b - a - 2 * r;
		if ( span < 0 ) {
			continue;
		}
		const count = Math.max( 1, Math.ceil( span / spacing ) + 1 );
		for ( let index = 0; index < count; index++ ) {
			const x = count === 1 ? ( a + b ) / 2 : a + r + ( span * index ) / ( count - 1 );
			parts.push( kind === 'tree' ? { ...tree( x, y ), row: true } : { ...rock( x, y, r ), row: true } );
		}
	}
	for ( const [ x0, x1 ] of openings ) {
		parts.push( { type: 'gap', x0, x1, y, size: Math.round( x1 - x0 ) } );
	}
	return parts;
}

/** A line of trees down the slope, from y0 to y1: the ridge between two ways. */
function ridge( x, y0, y1, step = 15 ) {
	const parts = [];
	for ( let y = y0; y <= y1; y += step ) {
		parts.push( tree( x + ( ( y / step ) % 2 ? 3 : -3 ), y ) );
	}
	return parts;
}

/*
 * The chunks, by zone. Each has a name, a length and its pieces. The
 * first, `start`, always opens the run: open powder and nothing to hit,
 * for the first seconds.
 */
export const START = { key: 'start', length: 320, parts: [ powder( 90, 150, 60, 70 ), powder( 50, 280, 30, 30 ), powder( 135, 290, 30, 26 ) ] };

export const CHUNKS = {
	upper: [
		{ key: 'bowl', length: 520, parts: [ deep( 91, 125, 6, 30 ), deep( 150, 250, 6, 40 ), powder( 60, 110, 40, 60 ), rock( 62, 130, 6 ), powder( 128, 260, 42, 70 ), rock( 124, 250, 7 ), powder( 70, 420, 46, 50 ), rock( 76, 410, 6 ), rock( 120, 120 ), rock( 40, 300, 7 ), rock( 150, 440 ) ] },
		{ key: 'twins', length: 500, parts: [ deep( 88, 200, 6, 50 ), powder( 40, 230, 30, 150 ), powder( 140, 230, 30, 150 ), rock( 40, 200, 6 ), rock( 140, 300, 6 ), rock( 90, 140, 7 ), rock( 84, 260, 6 ), rock( 98, 380, 7 ), powder( 90, 460, 50, 24 ) ] },
		{ key: 'jump', length: 520, parts: [ deep( 92, 300, 10, 30 ), powder( 90, 90, 50, 40 ), ramp( 90, 190 ), rock( 80, 250, 6 ), rock( 104, 262, 6 ), powder( 90, 320, 50, 50 ), rock( 30, 200, 7 ), rock( 150, 210, 7 ), powder( 40, 450, 30, 40 ), powder( 140, 460, 30, 40 ) ] },
		{ key: 'school', length: 480, parts: [ deep( 90, 300, 8, 40 ), powder( 90, 80, 70, 30 ), pickup( 'skier', 60, 170, 30, 0.7 ), powder( 90, 260, 70, 30 ), pickup( 'skier', 120, 340, 30, 0.9 ), powder( 90, 420, 70, 30 ), rock( 20, 300, 6 ), rock( 160, 230, 6 ) ] },
		{ key: 'sheet', length: 500, parts: [ deep( 30, 200, 6, 60 ), ice( 90, 240, 46, 120 ), powder( 30, 200, 20, 110 ), powder( 150, 280, 20, 110 ), rock( 90, 420, 7 ), powder( 90, 470, 40, 22 ) ] },
		{ key: 'gentle', length: 540, parts: [ pickup( 'skier', 60, 110, 26, 0.9 ), rock( 130, 70, 6 ), deep( 139, 300, 8, 40 ), powder( 90, 100, 60, 50 ), ...row( 250, [ [ 38, 72 ], [ 128, 150 ] ] ), powder( 139, 330, 26, 60 ), powder( 57, 420, 40, 50 ), pickup( 'skier', 140, 440, 14, 1 ) ] },
		{ key: 'snake', length: 560, parts: [ deep( 112, 250, 6, 40 ), powder( 50, 90, 32, 60 ), powder( 90, 200, 34, 50 ), rock( 92, 210, 6 ), powder( 130, 300, 32, 60 ), powder( 90, 420, 34, 60 ), tree( 86, 430 ), rock( 150, 120, 7 ), rock( 30, 290, 7 ), rock( 160, 430, 6 ), rock( 20, 470, 6 ) ] },
	],
	forest: [
		{ key: 'slalom', length: 560, parts: [ deep( 90, 190, 6, 30 ), deep( 90, 430, 6, 30 ), powder( 90, 50, 50, 30 ), tree( 60, 130 ), tree( 74, 140 ), tree( 46, 142 ), powder( 130, 150, 30, 40 ), tree( 120, 240 ), tree( 134, 252 ), tree( 106, 250 ), powder( 50, 270, 30, 40 ), tree( 60, 360 ), tree( 46, 372 ), tree( 74, 372 ), powder( 130, 390, 30, 40 ), tree( 120, 480 ), tree( 106, 490 ), tree( 134, 490 ), powder( 50, 510, 30, 40 ), tree( 12, 200 ), tree( 168, 320 ), tree( 12, 440 ) ] },
		{ key: 'split', length: 540, parts: [ deep( 135, 280, 7, 50 ), fork( 90, 70, 'left' ), ...ridge( 90, 100, 440 ), powder( 135, 200, 26, 70 ), powder( 135, 360, 26, 60 ), rock( 124, 280, 6 ), tree( 150, 300 ), rock( 140, 430, 6 ), powder( 45, 270, 14, 30 ), ice( 45, 380, 24, 40 ), powder( 90, 500, 50, 24 ) ] },
		{ key: 'glade', length: 520, parts: [ deep( 90, 300, 7, 30 ), ...row( 120, [ [ 26, 60 ], [ 104, 148 ] ], 'tree' ), powder( 90, 250, 60, 70 ), pickup( 'snowman', 90, 250 ), rock( 60, 220, 6 ), rock( 122, 280, 6 ), tree( 20, 250 ), tree( 160, 240 ), ...row( 390, [ [ 32, 78 ], [ 118, 150 ] ], 'tree' ), powder( 90, 470, 50, 30 ) ] },
		{ key: 'gates', length: 500, parts: [ deep( 131, 205, 6, 30 ), deep( 52, 370, 6, 30 ), powder( 90, 60, 60, 30 ), ...row( 160, [ [ 28, 72 ], [ 120, 142 ] ], 'tree' ), powder( 131, 240, 22, 60 ), ...row( 330, [ [ 40, 64 ], [ 108, 150 ] ], 'tree' ), powder( 52, 410, 22, 60 ), pickup( 'skier', 130, 420, 20, 0.8 ) ] },
		{ key: 'track', length: 520, parts: [ deep( 60, 160, 6, 30 ), powder( 70, 120, 50, 50 ), fence( 6, 120, 220, 30 ), bare( 150, 230, 22, 50 ), powder( 60, 300, 50, 50 ), tree( 160, 360 ), tree( 20, 420 ), powder( 110, 440, 40, 40 ) ] },
		{ key: 'runners', length: 520, parts: [ deep( 90, 345, 5, 30 ), tree( 14, 80 ), tree( 166, 120 ), pickup( 'skier', 90, 130, 40, 0.6 ), powder( 90, 200, 50, 40 ), ramp( 90, 260 ), tree( 80, 320 ), tree( 100, 330 ), powder( 90, 390, 40, 40 ), pickup( 'snowman', 40, 420 ), tree( 14, 300 ), tree( 166, 340 ), pickup( 'skier', 140, 470, 20, 1 ) ] },
		{ key: 'thicket', length: 540, parts: [ deep( 70, 232, 6, 30 ), deep( 115, 335, 6, 30 ), tree( 40, 80 ), tree( 100, 90 ), tree( 160, 70 ), powder( 70, 140, 20, 30 ), tree( 70, 190 ), tree( 130, 180 ), powder( 100, 240, 20, 30 ), tree( 30, 260 ), tree( 100, 290 ), tree( 160, 270 ), powder( 130, 340, 20, 30 ), tree( 60, 360 ), tree( 130, 400 ), powder( 90, 440, 30, 30 ), tree( 20, 450 ), tree( 160, 460 ) ] },
	],
	rocky: [
		{ key: 'squeeze', length: 520, parts: [ deep( 42, 300, 6, 50 ), powder( 90, 80, 60, 40 ), ...row( 220, [ [ 30, 54 ], [ 108, 156 ] ] ), powder( 41, 320, 24, 70 ), bare( 137, 300, 22, 50 ), rock( 150, 420, 7 ), powder( 90, 470, 40, 26 ) ] },
		{ key: 'bridge', length: 520, parts: [ deep( 91, 300, 8, 40 ), powder( 90, 100, 50, 50 ), crevasse( 230, 30, 66, 116, 34 ), powder( 91, 340, 34, 60 ), rock( 30, 330, 7 ), rock( 150, 340, 7 ), powder( 60, 460, 30, 30 ) ] },
		{ key: 'stagger', length: 540, parts: [ deep( 32, 205, 6, 40 ), deep( 143, 385, 6, 40 ), ...row( 140, [ [ 20, 44 ], [ 100, 146 ] ] ), powder( 32, 220, 18, 50 ), ...row( 320, [ [ 22, 72 ], [ 130, 156 ] ] ), powder( 143, 400, 18, 50 ), bare( 46, 400, 26, 40 ), powder( 90, 490, 50, 26 ) ] },
		{ key: 'fenceline', length: 500, parts: [ deep( 70, 300, 8, 40 ), powder( 90, 90, 60, 40 ), fence( 6, 130, 220, 38 ), ice( 155, 230, 19, 50 ), powder( 70, 320, 54, 60 ), rock( 150, 360, 7 ), powder( 90, 450, 40, 30 ) ] },
		{ key: 'field', length: 520, parts: [ deep( 90, 290, 6, 40 ), rock( 40, 90, 7 ), rock( 130, 110, 6 ), rock( 80, 170, 7 ), powder( 90, 240, 40, 40 ), pickup( 'sledge', 90, 240 ), rock( 150, 230, 7 ), rock( 30, 250, 6 ), rock( 110, 330, 7 ), rock( 50, 380, 7 ), rock( 150, 410, 6 ), powder( 90, 470, 40, 30 ) ] },
		{ key: 'pass', length: 540, parts: [ deep( 43, 250, 6, 50 ), fork( 90, 60, 'right' ), ...row( 140, [ [ 30, 56 ], [ 114, 160 ] ] ), rock( 90, 200, 8 ), rock( 90, 240, 8 ), rock( 90, 280, 8 ), powder( 43, 250, 22, 70 ), bare( 140, 250, 26, 70 ), ...row( 380, [ [ 40, 92 ], [ 140, 166 ] ] ), powder( 90, 470, 50, 30 ) ] },
		{ key: 'leap', length: 540, parts: [ deep( 50, 300, 8, 40 ), powder( 90, 80, 50, 40 ), ramp( 40, 180 ), crevasse( 230, 32, 110, 150, 28 ), powder( 50, 320, 30, 60 ), rock( 100, 320, 7 ), powder( 130, 360, 30, 40 ), rock( 160, 450, 7 ), powder( 90, 480, 40, 30 ) ] },
	],
	final: [
		{ key: 'rush', length: 520, parts: [ deep( 60, 170, 6, 40 ), deep( 130, 350, 6, 40 ), powder( 60, 120, 40, 80 ), rock( 58, 140, 6 ), powder( 130, 320, 40, 90 ), rock( 132, 300, 7 ), rock( 140, 110, 7 ), rock( 40, 330, 7 ), rock( 100, 460, 7 ) ] },
		{ key: 'ramps', length: 540, parts: [ deep( 50, 220, 8, 30 ), deep( 130, 400, 8, 30 ), ramp( 50, 120 ), powder( 50, 210, 34, 50 ), rock( 120, 160, 7 ), ramp( 130, 300 ), powder( 130, 390, 34, 50 ), rock( 50, 360, 7 ), powder( 90, 490, 50, 24 ) ] },
		{ key: 'alley', length: 520, parts: [ deep( 90, 330, 6, 40 ), powder( 90, 100, 60, 40 ), pickup( 'sledge', 60, 170 ), pickup( 'snowman', 130, 260 ), powder( 90, 300, 60, 40 ), pickup( 'skier', 90, 400, 40, 0.8 ), rock( 20, 260, 6 ), rock( 160, 400, 6 ) ] },
		{ key: 'lastgap', length: 520, parts: [ deep( 136, 330, 6, 40 ), powder( 90, 100, 60, 50 ), ...row( 250, [ [ 30, 84 ], [ 120, 152 ] ] ), powder( 136, 340, 24, 60 ), powder( 51, 400, 30, 50 ), rock( 100, 470, 7 ) ] },
		{ key: 'smash', length: 500, parts: [ deep( 65, 300, 8, 40 ), powder( 80, 100, 60, 50 ), fence( 6, 124, 220, 44 ), powder( 65, 310, 50, 50 ), rock( 150, 330, 7 ), powder( 120, 440, 40, 30 ) ] },
		{ key: 'pines', length: 520, parts: [ deep( 105, 335, 6, 30 ), tree( 50, 90 ), tree( 140, 150 ), powder( 90, 200, 50, 40 ), tree( 92, 200 ), tree( 40, 270 ), tree( 120, 300 ), powder( 70, 380, 40, 50 ), tree( 70, 392 ), tree( 160, 420 ), tree( 20, 470 ) ] },
		{ key: 'dash', length: 520, parts: [ deep( 105, 300, 8, 30 ), powder( 90, 100, 60, 50 ), crevasse( 240, 30, 82, 128, 46, [ 70, W ] ), bare( 36, 255, 26, 34 ), powder( 105, 350, 50, 60 ), rock( 20, 360, 6 ), rock( 160, 360, 6 ), powder( 90, 470, 40, 30 ) ] },
	],
};

// How many chunks each zone draws from its set.
export const DRAWS = { upper: 5, forest: 5, rocky: 6, final: 6 };
// Set by the check, to see that it notices: see tools/check-fair.mjs.
export const PLAN = { fixed: false, dice: false, solid: false, narrow: false, early: false, long: false, liar: false, gully: false, sparse: false };

/** Places a chunk's pieces on the mountain, mirrored or not, from `from` down. */
function place( chunk, from, mirror, zone, out ) {
	const flip = ( x ) => ( mirror ? W - x : x );
	for ( const part of chunk.parts ) {
		const placed = { ...part, zone, chunk: chunk.key, y: undefined, s: from + part.y };
		delete placed.y;
		if ( 'x' in part ) {
			placed.x = flip( part.x );
		}
		if ( 'x0' in part ) {
			[ placed.x0, placed.x1 ] = mirror ? [ W - part.x1, W - part.x0 ] : [ part.x0, part.x1 ];
		}
		if ( 'cx0' in part ) {
			[ placed.cx0, placed.cx1 ] = PLAN.gully ? [ 0, W ] : mirror ? [ W - part.cx1, W - part.cx0 ] : [ part.cx0, part.cx1 ];
		}
		if ( part.type === 'fork' && mirror ) {
			placed.easy = part.easy === 'left' ? 'right' : 'left';
		}
		if ( PLAN.narrow && part.type === 'gap' ) {
			// Every opening filled with boulders: nothing gets through whole.
			for ( let x = placed.x0; x <= placed.x1; x += 12 ) {
				out.push( { type: 'rock', x, s: placed.s, r: 8, zone, chunk: chunk.key, row: true } );
			}
		}
		if ( PLAN.sparse && ( ( [ 'rock', 'tree' ].includes( part.type ) && ! part.row ) || part.type === 'pickup' || part.kind === 'deep' || part.type === 'ramp' ) ) {
			// Set by the check: nothing loose on the slope, only the gates.
			continue;
		}
		if ( PLAN.liar && part.type === 'gap' ) {
			placed.size += 10;
		}
		if ( PLAN.solid && part.type === 'fence' ) {
			[ placed.x0, placed.x1 ] = [ 0, W ];
		}
		out.push( placed );
	}
}

/** @return {[number, number]} How far up and down the slope a piece reaches. */
export function extent( part ) {
	switch ( part.type ) {
		case 'surface':
			return [ part.s - part.ry, part.s + part.ry ];
		case 'crevasse':
			return [ part.s, part.s + part.depth ];
		case 'ramp':
			return [ part.s, part.s + part.h ];
		case 'pickup':
			return [ part.s - 8, part.s + 8 ];
		case 'tree':
			return [ part.s - THINGS.tree.drawn, part.s + THINGS.tree.drawn ];
		default:
			return [ part.s - ( part.r || 4 ), part.s + ( part.r || 4 ) ];
	}
}

// The slope is cut into lengths this long, and each length lists the pieces that reach into it.
export const BUCKET = 32;

/** Indexes the pieces by where they are, so the ones near the ball are found at once. */
function index( parts, length ) {
	const buckets = Array.from( { length: Math.ceil( length / BUCKET ) + 2 }, () => [] );
	parts.forEach( ( part, id ) => {
		part.id = id;
		const [ from, to ] = extent( part );
		part.s0 = from;
		part.s1 = to;
		for ( let at = Math.max( 0, Math.floor( from / BUCKET ) ); at <= Math.min( buckets.length - 1, Math.floor( to / BUCKET ) ); at++ ) {
			buckets[ at ].push( part );
		}
	} );
	return buckets;
}

/**
 * Lays out a run's mountain from its seed.
 *
 * @param {number} seed
 * @param {Object} options
 * @param {Array}  options.only A list of [ zone, key, mirror ] to lay out instead of a random draw, for the check.
 * @return {Object} The plan: its chunks, its pieces, where each zone starts, the finish and the village.
 */
export function createPlan( seed, { only = null } = {} ) {
	const roll = PLAN.dice ? Math.random : rng( ( ( PLAN.fixed ? 1 : seed ) * 7919 + 13 ) >>> 0 );
	const parts = [];
	const chunks = [];
	const zones = [];
	let s = 0;
	if ( only ) {
		// Laid out alone, for the check: a short run in before the first, and nothing else.
		s = 60;
	} else {
		place( PLAN.early ? { ...START, parts: [ ...START.parts, { type: 'rock', x: 90, y: 120, r: 7 } ] } : START, s, false, 0, parts );
		chunks.push( { key: START.key, zone: 0, from: 0, to: START.length, mirror: false } );
		s += START.length;
	}
	const lay = ( zone, chunk, mirror ) => {
		place( chunk, s, mirror, zone, parts );
		chunks.push( { key: chunk.key, zone, from: s, to: s + chunk.length, mirror } );
		s += chunk.length;
	};
	if ( only ) {
		// The whole stretch counts as the zone of its first chunk, for how fast it is rolled.
		const first = ZONES.findIndex( ( each ) => each.key === only[ 0 ][ 0 ] );
		ZONES.forEach( ( zone, which ) => zones.push( { from: which <= first ? 0 : Infinity } ) );
		for ( const [ zone, key, mirror ] of only ) {
			const which = ZONES.findIndex( ( each ) => each.key === zone );
			lay( which, CHUNKS[ zone ].find( ( each ) => each.key === key ), mirror );
		}
	} else {
		ZONES.forEach( ( zone, which ) => {
			zones.push( { from: which === 0 ? 0 : s } );
			// A shuffle of the zone's set, of which the first few are laid, each mirrored or not.
			const pool = CHUNKS[ zone.key ].map( ( chunk ) => [ roll(), chunk ] ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] ).map( ( [ , chunk ] ) => chunk );
			for ( const chunk of pool.slice( 0, DRAWS[ zone.key ] ).concat( PLAN.long ? pool.slice( 0, DRAWS[ zone.key ] ) : [] ) ) {
				lay( which, chunk, roll() < 0.5 );
			}
		} );
	}
	// A last stretch of open snow before the finish, and the village past it.
	const finish = s + 120;
	const length = finish + VILLAGE.length;
	const buckets = index( parts, length );
	return { seed, parts, chunks, zones, finish, length, buckets };
}

/**
 * A plan made of pieces placed by hand, already in slope coordinates: for the checks, which roll a ball at one
 * rock, one fence or one bridge to see what it does.
 *
 * @param {Array}  parts  Pieces with s in place of y.
 * @param {number} length
 * @param {number} zone   Which zone the whole of it counts as.
 * @return {Object} A plan.
 */
export function planOf( parts, length, zone = 0 ) {
	const placed = parts.map( ( part ) => ( { zone, chunk: 'test', ...part } ) );
	return { seed: 0, parts: placed, chunks: [], zones: ZONES.map( ( each, which ) => ( { from: which <= zone ? 0 : Infinity } ) ), finish: length, length: length + VILLAGE.length, buckets: index( placed, length + VILLAGE.length ) };
}

/**
 * The pieces that reach into a stretch of slope, each once.
 *
 * @param {Object} plan
 * @param {number} from
 * @param {number} to
 * @return {Array}
 */
export function near( plan, from, to ) {
	const first = Math.max( 0, Math.floor( from / BUCKET ) );
	const last = Math.min( plan.buckets.length - 1, Math.floor( to / BUCKET ) );
	if ( first >= last ) {
		return plan.buckets[ Math.min( first, plan.buckets.length - 1 ) ] || [];
	}
	// Each piece is marked with this look's number as it is taken, so one that reaches into two lengths is listed once.
	const stamp = ++looks;
	const found = [];
	for ( let at = first; at <= last; at++ ) {
		for ( const part of plan.buckets[ at ] ) {
			if ( part.seen !== stamp ) {
				part.seen = stamp;
				found.push( part );
			}
		}
	}
	return found;
}
let looks = 0;

/** @return {number} Which zone a place on the slope is in. */
export function zoneAt( plan, s ) {
	let zone = 0;
	plan.zones.forEach( ( each, which ) => {
		if ( s >= each.from ) {
			zone = which;
		}
	} );
	return zone;
}

/** @return {number} Where a skier is across the slope at a moment: they sway as they go. */
export function pickupX( part, time ) {
	return part.sway ? part.x + part.sway * Math.sin( part.rate * time + part.id ) : part.x;
}

const RANK = { packed: 0, powder: 1, deep: 2, ice: 3, bare: 3 };

/** @return {string} What the ground is at a place: deep, powder, ice, bare or packed. */
export function groundAt( plan, x, s, list = near( plan, s, s ) ) {
	let found = 'packed';
	for ( const part of list ) {
		if ( part.type !== 'surface' ) {
			continue;
		}
		const dx = ( x - part.x ) / part.rx;
		const ds = ( s - part.s ) / part.ry;
		if ( dx * dx + ds * ds <= 1 ) {
			// Bare and ice lie over deep powder, and deep powder over powder: the harder ground wins, then the deeper.
			if ( RANK[ part.kind ] > RANK[ found ] ) {
				found = part.kind;
			}
		}
	}
	return found;
}
