/**
 * Measurements of a level that the finder picks levels by and the check
 * holds them to. Both use these, so they cannot drift apart; the numbers
 * each one demands are written out in that tool, not here.
 */

import { seeded } from '../rules.js';
import { createRun, launch, settleShot, flyAhead, starsOf, takeMercy, HIT } from '../sim.js';
import { maskOf, inAlley } from '../solver.js';
import { createBot, straightAt, PROFILES } from '../bot.js';

/** Would a dead-straight throw at the nearest bare rock, with power for the distance, bloom anything from here? */
export function straightBlooms( run ) {
	const from = run.bodies[ run.home ];
	let nearest = null;
	for ( const body of run.bodies ) {
		if ( body.blooms && ! body.bloomed && ( ! nearest || Math.hypot( body.x - from.x, body.y - from.y ) < Math.hypot( nearest.x - from.x, nearest.y - from.y ) ) ) {
			nearest = body;
		}
	}
	const shot = straightAt( run, nearest );
	const { code, seed } = flyAhead( run, shot.angle, shot.power );
	return code === HIT && run.bodies[ seed.hit ].blooms && ! run.bodies[ seed.hit ].bloomed;
}

// A player made of numbers gives a level up after this many seeds given for running out, or this many fresh starts.
const MOST_MERCY = 12;
const MOST_STARTS = 12;

/**
 * Plays a level a number of times with one kind of player, as the game is
 * played. Out of seeds, the player takes the one seed more that the game
 * gives and carries on; but out of seeds in an alley, where the game says
 * there is no easy way on, the player starts the level over.
 *
 * @param {Object} level
 * @param {string} name     A profile from bot.js.
 * @param {number} sittings How many times.
 * @param {number} base     Seeds the thumbs: different bases, different luck.
 * @param {Object} options  { retry: play on after running out or being stranded, as the game does,
 *                          where without it the level is left there; look, clear, fail: seconds spent
 *                          looking a level over, at the strip after clearing it, and at the strip
 *                          after running out or being stranded, counted into the time }.
 * @return {Object} { first, stars, blooms, tricks, seconds, shots, tries, fails, strands, stuck, places, times }.
 *                  `first` counts sittings cleared with no seed given and no fresh start, and
 *                  `stars` sums the stars of cleared levels. `fails` counts every time the seeds ran
 *                  out or the gardener was stranded, `strands` the second alone. `places` maps every
 *                  standpoint stood at, once each however often it came up, to whether a
 *                  dead-straight throw at the nearest rock would have bloomed.
 */
export function playSittings( level, name, sittings, base = 1, { retry = false, look = 0, clear = 0, fail = 0 } = {} ) {
	const profile = PROFILES[ name ];
	const tally = { first: 0, stars: 0, blooms: 0, tricks: 0, seconds: 0, shots: 0, tries: 0, fails: 0, strands: 0, stuck: 0, places: new Map(), times: [] };
	for ( let sitting = 0; sitting < sittings; sitting++ ) {
		const bot = createBot( profile, seeded( base + sitting * 7919 ) );
		let seconds = look;
		for ( let attempt = 1; ; attempt++ ) {
			const run = createRun( level );
			let shots = 0;
			let stranded = false;
			while ( ( run.mode === 'aim' || run.mode === 'failed' ) && shots < 90 ) {
				if ( run.mode === 'failed' ) {
					stranded = inAlley( run );
					if ( ! retry || stranded || run.extra >= MOST_MERCY ) {
						break;
					}
					tally.fails++;
					seconds += fail;
					takeMercy( run );
				}
				const key = `${ run.home }/${ maskOf( run ) }/${ run.station }`;
				if ( ! tally.places.has( key ) ) {
					tally.places.set( key, straightBlooms( run ) );
				}
				const shot = bot( run );
				launch( run, shot.angle, shot.power );
				settleShot( run );
				shots++;
			}
			seconds += shots * profile.think + run.stats.steps / 60;
			tally.tries++;
			tally.shots += shots;
			tally.blooms += run.stats.blooms;
			tally.tricks += run.stats.tricks;
			if ( run.mode === 'won' ) {
				tally.stars += starsOf( run );
				tally.first += attempt === 1 && ! run.extra ? 1 : 0;
				seconds += clear;
				break;
			}
			tally.fails++;
			tally.strands += stranded ? 1 : 0;
			seconds += fail;
			if ( ! retry ) {
				break;
			}
			if ( ! stranded || attempt >= MOST_STARTS ) {
				tally.stuck++;
				break;
			}
		}
		tally.seconds += seconds;
		tally.times.push( seconds );
	}
	return tally;
}

/** Of the standpoints stood at, the share where a dead-straight throw at the nearest rock blooms. */
export function straightShare( places ) {
	let blooms = 0;
	for ( const worked of places.values() ) {
		blooms += worked ? 1 : 0;
	}
	return places.size ? blooms / places.size : 1;
}
