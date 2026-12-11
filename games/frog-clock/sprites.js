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

const FROG_TOP = [
	'...kkk.....kkk...',
	'..kpppk...kpppk..',
	'.kpppppkkkpppppk.',
	'.kpppppgggpppppk.',
	'.kgpppgggggpppgk.',
	'kgggggggggggggggk',
	'kgggggggggggggggk',
];
const FROG_FEET = [
	'kkkdggbbbbbggdkkk',
	'kggkdddddddddkggk',
	'.kkk.kkkkkkk.kkk.',
];

// The frog faces the player, 17 wide, and is drawn at twice that size. Its mouth is at column 8, row 8: that point sits on the centre pin.
export const FROG = {
	legend: { k: 'ink', g: 'moss', d: 'mossDeep', p: 'paper', b: 'mist', m: 'hot' },
	scale: 2,
	mouth: { x: 8, y: 8 },
	// Where the middle of each eye is, for the pupils.
	eyes: [ { x: 4, y: 2 }, { x: 11, y: 2 } ],
	sit: [ ...FROG_TOP, 'kggkkkkkkkkkkkggk', 'kdgggbbbbbbbgggdk', '.kdggbbbbbbbggdk.', ...FROG_FEET ],
	// The throat puffed out, between catches and after a gulp.
	puff: [ ...FROG_TOP, 'kggkkkkkkkkkkkggk', 'kdggbbbbbbbbbggdk', '.kdgbbbbbbbbbgdk.', ...FROG_FEET ],
	// The mouth open, for as long as the tongue is out of it.
	open: [ ...FROG_TOP, 'kggkkkkkkkkkkkggk', 'kdggkmmmmmmmkggdk', '.kdggkkkkkkkggdk.', ...FROG_FEET ],
};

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
	// A long bar with four wings, flying to the right. Turned to fly the way it is going.
	dragon: {
		legend: { k: 'ink', p: 'paper', i: 'ice', c: 'paper' },
		frames: [
			[
				'......kk..kk.....',
				'.....kppkkppk....',
				'.kkkkkppkkppkkkk.',
				'kiiiiiiiiiiiiiick',
				'kiiiiiiiiiiiicick',
				'kiiiiiiiiiiiiiick',
				'.kkkkkppkkppkkkk.',
				'.....kppkkppk....',
				'......kk..kk.....',
			],
			[
				'.................',
				'......kk..kk.....',
				'.kkkkkppkkppkkkk.',
				'kiiiiiiiiiiiiiick',
				'kiiiiiiiiiiiicick',
				'kiiiiiiiiiiiiiick',
				'.kkkkkppkkppkkkk.',
				'......kk..kk.....',
				'.................',
			],
		],
	},
	// A striped point with feelers and a sting: bigger than a fly, and the only thing in the danger colour.
	wasp: {
		legend: { k: 'ink', e: 'ember', s: 'emberDeep', p: 'paper' },
		frames: [
			[
				'..k.......k..',
				'...k.....k...',
				'....kkkkk....',
				'...kpeeepk...',
				'.kkkeeeeekkk.',
				'kpppssssspppk',
				'kpppeeeeepppk',
				'.kkkssssskkk.',
				'...keeeeek...',
				'....ksssk....',
				'....keeek....',
				'.....ksk.....',
				'.....kek.....',
				'......k......',
			],
			[
				'..k.......k..',
				'...k.....k...',
				'....kkkkk....',
				'...kpeeepk...',
				'kppkeeeeekppk',
				'kppkssssskppk',
				'.kkkeeeeekkk.',
				'...ksssssk...',
				'...keeeeek...',
				'....ksssk....',
				'....keeek....',
				'.....ksk.....',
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

// Digits and a plus sign, 3 by 5, for the points that pop up over a catch.
export const DIGITS = {
	0: [ 'ppp', 'p.p', 'p.p', 'p.p', 'ppp' ],
	1: [ '.p.', 'pp.', '.p.', '.p.', 'ppp' ],
	2: [ 'ppp', '..p', 'ppp', 'p..', 'ppp' ],
	3: [ 'ppp', '..p', '.pp', '..p', 'ppp' ],
	4: [ 'p.p', 'p.p', 'ppp', '..p', '..p' ],
	5: [ 'ppp', 'p..', 'ppp', '..p', 'ppp' ],
	6: [ 'ppp', 'p..', 'ppp', 'p.p', 'ppp' ],
	7: [ 'ppp', '..p', '.p.', '.p.', '.p.' ],
	8: [ 'ppp', 'p.p', 'ppp', 'p.p', 'ppp' ],
	9: [ 'ppp', 'p.p', 'ppp', '..p', 'ppp' ],
	'+': [ '...', '.p.', 'ppp', '.p.', '...' ],
	'-': [ '...', '...', 'ppp', '...', '...' ],
};

// A hollow heart, for a heart lost: drawn beside the frog, since that is where the player is looking.
export const LOST_HEART = [ '.pp.pp.', 'p..p..p', 'p.....p', '.p...p.', '..p.p..', '...p...' ];

// The strokes Roman numerals are made of, 5 tall, and the twelve numerals as a clock writes them.
export const ROMAN = {
	I: [ 'p', 'p', 'p', 'p', 'p' ],
	V: [ 'p.p', 'p.p', 'p.p', 'p.p', '.p.' ],
	X: [ 'p.p', 'p.p', '.p.', 'p.p', 'p.p' ],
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
