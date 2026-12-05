/**
 * Finds the numbers the gardens grow from, and writes them to proved.js.
 *
 * Run from the repository root, Node 22. It takes a good while, a place to a process:
 *
 *   node --experimental-default-type=module games/comet-gardener/tools/find-levels.mjs
 *
 * Add --fill to keep the places proved.js already has and look only for the empty ones.
 *
 * For each place in each garden it grows levels from one number after
 * another and keeps the first that passes every test below. The cheap tests
 * come first. check-levels.mjs then proves the same things again, on its own,
 * for whatever proved.js holds; the demands here are a little stiffer than
 * the check's, so that a level picked on one set of thumbs still passes on another.
 *
 *   - It is no trap for the eye: the average player, who aims by the dotted
 *     preview and knows nothing else, clears it first try nearly always
 *     (AVERAGE_FIRST), and in the last garden a little less often, so that
 *     the hardest level of all is there.
 *   - A dead-straight throw at the nearest bare rock blooms at no more than
 *     STRAIGHT of the standpoints that player stands at: the bend is the answer.
 *   - It is as hard as its garden should be: the sloppy player's stars fall
 *     in the band for that garden (SLOPPY_STARS).
 *   - Every other level has a tucked rock: one that can be hit dead-straight
 *     from at most TUCKED_FROM other rocks. (The last levels of the last two
 *     gardens are let off, where nothing was found, and the third level of
 *     each later garden has one instead.)
 *   - It can be finished with no seed wasted, by steady shots only, with
 *     slack to spare (margin 2 or more), and the route flown for real holds
 *     up with the aim and power off (verifyRoute).
 *   - There is something to decide: at two standpoints or more on the route
 *     there are at least two rocks that can be hit steadily.
 *   - No alley is blind: the first seed can never strand the gardener, and
 *     at most ALLEY_SHARE of the places a player can get to are ones the
 *     level cannot be finished from. Those are written to proved.js, and the
 *     game marks them before the throw.
 */

import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { generate, levelAt, MADE, LEVELS_PER_GARDEN, GARDENS as KEPT } from '../levels.js';
import { createRun } from '../sim.js';
import { solve, verifyRoute, mostTucked } from '../solver.js';
import { playSittings, straightShare } from './measure.mjs';

const GARDENS = 4;
const TRIES = 3000;
const STRAIGHT = 0.5;
const TUCKED_FROM = 1;
const ALLEY_SHARE = 0.25;
// Sittings cleared first try by the average player, of 16: at least this many, by garden.
const AVERAGE_FIRST = [ 15, 14, 14, 12 ];
// The last level of the last garden is the hardest for that player: cleared first try this often, of 32.
const HARDEST = [ 22, 27 ];
// Mean stars for the sloppy player over 16 single tries, a failed try counting none: from, to.
const SLOPPY_STARS = [ [ 1.9, 3 ], [ 1.8, 2.5 ], [ 1.4, 2.1 ], [ 1, 1.7 ] ];

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ).map( ( [ key, value = '1' ] ) => [ key, value ] ) );

/** Whether this place in a garden must have a tucked rock. */
// The last level of a garden is its biggest, and is left to be hard in its own way.
const wantsTucked = ( garden, index ) => ( garden === 0 ? index === 5 || index === 7 : index % 2 === 1 ? garden < 2 || index < LEVELS_PER_GARDEN - 1 : index === 2 );

/** @return {string} Why a level will not do, or '' if it will. */
function reject( level, garden, index ) {
	if ( wantsTucked( garden, index ) && mostTucked( createRun( level ) ) > TUCKED_FROM ) {
		return 'no tucked rock';
	}
	const average = playSittings( level, 'average', 16, 500 );
	if ( average.first < AVERAGE_FIRST[ garden ] ) {
		return 'a trap for the eye';
	}
	if ( straightShare( average.places ) > STRAIGHT ) {
		return 'straight at the nearest is enough';
	}
	const sloppy = playSittings( level, 'sloppy', 16, 900 );
	const stars = sloppy.stars / 16;
	if ( stars < SLOPPY_STARS[ garden ][ 0 ] ) {
		return 'too hard for its garden';
	}
	if ( stars > SLOPPY_STARS[ garden ][ 1 ] ) {
		return 'too easy for its garden';
	}
	if ( garden === GARDENS - 1 && index === LEVELS_PER_GARDEN - 1 ) {
		const more = playSittings( level, 'average', 32, 1300 ).first;
		if ( more < HARDEST[ 0 ] || more > HARDEST[ 1 ] ) {
			return 'not the hardest level';
		}
	}
	const solved = solve( createRun( level ) );
	if ( ! solved.solvable ) {
		return 'no steady way through';
	}
	if ( solved.margin < 2 ) {
		return 'too tight';
	}
	if ( solved.forks < 2 ) {
		return 'nothing to decide';
	}
	if ( ! solved.firstSafe ) {
		return 'the first seed can strand';
	}
	if ( solved.deadEnds / solved.states > ALLEY_SHARE ) {
		return 'too many alleys';
	}
	if ( verifyRoute( level, solved.route ).length ) {
		return 'route fails when flown';
	}
	return '';
}

