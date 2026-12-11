/**
 * Dungeon minute: the cast and the dungeon, drawn by hand as rows of
 * letters, every one 16 by 16. Each letter is a role of the palette, never
 * a colour, so both looks draw the same art.
 *
 *   k ink     p paper   s mist    z haze    d dusk    n night   o void
 *   h hot     H hot-deep          v volt    V volt-deep
 *   i ice     I ice-deep          e ember   E ember-deep
 *   m moss    M moss-deep         u ultra   U ultra-deep
 *
 * The hero is hot, what can be picked up is ice or volt (the key and the
 * gold, the brightest things in either look), and what bites is ember: but each is told from the others by its shape first.
 */

/** @return {Object<string,string>} Letter to colour, for sprite(). */
export function legend( palette ) {
	return {
		k: palette.ink, p: palette.paper, s: palette.mist, z: palette.haze, d: palette.dusk, n: palette.night, o: palette.void,
		h: palette.hot, H: palette.hotDeep, v: palette.volt, V: palette.voltDeep,
		i: palette.ice, I: palette.iceDeep, e: palette.ember, E: palette.emberDeep,
		m: palette.moss, M: palette.mossDeep, u: palette.ultra, U: palette.ultraDeep,
	};
}

/**
 * A second frame for something that breathes: everything above a row
 * sinks by one pixel, and the row just above it is given up.
 */
function breathe( rows, foot ) {
	return [ '................', ...rows.slice( 0, foot - 1 ), ...rows.slice( foot ) ];
}

const SCOUT = [
	'................',
	'.....kkkkkk.....',
	'....khhhhhhk....',
	'...khhhhhhhhk...',
	'...khHppppHhk...',
	'...khpkppkphk...',
	'...khppppppHk...',
	'....kppppppk....',
	'...kkhhhhhhkk...',
	'..khhhhvvhhhhk..',
	'..khkhhhhhhkhk..',
	'..kpkhhHHhhkpk..',
	'...kkHHHHHHkk...',
	'....khhkkhhk....',
	'....kHHkkHHk....',
	'....kkk..kkk....',
];
// The thief: the same hood, pulled low, with a mask across the eyes.
const THIEF = [
	...SCOUT.slice( 0, 4 ),
	'...khhhhhhhhk...',
	'...kkkkkkkkkk...',
	'...khpkppkphk...',
	'....kppppppk....',
	'...kkhhhhhhkk...',
	'..khhhhiihhhhk..',
	...SCOUT.slice( 10 ),
];
// The knight: a helmet with a slit to see through and a plume on top.
const KNIGHT = [
	'......khhk......',
	'.....kkhhkk.....',
	'....kppppppk....',
	'...kppppppppk...',
	'...kpsssssspk...',
	'...kpkkppkkpk...',
	'...kpsspssspk...',
	'....kssppssk....',
	'...kkhhhhhhkk...',
	'..kshhhvvhhhsk..',
	'..kskhhhhhhksk..',
	'..kpkhhHHhhkpk..',
	...SCOUT.slice( 12 ),
];
export const HERO_ART = Object.fromEntries( [ [ 'scout', SCOUT ], [ 'thief', THIEF ], [ 'knight', KNIGHT ] ].map( ( [ name, rows ] ) => [ name, [ rows, breathe( rows, 13 ) ] ] ) );

// The sword in the hero's hand, once one has been found: drawn over the hero's right side.
export const HELD_SWORD = [
	'................',
	'................',
	'................',
	'.............kk.',
	'............kpik',
	'............kpik',
	'............kpik',
	'............kpik',
	'............kpik',
	'...........kkpkk',
	'...........kvvvk',
	'............kVk.',
	'............kkk.',
	'................',
	'................',
	'................',
];

// A slime that will act this turn: up on its toes, eyes wide.
const SLIME_UP = [
	'................',
	'................',
	'................',
	'................',
	'.....kkkkkk.....',
	'....keeeeeek....',
	'...kepeeeeeek...',
	'..keeeeeeeeeek..',
	'..kepkeeeepkek..',
	'..kekkeeeekkek..',
	'..keeeeeeeeeek..',
	'..keeekkkkeeek..',
	'..kEeeeeeeeeEk..',
	'..kEEeeeeeeEEk..',
	'...kkkkkkkkkk...',
	'................',
];
// A slime that rests this turn: flat, eyes shut.
const SLIME_DOWN = [
	'................',
	'................',
	'................',
	'................',
	'................',
	'................',
	'................',
	'................',
	'....kkkkkkkk....',
	'..kkeeeeeeeekk..',
	'.kepeeeeeeeeeek.',
	'.kekkkeeeekkkek.',
	'.keeeeeeeeeeeek.',
	'.kEEeeeeeeeeEEk.',
	'..kkkkkkkkkkkk..',
	'................',
];

