/**
 * Draws the night: the land scrolling by, the line and what stands on it,
 * the train, the band of sky the HUD sits on, and the lever frame.
 *
 * Nothing here changes the run. A scene holds only what is for the eye:
 * where the lever is in its swing, how dark the tunnel has got, the numbers
 * that pop up, and which signs the player has had in view.
 */

import { dither, ditherBlend, disc, sprite } from '../../design-system/pixel.js';
import { GEO, REGIONS, TRAIN, regionAt, litWindows, rng } from './rules.js';
import { pieceX } from './track.js';
import { trailX, sunrise, readable } from './sim.js';
import { LEVER } from './layout.js';
import { signRows, FORK_MARK, ARROWS, ENGINE, PERSON, CAR, COAL, BUFFER, HOUSE, FARM, PINE, BUSH, FOX, ROCK, HUT, HAY, DIGITS } from './sprites.js';

// Scenery is laid in cells of this much line.
const CELL = 28;
const ENGINE_LENGTH = ENGINE.length;
const CARRIAGE_LENGTH = 13;
// Rows from the engine's nose to the back of the last carriage.
export const TRAIN_LENGTH = ENGINE_LENGTH + TRAIN.carriages * ( CARRIAGE_LENGTH + 1 );

/** A number from 0 up to 1 that is always the same for the same three whole numbers. */
function hash( a, b = 0, c = 0 ) {
	let value = ( Math.imul( a | 0, 374761393 ) + Math.imul( b | 0, 668265263 ) + Math.imul( c | 0, 2246822519 ) ) | 0;
	value = Math.imul( value ^ ( value >>> 13 ), 1274126177 );
	return ( ( value ^ ( value >>> 16 ) ) >>> 0 ) / 4294967296;
}

const flip = ( rows ) => rows.map( ( row ) => [ ...row ].reverse().join( '' ) );
const CAR_LEFT = flip( CAR );

/** @return {Object} A fresh scene. */
export function createScene() {
	return {
		cells: new Map(),
		cellsFor: null,
		// Junction ids whose signs have been in view.
		seen: new Set(),
		lever: { id: -1, pos: 0, from: 0, to: 0, age: 1 },
		// 0 is lit, 16 is the full dark of a tunnel.
		dark: 0,
		shake: 0,
		rattle: 0,
		jolt: 0,
		pops: [],
		boards: [],
		puffs: [],
		sincePuff: 0,
	};
}

/**
 * Moves the scene's own animations on, and reads what the run just did.
 *
 * @param {Object}  scene
 * @param {Object}  run
 * @param {number}  step  Seconds.
 * @param {boolean} still The player asked for reduced motion.
 * @param {number}  ahead Art pixels of line this screen shows ahead of the engine.
 */
export function stepScene( scene, run, step, still, ahead ) {
	for ( const junction of run.track.junctions ) {
		if ( junction.gantryAt > run.s + 600 ) {
			break;
		}
		if ( ! scene.seen.has( junction.id ) && readable( run, junction, ahead ) ) {
			scene.seen.add( junction.id );
		}
	}
	// The lever follows the next junction. A new junction is a new lever; a thrown one swings.
	const next = run.next;
	const lever = scene.lever;
	if ( next && next.id !== lever.id ) {
		Object.assign( lever, { id: next.id, pos: next.lever, from: next.lever, to: next.lever, age: 1 } );
	} else if ( next && next.lever !== lever.to ) {
		Object.assign( lever, { from: lever.pos, to: next.lever, age: still ? 1 : 0 } );
	}
	if ( lever.age < 1 ) {
		lever.age = Math.min( 1, lever.age + step / 0.1 );
		// Three frames of swing with a little overshoot, then home.
		const frame = Math.floor( lever.age * 3 );
		const share = [ 0.45, 1.12, 1.04, 1 ][ frame ];
		lever.pos = lever.from + ( lever.to - lever.from ) * share;
	} else {
		lever.pos = lever.to;
	}
	const goal = run.dark ? 16 : 0;
	// The dark comes on over a few frames; with reduced motion, over twice as many, never as a cut.
	const pace = still ? 1 : 2;
	scene.dark += Math.max( -pace, Math.min( pace, goal - scene.dark ) );
	scene.shake = Math.max( 0, scene.shake - step );
	scene.rattle = Math.max( 0, scene.rattle - step );
	scene.jolt = Math.max( 0, scene.jolt - step );
	for ( const list of [ scene.pops, scene.boards, scene.puffs ] ) {
		list.forEach( ( each ) => ( each.age += step ) );
	}
	scene.pops = scene.pops.filter( ( pop ) => pop.age < 1 );
	scene.boards = scene.boards.filter( ( board ) => board.age < 0.35 );
	scene.puffs = scene.puffs.filter( ( puff ) => puff.age < 0.9 );
	if ( ! still && ( run.phase === 'run' || run.phase === 'arriving' ) && ! run.dark ) {
		scene.sincePuff += run.speed * step;
		if ( scene.sincePuff > 16 ) {
			scene.sincePuff = 0;
			scene.puffs.push( { s: run.s - 4, x: trailX( run, run.s - 4 ), age: 0, lean: hash( Math.round( run.s ) ) - 0.5 } );
		}
	}
}

