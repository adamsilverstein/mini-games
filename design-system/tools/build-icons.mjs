// Builds icons.svg from the 8 by 8 pixel maps below.
// Run: node design-system/tools/build-icons.mjs
import { writeFileSync } from 'node:fs';

const icons = {
	pause: `
........
.XX..XX.
.XX..XX.
.XX..XX.
.XX..XX.
.XX..XX.
.XX..XX.
........`,
	play: `
........
.XX.....
.XXXX...
.XXXXXX.
.XXXXXX.
.XXXX...
.XX.....
........`,
	sound: `
....X...
...XX.X.
XXXXX..X
XXXXX..X
XXXXX..X
XXXXX..X
...XX.X.
....X...`,
	mute: `
....X...
...XX...
XXXXXX.X
XXXXX.X.
XXXXX.X.
XXXXXX.X
...XX...
....X...`,
	restart: `
..XXXX.X
.X....XX
X....XXX
X.......
X.......
X......X
.X....X.
..XXXX..`,
	close: `
........
.X....X.
..X..X..
...XX...
...XX...
..X..X..
.X....X.
........`,
	back: `
........
...X....
..XX....
.XXXXXX.
.XXXXXX.
..XX....
...X....
........`,
	heart: `
........
.XX..XX.
XXXXXXXX
XXXXXXXX
.XXXXXX.
..XXXX..
...XX...
........`,
	'heart-empty': `
........
.XX..XX.
X..XX..X
X......X
.X....X.
..X..X..
...XX...
........`,
	'turn-left': `
...XXX..
..X...X.
..X...X.
..X.....
XXXXX...
.XXX....
..X.....
........`,
	'turn-right': `
..XXX...
.X...X..
.X...X..
.....X..
...XXXXX
....XXX.
.....X..
........`,
	star: `
...XX...
...XX...
XXXXXXXX
.XXXXXX.
..XXXX..
.XXXXXX.
.XX..XX.
........`,
};

const symbols = Object.entries( icons ).map( ( [ name, map ] ) => {
	const rects = [];
	map.trim().split( '\n' ).forEach( ( row, y ) => {
		for ( const run of row.matchAll( /X+/g ) ) {
			rects.push( `<rect x="${ run.index }" y="${ y }" width="${ run[ 0 ].length }" height="1"/>` );
		}
	} );
	return `\t<symbol id="${ name }" viewBox="0 0 8 8">${ rects.join( '' ) }</symbol>`;
} );

writeFileSync(
	new URL( '../icons.svg', import.meta.url ),
	`<svg xmlns="http://www.w3.org/2000/svg">\n${ symbols.join( '\n' ) }\n</svg>\n`
);