const BAT_UP = [
	'................',
	'................',
	'................',
	'.kk..........kk.',
	'kEEk..k..k..kEEk',
	'kEEEkkekkekkEEEk',
	'kEEEEkeeeekEEEEk',
	'.kEEEkpekpekEEk.',
	'..kEEkeeeekEEk..',
	'...kkkeppekkk...',
	'.....kkeekk.....',
	'.......kk.......',
	'................',
	'................',
	'................',
	'................',
];
const BAT_DOWN = [
	'................',
	'................',
	'................',
	'................',
	'......k..k......',
	'.....kekkek.....',
	'..kkkkeeeekkkk..',
	'.kEEEkpekpekEEEk',
	'kEEEEkeeeekEEEEk',
	'kEEEkkeppekkEEEk',
	'kEEk..kkkk..kEEk',
	'.kk..........kk.',
	'................',
	'................',
	'................',
	'................',
];

const SKELETON = [
	'................',
	'.....kkkkkk.....',
	'....kppppppk....',
	'...kppppppppk...',
	'...kpekppkepk...',
	'...kpkkppkkpk...',
	'...kpppkkpppk...',
	'....kpkpkpkk....',
	'...kkkkppkkkk...',
	'..kpkppppppkpk..',
	'..kpkkpkkpkkpk..',
	'..kekppppppkek..',
	'...kkkpkkpkkk...',
	'....kpk..kpk....',
	'....kpk..kpk....',
	'....kkk..kkk....',
];

const GHOST = [
	'................',
	'.....kkkkkk.....',
	'....kppppppk....',
	'...kppppppppk...',
	'..kppppppppppk..',
	'..kppekppkeppk..',
	'..kppkkppkkppk..',
	'..kppppppppppk..',
	'..kpppkeekpppk..',
	'..kppppkkppppk..',
	'..kppppppppppk..',
	'..kpsppspppspk..',
	'..kpkspkspkspk..',
	'..kk.kk.kk.kkk..',
	'................',
	'................',
];

// A chest, and the mimic that looks like one: the mimic has teeth along its seam, and it breathes.
export const CHEST = [
	'................',
	'................',
	'................',
	'..kkkkkkkkkkkk..',
	'.kvvvvvvvvvvvvk.',
	'.kvVVVVVVVVVVvk.',
	'.kvVVVVVVVVVVvk.',
	'.kkkkkkvvkkkkkk.',
	'.kVVVVkvvkVVVVk.',
	'.kVVVVVkkVVVVVk.',
	'.kVVVVVVVVVVVVk.',
	'.kVVVVVVVVVVVVk.',
	'.kkkkkkkkkkkkkk.',
	'................',
	'................',
	'................',
];
const MIMIC_ASLEEP = [
	...CHEST.slice( 0, 7 ),
	'.kpkpkkvvkkpkpk.',
	...CHEST.slice( 8 ),
];
const MIMIC_AWAKE = [
	'................',
	'................',
	'..kkkkkkkkkkkk..',
	'.kvvvvvvvvvvvvk.',
	'.kvpkVVVVVVpkvk.',
	'.kvkkVVVVVVkkvk.',
	'.kkpkpkpkpkpkkk.',
	'.keeeeeeeeeeeek.',
	'.keeeeEEEEeeeek.',
	'.kkpkpkpkpkpkkk.',
	'.kVVVVVVVVVVVVk.',
	'.kVVVVVVVVVVVVk.',
	'.kkkkkkkkkkkkkk.',
	'..kEk......kEk..',
	'..kkk......kkk..',
	'................',
];

