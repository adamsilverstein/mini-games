/**
 * Players made of numbers. Each one has a thumb with a reaction time, an aim
 * that is a little off and a tapping pace, and sometimes fails to notice the
 * gull. They play through the same presses a person has: one finger, down
 * and up. They drive the fairness check, the title screen and ?autoplay=1.
 */

import { GULL, WAVE, CRAB } from './rules.js';
import { setHold, dash, nearestShell, sheltered, leeOf, hopLength, shadowGap, shadowEta } from './sim.js';
import { createThumb } from './input.js';

/*
 * reaction  seconds from seeing a warning to acting on it
 * aim       how far a tap lands from where it was meant, in world units
 * pace      seconds between taps
 * press     seconds a tap keeps the finger down
 * miss      share of gull passes not noticed until the shadow is close
 * lead      seconds before the shadow arrives that the thumb goes down
 * waveLead  seconds before the wave arrives that it goes down
 * timing    how far off, in seconds, the thumb is when it means to go down late
 * waveCare  share of waves it bothers to tuck for
 * avoid     share of the time it steers round an anemone
 * shelter   share of waves it heads for a rock when it cannot tuck
 * weeds     share of gull passes it heads for a refuge when it cannot tuck (1 if left out)
 */
export const PROFILES = {
	sharp: { reaction: 0.26, aim: 3, pace: 0.28, press: 0.07, miss: 0.03, lead: 0.5, waveLead: 0.4, timing: 0.05, waveCare: 1, avoid: 1, shelter: 1 },
	average: { reaction: 0.45, aim: 7, pace: 0.44, press: 0.11, miss: 0.14, lead: 0.9, waveLead: 0.4, timing: 0.12, waveCare: 0.8, avoid: 0.8, shelter: 0.3 },
	// The average thumb that only thinks of the weeds half the time.
	casual: { reaction: 0.45, aim: 7, pace: 0.44, press: 0.11, miss: 0.14, lead: 0.9, waveLead: 0.4, timing: 0.12, waveCare: 0.8, avoid: 0.8, shelter: 0.15, weeds: 0.5 },
	sloppy: { reaction: 0.62, aim: 13, pace: 0.55, press: 0.16, miss: 0.3, lead: 0.7, waveLead: 0.4, timing: 0.2, waveCare: 0.4, avoid: 0.4, shelter: 0 },
};

/*
 * Ways of playing, for the check. Each is the average player with one habit
 * changed, and none of them ever fails to notice the gull, so that what is
 * compared is the habit.
 *
 * steady   the average player who always notices
 * greedy   keeps eating until the shadow is almost on it
 * cautious hides the moment the gull cries or the foam line shows
 * patient  as cautious, and only comes out for a few seconds after each pass
 * careless never hides from a wave
 * camper   runs to the weeds for every wave and shadow, tucking only if caught short
 */
const steady = { ...PROFILES.average, miss: 0 };
export const HABITS = {
	steady,
	greedy: { ...steady, lead: 0.22 },
	cautious: { ...steady, lead: 9, waveLead: 1.3, waveCare: 1 },
	patient: { ...steady, lead: 9, waveLead: 1.3, waveCare: 1, patient: 3 },
	careless: { ...steady, waveCare: 0, shelter: 0 },
	camper: { ...steady, lead: 0.3, waveLead: 0.25, camper: true },
};

/** Does what the thumb reports, as the game does. */
function act( run, actions ) {
	for ( const action of actions ) {
		if ( action.type === 'hold' ) {
			setHold( run, action.on );
		} else {
			dash( run, action.x, action.y );
		}
	}
}

/** Seconds until the wave front reaches a height in the pool, or -1 once it has. */
function waveEta( run, y ) {
	const { wave } = run;
	const span = run.height + 24;
	const whole = ( WAVE.surge * ( run.height + 12 - y ) ) / span;
	if ( wave.phase === 'warn' ) {
		return wave.at - run.time + whole;
	}
	if ( wave.phase === 'surge' && wave.front > y ) {
		return ( ( wave.front - y ) / span ) * WAVE.surge;
	}
	return -1;
}

/**
 * @param {Object}   profile One of PROFILES, or the same fields.
 * @param {Function} random  Returns 0 to 1.
 * @param {Object}   options
 * @param {boolean}  options.tucks False for a player who never holds.
 * @return {Function} Call with the run before each step.
 */
