/**
 * Snowball: drawing. A moonlit slope on a dark ground: the packed snow is
 * dusk, fresh powder is the brightest thing on it, ice is streaked and
 * bare ground is dark and stony, so each reads by its brightness and its
 * pattern alone. The ball is paper white with an ink outline, and
 * everything it rolls up stays stuck in it.
 *
 * The scene keeps what is only for show: the trail, the snow thrown up,
 * the shake of a knock. None of it changes the run.
 */

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { COURSE, BALL, THINGS, AVALANCHE, clamp } from './rules.js';
import { near, pickupX } from './plan.js';
import { legendOf, PICTURES, FALLEN, STUCK, CHILD, DIGITS, TICK, CROSS, AT_MOST, AT_LEAST } from './sprites.js';

const W = COURSE.width;
// How long a knock shakes the screen, and how far at most, in art pixels.
export const SHAKE = { time: 0.28, most: 4 };
// How far apart the marks of the trail are, in units, and how far behind they are kept.
const TRAIL = { every: 2, keep: 420 };

/** @return {Object} What is only for show. */
export function createScene() {
	return { trail: [], bits: [], shake: 0, amp: 0, seed: 1 };
}

/** A cheap repeatable number from 0 to 1 for a place, for scattering scenery. */
const hash = ( a, b ) => {
	let h = Math.imul( a | 0, 374761393 ) + Math.imul( b | 0, 668265263 );
	h = Math.imul( h ^ ( h >>> 13 ), 1274126177 );
	return ( ( h ^ ( h >>> 16 ) ) >>> 0 ) / 4294967296;
};

/** Throws up a puff of snow, in units of the slope. */
function puff( scene, x, s, count, speed, kind = 'snow' ) {
	scene.seed = ( scene.seed * 16807 ) % 2147483647;
	for ( let index = 0; index < count; index++ ) {
		const a = hash( scene.seed, index ) * Math.PI * 2;
		const v = speed * ( 0.4 + hash( index, scene.seed ) * 0.8 );
		scene.bits.push( { x, s, vx: Math.cos( a ) * v, vs: Math.sin( a ) * v, life: 0.35 + hash( scene.seed + 1, index ) * 0.4, kind } );
	}
}

/**
 * Moves what is only for show on by a step.
 *
 * @param {Object}  scene
 * @param {Object}  view  From look().
 * @param {number}  step  Seconds.
 * @param {boolean} still Whether reduced motion is asked for.
 */
export function stepScene( scene, view, step, still ) {
	const { ball } = view;
	const last = scene.trail[ scene.trail.length - 1 ];
	if ( ball.air <= 0 && ( ! last || Math.abs( ball.s - last.s ) >= TRAIL.every || Math.abs( ball.x - last.x ) > 3 ) ) {
		scene.trail.push( { x: ball.x, s: ball.s, w: ball.size, low: ball.fall > 0 } );
	}
	while ( scene.trail.length && scene.trail[ 0 ].s < ball.s - TRAIL.keep ) {
		scene.trail.shift();
	}
	// Snow sprays from the side it is turning away from, and off fresh powder.
	if ( ! still && ball.air <= 0 && ball.fall <= 0 && ! view.over ) {
		if ( Math.abs( ball.vx ) > 45 && hash( Math.round( view.time * 60 ), 7 ) < 0.6 ) {
			const side = -Math.sign( ball.vx );
			scene.bits.push( { x: ball.x + side * ball.size * 0.45, s: ball.s - ball.size * 0.2, vx: side * ( 20 + Math.abs( ball.vx ) * 0.2 ), vs: -10, life: 0.4, kind: 'snow' } );
		}
		if ( ball.ground === 'powder' && hash( Math.round( view.time * 60 ), 11 ) < 0.25 ) {
			scene.bits.push( { x: ball.x + ( hash( view.time * 999, 3 ) - 0.5 ) * ball.size, s: ball.s - ball.size * 0.5, vx: 0, vs: -15, life: 0.3, kind: 'snow' } );
		}
	}
	for ( const bit of scene.bits ) {
		bit.x += bit.vx * step;
		bit.s += bit.vs * step;
		bit.vx *= 0.92;
		bit.vs *= 0.92;
		bit.life -= step;
	}
	scene.bits = scene.bits.filter( ( bit ) => bit.life > 0 ).slice( -160 );
	scene.shake = Math.max( 0, scene.shake - step );
}

/** Something has happened that is worth showing. */
export function sceneEvent( scene, event, still ) {
	switch ( event.type ) {
		case 'hit':
			// The bigger the ball, the harder the knock is felt.
			if ( ! still ) {
				scene.shake = SHAKE.time;
				scene.amp = clamp( Math.round( event.was / 12 ), 1, SHAKE.most );
			}
			puff( scene, event.x, event.s + event.was * 0.4, 8 + Math.round( event.was / 3 ), 60 );
			break;
		case 'pickup':
			puff( scene, event.x, event.s, 10, 50, 'bright' );
			break;
		case 'smash':
			puff( scene, event.x, event.s, 12, 70, 'wood' );
			if ( ! still ) {
				scene.shake = SHAKE.time * 0.7;
				scene.amp = 2;
			}
			break;
		case 'landing':
			puff( scene, event.x, event.s, 18, 70 );
			if ( ! still ) {
				scene.shake = SHAKE.time * 0.6;
				scene.amp = 1;
			}
			break;
		case 'fell':
			puff( scene, event.x, event.s, 12, 40 );
			break;
		case 'bump':
		case 'blocked':
			puff( scene, event.x, event.s, 5, 30 );
			break;
	}
}

// How many art pixels each pixel of a sign's digits and marks takes: big enough to read at a glance on the smallest phone.
// Set by the check, to see that it notices small signs.
export const GLYPH = { scale: 2 };

/** Draws rows of 1s and 0s at a scale, its top left at x, y. */
function bits( ctx, rows, x, y, color, scale = 1 ) {
	ctx.fillStyle = color;
	rows.forEach( ( row, rowIndex ) => {
		for ( let column = 0; column < row.length; column++ ) {
			if ( row[ column ] === '1' ) {
				ctx.fillRect( x + column * scale, y + rowIndex * scale, scale, scale );
			}
		}
	} );
}

