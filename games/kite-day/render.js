/**
 * Kite day: everything that is drawn. The rules are in sim.js; this file
 * only looks at what look() gives and at the wind, and paints it.
 *
 * The scene keeps the things that are for the eye alone: the tail that
 * whips about behind the kite, the leaves, the clouds, the sparks.
 *
 * What a player has to read is never told by colour or by movement alone:
 * a hazard has an ink outline and its own shape, a warning is a mark with
 * a shape that stays put, a ring about to go drains to a thin line like a
 * clock, and the
 * wind dropping is a pair of arrows under the kite.
 */

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { DAY, WORLD, TREES, STORM, RING, SCORE, tailFor, tipsFor, band, clamp, smooth } from './rules.js';
import { hillAt } from './layout.js';
import { legend, GLYPHS, THUMB_ART, KITE_ART, KITE_TUMBLE, KITE_MIDDLE, KITE_FOOT, RIVAL_ART, RIVAL_MIDDLE, BIRD_ART, BIRD_MIDDLE, WARN_ART, RIBBON_ART, RIBBON_MIDDLE, BOLT_ART, CHILD_ART } from './sprites.js';

const { anchor } = WORLD;
// The roles the ribbons of the tail take, a new one for each step of the multiplier.
const TAIL_ROLES = [ 'volt', 'ice', 'moss', 'ultra', 'paper' ];
// The dashes that join the aim's cross to the kite: paper over ink, so that they hold against any band of the sky.
export const LINK = [ 'ink', 'paper' ];
// The pole the windsock is on.
const SOCK = 122;

/** @return {Object} What is kept for the eye alone. */
export function createScene() {
	return {
		tail: [],
		// Ribbons shaken loose by a hit, on their way down.
		loose: [],
		leaves: Array.from( { length: 9 }, ( _, index ) => ( { x: ( index * 47 ) % WORLD.width, y: ( index * 61 ) % WORLD.height, turn: index } ) ),
		clouds: [ { x: 30, y: 44, size: 9 }, { x: 118, y: 22, size: 7 }, { x: 160, y: 70, size: 8 } ],
		sparks: [],
		// The way a chain swept whole was flown, sparkling for a moment, and the tail shimmering with it.
		path: null,
		shimmer: 0,
		// White streaks behind a bird just passed close.
		whooshes: [],
		cheer: 0,
		flash: 0,
		count: 0,
	};
}

/**
 * Moves what is for the eye on by one step.
 *
 * @param {Object}   scene
 * @param {Object}   view  From look().
 * @param {Function} wind  ( x, y ) to the wind there.
 * @param {number}   step  Seconds.
 * @param {boolean}  still Whether reduced motion is asked for.
 */
export function stepScene( scene, view, wind, step, still ) {
	const { kite } = view;
	scene.count++;
	scene.cheer = Math.max( 0, scene.cheer - step );
	scene.shimmer = Math.max( 0, scene.shimmer - step );
	for ( const whoosh of scene.whooshes ) {
		whoosh.left -= step;
	}
	scene.whooshes = scene.whooshes.filter( ( whoosh ) => whoosh.left > 0 );
	if ( scene.path ) {
		scene.path.left -= step;
		scene.path = scene.path.left > 0 ? scene.path : null;
	}
	scene.flash = Math.max( 0, scene.flash - step );

	// The tail: each ribbon hangs from the one before, falls a little and is blown along.
	const want = tailFor( view.tail );
	while ( scene.tail.length < want ) {
		const last = scene.tail[ scene.tail.length - 1 ] || { x: kite.x, y: kite.y + KITE_FOOT };
		scene.tail.push( { x: last.x, y: last.y + 1 } );
	}
	scene.tail.length = Math.min( scene.tail.length, want );
	const blown = wind( kite.x, kite.y );
	let before = { x: kite.x, y: kite.y + KITE_FOOT };
	for ( const ribbon of scene.tail ) {
		ribbon.y += 30 * step;
		ribbon.x += blown.x * 26 * step;
		const gap = Math.hypot( ribbon.x - before.x, ribbon.y - before.y ) || 1;
		if ( gap > 3 ) {
			ribbon.x = before.x + ( ( ribbon.x - before.x ) * 3 ) / gap;
			ribbon.y = before.y + ( ( ribbon.y - before.y ) * 3 ) / gap;
		}
		before = ribbon;
	}
	for ( const ribbon of scene.loose ) {
		ribbon.y += 46 * step;
		ribbon.x += blown.x * 30 * step;
	}
	scene.loose = scene.loose.filter( ( ribbon ) => ribbon.y < WORLD.floor + 30 );

	// Leaves go where the wind sends them, and sink when it drops: they show a gust before it arrives.
	for ( const leaf of scene.leaves ) {
		const here = wind( leaf.x, leaf.y );
		leaf.x += ( here.x * 60 + ( here.x < 0 ? -5 : 5 ) ) * step;
		leaf.y += ( ( 1.15 - here.lift ) * 26 + Math.sin( scene.count * 0.05 + leaf.turn ) * 5 ) * step;
		if ( leaf.x < -6 || leaf.x > WORLD.width + 6 || leaf.y > WORLD.height + 4 || leaf.y < -4 ) {
			leaf.turn += 7;
			const across = ( leaf.turn * 53 ) % WORLD.width;
			const down = ( leaf.turn * 37 ) % ( WORLD.height - 10 );
			if ( leaf.y > WORLD.height ) {
				Object.assign( leaf, { x: across, y: -3 } );
			} else {
				Object.assign( leaf, { x: here.x < 0 ? WORLD.width + 5 : -5, y: down } );
			}
		}
	}
	if ( ! still ) {
		for ( const cloud of scene.clouds ) {
			cloud.x += ( 1.5 + blown.x ) * step;
			cloud.x = cloud.x > WORLD.width + 30 ? -30 : cloud.x < -30 ? WORLD.width + 30 : cloud.x;
		}
	}
	for ( const spark of scene.sparks ) {
		spark.x += spark.vx * step;
		spark.y += spark.vy * step;
		spark.left -= step;
	}
	scene.sparks = scene.sparks.filter( ( spark ) => spark.left > 0 );
}

/**
 * Shows something that has just happened.
 *
 * @param {Object}  scene
 * @param {Object}  event From run.events.
 * @param {boolean} still Whether reduced motion is asked for.
 */
