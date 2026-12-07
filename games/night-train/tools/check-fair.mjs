/**
 * Plays Night train headless, many times, and checks that the line is fair
 * and that nights come out the shape they should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/night-train/tools/check-fair.mjs
 *
 * It lays real lines (track.js), runs the real simulation (sim.js) and plays
 * it with players made of numbers (bot.js), seeded as the page seeds them, so
 * a failing night can be watched: open ?debug=1&seed=N&autoplay=1&bot=NAME.
 * Every bar below was chosen for what a fair night needs, before measuring.
 *
 *   1. The same seed and the same player give the same night.
 *   2. Every junction has a branch that can be lived through, whatever
 *      follows on it. The first junction of a night has no buffer at all.
 *   3. Every sign is true: it is compared with what stands on its branch,
 *      worked out here from the rails and not from the sign.
 *   4. Every sign can be read in time. A sign counts as readable while its
 *      gantry is within VIEW.look of the engine, still ahead of it, and the
 *      train is not in a tunnel. At full speed that must last READ seconds
 *      (two reactions of REACTION s), and after a reaction there must still
 *      be ACT seconds before the points. The junction after a tunnel is
 *      held to the same bar on what can be read before the tunnel's mouth.
 *   5. Every junction can be set in time: from the moment it becomes the
 *      next one there are ROOT seconds on the main line and FORK seconds on
 *      a fork, at full speed.
 *   6. No forced loss. A steady player with a REACTION s reaction and no
 *      mistakes reaches every terminus taking no risks, and reaches every
 *      terminus taking every rich branch, tapping only the two halves.
 *   7. The first 20 seconds teach: a junction to set by 8 s, three by 20 s.
 *   8. A night is about three minutes, gets quicker, and gets harder: more
 *      forks, three way junctions and tunnels in its second half.
 *   9. Greed is a real choice: at half the junctions or more the richest
 *      branch has a buffer on its way that the modest branch does not.
 *  10. Players come out apart. Never tapping loses in the first half minute;
 *      sloppy rarely sees the sea; average usually does; sharp nearly always.
 *      Scores are in that order, each a clear step above the last.
 *  11. Greed pays and greed risks: with the same average hands, taking every
 *      rich branch earns far more than taking none, and crashes more.
 *  12. Steam matters: a steady player who coals arrives before sunrise, one
 *      who never coals arrives after it.
 *  13. The whistle wants an early choice. The multiplier is still being won
 *      and lost in the middle of the night, and cools when stations are
 *      passed by.
 *  14. Later nights are as fair as the first.
 *  15. Nothing throws and nothing sticks, whatever is tapped.
 *  16. No sound is louder than 0.05 with all its notes added up, nor are any
 *      sounds that overlap, the chime at Play included. The lever is always
 *      played whole: the rest make way for it. All are
 *      sine or triangle waves, and the two low thumps can be heard on a
 *      phone's speaker.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=trap     one junction has nothing but buffers             (2)
 *   --break=liar     one sign shows a station where a buffer stands   (3)
 *   --break=short    only 60 px of line shows ahead of the engine     (4)
 *   --break=tunnel   a tunnel junction's signs stand inside the tunnel (4)
 *   --break=blind    a fork straight out of a tunnel is not set back  (4)
 *   --break=late     the first tunnel waits for the second half       (8)
 *   --break=quick    the multiplier climbs a step every two stations  (13)
 *   --break=loud     the clunk is two notes at 0.05 at once               (16)
 *   --break=gap      no tunnel is promised after the middle               (8)
 *   --break=run      forks onto a buffer may come any number in a row  (8)
 *   --break=pile     sounds that overlap are not turned down           (16)
 *   --break=meek     the lever waits its turn like any other sound        (16)
 *   --break=rush     forks follow 0.4 s after their junction          (5)
 *   --break=fast     the train runs half as fast again                (5, 8)
 *   --break=flat     no speeding up, nothing but simple junctions     (8)
 *   --break=even     rich stations hold no more than modest ones      (11)
 *   --break=tame     forks have no buffers                            (9, 11)
 *   --break=default  every lever starts on a safe branch              (10)
 *   --break=dry      there is no coal                                 (12)
 *   --break=whistle  the whistle blows however late the choice        (13)
 */

import { VIEW, SPEED, STREAK, WHISTLE, REACTION, CROWDS, cruise, nightPace, litWindows, WINDOWS } from '../rules.js';
import { createNight, pieceX, survivable } from '../track.js';
import { createRun, advance, tapSide, tapJunction, score, nextNight } from '../sim.js';
import { createBot, drive } from '../bot.js';
import { SOUNDS, MIX, peak, createMixer } from '../audio.js';

