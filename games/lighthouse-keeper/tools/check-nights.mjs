/**
 * Checks that every generated night is fair.
 *
 * Run from the repository root, Node 20.10 or later:
 *
 *   node --experimental-default-type=module games/lighthouse-keeper/tools/check-nights.mjs
 *
 * For many seeds, on several screen sizes, it builds each night and proves:
 *   1. light never makes a ship worse off: with the light on it from the
 *      moment it sets out, every ship comes home;
 *   2. every ship is savable alone: played by itself with the light coming
 *      on at its danger mark, at its recorded last moment, and a moment
 *      after its mark starts to blink, it reaches the harbor, and the last
 *      moment leaves the player room. For one ship in five the light is
 *      tried at every single step in between as well;
 *   3. a short pass of light costs nothing: for the same one ship in five,
 *      light for 0.3, 0.6 and 1 second starting at every step, then dark.
 *      The ship must come home, or be wrecked no sooner than it would have
 *      been unlit; light that returns as its mark blinks must save it, and
 *      so must light that returns just before its recorded last moment;
 *   4. the night is clearable: the keeper the spawner tested it with
 *      loses nothing;
 *   5. pairs of ships that need light together really do, and can be won;
 *   6. no ship sets out behind the HUD, and a first-time player's opening
 *      ship is not wrecked before 14 seconds;
 *   7. a night is quick to build.
 *
 * Then it plays whole runs, night after night until the lives are gone,
 * with a sloppy keeper, a person and a sharp one, to show where each run
 * ends; and with a lamp left alone, a lamp parked straight up and a lamp
 * swept blindly from side to side, none of which may get past night 3.
 *
 * It tries 10 seeds on each of four screens, which takes several minutes.
 * Pass a number to try more or fewer: check-nights.mjs 50. Add "runs" to
 * play only the whole runs: check-nights.mjs 10 runs
 */

import { RULES, KINDS, nightRules } from '../rules.js';
import { createNight, playNight } from '../spawner.js';
import { fateOf, createState, advance, aim } from '../sim.js';
import { createBot, drive } from '../bot.js';

const SEEDS = Number( process.argv[ 2 ] ) || 10;
const NIGHTS = 8;
// "check-nights.mjs 10 runs" skips the proofs and only plays the whole runs.
const ONLY_RUNS = process.argv.includes( 'runs' );
const DEGREE = Math.PI / 180;
// Art pixel playfields: a small phone, a current phone, a tall phone, a desktop column.
const SCREENS = [
	{ width: 180, height: 320, top: 37 },
	{ width: 195, height: 422, top: 37 },
	{ width: 180, height: 400, top: 37 },
	{ width: 240, height: 400, top: 37 },
];
// A person: quicker than the spawner's clumsy keeper, but with errors of
// their own. The hand is in radians a second, under the lamp's limit.
const PERSON = { reaction: 0.35, error: 5 * DEGREE, hand: 2.38 };
// A slow, careless hand, and a quick, sure one.
const SLOPPY = { reaction: 0.8, error: 7 * DEGREE, hand: 2 };
const SHARP = { reaction: 0.2, error: 2 * DEGREE, hand: 3.6 };
// A night may take this long to build, in milliseconds of processor time.
const BUILD_MEDIAN = 250;
const BUILD_WORST = 1500;
// A run that gets this far is called endless.
const FAR = 30;
// How long a short pass of light lasts, in seconds.
const PASSES = [ 0.3, 0.6, 1 ];
// A pass of light may not bring a ship's last moment forward: light this
// long before it must still save the ship.
const LATE = 0.1;
// Seconds a summary stays up before a tap, for the session estimate.
const SUMMARY = 3;

let failures = 0;
const fail = ( message ) => {
	failures++;
	if ( failures <= 12 ) {
		console.error( `FAIL ${ message }` );
	}
};

const rows = [];
const started = Date.now();
const builds = [];
const totals = { nights: 0, ships: 0 };