export function sceneEvent( scene, event, still ) {
	if ( event.type === 'ring' || event.type === 'ribbon' ) {
		if ( ! still ) {
			for ( let turn = 0; turn < 6; turn++ ) {
				scene.sparks.push( { x: event.x, y: event.y, vx: 46 * Math.cos( turn * 1.05 ), vy: 46 * Math.sin( turn * 1.05 ), left: 0.28 } );
			}
		}
	} else if ( event.type === 'taken' ) {
		// A ring a cloud has taken goes in a puff, so that it is seen to go.
		for ( const ring of event.rings ) {
			for ( let turn = 0; turn < ( still ? 0 : 10 ); turn++ ) {
				scene.sparks.push( { x: ring.x + 8 * Math.cos( turn * 0.63 ), y: ring.y + 8 * Math.sin( turn * 0.63 ), vx: 20 * Math.cos( turn * 0.63 ), vy: 20 * Math.sin( turn * 0.63 ) - 14, left: 0.5 } );
			}
		}
	} else if ( event.type === 'close' ) {
		scene.whooshes.push( { x: event.x, y: event.y, dir: event.dir, left: 0.3 } );
	} else if ( event.type === 'sweep' ) {
		scene.cheer = 1.4;
		scene.path = { rings: event.rings.slice().sort( ( a, b ) => a.index - b.index ), left: 0.8 };
		scene.shimmer = still ? 0 : 0.6;
	} else if ( event.type === 'hit' ) {
		// Half the tail comes away, from its end.
		const keep = Math.min( scene.tail.length, tailFor( event.tail ) );
		scene.loose = still ? [] : scene.tail.slice( keep ).map( ( ribbon, index ) => ( { ...ribbon, index: keep + index } ) );
		scene.tail.length = keep;
	} else if ( event.type === 'strike' && ! still ) {
		scene.flash = 0.1;
	}
}

// The bows of the tail, biggest near the kite: two loops each side of a knot, outlined in ink. 'c' is the bow's colour.
const BOWS = [
	[ 'kkk', 'kck', 'kkk' ],
	[ 'kkkkk', 'kcpck', 'kkkkk' ],
	[ 'kk...kk', 'kckkkck', 'kccpcck', 'kckkkck', 'kk...kk' ],
];

/** One bow of the tail, centred on x, y, in a role of the palette, of size 0, 1 or 2. */
function bow( ctx, palette, x, y, role, size ) {
	const rows = BOWS[ size ];
	const knot = role === 'paper' ? palette.ink : palette.paper;
	sprite( ctx, rows, { k: palette.ink, c: palette[ role ], p: knot }, x - ( rows[ 0 ].length >> 1 ), y - ( rows.length >> 1 ) );
}

/** One pixel. */
const dot = ( ctx, x, y, colour ) => {
	ctx.fillStyle = colour;
	ctx.fillRect( Math.round( x ), Math.round( y ), 1, 1 );
};

/** A straight run of pixels from one place to another, every one of them or every other one. */
function run( ctx, x0, y0, x1, y1, colour, dashed = 0 ) {
	const steps = Math.max( 1, Math.round( Math.max( Math.abs( x1 - x0 ), Math.abs( y1 - y0 ) ) ) );
	ctx.fillStyle = colour;
	for ( let index = 0; index <= steps; index++ ) {
		if ( ! dashed || Math.floor( index / dashed ) % 2 === 0 ) {
			ctx.fillRect( Math.round( x0 + ( ( x1 - x0 ) * index ) / steps ), Math.round( y0 + ( ( y1 - y0 ) * index ) / steps ), 1, 1 );
		}
	}
}

/** Paints a short word in the little letters, its middle row at y, starting at x. */
function glyphs( ctx, text, letters, x, y ) {
	const rows = Array.from( { length: 7 }, () => [ '.' ] );
	for ( const char of String( text ) ) {
		const art = GLYPHS[ char ] || GLYPHS[ ' ' ];
		for ( let row = 0; row < 7; row++ ) {
			rows[ row ].push( ...( row === 0 || row === 6 ? '.'.repeat( art[ 0 ].length ) : art[ row - 1 ] ), '.' );
		}
	}
	// An ink outline around every paper pixel, so the word holds against any sky.
	const grid = rows.map( ( row ) => row.slice() );
	rows.forEach( ( row, ry ) => row.forEach( ( cell, rx ) => {
		if ( cell === 'p' ) {
			for ( const [ dx, dy ] of [ [ 1, 0 ], [ -1, 0 ], [ 0, 1 ], [ 0, -1 ] ] ) {
				if ( grid[ ry + dy ]?.[ rx + dx ] === '.' ) {
					grid[ ry + dy ][ rx + dx ] = 'k';
				}
			}
		}
	} ) );
	const out = grid.map( ( row ) => row.join( '' ) );
	sprite( ctx, out, letters, x - 1, y - 3 );
}

const rings = new Map();

/** A ring, drawn once for each size and for each twelfth it has drained, and kept. */
function ringArt( palette, radius, drained = 0 ) {
	const key = `${ palette.volt }/${ palette.ink }/${ radius }/${ drained }`;
	if ( ! rings.has( key ) ) {
		const size = radius * 2 + 5;
		const art = new OffscreenCanvas( size, size );
		const ctx = art.getContext( '2d' );
		const middle = radius + 2;
		for ( let y = 0; y < size; y++ ) {
			for ( let x = 0; x < size; x++ ) {
				const dx = x - middle;
				const dy = y - middle;
				const out = Math.hypot( dx, dy );
				// About to go: it drains from the top, clockwise, like a clock running out. What has drained is a
				// thin line of haze in ink, so it is told by its shape as well as by its colour.
				const round = ( Math.atan2( dx, -dy ) + Math.PI * 2 ) % ( Math.PI * 2 );
				const gone = round < ( drained / 12 ) * Math.PI * 2;
				if ( gone ) {
					if ( out >= radius - 2.3 && out < radius + 0.7 ) {
						const body = out >= radius - 1.3 && out < radius - 0.3;
						ctx.fillStyle = body ? palette.haze : palette.ink;
						ctx.fillRect( x, y, 1, 1 );
					}
					continue;
				}
				if ( out >= radius - 3.3 && out < radius + 1.7 ) {
					const body = out >= radius - 2.3 && out < radius + 0.7;
					ctx.fillStyle = ! body ? palette.ink : dx + dy < -radius * 0.9 ? palette.paper : dx + dy > radius * 0.8 ? palette.voltDeep : palette.volt;
					ctx.fillRect( x, y, 1, 1 );
				}
			}
		}
		rings.set( key, art );
	}
	return rings.get( key );
}

/** How the sky has turned by a moment of the day: { warm, dusk, glow }, each 0 to 1, stepped so the bands hold still between steps. */
export function skyAt( time, light = 0 ) {
	const step = ( share ) => Math.round( clamp( share, 0, 1 ) * 16 ) / 16;
	return {
		// Peach and gold rising from the horizon through the evening.
		warm: step( smooth( ( time - 90 ) / 70 ) ),
		// Violet coming down from the top in the last half minute.
		dusk: step( smooth( ( time - 150 ) / 30 ) ),
		// The last light: warmer by a step every second it lasts.
		glow: light ? step( Math.floor( time - light + 1 ) / 10 ) : 0,
	};
}

