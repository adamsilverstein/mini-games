/**
 * The frog, the five things that land on the clock and the small marks
 * drawn over it, as rows of characters.
 *
 * Each insect has a silhouette of its own before it has a colour, since
 * the sepia look has one hue: a housefly is a head and two wings swept
 * back, a firefly a big bulb, a dragonfly a long bar with four wings, and
 * a wasp a striped point with feelers and a sting, longer than any of
 * them. A golden fly is a housefly in the brightest tone, with sparkles
 * going round it. The wasp is also the only one drawn in
 * the danger colour.
 *
 * Legends name palette roles, never colours, so both looks are drawn from
 * the same rows.
 */

// The frog faces the player, one art pixel to the cell like everything else on the face: 33 by 21, its mouth at
// column 16, row 12, which sits on the centre pin. The pupils are drawn by the code on sit, puff and open: a 3 by 3
// ink square with one paper pixel in its top left corner, moved to look at a fly. gulp, dazed and stung have their
// eyes drawn in.
export const FROG = {
	legend: { k: 'ink', g: 'moss', d: 'mossDeep', p: 'paper', b: 'mist', n: 'hotDeep', m: 'hot' },
	scale: 1,
	mouth: { x: 16, y: 12 },
	eyes: [ { x: 7, y: 3 }, { x: 25, y: 3 } ],
	// Frames whose eyes are drawn in: no pupils over them.
	baked: [ 'gulp', 'dazed', 'stung' ],
	sit: [
		'....kkkkkkk...........kkkkkkk....',
		'...kpppppppk.........kpppppppk...',
		'..kpppppppppk.......kpppppppppk..',
		'..kpppppppppk.......kpppppppppk..',
		'..kpppppppppkkkkkkkkkpppppppppk..',
		'..kpppppppppkgggggggkpppppppppk..',
		'..kgdpppppdgggggggggggdpppppdgk..',
		'.kgggdddddgggggggggggggdddddgggk.',
		'kgggggggggggggggggggggggggggggggk',
		'kggggggggggggkgggggkggggggggggggk',
		'kgkgggggggggggggggggggggggggggkgk',
		'kggkkkkkkkkkkkkkkkkkkkkkkkkkkkggk',
		'.kdgggggbbbbbbbbbbbbbbbbbgggggdk.',
		'.kdggggbbbbbbbbbbbbbbbbbbbggggdk.',
		'.kddgggbbbbbbbbbbbbbbbbbbbgggddk.',
		'.kddggggbbbbbbbbbbbbbbbbbggggddk.',
		'.kdddgggggbbbbbbbbbbbbbgggggdddk.',
		'kkkkddgggggggggggggggggggggddkkkk',
		'kgggkdddddddddddddddddddddddkgggk',
		'kgggkkkkkkkkkkkkkkkkkkkkkkkkkgggk',
		'.kkk.........................kkk.',
	],
	puff: [
		'....kkkkkkk...........kkkkkkk....',
		'...kpppppppk.........kpppppppk...',
		'..kpppppppppk.......kpppppppppk..',
		'..kpppppppppk.......kpppppppppk..',
		'..kpppppppppkkkkkkkkkpppppppppk..',
		'..kpppppppppkgggggggkpppppppppk..',
		'..kgdpppppdgggggggggggdpppppdgk..',
		'.kgggdddddgggggggggggggdddddgggk.',
		'kgggggggggggggggggggggggggggggggk',
		'kggggggggggggkgggggkggggggggggggk',
		'kgkgggggggggggggggggggggggggggkgk',
		'kggkkkkkkkkkkkkkkkkkkkkkkkkkkkggk',
		'kdgggbbbbbbbbbbbbbbbbbbbbbbbgggdk',
		'kdgbbbbbbbbbbbbbbbbbbbbbbbbbbbgdk',
		'kdbbbbppbbbbbbbbbbbbbbbbbbbbbbbdk',
		'kdgbbbbbbbbbbbbbbbbbbbbbbbbbbbgdk',
		'.kdggbbbbbbbbbbbbbbbbbbbbbbbggdk.',
		'kkkkddgggggggggggggggggggggddkkkk',
		'kgggkdddddddddddddddddddddddkgggk',
		'kgggkkkkkkkkkkkkkkkkkkkkkkkkkgggk',
		'.kkk.........................kkk.',
	],
	open: [
		'....kkkkkkk...........kkkkkkk....',
		'...kpppppppk.........kpppppppk...',
		'..kpppppppppk.......kpppppppppk..',
		'..kpppppppppk.......kpppppppppk..',
		'..kpppppppppkkkkkkkkkpppppppppk..',
		'..kpppppppppkgggggggkpppppppppk..',
		'..kgdpppppdgggggggggggdpppppdgk..',
		'.kgggdddddgggggggggggggdddddgggk.',
		'kgggggggggggggggggggggggggggggggk',
		'kggggggggggggkgggggkggggggggggggk',
		'kgkgggggggggggggggggggggggggggkgk',
		'kggkkkkkkkkkkkkkkkkkkkkkkkkkkkggk',
		'.kdgknnnnnnnnnnnnnnnnnnnnnnnkgdk.',
		'.kdggknnnnnnnnnnnnnnnnnnnnnkggdk.',
		'.kddggkknnnnnnnnnnnnnnnnnkkggddk.',
		'.kddggggkkkkkkkkkkkkkkkkkggggddk.',
		'.kdddgggggbbbbbbbbbbbbbgggggdddk.',
		'kkkkddgggggggggggggggggggggddkkkk',
		'kgggkdddddddddddddddddddddddkgggk',
		'kgggkkkkkkkkkkkkkkkkkkkkkkkkkgggk',
		'.kkk.........................kkk.',
	],
	gulp: [
		'....kkkkkkk...........kkkkkkk....',
		'...kgggggggk.........kgggggggk...',
		'..kgggggggggk.......kgggggggggk..',
		'..kgggkkkgggk.......kgggkkkgggk..',
		'..kggkgggkggkkkkkkkkkggkgggkggk..',
		'..kgkgggggkgkgggggggkgkgggggkgk..',
		'..kgggggggggggggggggggggggggggk..',
		'.kgggggggggggggggggggggggggggggk.',
		'kgggggggggggggggggggggggggggggggk',
		'kggggggggggggkgggggkggggggggggggk',
		'kgkgggggggggggggggggggggggggggkgk',
		'kggkkkkkkkkkkkkkkkkkkkkkkkkkkkggk',
		'kdgggbbbbbbbbbbbbbbbbbbbbbbbgggdk',
		'kdgbbbbbbbbbbbbbbbbbbbbbbbbbbbgdk',
		'kdbbbbppbbbbbbbbbbbbbbbbbbbbbbbdk',
		'kdgbbbbbbbbbbbbbbbbbbbbbbbbbbbgdk',
		'.kdggbbbbbbbbbbbbbbbbbbbbbbbggdk.',
		'kkkkddgggggggggggggggggggggddkkkk',
		'kgggkdddddddddddddddddddddddkgggk',
		'kgggkkkkkkkkkkkkkkkkkkkkkkkkkgggk',
		'.kkk.........................kkk.',
	],
	dazed: [
		'....kkkkkkk...........kkkkkkk....',
		'...kpppppppk.........kkkkppppk...',
		'..kpppppppppk.......kpkkkpppppk..',
		'..kpppppkkkpk.......kpkkkpppppk..',
		'..kpppppkkkpkkkkkkkkkpppppppppk..',
		'..kpppppkkkpkgggggggkpppppppppk..',
		'..kgdpppppdgggggggggggdpppppdgk..',
		'.kgggdddddgggggggggggggdddddgggk.',
		'kgggggggggggggggggggggggggggggggk',
		'kggggggggggggkgggggkggggggggggggk',
		'kgkgggggggggggggggggggggggggggkgk',
		'kggkkkkkkkkkkkkkkkkkkkkkkkkkkkggk',
		'.kdgknnnnnnnnnnnnnnnnnnnnnnnkgdk.',
		'.kdggknnnnnnnnnnnnnnnnnnnnnkggdk.',
		'.kddggkknnnnnnnnnnnnnnnnnkkggddk.',
		'.kddggggkkkkkkkkkkkkkkkkkggggddk.',
		'.kdddgggggbbbbbbbbbbbbbgggggdddk.',
		'kkkkddgggggggggggggggggggggddkkkk',
		'kgggkdddddddddddddddddddddddkgggk',
		'kgggkkkkkkkkkkkkkkkkkkkkkkkkkgggk',
		'.kkk.........................kkk.',
	],
	stung: [
		'....kkkkkkk...........kkkkkkk....',
		'...kgggggggk.........kgggggggk...',
		'..kgkkggggggk.......kggggggkkgk..',
		'..kgggkkggggk.......kggggkkgggk..',
		'..kgggggkkggkkkkkkkkkggkkgggggk..',
		'..kgggkkggggkgggggggkggggkkgggk..',
		'..kgkkgggggggggggggggggggggkkgk..',
		'.kgggggggggggggggggggggggggggggk.',
		'kgggggggggggggggggggggggggggggggk',
		'kggggggggggggkgggggkggggggggggggk',
		'kgkgggggggggggggggggggggggggggkgk',
		'kggkkkkkkkkkkkkkkkkkkkkkkkkkkkggk',
		'kdgggbbbbbbbbbbbbbbbbbbbbbbbgggdk',
		'kdgbbbbbbbbbbbbbbbbbbbbbbbbbbbgdk',
		'kdbbbbppbbbbbbbbbbbbbbbbbbbbbbbdk',
		'kdgbbbbbbbbbbbbbbbbbbbbbbbbbbbgdk',
		'.kdggbbbbbbbbbbbbbbbbbbbbbbbggdk.',
		'kkkkddgggggggggggggggggggggddkkkk',
		'kgggkdddddddddddddddddddddddkgggk',
		'kgggkkkkkkkkkkkkkkkkkkkkkkkkkgggk',
		'.kkk.........................kkk.',
	],
};

