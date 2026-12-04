/**
 * Pocket Puzzle drawing. Everything is whole art pixels, colored by palette
 * role, with the light coming from the top left.
 *
 * The table is fitted into a box of art pixels and the result, a "fit",
 * converts table units to pixels. The physics never sees it.
 */

import { dither, sprite } from '../../design-system/pixel.js';
import { HEIGHT, POCKETS, RADIUS, WIDTH } from './physics.js';

/** Object ball looks, by ball number. Each has its own mark so they read without color. */
const BALLS = [
	null,
	{ color: 'hot', deep: 'hotDeep', mark: 'stripe' },
	{ color: 'ice', deep: 'iceDeep', mark: 'dot' },
	{ color: 'volt', deep: 'voltDeep', mark: 'ring' },
	{ color: 'haze', deep: 'dusk', mark: 'plus' },
	{ color: 'ultra', deep: 'ultraDeep', mark: 'pips' },
	{ color: 'mist', deep: 'haze', mark: 'slash' },
];

/**
 * Fits the table into a box.
 *
 * @param {{x: number, y: number, width: number, height: number}} box In art pixels.
 * @return {Object} ox, oy: the pixel at table (0, 0). unit: pixels per table unit.
 *                  rail: rail thickness. ball: ball radius in pixels.
 */
export function fitTable( box ) {
	const rail = box.width >= 150 && box.height >= 280 ? 7 : box.width >= 90 ? 5 : 3;
	const across = Math.max( 20, Math.min( box.width - 2 * rail - 2, Math.floor( ( box.height - 2 * rail - 2 ) / 2 ) ) );
	const unit = across / WIDTH;
	return {
		ox: box.x + Math.floor( ( box.width - across ) / 2 ),
		oy: box.y + Math.floor( ( box.height - across * 2 ) / 2 ),
		unit,
		across,
		down: across * 2,
		rail,
		ball: Math.max( 2, Math.round( RADIUS * unit ) ),
	};
}

/** @return {number} Table x in art pixels. */
export const toX = ( fit, x ) => fit.ox + Math.round( x * fit.unit );
/** @return {number} Table y in art pixels. */
export const toY = ( fit, y ) => fit.oy + Math.round( y * fit.unit );

/**
 * A hard-edged circle an odd number of pixels across, so it has a center pixel
 * for marks to sit on.
 */
function orb( ctx, cx, cy, radius, fill ) {
	ctx.fillStyle = fill;
	const reach = ( radius + 0.5 ) * ( radius + 0.5 );
	for ( let row = -radius; row <= radius; row++ ) {
		const half = Math.floor( Math.sqrt( reach - row * row ) );
		ctx.fillRect( cx - half, cy + row, half * 2 + 1, 1 );
	}
}

// The outline of the same circle, one pixel thick, with gaps: a "ghost" ball.
function orbOutline( ctx, cx, cy, radius, fill ) {
	ctx.fillStyle = fill;
	const reach = ( radius + 0.5 ) * ( radius + 0.5 );
	let above = -1;
	for ( let row = -radius; row <= radius; row++ ) {
		const half = Math.floor( Math.sqrt( reach - row * row ) );
		const next = row < radius ? Math.floor( Math.sqrt( reach - ( row + 1 ) * ( row + 1 ) ) ) : -1;
		const inner = Math.min( above, next );
		if ( inner < 0 ) {
			ctx.fillRect( cx - half, cy + row, half * 2 + 1, 1 );
		} else {
			const edge = Math.max( 1, half - inner );
			ctx.fillRect( cx - half, cy + row, edge, 1 );
			ctx.fillRect( cx + half - edge + 1, cy + row, edge, 1 );
		}
		above = half;
	}
}

function ellipse( ctx, cx, cy, radiusX, radiusY, fill ) {
	ctx.fillStyle = fill;
	for ( let row = -radiusY; row <= radiusY; row++ ) {
		const half = Math.round( radiusX * Math.sqrt( 1 - ( row * row ) / ( radiusY * radiusY ) ) );
		if ( half > 0 ) {
			ctx.fillRect( cx - half, cy + row, half * 2, 1 );
		}
	}
}

/**
 * Paints the lamp-lit room and the empty table.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width  Canvas width.
 * @param {number} height Canvas height.
 * @param {Object} fit    From fitTable().
 * @param {Object} p      Palette.
 * @param {number} cord   How far the lamp's cord runs up from its shade, in art pixels. 0 for no lamp.
 */