/** The sky: a bright blue afternoon, turning peach and gold from the horizon, then violet from the top, in dithered bands. */
function sky( ctx, palette, layout, { warm, dusk, glow } ) {
	const top = layout.top;
	const foot = layout.oy + 236;
	const bands = 12;
	ctx.fillStyle = palette.iceDeep;
	ctx.fillRect( 0, top, layout.width, foot - top );
	for ( let index = 1; index <= bands; index++ ) {
		const share = index / bands;
		const y0 = top + Math.round( ( ( foot - top ) * ( index - 1 ) ) / bands );
		const y1 = top + Math.round( ( ( foot - top ) * index ) / bands );
		const rise = Math.min( 1, warm + glow * 0.4 );
		const layers = [
			// The haze of a bright afternoon, thickest at the horizon.
			[ palette.ice, 7 * clamp( ( share - 0.45 ) / 0.55, 0, 1 ) * ( 1 - rise ) ],
			[ palette.hotDeep, 9 * clamp( ( share - ( 1 - rise ) ) / 0.35, 0, 1 ) * Math.min( 1, rise * 1.6 ) ],
			[ palette.voltDeep, 16 * clamp( ( share - ( 1 - rise * 0.6 ) ) / 0.3, 0, 1 ) * rise ],
			[ palette.ultraDeep, 16 * clamp( ( dusk - share * 0.9 ) * 2.2, 0, 1 ) ],
			// The last light reaches the top of the sky too: gold dithered through the violet.
			[ palette.voltDeep, 6 * glow * ( 1 - share * 0.5 ) ],
		];
		for ( const [ colour, level ] of layers ) {
			if ( Math.round( level ) > 0 ) {
				ctx.fillStyle = dither( ctx, colour, Math.round( level ) );
				ctx.fillRect( 0, y0, layout.width, y1 - y0 );
			}
		}
	}
}

/** Where the far hills are, down from the top of the sky, at a place across. */
const farAt = ( across ) => 204 + 7 * Math.sin( across * 0.031 + 1 ) + 4 * Math.sin( across * 0.083 );

// Where the sun is at the start of the afternoon, and where across it touches the hill at sundown: clear of both trees all day.
const SUN = { from: { x: 28, y: 26 }, to: 128, radius: 8 };

/** @return {{x: number, y: number}} Where the sun is: high on the left, crossing the sky, touching the far hill at sundown. */
export function sunAt( time ) {
	const share = clamp( time / DAY.length, 0, 1 );
	const x = SUN.from.x + ( SUN.to - SUN.from.x ) * share;
	const end = farAt( SUN.to ) - SUN.radius;
	return { x, y: SUN.from.y + ( end - SUN.from.y ) * share ** 1.7 };
}

function sun( ctx, palette, layout, time, { warm, glow } ) {
	const { x, y } = sunAt( time );
	const X = layout.x( x );
	const Y = layout.y( y );
	disc( ctx, X, Y, SUN.radius + 3, dither( ctx, warm + glow > 0.6 ? palette.hotDeep : palette.voltDeep, 8 ) );
	disc( ctx, X, Y, SUN.radius, palette.volt );
	disc( ctx, X - 2, Y - 2, 3, dither( ctx, palette.paper, 8 ) );
}

/** A disc with everything under a row cut off: the flat foot of a cloud. */
function lump( ctx, x, y, radius, fill, foot ) {
	ctx.fillStyle = fill;
	for ( let row = -radius; row <= radius && y + row <= foot; row++ ) {
		const half = Math.round( Math.sqrt( radius * radius - row * row ) );
		if ( half > 0 ) {
			ctx.fillRect( Math.round( x ) - half, Math.round( y ) + row, half * 2, 1 );
		}
	}
}

/**
 * A fair-weather cloud that only decorates: no outline, so it sits back. Solid, with a paper top, a mist body and
 * a flat foot; only its underside is dithered, warmed at sunset.
 */
function puff( ctx, palette, x, y, size, warm = 0 ) {
	const lumps = [ [ -size, 2, size * 0.7 ], [ 0, 0, size ], [ size, 2, size * 0.75 ] ];
	const foot = y + 3;
	for ( const [ dx, dy, radius ] of lumps ) {
		lump( ctx, x + dx, y + dy, Math.round( radius ), palette.mist, foot );
	}
	for ( const [ dx, dy, radius ] of lumps ) {
		lump( ctx, x + dx - 1, y + dy - 2, Math.round( radius * 0.6 ), palette.paper, foot - 3 );
	}
	ctx.fillStyle = dither( ctx, warm > 0.4 ? palette.hotDeep : palette.haze, 8 );
	ctx.fillRect( x - size - Math.round( size * 0.5 ), foot - 1, size * 3, 2 );
}

function hills( ctx, palette, layout, lean ) {
	const { ox, oy, width, height } = layout;
	// Far hills, dim and flat, then the one the child stands on.
	const haze = dither( ctx, palette.mossDeep, 6 );
	for ( let x = 0; x < width; x++ ) {
		const across = x - ox;
		const far = oy + Math.round( farAt( across ) );
		ctx.fillStyle = palette.night;
		ctx.fillRect( x, far, 1, height - far );
		ctx.fillStyle = haze;
		ctx.fillRect( x, far, 1, height - far );
	}
	for ( let x = 0; x < width; x++ ) {
		const near = oy + Math.round( hillAt( x - ox ) );
		ctx.fillStyle = palette.mossDeep;
		ctx.fillRect( x, near, 1, height - near );
		ctx.fillStyle = palette.moss;
		ctx.fillRect( x, near, 1, 1 );
	}
	// Lit from the top left: the near hill's shoulder is brighter.
	ctx.fillStyle = dither( ctx, palette.moss, 5 );
	for ( let x = 0; x < width; x++ ) {
		const near = oy + Math.round( hillAt( x - ox ) );
		ctx.fillRect( x, near + 1, 1, x - ox < anchor.x ? 5 : 2 );
	}
	// The foot of the hill is in shade, and there are daisies on it.
	ctx.fillStyle = dither( ctx, palette.ink, 3 );
	ctx.fillRect( 0, oy + 262, width, Math.max( 0, height - oy - 262 ) );
	for ( let index = 0; index < 16; index++ ) {
		const fx = ox - 10 + ( ( index * 67 ) % ( WORLD.width + 20 ) );
		const fy = oy + Math.round( hillAt( fx - ox ) ) + 9 + ( ( index * 29 ) % 40 );
		dot( ctx, fx, fy, index % 3 ? palette.paper : palette.volt );
		dot( ctx, fx, fy + 1, palette.moss );
	}
	// Tufts all down the hill, under the thumb: they lean with the wind too, so the hand can feel it coming.
	const sway = clamp( Math.round( lean * 4 ), -3, 3 );
	for ( let index = 0; index < 34; index++ ) {
		const tx = ox - 12 + ( ( index * 41 ) % ( WORLD.width + 24 ) );
		const ty = oy + Math.round( hillAt( tx - ox ) ) + 14 + ( ( index * 23 ) % Math.max( 20, height - oy - 250 ) );
		if ( ty < height - 3 ) {
			ctx.fillStyle = palette.moss;
			ctx.fillRect( tx, ty, 1, 2 );
			ctx.fillRect( tx + Math.sign( sway ), ty - 1, 1, 1 );
			ctx.fillRect( tx + sway, ty - 2, 1, 1 );
			ctx.fillRect( tx + 3, ty, 1, 1 );
			ctx.fillRect( tx + 3 + Math.sign( sway ), ty - 1, 1, 1 );
		}
	}
	// Grass, which leans the way the wind at the ground is blowing and stands up when it drops.
	const bend = clamp( Math.round( lean * 3 ), -2, 2 );
	for ( let across = -14; across < WORLD.width + 14; across += 7 ) {
		const x = ox + across + ( ( across * 13 ) % 3 );
		const y = oy + Math.round( hillAt( x - ox ) );
		dot( ctx, x, y - 1, palette.moss );
		dot( ctx, x + Math.sign( bend ), y - 2, palette.moss );
		dot( ctx, x + bend, y - 3, palette.moss );
	}
}

