/**
 * Drawing. The dark is not a shade laid over the picture, since the design
 * system has no transparency: the bay is painted twice, once as the night
 * sees it and once as the lamp does, and the lit painting is shown only
 * through the shape of the beam. That shape is built from whole pixels, so
 * its edge is a hard, dithered one.
 *
 * Both paintings are made once per night and kept; a frame is a handful of
 * image copies and a few dozen small sprites.
 */

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { RULES } from './rules.js';
import { coast, reach, seeded } from './world.js';
import { SHIPS, SHIPS_LEFT, WRECK, MARK, TICK, TOWER, LAMP_ROW, litLegend, darkLegend } from './sprites.js';

const DEGREE = Math.PI / 180;

/** The rows of a rock: jagged at the top, flat where it meets the water. */
function rockRows( rock ) {
	const random = seeded( rock.seed );
	const rows = [];
	for ( let dy = -rock.r; dy <= Math.round( rock.r * 0.6 ); dy++ ) {
		const round = Math.sqrt( rock.r * rock.r - dy * dy );
		const left = Math.max( 1, Math.round( round * ( 0.75 + random() * 0.3 ) ) );
		const right = Math.max( 1, Math.round( round * ( 0.75 + random() * 0.3 ) ) );
		rows.push( { y: rock.y + dy, x: rock.x - left, width: left + right } );
	}
	return rows;
}

function drawRock( g, rock, p, lit, frame ) {
	const rows = rockRows( rock );
	if ( ! lit ) {
		// Dim, but a solid, jagged shape on a flat foot, so it is not
		// taken for fog, which is a soft dither.
		const foot = rows[ rows.length - 1 ];
		g.fillStyle = p.night;
		rows.forEach( ( row ) => g.fillRect( row.x, row.y, row.width, 1 ) );
		g.fillRect( foot.x - 1, foot.y, foot.width + 2, 1 );
		return;
	}
	g.fillStyle = p.ink;
	rows.forEach( ( row ) => g.fillRect( row.x - 1, row.y - 1, row.width + 2, 3 ) );
	g.fillStyle = p.haze;
	rows.forEach( ( row ) => g.fillRect( row.x, row.y, row.width, 1 ) );
	// Shade away from the light, which comes from the top left.
	g.fillStyle = dither( g, p.dusk, 9 );
	rows.forEach( ( row, index ) => {
		const from = Math.round( row.width * ( 0.75 - ( index / rows.length ) * 0.55 ) );
		g.fillRect( row.x + from, row.y, row.width - from, 1 );
	} );
	g.fillStyle = p.dusk;
	const last = rows[ rows.length - 1 ];
	g.fillRect( last.x, last.y, last.width, 1 );
	g.fillStyle = p.mist;
	g.fillRect( rows[ 1 ].x + 1, rows[ 1 ].y, 2, 1 );
	g.fillStyle = p.paper;
	g.fillRect( rows[ 2 ].x + 1, rows[ 2 ].y, 1, 1 );
	// Surf at the foot, which shifts between the two frames.
	g.fillStyle = p.mist;
	for ( let x = last.x - 2 + frame; x < last.x + last.width + 2; x += 3 ) {
		g.fillRect( x, last.y + 2, 2, 1 );
	}
}

function drawCoast( g, world, p, lit ) {
	const random = seeded( 23 );
	for ( let y = Math.ceil( world.coastTop ); y < world.harborY; y++ ) {
		const width = Math.round( coast( world, y ) + ( random() < 0.3 ? 1 : 0 ) );
		if ( width < 1 ) {
			continue;
		}
		for ( const side of [ 0, 1 ] ) {
			const x = side ? world.width - width : 0;
			if ( ! lit ) {
				g.fillStyle = p.night;
				g.fillRect( x, y, width, 1 );
				// A line of surf, so the coast can be made out in the dark.
				if ( ( y + side ) % 3 === 0 ) {
					g.fillStyle = p.dusk;
					g.fillRect( side ? x - 2 : width, y, 2, 1 );
				}
				continue;
			}
			g.fillStyle = p.haze;
			g.fillRect( x, y, width, 1 );
			g.fillStyle = dither( g, p.dusk, 8 );
			g.fillRect( x, y, width, 1 );
			g.fillStyle = p.ink;
			g.fillRect( side ? x : width - 1, y, 1, 1 );
			if ( ( y + side ) % 3 === 0 ) {
				g.fillStyle = p.mist;
				g.fillRect( side ? x - 2 : width, y, 2, 1 );
			}
		}
	}
}

