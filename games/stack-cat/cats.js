/**
 * The cats, drawn in code. A cat is not a sprite but a function that says
 * what is at a point of its body, so it can be asked about one whole art
 * pixel at a time at any tilt, and every edge stays hard. The ink outline is
 * added after, around whatever was painted.
 *
 * Each kind of cat has its own outline, and each coat its own pattern, so
 * both can be told apart with no color at all:
 *   loaf    a neat box with ears          ginger  plain, pale muzzle
 *   long    low and wide, tail out        tabby   stripes down the back
 *   round   a ball, later a dome          tuxedo  mid tone, with a pale bib
 *   kitten  tiny, with big ears           calico  pale, with two patches
 *   chonk   big, with small ears
 *
 * Points are whole pixels from the bottom left of the cat's box, x toward
 * the head. Colors are palette roles; nothing here knows a hex value.
 */

import { CATS, CURLED } from './rules.js';

// A turn is cut into this many steps, so tilted cats can be kept and reused.
export const TURN_STEPS = 48;

const COATS = {
	ginger: { base: 'hot', shade: 'hotDeep', eye: 'ink', nose: 'ink' },
	tabby: { base: 'mist', shade: 'haze', eye: 'ink', nose: 'hotDeep' },
	tuxedo: { base: 'haze', shade: 'dusk', eye: 'ink', nose: 'hotDeep' },
	calico: { base: 'paper', shade: 'mist', eye: 'ink', nose: 'hotDeep' },
};

/** The size of a cat's box, and where its features sit. */
function build( type, curled ) {
	if ( type === 'round' ) {
		return curled
			? { wide: CURLED.width, tall: CURLED.height, dome: true, head: 9, eyes: 7, gap: 2, ear: 3, spread: 4 }
			: { wide: 18, tall: 18, ball: true, head: 9, eyes: 9, gap: 2, ear: 3, spread: 4 };
	}
	const { width: wide, height: tall } = CATS[ type ];
	return {
		loaf: { wide, tall, cut: 2, head: wide - 6, eyes: 7, gap: 2, ear: 2 },
		long: { wide, tall, cut: 2, head: wide - 6, eyes: 4, gap: 2, ear: 2, longTail: true },
		kitten: { wide, tall, cut: 2, head: wide - 6, eyes: 4, gap: 2, ear: 3 },
		chonk: { wide, tall, cut: 5, head: wide - 9, eyes: 11, gap: 3, ear: 2 },
	}[ type ];
}

/**
 * Makes the function that paints one cat.
 *
 * @param {Object}  spec
 * @param {string}  spec.type   loaf, long, round, kitten or chonk.
 * @param {string}  spec.coat   ginger, tabby, tuxedo or calico.
 * @param {string}  spec.pose   hang, fall, land, awake, yawn, sleep, alarm or walk.
 * @param {number}  spec.frame  0 or 1: the blink, the breath, the flail, the step.
 * @param {boolean} spec.curled A round cat that has curled up into a dome.
 * @return {{wide: number, tall: number, paint: Function}} paint(x, y) gives a palette role or nothing.
 */
