/**
 * Plays whole sessions of Frog clock headless, many times, and checks that
 * the tongue and the hands touch exactly when they look as if they do,
 * that every fly can be had, and that sessions come out the shape they
 * should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/frog-clock/tools/check-fair.mjs
 *
 * It plans real sessions (plan.js, clock.js), runs the real simulation
 * (sim.js) and plays it with players made of numbers (bot.js), seeded as
 * the page seeds them, so a failing session can be watched: open
 * ?debug=1&seed=N&autoplay=1&bot=NAME. --sessions=N sets how many seeds
 * each player plays: 100 unless said, and at least 10, since fewer is too
 * few for the shares and averages measured.
 *
 *   1. The same seed and the same player give the same session.
 *   2. Three hands, each at its own pace: the second hand goes round in 9,
 *      6 and 5 seconds, the minute hand once an hour, the hour hand from
 *      nine to twelve. Only in the last hour does the second hand turn
 *      back, four times, and it halts first so the turn is seen coming.
 *   3. A flick is about a quarter of a second, an hour is sixty seconds,
 *      and a session is three of them, each ended by the clock striking.
 *      The last swarm ends the session: when it has nothing left to eat,
 *      or when its time is up, with no breath after it.
 *   4. Every fly can be had: the plan finds a stretch of its life in which
 *      a flick gets through, and so does the real simulation, tried at it
 *      every twentieth of a second.
 *   5. The tongue and a hand touch when they overlap and only then. Every
 *      flick every player makes is gone over again, eight times a tick,
 *      with the hands at the widths they are drawn: none is pinched that
 *      cleared every hand, and none gets through a hand.
 *   6. No two things that sit still are near enough for a tap to mean
 *      either, and a tap a little off a fly goes to the fly.
 *   7. The first flies of a session land well clear of every hand.
 *   8. A golden fly lands behind the minute hand.
 *   9. It gets harder: houseflies and a few fireflies in the first hour,
 *      wasps and one golden fly in the second, dragonflies and more golden
 *      flies in the third, and more landings each hour. Flies come in
 *      bursts, more often each hour, so there is a choice to make. None
 *      that sits still lands in the hour hand's slice or within 6 degrees
 *      of it.
 *  10. Players come out apart, in score and in how far they get. A careful
 *      player always sees twelve; one who never looks at the hands never
 *      does; one who eats wasps is stung out.
 *  11. A firefly is only caught while it glows. A dragonfly is caught by a
 *      tap on it, even one that lands a fifth of a second late, or by one
 *      a little ahead of it; a tap well behind it or well ahead of it
 *      finds nothing.
 *  12. The multiplier is one more for every four catches in a row, up to
 *      eight; a row goes cold in two and a half seconds; a close shave
 *      pays four times as much, as the coaching says. A score has a rank, and the result says
 *      how far short of the best a near miss fell.
 *  13. The swarm is smaller for every heart lost; a heart comes back after
 *      each of the first two hours; the first pinch of a first session is
 *      forgiven, once.
 *  14. Nothing throws, whatever is tapped, and a tap that is not a number
 *      is not a flick.
 *  15. No sound is louder than 0.05 with all its notes added up, nor is
 *      everything sounding at once, through whole sessions. All are sine
 *      or triangle waves, none longer than 1.2 s, the tick is the quietest
 *      of them, and a catch is always played whole.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=dice       the session is not made from the seed alone       (1)
 *   --break=steady     the second hand never speeds up                   (2)
 *   --break=still      the second hand never turns back                  (2)
 *   --break=lurch      it turns back without halting                     (2, 10)
 *   --break=stuck      the minute and hour hands never move              (2)
 *   --break=early      the session ends after two hours                  (3)
 *   --break=linger     the last swarm is waited out, and a breath after  (3)
 *   --break=lastgasp   a tap kept as the last catch comes home is flicked (3)
 *   --break=lamplit    a firefly that leaves is drawn with a full glow   (11)
 *   --break=underpad   a hand pinches the tongue under the frog          (5)
 *   --break=fullring   the swarm is spread round the hour hand's slice too (13)
 *   --break=lazy       the tongue takes three times as long to come home (3)
 *   --break=wall       a housefly lands on the hour hand                 (4)
 *   --break=buried     a golden fly leaves before the hand is off it     (4)
 *   --break=fat        the second hand pinches three times as wide       (5)
 *   --break=sample     the hands are only looked at every fourth tick    (5)
 *   --break=ghost      the hands do not pinch at all                     (5, 10, 13)
 *   --break=crowd      flies land on top of one another                  (6)
 *   --break=loose      a tap goes to a fly a sixth of the face away      (6)
 *   --break=rough      the first flies land beside the second hand       (7)
 *   --break=open       a golden fly lands anywhere                       (8)
 *   --break=trickle    flies never come in bursts                        (9)
 *   --break=stubby     flies land in the hour hand's slice               (9)
 *   --break=sameround  every hour is like the first                      (9)
 *   --break=handout    points come with the time, not with the flies     (10, 12)
 *   --break=cat        nine lives                                        (10, 13)
 *   --break=honey      wasps are good to eat                             (10)
 *   --break=glowless   a firefly is caught in the dark                   (11)
 *   --break=magnet     a dragonfly is caught from far off                (11)
 *   --break=evenhanded a dragonfly must be tapped where it will be       (11)
 *   --break=plain      nothing is multiplied                             (12)
 *   --break=warm       a row of catches never goes cold                  (12)
 *   --break=rankless   every score is a tadpole's                        (12)
 *   --break=thankless  a close shave pays no more                        (12)
 *   --break=flatswarm  the swarm is the same whatever was lost           (13)
 *   --break=grudge     no heart comes back                               (13)
 *   --break=unspared   the first pinch is not forgiven                   (13)
 *   --break=nan        a tap that is not a number is flicked at          (14)
 *   --break=loud       the sound of the end is as loud as 0.08           (15)
 *   --break=square     the pinch is a square wave                        (15)
 *   --break=drone      the chime rings for three seconds                 (15)
 *   --break=ticky      the tick is as loud as a chime                    (15)
 *   --break=blare      sounds that land together are simply added        (15)
 *   --break=duckgulp   a catch makes way like any other sound            (15)
 */

import { TAU, DEG, SESSION, ROUND, HANDS, TONGUE, FLICK, OUT, FLIES, SWARM, COMBO, SNAP, APART, GENTLE, BURST, STUB, RANKS, comboTimes, rankFor, resultNote, blockAngle, wrap } from '../rules.js';
import { createClock, handAngles } from '../clock.js';
import { createPlan, openings, aimAt, isLit, flyAngle } from '../plan.js';
import { createRun, advance, fire, swarmSize } from '../sim.js';
import { createBot, drive } from '../bot.js';
import { createScene, sceneEvent, GLOW } from '../render.js';
import { SOUNDS, MIX, NOTES, gulpNotes, peak, createMixer, heard } from '../audio.js';

