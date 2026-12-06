/**
 * The people of the building, drawn as rows of characters, and the digits
 * for the signs they hold up. Every figure is 9 art pixels wide and stands
 * on the bottom row. Types differ by silhouette (hat, height, what they
 * carry) before they differ by color, so they read in sepia.
 *
 * Legend: k ink, s skin, e eye, h hat or hair, c coat, d coat shade,
 * p highlight, b bag, g gold.
 */

export const FIGURE_WIDTH = 9;
export const FIGURE_HEIGHT = 14;

// A fedora, a suit and tie, a briefcase.
const CLERK = [
	'..kkkkk..',
	'..khhhk..',
	'.kkkkkkk.',
	'..ksssk..',
	'..kesek..',
	'..ksssk..',
	'.kkkkkkk.',
	'.kccpcck.',
	'.kccpcck.',
	'.kccccckk',
	'.kcccckbk',
	'.kdkdkkbk',
	'.kdkdk.k.',
	'.kkkkk...',
];

// A peaked cap, a satchel strap, leaning into a run.
const COURIER = [
	'...kkkk..',
	'..khhhhk.',
	'..khhhhkk',
	'..kkkkkkk',
	'...kesek.',
	'...ksssk.',
	'..kkkkkk.',
	'.kbcccpk.',
	'kbbkccck.',
	'kbbkccck.',
	'.kkkcdck.',
	'..kdkkdk.',
	'.kdk..kdk',
	'.kk....kk',
];

// Small and round, a bun on top, a shawl and a cane.
const GRANNY = [
	'.........',
	'.........',
	'....kk...',
	'...khhk..',
	'..khhhhk.',
	'..khhhhk.',
	'..kesek..',
	'..ksssk..',
	'.kkkkkkk.',
	'kcpcccpck',
	'kccccccck',
	'kkdcccdkk',
	'k.kdddk..',
	'k.kkkkk..',
];

// Half the height of anyone else, in a cap with a propeller.
const KID = [
	'.........',
	'.........',
	'.........',
	'.........',
	'..ggkgg..',
	'...kkk...',
	'..khhhk..',
	'.kkkkkkk.',
	'..kesek..',
	'..ksssk..',
	'..kkkkk..',
	'..kcpck..',
	'..kdkdk..',
	'..kkkkk..',
];

// A top hat as tall as the head, a fur collar and a wide coat.
const STAR = [
	'..kkkkk..',
	'..khhhk..',
	'..khhhk..',
	'..kgggk..',
	'.kkkkkkk.',
	'..kesek..',
	'..ksssk..',
	'kkkkkkkkk',
	'kpppkpppk',
	'kcccgccck',
	'kcccgccck',
	'kcccgccck',
	'kkdkkkdkk',
	'.kkk.kkk.',
];

/**
 * Each type's sprite, the palette role of its coat, how many rows from the
 * top are hat (lifted in a tip of the hat), and where the head starts.
 */
export const FIGURES = {
	clerk: { rows: CLERK, coat: 'ice', hat: 'mist', hatRows: 3, top: 0 },
	courier: { rows: COURIER, coat: 'hot', hat: 'hot', hatRows: 4, top: 0 },
	granny: { rows: GRANNY, coat: 'ultra', hat: 'paper', hatRows: 0, top: 2 },
	kid: { rows: KID, coat: 'moss', hat: 'volt', hatRows: 0, top: 4 },
	star: { rows: STAR, coat: 'volt', hat: 'dusk', hatRows: 5, top: 0 },
};

// The operator: a pillbox hat and a double row of buttons. Faces the doors.
export const OPERATOR = [
	'.........',
	'..kkkkk..',
	'..khhhk..',
	'..kgggk..',
	'..ksssk..',
	'..ksese..',
	'..ksssk..',
	'.kkkkkkk.',
	'.kcgcgck.',
	'.kcgcgckk',
	'.kcccccsk',
	'.kdkdkkk.',
	'.kdkdk...',
	'.kkkkk...',
];

