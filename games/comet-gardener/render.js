/**
 * Drawing. Everything is placed on whole art pixels and coloured by role, so
 * it reads in both looks. Bodies are painted once onto small canvases and
 * kept; flowers, trails and the gardener are drawn fresh each frame.
 */

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { FIELD, MOON, cosOf, sinOf } from './rules.js';
import { stationPoint } from './levels.js';
import { GARDENER, GARDENER_THROW, GARDENER_SIZE, FLOWERS, paintBody, plantSpots } from './sprites.js';

let p = {};
const painted = new Map();
let backdrop = null;

/** Takes the palette of the look that is on, and forgets what was painted in the other. */
export function usePalette( palette ) {
	p = palette;
	painted.clear();
	backdrop = null;
}

const dot = ( ctx, x, y, color ) => {
	ctx.fillStyle = color;
	ctx.fillRect( Math.round( x ), Math.round( y ), 1, 1 );
};

/** A dotted circle: a dot about every `gap` pixels round it. */
function dotted( ctx, x, y, radius, color, gap = 5, shift = 0 ) {
	const count = Math.max( 8, Math.round( ( radius * 6.283 ) / gap ) );
	ctx.fillStyle = color;
	for ( let index = 0; index < count; index++ ) {
		const turn = ( ( index + shift ) / count ) * 6.283185;
		ctx.fillRect( Math.round( x + Math.cos( turn ) * radius ), Math.round( y + Math.sin( turn ) * radius ), 1, 1 );
	}
}

/** A hard one-pixel line. */
function line( ctx, x0, y0, x1, y1, color ) {
	x0 = Math.round( x0 );
	y0 = Math.round( y0 );
	x1 = Math.round( x1 );
	y1 = Math.round( y1 );
	const steps = Math.max( Math.abs( x1 - x0 ), Math.abs( y1 - y0 ), 1 );
	ctx.fillStyle = color;
	for ( let step = 0; step <= steps; step++ ) {
		ctx.fillRect( Math.round( x0 + ( ( x1 - x0 ) * step ) / steps ), Math.round( y0 + ( ( y1 - y0 ) * step ) / steps ), 1, 1 );
	}
}

/** A fixed scatter for the sky. */
function scatter( seed ) {
	let state = ( seed * 2654435761 ) >>> 0;
	return () => {
		state = ( Math.imul( state ^ ( state >>> 15 ), 2246822519 ) + 0x9e3779b9 ) >>> 0;
		return state / 4294967296;
	};
}

/** The sky: dithered nebula and stars, painted once per level, size and look. */
function sky( width, height, key ) {
	const id = `${ width }/${ height }/${ key }`;
	if ( backdrop && backdrop.id === id ) {
		return backdrop.canvas;
	}
	const canvas = new OffscreenCanvas( width, height );
	const ctx = canvas.getContext( '2d' );
	const random = scatter( key * 31 + 7 );
	ctx.fillStyle = p.void;
	ctx.fillRect( 0, 0, width, height );
	// Each cloud of the nebula is a few discs, thicker toward the middle.
	const tints = [ p.ultraDeep, p.hotDeep, p.iceDeep, p.ultraDeep ];
	for ( let cloud = 0; cloud < 3; cloud++ ) {
		const x = random() * width;
		const y = random() * height;
		const size = 34 + random() * 40;
		const tint = tints[ ( cloud + key ) % tints.length ];
		for ( let lobe = 0; lobe < 5; lobe++ ) {
			const lx = x + ( random() - 0.5 ) * size * 1.4;
			const ly = y + ( random() - 0.5 ) * size;
			const lr = size * ( 0.35 + random() * 0.4 );
			disc( ctx, lx, ly, Math.round( lr ), dither( ctx, tint, 1 ) );
			disc( ctx, lx, ly, Math.round( lr * 0.62 ), dither( ctx, tint, 2 ) );
			disc( ctx, lx, ly, Math.round( lr * 0.3 ), dither( ctx, tint, 4 ) );
		}
	}
	for ( let star = ( width * height ) / 260; star > 0; star-- ) {
		const roll = random();
		const x = Math.floor( random() * width );
		const y = Math.floor( random() * height );
		ctx.fillStyle = roll > 0.93 ? p.paper : roll > 0.6 ? p.mist : p.haze;
		ctx.fillRect( x, y, 1, 1 );
		if ( roll > 0.975 ) {
			// A few bright ones get a cross.
			ctx.fillStyle = p.mist;
			ctx.fillRect( x - 1, y, 3, 1 );
			ctx.fillRect( x, y - 1, 1, 3 );
			ctx.fillStyle = p.paper;
			ctx.fillRect( x, y, 1, 1 );
		}
	}
	backdrop = { id, canvas };
	return canvas;
}