const MODES = [ 'underpad', 'handout', 'linger', 'lastgasp', 'lamplit', 'fullring', 'trickle', 'stubby', 'rankless', 'evenhanded', 'stuck', 'early', 'dice', 'steady', 'still', 'lurch', 'lazy', 'wall', 'buried', 'fat', 'sample', 'ghost', 'crowd', 'loose', 'rough', 'open', 'sameround', 'cat', 'honey', 'glowless', 'magnet', 'plain', 'warm', 'thankless', 'flatswarm', 'grudge', 'unspared', 'nan', 'loud', 'square', 'drone', 'ticky', 'blare', 'duckgulp' ];
// The breaks that are made here, to the table of sounds; every other is made inside the game by its name.
const HERE = [ 'lamplit', 'loud', 'square', 'drone', 'ticky', 'blare', 'duckgulp', 'rankless' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const broken = HERE.includes( sabotage ) ? '' : sabotage;
if ( 'sessions' in args && ! ( Number.isSafeInteger( Number( args.sessions ) ) && Number( args.sessions ) >= 10 ) ) {
	console.error( `--sessions=${ args.sessions } is not a whole number of 10 or more.` );
	process.exit( 2 );
}
const N = 'sessions' in args ? Number( args.sessions ) : 100;

if ( sabotage === 'lamplit' ) {
	GLOW.keep = false;
} else if ( sabotage === 'loud' ) {
	SOUNDS.over.forEach( ( [ , options ] ) => ( options.volume = 0.08 ) );
} else if ( sabotage === 'square' ) {
	SOUNDS.pinch[ 0 ][ 1 ].wave = 'square';
} else if ( sabotage === 'drone' ) {
	SOUNDS.chime[ 1 ][ 1 ].duration = 3;
} else if ( sabotage === 'ticky' ) {
	SOUNDS.tick[ 0 ][ 1 ].volume = 0.03;
} else if ( sabotage === 'blare' ) {
	MIX.duck = false;
} else if ( sabotage === 'rankless' ) {
	RANKS.length = 1;
} else if ( sabotage === 'duckgulp' ) {
	MIX.first.length = 0;
}

let failures = 0;
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( args.bars ) {
		console.log( `#bar\t${ ok ? 'ok' : 'FAIL' }\t${ label.replace( /\d+(\.\d+)?/g, '#' ) }` );
	}
	failures += ok ? 0 : 1;
};
const mean = ( list ) => list.reduce( ( sum, each ) => sum + each, 0 ) / Math.max( 1, list.length );
const percent = ( share ) => `${ Math.round( share * 100 ) }%`;
const degrees = ( angle ) => ( angle / DEG ).toFixed( 1 );
const seconds = ( count ) => count / 60;
// How wide a slice each hand blocks, from the widths the hands and the tongue are drawn at: not from the clock being checked.
const BLOCK = HANDS.map( blockAngle );
// How far, in angle, a touch may be out before it is called wrong: what falls between the eight looks a tick.
const HAIR = 0.5 * DEG;
// What a close shave pays, times its points: what the coaching promises, not what the rules happen to say.
const FOURFOLD = 4;

/** How far the nearest hand stays from touching a tongue at this angle, from one tick to another, looked at eight times a tick. Under zero is a touch. */
function clearance( clock, from, to, angle ) {
	let least = Infinity;
	for ( let tick = from; tick <= to + 1e-9; tick += 0.125 ) {
		const hands = handAngles( clock, tick );
		for ( let each = 0; each < hands.length; each++ ) {
			least = Math.min( least, Math.abs( wrap( hands[ each ] - angle ) ) - BLOCK[ each ] );
		}
	}
	return least;
}

// The most ticks a session can run: three rounds, and a second over. A loop over a session that goes past it has hung.
const LIMIT = SESSION.rounds * ROUND + 60;
// The steps each run has been looped over, counted here: a run whose clock stops would never reach LIMIT by its own.
const steps = new WeakMap();

/**
 * Whether a session has run past the longest any can be, by its own clock or by the steps it has been looped
 * over, whichever is first: call it once a step. If it has, that is a failed bar, naming where it hung.
 *
 * @param {Object} run
 * @param {string} who Who was playing it.
 * @return {boolean}
 */
function hung( run, who ) {
	const step = ( steps.get( run ) || 0 ) + 1;
	steps.set( run, step );
	if ( run.tick <= LIMIT && step <= LIMIT ) {
		return false;
	}
	bar( false, 'a session that never ends', `seed ${ run.seed }, ${ who }, tick ${ run.tick }, in its ${ run.phase }`, `over within ${ LIMIT } ticks` );
	return true;
}

/**
 * Plays one session.
 *
 * @param {string}   name  A player from PROFILES.
 * @param {number}   seed
 * @param {Object}   more
 * @param {Function} more.watch Called after every tick with the run, its events and the tick that passed.
 * @return {Object} The run, ended.
 */
function play( name, seed, { coached = false, watch } = {} ) {
	const run = createRun( { seed, coached, sabotage: broken } );
	const bot = createBot( name, seed );
	while ( run.phase !== 'over' && ! hung( run, name ) ) {
		const tick = run.tick;
		drive( bot, run );
		advance( run );
		watch?.( run, run.events, tick );
		run.events.length = 0;
	}
	return run;
}

/** A copy of a run that can be played on without touching the one it came from. */
const fork = ( run ) => ( { ...run, flies: run.flies.slice(), events: [], log: [], caught: { ...run.caught }, tongue: null, buffer: null, held: null, daze: 0 } );