/** Draws a number in the sign digits, its top left at x, y, and returns how wide it was. */
function number( ctx, value, x, y, color, scale = 1 ) {
	const text = String( value );
	[ ...text ].forEach( ( digit, index ) => bits( ctx, DIGITS[ digit ], x + index * 4 * scale, y, color, scale ) );
	return text.length * 4 * scale - scale;
}

/**
 * A sign on a post: at most or at least a size, and whether the ball as it is now gets through. The two kinds differ
 * in shape as well as colour, so they read in sepia: at most is a paper board that points down, with an arrow down;
 * at least is a volt board with a roof, and an arrow up. The tick or the cross is bigger than the number.
 *
 * @return {Object} Where it was drawn: its box, a point on its face, and how tall its digits are.
 */
export function sign( ctx, palette, cx, bottom, size, most, ok, post = 4 ) {
	const s = GLYPH.scale;
	const digits = String( size ).length;
	const width = 2 + 5 * s + s + digits * 4 * s - s + 2 * s + 7 * s + 2;
	const height = 7 * s + 4;
	const point = 4;
	const x = Math.round( cx - width / 2 );
	const y = Math.round( bottom - post - height - ( most ? point : 0 ) );
	const mid = Math.round( cx );
	const tip = ( fill, grow ) => {
		ctx.fillStyle = fill;
		for ( let k = 0; k < point + grow; k++ ) {
			const half = point + 1 + grow - k;
			// Down from the foot of the board for at most; up from its top for at least.
			ctx.fillRect( mid - half, most ? y + height + k : y - 1 - k, half * 2, 1 );
		}
	};
	ctx.fillStyle = palette.ink;
	ctx.fillRect( mid - 1, y + height + ( most ? point : 0 ), 2, post );
	ctx.fillRect( x - 1, y - 1, width + 2, height + 2 );
	tip( palette.ink, 1 );
	const face = most ? palette.paper : palette.volt;
	ctx.fillStyle = face;
	ctx.fillRect( x, y, width, height );
	tip( face, 0 );
	const top = y + 2 + s;
	bits( ctx, most ? AT_MOST : AT_LEAST, x + 2, top + s, palette.ink, s );
	number( ctx, size, x + 2 + 6 * s, top, palette.ink, s );
	bits( ctx, ok ? TICK : CROSS, x + 2 + 6 * s + digits * 4 * s + s, y + 2, palette.ink, s );
	const lift = most ? 0 : point + 1;
	return { x: x - 1, y: y - 1 - lift, width: width + 2, height: height + 2 + post + point + 1, face: { x: x + 1, y: y + 1 }, glyph: 5 * s };
}

/** A pine seen from above: a dark crown with lighter needles towards the moon and snow on it. */
function pine( ctx, palette, x, y, radius, outline, still ) {
	ctx.fillStyle = dither( ctx, palette.ink, 8 );
	disc( ctx, x + 2, y + 2, radius, ctx.fillStyle );
	if ( outline ) {
		disc( ctx, x, y, radius + 1, palette.ink );
	}
	disc( ctx, x, y, radius, palette.mossDeep );
	disc( ctx, x - 1, y - 1, Math.max( 1, radius - 3 ), dither( ctx, palette.moss, 6 ) );
	disc( ctx, x - 2, y - 2, Math.max( 1, Math.round( radius / 3 ) ), dither( ctx, palette.moss, 12 ) );
	// The points of the crown, and snow lying on it.
	ctx.fillStyle = palette.mossDeep;
	for ( let k = 0; k < 8; k++ ) {
		const a = ( k / 8 ) * Math.PI * 2;
		ctx.fillRect( Math.round( x + Math.cos( a ) * ( radius + 1 ) ), Math.round( y + Math.sin( a ) * ( radius + 1 ) ), 1, 1 );
	}
	ctx.fillStyle = palette.paper;
	ctx.fillRect( x - 3, y - 2, 2, 1 );
	ctx.fillRect( x + 1, y - 4, 1, 1 );
	ctx.fillRect( x - 1, y + 2, 2, 1 );
}

/** A rock: an outline, three tones, and a cap of snow. */
function boulder( ctx, palette, x, y, r ) {
	disc( ctx, x + 2, y + 2, r, dither( ctx, palette.ink, 8 ) );
	disc( ctx, x, y, r + 1, palette.ink );
	disc( ctx, x, y, r, palette.dusk );
	disc( ctx, x - 1, y - 1, r - 1, palette.haze );
	disc( ctx, x + 1, y + 1, Math.max( 1, r - 3 ), dither( ctx, palette.dusk, 8 ) );
	disc( ctx, x - Math.round( r / 3 ), y - Math.round( r / 3 ), Math.max( 1, Math.round( r / 3 ) ), palette.paper );
}

/**
 * The ball, and everything it has rolled up.
 *
 * @param {Object} options
 */
