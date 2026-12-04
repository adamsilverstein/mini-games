/**
 * Draws the planet and everything on it.
 *
 * The camera keeps the traveller at the top, so the world is drawn turned by
 * the traveller's angle. Nothing is rotated by the canvas: each thing's place
 * is worked out in polar coordinates and drawn in whole art pixels.
 */

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { SHAPES } from './shapes.js';
import { TIERS, travellerLegend } from './sprites.js';
import { isDucking } from './sim.js';

// The same order as dither() in pixel.js, for shading inside shapes.
const BAYER = [ 0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5 ];
const TURN = Math.PI * 2;
// Toward the light: the top left of the screen.
const LIGHT = Math.SQRT1_2;
// Art pixels the traveller's feet travel per step of the run cycle.
const STRIDE = 7;

/** Which palette role each shape letter takes. */
const shapeLegend = ( p ) => ( {
	k: p.ink,
	p: p.paper,
	t: p.mist,
	h: p.haze,
	d: p.dusk,
	n: p.night,
	e: p.ember,
	E: p.emberDeep,
	v: p.volt,
	V: p.voltDeep,
	m: p.moss,
	M: p.mossDeep,
	u: p.ultra,
	U: p.ultraDeep,
} );

/** Every letter in paper, for the flash of the obstacle that was hit. */
const whiteLegend = ( p ) => Object.fromEntries( Object.keys( shapeLegend( p ) ).map( ( letter ) => [ letter, letter === 'k' ? p.ink : p.paper ] ) );

/** The size of traveller drawn nearest to true at a zoom. */
export function tierFor( zoom ) {
	const off = ( tier ) => Math.abs( Math.log( tier.zoom / zoom ) );
	return TIERS.reduce( ( best, tier ) => ( off( tier ) < off( best ) ? tier : best ) );
}

/**
 * @param {number} width  Art pixels.
 * @param {number} height Art pixels.
 * @return {Object[]} Stars around a pivot: how far, which way, and how they twinkle.
 */
export function layStars( width, height, random ) {
	const reach = Math.hypot( width / 2, height * 0.7 );
	const stars = [];
	const count = Math.round( ( Math.PI * reach * reach ) / 300 );
	for ( let index = 0; index < count; index++ ) {
		stars.push( {
			// The square root spreads them evenly over the disc.
			far: Math.sqrt( random() ) * reach,
			angle: random() * TURN,
			phase: random() * TURN,
			speed: 0.4 + random() * 0.8,
			bright: random() > 0.82,
			cross: random() > 0.6,
		} );
	}
	return stars;
}

function drawStars( ctx, stars, view, p, time, turn ) {
	for ( const star of stars ) {
		if ( Math.sin( time * star.speed + star.phase ) < -0.6 ) {
			continue;
		}
		const x = Math.round( view.x + Math.sin( star.angle + turn ) * star.far );
		const y = Math.round( view.y - Math.cos( star.angle + turn ) * star.far );
		ctx.fillStyle = star.bright ? p.paper : p.haze;
		ctx.fillRect( x, y, 1, 1 );
		if ( star.bright && star.cross ) {
			ctx.fillStyle = p.mist;
			ctx.fillRect( x - 1, y, 1, 1 );
			ctx.fillRect( x + 1, y, 1, 1 );
			ctx.fillRect( x, y - 1, 1, 1 );
			ctx.fillRect( x, y + 1, 1, 1 );
		}
	}
}

// How far each row of the planet reaches, exactly as disc() draws it, so
// things standing on the planet meet its edge with no gap and no overlap.
let rowsFor = 0;
let rows = new Int16Array( 0 );

function measurePlanet( radius ) {
	if ( radius === rowsFor ) {
		return;
	}
	rowsFor = radius;
	rows = new Int16Array( radius * 2 + 1 );
	for ( let row = -radius; row <= radius; row++ ) {
		rows[ row + radius ] = Math.round( Math.sqrt( radius * radius - row * row ) );
	}
}

function inPlanet( x, y, view ) {
	const row = y - view.y;
	if ( row <= -view.radius || row >= view.radius ) {
		return false;
	}
	const half = rows[ row + view.radius ];
	return x >= view.x - half && x < view.x + half;
}

