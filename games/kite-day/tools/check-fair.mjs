/**
 * Flies whole afternoons of Kite day headless, many times, and checks that
 * every hazard can be got out of the way of from what the screen showed,
 * that every ring can be flown to, and that afternoons come out the shape
 * they should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/kite-day/tools/check-fair.mjs
 *
 * It lays out real afternoons (plan.js), runs the real simulation (sim.js)
 * and flies it with players made of numbers (bot.js), seeded as the page
 * seeds them, so a failing day can be watched: open
 * ?debug=1&seed=N&autoplay=1&bot=NAME. Each bar says "(set first)" if it
 * was chosen for what a fair afternoon needs before anything was measured,
 * and "(set after)" if a first table of the bots had been seen by then.
 *
 *   1. The same seed and the same player give the same afternoon.
 *   2. Everything that can hurt is announced: a gust a second before its
 *      front sets off, a lull a second and a half before the wind drops, a
 *      bird 1.2 s before it is in the sky, a strike 1.2 s before it lands,
 *      a rival kite a second and a half before it comes in, and slowly.
 *      Nothing new begins within three seconds of a change of part, no
 *      bird is in flight while the wind is down, and the first seconds
 *      have nothing in them but the trees.
 *   3. There is room to get away. For every flight of birds and every
 *      strike, the time left after an ordinary half second's reaction is
 *      at least 1.2 times what the kite needs to get clear from the worst
 *      place it could be. A rival moves at under half the kite's pace. A
 *      player with ordinary reactions who thinks of nothing but the kite
 *      almost never loses a heart.
 *   4. Every chain of rings can be flown in one pass: a player who fumbles
 *      nothing, in a sky with only the wind in it, sweeps every one, ring
 *      after ring in the order they lie. Nearly every afternoon flown to
 *      the end gets its last long chain, six or seven rings, in the last
 *      light, where every ring is worth twice as much.
 *   5. Every ring can be held on, in the wind there is where it is for as
 *      long as it lasts: the aim that keeps the kite on it is inside the
 *      sky and the line is long enough. No ring is dealt on the side of
 *      the sky a rival kite is in.
 *   6. Every lull can be flown through by reeling in, from high, from
 *      low and from the shortest line, and a kite that is left alone comes
 *      down. The rings wait while the wind is down.
 *   7. An afternoon that is not cut short is three minutes.
 *   8. A player who never touches the screen loses, and so does one who
 *      steers and never reels.
 *   9. Players come out apart: sloppy, average, sharp, in that order and
 *      clearly, in score and in hearts.
 *  10. Flying high pays more and risks more: the wind is stronger up
 *      there, a ring is worth four times one at the bottom, a player
 *      who keeps low is dealt rings at their own height, the day's last
 *      long chain among them, and let off the ones they never go near, and the bold
 *      player scores clearly more than the timid one and loses more hearts.
 *  11. It gets harder: stronger and more frequent gusts, more birds, storm
 *      clouds only late, and the average player is hit more in each part.
 *      The birds go home and the clouds hold their fire for the last light,
 *      so sunset is counted over the time before it.
 *  12. A mistake stings and no more: a hit costs one heart and the streak
 *      and cannot be followed by another at once; a missed set takes the
 *      multiplier down one step; one hit in the middle of a good afternoon
 *      leaves at least 70% of the score.
 *  13. The first seconds teach and forgive: three single, big, patient
 *      rings near where the kite starts, almost nobody hurt in the first
 *      25 s, and on every day one early hit costs nothing.
 *  14. No two afternoons follow the same script.
 *  15. The multiplier steps up every six, as far as four in the first
 *      part of the day, five in the second and eight at sunset. The tail
 *      grows with every ring and ribbon since the last hit, on past where
 *      the multiplier stops; a miss costs it nothing and a hit halves it.
 *      Three hearts, and each one brought home at sundown is worth a
 *      tenth of the score again.
 *  16. Nothing throws and nothing leaves the sky, whatever the hand does.
 *  17. No sound is louder than 0.05 with all its notes added up, nor are
 *      any sounds that overlap, through whole afternoons with the music
 *      on. A ring's chime is always played whole and climbs through a
 *      chain. All are sine or triangle waves, none longer than 1.2 s, and
 *      with the music off most of the afternoon is silent: nothing drones.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=dice       the afternoon is not made from the seed alone     (1)
 *   --break=echo       the first ring after a hit pays at the old multiplier (12)
 *   --break=grudge     a ring a cloud takes costs the clean sweep        (12)
 *   --break=backlog    sounds are played whatever the audio clock is doing (17)
 *   --break=wipe       a hit takes the whole streak                      (12)
 *   --break=bank       a streak is banked past the top of its part       (15)
 *   --break=dry        nine seconds between one set and the next         (7)
 *   --break=brisk      a first day leans as hard as any other            (13)
 *   --break=zephyr     the wind pushes as gently as it used to           (9, 10)
 *   --break=perch      rings are dealt on a bird's row and under clouds  (5)
 *   --break=late       a set is dealt that the sun will cut off          (7)
 *   --break=flick      one hard pull on the line counts for ever so long (6)
 *   --break=spent      reeling in through a lull gives up the line       (6)
 *   --break=pop        a kite that comes down is back up at once         (12)
 *   --break=anon       nothing remembers what the last hit was           (12)
 *   --break=swift      birds fly twice as fast                           (2)
 *   --break=stormy     storm clouds from the first minute                (2, 11)
 *   --break=grabby     a ring is flown through from anywhere at all      (4, 9)
 *   --break=handout    points come with the time, not with the rings     (9, 10)
 *   --break=cliff      a missed set costs three steps of the multiplier  (12)
 *   --break=blare      the music's bass is as loud as a hit              (17)
 *   --break=sudden     every warning is a fifth as long                  (2, 3)
 *   --break=ambush     a cloud strikes as soon as it is in the sky       (2)
 *   --break=dart       a rival kite comes in fast                        (2, 3)
 *   --break=crowd      things arrive as the day changes and in lulls     (2, 6)
 *   --break=early      birds, gusts and a lull in the first seconds      (2, 13)
 *   --break=slow       the kite answers the hand at a crawl              (3)
 *   --break=wall       a flight of birds is five high                    (3)
 *   --break=hurry      a set of rings lasts under a second               (4, 12)
 *   --break=thin       rings are four units across                       (4)
 *   --break=far        rings are dealt anywhere, out of reach included   (5)
 *   --break=gale       the wind pushes four times as hard                (5)
 *   --break=mingle     rings are dealt on a rival kite's side            (5)
 *   --break=limp       reeling in gives no lift                          (6)
 *   --break=breeze     a lull hardly drops the wind                      (6, 8)
 *   --break=long       the afternoon is five minutes                     (7)
 *   --break=endless    the sun never goes down                           (7)
 *   --break=armour     a hit costs nothing                               (8, 9, 10)
 *   --break=flat       a ring is worth the same at any height            (10)
 *   --break=level      the wind is the same at any height                (10)
 *   --break=sameday    every part of the day is like the first           (11)
 *   --break=tangle     a hit costs two hearts                            (12)
 *   --break=glass      a hit can be followed by another at once          (12)
 *   --break=harsh      a missed set puts the multiplier back to one      (12)
 *   --break=sticky     a missed set does not lower the multiplier        (12)
 *   --break=ruin       a hit takes three quarters of the score           (12)
 *   --break=lessonless the first rings are like any others               (13)
 *   --break=unspared   a day forgives nothing                            (13)
 *   --break=script     every afternoon has the same weather              (14)
 *   --break=plain      there is no multiplier                            (15)
 *   --break=bald       the tail never grows                              (15)
 *   --break=shear      a missed set cuts the tail off                    (15)
 *   --break=homeless   hearts brought home at sundown are worth nothing  (15)
 *   --break=dusk       the day's last long chain is never dealt          (4)
 *   --break=grudging   a set never gone near is charged as a miss        (10)
 *   --break=lofty      the last long chain is laid high wherever the kite is (10)
 *   --break=unmarked   no bird is ever marked before it arrives          (3)
 *   --break=stingy     a bird must all but touch to be a near miss       (3)
 *   --break=windless   no ribbon is hung in a lull                       (6)
 *   --break=kind       nine hearts                                       (15)
 *   --break=gullible   the hand may ask for anything                     (16)
 *   --break=loud       a hit is two notes at 0.05 at once                (17)
 *   --break=pile       sounds that overlap are not turned down           (17)
 *   --break=meek       a ring's chime waits its turn like any other      (17)
 *   --break=square     one sound is a square wave                        (17)
 *   --break=drone      a gust is a six second hum                        (17)
 *   --break=monotone   every ring chimes the same note                   (17)
 */

import { STEP, DAY, WORLD, AIM, LINE, KITE, PULL, WIND, RING, SCORE, BIRD, TREES, STORM, RIVAL, SPARE, TAIL, MISS, phaseAt, times, afterMiss, tailFor, band, rng } from '../rules.js';
import { PLAN, createPlan, windAt, aloft, rivalAt, stormX, birdAt } from '../plan.js';
import { ENDINGS } from '../rules.js';
import { SIM, TEST, createRun, advance, steer, struck, flyable, perched } from '../sim.js';
import { gained } from '../rules.js';
import { createBot, drive, PROFILES } from '../bot.js';
import { SOUNDS, CHIME, MIX, TUNE, GATE, chime, tuneStep, peak, level, createMixer, createGate } from '../audio.js';
import { SCORE as RUNGS, GENTLE_DAY } from '../rules.js';