/** A body's painted canvas at a stage of growth, from the cache. */
function bodyArt( body, grown, key ) {
	const id = `${ key }/${ body.index }/${ body.kind }/${ body.r }/${ grown }`;
	if ( ! painted.has( id ) ) {
		if ( painted.size > 200 ) {
			painted.clear();
		}
		painted.set( id, paintBody( body, grown, p ) );
	}
	return painted.get( id );
}

/** The flowers and the tree on a garden, growing in one after another. */
function drawPlants( ctx, body, x, y, age, time, still ) {
	const kind = FLOWERS[ body.flower % FLOWERS.length ];
	const petal = p[ kind.role ];
	const legend = { f: petal, c: kind.role === 'volt' ? p.paper : p.volt };
	const spots = plantSpots( body );
	spots.forEach( ( spot, slot ) => {
		const since = age - 0.28 - slot * 0.11;
		if ( since < 0 ) {
			return;
		}
		const px = x + spot.x;
		const py = y + spot.y;
		// A slow sway, a pixel one way and back.
		const sway = still ? 0 : ( Math.floor( time * 1.3 + slot * 0.7 + body.index ) % 4 === 0 ? 1 : 0 );
		if ( spot.tree ) {
			const tall = since < 0.12 ? 2 : since < 0.24 ? 4 : 5;
			ctx.fillStyle = p.voltDeep;
			ctx.fillRect( px, py - tall + 1, 1, tall );
			if ( since >= 0.12 ) {
				const crown = since < 0.24 ? 2 : 3;
				disc( ctx, px + 0.5 + sway * 0, py - tall - crown + 2, crown + 1, p.ink );
				disc( ctx, px + 0.5, py - tall - crown + 2, crown, p.mossDeep );
				disc( ctx, px - 0.5, py - tall - crown + 1, crown - 1, p.moss );
				if ( since >= 0.24 ) {
					dot( ctx, px - 2, py - tall - crown + 1, petal );
					dot( ctx, px + 1 + sway, py - tall - crown + 3, petal );
					dot( ctx, px, py - tall - crown, p.paper );
				}
			}
			return;
		}
		const stem = since < 0.1 ? 1 : spot.stem;
		ctx.fillStyle = p.mossDeep;
		ctx.fillRect( px, py - stem + 1, 1, stem );
		if ( since >= 0.1 ) {
			const top = py - stem + 1 - kind.rows.length;
			// A dark edge behind the head, so it stands off the sky and off other flowers.
			ctx.fillStyle = p.ink;
			ctx.fillRect( px - 2 + sway, top - 1, 5, kind.rows.length + 1 );
			sprite( ctx, kind.rows, legend, px - 1 + sway, top );
		}
	} );
}

function drawBody( ctx, body, view, scene ) {
	const x = Math.round( view.x + body.x );
	const y = Math.round( view.y + body.y );
	const { time, still } = scene;
	const age = body.bloomed ? time - ( scene.blooms.get( body.index ) ?? -99 ) : -1;
	if ( body.kind === 'puff' ) {
		const art = bodyArt( body, 0, scene.key );
		ctx.drawImage( art.canvas, x - art.half, y - art.half );
		// Two arms of brighter specks, turning slowly.
		const turn = still ? 0.6 : time * 0.5;
		for ( let arm = 0; arm < 2; arm++ ) {
			for ( let speck = 0; speck < 5; speck++ ) {
				const angle = turn + arm * Math.PI + speck * 0.55;
				const away = body.r * ( 0.25 + speck * 0.16 );
				dot( ctx, x + Math.cos( angle ) * away, y + Math.sin( angle ) * away, speck < 2 ? p.paper : p.mist );
			}
		}
		return;
	}
	if ( body.kind === 'pebble' ) {
		const art = bodyArt( body, 0, scene.key );
		ctx.drawImage( art.canvas, x - art.half, y - art.half );
		// Spikes, which swap places: the one shape here that means keep away.
		const odd = still ? 0 : Math.floor( time * 3 ) % 2;
		for ( let spike = 0; spike < 8; spike++ ) {
			const long = ( spike + odd ) % 2 === 0;
			const dx = [ 1, 1, 0, -1, -1, -1, 0, 1 ][ spike ];
			const dy = [ 0, 1, 1, 1, 0, -1, -1, -1 ][ spike ];
			const from = dx && dy ? body.r - 1 : body.r + 1;
			ctx.fillStyle = p.ember;
			ctx.fillRect( x + dx * from, y + dy * from, 1, 1 );
			if ( long ) {
				ctx.fillRect( x + dx * ( from + 1 ), y + dy * ( from + 1 ), 1, 1 );
			}
		}
		return;
	}
	const grown = ! body.bloomed ? 0 : age >= 0.32 ? 4 : 1 + Math.floor( age / 0.08 );
	const art = bodyArt( body, Math.max( 0, Math.min( 4, grown ) ), scene.key );
	ctx.drawImage( art.canvas, x - art.half, y - art.half );
	if ( body.bloomed ) {
		drawPlants( ctx, body, x, y, age, time, still );
	}
}