if ( args.only !== undefined ) {
	// One place, in a process of its own: report what is found.
	const [ garden, index ] = args.only.split( '-' ).map( Number );
	const why = {};
	let found = 0;
	const first = garden * 1000 + index * 100 + 1;
	for ( let seed = first; seed < first + TRIES && ! found; seed++ ) {
		// The numbers are spread out, so that no two places are ever offered the same one.
		const level = generate( seed * 7 + garden, garden, index );
		const reason = level ? reject( level, garden, index ) : 'nothing fits';
		if ( reason ) {
			why[ reason ] = ( why[ reason ] || 0 ) + 1;
		} else {
			found = seed * 7 + garden;
		}
	}
	process.send( { garden, index, seed: found, why } );
	process.exit( 0 );
}

// With --fill, places proved.js already has a number for are kept, and only the empty ones are looked for.
const table = Array.from( { length: GARDENS }, ( unused, garden ) => Array.from( { length: LEVELS_PER_GARDEN }, ( unused2, index ) => ( args.fill !== undefined && KEPT[ garden ] ? KEPT[ garden ][ index ] || 0 : 0 ) ) );
const wanted = [];
for ( let garden = 0; garden < GARDENS; garden++ ) {
	for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
		if ( ! table[ garden ][ index ] && ! ( garden === 0 && index < MADE.length ) ) {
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
				const child = fork( fileURLToPath( import.meta.url ), [ `--only=${ garden }-${ index }` ], { execArgv: [ '--experimental-default-type=module' ] } );
				child.on( 'message', ( message ) => {
					for ( const [ reason, count ] of Object.entries( message.why ) ) {
						why[ reason ] = ( why[ reason ] || 0 ) + count;
					}
					table[ garden ][ index ] = message.seed;
					console.log( `garden ${ garden + 1 } level ${ index + 1 }: ${ message.seed || 'NOTHING FOUND' }` );
				} );
				child.on( 'exit', done );
			} );
		}
	} )
);

console.log( '\nturned down:', why );
const missing = table.flat().filter( ( seed, at ) => ! seed && at >= MADE.length ).length;
if ( missing ) {
	console.log( `${ missing } places found no level; they are left as 0 in proved.js, and the game cannot be played until they are filled.` );
}

// The places each level cannot be finished from, for the game to mark.
const strands = {};
for ( let garden = 0; garden < GARDENS; garden++ ) {
	for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
		if ( ! table[ garden ][ index ] && ! ( garden === 0 && index < MADE.length ) ) {
			continue;
		}
		const level = garden === 0 && index < MADE.length ? levelAt( 0, index ) : { ...generate( table[ garden ][ index ], garden, index ), id: `${ garden + 1 }-${ index + 1 }` };
		const found = solve( createRun( level ) ).strands;
		if ( found.length ) {
			strands[ level.id ] = found;
		}
	}
}
const text = `/**
 * Written by tools/find-levels.mjs: do not edit by hand.
 *
 * GARDENS holds the number each level grows from; a 0 is a level made by
 * hand. STRANDS holds, by level, the places it cannot be finished from, each
 * as the bloomed bodies (a bit each) times 16 plus the rock stood on. The
 * game marks a throw that would land the gardener in one. check-levels.mjs
 * works both out again and fails if they differ.
 */

export const GARDENS = [
${ table.map( ( row ) => `\t[ ${ row.join( ', ' ) } ],` ).join( '\n' ) }
];

export const STRANDS = {
${ Object.entries( strands ).map( ( [ id, list ] ) => `\t'${ id }': [ ${ list.join( ', ' ) } ],` ).join( '\n' ) }
};
`;
writeFileSync( fileURLToPath( new URL( '../proved.js', import.meta.url ) ), text );
console.log( 'proved.js written.' );
process.exit( missing ? 1 : 0 );