function drawPlanet( ctx, view, p, craters, turn ) {
	const { x, y, radius, zoom } = view;
	disc( ctx, x, y, radius, p.mossDeep );
	disc( ctx, x - 1, y - 1, radius - 1, dither( ctx, p.moss, 8 ) );
	disc( ctx, x - Math.round( radius * 0.2 ), y - Math.round( radius * 0.2 ), Math.round( radius * 0.72 ), p.moss );
	for ( const crater of craters ) {
		const far = crater.depth * radius;
		const size = Math.max( 1, Math.round( crater.size * zoom * crater.grow ) );
		const centerX = x + Math.sin( crater.angle - turn ) * far;
		const centerY = y - Math.cos( crater.angle - turn ) * far;
		disc( ctx, centerX, centerY, size, p.mossDeep );
		if ( size > 2 ) {
			// A lit lip on the far side from the light.
			disc( ctx, centerX + 1, centerY + 1, size - 1, dither( ctx, p.moss, 6 ) );
			disc( ctx, centerX, centerY, size - 1, p.mossDeep );
		}
	}
	if ( radius > 12 ) {
		ctx.fillStyle = p.paper;
		ctx.fillRect( x - Math.round( radius * 0.55 ), y - Math.round( radius * 0.55 ), 2, 1 );
		ctx.fillRect( x - Math.round( radius * 0.55 ), y - Math.round( radius * 0.55 ) + 1, 1, 1 );
	}
}

let cells = new Uint8Array( 0 );
const INK = 'k'.charCodeAt( 0 );

/**
 * Draws one shape standing on the planet.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} view   Planet center, radius in art pixels and zoom.
 * @param {Object} shape  From shapes.js.
 * @param {number} angle  Clockwise from the top of the screen.
 * @param {Object} legend Letter to color.
 * @param {number} frame  0 or 1.
 * @param {number} grow   0 to 1; below 1 the shape is still sprouting.
 */
function stamp( ctx, view, shape, angle, legend, frame = 0, grow = 1 ) {
	const { zoom } = view;
	const sin = Math.sin( angle );
	const cos = Math.cos( angle );
	// disc() fills whole rows, which puts the true center half a pixel down.
	const baseX = view.x + ( view.radius - 0.25 ) * sin;
	const baseY = view.y + 0.5 - ( view.radius - 0.25 ) * cos;
	const [ left, right, bottom, top ] = shape.box;

	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;
	for ( const u of [ left, right ] ) {
		for ( const v of [ bottom, top ] ) {
			const cornerX = baseX + ( u * cos + v * sin ) * zoom;
			const cornerY = baseY + ( u * sin - v * cos ) * zoom;
			minX = Math.min( minX, cornerX );
			maxX = Math.max( maxX, cornerX );
			minY = Math.min( minY, cornerY );
			maxY = Math.max( maxY, cornerY );
		}
	}
	// One spare pixel all round for the outline.
	const startX = Math.floor( minX ) - 1;
	const startY = Math.floor( minY ) - 1;
	const wide = Math.ceil( maxX ) - startX + 2;
	const tall = Math.ceil( maxY ) - startY + 2;
	if ( cells.length < wide * tall ) {
		cells = new Uint8Array( wide * tall );
	}

	const at = {
		frame,
		pixel: 1 / zoom,
		bayer: 0,
		lu: -LIGHT * cos - LIGHT * sin,
		lv: LIGHT * cos - LIGHT * sin,
	};
	for ( let row = 0; row < tall; row++ ) {
		for ( let column = 0; column < wide; column++ ) {
			const x = startX + column;
			const y = startY + row;
			let letter = '';
			if ( ! inPlanet( x, y, view ) ) {
				const offsetX = x + 0.5 - baseX;
				const offsetY = y + 0.5 - baseY;
				let u = ( offsetX * cos + offsetY * sin ) / zoom;
				let v = ( offsetX * sin - offsetY * cos ) / zoom;
				if ( grow < 1 ) {
					// Ground things rise from the ground; floating ones swell in place.
					u /= grow;
					v = shape.floats ? shape.floats + ( v - shape.floats ) / grow : v / grow;
				}
				if ( u >= left && u <= right && v >= bottom && v <= top ) {
					at.bayer = BAYER[ ( ( y & 3 ) << 2 ) | ( x & 3 ) ];
					letter = shape.paint( u, v, at );
				}
			}
			cells[ row * wide + column ] = letter ? letter.charCodeAt( 0 ) : 0;
		}
	}

	for ( let row = 0; row < tall; row++ ) {
		let runStart = 0;
		let runCode = 0;
		for ( let column = 0; column <= wide; column++ ) {
			let code = 0;
			if ( column < wide ) {
				const index = row * wide + column;
				code = cells[ index ];
				if (
					! code &&
					shape.outlined &&
					( ( column > 0 && cells[ index - 1 ] ) ||
						( column < wide - 1 && cells[ index + 1 ] ) ||
						( row > 0 && cells[ index - wide ] ) ||
						( row < tall - 1 && cells[ index + wide ] ) ) &&
					! inPlanet( startX + column, startY + row, view )
				) {
					code = INK;
				}
			}
			if ( code !== runCode ) {
				if ( runCode ) {
					ctx.fillStyle = legend[ String.fromCharCode( runCode ) ];
					ctx.fillRect( startX + runStart, startY + row, column - runStart, 1 );
				}
				runStart = column;
				runCode = code;
			}
		}
	}
}

