/**
 * Checks the taps of Night train (input.js) and the grace a late tap gets
 * (sim.js), on real lines and on the layouts of real phones.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/night-train/tools/check-input.mjs
 *
 *   1. Halves. A tap left of the middle moves the next junction's lever one
 *      notch left, a tap right of it one notch right, and nothing else moves.
 *      Two taps take a three way lever from end to end. A lever at its end
 *      stays there.
 *   2. Junctions. A tap within TOUCH.reach CSS pixels of a junction's points
 *      moves that junction's lever and no other, however far up the line it
 *      is. The target is at least 48 CSS pixels across on every screen. A
 *      junction behind the train or up in the sky cannot be tapped, and a tap
 *      below the engine is always a tap on a half.
 *   3. Every screen shows the line ahead: at least VIEW.look art pixels
 *      between the sky and the engine, which is what the fairness check
 *      assumes a player can see.
 *   4. Grace. A first tap that lands while the engine's nose is on the
 *      blades, GRACE.px past the points, still counts: the train takes the
 *      other branch and lives. That is at least GRACE_SECONDS at any speed.
 *      Past the blades it is too late.
 *   5. Grace never hurts. A late tap never puts the train on a buffer, never
 *      takes back a junction set in good time, and on a fork goes to the
 *      fork's own points. The train does not jump more than JUMP art pixels.
 *
 * --break=grace takes the grace away, --break=kill lets a late tap put the
 * train on a buffer, --break=steal lets a late tap take back a junction set
 * in good time, --break=halves moves the middle of the screen, --break=reach
 * shrinks the target on a junction and --break=view puts the engine in the
 * middle of the screen. Each must fail.
 */

import { VIEW, GRACE, cruise } from '../rules.js';
import { createNight, survivable } from '../track.js';
import { createRun, advance, tapSide, tapJunction, headX } from '../sim.js';
import { createLayout, LEVER } from '../layout.js';
import { readTap, targets, TOUCH } from '../input.js';