// The keeper: horns, a lot of teeth, and the key on its belt.
const KEEPER_UP = [
	'..kk........kk..',
	'.kpek.kkkk.kepk.',
	'.keekkeeeekkeek.',
	'..kkeeeeeeeekk..',
	'..keeeeeeeeeek..',
	'.keepkeeeekpeek.',
	'.keekkeeeekkeek.',
	'.keeeeeeeeeeeek.',
	'.keekpkpkpkpeek.',
	'.keeekkkkkkeeek.',
	'kkeeeeeeeeeeeekk',
	'kEkeeeevveeeekEk',
	'kEkEEEEvvEEEEkEk',
	'.kkEEEkkkkEEEkk.',
	'..kEEk....kEEk..',
	'..kkkk....kkkk..',
];
const KEEPER_DOWN = [
	'................',
	'..kk........kk..',
	'.kpek.kkkk.kepk.',
	'.keekkeeeekkeek.',
	'..kkeeeeeeeekk..',
	'.keeeeeeeeeeeek.',
	'.kekkkeeeekkkek.',
	'.keeeeeeeeeeeek.',
	'.keeekkkkkkeeek.',
	'.keeeeeeeeeeeek.',
	'kkeeeeeeeeeeeekk',
	'kEkeeeevveeeekEk',
	'kEkEEEEvvEEEEkEk',
	'.kkEEEkkkkEEEkk.',
	'..kEEk....kEEk..',
	'..kkkk....kkkk..',
];

// Every monster's frames, made once: what it looks like about to act, and at rest.
const FRAMES = {
	slimeUp: [ SLIME_UP, breathe( SLIME_UP, 13 ) ],
	slimeDown: [ SLIME_DOWN, SLIME_DOWN ],
	bat: [ BAT_UP, BAT_DOWN ],
	skeleton: [ SKELETON, breathe( SKELETON, 13 ) ],
	ghost: [ GHOST, breathe( GHOST, 14 ) ],
	mimicAwake: [ MIMIC_AWAKE, breathe( MIMIC_AWAKE, 13 ) ],
	// Asleep it breathes once in four beats: the only way, with its teeth, to tell it from a chest.
	mimicAsleep: [ MIMIC_ASLEEP, MIMIC_ASLEEP, MIMIC_ASLEEP, breathe( MIMIC_ASLEEP, 12 ) ],
	keeperUp: [ KEEPER_UP, breathe( KEEPER_UP, 14 ) ],
	keeperDown: [ KEEPER_DOWN, KEEPER_DOWN ],
};

/**
 * A monster's frames, by its kind and what it is about to do.
 *
 * @param {Object} monster As the rules keep it.
 * @return {string[][]} Its frames: always the same ones, so they can be painted once.
 */
export function monsterArt( monster ) {
	switch ( monster.kind ) {
		case 'slime':
			return monster.ready ? FRAMES.slimeUp : FRAMES.slimeDown;
		case 'bat':
			return FRAMES.bat;
		case 'skeleton':
			return FRAMES.skeleton;
		case 'ghost':
			return FRAMES.ghost;
		case 'mimic':
			return monster.awake ? FRAMES.mimicAwake : FRAMES.mimicAsleep;
		default:
			return monster.ready ? FRAMES.keeperUp : FRAMES.keeperDown;
	}
}

export const CRATE = [
	'................',
	'.kkkkkkkkkkkkkk.',
	'.kzzzzzzzzzzzzk.',
	'.kzddddddddddzk.',
	'.kzdzddddddzdzk.',
	'.kzddzddddzddzk.',
	'.kzdddzddzdddzk.',
	'.kzddddzzddddzk.',
	'.kzddddzzddddzk.',
	'.kzdddzddzdddzk.',
	'.kzddzddddzddzk.',
	'.kzdzddddddzdzk.',
	'.kzddddddddddzk.',
	'.kzzzzzzzzzzzzk.',
	'.kkkkkkkkkkkkkk.',
	'................',
];