// Seconds after a lap before its new scenery shows.
const SWELL = 0.12;

// New things arrive in three steps, like sprite frames.
const sprouted = ( age ) => Math.min( 1, ( 1 + Math.floor( age / 0.07 ) ) / 3 );

// The moon hangs in the sky, not on the planet: high above anything that
// flies, and always in view. Lit from the top left, so its shadow is a
// crescent on the lower right.
function drawMoon( ctx, p, moon, grow ) {
	const size = Math.max( 2, Math.round( 8 * grow ) );
	disc( ctx, moon.x, moon.y, size, p.ultraDeep );
	disc( ctx, moon.x - 2, moon.y - 2, size - 2, p.ultra );
	if ( grow === 1 ) {
		ctx.fillStyle = p.paper;
		ctx.fillRect( moon.x - 5, moon.y - 5, 2, 1 );
		ctx.fillStyle = p.ultraDeep;
		ctx.fillRect( moon.x - 1, moon.y - 3, 2, 2 );
		ctx.fillRect( moon.x - 5, moon.y, 1, 1 );
	}
}

const mirrored = new Map();

/** A sprite facing the other way. */
function mirror( rows ) {
	if ( ! mirrored.has( rows ) ) {
		mirrored.set( rows, rows.map( ( row ) => [ ...row ].reverse().join( '' ) ) );
	}
	return mirrored.get( rows );
}

// The knock back after a bump, as art pixels up from the ground per frame.
const KNOCK = [ 3, 5, 5, 3, 1 ];

function drawTraveller( ctx, view, p, run, knock ) {
	const { frames } = tierFor( view.zoom );
	let rows = frames.run[ Math.floor( ( run.turned * run.radius ) / STRIDE ) % 2 ];
	let x = view.x - frames.center;
	let lift = Math.round( run.height * view.zoom );
	if ( ! run.alive ) {
		// Knocked back: thrown the other way round, in a short stepped hop.
		// With no motion asked for, knock is null and the pose just holds.
		rows = mirror( frames.fall );
		const frame = knock === null ? KNOCK.length : Math.floor( knock / 0.06 );
		x = view.x - ( rows[ 0 ].length - frames.center ) - Math.min( 4, frame + 1 );
		lift += KNOCK[ frame ] || 0;
	} else if ( run.winding ) {
		// The crouch before a jump, which is also the start of a duck.
		rows = frames.duck;
	} else if ( ! run.grounded ) {
		rows = run.velocity > 0 ? frames.jump : frames.fall;
	} else if ( isDucking( run ) ) {
		rows = frames.duck;
	}
	sprite( ctx, rows, travellerLegend( p ), x, view.y - view.radius + 1 - rows.length - lift );
}