// Night 0 stands for night 1 as a first-time player gets it, with the lesson.
for ( let number = 0; number <= ( ONLY_RUNS ? -1 : NIGHTS ); number++ ) {
	const lesson = number === 0;
	const real = Math.max( 1, number );
	const rules = nightRules( real );
	const tally = { nights: 0, ships: 0, threats: 0, pairs: 0, pairGap: 0, length: [], window: Infinity, windows: 0, steady: Infinity, firstWreck: Infinity, firstMark: 0, fine: 0, moments: 0, missed: 0, always: 0, alwaysLost: 0, blinks: 0, lates: 0, late: 0, passes: 0, passHome: 0, sooner: 0, returns: 0, stranded: 0, personClean: 0, personLost: 0, short: 0, fog: 0, lightning: 0, byKind: { fishing: 0, schooner: 0, steamer: 0 } };
	for ( const screen of SCREENS ) {
		for ( let seed = 1; seed <= SEEDS; seed++ ) {
			const label = `night ${ number } seed ${ seed } ${ screen.width }x${ screen.height }`;
			const before = process.cpuUsage();
			const night = createNight( { seed, night: real, lesson, ...screen } );
			const took = process.cpuUsage( before );
			builds.push( { ms: ( took.user + took.system ) / 1000, label } );
			tally.nights++;
			tally.ships += night.ships.length;
			tally.short += night.ships.length < rules.ships ? 1 : 0;
			tally.fog += night.fog.length;
			tally.lightning += night.lightning.length;

			// 1. Every ship, alone.
			for ( const ship of night.ships ) {
				tally.byKind[ ship.kind ]++;
				// Light never makes a ship worse off. Lit from the moment it
				// sets out, and kept lit, every ship comes home.
				tally.always++;
				if ( fateOf( night, ship, 0 ).fate !== 'home' ) {
					tally.alwaysLost++;
					fail( `${ label }: ship ${ ship.id } is lost with the light on it from the start` );
				}
				if ( ship.dark === 'home' ) {
					if ( fateOf( night, ship, Infinity ).fate !== 'home' ) {
						fail( `${ label }: ship ${ ship.id } was sent as safe but is not` );
					}
					continue;
				}
				tally.threats++;
				const room = ship.deadline - ship.dangerAt;
				tally.window = Math.min( tally.window, room );
				tally.windows += room;
				if ( room < rules.window ) {
					fail( `${ label }: ship ${ ship.id } leaves only ${ room.toFixed( 2 ) } s` );
				}
				if ( fateOf( night, ship, ship.dangerAt + RULES.step ).fate !== 'home' ) {
					fail( `${ label }: ship ${ ship.id } is lost even when lit at its mark` );
				}
				if ( fateOf( night, ship, ship.deadline ).fate !== 'home' ) {
					fail( `${ label }: ship ${ ship.id } is lost when lit at its last moment` );
				}
				// And at every single step in between, for one ship in five:
				// the spawner only tries ten moments a second.
				if ( ( seed + ship.id ) % 5 === 0 ) {
					tally.fine++;
					let missed = 0;
					for ( let from = ship.dangerAt + RULES.step; from < ship.deadline; from += RULES.step ) {
						tally.moments++;
						missed += fateOf( night, ship, from ).fate === 'home' ? 0 : 1;
					}
					if ( missed ) {
						tally.missed += missed;
						fail( `${ label }: ship ${ ship.id } is lost at ${ missed } moments between its mark and its last moment` );
					}
				}
				// A blinking mark must be one that can be answered.
				// It must also stay steady for a moment before it blinks, so
				// that a blink means "this one first".
				const { blinkAt } = ship;
				tally.steady = Math.min( tally.steady, blinkAt - ship.dangerAt );
				if ( blinkAt - ship.dangerAt < RULES.steadyFloor - 1e-9 ) {
					fail( `${ label }: ship ${ ship.id } blinks ${ ( blinkAt - ship.dangerAt ).toFixed( 2 ) } s after its mark shows` );
				}
				if ( fateOf( night, ship, blinkAt + RULES.blinkRoom ).fate !== 'home' ) {
					tally.blinks++;
					fail( `${ label }: ship ${ ship.id } is lost when lit as its mark blinks` );
				}
				// A short pass of light, then dark, starting at every step from
				// a second before the mark to the last moment, for the same one
				// ship in five. The ship must come home, or be wrecked no sooner
				// than it would have been unlit; and if it is left with a mark,
				// light that comes back as that mark blinks must still save it.
				if ( ( seed + ship.id ) % 5 === 0 ) {
					let sooner = 0;
					let stranded = 0;
					let late = 0;
					for ( let from = ship.dangerAt - 1; from < ship.deadline; from += RULES.step ) {
						for ( const pass of PASSES ) {
							tally.passes++;
							const dark = fateOf( night, ship, from, null, { until: from + pass } );
							if ( dark.fate === 'home' ) {
								tally.passHome++;
								continue;
							}
							sooner += dark.time < ship.darkEnd - RULES.sooner - RULES.step / 2 ? 1 : 0;
							tally.returns++;
							stranded += fateOf( night, ship, from, null, { until: from + pass, blink: RULES.blinkRoom } ).fate === 'home' ? 0 : 1;
							// And light that returns a moment before the last moment
							// recorded for the ship must save it too: a pass may not
							// bring that moment forward.
							const again = ship.deadline - LATE;
							if ( from + pass < again && dark.time > again ) {
								tally.lates++;
								late += fateOf( night, ship, from, null, { until: from + pass, again } ).fate === 'home' ? 0 : 1;
							}
						}
					}
					if ( sooner ) {
						tally.sooner += sooner;
						fail( `${ label }: ship ${ ship.id } is wrecked sooner than in the dark by ${ sooner } short passes of light` );
					}
					if ( late ) {
						tally.late += late;
						fail( `${ label }: ship ${ ship.id } is lost to light just before its last moment after ${ late } short passes of light` );
					}
					if ( stranded ) {
						tally.stranded += stranded;
						fail( `${ label }: ship ${ ship.id } cannot be saved as its mark blinks after ${ stranded } short passes of light` );
					}
				}
				if ( fateOf( night, ship, Infinity ).fate === 'home' ) {
					fail( `${ label }: ship ${ ship.id } was sent as a danger but is safe` );
				}
			}

			// 2. The whole night, by the spawner's own keeper and by a person.
			const clumsy = playNight( night );
			if ( clumsy.lost ) {
				fail( `${ label }: the night's own keeper lost ${ clumsy.lost }` );
			}
			tally.length.push( clumsy.time );
			const person = playNight( night, createBot( { ...PERSON, seed: seed * 13 + number } ) );
			if ( lesson ) {
				// The lesson's promises: in plain view, and no wreck before 14 seconds.
				const first = night.ships[ 0 ];
				tally.firstWreck = Math.min( tally.firstWreck, first.darkEnd );
				tally.firstMark = Math.max( tally.firstMark, first.dangerAt );
				if ( first.darkEnd < 14 || first.y < screen.top ) {
					fail( `${ label }: the lesson's ship is wrecked at ${ first.darkEnd.toFixed( 1 ) } s` );
				}
			}
			for ( const ship of night.ships ) {
				// Its mast too: the tallest sprite stands 11 pixels above its waterline.
				if ( ship.y < screen.top + 11 ) {
					fail( `${ label }: ship ${ ship.id } sets out behind the HUD` );
				}
			}
			tally.personClean += person.lost ? 0 : 1;
			tally.personLost += person.lost;

			// 3. Pairs.
			for ( const pair of night.pairs ) {
				tally.pairs++;
				tally.pairGap += pair.gap;
				if ( pair.gap > rules.tight + 1.75 ) {
					fail( `${ label }: a pair's deadlines are ${ pair.gap.toFixed( 2 ) } s apart` );
				}
			}
		}
	}
	const lengths = tally.length.sort( ( a, b ) => a - b );
	const mean = lengths.reduce( ( sum, value ) => sum + value, 0 ) / lengths.length;
	totals.nights += tally.nights;
	totals.ships += tally.ships;
	rows.push( { number, tally, mean, low: lengths[ 0 ], high: lengths[ lengths.length - 1 ] } );
	console.log(
		`night ${ lesson ? '1 with the lesson' : number }: ${ ( tally.ships / tally.nights ).toFixed( 1 ) } ships (${ rules.ships } wanted, ${ tally.short } nights short), ` +
		`${ ( tally.threats / tally.nights ).toFixed( 1 ) } in danger, ${ ( tally.pairs / tally.nights ).toFixed( 1 ) } pairs` +
		( tally.pairs ? ` ${ ( tally.pairGap / tally.pairs ).toFixed( 2 ) } s apart` : '' ) +
		`, ${ mean.toFixed( 1 ) } s (${ lengths[ 0 ].toFixed( 1 ) } to ${ lengths[ lengths.length - 1 ].toFixed( 1 ) })` +
		`, room to act ${ ( tally.windows / Math.max( 1, tally.threats ) ).toFixed( 2 ) } s mean, ${ tally.window.toFixed( 2 ) } s least` +
		`, steady for at least ${ tally.steady.toFixed( 2 ) } s before blinking` +
		`, ${ tally.missed } of ${ tally.moments } moments missed` +
		`, ${ tally.alwaysLost } of ${ tally.always } lost when lit from the start` +
		`, ${ tally.passes } short passes: ${ tally.passHome } home, ${ tally.sooner } wrecked sooner, ${ tally.stranded } of ${ tally.returns } past saving when the mark blinks, ${ tally.late } of ${ tally.lates } past saving just before the old last moment` +
		( lesson ? `, first ship marked by ${ tally.firstMark.toFixed( 1 ) } s and wrecked no sooner than ${ tally.firstWreck.toFixed( 1 ) } s` : '' ) +
		`, person clears ${ ( ( tally.personClean / tally.nights ) * 100 ).toFixed( 0 ) }% clean, loses ${ ( tally.personLost / tally.nights ).toFixed( 2 ) } a night`
	);
}