export const ITEM_ART = {
	gold: [
		'................',
		'................',
		'................',
		'................',
		'.....kkkkkk.....',
		'....kvvvvvvk....',
		'...kvpvvvvVvk...',
		'...kvvvVVvvVk...',
		'...kvvVvvvvVk...',
		'...kvvVvvvvVk...',
		'...kvvvVVvvVk...',
		'...kvvvvvvVVk...',
		'....kVVVVVVk....',
		'.....kkkkkk.....',
		'................',
		'................',
	],
	heart: [
		'................',
		'................',
		'................',
		'...kkk....kkk...',
		'..keeek..keeek..',
		'.kepeeekkeeeeek.',
		'.kepeeeeeeeeeEk.',
		'.keeeeeeeeeeeEk.',
		'..keeeeeeeeeEk..',
		'...keeeeeeeEk...',
		'....keeeeeEk....',
		'.....keeeEk.....',
		'......keEk......',
		'.......kk.......',
		'................',
		'................',
	],
	hourglass: [
		'................',
		'................',
		'...kkkkkkkkkk...',
		'...kiiiiiiiik...',
		'....kpppppsk....',
		'....kpvvvvsk....',
		'.....kpvvsk.....',
		'......kpvk......',
		'......kpvk......',
		'.....kppvsk.....',
		'....kppvvpsk....',
		'....kpvvvvsk....',
		'...kiiiiiiiik...',
		'...kkkkkkkkkk...',
		'................',
		'................',
	],
	sword: [
		'................',
		'............kk..',
		'...........kppk.',
		'..........kppik.',
		'.........kppik..',
		'........kppik...',
		'.......kppik....',
		'..kk..kppik.....',
		'..kvkkppik......',
		'...kvvpik.......',
		'...kkvvk........',
		'..kVkkvvk.......',
		'.kVk..kvk.......',
		'.kkk...kk.......',
		'................',
		'................',
	],
	bomb: [
		'................',
		'..........kk....',
		'.........kvek...',
		'........kkkk....',
		'.......kpk......',
		'.....kkkskk.....',
		'....kiiiiiik....',
		'...kipiiiiiIk...',
		'...kipiiiiIIk...',
		'...kiiiiiiIIk...',
		'...kiiiiiIIIk...',
		'...kiiIIIIIIk...',
		'....kIIIIIIk....',
		'.....kkkkkk.....',
		'................',
		'................',
	],
	scroll: [
		'................',
		'................',
		'................',
		'..kkkkkkkkkkkk..',
		'.kpppppppppppsk.',
		'.kskkkkkkkkkksk.',
		'..kppppppppppk..',
		'..kpiippiipppk..',
		'..kppppppppppk..',
		'..kpiipiiipppk..',
		'..kppppppppppk..',
		'.kskkkkkkkkkksk.',
		'.kpppppppppppsk.',
		'..kkkkkkkkkkkk..',
		'................',
		'................',
	],
	potion: [
		'................',
		'................',
		'.....kkkkkk.....',
		'.....kssssk.....',
		'......kppk......',
		'......kppk......',
		'.....kppppk.....',
		'....kpeeeepk....',
		'...kpeeeeeepk...',
		'...kpepeeeepk...',
		'...kpeeeeeepk...',
		'...kpeeeeeEpk...',
		'....kpeeEEpk....',
		'.....kkkkkk.....',
		'................',
		'................',
	],
	key: [
		'................',
		'................',
		'................',
		'....kkkk........',
		'...kvvvvk.......',
		'..kvpkkvVk......',
		'..kvk..kVk......',
		'..kvvkkvVkkkkkk.',
		'...kvvvvvvvvvVk.',
		'....kkkkkvkkVkk.',
		'........kvk.kVk.',
		'........kkk.kkk.',
		'................',
		'................',
		'................',
		'................',
	],
};

// The key that is not held yet, for the foot of the screen: only its outline.
export const KEY_HOLLOW = ITEM_ART.key.map( ( row ) => row.replace( /[vVp]/g, 'd' ).replace( /k/g, 'z' ) );
// The thief's skeleton key: the same key, in bone.
export const KEY_BONE = ITEM_ART.key.map( ( row ) => row.replace( /v/g, 'p' ).replace( /V/g, 's' ) );