function tree( ctx, palette, layout, at ) {
	const x = layout.x( at.x );
	const y = layout.y( at.y );
	const foot = layout.oy + Math.round( hillAt( at.x ) );
	// A trunk that widens to its foot, with a bough to each side under the leaves.
	for ( let row = y; row <= foot + 2; row++ ) {
		const half = 4 + Math.round( ( 3 * ( row - y ) ) / Math.max( 1, foot - y ) );
		// Bark: dusk, in night's shade on the side away from the sun, with a thin warm edge where it is lit.
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x - half - 1, row, half * 2 + 3, 1 );
		ctx.fillStyle = palette.dusk;
		ctx.fillRect( x - half, row, half * 2 + 1, 1 );
		ctx.fillStyle = palette.night;
		ctx.fillRect( x + 1, row, half, 1 );
		ctx.fillStyle = palette.voltDeep;
		ctx.fillRect( x - half, row, 1, 1 );
		if ( ( row * 7 ) % 11 === 0 ) {
			ctx.fillStyle = palette.night;
			ctx.fillRect( x - half + 2, row, 2, 1 );
		}
	}
	for ( const side of [ -1, 1 ] ) {
		run( ctx, x + side * 4, y + at.radius + 14, x + side * 14, y + at.radius - 2, palette.ink );
		run( ctx, x + side * 4, y + at.radius + 13, x + side * 14, y + at.radius - 3, palette.dusk );
		run( ctx, x + side * 4, y + at.radius + 12, x + side * 14, y + at.radius - 4, palette.voltDeep );
		run( ctx, x + side * 4, y + at.radius + 11, x + side * 14, y + at.radius - 5, palette.ink );
	}
	// The part that snags, outlined because it is one of the things to keep out of.
	disc( ctx, x, y, at.radius + 1, palette.ink );
	disc( ctx, x, y, at.radius, palette.mossDeep );
	disc( ctx, x - 4, y - 5, at.radius - 6, dither( ctx, palette.moss, 9 ) );
	disc( ctx, x - 7, y - 9, at.radius - 13, dither( ctx, palette.paper, 3 ) );
	// Bare twigs at its edge, in the colour of danger.
	for ( let turn = 0; turn < 9; turn++ ) {
		const angle = turn * 0.7 + at.x;
		const px = x + Math.round( ( at.radius - 4 ) * Math.cos( angle ) );
		const py = y + Math.round( ( at.radius - 4 ) * Math.sin( angle ) );
		ctx.fillStyle = palette.ember;
		ctx.fillRect( px, py, 2, 1 );
		ctx.fillRect( px, py - 1, 1, 1 );
	}
}

function stormCloud( ctx, palette, layout, storm, time, still ) {
	const x = layout.x( storm.x );
	const y = layout.y( storm.y );
	const half = STORM.width / 2;
	const lumps = [ [ -14, 1, 7 ], [ -4, -2, 8 ], [ 7, -2, 8 ], [ 16, 1, 6 ] ];
	const lit = storm.state === 'strike' || ( storm.state === 'flicker' && ( still || Math.floor( time * 9 ) % 2 === 0 ) );
	for ( const [ dx, dy, radius ] of lumps ) {
		disc( ctx, x + dx, y + dy, radius + 1, palette.ink );
	}
	ctx.fillStyle = palette.ink;
	ctx.fillRect( x - half, y + 1, STORM.width, 8 );
	// Darker than any sky it crosses. When it flickers, only a rim just inside its outline and its mark light up.
	for ( const [ dx, dy, radius ] of lumps ) {
		disc( ctx, x + dx, y + dy, radius, lit ? palette.paper : palette.dusk );
	}
	ctx.fillStyle = lit ? palette.paper : palette.dusk;
	ctx.fillRect( x - half + 1, y + 1, STORM.width - 2, 7 );
	for ( const [ dx, dy, radius ] of lumps ) {
		disc( ctx, x + dx, y + dy, radius - 1, palette.dusk );
	}
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( x - half + 2, y + 1, STORM.width - 4, 6 );
	for ( const [ dx, dy, radius ] of lumps ) {
		disc( ctx, x + dx - 1, y + dy - 2, radius - 4, dither( ctx, palette.haze, 6 ) );
	}
	ctx.fillStyle = dither( ctx, palette.night, 10 );
	ctx.fillRect( x - half + 2, y + 4, STORM.width - 4, 3 );
	// Its own mark, so it is known for what it is before it does anything: lit white as it flickers.
	sprite( ctx, BOLT_ART, lit ? { ...legend( palette ), e: palette.paper } : legend( palette ), x - 3, y - 4 );

	if ( storm.state === 'idle' ) {
		return;
	}
	// Where the bolt will fall, drawn dotted while the cloud flickers and whole when it strikes.
	const bolt = layout.x( storm.bolt );
	const from = y + 9;
	const kinks = [ 0, -3, 2, -2, 3, 0 ];
	const striking = storm.state === 'strike';
	for ( let index = 0; index < kinks.length - 1; index++ ) {
		const y0 = from + ( index * ( STORM.bolt.reach - 4 ) ) / ( kinks.length - 1 );
		const y1 = from + ( ( index + 1 ) * ( STORM.bolt.reach - 4 ) ) / ( kinks.length - 1 );
		if ( striking ) {
			for ( const [ shift, colour ] of [ [ -2, palette.ink ], [ 2, palette.ink ], [ -1, palette.ember ], [ 1, palette.ember ], [ 0, palette.paper ] ] ) {
				run( ctx, bolt + kinks[ index ] + shift, y0, bolt + kinks[ index + 1 ] + shift, y1, colour );
			}
		} else {
			run( ctx, bolt + kinks[ index ] + 1, y0, bolt + kinks[ index + 1 ] + 1, y1, palette.ink, 2 );
			run( ctx, bolt + kinks[ index ], y0, bolt + kinks[ index + 1 ], y1, palette.paper, 2 );
		}
	}
	if ( ! striking ) {
		// Three pips that go out one by one as the strike comes.
		const lit3 = Math.ceil( ( storm.in / STORM.warn ) * 3 );
		for ( let pip = 0; pip < 3; pip++ ) {
			ctx.fillStyle = palette.ink;
			ctx.fillRect( x - 9 + pip * 7, y + 11, 5, 5 );
			ctx.fillStyle = pip < lit3 ? palette.ember : palette.night;
			ctx.fillRect( x - 8 + pip * 7, y + 12, 3, 3 );
		}
	}
}