export function paintTable( ctx, width, height, fit, p, cord = 0 ) {
	const { ox, oy, across, down, rail } = fit;
	const centerX = ox + across / 2;
	const centerY = oy + down / 2;

	// The room: dark, with a dithered pool of lamp light around the table.
	ctx.fillStyle = p.void;
	ctx.fillRect( 0, 0, width, height );
	const glow = Math.round( across * 0.2 );
	ellipse( ctx, centerX, centerY, across / 2 + rail + glow * 2, down / 2 + rail + glow * 2, dither( ctx, p.night, 5 ) );
	ellipse( ctx, centerX, centerY, across / 2 + rail + glow * 1.4, down / 2 + rail + glow * 1.4, dither( ctx, p.night, 10 ) );
	ellipse( ctx, centerX, centerY, across / 2 + rail + glow * 0.8, down / 2 + rail + glow * 0.8, p.night );
	ellipse( ctx, centerX, centerY, across / 2 + rail + glow * 0.4, down / 2 + rail + glow * 0.3, dither( ctx, p.dusk, 6 ) );

	// Rails: an ink edge, wood, and a lit top and left side.
	const left = ox - rail;
	const top = oy - rail;
	const fullWidth = across + rail * 2;
	const fullHeight = down + rail * 2;
	ctx.fillStyle = p.ink;
	ctx.fillRect( left - 1, top - 1, fullWidth + 2, fullHeight + 3 );
	ctx.fillStyle = p.voltDeep;
	ctx.fillRect( left, top, fullWidth, fullHeight );
	if ( rail >= 5 ) {
		ctx.fillStyle = dither( ctx, p.volt, 6 );
		ctx.fillRect( left, top, fullWidth, 2 );
		ctx.fillRect( left, top, 2, fullHeight );
		ctx.fillStyle = dither( ctx, p.ink, 6 );
		ctx.fillRect( left, top + fullHeight - 2, fullWidth, 2 );
		ctx.fillRect( left + fullWidth - 2, top, 2, fullHeight );
		// Sights along the rails, as on a real table.
		ctx.fillStyle = p.volt;
		const middle = Math.floor( rail / 2 ) - 1;
		for ( const part of [ 0.25, 0.5, 0.75 ] ) {
			ctx.fillRect( ox + Math.round( across * part ), top + middle, 1, 1 );
			ctx.fillRect( ox + Math.round( across * part ), oy + down + middle + 1, 1, 1 );
		}
		for ( const part of [ 0.125, 0.25, 0.375, 0.625, 0.75, 0.875 ] ) {
			ctx.fillRect( left + middle, oy + Math.round( down * part ), 1, 1 );
			ctx.fillRect( ox + across + middle + 1, oy + Math.round( down * part ), 1, 1 );
		}
	}

	// Cushions: a dark lip between the wood and the cloth.
	const lip = rail >= 5 ? 2 : 1;
	ctx.fillStyle = p.ink;
	ctx.fillRect( ox - lip - 1, oy - lip - 1, across + lip * 2 + 2, down + lip * 2 + 2 );
	ctx.fillStyle = p.mossDeep;
	ctx.fillRect( ox - lip, oy - lip, across + lip * 2, down + lip * 2 );
	ctx.fillStyle = dither( ctx, p.ink, 7 );
	ctx.fillRect( ox - lip, oy - lip, across + lip * 2, down + lip * 2 );

	// Cloth: flat under the lamp, so lines and balls read, falling off in dithered bands toward the rails.
	ctx.fillStyle = p.mossDeep;
	ctx.fillRect( ox, oy, across, down );
	ctx.save();
	ctx.beginPath();
	ctx.rect( ox, oy, across, down );
	ctx.clip();
	ctx.fillStyle = dither( ctx, p.ink, 5 );
	ctx.fillRect( ox, oy, across, down );
	[ [ 0.74, 3 ], [ 0.66, 1 ], [ 0.6, 0 ] ].forEach( ( [ part, level ] ) => {
		ellipse( ctx, Math.round( centerX ), Math.round( centerY ), Math.round( across * part * 1.25 ), Math.round( down * part ), p.mossDeep );
		if ( level ) {
			ellipse( ctx, Math.round( centerX ), Math.round( centerY ), Math.round( across * part * 1.25 ), Math.round( down * part ), dither( ctx, p.ink, level ) );
		}
	} );
	ctx.restore();

	// Pockets: a brass rim around a hole.
	for ( const pocket of POCKETS ) {
		const px = toX( fit, pocket.x );
		const py = toY( fit, pocket.y );
		const hole = holeRadius( fit, pocket );
		orb( ctx, px, py, hole + 2, p.ink );
		orb( ctx, px, py, hole + 1, p.voltDeep );
		orb( ctx, px - 1, py - 1, hole, p.volt );
		orb( ctx, px, py, hole, p.ink );
	}

	// The lamp: a shade on a cord, hanging over the head of the table.
	if ( cord > 0 ) {
		const lampX = Math.round( centerX );
		const base = top - 5;
		ctx.fillStyle = p.haze;
		ctx.fillRect( lampX, base - 8 - cord, 1, cord );
		for ( let row = 0; row < 7; row++ ) {
			const half = 5 + row;
			ctx.fillStyle = p.ink;
			ctx.fillRect( lampX - half - 1, base - 8 + row, half * 2 + 3, 2 );
			ctx.fillStyle = p.voltDeep;
			ctx.fillRect( lampX - half, base - 8 + row, half * 2 + 1, 1 );
			ctx.fillStyle = p.volt;
			ctx.fillRect( lampX - half, base - 8 + row, row === 0 ? half * 2 + 1 : 2, 1 );
		}
		ctx.fillStyle = p.paper;
		ctx.fillRect( lampX - 4, base - 1, 9, 1 );
	}
}

