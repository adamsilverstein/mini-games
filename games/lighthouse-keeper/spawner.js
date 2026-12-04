/**
 * Builds a night: the rocks, the fog, the lightning and the ships.
 *
 * No ship is sent on hope. Before one joins the night it is played alone:
 *
 *   - with the light coming on at every step from its danger mark onward,
 *     to find the last moment light still saves it, which must leave the
 *     player room, and must come after the mark has begun to blink;
 *   - with a short pass of light, 0.3, 0.6 or 1 second long, starting at
 *     every one of those steps: the ship must come home by itself, or keep
 *     a mark that can still be answered when it blinks.
 *
 * Then the whole night so far is played by a clumsy keeper (slow to react,
 * a slow hand, aiming off) using the lamp's real turning, and the ship only
 * stays if nothing is wrecked and no two ships sail through each other. A
 * pair of ships that need light at the same moment goes through the same
 * test, so a dilemma is always one that can be won.
 */

import { RULES, KINDS, nightRules } from './rules.js';
import { createWorld, coast, cast, seeded } from './world.js';
import { createState, advance, speedOf } from './sim.js';
import { createBot, drive } from './bot.js';

const DEGREE = Math.PI / 180;
// The first pass over a ship's moments tries one step in this many.
const COARSE = 6;
// How long a short pass of light lasts, in steps: 0.3, 0.6 and 1 second.
const PASSES = [ 18, 36, 60 ];
// The keeper every night must be clearable by.
// Its hand turns the lamp at 2.24 radians a second, well under the lamp's
// own limit, so a quicker lamp does not make it a better keeper.
const CLUMSY = { reaction: 0.45, error: 3.5 * DEGREE, hand: 2.24 };
// How far below the HUD's edge a ship sets out: the height of the tallest
// sprite above its waterline.
const CLEAR_OF_HUD = 12;
// Two ships closer than this, center to center, are on top of each other.
const HULL = 14;

const between = ( random, low, high ) => low + random() * ( high - low );

function placeRocks( world, count, random, first, lane ) {
	const rocks = first ? [ first ] : [];
	const top = world.top + 34;
	const bottom = world.arriveY - 46;
	for ( let attempt = 0; attempt < 400 && rocks.length < count; attempt++ ) {
		const r = Math.round( between( random, 5, 8 ) );
		const y = Math.round( between( random, top, bottom ) );
		const edge = coast( world, y ) + r + 22;
		const x = Math.round( between( random, edge, world.width - edge ) );
		// Room for the widest ship to pass between any two rocks, and to
		// either side of the lamp's own rock.
		const crowded = rocks.some( ( rock ) => Math.hypot( rock.x - x, rock.y - y ) < rock.r + r + 22 );
		// Nothing in the way of the lesson's ship before its rock.
		const inLane = lane && y < lane.toY + 12 && Math.abs( x - ( lane.fromX + ( ( lane.toX - lane.fromX ) * ( y - lane.fromY ) ) / ( lane.toY - lane.fromY ) ) ) < r + 24;
		if ( ! crowded && ! inLane ) {
			rocks.push( { x, y, r, seed: Math.floor( random() * 1e6 ) } );
		}
	}
	return rocks;
}

function placeFog( world, count, random ) {
	const banks = [];
	for ( let index = 0; index < count; index++ ) {
		const side = random() < 0.5 ? -1 : 1;
		banks.push( {
			x: between( random, 0, world.width ),
			y: Math.round( world.top + world.bayHeight * between( random, 0.25, 0.62 ) ),
			drift: side * between( random, 4, 7 ),
			puffs: [
				{ dx: 0, dy: 0, r: Math.round( between( random, 19, 24 ) ) },
				{ dx: -Math.round( between( random, 15, 21 ) ), dy: Math.round( between( random, -4, 5 ) ), r: Math.round( between( random, 13, 17 ) ) },
				{ dx: Math.round( between( random, 15, 21 ) ), dy: Math.round( between( random, -4, 5 ) ), r: Math.round( between( random, 13, 17 ) ) },
			],
		} );
	}
	return banks;
}

function placeLightning( count, last, random ) {
	const times = [];
	for ( let index = 0; index < count; index++ ) {
		// One strike in each stretch of the night, never right at the start.
		const span = ( last - 6 ) / count;
		times.push( 6 + span * index + between( random, 0.2, 0.8 ) * span );
	}
	return times;
}