export function catPainter( { type, coat, pose, frame = 0, curled = false } ) {
	const shape = build( type, curled );
	const colors = COATS[ coat ];
	let { wide, tall } = shape;
	// A landing squashes the cat: wider and lower, then back.
	if ( pose === 'land' && ! shape.ball ) {
		wide += frame ? 2 : 4;
		tall -= frame ? 1 : 2;
	}
	const head = shape.head + ( wide - shape.wide );
	const asleep = pose === 'sleep';
	// A sleeping cat lies a pixel lower, and rises to its full height with each breath.
	const low = asleep && frame === 0 ? 1 : 0;
	const walking = pose === 'walk';
	const open = pose === 'hang' || pose === 'fall' || pose === 'alarm';
	const shut = pose === 'sleep' || pose === 'land' || pose === 'yawn' || ( pose === 'awake' && frame === 1 );
	const eyeRow = shape.eyes - ( pose === 'land' ? 1 : 0 );
	const middle = ( wide - 1 ) / 2;

	const inBody = ( x, y ) => {
		if ( shape.ball ) {
			return ( x - 8.5 ) ** 2 + ( y - 8.5 ) ** 2 < 81;
		}
		if ( shape.dome ) {
			return y >= 0 && ( Math.abs( x - middle ) / ( wide / 2 ) ) ** 2.6 + ( ( y + 0.5 ) / ( tall - low ) ) ** 2.6 < 1;
		}
		if ( x < 0 || x >= wide || y < 0 || y >= tall - low ) {
			return false;
		}
		const side = Math.min( x, wide - 1 - x );
		// Rounder on top than underneath, so it sits flat.
		return side + Math.min( tall - low - 1 - y, y * 3 ) >= shape.cut;
	};

	const inEar = ( x, y ) => {
		if ( pose === 'alarm' && ! shape.ball && ! shape.dome ) {
			// Ears flat out to the sides.
			return y === tall - 1 && ( x === head - 4 || x === head + 3 );
		}
		const top = ( shape.ball ? 16 : shape.dome ? tall - 3 : tall ) - low;
		const up = y - top;
		if ( asleep ) {
			// Ears down: two low bumps where the points were.
			const spread = shape.spread ?? 3;
			return up === 0 && ( Math.abs( x - ( head - spread ) ) <= 1 || Math.abs( x - ( head + spread - 1 ) ) <= 1 ) && ! shape.ball && ! shape.dome;
		}
		if ( up < 0 || up >= shape.ear ) {
			return false;
		}
		const spread = shape.spread ?? 3;
		for ( const at of [ head - spread, head + spread - 1 ] ) {
			// Each ear is a little triangle.
			if ( Math.abs( x - at ) <= ( shape.ear - 1 - up ) * ( shape.ear > 2 ? 0.5 : 1 ) ) {
				return true;
			}
		}
		return false;
	};

	const inTail = ( x, y ) => {
		if ( shape.ball || shape.dome ) {
			return false;
		}
		if ( walking ) {
			// Straight up, the flag of a cat with somewhere to be.
			return x === 0 && y >= tall && y < tall + 4;
		}
		if ( shape.longTail ) {
			return y === 3 && x < 0 && x >= -4;
		}
		if ( pose === 'sleep' || pose === 'land' ) {
			return false;
		}
		// Out behind and curling up.
		return ( x === -1 && y >= 2 && y <= 3 ) || ( x === -2 && y >= 3 && y <= ( pose === 'fall' ? 7 : 5 ) );
	};

	const inPaw = ( x, y ) => {
		if ( walking ) {
			// Four legs, or two on a small cat, stepping in turn.
			const legs = wide < 18 ? [ 2, wide - 4 ] : [ 2, 6, wide - 8, wide - 4 ];
			return legs.some( ( at, index ) => ( x === at || x === at + 1 ) && y < 0 && y >= ( index % 2 === frame ? -1 : -2 ) );
		}
		if ( pose === 'hang' ) {
			// Two paws up, holding the yarn.
			const top = shape.ball ? 17 : tall;
			return y >= top && y < top + 3 && ( x === Math.floor( middle ) - 1 || x === Math.floor( middle ) + 2 );
		}
		if ( pose === 'fall' ) {
			// All four out, paddling at the air.
			const low = frame ? 1 : 3;
			const high = ( shape.ball ? 18 : tall ) - ( frame ? 4 : 2 );
			const out = x === -1 || x === -2 || x === wide || x === wide + 1;
			return ( out && ( y === low || y === high ) ) || ( ( y === -1 || y === -2 ) && ( x === 3 + frame || x === wide - 4 - frame ) );
		}
		return false;
	};

	const coatAt = ( x, y ) => {
		const { base, shade } = colors;
		if ( coat === 'tabby' ) {
			// Stripes down from the back.
			if ( x % 4 === 1 && y >= tall - 4 && x < head - 3 ) {
				return 'haze';
			}
		} else if ( coat === 'tuxedo' ) {
			// A bib under the chin, and a lit edge along the back.
			if ( y < eyeRow - 1 && Math.abs( x - head ) + Math.max( 0, y - 1 ) * 1.4 < shape.eyes - 1 ) {
				return 'paper';
			}
			if ( y === tall - 2 && x > 2 && x < head - 4 ) {
				return 'mist';
			}
		} else if ( coat === 'calico' ) {
			// Two patches, of two tones.
			if ( ( ( x - wide * 0.22 ) / 4.2 ) ** 2 + ( ( y - tall + 2 ) / 3.4 ) ** 2 < 1 ) {
				return 'voltDeep';
			}
			if ( ( ( x - wide * 0.52 ) / 3 ) ** 2 + ( ( y - 1 ) / 3 ) ** 2 < 1 ) {
				return 'dusk';
			}
		} else if ( Math.abs( x - head ) + Math.abs( y - eyeRow + 3 ) * 1.5 < 3 ) {
			// Ginger: plain, with a pale muzzle.
			return 'paper';
		}
		if ( asleep && ! shape.ball && ( ( y === 1 && x >= 2 && x <= Math.floor( wide * 0.45 ) ) || ( y === 2 && x === Math.floor( wide * 0.45 ) ) ) ) {
			// The tail, wrapped round along the front.
			return shade === base ? 'ink' : shade;
		}
		// Shade along the bottom and the back end; a highlight top left.
		if ( y === 0 || ( x === 0 && y < tall - 2 ) ) {
			return shade;
		}
		if ( base !== 'paper' && y === tall - low - 2 && ( x === shape.cut + 1 || x === shape.cut + 2 ) && coat !== 'tuxedo' ) {
			return 'paper';
		}
		return base;
	};

	const faceAt = ( x, y ) => {
		const left = head - shape.gap;
		const right = head + shape.gap - 1;
		if ( shut ) {
			// Closed eyes are two short lines.
			if ( y === eyeRow - 1 && ( x === left - 1 || x === left || x === right || x === right + 1 ) ) {
				return colors.eye;
			}
		} else if ( open ) {
			// Wide eyes, two by two, with a glint.
			for ( const at of [ left - 1, right ] ) {
				if ( ( x === at || x === at + 1 ) && ( y === eyeRow || y === eyeRow - 1 ) ) {
					return x === at && y === eyeRow ? ( colors.eye === 'ink' ? 'paper' : 'ink' ) : colors.eye;
				}
			}
		} else if ( ( x === left || x === right ) && ( y === eyeRow || y === eyeRow - 1 ) ) {
			return colors.eye;
		}
		const noseRow = eyeRow - ( shape.gap > 2 ? 4 : 3 );
		if ( ( x === head || x === head - 1 ) && y === noseRow && noseRow > 0 ) {
			return x === head ? colors.nose : null;
		}
		if ( pose === 'yawn' && ( x === head || x === head - 1 ) && ( y === noseRow - 1 || y === noseRow - 2 ) && noseRow > 2 ) {
			// A wide open mouth.
			return 'ink';
		}
		if ( ( pose === 'fall' || pose === 'alarm' ) && x === head && y === noseRow - 1 && noseRow > 1 ) {
			// A small round mouth.
			return 'ink';
		}
		return null;
	};

	return {
		wide,
		tall,
		paint( x, y ) {
			if ( inBody( x, y ) ) {
				return faceAt( x, y ) ?? coatAt( x, y );
			}
			if ( inEar( x, y ) ) {
				return colors.base;
			}
			if ( inTail( x, y ) ) {
				return coat === 'tabby' && ( x + y ) % 2 === 0 ? 'haze' : colors.base;
			}
			if ( inPaw( x, y ) ) {
				return coat === 'tuxedo' ? 'paper' : colors.base;
			}
			return null;
		},
	};
}