/** One of the two paintings of the bay, in one of its two wave frames. */
function paint( night, p, lit, frame ) {
	const { world } = night;
	const { width, height } = world;
	const canvas = new OffscreenCanvas( width, height );
	const g = canvas.getContext( '2d' );
	const random = seeded( 7 );
	if ( lit ) {
		g.fillStyle = p.night;
		g.fillRect( 0, 0, width, height );
		g.fillStyle = dither( g, p.dusk, 7 );
		g.fillRect( 0, 0, width, height );
		// Wave marks: short dashes that step sideways between frames.
		for ( let index = 0; index < ( width * height ) / 70; index++ ) {
			const x = Math.floor( random() * width );
			const y = Math.floor( random() * height );
			const length = 3 + Math.floor( random() * 3 );
			g.fillStyle = p.dusk;
			g.fillRect( x + frame * 2, y, length, 1 );
			if ( index % 3 === 0 ) {
				g.fillStyle = p.iceDeep;
				g.fillRect( x + 1 + frame * 2, y - 1, length - 2, 1 );
			}
			if ( index % 11 === 0 ) {
				// The lamp's warmth, caught on a crest.
				g.fillStyle = frame ? p.volt : p.voltDeep;
				g.fillRect( x + 2 + frame * 2, y - 1, 1, 1 );
			}
		}
	} else {
		g.fillStyle = p.void;
		g.fillRect( 0, 0, width, height );
		for ( let index = 0; index < ( width * height ) / 110; index++ ) {
			const x = Math.floor( random() * width );
			const y = Math.floor( random() * height );
			g.fillStyle = index % 4 ? p.ink : p.night;
			g.fillRect( x + frame * 2, y, 2 + ( index % 3 ), 1 );
		}
	}
	drawCoast( g, world, p, lit );
	night.rocks.forEach( ( rock ) => drawRock( g, rock, p, lit, frame ) );
	return canvas;
}

/** The town, the quay and the lighthouse: lit by their own windows, so drawn once. */
function paintShore( night, p ) {
	const { world } = night;
	const { width, height, harborY, lampX, lampY } = world;
	const canvas = new OffscreenCanvas( width, height );
	const g = canvas.getContext( '2d' );
	const random = seeded( 41 );
	// The ground behind the quay.
	g.fillStyle = p.ink;
	g.fillRect( 0, harborY, width, height - harborY );
	// Houses, back row then front row, with a lamp in most windows.
	for ( const row of [ 0, 1 ] ) {
		for ( let x = -2 - row * 5; x < width; ) {
			const wide = 9 + Math.floor( random() * 6 );
			const tall = ( row ? 9 : 16 ) + Math.floor( random() * 7 );
			const top = height - tall - ( row ? 0 : 4 );
			g.fillStyle = row ? p.dusk : p.night;
			g.fillRect( x, top, wide - 1, height - top );
			g.fillStyle = dither( g, p.ink, 6 );
			g.fillRect( x + wide - 4, top, 3, height - top );
			// A pitched roof.
			g.fillStyle = row ? p.night : p.ink;
			g.fillRect( x - 1, top - 1, wide + 1, 2 );
			g.fillRect( x + 1, top - 3, wide - 3, 2 );
			for ( let wx = x + 2; wx < x + wide - 3; wx += 4 ) {
				for ( let wy = top + 3; wy < height - 3; wy += 5 ) {
					const roll = random();
					if ( roll < 0.72 ) {
						g.fillStyle = roll < 0.5 ? p.volt : p.voltDeep;
						g.fillRect( wx, wy, 2, 2 );
					}
				}
			}
			x += wide + ( random() < 0.3 ? 2 : 0 );
		}
	}
	// The quay.
	g.fillStyle = p.dusk;
	g.fillRect( 0, harborY, width, 4 );
	g.fillStyle = p.haze;
	g.fillRect( 0, harborY, width, 1 );
	g.fillStyle = p.ink;
	for ( let x = 3; x < width; x += 7 ) {
		g.fillRect( x, harborY + 1, 1, 3 );
	}
	// The lighthouse on its rock.
	const top = lampY - LAMP_ROW;
	const foot = top + TOWER.length;
	for ( let y = foot; y < harborY + 1; y++ ) {
		const half = Math.min( 12, 7 + ( y - foot ) );
		g.fillStyle = p.ink;
		g.fillRect( lampX - half - 1, y, half * 2 + 3, 1 );
		g.fillStyle = p.haze;
		g.fillRect( lampX - half, y, half * 2 + 1, 1 );
		g.fillStyle = dither( g, p.dusk, 8 );
		g.fillRect( lampX + 1, y, half, 1 );
	}
	sprite( g, TOWER, litLegend( p ), lampX - Math.floor( TOWER[ 0 ].length / 2 ), top );
	return canvas;
}