export function drawBall( ctx, palette, legend, { x, y, radius, roll, stuck = [], time = 0, still = false, cracked = false, dim = false } ) {
	const R = Math.max( 2, Math.round( radius ) );
	// Each thing stuck in it is somewhere round the way it rolls: on top, it shows; underneath, it sticks out at the rim or is hidden.
	const placed = stuck.slice( -16 ).map( ( item ) => {
		const a = Math.PI + ( roll - item.turn );
		const up = Math.sin( a );
		const dy = Math.cos( a ) * R;
		const reach = Math.sqrt( Math.max( 0, R * R - dy * dy ) );
		// Near the rim it pokes out past the outline; on top it sits a little in.
		const out = up < 0.35 ? 1.05 : 0.8;
		return { item, up, x: x + item.across * reach * out, y: y + dy * out };
	} );
	const draw = ( each ) => {
		// A big ball wears them at full size, waving; a small one, as little stubs sticking out.
		const frames = R >= 13 ? PICTURES[ each.item.kind ] : STUCK[ each.item.kind ];
		const frame = frames[ still ? 0 : Math.floor( time * 5 + each.item.wave ) % 2 ];
		sprite( ctx, frame, legend, Math.round( each.x - frame[ 0 ].length / 2 ), Math.round( each.y - frame.length / 2 ), 1 );
	};
	placed.filter( ( each ) => each.up < 0 && each.up > -0.45 ).forEach( draw );
	disc( ctx, x, y, R + 1, palette.ink );
	disc( ctx, x, y, R, palette.mist );
	disc( ctx, x - Math.round( R * 0.12 ), y - Math.round( R * 0.12 ), Math.max( 1, Math.round( R * 0.9 ) ), dither( ctx, palette.paper, 9 ) );
	disc( ctx, x - Math.round( R * 0.25 ), y - Math.round( R * 0.25 ), Math.max( 1, Math.round( R * 0.66 ) ), palette.paper );
	// Clumps of snow that turn with it, so it is seen to roll.
	for ( let k = 0; k < 7; k++ ) {
		const a = roll + k * 0.9;
		if ( Math.sin( a ) <= 0.15 ) {
			continue;
		}
		const dy = Math.cos( a ) * R * 0.8;
		const across = ( hash( k, 5 ) - 0.5 ) * 1.6;
		const dx = across * Math.sqrt( Math.max( 0, R * R - dy * dy ) ) * 0.8;
		ctx.fillStyle = k % 2 ? palette.mist : palette.haze;
		ctx.fillRect( Math.round( x + dx ), Math.round( y + dy ), R > 8 ? 2 : 1, 1 );
	}
	if ( cracked ) {
		// One knock from breaking: cracks across it.
		ctx.fillStyle = palette.ink;
		for ( let k = -R + 2; k < R - 1; k++ ) {
			ctx.fillRect( x + k, y + ( ( k & 2 ) ? 0 : 1 ) - 1, 1, 1 );
		}
		ctx.fillRect( x - 1, y - R + 2, 1, R - 2 );
	}
	if ( dim ) {
		disc( ctx, x, y, R, dither( ctx, palette.night, 8 ) );
	}
	placed.filter( ( each ) => each.up >= 0 ).forEach( draw );
}

/** Fills the stage-row spans of an ellipse of the slope with a style, the pattern fixed to the slope. */
function ellipse( ctx, layout, at, part, style, off ) {
	const cx = layout.ox + part.x;
	const top = layout.y( part.s + part.ry, at );
	const bottom = layout.y( part.s - part.ry, at );
	ctx.fillStyle = style;
	for ( let y = Math.max( 0, top ); y <= Math.min( layout.height, bottom ); y++ ) {
		const ds = ( layout.ballY - y + at - part.s ) / part.ry;
		if ( Math.abs( ds ) > 1 ) {
			continue;
		}
		const half = Math.round( part.rx * Math.sqrt( 1 - ds * ds ) );
		const left = Math.max( layout.ox + COURSE.bank, cx - half );
		const right = Math.min( layout.ox + W - COURSE.bank, cx + half );
		if ( right > left ) {
			ctx.fillRect( left, y - off, right - left, 1 );
		}
	}
}

/**
 * Draws the run.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} options
 */