// The knot in the tongue after a pinch, hung under the mouth: its top middle goes one pixel under the mouth point.
export const KNOT = { legend: { k: 'ink', m: 'hot', p: 'paper' }, rows: [
	'....kkk....',
	'...kmpmk...',
	'...kmmmk...',
	'.kkkmmmkkk.',
	'kmmmkkkmmmk',
	'kmkkmmmkkmk',
	'kmmmkkkmmmk',
	'.kkkmmmkkk.',
	'...kmmmk...',
	'..kmmmmmk..',
	'..kmpmmmk..',
	'...kkkkk...',
] };

export const FLY_ART = {
	// Seen from above: a head with two eyes, and two wings swept back over the body.
	house: {
		legend: { k: 'ink', p: 'paper', m: 'mist', h: 'haze' },
		frames: [
			[
				'....kkkkk....',
				'...khmmmhk...',
				'...kmmmmmk...',
				'..kkkmmmkkk..',
				'.kppkmmmkppk.',
				'kpppkmmmkpppk',
				'kppppkmkppppk',
				'kppppkkkppppk',
				'.kpppk.kpppk.',
				'..kkk...kkk..',
			],
			[
				'....kkkkk....',
				'...khmmmhk...',
				'...kmmmmmk...',
				'kkkkkmmmkkkkk',
				'kpppkmmmkpppk',
				'kpppkmmmkpppk',
				'.kkkkkmkkkkk.',
				'.....kkk.....',
				'.............',
				'.............',
			],
		],
	},
	// A big bulb under small wings. The bulb is `a` and its middle `c`: bright when lit, dull when dark.
	firefly: {
		legend: { k: 'ink', h: 'haze', m: 'mist', a: 'volt', c: 'paper' },
		// Dark, only the lamp goes out: the body stays pale, so the firefly is still seen waiting.
		dark: { a: 'mist', c: 'ultraDeep' },
		frames: [
			[
				'...k...k...',
				'..khk.khk..',
				'.khhk.khhk.',
				'.khhkkkhhk.',
				'..kkmmmkk..',
				'..kaaaaak..',
				'.kaaaaaaak.',
				'.kaacaaaak.',
				'.kaaccaaak.',
				'.kaaaaaaak.',
				'..kaaaaak..',
				'...kaaak...',
				'....kkk....',
			],
			[
				'...........',
				'...k...k...',
				'.kkhk.khkk.',
				'khhhkkkhhhk',
				'.kkkmmmkkk.',
				'..kaaaaak..',
				'.kaaaaaaak.',
				'.kaacaaaak.',
				'.kaaccaaak.',
				'.kaaaaaaak.',
				'..kaaaaak..',
				'...kaaak...',
				'....kkk....',
			],
		],
	},
	// A head with two eyes, a short thorax with four wings, a long thin banded tail. Flies to the right.
	dragon: {
		legend: { k: 'ink', p: 'paper', i: 'ice', e: 'iceDeep' },
		frames: [
			[
				'........kk.kk....',
				'.......kppkppk...',
				'.......kppkppk...',
				'.......kppkppkkk.',
				'kkkkkkkkiiiiiipik',
				'kieieieiiiiiiiiik',
				'kkkkkkkkiiiiiipik',
				'.......kppkppkkk.',
				'.......kppkppk...',
				'.......kppkppk...',
				'........kk.kk....',
			],
			[
				'.................',
				'......kk.kk......',
				'......kppkppk....',
				'.......kppkppkkk.',
				'kkkkkkkkiiiiiipik',
				'kieieieiiiiiiiiik',
				'kkkkkkkkiiiiiipik',
				'.......kppkppkkk.',
				'......kppkppk....',
				'......kk.kk......',
				'.................',
			],
		],
	},
	// A pinched waist and ink bands, so the stripes hold in sepia: longer than anything else, with feelers and a sting.
	wasp: {
		legend: { k: 'ink', e: 'ember', p: 'paper' },
		frames: [
			[
				'..k.......k..',
				'...k.....k...',
				'....kkkkk....',
				'...kpeeepk...',
				'.kkkkeeekkkk.',
				'kppppkekppppk',
				'kpppkkekkpppk',
				'.kkkkeeekkkk.',
				'...keeeeek...',
				'...kkkkkkk...',
				'...keeeeek...',
				'....kkkkk....',
				'....keeek....',
				'.....kek.....',
				'......k......',
			],
			[
				'..k.......k..',
				'...k.....k...',
				'....kkkkk....',
				'.kkkpeeepkkk.',
				'kpppkeeekpppk',
				'kpppkkekkpppk',
				'.kkkkkekkkkk.',
				'....keeek....',
				'...keeeeek...',
				'...kkkkkkk...',
				'...keeeeek...',
				'....kkkkk....',
				'....keeek....',
				'.....kek.....',
				'......k......',
			],
		],
	},
	// A housefly made of gold: the brightest thing on the face, with sparkles drawn round it.
	golden: {
		legend: { k: 'ink', p: 'paper', v: 'volt', c: 'paper', d: 'voltDeep' },
		frames: [
			[
				'....kkkkk....',
				'...kdvvvdk...',
				'...kvcvvvk...',
				'..kkkvvvkkk..',
				'.kppkvcvkppk.',
				'kpppkvvvkpppk',
				'kppppkvkppppk',
				'kppppkkkppppk',
				'.kpppk.kpppk.',
				'..kkk...kkk..',
			],
			[
				'....kkkkk....',
				'...kdvvvdk...',
				'...kvcvvvk...',
				'kkkkkvvvkkkkk',
				'kpppkvcvkpppk',
				'kpppkvvvkpppk',
				'.kkkkkvkkkkk.',
				'.....kkk.....',
				'.............',
				'.............',
			],
		],
	},
};

