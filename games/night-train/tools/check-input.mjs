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
 *   2. Junctions. A junction further up the line has a target that runs
 *      from its points to the tip of its arrow and is at least 48 CSS pixels
 *      across. A tap in it moves that junction one notch towards the side
 *      of it the tap landed on, and no other junction. A tap just outside it
 *      does nothing. A tap on the next junction itself is a tap on a half,
 *      read from the junction's own middle: nothing ever goes round, so a
 *      tap "to be sure" cannot undo a lever. A junction behind the train or
 *      up in the sky cannot be tapped, and a tap below the engine is always
 *      a tap on a half.
 *   3. Every screen shows the line ahead: at least VIEW.look art pixels
 *      between the sky and the engine, which is what the fairness check
 *      assumes a player can see.
 *   4. Grace. A tap that lands while the engine's nose is on the blades,
 *      GRACE.px past the points, still takes the train off a branch that
 *      ends in a buffer. That is at least GRACE_SECONDS at any speed. Past
 *      the blades it is too late.
 *   5. No tap is stolen. With the train in no danger, a tap just past a
 *      junction always goes to the junction ahead, over whole nights by
 *      players who tap the moment a junction becomes the next one. A tap on
 *      a lever already hard over goes on to the fork beyond it, but never
 *      sets that fork for a buffer: then nothing moves.
 *
 * --break=grace takes the grace away, --break=steal lets a late tap move a
 * train that was in no danger, --break=deaf drops a tap on a lever already
 * hard over, --break=through lets a passed-on tap set a fork for its buffer, --break=cycle makes a tap on the next junction go round a notch,
 * --break=slop turns a near miss into a tap on a half, --break=halves moves
 * the middle of the screen, --break=reach shrinks the target on a junction
 * and --break=view takes the room the engine needs. Each must fail.
 */

import { VIEW, GRACE, GEO, cruise } from '../rules.js';
import { createNight, survivable, pieceX } from '../track.js';
import { createRun, advance, tapSide, headX } from '../sim.js';
import { createBot, drive } from '../bot.js';
import { createLayout, LEVER } from '../layout.js';
import { readTap, targets, applyTap, TOUCH } from '../input.js';