export function drawScene( ctx, { view, layout, palette, scene, time, still, thumb = false, ending = null } ) {
	const legend = legendOf( palette );
	const { ball, plan } = view;
	const at = ball.s;
	const { width, height, ox } = layout;
	const Y = ( s ) => layout.y( s, at );
	const X = ( x ) => ox + Math.round( x );
	const off = ( ( Math.round( at ) % 4 ) + 4 ) % 4;
	const top = at + layout.ballY + 16;
	const bottom = at - ( height - layout.ballY ) - 16;

	ctx.save();
	// How far the screen is thrown by a knock, kept for the browser check.
	scene.offset = { x: 0, y: 0 };
	if ( scene.shake > 0 && ! still ) {
		const strength = Math.ceil( scene.amp * ( scene.shake / SHAKE.time ) );
		scene.offset = { x: Math.round( Math.sin( time * 91 ) * strength ), y: Math.round( Math.cos( time * 77 ) * strength ) || 1 };
		ctx.translate( scene.offset.x, scene.offset.y );
	}

	// The packed slope, with the zone's own grain in it, fixed to the slope as it goes by.
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( -8, -8, width + 16, height + 16 );
	ctx.translate( 0, off );
	ctx.fillStyle = dither( ctx, view.zone === 1 ? palette.night : view.zone === 2 ? palette.haze : palette.ultraDeep, view.zone === 2 ? 2 : 3 );
	ctx.fillRect( ox, -8 - off, W, height + 16 );
	ctx.translate( 0, -off );
	// Glints on the snow.
	ctx.fillStyle = palette.mist;
	for ( let s = Math.floor( bottom / 9 ) * 9; s < top; s += 9 ) {
		const x = Math.floor( hash( s, 3 ) * W );
		if ( hash( s, 4 ) < 0.5 ) {
			ctx.fillRect( X( x ), Y( s ), 1, 1 );
		}
	}

	const parts = near( plan, bottom - 30, top + 30 );
	const surfaces = parts.filter( ( part ) => part.type === 'surface' );
	ctx.translate( 0, off );
	for ( const kind of [ 'powder', 'ice', 'bare' ] ) {
		for ( const part of surfaces.filter( ( each ) => each.kind === kind ) ) {
			if ( kind === 'powder' ) {
				ellipse( ctx, layout, at, part, palette.mist, off );
				ellipse( ctx, layout, at, { ...part, rx: part.rx - 2, ry: part.ry - 2 }, dither( ctx, palette.paper, 11 ), off );
			} else if ( kind === 'ice' ) {
				ellipse( ctx, layout, at, part, palette.iceDeep, off );
				ellipse( ctx, layout, at, { ...part, rx: part.rx - 2, ry: part.ry - 2 }, dither( ctx, palette.ice, 3 ), off );
			} else {
				ellipse( ctx, layout, at, part, palette.night, off );
				ellipse( ctx, layout, at, { ...part, rx: part.rx - 2, ry: part.ry - 2 }, dither( ctx, palette.void, 6 ), off );
			}
		}
	}
	ctx.translate( 0, -off );
	// Sparkles on the powder, streaks on the ice, stones on bare ground: each tells itself apart by its marks as well as its brightness.
	for ( const part of surfaces ) {
		for ( let k = 0; k < Math.round( ( part.rx * part.ry ) / 60 ); k++ ) {
			const a = hash( part.id, k ) * Math.PI * 2;
			const d = Math.sqrt( hash( k, part.id ) ) * 0.85;
			const px = X( part.x + Math.cos( a ) * part.rx * d );
			const py = Y( part.s + Math.sin( a ) * part.ry * d );
			if ( py < -4 || py > height + 4 || px < ox + COURSE.bank || px > ox + W - COURSE.bank ) {
				continue;
			}
			if ( part.kind === 'powder' ) {
				ctx.fillStyle = palette.paper;
				ctx.fillRect( px, py, 1, 1 );
				if ( k % 4 === 0 ) {
					ctx.fillRect( px - 1, py, 3, 1 );
					ctx.fillRect( px, py - 1, 1, 3 );
				}
			} else if ( part.kind === 'ice' ) {
				ctx.fillStyle = palette.ice;
				ctx.fillRect( px, py, 3, 1 );
				ctx.fillRect( px + 3, py - 1, 2, 1 );
			} else {
				ctx.fillStyle = palette.haze;
				ctx.fillRect( px, py, 2, 1 );
				ctx.fillStyle = palette.dusk;
				ctx.fillRect( px, py + 1, 2, 1 );
			}
		}
	}

	// The trail: packed down by the ball, as wide as it was.
	ctx.fillStyle = dither( ctx, palette.night, 9 );
	ctx.translate( 0, off );
	for ( let index = 1; index < scene.trail.length; index++ ) {
		const mark = scene.trail[ index ];
		const was = scene.trail[ index - 1 ];
		if ( mark.low || was.low ) {
			continue;
		}
		const y0 = Y( mark.s );
		const y1 = Y( was.s );
		if ( y1 < -2 || y0 > height + 2 ) {
			continue;
		}
		const half = Math.max( 1, Math.round( mark.w * 0.4 ) );
		ctx.fillRect( X( mark.x ) - half, y0 - off, half * 2, Math.max( 1, y1 - y0 ) );
	}
	ctx.translate( 0, -off );

	// The banks, deep snow under pines, beyond the course.
	ctx.fillStyle = palette.night;
	ctx.fillRect( -8, -8, ox + COURSE.bank + 8, height + 16 );
	ctx.fillRect( ox + W - COURSE.bank, -8, width - ox - W + COURSE.bank + 8, height + 16 );
	ctx.fillStyle = dither( ctx, palette.dusk, 6 );
	ctx.fillRect( ox + COURSE.bank - 3, -8, 3, height + 16 );
	ctx.fillRect( ox + W - COURSE.bank, -8, 3, height + 16 );
	for ( let s = Math.floor( bottom / 22 ) * 22; s < top; s += 22 ) {
		for ( const side of [ 0, 1 ] ) {
			const x = side ? W + 2 + hash( s, 9 ) * 8 : -2 - hash( s, 8 ) * 8;
			pine( ctx, palette, X( x ), Y( s + hash( s, side ) * 10 ), 8, false, still );
		}
	}

	// Crevasses and their bridges.
	for ( const part of parts.filter( ( each ) => each.type === 'crevasse' ) ) {
		const y0 = Y( part.s + part.depth );
		const y1 = Y( part.s );
		const c0 = X( Math.max( COURSE.bank, part.cx0 ?? 0 ) );
		const c1 = X( Math.min( W - COURSE.bank, part.cx1 ?? W ) );
		ctx.fillStyle = palette.void;
		ctx.fillRect( c0, y0, c1 - c0, y1 - y0 );
		ctx.fillStyle = dither( ctx, palette.ultraDeep, 5 );
		ctx.fillRect( c0, y0 + 3, c1 - c0, y1 - y0 - 6 );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( c0, y0, c1 - c0, 1 );
		ctx.fillRect( c0, y1 - 1, c1 - c0, 1 );
		// Where it stops short of a bank, its end is a wall of ice.
		for ( const end of [ c0, c1 - 1 ] ) {
			if ( end > ox + COURSE.bank && end < ox + W - COURSE.bank - 1 ) {
				ctx.fillRect( end, y0, 1, y1 - y0 );
			}
		}
		// Icicles hang from the far lip.
		ctx.fillStyle = palette.ice;
		for ( let x = c0 - ox + 3; x < c1 - ox - 1; x += 7 ) {
			ctx.fillRect( X( x ), y0 + 1, 1, 2 + ( x % 3 ) );
		}
		const collapsed = view.taken.get( part.id ) === 'collapsed';
		const bx0 = X( part.x0 );
		const bx1 = X( part.x1 );
		ctx.fillStyle = palette.ink;
		if ( collapsed ) {
			// Only stubs of it are left at each lip.
			ctx.fillRect( bx0 - 1, y0 - 1, bx1 - bx0 + 2, 5 );
			ctx.fillRect( bx0 - 1, y1 - 4, bx1 - bx0 + 2, 5 );
			ctx.fillStyle = palette.mist;
			ctx.fillRect( bx0, y0, bx1 - bx0, 3 );
			ctx.fillRect( bx0, y1 - 3, bx1 - bx0, 2 );
		} else {
			ctx.fillRect( bx0 - 1, y0 - 1, bx1 - bx0 + 2, y1 - y0 + 2 );
			ctx.fillStyle = palette.mist;
			ctx.fillRect( bx0, y0, bx1 - bx0, y1 - y0 );
			ctx.fillStyle = dither( ctx, palette.paper, 10 );
			ctx.fillRect( bx0 + 2, y0, bx1 - bx0 - 4, y1 - y0 );
		}
	}

	// The finish and the village.
	if ( view.finish < top + 40 ) {
		drawVillage( ctx, palette, legend, { view, Y, X, layout, time, still, ending } );
	}

	// Ramps: a wedge of packed snow with chevrons pointing the way it throws.
	for ( const part of parts.filter( ( each ) => each.type === 'ramp' ) ) {
		const x0 = X( part.x - part.w / 2 );
		const y0 = Y( part.s + part.h );
		const y1 = Y( part.s );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x0 - 1, y0 - 1, part.w + 2, y1 - y0 + 2 );
		ctx.fillStyle = palette.mist;
		ctx.fillRect( x0, y0, part.w, y1 - y0 );
		ctx.fillStyle = palette.voltDeep;
		for ( let row = 2; row < y1 - y0 - 1; row += 5 ) {
			for ( let k = 0; k < 4; k++ ) {
				ctx.fillRect( x0 + Math.round( part.w / 2 ) - 1 - k * 2, y0 + row + k, 2, 1 );
				ctx.fillRect( x0 + Math.round( part.w / 2 ) - 1 + k * 2, y0 + row + k, 2, 1 );
			}
		}
	}

	// Fences, whole or smashed.
	for ( const part of parts.filter( ( each ) => each.type === 'fence' ) ) {
		const y = Y( part.s );
		const smashed = view.taken.get( part.id ) === 'smashed';
		const x0 = Math.max( X( part.x0 ), ox + COURSE.bank );
		const x1 = Math.min( X( part.x1 ), ox + W - COURSE.bank );
		if ( smashed ) {
			ctx.fillStyle = palette.voltDeep;
			for ( let x = x0; x < x1; x += 6 ) {
				ctx.fillRect( x + ( hash( x, part.id ) * 4 ) | 0, y - 3 + ( hash( part.id, x ) * 8 ) | 0, 3, 1 );
			}
			continue;
		}
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x0, y - 4, x1 - x0, 5 );
		ctx.fillStyle = palette.voltDeep;
		ctx.fillRect( x0, y - 3, x1 - x0, 1 );
		ctx.fillRect( x0, y - 1, x1 - x0, 1 );
		for ( let x = x0; x <= x1 - 2; x += 8 ) {
			ctx.fillStyle = palette.ink;
			ctx.fillRect( x - 1, y - 6, 4, 8 );
			ctx.fillStyle = palette.volt;
			ctx.fillRect( x, y - 5, 2, 6 );
		}
	}

	// Rocks, trees and things to roll up, the farthest first.
	const solid = parts.filter( ( each ) => each.type === 'rock' || each.type === 'tree' || each.type === 'pickup' ).sort( ( a, b ) => b.s - a.s );
	for ( const part of solid ) {
		const y = Y( part.s );
		if ( y < -20 || y > height + 20 ) {
			continue;
		}
		if ( part.type === 'rock' ) {
			boulder( ctx, palette, X( part.x ), y, part.r );
		} else if ( part.type === 'tree' ) {
			pine( ctx, palette, X( part.x ), y, THINGS.tree.drawn, true, still );
		} else {
			const state = view.taken.get( part.id );
			if ( state === 'got' ) {
				continue;
			}
			const x = X( state === 'fell' ? part.fellAt ?? pickupX( part, view.time ) : pickupX( part, view.time ) );
			if ( state === 'fell' ) {
				part.fellAt ??= pickupX( part, view.time );
				const picture = FALLEN[ part.kind ];
				sprite( ctx, picture, legend, x - Math.floor( picture[ 0 ].length / 2 ), y - Math.floor( picture.length / 2 ), 1 );
			} else {
				const frames = PICTURES[ part.kind ];
				const frame = frames[ still ? 0 : Math.floor( view.time * 3 + part.id ) % 2 ];
				sprite( ctx, frame, legend, x - Math.floor( frame[ 0 ].length / 2 ), y - Math.floor( frame.length / 2 ), 1 );
			}
		}
	}

	// Signs, over everything they are about, so they are always read: gaps, fences, bridges and what it takes to roll a thing up.
	// Where each was drawn is kept, for the browser check.
	const size = Math.round( ball.size );
	scene.signs = [];
	const signed = ( part, rect ) => scene.signs.push( { type: part.type, id: part.id, ...rect, most: part.type === 'gap' || part.type === 'crevasse' } );
	for ( const part of parts ) {
		if ( part.type === 'gap' ) {
			const y = Y( part.s );
			// A flag on each side of the opening.
			for ( const edge of [ part.x0, part.x1 ] ) {
				ctx.fillStyle = palette.ink;
				ctx.fillRect( X( edge ) - 1, y - 12, 3, 9 );
				ctx.fillStyle = palette.paper;
				ctx.fillRect( X( edge ), y - 11, 1, 8 );
				ctx.fillStyle = palette.hot;
				ctx.fillRect( X( edge ) + ( edge === part.x0 ? 1 : -4 ), y - 11, 3, 3 );
			}
			signed( part, sign( ctx, palette, X( ( part.x0 + part.x1 ) / 2 ), y - 8, part.size, true, size <= part.size ) );
		} else if ( part.type === 'fence' && view.taken.get( part.id ) !== 'smashed' ) {
			signed( part, sign( ctx, palette, X( ( Math.max( part.x0, 20 ) + Math.min( part.x1, W - 20 ) ) / 2 ), Y( part.s ) - 6, part.least, false, size >= part.least ) );
		} else if ( part.type === 'crevasse' && view.taken.get( part.id ) !== 'collapsed' ) {
			signed( part, sign( ctx, palette, X( ( part.x0 + part.x1 ) / 2 ), Y( part.s + part.depth ) - 2, part.most, true, size <= part.most ) );
		} else if ( part.type === 'pickup' && ! view.taken.has( part.id ) ) {
			const least = THINGS.pickups[ part.kind ].least;
			signed( part, sign( ctx, palette, X( pickupX( part, view.time ) ), Y( part.s ) - 7, least, false, size >= least, 1 ) );
		} else if ( part.type === 'fork' ) {
			drawFork( ctx, palette, X( part.x ), Y( part.s ), part.easy );
		}
	}

	// The ball: in the air it rises over its shadow; in a gully it is down and in shade.
	const cx = X( ball.x );
	let cy = layout.ballY;
	let radius = ball.size / 2;
	if ( ball.air > 0 ) {
		const share = 1 - ball.air / THINGS.ramp.air;
		const lift = Math.round( Math.sin( Math.PI * share ) * ( 6 + ball.size * 0.25 ) );
		disc( ctx, cx + 2, cy + 2, Math.round( radius ), dither( ctx, palette.ink, 8 ) );
		cy -= lift;
		radius *= 1 + lift / 70;
	}
	drawBall( ctx, palette, legend, { x: cx, y: cy, radius, roll: ball.roll, stuck: view.stuck, time: view.time, still, cracked: ball.size < BALL.fragile, dim: ball.fall > 0 } );
	if ( ending && ending.share >= 1 ) {
		drawTopping( ctx, palette, legend, { ending, x: cx, y: cy, radius, time, still } );
	}

	// Snow thrown up.
	for ( const bit of scene.bits ) {
		ctx.fillStyle = bit.kind === 'wood' ? palette.voltDeep : bit.kind === 'bright' ? palette.ice : bit.life > 0.2 ? palette.paper : palette.mist;
		ctx.fillRect( X( bit.x ), Y( bit.s ), bit.kind === 'snow' ? 1 : 2, bit.kind === 'snow' ? 1 : 2 );
	}

	// The avalanche, coming up from behind.
	if ( view.avalanche && ! view.over ) {
		drawAvalanche( ctx, palette, { y: layout.ballY + Math.round( view.avalanche.gap ), layout, time, still, gap: view.avalanche.gap } );
	}

	// Where the thumb is steering to, on the ball's row.
	if ( ! view.over && ! ending ) {
		const mark = X( view.target );
		const my = layout.ballY + Math.round( ball.size / 2 ) + 4;
		ctx.fillStyle = palette.ink;
		ctx.fillRect( mark - 3, my - 1, 7, 5 );
		ctx.fillStyle = palette.hot;
		ctx.fillRect( mark - 2, my + 2, 5, 1 );
		ctx.fillRect( mark - 1, my + 1, 3, 1 );
		ctx.fillRect( mark, my, 1, 1 );
	}
	// On a first run, before the thumb has moved, arrows either side of the ball say which way it goes.
	if ( thumb && ( still || Math.floor( time * 2 ) % 2 === 0 ) ) {
		const gap = Math.round( ball.size / 2 ) + 8;
		for ( const side of [ -1, 1 ] ) {
			const tip = cx + side * ( gap + 6 );
			ctx.fillStyle = palette.ink;
			ctx.fillRect( Math.min( tip, cx + side * gap ) - 1, layout.ballY - 4, 9, 9 );
			ctx.fillStyle = palette.hot;
			for ( let k = 0; k < 4; k++ ) {
				ctx.fillRect( tip - side * k, layout.ballY - k, 1, k * 2 + 1 );
			}
			ctx.fillRect( Math.min( tip - side * 3, cx + side * gap ), layout.ballY - 1, 4, 3 );
		}
	}
	ctx.restore();
	// A solid band under the HUD and its line of coaching, so their words never sit on the moving slope.
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, width, layout.top );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( 0, layout.top, width, 1 );
}