// A four pointed sparkle, small and large.
export const SPARK = [
	[ '.p.', 'ppp', '.p.' ],
	[ '..p..', '..p..', 'ppppp', '..p..', '..p..' ],
];

// The corners of the mark round the fly a keyboard is aimed at.
export const AIM_ART = [ 'ppp...ppp', 'p.......p', 'p.......p', '.........', '.........', '.........', 'p.......p', 'p.......p', 'ppp...ppp' ];

// Digits, a plus and a minus sign, 5 by 7, for the points that pop up over a catch and the heart lost. Step 6 pixels
// from one character to the next.
export const DIGITS = {
	0: [ '.ppp.', 'p...p', 'p..pp', 'p.p.p', 'pp..p', 'p...p', '.ppp.' ],
	1: [ '..p..', '.pp..', '..p..', '..p..', '..p..', '..p..', '.ppp.' ],
	2: [ '.ppp.', 'p...p', '....p', '...p.', '..p..', '.p...', 'ppppp' ],
	3: [ '.ppp.', 'p...p', '....p', '..pp.', '....p', 'p...p', '.ppp.' ],
	4: [ '...p.', '..pp.', '.p.p.', 'p..p.', 'ppppp', '...p.', '...p.' ],
	5: [ 'ppppp', 'p....', 'pppp.', '....p', '....p', 'p...p', '.ppp.' ],
	6: [ '.ppp.', 'p....', 'pppp.', 'p...p', 'p...p', 'p...p', '.ppp.' ],
	7: [ 'ppppp', '....p', '...p.', '..p..', '..p..', '..p..', '..p..' ],
	8: [ '.ppp.', 'p...p', 'p...p', '.ppp.', 'p...p', 'p...p', '.ppp.' ],
	9: [ '.ppp.', 'p...p', 'p...p', '.pppp', '....p', '....p', '.ppp.' ],
	'+': [ '.....', '..p..', '..p..', 'ppppp', '..p..', '..p..', '.....' ],
	'-': [ '.....', '.....', '.....', 'ppppp', '.....', '.....', '.....' ],
};