const MODES = [ 'echo', 'grudge', 'backlog', 'wipe', 'bank', 'dry', 'brisk', 'zephyr', 'perch', 'late', 'flick', 'spent', 'pop', 'anon', 'handout', 'swift', 'grabby', 'stormy', 'cliff', 'blare', 'dice', 'sudden', 'ambush', 'dart', 'crowd', 'early', 'slow', 'wall', 'hurry', 'thin', 'far', 'gale', 'mingle', 'limp', 'breeze', 'long', 'endless', 'armour', 'flat', 'level', 'sameday', 'tangle', 'glass', 'harsh', 'sticky', 'ruin', 'lessonless', 'unspared', 'script', 'plain', 'bald', 'shear', 'homeless', 'dusk', 'grudging', 'lofty', 'unmarked', 'stingy', 'windless', 'kind', 'gullible', 'loud', 'pile', 'meek', 'square', 'drone', 'monotone' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
// The breaks that are a switch in the plan or in the simulation.
for ( const name of [ 'dice', 'crowd', 'early', 'script', 'stormy' ] ) {
	PLAN[ name ] = sabotage === name;
}
for ( const name of [ 'limp', 'harsh', 'sticky', 'armour', 'glass', 'hurry', 'flat', 'thin', 'far', 'endless', 'lessonless', 'crowd', 'tangle', 'ruin', 'gullible', 'mingle', 'grabby', 'handout', 'perch', 'late', 'flick', 'spent', 'anon', 'wipe', 'bank', 'dry', 'echo', 'grudge', 'shear', 'homeless', 'dusk', 'grudging', 'windless', 'lofty' ] ) {
	SIM[ name ] = sabotage === name;
}
// The rest change a number the game is tuned by.
if ( sabotage === 'unmarked' ) {
	BIRD.mark = -1;
}
if ( sabotage === 'stingy' ) {
	BIRD.near = BIRD.radius + KITE.radius;
}
if ( sabotage === 'swift' ) {
	BIRD.speed = BIRD.speed.map( ( [ least, most ] ) => [ least * 2, most * 2 ] );
}
if ( sabotage === 'cliff' ) {
	MISS.steps = 3;
}
if ( sabotage === 'blare' ) {
	TUNE.volume.bass = 0.03;
}
if ( sabotage === 'sudden' ) {
	PLAN.warn = 0.2;
}
if ( sabotage === 'ambush' ) {
	STORM.settle = -3;
}
if ( sabotage === 'dart' ) {
	RIVAL.enter = 0.5;
}
if ( sabotage === 'slow' ) {
	KITE.steer = 1.5;
	LINE.out = 12;
	LINE.in = 12;
}
if ( sabotage === 'wall' ) {
	BIRD.spread.y = 34;
}
if ( sabotage === 'gale' ) {
	KITE.wind *= 4;
}
if ( sabotage === 'breeze' ) {
	WIND.lull.left = 0.9;
}
if ( sabotage === 'long' ) {
	DAY.length = 300;
}
if ( sabotage === 'level' ) {
	WIND.high = WIND.low;
}
if ( sabotage === 'sameday' ) {
	for ( const table of [ WIND.gust.strength, WIND.gust.speed, WIND.gust.every, WIND.rough, BIRD.speed, BIRD.every, BIRD.flock ] ) {
		table[ 1 ] = table[ 0 ];
		table[ 2 ] = table[ 0 ];
	}
}
if ( sabotage === 'unspared' ) {
	SPARE.until = 0;
}
if ( sabotage === 'plain' ) {
	SCORE.tops = [ 1, 1, 1 ];
}
if ( sabotage === 'backlog' ) {
	GATE.on = false;
}
if ( sabotage === 'brisk' ) {
	GENTLE_DAY.share = 1;
}
if ( sabotage === 'zephyr' ) {
	KITE.wind = 90;
}
if ( sabotage === 'pop' ) {
	KITE.down = 0.02;
}
if ( sabotage === 'bald' ) {
	TAIL.most = 2;
}
if ( sabotage === 'kind' ) {
	DAY.hearts = 9;
}
if ( sabotage === 'loud' ) {
	SOUNDS.hit = [ [ 294, { duration: 0.1, volume: 0.05 } ], [ 196, { duration: 0.18, volume: 0.05 } ] ];
}
if ( sabotage === 'pile' ) {
	MIX.duck = false;
}
if ( sabotage === 'meek' ) {
	MIX.first = [];
}
if ( sabotage === 'square' ) {
	SOUNDS.bird[ 0 ][ 1 ].wave = 'square';
}
if ( sabotage === 'drone' ) {
	SOUNDS.gust = [ [ 233, { wave: 'sine', duration: 6, volume: 0.011, attack: 0.25 } ] ];
}
if ( sabotage === 'monotone' ) {
	CHIME.fill( 659 );
}

// How many afternoons each player flies.
const DAYS = Number( args.days ) || 200;
const { anchor } = WORLD;
// An ordinary reaction, in seconds, and how much more time than the kite needs there must be.
const REACT = 0.5;
const ROOM = 1.2;

let failures = 0;
const kinds = new Map();
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( args.bars ) {
		// For check-breaks.mjs: each bar by its name alone, with its numbers taken out.
		console.log( `#bar\t${ ok ? 'ok' : 'FAIL' }\t${ label.replace( /\d+(\.\d+)?/g, '#' ) }` );
	}
	if ( ! ok ) {
		failures++;
		const each = kinds.get( label ) || { count: 0, first: String( measured ) };
		each.count++;
		kinds.set( label, each );
	}
};
const percent = ( share ) => `${ ( share * 100 ).toFixed( 1 ) }%`;
const mean = ( list ) => ( list.length ? list.reduce( ( sum, each ) => sum + each, 0 ) / list.length : 0 );
const far = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y );

/** Flies one afternoon. watch( run, events ) sees what happened each step; tick( run, before ) sees every step. */
function day( name, seed, { spare = 0, watch, tick } = {} ) {
	const run = createRun( { seed, spare } );
	const bot = createBot( name, seed );
	for ( let guard = 0; ! run.over && guard < 60 * ( DAY.length + 30 ); guard++ ) {
		drive( bot, run );
		const before = tick ? { left: run.set ? run.set.left : null, set: run.set, times: times( run.streak, run.phase ) } : null;
		advance( run );
		tick?.( run, before );
		if ( run.events.length ) {
			watch?.( run, run.events );
			run.events.length = 0;
		}
	}
	return run;
}

console.log( `Kite day fairness check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }, ${ DAYS } afternoons a player` );

// 1. The same seed gives the same afternoon.
console.log( '\n1. The same seed, the same afternoon' );
{
	let differ = 0;
	for ( let seed = 1; seed <= 12; seed++ ) {
		const trace = () => {
			const marks = [];
			const run = day( 'sharp', seed, { tick: ( each ) => Math.round( each.time * 60 ) % 120 === 0 && marks.push( `${ each.kite.x.toFixed( 3 ) },${ each.kite.y.toFixed( 3 ) },${ each.score }` ) } );
			return `${ run.score } ${ run.time.toFixed( 3 ) } ${ run.hearts } ${ JSON.stringify( run.plan.wind.gusts.map( ( gust ) => gust.at.toFixed( 3 ) ) ) } ${ marks.join( ' ' ) }`;
		};
		differ += trace() === trace() ? 0 : 1;
	}
	bar( differ === 0, 'afternoons that differ when flown twice from the same seed (set first)', `${ differ } of 12`, '0' );
}

// 2. Everything is announced. This looks at the plans themselves: every gust, lull, bird, strike and rival of every afternoon.
console.log( '\n2. Everything that can hurt is announced' );
const plans = [];
for ( let seed = 1; seed <= DAYS; seed++ ) {
	plans.push( createPlan( seed ) );
}
{
	const least = { gust: Infinity, lull: Infinity, bird: Infinity, strike: Infinity, rival: Infinity, settle: Infinity };
	const count = { gust: 0, lull: 0, bird: 0, strike: 0, rival: 0, storm: 0 };
	let rivalPace = 0;
	let birdPace = 0;
	let hushed = 0;
	let inLull = 0;
	const firsts = { bird: Infinity, gust: Infinity, lull: Infinity, storm: Infinity, rival: Infinity };
	const edge = DAY.phases.slice( 1 ).map( ( phase ) => phase.from );
	const near = ( time ) => edge.some( ( from ) => Math.abs( time - from ) < DAY.quiet - 1e-9 );
	for ( const plan of plans ) {
		for ( const gust of plan.wind.gusts ) {
			least.gust = Math.min( least.gust, gust.warn );
			count.gust++;
			hushed += near( gust.at ) ? 1 : 0;
			firsts.gust = Math.min( firsts.gust, gust.at );
		}
		for ( const lull of plan.wind.lulls ) {
			least.lull = Math.min( least.lull, lull.start - lull.at );
			count.lull++;
			hushed += near( lull.at ) || near( lull.start ) ? 1 : 0;
			firsts.lull = Math.min( firsts.lull, lull.at );
		}
		for ( const flight of plan.birds ) {
			least.bird = Math.min( least.bird, flight.enter - flight.at );
			count.bird++;
			birdPace = Math.max( birdPace, flight.speed );
			hushed += near( flight.at ) ? 1 : 0;
			firsts.bird = Math.min( firsts.bird, flight.at );
			inLull += plan.wind.lulls.some( ( lull ) => flight.enter < lull.end && flight.exit > lull.start ) ? 1 : 0;
		}
		for ( const storm of plan.storms ) {
			count.storm++;
			firsts.storm = Math.min( firsts.storm, storm.at );
			hushed += near( storm.at ) ? 1 : 0;
			const whole = storm.at + STORM.width / storm.speed;
			for ( const strike of storm.strikes ) {
				least.strike = Math.min( least.strike, strike.hit - strike.at );
				least.settle = Math.min( least.settle, strike.at - whole );
				count.strike++;
				hushed += near( strike.at ) ? 1 : 0;
			}
		}
		for ( const rival of plan.rivals ) {
			least.rival = Math.min( least.rival, rival.at - rival.warnAt );
			count.rival++;
			firsts.rival = Math.min( firsts.rival, rival.warnAt );
			hushed += near( rival.warnAt ) ? 1 : 0;
			for ( let time = rival.at; time < rival.end - 0.05; time += 0.05 ) {
				const [ from, to ] = [ rivalAt( rival, time ), rivalAt( rival, time + 0.05 ) ];
				if ( from && to ) {
					rivalPace = Math.max( rivalPace, far( from, to ) / 0.05 );
				}
			}
		}
	}
	bar( count.gust > DAYS * 8 && least.gust >= 1 - 1e-9, 'shortest warning of a gust before its front sets off (set first)', `${ least.gust.toFixed( 2 ) } s of ${ count.gust }`, 'at least 1 s' );
	bar( count.lull === DAYS * 5 && least.lull >= 1.5 - 1e-9, 'shortest warning of a lull, and how many an afternoon has (set first)', `${ least.lull.toFixed( 2 ) } s, ${ ( count.lull / DAYS ).toFixed( 1 ) } an afternoon`, 'at least 1.5 s, 5' );
	bar( count.bird > DAYS * 10 && least.bird >= 1.2 - 1e-9, 'shortest warning of a bird before it is in the sky (set first)', `${ least.bird.toFixed( 2 ) } s of ${ count.bird } flights`, 'at least 1.2 s' );
	bar( count.strike > DAYS * 3 && least.strike >= 1.2 - 1e-9, 'shortest flicker before a strike (set first)', `${ least.strike.toFixed( 2 ) } s of ${ count.strike }`, 'at least 1.2 s' );
	bar( least.settle >= 1.5 - 1e-9, 'soonest a cloud flickers after all of it is in the sky (set first)', `${ least.settle.toFixed( 2 ) } s`, 'at least 1.5 s' );
	bar( count.rival >= DAYS && least.rival >= 1.5 - 1e-9 && rivalPace <= 30, 'shortest warning of a rival kite, and the fastest one moves (set first)', `${ least.rival.toFixed( 2 ) } s, ${ rivalPace.toFixed( 0 ) } units a second`, 'at least 1.5 s, at most 30' );
	bar( birdPace <= 90, 'the fastest bird (set first)', `${ birdPace.toFixed( 0 ) } units a second`, 'at most 90' );
	bar( hushed === 0, `things that begin within ${ DAY.quiet } s of a change of part (set first)`, hushed, '0' );
	bar( inLull === 0, 'flights of birds in the sky while the wind is down (set first)', inLull, '0' );
	bar( firsts.bird >= 16 && firsts.gust >= 20 && firsts.lull >= 30 && firsts.storm >= 90 && firsts.rival >= 75, 'the first bird, gust, lull, storm cloud and rival of any afternoon (set first)', `${ firsts.bird.toFixed( 0 ) }, ${ firsts.gust.toFixed( 0 ) }, ${ firsts.lull.toFixed( 0 ) }, ${ firsts.storm.toFixed( 0 ) } and ${ firsts.rival.toFixed( 0 ) } s`, 'no sooner than 16, 20, 30, 90 and 75 s' );
}

