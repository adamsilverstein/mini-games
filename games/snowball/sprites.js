/**
 * Snowball: the little pictures, drawn pixel by pixel, and the colours
 * each letter in them stands for. Everything that can be rolled up, run
 * into or read has an ink outline; the scenery has none.
 *
 *   k ink        p paper     m mist      h haze      d dusk     n night
 *   i ice        I ice deep  o hot       O hot deep  v volt     V volt deep
 *   g moss       G moss deep e ember     E ember deep
 */

/** The colours of the letters, from a palette. */
export function legendOf( palette ) {
	return {
		k: palette.ink, p: palette.paper, m: palette.mist, h: palette.haze, d: palette.dusk, n: palette.night,
		i: palette.ice, I: palette.iceDeep, o: palette.hot, O: palette.hotDeep, v: palette.volt, V: palette.voltDeep,
		g: palette.moss, G: palette.mossDeep, e: palette.ember, E: palette.emberDeep,
	};
}

// A skier on the slope, arms out with poles, and arms up as they wave.
export const SKIER = [
	[
		'.....kkk.....',
		'....kooOk....',
		'....kmmmk....',
		'...kkmkmkk...',
		'k.kkooookk.k.',
		'kkiikiiikiikk',
		'k..kiiiiik..k',
		'k..kiiiiik..k',
		'k...kIkIk...k',
		'k...kIkIk...k',
		'k..kIk.kIk..k',
		'.kkkkkkkkkkk.',
		'kVVVVVkVVVVVk',
		'.kkkkk.kkkkk.',
	],
	[
		'km...kkk...mk',
		'kk..kooOk..kk',
		'.kk.kmmmk.kk.',
		'..kkkmkmkkk..',
		'...kooooOk...',
		'...kiiiiik...',
		'...kiiiiik...',
		'...kiiiiik...',
		'....kIkIk....',
		'....kIkIk....',
		'...kIk.kIk...',
		'.kkkkkkkkkkk.',
		'kVVVVVkVVVVVk',
		'.kkkkk.kkkkk.',
	],
];

// A skier who has been bumped over: flat on their back, skis in the air.
export const SKIER_DOWN = [
	'kk.....kk',
	'kVk...kVk',
	'.kVkkkVk.',
	'kkkIIiiik',
	'kmkiiikmk',
	'.kooOmmk.',
	'..kkkkk..',
];

export const SNOWMAN = [
	[
		'...kkkkk...',
		'...kkkkk...',
		'..kkkkkkk..',
		'...kpppk...',
		'..kpkpkpk..',
		'..kppVVVk..',
		'..kooooOk..',
		'.kpppppppk.',
		'kppppkppmmk',
		'kpppppppmmk',
		'kppppkppmmk',
		'kpppppppmmk',
		'.kpppppmmk.',
		'..kkkkkkk..',
	],
	[
		'...kkkkk...',
		'...kkkkk...',
		'..kkkkkkk..',
		'...kpppk...',
		'..kpkpkpk..',
		'..kppVVVk..',
		'..kooooOko.',
		'.kpppppppko',
		'kppppkppmmk',
		'kpppppppmmk',
		'kppppkppmmk',
		'kpppppppmmk',
		'.kpppppmmk.',
		'..kkkkkkk..',
	],
];

// A snowman knocked over: three lumps and a hat.
export const SNOWMAN_DOWN = [
	'....kkk.kkk',
	'.kkkpppkkkk',
	'kppppppkkk.',
	'kpppppmmk..',
	'.kpmmmkVk..',
	'..kkkk.k...',
];

// A child on a sledge with a curled front runner.
export const SLEDGE = [
	[
		'......kkk.....',
		'.....kooOk....',
		'.....kmmmk....',
		'....kooookk...',
		'...kmkiiikmk..',
		'kVVVVVVVVVVVk.',
		'kVkVVVVVVVkVk.',
		'kkkkkkkkkkkkk.',
		'.k.......k.kVk',
		'.kVVVVVVVVVVk.',
	],
	[
		'......kkk.....',
		'.....kooOk..mk',
		'.....kmmmk.kk.',
		'....kooookkk..',
		'...kmkiiikk...',
		'kVVVVVVVVVVVk.',
		'kVkVVVVVVVkVk.',
		'kkkkkkkkkkkkk.',
		'.k.......k.kVk',
		'.kVVVVVVVVVVk.',
	],
];