/**
 * Plays a ship alone to learn its story: what happens in the dark, when its
 * danger mark shows, and the last moment light still brings it home.
 *
 * @param {Object}  night
 * @param {Object}  spec The ship as it would be queued.
 * @param {boolean} fine False to stop after the coarse pass, which gives story.rough only.
 * @return {?Object} Null when the ship never ends its voyage.
 */
export function study( night, spec, fine = true ) {
	const state = createState( night, { ships: [ spec ] } );
	// Nothing happens before the ship sets out.
	state.tick = Math.max( 0, Math.ceil( spec.at / RULES.step ) - 1 );
	state.time = state.tick * RULES.step;
	state.solo = { from: Infinity };
	const step = ( current ) => {
		advance( night, current );
		let fate = null;
		for ( const event of current.events ) {
			if ( event.type === 'home' || event.type === 'wreck' ) {
				fate = event.type === 'home' ? 'home' : event.cause;
			}
		}
		current.events.length = 0;
		return fate;
	};

	// The voyage in the dark. Once the mark shows, keep a copy of the ship
	// at every step.
	const track = [];
	let dangerAt = null;
	let fate = null;
	while ( ! fate && state.time < spec.at + 60 ) {
		const ship = state.ships[ 0 ];
		if ( dangerAt !== null ) {
			track.push( { tick: state.tick, ship: { ...ship } } );
		}
		fate = step( state );
		if ( dangerAt === null && state.ships[ 0 ]?.inDanger ) {
			dangerAt = state.time;
		}
	}
	if ( ! fate ) {
		return null;
	}
	const story = { dark: fate, darkEnd: state.time, dangerAt, deadline: null };

	/** The voyage again from one of those copies, under a light of the check's own. */
	const play = ( { tick, ship: copy }, light ) => {
		const trial = createState( night, { ships: [] } );
		trial.tick = tick;
		trial.solo = light;
		trial.ships.push( { ...copy } );
		let end = null;
		while ( ! end && trial.tick < tick + 3600 ) {
			end = step( trial );
			const ship = trial.ships[ 0 ];
			// A ship that has stopped turning, on a course clear all the
			// way in, holds that course, lit or not.
			if ( ! end && ship.side === 0 && ship.impact === Infinity ) {
				end = 'home';
			}
		}
		return { end, time: trial.time };
	};
	/** With the light coming on at the next step, and staying. */
	const saved = ( entry ) => play( entry, { from: ( entry.tick + 1 ) * RULES.step } ).end === 'home';

	// Light from the mark must save the ship, and so must light from every
	// later step up to the deadline: the player is never asked to wait for
	// a lucky moment. A coarse pass finds roughly where light stops
	// helping; the fine pass then tries every step before that.
	let last = -1;
	for ( let index = 0; index < track.length; index += COARSE ) {
		if ( ! saved( track[ index ] ) ) {
			break;
		}
		last = index;
	}
	story.rough = last < 0 ? null : ( track[ last ].tick + 1 ) * RULES.step;
	if ( ! fine ) {
		return story;
	}
	for ( let index = 0; index <= last; index++ ) {
		if ( index % COARSE && ! saved( track[ index ] ) ) {
			last = index - 1;
		}
	}
	if ( last < 0 ) {
		return story;
	}
	const deadline = ( track[ last ].tick + 1 ) * RULES.step;

	// A blinking mark is the player's last warning, so it must be one that
	// can be answered: light that comes a moment into the blink saves the ship.
	const blinkAt = story.darkEnd - track[ 0 ].ship.lead - RULES.urgent;
	if ( deadline < blinkAt + RULES.blinkRoom ) {
		return story;
	}

	// A short pass of light must never cost the ship its chance. Starting
	// at every one of those steps, the light stays for a moment and goes.
	// The ship must then come home by itself, or keep a mark that still
	// plays fair: when it blinks and the light comes back, it is saved.
	// At the mark every length of pass is tried, which covers a pass that
	// began before the mark showed.
	for ( let index = 0; index <= last; index++ ) {
		const from = ( track[ index ].tick + 1 ) * RULES.step;
		for ( let length = index ? PASSES[ 0 ] : 1; length <= PASSES[ PASSES.length - 1 ]; length++ ) {
			if ( index && ! PASSES.includes( length ) ) {
				continue;
			}
			// Lit for exactly this many steps.
			const until = from + ( length - 0.5 ) * RULES.step;
			const run = play( track[ index ], { from, until, blink: RULES.blinkRoom } );
			if ( run.end !== 'home' ) {
				return story;
			}
			if ( run.time < until ) {
				// The turn was done before the light left; a longer pass is no different.
				break;
			}
		}
	}
	story.deadline = deadline;
	return story;
}