const MODES = [ 'trap', 'liar', 'short', 'tunnel', 'blind', 'late', 'rush', 'fast', 'flat', 'even', 'tame', 'default', 'dry', 'whistle', 'quick', 'loud', 'gap', 'run', 'pile', 'meek' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
if ( sabotage === 'short' ) {
	VIEW.look = 60;
}
if ( sabotage === 'fast' ) {
	SPEED.start *= 1.5;
	SPEED.end *= 1.5;
}
if ( sabotage === 'flat' ) {
	SPEED.end = SPEED.start = 62;
}
if ( sabotage === 'quick' ) {
	STREAK.step = 2;
	STREAK.top = 3;
}
if ( sabotage === 'whistle' ) {
	WHISTLE.early = -1000;
}

// Seconds a sign must be readable, and seconds left to act once it is read.
const READ = 2 * REACTION;
const ACT = 0.7;
// Seconds between a junction becoming the next one and its points.
const ROOT = 2 * REACTION;
const FORK = 0.7;
const LINES = Number( args.lines ) || 60;
const NIGHTS = 200;

let failures = 0;
const kinds = new Map();
const fail = ( message ) => {
	failures++;
	const kind = message.replace( /-?\d+(\.\d+)?/g, 'N' );
	const seen = kinds.get( kind ) || { count: 0, first: message };
	seen.count++;
	kinds.set( kind, seen );
};
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( ! ok ) {
		fail( `${ label }: ${ measured }, bar ${ wanted }` );
	}
};
const median = ( list ) => ( list.length ? list.slice().sort( ( a, b ) => a - b )[ Math.floor( list.length / 2 ) ] : 0 );
const mean = ( list ) => ( list.length ? list.reduce( ( sum, value ) => sum + value, 0 ) / list.length : 0 );
const percent = ( share ) => `${ Math.round( share * 100 ) }%`;

/** Plays one night to its end. */
function play( name, seed, { night = 1, watch } = {} ) {
	const run = createRun( { seed, night, sabotage } );
	const bot = createBot( name, seed );
	let hash = 0;
	for ( let step = 0; step < 60 * 400 && ( run.phase === 'run' || run.phase === 'arriving' ); step++ ) {
		drive( bot, run );
		advance( run );
		for ( const event of run.events ) {
			hash = ( Math.imul( hash, 31 ) + event.type.length * 7 + ( event.id ?? 0 ) * 13 + ( event.lever ?? 0 ) + Math.round( run.time * 60 ) ) | 0;
			watch?.( event, run );
		}
		run.events.length = 0;
	}
	return { run, hash };
}

