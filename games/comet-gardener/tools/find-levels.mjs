/**
 * Finds the numbers that GARDENS in levels.js grows its levels from.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/comet-gardener/tools/find-levels.mjs --gardens=4
 *
 * For each place in each garden it grows levels from one number after
 * another and keeps the first that passes every test below. It prints the
 * table to paste into levels.js. check-levels.mjs then proves the same things
 * again, on its own, for whatever the table holds.
 *
 *   - It can be finished with no seed wasted, by steady shots only, and the
 *     route flown for real holds up with the aim and power off (verifyRoute).
 *   - The tightest shot on that route has slack to spare (margin 2 or more).
 *   - No blind alleys: nowhere a player can get to is a place it cannot be finished from.
 *   - There is something to decide: at two standpoints or more on the route
 *     there are at least two rocks that can be hit steadily.
 *   - From the third level of a garden on, a perfect thumb that only ever
 *     throws straight at the nearest rock wastes a seed or runs out.
 *   - It is no trap for the eye: the average player, who aims by the dotted
 *     preview and knows nothing else, clears it first try at least 15 times in 16.
 */

import { generate, LEVELS_PER_GARDEN } from '../levels.js';
import { createRun } from '../sim.js';
import { solve, verifyRoute } from '../solver.js';
import { createBot, playLevel, PROFILES } from '../bot.js';
import { seeded } from '../rules.js';

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const gardens = Number( args.gardens ) || 4;

/** @return {string} Why a level will not do, or '' if it will. */
export function reject( level, index ) {
	const solved = solve( createRun( level ) );
	if ( ! solved.solvable ) {
		return 'no steady way through';
	}
	if ( solved.deadEnds ) {
		return 'blind alley';
	}
	if ( solved.margin < 2 ) {
		return 'too tight';
	}
	if ( solved.forks < 2 ) {
		return 'nothing to decide';
	}
	if ( verifyRoute( level, solved.route ).length ) {
		return 'route fails when flown';
	}
	if ( index >= 2 ) {
		const run = createRun( level );
		playLevel( run, createBot( PROFILES.naive, () => 0.5 ), PROFILES.naive );
		if ( run.mode === 'won' && run.stats.misses === 0 ) {
			return 'straight at the nearest is enough';
		}
	}
	let cleared = 0;
	for ( let sitting = 0; sitting < 16; sitting++ ) {
		const run = createRun( level );
		playLevel( run, createBot( PROFILES.average, seeded( 500 + sitting ) ), PROFILES.average );
		cleared += run.mode === 'won' ? 1 : 0;
	}
	if ( cleared < 15 ) {
		return 'a trap for the eye';
	}
	return '';
}

const table = [];
const why = {};
for ( let garden = 0; garden < gardens; garden++ ) {
	const row = [];
	for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
		if ( garden === 0 && index < 4 ) {
			row.push( 0 );
			continue;
		}
		let found = 0;
		for ( let seed = garden * 1000 + index * 100 + 1; seed < garden * 1000 + index * 100 + 100 && ! found; seed++ ) {
			const level = generate( seed, garden, index );
			const reason = level ? reject( level, index ) : 'nothing fits';
			if ( reason ) {
				why[ reason ] = ( why[ reason ] || 0 ) + 1;
			} else {
				found = seed;
			}
		}
		row.push( found );
	}
	table.push( row );
	console.log( `\t[ ${ row.join( ', ' ) } ],` );
}
console.log( '\nturned down:', why );
if ( table.flat().some( ( seed, at ) => ! seed && at >= 4 ) ) {
	console.log( 'Some places found no level: a 0 after the first four.' );
	process.exit( 1 );
}
