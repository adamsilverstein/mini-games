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
import { COURSE, BALL, THINGS, AVALANCHE, passes, clamp } from './rules.js';
import { near, pickupX } from './plan.js';
import { legendOf, PICTURES, FALLEN, STUCK, CHILD, DIGITS, TICK, CROSS, AT_MOST, AT_LEAST, turn } from './sprites.js';

const W = COURSE.width;
// How long a knock shakes the screen, and how far at most, in art pixels.
export const SHAKE = { time: 0.28, most: 4 };
// How far apart the marks of the trail are, in units, and how far behind they are kept.
const TRAIL = { every: 2, keep: 420 };

/** @return {Object} What is only for show. */
export function createScene() {
	return { trail: [], bits: [], chunks: [], ring: null, shake: 0, amp: 0, seed: 1 };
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
	if ( ball.air > 0 ) {
		scene.flew = true;
	}
	if ( ball.air <= 0 && ( ! last || Math.abs( ball.s - last.s ) >= TRAIL.every || Math.abs( ball.x - last.x ) > 3 ) ) {
		// The first mark after a jump starts a new stretch: the trail is not joined across snow the ball flew over.
		scene.trail.push( { x: ball.x, s: ball.s, w: ball.size, low: ball.fall > 0, fresh: Boolean( scene.flew ) } );
		scene.flew = false;
	}
	while ( scene.trail.length && scene.trail[ 0 ].s < ball.s - TRAIL.keep ) {
		scene.trail.shift();
	}
	// Snow sprays from the side it is turning away from, and off fresh powder.
	if ( ! still && ball.air <= 0 && ball.fall <= 0 && ! view.over ) {
		if ( Math.abs( ball.vx ) > 45 ) {
			// A hard turn throws an arc of snow from the side it turns away from, in bits as big as the ball is heavy.
			const side = -Math.sign( ball.vx );
			const size = 1 + Math.floor( ball.size / 22 );
			for ( let k = 0; k < 3 + Math.floor( ball.size / 25 ); k++ ) {
				const lift = hash( Math.round( view.time * 60 ), k ) - 0.5;
				scene.bits.push( { x: ball.x + side * ball.size * 0.45, s: ball.s - ball.size * ( 0.1 + lift * 0.4 ), vx: side * ( 25 + Math.abs( ball.vx ) * 0.3 ) * ( 0.6 + hash( k, view.time * 77 ) * 0.6 ), vs: lift * 40, life: 0.35, kind: 'spray', size } );
			}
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
	scene.bits = scene.bits.filter( ( bit ) => bit.life > 0 ).slice( -200 );
	// The chunks knocked off roll away, slow down and stop.
	for ( const chunk of scene.chunks ) {
		chunk.x += chunk.vx * step;
		chunk.s += chunk.vs * step;
		chunk.vx *= 0.95;
		chunk.vs *= 0.95;
		chunk.roll += Math.hypot( chunk.vx, chunk.vs ) * step / chunk.r;
	}
	scene.chunks = scene.chunks.filter( ( chunk ) => chunk.s > ball.s - 400 ).slice( -8 );
	scene.shake = Math.max( 0, scene.shake - step );
	scene.ring = scene.ring && scene.ring.life > step ? { ...scene.ring, life: scene.ring.life - step } : null;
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
			{
				// Lumps of snow sized to the knock, thrown in an arc away from what was hit, and the chunk that came off
				// rolling away on its own.
				// What was hit, or for a ball going to pieces with nothing to blame, a spot just ahead of it.
				const at = event.at || { x: event.x, s: event.s + 1 };
				const away = Math.atan2( event.s - at.s, event.x - at.x );
				const r = clamp( Math.round( event.was / 14 ), 1, 3 );
				for ( let k = 0; k < 3 + Math.round( event.was / 8 ); k++ ) {
					const a = away + ( hash( k, event.was * 10 ) - 0.5 ) * 1.6;
					const v = 50 + hash( event.was, k ) * 60;
					scene.bits.push( { x: event.x + Math.cos( away ) * event.was * 0.4, s: event.s + Math.sin( away ) * event.was * 0.4, vx: Math.cos( a ) * v, vs: Math.sin( a ) * v, life: 0.5 + hash( k, 3 ) * 0.3, kind: 'lump', r } );
				}
				if ( ! still ) {
					scene.ring = { x: event.x, s: event.s, r: Math.round( event.was / 2 ) + 3, life: 0.1 };
				}
			}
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
// They are drawn at least `least` CSS pixels tall, however few CSS pixels an art pixel is, and never under twice size.
export const GLYPH = { least: 14 };
let glyphScale = 2;

/** @return {number} The scale signs are drawn at where one art pixel is this many CSS pixels. */
export function glyphFor( pixel ) {
	return Math.max( 2, Math.ceil( GLYPH.least / ( 5 * pixel ) ) );
}

/*
 * Where each kind of sign stands, in art pixels: how far up the screen from its gate the foot of its post is, and how
 * tall its post. A bridge's sign stands on the bridge, at its near lip.
 */
export const SIGN_AT = { gap: { lift: 4, post: 4, most: true }, fence: { lift: 6, post: 4, most: false }, crevasse: { lift: 2, post: 0, most: true }, pickup: { lift: 7, post: 1, most: false } };

/**
 * @return {number} How far up the slope from where a ball meets a gate its whole sign reaches, outline and all, in art
 * pixels: it is all on the screen only once that much more slope shows.
 */
export function signReach( kind, scale ) {
	const { lift, post, most } = SIGN_AT[ kind ];
	const board = 7 * scale + 4;
	// The board's point below it, or its roof above, and the outline.
	return lift + post + board + ( most ? 4 + 1 : 4 + 2 );
}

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
	const s = glyphScale;
	const digits = String( size ).length;
	const width = 2 + 5 * s + s + digits * 4 * s - s + 2 * s + 7 * s + 2;
	const height = 7 * s + 4;
	const point = 4;
	// Never off the side of the screen: a board near an edge slides in along its post.
	const x = Math.max( 2, Math.min( ctx.canvas.width - width - 2, Math.round( cx - width / 2 ) ) );
	const y = Math.round( bottom - post - height - ( most ? point : 0 ) );
	const mid = Math.max( x + point + 2, Math.min( x + width - point - 3, Math.round( cx ) ) );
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

/** Fills a polygon, row by row, with no anti-aliasing. */
function polygon( ctx, points, fill ) {
	ctx.fillStyle = fill;
	const top = Math.floor( Math.min( ...points.map( ( [ , py ] ) => py ) ) );
	const bottom = Math.ceil( Math.max( ...points.map( ( [ , py ] ) => py ) ) );
	for ( let row = top; row <= bottom; row++ ) {
		const y = row + 0.5;
		const cuts = [];
		points.forEach( ( [ ax, ay ], index ) => {
			const [ bx, by ] = points[ ( index + 1 ) % points.length ];
			if ( ( ay <= y && by > y ) || ( by <= y && ay > y ) ) {
				cuts.push( ax + ( ( y - ay ) / ( by - ay ) ) * ( bx - ax ) );
			}
		} );
		cuts.sort( ( a, b ) => a - b );
		for ( let k = 0; k + 1 < cuts.length; k += 2 ) {
			const left = Math.round( cuts[ k ] );
			const right = Math.round( cuts[ k + 1 ] );
			if ( right > left ) {
				ctx.fillRect( left, row, right - left, 1 );
			}
		}
	}
}

/**
 * A fir, seen from the front as a cartoon is: three tiers of branches with snow along each, on a short trunk. Its
 * trunk stands where it stops a ball.
 */
function pine( ctx, palette, x, y, radius, outline ) {
	const base = y + Math.round( radius * 0.5 );
	const tier = Math.round( radius * 0.95 );
	disc( ctx, x + 3, base + 1, Math.round( radius * 0.8 ), dither( ctx, palette.ink, 8 ) );
	const tiers = [ 0, 1, 2 ].map( ( k ) => {
		const half = radius - k * radius * 0.28;
		const bottom = base - 2 - k * Math.round( tier * 0.75 );
		return [ [ x - half, bottom ], [ x + half + 1, bottom ], [ x + 0.5, bottom - tier - 2 ] ];
	} );
	if ( outline ) {
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x - 2, base - 3, 5, 5 );
		tiers.forEach( ( points ) => polygon( ctx, points.map( ( [ px, py ], index ) => [ px + ( index === 0 ? -1 : index === 1 ? 1 : 0 ), py + ( index === 2 ? -1 : 1 ) ] ), palette.ink ) );
	}
	ctx.fillStyle = palette.voltDeep;
	ctx.fillRect( x - 1, base - 2, 3, 3 );
	tiers.forEach( ( points ) => {
		polygon( ctx, points, palette.mossDeep );
		// The side towards the moon is lighter, and snow lies along the branches.
		polygon( ctx, [ points[ 0 ], [ x + 0.5, points[ 0 ][ 1 ] ], points[ 2 ] ], dither( ctx, palette.moss, 7 ) );
		const [ [ lx, ly ], , [ tx, ty ] ] = points;
		ctx.fillStyle = palette.paper;
		for ( let k = 1; k < 5; k++ ) {
			const share = k / 5;
			ctx.fillRect( Math.round( tx + ( lx - tx ) * share ), Math.round( ty + ( ly - ty ) * share ), 2, 1 );
		}
		ctx.fillRect( Math.round( lx ) + 1, Math.round( ly ) - 1, Math.max( 1, Math.round( ( x - lx ) * 0.6 ) ), 1 );
	} );
}

/** A rock: flat-sided and faceted, lit from the top left, with a cap of snow. */
function boulder( ctx, palette, x, y, r, outline = true, seed = 0 ) {
	const corners = [ 0, 1, 2, 3, 4, 5 ].map( ( k ) => {
		const a = ( k / 6 ) * Math.PI * 2 + 0.3 + hash( seed, k ) * 0.5;
		const reach = r * ( 0.85 + hash( k, seed + 7 ) * 0.25 );
		return [ a, reach ];
	} );
	const at = ( grow ) => corners.map( ( [ a, reach ] ) => [ x + Math.cos( a ) * ( reach + grow ), y + Math.sin( a ) * ( reach + grow ) ] );
	polygon( ctx, at( 0 ).map( ( [ px, py ] ) => [ px + 2, py + 2 ] ), dither( ctx, palette.ink, 8 ) );
	if ( outline ) {
		polygon( ctx, at( 1.2 ), palette.ink );
	}
	const points = at( 0 );
	polygon( ctx, points, palette.haze );
	// The faces turned away from the moon, and the snow on top.
	polygon( ctx, [ [ x, y ], ...points.filter( ( [ , py ], index ) => Math.sin( corners[ index ][ 0 ] ) > -0.2 ) ], palette.dusk );
	polygon( ctx, [ [ x + 1, y - r * 0.2 ], ...points.filter( ( [ , py ], index ) => Math.sin( corners[ index ][ 0 ] ) < -0.3 ) ], palette.paper );
}

/**
 * The ball, and everything it has rolled up: a lumpy, turning snowball over its own shadow, bristling with what it
 * has caught. Whatever is round the edge of it sticks out, feet in and head out, turned to point away from the
 * middle; whatever is on top is half buried in the snow.
 *
 * @param {Object} options
 */
export function drawBall( ctx, palette, legend, { x, y, radius, roll, stuck = [], time = 0, still = false, cracked = false, dim = false, shadow = true } ) {
	const R = Math.max( 2, Math.round( radius ) );
	const big = R >= 13;
	if ( shadow ) {
		disc( ctx, x + 2 + Math.floor( R / 12 ), y + 3 + Math.floor( R / 10 ), R, dither( ctx, palette.ink, 9 ) );
	}
	const placed = stuck.slice( -16 ).map( ( item ) => {
		const a = Math.PI + ( roll - item.turn );
		const depth = Math.sin( a );
		const dy = Math.cos( a ) * R;
		const reach = Math.sqrt( Math.max( 0, R * R - dy * dy ) );
		let px = item.across * reach;
		let py = dy;
		if ( depth < 0.35 ) {
			// Round the edge, or behind: it sticks out of the outline, pointing away from the middle.
			const length = Math.hypot( px, py ) || 1;
			const dx = length > 0.5 ? px / length : Math.sign( item.across ) || 1;
			const dz = length > 0.5 ? py / length : 0;
			const quarter = Math.abs( dx ) > Math.abs( dz ) ? ( dx > 0 ? 1 : 3 ) : dz > 0 ? 2 : 0;
			return { item, depth, rim: true, quarter, x: x + dx * R, y: y + dz * R };
		}
		px *= 0.8;
		py *= 0.8;
		return { item, depth, rim: false, quarter: 0, x: x + px, y: y + py };
	} );
	const draw = ( each ) => {
		const frames = big ? PICTURES[ each.item.kind ] : STUCK[ each.item.kind ];
		const frame = turn( frames[ still ? 0 : Math.floor( time * 5 + each.item.wave ) % 2 ], each.quarter );
		const w = frame[ 0 ].length;
		const h = frame.length;
		// Half in: the feet end of the picture sits on the outline.
		const out = each.rim ? 0.45 : 0;
		const ox = each.quarter === 1 ? w * out : each.quarter === 3 ? -w * out : 0;
		const oy = each.quarter === 2 ? h * out : each.quarter === 0 && each.rim ? -h * out : 0;
		const left = Math.round( each.x + ox - w / 2 );
		const top = Math.round( each.y + oy - h / 2 );
		sprite( ctx, frame, legend, left, top, 1 );
		if ( ! each.rim ) {
			// Half buried: snow packed over the lower half.
			const collar = Math.max( 2, Math.round( h / 3 ) );
			ctx.fillStyle = palette.paper;
			ctx.fillRect( left - 1, top + h - collar, w + 2, collar );
			ctx.fillStyle = palette.mist;
			ctx.fillRect( left, top + h - collar, w, 1 );
		}
	};
	placed.filter( ( each ) => each.depth < 0 ).forEach( draw );
	// A lumpy outline, the lumps turning as it rolls.
	disc( ctx, x, y, R + 1, palette.ink );
	const lumps = Math.max( 4, Math.round( R / 3 ) );
	for ( let k = 0; k < lumps; k++ ) {
		const a = ( k / lumps ) * Math.PI * 2 + roll * 0.15 + hash( k, R ) * 0.5;
		const bump = Math.max( 1, Math.round( R / 9 ) );
		disc( ctx, Math.round( x + Math.cos( a ) * R ), Math.round( y + Math.sin( a ) * R ), bump + 1, palette.ink );
	}
	for ( let k = 0; k < lumps; k++ ) {
		const a = ( k / lumps ) * Math.PI * 2 + roll * 0.15 + hash( k, R ) * 0.5;
		const bump = Math.max( 1, Math.round( R / 9 ) );
		disc( ctx, Math.round( x + Math.cos( a ) * R ), Math.round( y + Math.sin( a ) * R ), bump, palette.mist );
	}
	disc( ctx, x, y, R, palette.mist );
	disc( ctx, x - Math.round( R * 0.12 ), y - Math.round( R * 0.12 ), Math.max( 1, Math.round( R * 0.9 ) ), dither( ctx, palette.paper, 9 ) );
	disc( ctx, x - Math.round( R * 0.25 ), y - Math.round( R * 0.25 ), Math.max( 1, Math.round( R * 0.66 ) ), palette.paper );
	// Bands of packed snow that sweep across as it rolls.
	ctx.fillStyle = dither( ctx, palette.haze, 8 );
	for ( let k = 0; k < 2; k++ ) {
		const a = roll + k * Math.PI;
		if ( Math.sin( a ) <= 0.2 ) {
			continue;
		}
		const dy = Math.round( Math.cos( a ) * R * 0.85 );
		const half = Math.round( Math.sqrt( Math.max( 0, R * R - dy * dy ) ) * 0.8 );
		for ( let dx = -half; dx <= half; dx++ ) {
			const sag = Math.round( ( ( dx * dx ) / Math.max( 1, R ) ) * 0.25 );
			ctx.fillRect( x + dx, y + dy + sag, 1, 1 );
		}
	}
	// Clumps of snow that turn with it, bigger on a bigger ball.
	const clump = R > 20 ? [ 3, 2 ] : R > 9 ? [ 2, 1 ] : [ 1, 1 ];
	for ( let k = 0; k < 9; k++ ) {
		const a = roll + k * 0.7;
		if ( Math.sin( a ) <= 0.15 ) {
			continue;
		}
		const dy = Math.cos( a ) * R * 0.8;
		const across = ( hash( k, 5 ) - 0.5 ) * 1.6;
		const dx = across * Math.sqrt( Math.max( 0, R * R - dy * dy ) ) * 0.8;
		ctx.fillStyle = k % 3 ? palette.haze : palette.mist;
		ctx.fillRect( Math.round( x + dx ), Math.round( y + dy ), clump[ 0 ], clump[ 1 ] );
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
		disc( ctx, x, y, R + 1, dither( ctx, palette.night, 8 ) );
	}
	placed.filter( ( each ) => each.depth >= 0 ).forEach( draw );
}

/**
 * Fills the stage-row spans of an ellipse of the slope with a style, the pattern fixed to the slope. Its edge may be
 * drifted, by up to `drift` units a row, and only the rows that `rows` picks, by how far up the ellipse each is from
 * -1 to 1, may be drawn.
 */
function ellipse( ctx, layout, at, part, style, off, drift = 0, rows = null ) {
	const cx = layout.ox + part.x;
	const top = layout.y( part.s + part.ry, at );
	const bottom = layout.y( part.s - part.ry, at );
	ctx.fillStyle = style;
	for ( let y = Math.max( 0, top ); y <= Math.min( layout.height, bottom ); y++ ) {
		const s = layout.ballY - y + at;
		const ds = ( s - part.s ) / part.ry;
		if ( Math.abs( ds ) > 1 || ( rows && ! rows( ds ) ) ) {
			continue;
		}
		const wobble = drift ? Math.round( ( hash( part.id, Math.round( s / 3 ) ) - 0.5 ) * drift * 2 ) : 0;
		const half = Math.round( part.rx * Math.sqrt( 1 - ds * ds ) ) + wobble;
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
export function drawScene( ctx, { view, layout, palette, scene, time, still, thumb = false, ending = null, aiming = false } ) {
	const legend = legendOf( palette );
	const { ball, plan } = view;
	// The camera follows the front of the ball, so a big ball sees as far ahead of where it will first touch a gate as a
	// small one does: the ball's middle sits its radius below layout.ballY.
	const at = ball.s + ball.size / 2;
	const middle = layout.ballY + Math.round( ball.size / 2 );
	glyphScale = glyphFor( layout.pixel || 2 );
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

	// The packed slope, plain and quiet, with each zone's own marks on it, fixed to the slope as it goes by: glints on
	// the open upper slope, a darker floor in the forest, pebbles in the rocky pass, and streaks on the final descent
	// that lengthen with speed.
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( -8, -8, width + 16, height + 16 );
	if ( view.zone === 1 ) {
		ctx.translate( 0, off );
		ctx.fillStyle = dither( ctx, palette.night, 6 );
		ctx.fillRect( ox, -8 - off, W, height + 16 );
		ctx.translate( 0, -off );
	}
	for ( let s = Math.floor( bottom / 6 ) * 6; s < top; s += 6 ) {
		const x = X( Math.floor( hash( s, 3 ) * W ) );
		const y = Y( s );
		const roll = hash( s, 4 );
		if ( view.zone === 2 && roll < 0.6 ) {
			ctx.fillStyle = roll < 0.3 ? palette.haze : palette.night;
			ctx.fillRect( x, y, 2, 1 );
		} else if ( view.zone === 3 && roll < 0.45 ) {
			ctx.fillStyle = palette.ultraDeep;
			ctx.fillRect( x, y - Math.round( ball.speed / 12 ), 1, 3 + Math.round( ball.speed / 12 ) );
		} else if ( roll < ( view.zone === 0 ? 0.55 : 0.25 ) ) {
			ctx.fillStyle = palette.mist;
			ctx.fillRect( x, y, 1, 1 );
		}
	}

	// The village's lights, warm at the top of the screen as it comes near.
	if ( view.finish - at < 700 && view.finish - at > -100 ) {
		const glow = Math.max( 1, Math.min( 5, Math.round( ( 700 - ( view.finish - at ) ) / 140 ) ) );
		ctx.fillStyle = dither( ctx, palette.voltDeep, glow );
		ctx.fillRect( ox, layout.top, W, 26 );
		ctx.fillStyle = dither( ctx, palette.voltDeep, Math.max( 1, glow - 2 ) );
		ctx.fillRect( ox, layout.top + 26, W, 20 );
	}

	const parts = near( plan, bottom - 30, top + 30 );
	const surfaces = parts.filter( ( part ) => part.type === 'surface' );
	ctx.translate( 0, off );
	for ( const kind of [ 'powder', 'deep', 'ice', 'bare' ] ) {
		for ( const part of surfaces.filter( ( each ) => each.kind === kind ) ) {
			if ( kind === 'powder' ) {
				// Heaped snow: drifted edges, a bright crest along the top and a shaded foot.
				ellipse( ctx, layout, at, part, palette.mist, off, 2 );
				ellipse( ctx, layout, at, { ...part, rx: part.rx - 2, ry: part.ry - 2 }, dither( ctx, palette.paper, 11 ), off, 2 );
				ellipse( ctx, layout, at, { ...part, rx: part.rx - 3, ry: part.ry - 1 }, palette.paper, off, 2, ( ds ) => ds > 0.82 );
				ellipse( ctx, layout, at, part, dither( ctx, palette.haze, 7 ), off, 2, ( ds ) => ds < -0.86 );
			} else if ( kind === 'deep' ) {
				// Deep powder: solid paper, heaped high, ringed in ice so it reads apart from plain powder.
				ellipse( ctx, layout, at, { ...part, rx: part.rx + 2, ry: part.ry + 2 }, palette.ice, off, 1 );
				ellipse( ctx, layout, at, part, palette.paper, off, 1 );
				ellipse( ctx, layout, at, part, dither( ctx, palette.mist, 5 ), off, 1, ( ds ) => ds < -0.7 );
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
			if ( part.kind === 'deep' ) {
				// Snowflakes on it, in ink, so it stands apart in any look.
				if ( k % 2 === 0 ) {
					ctx.fillStyle = palette.ice;
					ctx.fillRect( px - 1, py, 3, 1 );
					ctx.fillRect( px, py - 1, 1, 3 );
					ctx.fillRect( px - 1, py - 1, 1, 1 );
					ctx.fillRect( px + 1, py + 1, 1, 1 );
				}
			} else if ( part.kind === 'powder' ) {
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
			} else if ( k % 2 ) {
				// Tufts of dead grass and stones poking through.
				ctx.fillStyle = palette.mossDeep;
				ctx.fillRect( px, py, 1, 2 );
				ctx.fillRect( px - 1, py - 1, 1, 1 );
				ctx.fillRect( px + 1, py - 1, 1, 1 );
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
		if ( mark.low || was.low || mark.fresh ) {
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
	// Snow pushed up along both sides of it, so it reads as a groove on any ground.
	ctx.fillStyle = palette.mist;
	for ( let index = 1; index < scene.trail.length; index++ ) {
		const mark = scene.trail[ index ];
		const was = scene.trail[ index - 1 ];
		if ( mark.low || was.low || mark.fresh ) {
			continue;
		}
		const y0 = Y( mark.s );
		const y1 = Y( was.s );
		if ( y1 < -2 || y0 > height + 2 ) {
			continue;
		}
		const half = Math.max( 1, Math.round( mark.w * 0.4 ) );
		ctx.fillRect( X( mark.x ) - half - 1, y0, 1, Math.max( 1, y1 - y0 ) );
		ctx.fillRect( X( mark.x ) + half, y0, 1, Math.max( 1, y1 - y0 ) );
	}

	// The banks, deep snow under pines, beyond the course.
	ctx.fillStyle = palette.night;
	ctx.fillRect( -8, -8, ox + COURSE.bank + 8, height + 16 );
	ctx.fillRect( ox + W - COURSE.bank, -8, width - ox - W + COURSE.bank + 8, height + 16 );
	ctx.fillStyle = dither( ctx, palette.dusk, 6 );
	ctx.fillRect( ox + COURSE.bank - 3, -8, 3, height + 16 );
	ctx.fillRect( ox + W - COURSE.bank, -8, 3, height + 16 );
	// In the rocky pass the banks are scree; elsewhere pines, thicker in the forest.
	const every = view.zone === 1 ? 16 : 22;
	for ( let s = Math.floor( bottom / every ) * every; s < top; s += every ) {
		for ( const side of [ 0, 1 ] ) {
			const x = side ? W + 2 + hash( s, 9 ) * 8 : -2 - hash( s, 8 ) * 8;
			const y = Y( s + hash( s, side ) * 10 );
			if ( view.zone === 2 ) {
				boulder( ctx, palette, X( x ), y, 6 + Math.round( hash( s, side + 4 ) * 4 ), false, s + side );
			} else {
				pine( ctx, palette, X( x ), y, 8, false );
			}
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
			// A ball near what it holds, or over, sees it crack.
			if ( ball.size > part.most - 6 ) {
				ctx.fillStyle = palette.ink;
				for ( let k = 0; k < 3; k++ ) {
					const cx0 = bx0 + Math.round( ( ( k + 1 ) * ( bx1 - bx0 ) ) / 4 );
					for ( let row = 0; row < y1 - y0; row += 2 ) {
						ctx.fillRect( cx0 + ( ( row / 2 + k ) % 2 ), y0 + row, 1, 2 );
					}
				}
			}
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
		// Its shadow falls beyond it, where it drops away.
		ctx.fillStyle = dither( ctx, palette.ink, 8 );
		ctx.fillRect( x0 + 2, y0 - 6, part.w, 6 );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x0 - 3, y0 - 1, part.w + 6, y1 - y0 + 2 );
		ctx.fillStyle = palette.haze;
		ctx.fillRect( x0 - 2, y0, 2, y1 - y0 );
		ctx.fillRect( x0 + part.w, y0, 2, y1 - y0 );
		ctx.fillStyle = palette.mist;
		ctx.fillRect( x0, y0, part.w, y1 - y0 );
		// The bright lip it takes off from.
		ctx.fillStyle = palette.paper;
		ctx.fillRect( x0 - 2, y0, part.w + 4, 2 );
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
			boulder( ctx, palette, X( part.x ), y, part.r, true, part.id );
		} else if ( part.type === 'tree' ) {
			pine( ctx, palette, X( part.x ), y, THINGS.tree.drawn, true );
		} else {
			const state = view.taken.get( part.id );
			if ( state === 'got' ) {
				continue;
			}
			// One that was knocked over lies where it was when the ball hit it.
			const x = X( state === 'fell' ? view.fellAt?.get( part.id ) ?? pickupX( part, view.time ) : pickupX( part, view.time ) );
			if ( state === 'fell' ) {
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
	// Each verdict by the same rule the gate goes by.
	const size = ball.size;
	scene.signs = [];
	const signed = ( part, rect ) => scene.signs.push( { type: part.type, id: part.id, ...rect, most: part.type === 'gap' || part.type === 'crevasse' } );
	for ( const part of parts ) {
		if ( part.type === 'gap' ) {
			const y = Y( part.s );
			// A dotted line across the opening, as wide as the biggest ball that fits, and a tall pole with a flag at
			// each side of it.
			ctx.fillStyle = palette.paper;
			for ( let x = X( part.x0 ) + 1; x < X( part.x1 ); x += 3 ) {
				ctx.fillRect( x, y, 2, 1 );
			}
			for ( const edge of [ part.x0, part.x1 ] ) {
				const px = X( edge ) - ( edge === part.x0 ? 0 : 1 );
				ctx.fillStyle = palette.ink;
				ctx.fillRect( px - 1, y - 13, 4, 15 );
				ctx.fillRect( px + ( edge === part.x0 ? 2 : -5 ), y - 13, 5, 6 );
				ctx.fillStyle = palette.paper;
				ctx.fillRect( px, y - 12, 2, 13 );
				ctx.fillStyle = palette.hot;
				ctx.fillRect( px + ( edge === part.x0 ? 2 : -4 ), y - 12, 4, 4 );
			}
			signed( part, sign( ctx, palette, X( ( part.x0 + part.x1 ) / 2 ), y - SIGN_AT.gap.lift, part.size, true, passes( true, size, part.size ), SIGN_AT.gap.post ) );
		} else if ( part.type === 'fence' && view.taken.get( part.id ) !== 'smashed' ) {
			signed( part, sign( ctx, palette, X( ( Math.max( part.x0, 20 ) + Math.min( part.x1, W - 20 ) ) / 2 ), Y( part.s ) - SIGN_AT.fence.lift, part.least, false, passes( false, size, part.least ), SIGN_AT.fence.post ) );
		} else if ( part.type === 'crevasse' && view.taken.get( part.id ) !== 'collapsed' ) {
			signed( part, sign( ctx, palette, X( ( part.x0 + part.x1 ) / 2 ), Y( part.s ) - SIGN_AT.crevasse.lift, part.most, true, passes( true, size, part.most ), SIGN_AT.crevasse.post ) );
		} else if ( part.type === 'pickup' && ! view.taken.has( part.id ) ) {
			const least = THINGS.pickups[ part.kind ].least;
			signed( part, sign( ctx, palette, X( pickupX( part, view.time ) ), Y( part.s ) - SIGN_AT.pickup.lift, least, false, passes( false, size, least ), SIGN_AT.pickup.post ) );
		} else if ( part.type === 'fork' ) {
			drawFork( ctx, palette, X( part.x ), Y( part.s ), part.easy );
		}
	}

	// The ball: in the air it rises over its shadow; in a gully it is down and in shade.
	const cx = X( ball.x );
	let cy = middle;
	let radius = ball.size / 2;
	// The chunks knocked off, rolled away on their own.
	for ( const chunk of scene.chunks ) {
		disc( ctx, X( chunk.x ) + 1, Y( chunk.s ) + 1, chunk.r, dither( ctx, palette.ink, 8 ) );
		disc( ctx, X( chunk.x ), Y( chunk.s ), chunk.r + 1, palette.ink );
		disc( ctx, X( chunk.x ), Y( chunk.s ), chunk.r, palette.mist );
		ctx.fillStyle = palette.paper;
		ctx.fillRect( X( chunk.x ) - 1, Y( chunk.s ) - 1 - Math.round( Math.cos( chunk.roll ) * chunk.r * 0.4 ), 1, 1 );
	}
	// The chunk a knock threw off, waiting to be rolled back up, with a glint on it.
	if ( ball.loose ) {
		const lx = X( ball.loose.x );
		const ly = Y( ball.loose.s );
		const lr = Math.round( ball.loose.r );
		disc( ctx, lx + 1, ly + 2, lr, dither( ctx, palette.ink, 8 ) );
		disc( ctx, lx, ly, lr + 1, palette.ink );
		disc( ctx, lx, ly, lr, palette.paper );
		if ( still || Math.floor( time * 6 ) % 2 ) {
			ctx.fillStyle = palette.ice;
			ctx.fillRect( lx - 1, ly - lr - 3, 3, 1 );
			ctx.fillRect( lx, ly - lr - 4, 1, 3 );
		}
	}
	const airborne = ball.air > 0;
	if ( airborne ) {
		// Up off the ramp, well clear of its shadow on the snow.
		const share = 1 - ball.air / THINGS.ramp.air;
		const lift = Math.round( Math.sin( Math.PI * share ) * ( 10 + ball.size * 0.4 ) );
		disc( ctx, cx + 1, cy + 2, Math.round( radius * 0.9 ), dither( ctx, palette.ink, 9 ) );
		cy -= lift;
		radius *= 1 + lift / 60;
	}
	drawBall( ctx, palette, legend, { x: cx, y: cy, radius, roll: ball.roll, stuck: view.stuck, time: view.time, still, cracked: ball.size < BALL.fragile, dim: ball.fall > 0, shadow: ! airborne } );
	if ( scene.ring && ! still ) {
		// The snow thrown off a knock, as a ring round the ball for a moment.
		const ringR = scene.ring.r + 2;
		ctx.fillStyle = palette.paper;
		for ( let k = 0; k < 24; k++ ) {
			const a = ( k / 24 ) * Math.PI * 2;
			ctx.fillRect( Math.round( cx + Math.cos( a ) * ringR ), Math.round( cy + Math.sin( a ) * ringR ), 2, 2 );
		}
	}
	if ( ending && ending.share >= 1 ) {
		drawTopping( ctx, palette, legend, { ending, x: cx, y: cy, radius, time, still } );
	}

	// Snow thrown up.
	for ( const bit of scene.bits ) {
		if ( bit.kind === 'lump' ) {
			disc( ctx, X( bit.x ), Y( bit.s ), bit.r + 1, palette.ink );
			disc( ctx, X( bit.x ), Y( bit.s ), bit.r, palette.paper );
			continue;
		}
		const size = bit.kind === 'snow' ? 1 : bit.kind === 'spray' ? bit.size : 2;
		ctx.fillStyle = bit.kind === 'wood' ? palette.voltDeep : bit.kind === 'bright' ? palette.ice : bit.life > 0.2 ? palette.paper : palette.mist;
		ctx.fillRect( X( bit.x ), Y( bit.s ), size, size );
	}

	// The avalanche, coming up from behind.
	if ( view.avalanche && ( ! view.over || view.ended === 'buried' ) ) {
		drawAvalanche( ctx, palette, { y: middle + Math.round( view.avalanche.gap ), layout, time, still, gap: view.avalanche.gap } );
	}

	// Where the thumb is steering to, under the ball and clear of what sticks out of it, while a thumb or a key steers.
	if ( aiming && ! view.over && ! ending ) {
		const mark = X( view.target );
		const my = middle + Math.round( ball.size / 2 ) + ( view.stuck.length && ball.size >= 26 ? 10 : 5 );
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
			ctx.fillRect( Math.min( tip, cx + side * gap ) - 1, middle - 4, 9, 9 );
			ctx.fillStyle = palette.hot;
			for ( let k = 0; k < 4; k++ ) {
				ctx.fillRect( tip - side * k, middle - k, 1, k * 2 + 1 );
			}
			ctx.fillRect( Math.min( tip - side * 3, cx + side * gap ), middle - 1, 4, 3 );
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
	// The risky side: two stars of powder, past the tip of its arrow.
	const star = x + ( easy === 'left' ? 16 : -16 );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( star - 2, y - 15, 5, 11 );
	ctx.fillStyle = palette.paper;
	for ( const sy of [ y - 12, y - 7 ] ) {
		ctx.fillRect( star - 1, sy, 3, 1 );
		ctx.fillRect( star, sy - 1, 1, 3 );
	}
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

/** A house: a wall with lit windows and a door, under a roof of snow with a ridge and a smoking chimney. */
function house( ctx, palette, x, y, w, h, faces = false, time = 0, still = false ) {
	const roof = Math.round( h * 0.55 );
	// The chimney, and its smoke drifting up the screen.
	const chimney = x + w - 9;
	ctx.fillStyle = palette.ink;
	ctx.fillRect( chimney - 1, y - 6, 6, 8 );
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( chimney, y - 5, 4, 6 );
	ctx.fillStyle = palette.paper;
	ctx.fillRect( chimney - 1, y - 6, 6, 1 );
	ctx.fillStyle = palette.mist;
	for ( let k = 0; k < 3; k++ ) {
		const rise = ( ( still ? k * 5 : time * 8 + k * 5 ) % 15 );
		disc( ctx, chimney + 2 + Math.round( Math.sin( rise * 0.4 + k ) * 2 ), y - 9 - Math.round( rise ), 1 + ( k % 2 ), palette.mist );
	}
	ctx.fillStyle = palette.ink;
	ctx.fillRect( x - 1, y - 1, w + 2, h + 2 );
	ctx.fillStyle = palette.paper;
	ctx.fillRect( x, y, w, roof );
	ctx.fillStyle = palette.mist;
	ctx.fillRect( x + 2, y + Math.round( roof / 2 ) - 1, w - 4, 1 );
	ctx.fillStyle = dither( ctx, palette.mist, 8 );
	ctx.fillRect( x, y + roof - 3, w, 3 );
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( x, y + roof, w, h - roof );
	// Warm windows, with someone cheering at each when there is something to cheer.
	for ( let wx = x + 3; wx < x + w - 7; wx += 10 ) {
		ctx.fillStyle = palette.ink;
		ctx.fillRect( wx - 1, y + roof + 2, 8, 7 );
		ctx.fillStyle = palette.volt;
		ctx.fillRect( wx, y + roof + 3, 6, 5 );
		if ( faces ) {
			const hop = still ? 0 : Math.floor( time * 6 + wx ) % 2;
			const top = y + roof + 4 - hop;
			ctx.fillStyle = palette.ink;
			ctx.fillRect( wx, top - 1, 1, 3 );
			ctx.fillRect( wx + 5, top - 1, 1, 3 );
			ctx.fillStyle = palette.hot;
			ctx.fillRect( wx + 2, top, 2, 1 );
			ctx.fillStyle = palette.mist;
			ctx.fillRect( wx + 2, top + 1, 2, 2 );
			ctx.fillStyle = palette.iceDeep;
			ctx.fillRect( wx + 1, top + 3, 4, 1 + hop );
		}
	}
}

/** A lamp post and the pool of warm light under it. */
function lamp( ctx, palette, x, y ) {
	disc( ctx, x, y + 2, 9, dither( ctx, palette.volt, 3 ) );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( x - 1, y - 12, 3, 14 );
	ctx.fillRect( x - 3, y - 15, 7, 5 );
	ctx.fillStyle = palette.volt;
	ctx.fillRect( x - 2, y - 14, 5, 3 );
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
	// A lit path up through the square, and lamps either side of it.
	ctx.fillStyle = dither( ctx, palette.voltDeep, 2 );
	ctx.fillRect( X( 76 ), Math.max( -8, Y( finish + 214 ) ), 28, square - Math.max( -8, Y( finish + 214 ) ) );
	lamp( ctx, palette, X( 66 ), Y( finish + 120 ) );
	lamp( ctx, palette, X( 114 ), Y( finish + 120 ) );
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
	// For the smallest ending the child hops, with a heart over them, when the ball stops at their boots.
	const hop = done && view.ending === 'pebble' && ! still ? Math.floor( time * 5 ) % 2 * 2 : 0;
	sprite( ctx, child, legend, X( 90 ) - 3, Y( finish + 190 ) - 4 - hop, 1 );
	if ( done && view.ending === 'pebble' ) {
		const hx = X( 90 ) - 3;
		const hy = Y( finish + 190 ) - 13 - hop;
		ctx.fillStyle = palette.ink;
		ctx.fillRect( hx - 1, hy - 1, 9, 7 );
		ctx.fillStyle = palette.hot;
		ctx.fillRect( hx, hy, 3, 2 );
		ctx.fillRect( hx + 4, hy, 3, 2 );
		ctx.fillRect( hx, hy + 2, 7, 1 );
		ctx.fillRect( hx + 1, hy + 3, 5, 1 );
		ctx.fillRect( hx + 3, hy + 4, 1, 1 );
	}
	if ( done && view.ending === 'door' ) {
		// Splinters of the door frame.
		ctx.fillStyle = palette.voltDeep;
		for ( let k = 0; k < 6; k++ ) {
			ctx.fillRect( X( 122 + hash( k, 1 ) * 22 ), Y( finish + 214 ) - 12 + Math.round( hash( k, 2 ) * 8 ), 2 + ( k % 2 ), 1 );
		}
	}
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

// What the ball on the title has rolled up already: a jumble of skiers, snowmen and a sledge.
const TITLE_STUCK = [ [ 'skier', 0.4, -0.6 ], [ 'snowman', 1.3, 0.55 ], [ 'skier', 2.2, 0.1 ], [ 'sledge', 3.4, -0.4 ], [ 'skier', 4.2, 0.65 ], [ 'snowman', 5.3, -0.2 ], [ 'skier', 2.9, -0.7 ] ];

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
		pine( ctx, palette, x0 + Math.round( px * w ), y0 + h - Math.round( ( ( ps + flow ) % 300 ) - 20 ), 10, true );
	}
	boulder( ctx, palette, x0 + Math.round( w * 0.72 ), y0 + Math.round( h * 0.22 ), 6 );
	const roll = still ? 0.6 : time * 3;
	drawBall( ctx, palette, legend, { x: bx, y: by, radius: r, roll, stuck: TITLE_STUCK.map( ( [ kind, turned, across ], index ) => ( { kind, turn: roll - turned, across, wave: index } ) ), time, still } );
	// The moon.
	disc( ctx, x0 + w - 18, y0 + 16, 8, palette.ink );
	disc( ctx, x0 + w - 18, y0 + 16, 7, palette.paper );
	disc( ctx, x0 + w - 15, y0 + 14, 6, palette.dusk );
	ctx.restore();
	return { x: x0 - 1, y: y0 - 1, width: w + 2, height: h + 2 };
}