/**
 * Darkens the room around the table by one dither step, for slow motion.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @param {Object} fit
 * @param {Object} p
 */
export function paintHush( ctx, width, height, fit, p ) {
	const left = fit.ox - fit.rail - 1;
	const top = fit.oy - fit.rail - 1;
	const right = fit.ox + fit.across + fit.rail + 1;
	const bottom = fit.oy + fit.down + fit.rail + 2;
	ctx.fillStyle = dither( ctx, p.ink, 7 );
	ctx.fillRect( 0, 0, width, top );
	ctx.fillRect( 0, bottom, width, height - bottom );
	ctx.fillRect( 0, top, left, bottom - top );
	ctx.fillRect( right, top, width - right, bottom - top );
}

/**
 * Flashes a pocket's rim dark as a ball drops into it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} fit
 * @param {Object} p
 * @param {number} pocket Index into POCKETS.
 */
export function paintPocketPulse( ctx, fit, p, pocket ) {
	const px = toX( fit, POCKETS[ pocket ].x );
	const py = toY( fit, POCKETS[ pocket ].y );
	const hole = holeRadius( fit, POCKETS[ pocket ] );
	orb( ctx, px, py, hole + 1, p.voltDeep );
	orb( ctx, px, py, hole, p.ink );
}

/**
 * Paints a small padlock on the cue ball: the aim is locked.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} p
 * @param {number} cx Cue ball center, in art pixels.
 * @param {number} cy
 */
export function paintLock( ctx, p, cx, cy ) {
	sprite( ctx, LOCK, { k: p.ink }, cx - 2, cy - 3 );
}

const LOCK = [ '.kkk.', 'k...k', 'kkkkk', 'kk.kk', 'kkkkk' ];


/**
 * Paints one ball.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} p      Palette.
 * @param {number} cx     Center, in art pixels.
 * @param {number} cy
 * @param {number} radius In art pixels.
 * @param {number} number 0 for the cue ball, 1 to 6 for object balls.
 * @param {number} shiftX Moves the mark a pixel either way as the ball rolls.
 * @param {number} shiftY
 */