function enqueue( state, spec ) {
	let index = state.queue.length;
	while ( index > state.next && state.queue[ index - 1 ].at > spec.at ) {
		index--;
	}
	state.queue.splice( index, 0, spec );
}

/**
 * Plays on until the bay is empty. False if anything is wrecked on the way
 * or, when ships are being tried out, if two of them sail through each other.
 */
function survives( night, state, bot, until = Infinity, apart = false ) {
	while ( state.time < until ) {
		if ( until === Infinity && state.next >= state.queue.length && ! state.ships.length ) {
			break;
		}
		drive( night, state, bot );
		advance( night, state );
		if ( state.wrecks.length ) {
			return false;
		}
		state.events.length = 0;
		for ( let a = 1; apart && a < state.ships.length; a++ ) {
			for ( let b = 0; b < a; b++ ) {
				if ( Math.hypot( state.ships[ a ].x - state.ships[ b ].x, state.ships[ a ].y - state.ships[ b ].y ) < HULL ) {
					return false;
				}
			}
		}
	}
	return true;
}

/**
 * Builds a night for a playfield.
 *
 * @param {Object} options
 * @param {number} options.seed
 * @param {number} options.night  Counted from 1.
 * @param {number} options.width  Playfield width in art pixels.
 * @param {number} options.height
 * @param {number} options.top    Height of the HUD.
 * @param {boolean} options.lesson True for a first-time player: night 1 opens slowly.
 * @return {Object} The night.
 */