// A hollow heart, for a heart lost: drawn beside the frog, since that is where the player is looking.
export const LOST_HEART = [ '.pp.pp.', 'p..p..p', 'p.....p', '.p...p.', '..p.p..', '...p...' ];

// The strokes Roman numerals are made of, 7 tall, and the twelve numerals as a clock writes them. A bar is drawn
// over and under each numeral, a pixel wider than it on each side.
export const ROMAN = {
	I: ['p', 'p', 'p', 'p', 'p', 'p', 'p'],
	V: ['p...p', 'p...p', '.p.p.', '.p.p.', '.p.p.', '..p..', '..p..'],
	X: ['p...p', '.p.p.', '.p.p.', '..p..', '.p.p.', '.p.p.', 'p...p'],
};
export const NUMERALS = [ 'XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI' ];

// A water lily for the corners: a round pad with a notch, and a flower.
export const LILY = {
	legend: { k: 'ink', g: 'moss', d: 'mossDeep', p: 'paper', h: 'hot' },
	rows: [
		'....dddddd....',
		'..ddggggggdd..',
		'.dggggggggggd.',
		'dgggggpgggggd.',
		'dggggphpgggd..',
		'dgggggpgggd...',
		'dggggggggggd..',
		'.dggggggggggd.',
		'..ddggggggdd..',
		'....dddddd....',
	],
};