console.log( `Frog clock fairness check, ${ N } sessions a player${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

// 1. The same seed, the same session.
console.log( '\n1. The same seed gives the same session' );
{
	let differ = 0;
	for ( let seed = 1; seed <= 8; seed++ ) {
		// The plan, every fly and every place in each swarm, as well as how the session went.
		const planned = ( fly ) => [ fly.type, fly.angle, fly.speed, fly.at, fly.land, fly.leave, fly.phase ];
		const sum = ( run ) => [ run.score, run.shots, run.tick, run.log.length, run.pinches, JSON.stringify( run.plan.rounds.map( ( round ) => [ round.flies.map( planned ), round.swarm.map( planned ) ] ) ) ].join();
		differ += sum( play( 'average', seed ) ) === sum( play( 'average', seed ) ) ? 0 : 1;
	}
	bar( differ === 0, 'sessions that differ when played twice from the same seed', `${ differ } of 8`, '0' );
}

// 2. The hands.
console.log( '\n2. Three hands, each at its own pace' );
{
	const clock = createClock( 3, broken );
	const speed = ( tick, hand ) => wrap( handAngles( clock, tick + 1 )[ hand ] - handAngles( clock, tick )[ hand ] );
	const round = [ 0, 1, 2 ].map( ( each ) => TAU / Math.abs( speed( each * ROUND + 60, 2 ) ) / 60 );
	bar( Math.abs( round[ 0 ] - 9 ) < 0.01 && Math.abs( round[ 1 ] - 6 ) < 0.01 && Math.abs( round[ 2 ] - 5 ) < 0.01, 'seconds the second hand takes to go round, in each hour', round.map( ( each ) => each.toFixed( 1 ) ).join( ', ' ), '9, 6 and 5: about 6, and faster each hour' );
	const minute = ( speed( 100, 1 ) * SESSION.hour ) / TAU;
	const hour = [ 0, SESSION.hour, ROUND * 2 + SESSION.hour ].map( ( tick ) => ( ( handAngles( clock, tick )[ 0 ] / TAU ) * 12 ).toFixed( 0 ) );
	bar( Math.abs( minute - 1 ) < 1e-6 && hour.join() === '9,10,12', 'turns the minute hand makes in an hour, and where the hour hand points at the start, after one hour and at the end', `${ minute.toFixed( 2 ) }; ${ hour.join( ', ' ) }`, '1; 9, 10, 12' );
	const turns = [ 0, 0, 0 ];
	let shortest = Infinity;
	let way = Math.sign( speed( 0, 2 ) );
	let halted = 0;
	for ( let tick = 1; tick < ROUND * SESSION.rounds; tick++ ) {
		const now = Math.sign( speed( tick, 2 ) );
		if ( now === 0 ) {
			halted++;
		} else {
			if ( now !== way && tick % ROUND !== 0 ) {
				turns[ Math.floor( tick / ROUND ) ]++;
				shortest = Math.min( shortest, halted );
			}
			way = now;
			halted = 0;
		}
	}
	bar( turns.join() === '0,0,4', 'times the second hand turns back, in each hour', turns.join( ', ' ), '0, 0, 4' );
	bar( shortest >= 24 && shortest < Infinity, 'the shortest halt before it turns back', shortest < Infinity ? `${ seconds( shortest ).toFixed( 2 ) } s` : 'it never turns', 'at least 0.4 s' );
}

// 3. How long things take.
console.log( '\n3. A flick, an hour, a session' );
{
	const run = createRun( { seed: 2, sabotage: broken } );
	const chimes = [];
	let flick = 0;
	fire( run, handAngles( run.clock, 0 )[ 0 ] + Math.PI );
	while ( run.phase !== 'over' && ! hung( run, 'one flick and nothing more' ) ) {
		advance( run );
		flick += run.tongue ? 1 : 0;
		run.events.forEach( ( event ) => event.type === 'chime' && chimes.push( run.tick - 1 ) );
		run.events.length = 0;
	}
	const hours = chimes.map( ( tick, index ) => seconds( tick - index * ROUND ) );
	bar( flick + 1 >= 12 && flick + 1 <= 18 && chimes.length === 3 && hours.every( ( each ) => each === 60 ) && run.ended === 'twelve', 'how long a flick takes, how many times the clock strikes, and how long into its hour each time', `${ seconds( flick + 1 ).toFixed( 2 ) } s; ${ chimes.length }; ${ hours.join( ', ' ) } s`, '0.2 to 0.3 s; 3; 60 s each' );
	const whole = seconds( ROUND * 2 + SESSION.hour + SESSION.swarm - SWARM.tail );
	bar( Math.abs( seconds( run.tick ) - whole ) < 0.1 && run.lives === SESSION.lives && run.score === 0, 'how long a session left alone lasts, and the hearts and the score it ends with', `${ seconds( run.tick ).toFixed( 1 ) } s, ${ run.lives }, ${ run.score }`, `two hours with their swarm and a breath, and a third that ends as its swarm leaves: ${ whole.toFixed( 1 ) } s; 3, 0: the hands only hurt a tongue` );
	// And one in which every fly of the last swarm is eaten: it ends on that beat.
	let waited = 0;
	let ended = 0;
	for ( let seed = 1; seed <= 6; seed++ ) {
		let last = 0;
		const eaten = play( 'perfect', seed, { watch: ( now, events, tick ) => events.some( ( event ) => event.type === 'gulp' ) && ( last = tick ) } );
		waited = Math.max( waited, eaten.tick - last );
		ended = Math.max( ended, seconds( eaten.tick ) );
	}
	bar( waited <= 2 && ended < whole - 0.5, 'the longest the session goes on after the last fly of the last swarm is swallowed, when all of it is eaten, and the latest such a session ends', `${ seconds( waited ).toFixed( 2 ) } s, at ${ ended.toFixed( 1 ) } s`, `at most 0.03 s, before ${ ( whole - 0.5 ).toFixed( 1 ) } s: nobody waits on an empty dial` );
	// And a tap kept as the tongue comes home with the last of it, down to one heart, at the hour hand: the catch
	// still ends the session at twelve, and the tap is never flicked.
	let kept = 0;
	let robbed = 0;
	for ( let seed = 1; seed <= 6; seed++ ) {
		const run = createRun( { seed, sabotage: broken } );
		const bot = createBot( 'perfect', seed );
		let shots = -1;
		while ( run.phase !== 'over' && ! hung( run, 'perfect, with a tap kept at the end' ) ) {
			const last = run.round + 1 >= SESSION.rounds && run.phase === 'swarm' && run.swarmNext >= run.swarm.length && run.tongue?.carry && ! run.flies.some( ( fly ) => fly.type !== 'wasp' );
			if ( shots < 0 && last && run.tick - run.tongue.from >= FLICK - TONGUE.buffer ) {
				run.lives = 1;
				if ( fire( run, handAngles( run.clock, run.tick )[ 0 ] ) === 'queued' ) {
					shots = run.shots;
					kept++;
				}
			} else if ( shots < 0 ) {
				drive( bot, run );
			}
			advance( run );
			run.events.length = 0;
		}
		robbed += shots >= 0 && ( run.ended !== 'twelve' || run.shots > shots ) ? 1 : 0;
	}
	bar( kept >= 3 && robbed === 0, 'sessions in which a tap kept as the tongue comes home with the last fly of the last swarm is flicked, or ends them out of hearts', `${ robbed } of ${ kept }`, 'none, of at least 3: the last catch ends the session' );
}

// 4. Every fly can be had.
console.log( '\n4. Every fly can be had' );
{
	let flies = 0;
	let shut = 0;
	let worst = '';
	for ( let seed = 1; seed <= N; seed++ ) {
		const plan = createPlan( seed, broken );
		for ( const round of plan.rounds ) {
			for ( const fly of [ ...round.flies, ...round.swarm ] ) {
				if ( fly.type === 'wasp' ) {
					continue;
				}
				flies++;
				if ( openings( plan.clock, fly ).longest < FLIES[ fly.type ].window ) {
					shut++;
					worst ||= `seed ${ seed }, a ${ fly.type } at ${ seconds( fly.land ).toFixed( 1 ) } s`;
				}
			}
		}
	}
	bar( flies > N * 100 && shut === 0, 'flies with no stretch of their life, as long as their kind is promised, in which a flick gets through', `${ shut } of ${ flies }${ worst ? ` (${ worst })` : '' }`, '0' );

	// The same question put to the simulation itself: a flick, begun every third tick of the fly's life.
	let tried = 0;
	let never = 0;
	// Flies that came in a run but were never tried at all, so that nothing was found out about them.
	let untried = 0;
	let unseen = '';
	worst = '';
	for ( let seed = 1; seed <= 5; seed++ ) {
		const run = createRun( { seed, sabotage: broken } );
		const had = new Set();
		const seen = new Map();
		while ( run.phase !== 'over' && ! hung( run, 'nobody, flicks tried on copies' ) ) {
			if ( run.tick % 3 === 0 ) {
				for ( const fly of run.flies ) {
					if ( fly.type === 'wasp' || had.has( fly.id ) ) {
						continue;
					}
					seen.set( fly.id, fly );
					const trial = fork( run );
					fire( trial, aimAt( fly, trial.tick ) );
					for ( let step = 0; step < FLICK * 3 + 2 && trial.phase !== 'over'; step++ ) {
						advance( trial );
					}
					if ( trial.log.some( ( line ) => line.id === fly.id && line.fate === 'caught' ) ) {
						had.add( fly.id );
					}
				}
			}
			advance( run );
			run.events.length = 0;
		}
		tried += seen.size;
		for ( const [ id, fly ] of seen ) {
			if ( ! had.has( id ) ) {
				never++;
				worst ||= `seed ${ seed }, a ${ fly.type } at ${ seconds( fly.land ).toFixed( 1 ) } s`;
			}
		}
		// Every fly that came, by what the run itself kept of it: each that has gone, and each still on the face.
		for ( const fly of [ ...run.log, ...run.flies ] ) {
			if ( fly.type !== 'wasp' && ! seen.has( fly.id ) ) {
				untried++;
				unseen ||= `seed ${ seed }, fly ${ fly.id }, a ${ fly.type }`;
			}
		}
	}
	bar( tried > 500 && never === 0 && untried === 0, 'flies the simulation never lets a flick have, tried every twentieth of a second of their lives, and flies that came and were never tried', `${ never } of ${ tried }${ worst ? ` (${ worst })` : '' }, ${ untried }${ unseen ? ` (${ unseen })` : '' }`, '0, 0' );
}

// The players' sessions, watched for everything below.
const NAMES = [ 'never', 'masher', 'sloppy', 'average', 'sharp', 'perfect', 'patient', 'glutton', 'chaser', 'moth' ];
const played = Object.fromEntries( NAMES.map( ( name ) => [ name, { score: [], twelve: 0, lost: [], pinches: 0, stings: 0, caught: 0, shots: 0, dragons: 0, colds: 0, closes: 0, darkMisses: 0, rounds: [] } ] ) );
const seen = { flicks: 0, pinched: 0, falsePinch: 0, through: 0, worstPinch: '', worstThrough: '', gulps: 0, mispaid: 0, darkCatch: 0, fireflies: 0, padPinch: 0, leftDark: 0, leftLit: 0, leftTurning: 0, leftWrong: 0, stingCost: 0, stings: 0, pinchCost: 0, pinches: 0 };
for ( const name of NAMES ) {
	for ( let seed = 1; seed <= N; seed++ ) {
		let flick = null;
		let combo = 0;
		let lives = 0;
		// Goes over a flick that has ended, or been pinched.
		const settle = ( now, tick, pinched ) => {
			// Only while some of the tongue is out past the pad: as the tip comes home under the frog, a hand misses it.
			const room = clearance( now.clock, flick.from, Math.min( tick + 1, flick.from + OUT ), flick.angle );
			if ( pinched ) {
				seen.pinched++;
				if ( room > HAIR ) {
					seen.falsePinch++;
					seen.worstPinch ||= `${ name }, seed ${ seed }, ${ seconds( tick ).toFixed( 1 ) } s: clear by ${ degrees( room ) } degrees`;
				}
			} else if ( room < -HAIR ) {
				seen.through++;
				seen.worstThrough ||= `${ name }, seed ${ seed }, ${ seconds( tick ).toFixed( 1 ) } s: ${ degrees( -room ) } degrees into a hand`;
			}
		};
		const run = play( name, seed, {
			watch( now, events, tick ) {
				let pinch = null;
				for ( const event of events ) {
					if ( event.type === 'fire' ) {
						// A tap kept for the tongue coming home is fired the tick the last flick ends: that one first.
						if ( flick ) {
							settle( now, tick, false );
						}
						flick = { from: now.tongue ? now.tongue.from : tick, angle: event.angle };
						seen.flicks++;
					} else if ( event.type === 'pinch' ) {
						pinch = event;
						seen.pinches++;
						seen.padPinch += event.age >= OUT ? 1 : 0;
						seen.pinchCost += lives - event.lives === 1 ? 0 : 1;
						combo = 0;
					} else if ( event.type === 'catch' ) {
						if ( event.fly.type === 'firefly' ) {
							seen.fireflies++;
							seen.darkCatch += isLit( event.fly, tick + 1 ) ? 0 : 1;
						}
					} else if ( event.type === 'gulp' ) {
						const due = FLIES[ event.fly.type ].points * comboTimes( combo ) * ( event.close ? FOURFOLD : 1 );
						seen.gulps++;
						seen.mispaid += due === event.points ? 0 : 1;
						combo++;
						played[ name ].dragons += event.fly.type === 'dragon' ? 1 : 0;
					} else if ( event.type === 'miss' ) {
						combo = 0;
						played[ name ].darkMisses += event.dark ? 1 : 0;
					} else if ( event.type === 'sting' ) {
						combo = 0;
						seen.stings++;
						seen.stingCost += lives - event.lives === 1 ? 0 : 1;
					} else if ( event.type === 'cold' ) {
						combo = 0;
						played[ name ].colds++;
					} else if ( event.type === 'left' && event.fly.type === 'firefly' ) {
						// Drawn as the page draws it flying off: with the lamp it had, and never the full glow that says safe.
						// Its lamp is the one it had on the tick it left; the page is told of it a tick on, as here.
						const scene = createScene();
						sceneEvent( scene, event, now.tick );
						const lit = isLit( event.fly, tick );
						seen[ lit ? 'leftLit' : 'leftDark' ]++;
						seen.leftTurning += lit !== isLit( event.fly, tick + 1 ) ? 1 : 0;
						seen.leftWrong += scene.away[ 0 ].lit !== lit || scene.away[ 0 ].full ? 1 : 0;
					}
				}
				lives = now.lives;
				// The flick that was in the air has ended, or been pinched: go over it again.
				if ( flick && ( pinch || ! now.tongue || now.tongue.from !== flick.from ) ) {
					settle( now, tick, Boolean( pinch ) );
					flick = now.tongue && now.tongue.from !== flick.from ? { from: now.tongue.from, angle: now.tongue.angle } : null;
				}
			},
		} );
		const row = played[ name ];
		row.score.push( run.score );
		row.twelve += run.ended === 'twelve' ? 1 : 0;
		row.lost.push( run.pinches + run.stings - run.spared );
		row.pinches += run.pinches;
		row.stings += run.stings;
		row.caught += Object.values( run.caught ).reduce( ( sum, each ) => sum + each, 0 );
		row.shots += run.shots;
		row.closes += run.closes;
		row.rounds.push( run.round + 1 );
	}
}

// 5. Touching.
console.log( '\n5. The tongue and a hand touch when they overlap, and only then' );
bar( seen.padPinch === 0, 'pinches of a tongue already back under the frog, in the last tick of its flick', `${ seen.padPinch } of ${ seen.pinches }`, '0' );
bar( seen.pinched > N * 5 && seen.falsePinch === 0, 'pinches in which the tongue was clear of every hand by more than half a degree, all the while it was out', `${ seen.falsePinch } of ${ seen.pinched }${ seen.worstPinch ? ` (${ seen.worstPinch })` : '' }`, '0' );
bar( seen.flicks > N * 500 && seen.through === 0, 'flicks that went more than half a degree into a hand and were not pinched', `${ seen.through } of ${ seen.flicks }${ seen.worstThrough ? ` (${ seen.worstThrough })` : '' }`, '0' );

// 6. A tap means one thing.
console.log( '\n6. A tap means one fly' );
{
	let nearest = Infinity;
	for ( let seed = 1; seed <= N; seed++ ) {
		const plan = createPlan( seed, broken );
		for ( const round of plan.rounds ) {
			const all = [ ...round.flies, ...round.swarm ].filter( ( fly ) => ! fly.speed );
			for ( let one = 0; one < all.length; one++ ) {
				for ( let two = one + 1; two < all.length; two++ ) {
					if ( all[ one ].at < all[ two ].leave && all[ two ].at < all[ one ].leave ) {
						nearest = Math.min( nearest, Math.abs( wrap( all[ one ].angle - all[ two ].angle ) ) );
					}
				}
			}
		}
	}
	// And a dragonfly flies in on top of nothing: where it comes in is clear until it has set off.
	let entries = Infinity;
	for ( let seed = 1; seed <= N; seed++ ) {
		const flies = createPlan( seed, broken ).rounds[ 2 ].flies;
		for ( const dragon of flies.filter( ( fly ) => fly.speed ) ) {
			for ( const other of flies.filter( ( fly ) => ! fly.speed && fly.at < dragon.land + 30 && dragon.at < fly.leave ) ) {
				entries = Math.min( entries, Math.abs( wrap( other.angle - dragon.angle ) ) );
			}
		}
	}
	bar( entries >= APART - 1e-9 && entries < Infinity, 'the nearest a dragonfly flies in to something that sits still', `${ degrees( entries ) } degrees`, `at least ${ degrees( APART ) }` );
	bar( nearest >= APART - 1e-9 && APART >= 2 * SNAP, 'the nearest two things that sit still are to each other while both are there, against the slice a tap on either takes', `${ degrees( nearest ) } degrees, a slice of ${ degrees( 2 * SNAP ) }`, `at least ${ degrees( APART ) }, and no less than the slice` );

	// A run with one fly sitting on the face: a tap a little off it, and one well off it.
	const run = createRun( { seed: 4, sabotage: broken } );
	while ( ! run.flies.some( ( fly ) => fly.land <= run.tick && ! fly.speed ) && run.phase !== 'over' && ! hung( run, 'nobody, waiting for a fly that sits still' ) ) {
		advance( run );
	}
	run.events.length = 0;
	const fly = run.flies.find( ( each ) => each.land <= run.tick && ! each.speed );
	const tap = ( off ) => {
		if ( ! fly ) {
			return { target: -2, off: 9 };
		}
		const trial = fork( run );
		fire( trial, fly.angle + off );
		return trial.tongue ? { target: trial.tongue.target, off: Math.abs( wrap( trial.tongue.angle - fly.angle ) ) } : { target: -2, off: 9 };
	};
	const near = tap( SNAP - 2 * DEG );
	const far = tap( SNAP + 4 * DEG );
	bar( fly && near.target === fly.id && near.off < 1e-9 && far.target === -1 && Math.abs( far.off - SNAP - 4 * DEG ) < 1e-9, `where the tongue goes for a tap ${ degrees( SNAP - 2 * DEG ) } degrees off a fly, and for one ${ degrees( SNAP + 4 * DEG ) } degrees off it`, `${ fly && near.target === fly.id ? 'to the fly' : 'not to the fly' }, ${ far.target === -1 ? 'where the tap was' : 'to the fly' }`, 'to the fly, where the tap was' );
}

// 7 and 8 and 9. What lands, and where.
console.log( '\n7 to 9. What lands, where and when' );
{
	let rough = 0;
	let firsts = 0;
	let goldens = 0;
	let behind = 0;
	let wrongKinds = 0;
	let missing = 0;
	const landings = [ 0, 0, 0 ];
	const allowed = [ [ 'house', 'firefly' ], [ 'house', 'firefly', 'wasp', 'golden' ], [ 'house', 'firefly', 'wasp', 'dragon', 'golden' ] ];
	const needed = [ [ 'house' ], [ 'house', 'firefly', 'wasp', 'golden' ], [ 'house', 'wasp', 'dragon', 'golden' ] ];
	const quick = [ 0, 0, 0 ];
	const later = [ 0, 0, 0 ];
	let stubbed = 0;
	let sitting = 0;
	let nearest = Infinity;
	for ( let seed = 1; seed <= N; seed++ ) {
		const plan = createPlan( seed, broken );
		for ( const fly of plan.rounds[ 0 ].flies.filter( ( each ) => each.type !== 'wasp' ).slice( 0, 3 ) ) {
			firsts++;
			const hands = handAngles( plan.clock, fly.land );
			const open = openings( plan.clock, fly );
			rough += hands.every( ( hand ) => Math.abs( wrap( hand - fly.angle ) ) >= GENTLE.clear - 1e-9 ) && open.longest >= GENTLE.window ? 0 : 1;
		}
		plan.rounds.forEach( ( round, index ) => {
			landings[ index ] += round.flies.length;
			// Landings that come within half a second of the one before, once the hour is under way.
			round.flies.forEach( ( fly, place ) => {
				if ( place && fly.at - index * ROUND > 8 * 60 && fly.type !== 'golden' && round.flies[ place - 1 ].type !== 'golden' ) {
					later[ index ]++;
					quick[ index ] += fly.at - round.flies[ place - 1 ].at <= 30 ? 1 : 0;
				}
			} );
			// How near anything that sits still, the golden fly apart, comes to the hour hand's slice as it lands and as it leaves.
			for ( const fly of [ ...round.flies, ...round.swarm ].filter( ( each ) => ! each.speed && each.type !== 'golden' ) ) {
				sitting++;
				const room = Math.min( ...[ fly.land, fly.leave ].map( ( when ) => Math.abs( wrap( handAngles( plan.clock, when )[ 0 ] - fly.angle ) ) - BLOCK[ 0 ] ) );
				nearest = Math.min( nearest, room );
				stubbed += room < STUB - 1e-9 ? 1 : 0;
			}
			const kinds = new Set( round.flies.map( ( fly ) => fly.type ) );
			wrongKinds += [ ...kinds ].filter( ( kind ) => ! allowed[ index ].includes( kind ) ).length;
			missing += needed[ index ].filter( ( kind ) => ! kinds.has( kind ) ).length;
			for ( const fly of round.flies.filter( ( each ) => each.type === 'golden' ) ) {
				goldens++;
				behind += Math.abs( wrap( handAngles( plan.clock, fly.land )[ 1 ] - fly.angle ) ) < BLOCK[ 1 ] ? 1 : 0;
			}
		} );
	}
	bar( firsts === N * 3 && rough === 0, `the first three flies of a session that land within ${ degrees( GENTLE.clear ) } degrees of a hand, or cannot be had for ${ seconds( GENTLE.window ) } s on end`, `${ rough } of ${ firsts }`, '0' );
	bar( goldens >= N * 4 && behind === goldens, 'golden flies a session, and those that land where the minute hand is in the way', `${ ( goldens / N ).toFixed( 1 ) }, ${ behind } of ${ goldens }`, 'at least 4, all of them' );
	bar( wrongKinds === 0 && missing === 0, 'kinds that land in an hour they should not, and kinds an hour should have and does not: houseflies and fireflies, then wasps and a golden fly, then dragonflies and more golden flies', `${ wrongKinds } and ${ missing }`, '0 and 0' );
	const bursts = quick.map( ( count, index ) => count / Math.max( 1, later[ index ] ) );
	bar( bursts.every( ( share, index ) => share >= BURST.chance[ index ] * 0.6 ) && bursts[ 0 ] < bursts[ 1 ] && bursts[ 1 ] < bursts[ 2 ], 'the share of landings that come within half a second of the one before, in each hour', bursts.map( percent ).join( ', ' ), `at least ${ BURST.chance.map( ( chance ) => percent( chance * 0.6 ) ).join( ', ' ) }, and more in each hour than the one before: flies come in bursts, more as the session goes on` );
	bar( sitting > N * 100 && stubbed === 0, `things that sit still, golden flies apart, that land or leave within ${ degrees( STUB ) } degrees of the slice the hour hand blocks`, `${ stubbed } of ${ sitting }, the nearest ${ degrees( nearest ) } degrees clear`, '0' );
	const each = landings.map( ( count ) => count / N );
	bar( each[ 1 ] >= each[ 0 ] * 1.15 && each[ 2 ] >= each[ 1 ] * 1.1, 'landings in each hour', each.map( ( count ) => count.toFixed( 0 ) ).join( ', ' ), 'each at least 1.15 and 1.1 times the hour before' );
}

// 10. The players.
console.log( '\n10. Players come out apart' );
console.log( '        player    score  twelve  hours  hearts lost  shots  caught  pinched  stung' );
for ( const name of NAMES ) {
	const row = played[ name ];
	console.log( `        ${ name.padEnd( 8 ) } ${ mean( row.score ).toFixed( 0 ).padStart( 6 ) }  ${ percent( row.twelve / N ).padStart( 6 ) }  ${ mean( row.rounds ).toFixed( 1 ).padStart( 5 ) }  ${ mean( row.lost ).toFixed( 2 ).padStart( 11 ) }  ${ ( row.shots / N ).toFixed( 0 ).padStart( 5 ) }  ${ ( row.caught / N ).toFixed( 0 ).padStart( 6 ) }  ${ ( row.pinches / N ).toFixed( 1 ).padStart( 7 ) }  ${ ( row.stings / N ).toFixed( 1 ).padStart( 5 ) }` );
}
{
	const [ low, middle, high ] = [ 'sloppy', 'average', 'sharp' ].map( ( name ) => mean( played[ name ].score ) );
	bar( middle >= low * 1.5 && high >= middle * 1.3, 'scores of the sloppy, average and sharp players', `${ low.toFixed( 0 ) }, ${ middle.toFixed( 0 ) }, ${ high.toFixed( 0 ) }`, 'each at least 1.5 and 1.3 times the one before' );
	bar( played.sloppy.twelve <= N * 0.2 && played.average.twelve >= N * 0.3 && played.average.twelve <= N * 0.85 && played.sharp.twelve >= N * 0.8, 'sessions they see twelve o\'clock in', [ 'sloppy', 'average', 'sharp' ].map( ( name ) => percent( played[ name ].twelve / N ) ).join( ', ' ), 'at most 20%, 30% to 85%, at least 80%' );
	bar( played.patient.twelve === N && mean( played.patient.lost ) === 0 && mean( played.patient.score ) >= middle, 'a careful player who sees exactly and takes their time: sessions they see twelve in, hearts they lose, and their score', `${ played.patient.twelve } of ${ N }, ${ mean( played.patient.lost ).toFixed( 2 ) }, ${ mean( played.patient.score ).toFixed( 0 ) }`, `all, none, at least the average player's ${ middle.toFixed( 0 ) }` );
	bar( played.masher.twelve <= N * 0.05 && mean( played.masher.score ) <= low, 'a player who taps everything and never looks at the hands: sessions they see twelve in, and their score', `${ played.masher.twelve } of ${ N }, ${ mean( played.masher.score ).toFixed( 0 ) }`, `at most 5%, at most the sloppy player's ${ low.toFixed( 0 ) }` );
	bar( played.glutton.twelve === 0 && seen.stings > N && seen.stingCost === 0, 'sessions a player who eats wasps sees twelve in, and stings that cost anything but one heart', `${ played.glutton.twelve } of ${ N }, ${ seen.stingCost } of ${ seen.stings }`, 'none, 0' );
}