/** The sign where the way splits: an arrow each way, the risky one with a sparkle of powder by it. */
function drawFork( ctx, palette, x, y, easy ) {
	ctx.fillStyle = palette.ink;
	ctx.fillRect( x - 1, y - 4, 2, 5 );
	ctx.fillRect( x - 12, y - 14, 25, 11 );
	ctx.fillStyle = palette.paper;
	ctx.fillRect( x - 11, y - 13, 23, 9 );
	ctx.fillStyle = palette.ink;
	for ( const side of [ -1, 1 ] ) {
		const tip = x + side * 10;
		for ( let k = 0; k < 3; k++ ) {
			ctx.fillRect( tip - side * k, y - 9 - k, 1, k * 2 + 1 );
		}
		ctx.fillRect( Math.min( tip - side * 6, tip - side * 3 ), y - 9, 4, 1 );
	}
	// The risky side: a star of powder.
	const star = x + ( easy === 'left' ? 4 : -4 );
	ctx.fillRect( star - 1, y - 12, 3, 1 );
	ctx.fillRect( star, y - 13, 1, 3 );
	ctx.fillRect( star - 1, y - 6, 3, 1 );
	ctx.fillRect( star, y - 7, 1, 3 );
}

/**
 * A wall of snow tumbling up the slope from below. It is always on the screen while it chases: when it is further
 * behind than the screen shows, its front rides along the bottom, and rises as it closes. Its front is edged in
 * ember, the colour of danger, and lumps of snow and rock with ink outlines tumble in it.
 */
