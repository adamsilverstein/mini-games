/**
 * The cast, as small grids of letters. Shells are drawn by hand so that each
 * has its own outline; the crab is built from a few measurements so that it
 * can grow with its shell and bulge when the shell is too tight.
 *
 * Letters name a tone, not a color: render.js maps them to palette roles.
 *   a light, b deep, p highlight, k ink, e eye white.
 * The ink outline is added afterwards, round whatever was drawn.
 */

/*
 * The five shells, smallest first. They are told apart by outline alone:
 * a dome, a pointed cone, a pagoda of ledges, a ball of spikes, and a wide
 * conch with a spire, a crown and a flared lip.
 */
export const SHELLS = [
	null,
	[
		'...aaa...',
		'..apaaa..',
		'.apaabaa.',
		'.aaabbab.',
		'aaabaabbb',
		'aabbbbbbb',
		'.bbbbbbb.',
	],
	[
		'......a....',
		'.....apa...',
		'.....bbb...',
		'....aapab..',
		'....bbbbb..',
		'...aapaabb.',
		'...bbbbbbb.',
		'..aapaaaabb',
		'..aaaaaabbb',
		'...bbbbbbb.',
	],
	[
		'......aa.....',
		'.....apab....',
		'...aaaaaabb..',
		'...bbbbbbbb..',
		'....apaabb...',
		'.aaaaaaaaaabb',
		'.bbbbbbbbbbbb',
		'...apaaaabb..',
		'aaaaaaaaaaaab',
		'bbbbbbbbbbbbb',
		'..aaaaaabbb..',
	],
	[
		'.......a.......',
		'.a.....a.....a.',
		'..a...aaa...a..',
		'...aaaapaaaa...',
		'...aapaaaabb...',
		'aaaaapaaabbbaaa',
		'...aaaaaabbb...',
		'...aaaabbbbb...',
		'..a.bbbbbbb.b..',
		'.a....bbb....b.',
		'.......b.......',
	],
	[
		'......a..............',
		'.....apa.............',
		'.....aab......a......',
		'....aaaab..a..aa..a..',
		'....apaab..aa.aab.ab.',
		'...aaaaaabaaaaaaabbb.',
		'..aapaaaaaaaaaaabbbb.',
		'.aaaaaaaaabaaabbabbbp',
		'aapaaaaaabaaabbbbbppp',
		'aaaaaaaabaaabbbbbpppp',
		'.aaaaabbaaabbbbbppppp',
		'..aabbbbbbbbbbbpppp..',
		'....bbbbbbbbbb.......',
	],
];

/** How wide the crab's body is under each shell. */
export const BODY_WIDTH = [ 0, 9, 11, 13, 15, 17 ];

export const FLECK = [
	'...a...',
	'..apa..',
	'.appaa.',
	'aapaaab',
	'.aaaab.',
	'..aab..',
	'...b...',
];

export const SHRIMP = [
	[
		'..aaa.....',
		'.apaaa....',
		'aakaaaa..a',
		'.aaaabbaaa',
		'..bbbb.ba.',
		'..b.b.....',
	],
	[
		'..aaa.....',
		'.apaaa...a',
		'aakaaaa.aa',
		'.aaaabbab.',
		'..bbbb....',
		'...b.b....',
	],
];

/** The marker over a shell the crab can move into. */
export const CHEVRON = [
	'aaaaaaa',
	'.aaaaa.',
	'..aaa..',
	'...a...',
];

export const GULL = [
	[
		'.......aa.......',
		'......aaaa......',
		'.....aaaab......',
		'....aaaabb......',
		'...aaaaabb....aa',
		'ppaaaaaaaaaaaaae',
		'ppaaaaaaaaaaaaae',
		'...aaaaabb....aa',
		'....aaaabb......',
		'.....aaaab......',
		'......aaaa......',
		'.......aa.......',
	],
	[
		'................',
		'................',
		'.....aaa........',
		'....aaaabb......',
		'...aaaaabb....aa',
		'ppaaaaaaaaaaaaae',
		'ppaaaaaaaaaaaaae',
		'...aaaaabb....aa',
		'....aaaabb......',
		'.....aaa........',
		'................',
		'................',
	],
];

/** A blank grid of letters. */
export function grid( width, height ) {
	return Array.from( { length: height }, () => Array( width ).fill( '.' ) );
}

export function put( cells, x, y, letter ) {
	if ( y >= 0 && y < cells.length && x >= 0 && x < cells[ 0 ].length ) {
		cells[ y ][ x ] = letter;
	}
}