// 11. Fireflies and dragonflies.
console.log( '\n11. A firefly while it glows, a dragonfly by leading it' );
bar( seen.leftDark > N && seen.leftLit > N && seen.leftTurning > 0 && seen.leftWrong === 0, 'fireflies drawn flying off with another lamp than they had on the tick they left, or with the full glow that says safe', `${ seen.leftWrong } of ${ seen.leftDark + seen.leftLit }, ${ seen.leftDark } of them dark, ${ seen.leftTurning } changing the tick after`, '0, of some that leave dark, some lit and some about to change' );
bar( seen.fireflies > N * 10 && seen.darkCatch === 0 && played.moth.darkMisses >= N * 5, 'fireflies caught while dark, and flicks a player who does not wait for the glow wastes on a dark one, a session', `${ seen.darkCatch } of ${ seen.fireflies }, ${ ( played.moth.darkMisses / N ).toFixed( 1 ) }`, '0, at least 5' );
bar( played.perfect.dragons >= N * 3 && played.chaser.dragons <= played.perfect.dragons * 0.25, 'dragonflies a session caught by a player who leads them, and by one who taps well behind them', `${ ( played.perfect.dragons / N ).toFixed( 1 ) } and ${ ( played.chaser.dragons / N ).toFixed( 1 ) }`, 'at least 3, and at most a quarter as many' );
{
	// Taps at where a dragonfly was a while ago, or will be in a while, with every hand well out of the way.
	const tally = ( back ) => {
		let tried = 0;
		let caught = 0;
		for ( let seed = 1; seed <= 10; seed++ ) {
			const run = createRun( { seed, sabotage: broken } );
			while ( run.phase !== 'over' && ! hung( run, `taps ${ back } ticks off a dragonfly` ) ) {
				const fly = run.flies.find( ( each ) => each.speed && each.land + 30 <= run.tick && each.leave > run.tick + 30 );
				if ( fly && run.tick % 40 === 0 && ! run.tongue && run.daze <= 0 ) {
					const angle = flyAngle( fly, run.tick - back );
					const alone = run.flies.every( ( other ) => other === fly || Math.abs( wrap( flyAngle( other, run.tick ) - angle ) ) > 40 * DEG );
					if ( alone && clearance( run.clock, run.tick, run.tick + FLICK, angle ) > 30 * DEG ) {
						const trial = fork( run );
						fire( trial, angle );
						for ( let step = 0; step < FLICK + 2; step++ ) {
							advance( trial );
						}
						tried++;
						caught += trial.log.some( ( line ) => line.id === fly.id && line.fate === 'caught' ) ? 1 : 0;
					}
				}
				advance( run );
				run.events.length = 0;
			}
		}
		return `${ caught } of ${ tried }`;
	};
	const [ on, late, ahead, behind, beyond ] = [ 0, 12, -6, 18, -16 ].map( tally );
	const all = ( text ) => /^(\d+) of \1$/.test( text ) && ! /^0 /.test( text );
	bar( all( on ) && all( late ) && all( ahead ), 'dragonflies caught by a tap on them, by one where they were a fifth of a second ago, and by one where they will be when the tongue gets there', `${ on }, ${ late }, ${ ahead }`, 'all of them, each way' );
	bar( /^0 of [1-9]/.test( behind ) && /^0 of [1-9]/.test( beyond ), 'dragonflies caught by a tap where they were three tenths of a second ago, and by one as far ahead of them again', `${ behind }, ${ beyond }`, 'none, either way' );
}