export const SLEDGE_DOWN = [
	'kkkkkkkkkkk',
	'kVkVVVVVkVk',
	'kVVVVVVVVVk',
	'.kkkk.kmk..',
	'kiiiikkook.',
	'.kkkk..kk..',
];

export const PICTURES = { skier: SKIER, snowman: SNOWMAN, sledge: SLEDGE };
export const FALLEN = { skier: SKIER_DOWN, snowman: SNOWMAN_DOWN, sledge: SLEDGE_DOWN };

// What sticks out of the ball, smaller: a skier's legs and waving arms, a snowman's hatted head, a sledge's runners.
export const STUCK = {
	skier: [
		[
			'k...k',
			'mk.km',
			'.kik.',
			'.kVk.',
			'kV.Vk',
		],
		[
			'mk.km',
			'.k.k.',
			'.kik.',
			'.kVk.',
			'.V.V.',
		],
	],
	snowman: [
		[
			'.kkk.',
			'kkkkk',
			'kpkpk',
			'kpVVk',
			'.kok.',
		],
		[
			'.kkk.',
			'kkkkk',
			'kpkpk',
			'kpVVk',
			'.kOk.',
		],
	],
	sledge: [
		[
			'kVVVVk',
			'kVkkVk',
			'kk..kk',
			'.kook.',
		],
		[
			'kVVVVk',
			'kVkkVk',
			'kk..kk',
			'mkookm',
		],
	],
};

// A child in the village, still and waving.
export const CHILD = [
	[
		'..kkk..',
		'.kooOk.',
		'.kmmmk.',
		'kkiiikk',
		'kmiiimk',
		'.kiiik.',
		'.kIkIk.',
		'.kk.kk.',
	],
	[
		'mkkkkkm',
		'kkoooOk',
		'.kmmmk.',
		'.kiiik.',
		'.kiiik.',
		'.kiiik.',
		'.kIkIk.',
		'.kk.kk.',
	],
];

// The digits on the signs, three pixels by five.
export const DIGITS = {
	0: [ '111', '101', '101', '101', '111' ],
	1: [ '010', '110', '010', '010', '111' ],
	2: [ '111', '001', '111', '100', '111' ],
	3: [ '111', '001', '011', '001', '111' ],
	4: [ '101', '101', '111', '001', '001' ],
	5: [ '111', '100', '111', '001', '111' ],
	6: [ '111', '100', '111', '101', '111' ],
	7: [ '111', '001', '010', '010', '010' ],
	8: [ '111', '101', '111', '101', '111' ],
	9: [ '111', '101', '111', '001', '111' ],
};

// On a sign: a tick when the ball as it is now gets through, a cross when it does not. Seven pixels, against the
// digits' five, so the answer is the first thing read.
export const TICK = [ '0000001', '0000011', '0000110', '1001100', '1111000', '0110000', '0000000' ];
export const CROSS = [ '1100011', '1110111', '0111110', '0011100', '0111110', '1110111', '1100011' ];
// On a sign: at most (a gap, a bridge) and at least (a fence, something to roll up).
export const AT_MOST = [ '11111', '01110', '00100' ];
export const AT_LEAST = [ '00100', '01110', '11111' ];

/** A picture turned by quarter turns clockwise: 1 has its top to the right, 2 upside down, 3 its top to the left. */
const turned = new Map();
export function turn( rows, quarter ) {
	const q = ( ( quarter % 4 ) + 4 ) % 4;
	if ( ! q ) {
		return rows;
	}
	if ( ! turned.has( rows ) ) {
		turned.set( rows, [] );
	}
	const cache = turned.get( rows );
	if ( ! cache[ q ] ) {
		let out = rows;
		for ( let k = 0; k < q; k++ ) {
			const height = out.length;
			const width = out[ 0 ].length;
			const next = [];
			for ( let x = 0; x < width; x++ ) {
				let row = '';
				for ( let y = height - 1; y >= 0; y-- ) {
					row += out[ y ][ x ];
				}
				next.push( row );
			}
			out = next;
		}
		cache[ q ] = out;
	}
	return cache[ q ];
}