/** Where moored ships sit: along the quay either side of the lighthouse, clear of its rock, in rows. */
function berths( world ) {
	const slots = [];
	const edge = Math.ceil( coast( world, world.harborY ) ) + 9;
	for ( const row of [ 0, 1, 2, 3 ] ) {
		// Out from the lighthouse, alternating sides, so the harbor fills evenly.
		for ( let out = 30 + ( row % 2 ) * 10; out < world.width / 2 - edge; out += 20 ) {
			slots.push( { x: world.lampX - out, y: world.harborY - 1 - row * 6 }, { x: world.lampX + out, y: world.harborY - 1 - row * 6 } );
		}
	}
	return slots;
}

/** Where a kind of ship carries its running light, from the sprite's left and top. */
const LIGHTS = Object.fromEntries( Object.entries( SHIPS ).map( ( [ kind, rows ] ) => {
	const row = rows.findIndex( ( line ) => line.includes( 'v' ) );
	return [ kind, { x: rows[ row ].indexOf( 'v' ), y: row, width: rows[ 0 ].length } ];
} ) );

/**
 * Paints a night's fixed scenery for a palette. Call again when the look
 * changes.
 *
 * @param {Object} night
 * @param {Object} palette From readPalette().
 * @return {Object} The scene.
 */
export function createScene( night, palette ) {
	const dark = [ paint( night, palette, false, 0 ), paint( night, palette, false, 1 ) ];
	const lit = [ paint( night, palette, true, 0 ), paint( night, palette, true, 1 ) ];
	// For a reveal without a flash: the two paintings woven on a checkerboard.
	const woven = dark.map( ( canvas, frame ) => {
		const copy = new OffscreenCanvas( canvas.width, canvas.height );
		const g = copy.getContext( '2d' );
		g.drawImage( canvas, 0, 0 );
		const from = lit[ frame ].getContext( '2d' ).getImageData( 0, 0, canvas.width, canvas.height );
		const to = g.getImageData( 0, 0, canvas.width, canvas.height );
		for ( let y = 0; y < canvas.height; y++ ) {
			for ( let x = y & 1; x < canvas.width; x += 2 ) {
				const at = ( y * canvas.width + x ) * 4;
				to.data[ at ] = from.data[ at ];
				to.data[ at + 1 ] = from.data[ at + 1 ];
				to.data[ at + 2 ] = from.data[ at + 2 ];
			}
		}
		g.putImageData( to, 0, 0 );
		return copy;
	} );
	return {
		night,
		palette,
		dark,
		lit,
		woven,
		shore: paintShore( night, palette ),
		berths: berths( night.world ),
		lit_: litLegend( palette ),
		dark_: darkLegend( palette ),
		rows: Array.from( { length: night.world.height }, () => [] ),
	};
}