// 3. Room to get away.
console.log( '\n3. There is room to get away' );
/** How long the kite takes to be moved this far, across or up and down, by a hand of ordinary speed, in still air. */
function dash( dx, dy ) {
	const still = PLAN.still;
	PLAN.still = true;
	TEST.ghost = true;
	const run = createRun( { seed: 1 } );
	run.time = 8;
	// From the middle of the sky, where there is line to let out and line to take in.
	steer( run, 0, -30 );
	for ( let step = 0; step < 200; step++ ) {
		advance( run );
	}
	const from = { x: run.kite.x, y: run.kite.y };
	const want = Math.hypot( dx, dy );
	let moved = 0;
	let time = Infinity;
	for ( let step = 0; step < 600; step++ ) {
		// A hand moves the aim at 200 units a second, twice as far as the kite must go.
		const left = Math.max( 0, want * 2 - moved );
		const go = Math.min( left, 200 * STEP );
		moved += go;
		steer( run, ( dx / want ) * go, ( dy / want ) * go );
		advance( run );
		if ( ( run.kite.x - from.x ) * ( dx / want ) + ( run.kite.y - from.y ) * ( dy / want ) >= want ) {
			time = ( step + 1 ) * STEP;
			break;
		}
	}
	run.events.length = 0;
	PLAN.still = still;
	TEST.ghost = false;
	return time;
}
/** The longest the kite takes to get this far, whichever way it has to go. */
const getaway = ( distance ) => Math.max( dash( distance, 0 ), dash( -distance, 0 ), dash( 0, -distance ), dash( 0, distance ) );
{
	const tight = { bird: Infinity, storm: Infinity };
	let tallest = 0;
	let widest = 0;
	const reach = BIRD.radius + KITE.radius - 1;
	const memo = new Map();
	const need = ( distance ) => {
		const key = Math.ceil( distance );
		if ( ! memo.has( key ) ) {
			memo.set( key, getaway( key ) );
		}
		return memo.get( key );
	};
	for ( const plan of plans ) {
		for ( const flight of plan.birds ) {
			// The wall the flight makes, and how far the worst place in it is from the nearest way out, over or under.
			let worst = 0;
			for ( let y = KITE.edge; y <= WORLD.height; y++ ) {
				if ( flight.each.some( ( bird ) => Math.abs( bird.y - y ) < reach ) ) {
					let out = 1;
					while ( [ y - out, y + out ].every( ( to ) => to < KITE.edge || to > WORLD.height || flight.each.some( ( bird ) => Math.abs( bird.y - to ) < reach ) ) ) {
						out++;
					}
					worst = Math.max( worst, out );
				}
			}
			tallest = Math.max( tallest, worst );
			tight.bird = Math.min( tight.bird, ( flight.enter - flight.at - REACT ) / need( worst + 2 ) );
		}
		for ( const storm of plan.storms ) {
			for ( const strike of storm.strikes ) {
				// Every place the strike reaches, and how far each is from the nearest place it does not.
				let worst = 0;
				const middle = stormX( storm, strike.hit );
				for ( let x = Math.max( KITE.edge, middle - 26 ); x <= Math.min( WORLD.width - KITE.edge, middle + 26 ); x += 2 ) {
					for ( let y = KITE.edge; y <= storm.y + 60; y += 2 ) {
						if ( ! struck( storm, strike.hit, x, y, 2 ) ) {
							continue;
						}
						let out = 2;
						search: for ( ; out < 80; out += 2 ) {
							for ( let turn = 0; turn < 16; turn++ ) {
								const to = { x: x + out * Math.cos( ( turn * Math.PI ) / 8 ), y: y + out * Math.sin( ( turn * Math.PI ) / 8 ) };
								if ( to.x >= KITE.edge - 0.01 && to.x <= WORLD.width - KITE.edge + 0.01 && to.y >= KITE.edge - 0.01 && to.y <= WORLD.height && far( to, anchor ) <= LINE.most && ! struck( storm, strike.hit, to.x, to.y, 4 ) && ! struck( storm, strike.end - 0.01, to.x, to.y, 4 ) ) {
									break search;
								}
							}
						}
						worst = Math.max( worst, out );
					}
				}
				widest = Math.max( widest, worst );
				tight.storm = Math.min( tight.storm, ( strike.hit - strike.at - REACT ) / need( worst + 2 ) );
			}
		}
	}
	bar( tight.bird >= ROOM, `least time to get clear of a flight of birds, over what the kite needs from the worst place in it (${ tallest } units to go) (set first)`, `${ tight.bird.toFixed( 2 ) } times`, `at least ${ ROOM } times, after ${ REACT } s to react` );
	bar( tight.storm >= ROOM, `least time to get clear of a strike, over what the kite needs from the worst place under it (${ widest } units to go) (set first)`, `${ tight.storm.toFixed( 2 ) } times`, `at least ${ ROOM } times, after ${ REACT } s to react` );
	const pace = 40 / dash( 40, 0 );
	let rivalPace = 0;
	for ( const plan of plans.slice( 0, 60 ) ) {
		for ( const rival of plan.rivals ) {
			for ( let time = rival.at; time < rival.end - 0.05; time += 0.05 ) {
				const [ from, to ] = [ rivalAt( rival, time ), rivalAt( rival, time + 0.05 ) ];
				rivalPace = Math.max( rivalPace, from && to ? far( from, to ) / 0.05 : 0 );
			}
		}
	}
	bar( rivalPace <= pace / 2, 'the fastest a rival kite moves, against the pace of the player\'s over 40 units (set first)', `${ rivalPace.toFixed( 0 ) } against ${ pace.toFixed( 0 ) } units a second`, 'under half' );
}