const MODES = [ 'grace', 'steal', 'deaf', 'through', 'cycle', 'slop', 'halves', 'reach', 'view' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const mode = args.break || '';
if ( mode && ! MODES.includes( mode ) ) {
	console.error( `Unknown --break=${ mode }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const sabotage = [ 'grace', 'steal', 'deaf', 'through' ].includes( mode ) ? mode : '';
// The ring of near misses round a far junction, as the game ships it.
const TOUCH_SLOP = TOUCH.slop;
if ( mode === 'cycle' ) {
	TOUCH.cycle = true;
}
if ( mode === 'slop' ) {
	TOUCH.slop = 0;
}
if ( mode === 'halves' ) {
	TOUCH.middle = 0.8;
}
if ( mode === 'reach' ) {
	TOUCH.reach = 6;
	TOUCH.root = 4;
	TOUCH.fork = 4;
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
	{ name: '360 by 640 at 3x', width: 180, height: 320, pixel: 2, hud: 68, notice: 20 },
	{ name: '390 by 844 at 3x', width: 195, height: 422, pixel: 2, hud: 68, notice: 20 },
	{ name: '320 by 568 at 2x', width: 213, height: 378, pixel: 1.5, hud: 68, notice: 20 },
	{ name: '430 by 932 at 3x', width: 215, height: 466, pixel: 2, hud: 68, notice: 20 },
	{ name: '320 by 568 at 1x', width: 320, height: 568, pixel: 1, hud: 68, notice: 20 },
	{ name: '320 by 480 at 2x', width: 213, height: 320, pixel: 1.5, hud: 68, notice: 20 },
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
/** Whether a tap was read as a tap on the far junction with this id. */
const sameAs = ( command, id ) => command.type === 'ahead' && command.id === id;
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
		// A tap past the end of the lever may go on to a fork of this junction's own, and nowhere else.
		const others = () => run.track.junctions.filter( ( each ) => each !== target && each.parent !== target ).map( ( each ) => each.lever ).join();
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
	// How wide a far junction's target is, measured by tapping across it.
	let smallest = Infinity;
	let ringed = 0;
	let ringTried = 0;
	for ( const screen of SCREENS ) {
		const layout = createLayout( screen );
		for ( const half of [ TOUCH.root, TOUCH.fork ] ) {
			const spot = { id: 1, x: 100, heel: 160, tip: 130, half: Math.max( TOUCH.reach / screen.pixel, half ), next: false };
			let reach = 0;
			for ( let offset = 0; offset < 80; offset += 0.25 ) {
				const command = readTap( { x: 100 + offset, y: 145 }, layout, [ spot ] );
				if ( command.type === 'ahead' ) {
					reach = offset;
				} else if ( offset > reach && offset < reach + TOUCH_SLOP / screen.pixel - 0.5 ) {
					// Just outside: a miss, not a tap on a half.
					ringTried++;
					ringed += command.type === 'miss' ? 1 : 0;
				}
			}
			smallest = Math.min( smallest, reach * 2 * screen.pixel );
		}
	}
	bar( smallest >= TARGET, 'smallest target on a junction, across', `${ smallest.toFixed( 0 ) } CSS px`, `at least ${ TARGET } CSS px` );
	bar( ringTried > 100 && ringed === ringTried, `taps up to ${ TOUCH_SLOP } CSS px outside a far junction that did nothing`, `${ ringed } of ${ ringTried }`, 'all' );

	let arrows = 0;
	let heels = 0;
	let tried = 0;
	let sure = 0;
	let wrong = 0;
	let own = 0;
	let ownTried = 0;
	let undone = 0;
	let low = 0;
	let lowTried = 0;
	let hidden = 0;
	for ( const screen of SCREENS ) {
		const layout = createLayout( screen );
		for ( let seed = 1; seed <= 6; seed++ ) {
			const run = createRun( { seed, sabotage } );
			for ( let moment = 0; moment < 40 && run.phase === 'run'; moment++ ) {
				runTo( run, { at: run.s + 240, passed: false }, 0 );
				if ( run.phase !== 'run' ) {
					break;
				}
				const spots = targets( run, layout );
				hidden += spots.filter( ( spot ) => spot.heel < layout.sky || run.track.junctions[ spot.id ].passed ).length;
				for ( const spot of spots ) {
					const junction = run.track.junctions[ spot.id ];
					const levers = () => run.track.junctions.map( ( each ) => each.lever );
					// Where the arrow is drawn: on the branch the points are set for, a little past them.
					const reach = junction.root ? GEO.arrow : GEO.arrowFork;
					const arrow = { x: layout.x( pieceX( junction.branches[ junction.lever ], junction.at + reach ) ), y: layout.y( junction.at + reach, run.s ) };
					if ( spot.next ) {
						// On the next junction a tap is read from the junction's own middle, and never goes round.
						for ( const side of [ -1, 1 ] ) {
							ownTried++;
							const end = side < 0 ? 0 : junction.branches.length - 1;
							junction.lever = end;
							const before = levers();
							const command = readTap( { x: spot.x + side * 5, y: spot.heel - 6 }, layout, spots );
							applyTap( run, command );
							const after = levers();
							const only = after.every( ( lever, index ) => lever === before[ index ] || index === junction.id || run.track.junctions[ index ].parent === junction );
							own += command.type === 'side' && command.side === side && only ? 1 : 0;
							undone += junction.lever === end ? 0 : 1;
							after.forEach( ( lever, index ) => ( run.track.junctions[ index ].lever = before[ index ] ) );
						}
						continue;
					}
					if ( arrow.y < layout.sky + 4 ) {
						continue;
					}
					tried++;
					const start = junction.lever;
					arrows += sameAs( readTap( arrow, layout, spots ), spot.id ) ? 1 : 0;
					heels += sameAs( readTap( { x: spot.x + 2, y: spot.heel - 1 }, layout, spots ), spot.id ) ? 1 : 0;
					// A tap to one side sets it that way; the same tap again changes nothing.
					const before = levers();
					const side = start === 0 ? 1 : -1;
					const point = { x: spot.x + side * 6, y: ( spot.heel + spot.tip ) / 2 };
					applyTap( run, readTap( point, layout, spots ) );
					const once = junction.lever;
					applyTap( run, readTap( point, layout, spots ) );
					const twice = junction.lever;
					const moved = levers().filter( ( lever, index ) => lever !== before[ index ] ).length;
					const goal = Math.max( 0, Math.min( junction.branches.length - 1, start + side ) );
					sure += once === goal && ( junction.branches.length === 2 ? twice === once : twice === Math.max( 0, Math.min( 2, once + side ) ) ) ? 1 : 0;
					wrong += moved > 1 ? 1 : 0;
					junction.lever = start;
				}
				// Under the engine, where a thumb rests, every tap is a half.
				for ( let x = 4; x < screen.width; x += 9 ) {
					lowTried++;
					low += readTap( { x, y: layout.headY + 24 / screen.pixel + TOUCH_SLOP / screen.pixel + 2 }, layout, spots ).type === 'side' ? 1 : 0;
				}
			}
		}
	}
	bar( tried > 200 && arrows === tried, 'far junctions that take a tap on their arrow', `${ arrows } of ${ tried }`, 'all' );
	bar( heels === tried, 'far junctions that take a tap on their points', `${ heels } of ${ tried }`, 'all' );
	bar( sure === tried, 'far junctions set towards the side tapped, and no further by the same tap again on a two way', `${ sure } of ${ tried }`, 'all' );
	bar( wrong === 0, 'taps on a far junction that moved another', wrong, '0' );
	bar( ownTried > 200 && own === ownTried, 'taps on the next junction read as left or right of its own middle', `${ own } of ${ ownTried }`, 'all' );
	bar( undone === 0, 'taps "to be sure" on the next junction that undid a lever already there', undone, '0' );
	bar( hidden === 0, 'junctions offered for tapping that are behind the train or in the sky', hidden, '0' );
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
	bar( tried >= 30 && saved === tried, 'taps on the blades that took the train off a buffer branch', `${ saved } of ${ tried }`, 'all' );
	bar( lostTried >= 8 && lost === lostTried, `taps ${ GRACE.px + 3 } px past the points that came too late`, `${ lost } of ${ lostTried }`, 'all' );
	bar( jump <= JUMP, 'furthest the engine jumps sideways when saved', `${ jump.toFixed( 1 ) } px`, `at most ${ JUMP } px` );
	const shortest = Math.min( ...[ 1, 2, 4, 8 ].map( ( night ) => GRACE.px / cruise( 1, night ) ) );
	const longest = GRACE.px / cruise( 0, 1 );
	bar( shortest >= GRACE_SECONDS, 'grace at top speed on a late night, and at the start', `${ shortest.toFixed( 2 ) } s and ${ longest.toFixed( 2 ) } s`, `at least ${ GRACE_SECONDS } s` );
}

console.log( '\n5. No tap is stolen' );
{
	// A train in no danger: a tap just past the points is for the junction ahead, set before or not.
	let kept = 0;
	let tried = 0;
	const safe = ( each ) => each.root && each.block > 2 && ! buffer( each.branches[ each.lever ] );
	for ( const touched of [ false, true ] ) {
		for ( const { id, fresh } of cases( safe, 20 ) ) {
			for ( const offset of [ 0.5, 4, 9, GRACE.px - 1 ] ) {
				for ( const side of [ -1, 1 ] ) {
					const run = fresh();
					const target = run.track.junctions[ id ];
					if ( touched ) {
						runTo( run, target, -40 );
						tapSide( run, target.lever === 0 ? -1 : 1 );
					}
					runTo( run, target, offset );
					const lever = target.lever;
					const rail = run.piece;
					const result = tapSide( run, side );
					tried++;
					kept += target.lever === lever && run.piece === rail && ( ! result || ( result.id !== id && ! result.late ) ) ? 1 : 0;
				}
			}
		}
	}
	bar( tried >= 200 && kept === tried, 'taps just past a junction, with the train in no danger, that left it alone', `${ kept } of ${ tried }`, 'all' );

	// Whole nights by players who tap for a junction the moment it becomes the next one.
	let stolen = 0;
	let onBlades = 0;
	let nights = 0;
	for ( const name of [ 'planner', 'sharp', 'average' ] ) {
		for ( let seed = 1; seed <= 60; seed++ ) {
			const run = createRun( { seed, sabotage } );
			const bot = createBot( name, seed );
			for ( let step = 0; step < 60 * 400 && ( run.phase === 'run' || run.phase === 'arriving' ); step++ ) {
				drive( bot, run );
				advance( run );
				run.events.length = 0;
			}
			nights++;
			stolen += run.stats.stolen;
			onBlades += run.stats.onBlades;
		}
	}
	bar( stolen === 0 && onBlades >= 500, `taps stolen by the junction just passed, over ${ nights } nights`, `${ stolen } of ${ onBlades } taps made with the engine still on the blades`, '0, of at least 500 such taps' );

	// A lever already hard over: the same tap again goes on to the fork beyond it,
	// unless that would set the fork for its buffer. Then nothing moves.
	let passed = 0;
	let stood = 0;
	let safeTried = 0;
	let deadTried = 0;
	for ( const { id, fresh } of cases( ( each ) => each.root && [ 0, each.branches.length - 1 ].some( ( way ) => each.branches[ way ].end.type === 'junction' ), 40 ) ) {
		for ( const start of [ 0, 1 ] ) {
			const run = fresh();
			const target = run.track.junctions[ id ];
			const way = target.branches[ 0 ].end.type === 'junction' ? 0 : target.branches.length - 1;
			const side = way === 0 ? -1 : 1;
			const fork = target.branches[ way ].end.junction;
			runTo( run, target, -120 );
			target.lever = way;
			fork.lever = start;
			const goal = Math.max( 0, Math.min( 1, start + side ) );
			if ( goal === start ) {
				continue;
			}
			const result = tapSide( run, side );
			if ( buffer( fork.branches[ goal ] ) ) {
				deadTried++;
				stood += fork.lever === start && target.lever === way && result && result.id === id && ! result.changed ? 1 : 0;
			} else {
				safeTried++;
				passed += result && result.id === fork.id && target.lever === way && fork.lever === goal ? 1 : 0;
			}
		}
	}
	bar( safeTried >= 8 && passed === safeTried, 'taps on a lever already hard over that went on to the fork beyond', `${ passed } of ${ safeTried }`, 'all' );
	bar( deadTried >= 8 && stood === deadTried, 'such taps that would have set the fork for its buffer, and moved nothing', `${ stood } of ${ deadTried }`, 'all' );

	// Whole nights by players who tap once more "to be sure".
	let onto = 0;
	let blocked = 0;
	let went = 0;
	nights = 0;
	for ( const name of [ 'fidget', 'planner', 'average' ] ) {
		for ( let seed = 1; seed <= 60; seed++ ) {
			const run = createRun( { seed, sabotage } );
			const bot = createBot( name, seed );
			for ( let step = 0; step < 60 * 400 && ( run.phase === 'run' || run.phase === 'arriving' ); step++ ) {
				drive( bot, run );
				advance( run );
				run.events.length = 0;
			}
			nights++;
			onto += run.stats.passedOnto;
			blocked += run.stats.passedBlocked;
			went += run.stats.passedOn;
		}
	}
	bar( onto === 0 && blocked >= 50, `passed-on taps that put a fork on its buffer, over ${ nights } nights`, `${ onto }; ${ blocked } were stopped and ${ went } went on safely`, '0, with at least 50 stopped' );
}

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