/**
 * Adds the beam's shape to the current path, as one-pixel-high strips.
 * The same reach() the simulation uses decides how far each ray gets, so
 * the lit shape on screen is the one ships are tested against.
 */
function traceBeam( ctx, scene, state ) {
	const { night, rows } = scene;
	const { world } = night;
	const { width, height, lampX, lampY } = world;
	const half = night.rules.half;
	const far = width + height;
	const rays = Math.max( 10, Math.ceil( ( half * 2 ) / ( 1.2 * DEGREE ) ) );
	const points = [ [ lampX + 0.5, lampY + 0.5 ] ];
	for ( let index = 0; index <= rays; index++ ) {
		const angle = state.beam.angle - half + ( half * 2 * index ) / rays;
		const distance = reach( world, state.puffs, angle, far );
		points.push( [ lampX + 0.5 + Math.sin( angle ) * distance, lampY + 0.5 - Math.cos( angle ) * distance ] );
	}
	// Scan the outline row by row.
	for ( const row of rows ) {
		row.length = 0;
	}
	for ( let index = 0; index < points.length; index++ ) {
		let [ x0, y0 ] = points[ index ];
		let [ x1, y1 ] = points[ ( index + 1 ) % points.length ];
		if ( y0 === y1 ) {
			continue;
		}
		if ( y0 > y1 ) {
			[ x0, y0, x1, y1 ] = [ x1, y1, x0, y0 ];
		}
		const first = Math.max( 0, Math.ceil( y0 - 0.5 ) );
		const last = Math.min( height - 1, Math.ceil( y1 - 0.5 ) - 1 );
		const slope = ( x1 - x0 ) / ( y1 - y0 );
		for ( let y = first; y <= last; y++ ) {
			rows[ y ].push( x0 + ( y + 0.5 - y0 ) * slope );
		}
	}
	for ( let y = 0; y < height; y++ ) {
		const row = rows[ y ];
		if ( row.length < 2 ) {
			continue;
		}
		row.sort( ( a, b ) => a - b );
		for ( let index = 0; index + 1 < row.length; index += 2 ) {
			const from = Math.max( 0, Math.round( row[ index ] ) );
			const to = Math.min( width, Math.round( row[ index + 1 ] ) );
			if ( to <= from ) {
				continue;
			}
			ctx.rect( from, y, to - from, 1 );
			// A dithered fringe, two pixels deep, softens the edge.
			for ( let out = 1; out <= 2; out++ ) {
				const mask = out === 1 ? 1 : 3;
				if ( ( ( from - out + y ) & mask ) === 0 ) {
					ctx.rect( from - out, y, 1, 1 );
				}
				if ( ( ( to + out - 1 + y ) & mask ) === 0 ) {
					ctx.rect( to + out - 1, y, 1, 1 );
				}
			}
		}
	}
	// The lamp's own glow.
	traceDisc( ctx, lampX, lampY, RULES.beam.glow );
}

function traceDisc( ctx, centerX, centerY, radius ) {
	for ( let row = -radius; row <= radius; row++ ) {
		const half = Math.round( Math.sqrt( radius * radius - row * row ) );
		if ( half > 0 ) {
			ctx.rect( Math.round( centerX ) - half, Math.round( centerY ) + row, half * 2, 1 );
		}
	}
}

function drawFog( ctx, puffs, fill ) {
	for ( const puff of puffs ) {
		disc( ctx, puff.x, puff.y, puff.r, fill );
	}
}

/** Four corners around a place: the shape that says "this one". */
function corners( ctx, x, top, bottom, wide, thick ) {
	for ( const sx of [ -1, 1 ] ) {
		for ( const sy of [ 0, 1 ] ) {
			const cx = x + sx * wide;
			const cy = sy ? bottom : top;
			ctx.fillRect( sx < 0 ? cx : cx - 3, sy ? cy - thick + 1 : cy, 4, thick );
			ctx.fillRect( sx < 0 ? cx : cx - thick + 1, sy ? cy - 3 : cy, thick, 4 );
		}
	}
}

