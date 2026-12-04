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
 *      been unlit, and light that returns as its mark blinks must save it;
 *   4. the night is clearable: the clumsy keeper the spawner tests with
 *      loses nothing, and a second keeper with a person's reaction time
 *      and its own aiming errors is measured on the same nights;
 *   5. pairs of ships that need light together really do, and can be won;
 *   6. no ship sets out behind the HUD, and a first-time player's opening
 *      ship is not wrecked before 14 seconds.
 * It then reports how long nights and sessions last.
 *
 * It tries 10 seeds on each of four screens, which takes several minutes.
 * Pass a number to try more or fewer: check-nights.mjs 50
 */

import { RULES, KINDS, nightRules } from '../rules.js';
import { createNight, playNight } from '../spawner.js';
import { fateOf } from '../sim.js';
import { createBot } from '../bot.js';

const SEEDS = Number( process.argv[ 2 ] ) || 10;
const NIGHTS = 7;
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
// How long a short pass of light lasts, in seconds.
const PASSES = [ 0.3, 0.6, 1 ];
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
let slowest = 0;
const totals = { nights: 0, ships: 0 };
const sessions = [];
let personSessions = 0;
let personSurvived = 0;

// Night 0 stands for night 1 as a first-time player gets it, with the lesson.
for ( let number = 0; number <= NIGHTS; number++ ) {
	const lesson = number === 0;
	const real = Math.max( 1, number );
	const rules = nightRules( real );
	const tally = { nights: 0, ships: 0, threats: 0, pairs: 0, pairGap: 0, length: [], window: Infinity, windows: 0, firstWreck: Infinity, firstMark: 0, fine: 0, moments: 0, missed: 0, always: 0, alwaysLost: 0, blinks: 0, passes: 0, passHome: 0, sooner: 0, returns: 0, stranded: 0, personClean: 0, personLost: 0, short: 0, fog: 0, lightning: 0, byKind: { fishing: 0, schooner: 0, steamer: 0 } };
	for ( const screen of SCREENS ) {
		for ( let seed = 1; seed <= SEEDS; seed++ ) {
			const label = `night ${ number } seed ${ seed } ${ screen.width }x${ screen.height }`;
			const before = performance.now();
			const night = createNight( { seed, night: real, lesson, ...screen } );
			slowest = Math.max( slowest, performance.now() - before );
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
				const blinkAt = ship.darkEnd - KINDS[ ship.kind ].lead - RULES.urgent;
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
						}
					}
					if ( sooner ) {
						tally.sooner += sooner;
						fail( `${ label }: ship ${ ship.id } is wrecked sooner than in the dark by ${ sooner } short passes of light` );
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
				fail( `${ label }: the clumsy keeper lost ${ clumsy.lost }` );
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
				if ( pair.gap > 1.6 ) {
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
		`, ${ tally.missed } of ${ tally.moments } moments missed` +
		`, ${ tally.alwaysLost } of ${ tally.always } lost when lit from the start` +
		`, ${ tally.passes } short passes: ${ tally.passHome } home, ${ tally.sooner } wrecked sooner, ${ tally.stranded } of ${ tally.returns } past saving when the mark blinks` +
		( lesson ? `, first ship marked by ${ tally.firstMark.toFixed( 1 ) } s and wrecked no sooner than ${ tally.firstWreck.toFixed( 1 ) } s` : '' ) +
		`, person clears ${ ( ( tally.personClean / tally.nights ) * 100 ).toFixed( 0 ) }% clean, loses ${ ( tally.personLost / tally.nights ).toFixed( 2 ) } a night`
	);
}

// Sessions: four nights with three lives, played by the person.
for ( const screen of SCREENS ) {
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		let lives = RULES.lives;
		let time = 0;
		let reached = 0;
		for ( let number = 1; number <= RULES.nights && lives > 0; number++ ) {
			const night = createNight( { seed: seed + number * 7, night: number, lesson: number === 1 && seed % 2 === 0, ...screen } );
			const result = playNight( night, createBot( { ...PERSON, seed: seed + number } ) );
			lives -= result.lost;
			time += result.time + SUMMARY;
			reached = number;
		}
		personSessions++;
		personSurvived += lives > 0 ? 1 : 0;
		if ( lives > 0 ) {
			sessions.push( time );
		}
	}
}
sessions.sort( ( a, b ) => a - b );
const mean = sessions.reduce( ( sum, value ) => sum + value, 0 ) / Math.max( 1, sessions.length );
console.log( `ships: ${ Object.entries( KINDS ).map( ( [ key, kind ] ) => `${ kind.name } ${ kind.speed } px/s, turns ${ kind.turn } rad/s` ).join( '; ' ) }` );
console.log( `lamp: ${ ( RULES.beam.maxRate / DEGREE ).toFixed( 0 ) } degrees a second at most, a full sweep in ${ ( ( RULES.beam.limit * 2 ) / RULES.beam.maxRate ).toFixed( 2 ) } s` );
console.log( `a full session of ${ RULES.nights } nights with ${ SUMMARY } s summaries: ${ mean.toFixed( 0 ) } s mean, ${ sessions[ 0 ]?.toFixed( 0 ) } to ${ sessions[ sessions.length - 1 ]?.toFixed( 0 ) } s` );
console.log( `the person finishes ${ personSurvived } of ${ personSessions } sessions with a life left` );
console.log( `${ totals.nights } nights, ${ totals.ships } ships, slowest night took ${ slowest.toFixed( 0 ) } ms to build, ${ ( ( Date.now() - started ) / 1000 ).toFixed( 0 ) } s in all` );
if ( sessions.length && sessions[ sessions.length - 1 ] > 300 ) {
	fail( 'a session runs past five minutes' );
}
console.log( failures ? `${ failures } failures` : 'Every ship can be saved and every night can be cleared.' );
process.exit( failures ? 1 : 0 );