function drawAvalanche( ctx, palette, { y, layout, time, still, gap } ) {
	const { width, height } = layout;
	const least = 14 + Math.max( 0, AVALANCHE.behind - gap ) * 0.25;
	const front = Math.min( y, height - Math.round( least ) );
	const wave = still ? 0 : time;
	// Dust thrown up ahead of it.
	ctx.fillStyle = dither( ctx, palette.paper, 3 );
	ctx.fillRect( 0, front - 9, width, 9 );
	for ( let x = -4; x < width + 4; x += 2 ) {
		const bump = Math.round( Math.sin( x * 0.21 + wave * 7 ) * 3 + Math.sin( x * 0.07 - wave * 3 ) * 4 + Math.sin( x * 0.5 + wave * 11 ) );
		const top = front + bump;
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x, top - 2, 2, 1 );
		ctx.fillStyle = palette.ember;
		ctx.fillRect( x, top - 1, 2, 1 );
		ctx.fillStyle = palette.paper;
		ctx.fillRect( x, top, 2, Math.max( 0, height + 8 - top ) );
	}
	ctx.fillStyle = dither( ctx, palette.mist, 8 );
	ctx.fillRect( 0, front + 9, width, Math.max( 0, height - front ) );
	// Lumps of snow, rocks and bits of pine tumbling up and across in it.
	for ( let k = 0; k < 12; k++ ) {
		const drift = still ? 0 : time * ( 18 + ( k % 4 ) * 9 );
		const lx = Math.round( ( hash( k, 2 ) * width + drift * ( k % 2 ? 1 : -1 ) * 0.6 ) % ( width + 20 ) + width + 20 ) % ( width + 20 ) - 10;
		const ly = front + 4 + Math.round( ( hash( k, 3 ) * 30 + drift ) % 34 );
		const r = 2 + ( k % 3 );
		if ( k % 5 === 4 ) {
			ctx.fillStyle = palette.ink;
			ctx.fillRect( lx - 1, ly - 2, 5, 4 );
			ctx.fillStyle = palette.mossDeep;
			ctx.fillRect( lx, ly - 1, 3, 2 );
			continue;
		}
		disc( ctx, lx, ly, r + 1, palette.ink );
		disc( ctx, lx, ly, r, k % 3 ? palette.paper : palette.haze );
		ctx.fillStyle = k % 3 ? palette.mist : palette.dusk;
		ctx.fillRect( lx, ly, Math.max( 1, r - 1 ), 1 );
	}
}