// 12. The multiplier.
console.log( '\n12. The multiplier' );
{
	const steps = [ 0, 3, 4, 7, 8, 12, 20, 27, 28, 99 ].map( comboTimes );
	bar( steps.join() === '1,1,2,2,3,4,6,7,8,8' && seen.gulps > N * 300 && seen.mispaid === 0, `the multiplier after 0, 3, 4, 7, 8, 12, 20, 27, 28 and 99 catches in a row, and catches not paid their points times it, ${ FOURFOLD } times over for a close shave`, `${ steps.join( ', ' ) }; ${ seen.mispaid } of ${ seen.gulps }`, '1, 1, 2, 2, 3, 4, 6, 7, 8, 8; 0' );
	// One catch, and then nothing more is tapped: the row goes cold once there has been something to catch for long enough.
	// A fly that would be gone, or a firefly dark, when the tongue got there is not something to catch.
	{
		const run = createRun( { seed: 9, sabotage: broken } );
		let waited = -1;
		let cold = false;
		while ( run.phase !== 'over' && ! cold && run.tick < SESSION.hour && ! hung( run, 'one catch, then nothing tapped' ) ) {
			if ( waited < 0 && ! run.tongue ) {
				const fly = run.flies.find( ( each ) => each.type === 'house' && openings( run.clock, each ).spans.some( ( [ from, to ] ) => from <= run.tick && run.tick < to ) );
				if ( fly ) {
					fire( run, fly.angle );
				}
			}
			const catchable = run.flies.some( ( fly ) => fly.type !== 'wasp' && fly.land <= run.tick && run.tick + TONGUE.extend < fly.leave && isLit( fly, run.tick + TONGUE.extend ) );
			advance( run );
			waited += waited >= 0 && catchable ? 1 : 0;
			for ( const event of run.events ) {
				waited = event.type === 'gulp' ? 0 : waited;
				cold ||= event.type === 'cold';
			}
			run.events.length = 0;
		}
		bar( cold && run.combo === 0 && Math.abs( waited - COMBO.hold ) <= 1, 'how long a row of one catch lasts with something there to catch and nothing caught', cold ? `${ seconds( waited ).toFixed( 1 ) } s` : 'it never goes cold', `${ seconds( COMBO.hold ) } s` );
	}
	// The edge of it: a row of one with a tick left, and on the face only a housefly that leaves just as a tongue
	// flicked now would reach it, and one that leaves a tick later.
	{
		const edge = ( after ) => {
			const run = createRun( { seed: 9, sabotage: broken } );
			while ( ! run.flies.some( ( fly ) => fly.type === 'house' && fly.land <= run.tick ) && run.phase !== 'over' && ! hung( run, 'nobody, waiting for a housefly' ) ) {
				advance( run );
			}
			const fly = run.flies.find( ( each ) => each.type === 'house' && each.land <= run.tick );
			if ( ! fly ) {
				return 'no housefly';
			}
			run.flies = [ { ...fly, leave: run.tick + TONGUE.extend + after } ];
			run.events.length = 0;
			Object.assign( run, { combo: 1, comboLeft: 1, tongue: null, held: null, buffer: null } );
			advance( run );
			return run.events.some( ( event ) => event.type === 'cold' ) ? 'cold' : 'kept';
		};
		const [ leaving, staying ] = [ edge( 0 ), edge( 1 ) ];
		bar( leaving === 'kept' && staying === 'cold', 'a row of one with a tick left, and only a housefly on the face that is gone as a tongue flicked now gets there; and one still there then', `${ leaving }; ${ staying }`, 'kept; cold: a fly that cannot be reached is not one to catch' );
	}
	bar( played.perfect.closes >= N * 3, 'close shaves a session a player who fumbles nothing is paid more for', ( played.perfect.closes / N ).toFixed( 1 ), 'at least 3' );
	{
		const ranks = [ 0, 299, 300, 899, 900, 1599, 1600, 2399, 2400, 9999 ].map( rankFor );
		const told = ( score, best, more = {} ) => resultNote( { score, best, beaten: score > best, flies: 50, closes: 0, twelve: true, hour: 3, ...more } );
		const notes = [ told( 900, 1000 ), told( 849, 1000 ), told( 1001, 1000 ), told( 500, 0, { flies: 0 } ), told( 500, 2000, { closes: 2 } ), told( 500, 2000, { twelve: false, hour: 2 } ) ];
		const wanted = [ 'Pond frog. 100 short of your best.', 'Froglet. The clock struck twelve.', 'Pond frog. A new best!', 'Tap a fly to catch it.', 'Froglet. 2 close shaves.', 'Froglet. Hour 2 of 3.' ];
		bar( new Set( ranks ).size === 5 && ranks.join() === 'Tadpole,Tadpole,Froglet,Froglet,Pond frog,Pond frog,Bullfrog,Bullfrog,Clock keeper,Clock keeper' && notes.join( '|' ) === wanted.join( '|' ) && notes.every( ( note ) => note.length <= 36 ), 'the ranks of scores either side of 300, 900, 1600 and 2400, and what the result says of a score 100 short of a best of 1000', `${ new Set( ranks ).size } ranks, "${ notes[ 0 ] }"`, `5 ranks, "${ wanted[ 0 ] }"` );
	}
	bar( seen.pinches > N * 5 && seen.pinchCost === 0 && createRun( { seed: 1, sabotage: broken } ).lives === 3, 'hearts to start with, and pinches that cost anything but one of them', `${ createRun( { seed: 1, sabotage: broken } ).lives }, ${ seen.pinchCost } of ${ seen.pinches }`, '3, 0' );
}