export function paintBall( ctx, p, cx, cy, radius, number, shiftX = 0, shiftY = 0 ) {
	if ( radius < 2 ) {
		ctx.fillStyle = p.ink;
		ctx.fillRect( cx - 1, cy - 1, 3, 3 );
		return;
	}
	const look = BALLS[ number ];
	const color = look ? p[ look.color ] : p.paper;
	const deep = look ? p[ look.deep ] : p.mist;

	// Ink outline, heavier below and to the right, where the shadow falls.
	orb( ctx, cx + 1, cy + 1, radius + 1, p.ink );
	orb( ctx, cx, cy, radius + 1, p.ink );
	orb( ctx, cx, cy, radius, deep );
	orb( ctx, cx - 1, cy - 1, radius - 1, color );

	if ( look && radius >= 3 ) {
		paintMark( ctx, p, cx + shiftX, cy + shiftY, radius, look.mark, color );
	}
	if ( radius >= 4 ) {
		// The two-pixel highlight.
		ctx.fillStyle = look ? p.paper : p.volt;
		const glint = Math.round( radius * 0.5 );
		ctx.fillRect( cx - glint - 1, cy - glint, 2, 1 );
		if ( radius >= 6 ) {
			ctx.fillRect( cx - glint - 1, cy - glint + 1, 1, 1 );
		}
	}
}

function paintMark( ctx, p, cx, cy, radius, mark, color ) {
	ctx.fillStyle = p.ink;
	const big = radius >= 7;
	const inner = radius - 1;
	const reach = ( inner + 0.5 ) * ( inner + 0.5 );
	const halfAt = ( row ) => Math.floor( Math.sqrt( reach - row * row ) );
	if ( mark === 'stripe' ) {
		const thick = big ? 2 : 1;
		for ( let row = -thick; row <= thick; row++ ) {
			ctx.fillRect( cx - halfAt( row ), cy + row, halfAt( row ) * 2 + 1, 1 );
		}
	} else if ( mark === 'dot' ) {
		orb( ctx, cx, cy, big ? 2 : 1, p.ink );
	} else if ( mark === 'ring' ) {
		orb( ctx, cx, cy, radius - 2, p.ink );
		orb( ctx, cx, cy, radius - ( big ? 4 : 3 ), color );
	} else if ( mark === 'plus' ) {
		const arm = radius - 2;
		const thick = big ? 1 : 0;
		ctx.fillRect( cx - thick, cy - arm, thick * 2 + 1, arm * 2 + 1 );
		ctx.fillRect( cx - arm, cy - thick, arm * 2 + 1, thick * 2 + 1 );
	} else if ( mark === 'pips' ) {
		const size = big ? 3 : 2;
		const gap = big ? 2 : 1;
		ctx.fillRect( cx - gap - size, cy - 1, size, 3 );
		ctx.fillRect( cx + gap + 1, cy - 1, size, 3 );
	} else if ( mark === 'slash' ) {
		const arm = Math.floor( inner * 0.7 );
		for ( let offset = -arm; offset <= arm; offset++ ) {
			ctx.fillRect( cx + offset, cy - offset, big ? 3 : 2, 1 );
		}
	}
}

// A dotted line through points in art pixels. Returns the leftover phase so a path can bend.
function dotted( ctx, x0, y0, x1, y1, fill, size, gap, phase = 0 ) {
	const length = Math.hypot( x1 - x0, y1 - y0 );
	if ( length < 0.5 ) {
		return phase;
	}
	const stepX = ( x1 - x0 ) / length;
	const stepY = ( y1 - y0 ) / length;
	ctx.fillStyle = fill;
	let along = phase;
	for ( ; along <= length; along += gap ) {
		ctx.fillRect( Math.round( x0 + stepX * along ) - ( size >> 1 ), Math.round( y0 + stepY * along ) - ( size >> 1 ), size, size );
	}
	return along - length;
}

// A hard line, by stamping squares along it.
function line( ctx, x0, y0, x1, y1, fill, size ) {
	const steps = Math.max( 1, Math.ceil( Math.max( Math.abs( x1 - x0 ), Math.abs( y1 - y0 ) ) ) );
	ctx.fillStyle = fill;
	for ( let index = 0; index <= steps; index++ ) {
		const x = Math.round( x0 + ( ( x1 - x0 ) * index ) / steps );
		const y = Math.round( y0 + ( ( y1 - y0 ) * index ) / steps );
		ctx.fillRect( x - ( size >> 1 ), y - ( size >> 1 ), size, size );
	}
}

/**
 * Paints the aim line: the cue ball's path to its first contact, a ghost of
 * the cue ball there, and stubs for where both balls go next.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  fit
 * @param {Object}  p
 * @param {Object}  path From physics preview().
 * @param {boolean} dim  Draw it faint, as when a shot is about to be cancelled.
 */