/** Surf at the place a marked ship is heading for, so the cause shows before the crash. */
function drawThreat( ctx, scene, ship, frame ) {
	const { night, palette: p } = scene;
	ctx.fillStyle = p.mist;
	if ( ship.threat === 'rock' && night.rocks[ ship.rock ] ) {
		const rows = rockRows( night.rocks[ ship.rock ] );
		const foot = rows[ rows.length - 1 ];
		for ( let x = foot.x - 2 + frame; x < foot.x + foot.width + 2; x += 3 ) {
			ctx.fillRect( x, foot.y + 2, 2, 1 );
		}
		// And a glint on its crown.
		ctx.fillRect( rows[ 0 ].x, rows[ 0 ].y - 1, rows[ 0 ].width, 1 );
	} else if ( ship.threat === 'coast' ) {
		const reach = ship.impact * ship.speed;
		const y = Math.round( ship.y + Math.cos( ship.heading ) * reach );
		const left = ship.x + Math.sin( ship.heading ) * reach < night.world.width / 2;
		for ( let row = y - 7; row <= y + 7; row += 2 ) {
			const edge = Math.round( coast( night.world, row ) );
			ctx.fillRect( left ? edge + ( ( row + frame ) % 4 ? 0 : 1 ) : night.world.width - edge - 2 - ( ( row + frame ) % 4 ? 0 : 1 ), row, 2, 1 );
		}
	}
}

function drawShip( ctx, scene, ship, { time, still, flare } ) {
	const p = scene.palette;
	const flipped = ship.heading < -0.03;
	const rows = ( flipped ? SHIPS_LEFT : SHIPS )[ ship.kind ];
	const x = Math.round( ship.x );
	const y = Math.round( ship.y );
	const left = x - Math.floor( rows[ 0 ].length / 2 );
	const top = y + 4 - rows.length;
	// A wake behind, which shows where the ship is heading.
	ctx.fillStyle = ship.lit ? p.mist : p.dusk;
	for ( let step = 1; step <= 3; step++ ) {
		const back = step * 3 + 2;
		ctx.fillRect( Math.round( ship.x - Math.sin( ship.heading ) * back ), Math.round( ship.y - Math.cos( ship.heading ) * back ) - 2, step === 3 ? 1 : 2, 1 );
	}
	sprite( ctx, rows, ship.lit ? scene.lit_ : scene.dark_, left, top );
	const light = LIGHTS[ ship.kind ];
	const lightX = left + ( flipped ? light.width - 1 - light.x : light.x );
	if ( ! ship.lit ) {
		// The running light, big enough to find in the dark.
		ctx.fillStyle = p.volt;
		ctx.fillRect( lightX - ( flipped ? 0 : 1 ), top + light.y, 2, 2 );
	}
	if ( flare ) {
		// The lantern flares as the helm answers: the save, as it happens.
		ctx.fillStyle = p.ink;
		ctx.fillRect( lightX - 3, top + light.y - 1, 7, 3 );
		ctx.fillRect( lightX - 1, top + light.y - 3, 3, 7 );
		ctx.fillStyle = p.volt;
		ctx.fillRect( lightX - 2, top + light.y, 5, 1 );
		ctx.fillRect( lightX, top + light.y - 2, 1, 5 );
		ctx.fillStyle = p.paper;
		ctx.fillRect( lightX, top + light.y, 1, 1 );
	}

	if ( ! ship.inDanger ) {
		return;
	}
	// The danger mark, and corners around the ship: shapes, so they read
	// in the dark and in sepia. The corners are steady, then thicken and
	// blink when time is short; when motion is reduced they never blink.
	const urgent = ship.urgent;
	const on = still || ! urgent || Math.floor( time * 6 ) % 2 === 0;
	sprite( ctx, MARK, scene.lit_, x - 3, top - MARK.length - 2 );
	if ( on ) {
		ctx.fillStyle = p.ember;
		corners( ctx, x, top - 1, y + 5, Math.floor( rows[ 0 ].length / 2 ) + 3, urgent ? 2 : 1 );
	}
}

