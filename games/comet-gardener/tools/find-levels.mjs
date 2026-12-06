/**
 * Finds the numbers the gardens grow from, and writes them to proved.js.
 *
 * Run from the repository root, Node 22. It takes a good while, a place to a process:
 *
 *   node --experimental-default-type=module games/comet-gardener/tools/find-levels.mjs
 *
 * Add --fill to keep the places proved.js already has and look only for the empty ones,
 * --tries=N to grow at most N levels a place, and --dry to write nothing.
 *
 * For each place in each garden it grows levels from one number after
 * another and keeps the first that passes every test in demands.mjs. It
 * prints, for each place, how many numbers it took and what the rest were
 * turned down for. A place where thousands of numbers pass nothing is left
 * empty, for tools/shape-levels.mjs to fill.
 */

import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { generate, MADE, LEVELS_PER_GARDEN, GARDENS as KEPT, SHAPED } from '../levels.js';
import { reject, GARDENS } from './demands.mjs';
import { writeProved } from './write-proved.mjs';

const TRIES = 3000;

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ).map( ( [ key, value = '1' ] ) => [ key, value ] ) );

/** The number a place tries next: no two places are ever offered the same one. */
const numberFor = ( garden, index, count ) => count * GARDENS * LEVELS_PER_GARDEN + garden * LEVELS_PER_GARDEN + index;

if ( args.only !== undefined ) {
	// One place, in a process of its own: report what is found.
	const [ garden, index ] = args.only.split( '-' ).map( Number );
	const why = {};
	let found = 0;
	const tries = Number( args.tries ) || TRIES;
	for ( let count = 1; count <= tries && ! found; count++ ) {
		const seed = numberFor( garden, index, count );
		const level = generate( seed, garden, index );
		const reason = level ? reject( level, garden, index ) : 'nothing fits';
		if ( reason ) {
			why[ reason ] = ( why[ reason ] || 0 ) + 1;
			if ( count % 250 === 0 ) {
				console.error( `garden ${ garden + 1 } level ${ index + 1 }: ${ count } tried so far: ${ JSON.stringify( why ) }` );
			}
		} else {
			found = seed;
		}
	}
	process.send( { garden, index, seed: found, why, tried: Object.values( why ).reduce( ( sum, count ) => sum + count, 0 ) + ( found ? 1 : 0 ) } );
	process.exit( 0 );
}

// With --fill, places proved.js already has a level for are kept, and only the empty ones are looked for.
const table = Array.from( { length: GARDENS }, ( unused, garden ) => Array.from( { length: LEVELS_PER_GARDEN }, ( unused2, index ) => ( args.fill !== undefined && KEPT[ garden ] ? KEPT[ garden ][ index ] || 0 : 0 ) ) );
const shaped = args.fill !== undefined ? { ...SHAPED } : {};
const wanted = [];
for ( let garden = 0; garden < GARDENS; garden++ ) {
	for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
		if ( ! table[ garden ][ index ] && ! shaped[ `${ garden + 1 }-${ index + 1 }` ] && ! ( garden === 0 && index < MADE.length ) ) {
			wanted.push( [ garden, index ] );
		}
	}
}
const why = {};
const workers = Math.max( 1, Math.min( wanted.length, availableParallelism() - 2 ) );
await Promise.all(
	Array.from( { length: workers }, async () => {
		while ( wanted.length ) {
			const [ garden, index ] = wanted.shift();
			await new Promise( ( done ) => {
				const child = fork( fileURLToPath( import.meta.url ), [ `--only=${ garden }-${ index }`, ...( args.tries ? [ `--tries=${ args.tries }` ] : [] ) ], { execArgv: [ '--experimental-default-type=module' ] } );
				child.on( 'message', ( message ) => {
					for ( const [ reason, count ] of Object.entries( message.why ) ) {
						why[ reason ] = ( why[ reason ] || 0 ) + count;
					}
					table[ garden ][ index ] = message.seed;
					// The yield of this place: how many numbers were grown and tested to find one that passes.
					console.log( `garden ${ garden + 1 } level ${ index + 1 }: ${ message.seed || 'NOTHING FOUND' } after ${ message.tried } tried; turned down: ${ JSON.stringify( message.why ) }` );
				} );
				child.on( 'exit', done );
			} );
		}
	} )
);

console.log( '\nturned down:', why );
if ( args.dry !== undefined ) {
	// A trial run, to see what the tests turn down: nothing is written.
	process.exit( 0 );
}
const missing = writeProved( table, shaped );
console.log( 'proved.js written.' );
if ( missing ) {
	console.log( `${ missing } places found no level and are left empty in proved.js. The game cannot be played until tools/shape-levels.mjs has filled them.` );
}
process.exit( missing ? 1 : 0 );
