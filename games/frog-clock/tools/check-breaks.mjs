/**
 * Breaks Frog clock on purpose, every way the checks know how, and makes
 * sure each check notices: every --break must end in exit code 1, having
 * failed at least one bar that the unbroken check also has, and every bar
 * of the unbroken check must be failed by at least one break. A bar that
 * nothing can fail is not checking anything.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/frog-clock/tools/check-breaks.mjs
 *
 * It runs check-fair.mjs and check-input.mjs. Give --url= (and set
 * PLAYWRIGHT_CORE) to run check-browser.mjs the same way, on one phone,
 * which takes a good while;
 * --only=fair, --only=input or --only=browser runs one, and --chromium
 * is passed on to check-browser.mjs.
 */

import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname( fileURLToPath( import.meta.url ) );
// Each --name=value, split at the first = only, so that a --url= keeps its own query.
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => {
	const [ name, ...value ] = arg.replace( /^--/, '' ).split( '=' );
	return [ name, value.length ? value.join( '=' ) : undefined ];
} ) );
const TOOLS = {
	fair: { file: 'check-fair.mjs', extra: [ '--sessions=30' ], together: 6 },
	input: { file: 'check-input.mjs', extra: [], together: 6 },
	browser: { file: 'check-browser.mjs', extra: args.url ? [ `--url=${ args.url }`, '--quick', ...( 'chromium' in args ? [ '--chromium' ] : [] ) ] : null, unbroken: [ '--full' ], together: 3 },
};

const run = ( file, extra ) => new Promise( ( resolve ) => {
	const child = spawn( process.execPath, [ '--experimental-default-type=module', join( here, file ), '--bars=1', ...extra ], { env: process.env } );
	let out = '';
	child.stdout.on( 'data', ( chunk ) => ( out += chunk ) );
	child.stderr.on( 'data', ( chunk ) => ( out += chunk ) );
	// A check that cannot be started at all is a failure of the setup: no bars, and an exit code that is not 1.
	child.on( 'error', ( error ) => resolve( { code: `not started (${ error.message })`, bars: [], out: `${ out }${ error.message }` } ) );
	// A check that stopped before its end is not counted as having failed its bars: it did not finish.
	child.on( 'close', ( code ) => {
		const done = out.split( '\n' ).includes( '#done' );
		resolve( { code: done ? code : `${ code } before its end`, bars: out.split( '\n' ).filter( ( line ) => line.startsWith( '#bar\t' ) ).map( ( line ) => line.split( '\t' ) ), out } );
	} );
} );

if ( 'only' in args && ! Object.hasOwn( TOOLS, args.only ) ) {
	console.error( `Unknown --only=${ args.only }. Known: ${ Object.keys( TOOLS ).join( ', ' ) }` );
	process.exit( 2 );
}
if ( args.only === 'browser' && ! TOOLS.browser.extra ) {
	console.error( '--only=browser needs --url= to play the game at.' );
	process.exit( 2 );
}

let bad = 0;
for ( const [ name, tool ] of Object.entries( TOOLS ) ) {
	if ( ( args.only && args.only !== name ) || ! tool.extra ) {
		continue;
	}
	const modes = /const MODES = \[([^\]]*)\]/.exec( readFileSync( join( here, tool.file ), 'utf8' ) )[ 1 ].match( /'[^']+'/g ).map( ( mode ) => mode.slice( 1, -1 ) );
	console.log( `\n${ tool.file }: ${ modes.length } ways to break it` );
	// Unbroken, the browser check plays its whole session too, so that those bars are counted; broken, only the breaks that need one do.
	const whole = await run( tool.file, [ ...tool.extra, ...( tool.unbroken || [] ) ] );
	const bars = new Map( whole.bars.map( ( [ , , label ] ) => [ label, [] ] ) );
	if ( whole.code !== 0 ) {
		bad++;
		console.log( `  FAIL  unbroken, it exits ${ whole.code }, not 0` );
	} else {
		console.log( `  ok    unbroken, it passes its ${ bars.size } bars` );
	}
	const queue = modes.slice();
	const work = async () => {
		while ( queue.length ) {
			const mode = queue.shift();
			const result = await run( tool.file, [ ...tool.extra, `--break=${ mode }` ] );
			// Only the bars the unbroken check has count: a bar that shows up only when something is broken is a
			// note of what went wrong, not a check that held.
			const all = result.bars.filter( ( [ , state ] ) => state === 'FAIL' ).map( ( [ , , label ] ) => label );
			const failed = all.filter( ( label ) => bars.has( label ) );
			const others = all.filter( ( label ) => ! bars.has( label ) );
			failed.forEach( ( label ) => bars.get( label ).push( mode ) );
			const ok = result.code === 1 && failed.length > 0;
			bad += ok ? 0 : 1;
			const extra = others.length ? `, and ${ others.length } not among them (${ [ ...new Set( others ) ].join( '; ' ) })` : '';
			console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  --break=${ mode } exits ${ result.code } with ${ failed.length } of its ${ failed.length === 1 ? 'bar' : 'bars' } failed${ extra }${ ok ? '' : `\n${ result.out.split( '\n' ).slice( -6 ).join( '\n' ) }` }` );
		}
	};
	await Promise.all( Array.from( { length: tool.together }, work ) );
	const never = [ ...bars ].filter( ( [ , by ] ) => ! by.length ).map( ( [ label ] ) => label );
	bad += never.length;
	console.log( `  ${ never.length ? 'FAIL' : 'ok  ' }  bars that no break fails: ${ never.length } of ${ bars.size }` );
	never.forEach( ( label ) => console.log( `          ${ label }` ) );
	if ( args.table ) {
		[ ...bars ].forEach( ( [ label, by ] ) => console.log( `     ${ by.join( ', ' ) || '(none)' }  <-  ${ label }` ) );
	}
}

console.log( '' );
if ( bad ) {
	console.log( `FAILED: ${ bad }` );
	process.exit( 1 );
}
console.log( 'Every break is noticed, and every bar can fail.' );