export function createNight( { seed, night: number, width, height, top, lesson: teach = false } ) {
	const random = seeded( seed * 9973 + number * 101 );
	const world = createWorld( { width, height, top } );
	const rules = nightRules( number );

	// Night 1 opens with one ship heading for one rock. For a first-time
	// player it is a lesson: the ship sets out near the middle, in plain
	// view, slow and wary, so its mark shows early and stays a long time,
	// and the lamp starts on the other side, a short drag away.
	let lesson = null;
	if ( number === 1 ) {
		const side = random() < 0.5 ? -1 : 1;
		if ( teach ) {
			const y = Math.round( world.top + world.bayHeight * 0.77 );
			lesson = {
				side,
				rock: { x: Math.round( world.lampX + side * world.width * 0.24 ), y, r: 7, seed: 11 },
				// Near the middle, but clear of the toast that names the night.
				fromX: Math.round( world.lampX + side * world.width * 0.16 ),
				pace: 0.72,
				sense: 9,
				angle: -side * 30 * DEGREE,
				// The rest of the fleet waits until the lesson is over.
				after: 18,
			};
		} else {
			const y = Math.round( world.top + world.bayHeight * 0.48 );
			const x = Math.round( world.lampX + side * Math.tan( 24 * DEGREE ) * ( world.lampY - y ) );
			lesson = {
				side,
				rock: { x, y, r: 7, seed: 11 },
				fromX: Math.round( Math.max( 10, Math.min( world.width - 10, x + side * world.width * between( random, 0.08, 0.2 ) ) ) ),
				pace: 1,
				sense: undefined,
				angle: 0,
				after: 0,
			};
		}
	}
	const lane = lesson && { fromX: lesson.fromX, fromY: world.top + CLEAR_OF_HUD, toX: lesson.rock.x, toY: lesson.rock.y };

	const night = {
		seed,
		number,
		world,
		rules,
		rocks: placeRocks( world, rules.rocks, random, lesson?.rock, lane ),
		fog: placeFog( world, rules.fog, random ),
		lightning: placeLightning( rules.lightning, rules.lastSpawn, random ),
		ships: [],
		pairs: [],
		startAngle: lesson ? lesson.angle : 0,
		length: 0,
	};

	let nextId = 1;

	/** Draws a ship that might do, and learns its story. Null if it will not do. */
	const draw = ( kind, intent, at, { half = 0, scripted = false, fine = true } = {} ) => {
		let x;
		let y;
		let aimX;
		let aimY;
		const fromSide = ! scripted && number > 1 && random() < 0.28;
		// Ships set out below the HUD, mast and all, never behind it.
		if ( scripted ) {
			x = lesson.fromX;
			y = world.top + CLEAR_OF_HUD;
		} else if ( fromSide ) {
			x = random() < 0.5 ? 2 : world.width - 2;
			y = Math.round( between( random, world.top + CLEAR_OF_HUD, world.coastTop - 8 ) );
		} else {
			x = Math.round( between( random, 10, world.width - 10 ) );
			y = world.top + CLEAR_OF_HUD;
		}
		if ( intent === 'safe' ) {
			const edge = coast( world, world.arriveY ) + 16;
			aimX = between( random, edge, world.width - edge );
			aimY = world.arriveY;
		} else if ( ! scripted && number > 1 && random() < 0.12 ) {
			// Now and then the danger is the coast, not a rock.
			aimY = between( random, world.coastTop + ( world.harborY - world.coastTop ) * 0.55, world.arriveY - 14 );
			aimX = ( half || ( random() < 0.5 ? -1 : 1 ) ) < 0 ? 0 : world.width;
		} else {
			const choices = night.rocks.filter( ( rock ) => scripted ? rock === lesson.rock : ! half || Math.sign( rock.x - world.lampX ) === half );
			if ( ! choices.length ) {
				return null;
			}
			const rock = choices[ Math.floor( random() * choices.length ) ];
			aimX = rock.x + between( random, -0.5, 0.5 ) * rock.r;
			aimY = rock.y;
		}
		const heading = Math.atan2( aimX - x, aimY - y );
		if ( Math.abs( heading ) > 55 * DEGREE || aimY - y < 30 ) {
			return null;
		}
		const spec = { id: 0, kind, x, y, heading, at, intent };
		if ( scripted && lesson.pace !== 1 ) {
			Object.assign( spec, { pace: lesson.pace, sense: lesson.sense } );
		}
		// A look down the course settles most ships before the costly study.
		const ahead = cast( world, night.rocks, x, y, heading, RULES.hitPad );
		const voyage = ahead.distance / ( speedOf( night, kind ) * ( spec.pace ?? 1 ) );
		if ( ( intent === 'safe' ) !== ( ahead.distance === Infinity ) || ( intent !== 'safe' && voyage - ( spec.sense ?? KINDS[ kind ].sense ) < 1 ) ) {
			return null;
		}
		if ( intent === 'safe' ) {
			return Object.assign( spec, { dark: 'home', darkEnd: at + voyage, dangerAt: null, deadline: null } );
		}
		// On screen for a moment before the mark, and room to act after it.
		const fits = ( story, deadline ) => story && deadline !== null && story.dangerAt - spec.at >= 1 && deadline - story.dangerAt >= rules.window;
		const rough = study( night, spec, false );
		if ( ! fits( rough, rough?.rough ) ) {
			return null;
		}
		if ( ! fine ) {
			return Object.assign( spec, rough );
		}
		const story = study( night, spec );
		return fits( story, story.deadline ) ? Object.assign( spec, story ) : null;
	};

	// The fleet, slow boats first so a night builds.
	const kinds = [];
	for ( const kind of Object.keys( KINDS ) ) {
		for ( let index = 0; index < rules.fleet[ kind ]; index++ ) {
			kinds.push( { kind, order: random() + ( kind === 'fishing' ? 0 : 0.35 ) } );
		}
	}
	kinds.sort( ( a, b ) => a.order - b.order );
	const fleet = kinds.map( ( item ) => item.kind );
	if ( number === 1 ) {
		fleet[ 0 ] = 'fishing';
	}

	// Slots in time. A pair takes one slot.
	const slots = fleet.length - rules.pairs;
	const first = number === 1 ? 0.5 : 1;
	// After a lesson the others are spread over what is left of the night.
	const second = lesson?.after || first;
	const gap = ( rules.lastSpawn + ( lesson?.after ? 2 : 0 ) - second ) / Math.max( 1, slots - ( lesson?.after ? 2 : 1 ) );
	const paired = new Set();
	while ( paired.size < rules.pairs ) {
		// Never the opening slot.
		paired.add( 1 + Math.floor( random() * ( slots - 1 ) ) );
	}
	const safeAt = new Set();
	while ( safeAt.size < rules.safe ) {
		const slot = 1 + Math.floor( random() * ( slots - 1 ) );
		if ( ! paired.has( slot ) ) {
			safeAt.add( slot );
		}
	}

	const state = createState( night, { ships: [] } );
	const bot = createBot( { ...CLUMSY, seed } );

	/** Adds ships if the clumsy keeper can still clear the night with them. */
	const admit = ( specs ) => {
		// Ids first: the keeper tells ships apart by them.
		specs.forEach( ( spec, index ) => ( spec.id = nextId + index ) );
		const trial = structuredClone( state );
		const keeper = structuredClone( bot );
		specs.forEach( ( spec ) => enqueue( trial, spec ) );
		if ( ! survives( night, trial, keeper, Infinity, true ) ) {
			return false;
		}
		nextId += specs.length;
		for ( const spec of specs ) {
			enqueue( state, spec );
			night.ships.push( spec );
		}
		return true;
	};

	const single = ( kind, at, intent, options ) => {
		for ( let attempt = 0; attempt < 40; attempt++ ) {
			const spec = draw( kind, intent, at, options );
			if ( spec && admit( [ spec ] ) ) {
				return true;
			}
		}
		// Nothing dangerous fits here, so send a ship that needs no help.
		for ( let attempt = 0; attempt < 30 && intent !== 'safe'; attempt++ ) {
			const spec = draw( kind, 'safe', at );
			if ( spec && admit( [ spec ] ) ) {
				return true;
			}
		}
		return false;
	};

	/** The same ship sent at another time; fog may change its story. */
	const restudy = ( spec, at ) => {
		const moved = { ...spec, at };
		const story = study( night, moved );
		return story && story.deadline !== null && story.deadline - story.dangerAt >= rules.window ? Object.assign( moved, story ) : null;
	};

	/** Two ships, on opposite sides of the bay, that need light at the same moment. */
	const pair = ( kindA, kindB, at ) => {
		for ( let attempt = 0; attempt < 40; attempt++ ) {
			const half = random() < 0.5 ? -1 : 1;
			// Roughly first, to pick the timing; then both in full.
			let a = draw( kindA, 'threat', at, { half, fine: false } );
			let b = a && draw( kindB, 'threat', at, { half: -half, fine: false } );
			if ( ! b ) {
				continue;
			}
			// Slide one of them later so the second deadline falls just after the first.
			const apart = between( random, 0.3, 1.1 );
			const shift = a.rough - b.rough + apart;
			a = restudy( a, at + Math.max( 0, -shift ) );
			b = a && restudy( b, at + Math.max( 0, shift ) );
			if ( ! a || ! b || Math.abs( a.deadline - b.deadline ) > 1.6 ) {
				continue;
			}
			if ( admit( [ a, b ] ) ) {
				night.pairs.push( { a: a.id, b: b.id, gap: Math.abs( a.deadline - b.deadline ) } );
				return true;
			}
		}
		return false;
	};

	let sent = 0;
	for ( let slot = 0; slot < slots; slot++ ) {
		// Never before the tested night's own clock.
		const at = Math.max( state.time + RULES.step, slot === 0 ? first : second + gap * ( slot - ( lesson?.after ? 1 : 0 ) + between( random, -0.22, 0.22 ) ) );
		// Bring the tested night up to the step before this moment, so the
		// ship sets out on the same step here as it will in play.
		survives( night, state, bot, at - RULES.step );
		if ( paired.has( slot ) ) {
			if ( ! pair( fleet[ sent ], fleet[ sent + 1 ], at ) ) {
				single( fleet[ sent ], at, 'threat' );
				survives( night, state, bot, at + 2.5 );
				single( fleet[ sent + 1 ], state.time + RULES.step, 'threat' );
			}
			sent += 2;
		} else {
			single( fleet[ sent ], at, safeAt.has( slot ) ? 'safe' : 'threat', { scripted: slot === 0 && number === 1 } );
			sent++;
		}
	}
	survives( night, state, bot );
	night.length = state.time + RULES.dawn;
	return night;
}

/**
 * Plays a whole night with a keeper and reports how it went. The check
 * tool uses it, and so does the spawner's own promise: playNight() with the
 * clumsy keeper never loses a ship.
 *
 * @param {Object} night
 * @param {Object} bot   From createBot(). Omit for the clumsy keeper.
 * @return {{saved: number, lost: number, time: number, wrecks: Array}}
 */
export function playNight( night, bot = createBot( { ...CLUMSY, seed: night.seed } ) ) {
	const state = createState( night );
	while ( ! state.done && state.time < 200 ) {
		drive( night, state, bot );
		advance( night, state );
		state.events.length = 0;
	}
	return { saved: state.saved, lost: state.lost, time: state.time, wrecks: state.wrecks };
}