/** A house: a wall with lit windows and a door, under a roof of snow. */
function house( ctx, palette, x, y, w, h, faces = false, time = 0, still = false ) {
	const roof = Math.round( h * 0.55 );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( x - 1, y - 1, w + 2, h + 2 );
	ctx.fillStyle = palette.paper;
	ctx.fillRect( x, y, w, roof );
	ctx.fillStyle = dither( ctx, palette.mist, 8 );
	ctx.fillRect( x, y + roof - 3, w, 3 );
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( x, y + roof, w, h - roof );
	// Warm windows.
	for ( let wx = x + 3; wx < x + w - 5; wx += 9 ) {
		ctx.fillStyle = palette.ink;
		ctx.fillRect( wx - 1, y + roof + 2, 6, 6 );
		ctx.fillStyle = palette.volt;
		ctx.fillRect( wx, y + roof + 3, 4, 4 );
		if ( faces ) {
			// Someone at every window, cheering.
			ctx.fillStyle = palette.voltDeep;
			const hop = still ? 0 : Math.floor( time * 6 + wx ) % 2;
			ctx.fillRect( wx + 1, y + roof + 4 + hop, 2, 3 - hop );
		}
	}
}

/** The finish banner, the village beyond it, and the ending playing out. */
function drawVillage( ctx, palette, legend, { view, Y, X, layout, time, still, ending } ) {
	const finish = view.finish;
	const fy = Y( finish );
	// The banner across the finish: flags in two shapes, one after the other.
	ctx.fillStyle = palette.ink;
	ctx.fillRect( X( COURSE.bank ), fy - 1, W - COURSE.bank * 2, 3 );
	for ( let x = COURSE.bank, index = 0; x < W - COURSE.bank - 4; x += 8, index++ ) {
		ctx.fillStyle = palette.ink;
		ctx.fillRect( X( x ) - 1, fy, 7, 6 );
		if ( index % 2 ) {
			// A square flag, then a pennant.
			ctx.fillStyle = palette.hot;
			ctx.fillRect( X( x ), fy + 1, 5, 4 );
		} else {
			ctx.fillStyle = palette.volt;
			ctx.fillRect( X( x ), fy + 1, 5, 2 );
			ctx.fillRect( X( x ) + 1, fy + 3, 3, 1 );
			ctx.fillRect( X( x ) + 2, fy + 4, 1, 1 );
		}
	}
	// The village square: trodden snow, and houses round it.
	const square = Y( finish + 40 );
	ctx.fillStyle = dither( ctx, palette.night, 4 );
	ctx.fillRect( X( COURSE.bank ), Math.max( -8, Y( finish + 320 ) ), W - COURSE.bank * 2, square - Math.max( -8, Y( finish + 320 ) ) );
	const done = ending && ending.share >= 1;
	house( ctx, palette, X( 8 ), Y( finish + 250 ), 40, 30, false, time, still );
	house( ctx, palette, X( 8 ), Y( finish + 140 ), 34, 26, false, time, still );
	house( ctx, palette, X( 140 ), Y( finish + 140 ), 34, 28, false, time, still );
	// The inn, with its door facing the slope.
	const inn = Y( finish + 250 );
	house( ctx, palette, X( 108 ), inn, 52, 36, done && view.ending === 'door', time, still );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( X( 127 ), Y( finish + 214 ) - 10, 10, 10 );
	ctx.fillStyle = palette.voltDeep;
	ctx.fillRect( X( 128 ), Y( finish + 214 ) - 9, 8, 9 );
	// The town sign: on its post, or flat in the snow under a giant.
	const sy = Y( finish + 60 );
	if ( view.ending === 'giant' && ending && ending.share > 0.2 ) {
		ctx.fillStyle = palette.ink;
		ctx.fillRect( X( 52 ), sy - 2, 22, 4 );
		ctx.fillStyle = palette.voltDeep;
		ctx.fillRect( X( 53 ), sy - 1, 9, 2 );
		ctx.fillRect( X( 63 ), sy - 1, 10, 2 );
	} else {
		ctx.fillStyle = palette.ink;
		ctx.fillRect( X( 61 ), sy - 4, 3, 6 );
		ctx.fillRect( X( 50 ), sy - 14, 25, 11 );
		ctx.fillStyle = palette.voltDeep;
		ctx.fillRect( X( 51 ), sy - 13, 23, 9 );
		ctx.fillStyle = palette.volt;
		// A roof and a door on it: this is the village.
		for ( let k = 0; k < 4; k++ ) {
			ctx.fillRect( X( 59 ) - k, sy - 12 + k, 2 + k * 2, 1 );
		}
		ctx.fillRect( X( 57 ), sy - 8, 8, 3 );
	}
	// The child, by the path, who waves.
	const child = CHILD[ ( done || view.over ) && ! still ? Math.floor( time * 4 ) % 2 : 0 ];
	sprite( ctx, child, legend, X( 90 ) - 3, Y( finish + 190 ) - 4, 1 );
	if ( done && view.ending !== 'pebble' && view.ending !== 'snowman' ) {
		// The village comes out to look.
		sprite( ctx, CHILD[ still ? 0 : Math.floor( time * 4 + 1 ) % 2 ], legend, X( 30 ) - 3, Y( finish + 100 ) - 4, 1 );
		sprite( ctx, CHILD[ still ? 0 : Math.floor( time * 4 ) % 2 ], legend, X( 158 ) - 3, Y( finish + 100 ) - 4, 1 );
	}
}