/** The seed: a bright bead with a dark edge. */
function drawSeed( ctx, x, y, color = p.volt ) {
	x = Math.round( x );
	y = Math.round( y );
	ctx.fillStyle = p.ink;
	ctx.fillRect( x - 1, y - 2, 3, 5 );
	ctx.fillRect( x - 2, y - 1, 5, 3 );
	ctx.fillStyle = color;
	ctx.fillRect( x - 1, y - 1, 3, 3 );
	ctx.fillStyle = p.paper;
	ctx.fillRect( x - 1, y - 1, 1, 1 );
}

/** A flight's path. The live one glows, widest at the seed; a finished one cools as it ages. */
function drawTrail( ctx, trail, view, time ) {
	const { points } = trail;
	const age = trail.ended === null ? -1 : time - trail.ended;
	let color = p.volt;
	let every = 1;
	if ( age >= 0 ) {
		// The last flight stays as a warm line until the next seed is thrown.
		const cooled = trail.kept ? Math.min( age, 3 ) : age;
		color = cooled < 2 ? p.volt : cooled < 4 ? p.voltDeep : p.haze;
		every = cooled < 4.6 ? 1 : 2;
	}
	ctx.fillStyle = color;
	const count = points.length / 2;
	for ( let index = 0; index < count; index += every ) {
		const x = Math.round( view.x + points[ index * 2 ] );
		const y = Math.round( view.y + points[ index * 2 + 1 ] );
		if ( age < 0 && index >= count - 12 ) {
			// The glow just behind the seed.
			ctx.fillStyle = index >= count - 5 ? p.paper : p.volt;
			ctx.fillRect( x - 1, y - 1, 2, 2 );
		} else {
			ctx.fillRect( x, y, 1, 1 );
		}
	}
}

function drawGardener( ctx, at, view ) {
	const x = Math.round( view.x + at.x - GARDENER_SIZE.width / 2 );
	const y = Math.round( view.y + at.y - GARDENER_SIZE.height + 1 );
	const legend = { k: p.ink, h: p.hot, H: p.paper, p: p.paper, m: p.moss, M: p.mossDeep, i: p.ice };
	const rows = at.throwing ? GARDENER_THROW : GARDENER;
	sprite( ctx, at.flip ? rows.map( ( row ) => [ ...row ].reverse().join( '' ) ) : rows, legend, x, y );
}