// Whole runs: three lives, a heart back for a night with every ship home,
// night after night until the lives are gone. Each kind of keeper plays the
// same runs. Two of them are not keepers at all: one never touches the
// lamp, and one swings it from side to side without looking. Neither may
// get anywhere.
function run( seed, screen, driver, stats ) {
	let lives = RULES.lives;
	let time = 0;
	let firstLoss = null;
	let fourNights = null;
	let number = 0;
	while ( lives > 0 && number < FAR ) {
		number++;
		const night = createNight( { seed: seed + number * 7, night: number, lesson: number === 1 && seed % 2 === 0, ...screen } );
		const state = createState( night, { lives } );
		const turn = driver( night, seed + number );
		const tally = ( stats[ number ] ??= { threats: 0, lost: 0, swift: 0, close: 0, nights: 0, firstMark: 0 } );
		const late = new Set();
		let firstMark = null;
		while ( ! state.done && state.lives > 0 && state.time < 200 ) {
			turn( state );
			advance( night, state );
			for ( const event of state.events ) {
				// As the game counts them: swift is light soon after the mark
				// and before the blink, a close call is a save after it.
				if ( event.type === 'danger' ) {
					firstMark ??= state.time;
				} else if ( event.type === 'turn' && ! event.blinking && state.time - event.markAt <= RULES.swift + RULES.notice ) {
					tally.swift++;
				} else if ( event.type === 'turn' && event.blinking ) {
					late.add( event.id );
				} else if ( ( event.type === 'safe' || event.type === 'close' ) && late.delete( event.id ) ) {
					tally.close++;
				}
			}
			state.events.length = 0;
		}
		tally.nights++;
		tally.threats += night.ships.filter( ( ship ) => ship.dark !== 'home' ).length;
		tally.lost += state.lost;
		tally.firstMark += firstMark ?? 0;
		if ( state.lost && firstLoss === null ) {
			firstLoss = number;
		}
		lives = state.lives;
		time += state.time + ( lives > 0 ? SUMMARY : 0 );
		if ( lives > 0 && ! state.lost ) {
			lives = Math.min( RULES.lives, lives + 1 );
		}
		if ( number === RULES.nights && lives > 0 ) {
			fourNights = time;
		}
	}
	return { nights: number, time, firstLoss, fourNights, alive: lives > 0 };
}

