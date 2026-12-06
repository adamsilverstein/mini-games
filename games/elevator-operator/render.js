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

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { CAR, PATIENCE, TYPES, share, tipOf } from './rules.js';
import { SIZES } from './layout.js';
import { FIGURES, FIGURE_HEIGHT, OPERATOR, DIGITS, DIGIT_WIDTH, DIGIT_HEIGHT, SIGNS, SIGN_WIDTH, SIGN_HEIGHT, MARKS } from './sprites.js';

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
 * A floor's sign: its number on a tile that belongs to that floor. The lower
 * floors are a bright tile with a dark number; the upper ones a dark tile
 * with a bright number and border.
 *
 * @param {Object}  options
 * @param {boolean} options.alarm Swap it for the danger mark.
 * @param {boolean} options.dim   Muted: this passenger cannot get in as things stand.
 * @param {boolean} options.lit   A bright frame round it: the car is aimed here.
 */
export function drawSign( ctx, p, x, y, floor, { alarm = false, dim = false, lit = false } = {} ) {
	const sign = SIGNS[ floor % SIGNS.length ];
	const shape = alarm ? 0 : sign.shape;
	const tone = dim ? p.haze : p[ sign.fill ];
	const dark = sign.dark && ! alarm;
	if ( lit ) {
		ctx.fillStyle = p.paper;
		ctx.fillRect( x - 1, y - 1, SIGN_WIDTH + 2, SIGN_HEIGHT + 2 );
	}
	for ( let row = 0; row < SIGN_HEIGHT; row++ ) {
		const edge = inset( shape, row );
		// The outline: ink for a bright tile, the floor's own tone for a dark one.
		ctx.fillStyle = dark ? tone : p.ink;
		ctx.fillRect( x + edge, y + row, SIGN_WIDTH - edge * 2, 1 );
		if ( row > 0 && row < SIGN_HEIGHT - 1 ) {
			const inner = Math.max( edge, inset( shape, row - 1 ), inset( shape, row + 1 ) ) + 1;
			ctx.fillStyle = alarm ? p.ember : dark ? p.ink : tone;
			ctx.fillRect( x + inner, y + row, SIGN_WIDTH - inner * 2, 1 );
		}
	}
	drawDigits( ctx, alarm ? '!' : floor + 1, x + 2, y + 2, alarm ? p.paper : dark ? tone : p.ink );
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

/**
 * A passenger's sign and patience bar, above where they stand.
 *
 * @param {Object}  options
 * @param {boolean} options.held  Their clock is stopped: the bar goes dotted.
 * @param {number}  options.blink How fast the danger mark blinks; 0 holds it steady on the number.
 * @param {boolean} options.dim   They cannot get in as things stand.
 */
function drawNeeds( ctx, p, passenger, x, feet, time, { held = false, blink = 5, dim = false } = {} ) {
	const top = feet - FIGURE_HEIGHT - 2 - SIGN_HEIGHT;
	const urgent = passenger.warnedAt !== null;
	// Close to storming off, the sign blinks to the danger mark and back.
	drawSign( ctx, p, x, top, passenger.to, { alarm: urgent && blink > 0 && Math.floor( time * blink ) % 2 === 0, dim } );
	// The bar: what is left of their patience, two pixels deep under the sign.
	const barY = top + SIGN_HEIGHT;
	ctx.fillStyle = p.ink;
	ctx.fillRect( x, barY, SIGN_WIDTH, 2 );
	ctx.fillStyle = p.dusk;
	ctx.fillRect( x + 1, barY, SIGN_WIDTH - 2, 2 );
	const left = Math.max( 2, Math.round( share( passenger ) * ( SIGN_WIDTH - 2 ) ) );
	// The lightest tone, so the bar reads in sepia too; the danger color once it is nearly gone.
	ctx.fillStyle = urgent ? p.ember : p.paper;
	ctx.fillRect( x + 1, barY, left, 2 );
	if ( held ) {
		// A stopped clock: the bar goes dotted.
		ctx.fillStyle = p.ink;
		for ( let dot = x + 2; dot < x + SIGN_WIDTH - 1; dot += 2 ) {
			ctx.fillRect( dot, barY, 1, 2 );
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
	// Lobby: checkered floor, the street door where people come in, a desk, a palm, a clock.
	( ctx, p, box ) => {
		for ( let x = box.x; x < box.x + box.w; x += 4 ) {
			ctx.fillStyle = ( ( x - box.x ) / 4 ) % 2 ? p.mist : p.haze;
			ctx.fillRect( x, box.floor, Math.min( 4, box.x + box.w - x ), 1 );
		}
		if ( box.side === 'left' ) {
			// The revolving door, on the street side, behind the floor's plate.
			const doorX = box.x + 13;
			ctx.fillStyle = p.haze;
			ctx.fillRect( doorX, box.floor - 21, 16, 21 );
			ctx.fillStyle = p.void;
			ctx.fillRect( doorX + 1, box.floor - 20, 14, 20 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( doorX + 7, box.floor - 20, 2, 20 );
			ctx.fillRect( doorX + 3, box.floor - 12, 10, 1 );
			disc( ctx, box.x + box.w - 9, box.top + 8, 4, p.mist );
			disc( ctx, box.x + box.w - 9, box.top + 8, 3, p.night );
			ctx.fillStyle = p.paper;
			ctx.fillRect( box.x + box.w - 9, box.top + 6, 1, 3 );
			ctx.fillRect( box.x + box.w - 9, box.top + 8, 2, 1 );
		} else {
			// The palm.
			ctx.fillStyle = p.voltDeep;
			ctx.fillRect( box.x + 5, box.floor - 5, 6, 5 );
			ctx.fillStyle = p.moss;
			ctx.fillRect( box.x + 7, box.floor - 13, 2, 8 );
			ctx.fillRect( box.x + 3, box.floor - 14, 4, 2 );
			ctx.fillRect( box.x + 9, box.floor - 15, 4, 2 );
			ctx.fillRect( box.x + 2, box.floor - 11, 3, 2 );
			ctx.fillRect( box.x + 11, box.floor - 12, 3, 2 );
			// The desk, with a bell on it.
			const deskX = box.x + box.w - 30;
			ctx.fillStyle = p.haze;
			ctx.fillRect( deskX, box.floor - 10, 26, 10 );
			ctx.fillStyle = p.mist;
			ctx.fillRect( deskX - 1, box.floor - 11, 28, 2 );
			ctx.fillStyle = p.night;
			ctx.fillRect( deskX + 3, box.floor - 7, 20, 5 );
			ctx.fillStyle = p.volt;
			ctx.fillRect( deskX + 5, box.floor - 13, 3, 2 );
			ctx.fillRect( deskX + 6, box.floor - 14, 1, 1 );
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
			ctx.fillStyle = p.dusk;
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
				ctx.fillStyle = band % 2 ? p.paper : p.haze;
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
		// Lamplight falling from the ceiling, in bands of dither, and a darker dado below.
		const pool = Math.min( 14, Math.floor( layout.floorH / 2 ) );
		for ( let band = 0; band < 3; band++ ) {
			ctx.fillStyle = dither( ctx, p.dusk, 6 - band * 2 );
			ctx.fillRect( wing.x, top + 1 + Math.floor( ( band * pool ) / 3 ), wing.w, Math.ceil( pool / 3 ) );
		}
		ctx.fillStyle = dither( ctx, p.void, 5 );
		ctx.fillRect( wing.x, feet - 5, wing.w, 5 );
		// A deco frieze under the ceiling: a different beat on every floor.
		ctx.fillStyle = p.haze;
		const beat = 3 + ( floor % 4 );
		for ( let x = wing.x + 1; x < wing.x + wing.w - 1; x += beat ) {
			ctx.fillRect( x, top + 1, Math.max( 1, beat - 2 ), 1 );
		}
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

	// A moon, and a far skyline with a few windows lit, so the building stands somewhere.
	disc( ctx, layout.width - 26, layout.top + 22, 7, p.mist );
	disc( ctx, layout.width - 29, layout.top + 20, 6, p.void );
	for ( let index = 0, x = -4; x < layout.width; index++ ) {
		const wide = 14 + ( ( index * 13 ) % 12 );
		const tall = 40 + ( ( index * 29 ) % 110 );
		ctx.fillStyle = p.night;
		ctx.fillRect( x, baseY - tall, wide, tall );
		// A stepped top on some, as the fashion is.
		if ( index % 3 === 0 ) {
			ctx.fillRect( x + 3, baseY - tall - 4, wide - 6, 4 );
			ctx.fillRect( x + Math.floor( wide / 2 ), baseY - tall - 9, 1, 5 );
		}
		for ( let wy = baseY - tall + 4; wy < baseY - 6; wy += 7 ) {
			for ( let wx = x + 3; wx < x + wide - 3; wx += 5 ) {
				const lit = ( wx * 7 + wy * 3 + index ) % 4 === 0;
				ctx.fillStyle = lit ? ( ( wx + wy ) % 3 === 0 ? p.voltDeep : p.dusk ) : p.void;
				ctx.fillRect( wx, wy, 2, 3 );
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

	// The shaft: dark, with guide rails either side and a brass pilaster up each edge.
	ctx.fillStyle = p.ink;
	ctx.fillRect( shaftX, roofY, shaftW, baseY - roofY );
	ctx.fillStyle = p.night;
	ctx.fillRect( shaftX + 1, roofY, 1, baseY - roofY );
	ctx.fillRect( shaftX + shaftW - 2, roofY, 1, baseY - roofY );
	ctx.fillStyle = dither( ctx, p.voltDeep, 8 );
	ctx.fillRect( shaftX, roofY, 1, baseY - roofY );
	ctx.fillRect( shaftX + shaftW - 1, roofY, 1, baseY - roofY );
	for ( let floor = 0; floor < layout.floors; floor++ ) {
		// A sill at each landing.
		ctx.fillStyle = p.haze;
		ctx.fillRect( shaftX, layout.feetY( floor ), 2, 1 );
		ctx.fillRect( shaftX + shaftW - 2, layout.feetY( floor ), 2, 1 );
	}

	// Outer walls, and the roof: a stepped deco crown with a sunburst over the shaft.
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
	const middle = shaftX + Math.floor( shaftW / 2 );
	ctx.fillStyle = p.voltDeep;
	for ( let ray = -3; ray <= 3; ray++ ) {
		ctx.fillRect( middle + ray * 4 - ( ray < 0 ? 1 : 0 ), roofY - 4 + Math.abs( ray ) - 1, 1, 3 - Math.abs( ray ) + 1 );
	}
	ctx.fillStyle = p.volt;
	ctx.fillRect( middle - 1, roofY - layout.roof - 3, 2, 3 );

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
	ctx.fillStyle = p.void;
	ctx.fillRect( carX + 2, top + 4, carW - 4, floorH - 4 - SIZES.slab );
	// A lamp over each place, on the brass above the riders: lit when taken.
	for ( let seat = 0; seat < CAR.capacity; seat++ ) {
		const x = layout.seatX( seat ) + 2;
		ctx.fillStyle = p.ink;
		ctx.fillRect( x, top + 1, 7, 3 );
		ctx.fillStyle = seat < run.riders.length ? p.paper : p.dusk;
		ctx.fillRect( x + 1, top + 1, 5, 2 );
	}
	// A fan of brass on the roof of the cab.
	ctx.fillStyle = p.volt;
	ctx.fillRect( center - 5, top - 2, 10, 1 );
	ctx.fillRect( center - 3, top - 3, 6, 1 );
	ctx.fillRect( center - 1, top - 4, 2, 1 );

	// The chain: an arrow for each delivering stop in a row, pointing the way it is going.
	const chain = car.chain;
	if ( chain.count >= 2 && chain.dir !== 0 ) {
		const marks = Math.min( 4, chain.count );
		for ( let mark = 0; mark < marks; mark++ ) {
			const x = carX + carW + 2;
			const y = chain.dir > 0 ? top + 2 + mark * 5 : feet - 4 - mark * 5;
			ctx.fillStyle = p.ink;
			ctx.fillRect( x - 1, y - 1, 7, 5 );
			ctx.fillStyle = p.volt;
			if ( chain.dir > 0 ) {
				ctx.fillRect( x + 2, y, 1, 1 );
				ctx.fillRect( x + 1, y + 1, 3, 1 );
				ctx.fillRect( x, y + 2, 5, 1 );
			} else {
				ctx.fillRect( x, y, 5, 1 );
				ctx.fillRect( x + 1, y + 1, 3, 1 );
				ctx.fillRect( x + 2, y + 2, 1, 1 );
			}
		}
	}

	// The operator, at the lever. A salute for a good delivery.
	const legend = { k: p.ink, s: p.paper, e: p.ink, h: p.hot, c: p.hot, d: p.hotDeep, g: p.volt };
	const saluting = view.salute > 0;
	ctx.drawImage( figureSprite( p, OPERATOR, 'operator', legend, false ), carX + 1, feet - FIGURE_HEIGHT );
	if ( saluting ) {
		// A hand to the cap.
		ctx.fillStyle = p.ink;
		ctx.fillRect( carX + 6, feet - 12, 4, 3 );
		ctx.fillStyle = p.paper;
		ctx.fillRect( carX + 7, feet - 11, 2, 1 );
	}
	// With a kid aboard, every button on the panel is lit, and blinks.
	if ( run.riders.some( ( rider ) => rider.type === 'kid' ) ) {
		for ( let row = 0; row < 3; row++ ) {
			for ( let column = 0; column < 2; column++ ) {
				ctx.fillStyle = view.still || ( Math.floor( time * 8 ) + row + column ) % 2 ? p.volt : p.paper;
				ctx.fillRect( carX + 2 + column * 2, top + 6 + row * 2, 1, 1 );
			}
		}
	}

	return { top, feet };
}

/** The gates on either side of the cab: they fold up as the doors open. */
function drawGates( ctx, p, layout, run, cab ) {
	const { carX, carW, floorH } = layout;
	const inner = floorH - 4 - SIZES.slab;
	const shut = Math.round( inner * ( 1 - run.car.door ) );
	for ( const x of [ carX, carX + carW - 2 ] ) {
		ctx.fillStyle = p.ink;
		ctx.fillRect( x, cab.top + 4, 2, inner );
		ctx.fillStyle = p.volt;
		for ( let y = 0; y < shut; y++ ) {
			// A lattice.
			ctx.fillRect( x + ( y % 2 ), cab.top + 4 + y, 1, 1 );
		}
	}
}

/** Draws one of the small marks, with its ink edge. */
function drawMark( ctx, p, name, x, y, color ) {
	sprite( ctx, MARKS[ name ], { '#': color, k: p.ink, p: p.paper }, x, y );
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
	// The calm after a strike, or a star in the building: every clock but the star's is held.
	const held = run.calm > 0 || view.stare;
	// While the clocks are stopped after a strike, the fidgeting stops too.
	const frozen = still || run.calm > 0;
	const shake = ! still && view.shake > 0 ? ( Math.floor( time * 30 ) % 2 ? 1 : -1 ) : 0;
	ctx.save();
	ctx.translate( ( view.x || 0 ) + shake, view.y || 0 );
	ctx.drawImage( scene.back, 0, 0 );

	// The finale: the lights come on, floor by floor.
	if ( view.finale > 0 ) {
		const lit = Math.min( layout.floors, Math.floor( view.finale * ( layout.floors + 1 ) ) );
		for ( let floor = 0; floor < lit; floor++ ) {
			ctx.fillStyle = dither( ctx, p.volt, 1 );
			ctx.fillRect( layout.left, layout.rowTop( floor ) + 1, layout.shaftX - layout.left, layout.floorH - SIZES.slab - 1 );
			ctx.fillRect( layout.shaftX + layout.shaftW, layout.rowTop( floor ) + 1, layout.right - layout.shaftX - layout.shaftW, layout.floorH - SIZES.slab - 1 );
		}
	}

	// The floor the car would stop at, while the thumb is steering: the
	// whole row brightens, its edge and its plate light up, and two arrows
	// point at it from the shaft.
	if ( view.aimed !== null && view.aimed !== undefined ) {
		const feet = layout.feetY( view.aimed );
		const top = layout.rowTop( view.aimed );
		ctx.fillStyle = dither( ctx, p.paper, 2 );
		ctx.fillRect( layout.left, top + 1, layout.shaftX - layout.left, layout.floorH - SIZES.slab - 1 );
		ctx.fillRect( layout.shaftX + layout.shaftW, top + 1, layout.right - layout.shaftX - layout.shaftW, layout.floorH - SIZES.slab - 1 );
		ctx.fillStyle = p.paper;
		ctx.fillRect( layout.left, feet, layout.right - layout.left, 2 );
		for ( let step = 0; step < 4; step++ ) {
			ctx.fillRect( layout.shaftX + 1 + step, feet - 4 + step, 1, 9 - step * 2 );
			ctx.fillRect( layout.shaftX + layout.shaftW - 2 - step, feet - 4 + step, 1, 9 - step * 2 );
		}
		drawSign( ctx, p, layout.left, feet - SIGN_HEIGHT - 1, view.aimed, { lit: true } );
	}

	// A streak of light up the shaft when a chain is banked.
	if ( view.streak && ! still ) {
		const from = Math.round( layout.feetY( view.streak.from ) );
		const to = Math.round( layout.feetY( view.streak.to ) );
		ctx.fillStyle = view.streak.age < 0.08 ? p.paper : p.volt;
		ctx.fillRect( layout.shaftX + 2, Math.min( from, to ) - 10, 2, Math.abs( from - to ) + 10 );
		ctx.fillRect( layout.shaftX + layout.shaftW - 4, Math.min( from, to ) - 10, 2, Math.abs( from - to ) + 10 );
	}
	// One frame of light in the shaft for a big combo.
	if ( view.flash > 0 && ! still ) {
		ctx.fillStyle = dither( ctx, p.paper, 4 );
		ctx.fillRect( layout.shaftX + 2, layout.roofY, layout.shaftW - 4, layout.baseY - layout.roofY );
	}

	// The rush: the lobby's wing is framed before the crowd comes in. It
	// blinks, unless the player has asked for less motion.
	if ( view.rush > 0 && ( still || Math.floor( time * 4 ) % 2 === 0 ) ) {
		const top = layout.rowTop( 0 );
		ctx.fillStyle = p.volt;
		ctx.fillRect( layout.left, top, layout.shaftX - layout.left, 1 );
		ctx.fillRect( layout.left, top, 1, layout.floorH - SIZES.slab );
		ctx.fillRect( layout.shaftX - 1, top, 1, layout.floorH - SIZES.slab );
	}

	// Flashbulbs while a star is in the building.
	if ( view.stare && ! still ) {
		for ( let bulb = 0; bulb < 3; bulb++ ) {
			const beat = Math.floor( time * 7 ) + bulb * 13;
			if ( beat % 3 === 0 ) {
				const x = layout.left + 14 + ( ( beat * 37 ) % Math.max( 1, layout.shaftX - layout.left - 24 ) );
				const y = layout.rowTop( ( beat * 7 ) % layout.floors ) + 6 + ( beat % 5 );
				ctx.fillStyle = p.paper;
				ctx.fillRect( x - 1, y, 3, 1 );
				ctx.fillRect( x, y - 1, 1, 3 );
			}
		}
	}

	const cab = drawCar( ctx, p, layout, view );

	// Everyone, wherever the game says they are.
	const plates = new Set();
	const stars = [];
	for ( const actor of actors ) {
		const feet = actor.inCar ? cab.feet : Math.round( layout.feetY( actor.floor ) );
		let x = Math.round( actor.x );
		let y = feet;
		const passenger = actor.passenger;
		const urgent = Boolean( passenger && ! actor.gone && passenger.warnedAt !== null );
		const fidget = passenger && ! actor.gone && share( passenger ) < PATIENCE.fidget;
		if ( ! frozen ) {
			if ( urgent ) {
				// Stamping on the spot.
				x += Math.floor( time * 14 + actor.id ) % 2 ? 1 : 0;
				y -= Math.floor( time * 7 + actor.id ) % 2;
			} else if ( fidget && ! actor.inCar ) {
				// Tapping a foot now and then.
				y -= Math.floor( time * 3 + actor.id * 0.7 ) % 3 === 0 ? 1 : 0;
			}
		}
		if ( ! still && actor.hop ) {
			y -= actor.hop;
		}
		// A star waits behind a rope: nobody else gets in while they do.
		if ( passenger && actor.type === 'star' && ! actor.inCar && ! actor.gone ) {
			ctx.fillStyle = p.volt;
			ctx.fillRect( x - 2, feet - 7, 1, 7 );
			ctx.fillRect( x + 11, feet - 7, 1, 7 );
			ctx.fillStyle = p.paper;
			ctx.fillRect( x - 3, feet - 8, 3, 1 );
			ctx.fillRect( x + 10, feet - 8, 3, 1 );
			ctx.fillStyle = p.hot;
			for ( let step = 0; step < 10; step++ ) {
				ctx.fillRect( x - 1 + step + 1, feet - 6 + ( step > 1 && step < 8 ? ( step > 3 && step < 6 ? 2 : 1 ) : 0 ), 1, 1 );
			}
		}
		// A figure stands under the middle of its sign.
		drawFigure( ctx, p, actor.type, x + 1, y, { fuming: urgent || actor.storming, lift: actor.lift || 0, flip: actor.flip } );
		if ( ( urgent || actor.storming ) && ! frozen ) {
			drawSteam( ctx, p, x + 1, y - FIGURE_HEIGHT + ( FIGURES[ actor.type ]?.top || 0 ) - 2, time, actor.id );
		}
		if ( actor.cross ) {
			// The cross goes with whoever stormed off, over their head.
			const cy = y - FIGURE_HEIGHT - 9;
			ctx.fillStyle = p.ink;
			for ( let step = -1; step < 8; step++ ) {
				ctx.fillRect( x + 2 + step - 1, cy + step - 1, 3, 3 );
				ctx.fillRect( x + 8 - step - 1, cy + step - 1, 3, 3 );
			}
			ctx.fillStyle = p.ember;
			for ( let step = 0; step < 7; step++ ) {
				ctx.fillRect( x + 2 + step, cy + step, 1, 1 );
				ctx.fillRect( x + 8 - step, cy + step, 1, 1 );
			}
		}
		if ( actor.wave ) {
			// Left on the landing mid-step: a hand up, "wait!".
			ctx.fillStyle = p.ink;
			ctx.fillRect( x + 8, y - FIGURE_HEIGHT + ( FIGURES[ actor.type ]?.top || 0 ) - 1 - ( Math.floor( time * 8 ) % 2 ), 3, 4 );
			ctx.fillStyle = p.paper;
			ctx.fillRect( x + 9, y - FIGURE_HEIGHT + ( FIGURES[ actor.type ]?.top || 0 ) - ( Math.floor( time * 8 ) % 2 ), 1, 2 );
		}
		if ( passenger && ! actor.gone ) {
			// Those who cannot get in as things stand have their signs dimmed.
			const dim = ! actor.inCar && view.shut && view.shut( passenger );
			drawNeeds( ctx, p, passenger, Math.round( actor.x ), feet, time, { held: held && actor.type !== 'star', blink: frozen ? 0 : 5, dim } );
			const head = y - FIGURE_HEIGHT + ( FIGURES[ actor.type ]?.top || 0 );
			if ( actor.type === 'star' ) {
				drawMark( ctx, p, 'star', Math.round( actor.x ) - 4, feet - FIGURE_HEIGHT - SIGN_HEIGHT - 5, p.volt );
				// What the star will tip, ticking down: drawn last, where it covers nobody's sign.
				stars.push( { text: tipOf( passenger ), x: Math.round( actor.x ), y: feet - FIGURE_HEIGHT - SIGN_HEIGHT, inCar: actor.inCar } );
			} else if ( actor.type === 'granny' && ! actor.inCar && ! urgent && ! fidget && ( still || Math.floor( time * 0.8 + actor.id ) % 2 === 0 ) ) {
				// Dozing: she has all the time in the world.
				sprite( ctx, MARKS.zzz, { '#': p.mist }, x + 9, head - 3 );
			} else if ( actor.type === 'kid' && actor.inCar && ( still || Math.floor( time * 4 ) % 2 === 0 ) ) {
				sprite( ctx, MARKS.giggle, { '#': p.volt }, x + 3, head - 5 );
			}
			if ( urgent && ! actor.inCar ) {
				plates.add( actor.floor );
			}
		}
	}
	// A floor with someone about to storm off: its plate shows the danger mark, at the wall.
	for ( const floor of plates ) {
		if ( frozen || Math.floor( time * 5 ) % 2 === 0 ) {
			drawSign( ctx, p, layout.left, layout.feetY( floor ) - SIGN_HEIGHT - 1, floor, { alarm: true } );
		}
	}

	drawGates( ctx, p, layout, run, cab );

	for ( const star of stars ) {
		// Riding alone, the number sits to the right of the sign. Waiting, the
		// landing may be full of people and their signs, so it goes across the
		// shaft on the same floor, where nobody queues, under the star's mark.
		let x = star.x + SIGN_WIDTH + 8;
		if ( ! star.inCar ) {
			x = layout.shaftX + layout.shaftW + 18;
			drawMark( ctx, p, 'star', x - 15, star.y + 3, p.volt );
		}
		drawMark( ctx, p, 'coin', x - 6, star.y + 4, p.volt );
		drawDigits( ctx, star.text, x, star.y + 2, p.volt, 1, p.ink );
	}

	// Coins and numbers rising from a delivery.
	for ( const pop of view.pops || [] ) {
		if ( pop.age < 0 ) {
			// Not yet: its passenger is still stepping out.
			continue;
		}
		const rise = Math.round( pop.age * 22 );
		const y = Math.round( layout.feetY( pop.floor ) ) - 18 - rise;
		if ( pop.kind === 'tip' ) {
			// A coin, and what it is worth. A full tip comes with a heart.
			drawMark( ctx, p, 'coin', pop.x - 7, y + 2, p.volt );
			drawDigits( ctx, pop.text, pop.x, y, p.volt, 1, p.ink );
			if ( pop.happy ) {
				drawMark( ctx, p, 'heart', pop.x + String( pop.text ).length * 8 + 1, y + 1, p.hot );
			}
		} else if ( pop.kind === 'combo' ) {
			// The bigger the combo, the bigger the mark, with what it paid under it.
			const size = Math.min( 4, pop.times ) - ( pop.age > 0.12 || still ? 1 : 0 );
			const big = Math.max( 2, size );
			const width = String( pop.text ).length * ( DIGIT_WIDTH + 1 ) * big - big;
			drawDigits( ctx, pop.text, Math.round( pop.x - width / 2 ), y - 12, p.paper, big, p.ink );
			const paid = `+${ pop.paid }`;
			drawDigits( ctx, paid, Math.round( pop.x - ( paid.length * ( DIGIT_WIDTH + 1 ) ) / 2 ), y - 12 + big * DIGIT_HEIGHT + 2, p.volt, 1, p.ink );
			if ( ! still ) {
				// A burst of coins.
				for ( let coin = 0; coin < pop.times * 2; coin++ ) {
					const angle = ( coin / ( pop.times * 2 ) ) * Math.PI * 2;
					const reach = 6 + pop.age * 40;
					drawMark( ctx, p, 'coin', Math.round( pop.x + Math.cos( angle ) * reach ) - 2, Math.round( y + Math.sin( angle ) * reach * 0.6 ), p.volt );
				}
			}
		} else if ( pop.kind === 'chain' ) {
			drawDigits( ctx, `+${ pop.text }`, pop.x, y, p.volt, 1, p.ink );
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

export { TYPES, FIGURES, figureSprite };