/** Reads the run's events into things to draw. */
export function sceneEvent( scene, event, still ) {
	if ( event.type === 'board' ) {
		// Over the platform, clear of the engine.
		scene.pops.push( { text: `+${ event.count }`, s: event.s, x: event.x + event.side * 16, age: 0 } );
		scene.boards.push( { s: event.s, x: event.x, side: event.side, crowd: event.crowd, age: 0 } );
	} else if ( event.type === 'whistle' ) {
		scene.pops.push( { text: `+${ event.count }`, s: event.s, x: event.x + event.side * 16, age: 0 } );
	} else if ( event.type === 'cool' && event.times < event.from ) {
		// A step of the multiplier lost: what is left, in the colour of danger.
		scene.pops.push( { text: `x${ event.times }`, s: null, x: 0, age: 0, big: true, lost: true } );
	} else if ( event.type === 'streak' ) {
		scene.pops.push( { text: `x${ event.times }`, s: event.s ?? null, x: 0, age: -0.25, big: true } );
	} else if ( event.type === 'held' && ! still ) {
		// A lever already there is tried, and rattles in its notch.
		scene.rattle = 0.16;
	} else if ( event.type === 'crash' && ! still ) {
		// The buffers: the screen shakes, and the train is thrown back a little.
		scene.shake = 0.25;
		scene.jolt = 0.3;
	}
}

/** The furthest left and right the rails reach between two places on the line. */
function span( track, from, to ) {
	let low = -6;
	let high = 6;
	for ( const block of track.blocks ) {
		if ( block.s1 < from ) {
			continue;
		}
		if ( block.s0 > to ) {
			break;
		}
		for ( const rail of block.rails ) {
			for ( const s of [ from, ( from + to ) / 2, to ] ) {
				if ( s >= rail.s0 - 8 && s <= rail.s1 + 8 ) {
					const x = pieceX( rail, s );
					low = Math.min( low, x - 6 );
					high = Math.max( high, x + 6 );
				}
			}
		}
	}
	if ( to > track.length - 150 ) {
		low = Math.min( low, -18 );
		high = Math.max( high, 18 );
	}
	return [ low, high ];
}

// What stands in each landscape, most common first, and how much of it.
const SCENERY = {
	city: { things: [ 'tower', 'tower', 'tower', 'lamp' ], most: 2 },
	suburbs: { things: [ 'house', 'house', 'bush', 'lamp', 'bush' ], most: 2 },
	fields: { things: [ 'field', 'field', 'farm', 'hay', 'pond', 'bush' ], most: 1 },
	forest: { things: [ 'pine', 'pine', 'pine', 'pine', 'bush', 'fox' ], most: 3 },
	mountains: { things: [ 'rock', 'rock', 'pine', 'snow' ], most: 2 },
	seaside: { things: [ 'dune', 'hut', 'bush', 'dune' ], most: 1 },
};
const WIDTHS = { tower: 18, lamp: 3, house: 10, bush: 7, field: 22, farm: 12, hay: 5, pond: 13, pine: 7, fox: 9, rock: 9, snow: 6, dune: 12, hut: 8 };

/** The scenery in one cell of line, worked out once and kept. */
function cellItems( scene, track, cell ) {
	if ( scene.cellsFor !== track ) {
		scene.cells.clear();
		scene.cellsFor = track;
	}
	let items = scene.cells.get( cell );
	if ( items ) {
		return items;
	}
	items = [];
	const from = cell * CELL;
	const region = regionAt( from / track.length );
	const [ low, high ] = span( track, from - 10, from + CELL + 10 );
	const random = rng( ( track.seed * 131 + track.night * 17 + cell * 7919 ) | 0 );
	const { things, most } = SCENERY[ region ];
	for ( const side of [ -1, 1 ] ) {
		const count = 1 + Math.floor( random() * most );
		for ( let index = 0; index < count; index++ ) {
			let type = things[ Math.floor( random() * things.length ) ];
			if ( type === 'fox' && random() > 0.25 ) {
				type = 'pine';
			}
			const width = WIDTHS[ type ];
			const near = side < 0 ? low - 20 - width : high + 20;
			// On the coast, nothing stands in the sea.
			const far = side < 0 ? -112 : ( region === 'seaside' ? shore( track, from + CELL ) - 4 : 112 ) - width;
			const room = Math.abs( far - near );
			if ( ( side < 0 && near < far ) || ( side > 0 && near > far ) ) {
				continue;
			}
			items.push( { type, x: Math.round( near + side * random() * room ), s: from + Math.floor( random() * CELL ), roll: random() } );
		}
	}
	scene.cells.set( cell, items );
	if ( scene.cells.size > 400 ) {
		scene.cells.delete( scene.cells.keys().next().value );
	}
	return items;
}

