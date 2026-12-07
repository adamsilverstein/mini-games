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

// The player's kite: a diamond, lit from the top left, with its two spars. Its middle is the cross of the spars.
const HALF = 7;
const UP = 6;
const DOWN = 12;

/** The diamond, leaning over by so many pixels at its tip: each row is slid sideways by how far it is from the cross of the spars. */
function diamond( lean ) {
	const rows = [];
	for ( let row = -UP; row <= DOWN; row++ ) {
		const half = Math.round( HALF * ( row < 0 ? 1 + row / UP : 1 - row / DOWN ) );
		const slide = Math.round( ( -row * lean ) / UP );
		let line = '';
		for ( let column = -HALF - 3; column <= HALF + 3; column++ ) {
			const across = column - slide;
			line += Math.abs( across ) > half ? '.' : Math.abs( across ) === half || row === -UP || row === DOWN ? 'k' : across === 0 || row === 0 ? 'p' : across < 0 ? 'h' : 'H';
		}
		rows.push( line );
	}
	return rows;
}

// Leaning left, upright and leaning right, five ways in all. Each is 21 wide, with the cross of the spars at column 10, row 6.
export const KITE_ART = [ -3, -1, 0, 1, 3 ].map( diamond );
export const KITE_MIDDLE = { x: HALF + 3, y: UP };
// How far under the cross of the spars the tail is tied on.
export const KITE_FOOT = DOWN + 1;

// The other child's kite: a delta, so it is never taken for the player's. Its middle is column 5, row 4.
export const RIVAL_ART = [
	'.....k.....',
	'....kek....',
	'...keEek...',
	'..keeEeek..',
	'.keeeEeeek.',
	'keeeeEeeeek',
	'kkkkkEkkkkk',
	'....kEk....',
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
 * The child on the hill, 13 wide. In each the hand that holds the line is
 * at the column and row given, which is where the line is drawn from.
 */
export const CHILD_ART = {
	// Feet apart, both hands up on the line.
	stand: {
		hand: { x: 9, y: 2 },
		rows: [
			'...kkkk......',
			'..kVVVVk.kk..',
			'..kVppVkkppk.',
			'..kppppkkpk..',
			'...kppkkik...',
			'..kkiiiiik...',
			'.kiiiiiik....',
			'.kpkiiik.....',
			'..kkiiik.....',
			'...kuuuk.....',
			'...kuuuk.....',
			'...kukuk.....',
			'..kpk.kpk....',
			'..kpk.kpk....',
			'.kkk..kkk....',
		],
	},
	// A strong pull: leaning back against it, heels dug in.
	lean: {
		hand: { x: 10, y: 3 },
		rows: [
			'.kkkk........',
			'kVVVVk.......',
			'kVppVk....kk.',
			'kppppk..kkppk',
			'.kppkkkkiipk.',
			'.kkiiiiiikk..',
			'..kiiiiik....',
			'..kiiiik.....',
			'...kiiik.....',
			'...kuuuk.....',
			'....kuuuk....',
			'....kukuk....',
			'....kpkkpk...',
			'.....kpkkpk..',
			'.....kkkkkkk.',
		],
	},
	// A whole chain flown: both arms up.
	cheer: {
		hand: { x: 10, y: 0 },
		rows: [
			'.kk.kkkk.kk..',
			'kppkVVVVkppk.',
			'.kpkVppVkpk..',
			'.kikppppkik..',
			'.kiikppkiik..',
			'..kiiiiiik...',
			'...kiiiik....',
			'...kiiiik....',
			'...kiiiik....',
			'...kuuuk.....',
			'...kuuuk.....',
			'...kukuk.....',
			'..kpk.kpk....',
			'..kpk.kpk....',
			'.kkk..kkk....',
		],
	},
};
