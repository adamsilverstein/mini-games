/**
 * Kite day: the cast, drawn by hand as rows of letters. Each letter is a
 * role of the palette, never a colour, so both looks draw the same art.
 *
 *   k ink     p paper   s mist    z haze    d dusk    n night
 *   h hot     H hot-deep          v volt    V volt-deep
 *   i ice     I ice-deep          e ember   E ember-deep
 *   m moss    M moss-deep         u ultra   U ultra-deep
 */

/** @return {Object<string,string>} Letter to colour, for sprite(). */
export function legend( palette ) {
	return {
		k: palette.ink, p: palette.paper, s: palette.mist, z: palette.haze, d: palette.dusk, n: palette.night,
		h: palette.hot, H: palette.hotDeep, v: palette.volt, V: palette.voltDeep,
		i: palette.ice, I: palette.iceDeep, e: palette.ember, E: palette.emberDeep,
		m: palette.moss, M: palette.mossDeep, u: palette.ultra, U: palette.ultraDeep,
	};
}

// The player's kite: a classic diamond of two colours, quartered by its two ink spars. Its middle is the cross of the spars.
const HALF = 7;
const UP = 6;
const DOWN = 12;

// What is round the kite's cloth: two pixels of ink and then one of paper, so that it holds against a dark
// sky by its pale edge and against a pale one by its dark edge, in both looks.
export const KITE_RIM = [ 'ink', 'ink', 'paper' ];
const RIM_LETTERS = { ink: 'k', paper: 'p', hot: 'h' };
const PAD = KITE_RIM.length + 3;

/** The diamond, leaning over by so many pixels at its tip: each row is slid sideways by how far it is from the cross of the spars. */
function diamond( lean ) {
	const wide = HALF * 2 + 1 + PAD * 2;
	const tall = UP + DOWN + 1 + KITE_RIM.length * 2;
	const grid = Array.from( { length: tall }, () => new Array( wide ).fill( '.' ) );
	for ( let row = -UP; row <= DOWN; row++ ) {
		const half = Math.round( HALF * ( row < 0 ? 1 + row / UP : 1 - row / DOWN ) );
		const slide = Math.round( ( -row * lean ) / UP );
		for ( let across = -half; across <= half; across++ ) {
			grid[ row + UP + KITE_RIM.length ][ across + slide + HALF + PAD ] = across === 0 || row === 0 ? 'k' : ( across < 0 ) === ( row < 0 ) ? 'h' : 'v';
		}
	}
	// Each ring of the rim is everything that touches what is there already.
	let edge = '#';
	for ( const role of KITE_RIM ) {
		const before = grid.map( ( line ) => line.slice() );
		for ( let y = 0; y < tall; y++ ) {
			for ( let x = 0; x < wide; x++ ) {
				if ( before[ y ][ x ] === '.' && [ [ 0, 1 ], [ 0, -1 ], [ 1, 0 ], [ -1, 0 ] ].some( ( [ dx, dy ] ) => ( before[ y + dy ]?.[ x + dx ] || '.' ) !== '.' ) ) {
					grid[ y ][ x ] = edge;
				}
			}
		}
		for ( const line of grid ) {
			line.forEach( ( cell, x ) => cell === edge && ( line[ x ] = RIM_LETTERS[ role ] ) );
		}
		edge = edge === '#' ? '@' : '#';
	}
	return grid.map( ( line ) => line.join( '' ) );
}

// Leaning left, upright and leaning right, five ways in all, with the cross of the spars at KITE_MIDDLE. It leans
// by no more than a pixel at its tip, so it is never squashed out of its shape.
export const KITE_ART = [ -1, -1, 0, 1, 1 ].map( diamond );
// Tumbling after a hit, it is thrown about further.
export const KITE_TUMBLE = [ -3, -1, 0, 1, 3 ].map( diamond );
export const KITE_MIDDLE = { x: HALF + PAD, y: UP + KITE_RIM.length };
// How far under the cross of the spars the tail is tied on.
export const KITE_FOOT = DOWN + KITE_RIM.length;

// The other child's kite: a delta with pale spars, so it is never taken for the player's and shows against a sunset. Its middle is column 5, row 4.
export const RIVAL_ART = [
	'.....k.....',
	'....kpk....',
	'...kepek...',
	'..keepeek..',
	'.keeepeeek.',
	'kpppppppppk',
	'kkkkkpkkkkk',
	'....kpk....',
	'.....k.....',
];
export const RIVAL_MIDDLE = { x: 5, y: 4 };

// A bird flying right: wings up, wings down, with a pale belly so that it shows against a sunset. Its middle is column 6, row 3.
export const BIRD_ART = [
	[
		'..kk....kk...',
		'.kEek..kEek..',
		'..kEekkEek...',
		'..keeeeeeekk.',
		'.keeeeeepevvk',
		'..kkpppppkk..',
		'....kkkkk....',
	],
	[
		'.............',
		'...kkkkkkk...',
		'..keeeeeeekk.',
		'.keeeeeepevvk',
		'.kEekpppEkk..',
		'kEek.kkEek...',
		'.kk....kk....',
	],
];
export const BIRD_MIDDLE = { x: 6, y: 3 };