const keeper = ( options ) => ( night, seed ) => {
	const bot = createBot( { ...options, seed } );
	return ( state ) => drive( night, state, bot );
};
// Swings the lamp from one limit to the other at a steady rate.
const metronome = ( rate ) => () => {
	let way = 1;
	return ( state ) => {
		if ( Math.abs( state.beam.target ) >= RULES.beam.limit ) {
			way = -Math.sign( state.beam.target );
		}
		aim( state, state.beam.target + way * rate * RULES.step );
	};
};
const players = [
	{ name: 'a lamp left alone', driver: () => () => {}, mustEndBy: 3 },
	{ name: 'a lamp parked straight up', driver: () => ( state ) => aim( state, 0 ), mustEndBy: 3 },
	{ name: 'a fast blind sweep', driver: metronome( RULES.beam.maxRate ), mustEndBy: 3 },
	{ name: 'a slow blind sweep', driver: metronome( 1.2 ), mustEndBy: 3 },
	{ name: 'a sloppy keeper (0.8 s, 7 degrees)', driver: keeper( SLOPPY ), detail: true, noCliff: true },
	{ name: 'a person (0.35 s, 5 degrees)', driver: keeper( PERSON ), detail: true },
	{ name: 'a sharp keeper (0.2 s, 2 degrees)', driver: keeper( SHARP ) },
];
const middle = ( values ) => values.slice().sort( ( a, b ) => a - b )[ values.length >> 1 ];
const average = ( values ) => values.reduce( ( sum, value ) => sum + value, 0 ) / Math.max( 1, values.length );
const sessions = [];
for ( const player of players ) {
	const runs = [];
	const stats = [];
	for ( const screen of SCREENS ) {
		for ( let seed = 1; seed <= SEEDS; seed++ ) {
			runs.push( run( seed, screen, player.driver, stats ) );
		}
	}
	const ended = runs.filter( ( item ) => ! item.alive );
	const nights = runs.map( ( item ) => item.nights );
	const firsts = runs.filter( ( item ) => item.firstLoss !== null ).map( ( item ) => item.firstLoss );
	const spread = {};
	nights.forEach( ( value ) => ( spread[ value ] = ( spread[ value ] || 0 ) + 1 ) );
	console.log(
		`${ player.name }: first ship lost on night ${ firsts.length ? middle( firsts ) : '-' } (middle of ${ firsts.length }), ` +
		`run ends on night ${ middle( nights ) } (${ Math.min( ...nights ) } to ${ Math.max( ...nights ) }${ ended.length < runs.length ? `, ${ runs.length - ended.length } of ${ runs.length } still going at night ${ FAR }` : '' }) ` +
		`after ${ average( ended.map( ( item ) => item.time ) ).toFixed( 0 ) } s on average; ended on night: ${ Object.entries( spread ).map( ( [ key, count ] ) => `${ key } x${ count }` ).join( ', ' ) }`
	);
	if ( player.detail ) {
		// Night by night: how many ships in danger were saved, and how the
		// saves were made. Nights few runs reach are left out.
		const rates = [];
		stats.forEach( ( tally, number ) => {
			if ( tally.nights < 3 ) {
				return;
			}
			const rate = 1 - tally.lost / tally.threats;
			rates.push( rate );
			console.log(
				`  night ${ number }: saved ${ tally.threats - tally.lost } of ${ tally.threats } in danger (${ ( rate * 100 ).toFixed( 0 ) }%), ` +
				`${ ( tally.swift / tally.nights ).toFixed( 1 ) } swift and ${ ( tally.close / tally.nights ).toFixed( 1 ) } close calls a night, ` +
				`first mark at ${ ( tally.firstMark / tally.nights ).toFixed( 1 ) } s, over ${ tally.nights } nights`
			);
		} );
		if ( player.noCliff && rates.some( ( rate, index ) => index && rate < rates[ index - 1 ] / 2 ) ) {
			fail( `${ player.name } saves half as many on one night as on the night before` );
		}
	}
	if ( player.mustEndBy && Math.max( ...nights ) > player.mustEndBy ) {
		fail( `${ player.name } gets past night ${ player.mustEndBy }` );
	}
	sessions.push( ...runs.filter( ( item ) => item.fourNights !== null ).map( ( item ) => item.fourNights ) );
}
sessions.sort( ( a, b ) => a - b );
const mean = average( sessions );
const costs = builds.map( ( item ) => item.ms ).sort( ( a, b ) => a - b );
const worst = builds.reduce( ( a, b ) => ( a.ms > b.ms ? a : b ), { ms: 0, label: 'none built' } );
console.log( `ships: ${ Object.entries( KINDS ).map( ( [ key, kind ] ) => `${ kind.name } ${ kind.speed } px/s, turns ${ kind.turn } rad/s` ).join( '; ' ) }` );
console.log( `lamp: ${ ( RULES.beam.maxRate / DEGREE ).toFixed( 0 ) } degrees a second at most, a full sweep in ${ ( ( RULES.beam.limit * 2 ) / RULES.beam.maxRate ).toFixed( 2 ) } s` );
console.log( `the first ${ RULES.nights } nights with ${ SUMMARY } s summaries, for runs that get through them: ${ mean.toFixed( 0 ) } s mean, ${ sessions[ 0 ]?.toFixed( 0 ) } to ${ sessions[ sessions.length - 1 ]?.toFixed( 0 ) } s` );
console.log( `building a night: ${ ( costs[ costs.length >> 1 ] ?? 0 ).toFixed( 0 ) } ms in the middle, ${ worst.ms.toFixed( 0 ) } ms at worst (${ worst.label }), of processor time` );
console.log( `${ totals.nights } nights, ${ totals.ships } ships, ${ ( ( Date.now() - started ) / 1000 ).toFixed( 0 ) } s in all` );
if ( ( costs[ costs.length >> 1 ] ?? 0 ) > BUILD_MEDIAN || worst.ms > BUILD_WORST ) {
	fail( 'a night takes too long to build' );
}
if ( sessions.length && mean > 300 ) {
	fail( 'the first four nights run past five minutes' );
}
console.log( failures ? `${ failures } failures` : 'Every ship can be saved and every night can be cleared.' );
process.exit( failures ? 1 : 0 );