export function box( cells, x, y, width, height, letter ) {
	for ( let row = 0; row < height; row++ ) {
		for ( let column = 0; column < width; column++ ) {
			put( cells, x + column, y + row, letter );
		}
	}
}

/** Turns rows of text into a grid, mirrored if asked. */
export function fromRows( rows, mirror = false ) {
	const width = Math.max( ...rows.map( ( row ) => row.length ) );
	return rows.map( ( row ) => {
		const letters = row.padEnd( width, '.' ).split( '' );
		return mirror ? letters.reverse() : letters;
	} );
}

/** A copy one cell bigger all round, with ink wherever an empty cell touches a drawn one. */
export function outlined( cells ) {
	const height = cells.length;
	const width = cells[ 0 ].length;
	const out = grid( width + 2, height + 2 );
	const filled = ( x, y ) => y >= 0 && y < height && x >= 0 && x < width && cells[ y ][ x ] !== '.';
	for ( let y = -1; y <= height; y++ ) {
		for ( let x = -1; x <= width; x++ ) {
			if ( filled( x, y ) ) {
				out[ y + 1 ][ x + 1 ] = cells[ y ][ x ];
			} else if ( filled( x - 1, y ) || filled( x + 1, y ) || filled( x, y - 1 ) || filled( x, y + 1 ) ) {
				out[ y + 1 ][ x + 1 ] = 'k';
			}
		}
	}
	return out;
}

/** How tall the body is for its width. */
export const bodyHeight = ( width ) => ( width >= 15 ? 7 : width >= 11 ? 6 : 5 );

/**
 * The crab out of its shell: two big eyes on top of a wide body, a claw each
 * side and three legs under each end.
 *
 * @param {number}  width         Body width in cells; odd.
 * @param {Object}  options
 * @param {number}  options.step  0 or 1: which legs are forward.
 * @param {string}  options.eyes  'ahead', 'left', 'right', 'wide', 'shut' or 'cross'.
 * @param {boolean} options.cheer Claws in the air.
 * @param {boolean} options.puff  A rounder, taller body: outgrown.
 * @param {boolean} options.mean  A rival: heavy brows and one big claw.
 * @return {{cells: string[][]}} The grid.
 */
