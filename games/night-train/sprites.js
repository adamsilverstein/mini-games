/**
 * Pixel art for Night train, written as rows of characters. "." is clear.
 * Each legend maps a character to a palette role, so nothing here names a
 * colour, and every sprite reads in the sepia look by its shape.
 */

// What a sign shows for each kind of branch, 9 by 9.
// A station is people: one, two or three, for how many are waiting.
export const SIGNS = {
	station1: [
		'.........',
		'....v....',
		'....v....',
		'...vvv...',
		'...vvv...',
		'...vvv...',
		'...v.v...',
		'...v.v...',
		'.........',
	],
	station2: [
		'.........',
		'..v...v..',
		'..v...v..',
		'.vvv.vvv.',
		'.vvv.vvv.',
		'.vvv.vvv.',
		'.v.v.v.v.',
		'.v.v.v.v.',
		'.........',
	],
	station3: [
		'.........',
		'.v..v..v.',
		'.v..v..v.',
		'vvvvvvvvv',
		'vvvvvvvvv',
		'vvvvvvvvv',
		'v.vv.vv.v',
		'v.vv.vv.v',
		'.........',
	],
	// Buffers: a heavy cross.
	buffer: [
		'ee.....ee',
		'eee...eee',
		'.eee.eee.',
		'..eeeee..',
		'...eee...',
		'..eeeee..',
		'.eee.eee.',
		'eee...eee',
		'ee.....ee',
	],
	// Coal: a heap.
	coal: [
		'.........',
		'.........',
		'....i....',
		'...iii...',
		'...iIii..',
		'..iiiiIi.',
		'.iIiiiii.',
		'iiiiiIiii',
		'.........',
	],
	// A level crossing: a car waiting.
	crossing: [
		'.........',
		'.........',
		'..ppppp..',
		'.pp.p.pp.',
		'ppppppppp',
		'ppppppppp',
		'.pp...pp.',
		'.........',
		'.........',
	],
	// Plain track: straight on.
	plain: [
		'.........',
		'....m....',
		'...mmm...',
		'..m.m.m..',
		'....m....',
		'....m....',
		'....m....',
		'.........',
		'.........',
	],
	// A fork: the branch splits again.
	fork: [
		'.........',
		'p.......p',
		'pp.....pp',
		'.pp...pp.',
		'..pp.pp..',
		'...ppp...',
		'....p....',
		'....p....',
		'....p....',
	],
	// Not read yet.
	unknown: [
		'.........',
		'.........',
		'.........',
		'.........',
		'...hhh...',
		'.........',
		'.........',
		'.........',
		'.........',
	],
};

/** The rows for a sign. */
export function signRows( sign ) {
	if ( ! sign ) {
		return SIGNS.unknown;
	}
	if ( sign.icon === 'station' ) {
		return SIGNS[ `station${ sign.pips }` ];
	}
	return sign.icon === 'plain' && sign.fork ? SIGNS.fork : SIGNS[ sign.icon ];
}

// The small mark in the corner of a sign whose branch forks again.
export const FORK_MARK = [ 'p.p', '.p.', '.p.' ];

// Which way the points lie, 7 by 7.
export const ARROWS = {
	left: [
		'aaaaa..',
		'aaaa...',
		'aaaaa..',
		'aa.aaa.',
		'a...aaa',
		'.....aa',
		'......a',
	],
	up: [
		'...a...',
		'..aaa..',
		'.aaaaa.',
		'aaaaaaa',
		'..aaa..',
		'..aaa..',
		'..aaa..',
	],
	right: [
		'..aaaaa',
		'...aaaa',
		'..aaaaa',
		'.aaa.aa',
		'aaa...a',
		'aa.....',
		'a......',
	],
};

// The engine from above, nose up. k ink, h and H the engine's two tones, v the lamp, m the chimney.
export const ENGINE = [
	'...kkkkk...',
	'..kkvvvkk..',
	'..khpHhhk..',
	'.kkHkkkhkk.',
	'.khHkmkhhk.',
	'.khHkkkhhk.',
	'.khHhhhhhk.',
	'.khHhhhhhk.',
	'.khhhhhhhk.',
	'kkkkkkkkkkk',
	'kHHHHHHHHhk',
	'kHpHHHHHHhk',
	'kHHHHHHHHhk',
	'khhhhhhhhhk',
	'kkkkkkkkkkk',
];