export function paintAim( ctx, fit, p, path, dim = false ) {
	const { points } = path;
	const main = dim ? p.mist : p.paper;
	let phase = fit.ball + 3;
	for ( let index = 0; index + 3 < points.length; index += 2 ) {
		const x0 = fit.ox + points[ index ] * fit.unit;
		const y0 = fit.oy + points[ index + 1 ] * fit.unit;
		const x1 = fit.ox + points[ index + 2 ] * fit.unit;
		const y1 = fit.oy + points[ index + 3 ] * fit.unit;
		// An ink dot under each light one keeps the line readable on bright cloth.
		dotted( ctx, x0 + 1, y0 + 1, x1 + 1, y1 + 1, p.ink, 2, 5, phase );
		phase = dotted( ctx, x0, y0, x1, y1, main, 2, 5, phase );
	}
	const endX = toX( fit, points[ points.length - 2 ] );
	const endY = toY( fit, points[ points.length - 1 ] );
	if ( path.end === 'pocket' ) {
		// The cue ball would drop: mark the pocket in the danger color.
		cross( ctx, endX, endY, p.ember );
		return;
	}
	if ( path.end !== 'ball' ) {
		ctx.fillStyle = main;
		ctx.fillRect( endX - 2, endY, 5, 1 );
		ctx.fillRect( endX, endY - 2, 1, 5 );
		return;
	}
	orbOutline( ctx, endX, endY, fit.ball, main );
	if ( dim ) {
		return;
	}
	const clear = fit.ball + 2;

	// Where the struck ball goes, up to the first thing that happens to it.
	const hit = path.hitPoints;
	const fromX = toX( fit, hit[ 0 ] );
	const fromY = toY( fit, hit[ 1 ] );
	const toEndX = toX( fit, hit[ 2 ] );
	const toEndY = toY( fit, hit[ 3 ] );
	const length = Math.hypot( toEndX - fromX, toEndY - fromY );
	if ( length > clear ) {
		const dirX = ( toEndX - fromX ) / length;
		const dirY = ( toEndY - fromY ) / length;
		shadowLine( ctx, p, fromX + dirX * clear, fromY + dirY * clear, toEndX, toEndY, p.volt );
	}
	if ( path.hitEnd === 'pocket' ) {
		// It drops: ring the pocket.
		const pocket = POCKETS[ path.hitPocket ];
		const px = toX( fit, pocket.x );
		const py = toY( fit, pocket.y );
		const hole = holeRadius( fit, pocket );
		orbOutline( ctx, px, py, hole + 3, p.ink );
		orbOutline( ctx, px, py, hole + 2, p.paper );
		orbOutline( ctx, px, py, hole + 1, p.paper );
	} else if ( path.hitEnd === 'ball' ) {
		orbOutline( ctx, toEndX, toEndY, fit.ball, p.volt );
		if ( path.nextDirX !== 0 || path.nextDirY !== 0 ) {
			const nextX = toX( fit, path.nextX );
			const nextY = toY( fit, path.nextY );
			const reach = fit.ball * 3 + 4;
			shadowLine( ctx, p, nextX + path.nextDirX * clear, nextY + path.nextDirY * clear, nextX + path.nextDirX * reach, nextY + path.nextDirY * reach, p.volt );
		}
	} else if ( path.hitEnd === 'stop' && length > clear ) {
		ctx.fillStyle = p.volt;
		ctx.fillRect( toEndX - 2, toEndY, 5, 1 );
		ctx.fillRect( toEndX, toEndY - 2, 1, 5 );
	}

	// Where the cue ball heads after the contact, as bold as the other line.
	if ( path.cueDirX !== 0 || path.cueDirY !== 0 ) {
		const reach = fit.ball * 4 + 6;
		shadowLine( ctx, p, endX + path.cueDirX * clear, endY + path.cueDirY * clear, endX + path.cueDirX * reach, endY + path.cueDirY * reach, main );
	}
}

// A two-pixel line with an ink shadow, so it reads on any cloth.
function shadowLine( ctx, p, x0, y0, x1, y1, fill ) {
	line( ctx, x0 + 1, y0 + 1, x1 + 1, y1 + 1, p.ink, 2 );
	line( ctx, x0, y0, x1, y1, fill, 2 );
}