const cache = new Map();

/** Forgets every drawn cat. Call when the palette changes. */
export function clearCats() {
	cache.clear();
}

/**
 * A cat drawn and outlined, ready to stamp on the stage.
 *
 * @param {Object<string,string>} palette From readPalette().
 * @param {Object}                spec    As for catPainter(), plus:
 * @param {number}                spec.face 1 for facing right, -1 for left.
 * @param {number}                spec.turn The tilt, in steps of a turn out of TURN_STEPS.
 * @return {{image: OffscreenCanvas, half: number}} Stamp it with its middle `half` pixels from its corner.
 */
export function catSprite( palette, spec ) {
	const { type, coat, pose, frame = 0, face = 1, turn = 0, curled = false } = spec;
	const key = `${ type }|${ coat }|${ pose }|${ frame }|${ face }|${ turn }|${ curled }`;
	const kept = cache.get( key );
	if ( kept ) {
		return kept;
	}
	if ( cache.size > 900 ) {
		cache.clear();
	}
	const { wide, tall, paint } = catPainter( spec );
	// Room for the box at any tilt, the ears, tail and legs, and the outline.
	const half = Math.ceil( Math.hypot( wide, tall ) / 2 ) + 7;
	const size = half * 2;
	const angle = ( turn / TURN_STEPS ) * Math.PI * 2;
	const cos = Math.cos( angle );
	const sin = Math.sin( angle );
	const cells = new Array( size * size ).fill( null );
	for ( let row = 0; row < size; row++ ) {
		for ( let column = 0; column < size; column++ ) {
			// The middle of this pixel, from the middle of the cat, y up; then turned back into the cat's own frame.
			const px = column + 0.5 - half;
			const py = half - row - 0.5;
			let x = cos * px + sin * py;
			const y = -sin * px + cos * py;
			if ( face < 0 ) {
				x = -x;
			}
			cells[ row * size + column ] = paint( Math.floor( x + wide / 2 ), Math.floor( y + tall / 2 ) ) || null;
		}
	}
	const image = new OffscreenCanvas( size, size );
	const ctx = image.getContext( '2d' );
	for ( let row = 0; row < size; row++ ) {
		for ( let column = 0; column < size; column++ ) {
			let role = cells[ row * size + column ];
			if ( ! role ) {
				// The outline: any empty pixel beside a painted one.
				const beside =
					( column > 0 && cells[ row * size + column - 1 ] ) ||
					( column < size - 1 && cells[ row * size + column + 1 ] ) ||
					( row > 0 && cells[ ( row - 1 ) * size + column ] ) ||
					( row < size - 1 && cells[ ( row + 1 ) * size + column ] );
				if ( ! beside ) {
					continue;
				}
				role = 'ink';
			}
			ctx.fillStyle = palette[ role ];
			ctx.fillRect( column, row, 1, 1 );
		}
	}
	const made = { image, half };
	cache.set( key, made );
	return made;
}