// Someone waiting on a platform. k ink, p a face, i a coat.
export const PERSON = [
	'.kkk.',
	'.kpk.',
	'kkikk',
	'kiiik',
	'kiiik',
	'kkkkk',
];

// A car at a level crossing, seen from above, lamps towards the line.
export const CAR = [
	'.kkkkkkkk.',
	'kkddddddkk',
	'kdDDddDDdv',
	'kdDDddDDdv',
	'kkddddddkk',
	'.kkkkkkkk.',
];

// A coal stage. k ink, c and C coal, i the scoop to collect.
export const COAL = [
	'kkkkkkkkkk',
	'kcCccCcCck',
	'kCcciicCck',
	'kcCiiiicCk',
	'kCciiiicck',
	'kccCiiCcCk',
	'kCcCccCcck',
	'kkkkkkkkkk',
];

// A buffer stop across the rails. k ink, e and E its two tones, p a stripe.
export const BUFFER = [
	'kkkkkkkkkkkkk',
	'kepeepeepeepk',
	'kEEEEEEEEEEEk',
	'kkkkkkkkkkkkk',
	'.kEk.....kEk.',
	'.kkk.....kkk.',
];

// Scenery. No outlines, so it sits back.
export const HOUSE = [
	'..dddddd..',
	'.dddddddd.',
	'DDDDDDDDDD',
	'nnnnnnnnnn',
	'nvvnnnnvvn',
	'nvvnnnnvvn',
	'nnnnnnnnnn',
];
export const FARM = [
	'...dd.......',
	'..dddd......',
	'.dddddddddd.',
	'DDDDDDDDDDDD',
	'nnnnnnnnnnnn',
	'nvvnnnnnnnnn',
	'nvvnnnnnnnnn',
	'nnnnnnnnnnnn',
];
export const PINE = [
	'...g...',
	'..gGg..',
	'..ggg..',
	'.gGggg.',
	'.ggggg.',
	'gGggggg',
	'ggggggg',
	'...n...',
];
export const BUSH = [
	'..ggg..',
	'.gGggg.',
	'ggggggg',
	'ggggggg',
	'.ggggg.',
];
export const FOX = [
	'......h.h',
	'p.....hhh',
	'hh.hhhhkh',
	'.hhhhhhh.',
	'..h...h..',
];
export const ROCK = [
	'...mm....',
	'..mddd...',
	'.mddddd..',
	'mddddnnd.',
	'dddnnnnnn',
];
export const HUT = [
	'..dddd..',
	'.dddddd.',
	'pnpnpnpn',
	'pnpnpnpn',
	'pnpnpnpn',
];
export const HAY = [
	'.vvv.',
	'vVVVv',
	'vVVVv',
	'.vvv.',
];

// Digits for the numbers that pop up beside the train, 3 by 5.
export const DIGITS = {
	0: [ 'vvv', 'v.v', 'v.v', 'v.v', 'vvv' ],
	1: [ '.v.', 'vv.', '.v.', '.v.', 'vvv' ],
	2: [ 'vvv', '..v', 'vvv', 'v..', 'vvv' ],
	3: [ 'vvv', '..v', '.vv', '..v', 'vvv' ],
	4: [ 'v.v', 'v.v', 'vvv', '..v', '..v' ],
	5: [ 'vvv', 'v..', 'vvv', '..v', 'vvv' ],
	6: [ 'vvv', 'v..', 'vvv', 'v.v', 'vvv' ],
	7: [ 'vvv', '..v', '.v.', '.v.', '.v.' ],
	8: [ 'vvv', 'v.v', 'vvv', 'v.v', 'vvv' ],
	9: [ 'vvv', 'v.v', 'vvv', '..v', 'vvv' ],
	'+': [ '...', '.v.', 'vvv', '.v.', '...' ],
	x: [ '...', 'v.v', '.v.', 'v.v', '...' ],
};