/** The sling and the dotted path, for an aim. `ghost` is the demonstration: dimmer. */
function drawAim( ctx, scene, view ) {
	const { aim, run } = scene;
	const home = run.bodies[ run.home ];
	const dx = cosOf( aim.angle );
	const dy = sinOf( aim.angle );
	const main = aim.ghost ? p.mist : p.paper;
	const points = aim.path;
	for ( let index = 2; index < points.length / 2; index += 3 ) {
		const x = Math.round( view.x + points[ index * 2 ] );
		const y = Math.round( view.y + points[ index * 2 + 1 ] );
		ctx.fillStyle = main;
		ctx.fillRect( x, y, 1, 1 );
	}
	if ( points.length >= 2 ) {
		// A small open square where the preview runs out: past here is a guess.
		const x = Math.round( view.x + points[ points.length - 2 ] );
		const y = Math.round( view.y + points[ points.length - 1 ] );
		ctx.fillStyle = aim.ghost ? p.haze : p.mist;
		ctx.fillRect( x - 1, y - 1, 3, 1 );
		ctx.fillRect( x - 1, y + 1, 3, 1 );
		ctx.fillRect( x - 1, y, 1, 1 );
		ctx.fillRect( x + 1, y, 1, 1 );
	}
	// The band, pulled back the other way: longer for a harder throw.
	const reach = home.r + 5 + aim.power * 0.34;
	const hx = view.x + home.x - dx * reach;
	const hy = view.y + home.y - dy * reach;
	const sx = view.x + home.x + dx * ( home.r + 2.5 );
	const sy = view.y + home.y + dy * ( home.r + 2.5 );
	line( ctx, view.x + home.x - dy * 3, view.y + home.y + dx * 3, hx, hy, aim.ghost ? p.haze : p.hotDeep );
	line( ctx, view.x + home.x + dy * 3, view.y + home.y - dx * 3, hx, hy, aim.ghost ? p.haze : p.hot );
	ctx.fillStyle = p.ink;
	ctx.fillRect( Math.round( hx ) - 2, Math.round( hy ) - 2, 5, 5 );
	ctx.fillStyle = aim.ghost ? p.mist : aim.full ? p.volt : p.hot;
	ctx.fillRect( Math.round( hx ) - 1, Math.round( hy ) - 1, 3, 3 );
	drawSeed( ctx, sx, sy, aim.ghost ? p.mist : p.volt );
}

const ZED = [ 'zzz', '.z.', 'zzz' ];

function drawEffects( ctx, effects, view ) {
	for ( const item of effects ) {
		const x = Math.round( view.x + item.x );
		const y = Math.round( view.y + item.y );
		const young = item.life > item.span * 0.4;
		if ( item.kind === 'zed' ) {
			sprite( ctx, ZED, { z: young ? p.mist : p.haze }, x, y );
			continue;
		}
		if ( item.kind === 'ring' ) {
			// A bloom's ripple: a dotted circle that widens and thins.
			const grown = 1 - item.life / item.span;
			dotted( ctx, x, y, item.from + grown * item.grow, young ? p.moss : p.mossDeep, 4 + grown * 5 );
			continue;
		}
		ctx.fillStyle = item.kind === 'gulp' ? ( young ? p.ember : p.emberDeep ) : item.kind === 'puff' ? ( young ? p.mist : p.haze ) : young ? p[ item.role ] || p.paper : p[ `${ item.role }Deep` ] || p.mist;
		ctx.fillRect( x, y, item.big && young ? 2 : 1, item.big && young ? 2 : 1 );
	}
}

/**
 * Draws the whole field.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene { width, height, view, run, key, time, still, blooms, trails, effects, aim, gardener, seed, bare }.
 */
export function drawScene( ctx, scene ) {
	const { width, height, view, run, time, still } = scene;
	ctx.drawImage( sky( width, height, scene.key ), 0, 0 );
	if ( scene.bare ) {
		return;
	}
	// The edge of the garden: a seed that crosses it is gone.
	ctx.fillStyle = p.dusk;
	for ( let x = 0; x < FIELD.width; x += 4 ) {
		ctx.fillRect( view.x + x, view.y - 1, 1, 1 );
		ctx.fillRect( view.x + x, view.y + FIELD.height, 1, 1 );
	}
	for ( let y = 0; y < FIELD.height; y += 4 ) {
		ctx.fillRect( view.x - 1, view.y + y, 1, 1 );
		ctx.fillRect( view.x + FIELD.width, view.y + y, 1, 1 );
	}

	for ( const body of run.bodies ) {
		const x = view.x + body.x;
		const y = view.y + body.y;
		if ( body.orbit ) {
			// The moonlet's lap, its stations, and a mark on the one it goes to next.
			const parent = run.bodies[ body.orbit.parent ];
			dotted( ctx, view.x + parent.x, view.y + parent.y, body.orbit.radius, p.dusk, 4 );
			for ( let station = 0; station < MOON.stations; station++ ) {
				const at = stationPoint( parent, body.orbit, station );
				dot( ctx, view.x + at.x, view.y + at.y, p.haze );
			}
			const next = stationPoint( parent, body.orbit, run.station + 1 );
			const nx = Math.round( view.x + next.x );
			const ny = Math.round( view.y + next.y );
			ctx.fillStyle = p.mist;
			ctx.fillRect( nx - 2, ny, 5, 1 );
			ctx.fillRect( nx, ny - 2, 1, 5 );
		}
		// The ring: where this body's pull begins. Dim for the gardener's own rock, which lets seeds go.
		const own = body.index === run.home;
		const ring = body.kind === 'pebble' ? p.emberDeep : body.kind === 'puff' ? p.ultra : own || body.bloomed ? p.dusk : p.haze;
		dotted( ctx, x, y, body.ring, ring, body.kind === 'pebble' ? 3 : 5, still || body.kind !== 'puff' ? 0 : time * 0.8 );
	}

	for ( const trail of scene.trails ) {
		if ( trail.ended !== null ) {
			drawTrail( ctx, trail, view, time );
		}
	}
	for ( const body of run.bodies ) {
		drawBody( ctx, body, view, scene );
	}
	for ( const trail of scene.trails ) {
		if ( trail.ended === null ) {
			drawTrail( ctx, trail, view, time );
		}
	}
	if ( scene.aim ) {
		drawAim( ctx, scene, view );
	}
	if ( scene.gardener ) {
		drawGardener( ctx, scene.gardener, view );
	}
	if ( scene.seed ) {
		drawSeed( ctx, view.x + scene.seed.x, view.y + scene.seed.y );
	}
	drawEffects( ctx, scene.effects, view );
}

