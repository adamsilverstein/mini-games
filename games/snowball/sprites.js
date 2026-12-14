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

// A skier on the slope, arms out, and arms up as they wave.
export const SKIER = [
	[
		'...kkk...',
		'..kooOk..',
		'..kmmmk..',
		'.kkiiikk.',
		'kmkiiikmk',
		'.kkiiikk.',
		'..kIkIk..',
		'..kIkIk..',
		'kVVVkVVVk',
		'kkkk.kkkk',
	],
	[
		'km.kkk.mk',
		'kk.ooOkkk',
		'.kkmmmkk.',
		'..kiiik..',
		'..kiiik..',
		'..kiiik..',
		'..kIkIk..',
		'..kIkIk..',
		'kVVVkVVVk',
		'kkkk.kkkk',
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
	'..kkkkk..',
	'..kkkkk..',
	'.kkkkkkk.',
	'..kpppk..',
	'.kpkpkmk.',
	'.kppVVmk.',
	'..kooOk..',
	'.kpppppk.',
	'kpppkppmk',
	'kpppppmmk',
	'kppppkpmk',
	'.kpppmmk.',
	'..kkkkk..',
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

// A child on a sledge.
export const SLEDGE = [
	'....kkk....',
	'...kooOk...',
	'...kmmmk...',
	'..kkiiikk..',
	'.kmkiiikmk.',
	'kVVVVVVVVVk',
	'kVkVVVVVkVk',
	'kkkkkkkkkkk',
];

export const SLEDGE_DOWN = [
	'kkkkkkkkkkk',
	'kVkVVVVVkVk',
	'kVVVVVVVVVk',
	'.kkkk.kmk..',
	'kiiiikkook.',
	'.kkkk..kk..',
];

export const PICTURES = { skier: SKIER, snowman: [ SNOWMAN, SNOWMAN ], sledge: [ SLEDGE, SLEDGE ] };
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