/** The line from a hand to a kite: it sags when it is slack and straightens as it tightens. */
function line( ctx, layout, from, to, sag, colour, dashed = 0 ) {
	const x0 = layout.x( from.x );
	const y0 = layout.y( from.y );
	const x1 = layout.x( to.x );
	const y1 = layout.y( to.y );
	const steps = Math.max( 8, Math.round( Math.hypot( x1 - x0, y1 - y0 ) ) );
	ctx.fillStyle = colour;
	for ( let index = 0; index <= steps; index++ ) {
		const share = index / steps;
		if ( dashed && Math.floor( index / dashed ) % 2 ) {
			continue;
		}
		// Hung between its ends: lowest a little nearer the hand.
		const droop = sag * 4 * share * ( 1 - share ) * ( 1.3 - share * 0.6 );
		ctx.fillRect( Math.round( x0 + ( x1 - x0 ) * share ), Math.round( y0 + ( y1 - y0 ) * share + droop ), 1, 1 );
	}
}

function child( ctx, palette, layout, pose ) {
	const art = CHILD_ART[ pose ];
	const feet = layout.oy + Math.round( hillAt( anchor.x ) );
	// On the same grid as everything else; the hand that holds the line is over the middle of the hill.
	const x = layout.x( anchor.x ) - art.hand.x;
	const y = feet - art.rows.length + 1;
	sprite( ctx, art.rows, legend( palette ), x, y );
	return { x: x + art.hand.x - layout.ox, y: y + art.hand.y - layout.oy };
}

function sock( ctx, palette, layout, wind ) {
	const x = layout.x( SOCK );
	const foot = layout.oy + Math.round( hillAt( SOCK ) );
	const top = foot - 17;
	ctx.fillStyle = palette.ink;
	ctx.fillRect( x - 1, top - 1, 3, 19 );
	ctx.fillStyle = palette.mist;
	ctx.fillRect( x, top, 1, 17 );
	// Out straight in a strong wind, drooping in a light one, hanging down when it drops.
	const strength = Math.abs( wind.x );
	const way = wind.x < 0 ? -1 : 1;
	const limp = wind.lift < 0.6;
	const length = limp ? 8 : 6 + Math.min( 6, Math.round( strength * 6 ) );
	for ( let index = 0; index < length; index++ ) {
		const px = limp ? x + way : x + way * ( 1 + index );
		const py = limp ? top + 1 + index : top + 1 + Math.round( index * Math.max( 0, 0.9 - strength * 1.4 ) );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( px - 1, py - 1, 3, 5 );
	}
	for ( let index = 0; index < length; index++ ) {
		const px = limp ? x + way : x + way * ( 1 + index );
		const py = limp ? top + 1 + index : top + 1 + Math.round( index * Math.max( 0, 0.9 - strength * 1.4 ) );
		ctx.fillStyle = Math.floor( index / 2 ) % 2 ? palette.paper : palette.volt;
		ctx.fillRect( px, py, 1, 3 );
	}
}

/** Two arrowheads, one behind the other, pointing the way the wind will blow. */
function chevrons( ctx, x, y, way, colour, ink ) {
	for ( const [ shift, tone ] of [ [ 1, ink ], [ 0, colour ] ] ) {
		ctx.fillStyle = tone;
		for ( const back of [ 0, 5 ] ) {
			for ( let index = 0; index < 4; index++ ) {
				const px = x - way * back + way * ( 3 - index );
				ctx.fillRect( px, y - index + shift, 2, 1 );
				ctx.fillRect( px, y + index + shift, 2, 1 );
			}
		}
	}
}

/**
 * Paints the playing screen.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}   options
 * @param {Object}   options.view    From look().
 * @param {Function} options.wind    ( x, y ) to the wind there.
 * @param {Object}   options.layout
 * @param {Object}   options.palette
 * @param {Object}   options.scene
 * @param {number}   options.time    Seconds, for what moves by the clock.
 * @param {boolean}  options.still   Whether reduced motion is asked for.
 * @param {number}   options.pull    How hard the line is being reeled in, as a share of what a lull needs.
 * @param {boolean}  options.thumb   Whether to show a thumb sliding on the hill: a first day, before the first drag.
 */
