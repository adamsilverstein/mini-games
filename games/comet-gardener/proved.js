/**
 * Written by tools/find-levels.mjs and tools/shape-levels.mjs: do not edit by hand.
 *
 * GARDENS holds the number each level grows from; a 0 is a level made by
 * hand. SHAPED holds the levels no number grows: each was grown from the
 * number beside it (grownFrom) and then had its bodies moved, a few pixels
 * at a time, until it passed every test the grown ones pass. STRANDS holds,
 * by level, its alleys: the places with no slack to finish it from by steady
 * shots, each as solver.js placeKey() makes it from the bodies in bloom, the
 * rock stood on and where the moonlets are. The game marks a throw that
 * would land the gardener in one, and says so when the gardener stands in
 * one. LOST holds those of them that no shot at all leads on from.
 * check-levels.mjs works the alleys out again and fails if they differ.
 */

export const GARDENS = [
	[ 0, 0, 0, 0, 6727, 0, 0, 0 ],
	[ 7680, 16066, 8996, 13777, 10284, 13819, 11313, 13567 ],
	[ 14030, 21408, 20820, 0, 18265, 0, 18377, 18986 ],
	[ 0, 0, 0, 0, 0, 32441, 0, 0 ],
];

export const SHAPED = {
	'1-6': {
		bodies: [
			{ kind: 'rock', x: 115, y: 99, r: 11 },
			{ kind: 'rock', x: 29, y: 34, r: 7 },
			{ kind: 'rock', x: 22, y: 107, r: 10 },
			{ kind: 'rock', x: 46, y: 174, r: 7 },
			{ kind: 'puff', x: 47, y: 74, r: 13 },
			{ kind: 'rock', r: 5, orbit: { parent: 0, radius: 46, start: 310, dir: 1 } },
		],
		home: 3,
		spares: 3,
		preview: 1.1,
		grownFrom: 97317,
	},
	'1-7': {
		bodies: [
			{ kind: 'rock', x: 99, y: 86, r: 7 },
			{ kind: 'rock', x: 110, y: 135, r: 7 },
			{ kind: 'rock', x: 157, y: 242, r: 11 },
			{ kind: 'rock', x: 23, y: 208, r: 11 },
			{ kind: 'rock', x: 38, y: 106, r: 10 },
			{ kind: 'ice', x: 101, y: 222, r: 9 },
			{ kind: 'puff', x: 23, y: 161, r: 10 },
		],
		home: 0,
		spares: 3,
		preview: 1,
		grownFrom: 96198,
	},
	'1-8': {
		bodies: [
			{ kind: 'rock', x: 25, y: 237, r: 9 },
			{ kind: 'rock', x: 75, y: 63, r: 11 },
			{ kind: 'rock', x: 111, y: 123, r: 10 },
			{ kind: 'rock', x: 143, y: 83, r: 7 },
			{ kind: 'rock', x: 121, y: 193, r: 10 },
			{ kind: 'ice', x: 24, y: 155, r: 12 },
			{ kind: 'puff', x: 59, y: 214, r: 16 },
			{ kind: 'pebble', x: 163, y: 179, r: 4 },
		],
		home: 3,
		spares: 3,
		preview: 1,
		grownFrom: 101127,
	},
	'3-4': {
		bodies: [
			{ kind: 'rock', x: 148, y: 38, r: 8 },
			{ kind: 'rock', x: 63, y: 234, r: 9 },
			{ kind: 'rock', x: 78, y: 85, r: 8 },
			{ kind: 'rock', x: 95, y: 160, r: 10 },
			{ kind: 'ice', x: 148, y: 126, r: 12 },
			{ kind: 'pebble', x: 123, y: 75, r: 4 },
		],
		home: 0,
		spares: 3,
		preview: 0.75,
		grownFrom: 96115,
	},
	'3-6': {
		bodies: [
			{ kind: 'rock', x: 30, y: 40, r: 7 },
			{ kind: 'rock', x: 51, y: 193, r: 9 },
			{ kind: 'rock', x: 97, y: 148, r: 8 },
			{ kind: 'rock', x: 145, y: 82, r: 10 },
			{ kind: 'rock', x: 151, y: 236, r: 8 },
			{ kind: 'rock', x: 26, y: 112, r: 8 },
			{ kind: 'puff', x: 53, y: 74, r: 16 },
			{ kind: 'puff', x: 57, y: 154, r: 11 },
			{ kind: 'pebble', x: 115, y: 116, r: 4 },
		],
		home: 0,
		spares: 2,
		preview: 0.7,
		grownFrom: 96309,
	},
	'4-1': {
		bodies: [
			{ kind: 'rock', x: 111, y: 141, r: 10 },
			{ kind: 'rock', x: 37, y: 43, r: 9 },
			{ kind: 'rock', x: 82, y: 239, r: 11 },
			{ kind: 'rock', x: 88, y: 81, r: 7 },
			{ kind: 'pebble', x: 108, y: 27, r: 4 },
			{ kind: 'rock', r: 5, orbit: { parent: 0, radius: 44, start: 193, dir: 1 } },
		],
		home: 1,
		spares: 3,
		preview: 0.6,
		grownFrom: 96056,
	},
	'4-2': {
		bodies: [
			{ kind: 'rock', x: 159, y: 38, r: 7 },
			{ kind: 'rock', x: 134, y: 245, r: 8 },
			{ kind: 'rock', x: 125, y: 111, r: 9 },
			{ kind: 'rock', x: 79, y: 50, r: 10 },
			{ kind: 'rock', x: 159, y: 180, r: 8 },
			{ kind: 'puff', x: 132, y: 72, r: 14 },
			{ kind: 'puff', x: 114, y: 35, r: 12 },
		],
		home: 3,
		spares: 3,
		preview: 0.6,
		grownFrom: 96057,
	},
	'4-3': {
		bodies: [
			{ kind: 'rock', x: 85, y: 221, r: 9 },
			{ kind: 'rock', x: 138, y: 139, r: 9 },
			{ kind: 'rock', x: 104, y: 45, r: 7 },
			{ kind: 'rock', x: 69, y: 147, r: 11 },
			{ kind: 'rock', x: 35, y: 220, r: 11 },
			{ kind: 'puff', x: 64, y: 66, r: 10 },
			{ kind: 'pebble', x: 99, y: 172, r: 4 },
		],
		home: 4,
		spares: 3,
		preview: 0.55,
		grownFrom: 96186,
	},
	'4-4': {
		bodies: [
			{ kind: 'rock', x: 48, y: 41, r: 9 },
			{ kind: 'rock', x: 26, y: 100, r: 11 },
			{ kind: 'rock', x: 77, y: 133, r: 10 },
			{ kind: 'rock', x: 108, y: 45, r: 11 },
			{ kind: 'rock', x: 56, y: 217, r: 10 },
			{ kind: 'puff', x: 69, y: 85, r: 15 },
			{ kind: 'puff', x: 82, y: 171, r: 12 },
		],
		home: 3,
		spares: 3,
		preview: 0.55,
		grownFrom: 96251,
	},
	'4-5': {
		bodies: [
			{ kind: 'rock', x: 114, y: 80, r: 12 },
			{ kind: 'rock', x: 74, y: 162, r: 9 },
			{ kind: 'rock', x: 51, y: 33, r: 8 },
			{ kind: 'rock', x: 39, y: 251, r: 7 },
			{ kind: 'puff', x: 31, y: 205, r: 11 },
			{ kind: 'puff', x: 123, y: 168, r: 13 },
			{ kind: 'rock', r: 5, orbit: { parent: 0, radius: 48, start: 320, dir: 1 } },
		],
		home: 3,
		spares: 2,
		preview: 0.5,
		grownFrom: 96284,
	},
	'4-7': {
		bodies: [
			{ kind: 'rock', x: 67, y: 115, r: 10 },
			{ kind: 'rock', x: 33, y: 41, r: 11 },
			{ kind: 'rock', x: 136, y: 160, r: 11 },
			{ kind: 'rock', x: 150, y: 108, r: 9 },
			{ kind: 'ice', x: 128, y: 61, r: 11 },
			{ kind: 'puff', x: 74, y: 38, r: 13 },
			{ kind: 'rock', r: 5, orbit: { parent: 0, radius: 44, start: 647, dir: -1 } },
		],
		home: 2,
		spares: 2,
		preview: 0.45,
		grownFrom: 96094,
	},
	'4-8': {
		bodies: [
			{ kind: 'rock', x: 74, y: 77, r: 10 },
			{ kind: 'rock', x: 26, y: 33, r: 9 },
			{ kind: 'rock', x: 69, y: 193, r: 9 },
			{ kind: 'rock', x: 152, y: 229, r: 8 },
			{ kind: 'ice', x: 28, y: 234, r: 12 },
			{ kind: 'puff', x: 103, y: 219, r: 12 },
			{ kind: 'rock', r: 5, orbit: { parent: 0, radius: 44, start: 106, dir: 1 } },
		],
		home: 3,
		spares: 2,
		preview: 0.45,
		grownFrom: 96159,
	},
};