function cross( ctx, x, y, fill ) {
	line( ctx, x - 3, y - 3, x + 3, y + 3, fill, 2 );
	line( ctx, x - 3, y + 3, x + 3, y - 3, fill, 2 );
}

// The drawn radius of a pocket's hole, in art pixels.
function holeRadius( fit, pocket ) {
	return Math.max( 2, Math.round( ( pocket.r - 1.4 ) * fit.unit ) );
}

/**
 * Paints the cue stick behind the cue ball, drawn back further for more power.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} fit
 * @param {Object} p
 * @param {number} x    Cue ball center, in art pixels.
 * @param {number} y
 * @param {number} dirX Aim direction.
 * @param {number} dirY
 * @param {number} pull 0 to 1.
 */
export function paintCue( ctx, fit, p, x, y, dirX, dirY, pull ) {
	const near = fit.ball + 3 + Math.round( pull * fit.ball * 3 );
	const far = near + fit.ball * 7;
	const tip = near + 3;
	line( ctx, x - dirX * near, y - dirY * near, x - dirX * far, y - dirY * far, p.ink, 4 );
	line( ctx, x - dirX * tip, y - dirY * tip, x - dirX * far, y - dirY * far, p.voltDeep, 2 );
	line( ctx, x - dirX * ( tip + fit.ball * 4 ), y - dirY * ( tip + fit.ball * 4 ), x - dirX * far, y - dirY * far, p.hotDeep, 2 );
	line( ctx, x - dirX * near, y - dirY * near, x - dirX * tip, y - dirY * tip, p.paper, 2 );
}

// A pointing hand for the first-shot demonstration. The fingertip is the top of the sprite.
const HAND = [
	'...kk.....',
	'..kppk....',
	'..kppk....',
	'..kppk....',
	'..kppkkk..',
	'..kppkpkkk',
	'kkkppppppk',
	'kpkppppppk',
	'kppppppppk',
	'.kpppppppk',
	'..kppppppk',
	'..kkkkkkk.',
];

/**
 * Paints where a drag started, the pull back from it, and the cancel zone.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  p
 * @param {Object}  drag   startX, startY, x, y in art pixels; zone: cancel radius.
 * @param {boolean} cancel Whether letting go now cancels.
 * @param {boolean} ghost  A demonstration, so also draw the fingertip.
 */
export function paintDrag( ctx, p, drag, cancel, ghost = false ) {
	const color = cancel ? p.ember : p.mist;
	orbOutline( ctx, Math.round( drag.startX ), Math.round( drag.startY ), Math.round( drag.zone ), color );
	if ( cancel ) {
		cross( ctx, drag.startX, drag.startY, p.ember );
	} else {
		dotted( ctx, drag.startX, drag.startY, drag.x, drag.y, p.mist, 1, 3 );
	}
	if ( ghost ) {
		sprite( ctx, HAND, { k: p.ink, p: p.paper }, Math.round( drag.x ) - 4, Math.round( drag.y ) - 1 );
	}
}

/**
 * Paints a ring stepping outward from a pocket with sparks around it, for a star.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} fit
 * @param {Object} p
 * @param {number} pocket Index into POCKETS.
 * @param {number} frame  Frames since the burst began.
 */
export function paintBurst( ctx, fit, p, pocket, frame ) {
	const x = toX( fit, POCKETS[ pocket ].x );
	const y = toY( fit, POCKETS[ pocket ].y );
	const beat = Math.floor( frame / 6 );
	const radius = holeRadius( fit, POCKETS[ pocket ] ) + 4 + beat * 5;
	orbOutline( ctx, x, y, radius + 1, p.ink );
	orbOutline( ctx, x, y, radius, beat % 2 ? p.paper : p.volt );
	orbOutline( ctx, x, y, radius - 1, beat % 2 ? p.paper : p.volt );
	const reach = radius + 5;
	const rays = [ [ 1, 0 ], [ 0.7, 0.7 ], [ 0, 1 ], [ -0.7, 0.7 ], [ -1, 0 ], [ -0.7, -0.7 ], [ 0, -1 ], [ 0.7, -0.7 ] ];
	rays.forEach( ( [ dx, dy ], index ) => {
		ctx.fillStyle = ( index + beat ) % 2 ? p.paper : p.volt;
		ctx.fillRect( Math.round( x + dx * reach ) - 1, Math.round( y + dy * reach ) - 1, 2, 2 );
	} );
}