/**
 * Digits, 7 by 9 with two-pixel stems, in the blocky style of the game's
 * display face. Drawn here because canvas text is never crisp at this size.
 */
export const DIGIT_WIDTH = 7;
export const DIGIT_HEIGHT = 9;
export const DIGITS = {
	0: [ '.#####.', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '.#####.' ],
	1: [ '...##..', '..###..', '.####..', '...##..', '...##..', '...##..', '...##..', '...##..', '...##..' ],
	2: [ '.#####.', '##...##', '.....##', '.....##', '....##.', '...##..', '..##...', '.##....', '#######' ],
	3: [ '.#####.', '##...##', '.....##', '.....##', '..####.', '.....##', '.....##', '##...##', '.#####.' ],
	4: [ '....##.', '...###.', '..####.', '.##.##.', '##..##.', '#######', '....##.', '....##.', '....##.' ],
	5: [ '#######', '##.....', '##.....', '######.', '.....##', '.....##', '.....##', '##...##', '.#####.' ],
	6: [ '.#####.', '##...##', '##.....', '##.....', '######.', '##...##', '##...##', '##...##', '.#####.' ],
	7: [ '#######', '.....##', '.....##', '.....##', '....##.', '...##..', '...##..', '...##..', '...##..' ],
	8: [ '.#####.', '##...##', '##...##', '##...##', '.#####.', '##...##', '##...##', '##...##', '.#####.' ],
	9: [ '.#####.', '##...##', '##...##', '##...##', '.######', '.....##', '.....##', '##...##', '.#####.' ],
	'x': [ '.......', '.......', '##...##', '.##.##.', '..###..', '..###..', '.##.##.', '##...##', '.......' ],
	'+': [ '.......', '.......', '..##...', '..##...', '######.', '######.', '..##...', '..##...', '.......' ],
	'!': [ '..###..', '..###..', '..###..', '..###..', '..###..', '..###..', '.......', '..###..', '..###..' ],
};

/**
 * The sign for each floor, so that a sign is matched to its floor by more
 * than its number. The lower floors are a filled tile with a dark digit;
 * from the fifth up the tile is dark with a bright digit and border, which
 * is light against dark in sepia too. Neighbours also differ in outline.
 * Shapes: 0 square, 1 cut corners, 2 arched top.
 */
export const SIGNS = [
	{ fill: 'volt', shape: 0, dark: false },
	{ fill: 'ice', shape: 1, dark: false },
	{ fill: 'hot', shape: 2, dark: false },
	{ fill: 'paper', shape: 0, dark: false },
	{ fill: 'volt', shape: 1, dark: true },
	{ fill: 'ice', shape: 2, dark: true },
	{ fill: 'hot', shape: 0, dark: true },
	{ fill: 'paper', shape: 1, dark: true },
	{ fill: 'moss', shape: 2, dark: true },
];

export const SIGN_WIDTH = 11;
export const SIGN_HEIGHT = 13;

/** The names of the floors, bottom to top. */
export const FLOOR_NAMES = [ 'Lobby', 'Office', 'Cafe', 'Gym', 'Library', 'Salon', 'Ballroom', 'Greenhouse', 'Observatory' ];

/** Small marks drawn over a figure or a sign. '#' is the mark's color, 'k' its ink edge. */
export const MARKS = {
	// A star: rides alone, tips a fortune.
	star: [ '...k...', '..k#k..', 'kkk#kkk', 'k#####k', '.k###k.', 'k##k##k', 'kkk.kkk' ],
	// A heart: a full tip.
	heart: [ '.kk.kk.', 'k##k##k', 'k#####k', '.k###k.', '..k#k..', '...k...' ],
	// Asleep on her feet: plenty of patience left.
	zzz: [ '###....', '..#....', '.#..##.', '###..#.', '....##.' ],
	// A giggle: the kid has pressed every button.
	giggle: [ '#.#.#', '.....', '#...#', '.###.' ],
	// A coin.
	coin: [ '.kkk.', 'k###k', 'k#p#k', 'k###k', '.kkk.' ],
};