// The corner ornament of the dial plate, for the top left corner; flip it for the other three.
export const SPANDREL = { legend: { g: 'moss', d: 'mossDeep', v: 'voltDeep', p: 'paper', h: 'hot' }, rows: [
	'..........................',
	'................vvvvvv....',
	'.....ddddd.....dvvvvvvddd.',
	'....ddgggdd..dddvvvvvv....',
	'...ddgggggdd..............',
	'..ddgdgggdgddgg...........',
	'..dgggdpdgggd..gg.........',
	'..dgggphpgggd.............',
	'..dgggdpggggd.............',
	'..ddgdggg.gdd.............',
	'...ddgggg..d..............',
	'....ddgggd................',
	'.....ddddd................',
	'...d.g....................',
	'...d.g....................',
	'..dd..g...................',
	'.vvv..g...................',
	'.vvv......................',
	'.vvv......................',
	'.vvv......................',
	'.vvv......................',
	'.vvv......................',
	'..d.......................',
	'..d.......................',
	'..d.......................',
	'..........................',
] };

// The letters of one word, 5 by 7 like the digits, drawn over the points of a close shave.
export const LETTERS = {
	C: [ '.ppp.', 'p...p', 'p....', 'p....', 'p....', 'p...p', '.ppp.' ],
	L: [ 'p....', 'p....', 'p....', 'p....', 'p....', 'p....', 'ppppp' ],
	O: [ '.ppp.', 'p...p', 'p...p', 'p...p', 'p...p', 'p...p', '.ppp.' ],
	S: [ '.pppp', 'p....', 'p....', '.ppp.', '....p', '....p', 'pppp.' ],
	E: [ 'ppppp', 'p....', 'p....', 'pppp.', 'p....', 'p....', 'ppppp' ],
};