// Every bot flies its afternoons once. What happened is kept for the bars below.
const NAMES = [ 'never', 'drifter', 'sloppy', 'average', 'sharp', 'parker', 'timid', 'lowly', 'bold', 'careful', 'ace' ];
const flown = {};
const seen = { afterHit: { rings: 0, over: 0 }, took: { sweeps: 0, unclean: 0 }, inReach: 0, pathRows: 0, dryest: 0, dryAt: '', unpaid: 0, hitSteps: [], tops: [], perched: 0, cutOff: 0, order: { swept: 0, inOrder: 0 }, downs: [], causes: { ended: 0, wrong: 0 }, unreachable: 0, rings: 0, worst: '', lullClock: 0, onRivalSide: 0, missSteps: [], hitGaps: Infinity, hitHearts: 0, hits: 0, bands: { 1: [], 2: [], 4: [] }, lessons: { bad: 0, sets: 0, worst: '' }, early: 0, tail: { misses: 0, hits: 0, wrong: 0, worst: '' }, letGo: { count: 0, charged: 0 }, birds: { hits: 0, marked: 0, close: 0, all: 0, paidThenHit: 0, days: 0 }, lullRibbons: { hung: 0, caught: 0, days: 0 }, home: { days: 0, wrong: 0, paid: 0 }, finale: { days: 0, got: 0, long: 0, rings: 0, doubled: 0 }, lowFinale: { days: 0, got: 0, low: 0, rings: 0, flown: 0 } };
const chains = { dealt: 0, swept: 0, inOrder: 0, pace: [] };
/** Whether a ring can be held on where it is, in the wind there at a moment. */
function holds( run, ring, drift, time, born ) {
	const x = ring.x + drift * ( time - born );
	const wind = windAt( run.plan.wind, x, ring.y, time );
	if ( wind.lull < 0.999 ) {
		// The wind is down and the ring is waiting.
		return true;
	}
	const line = Math.hypot( x - anchor.x, ring.y - anchor.y );
	const up = KITE.lift * wind.lift - KITE.gravity;
	const lean = ( up * ( ( x - anchor.x ) / ( anchor.y - ring.y ) ) - KITE.wind * wind.x ) / KITE.steer;
	const aim = x + lean;
	// The line is let out by where the aim is over the sky: past its side, by the side.
	const across = Math.max( AIM.left, Math.min( AIM.right, aim ) ) - anchor.x;
	const down = Math.abs( across ) < line ? anchor.y - Math.sqrt( line * line - across * across ) : Infinity;
	return up > 0 && Math.abs( lean ) <= KITE.reach && aim >= AIM.left - AIM.over && aim <= AIM.right + AIM.over && down >= AIM.top && down <= AIM.bottom && line >= LINE.least && line <= LINE.most && flyable( x, ring.y );
}
for ( const name of NAMES ) {
	const all = { name, score: [], time: [], sundown: 0, lost: [], lostEarly: 0, hits: { tree: 0, bird: 0, storm: 0, rival: 0, land: 0 }, phases: [ 0, 1, 2 ].map( () => ( { hits: 0, sets: 0, missed: 0, score: 0 } ) ), rings: 0, sets: 0, missed: 0, chains: 0, sweeps: 0, longest: [], threw: 0 };
	for ( let seed = 1; seed <= DAYS; seed++ ) {
		let lastHit = -Infinity;
		let owed = null;
		let tookSet = -1;
		let hurtSet = -1;
		let dry = 0;
		let landedAt = null;
		let lastKind = '';
		let hearts = DAY.hearts;
		let lostEarly = 0;
		let tail = 0;
		let finale = null;
		let finaleTop = null;
		const lastCurves = new Set();
		const paid = new Set();
		let lullRibbon = false;
		const order = new Map();
		let run;
		// The player who fumbles nothing flies a sky with only the wind and the rings in it: what is asked is whether the chains can be flown.
		TEST.ghost = name === 'ace';
		try {
			run = day( name, seed, {
				tick: name !== 'average' && name !== 'sharp' ? undefined : ( each, before ) => {
					if ( name === 'sharp' ) {
						// The longest the sky is without a ring in it, outside the lulls and what follows them, to the last light.
						const lulled = each.plan.wind.lulls.some( ( lull ) => each.time >= lull.at && each.time < lull.end + 1.3 );
						dry = each.set || lulled || each.time < 1.3 ? 0 : dry + STEP;
						if ( dry > seen.dryest ) {
							seen.dryest = dry;
							seen.dryAt = `seed ${ seed }, to ${ each.time.toFixed( 0 ) } s`;
						}
						// The multiplier going up in a step in which nothing was flown through.
						if ( times( each.streak, each.phase ) > before.times && ! each.events.some( ( event ) => event.type === 'ring' || event.type === 'ribbon' ) ) {
							seen.unpaid++;
						}
						return;
					}
					// How long a set's clock ran while the wind was down.
					if ( before.set && before.set === each.set && each.plan.wind.lulls.some( ( lull ) => each.time > lull.start && each.time < lull.end ) ) {
						seen.lullClock += before.left - each.set.left;
					}
					// Rings still to be flown that are in a strike's reach while its cloud flickers or strikes: by the
					// lightning's own reach, not by what the dealer looked at.
					if ( each.set ) {
						for ( const storm of each.plan.storms ) {
							if ( storm.strikes.some( ( strike ) => each.time >= strike.at + 2 * STEP && each.time < strike.end ) ) {
								seen.inReach += each.set.rings.filter( ( ring ) => ! ring.got && struck( storm, each.time, ring.x, ring.y, 2 ) ).length;
							}
						}
					}
				},
				watch( each, events ) {
					for ( const event of events ) {
						if ( event.type === 'set' ) {
							order.set( event.id, { count: event.count, got: [], at: [] } );
							if ( event.kind === 'finale' ) {
								// The first one of the day is the one that is asked about: where it was laid, and how much of it there was.
								finaleTop ??= Math.min( ...event.rings.map( ( ring ) => ring.y ) );
								lastCurves.add( event.id );
								seen.lowFinale.rings += name === 'lowly' ? event.count : 0;
							}
							finale = event.kind === 'finale' ? event.count : finale;
							if ( event.id < RING.lessons ) {
								seen.lessons.sets++;
								const ring = event.rings[ 0 ];
								const ok = event.count === 1 && ring.radius >= 15 && event.life >= 10 && far( ring, AIM.start ) <= 60 && ( event.id > 0 || Math.abs( Math.hypot( ring.x - anchor.x, ring.y - anchor.y ) - far( AIM.start, anchor ) ) <= 10 );
								if ( ! ok ) {
									seen.lessons.bad++;
									seen.lessons.worst ||= `seed ${ seed }, set ${ event.id }: ${ event.count } of radius ${ ring.radius } for ${ event.life.toFixed( 1 ) } s`;
								}
							}
							seen.cutOff += each.time + event.life > DAY.length ? 1 : 0;
							// The way from each ring of a chain to the next, against the rows of the birds that are announced or crossing.
							for ( let index = 1; index < event.rings.length; index++ ) {
								const [ low, high ] = [ event.rings[ index - 1 ].y, event.rings[ index ].y ].sort( ( a, b ) => a - b );
								seen.pathRows += each.plan.birds.some( ( flight ) => each.time >= flight.at && each.time <= flight.exit && flight.each.some( ( bird ) => bird.y > low && bird.y < high && ( each.time < flight.enter || [ event.rings[ index - 1 ].x, event.rings[ index ].x ].some( ( x ) => ( x - birdAt( flight, bird, each.time ).x ) * flight.dir > 0 ) ) ) ) ? 1 : 0;
							}
							for ( const ring of event.rings ) {
								seen.perched += event.id >= RING.lessons && perched( each, ring, event.life, each.set.drift ) ? 1 : 0;
								seen.rings++;
								let ok = true;
								for ( let ahead = 0; ahead <= event.life; ahead += 0.5 ) {
									ok &&= holds( each, ring, each.set.drift, each.time + ahead, each.time );
								}
								if ( ! ok ) {
									seen.unreachable++;
									seen.worst ||= `seed ${ seed }, ${ each.time.toFixed( 1 ) } s, at ${ ring.x.toFixed( 0 ) }, ${ ring.y.toFixed( 0 ) }`;
								}
								seen.onRivalSide += each.plan.rivals.some( ( rival ) => each.time > rival.warnAt && each.time < rival.end - 1 && ( rival.side > 0 ? ring.x > WORLD.width / 2 + 14 : ring.x < WORLD.width / 2 - 14 ) ) ? 1 : 0;
							}
						} else if ( event.type === 'close' ) {
							paid.add( event.key );
							seen.birds.close += name === 'average' ? 1 : 0;
							seen.birds.all += 1;
						} else if ( event.type === 'ribboned' ) {
							lullRibbon = Boolean( event.lull );
							seen.lullRibbons.hung += name === 'average' && event.lull ? 1 : 0;
						} else if ( event.type === 'letgo' ) {
							seen.letGo.count++;
						} else if ( event.type === 'taken' ) {
							tookSet = each.sets;
						} else if ( event.type === 'sweep' && tookSet === each.sets && hurtSet !== each.sets ) {
							seen.took.sweeps++;
							seen.took.unclean += event.clean ? 0 : 1;
						} else if ( event.type === 'ribbon' ) {
							owed = null;
							tail++;
							seen.lullRibbons.caught += name === 'average' && lullRibbon ? 1 : 0;
							lullRibbon = false;
						} else if ( event.type === 'ring' ) {
							tail++;
							// The first ring flown after a hit: paid at no more than the hit left.
							if ( owed !== null ) {
								seen.afterHit.rings++;
								seen.afterHit.over += event.times > owed ? 1 : 0;
								owed = null;
							}
							seen.bands[ event.band ].push( event.worth / event.times / event.light );
							seen.lowFinale.flown += name === 'lowly' && lastCurves.has( each.sets - 1 ) ? 1 : 0;
							if ( each.light ) {
								seen.finale.rings++;
								seen.finale.doubled += event.light === 2 ? 1 : 0;
							}
							const set = order.get( each.sets - 1 );
							set.got.push( event.index );
							set.at.push( each.time );
						} else if ( event.type === 'miss' ) {
							seen.missSteps.push( [ event.was, event.now ] );
							seen.letGo.charged += event.nearest > RING.letGo ? 1 : 0;
							seen.tail.misses++;
							if ( event.tail !== tail ) {
								seen.tail.wrong++;
								seen.tail.worst ||= `seed ${ seed }: a miss left ${ event.tail } of ${ tail }`;
							}
							tail = event.tail;
						} else if ( event.type === 'launch' && landedAt !== null ) {
							seen.downs.push( each.time - landedAt );
							landedAt = null;
						} else if ( event.type === 'over' && each.ended !== 'sundown' ) {
							seen.causes.ended++;
							seen.causes.wrong += each.cause === lastKind && ENDINGS[ each.cause ] ? 0 : 1;
						} else if ( event.type === 'hit' ) {
							lastKind = event.kind;
							owed = event.now;
							if ( event.kind === 'bird' && name !== 'never' && name !== 'drifter' ) {
								seen.birds.hits++;
								seen.birds.marked += event.marked >= 0.4 ? 1 : 0;
								seen.birds.paidThenHit += paid.has( event.by ) ? 1 : 0;
							}
							seen.tail.hits++;
							if ( event.tail !== Math.floor( tail / 2 ) ) {
								seen.tail.wrong++;
								seen.tail.worst ||= `seed ${ seed }: a hit left ${ event.tail } of ${ tail }`;
							}
							tail = event.tail;
							hurtSet = each.sets;
							seen.hitSteps.push( [ event.was, event.now ] );
							landedAt = event.kind === 'land' ? each.time : landedAt;
							seen.hits++;
							seen.hitGaps = Math.min( seen.hitGaps, each.time - lastHit );
							lastHit = each.time;
							seen.hitHearts += hearts - event.hearts === 1 ? 0 : 1;
							hearts = event.hearts;
							lostEarly += each.time < 25 ? 1 : 0;
						}
					}
				},
			} );
		} catch ( error ) {
			all.threw++;
			console.log( `   threw on seed ${ seed }: ${ error.message }` );
			continue;
		}
		all.score.push( run.score );
		all.time.push( run.time );
		all.sundown += run.ended === 'sundown' ? 1 : 0;
		if ( name === 'average' ) {
			seen.birds.days++;
			seen.lullRibbons.days++;
		}
		if ( run.ended === 'sundown' && name === 'sharp' ) {
			seen.finale.days++;
			seen.finale.got += finale ? 1 : 0;
			seen.finale.long += finale >= 6 ? 1 : 0;
		}
		if ( run.ended === 'sundown' && name === 'lowly' ) {
			seen.lowFinale.days++;
			seen.lowFinale.got += finale ? 1 : 0;
			seen.lowFinale.low += finale && finaleTop >= RING.low.top - RING.finale.low.over ? 1 : 0;
		}
		if ( run.ended === 'sundown' && run.hearts > 0 && run.score > run.home ) {
			seen.home.days++;
			seen.home.paid += run.home;
			seen.home.wrong += run.home === Math.round( ( run.score - run.home ) * RUNGS.home * run.hearts ) && run.home > 0 ? 0 : 1;
		}
		all.lost.push( DAY.hearts - run.hearts );
		all.lostEarly += lostEarly ? 1 : 0;
		all.longest.push( run.longest );
		if ( name === 'sharp' ) {
			seen.tops.push( run.stats.top );
		}
		all.rings += run.stats.rings;
		all.sets += run.stats.sets;
		all.missed += run.stats.missed;
		all.chains += run.stats.chains;
		all.sweeps += run.stats.sweeps;
		for ( const kind of Object.keys( all.hits ) ) {
			all.hits[ kind ] += run.stats.hits[ kind ];
		}
		run.stats.phases.forEach( ( phase, index ) => {
			all.phases[ index ].hits += phase.hits;
			all.phases[ index ].sets += phase.sets;
			all.phases[ index ].missed += phase.missed;
			all.phases[ index ].score += phase.score;
		} );
		if ( name === 'sharp' ) {
			for ( const set of order.values() ) {
				if ( set.count > 1 && set.got.length === set.count ) {
					const steps = set.got.slice( 1 ).map( ( index, place ) => index - set.got[ place ] );
					seen.order.swept++;
					seen.order.inOrder += steps.every( ( step ) => step === 1 ) || steps.every( ( step ) => step === -1 ) ? 1 : 0;
				}
			}
		}
		if ( name === 'ace' ) {
			for ( const set of order.values() ) {
				if ( set.count > 1 ) {
					chains.dealt++;
					if ( set.got.length === set.count ) {
						chains.swept++;
						const steps = set.got.slice( 1 ).map( ( index, place ) => index - set.got[ place ] );
						chains.inOrder += steps.every( ( step ) => step === 1 ) || steps.every( ( step ) => step === -1 ) ? 1 : 0;
						chains.pace.push( ( set.at[ set.at.length - 1 ] - set.at[ 0 ] ) / ( set.count - 1 ) );
					}
				}
			}
		}
	}
	TEST.ghost = false;
	flown[ name ] = all;
}

console.log( '\n   player     score  seconds  sundown  hearts lost  rings  sets  missed  sweeps/chains  longest   tree  bird  storm  rival  land' );
for ( const name of NAMES ) {
	const all = flown[ name ];
	const each = ( value, width ) => String( value ).padStart( width );
	console.log( `   ${ name.padEnd( 8 ) }${ each( mean( all.score ).toFixed( 0 ), 8 ) }${ each( mean( all.time ).toFixed( 0 ), 9 ) }${ each( percent( all.sundown / DAYS ), 9 ) }${ each( mean( all.lost ).toFixed( 2 ), 13 ) }${ each( ( all.rings / DAYS ).toFixed( 1 ), 7 ) }${ each( ( all.sets / DAYS ).toFixed( 1 ), 6 ) }${ each( ( all.missed / DAYS ).toFixed( 1 ), 8 ) }${ each( `${ ( all.sweeps / DAYS ).toFixed( 1 ) }/${ ( all.chains / DAYS ).toFixed( 1 ) }`, 15 ) }${ each( mean( all.longest ).toFixed( 1 ), 9 ) }${ Object.values( all.hits ).map( ( count ) => each( ( count / DAYS ).toFixed( 2 ), 7 ) ).join( '' ) }` );
}

{
	const careful = flown.careful;
	bar( seen.birds.hits > 30 && seen.birds.marked >= seen.birds.hits * 0.8, 'hits by a bird that had been marked with a "!" for at least 0.4 s, in all the players\' afternoons (set first, round 5)', `${ seen.birds.marked } of ${ seen.birds.hits }`, 'at least 80%' );
	bar( seen.birds.close >= seen.birds.days * 2 && seen.birds.paidThenHit <= seen.birds.all * 0.005, 'near misses a day the average player is paid for, and birds paid for as a near miss that then hit the kite (set first, round 5)', `${ ( seen.birds.close / Math.max( 1, seen.birds.days ) ).toFixed( 1 ) }, ${ seen.birds.paidThenHit } of ${ seen.birds.all }`, 'at least 2, and at most one in 200 of them: a bird well gone by is not chased down' );
	bar( mean( careful.lost ) <= 0.1 && careful.sundown === DAYS, 'hearts a careful player with ordinary reactions loses in an afternoon, and afternoons they lose (set after: 0.03 had been seen)', `${ mean( careful.lost ).toFixed( 3 ) }, ${ DAYS - careful.sundown } of ${ DAYS }`, 'at most 0.1, and none' );
}

