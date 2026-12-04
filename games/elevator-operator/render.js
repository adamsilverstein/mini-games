/**
 * Draws the building. The parts that never change in a round (walls,
 * furniture, the shaft, the roof) are painted once to an offscreen canvas;
 * the car, the people and the marks around them are drawn over it each frame.
 *
 * Everything is placed on whole art pixels and colored by palette role, so
 * it reads in both looks. Whatever matters is told by shape first: a floor
 * by its sign's outline and its furniture, a type by its silhouette, a
 * passenger about to storm off by shaking, steam and a blinking mark.
 */

import { dither, disc } from '../../design-system/pixel.js';
import { CAR, PATIENCE, TYPES, secondsLeft, share } from './rules.js';
import { SIZES } from './layout.js';
import { FIGURES, FIGURE_HEIGHT, OPERATOR, DIGITS, DIGIT_WIDTH, DIGIT_HEIGHT, SIGNS, SIGN_WIDTH, SIGN_HEIGHT } from './sprites.js';

/*
 * Small pieces: digits, signs, figures.
 */

/** Draws a string of digits (and x, +, !) at a whole-pixel scale. Returns its width. */
export function drawDigits( ctx, text, x, y, color, size = 1, outline = null ) {
	const glyphs = String( text ).split( '' );
	const pitch = DIGIT_WIDTH + 1;
	const width = glyphs.length * pitch * size - size;
	const paint = ( offsetX, offsetY, fill ) => {
		ctx.fillStyle = fill;
		glyphs.forEach( ( glyph, index ) => {
			const rows = DIGITS[ glyph ];
			if ( ! rows ) {
				return;
			}
			rows.forEach( ( row, rowIndex ) => {
				for ( let column = 0; column < DIGIT_WIDTH; column++ ) {
					if ( row[ column ] === '#' ) {
						ctx.fillRect( x + offsetX + ( index * pitch + column ) * size, y + offsetY + rowIndex * size, size, size );
					}
				}
			} );
		} );
	};
	if ( outline ) {
		for ( const [ offsetX, offsetY ] of [ [ -1, 0 ], [ 1, 0 ], [ 0, -1 ], [ 0, 1 ], [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ] ) {
			paint( offsetX, offsetY, outline );
		}
	}
	paint( 0, 0, color );
	return width;
}

/** How far a sign's outline is inset on each row, by shape. */
function inset( shape, row ) {
	const fromEdge = Math.min( row, SIGN_HEIGHT - 1 - row );
	if ( shape === 1 ) {
		// Cut corners, top and bottom.
		return Math.max( 0, 2 - fromEdge );
	}
	if ( shape === 2 ) {
		// An arched top.
		return Math.max( 0, 2 - row );
	}
	return 0;
}

/**
 * A floor's sign: its number on a tile whose fill and outline belong to
 * that floor. `alarm` swaps it for the danger mark.
 */
export function drawSign( ctx, p, x, y, floor, alarm = false ) {
	const sign = SIGNS[ floor % SIGNS.length ];
	const shape = alarm ? 0 : sign.shape;
	for ( let row = 0; row < SIGN_HEIGHT; row++ ) {
		const edge = inset( shape, row );
		ctx.fillStyle = p.ink;
		ctx.fillRect( x + edge, y + row, SIGN_WIDTH - edge * 2, 1 );
		if ( row > 0 && row < SIGN_HEIGHT - 1 ) {
			const inner = Math.max( edge, inset( shape, row - 1 ), inset( shape, row + 1 ) ) + 1;
			ctx.fillStyle = alarm ? p.ember : p[ sign.fill ];
			ctx.fillRect( x + inner, y + row, SIGN_WIDTH - inner * 2, 1 );
		}
	}
	drawDigits( ctx, alarm ? '!' : floor + 1, x + 2, y + 2, alarm ? p.paper : p.ink );
}

const sprites = new Map();

/** A figure as a small canvas, cached by type, mood, part and palette. */
function figureSprite( p, rows, legendKey, legend, flip ) {
	const key = `${ legendKey }/${ flip ? 'f' : 'n' }/${ p.ink }${ p.paper }${ p.ember }`;
	if ( ! sprites.has( key ) ) {
		const canvas = new OffscreenCanvas( rows[ 0 ].length, rows.length );
		const ctx = canvas.getContext( '2d' );
		rows.forEach( ( row, rowIndex ) => {
			for ( let column = 0; column < row.length; column++ ) {
				const color = legend[ row[ column ] ];
				if ( color ) {
					ctx.fillStyle = color;
					ctx.fillRect( flip ? row.length - 1 - column : column, rowIndex, 1, 1 );
				}
			}
		} );
		sprites.set( key, canvas );
	}
	return sprites.get( key );
}

const BLANK = '.........';

/**
 * Draws a passenger with their feet on `feet`.
 *
 * @param {Object}  options
 * @param {boolean} options.fuming Red in the face.
 * @param {number}  options.lift   Art pixels the hat is raised, for a tip of the hat.
 * @param {boolean} options.flip   Facing left.
 */
export function drawFigure( ctx, p, type, x, feet, { fuming = false, lift = 0, flip = false } = {} ) {
	const figure = FIGURES[ type ] || FIGURES.clerk;
	const legend = {
		k: p.ink,
		s: fuming ? p.ember : p.paper,
		e: p.ink,
		h: p[ figure.hat ],
		c: p[ figure.coat ],
		d: p[ `${ figure.coat }Deep` ],
		p: p.paper,
		b: p.voltDeep,
		g: p.volt,
	};
	const y = feet - FIGURE_HEIGHT;
	if ( lift > 0 && figure.hatRows ) {
		// The hat comes off: the body with a bare crown, and the hat above it.
		const body = figure.rows.map( ( row, index ) => ( index < figure.hatRows - 1 ? BLANK : index === figure.hatRows - 1 ? '..kkkkk..' : row ) );
		const hat = figure.rows.slice( 0, figure.hatRows );
		ctx.drawImage( figureSprite( p, body, `${ type }-body-${ fuming }`, legend, flip ), x, y );
		ctx.drawImage( figureSprite( p, hat, `${ type }-hat`, legend, flip ), x + ( flip ? -1 : 1 ), y - lift );
		return;
	}
	ctx.drawImage( figureSprite( p, figure.rows, `${ type }-${ fuming }`, legend, flip ), x, y );
	if ( lift > 0 ) {
		// No hat to tip: a hand goes up instead.
		ctx.fillStyle = p.ink;
		ctx.fillRect( x + ( flip ? -1 : 7 ), y + figure.top + 2 - Math.min( 2, lift ), 3, 4 );
		ctx.fillStyle = p.paper;
		ctx.fillRect( x + ( flip ? 0 : 8 ), y + figure.top + 3 - Math.min( 2, lift ), 1, 2 );
	}
}

/** A passenger's sign and patience bar, above where they stand. */
function drawNeeds( ctx, p, passenger, x, feet, time, calm, blink = 5 ) {
	const top = feet - FIGURE_HEIGHT - 2 - SIGN_HEIGHT;
	const urgent = secondsLeft( passenger ) <= PATIENCE.warn;
	// Close to storming off, the sign blinks to the danger mark and back.
	drawSign( ctx, p, x, top, passenger.to, urgent && Math.floor( time * blink ) % 2 === 0 );
	// The bar: what is left of their patience.
	ctx.fillStyle = p.ink;
	ctx.fillRect( x, top + SIGN_HEIGHT - 1, SIGN_WIDTH, 3 );
	ctx.fillStyle = p.dusk;
	ctx.fillRect( x + 1, top + SIGN_HEIGHT, SIGN_WIDTH - 2, 1 );
	const left = Math.max( 3, Math.ceil( share( passenger ) * SIGN_WIDTH ) );
	// The lightest tone, so the bar reads in sepia too; the danger color once it is nearly gone.
	ctx.fillStyle = urgent ? p.ember : p.paper;
	ctx.fillRect( x + 1, top + SIGN_HEIGHT, Math.max( 1, left - 2 ), 1 );
	if ( calm ) {
		// The calm after a strike: every bar is held, and shows it by going dotted.
		ctx.fillStyle = p.ink;
		for ( let dot = x + 2; dot < x + SIGN_WIDTH - 1; dot += 2 ) {
			ctx.fillRect( dot, top + SIGN_HEIGHT, 1, 1 );
		}
	}
}

/** Two puffs of steam rising from someone furious. */
function drawSteam( ctx, p, x, y, time, seed ) {
	const phase = ( time * 2.2 + seed * 0.37 ) % 1;
	ctx.fillStyle = p.paper;
	ctx.fillRect( x + 1, y - Math.floor( phase * 4 ), 2, 1 );
	ctx.fillRect( x + 6, y - Math.floor( ( ( phase + 0.5 ) % 1 ) * 4 ), 2, 1 );
}

/*
 * The building, painted once.
 */

/** Furniture and wallpaper for each floor, bottom to top. Each draws inside one wing. */
const ROOMS = [
	// Lobby: checkered floor, a revolving door, a palm in a pot, a clock.
	( ctx, p, box ) => {
		for ( let x = box.x; x < box.x + box.w; x += 4 ) {
			ctx.fillStyle = ( ( x - box.x ) / 4 ) % 2 ? p.mist : p.haze;
			ctx.fillRect( x, box.floor, Math.min( 4, box.x + box.w - x ), 1 );
		}
		if ( box.side === 'right' ) {
			const doorX = box.x + box.w - 18;
			ctx.fillStyle = p.haze;
			ctx.fillRect( doorX, box.floor - 20, 16, 20 );
			ctx.fillStyle = p.void;
			ctx.fillRect( doorX + 1, box.floor - 19, 14, 19 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( doorX + 7, box.floor - 19, 2, 19 );
			ctx.fillRect( doorX + 3, box.floor - 12, 10, 1 );
			// The palm.
			ctx.fillStyle = p.voltDeep;
			ctx.fillRect( box.x + 5, box.floor - 5, 6, 5 );
			ctx.fillStyle = p.moss;
			ctx.fillRect( box.x + 7, box.floor - 13, 2, 8 );
			ctx.fillRect( box.x + 3, box.floor - 14, 4, 2 );
			ctx.fillRect( box.x + 9, box.floor - 15, 4, 2 );
			ctx.fillRect( box.x + 2, box.floor - 11, 3, 2 );
			ctx.fillRect( box.x + 11, box.floor - 12, 3, 2 );
		} else {
			disc( ctx, box.x + box.w - 9, box.top + 7, 4, p.mist );
			disc( ctx, box.x + box.w - 9, box.top + 7, 3, p.night );
			ctx.fillStyle = p.paper;
			ctx.fillRect( box.x + box.w - 9, box.top + 5, 1, 3 );
			ctx.fillRect( box.x + box.w - 9, box.top + 7, 2, 1 );
		}
	},
	// Office: a desk with a typewriter, a filing cabinet, window blinds.
	( ctx, p, box ) => {
		ctx.fillStyle = p.dusk;
		for ( let y = box.top + 4; y < box.top + 14; y += 2 ) {
			ctx.fillRect( box.x + 4, y, 14, 1 );
		}
		if ( box.side === 'right' ) {
			ctx.fillStyle = p.haze;
			ctx.fillRect( box.x + 4, box.floor - 9, 22, 2 );
			ctx.fillRect( box.x + 5, box.floor - 7, 2, 7 );
			ctx.fillRect( box.x + 23, box.floor - 7, 2, 7 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( box.x + 9, box.floor - 13, 8, 4 );
			ctx.fillStyle = p.paper;
			ctx.fillRect( box.x + 11, box.floor - 16, 4, 3 );
			// The cabinet.
			ctx.fillStyle = p.haze;
			ctx.fillRect( box.x + box.w - 13, box.floor - 18, 10, 18 );
			ctx.fillStyle = p.night;
			for ( let y = box.floor - 16; y < box.floor - 2; y += 5 ) {
				ctx.fillRect( box.x + box.w - 12, y, 8, 3 );
			}
		}
	},
	// Cafe: a round table and stools, a hanging lamp, cups on a shelf.
	( ctx, p, box ) => {
		ctx.fillStyle = p.dusk;
		for ( let x = box.x + 3; x < box.x + box.w - 2; x += 6 ) {
			ctx.fillRect( x, box.top + 3, 3, 3 );
		}
		if ( box.side === 'right' ) {
			const tableX = box.x + Math.floor( box.w / 2 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( tableX - 7, box.floor - 9, 14, 2 );
			ctx.fillRect( tableX - 1, box.floor - 7, 2, 7 );
			ctx.fillRect( tableX - 4, box.floor - 1, 8, 1 );
			ctx.fillStyle = p.haze;
			ctx.fillRect( tableX - 15, box.floor - 6, 5, 2 );
			ctx.fillRect( tableX - 13, box.floor - 4, 1, 4 );
			ctx.fillRect( tableX + 10, box.floor - 6, 5, 2 );
			ctx.fillRect( tableX + 12, box.floor - 4, 1, 4 );
			// A cup, steaming.
			ctx.fillStyle = p.paper;
			ctx.fillRect( tableX - 2, box.floor - 12, 4, 3 );
			ctx.fillRect( tableX, box.floor - 15, 1, 2 );
			// The lamp.
			ctx.fillStyle = p.haze;
			ctx.fillRect( tableX, box.top, 1, 6 );
			ctx.fillStyle = p.volt;
			ctx.fillRect( tableX - 3, box.top + 6, 7, 2 );
			ctx.fillRect( tableX - 1, box.top + 5, 3, 1 );
		}
	},
	// Gym: a punch bag on a chain, a rack of dumbbells, wall bars.
	( ctx, p, box ) => {
		ctx.fillStyle = p.dusk;
		for ( let x = box.x + 3; x < box.x + 15; x += 3 ) {
			ctx.fillRect( x, box.top + 3, 1, box.floor - box.top - 3 );
		}
		if ( box.side === 'right' ) {
			const bagX = box.x + 12;
			ctx.fillStyle = p.mist;
			ctx.fillRect( bagX + 2, box.top, 1, 6 );
			ctx.fillStyle = p.haze;
			ctx.fillRect( bagX, box.top + 6, 6, 14 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( bagX, box.top + 9, 6, 1 );
			// Dumbbells on a rack.
			const rackX = box.x + box.w - 24;
			ctx.fillStyle = p.haze;
			ctx.fillRect( rackX, box.floor - 6, 20, 1 );
			ctx.fillRect( rackX + 1, box.floor - 6, 1, 6 );
			ctx.fillRect( rackX + 18, box.floor - 6, 1, 6 );
			ctx.fillStyle = p.paper;
			for ( let x = rackX + 2; x < rackX + 17; x += 8 ) {
				ctx.fillRect( x, box.floor - 10, 2, 4 );
				ctx.fillRect( x + 2, box.floor - 9, 3, 2 );
				ctx.fillRect( x + 5, box.floor - 10, 2, 4 );
			}
		}
	},
	// Library: shelves of books to the ceiling, a reading lamp.
	( ctx, p, box ) => {
		if ( box.side === 'right' ) {
			const tones = [ p.haze, p.mist, p.dusk, p.haze, p.paper, p.dusk ];
			for ( let shelf = 0; shelf * 9 < box.floor - box.top - 6; shelf++ ) {
				const y = box.floor - 9 - shelf * 9;
				ctx.fillStyle = p.haze;
				ctx.fillRect( box.x + 3, y + 8, box.w - 6, 1 );
				for ( let x = box.x + 4, index = shelf; x < box.x + box.w - 5; x += 2, index++ ) {
					ctx.fillStyle = tones[ ( index * 7 ) % tones.length ];
					const tall = 5 + ( ( index * 5 ) % 3 );
					ctx.fillRect( x, y + 8 - tall, 2, tall );
				}
			}
		} else {
			ctx.fillStyle = p.dusk;
			for ( let y = box.top + 5; y < box.floor - 3; y += 6 ) {
				ctx.fillRect( box.x + 3, y, box.w - 6, 1 );
			}
		}
	},
	// Salon: a big mirror, a chair on a pedestal, a striped pole.
	( ctx, p, box ) => {
		ctx.fillStyle = p.dusk;
		for ( let offset = 0; offset < box.w - 6; offset += 5 ) {
			ctx.fillRect( box.x + 3 + offset, box.top + 3 + ( ( offset / 5 ) % 2 ) * 2, 2, 2 );
		}
		if ( box.side === 'right' ) {
			ctx.fillStyle = p.mist;
			ctx.fillRect( box.x + 6, box.top + 6, 12, 13 );
			ctx.fillStyle = p.ice;
			ctx.fillRect( box.x + 7, box.top + 7, 10, 11 );
			ctx.fillStyle = p.paper;
			ctx.fillRect( box.x + 8, box.top + 8, 1, 4 );
			ctx.fillRect( box.x + 10, box.top + 8, 1, 2 );
			// The chair.
			const chairX = box.x + 24;
			ctx.fillStyle = p.haze;
			ctx.fillRect( chairX, box.floor - 13, 3, 8 );
			ctx.fillRect( chairX, box.floor - 7, 10, 3 );
			ctx.fillRect( chairX + 4, box.floor - 4, 2, 3 );
			ctx.fillRect( chairX + 1, box.floor - 1, 8, 1 );
			// The pole.
			const poleX = box.x + box.w - 8;
			for ( let band = 0; band < 8; band++ ) {
				ctx.fillStyle = band % 2 ? p.paper : p.hot;
				ctx.fillRect( poleX, box.floor - 18 + band * 2, 3, 2 );
			}
			ctx.fillStyle = p.mist;
			ctx.fillRect( poleX - 1, box.floor - 19, 5, 1 );
			ctx.fillRect( poleX - 1, box.floor - 2, 5, 2 );
		}
	},
	// Ballroom: a grand piano, a chandelier, tall drapes.
	( ctx, p, box ) => {
		ctx.fillStyle = p.dusk;
		ctx.fillRect( box.x + 2, box.top + 1, 5, box.floor - box.top - 4 );
		ctx.fillRect( box.x + box.w - 7, box.top + 1, 5, box.floor - box.top - 4 );
		if ( box.side === 'right' ) {
			const pianoX = box.x + 10;
			ctx.fillStyle = p.haze;
			ctx.fillRect( pianoX, box.floor - 10, 22, 5 );
			ctx.fillRect( pianoX + 6, box.floor - 15, 16, 5 );
			ctx.fillRect( pianoX + 2, box.floor - 5, 2, 5 );
			ctx.fillRect( pianoX + 18, box.floor - 5, 2, 5 );
			ctx.fillStyle = p.paper;
			ctx.fillRect( pianoX, box.floor - 10, 6, 2 );
			ctx.fillStyle = p.ink;
			ctx.fillRect( pianoX + 1, box.floor - 10, 1, 1 );
			ctx.fillRect( pianoX + 3, box.floor - 10, 1, 1 );
			// The chandelier.
			const lightX = box.x + Math.floor( box.w / 2 ) + 6;
			ctx.fillStyle = p.mist;
			ctx.fillRect( lightX, box.top, 1, 4 );
			ctx.fillRect( lightX - 5, box.top + 4, 11, 1 );
			ctx.fillStyle = p.volt;
			ctx.fillRect( lightX - 5, box.top + 5, 1, 2 );
			ctx.fillRect( lightX, box.top + 5, 1, 3 );
			ctx.fillRect( lightX + 5, box.top + 5, 1, 2 );
		}
	},
	// Greenhouse: glass panes, plants in pots along the floor, a hanging basket.
	( ctx, p, box ) => {
		ctx.fillStyle = p.dusk;
		for ( let x = box.x + 6; x < box.x + box.w - 3; x += 9 ) {
			ctx.fillRect( x, box.top + 1, 1, box.floor - box.top - 1 );
		}
		ctx.fillRect( box.x + 2, box.top + 9, box.w - 4, 1 );
		if ( box.side === 'right' ) {
			for ( let x = box.x + 6, index = 0; x < box.x + box.w - 8; x += 11, index++ ) {
				const tall = 6 + ( index % 3 ) * 4;
				ctx.fillStyle = p.voltDeep;
				ctx.fillRect( x, box.floor - 4, 5, 4 );
				ctx.fillStyle = p.moss;
				ctx.fillRect( x + 2, box.floor - 4 - tall, 1, tall );
				ctx.fillRect( x, box.floor - 3 - tall, 5, 2 );
				ctx.fillRect( x + 1, box.floor - 5 - tall, 3, 2 );
				if ( index % 2 ) {
					ctx.fillRect( x - 1, box.floor - tall, 2, 2 );
					ctx.fillRect( x + 4, box.floor + 2 - tall, 2, 2 );
				}
			}
		}
	},
	// Observatory: a telescope on a tripod, a round window full of stars.
	( ctx, p, box ) => {
		if ( box.side === 'right' ) {
			const windowX = box.x + box.w - 13;
			disc( ctx, windowX, box.top + 11, 8, p.haze );
			disc( ctx, windowX, box.top + 11, 7, p.void );
			ctx.fillStyle = p.paper;
			ctx.fillRect( windowX - 3, box.top + 8, 1, 1 );
			ctx.fillRect( windowX + 2, box.top + 13, 1, 1 );
			ctx.fillStyle = p.volt;
			ctx.fillRect( windowX + 1, box.top + 7, 2, 2 );
			// The telescope.
			const scopeX = box.x + 6;
			ctx.fillStyle = p.mist;
			for ( let step = 0; step < 14; step++ ) {
				ctx.fillRect( scopeX + step, box.floor - 9 - Math.floor( step * 0.7 ), 2, 3 );
			}
			ctx.fillStyle = p.haze;
			ctx.fillRect( scopeX + 6, box.floor - 9, 1, 9 );
			ctx.fillRect( scopeX + 3, box.floor - 3, 1, 3 );
			ctx.fillRect( scopeX + 9, box.floor - 3, 1, 3 );
			ctx.fillRect( scopeX + 4, box.floor - 5, 5, 1 );
		} else {
			ctx.fillStyle = p.dusk;
			for ( let index = 0; index < 9; index++ ) {
				ctx.fillRect( box.x + 4 + ( ( index * 17 ) % Math.max( 1, box.w - 8 ) ), box.top + 3 + ( ( index * 11 ) % 9 ), 1, 1 );
			}
		}
	},
];

/** Paints one floor: both wings, the slab under them, its plate. */
function paintFloor( ctx, p, layout, floor ) {
	const top = layout.rowTop( floor );
	const feet = layout.feetY( floor );
	const rightX = layout.shaftX + layout.shaftW;
	const wings = [
		{ side: 'left', x: layout.left, w: layout.shaftX - layout.left },
		{ side: 'right', x: rightX, w: layout.right - rightX },
	];
	for ( const wing of wings ) {
		ctx.fillStyle = p.night;
		ctx.fillRect( wing.x, top, wing.w, layout.floorH );
		ROOMS[ floor % ROOMS.length ]( ctx, p, { ...wing, top, floor: feet } );
		// The slab: a light edge to stand on, and its thickness.
		ctx.fillStyle = p.haze;
		ctx.fillRect( wing.x, feet, wing.w, 1 );
		ctx.fillStyle = p.dusk;
		ctx.fillRect( wing.x, feet + 1, wing.w, SIZES.slab - 1 );
	}
	// The plate: this floor's sign, on the outer wall where a queue never reaches.
	drawSign( ctx, p, layout.left, feet - SIGN_HEIGHT - 1, floor );
}

/**
 * Builds the picture of a building.
 *
 * @param {Object} layout  From createLayout().
 * @param {Object} palette From readPalette().
 * @return {Object} The scene.
 */
export function createScene( layout, palette ) {
	const p = palette;
	const back = new OffscreenCanvas( layout.width, layout.height );
	const ctx = back.getContext( '2d' );
	const { shaftX, shaftW, baseY, roofY, left, right } = layout;

	// A far skyline, so the building stands somewhere.
	for ( let index = 0, x = -4; x < layout.width; index++ ) {
		const wide = 14 + ( ( index * 13 ) % 12 );
		const tall = 30 + ( ( index * 29 ) % 70 );
		ctx.fillStyle = p.night;
		ctx.fillRect( x, baseY - tall, wide, tall );
		ctx.fillStyle = p.dusk;
		for ( let wy = baseY - tall + 4; wy < baseY - 6; wy += 7 ) {
			for ( let wx = x + 3; wx < x + wide - 3; wx += 5 ) {
				if ( ( wx * 7 + wy * 3 + index ) % 4 === 0 ) {
					ctx.fillRect( wx, wy, 2, 2 );
				}
			}
		}
		x += wide + 2;
	}
	// The pavement.
	ctx.fillStyle = p.dusk;
	ctx.fillRect( 0, baseY, layout.width, layout.height - baseY );
	ctx.fillStyle = p.haze;
	ctx.fillRect( 0, baseY, layout.width, 1 );
	ctx.fillStyle = p.night;
	for ( let x = 6; x < layout.width; x += 16 ) {
		ctx.fillRect( x, baseY + 3, 8, 1 );
	}

	for ( let floor = 0; floor < layout.floors; floor++ ) {
		paintFloor( ctx, p, layout, floor );
	}

	// The shaft: dark, with guide rails either side.
	ctx.fillStyle = p.ink;
	ctx.fillRect( shaftX, roofY, shaftW, baseY - roofY );
	ctx.fillStyle = p.night;
	ctx.fillRect( shaftX, roofY, 1, baseY - roofY );
	ctx.fillRect( shaftX + shaftW - 1, roofY, 1, baseY - roofY );
	for ( let floor = 0; floor < layout.floors; floor++ ) {
		// A sill at each landing.
		ctx.fillStyle = p.haze;
		ctx.fillRect( shaftX, layout.feetY( floor ), 2, 1 );
		ctx.fillRect( shaftX + shaftW - 2, layout.feetY( floor ), 2, 1 );
	}

	// Outer walls, and the roof: a stepped deco crown over the shaft.
	ctx.fillStyle = p.haze;
	ctx.fillRect( left - 1, roofY, 1, baseY - roofY );
	ctx.fillRect( right, roofY, 1, baseY - roofY );
	ctx.fillStyle = p.dusk;
	ctx.fillRect( left - 2, roofY - 3, right - left + 4, 3 );
	ctx.fillStyle = p.haze;
	ctx.fillRect( left - 2, roofY - 3, right - left + 4, 1 );
	ctx.fillStyle = p.dusk;
	ctx.fillRect( shaftX - 4, roofY - 5, shaftW + 8, 2 );
	ctx.fillRect( shaftX + 6, roofY - layout.roof, shaftW - 12, 2 );
	ctx.fillStyle = p.volt;
	ctx.fillRect( shaftX + Math.floor( shaftW / 2 ) - 1, roofY - layout.roof - 3, 2, 3 );

	return { layout, palette, back };
}

/*
 * Each frame.
 */

function drawCar( ctx, p, layout, view ) {
	const { run, time } = view;
	const car = run.car;
	const { carX, carW, floorH } = layout;
	const feet = Math.round( layout.feetY( car.pos ) ) + ( view.bounce || 0 );
	const top = feet + SIZES.slab - floorH;
	const center = carX + Math.floor( carW / 2 );

	// Cables, and the counterweight going the other way.
	ctx.fillStyle = p.haze;
	ctx.fillRect( center - 3, layout.roofY, 1, Math.max( 0, top - layout.roofY ) );
	ctx.fillRect( center + 2, layout.roofY, 1, Math.max( 0, top - layout.roofY ) );
	const weightY = Math.round( layout.feetY( layout.floors - 1 - car.pos ) ) - 14;
	if ( Math.abs( weightY - top ) > floorH ) {
		ctx.fillStyle = p.dusk;
		ctx.fillRect( layout.shaftX + layout.shaftW - 7, weightY, 4, 14 );
	}

	// The cab: brass frame, dark inside so the riders read.
	ctx.fillStyle = p.ink;
	ctx.fillRect( carX - 1, top - 1, carW + 2, floorH + 2 );
	ctx.fillStyle = p.voltDeep;
	ctx.fillRect( carX, top, carW, floorH );
	ctx.fillStyle = p.volt;
	ctx.fillRect( carX, top, carW, 1 );
	ctx.fillRect( carX, top, 1, floorH );
	ctx.fillStyle = dither( ctx, p.volt, 6 );
	ctx.fillRect( carX + 1, top + 1, carW - 2, 2 );
	ctx.fillStyle = p.void;
	ctx.fillRect( carX + 2, top + 3, carW - 4, floorH - 3 - SIZES.slab );
	// The floor of the cab, with a pip for each place: lit when taken.
	for ( let seat = 0; seat < CAR.capacity; seat++ ) {
		ctx.fillStyle = seat < run.riders.length ? p.paper : p.ink;
		ctx.fillRect( layout.seatX( seat ) + 4, feet + 1, 3, 1 );
	}
	// A fan of brass on the roof of the cab.
	ctx.fillStyle = p.volt;
	ctx.fillRect( center - 4, top - 2, 8, 1 );
	ctx.fillRect( center - 2, top - 3, 4, 1 );

	// The operator, at the lever.
	const legend = { k: p.ink, s: p.paper, e: p.ink, h: p.hot, c: p.hot, d: p.hotDeep, g: p.volt };
	ctx.drawImage( figureSprite( p, OPERATOR, 'operator', legend, false ), carX + 1, feet - FIGURE_HEIGHT - ( view.salute > 0 ? 1 : 0 ) );
	// With a kid aboard, every button on the panel is lit.
	if ( run.riders.some( ( rider ) => rider.type === 'kid' ) ) {
		ctx.fillStyle = Math.floor( time * 6 ) % 2 ? p.volt : p.ember;
		for ( let row = 0; row < 3; row++ ) {
			ctx.fillRect( carX + 2, top + 5 + row * 2, 1, 1 );
			ctx.fillRect( carX + 4, top + 5 + row * 2, 1, 1 );
		}
	}

	return { top, feet };
}

/** The gates on either side of the cab: they fold up as the doors open. */
function drawGates( ctx, p, layout, run, cab ) {
	const { carX, carW, floorH } = layout;
	const inner = floorH - 3 - SIZES.slab;
	const shut = Math.round( inner * ( 1 - run.car.door ) );
	for ( const x of [ carX, carX + carW - 2 ] ) {
		ctx.fillStyle = p.ink;
		ctx.fillRect( x, cab.top + 3, 2, inner );
		ctx.fillStyle = p.volt;
		for ( let y = 0; y < shut; y++ ) {
			// A lattice.
			ctx.fillRect( x + ( y % 2 ), cab.top + 3 + y, 1, 1 );
		}
	}
}

/**
 * Draws a frame.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene From createScene().
 * @param {Object} view  What to show: the run, where each passenger is, the marks, the crane.
 */
export function drawScene( ctx, scene, view ) {
	const { layout, palette: p } = scene;
	const { run, time, actors } = view;
	const still = view.still;
	const shake = ! still && view.shake > 0 ? ( Math.floor( time * 30 ) % 2 ? 1 : -1 ) : 0;
	ctx.save();
	ctx.translate( ( view.x || 0 ) + shake, view.y || 0 );
	ctx.drawImage( scene.back, 0, 0 );

	// The floor the car would stop at, while the thumb is steering.
	if ( view.aimed !== null && view.aimed !== undefined ) {
		const feet = layout.feetY( view.aimed );
		ctx.fillStyle = p.paper;
		ctx.fillRect( layout.left, feet, layout.right - layout.left, 1 );
		ctx.fillRect( layout.shaftX, feet - 1, 3, 3 );
		ctx.fillRect( layout.shaftX + layout.shaftW - 3, feet - 1, 3, 3 );
	}

	// The rush: the lobby's wing flashes before the crowd comes in.
	if ( view.rush > 0 && Math.floor( time * 4 ) % 2 === 0 ) {
		const top = layout.rowTop( 0 );
		ctx.fillStyle = p.volt;
		ctx.fillRect( layout.left, top, layout.shaftX - layout.left, 1 );
		ctx.fillRect( layout.left, top, 1, layout.floorH - SIZES.slab );
		drawDigits( ctx, '!', layout.left + 13, top + 4, p.volt, 2, p.ink );
	}

	const cab = drawCar( ctx, p, layout, view );

	// Everyone, wherever the game says they are.
	const plates = new Set();
	for ( const actor of actors ) {
		const feet = actor.inCar ? cab.feet : Math.round( layout.feetY( actor.floor ) );
		let x = Math.round( actor.x );
		let y = feet;
		const passenger = actor.passenger;
		const urgent = passenger && ! actor.gone && secondsLeft( passenger ) <= PATIENCE.warn;
		const fidget = passenger && ! actor.gone && share( passenger ) < PATIENCE.fidget;
		if ( ! still ) {
			if ( urgent ) {
				// Stamping on the spot.
				x += Math.floor( time * 14 + actor.id ) % 2 ? 1 : 0;
				y -= Math.floor( time * 7 + actor.id ) % 2;
			} else if ( fidget && ! actor.inCar ) {
				// Tapping a foot now and then.
				y -= Math.floor( time * 3 + actor.id * 0.7 ) % 3 === 0 ? 1 : 0;
			}
			if ( actor.hop ) {
				y -= actor.hop;
			}
		}
		// A figure stands under the middle of its sign.
		drawFigure( ctx, p, actor.type, x + 1, y, { fuming: urgent || actor.storming, lift: actor.lift || 0, flip: actor.flip } );
		if ( ( urgent || actor.storming ) && ! still ) {
			drawSteam( ctx, p, x + 1, y - FIGURE_HEIGHT + ( FIGURES[ actor.type ]?.top || 0 ) - 2, time, actor.id );
		}
		if ( passenger && ! actor.gone ) {
			drawNeeds( ctx, p, passenger, Math.round( actor.x ), feet, time, view.calm, still ? 1 : 5 );
			if ( urgent && ! actor.inCar ) {
				plates.add( actor.floor );
			}
		}
	}
	// A floor with someone about to storm off: its plate blinks the danger mark, at the wall.
	for ( const floor of plates ) {
		if ( Math.floor( time * ( still ? 1 : 5 ) ) % 2 === 0 ) {
			drawSign( ctx, p, layout.left, layout.feetY( floor ) - SIGN_HEIGHT - 1, floor, true );
		}
	}

	drawGates( ctx, p, layout, run, cab );

	// Coins and numbers rising from a delivery.
	for ( const pop of view.pops || [] ) {
		const rise = Math.round( pop.age * 22 );
		if ( pop.age < 0 ) {
			// Not yet: its passenger is still stepping out.
			continue;
		}
		const y = Math.round( layout.feetY( pop.floor ) ) - 18 - rise;
		if ( pop.kind === 'tip' ) {
			disc( ctx, pop.x - 5, y + 3, 3, p.ink );
			disc( ctx, pop.x - 5, y + 3, 2, p.volt );
			drawDigits( ctx, pop.text, pop.x, y, p.volt, 1, p.ink );
		} else if ( pop.kind === 'combo' ) {
			const size = pop.age < 0.12 && ! still ? 3 : 2;
			const width = String( pop.text ).length * ( DIGIT_WIDTH + 1 ) * size - size;
			drawDigits( ctx, pop.text, Math.round( pop.x - width / 2 ), y - 8, p.paper, size, p.ink );
		} else if ( pop.kind === 'strike' ) {
			// A cross that rises from where they stood.
			ctx.fillStyle = p.ink;
			for ( let step = -1; step < 8; step++ ) {
				ctx.fillRect( pop.x + step - 1, y + step - 1, 3, 3 );
				ctx.fillRect( pop.x + 6 - step - 1, y + step - 1, 3, 3 );
			}
			ctx.fillStyle = p.ember;
			for ( let step = 0; step < 7; step++ ) {
				ctx.fillRect( pop.x + step, y + step, 1, 1 );
				ctx.fillRect( pop.x + 6 - step, y + step, 1, 1 );
			}
		}
	}

	// The crane, between rounds: a new floor comes down on a cable.
	if ( view.crane ) {
		const { block, y, landed } = view.crane;
		const blockLayout = block.layout;
		const height = blockLayout.floorH + blockLayout.roof + 4;
		const sourceY = blockLayout.roofY - blockLayout.roof - 4;
		if ( ! landed ) {
			ctx.drawImage( block.back, 0, sourceY, blockLayout.width, height, 0, Math.round( y ), blockLayout.width, height );
			const center = Math.floor( layout.width / 2 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( center, layout.top - 2, 1, Math.max( 0, Math.round( y ) - layout.top + 4 ) );
			ctx.fillRect( center - 3, Math.round( y ) + 1, 7, 1 );
		}
		// The jib across the top of the sky.
		ctx.fillStyle = p.haze;
		ctx.fillRect( 0, layout.top, layout.width, 2 );
		ctx.fillStyle = p.dusk;
		for ( let x = 2; x < layout.width; x += 6 ) {
			ctx.fillRect( x, layout.top + 2, 1, 2 );
		}
		for ( const puff of view.crane.dust || [] ) {
			ctx.fillStyle = p.mist;
			ctx.fillRect( Math.round( puff.x ), Math.round( puff.y ), 2, 2 );
		}
	}
	ctx.restore();
}

export { TYPES };