export function drawScene( ctx, { view, wind, layout, palette, scene, time, still, pull = 0, thumb = false } ) {
	const { kite } = view;
	const letters = legend( palette );
	const X = layout.x;
	const Y = layout.y;

	// The HUD's band, then the sky under it.
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, layout.width, layout.top );
	const turned = skyAt( view.time, view.light );
	sky( ctx, palette, layout, turned );
	sun( ctx, palette, layout, view.time, turned );
	if ( view.time > DAY.length - 8 ) {
		// The first stars, as the sun touches the hill.
		for ( const [ sx, sy, at ] of [ [ 34, 12, 172 ], [ 132, 22, 175 ], [ 88, 6, 177 ] ] ) {
			if ( view.time > at && ( still || Math.floor( time * 2 + sx ) % 5 ) ) {
				dot( ctx, X( sx ), Y( sy ), palette.paper );
			}
		}
	}

	for ( const cloud of scene.clouds ) {
		puff( ctx, palette, X( cloud.x ), Y( cloud.y ), cloud.size, turned.warm );
	}
	if ( scene.flash > 0 ) {
		ctx.fillStyle = dither( ctx, palette.paper, 3 );
		ctx.fillRect( 0, layout.top, layout.width, layout.foot - layout.top );
	}

	// The gusts: arrowheads at the edge one is coming from, then streaks across the part of the sky it is blowing in.
	for ( const gust of view.gusts ) {
		if ( ! gust.blowing ) {
			if ( still || Math.floor( time * 6 ) % 3 ) {
				for ( const height of [ 30, 76, 122 ] ) {
					chevrons( ctx, X( gust.dir > 0 ? 6 : WORLD.width - 7 ), Y( height ), gust.dir, palette.paper, palette.ink );
				}
			}
			continue;
		}
		const count = Math.round( 10 + gust.strength * 10 );
		for ( let index = 0; index < count; index++ ) {
			const back = ( index * 37 + gust.id * 11 ) % Math.max( 1, Math.round( gust.length ) );
			const across = gust.front - gust.dir * back;
			const down = ( index * 53 + gust.id * 29 ) % ( WORLD.height - 6 );
			const long = 5 + ( ( index * 7 ) % 7 );
			if ( across > 2 && across < WORLD.width - 2 ) {
				ctx.fillStyle = index % 3 ? palette.mist : palette.paper;
				ctx.fillRect( X( across - ( gust.dir > 0 ? long : 0 ) ), Y( 3 + down ), long, 1 );
			}
		}
		if ( gust.front > 4 && gust.front < WORLD.width - 4 ) {
			for ( const height of [ 30, 76, 122 ] ) {
				chevrons( ctx, X( gust.front ), Y( height ), gust.dir, palette.paper, palette.ink );
			}
		}
	}

	// Where the sky is worth four times over: a faint dotted line all the way across, and its name at the edge.
	const rich = Y( SCORE.bands[ 0 ] );
	ctx.fillStyle = palette.paper;
	for ( let across = 2; across < WORLD.width - 2; across += 4 ) {
		if ( across > 26 ) {
			ctx.fillRect( X( across ), rich, 1, 1 );
		}
	}
	glyphs( ctx, `x${ SCORE.worth[ 0 ] } air`, legend( palette ), X( 2 ), rich - 3 );

	// Leaves.
	for ( const leaf of scene.leaves ) {
		if ( leaf.x > 1 && leaf.x < WORLD.width - 2 && leaf.y > 1 && leaf.y < WORLD.height ) {
			ctx.fillStyle = leaf.turn % 2 ? palette.moss : palette.volt;
			ctx.fillRect( X( leaf.x ), Y( leaf.y ), 2, 1 );
			ctx.fillRect( X( leaf.x ) + ( scene.count >> 3 ) % 2, Y( leaf.y ) + 1, 1, 1 );
		}
	}

	hills( ctx, palette, layout, wind( anchor.x, WORLD.height ).x * ( wind( anchor.x, WORLD.height ).lift < 0.6 ? 0 : 1 ) );
	for ( const each of TREES ) {
		tree( ctx, palette, layout, each );
	}
	sock( ctx, palette, layout, wind( SOCK, WORLD.height ) );

	// The other child's kite and its line: broken, where the player's own is whole.
	for ( const rival of view.rivals ) {
		if ( rival.in > 0 ) {
			if ( still || Math.floor( time * 6 ) % 3 ) {
				sprite( ctx, WARN_ART.map( ( row ) => ( rival.side > 0 ? row.split( '' ).reverse().join( '' ) : row ) ), letters, X( rival.side > 0 ? WORLD.width - 10 : 1 ), Y( rival.y ) - 4 );
			}
			continue;
		}
		line( ctx, layout, rival.anchor, rival, 2, palette.ink, 0 );
		line( ctx, layout, { x: rival.anchor.x + 1, y: rival.anchor.y }, { x: rival.x + 1, y: rival.y }, 2, palette.ink, 0 );
		line( ctx, layout, { x: rival.anchor.x, y: rival.anchor.y - 1 }, { x: rival.x, y: rival.y - 1 }, 2, palette.paper, 3 );
		line( ctx, layout, { x: rival.anchor.x, y: rival.anchor.y - 1 }, { x: rival.x - 3, y: rival.y - 4 }, 2, palette.ember, 6 );
		for ( let index = 1; index <= 4; index++ ) {
			dot( ctx, X( rival.x ) + ( index % 2 ), Y( rival.y ) + 4 + index * 2, palette.emberDeep );
		}
		sprite( ctx, RIVAL_ART, letters, X( rival.x ) - RIVAL_MIDDLE.x, Y( rival.y ) - RIVAL_MIDDLE.y );
	}

	// Storm clouds under the rings, so that no ring is ever hidden behind one.
	for ( const storm of view.storms ) {
		stormCloud( ctx, palette, layout, storm, time, still );
	}

	// The rings: the line a chain is laid on, then each ring, with as many pips as it is worth times over.
	if ( view.set ) {
		const left = view.set.rings;
		for ( let index = 1; index < left.length; index++ ) {
			if ( left[ index ].index === left[ index - 1 ].index + 1 ) {
				run( ctx, X( left[ index - 1 ].x ), Y( left[ index - 1 ].y ), X( left[ index ].x ), Y( left[ index ].y ), palette.mist, 2 );
			}
		}
		// How many twelfths of each ring have drained, in the last seconds of the set.
		const drained = Math.min( 12, Math.max( 0, Math.ceil( ( 1 - view.set.left / RING.last ) * 12 ) ) );
		for ( const ring of left ) {
			if ( view.light ) {
				// The last light: a halo of gold about each ring, which twinkles.
				const turns = Math.round( ring.radius * 2.4 );
				for ( let turn = 0; turn < turns; turn++ ) {
					const angle = ( turn / turns ) * Math.PI * 2;
					const out = ring.radius + 3 + ( ( turn + ( still ? 0 : Math.floor( time * 6 ) ) ) % 2 );
					dot( ctx, X( ring.x ) + Math.round( out * Math.cos( angle ) ), Y( ring.y ) + Math.round( out * Math.sin( angle ) ), turn % 3 ? palette.volt : palette.paper );
				}
			}
		}
		for ( const ring of left ) {
			const art = ringArt( palette, ring.radius, drained );
			ctx.drawImage( art, X( ring.x ) - ring.radius - 2, Y( ring.y ) - ring.radius - 2 );
			// What it is worth times over, by its height, in the same words as the line across the sky: beside its upper right.
			// In the last light, what it is worth now: doubled.
			const worth = band( ring.y ) * ( view.light ? DAY.light.worth : 1 );
			if ( worth > 1 ) {
				const side = ring.x + ring.radius + 10 > WORLD.width ? -1 : 1;
				const label = `x${ worth }`;
				glyphs( ctx, label, letters, side > 0 ? X( ring.x + ring.radius ) + 1 : X( ring.x - ring.radius ) - 9, Y( ring.y - ring.radius + 2 ) );
			}
		}
	}
	if ( view.ribbon ) {
		const bob = still ? 0 : Math.round( Math.sin( time * 4 ) );
		sprite( ctx, RIBBON_ART, letters, X( view.ribbon.x ) - RIBBON_MIDDLE.x, Y( view.ribbon.y ) - RIBBON_MIDDLE.y + bob );
	}

	// Birds: a wedge at the edge first, then the bird.
	for ( const bird of view.birds ) {
		if ( bird.in > 0 ) {
			// Out of step with a gust's arrowheads, which blink at the same edges.
			if ( still || Math.floor( time * 6 + 1.5 ) % 3 ) {
				sprite( ctx, WARN_ART.map( ( row ) => ( bird.dir < 0 ? row.split( '' ).reverse().join( '' ) : row ) ), letters, X( bird.dir > 0 ? 1 : WORLD.width - 10 ), Y( bird.y ) - 4 );
			}
			continue;
		}
		const art = BIRD_ART[ still ? 0 : Math.floor( time * 7 ) % 2 ];
		sprite( ctx, bird.dir > 0 ? art : art.map( ( row ) => row.split( '' ).reverse().join( '' ) ), letters, X( bird.x ) - BIRD_MIDDLE.x, Y( bird.y ) - BIRD_MIDDLE.y );
		// A bird just passed close trails a white streak for a moment.
		for ( const whoosh of scene.whooshes ) {
			if ( Math.abs( whoosh.y - bird.y ) < 1 && Math.abs( whoosh.x - bird.x ) < 40 ) {
				for ( const row of [ -2, 0, 2 ] ) {
					run( ctx, X( bird.x ) - bird.dir * 9, Y( bird.y ) + row, X( bird.x ) - bird.dir * ( 9 + 10 + Math.abs( row ) * 3 ), Y( bird.y ) + row, palette.paper, row ? 2 : 0 );
				}
			}
		}
		// One that will be where the kite is in a moment is marked, so a hit is never a surprise.
		if ( bird.mark ) {
			glyphs( ctx, '!', letters, X( bird.x ) - 1, Y( bird.y ) - BIRD_MIDDLE.y - 5 );
		}
	}

	// The child, leaning back when the line pulls and cheering a chain, and the line.
	const pose = scene.cheer > 0 && ! view.over ? 'cheer' : kite.tension > 1.7 || pull >= 1 ? 'lean' : 'stand';
	const hand = child( ctx, palette, layout, pose );
	const slack = Math.max( 0, view.line - Math.hypot( kite.x - anchor.x, kite.y - anchor.y ) );
	const sag = clamp( 2 + slack * 0.6 + ( 1 - Math.min( 1, kite.tension ) ) * 7, 1, 26 );
	line( ctx, layout, hand, { x: kite.x, y: kite.y + 3 }, sag, palette.paper );

	// The tail, a ribbon for each of the streak, in a new colour and shape for each step of the multiplier.
	const tips = tipsFor( view.tail );
	const ribbons = [ ...scene.loose.map( ( ribbon ) => [ ribbon, ribbon.index ] ), ...scene.tail.map( ( ribbon, index ) => [ ribbon, index ] ) ];
	for ( const [ ribbon, index ] of ribbons ) {
		const step = Math.floor( Math.max( 0, index - 2 ) / 6 ) % TAIL_ROLES.length;
		const x = X( ribbon.x );
		const y = Y( ribbon.y );
		// The string between the bows. Past the twentieth every ribbon is a bow: a long tail looks it.
		if ( index < 2 || ( index % 2 && index <= 20 ) ) {
			dot( ctx, x, y, palette.paper );
			continue;
		}
		// A sweep sets the whole tail shimmering, a wave of paper running down it.
		const shining = scene.shimmer > 0 && ( index + Math.floor( time * 20 ) ) % 4 === 0;
		// A full tail earns gold tips at its end, one for every twenty rings more.
		const tipped = index >= scene.tail.length - tips * 2 && index < scene.tail.length && ! scene.loose.includes( ribbon );
		const role = shining ? 'paper' : tipped ? 'volt' : TAIL_ROLES[ step ];
		bow( ctx, palette, x, y, role, tipped ? 2 : index < 12 ? 2 : index < 26 ? 1 : 0 );
	}

	// The aim: a small cross where the kite is being asked to go. Past the side of the sky it waits at the edge, as an arrowhead.
	if ( ! view.aim.hidden && kite.down <= 0 ) {
		const ax = X( clamp( view.aim.x, 3, WORLD.width - 4 ) );
		const ay = Y( view.aim.y );
		const past = view.aim.x < 3 ? -1 : view.aim.x > WORLD.width - 4 ? 1 : 0;
		ctx.fillStyle = palette.ink;
		ctx.fillRect( ax - 4, ay - 1, 9, 3 );
		ctx.fillRect( ax - 1, ay - 4, 3, 9 );
		ctx.fillStyle = palette.paper;
		ctx.fillRect( ax - 3, ay, 7, 1 );
		ctx.fillRect( ax, ay - 3, 1, 7 );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( ax, ay, 1, 1 );
		if ( past ) {
			// Past the side of the sky: arrowheads at the edge, one for each quarter of how far it is leaning.
			const over = Math.abs( view.aim.x - ( past > 0 ? WORLD.width - 4 : 3 ) );
			for ( let head = 0; head < Math.min( 4, 1 + Math.floor( over / 25 ) ); head++ ) {
				for ( let row = -3; row <= 3; row++ ) {
					ctx.fillStyle = palette.ink;
					ctx.fillRect( ax - past * ( 6 + head * 4 + Math.abs( row ) ) - 1, ay + row, 3, 1 );
				}
				for ( let row = -2; row <= 2; row++ ) {
					ctx.fillStyle = palette.volt;
					ctx.fillRect( ax - past * ( 6 + head * 4 + Math.abs( row ) ), ay + row, 1, 1 );
				}
			}
		}
		// A dashed line from the cross to the kite: how far the wind is holding it off.
		const gapX = X( kite.x ) - ax;
		const gapY = Y( kite.y ) - ay;
		if ( Math.hypot( gapX, gapY ) > 12 ) {
			run( ctx, ax + Math.sign( gapX ) * 5 + 1, ay + 1, X( kite.x ) + 1, Y( kite.y ) + 1, palette[ LINK[ 0 ] ], 3 );
			run( ctx, ax + Math.sign( gapX ) * 5, ay, X( kite.x ), Y( kite.y ), palette[ LINK[ 1 ] ], 3 );
		}
	}

	// The kite, leaning the way it is going. Tumbling, it turns over and over.
	const tumbling = kite.tumble > 0;
	const lean = tumbling ? ( still ? 0 : Math.floor( time * 14 ) % 5 ) : 2 + clamp( Math.round( kite.vx / 38 ), -2, 2 );
	if ( kite.safe <= 0 || still || tumbling || Math.floor( time * 10 ) % 2 ) {
		sprite( ctx, ( tumbling ? KITE_TUMBLE : KITE_ART )[ lean ], letters, X( kite.x ) - KITE_MIDDLE.x, Y( kite.y ) - KITE_MIDDLE.y );
	}
	if ( kite.safe > 0 ) {
		// A dotted ring about it for as long as nothing can touch it.
		for ( let turn = 0; turn < 14; turn++ ) {
			dot( ctx, X( kite.x ) + Math.round( 11 * Math.cos( turn * 0.449 ) ), Y( kite.y ) + 1 + Math.round( 11 * Math.sin( turn * 0.449 ) ), turn % 2 ? palette.paper : palette.ink );
		}
	}

	// The wind dropping: two arrows down under the kite. Hollow until the line is being reeled in fast enough, then solid.
	if ( view.lull && kite.down <= 0 ) {
		const x = X( kite.x );
		const y = Math.min( Y( kite.y ) + 12, layout.foot - 12 );
		const working = pull >= 1;
		for ( const down of [ 0, 6 ] ) {
			for ( let index = 0; index < 5; index++ ) {
				ctx.fillStyle = palette.ink;
				ctx.fillRect( x - 5 + index - 1, y + down + index - 1, 3, 4 );
				ctx.fillRect( x + 5 - index - 1, y + down + index - 1, 3, 4 );
			}
		}
		for ( const down of [ 0, 6 ] ) {
			for ( let index = 0; index < 5; index++ ) {
				ctx.fillStyle = working ? palette.volt : palette.paper;
				ctx.fillRect( x - 5 + index, y + down + index, 1, working ? 2 : 1 );
				ctx.fillRect( x + 5 - index, y + down + index, 1, working ? 2 : 1 );
			}
		}
	}

	for ( const spark of scene.sparks ) {
		dot( ctx, X( spark.x ), Y( spark.y ), palette.paper );
	}

	// A first day, before the first drag: a thumb on the hill under the child, sliding from side to side, with an
	// arrowhead each way. Under reduced motion it holds still.
	if ( thumb ) {
		const slide = still ? 0 : Math.round( 12 * Math.sin( time * 2.4 ) );
		const tx = X( anchor.x ) + slide;
		const ty = layout.oy + Math.round( hillAt( anchor.x ) ) + 24;
		sprite( ctx, THUMB_ART, letters, tx - 3, ty );
		for ( const way of [ -1, 1 ] ) {
			for ( let row = -2; row <= 2; row++ ) {
				dot( ctx, tx + way * ( 7 + 2 - Math.abs( row ) ), ty + 4 + row, palette.paper );
			}
		}
	}

	// A chain swept whole: the way it was flown sparkles, ring to ring, and fades.
	if ( scene.path ) {
		const { rings: way, left } = scene.path;
		const beat = still ? 0 : Math.floor( time * 12 );
		for ( let index = 1; index < way.length; index++ ) {
			const [ from, to ] = [ way[ index - 1 ], way[ index ] ];
			const steps = Math.max( 1, Math.round( Math.hypot( to.x - from.x, to.y - from.y ) / 3 ) );
			for ( let step = 0; step <= steps; step++ ) {
				if ( ( step + beat + index ) % 3 && left < 0.8 * ( 1 - ( index - 1 ) / way.length * 0.5 ) + 0.4 ) {
					const share = step / steps;
					dot( ctx, X( from.x + ( to.x - from.x ) * share ), Y( from.y + ( to.y - from.y ) * share ), ( step + beat ) % 2 ? palette.volt : palette.paper );
				}
			}
		}
		for ( const ring of way ) {
			for ( let turn = 0; turn < 8; turn++ ) {
				const angle = turn * ( Math.PI / 4 ) + beat * 0.3;
				const out = 4 + ( 1 - left / 0.8 ) * 8;
				dot( ctx, X( ring.x + out * Math.cos( angle ) ), Y( ring.y + out * Math.sin( angle ) ), palette.volt );
			}
		}
	}
}