function drawThing( ctx, p, item, x, y, time, still ) {
	const scenery = { d: p.dusk, D: p.haze, n: p.night, v: p.voltDeep, V: p.volt, g: p.mossDeep, G: p.moss, h: p.hotDeep, p: p.paper, k: p.ink, m: p.mist };
	switch ( item.type ) {
		case 'tower': {
			const width = 12 + Math.floor( item.roll * 7 );
			const height = 12 + Math.floor( hash( item.s, item.x ) * 11 );
			ctx.fillStyle = p.dusk;
			ctx.fillRect( x, y, width, height );
			ctx.fillStyle = p.haze;
			ctx.fillRect( x, y, width, 1 );
			ctx.fillRect( x, y, 1, height );
			for ( let row = 3; row < height - 2; row += 4 ) {
				for ( let column = 3; column < width - 2; column += 4 ) {
					ctx.fillStyle = hash( item.s + row, item.x + column ) < 0.35 ? p.volt : p.night;
					ctx.fillRect( x + column, y + row, 2, 2 );
				}
			}
			break;
		}
		case 'lamp':
			ctx.fillStyle = dither( ctx, p.voltDeep, 5 );
			ctx.fillRect( x - 3, y - 3, 8, 8 );
			ctx.fillStyle = p.volt;
			ctx.fillRect( x, y, 2, 2 );
			break;
		case 'house':
			sprite( ctx, HOUSE, { ...scenery, v: item.roll < 0.7 ? p.volt : p.ink }, x, y );
			break;
		case 'farm':
			ctx.fillStyle = dither( ctx, p.voltDeep, 4 );
			ctx.fillRect( x - 3, y + 3, 9, 8 );
			sprite( ctx, FARM, { ...scenery, v: p.volt }, x, y );
			break;
		case 'bush':
			sprite( ctx, BUSH, scenery, x, y );
			break;
		case 'pine':
			sprite( ctx, PINE, scenery, x, y );
			break;
		case 'fox':
			sprite( ctx, item.x < 0 ? FOX : flip( FOX ), scenery, x, y );
			break;
		case 'rock':
			sprite( ctx, ROCK, scenery, x, y );
			break;
		case 'hut':
			sprite( ctx, HUT, { ...scenery, p: item.roll < 0.5 ? p.mist : p.hotDeep }, x, y );
			break;
		case 'hay':
			sprite( ctx, HAY, scenery, x, y );
			break;
		case 'field':
			for ( let row = 0; row < 14; row += 3 ) {
				ctx.fillStyle = row % 2 ? p.moss : p.mossDeep;
				ctx.fillRect( x + ( row % 2 ), y + row, 21, 1 );
			}
			break;
		case 'pond': {
			disc( ctx, x + 6, y + 5, 6, p.iceDeep );
			const blink = still ? 0 : Math.floor( time * 2 + item.roll * 4 ) % 3;
			ctx.fillStyle = p.paper;
			// Stars, reflected.
			if ( blink !== 0 ) {
				ctx.fillRect( x + 4, y + 3, 1, 1 );
			}
			if ( blink !== 1 ) {
				ctx.fillRect( x + 8, y + 6, 1, 1 );
			}
			break;
		}
		case 'snow':
			ctx.fillStyle = p.mist;
			ctx.fillRect( x, y, 2, 1 );
			ctx.fillRect( x + 3, y + 2, 2, 1 );
			ctx.fillRect( x + 1, y + 4, 1, 1 );
			break;
		default:
			// A dune.
			ctx.fillStyle = p.dusk;
			ctx.fillRect( x + 2, y, 8, 1 );
			ctx.fillRect( x, y + 1, 12, 3 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( x + 3, y - 1, 1, 2 );
			ctx.fillRect( x + 7, y - 1, 1, 1 );
	}
}

// The ground of each landscape: a base tone, and a second tone dithered over it.
const GROUND = {
	city: [ 'night', '', 0 ],
	suburbs: [ 'night', 'dusk', 2 ],
	fields: [ 'void', 'mossDeep', 2 ],
	forest: [ 'void', 'mossDeep', 3 ],
	mountains: [ 'night', 'dusk', 4 ],
	seaside: [ 'night', 'dusk', 3 ],
};

/** Where the shore is at a place on the line: off to the right, closing in at the terminus. */
function shore( track, s ) {
	const closing = Math.max( 0, Math.min( 1, ( s - ( track.length - 420 ) ) / 160 ) );
	return Math.round( 96 - 62 * closing );
}

function drawGround( ctx, L, run, p, time, still, top ) {
	const { track } = run;
	const far = run.s + ( L.headY - top );
	const near = run.s - ( L.height - L.headY );
	// The first landscape also lies behind the start of the line, under the waiting train.
	let from = -Infinity;
	for ( const region of REGIONS ) {
		const to = Math.min( region.until, 1.5 ) * track.length;
		if ( to > near && from < far ) {
			const y = Math.max( top, L.y( to, run.s ) );
			const height = ( from === -Infinity ? L.height : Math.min( L.height, L.y( from, run.s ) ) ) - y;
			const [ base, fleck, level ] = GROUND[ region.name ];
			ctx.fillStyle = p[ base ];
			ctx.fillRect( 0, y, L.width, height );
			if ( level ) {
				ctx.fillStyle = dither( ctx, p[ fleck ], level );
				ctx.fillRect( 0, y, L.width, height );
			}
		}
		from = to;
	}
	// Towards sunrise the land takes a little of the sky's colour.
	const dawn = run.time / sunrise( run );
	if ( dawn > 0.84 ) {
		// Only a little: the engine is the same pink, and has to stay the brightest thing on the line.
		ctx.fillStyle = dither( ctx, p.hotDeep, 1 );
		ctx.fillRect( 0, top, L.width, L.height - top );
	}
	// The sea, along the last of the line.
	const coast = REGIONS[ REGIONS.length - 2 ].until * track.length;
	if ( far > coast ) {
		const drift = still ? 0 : Math.floor( time * 3 );
		for ( let s = Math.max( Math.ceil( coast ), Math.floor( near ) ); s < far; s++ ) {
			const x = L.x( shore( track, s ) + Math.round( hash( s >> 3 ) * 3 ) );
			if ( x >= L.width ) {
				continue;
			}
			const y = L.y( s, run.s );
			ctx.fillStyle = p.iceDeep;
			ctx.fillRect( x, y, L.width - x, 1 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( x, y, 1, 1 );
			if ( s % 5 === 0 ) {
				ctx.fillStyle = p.ice;
				const wave = x + 4 + Math.floor( hash( s, drift >> 2 ) * 24 );
				ctx.fillRect( wave, y, 4, 1 );
			}
		}
	}
}

function drawScenery( ctx, L, run, p, scene, time, still, top ) {
	const far = run.s + ( L.headY - top );
	const near = run.s - ( L.height - L.headY );
	for ( let cell = Math.floor( near / CELL ) - 1; cell <= Math.floor( far / CELL ) + 1; cell++ ) {
		for ( const item of cellItems( scene, run.track, cell ) ) {
			drawThing( ctx, p, item, L.x( item.x ), L.y( item.s, run.s ), time, still );
		}
	}
}

/** One piece of rail: ballast, sleepers and the two rails, row by row. */
function drawRails( ctx, L, run, piece, p, near, far ) {
	const from = Math.max( piece.s0, near );
	const to = Math.min( piece.s1, far );
	if ( from >= to ) {
		return;
	}
	const junction = piece.from;
	const live = junction && ! junction.passed;
	const chosen = live && junction.branches[ junction.lever ] === piece;
	const blades = live ? junction.at + ( junction.root ? GEO.diverge : GEO.divergeFork ) : -Infinity;
	for ( let s = Math.ceil( from ); s < to; s++ ) {
		const x = L.x( pieceX( piece, s ) );
		const y = L.y( s, run.s );
		// The bed is a pixel wider than the train each side, so the train always has a dark edge.
		ctx.fillStyle = p.ink;
		ctx.fillRect( x - 6, y, 13, 1 );
		if ( s % 4 === 0 ) {
			ctx.fillStyle = p.haze;
			ctx.fillRect( x - 4, y, 9, 1 );
		}
		// Up to where the branches part, the rails say which way the points lie.
		ctx.fillStyle = s < blades ? ( chosen ? p.volt : p.haze ) : p.mist;
		ctx.fillRect( x - 3, y, 1, 1 );
		ctx.fillRect( x + 3, y, 1, 1 );
	}
}

/** Draws rows in one colour with an ink outline, for marks that sit on busy ground. */
function outlined( ctx, rows, legend, ink, x, y, size = 1 ) {
	const dark = Object.fromEntries( Object.keys( legend ).map( ( key ) => [ key, ink ] ) );
	for ( const [ dx, dy ] of [ [ -1, 0 ], [ 1, 0 ], [ 0, -1 ], [ 0, 1 ] ] ) {
		sprite( ctx, rows, dark, x + dx, y + dy, size );
	}
	sprite( ctx, rows, legend, x, y, size );
}

function signLegend( p ) {
	return { v: p.volt, e: p.ember, i: p.ice, I: p.iceDeep, p: p.paper, m: p.mist, h: p.haze };
}

/** One panel of a gantry: a dark face with the sign on it. */
function drawPanel( ctx, p, sign, x, y ) {
	ctx.fillStyle = p.ink;
	ctx.fillRect( x - 1, y - 1, 15, 15 );
	ctx.fillStyle = p.night;
	ctx.fillRect( x, y, 13, 13 );
	sprite( ctx, signRows( sign ), signLegend( p ), x + 2, y + 2 );
	if ( sign && sign.fork && sign.icon !== 'plain' ) {
		sprite( ctx, FORK_MARK, { p: p.paper }, x + 10, y );
	}
}

/** The signs for a junction: a gantry over the main line, or a bracket beside a fork. */
function drawGantry( ctx, L, run, junction, p ) {
	const count = junction.signs.length;
	const y = L.y( junction.gantryAt, run.s );
	const total = count * 14 - 1;
	let left = L.x( junction.x ) - Math.floor( total / 2 );
	ctx.fillStyle = p.haze;
	if ( junction.root ) {
		// Two legs and a beam across the line.
		ctx.fillRect( left - 3, y - 15, 2, 19 );
		ctx.fillRect( left + total + 1, y - 15, 2, 19 );
		ctx.fillRect( left - 3, y, total + 6, 2 );
	} else {
		left = junction.side < 0 ? L.x( junction.x ) - 10 - total : L.x( junction.x ) + 11;
		// A post, and an arm reaching to the line.
		ctx.fillRect( junction.side < 0 ? left + total + 1 : L.x( junction.x ) + 6, y - 1, 5, 2 );
		ctx.fillRect( junction.side < 0 ? left + total + 1 : left - 2, y - 15, 2, 19 );
	}
	junction.signs.forEach( ( sign, way ) => drawPanel( ctx, p, sign, left + way * 14, y - 14 ) );
}

/** The arrow on a junction that says which way its points lie. */
function drawArrow( ctx, L, run, junction, p, big ) {
	const reach = junction.root ? GEO.arrow : GEO.arrowFork;
	const rail = junction.branches[ junction.lever ];
	const x = L.x( pieceX( rail, junction.at + reach ) );
	const y = L.y( junction.at + reach, run.s );
	const side = Math.sign( pieceX( rail, junction.at + reach ) - junction.x );
	const rows = side < 0 ? ARROWS.left : side > 0 ? ARROWS.right : ARROWS.up;
	const size = big ? 2 : 1;
	outlined( ctx, rows, { a: big ? p.volt : p.paper }, p.ink, x - Math.floor( ( 7 * size ) / 2 ), y - Math.floor( ( 7 * size ) / 2 ), size );
}

function drawPlatform( ctx, p, x, y, length, side ) {
	const left = side > 0 ? x + 7 : x - 15;
	ctx.fillStyle = p.dusk;
	ctx.fillRect( left, y, 9, length );
	ctx.fillStyle = p.mist;
	ctx.fillRect( side > 0 ? left : left + 8, y, 1, length );
	return left;
}

/** What lies under the rails: platforms, roads, the glow of lamps. */
function drawUnder( ctx, L, run, piece, item, p ) {
	const x = L.x( pieceX( piece, item.s ) );
	const y = L.y( item.s, run.s );
	if ( item.type === 'station' ) {
		const top = y - Math.round( item.length / 2 );
		const left = drawPlatform( ctx, p, x, top, item.length, item.side );
		ctx.fillStyle = dither( ctx, p.voltDeep, 6 );
		ctx.fillRect( left - 2, top - 2, 13, 11 );
		// A shelter at the far end, with a lamp.
		ctx.fillStyle = p.haze;
		ctx.fillRect( left + 1, top + 1, 7, 6 );
		ctx.fillStyle = p.dusk;
		ctx.fillRect( left + 1, top + 3, 7, 1 );
		ctx.fillStyle = p.volt;
		ctx.fillRect( left + 4, top + 8, 1, 1 );
	} else if ( item.type === 'crossing' ) {
		ctx.fillStyle = p.dusk;
		ctx.fillRect( x - 30, y - 5, 61, 10 );
		ctx.fillStyle = p.haze;
		for ( let dash = -28; dash < 30; dash += 8 ) {
			ctx.fillRect( x + dash, y, 4, 1 );
		}
	} else if ( item.type === 'terminus' ) {
		const top = y - Math.round( item.length / 2 );
		for ( const side of [ -1, 1 ] ) {
			const left = drawPlatform( ctx, p, x, top, item.length, side );
			ctx.fillStyle = p.haze;
			ctx.fillRect( left + ( side > 0 ? 3 : 0 ), top + 14, 6, item.length - 40 );
			ctx.fillStyle = p.dusk;
			for ( let rib = top + 18; rib < top + item.length - 30; rib += 6 ) {
				ctx.fillRect( left + ( side > 0 ? 3 : 0 ), rib, 6, 1 );
			}
			for ( let lamp = top + 8; lamp < top + item.length; lamp += 24 ) {
				ctx.fillStyle = dither( ctx, p.voltDeep, 6 );
				ctx.fillRect( left - 1, lamp - 3, 11, 7 );
				ctx.fillStyle = p.volt;
				ctx.fillRect( left + ( side > 0 ? 1 : 7 ), lamp, 1, 1 );
			}
		}
	}
}

/** What stands on or beside the rails: people, buffers, coal, the car. */
function drawOver( ctx, L, run, piece, item, p, time, still ) {
	const x = L.x( pieceX( piece, item.s ) );
	const y = L.y( item.s, run.s );
	if ( item.type === 'station' && ! item.met ) {
		const left = item.side > 0 ? x + 7 : x - 15;
		const top = y - Math.round( item.length / 2 ) + 9;
		// Two abreast down the platform, so a crowd looks like one.
		for ( let index = 0; index < item.crowd; index++ ) {
			sprite( ctx, PERSON, { k: p.ink, p: p.paper, i: p.ice }, left + ( index % 2 ) * 4, top + Math.floor( index / 2 ) * 5 );
		}
	} else if ( item.type === 'buffer' ) {
		sprite( ctx, BUFFER, { k: p.ink, e: p.ember, E: p.emberDeep, p: p.paper }, x - 6, y - 4 );
		// A red lamp on top, which blinks.
		if ( still || Math.floor( time * 3 ) % 2 ) {
			ctx.fillStyle = p.ember;
			ctx.fillRect( x - 1, y - 6, 3, 2 );
		}
	} else if ( item.type === 'coal' ) {
		const left = item.side > 0 ? x + 8 : x - 17;
		sprite( ctx, COAL, { k: p.ink, c: p.night, C: p.haze, i: item.met ? p.haze : p.ice }, left, y - 4 );
		// A water tower beside it.
		disc( ctx, left + 4, y - 12, 4, p.ink );
		disc( ctx, left + 4, y - 12, 3, p.iceDeep );
		ctx.fillStyle = p.ice;
		ctx.fillRect( left + 2, y - 14, 2, 1 );
	} else if ( item.type === 'crossing' ) {
		const left = item.side > 0 ? x + 12 : x - 21;
		sprite( ctx, item.side > 0 ? CAR_LEFT : CAR, { k: p.ink, d: p.dusk, D: p.haze, v: p.volt }, left, y - 3 );
		// Gate posts either side of the line.
		for ( const side of [ -1, 1 ] ) {
			ctx.fillStyle = p.ink;
			ctx.fillRect( x + side * 8 - 1, y - 7, 3, 4 );
			ctx.fillStyle = p.paper;
			ctx.fillRect( x + side * 8, y - 6, 1, 2 );
		}
	} else if ( item.type === 'terminus' ) {
		sprite( ctx, BUFFER, { k: p.ink, e: p.ember, E: p.emberDeep, p: p.paper }, x - 6, L.y( run.track.length + 8, run.s ) - 4 );
	}
}

/** The hill over a tunnel, drawn after the train so the train goes under it. */
function drawTunnel( ctx, L, run, tunnel, p ) {
	const top = L.y( tunnel.s1, run.s );
	const bottom = L.y( tunnel.s0, run.s );
	const x = L.x( 0 );
	for ( let y = top; y < bottom; y++ ) {
		const s = tunnel.s0 + ( bottom - y );
		const edge = Math.min( y - top, bottom - y, 6 );
		const half = 16 + edge + Math.round( hash( s >> 2, 3 ) * 5 );
		ctx.fillStyle = p.dusk;
		ctx.fillRect( x - half, y, half * 2 + 1, 1 );
		ctx.fillStyle = p.haze;
		ctx.fillRect( x - half, y, 2, 1 );
	}
	ctx.fillStyle = dither( ctx, p.haze, 4 );
	ctx.fillRect( x - 14, top + 4, 12, bottom - top - 8 );
	// The mouths.
	ctx.fillStyle = p.ink;
	ctx.fillRect( x - 6, bottom - 6, 13, 6 );
	ctx.fillRect( x - 6, top, 13, 6 );
	ctx.fillStyle = p.mist;
	ctx.fillRect( x - 7, bottom - 7, 15, 1 );
	ctx.fillRect( x - 7, top + 6, 15, 1 );
	for ( let s = tunnel.s0 + 14; s < tunnel.s1 - 12; s += 17 ) {
		sprite( ctx, PINE, { g: p.mossDeep, G: p.moss, n: p.night }, x + ( hash( s, 9 ) < 0.5 ? -15 : 8 ) + Math.round( hash( s, 5 ) * 5 ), L.y( s, run.s ) - 4 );
	}
}

/** One row of a carriage's roof and windows. */
function carriageRow( row, carriage, lit ) {
	if ( row === 0 || row === CARRIAGE_LENGTH - 1 ) {
		return 'kkkkkkkkkkk';
	}
	const window = Math.floor( ( row - 1 ) / 3 );
	if ( ( row - 1 ) % 3 === 2 ) {
		return 'kkkrrsrrkkk';
	}
	// Windows light from the front of the train back, left then right.
	const order = carriage * TRAIN.windows + window * 2;
	const left = order < lit ? 'ww' : 'uu';
	const right = order + 1 < lit ? 'ww' : 'uu';
	return `k${ left }rrsrr${ right }k`;
}

function drawTrain( ctx, L, run, p, shown, recoil = 0 ) {
	const lit = shown ?? litWindows( run.passengers );
	const legend = { k: p.ink, h: p.hotDeep, H: p.hot, v: p.volt, m: p.mist, p: p.paper, r: p.dusk, s: p.hot, w: p.volt, u: p.night };
	// Each vehicle is drawn square to the screen, where its middle is on the line.
	const paint = ( row, back, middle ) => {
		const x = L.x( trailX( run, run.s - middle ) ) - 5;
		const y = L.headY + back + recoil;
		for ( let column = 0; column < row.length; column++ ) {
			const colour = legend[ row[ column ] ];
			if ( colour ) {
				ctx.fillStyle = colour;
				ctx.fillRect( x + column, y, 1, 1 );
			}
		}
		// Lit windows spill a little light on the ground.
		if ( row[ 1 ] === 'w' ) {
			ctx.fillStyle = p.voltDeep;
			ctx.fillRect( x - 1, y, 1, 1 );
		}
		if ( row[ 9 ] === 'w' ) {
			ctx.fillStyle = p.voltDeep;
			ctx.fillRect( x + 11, y, 1, 1 );
		}
	};
	ENGINE.forEach( ( row, index ) => paint( row, index, ENGINE_LENGTH / 2 ) );
	for ( let carriage = 0; carriage < TRAIN.carriages; carriage++ ) {
		const start = ENGINE_LENGTH + carriage * ( CARRIAGE_LENGTH + 1 );
		paint( '....kkk....', start, start );
		for ( let row = 0; row < CARRIAGE_LENGTH; row++ ) {
			paint( carriageRow( row, carriage, lit ), start + 1 + row, start + 1 + CARRIAGE_LENGTH / 2 );
		}
	}
}

/** The lamp's beam on the line ahead of the engine. */
function drawBeam( ctx, L, run, p ) {
	const x = L.x( trailX( run, run.s ) );
	ctx.fillStyle = dither( ctx, p.voltDeep, 5 );
	for ( let row = 1; row < 16; row++ ) {
		const half = 2 + Math.floor( row / 3 );
		ctx.fillRect( x - half, L.headY - row, half * 2 + 1, 1 );
	}
}

// The sky from deep night to sunrise: the tone at the top and at the horizon.
const SKIES = [
	[ 0, 'void', 'void' ],
	[ 0.3, 'void', 'ultraDeep' ],
	[ 0.55, 'ultraDeep', 'ultra' ],
	[ 0.72, 'ultraDeep', 'hotDeep' ],
	[ 0.84, 'ultra', 'hotDeep' ],
	[ 0.93, 'ultra', 'hot' ],
	[ 1, 'hotDeep', 'volt' ],
];

/** How tall the far skyline is at a column, for a landscape. */
function skyline( region, column ) {
	switch ( region ) {
		case 'city':
			return 5 + Math.floor( hash( Math.floor( column / 7 ), 1 ) * 12 );
		case 'suburbs':
			return 3 + Math.floor( hash( Math.floor( column / 9 ), 2 ) * 4 );
		case 'fields':
			return 2 + ( hash( Math.floor( column / 5 ), 3 ) > 0.85 ? 3 : 0 );
		case 'forest':
			return 4 + Math.floor( hash( Math.floor( column / 3 ), 4 ) * 5 ) + ( column % 3 === 1 ? 2 : 0 );
		case 'mountains': {
			const wave = Math.abs( ( ( column % 56 ) + 56 ) % 56 - 28 ) / 28;
			const small = Math.abs( ( ( column % 22 ) + 22 ) % 22 - 11 ) / 11;
			return 4 + Math.round( ( 1 - wave ) * 13 + ( 1 - small ) * 5 );
		}
		default:
			return 2;
	}
}

/**
 * Where the sun is, once it starts to come up behind the skyline: in the
 * foot of the sky, under the HUD and clear of it.
 *
 * @return {?{x: number, y: number, radius: number}} In art pixels, or null before dawn.
 */
export function sunAt( L, run ) {
	const dawn = run.time / sunrise( run );
	if ( dawn <= 0.86 ) {
		return null;
	}
	const up = Math.min( 1, ( dawn - 0.86 ) / 0.14 );
	return { x: L.centre + Math.round( L.width * 0.22 ), y: L.sky + 6 - Math.round( up * 12 ), radius: 6 };
}

function drawSky( ctx, L, run, p, time, still ) {
	const dawn = run.time / sunrise( run );
	const [ , high, low ] = SKIES.reduce( ( best, stage ) => ( dawn >= stage[ 0 ] ? stage : best ) );
	ditherBlend( ctx, 0, 0, L.width, L.sky, p[ high ], p[ low ], 6 );
	// Stars, which go out as the sky lightens.
	const stars = dawn < 0.72 ? 26 : dawn < 0.93 ? 9 : 0;
	for ( let index = 0; index < stars; index++ ) {
		if ( ! still && Math.floor( time * 1.5 + index ) % 7 === 0 ) {
			continue;
		}
		ctx.fillStyle = index % 3 ? p.mist : p.paper;
		ctx.fillRect( Math.floor( hash( index, 11 ) * L.width ), Math.floor( hash( index, 12 ) * ( L.sky - 10 ) ), 1, 1 );
	}
	const sun = sunAt( L, run );
	if ( sun ) {
		// The sun belongs to the sky: none of it is drawn over the land below.
		ctx.save();
		ctx.beginPath();
		ctx.rect( 0, 0, L.width, L.sky );
		ctx.clip();
		disc( ctx, sun.x, sun.y, sun.radius, p.volt );
		ctx.restore();
	}
	const share = run.s / run.track.length;
	const region = regionAt( share );
	// The far skyline slides by slowly, unless the player asked for stillness.
	const drift = still ? 0 : Math.floor( run.s / 14 );
	for ( let x = 0; x < L.width; x++ ) {
		const height = skyline( region, x + drift );
		ctx.fillStyle = p.ink;
		ctx.fillRect( x, L.sky - height, 1, height );
		if ( region === 'city' && hash( x + drift, 21 ) < 0.12 ) {
			ctx.fillStyle = p.voltDeep;
			ctx.fillRect( x, L.sky - 2 - Math.floor( hash( x + drift, 22 ) * Math.max( 1, height - 3 ) ), 1, 1 );
		}
	}
	if ( region === 'seaside' ) {
		ctx.fillStyle = p.iceDeep;
		ctx.fillRect( 0, L.sky - 2, L.width, 2 );
	}
}

/** The lever frame: the next junction's branches, and the lever on one of them. */
function drawLever( ctx, L, run, p, scene ) {
	const box = L.lever;
	const junction = run.next;
	// With no junction left to set, on the last straight or at the buffers, there is no lever to show.
	if ( ! junction ) {
		return;
	}
	ctx.fillStyle = p.ink;
	ctx.fillRect( box.x - 1, box.y - 1, box.width + 2, box.height + 2 );
	ctx.fillStyle = p.night;
	ctx.fillRect( box.x, box.y, box.width, box.height );
	ctx.fillStyle = p.haze;
	ctx.fillRect( box.x, box.y, box.width, 1 );
	ctx.fillRect( box.x, box.y + box.height - 1, box.width, 1 );
	const count = junction.branches.length;
	const middle = ( count - 1 ) / 2;
	const known = scene.seen.has( junction.id ) && ! run.dark;
	const pivotX = L.centre;
	const pivotY = box.y + box.height - 4;
	for ( let way = 0; way < count; way++ ) {
		const x = pivotX + Math.round( ( way - middle ) * LEVER.notch );
		ctx.fillStyle = way === junction.lever ? p.volt : p.dusk;
		ctx.fillRect( x - 6, box.y + 2, 13, 13 );
		ctx.fillStyle = p.ink;
		ctx.fillRect( x - 5, box.y + 3, 11, 11 );
		sprite( ctx, signRows( known ? junction.signs[ way ] : null ), signLegend( p ), x - 4, box.y + 4 );
		if ( known && junction.signs[ way ].fork && junction.signs[ way ].icon !== 'plain' ) {
			sprite( ctx, FORK_MARK, { p: p.paper }, x + 3, box.y + 3 );
		}
		// The notch the lever drops into.
		ctx.fillStyle = p.haze;
		ctx.fillRect( x - 1, box.y + 17, 3, 2 );
	}
	// The lever: a bar from the pivot to its handle.
	const rattle = scene.rattle > 0 ? ( Math.floor( scene.rattle * 50 ) % 2 ? 1 : -1 ) : 0;
	const handleX = pivotX + ( scene.lever.pos - middle ) * LEVER.notch + rattle;
	const handleY = box.y + 21;
	const steps = pivotY - handleY;
	for ( const [ colour, pad ] of [ [ p.ink, 1 ], [ p.paper, 0 ] ] ) {
		ctx.fillStyle = colour;
		for ( let index = 0; index <= steps; index++ ) {
			const x = Math.round( pivotX + ( ( handleX - pivotX ) * index ) / steps );
			ctx.fillRect( x - 1 - pad, pivotY - index - pad, 2 + pad * 2, 1 + pad * 2 );
		}
	}
	disc( ctx, Math.round( handleX ), handleY, 4, p.ink );
	disc( ctx, Math.round( handleX ), handleY, 3, p.hot );
	ctx.fillStyle = p.paper;
	ctx.fillRect( Math.round( handleX ) - 2, handleY - 2, 1, 1 );
	ctx.fillStyle = p.ink;
	ctx.fillRect( pivotX - 3, pivotY, 6, 3 );
	ctx.fillStyle = p.mist;
	ctx.fillRect( pivotX - 2, pivotY + 1, 4, 1 );
}

function drawText( ctx, p, text, x, y, size, colour ) {
	let left = x - Math.floor( ( text.length * 4 * size ) / 2 );
	for ( const letter of text ) {
		const rows = DIGITS[ letter ];
		if ( rows ) {
			outlined( ctx, rows, { v: colour }, p.ink, left, y, size );
		}
		left += 4 * size;
	}
}

/**
 * Draws one frame.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  view
 * @param {Object}  view.run
 * @param {Object}  view.layout  From createLayout().
 * @param {Object}  view.palette From readPalette().
 * @param {Object}  view.scene   From createScene().
 * @param {number}  view.time    Seconds, for things that blink.
 * @param {boolean} view.still   The player asked for reduced motion.
 * @param {boolean} view.bare    No sky and no lever: the picture on the title.
 * @param {?number} view.windows Windows to show lit, if not the run's own.
 */
export function drawScene( ctx, { run, layout: L, palette: p, scene, time = 0, still = false, bare = false, windows = null } ) {
	const top = bare ? 0 : L.sky;
	const far = run.s + ( L.headY - top ) + 20;
	const near = run.s - ( L.height - L.headY ) - 20;
	const { track } = run;
	ctx.save();
	if ( scene.shake > 0 ) {
		ctx.translate( Math.floor( scene.shake * 60 ) % 2 ? 1 : -1, 0 );
	}

	drawGround( ctx, L, run, p, time, still, top );
	drawScenery( ctx, L, run, p, scene, time, still, top );

	const rails = track.pieces.filter( ( piece ) => piece.s1 > near && piece.s0 < far );
	for ( const piece of rails ) {
		for ( const item of piece.items ) {
			drawUnder( ctx, L, run, piece, item, p );
		}
	}
	// The branch the points are set for goes down last, so its bright rails are on top.
	const chosen = ( piece ) => ( piece.from && ! piece.from.passed && piece.from.branches[ piece.from.lever ] === piece ? 1 : 0 );
	for ( const piece of rails.slice().sort( ( a, b ) => chosen( a ) - chosen( b ) ) ) {
		drawRails( ctx, L, run, piece, p, near, far );
	}
	for ( const piece of rails ) {
		for ( const item of piece.items ) {
			drawOver( ctx, L, run, piece, item, p, time, still );
		}
	}
	// People stepping aboard.
	for ( const board of scene.boards ) {
		const slide = Math.round( ( board.age / 0.35 ) * 8 );
		const count = Math.max( 0, Math.round( board.crowd * ( 1 - board.age / 0.35 ) ) );
		for ( let index = 0; index < count; index++ ) {
			sprite( ctx, PERSON, { k: p.ink, p: p.paper, i: p.ice }, L.x( board.x ) + ( board.side > 0 ? 7 - slide : -15 + slide ) + ( index % 2 ) * 4, L.y( board.s, run.s ) - 9 + Math.floor( index / 2 ) * 5 );
		}
	}

	const junctions = track.junctions.filter( ( junction ) => ! junction.passed && junction.gantryAt < far + 20 && junction.at > near );
	for ( const junction of junctions ) {
		drawGantry( ctx, L, run, junction, p );
	}
	for ( const junction of junctions ) {
		if ( junction !== run.next ) {
			drawArrow( ctx, L, run, junction, p, false );
		}
	}
	if ( run.next ) {
		drawArrow( ctx, L, run, run.next, p, true );
	}

	if ( run.phase !== 'crashed' ) {
		drawBeam( ctx, L, run, p );
	}
	for ( const puff of scene.puffs ) {
		const size = puff.age < 0.3 ? 2 : puff.age < 0.6 ? 3 : 2;
		ctx.fillStyle = dither( ctx, p.mist, puff.age < 0.6 ? 10 : 5 );
		ctx.fillRect( L.x( puff.x + puff.lean * puff.age * 14 ) - 1, L.y( puff.s, run.s ) - Math.round( puff.age * 5 ), size, size );
	}
	drawTrain( ctx, L, run, p, windows, scene.jolt > 0.2 ? 3 : scene.jolt > 0.1 ? 2 : scene.jolt > 0 ? 1 : 0 );
	for ( const tunnel of track.tunnels ) {
		if ( tunnel.s1 > near && tunnel.s0 < far ) {
			drawTunnel( ctx, L, run, tunnel, p );
		}
	}

	if ( scene.dark > 0 ) {
		// Inside a tunnel: the dark, and then only what gives its own light.
		ctx.fillStyle = dither( ctx, p.ink, scene.dark );
		ctx.fillRect( -2, top, L.width + 4, L.height - top );
		if ( scene.dark >= 12 ) {
			drawBeam( ctx, L, run, p );
			drawTrain( ctx, L, run, p, windows, scene.jolt > 0.2 ? 3 : scene.jolt > 0.1 ? 2 : scene.jolt > 0 ? 1 : 0 );
			if ( run.next ) {
				drawArrow( ctx, L, run, run.next, p, true );
			}
		}
	}

	for ( const pop of scene.pops ) {
		if ( pop.age < 0 ) {
			continue;
		}
		const rise = still ? 8 : Math.round( 6 + pop.age * 18 );
		const x = pop.s === null ? L.x( trailX( run, run.s ) ) : L.x( pop.x );
		const y = pop.s === null ? L.headY - 14 - rise : Math.min( L.height - 60, L.y( pop.s, run.s ) ) - rise;
		drawText( ctx, p, pop.text, Math.max( 14, Math.min( L.width - 14, x ) ), Math.max( top + 4, y ), 2, pop.lost ? p.ember : pop.big ? p.paper : p.volt );
	}

	if ( ! bare ) {
		if ( scene.dark >= 12 ) {
			ctx.fillStyle = p.ink;
			ctx.fillRect( -2, 0, L.width + 4, L.sky );
		} else {
			drawSky( ctx, L, run, p, time, still );
		}
		if ( ! L.tight ) {
			drawLever( ctx, L, run, p, scene );
		}
	}
	ctx.restore();
}
