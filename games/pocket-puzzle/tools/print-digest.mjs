/**
 * Prints the physics fingerprint. Run it in more than one engine and compare:
 *
 *   node games/pocket-puzzle/tools/print-digest.mjs
 *   jsc -m games/pocket-puzzle/tools/print-digest.mjs    (JavaScriptCore, as in Safari)
 *
 * In a browser, open the game with ?debug=1 and call __game.digest().
 */

import { packDigest } from './digest.mjs';

const { digest, shots, puzzles } = packDigest();
const say = typeof console !== 'undefined' ? console.log : globalThis.print;
say( `${ digest } (${ shots } shots across ${ puzzles } puzzles)` );