/**
 * Draws one frame of the bay.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  scene        From createScene().
 * @param {Object}  view
 * @param {Object}  view.state   The simulation state.
 * @param {number}  view.time    Seconds, for the animation frames.
 * @param {number}  view.x       Where the bay's left edge goes on the canvas.
 * @param {number}  view.y       Where its top edge goes.
 * @param {boolean} view.still   True when the player asked for reduced motion.
 * @param {number}  view.reveal  Seconds of lightning left to show.
 * @param {Array}   view.moored  Ships in the harbor: { kind, berth, age, fromX, fromY }.
 * @param {Array}   view.sparks  Flourishes: { x, y, age, span }.
 * @param {Array}   view.ticks   Ships just made safe: { x, y, age }.
 * @param {Array}   view.flares  Ids of ships whose lanterns are flaring.
 * @param {boolean} view.glow    True for the frames the beam burns brighter.
 * @param {Array}   view.rain    Rain streaks: { x, y }, as shares of the bay's width and height.
 * @param {?Object} view.lost    The wreck being shown: { x, y, age }.
 */
export function drawScene( ctx, scene, { state, time, x = 0, y = 0, still = false, reveal = 0, moored = [], sparks = [], ticks = [], flares = [], glow = false, rain = [], lost = null } ) {
	const { night, palette: p } = scene;
	const { world } = night;
	const { width, height } = world;
	const frame = still ? 0 : Math.floor( time * 2 ) % 2;

	ctx.save();
	ctx.translate( x, y );
	ctx.beginPath();
	ctx.rect( 0, 0, width, height );
	ctx.clip();

	// The night.
	ctx.drawImage( scene.dark[ frame ], 0, 0 );
	if ( state.puffs.length ) {
		drawFog( ctx, state.puffs, dither( ctx, p.dusk, 7 ) );
	}

	// The light: the beam, or all of it while lightning shows.
	if ( reveal > 0 && still ) {
		ctx.drawImage( scene.woven[ frame ], 0, 0 );
		if ( state.puffs.length ) {
			drawFog( ctx, state.puffs, dither( ctx, p.dusk, 7 ) );
		}
	}
	ctx.save();
	ctx.beginPath();
	if ( reveal > 0 && ! still ) {
		ctx.rect( 0, 0, width, height );
	} else {
		traceBeam( ctx, scene, state );
		if ( lost ) {
			// What the ship hit stays lit for a moment.
			traceDisc( ctx, lost.x, lost.y, 15 );
		}
	}
	ctx.clip();
	ctx.drawImage( scene.lit[ frame ], 0, 0 );
	if ( state.puffs.length ) {
		// Fog in the light glows; the beam only gets so far into it.
		drawFog( ctx, state.puffs, dither( ctx, p.mist, 6 ) );
	}
	if ( glow && ! still ) {
		// The beam burns warmer for a few frames when a ship answers it.
		ctx.fillStyle = dither( ctx, p.volt, 2 );
		ctx.fillRect( 0, 0, width, height );
	}
	ctx.restore();

	// The town and the harbor.
	ctx.drawImage( scene.shore, 0, 0 );
	// Back rows first, so the front row overlaps them.
	const rowOf = ( boat ) => scene.berths[ boat.berth % scene.berths.length ].y;
	for ( const boat of moored.slice().sort( ( a, b ) => rowOf( a ) - rowOf( b ) ) ) {
		const berth = scene.berths[ boat.berth % scene.berths.length ];
		// A ship steps in from where it arrived, then sits.
		const share = Math.min( 1, Math.floor( boat.age / 0.12 ) / 6 );
		const bx = Math.round( boat.fromX + ( berth.x - boat.fromX ) * share );
		const by = Math.round( boat.fromY + ( berth.y - boat.fromY ) * share );
		const rows = ( berth.x < world.lampX ? SHIPS : SHIPS_LEFT )[ boat.kind ];
		const left = bx - Math.floor( rows[ 0 ].length / 2 );
		const top = by + 1 - rows.length;
		sprite( ctx, rows, scene.lit_, left, top );
		// The crew waves a lantern for a moment.
		if ( boat.age < 2.2 && ! still ) {
			const swing = [ -2, 0, 2, 0 ][ Math.floor( boat.age * 5 ) % 4 ];
			ctx.fillStyle = p.ink;
			ctx.fillRect( bx + swing - 1, top - 4, 4, 4 );
			ctx.fillStyle = p.volt;
			ctx.fillRect( bx + swing, top - 3, 2, 2 );
		} else if ( boat.age < 2.2 ) {
			ctx.fillStyle = p.volt;
			ctx.fillRect( bx, top - 3, 2, 2 );
		}
	}

	// Wrecks stay where they happened, kept whole on the screen.
	const inside = ( value, margin ) => Math.max( margin, Math.min( width - margin, Math.round( value ) ) );
	for ( const wreck of state.wrecks ) {
		sprite( ctx, WRECK, lost && lost.id === wreck.id ? scene.lit_ : scene.dark_, inside( wreck.x, 5 ) - 4, Math.round( wreck.y ) - 5 );
	}
	for ( const ship of state.ships ) {
		if ( ship.inDanger ) {
			drawThreat( ctx, scene, ship, frame );
		}
	}
	for ( const ship of state.ships ) {
		drawShip( ctx, scene, ship, { time, still, flare: flares.includes( ship.id ) } );
	}

	if ( lost ) {
		// Corners around the wreck, so there is no doubt which ship it was.
		const on = still || Math.floor( lost.age * 8 ) % 2 === 0;
		ctx.fillStyle = on ? p.ember : p.paper;
		corners( ctx, inside( lost.x, 13 ), Math.round( lost.y ) - 11, Math.round( lost.y ) + 9, 11, 1 );
	}

	// A tick where a ship was made safe: three frames, then gone.
	for ( const tick of ticks ) {
		const rows = still || tick.age > 0.1 ? TICK : TICK.slice( 2, 5 );
		sprite( ctx, rows, scene.lit_, Math.round( tick.x ) - 3, Math.round( tick.y ) - ( tick.age > 0.3 && ! still ? 1 : 0 ) );
	}

	// A ring of sparks for a close call.
	for ( const spark of sparks ) {
		const share = spark.age / spark.span;
		const radius = still ? 9 : 5 + Math.floor( share * 5 ) * 2;
		ctx.fillStyle = share > 0.6 ? p.voltDeep : p.volt;
		for ( let index = 0; index < 8; index++ ) {
			const angle = ( index / 8 ) * Math.PI * 2;
			ctx.fillRect( Math.round( spark.x + Math.cos( angle ) * radius ), Math.round( spark.y - 3 + Math.sin( angle ) * radius ), index % 2 ? 1 : 2, index % 2 ? 2 : 1 );
		}
	}

	ctx.fillStyle = p.haze;
	for ( const drop of rain ) {
		const rx = Math.floor( drop.x * width );
		const ry = Math.floor( drop.y * height );
		ctx.fillRect( rx, ry, 1, 2 );
		ctx.fillRect( rx - 1, ry + 2, 1, 2 );
	}

	if ( reveal > RULES.flash - 0.14 && ! still ) {
		// The bolt itself, for the first frames of a strike.
		const random = seeded( Math.floor( state.time * 10 ) + 3 );
		let bx = Math.round( width * ( 0.2 + random() * 0.6 ) );
		ctx.fillStyle = p.paper;
		for ( let by = 0; by < world.top + world.bayHeight * 0.3; by += 5 ) {
			const next = bx + Math.round( ( random() - 0.5 ) * 9 );
			ctx.fillRect( Math.min( bx, next ), by, Math.abs( next - bx ) + 1, 1 );
			ctx.fillRect( next, by, 1, 5 );
			bx = next;
		}
	}
	ctx.restore();
}
