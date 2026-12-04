/**
 * Sprites, as rows of characters. Ships face right; flip() turns them.
 *
 * The three ships are told apart by silhouette, so they read in sepia and
 * in the dark: a trawler is short with one sail and a cabin, a schooner
 * is tall with two sails, a steamer is long and low with a funnel. Each has exactly
 * one "v": the running light that still shows when nothing else does.
 *
 * k ink, p paper, m mist, z haze, d dusk, h hot, H hot shade, i ice,
 * I ice shade, u ultra, U ultra shade, v volt, V volt shade, e ember,
 * E ember shade.
 */

export const SHIPS = {
	fishing: [
		'......v......',
		'......k......',
		'.....kpk.....',
		'....kppk.....',
		'...kpppk.kkk.',
		'..kppppk.kmk.',
		'..kkkkkk.kmk.',
		'kkkkkkkkkkkkk',
		'kHhhhhhhhhhHk',
		'.kHhhhhhhhHk.',
		'..kkkkkkkkk..',
	],
	schooner: [
		'.....v.....k.....',
		'.....k....kpk....',
		'....kpk...kpk....',
		'....kpk..kppk....',
		'...kppk..kpppk...',
		'...kppk.kppppk...',
		'..kpppk.kppppk...',
		'..kpppk.kpppppk..',
		'.kppppk.kpppppk..',
		'.kkkkkk.kkkkkkk.k',
		'kkkkkkkkkkkkkkkkk',
		'kHhhhhhhhhhhhhhHk',
		'.kHhhhhhhhhhhhHk.',
		'..kHHHHHHHHHHHk..',
		'...kkkkkkkkkkk...',
	],
	steamer: [
		'.........kkkk........',
		'.........kppk........',
		'.........khhk........',
		'....v....khhk........',
		'....k....khhk........',
		'...kkkkkkkhhkkkkkkk..',
		'...kpmpmpkhhkpmpmpk..',
		'kkkkkkkkkkkkkkkkkkkkk',
		'kUuuuuuuuuuuuuuuuuuUk',
		'.kUuuuuuuuuuuuuuuuUk.',
		'..kUUUUUUUUUUUUUUUk..',
		'...kkkkkkkkkkkkkkk...',
	],
};

/** A ship gone down: the stern in the air, and one ember. */
export const WRECK = [
	'......k..',
	'.....kHk.',
	'....kHhk.',
	'.k.kHhk..',
	'kek.khk..',
	'.k.kkk.k.',
	'..k...kzk',
	'.......k.',
];

/**
 * The danger mark. A shape, not a color: it reads in sepia, and its light
 * edge gives it an outline on dark water.
 */
export const MARK = [
	'.ppppp.',
	'ppkkkpp',
	'pkkekkp',
	'pkkekkp',
	'pkkekkp',
	'pkkkkkp',
	'pkkekkp',
	'ppkkkpp',
	'.ppppp.',
];

/** A tick, for a ship made safe. */
export const TICK = [
	'.....kk',
	'....kvk',
	'kk.kvvk',
	'kvkvvk.',
	'kvvvk..',
	'.kvk...',
	'..k....',
];

/** The lighthouse, lamp room at the top. Stands on the quay. */
export const TOWER = [
	'.....kkk.....',
	'....kdddk....',
	'...kkkkkkk...',
	'...kvvvvvk...',
	'...kvvpvvk...',
	'..kkkkkkkkk..',
	'...kpppmk....',
	'...kpppmk....',
	'...khhhHk....',
	'...khhhHk....',
	'...kpppmk....',
	'...kpppmmk...',
	'...kpppmmk...',
	'...khhhhHk...',
	'...khhhhHk...',
	'...kppppmk...',
	'..kpppppmmk..',
	'..kpppppmmk..',
	'..khhhhhhHk..',
	'..khhhhhhHk..',
	'..kpppkppmk..',
	'..kpppkppmk..',
	'.kkkkkkkkkkk.',
	'kzzzzzzzzzzzk',
	'kzdzzzdzzdzzk',
];
// Rows from the top of the sprite to the middle of the lamp.
export const LAMP_ROW = 4;

/** Mirrors a sprite, for a ship heading left. */
export const flip = ( rows ) => rows.map( ( row ) => row.split( '' ).reverse().join( '' ) );

export const SHIPS_LEFT = Object.fromEntries( Object.entries( SHIPS ).map( ( [ kind, rows ] ) => [ kind, flip( rows ) ] ) );

/** Colors for a ship in the light. */
export const litLegend = ( p ) => ( {
	k: p.ink, p: p.paper, m: p.mist, z: p.haze, d: p.dusk,
	h: p.hot, H: p.hotDeep, i: p.ice, I: p.iceDeep, u: p.ultra, U: p.ultraDeep,
	v: p.volt, V: p.voltDeep, e: p.ember, E: p.emberDeep,
} );

/** The same ship in the dark: a dim shape and its running light. */
export const darkLegend = ( p ) => ( {
	k: p.ink, p: p.dusk, m: p.dusk, z: p.dusk, d: p.dusk,
	h: p.dusk, H: p.night, i: p.dusk, I: p.dusk, u: p.dusk, U: p.night,
	v: p.volt, V: p.voltDeep, e: p.ember, E: p.emberDeep,
} );