export function createBot( profile = PROFILES.sharp, random = () => 0.5, { tucks = true } = {} ) {
	const mind = {
		// The gull pass and the wave it has registered, and when each sank in.
		gull: 0,
		gullAt: Infinity,
		missed: false,
		lead: profile.lead,
		nerve: 0.5,
		usesWeeds: true,
		refugeFor: 0,
		refuge: null,
		wave: 0,
		waveAt: Infinity,
		waveCare: true,
		waveShelter: false,
		// What the finger is doing: null, 'tap' or 'hold'.
		finger: null,
		upAt: 0,
		heldAt: 0,
		releaseAt: null,
		nextAt: 0.5 + random() * 0.8,
		steers: true,
		passing: false,
		outUntil: 0,
	};
	const noise = () => ( random() + random() + random() - 1.5 ) * profile.aim * 1.2;

	// Every press goes through the same thumb the game reads, with the
	// run's own clock, so a tap here is a tap there.
	const thumb = createThumb();
	const press = ( run, x, y ) => act( run, thumb.down( 1, x, y, run.time ) );
	const lift = ( run ) => act( run, thumb.up( 1, run.time ) );

	const tap = ( run, x, y ) => {
		press( run, x + noise(), y + noise() );
		mind.finger = 'tap';
		mind.upAt = run.time + profile.press * ( 0.7 + random() * 0.8 );
		mind.nextAt = run.time + profile.pace * ( 0.75 + random() * 0.5 );
	};

	/** Turns a hop aside if it would run into an anemone. */
	const steer = ( run, target ) => {
		const { crab } = run;
		const reach = hopLength( run );
		const far = Math.hypot( target.x - crab.x, target.y - crab.y ) || 1;
		const heading = Math.atan2( target.y - crab.y, target.x - crab.x );
		const clear = ( angle ) => {
			const length = Math.min( far, reach );
			return run.anemones.every( ( anemone ) => {
				for ( let share = 0.34; share <= 1.01; share += 0.33 ) {
					const x = crab.x + Math.cos( angle ) * length * share;
					const y = crab.y + Math.sin( angle ) * length * share;
					if ( Math.hypot( anemone.x - x, anemone.y - y ) < anemone.r + CRAB.radius + 5 ) {
						return false;
					}
				}
				return true;
			} );
		};
		if ( clear( heading ) ) {
			return target;
		}
		for ( const turn of [ 0.6, -0.6, 1.1, -1.1, 1.6, -1.6 ] ) {
			if ( clear( heading + turn ) ) {
				return { x: crab.x + Math.cos( heading + turn ) * reach, y: crab.y + Math.sin( heading + turn ) * reach };
			}
		}
		return target;
	};

	return function drive( run ) {
		const { crab, gull, wave } = run;
		const now = run.time;
		if ( run.mode !== 'play' ) {
			if ( mind.finger ) {
				act( run, thumb.reset() );
				mind.finger = null;
			}
			return;
		}

		// What has been noticed.
		if ( gull.phase !== 'away' && mind.gull !== gull.count ) {
			mind.gull = gull.count;
			mind.missed = random() < profile.miss;
			mind.gullAt = mind.missed ? Infinity : gull.announcedAt + profile.reaction * ( 0.8 + random() * 0.6 );
			mind.lead = profile.lead * ( 0.7 + random() * 0.6 ) + ( random() * 2 - 1 ) * profile.timing;
			// How much time in hand it wants before running for the shell instead of a rock.
			mind.nerve = 0.3 + random() * 0.5;
			mind.usesWeeds = random() < ( profile.weeds ?? 1 );
		}
		const shadow = gull.phase === 'away' ? null : { eta: shadowEta( run, crab ), passed: shadowGap( run, crab ) < -GULL.half - 6 };
		if ( shadow && mind.missed && mind.gullAt === Infinity && shadow.eta < 0.3 ) {
			// Seen at the last moment. It may be too late.
			mind.gullAt = now + profile.reaction * 0.6;
		}
		if ( wave.phase !== 'calm' && mind.wave !== wave.at ) {
			mind.wave = wave.at;
			mind.waveAt = wave.warnedAt + profile.reaction * ( 0.8 + random() * 0.6 );
			mind.waveCare = random() < profile.waveCare;
			mind.waveShelter = random() < profile.shelter;
			mind.steers = random() < profile.avoid;
		}

		if ( mind.finger === 'tap' ) {
			if ( now >= mind.upAt ) {
				lift( run );
				mind.finger = null;
			}
			return;
		}

		const seesGull = shadow && now >= mind.gullAt && ! shadow.passed;
		const seesWave = wave.phase !== 'calm' && now >= mind.waveAt;
		const front = seesWave ? waveEta( run, crab.y ) : -1;
		const safe = sheltered( run, crab.x, crab.y );
		const hideFromGull = tucks && seesGull && ! crab.outgrown && ! safe && shadow.eta < mind.lead;
		const hideFromWave = tucks && seesWave && mind.waveCare && ! crab.outgrown && ! safe && front >= 0 && front < profile.waveLead;
		// The patient player stays in except for a few seconds after each pass.
		if ( gull.phase === 'away' && mind.passing ) {
			mind.outUntil = now + ( profile.patient || 0 );
		}
		mind.passing = gull.phase !== 'away';
		const hideAnyway = tucks && profile.patient && ! crab.outgrown && ! crab.ripe && now > mind.outUntil;

		if ( mind.finger === 'hold' ) {
			if ( hideFromGull || hideFromWave || hideAnyway ) {
				mind.releaseAt = null;
			} else {
				mind.releaseAt ??= now + profile.reaction * 0.6;
				if ( now >= mind.releaseAt ) {
					// Held too long to be a tap, so nothing dashes.
					lift( run );
					mind.finger = null;
					mind.nextAt = now + 0.12;
				}
			}
			return;
		}
		if ( hideFromGull || hideFromWave || hideAnyway ) {
			press( run, crab.x, crab.y );
			mind.heldAt = now;
			mind.finger = 'hold';
			mind.releaseAt = null;
			return;
		}

		if ( now < mind.nextAt || [ 'tumble', 'swap', 'yoink' ].includes( crab.state ) ) {
			return;
		}
		if ( crab.state === 'held' ) {
			tap( run, crab.x, crab.y );
			return;
		}

		let target = null;
		if ( crab.outgrown ) {
			const shell = nearestShell( run );
			if ( ! shell ) {
				return;
			}
			target = shell;
			const reach = hopLength( run );
			if ( seesGull && mind.usesWeeds ) {
				// No shell to hide in: stay behind a rock, or run for the
				// nearest place the shadow has not reached yet.
				if ( safe ) {
					return;
				}
				if ( mind.refugeFor !== gull.count ) {
					// Pick once and commit: the shell if there is time in
					// hand, else the nearest rock that can be made, else the
					// one that leaves the most time.
					const pace = reach / ( CRAB.hopTime[ crab.size ] + CRAB.rest );
					let best = null;
					for ( const place of [ shell, ...run.rocks.map( leeOf ) ] ) {
						const far = Math.hypot( place.x - crab.x, place.y - crab.y );
						const spare = shadowEta( run, place ) - far / pace;
						let score = spare;
						if ( spare > mind.nerve ) {
							score = place === shell ? 9000 : 1000 - far;
						}
						if ( ! best || score > best.score ) {
							best = { x: place.x, y: place.y, score };
						}
					}
					mind.refugeFor = gull.count;
					mind.refuge = best;
				}
				target = mind.refuge;
			}
			if ( ! seesGull && seesWave && mind.waveShelter && front >= 0 && front < 1.4 ) {
				if ( safe ) {
					return;
				}
				// A rock close by is worth a detour until the water has passed.
				let best = null;
				for ( const rock of run.rocks ) {
					const lee = leeOf( rock );
					const far = Math.hypot( lee.x - crab.x, lee.y - crab.y );
					if ( far < reach * 2.2 && ( ! best || far < best.far ) ) {
						best = { ...lee, far };
					}
				}
				if ( best ) {
					target = best;
				}
			}
		} else if ( profile.camper && ( seesGull || ( seesWave && front >= 0 && front < 1.6 ) ) ) {
			// The camper sits every wave and shadow out in the nearest weeds
			// rather than tuck, to keep its streak.
			if ( safe ) {
				return;
			}
			for ( const rock of run.rocks ) {
				const lee = leeOf( rock );
				if ( ! target || Math.hypot( lee.x - crab.x, lee.y - crab.y ) < Math.hypot( target.x - crab.x, target.y - crab.y ) ) {
					target = lee;
				}
			}
		} else {
			let least = Infinity;
			for ( const item of run.food ) {
				const far = Math.hypot( item.x - crab.x, item.y - crab.y ) * ( item.kind === 'shrimp' ? 0.7 : 1 );
				if ( far < least ) {
					least = far;
					target = item;
				}
			}
			if ( ! target ) {
				return;
			}
		}
		const to = mind.steers ? steer( run, target ) : target;
		tap( run, to.x, to.y );
	};
}

/**
 * Players who are not really playing, for the check: what happens to someone
 * who never comes out, never touches the screen, or taps at nothing.
 *
 * @param {string}   kind   'tucked', 'idle' or 'random'.
 * @param {Function} random Returns 0 to 1.
 * @return {Function} Call with the run before each step.
 */
export function createPassive( kind, random = () => 0.5 ) {
	const thumb = createThumb();
	let nextAt = 0.5;
	let upAt = null;
	return function drive( run ) {
		if ( kind === 'tucked' ) {
			if ( ! thumb.isDown() ) {
				act( run, thumb.down( 1, run.crab.x, run.crab.y, run.time ) );
			}
		} else if ( kind === 'random' ) {
			if ( upAt !== null && run.time >= upAt ) {
				act( run, thumb.up( 1, run.time ) );
				upAt = null;
			} else if ( upAt === null && run.time >= nextAt ) {
				act( run, thumb.down( 1, random() * run.width, random() * run.height, run.time ) );
				upAt = run.time + 0.06 + random() * 0.12;
				nextAt = run.time + 0.3 + random() * 0.4;
			}
		}
	};
}