// 4. Chains.
console.log( '\n4. Every chain can be flown in one pass' );
{
	bar( chains.dealt > DAYS * 10 && chains.swept === chains.dealt, 'chains a player who fumbles nothing sweeps (set first)', `${ chains.swept } of ${ chains.dealt }`, 'all of them' );
	bar( seen.finale.days > DAYS * 0.9 && seen.finale.got >= seen.finale.days * 0.9 && seen.finale.long >= seen.finale.got * 0.8, 'the sharp player\'s afternoons flown to sundown that get the last long chain, and of those, ones of six or seven rings (set first, round 5)', `${ seen.finale.got } of ${ seen.finale.days }, ${ seen.finale.long }`, 'at least 90%, and 80% of them' );
	bar( seen.finale.rings > DAYS * 3 && seen.finale.doubled === seen.finale.rings, 'rings flown in the last light that are not worth twice as much (set first, round 5)', `${ seen.finale.rings - seen.finale.doubled } of ${ seen.finale.rings }`, '0' );
	bar( chains.inOrder >= chains.swept * 0.97, 'of those, flown ring after ring in the order they lie (set first)', `${ chains.inOrder } of ${ chains.swept }`, 'at least 97%' );
	const pace = chains.pace.slice().sort( ( a, b ) => a - b );
	bar( pace.length > 0 && pace[ Math.floor( pace.length * 0.9 ) ] <= 1, 'seconds a ring that the slowest tenth of sweeps takes (set first)', pace.length ? pace[ Math.floor( pace.length * 0.9 ) ].toFixed( 2 ) : 'none', 'at most 1: one pass, not a ring at a time' );
	console.log( `   with the birds, the clouds and the rival kites in the sky, the sharp player flies ${ percent( seen.order.inOrder / Math.max( 1, seen.order.swept ) ) } of the chains it sweeps in the order they lie (${ seen.order.inOrder } of ${ seen.order.swept }): no bar, since it goes round what is in the way` );
	const sharp = flown.sharp;
	bar( sharp.sweeps >= sharp.chains * 0.85, 'chains a sharp player sweeps (set after)', `${ percent( sharp.sweeps / Math.max( 1, sharp.chains ) ) }`, 'at least 85%' );
}

// 5. Reach.
console.log( '\n5. Every ring can be held on' );
bar( seen.rings > DAYS * 100 && seen.unreachable === 0, 'rings that cannot be held on in the wind there is, at some moment of their time (set first)', `${ seen.unreachable } of ${ seen.rings }${ seen.worst ? ` (${ seen.worst })` : '' }`, '0' );
bar( seen.onRivalSide === 0, 'rings dealt on the side of the sky a rival kite is in (set first)', seen.onRivalSide, '0' );
bar( seen.inReach === 0, 'steps a ring still to be flown spends in the reach of a strike while its cloud flickers or strikes, in all the average player\'s afternoons (set first, round 3)', seen.inReach, '0' );
bar( seen.pathRows === 0, 'chains whose way from one ring to the next crosses the row of a bird that is announced or has yet to pass it (set first, round 3)', seen.pathRows, '0' );
bar( seen.perched === 0, `rings dealt within ${ RING.birdRow } units of the row of a bird that is announced or has yet to pass them, or where a storm cloud or its bolt will reach (set first, round 2; reworded round 3)`, seen.perched, '0' );

// 6. Lulls.
console.log( '\n6. Every lull can be flown through' );
{
	let landed = 0;
	let tried = 0;
	let stayedUp = 0;
	let left = 0;
	TEST.ghost = true;
	for ( const plan of plans.slice( 0, Math.min( DAYS, 80 ) ) ) {
		for ( const lull of plan.wind.lulls ) {
			// From the height it starts at, from low at the side, from the shortest line, and from as high as it goes.
			for ( const [ x, y, reels ] of [ [ 90, 100, true ], [ 36, 128, true ], [ 90, 122, true ], [ 60, 20, true ], [ 90, 100, false ] ] ) {
				const run = createRun( { seed: plan.seed } );
				run.time = lull.at - 5;
				steer( run, x - run.aim.x, y - run.aim.y );
				while ( run.time < lull.end + 1 && ! run.over ) {
					if ( reels && run.time > lull.at + REACT + 0.1 && run.time < lull.end + 0.3 ) {
						// Reeling in half as fast again as a lull needs, and bringing the kite in over the hill.
						steer( run, Math.sign( anchor.x - run.aim.x ) * 20 * STEP, PULL.ref * 1.5 * STEP );
					}
					advance( run );
				}
				if ( reels ) {
					tried++;
					landed += run.stats.hits.land ? 1 : 0;
				} else {
					left++;
					stayedUp += run.stats.hits.land ? 0 : 1;
				}
			}
		}
	}
	TEST.ghost = false;
	bar( tried > 0 && landed === 0, 'kites that come down in a lull though reeled in from half a second after the warning, from four places in the sky (set first)', `${ landed } of ${ tried }`, '0' );
	bar( stayedUp <= left * 0.05, 'kites that stay up through a lull with nothing done (set first)', `${ stayedUp } of ${ left }`, 'at most 5%' );
	bar( seen.lullRibbons.hung >= seen.lullRibbons.days * 3 && seen.lullRibbons.caught >= seen.lullRibbons.hung * 0.9, 'ribbons hung in the lulls of the average player\'s afternoons, and of those, caught by reeling in to them (set first, round 5)', `${ ( seen.lullRibbons.hung / Math.max( 1, seen.lullRibbons.days ) ).toFixed( 1 ) } a day, ${ percent( seen.lullRibbons.caught / Math.max( 1, seen.lullRibbons.hung ) ) }`, 'at least 3 a day, 90%' );
	// One hard flick of the line as the wind drops, and nothing more; and where the aim is after a lull flown by reeling in.
	let flicked = 0;
	let flicks = 0;
	let sunk = 0;
	TEST.ghost = true;
	for ( const plan of plans.slice( 0, Math.min( DAYS, 60 ) ) ) {
		for ( const lull of plan.wind.lulls ) {
			const once = createRun( { seed: plan.seed } );
			once.time = lull.at - 4;
			let done = false;
			while ( once.time < lull.end + 0.5 && ! once.over ) {
				if ( ! done && once.time >= lull.start ) {
					done = true;
					steer( once, 0, 120 );
				}
				advance( once );
			}
			flicks++;
			flicked += once.stats.hits.land ? 0 : 1;
			const reeled = createRun( { seed: plan.seed } );
			reeled.time = lull.at - 4;
			steer( reeled, 0, -30 );
			let before = null;
			while ( reeled.time < lull.end + 1 && ! reeled.over ) {
				// Reeled for as long as the words on the screen say to: the cue and the rule end together.
				if ( reeled.time >= lull.at + 0.1 && reeled.time < lull.end + WIND.lull.ramp - 0.05 ) {
					before ??= reeled.aim.y;
					steer( reeled, 0, PULL.ref * 1.5 * STEP );
				}
				advance( reeled );
			}
			sunk = Math.max( sunk, Math.abs( reeled.aim.y - before ) );
		}
	}
	TEST.ghost = false;
	bar( flicked <= flicks * 0.1, 'kites that stay up through a lull on one hard flick of the line and nothing more (set first, this round)', `${ flicked } of ${ flicks }`, 'at most 10%: the line has to be kept coming' );
	bar( sunk < 0.5, 'the most height the aim gives up over a lull flown by reeling in (set first, this round)', `${ Math.max( 0, sunk ).toFixed( 1 ) } units`, 'none: the kite is where it was when the wind comes back' );
	bar( seen.lullClock < 1e-6, 'seconds the clock of a set of rings runs while the wind is down, in all the average player\'s afternoons (set first)', seen.lullClock.toFixed( 2 ), '0' );
}

// 7. Length.
console.log( '\n7. An afternoon is three minutes' );
{
	const whole = [ ...flown.sharp.time, ...flown.careful.time ].filter( ( time, index ) => [ ...flown.sharp.lost, ...flown.careful.lost ][ index ] < DAY.hearts );
	const [ least, most ] = [ Math.min( ...whole ), Math.max( ...whole ) ];
	bar( seen.dryest <= 5, 'the longest the sky is without a ring in it, outside the lulls, in all the sharp player\'s afternoons to their last light (set first, round 3)', `${ seen.dryest.toFixed( 1 ) } s (${ seen.dryAt })`, 'at most 5 s' );
	bar( seen.cutOff === 0, 'sets of rings dealt that the sun would cut off before their time is up (set first, this round)', seen.cutOff, '0' );
	bar( whole.length > DAYS && least >= 175 && most <= 185, 'the shortest and longest afternoon that is not cut short (set first)', `${ least.toFixed( 1 ) } and ${ most.toFixed( 1 ) } s`, '175 to 185 s' );
}

// 8. Never touching loses.
console.log( '\n8. Leaving the kite alone loses it' );
{
	const { never, drifter } = flown;
	bar( never.sundown === 0 && mean( never.score ) <= 150, 'afternoons a player who never touches the screen sees the end of, and what they score (set first)', `${ never.sundown } of ${ DAYS }, ${ mean( never.score ).toFixed( 0 ) } points`, 'none, and at most 150 points' );
	bar( drifter.sundown <= DAYS * 0.1, 'afternoons a player who steers and never reels sees the end of (set first)', `${ drifter.sundown } of ${ DAYS }`, 'at most 10%' );
}

// 9. Players come out apart.
console.log( '\n9. Players come out apart' );
{
	const { sloppy, average, sharp } = flown;
	const [ low, middle, high ] = [ sloppy, average, sharp ].map( ( all ) => mean( all.score ) );
	bar( middle >= low * 1.5 && high >= middle * 1.3, 'scores of the sloppy, average and sharp players (set after)', `${ low.toFixed( 0 ) }, ${ middle.toFixed( 0 ) }, ${ high.toFixed( 0 ) }`, 'each at least 1.5 and 1.3 times the one before' );
	// The same eyes and hands as the sharp player, but the aim parked on each ring and never leaned into the wind.
	const { parker } = flown;
	bar( parker.missed >= parker.sets * 0.1 && mean( parker.score ) <= high * 0.6, 'sets a player who parks the aim on the ring and never leans into the wind misses, and their score against the sharp player\'s (set after: 13% to 25% and about half had been seen)', `${ percent( parker.missed / Math.max( 1, parker.sets ) ) }, ${ mean( parker.score ).toFixed( 0 ) } against ${ high.toFixed( 0 ) }`, 'at least 10% of sets, at most 60% of the score' );
	bar( mean( sloppy.lost ) >= mean( average.lost ) + 0.3 && mean( average.lost ) >= mean( sharp.lost ) + 0.2, 'hearts they lose (set after)', `${ mean( sloppy.lost ).toFixed( 2 ) }, ${ mean( average.lost ).toFixed( 2 ) }, ${ mean( sharp.lost ).toFixed( 2 ) }`, 'each at least 0.3 and 0.2 fewer than the one before' );
	bar( sloppy.sundown >= DAYS * 0.3 && sloppy.sundown <= DAYS * 0.9 && average.sundown >= DAYS * 0.8 && sharp.sundown >= DAYS * 0.95, 'afternoons they see the end of (set after)', `${ percent( sloppy.sundown / DAYS ) }, ${ percent( average.sundown / DAYS ) }, ${ percent( sharp.sundown / DAYS ) }`, '30% to 90%, at least 80%, at least 95%' );
}

