/**
 * Writes proved.js: the numbers the levels grow from, the levels that were
 * shaped, and each level's alleys. tools/find-levels.mjs and
 * tools/shape-levels.mjs both end by calling this, so the file is always
 * whole and its lists of alleys always belong to the levels beside them.
 */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generate, MADE, LEVELS_PER_GARDEN } from '../levels.js';
import { createRun } from '../sim.js';
import { solve } from '../solver.js';

const one = ( value ) => JSON.stringify( value ).replace( /"(\w+)":/g, ' $1: ' ).replace( /\{ /g, '{ ' ).replace( /}/g, ' }' ).replace( /,/g, ', ' ).replace( /\[/g, '[ ' ).replace( /]/g, ' ]' ).replace( /"/g, "'" ).replace( / {2,}/g, ' ' ).replace( /, {2}/g, ', ' );

/**
 * @param {number[][]} table  By garden and place, the number a level grows from, or 0.
 * @param {Object}     shaped By level id, a level given as its bodies: { bodies, home, spares, preview, grownFrom }.
 * @return {number} How many places have no level.
 */
export function writeProved( table, shaped ) {
	const strands = {};
	const lost = {};
	const kept = {};
	let missing = 0;
	for ( let garden = 0; garden < table.length; garden++ ) {
		for ( let index = 0; index < LEVELS_PER_GARDEN; index++ ) {
			const id = `${ garden + 1 }-${ index + 1 }`;
			const made = garden === 0 && index < MADE.length;
			if ( shaped[ id ] && ! made ) {
				kept[ id ] = shaped[ id ];
			}
			const level = made ? MADE[ index ] : kept[ id ] || ( table[ garden ][ index ] ? generate( table[ garden ][ index ], garden, index ) : null );
			if ( ! level ) {
				missing++;
				continue;
			}
			const found = solve( createRun( { ...level, id } ) );
			if ( found.strands.length ) {
				strands[ id ] = found.strands;
			}
			if ( found.lost.length ) {
				lost[ id ] = found.lost;
			}
		}
	}
	const rows = ( lists ) => Object.entries( lists ).map( ( [ id, list ] ) => `\t'${ id }': [ ${ list.join( ', ' ) } ],` ).join( '\n' );
	const text = `/**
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
${ table.map( ( row ) => `\t[ ${ row.join( ', ' ) } ],` ).join( '\n' ) }
];

export const SHAPED = {
${ Object.entries( kept )
	.map( ( [ id, level ] ) => `\t'${ id }': {\n\t\tbodies: [\n${ level.bodies.map( ( body ) => `\t\t\t${ one( body ) },` ).join( '\n' ) }\n\t\t],\n\t\thome: ${ level.home },\n\t\tspares: ${ level.spares },\n\t\tpreview: ${ level.preview },\n\t\tgrownFrom: ${ level.grownFrom },\n\t},` )
	.join( '\n' ) }
};

export const STRANDS = {
${ rows( strands ) }
};

export const LOST = {
${ rows( lost ) }
};
`;
	writeFileSync( fileURLToPath( new URL( '../proved.js', import.meta.url ) ), text );
	return missing;
}