// 13. The swarm, the heart that comes back, the pinch forgiven.
console.log( '\n13. The swarm, the heart that comes back, and the first pinch' );
{
	// Left alone to the given tick, then the hearts set.
	const until = ( run, tick, each ) => {
		while ( run.tick < tick && run.phase !== 'over' && ! hung( run, 'nobody, left alone to a tick' ) ) {
			advance( run );
			run.events.forEach( ( event ) => each?.( event ) );
			run.events.length = 0;
		}
	};
	const sizes = [ 3, 2, 1 ].map( ( lives ) => {
		const run = createRun( { seed: 5, sabotage: broken } );
		let swarm = 0;
		until( run, 100 );
		run.lives = lives;
		until( run, SESSION.hour + 5, ( event ) => event.type === 'chime' && ( swarm = event.swarm ) );
		return swarm;
	} );
	// Every swarm a plan lists has all it is meant to: so many flies to eat, so many fireflies among them, so many wasps.
	{
		let short = 0;
		let worst = '';
		for ( let seed = 1; seed <= N; seed++ ) {
			createPlan( seed, broken ).rounds.forEach( ( { swarm }, round ) => {
				const has = [ swarm.filter( ( fly ) => fly.type !== 'wasp' ).length, swarm.filter( ( fly ) => fly.type === 'firefly' ).length, swarm.filter( ( fly ) => fly.type === 'wasp' ).length ];
				if ( has.join() !== [ SWARM.flies[ round ], SWARM.firefly[ round ], SWARM.wasp[ round ] ].join() ) {
					short++;
					worst ||= `seed ${ seed }, hour ${ round + 1 }: ${ has.join( ', ' ) }`;
				}
			} );
		}
		bar( short === 0, 'swarms listed without the flies, fireflies and wasps their hour is meant to have', `${ short } of ${ N * SESSION.rounds }${ worst ? ` (${ worst })` : '' }`, `0: ${ SWARM.flies.join( ', ' ) } to eat, ${ SWARM.firefly.join( ', ' ) } of them fireflies, ${ SWARM.wasp.join( ', ' ) } wasps` );
	}
	bar( sizes[ 0 ] >= SWARM.flies[ 0 ] && sizes[ 1 ] < sizes[ 0 ] && sizes[ 2 ] < sizes[ 1 ] && sizes[ 2 ] >= 3 && swarmSize( 10, 0 ) === 0, 'how many come in the first swarm with three hearts, two and one', sizes.join( ', ' ), 'at least 10, then fewer, then fewer again but at least 3' );

	const run = createRun( { seed: 5, sabotage: broken } );
	until( run, 100 );
	run.lives = 1;
	until( run, ROUND + 100 );
	const first = run.lives;
	until( run, ROUND * 2 + 100 );
	const second = run.lives;
	until( run, ROUND * 2 + 200 );
	run.lives = 2;
	until( run, ROUND * 3 + 10 );
	bar( first === 2 && second === 3 && run.lives === 2 && run.mended === 2, 'hearts a frog down to one has after the first hour and after the second, and what one with two is left with at the end', `${ first }, ${ second }, ${ run.lives }`, '2, 3, 2: one back after each of the first two hours, none at twelve' );

	// Two flicks straight at the hour hand.
	const pinched = ( coached ) => {
		const trial = createRun( { seed: 6, coached, sabotage: broken } );
		const hearts = [];
		for ( let flick = 0; flick < 2; flick++ ) {
			until( trial, trial.tick + 90 );
			fire( trial, handAngles( trial.clock, trial.tick )[ 0 ] );
			until( trial, trial.tick + 30 );
			hearts.push( trial.lives );
		}
		return hearts;
	};
	const taught = pinched( true );
	const plain = pinched( false );
	bar( taught.join() === '3,2' && plain.join() === '2,1', 'hearts left after one pinch and after two, in a first session and in a later one', `${ taught.join( ', ' ) } and ${ plain.join( ', ' ) }`, '3, 2 and 2, 1: the first is forgiven, once, to a beginner' );
}