console.log( `Night train fairness check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

// 1. Determinism.
console.log( '\n1. The same seed gives the same night' );
{
	let same = 0;
	const hashes = new Set();
	for ( let seed = 1; seed <= 20; seed++ ) {
		const first = play( 'average', seed );
		const second = play( 'average', seed );
		same += first.hash === second.hash && score( first.run ) === score( second.run ) && first.run.time === second.run.time ? 1 : 0;
		hashes.add( first.hash );
	}
	bar( same === 20, 'nights that replay exactly', `${ same } of 20`, '20 of 20' );
	bar( hashes.size >= 19, 'different seeds give different nights', `${ hashes.size } of 20 distinct`, 'at least 19' );
}

/** What stands on a branch, read from the rails and not from the sign. */
function truth( rail ) {
	const station = rail.items.find( ( item ) => item.type === 'station' );
	let icon = 'plain';
	if ( rail.end.type === 'buffer' || rail.items.some( ( item ) => item.type === 'buffer' ) ) {
		icon = 'buffer';
	} else if ( station ) {
		icon = 'station';
	} else if ( rail.items.some( ( item ) => item.type === 'coal' ) ) {
		icon = 'coal';
	} else if ( rail.items.some( ( item ) => item.type === 'crossing' ) ) {
		icon = 'crossing';
	}
	const pips = station ? CROWDS.findIndex( ( range ) => range && station.crowd >= range[ 0 ] && station.crowd <= range[ 1 ] ) : 0;
	return { icon, pips, fork: rail.end.type === 'junction' };
}

/** The fastest the train can be going at a place on the line. */
const fastest = ( track, s ) => cruise( s / track.length, track.night );

/** Seconds at full speed to run from one place to another. */
function seconds( track, from, to ) {
	let total = 0;
	for ( let s = from; s < to; s += 2 ) {
		total += Math.min( 2, to - s ) / fastest( track, s );
	}
	return total;
}

/** Whether a place on the line is inside a tunnel. */
const inTunnel = ( track, s ) => track.tunnels.some( ( tunnel ) => s >= tunnel.s0 && s <= tunnel.s1 );

/**
 * How long a junction's signs can be read, and how long is left to act.
 *
 * @return {{read: number, act: number}} Seconds at full speed.
 */
function sight( track, junction ) {
	const from = Math.max( 0, junction.gantryAt - VIEW.look );
	let read = 0;
	let first = null;
	// Signs that stand inside a tunnel are under the hill, and cannot be read at all.
	const hidden = inTunnel( track, junction.gantryAt );
	for ( let s = from; s < junction.gantryAt && s < junction.at; s += 1 ) {
		if ( ! hidden && ! inTunnel( track, s ) ) {
			read += 1 / fastest( track, s );
			first ??= s;
		}
	}
	return { read, act: first === null ? 0 : seconds( track, first, junction.at ) - REACTION };
}

/** The routes through a junction: what each earns and how many buffers it passes beside. */
function routes( junction ) {
	const list = [];
	const exposed = junction.branches.some( ( rail ) => rail.end.type === 'buffer' ) ? 1 : 0;
	for ( const rail of junction.branches ) {
		if ( rail.end.type === 'buffer' ) {
			continue;
		}
		const here = rail.items.reduce( ( sum, item ) => sum + ( item.crowd || 0 ), 0 );
		if ( rail.end.type === 'junction' ) {
			for ( const route of routes( rail.end.junction ) ) {
				list.push( { crowd: here + route.crowd, buffers: exposed + route.buffers } );
			}
		} else {
			list.push( { crowd: here, buffers: exposed } );
		}
	}
	return list;
}

// 2 to 5, 7 to 9: the line itself.
function structure( nights, label ) {
	const worst = { read: Infinity, act: Infinity, root: Infinity, fork: Infinity, wide: 0 };
	const totals = { junctions: 0, lines: 0, greedy: 0, roots: 0, tunnels: Infinity, threes: Infinity, coal: Infinity, crossings: Infinity, blocks: [], forkRun: 0, noMiddle: 0 };
	let unsafe = 0;
	let lies = 0;
	let firstBuffers = 0;
	const lesson = { first: [], third: [], firstBuffer: [] };
	const shape = { early: [], late: [], length: [] };
	// The earliest and latest any line has its first tunnel, as a share of the line.
	const firstTunnel = [ Infinity, -Infinity ];
	for ( const night of nights ) {
		for ( let seed = 1; seed <= LINES; seed++ ) {
			const track = createNight( { seed, night, sabotage } );
			totals.lines++;
			// The longest run of junctions whose rich branch forks onto a buffer, and whether a tunnel comes soon after the middle.
			let streak = 0;
			for ( const block of track.blocks ) {
				const buffered = block.junctions.slice( 1 ).some( ( fork ) => fork.branches.some( ( rail ) => rail.end.type === 'buffer' ) );
				streak = buffered ? streak + 1 : 0;
				totals.forkRun = Math.max( totals.forkRun, streak );
			}
			totals.noMiddle += track.tunnels.some( ( tunnel ) => tunnel.s0 >= 0.55 * track.length && tunnel.s0 <= 0.7 * track.length ) ? 0 : 1;
			const mouth = track.tunnels.length ? track.tunnels[ 0 ].s0 / track.length : 2;
			firstTunnel[ 0 ] = Math.min( firstTunnel[ 0 ], mouth );
			firstTunnel[ 1 ] = Math.max( firstTunnel[ 1 ], mouth );
			totals.blocks.push( track.blocks.length );
			totals.tunnels = Math.min( totals.tunnels, track.tunnels.length );
			totals.threes = Math.min( totals.threes, track.junctions.filter( ( junction ) => junction.branches.length === 3 ).length );
			totals.coal = Math.min( totals.coal, track.pieces.filter( ( rail ) => rail.kind === 'coal' ).length );
			totals.crossings = Math.min( totals.crossings, track.pieces.filter( ( rail ) => rail.kind === 'crossing' ).length );
			let last = null;
			for ( const junction of track.junctions ) {
				totals.junctions++;
				if ( ! junction.branches.some( survivable ) ) {
					unsafe++;
					fail( `${ label } seed ${ seed } night ${ night }: junction ${ junction.id } has no branch that can be lived through` );
				}
				junction.branches.forEach( ( rail, way ) => {
					const real = truth( rail );
					const shown = junction.signs[ way ];
					if ( real.icon !== shown.icon || real.pips !== shown.pips || real.fork !== shown.fork ) {
						lies++;
						fail( `${ label } seed ${ seed } night ${ night }: junction ${ junction.id } branch ${ way } shows ${ shown.icon } ${ shown.pips } but holds ${ real.icon } ${ real.pips }` );
					}
					for ( let s = rail.s0; s <= rail.s1; s += 4 ) {
						worst.wide = Math.max( worst.wide, Math.abs( pieceX( rail, s ) ) );
					}
				} );
				const seen = sight( track, junction );
				worst.read = Math.min( worst.read, seen.read );
				worst.act = Math.min( worst.act, seen.act );
				if ( seen.read < READ ) {
					fail( `${ label } seed ${ seed } night ${ night }: junction ${ junction.id } signs readable for ${ seen.read.toFixed( 2 ) } s` );
				}
				// From becoming the next junction to its points. On the main line the
				// junction before is the last one of the block behind, by any route.
				const before = junction.root ? last : junction.parent;
				const open = seconds( track, before ? before.at : 0, junction.at );
				if ( junction.root ) {
					worst.root = Math.min( worst.root, open );
					totals.roots++;
					if ( junction.block > 2 ) {
						const ways = routes( junction );
						const calm = Math.min( ...ways.map( ( route ) => route.buffers ) );
						const rich = ways.reduce( ( best, route ) => ( route.crowd > best.crowd ? route : best ), ways[ 0 ] || { crowd: 0, buffers: 0 } );
						const modest = Math.max( ...ways.filter( ( route ) => route.buffers === calm ).map( ( route ) => route.crowd ), 0 );
						if ( ways.length && rich.buffers > calm && rich.crowd > modest ) {
							totals.greedy++;
						}
					}
				} else {
					worst.fork = Math.min( worst.fork, open );
				}
				if ( junction.root ) {
					// The last junction of this block, by the furthest route.
					last = track.blocks[ junction.block ].junctions.reduce( ( far, each ) => ( each.at > far.at ? each : far ) );
				}
			}
			firstBuffers += track.junctions[ 0 ].branches.some( ( rail ) => rail.end.type === 'buffer' ) ? 1 : 0;
			const roots = track.junctions.filter( ( junction ) => junction.root );
			lesson.first.push( seconds( track, 0, roots[ 0 ].at ) );
			lesson.third.push( seconds( track, 0, roots[ 2 ].at ) );
			const half = track.length / 2;
			const hard = ( block ) => ( block.junctions.length > 1 || block.junctions[ 0 ].branches.length === 3 || block.tunnel ? 1 : 0 );
			shape.early.push( mean( track.blocks.filter( ( block ) => block.s0 < half ).map( hard ) ) );
			shape.late.push( mean( track.blocks.filter( ( block ) => block.s0 >= half ).map( hard ) ) );
			shape.length.push( seconds( track, 0, track.length ) );
		}
	}
	return { worst, totals, unsafe, lies, firstBuffers, lesson, shape, firstTunnel };
}

const first = structure( [ 1 ], 'night 1' );
console.log( `\n2. Every junction has a safe branch (${ first.totals.junctions } junctions on ${ first.totals.lines } lines)` );
bar( first.unsafe === 0, 'junctions with no branch that can be lived through', first.unsafe, '0' );
bar( first.firstBuffers === 0, 'first junctions with a buffer', first.firstBuffers, '0' );

console.log( '\n3. Every sign is true' );
bar( first.lies === 0, 'signs that do not match their branch', first.lies, '0' );

console.log( `\n4. Every sign can be read in time (view ${ VIEW.look } px, reaction ${ REACTION } s)` );
bar( first.worst.read >= READ, 'shortest time a sign is readable, at full speed', `${ first.worst.read.toFixed( 2 ) } s`, `at least ${ READ } s` );
bar( first.worst.act >= ACT, 'shortest time left to act after a reaction', `${ first.worst.act.toFixed( 2 ) } s`, `at least ${ ACT } s` );
bar( first.worst.wide <= 72, 'furthest a rail strays from the middle', `${ first.worst.wide.toFixed( 0 ) } px`, 'at most 72 px, to fit a 180 px screen' );

console.log( '\n5. Every junction can be set in time' );
bar( first.worst.root >= ROOT, 'shortest time a main line junction is the next one', `${ first.worst.root.toFixed( 2 ) } s`, `at least ${ ROOT } s` );
bar( first.worst.fork >= FORK, 'shortest time a fork is the next one', `${ first.worst.fork.toFixed( 2 ) } s`, `at least ${ FORK } s` );

// 6 and 10 to 12: nights played.
const NAMES = [ 'never', 'sloppy', 'average', 'sharp', 'careful', 'greedy', 'steady', 'bold', 'dry' ];
const table = {};
for ( const name of NAMES ) {
	const row = { name, done: 0, scores: [], finished: [], arrive: [], crash: [], onTime: 0, late: 0, windows: [], whistles: 0, crossings: 0, cools: 0, graced: 0, top: [], long: 0, moving: 0, drops: [] };
	for ( let seed = 1; seed <= NIGHTS; seed++ ) {
		// When the multiplier first reached its top, when it last changed, and how often it fell a step.
		const streak = { top: null, last: 0, drops: 0 };
		const { run } = play( name, seed, {
			watch( event, now ) {
				row.cools += event.type === 'cool' ? 1 : 0;
				if ( event.type === 'streak' || ( event.type === 'cool' && event.times < event.from ) ) {
					streak.last = now.time;
					streak.drops += event.type === 'cool' ? 1 : 0;
					if ( event.times === STREAK.top ) {
						streak.top ??= now.time;
					}
				}
			},
		} );
		if ( streak.top !== null ) {
			row.top.push( streak.top );
		}
		if ( run.time >= 90 ) {
			row.long++;
			row.moving += streak.last >= 60 ? 1 : 0;
			row.drops.push( streak.drops );
		}
		row.scores.push( score( run ) );
		row.windows.push( litWindows( run.passengers ) );
		row.whistles += run.stats.whistles;
		row.crossings += run.stats.crossings;
		row.graced += run.stats.late;
		if ( run.phase === 'arrived' ) {
			row.done++;
			row.finished.push( score( run ) );
			row.arrive.push( run.time );
			row.onTime += run.onTime ? 1 : 0;
			row.late += run.onTime ? 0 : 1;
		} else {
			row.crash.push( run.time );
		}
	}
	table[ name ] = row;
}

console.log( `\n   ${ NIGHTS } nights each, night 1` );
console.log( '   player    terminus  median  finishers  arrive   on time  crash at  windows' );
for ( const row of Object.values( table ) ) {
	console.log(
		`   ${ row.name.padEnd( 9 ) } ${ percent( row.done / NIGHTS ).padStart( 7 ) } ${ String( median( row.scores ) ).padStart( 7 ) } ${ String( Math.round( mean( row.finished ) ) ).padStart( 10 ) } ${ ( row.arrive.length ? median( row.arrive ).toFixed( 0 ) + ' s' : '-' ).padStart( 7 ) } ${ ( row.done ? percent( row.onTime / row.done ) : '-' ).padStart( 8 ) } ${ ( row.crash.length ? median( row.crash ).toFixed( 0 ) + ' s' : '-' ).padStart( 9 ) } ${ String( median( row.windows ) ).padStart( 5 ) }/${ WINDOWS }`
	);
}
const rate = ( name ) => table[ name ].done / NIGHTS;

console.log( `\n6. No forced loss (a steady ${ REACTION } s reaction, no mistakes, halves only)` );
bar( table.steady.done === NIGHTS, 'steady, taking no risks, reaches the terminus', `${ table.steady.done } of ${ NIGHTS }`, `${ NIGHTS } of ${ NIGHTS }` );
bar( table.bold.done === NIGHTS, 'steady, taking every rich branch, reaches the terminus', `${ table.bold.done } of ${ NIGHTS }`, `${ NIGHTS } of ${ NIGHTS }` );

console.log( '\n7. The first 20 seconds teach' );
bar( Math.max( ...first.lesson.first ) <= 8 && Math.min( ...first.lesson.first ) >= 3, 'the first junction comes at', `${ Math.min( ...first.lesson.first ).toFixed( 1 ) } to ${ Math.max( ...first.lesson.first ).toFixed( 1 ) } s`, '3 to 8 s' );
bar( Math.max( ...first.lesson.third ) <= 20, 'the third junction comes by', `${ Math.max( ...first.lesson.third ).toFixed( 1 ) } s`, '20 s' );

console.log( '\n8. A night is about three minutes, and it builds' );
bar( Math.min( ...first.shape.length ) >= 160 && Math.max( ...first.shape.length ) <= 185, 'a night at full steam, before braking', `${ Math.min( ...first.shape.length ).toFixed( 0 ) } to ${ Math.max( ...first.shape.length ).toFixed( 0 ) } s`, '160 to 185 s' );
bar( median( table.steady.arrive ) >= 165 && median( table.steady.arrive ) <= 190, 'a steady player arrives after', `${ median( table.steady.arrive ).toFixed( 0 ) } s`, '165 to 190 s' );
bar( SPEED.end / SPEED.start >= 1.5, 'top speed over starting speed', ( SPEED.end / SPEED.start ).toFixed( 2 ), 'at least 1.5' );
bar( mean( first.shape.late ) >= mean( first.shape.early ) + 0.15, 'junctions with a fork, three ways or a tunnel, first half and second', `${ percent( mean( first.shape.early ) ) } then ${ percent( mean( first.shape.late ) ) }`, 'at least 15 points more in the second half' );
bar( first.totals.tunnels >= 2, 'fewest tunnels in a night', first.totals.tunnels, 'at least 2' );
bar( first.firstTunnel[ 0 ] >= 0.35 && first.firstTunnel[ 1 ] <= 0.45, 'the first tunnel comes', `${ percent( first.firstTunnel[ 0 ] ) } to ${ percent( first.firstTunnel[ 1 ] ) } of the way`, '35% to 45%' );
bar( first.totals.noMiddle === 0, 'nights with no tunnel between 55% and 70% of the way', first.totals.noMiddle, '0' );
bar( first.totals.forkRun <= 2, 'most forks onto a buffer in a row', first.totals.forkRun, 'at most 2' );
bar( first.totals.threes >= 2, 'fewest three way junctions in a night', first.totals.threes, 'at least 2' );
bar( first.totals.crossings >= 1, 'fewest level crossings in a night', first.totals.crossings, 'at least 1' );

console.log( '\n9. Greed is a real choice' );
{
	const share = first.totals.greedy / ( first.totals.roots - first.totals.lines * 3 );
	bar( share >= 0.5, 'junctions after the lesson where the richest branch passes a buffer the modest one avoids', percent( share ), 'at least 50%' );
}

console.log( '\n10. Players come out apart' );
bar( table.never.done === 0 && Math.max( ...table.never.crash ) <= 30, 'never tapping ends', `${ table.never.done } at the terminus, last crash at ${ Math.max( 0, ...table.never.crash ).toFixed( 0 ) } s`, 'none at the terminus, all inside 30 s' );
bar( rate( 'sloppy' ) <= 0.25, 'sloppy reaches the terminus', percent( rate( 'sloppy' ) ), 'at most 25%' );
bar( median( table.sloppy.crash ) >= 30, 'sloppy lasts', `${ median( table.sloppy.crash ).toFixed( 0 ) } s to the median crash`, 'at least 30 s' );
bar( rate( 'average' ) >= 0.5 && rate( 'average' ) <= 0.85, 'average reaches the terminus', percent( rate( 'average' ) ), '50% to 85%' );
bar( rate( 'sharp' ) >= 0.9, 'sharp reaches the terminus', percent( rate( 'sharp' ) ), 'at least 90%' );
bar( median( table.sharp.scores ) >= 1.3 * median( table.average.scores ), 'sharp over average, median passengers', ( median( table.sharp.scores ) / Math.max( 1, median( table.average.scores ) ) ).toFixed( 2 ), 'at least 1.3' );
bar( median( table.average.scores ) >= 1.3 * median( table.sloppy.scores ), 'average over sloppy, median passengers', ( median( table.average.scores ) / Math.max( 1, median( table.sloppy.scores ) ) ).toFixed( 2 ), 'at least 1.3' );
bar( median( table.sloppy.scores ) > median( table.never.scores ), 'sloppy over never, median passengers', `${ median( table.sloppy.scores ) } over ${ median( table.never.scores ) }`, 'more' );
bar( median( table.average.windows ) >= WINDOWS * 0.5 && median( table.sharp.windows ) > median( table.average.windows ) && median( table.sloppy.windows ) < median( table.average.windows ), 'windows lit by the median sloppy, average and sharp night', `${ median( table.sloppy.windows ) }, ${ median( table.average.windows ) }, ${ median( table.sharp.windows ) } of ${ WINDOWS }`, 'rising, average at least half' );

console.log( '\n11. Greed pays and greed risks (average hands)' );
bar( rate( 'careful' ) >= 0.85, 'taking no risks reaches the terminus', percent( rate( 'careful' ) ), 'at least 85%' );
bar( mean( table.greedy.finished ) >= 1.5 * mean( table.careful.finished ), 'every rich branch over none, passengers at the terminus', ( mean( table.greedy.finished ) / Math.max( 1, mean( table.careful.finished ) ) ).toFixed( 2 ), 'at least 1.5' );
bar( rate( 'careful' ) - rate( 'greedy' ) >= 0.1, 'crashes, every rich branch against none', `${ percent( 1 - rate( 'greedy' ) ) } against ${ percent( 1 - rate( 'careful' ) ) }`, 'at least 10 points more' );
bar( mean( table.greedy.scores ) > mean( table.careful.scores ), 'every rich branch over none, mean passengers, crashes counted', `${ Math.round( mean( table.greedy.scores ) ) } over ${ Math.round( mean( table.careful.scores ) ) }`, 'more' );

console.log( '\n12. Steam matters' );
bar( table.steady.onTime === table.steady.done && table.steady.done > 0, 'a steady player who coals arrives before sunrise', `${ table.steady.onTime } of ${ table.steady.done }`, 'every time' );
bar( table.dry.done > 0 && table.dry.late / Math.max( 1, table.dry.done ) >= 0.9, 'one who never coals arrives after it', percent( table.dry.late / Math.max( 1, table.dry.done ) ), 'at least 90%' );
bar( first.totals.coal >= 4, 'fewest coal sidings in a night', first.totals.coal, 'at least 4' );

console.log( '\n13. The whistle and the streak' );
{
	// The same crossing, chosen early and chosen at the last moment.
	let early = 0;
	let late = 0;
	let tried = 0;
	for ( let seed = 1; seed <= 40 && tried < 20; seed++ ) {
		const probe = createNight( { seed, sabotage } );
		const junction = probe.junctions.find( ( each ) => each.root && each.block > 2 && each.branches.some( ( rail ) => rail.kind === 'crossing' ) && ! each.branches.some( ( rail ) => rail.end.type === 'buffer' ) );
		if ( ! junction ) {
			continue;
		}
		tried++;
		const way = junction.branches.findIndex( ( rail ) => rail.kind === 'crossing' );
		for ( const when of [ 'early', 'late' ] ) {
			const run = createRun( { seed, sabotage } );
			const target = run.track.junctions[ junction.id ];
			// Start on another branch, so that choosing the crossing is a choice.
			target.lever = way === 0 ? 1 : 0;
			let blew = false;
			for ( let step = 0; step < 60 * 200 && run.phase === 'run' && ! target.passed; step++ ) {
				const gap = target.at - run.s;
				// Until then, the points are simply laid for a quiet branch.
				if ( run.next && run.next !== target ) {
					const quiet = run.next.branches.findIndex( ( rail ) => survivable( rail ) && rail.end.type !== 'junction' );
					run.next.lever = quiet < 0 ? run.next.lever : quiet;
				}
				if ( target.lever !== way && run.next === target && ( when === 'early' ? gap < 150 : gap < 20 ) ) {
					while ( target.lever !== way ) {
						tapSide( run, Math.sign( way - target.lever ) );
					}
				}
				advance( run );
			}
			// Only this junction's own crossing counts: not one further up the line, nor one already passed.
			run.events.length = 0;
			for ( let step = 0; step < 60 * 6 && run.piece.from === target; step++ ) {
				advance( run );
				blew ||= run.events.some( ( event ) => event.type === 'whistle' );
			}
			if ( when === 'early' ) {
				early += blew ? 1 : 0;
			} else {
				late += blew ? 1 : 0;
			}
		}
	}
	bar( tried >= 10 && early === tried, 'crossings chosen early that whistle', `${ early } of ${ tried }`, 'all' );
	bar( late === 0, 'crossings chosen at the last moment that whistle', `${ late } of ${ tried }`, 'none' );
	bar( table.careful.cools > 0 && table.sharp.cools < table.careful.cools, 'streaks cooled, careful against sharp', `${ table.careful.cools } against ${ table.sharp.cools }`, 'careful more, and some' );
	// The streak has to stay alive through the middle of the night, not top out in the first half minute.
	for ( const name of [ 'average', 'sharp' ] ) {
		const row = table[ name ];
		console.log( `   ${ name }: reaches x${ STREAK.top } on ${ percent( row.top.length / NIGHTS ) } of nights, first at a median of ${ median( row.top ).toFixed( 0 ) } s (earliest ${ Math.min( ...row.top, Infinity ).toFixed( 0 ) } s); the multiplier falls a step ${ mean( row.drops ).toFixed( 1 ) } times a night` );
	}
	bar( median( table.sharp.top ) >= 60 && median( table.sharp.top ) <= 120 && table.sharp.top.length >= NIGHTS * 0.5, `sharp first reaches x${ STREAK.top }`, `at a median of ${ median( table.sharp.top ).toFixed( 0 ) } s, on ${ percent( table.sharp.top.length / NIGHTS ) } of nights`, 'between 60 and 120 s, on at least half' );
	bar( Math.min( ...table.sharp.top, ...table.average.top, Infinity ) >= 40, `earliest anyone reaches x${ STREAK.top }`, `${ Math.min( ...table.sharp.top, ...table.average.top, Infinity ).toFixed( 0 ) } s`, 'not before 40 s' );
	bar( table.average.moving / Math.max( 1, table.average.long ) >= 0.9, 'average nights of 90 s or more whose multiplier still changed after 60 s', percent( table.average.moving / Math.max( 1, table.average.long ) ), 'at least 90%' );
	bar( mean( table.average.drops ) >= 1, 'times an average night loses a step of its multiplier', mean( table.average.drops ).toFixed( 1 ), 'at least 1' );
}

console.log( '\n14. Later nights are as fair as the first' );
{
	const later = structure( [ 2, 3, 4, 5, 8 ], 'later' );
	bar( later.unsafe === 0 && later.lies === 0, 'junctions with no safe branch, and false signs', `${ later.unsafe } and ${ later.lies }`, '0 and 0' );
	bar( later.worst.read >= READ, 'shortest time a sign is readable', `${ later.worst.read.toFixed( 2 ) } s`, `at least ${ READ } s` );
	bar( later.worst.act >= ACT, 'shortest time left to act after a reaction', `${ later.worst.act.toFixed( 2 ) } s`, `at least ${ ACT } s` );
	bar( later.worst.root >= ROOT && later.worst.fork >= FORK, 'shortest time to set a main line junction and a fork', `${ later.worst.root.toFixed( 2 ) } s and ${ later.worst.fork.toFixed( 2 ) } s`, `at least ${ ROOT } s and ${ FORK } s` );
	let steady = 0;
	let bold = 0;
	let nights = 0;
	let carried = true;
	for ( let seed = 1; seed <= 40; seed++ ) {
		for ( const night of [ 2, 4, 7 ] ) {
			nights++;
			steady += play( 'steady', seed, { night } ).run.phase === 'arrived' ? 1 : 0;
			bold += play( 'bold', seed, { night } ).run.phase === 'arrived' ? 1 : 0;
		}
		// The night after keeps what was delivered.
		const { run } = play( 'steady', seed );
		if ( run.phase === 'arrived' ) {
			const next = nextNight( run );
			carried &&= score( next ) === score( run ) && next.night === 2 && next.passengers === 0 && next.steam === 1;
		}
	}
	bar( steady === nights && bold === nights, 'steady and bold reach the terminus on nights 2, 4 and 7', `${ steady } and ${ bold } of ${ nights }`, 'all' );
	bar( carried, 'the next night keeps the passengers delivered', carried ? 'yes' : 'no', 'yes' );
	bar( nightPace( 50 ) <= SPEED.nightCap, 'pace of night 50', nightPace( 50 ).toFixed( 2 ), `at most ${ SPEED.nightCap }` );
}

console.log( '\n15. Nothing throws, nothing sticks' );
{
	let clean = 0;
	for ( let seed = 1; seed <= 60; seed++ ) {
		const run = createRun( { seed, night: 1 + ( seed % 4 ), sabotage } );
		let state = seed * 7919;
		const roll = () => {
			state = ( Math.imul( state, 1103515245 ) + 12345 ) | 0;
			return ( ( state >>> 8 ) & 0xffff ) / 0x10000;
		};
		const wild = [ NaN, Infinity, -1, 0, 2, 999, undefined, null, 'left', 1e9 ];
		try {
			let ok = true;
			for ( let step = 0; step < 60 * 400 && ( run.phase === 'run' || run.phase === 'arriving' ); step++ ) {
				const dice = roll();
				if ( dice < 0.05 ) {
					tapSide( run, roll() < 0.1 ? wild[ Math.floor( roll() * wild.length ) ] : roll() < 0.5 ? -1 : 1 );
				} else if ( dice < 0.08 ) {
					tapJunction( run, roll() < 0.2 ? wild[ Math.floor( roll() * wild.length ) ] : Math.floor( roll() * run.track.junctions.length ) );
				}
				// Halfway through, play it safe, so that some of these nights run to the end.
				if ( seed % 2 && run.next && ! survivable( run.next.branches[ run.next.lever ] ) ) {
					run.next.lever = run.next.branches.findIndex( survivable );
				}
				advance( run );
				run.events.length = 0;
				ok &&= Number.isFinite( run.s ) && Number.isFinite( run.speed ) && Number.isFinite( score( run ) ) && run.steam >= 0 && run.steam <= 1 && run.track.junctions.every( ( junction ) => Number.isInteger( junction.lever ) && junction.lever >= 0 && junction.lever < junction.branches.length );
			}
			const ended = run.phase === 'crashed' || run.phase === 'arrived';
			clean += ok && ended ? 1 : 0;
			if ( ! ok || ! ended ) {
				fail( `fuzz seed ${ seed }: ${ ok ? 'the night never ended' : 'a number went bad' } (phase ${ run.phase })` );
			}
		} catch ( error ) {
			fail( `fuzz seed ${ seed }: threw ${ error.message }` );
		}
	}
	bar( clean === 60, 'nights of wild taps that ran clean to an end', `${ clean } of 60`, '60 of 60' );
}

console.log( '\n16. Sound is quiet' );
{
	if ( sabotage === 'loud' ) {
		// The first clunk: two notes at full volume at the same instant.
		SOUNDS.clunk = [ [ 98, { duration: 0.06, volume: 0.05 } ], [ 62, { wave: 'sine', duration: 0.09, volume: 0.05 } ] ];
	}
	const loudest = Object.entries( SOUNDS ).map( ( [ name, notes ] ) => [ name, peak( notes ) ] ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] )[ 0 ];
	bar( loudest[ 1 ] <= 0.05 + 1e-9, 'loudest any sound gets, every note of it added up', `${ loudest[ 1 ].toFixed( 3 ) } (${ loudest[ 0 ] })`, 'at most 0.05' );
	// Any two sounds landing together, a moment apart, and then long runs of them at random.
	if ( sabotage === 'pile' ) {
		MIX.duck = false;
	}
	if ( sabotage === 'meek' ) {
		MIX.first = [];
	}
	const names = Object.keys( SOUNDS );
	let worst = [ 0, '' ];
	// The least of itself the lever is ever played at: 0 if it is left out.
	let lever = 1;
	const heard = ( mixer, label ) => {
		const most = peak( mixer.notes );
		if ( most > worst[ 0 ] ) {
			worst = [ most, label ];
		}
	};
	const add = ( mixer, name, now ) => {
		const fitted = mixer.add( SOUNDS[ name ], now, MIX.first.includes( name ) );
		if ( name === 'clunk' ) {
			lever = Math.min( lever, fitted.notes.length ? fitted.notes[ 0 ][ 1 ].volume / SOUNDS.clunk[ 0 ][ 1 ].volume : 0 );
		}
		return fitted.notes.length;
	};
	for ( const one of names ) {
		for ( const two of names ) {
			for ( const apart of [ 0, 0.004, 0.01, 0.03, 0.06, 0.1, 0.2 ] ) {
				const mixer = createMixer();
				add( mixer, one, 0 );
				add( mixer, two, apart );
				heard( mixer, `${ two } ${ apart } s after ${ one }` );
			}
		}
	}
	let dice = 12345;
	const roll = () => {
		dice = ( Math.imul( dice, 1103515245 ) + 12345 ) | 0;
		return ( ( dice >>> 8 ) & 0xffff ) / 0x10000;
	};
	let dropped = 0;
	let asked = 0;
	for ( let burst = 0; burst < 300; burst++ ) {
		const mixer = createMixer();
		let now = 0;
		for ( let count = 0; count < 6; count++ ) {
			now += roll() * 0.08;
			asked++;
			// Every other sound in a burst is the lever, as when a player is tapping through it.
			dropped += add( mixer, count % 2 ? 'clunk' : names[ Math.floor( roll() * names.length ) ], now ) ? 0 : 1;
			heard( mixer, 'six sounds inside half a second' );
		}
	}
	bar( worst[ 0 ] <= MIX.limit + 1e-9, 'loudest any sounds get when they overlap', `${ worst[ 0 ].toFixed( 3 ) } (${ worst[ 1 ] })`, `at most ${ MIX.limit }` );
	bar( lever >= 0.5, 'least of itself the lever is ever played at, under anything', lever.toFixed( 2 ), 'at least 0.5, never left out' );
	// The chime at Play, and a lever thrown the same instant.
	let chime = 0;
	for ( const apart of [ 0, 0.002, 0.01, 0.03, 0.06, 0.09, 0.12 ] ) {
		const mixer = createMixer();
		add( mixer, 'start', 0 );
		add( mixer, 'clunk', apart );
		chime = Math.max( chime, peak( mixer.notes ) );
	}
	bar( chime <= MIX.limit + 1e-9, 'the chime at Play with a lever thrown over it', chime.toFixed( 3 ), `at most ${ MIX.limit }` );
	console.log( `   in bursts of six sounds inside half a second, half of them the lever, ${ percent( dropped / asked ) } were left out to keep to the limit` );
	const waves = Object.values( SOUNDS ).flat().filter( ( [ , options ] ) => ! [ 'sine', 'triangle', undefined ].includes( options.wave ) ).length;
	bar( waves === 0, 'notes that are not sine or triangle waves', waves, '0' );
	const highest = ( name ) => Math.max( ...SOUNDS[ name ].map( ( [ frequency ] ) => frequency ) );
	bar( highest( 'clunk' ) >= 400 && highest( 'crash' ) >= 200, 'highest note in the clunk and in the crash, for a phone speaker', `${ highest( 'clunk' ) } Hz and ${ highest( 'crash' ) } Hz`, 'at least 400 Hz and 200 Hz' );
}

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } failures of ${ kinds.size } kinds` );
	for ( const [ kind, seen ] of [ ...kinds ].sort( ( a, b ) => b[ 1 ].count - a[ 1 ].count ) ) {
		console.log( `  ${ String( seen.count ).padStart( 4 ) } x  ${ kind }` );
		console.log( `          first: ${ seen.first }` );
	}
	process.exit( 1 );
}
console.log( 'All checks passed.' );