function drawSparks( ctx, view, p, sparks, turn ) {
	for ( const spark of sparks ) {
		const far = view.radius + spark.height * view.zoom;
		const x = Math.round( view.x + Math.sin( spark.angle - turn ) * far );
		const y = Math.round( view.y - Math.cos( spark.angle - turn ) * far );
		const left = spark.life / spark.span;
		if ( spark.dust || spark.ember ) {
			ctx.fillStyle = spark.dust ? p.mist : p.ember;
			ctx.fillRect( x, y, 1, 1 );
			continue;
		}
		ctx.fillStyle = left > 0.5 ? p.paper : p.volt;
		ctx.fillRect( x, y, 1, 1 );
		if ( left > 0.35 ) {
			ctx.fillStyle = p.volt;
			ctx.fillRect( x - 1, y, 1, 1 );
			ctx.fillRect( x + 1, y, 1, 1 );
			ctx.fillRect( x, y - 1, 1, 1 );
			ctx.fillRect( x, y + 1, 1, 1 );
		}
	}
}

/**
 * Paints the sky: the ground color and the stars.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 * @param {number} scene.width
 * @param {number} scene.height
 * @param {Object} scene.palette
 * @param {Object} scene.view     Where the stars pivot.
 * @param {Object[]} scene.stars  From layStars().
 * @param {number} scene.time     Seconds, for the twinkle.
 * @param {number} scene.drift    How far the sky has turned, in radians.
 */
export function drawSky( ctx, { width, height, palette, view, stars, time, drift } ) {
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, width, height );
	drawStars( ctx, stars, view, palette, time, drift );
}

/**
 * Paints the planet, what stands on it, and the traveller.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}   scene
 * @param {Object}   scene.palette
 * @param {Object}   scene.view    { x, y, radius, zoom }: planet center and radius in art pixels.
 * @param {Object}   scene.run     From sim.js.
 * @param {Object[]} scene.decor   From decor.js.
 * @param {number}   scene.laps    Completed laps, which decides what has grown.
 * @param {number}   scene.fresh   Seconds since the last lap was completed.
 * @param {Object[]} scene.sparks
 * @param {number}   scene.time    Seconds.
 * @param {Object}   scene.moon    { x, y } in art pixels: where the moon hangs once it has risen.
 * @param {Object}   scene.flash   The obstacle to show in white for a moment, if any.
 * @param {?number}  scene.knock   Seconds since the bump, or null to hold the pose still.
 */
export function drawWorld( ctx, { palette: p, view, run, decor, laps, fresh, sparks, time, moon, flash, knock = null } ) {
	measurePlanet( view.radius );
	const legend = shapeLegend( p );
	const turn = run.angle;
	const beat = Math.floor( time * 3 ) % 2;
	// What a completed lap adds waits for the planet to swell, then sprouts.
	const grown = [];
	for ( const item of decor ) {
		const isNew = laps > 0 && item.from === laps;
		if ( item.from <= laps && ! ( isNew && fresh < SWELL ) ) {
			grown.push( { ...item, grow: isNew ? sprouted( fresh - SWELL ) : 1 } );
		}
	}

	const risen = grown.find( ( item ) => item.type === 'moon' );
	if ( risen && moon ) {
		drawMoon( ctx, p, moon, risen.grow );
	}

	drawPlanet( ctx, view, p, grown.filter( ( item ) => item.type === 'crater' ), turn );

	for ( const item of grown ) {
		if ( SHAPES[ item.type ] ) {
			stamp( ctx, view, SHAPES[ item.type ], item.angle - turn, legend, Math.floor( time * 1.2 ) % 2, item.grow );
		}
	}

	stamp( ctx, view, SHAPES.flag, -turn, legend, Math.floor( time * 4 ) % 2 );
	// Scenery is drawn above, so obstacles are always in front of it.
	for ( const obstacle of run.obstacles ) {
		const colors = obstacle === flash ? whiteLegend( p ) : legend;
		stamp( ctx, view, SHAPES[ obstacle.look ], obstacle.angle - turn, colors, beat, sprouted( obstacle.age ) );
	}

	drawTraveller( ctx, view, p, run, knock );
	drawSparks( ctx, view, p, sparks, turn );
}