/**
 * Paints the title: the hill at the end of the day, and a kite turning lazy
 * eights in the room the title keeps for a picture.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  options
 * @param {Object}  options.zone    The room for the picture, in art pixels.
 * @param {number}  options.width   The stage.
 * @param {number}  options.height
 * @param {Object}  options.palette
 * @param {number}  options.time
 * @param {boolean} options.still
 * @return {{x: number, y: number, width: number, height: number}} What was drawn in the room.
 */
export function drawTitle( ctx, { zone, width, height, palette, time, still } ) {
	const letters = legend( palette );
	// A layout whose hill has its top at the foot of the room.
	const feet = zone.y + zone.height - 2;
	const layout = { width, height, top: 0, ox: Math.floor( ( width - WORLD.width ) / 2 ), oy: feet - Math.round( hillAt( anchor.x ) ), x: ( across ) => layout.ox + Math.round( across ), y: ( down ) => layout.oy + Math.round( down ) };
	// Late afternoon: blue overhead, gold at the horizon, the sun low over the far hill.
	const turned = skyAt( 125 );
	sky( ctx, palette, layout, turned );
	ctx.fillStyle = palette.iceDeep;
	ctx.fillRect( 0, 0, width, Math.max( 0, layout.oy ) );
	sun( ctx, palette, layout, 168, turned );
	hills( ctx, palette, layout, 0.4 );
	if ( zone.height < 40 ) {
		return { x: zone.x, y: zone.y, width: 0, height: 0 };
	}
	const turn = still ? 0.9 : time * 0.8;
	const reach = Math.min( 60, zone.width / 2 - 14 );
	const rise = Math.max( 8, Math.min( 26, ( zone.height - 46 ) / 2 ) );
	const kite = { x: anchor.x + reach * Math.sin( turn ), y: 0 };
	const top = zone.y + 9;
	const middle = top + rise;
	const y = middle + rise * Math.sin( turn * 2 );
	kite.y = y - layout.oy;
	const art = CHILD_ART.stand;
	const cx = layout.x( anchor.x ) - art.hand.x;
	const cy = feet - art.rows.length + 1;
	sprite( ctx, art.rows, letters, cx, cy );
	line( ctx, layout, { x: cx + art.hand.x - layout.ox, y: cy + art.hand.y - layout.oy }, { x: kite.x, y: kite.y + 2 }, 4, palette.paper );
	for ( let index = 0; index < 9; index++ ) {
		const back = turn - index * 0.07;
		const tx = layout.x( anchor.x + reach * Math.sin( back ) ) - Math.round( index * 0.6 * Math.cos( turn ) );
		const ty = Math.round( middle + rise * Math.sin( back * 2 ) ) + KITE_FOOT + index * 2;
		if ( index % 2 ) {
			dot( ctx, tx, ty, palette.paper );
		} else {
			bow( ctx, palette, tx, ty, TAIL_ROLES[ ( index >> 1 ) % 3 ], index < 4 ? 2 : 1 );
		}
	}
	sprite( ctx, KITE_ART[ 2 + clamp( Math.round( Math.cos( turn ) * 2 ), -2, 2 ) ], letters, layout.x( kite.x ) - KITE_MIDDLE.x, Math.round( y ) - KITE_MIDDLE.y );
	// A ring for it to be about to fly through.
	if ( rise >= 16 ) {
		const ring = ringArt( palette, 12 );
		ctx.drawImage( ring, layout.x( anchor.x + reach * 0.7 ) - 14, Math.round( middle - rise - 2 ) - 14 );
	}
	return { x: layout.x( anchor.x - reach ) - 8, y: top - 6, width: reach * 2 + 16, height: feet - top + 6 };
}
