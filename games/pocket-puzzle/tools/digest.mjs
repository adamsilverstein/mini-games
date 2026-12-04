/**
 * A fingerprint of the physics: every stored answer in the pack is played
 * through and the exact bits of where each ball ends up are hashed, together
 * with the direction table.
 *
 * Nothing here is specific to Node, so the same file runs in any engine.
 * Two engines printing the same fingerprint have simulated every shot in the
 * pack identically, bit for bit. See print-digest.mjs.
 */

import { DIR_X, DIR_Y, createState, settle, strike } from '../physics.js';
import { PACK } from '../puzzles.js';

function mix( hash, values ) {
	const words = new Uint32Array( values.buffer, values.byteOffset, values.byteLength >> 2 );
	let [ low, high ] = hash;
	for ( let index = 0; index < words.length; index++ ) {
		low = Math.imul( low ^ words[ index ], 0x01000193 ) >>> 0;
		high = Math.imul( high ^ words[ index ], 0x85ebca6b ) >>> 0;
		high = ( ( high << 13 ) | ( high >>> 19 ) ) >>> 0;
	}
	return [ low, high ];
}

/**
 * @return {{digest: string, shots: number, puzzles: number}}
 */
export function packDigest() {
	let hash = mix( mix( [ 0x811c9dc5, 0x9e3779b9 ], DIR_X ), DIR_Y );
	let shots = 0;
	let puzzles = 0;
	for ( const tier of Object.keys( PACK ) ) {
		for ( const puzzle of PACK[ tier ] ) {
			const state = createState( puzzle.balls.map( ( [ x, y ] ) => ( { x: x / 2, y: y / 2 } ) ) );
			for ( const [ angle, power ] of puzzle.solution ) {
				strike( state, angle, power );
				settle( state );
				hash = mix( mix( hash, state.x ), state.y );
				shots++;
			}
			puzzles++;
		}
	}
	const hex = ( value ) => value.toString( 16 ).padStart( 8, '0' );
	return { digest: hex( hash[ 1 ] ) + hex( hash[ 0 ] ), shots, puzzles };
}