export const STRANDS = {
	'2-1': [ 2944 ],
	'2-2': [ 3608, 3616, 3712, 3848 ],
	'2-3': [ 2432, 2440, 2960, 3480 ],
	'2-4': [ 3480 ],
	'2-5': [ 6784, 6785, 6786, 6787, 6788, 6789, 6816, 6817, 6818, 6819, 6820, 6821, 6824, 6825, 6826, 6827, 6828, 6829, 7048, 7049, 7050, 7051, 7052, 7053, 7832, 7833, 7834, 7835, 7836, 7837 ],
	'2-6': [ 3856, 3864, 3872, 3968, 7976 ],
	'2-7': [ 5504, 5505, 5506, 5507, 5508, 5509, 5528, 5529, 5530, 5531, 5532, 5533, 5544, 5545, 5546, 5547, 5548, 5549, 6032, 6033, 6034, 6035, 6036, 6037, 7584, 7585, 7586, 7587, 7588, 7589 ],
	'2-8': [ 2705, 3467, 3729, 3730, 3738, 3979, 3985, 19584, 19585, 19586, 19587, 19588, 19589, 19608, 19609, 19610, 19611, 19612, 19613, 19640, 19641, 19642, 19643, 19644, 19645, 19848, 19849, 19850, 19851, 19852, 19853, 20112, 20113, 20114, 20115, 20116, 20117 ],
	'3-1': [ 1933 ],
	'3-2': [ 3608, 3616, 3712, 3848 ],
	'3-3': [ 2432, 2440, 2960, 3480 ],
	'3-6': [ 1928, 1936, 1944, 4000, 6056, 6800, 6816, 6824, 7048, 7320, 7576, 7832 ],
	'3-7': [ 1936, 4000, 4001, 4002 ],
	'3-8': [ 3984, 3985, 11168, 11169, 11170, 11171, 11172, 11173 ],
	'4-2': [ 3600, 3616, 3712, 3848 ],
	'4-3': [ 3336, 3352, 3456, 3856 ],
	'4-4': [ 1800, 1808, 1920, 3872 ],
	'4-5': [ 1929 ],
	'4-6': [ 2832, 2848, 2944, 3864 ],
	'4-7': [ 2955, 3979, 11144, 11145, 11146, 11147, 11148, 11149 ],
	'4-8': [ 4002, 4003 ],
};

export const LOST = {

};