// A bird on its way: a wedge at the edge it will come from, pointing the way it flies.
export const WARN_ART = [
	'kk.......',
	'kekk.....',
	'keeekk...',
	'kepeeekk.',
	'kepeeeeek',
	'keeeeekk.',
	'kepekk...',
	'kekk.....',
	'kk.......',
];

// A ribbon to pick up: a bow. Its middle is column 5, row 3.
export const RIBBON_ART = [
	'.kk.....kk.',
	'kiik...kiik',
	'kiiikkkiiik',
	'kiIikpkiIik',
	'kiiikkkiiik',
	'kiik.k.kiik',
	'.kk.kik.kk.',
	'....kik....',
	'.....k.....',
];
export const RIBBON_MIDDLE = { x: 5, y: 3 };

// The mark under a cloud that is about to strike.
export const BOLT_ART = [
	'..kkkk.',
	'.keeek.',
	'.keek..',
	'keeekk.',
	'kkeeek.',
	'.keek..',
	'keek...',
	'kkk....',
];

/*
 * The child on the hill, 16 wide and drawn at the size of everything else, with two eyes. In each the hand
 * that holds the line is at the column and row given, which is where the line is drawn from. The feet are
 * on the last row.
 */
export const CHILD_ART = {
	// Feet apart, the line held up in one hand.
	stand: {
		hand: { x: 14, y: 3 },
		rows: [
			'......kkkk......',
			'.....kVVVVk.....',
			'....kVVVVVVk.kk.',
			'....kVppppVkkppk',
			'....kpkppkpk.kik',
			'....kppppppk.kik',
			'.....kpppk..kik.',
			'......kpk..kik..',
			'....kkiiikkik...',
			'...kiiiiiiik....',
			'...kiiiiiiik....',
			'..kikiiiiiik....',
			'..kikiiiiiik....',
			'..kpkiiiiiik....',
			'...kkiiiiik.....',
			'....kuuuuuk.....',
			'....kuuuuuk.....',
			'....kuukuuk.....',
			'....kuk.kuk.....',
			'....kuk.kuk.....',
			'....kuk.kuk.....',
			'....kuk.kuk.....',
			'....kuk.kuk.....',
			'....kpk.kpk.....',
			'...kkkk.kkkk....',
		],
	},
	// A strong pull: the whole child leans back against it, straight, heels dug in, both hands out on the line.
	lean: {
		hand: { x: 15, y: 5 },
		rows: [
			'..kkkk..........',
			'.kVVVVk.........',
			'kVVVVVVk........',
			'kVppppVk........',
			'kpkppkpk........',
			'kppppppk......kk',
			'.kpppk.....kkkpk',
			'..kpk..kkkkiikk.',
			'.kkiiikkiiikk...',
			'.kiiiiiiikk.....',
			'.kiiiiiiik......',
			'..kiiiiiiik.....',
			'..kiiiiiik......',
			'...kiiiiik......',
			'...kkiiikk......',
			'....kuuuuuk.....',
			'....kuuuuuk.....',
			'.....kuukuuk....',
			'.....kuk.kuk....',
			'.....kuk.kuk....',
			'......kuk.kuk...',
			'......kuk.kuk...',
			'......kuk..kuk..',
			'......kuk..kuk..',
			'......kpk..kpk..',
			'.....kkkk.kkkk..',
		],
	},
	// A whole chain flown: both arms up.
	cheer: {
		hand: { x: 14, y: 1 },
		rows: [
			'.kk...kkkk...kk.',
			'kppk.kVVVVk.kppk',
			'.kikkVVVVVVkkik.',
			'.kikkVppppVkkik.',
			'.kikkpkppkpkkik.',
			'.kikkppppppkkik.',
			'.kik.kpppk..kik.',
			'..kik.kpk..kik..',
			'...kkkiiiikk....',
			'...kiiiiiiik....',
			'...kiiiiiiik....',
			'...kiiiiiiik....',
			'...kiiiiiiik....',
			'...kiiiiiiik....',
			'...kkiiiiik.....',
			'....kuuuuuk.....',
			'....kuuuuuk.....',
			'....kuukuuk.....',
			'....kuk.kuk.....',
			'....kuk.kuk.....',
			'....kuk.kuk.....',
			'....kuk.kuk.....',
			'....kuk.kuk.....',
			'....kpk.kpk.....',
			'...kkkk.kkkk....',
		],
	},
};

// A thumb on the glass, seen from above: shown on the first day until the first drag.
export const THUMB_ART = [
	'.kkkk.',
	'kpsspk',
	'kpsspk',
	'kppppk',
	'kppppk',
	'kppppk',
	'kppppk',
	'.kppk.',
];

// A few letters, three rows over five, for words painted in the sky. Paper, outlined in ink.
export const GLYPHS = {
	x: [ '...', '...', 'p.p', '.p.', 'p.p' ],
	a: [ '...', '...', '.pp', 'p.p', '.pp' ],
	i: [ 'p', '.', 'p', 'p', 'p' ],
	r: [ '..', '..', 'pp', 'p.', 'p.' ],
	' ': [ '.', '.', '.', '.', '.' ],
	'!': [ 'p', 'p', 'p', '.', 'p' ],
	2: [ 'pp.', '..p', '.p.', 'p..', 'ppp' ],
	4: [ 'p.p', 'p.p', 'ppp', '..p', '..p' ],
	8: [ 'ppp', 'p.p', 'ppp', 'p.p', 'ppp' ],
};