export function body( width, { step = 0, eyes = 'ahead', cheer = false, puff = false, mean = false } = {} ) {
	const tall = bodyHeight( width ) + ( puff ? 1 : 0 );
	const side = 6;
	// Room above the body for the eyes, and for claws held high.
	const top = 5;
	const cells = grid( width + side * 2, top + tall + 2 );
	const left = side;
	const middle = left + ( width - 1 ) / 2;

	// The body: a lozenge, darker underneath.
	for ( let row = 0; row < tall; row++ ) {
		const inset = row === 0 ? 2 : row === 1 || row === tall - 1 ? 1 : 0;
		for ( let column = inset; column < width - inset; column++ ) {
			const under = row === tall - 1 || ( row === tall - 2 && column > width * 0.5 );
			put( cells, left + column, top + row, under ? 'b' : 'a' );
		}
	}
	put( cells, left + 2, top + 2, 'p' );
	if ( puff ) {
		// Cheeks blown out past the shell.
		box( cells, left - 1, top + 2, 1, 2, 'a' );
		box( cells, left + width, top + 2, 1, 2, 'a' );
	}
	// The mouth: a line, or open wide.
	const lip = top + tall - 2;
	put( cells, middle, lip, 'k' );
	if ( eyes === 'wide' || cheer || puff ) {
		put( cells, middle - 1, lip, 'k' );
		put( cells, middle + 1, lip, 'k' );
	}
	if ( eyes === 'wide' && ! cheer ) {
		put( cells, middle, lip - 1, 'k' );
	}

	// Eyes: big and white, standing on the top of the body.
	for ( const sign of [ -1, 1 ] ) {
		const eyeLeft = sign < 0 ? left + 1 : left + width - 4;
		const eyeTop = top - 2;
		if ( eyes === 'shut' ) {
			box( cells, eyeLeft, eyeTop + 1, 3, 2, 'a' );
			box( cells, eyeLeft, eyeTop + 2, 3, 1, 'k' );
			continue;
		}
		const high = eyes === 'wide' ? 4 : 3;
		box( cells, eyeLeft, eyeTop - ( high - 3 ), 3, high, 'e' );
		let pupilX = sign < 0 ? eyeLeft + 2 : eyeLeft;
		let pupilY = eyeTop + 1;
		if ( eyes === 'left' ) {
			pupilX = eyeLeft;
		} else if ( eyes === 'right' ) {
			pupilX = eyeLeft + 2;
		} else if ( eyes === 'wide' ) {
			pupilX = eyeLeft + 1;
			pupilY = eyeTop;
		} else if ( eyes === 'cross' ) {
			put( cells, eyeLeft, eyeTop, 'k' );
			put( cells, eyeLeft + 2, eyeTop, 'k' );
			put( cells, eyeLeft, eyeTop + 2, 'k' );
			put( cells, eyeLeft + 2, eyeTop + 2, 'k' );
			pupilX = eyeLeft + 1;
		}
		put( cells, pupilX, pupilY, 'k' );
		if ( mean ) {
			// A scowl: the brow comes down toward the middle.
			put( cells, sign < 0 ? eyeLeft + 2 : eyeLeft, eyeTop, 'k' );
			put( cells, eyeLeft + 1, eyeTop - 1, 'k' );
			put( cells, sign < 0 ? eyeLeft : eyeLeft + 2, eyeTop - 2, 'k' );
		}
	}

	// Claws: out at the sides, or up in the air.
	for ( const sign of [ -1, 1 ] ) {
		const big = mean && sign < 0 ? 5 : 4;
		const x = sign < 0 ? left - big : left + width;
		const y = cheer ? top - 4 : top + 1 - ( big - 4 );
		box( cells, x, y, big, big - 1, 'a' );
		// The gap between the pincers, open to the top and outward.
		box( cells, sign < 0 ? x + 1 : x + big - 2, y, 1, 2, '.' );
		put( cells, sign < 0 ? x : x + big - 1, y + big - 2, 'b' );
		put( cells, sign < 0 ? x + 1 : x + big - 2, y + big - 2, 'b' );
		if ( cheer ) {
			// An arm, so the raised claw is still joined on.
			box( cells, sign < 0 ? x + big - 1 : x, y + big - 1, 1, 2, 'a' );
		}
	}

	// Legs: three a side, stepping in turn.
	const base = top + tall;
	for ( let leg = 0; leg < 3; leg++ ) {
		const down = ( leg + step ) % 2;
		put( cells, left + leg * 2, base, 'b' );
		put( cells, left + width - 1 - leg * 2, base, 'b' );
		if ( down ) {
			put( cells, left + leg * 2 - 1, base + 1, 'b' );
			put( cells, left + width - leg * 2, base + 1, 'b' );
		}
	}
	return { cells };
}

/** An anemone: a stump with waving arms. `sway` is 0, 1 or 2. */
export function anemone( sway ) {
	const cells = grid( 17, 14 );
	const lean = sway - 1;
	const arms = [ [ 2, -3 ], [ 5, -1 ], [ 8, 0 ], [ 11, -1 ], [ 14, -3 ] ];
	arms.forEach( ( [ x, lift ], index ) => {
		const bend = index % 2 ? -lean : lean;
		const tip = 3 - lift + ( index === 2 ? -1 : 0 );
		for ( let y = 9; y >= tip; y-- ) {
			const drift = y < 6 ? bend : 0;
			put( cells, x + drift + ( x < 8 ? -Math.floor( ( 9 - y ) / 3 ) : x > 8 ? Math.floor( ( 9 - y ) / 3 ) : 0 ), y, y === tip ? 'p' : 'a' );
		}
	} );
	box( cells, 4, 9, 9, 3, 'b' );
	box( cells, 5, 12, 7, 2, 'b' );
	box( cells, 5, 9, 7, 1, 'a' );
	put( cells, 8, 11, 'k' );
	put( cells, 7, 11, 'k' );
	put( cells, 9, 11, 'k' );
	return cells;
}

/** An anemone that has not opened yet: a bud with a pale tip. `grown` runs 0 to 1, `beat` is 0 or 1. */
export function bud( grown, beat = 0 ) {
	const cells = grid( 9, 9 );
	const tall = 3 + Math.round( grown * 3 ) + beat;
	box( cells, 2, 9 - tall, 5, tall, 'a' );
	box( cells, 2, 7, 5, 2, 'b' );
	box( cells, 3, 8 - tall, 3, 1, 'a' );
	put( cells, 4, 8 - tall, 'p' );
	put( cells, 4, 7 - tall, 'p' );
	return cells;
}
