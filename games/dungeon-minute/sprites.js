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

// A chest, and the mimic that looks like one.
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
// Asleep: the latch is a tongue, in ember like everything that bites, there are teeth along the seam and two toes under it.
const MIMIC_ASLEEP = [
	'................',
	'................',
	'................',
	'..kkkkkkkkkkkk..',
	'.kvvvvvvvvvvvvk.',
	'.kvVVVVVVVVVVvk.',
	'.kvVVVVVVVVVVvk.',
	'.kpkpkkeekkpkpk.',
	'.kVVVVkeekVVVVk.',
	'.kVVVVVkkVVVVVk.',
	'.kVVVVVVVVVVVVk.',
	'.kVVVVVVVVVVVVk.',
	'.kkkkkkkkkkkkkk.',
	'...kk......kk...',
	'................',
	'................',
];
// Its breath, one beat in four: the lid lifts a pixel and the mouth shows.
const MIMIC_BREATH = [
	'................',
	'................',
	'..kkkkkkkkkkkk..',
	'.kvvvvvvvvvvvvk.',
	'.kvVVVVVVVVVVvk.',
	'.kvVVVVVVVVVVvk.',
	'.kpkpkkeekkpkpk.',
	'.kEEEEEeeEEEEEk.',
	'.kkpkpkeekpkpkk.',
	'.kVVVVVkkVVVVVk.',
	'.kVVVVVVVVVVVVk.',
	'.kVVVVVVVVVVVVk.',
	'.kkkkkkkkkkkkkk.',
	'...kk......kk...',
	'................',
	'................',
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
	mimicAsleep: [ MIMIC_ASLEEP, MIMIC_ASLEEP, MIMIC_ASLEEP, MIMIC_BREATH ],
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
	// A wide ring and a shaft two pixels thick: the biggest gold thing on the floor.
	key: [
		'................',
		'................',
		'................',
		'...kkkkk........',
		'..kvvvvvk.......',
		'.kvpkkkvvk......',
		'.kvk...kvkkkkkk.',
		'.kvk...kvvvvvvvk',
		'.kvvkkkvvVVVVVVk',
		'..kvvvvvVkkVkVk.',
		'...kVVVVk.kVkVk.',
		'....kkkk..kkkkk.',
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
	// Spikes that are up: four big ones, paper lit from the left, mist in shade, ember at the root.
	spikesUp: [
		'................',
		'....p.......p...',
		'...kpk.....kpk..',
		'...kpsk....kpsk.',
		'..kppsk...kppsk.',
		'..kpssk...kpssk.',
		'..keeek...keeek.',
		'...kkk.....kkk..',
		'....p.......p...',
		'...kpk.....kpk..',
		'...kpsk....kpsk.',
		'..kppsk...kppsk.',
		'..kpssk...kpssk.',
		'..keeek...keeek.',
		'...kkk.....kkk..',
		'................',
	],
	// And down: four sockets with a lit lip, in the same places, so the trap is still seen.
	spikesDown: [
		'................',
		'................',
		'................',
		'................',
		'...kkk.....kkk..',
		'..kkkkk...kkkkk.',
		'...zzz.....zzz..',
		'................',
		'................',
		'................',
		'................',
		'...kkk.....kkk..',
		'..kkkkk...kkkkk.',
		'...zzz.....zzz..',
		'................',
		'................',
	],
	// Floor that will not bear a second crossing: cracks, each with a lit lip. It is drawn over a tile of rubble, paler than the floor.
	crumble: [
		'................',
		'.......k........',
		'......kz........',
		'.....kk......k..',
		'....kz......kz..',
		'..kkk.kk...kk...',
		'.kz.....kkkz....',
		'........kz.k....',
		'.......kk...kk..',
		'...k..kz......k.',
		'..kzkkk.........',
		'.kk...kz........',
		'.......kk..kk...',
		'........kzkz....',
		'.........k......',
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

// The door in the wall: an arch, so that its outline is not a wall tile's, shut and barred, with a keyhole. With
// the key in hand its frame lights up.
export const DOOR = [
	'................',
	'....kkkkkkkk....',
	'..kkzzzzzzzzkk..',
	'.kzzkkkkkkkkzzk.',
	'.kzkVVVkkVVVkzk.',
	'kzkVVVVkkVVVVkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkkkkkkkkkkkkzk',
	'kzkVVVkvvkVVVkzk',
	'kzkVVVkvkkVVVkzk',
	'kzkVVVkvvkVVVkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkkkkkkkkkkkkzk',
	'kzkVVVVkkVVVVkzk',
	'kzkVVVVkkVVVVkzk',
	'kkkkkkkkkkkkkkkk',
];
export const DOOR_LIT = DOOR.map( ( row ) => row.replace( /(?<=V)k(vvk|vkk)(?=V)/, ( lock ) => lock.replace( /v/g, 'p' ) ).replace( /z/g, 'v' ).replace( /V/g, 'v' ) );
// Open, for the moment the hero goes through: the dark, and the stairs going down into it.
export const DOOR_OPEN = [
	'................',
	'....kkkkkkkk....',
	'..kkvvvvvvvvkk..',
	'.kvvkkkkkkkkvvk.',
	'.kvkkkkkkkkkkvk.',
	'kvkkkkkkkkkkkkvk',
	'kvkkkkkkkkkkkkvk',
	'kvkkkkkkkkkkkkvk',
	'kvkkkkzzzzkkkkvk',
	'kvkkkkddddkkkkvk',
	'kvkkkzzzzzzkkkvk',
	'kvkkkddddddkkkvk',
	'kvkkzzzzzzzzkkvk',
	'kvkkddddddddkkvk',
	'kvkzzzzzzzzzzkvk',
	'kkkkkkkkkkkkkkkk',
];

// A glint over the key, two ways, drawn at the key's own place. No outline: it is light.
export const KEY_GLINT = [
	[
		'................',
		'................',
		'...........p....',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
	],
	[
		'................',
		'...........p....',
		'..........ppp...',
		'...........p....',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
		'................',
	],
];

// Dust where something fell: three frames, no outline.
export const PUFF = [
	[
		'................',
		'................',
		'................',
		'................',
		'.....pppp.......',
		'....pppppp.ss...',
		'...pppppppppss..',
		'...ppppppppps...',
		'..sppppppppps...',
		'..sspppppppss...',
		'...ssspppsss....',
		'.....ss.ss......',
		'................',
		'................',
		'................',
		'................',
	],
	[
		'................',
		'................',
		'....pp....ss....',
		'...pppp..ssss...',
		'...ppp....sss...',
		'..pp........ss..',
		'..p..........s..',
		'................',
		'..s..........s..',
		'..ss........ss..',
		'...sss....sss...',
		'....ss....ss....',
		'................',
		'................',
		'................',
		'................',
	],
	[
		'................',
		'...s........s...',
		'..ss.........s..',
		'................',
		'................',
		'.s............s.',
		'................',
		'................',
		'................',
		'.s............s.',
		'................',
		'..s..........ss.',
		'...s........s...',
		'................',
		'................',
		'................',
	],
];

// Where a blow lands: a four pointed star, centred on the edge between the two tiles.
export const HIT = [
	'................',
	'................',
	'................',
	'.......p........',
	'.......p........',
	'......ppp.......',
	'.....ppppp......',
	'...ppppppppp....',
	'.....ppppp......',
	'......ppp.......',
	'.......p........',
	'.......p........',
	'................',
	'................',
	'................',
	'................',
];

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
	HELD_SWORD, SLIME_UP, SLIME_DOWN, BAT_UP, BAT_DOWN, SKELETON, GHOST, CHEST, MIMIC_ASLEEP, MIMIC_BREATH, MIMIC_AWAKE, KEEPER_UP, KEEPER_DOWN, CRATE, KEY_HOLLOW, KEY_BONE, DOOR, DOOR_LIT, DOOR_OPEN, HIT,
	glint0: KEY_GLINT[ 0 ], glint1: KEY_GLINT[ 1 ], puff0: PUFF[ 0 ], puff1: PUFF[ 1 ], puff2: PUFF[ 2 ],
	torch0: TORCH[ 0 ], torch1: TORCH[ 1 ],
	...ITEM_ART,
	...TILE_ART,
};