// 10. High flying.
console.log( '\n10. Flying high pays more and risks more' );
{
	const { timid, bold } = flown;
	bar( aloft( 0 ) >= aloft( WORLD.height ) * 2, 'the wind at the top of the sky, over the wind at the bottom (set first)', `${ ( aloft( 0 ) / aloft( WORLD.height ) ).toFixed( 1 ) } times`, 'at least twice' );
	// How far a gust shoves a kite that nobody is steering: the aim left where it was, by part of the day and by height.
	TEST.ghost = true;
	const shove = ( from, to, y ) => {
		const far2 = [];
		for ( const plan of plans.slice( 0, Math.min( DAYS, 60 ) ) ) {
			for ( const gust of plan.wind.gusts ) {
				if ( gust.at < from || gust.at >= to ) {
					continue;
				}
				const run = createRun( { seed: plan.seed } );
				run.time = gust.at - 3;
				steer( run, 0, y - run.aim.y );
				let start = null;
				let most = 0;
				while ( run.time < gust.over + 0.5 && ! run.over ) {
					advance( run );
					if ( start === null && run.time >= gust.at + gust.warn ) {
						start = run.kite.x;
					}
					most = start === null ? 0 : Math.max( most, Math.abs( run.kite.x - start ) );
				}
				far2.push( most );
			}
		}
		far2.sort( ( a, b ) => a - b );
		return far2[ far2.length >> 1 ] ?? 0;
	};
	TEST.ghost = false;
	const [ calm, gusty, sunset ] = DAY.phases.map( ( phase ) => phase.from );
	const [ calmMid, gustyMid, sunsetLow, sunsetTop ] = [ shove( calm, gusty, 76 ), shove( gusty, sunset, 76 ), shove( sunset, 180, 122 ), shove( sunset, 180, 20 ) ];
	bar( gustyMid >= 25 && gustyMid <= 40 && calmMid >= 8 && calmMid < gustyMid, 'how far a gust shoves an untouched kite in the middle of the sky, in the first part and the second (set first, this round: the brief asks for 25 to 40)', `${ calmMid.toFixed( 0 ) } and ${ gustyMid.toFixed( 0 ) } units`, 'at least 8 and less than the second; 25 to 40' );
	bar( sunsetTop >= 40 && sunsetTop <= 60 && sunsetTop >= sunsetLow * 1.5, 'how far a sunset gust shoves an untouched kite at the top of the sky, and near the bottom (set first, this round: up to a third of the sky)', `${ sunsetTop.toFixed( 0 ) } and ${ sunsetLow.toFixed( 0 ) } units`, '40 to 60 at the top, and at least 1.5 times the bottom' );
	const [ bottom, top ] = [ mean( seen.bands[ 1 ] ), mean( seen.bands[ 4 ] ) ];
	bar( seen.bands[ 4 ].length > 100 && Math.abs( top / bottom - 4 ) < 0.01, 'what a ring in the top band is worth, over one in the bottom band (set first; round 5: four times, was three)', `${ ( top / bottom ).toFixed( 2 ) } times (${ top.toFixed( 0 ) } and ${ bottom.toFixed( 0 ) })`, '4 times' );
	const lowly = flown.lowly;
	bar( mean( lowly.score ) >= mean( timid.score ) * 0.4 && lowly.missed <= lowly.sets * 0.15, 'a player who keeps low and never climbs for a ring: their score against the timid player\'s, and the sets they miss (set first, round 5: flying low is a smaller game, not a broken one)', `${ mean( lowly.score ).toFixed( 0 ) } against ${ mean( timid.score ).toFixed( 0 ) }, ${ percent( lowly.missed / Math.max( 1, lowly.sets ) ) }`, 'at least 40%, at most 15%' );
	bar( seen.lowFinale.days > DAYS * 0.8 && seen.lowFinale.got >= seen.lowFinale.days * 0.9 && seen.lowFinale.low >= seen.lowFinale.got * 0.9 && seen.lowFinale.flown >= seen.lowFinale.rings * 0.7, 'the afternoons of the player who keeps low that get the last long chain, of those, ones laid down where that player flies, and how much of it they fly (set after, round 6: before it they got it one afternoon in twenty)', `${ seen.lowFinale.got } of ${ seen.lowFinale.days }, ${ seen.lowFinale.low }, ${ percent( seen.lowFinale.flown / Math.max( 1, seen.lowFinale.rings ) ) }`, 'at least 90%, 90% of them, and 70% of its rings' );
	bar( seen.letGo.count > DAYS && seen.letGo.charged === 0, 'sets never gone within 40 units of that cost a step of the multiplier (set first, round 5: they are let go)', `${ seen.letGo.charged } of ${ seen.letGo.count + seen.letGo.charged }`, '0' );
	bar( mean( bold.score ) >= mean( timid.score ) * 1.3, 'scores of the timid and the bold player (set first)', `${ mean( timid.score ).toFixed( 0 ) } and ${ mean( bold.score ).toFixed( 0 ) }`, 'the bold at least 1.3 times the timid' );
	bar( bold.sundown >= DAYS * 0.85, 'afternoons the bold player sees the end of (set first, round 3: 82% at round 2)', percent( bold.sundown / DAYS ), 'at least 85%' );
	bar( mean( bold.lost ) >= mean( timid.lost ) + 0.2, 'hearts the timid and the bold player lose (set first)', `${ mean( timid.lost ).toFixed( 2 ) } and ${ mean( bold.lost ).toFixed( 2 ) }`, 'the bold at least 0.2 more' );
}

// 11. It gets harder.
console.log( '\n11. It gets harder' );
{
	const parts = [ 0, 1, 2 ].map( () => ( { gusts: 0, strength: 0, birds: 0, strikes: 0 } ) );
	const minutes = DAY.phases.map( ( phase, index ) => ( ( DAY.phases[ index + 1 ]?.from ?? DAY.length ) - phase.from ) / 60 );
	// The birds go home and the clouds hold their fire for the last light: sunset's hazards are counted over the time they are about.
	const about = minutes.map( ( each, index ) => ( index === 2 ? ( RING.finale.at - DAY.phases[ 2 ].from ) / 60 : each ) );
	for ( const plan of plans ) {
		for ( const gust of plan.wind.gusts ) {
			parts[ phaseAt( gust.at ) ].gusts++;
			parts[ phaseAt( gust.at ) ].strength += gust.strength;
		}
		for ( const flight of plan.birds ) {
			parts[ phaseAt( flight.at ) ].birds += flight.each.length;
		}
		for ( const storm of plan.storms ) {
			for ( const strike of storm.strikes ) {
				parts[ phaseAt( strike.at ) ].strikes++;
			}
		}
	}
	const rate = ( key, over = minutes ) => parts.map( ( part, index ) => part[ key ] / DAYS / over[ index ] );
	const rising = ( list, by = 1.15 ) => list[ 1 ] >= list[ 0 ] * by && list[ 2 ] >= list[ 1 ] * by;
	const strength = parts.map( ( part ) => part.strength / Math.max( 1, part.gusts ) );
	bar( rising( rate( 'gusts' ) ) && rising( strength ), 'gusts a minute, and how strong, in each part (set first)', `${ rate( 'gusts' ).map( ( each ) => each.toFixed( 1 ) ).join( ', ' ) }; ${ strength.map( ( each ) => each.toFixed( 2 ) ).join( ', ' ) }`, 'each at least 1.15 times the part before' );
	bar( rising( rate( 'birds', about ) ), 'birds a minute in each part, at sunset over the time before the last light (set first; round 5: the birds go home for the last light)', rate( 'birds', about ).map( ( each ) => each.toFixed( 1 ) ).join( ', ' ), 'each at least 1.15 times the part before' );
	bar( parts[ 0 ].strikes === 0 && parts[ 2 ].strikes > parts[ 1 ].strikes * 2, 'strikes in each part, over all afternoons (set first)', parts.map( ( part ) => part.strikes ).join( ', ' ), 'none in the first, and the last more than twice the second' );
	const pay = flown.sharp.phases.map( ( phase, index ) => phase.score / DAYS / minutes[ index ] );
	bar( rising( pay ), 'points a minute the sharp player scores in each part (set first, this round)', pay.map( ( each ) => each.toFixed( 0 ) ).join( ', ' ), 'each at least 1.15 times the part before' );
	const hits = flown.average.phases.map( ( phase, index ) => phase.hits / DAYS / about[ index ] );
	bar( hits[ 1 ] > hits[ 0 ] && hits[ 2 ] > hits[ 1 ], 'hits a minute the average player takes in each part, at sunset over the time before the last light (set first; round 5)', hits.map( ( each ) => each.toFixed( 2 ) ).join( ', ' ), 'rising' );
}