// 14. Nothing throws.
console.log( '\n14. Whatever is tapped' );
{
	let threw = 0;
	let flicked = 0;
	let wrong = 0;
	for ( let seed = 1; seed <= 6; seed++ ) {
		const run = createRun( { seed, sabotage: broken } );
		let state = seed * 7919;
		const random = () => ( ( state = ( state * 1103515245 + 12345 ) >>> 0 ) / 4294967296 );
		let score = 0;
		try {
			while ( run.phase !== 'over' && ! hung( run, 'taps of every kind' ) ) {
				for ( const tap of [ NaN, Infinity, -Infinity, undefined, null, 'left' ] ) {
					const shots = run.shots;
					const result = fire( run, tap );
					flicked += run.shots !== shots || result === 'fired' || result === 'queued' ? 1 : 0;
				}
				if ( random() < 0.2 ) {
					fire( run, ( random() - 0.5 ) * 1e6 );
				}
				advance( run );
				wrong += run.lives < 0 || run.score < score || ( run.tongue && ! ( run.tongue.angle >= 0 && run.tongue.angle < TAU ) ) ? 1 : 0;
				score = run.score;
				run.events.length = 0;
			}
		} catch ( error ) {
			threw++;
		}
	}
	bar( threw === 0 && wrong === 0, 'sessions that throw under taps of every kind, every tick, and ticks on which the hearts are under none, the score has gone down or the tongue points nowhere', `${ threw } and ${ wrong }`, '0 and 0' );
	bar( flicked === 0, 'flicks made for taps that are not a number', flicked, '0' );
}