// What the floor is made of. The plain floor and the walls are drawn in code; these go on top.
export const TILE_ART = {
	// Spikes that are up: three rows of points with ember at the root.
	spikesUp: [
		'................',
		'...p....p....p..',
		'..kpk..kpk..kpk.',
		'..kek..kek..kek.',
		'..kkk..kkk..kkk.',
		'................',
		'.....p....p.....',
		'....kpk..kpk....',
		'....kek..kek....',
		'....kkk..kkk....',
		'................',
		'...p....p....p..',
		'..kpk..kpk..kpk.',
		'..kek..kek..kek.',
		'..kkk..kkk..kkk.',
		'................',
	],
	// And down: the holes they come out of, each rimmed in haze with the tip of its spike showing, so that
	// a floor of them is seen for what it is.
	spikesDown: [
		'................',
		'................',
		'................',
		'..zzz..zzz..zzz.',
		'.zkskzzkskzzkskz',
		'..zzz..zzz..zzz.',
		'................',
		'................',
		'....zzz..zzz....',
		'...zkskzzkskz...',
		'....zzz..zzz....',
		'................',
		'................',
		'..zzz..zzz..zzz.',
		'.zkskzzkskzzkskz',
		'..zzz..zzz..zzz.',
	],
	// Floor that will not bear a second crossing: cracked right through, each crack with a pale edge.
	crumble: [
		'................',
		'......k.........',
		'.....kz.....k...',
		'....kzz....kz...',
		'...kz.kk..kz....',
		'..kz....kkz.....',
		'.kz......kz.....',
		'..k.....kz.kk...',
		'.......kz....k..',
		'...kk.kz......k.',
		'..k..kz.........',
		'.....kz....kk...',
		'....kz.kk.k.....',
		'...kz....k......',
		'...k............',
		'................',
	],
	// Where it has fallen in.
	pit: [
		'oooooooooooooooo',
		'ooddkkkkkkkkddoo',
		'odkkkkkkkkkkkkdo',
		'odkkkkkkkkkkkkdo',
		'okkkkkkkkkkkkkko',
		'okkkkkkkkkkkkkko',
		'okkkkkkkkkkkkkko',
		'okkkkkkkkkkkkkko',
		'okkkkkkkkkkkkkko',
		'okkkkkkkkkkkkkko',
		'okkkkkkkkkkkkkko',
		'okkkkkkkkkkkkkko',
		'odkkkkkkkkkkkkdo',
		'odkkkkkkkkkkkkdo',
		'ooddkkkkkkkkddoo',
		'oooooooooooooooo',
	],
};

// The door in the wall: shut and barred, with a keyhole. With the key in hand its frame lights up.
export const DOOR = [
	'kkkkkkkkkkkkkkkk',
	'kzzzzzzzzzzzzzzk',
	'kzkkkkkkkkkkkkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkkkkkkkkkkkkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkVVVkvvkVVVkzk',
	'kzkVVVkvkkVVVkzk',
	'kzkVVVkvvkVVVkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkkkkkkkkkkkkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkVVVVkkVVVVkzk',
	'kkkkkkkkkkkkkkkk',
];
export const DOOR_LIT = DOOR.map( ( row ) => row.replace( /z/g, 'v' ).replace( /kvvk|kvkk/g, ( lock ) => lock.replace( /v/g, 'p' ) ).replace( /V/g, 'v' ) );

// A torch on the wall, its flame two ways.
export const TORCH = [
	[
		'................',
		'................',
		'.......v........',
		'......vvv.......',
		'......vpv.......',
		'.....vvpvv......',
		'.....evpve......',
		'.....eevee......',
		'......eee.......',
		'.....kkkkk......',
		'......kzk.......',
		'......kzk.......',
		'......kzk.......',
		'.......k........',
		'................',
		'................',
	],
	[
		'................',
		'................',
		'........v.......',
		'.......vv.......',
		'......vpvv......',
		'......vpvv......',
		'.....evpve......',
		'.....evvee......',
		'......eee.......',
		'.....kkkkk......',
		'......kzk.......',
		'......kzk.......',
		'......kzk.......',
		'.......k........',
		'................',
		'................',
	],
];

// Every sheet of art here, for the check that each is 16 by 16 and uses only letters the legend knows.
export const ALL_ART = {
	...Object.fromEntries( Object.entries( HERO_ART ).flatMap( ( [ name, frames ] ) => frames.map( ( rows, index ) => [ `${ name }${ index }`, rows ] ) ) ),
	HELD_SWORD, SLIME_UP, SLIME_DOWN, BAT_UP, BAT_DOWN, SKELETON, GHOST, CHEST, MIMIC_ASLEEP, MIMIC_AWAKE, KEEPER_UP, KEEPER_DOWN, CRATE, KEY_HOLLOW, KEY_BONE, DOOR, DOOR_LIT,
	torch0: TORCH[ 0 ], torch1: TORCH[ 1 ],
	...ITEM_ART,
	...TILE_ART,
};