// 12. A mistake stings and no more.
console.log( '\n12. A mistake stings and no more' );
{
	const steep = seen.hitSteps.filter( ( [ was, now ] ) => now !== Math.max( 1, was - 2 ) );
	bar( seen.hitSteps.some( ( [ was ] ) => was > 3 ) && steep.length === 0, 'hits that take the multiplier down by anything but two steps (set first, round 3)', `${ steep.length } of ${ seen.hitSteps.length }${ steep.length ? ` (x${ steep[ 0 ][ 0 ] } to x${ steep[ 0 ][ 1 ] })` : '' }`, '0' );
	bar( seen.afterHit.rings > 100 && seen.afterHit.over === 0, 'first rings flown after a hit that are paid at more than the hit left of the multiplier (set first, round 4)', `${ seen.afterHit.over } of ${ seen.afterHit.rings }`, '0' );
	bar( seen.took.sweeps > 20 && seen.took.unclean === 0, 'chains finished after a cloud took a ring from them, with no hit, that are not counted clean (set first, round 4)', `${ seen.took.unclean } of ${ seen.took.sweeps }`, '0: a ring a cloud takes costs nothing' );
	bar( seen.hits > 100 && seen.hitHearts === 0, 'hits that cost anything but one heart (set first)', `${ seen.hitHearts } of ${ seen.hits }`, '0' );
	bar( seen.hitGaps >= KITE.tumble + KITE.safe - 0.05 && KITE.safe >= 2, 'soonest one hit follows another (set first)', `${ seen.hitGaps.toFixed( 2 ) } s`, 'at least 2.95 s' );
	const quick = Math.min( ...seen.downs );
	bar( seen.downs.length > 50 && quick >= 0.4, 'the least time a kite that comes down takes to flutter to the child before it is thrown up again (set first, this round)', `${ quick.toFixed( 2 ) } s over ${ seen.downs.length } landings`, 'at least 0.4 s: it is seen to come down' );
	bar( seen.causes.ended > 50 && seen.causes.wrong === 0, 'days cut short whose ending is not named for the hit that ended them (set first, this round)', `${ seen.causes.wrong } of ${ seen.causes.ended }`, '0' );
	const wrong = seen.missSteps.filter( ( [ was, now ] ) => now !== Math.max( 1, was - 1 ) );
	const lowered = seen.missSteps.filter( ( [ was ] ) => was > 1 ).length;
	bar( lowered > 100 && wrong.length === 0, 'missed sets that take the multiplier down by anything but one step (set first)', `${ wrong.length } of ${ seen.missSteps.length }${ wrong.length ? ` (x${ wrong[ 0 ][ 0 ] } to x${ wrong[ 0 ][ 1 ] })` : '' }`, '0' );
	let off = 0;
	for ( let streak = 0; streak < 40; streak++ ) {
		off += times( afterMiss( streak ) ) === Math.max( 1, times( streak ) - 1 ) && afterMiss( streak ) <= streak ? 0 : 1;
	}
	bar( off === 0, 'streaks from 0 to 39 that a miss does not leave one step down (set first)', off, '0' );
	// The same afternoon flown twice by the sharp player, once with the kite put in a tree half way through.
	const kept = [];
	let docked = 0;
	for ( let seed = 1; seed <= 40; seed++ ) {
		const clean = day( 'sharp', seed );
		let done = false;
		let had = 0;
		let fell = false;
		const snagged = day( 'sharp', seed, { tick: ( run ) => {
			fell ||= run.score < had;
			had = run.score;
			if ( ! done && run.time >= 90 && run.kite.safe <= 0 ) {
				done = true;
				run.kite.x = TREES[ 0 ].x + 8;
				run.kite.y = TREES[ 0 ].y;
			}
		} } );
		if ( clean.ended === 'sundown' && clean.score > 0 ) {
			kept.push( snagged.score / clean.score );
		}
		docked += fell ? 1 : 0;
	}
	bar( docked === 0, 'afternoons in which the sharp player\'s score goes down, with the kite put in a tree half way through (set after, round 6: sunset pays so much that the bar below cannot see a hit that takes points)', `${ docked } of 40`, '0' );
	bar( kept.length >= 30 && mean( kept ) >= 0.7, 'what is left of a sharp player\'s score after one hit half way through (set first)', `${ percent( mean( kept ) ) } over ${ kept.length } afternoons`, 'at least 70%' );
	const missing = flown.average.sets > 0 ? flown.average.missed / flown.average.sets : 1;
	bar( missing <= 0.25, 'sets of rings the average player misses (set first)', percent( missing ), 'at most 25%' );
}

// 13. The first seconds.
console.log( '\n13. The first seconds teach and forgive' );
{
	bar( seen.lessons.sets >= DAYS * 3 && seen.lessons.bad === 0, 'first three sets that are not one big ring, in no hurry, near where the kite starts (set first)', `${ seen.lessons.bad } of ${ seen.lessons.sets }${ seen.lessons.worst ? ` (${ seen.lessons.worst })` : '' }`, '0' );
	bar( flown.sloppy.lostEarly <= DAYS * 0.1, 'afternoons the sloppy player loses a heart in the first 25 s (set first)', `${ flown.sloppy.lostEarly } of ${ DAYS }`, 'at most 10%' );
	// A first day leans half as hard in its first part as the same afternoon does later on.
	const leans = plans.slice( 0, 40 ).map( ( plan ) => Math.abs( createPlan( plan.seed, { gentle: true } ).wind.keys[ 0 ].value / plan.wind.keys[ 0 ].value ) );
	bar( Math.max( ...leans ) <= 0.6 && Math.min( ...leans ) >= 0.3, 'how hard a first day leans in its first part, against the same afternoon on a later day (set first, round 3)', `${ Math.min( ...leans ).toFixed( 2 ) } to ${ Math.max( ...leans ).toFixed( 2 ) } times`, '0.3 to 0.6 times' );
	// A day as the page starts every one: the kite put in a tree at five seconds, and again at twenty.
	const run = createRun( { seed: 3, spare: SPARE.hits } );
	const heard = [];
	for ( let step = 0; step < 60 * 26; step++ ) {
		if ( step === 300 || step === 1200 ) {
			run.kite.safe = 0;
			run.kite.x = TREES[ 1 ].x - 8;
			run.kite.y = TREES[ 1 ].y;
		}
		advance( run );
		heard.push( ...run.events.filter( ( event ) => event.type === 'hit' || event.type === 'spared' ).map( ( event ) => event.type ) );
		run.events.length = 0;
	}
	bar( heard.join() === 'spared,hit' && run.hearts === DAY.hearts - 1, 'two early hits on a day with its spare heart (set first; round 5: every day has one)', `${ heard.join( ', ' ) || 'nothing' }, ${ run.hearts } hearts left`, 'the first forgiven, the second not' );
}

// 14. Variety.
console.log( '\n14. No two afternoons follow the same script' );
{
	const scripts = new Set();
	let early = 0;
	let right = 0;
	let second = 0;
	const firstBird = [];
	for ( const plan of plans ) {
		const all = [
			...plan.wind.gusts.map( ( gust ) => [ gust.at, gust.dir > 0 ? 'G>' : 'G<' ] ),
			...plan.wind.lulls.map( ( lull ) => [ lull.at, 'L' ] ),
			...plan.birds.map( ( flight ) => [ flight.at, `B${ flight.each.length }${ flight.dir > 0 ? '>' : '<' }` ] ),
			...plan.storms.map( ( storm ) => [ storm.at, 'S' ] ),
			...plan.rivals.map( ( rival ) => [ rival.at, rival.side > 0 ? 'R>' : 'R<' ] ),
		].sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
		scripts.add( all.slice( 0, 12 ).map( ( each ) => each[ 1 ] ).join( ' ' ) );
		early += plan.storms.some( ( storm ) => storm.at < DAY.phases[ 2 ].from ) ? 1 : 0;
		right += plan.rivals[ 0 ]?.side > 0 ? 1 : 0;
		second += plan.rivals.length > 1 ? 1 : 0;
		firstBird.push( plan.birds[ 0 ]?.at ?? 0 );
	}
	bar( scripts.size >= DAYS * 0.9, 'different orders the first twelve things come in (set first)', `${ scripts.size } in ${ DAYS } afternoons`, 'at least 90% of them different' );
	const share = ( count ) => count / DAYS;
	bar( share( early ) >= 0.2 && share( early ) <= 0.6 && share( right ) >= 0.3 && share( right ) <= 0.7 && share( second ) >= 0.35 && share( second ) <= 0.75, 'afternoons with an early storm cloud, with the rival on the right, with a second rival (set first)', `${ percent( share( early ) ) }, ${ percent( share( right ) ) }, ${ percent( share( second ) ) }`, '20 to 60%, 30 to 70%, 35 to 75%' );
	bar( Math.max( ...firstBird ) - Math.min( ...firstBird ) >= 2.5, 'how far apart the first bird of an afternoon can come (set first)', `${ ( Math.max( ...firstBird ) - Math.min( ...firstBird ) ).toFixed( 1 ) } s`, 'at least 2.5 s' );
}

// 15. Multiplier, tail and hearts.
console.log( '\n15. The multiplier, the tail and the hearts' );
{
	// Counted in rings flown in a row with nothing missed, in each part of the day, from nothing.
	const climb = ( phase, rings ) => {
		let streak = 0;
		for ( let ring = 0; ring < rings; ring++ ) {
			streak = SIM.bank ? streak + RUNGS.gain[ phase ] : gained( streak, phase );
		}
		return times( streak, phase );
	};
	const early = [ 0, 5, 6, 11, 12, 18, 99 ].map( ( rings ) => climb( 0, rings ) );
	const late = [ 0, 3, 4, 7, 8, 12, 16, 20, 24, 28, 99 ].map( ( rings ) => climb( 2, rings ) );
	bar( early.join() === '1,1,2,2,3,4,4' && late.join() === '1,1,2,2,3,4,5,6,7,8,8', 'the multiplier after 0, 5, 6, 11, 12, 18 and 99 rings in the first part, and after 0, 3, 4, 7, 8, 12, 16, 20, 24, 28 and 99 at sunset (set first, round 3; round 5: four in the first part)', `${ early.join( ', ' ) }; ${ late.join( ', ' ) }`, '1, 1, 2, 2, 3, 4, 4; 1, 1, 2, 2, 3, 4, 5, 6, 7, 8, 8' );
	const tops = [ 0, 1, 2 ].map( ( phase ) => climb( phase, 999 ) );
	bar( tops.join() === '4,5,8', 'the most the multiplier can be in each part of the day (set first, round 2; round 5: four in the first part)', tops.join( ', ' ), '4, 5, 8: there is a step still to climb to until sunset' );
	bar( seen.unpaid === 0, 'times the multiplier goes up with no ring or ribbon flown through, in all the sharp player\'s afternoons (set first, round 3)', seen.unpaid, '0: nothing is paid out by the day moving on' );
	const high = seen.tops.filter( ( top ) => top >= 6 ).length;
	bar( high >= seen.tops.length * 0.75, 'afternoons in which the sharp player gets to x6 or more (set first, round 3)', `${ high } of ${ seen.tops.length }`, 'at least 75%' );
	let shrinks = 0;
	for ( let flownSince = 1; flownSince < 99; flownSince++ ) {
		shrinks += tailFor( flownSince ) < tailFor( flownSince - 1 ) ? 1 : 0;
	}
	const lengths = [ 0, 4, 12, 20, 38, 70, 80, 99 ].map( ( rings ) => tailFor( rings ) );
	bar( shrinks === 0 && lengths[ 2 ] >= lengths[ 0 ] + 10 && lengths[ 4 ] >= lengths[ 3 ] + 8 && lengths[ 5 ] < 40 && lengths[ 6 ] === 40 && lengths[ 7 ] === 40, 'ribbons in the tail after 0, 4, 12, 20, 38, 70, 80 and 99 rings since the last hit (set first; round 5: it grows on until late in the day)', lengths.join( ', ' ), 'never fewer for more, at least 10 more at 12 than at 0, at least 8 more at 38 than at 20, short of 40 at 70, 40 from 80' );
	bar( seen.tail.misses > 100 && seen.tail.hits > 50 && seen.tail.wrong === 0, 'misses that shorten the tail, and hits that leave anything but half of it, in all the players\' afternoons (set first, round 5)', `${ seen.tail.wrong } of ${ seen.tail.misses + seen.tail.hits }${ seen.tail.worst ? ` (${ seen.tail.worst })` : '' }`, '0: a miss keeps the tail, a hit shakes half of it loose' );
	bar( DAY.hearts === 3, 'hearts (set first)', DAY.hearts, '3' );
	bar( seen.home.days > DAYS && seen.home.wrong === 0, 'afternoons flown to sundown with hearts left that are not paid a tenth of their score again for each one (set first, round 5)', `${ seen.home.wrong } of ${ seen.home.days }, ${ ( seen.home.paid / Math.max( 1, seen.home.days ) ).toFixed( 0 ) } points a day on average`, '0' );
}