// 15. Sound.
console.log( '\n15. Sound is low key' );
{
	// The loudest anything may get: the check's own, not the mixer's limit, so that a looser limit is noticed.
	const CAP = 0.05;
	const table = { ...SOUNDS, ...Object.fromEntries( NOTES.map( ( unused, index ) => [ `gulp ${ index + 1 }`, gulpNotes( index + 1 ) ] ) ) };
	const loudest = Object.entries( table ).map( ( [ name, notes ] ) => [ peak( notes ), name ] ).sort( ( one, two ) => two[ 0 ] - one[ 0 ] )[ 0 ];
	bar( loudest[ 0 ] <= CAP + 1e-9, 'the loudest any one sound gets, all its notes added up', `${ loudest[ 0 ].toFixed( 3 ) } (${ loudest[ 1 ] })`, `at most ${ CAP }` );
	const notes = Object.values( table ).flat();
	const waves = notes.filter( ( [ , { wave = 'triangle' } ] ) => ! [ 'sine', 'triangle' ].includes( wave ) ).length;
	bar( waves === 0, 'notes that are not sine or triangle waves', waves, '0' );
	const length = Math.max( ...Object.values( table ).map( ( sound ) => Math.max( ...sound.map( ( [ , { delay = 0, duration = 0.07 } ] ) => delay + duration ) ) ) );
	bar( length <= 1.2, 'the longest sound', `${ length.toFixed( 2 ) } s`, 'at most 1.2 s' );
	const tick = Math.max( peak( SOUNDS.tick ), peak( SOUNDS.tock ) );
	const others = Math.min( ...Object.entries( table ).filter( ( [ name ] ) => ! [ 'tick', 'tock' ].includes( name ) ).map( ( [ , sound ] ) => peak( sound ) ) );
	bar( tick <= 0.01 && tick < others, 'how loud the tick is, and the quietest of everything else', `${ tick.toFixed( 3 ) } and ${ others.toFixed( 3 ) }`, 'at most 0.01, and under everything else' );

	// Whole sessions through the mixer, as the page plays them: everything sounding at once, added up.
	let most = 0;
	let where = '';
	let least = 1;
	let gulps = 0;
	const asked = peak( gulpNotes( 1 ) );
	for ( const name of [ 'average', 'perfect' ] ) {
		for ( let seed = 1; seed <= 3; seed++ ) {
			const mixer = createMixer();
			play( name, seed, {
				watch( now, events, at ) {
					const time = at / 60;
					for ( const event of events ) {
						for ( const sound of heard( event, true ) ) {
							// The notes of a catch are marked, so that they can be followed in the mixer until they end.
							const notes = sound.name === 'gulp' ? sound.notes.map( ( [ frequency, options ] ) => [ frequency, { ...options, gulp: true } ] ) : sound.notes;
							const fitted = mixer.add( notes, time, sound.first );
							if ( sound.name === 'gulp' ) {
								gulps++;
								least = Math.min( least, peak( fitted.notes ) / asked );
							}
							// Any sound after it that turns a catch still sounding down cuts it short: that counts too.
							for ( const [ , { gulp, cuts = [] } ] of mixer.notes ) {
								if ( gulp ) {
									least = Math.min( least, cuts.reduce( ( kept, [ , share ] ) => kept * share, 1 ) );
								}
							}
							const sounding = mixer.notes.map( ( [ frequency, options ] ) => [ frequency, { ...options, delay: options.delay - time, cuts: options.cuts?.map( ( [ from, share ] ) => [ from - time, share ] ) } ] );
							const sum = peak( sounding );
							if ( sum > most ) {
								most = sum;
								where = `${ name }, seed ${ seed }, ${ time.toFixed( 1 ) } s, at a ${ sound.name }`;
							}
						}
					}
				},
			} );
		}
	}
	bar( most <= CAP + 1e-9, 'the loudest everything sounding at once gets, through whole sessions with the tick on', `${ most.toFixed( 3 ) } (${ where })`, `at most ${ CAP }` );
	bar( gulps > 300 && least >= 0.999, 'least of itself the note of a catch is ever played at, under anything', least.toFixed( 2 ), '1: never turned down, never left out' );
}

console.log( '' );
// For check-breaks.mjs: the check got to its end, so its bars are all there is to it.
if ( args.bars ) {
	console.log( '#done' );
}
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
