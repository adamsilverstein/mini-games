/**
 * Breaks Snowball on purpose, every way the checks know how, and makes
 * sure each check notices: every --break must end in exit code 1, having
 * failed a bar and run to its end, and every bar of every check must be
 * failed by at least one of them. A check that crashed part way has not
 * noticed anything, and a bar that nothing can fail is not checking
 * anything.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/snowball/tools/check-breaks.mjs
 *
 * It runs check-fair.mjs and check-input.mjs. Give --url= (and set
 * PLAYWRIGHT_CORE) to run check-browser.mjs the same way, on one phone,
 * which takes a few minutes;
 * --only=fair, --only=input or --only=browser runs one.
 */

import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname( fileURLToPath( import.meta.url ) );
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const TOOLS = {
	fair: { file: 'check-fair.mjs', extra: [ '--runs=16', '--seeds=60', '--quick' ], together: 4 },
	input: { file: 'check-input.mjs', extra: [], together: 6 },
	browser: { file: 'check-browser.mjs', extra: args.url ? [ `--url=${ args.url }`, '--quick' ] : null, unbroken: [ '--full' ], together: 3 },
};

// How long any one run of a check may take before it is stopped, in minutes: room for a whole browser run and more.
const DEADLINE = Number( args.deadline ) || 20;

const run = ( file, extra ) => new Promise( ( resolve ) => {
	const child = spawn( process.execPath, [ '--experimental-default-type=module', join( here, file ), '--bars=1', ...extra ], { env: process.env } );
	let out = '';
	child.stdout.on( 'data', ( chunk ) => ( out += chunk ) );
	child.stderr.on( 'data', ( chunk ) => ( out += chunk ) );
	// A run that stalls is stopped and said to have, and, never saying #done, counts for nothing.
	const timer = setTimeout( () => {
		out += `\nStopped after ${ DEADLINE } minutes.`;
		child.kill( 'SIGKILL' );
	}, DEADLINE * 60000 );
	// A check that ran to its end says #done after its last bar; one that crashed part way does not, and is not counted.
	child.on( 'close', ( code ) => {
		clearTimeout( timer );
		resolve( { code, done: out.split( '\n' ).includes( '#done' ), bars: out.split( '\n' ).filter( ( line ) => line.startsWith( '#bar\t' ) ).map( ( line ) => line.split( '\t' ) ), out } );
	} );
} );

if ( args.only && ! Object.hasOwn( TOOLS, args.only ) ) {
	console.log( `--only=${ args.only } is not one of ${ Object.keys( TOOLS ).join( ', ' ) }` );
	process.exit( 1 );
}
if ( args.only === 'browser' && ! args.url ) {
	console.log( '--only=browser needs --url= too' );
	process.exit( 1 );
}

let bad = 0;
for ( const [ name, tool ] of Object.entries( TOOLS ) ) {
	if ( ( args.only && args.only !== name ) || ! tool.extra ) {
		continue;
	}
	const modes = /const MODES = \[([^\]]*)\]/.exec( readFileSync( join( here, tool.file ), 'utf8' ) )[ 1 ].match( /'[^']+'/g ).map( ( mode ) => mode.slice( 1, -1 ) );
	console.log( `\n${ tool.file }: ${ modes.length } ways to break it` );
	// Unbroken, the browser check rolls its whole run too, so that those bars are counted; broken, only the breaks that need one do.
	const whole = await run( tool.file, [ ...tool.extra, ...( tool.unbroken || [] ) ] );
	const bars = new Map( whole.bars.map( ( [ , , label ] ) => [ label, [] ] ) );
	if ( whole.code !== 0 || ! whole.done ) {
		bad++;
		console.log( `  FAIL  unbroken, it exits ${ whole.code }${ whole.done ? '' : ' without finishing' }, not 0` );
	} else {
		console.log( `  ok    unbroken, it passes its ${ bars.size } bars` );
	}
	const queue = modes.slice();
	const work = async () => {
		while ( queue.length ) {
			const mode = queue.shift();
			const result = await run( tool.file, [ ...tool.extra, `--break=${ mode }` ] );
			const failed = result.bars.filter( ( [ , state ] ) => state === 'FAIL' ).map( ( [ , , label ] ) => label );
			if ( result.done ) {
				failed.forEach( ( label ) => ( bars.get( label ) || bars.set( label, [] ).get( label ) ).push( mode ) );
			}
			const ok = result.code === 1 && failed.length > 0 && result.done;
			bad += ok ? 0 : 1;
			console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  --break=${ mode } exits ${ result.code } with ${ failed.length } ${ failed.length === 1 ? 'bar' : 'bars' } failed${ result.done ? '' : ', but crashed before its last bar' }${ ok ? '' : `\n${ result.out.split( '\n' ).slice( -6 ).join( '\n' ) }` }` );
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