const MODES = [ 'grace', 'kill', 'steal', 'halves', 'reach', 'view' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const mode = args.break || '';
if ( mode && ! MODES.includes( mode ) ) {
	console.error( `Unknown --break=${ mode }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const sabotage = [ 'grace', 'kill', 'steal' ].includes( mode ) ? mode : '';
if ( mode === 'halves' ) {
	TOUCH.middle = 0.8;
}
if ( mode === 'reach' ) {
	TOUCH.reach = 6;
	TOUCH.least = 2;
}
if ( mode === 'view' ) {
	VIEW.headFromBottom = 190;
	LEVER.tail = 190;
}

// The shortest a late tap's grace may be, in seconds, at the fastest the train goes.
const GRACE_SECONDS = 0.12;
// The furthest the engine may jump sideways when a late tap moves it, in art pixels.
const JUMP = 8;
// The smallest target on a junction, in CSS pixels across.
const TARGET = 48;
// Stage sizes of real phones: art pixels wide and high, and CSS pixels to an art pixel.
const SCREENS = [
	{ name: '360 by 640 at 3x', width: 180, height: 320, pixel: 2, hud: 72 },
	{ name: '390 by 844 at 3x', width: 195, height: 422, pixel: 2, hud: 72 },
	{ name: '320 by 568 at 2x', width: 213, height: 378, pixel: 1.5, hud: 72 },
	{ name: '430 by 932 at 3x', width: 215, height: 466, pixel: 2, hud: 72 },
	{ name: '320 by 568 at 1x', width: 320, height: 568, pixel: 1, hud: 72 },
	{ name: '320 by 480 at 2x', width: 213, height: 320, pixel: 1.5, hud: 72 },
];

let failures = 0;
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	failures += ok ? 0 : 1;
};

/**
 * Runs a night up to a place measured from a junction's points, laying the
 * points of every junction before it for a quiet branch.
 */
function runTo( run, target, offset ) {
	for ( let step = 0; step < 60 * 400 && run.phase === 'run' && run.s < target.at + offset; step++ ) {
		if ( run.next && run.next !== target && ! target.passed ) {
			const quiet = run.next.branches.findIndex( ( rail ) => survivable( rail ) && rail.end.type !== 'junction' );
			run.next.lever = quiet < 0 ? run.next.lever : quiet;
		}
		advance( run );
	}
	run.events.length = 0;
	return run;
}

/** Finds junctions of a kind on real lines, and returns fresh runs with each. */
function* cases( want, limit = 12 ) {
	let found = 0;
	for ( let seed = 1; seed <= 80 && found < limit; seed++ ) {
		const probe = createNight( { seed } );
		const junction = probe.junctions.find( ( each ) => each.block > 2 && want( each ) );
		if ( junction ) {
			found++;
			yield { seed, id: junction.id, fresh: () => createRun( { seed, sabotage } ) };
		}
	}
}

const buffer = ( rail ) => rail.end.type === 'buffer';
const plain = ( rail ) => rail.end.type === 'piece';

console.log( `Night train input check${ mode ? ` (broken on purpose: ${ mode })` : '' }` );

console.log( '\n1. Halves' );
{
	let right = 0;
	let tried = 0;
	let strays = 0;
	for ( const screen of SCREENS ) {
		const layout = createLayout( screen );
		for ( let x = 1; x < screen.width; x += 3 ) {
			tried++;
			const command = readTap( { x, y: screen.height - 30 }, layout, [] );
			right += command.type === 'side' && command.side === ( x < screen.width / 2 ? -1 : 1 ) ? 1 : 0;
		}
	}
	bar( right === tried, 'taps read as the half they landed on', `${ right } of ${ tried }`, 'all' );
	let moved = 0;
	let ends = 0;
	let threes = 0;
	let count = 0;
	for ( const { id, fresh } of cases( ( each ) => each.root && each.branches.length === 3, 10 ) ) {
		count++;
		const run = runTo( fresh(), { at: fresh().track.junctions[ id ].at, passed: false }, -150 );
		const target = run.track.junctions[ id ];
		runTo( run, target, -120 );
		const others = () => run.track.junctions.filter( ( each ) => each !== target ).map( ( each ) => each.lever ).join();
		const before = others();
		target.lever = 0;
		tapSide( run, 1 );
		moved += target.lever === 1 ? 1 : 0;
		tapSide( run, 1 );
		threes += target.lever === 2 ? 1 : 0;
		tapSide( run, 1 );
		ends += target.lever === 2 ? 1 : 0;
		tapSide( run, -1 );
		tapSide( run, -1 );
		tapSide( run, -1 );
		ends += target.lever === 0 ? 1 : 0;
		strays += others() === before ? 0 : 1;
	}
	bar( count >= 8 && moved === count && threes === count, 'three way levers that go a notch a tap, end to end in two', `${ moved } and ${ threes } of ${ count }`, 'all' );
	bar( ends === count * 2, 'levers that stay at their end when tapped past it', `${ ends } of ${ count * 2 }`, 'all' );
	bar( strays === 0, 'taps that moved some other junction', strays, '0' );
}

console.log( '\n2. Junctions' );
{
	let smallest = Infinity;
	for ( const screen of SCREENS ) {
		const layout = createLayout( screen );
		// How far from a junction a tap still lands on it, measured by tapping.
		let reach = 0;
		for ( let offset = 0; offset < 60; offset += 0.25 ) {
			if ( readTap( { x: 90 + offset, y: 100 }, layout, [ { id: 1, x: 90, y: 100 } ] ).type === 'junction' ) {
				reach = offset;
			}
		}
		smallest = Math.min( smallest, reach * 2 * screen.pixel );
	}
	bar( smallest >= TARGET, 'smallest target on a junction, across', `${ smallest.toFixed( 0 ) } CSS px`, `at least ${ TARGET } CSS px` );

	let hits = 0;
	let tried = 0;
	let wrong = 0;
	let behind = 0;
	let low = 0;
	let lowTried = 0;
	for ( const screen of SCREENS ) {
		const layout = createLayout( screen );
		for ( let seed = 1; seed <= 6; seed++ ) {
			const run = createRun( { seed, sabotage } );
			for ( let moment = 0; moment < 40 && run.phase === 'run'; moment++ ) {
				const stop = run.s + 240;
				runTo( run, { at: stop, passed: false }, 0 );
				if ( run.phase !== 'run' ) {
					break;
				}
				const spots = targets( run, layout );
				behind += spots.filter( ( spot ) => spot.y < layout.sky || ( run.track.junctions[ spot.id ].passed && run.s - run.track.junctions[ spot.id ].at > GRACE.px ) ).length;
				// Tap each junction on screen where it is drawn: it moves, and no other does.
				for ( const spot of spots ) {
					const junction = run.track.junctions[ spot.id ];
					if ( junction.passed ) {
						continue;
					}
					tried++;
					const before = run.track.junctions.map( ( each ) => each.lever );
					const command = readTap( { x: spot.x + 3, y: spot.y - 3 }, layout, spots );
					if ( command.type === 'junction' ) {
						tapJunction( run, command.id );
					}
					const changed = run.track.junctions.filter( ( each, index ) => each.lever !== before[ index ] );
					hits += changed.length === 1 && changed[ 0 ] === junction ? 1 : 0;
					wrong += changed.some( ( each ) => each !== junction ) ? 1 : 0;
					junction.lever = before[ junction.id ];
				}
				// Under the engine, where a thumb rests, every tap is a half.
				for ( let x = 4; x < screen.width; x += 9 ) {
					lowTried++;
					low += readTap( { x, y: layout.headY + GRACE.px + TOUCH.reach / screen.pixel + 4 }, layout, spots ).type === 'side' ? 1 : 0;
				}
			}
		}
	}
	bar( tried > 200 && hits === tried, 'junctions on screen that move when tapped, and only they', `${ hits } of ${ tried }`, 'all' );
	bar( wrong === 0, 'taps on a junction that moved another', wrong, '0' );
	bar( behind === 0, 'junctions offered for tapping that are behind the train or in the sky', behind, '0' );
	bar( low === lowTried, 'taps below the engine read as halves', `${ low } of ${ lowTried }`, 'all' );
}

console.log( '\n3. Every screen shows the line ahead' );
{
	const least = Math.min( ...SCREENS.map( ( screen ) => createLayout( screen ).ahead ) );
	const tight = SCREENS.reduce( ( worst, screen ) => ( createLayout( screen ).ahead < createLayout( worst ).ahead ? screen : worst ) );
	bar( least >= VIEW.look, 'least line in view ahead of the engine', `${ least } px on ${ tight.name }`, `at least ${ VIEW.look } px` );
}

console.log( '\n4. Grace' );
{
	const danger = ( each ) => each.root && each.branches.length === 2 && each.branches.some( buffer ) && each.branches.some( plain );
	const offsets = [ 1, 5, 10, GRACE.px - 1 ];
	let saved = 0;
	let tried = 0;
	let lost = 0;
	let lostTried = 0;
	let jump = 0;
	for ( const { id, fresh } of cases( danger ) ) {
		for ( const offset of [ ...offsets, GRACE.px + 3 ] ) {
			const run = fresh();
			const target = run.track.junctions[ id ];
			const bad = target.branches.findIndex( buffer );
			target.lever = bad;
			runTo( run, target, offset );
			const before = headX( run );
			const result = tapSide( run, bad === 0 ? 1 : -1 );
			const moved = Math.abs( headX( run ) - before );
			runTo( run, { at: target.at + 200, passed: true }, 0 );
			if ( offset <= GRACE.px ) {
				tried++;
				saved += result && result.late && result.id === id && run.phase !== 'crashed' ? 1 : 0;
				jump = Math.max( jump, moved );
			} else {
				lostTried++;
				lost += run.phase === 'crashed' ? 1 : 0;
			}
		}
	}
	bar( tried >= 30 && saved === tried, 'first taps on the blades that saved the train', `${ saved } of ${ tried }`, 'all' );
	bar( lostTried >= 8 && lost === lostTried, `taps ${ GRACE.px + 3 } px past the points that came too late`, `${ lost } of ${ lostTried }`, 'all' );
	bar( jump <= JUMP, 'furthest the engine jumps sideways when saved', `${ jump.toFixed( 1 ) } px`, `at most ${ JUMP } px` );
	const shortest = Math.min( ...[ 1, 2, 4, 8 ].map( ( night ) => GRACE.px / cruise( 1, night ) ) );
	const longest = GRACE.px / cruise( 0, 1 );
	bar( shortest >= GRACE_SECONDS, 'grace at top speed on a late night, and at the start', `${ shortest.toFixed( 2 ) } s and ${ longest.toFixed( 2 ) } s`, `at least ${ GRACE_SECONDS } s` );
}

console.log( '\n5. Grace never hurts' );
{
	// A late tap towards a buffer does not take the train there.
	let kept = 0;
	let tried = 0;
	for ( const { id, fresh } of cases( ( each ) => each.root && each.branches.length === 2 && each.branches.some( buffer ) && each.branches.some( plain ) ) ) {
		const run = fresh();
		const target = run.track.junctions[ id ];
		const bad = target.branches.findIndex( buffer );
		target.lever = 1 - bad;
		runTo( run, target, 5 );
		const result = tapSide( run, bad === 0 ? -1 : 1 );
		// Whatever it did to the junction after, put that right, and see the train live.
		runTo( run, { at: target.at + 60, passed: true }, 0 );
		tried++;
		kept += run.phase !== 'crashed' && ( ! result || result.id !== id ) && target.lever === 1 - bad ? 1 : 0;
	}
	bar( tried >= 8 && kept === tried, 'late taps towards a buffer that left the train where it was', `${ kept } of ${ tried }`, 'all' );

	// On a fork, a tap just past the first points is for the second.
	let forked = 0;
	tried = 0;
	for ( const { id, fresh } of cases( ( each ) => each.root && each.branches.some( ( rail ) => rail.end.type === 'junction' ) ) ) {
		const run = fresh();
		const target = run.track.junctions[ id ];
		const way = target.branches.findIndex( ( rail ) => rail.end.type === 'junction' );
		const fork = target.branches[ way ].end.junction;
		target.lever = way;
		runTo( run, target, 5 );
		const result = tapSide( run, fork.lever === 0 ? 1 : -1 );
		tried++;
		forked += result && result.id === fork.id && ! result.late && target.lever === way ? 1 : 0;
	}
	bar( tried >= 8 && forked === tried, 'taps just past a fork\'s first points that went to its second', `${ forked } of ${ tried }`, 'all' );

	// A junction set in good time is not taken back by a tap just after it.
	let stood = 0;
	tried = 0;
	const calm = ( each ) => each.root && each.branches.length === 2 && each.branches.every( plain );
	for ( const { id, fresh } of cases( calm ) ) {
		const run = fresh();
		const target = run.track.junctions[ id ];
		runTo( run, target, -150 );
		const chosen = 1 - target.lever;
		tapSide( run, chosen === 0 ? -1 : 1 );
		runTo( run, target, 5 );
		const result = tapSide( run, chosen === 0 ? 1 : -1 );
		tried++;
		stood += target.lever === chosen && run.piece === target.branches[ chosen ] && ( ! result || result.id !== id ) ? 1 : 0;
	}
	bar( tried >= 8 && stood === tried, 'junctions set in good time that a tap just after left alone', `${ stood } of ${ tried }`, 'all' );

	// A second tap a moment after the first belongs with it, late or not.
	let joined = 0;
	tried = 0;
	for ( const { id, fresh } of cases( calm ) ) {
		const run = fresh();
		const target = run.track.junctions[ id ];
		runTo( run, target, -4 );
		const start = target.lever;
		tapSide( run, start === 0 ? 1 : -1 );
		runTo( run, target, 4 );
		const result = tapSide( run, start === 0 ? -1 : 1 );
		tried++;
		joined += result && result.late && result.id === id && target.lever === start && run.piece === target.branches[ start ] ? 1 : 0;
	}
	bar( tried >= 8 && joined === tried, 'second thoughts a moment after the first tap that still counted', `${ joined } of ${ tried }`, 'all' );

	// A junction tapped directly while the engine is on its blades.
	let direct = 0;
	tried = 0;
	for ( const { id, fresh } of cases( calm ) ) {
		const run = fresh();
		const target = run.track.junctions[ id ];
		const start = target.lever;
		runTo( run, target, 6 );
		const layout = createLayout( SCREENS[ 0 ] );
		const spots = targets( run, layout );
		const spot = spots.find( ( each ) => each.id === id );
		const command = spot ? readTap( { x: spot.x, y: spot.y }, layout, spots ) : { type: 'none' };
		if ( command.type === 'junction' ) {
			tapJunction( run, command.id );
		}
		tried++;
		direct += command.type === 'junction' && command.id === id && target.lever === 1 - start && run.piece === target.branches[ 1 - start ] ? 1 : 0;
	}
	bar( tried >= 8 && direct === tried, 'junctions tapped on their blades that still moved', `${ direct } of ${ tried }`, 'all' );
}

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