// 16. Nothing throws, whatever the hand does.
console.log( '\n16. Nothing throws and nothing leaves the sky' );
{
	let threw = 0;
	let out = 0;
	const roll = rng( 77 );
	for ( let seed = 1; seed <= 20; seed++ ) {
		const run = createRun( { seed } );
		try {
			for ( let step = 0; step < 60 * 190 && ! run.over; step++ ) {
				const wild = roll();
				steer( run, wild < 0.01 ? NaN : wild < 0.02 ? 1e9 : wild < 0.03 ? -1e9 : ( roll() - 0.5 ) * 30, wild > 0.99 ? Infinity : ( roll() - 0.5 ) * 30 );
				advance( run );
				run.events.length = 0;
				const { kite, aim } = run;
				const inside = ( kite.down > 0 || ( kite.x >= KITE.edge - 1e-6 && kite.x <= WORLD.width - KITE.edge + 1e-6 && kite.y >= KITE.edge - 1e-6 && kite.y <= WORLD.floor + 6 ) ) && aim.x >= AIM.left - AIM.over && aim.x <= AIM.right + AIM.over && aim.y >= AIM.top && aim.y <= AIM.bottom && run.line >= LINE.least - 1e-6 && run.line <= LINE.most + 1e-6 && Number.isFinite( run.score );
				out += inside ? 0 : 1;
			}
		} catch {
			threw++;
		}
	}
	const threwFlying = Object.values( flown ).reduce( ( sum, all ) => sum + all.threw, 0 );
	bar( threw === 0 && threwFlying === 0 && out === 0, 'afternoons that throw, and steps the kite, the aim or the line is out of bounds, with a hand that asks for anything (set first)', `${ threw + threwFlying } and ${ out }`, '0 and 0' );
}

// 17. Sound.
console.log( '\n17. Sound is low key' );
{
	const made = { ...SOUNDS };
	CHIME.forEach( ( _, step ) => ( made[ `ring ${ step }` ] = chime( step ) ) );
	for ( let step = 0; step < 24; step++ ) {
		if ( tuneStep( step ).length ) {
			made[ `tune ${ step }` ] = tuneStep( step );
		}
	}
	const loudest = Object.entries( made ).map( ( [ name, notes ] ) => [ peak( notes ), name ] ).sort( ( a, b ) => b[ 0 ] - a[ 0 ] )[ 0 ];
	bar( loudest[ 0 ] <= MIX.limit + 1e-9, 'the loudest any one sound gets, all its notes added up (set first)', `${ loudest[ 0 ].toFixed( 3 ) } (${ loudest[ 1 ] })`, `at most ${ MIX.limit }` );
	const waves = Object.values( made ).flat().filter( ( [ , options ] ) => ! [ 'sine', 'triangle', undefined ].includes( options.wave ) ).length;
	bar( waves === 0, 'notes that are not sine or triangle waves (set first)', waves, '0' );
	const length = Math.max( ...Object.values( made ).map( ( notes ) => Math.max( ...notes.map( ( [ , { delay = 0, duration = 0.07 } ] ) => delay + duration ) ) ) );
	bar( length <= 1.2, 'the longest sound (set first)', `${ length.toFixed( 2 ) } s`, 'at most 1.2 s' );
	const climbs = CHIME.every( ( note, step ) => step === 0 || note > CHIME[ step - 1 ] ) && CHIME[ 0 ] >= 400 && CHIME[ CHIME.length - 1 ] <= 1800;
	bar( climbs, 'the notes a ring chimes through a chain (set first)', `${ CHIME[ 0 ] } to ${ CHIME[ CHIME.length - 1 ] } Hz`, 'each higher than the last, from 400 to 1800 Hz' );
	bar( TUNE.volume.bass + TUNE.volume.lead <= 0.02, 'how loud the music is, bass and tune together (set first)', ( TUNE.volume.bass + TUNE.volume.lead ).toFixed( 3 ), 'at most 0.02' );

	// Whole afternoons, heard as the page plays them: every sound at its moment, through the mixer, with the music on.
	const names = { launch: 'launch', sweep: 'sweep', ribbon: 'ribbon', miss: 'miss', gust: 'gust', lull: 'lull', bird: 'bird', storm: 'storm', strike: 'strike', rival: 'rival', phase: 'phase', spared: 'spared', hit: 'hit' };
	let worst = [ 0, '' ];
	let whole = 1;
	let sounding = 0;
	let stretch = 0;
	let heardDays = 0;
	const sum = ( notes, time ) => notes.reduce( ( total, each ) => total + level( each, time ), 0 );
	for ( const music of [ false, true ] ) {
		for ( let seed = 1; seed <= 6; seed++ ) {
			const mixer = createMixer();
			const spans = [];
			let beat = 0;
			let since = 0;
			const add = ( label, notes, now, first = false, ring = false ) => {
				const fitted = mixer.add( notes, now, first );
				if ( ring ) {
					whole = Math.min( whole, fitted.notes.length ? fitted.notes[ 0 ][ 1 ].volume / notes[ 0 ][ 1 ].volume : 0 );
				}
				for ( const [ , { delay = 0, duration = 0.07 } ] of fitted.notes ) {
					spans.push( [ now + delay, now + delay + duration ] );
				}
				const end = Math.max( now, ...mixer.notes.map( ( [ , { delay = 0, duration = 0.07 } ] ) => delay + duration ) );
				for ( let time = now; time < Math.min( end, now + 1.3 ); time += 0.0005 ) {
					const loud = sum( mixer.notes, time );
					if ( loud > worst[ 0 ] ) {
						worst = [ loud, `${ label } at ${ now.toFixed( 1 ) } s of seed ${ seed }${ music ? ', music on' : '' }` ];
					}
				}
			};
			const run = day( 'sharp', seed, {
				tick( each ) {
					since += music ? STEP : 0;
					if ( since >= TUNE.pace ) {
						since -= TUNE.pace;
						const bars = tuneStep( beat++ );
						if ( bars.length ) {
							add( 'the tune', bars, each.time );
						}
					}
				},
				watch( each, events ) {
					for ( const event of events ) {
						if ( event.type === 'ring' ) {
							add( 'a ring', chime( event.got - 1 ), each.time, MIX.first.includes( 'ring' ), true );
						} else if ( event.type === 'over' ) {
							add( 'the end', SOUNDS[ each.ended === 'sundown' ? 'sundown' : 'over' ], each.time );
							add( 'a new best', SOUNDS.best, each.time );
						} else if ( names[ event.type ] ) {
							add( event.type, SOUNDS[ names[ event.type ] ], each.time );
						}
					}
				},
			} );
			if ( ! music ) {
				// How much of the afternoon has anything sounding, and the longest stretch without a gap.
				spans.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
				let [ from, to ] = [ 0, 0 ];
				let total = 0;
				for ( const [ start, end ] of spans ) {
					if ( start > to ) {
						total += to - from;
						stretch = Math.max( stretch, to - from );
						[ from, to ] = [ start, end ];
					} else {
						to = Math.max( to, end );
					}
				}
				total += to - from;
				stretch = Math.max( stretch, to - from );
				sounding += total / run.time;
				heardDays++;
			}
		}
	}
	bar( worst[ 0 ] <= MIX.limit + 1e-9, 'the loudest everything sounding at once gets, through whole afternoons, music off and on (set first)', `${ worst[ 0 ].toFixed( 3 ) } (${ worst[ 1 ] })`, `at most ${ MIX.limit }` );
	bar( whole >= 0.999, 'least of itself a ring\'s chime is ever played at, under anything (set first)', whole.toFixed( 2 ), '1: never turned down, never left out' );
	bar( sounding / heardDays <= 0.3, 'share of an afternoon with any sound in it, music off (set first)', percent( sounding / heardDays ), 'at most 30%' );
	bar( stretch <= 2.5, 'the longest unbroken stretch of sound, music off (set first)', `${ stretch.toFixed( 2 ) } s`, 'at most 2.5 s: nothing drones' );

	// Bursts: eight sounds inside two thirds of a second, every other one a ring.
	const all = Object.keys( SOUNDS );
	const roll = rng( 5 );
	let burst = 0;
	for ( let round = 0; round < 300; round++ ) {
		const mixer = createMixer();
		let now = 0;
		for ( let count = 0; count < 8; count++ ) {
			now += roll() * 0.08;
			const ring = count % 2 === 1;
			mixer.add( ring ? chime( Math.floor( roll() * 8 ) ) : SOUNDS[ all[ Math.floor( roll() * all.length ) ] ], now, ring && MIX.first.includes( 'ring' ) );
			for ( let time = now; time < now + 0.7; time += 0.001 ) {
				burst = Math.max( burst, sum( mixer.notes, time ) );
			}
		}
	}
	// An audio clock that stops for twenty seconds and then starts again, as a stalled device or an interrupted
	// context does: a sound every 140 ms all the while, each note written down at the instant it is scheduled for.
	{
		const clock = { state: 'running', currentTime: 5 };
		const gate = createGate();
		const planned = [];
		let frozen = 0;
		for ( let wall = 0; wall < 40; wall += 0.14 ) {
			const stopped = wall >= 8 && wall < 28;
			const interrupted = wall >= 30 && wall < 34;
			clock.currentTime = stopped ? 13 : wall < 8 ? 5 + wall : 13 + ( wall - 28 );
			clock.state = interrupted ? 'interrupted' : 'running';
			const ring = Math.round( wall / 0.14 ) % 3 === 0;
			const notes = ring ? chime( 3 ) : SOUNDS[ all[ Math.round( wall / 0.14 ) % all.length ] ];
			const fitted = gate.fit( clock, wall, notes, ring && MIX.first.includes( 'ring' ) );
			// Sounds already playing are turned down from this instant, as the page turns its voices down.
			if ( fitted.duck < 1 ) {
				planned.forEach( ( each ) => ( each[ 1 ] = { ...each[ 1 ], cuts: [ ...( each[ 1 ].cuts || [] ), [ clock.currentTime, fitted.duck ] ] } ) );
			}
			for ( const [ frequency, options ] of fitted.notes ) {
				planned.push( [ frequency, { ...options, delay: clock.currentTime + ( options.delay || 0 ) } ] );
				frozen += ( stopped && wall > 8.2 ) || interrupted ? 1 : 0;
			}
		}
		let most = 0;
		for ( let time = 4.9; time < 30; time += 0.0005 ) {
			most = Math.max( most, sum( planned, time ) );
		}
		bar( most <= MIX.limit + 1e-9 && frozen === 0, 'the loudest everything gets when the audio clock stops for 20 s and a context is interrupted for 4 s while sounds keep being asked for, and notes scheduled once it has been stopped for a fifth of a second (set first, round 3; reworded round 4)', `${ most.toFixed( 3 ) }, ${ frozen } notes`, `at most ${ MIX.limit }, and none: a sound in the first tenth of a second of a stop cannot be told from two in one frame and is played; after that what cannot be played is dropped` );
	}
	bar( burst <= MIX.limit + 1e-9, 'the loudest eight sounds inside two thirds of a second get, half of them rings (set first)', burst.toFixed( 3 ), `at most ${ MIX.limit }` );
}

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } failures of ${ kinds.size } kinds` );
	for ( const [ kind, each ] of [ ...kinds ].sort( ( a, b ) => b[ 1 ].count - a[ 1 ].count ) ) {
		console.log( `  ${ String( each.count ).padStart( 4 ) } x  ${ kind }` );
		console.log( `          first: ${ each.first }` );
	}
	process.exit( 1 );
}
console.log( 'All checks passed.' );