/**
 * The title: the gardener riding a comet over a rock in flower.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number, width: number, height: number}} zone The art row of the title.
 * @param {number}  time
 * @param {boolean} still Reduced motion.
 */
export function drawTitleArt( ctx, zone, time, still ) {
	if ( zone.height < 40 ) {
		return;
	}
	// Twice the size where there is room: whole pixels still, only bigger ones.
	const size = zone.height >= 150 && zone.width >= 150 ? 2 : 1;
	ctx.save();
	ctx.scale( size, size );
	zone = { x: Math.round( zone.x / size ), y: Math.round( zone.y / size ), width: Math.floor( zone.width / size ), height: Math.floor( zone.height / size ) };
	const bob = still ? 0 : Math.floor( time * 2 ) % 2;
	const cx = zone.x + Math.round( zone.width * 0.4 );
	const cy = zone.y + Math.round( zone.height * 0.48 ) + bob;
	// The tail: bands of dither streaming up and to the right, thinner and dimmer with distance.
	const long = Math.min( 70, zone.width * 0.52 );
	for ( let step = 0; step < long; step++ ) {
		const share = step / long;
		const wide = Math.round( 9 * ( 1 - share ) ) + 1;
		const x = cx + 6 + step;
		const y = cy - 2 - Math.round( step * 0.55 );
		const drift = still ? 0 : Math.floor( time * 8 + step ) % 3 === 0 ? 1 : 0;
		ctx.fillStyle = dither( ctx, share < 0.3 ? p.volt : share < 0.65 ? p.hot : p.ultra, Math.max( 1, Math.round( 12 * ( 1 - share ) ) ) );
		ctx.fillRect( x, y - wide + drift, 1, wide * 2 );
	}
	const comet = { kind: 'rock', r: 10, index: 1, flower: 0, bloomed: false };
	const art = bodyArt( comet, 0, 'title' );
	ctx.drawImage( art.canvas, cx - art.half, cy - art.half );
	drawGardener( ctx, { x: cx, y: cy - 10, flip: true, throwing: false }, { x: 0, y: 0 } );
	if ( zone.height >= 70 ) {
		// And where it is headed: a rock already in flower, and one still bare.
		const garden = { kind: 'rock', r: 9, index: 2, flower: 0, bloomed: true };
		const gx = zone.x + Math.round( zone.width * 0.22 );
		const gy = zone.y + zone.height - 12;
		const grownArt = bodyArt( garden, 4, 'title' );
		ctx.drawImage( grownArt.canvas, gx - grownArt.half, gy - grownArt.half );
		drawPlants( ctx, garden, gx, gy, 9, time, still );
		const bare = { kind: 'rock', r: 7, index: 3, flower: 1, bloomed: false };
		const bareArt = bodyArt( bare, 0, 'title' );
		ctx.drawImage( bareArt.canvas, zone.x + Math.round( zone.width * 0.8 ) - bareArt.half, zone.y + zone.height - 18 - bareArt.half );
	}
	ctx.restore();
}