/** What the village puts on top of the ball once it has come to rest: a head for a snowman, or two tiers for a giant one. */
function drawTopping( ctx, palette, legend, { ending, x, y, radius, time, still } ) {
	if ( ending.key !== 'snowman' && ending.key !== 'giant' ) {
		return;
	}
	const steps = still ? 3 : Math.min( 3, Math.floor( ending.after * 3 ) );
	const tiers = ending.key === 'giant' ? [ 0.72, 0.5 ] : [ 0.62 ];
	let cy = y;
	let r = radius;
	tiers.forEach( ( share, index ) => {
		if ( steps < index + 1 ) {
			return;
		}
		const next = Math.max( 3, Math.round( radius * share ) );
		cy -= Math.round( r * 0.7 + next * 0.5 );
		r = next;
		disc( ctx, x, cy, r + 1, palette.ink );
		disc( ctx, x, cy, r, palette.mist );
		disc( ctx, x - 1, cy - 1, Math.max( 1, r - 2 ), palette.paper );
	} );
	if ( steps >= tiers.length + 1 ) {
		// A face, a carrot, a hat and a scarf.
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x - Math.round( r / 3 ) - 1, cy - 1, 2, 2 );
		ctx.fillRect( x + Math.round( r / 3 ), cy - 1, 2, 2 );
		ctx.fillRect( x - 1, cy + 1, 6, 3 );
		ctx.fillStyle = palette.voltDeep;
		ctx.fillRect( x, cy + 2, 4, 1 );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x - r + 1, cy - r - 3, r * 2 - 2, 3 );
		ctx.fillRect( x - Math.round( r / 2 ), cy - r - 8, r, 6 );
		ctx.fillStyle = palette.hot;
		ctx.fillRect( x - r, cy + r - 1, r * 2, 2 );
		ctx.fillRect( x + Math.round( r / 2 ), cy + r + 1, 2, still ? 4 : 3 + ( Math.floor( time * 3 ) % 2 ) );
	}
}

/**
 * The title's picture: a ball tumbling down a moonlit slope between pines,
 * a skier stuck in it and waving.
 *
 * @return {{x: number, y: number, width: number, height: number}} Where it was drawn, in art pixels.
 */
export function drawTitle( ctx, { zone, width, height, palette, time, still } ) {
	const legend = legendOf( palette );
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, width, height );
	if ( zone.height < 60 ) {
		return { x: zone.x, y: zone.y, width: 0, height: 0 };
	}
	const w = Math.min( zone.width - 8, 170 );
	const h = Math.min( zone.height - 6, 190 );
	const x0 = Math.round( zone.x + ( zone.width - w ) / 2 );
	const y0 = Math.round( zone.y + ( zone.height - h ) / 2 );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( x0 - 1, y0 - 1, w + 2, h + 2 );
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( x0, y0, w, h );
	ctx.fillStyle = dither( ctx, palette.ultraDeep, 3 );
	ctx.fillRect( x0, y0, w, h );
	ctx.save();
	ctx.beginPath();
	ctx.rect( x0, y0, w, h );
	ctx.clip();
	// Powder, a trail up from the foot of the picture, pines either side.
	const flow = still ? 0 : time * 30;
	const layout = { ox: x0, ballY: y0 + Math.round( h * 0.66 ), height: y0 + h, y: ( s, at ) => y0 + Math.round( h * 0.66 ) - Math.round( s - at ) };
	for ( const [ px, ps, rx, ry ] of [ [ 0.3, 60, 0.22, 26 ], [ 0.7, 130, 0.2, 30 ], [ 0.45, 210, 0.25, 24 ], [ 0.25, -40, 0.2, 20 ] ] ) {
		const part = { x: px * w, s: ( ( ps + flow ) % 280 ) - 60, rx: rx * w, ry };
		const cx = x0 + part.x;
		for ( let y = y0; y < y0 + h; y++ ) {
			const ds = ( layout.ballY - y - part.s ) / part.ry;
			if ( Math.abs( ds ) > 1 ) {
				continue;
			}
			const half = Math.round( part.rx * Math.sqrt( 1 - ds * ds ) );
			ctx.fillStyle = palette.mist;
			ctx.fillRect( Math.round( cx - half ), y, half * 2, 1 );
			ctx.fillStyle = dither( ctx, palette.paper, 11 );
			ctx.fillRect( Math.round( cx - half + 2 ), y, Math.max( 0, half * 2 - 4 ), 1 );
		}
	}
	const bx = x0 + Math.round( w * 0.5 + ( still ? 0 : Math.sin( time * 1.1 ) * w * 0.12 ) );
	const by = layout.ballY;
	const r = Math.min( 26, Math.round( Math.min( w, h ) * 0.16 ) );
	ctx.fillStyle = dither( ctx, palette.night, 9 );
	ctx.fillRect( bx - Math.round( r * 0.8 ), by, Math.round( r * 1.6 ), y0 + h - by );
	for ( const [ px, ps ] of [ [ 0.12, 20 ], [ 0.88, 80 ], [ 0.15, 150 ], [ 0.84, 220 ], [ 0.1, 260 ] ] ) {
		pine( ctx, palette, x0 + Math.round( px * w ), y0 + h - Math.round( ( ( ps + flow ) % 300 ) - 20 ), 10, true, still );
	}
	boulder( ctx, palette, x0 + Math.round( w * 0.72 ), y0 + Math.round( h * 0.22 ), 6 );
	const roll = still ? 0.6 : time * 3;
	drawBall( ctx, palette, legend, { x: bx, y: by, radius: r, roll, stuck: [ { kind: 'skier', turn: roll - 2.1, across: -0.5, wave: 0 }, { kind: 'snowman', turn: roll - 1.2, across: 0.55, wave: 1 }, { kind: 'skier', turn: roll - 0.4, across: 0.1, wave: 2 } ], time, still } );
	// The moon.
	disc( ctx, x0 + w - 18, y0 + 16, 8, palette.ink );
	disc( ctx, x0 + w - 18, y0 + 16, 7, palette.paper );
	disc( ctx, x0 + w - 15, y0 + 14, 6, palette.dusk );
	ctx.restore();
	return { x: x0 - 1, y: y0 - 1, width: w + 2, height: h + 2 };
}
