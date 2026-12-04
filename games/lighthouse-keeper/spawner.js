/**
 * Builds a night: the rocks, the fog, the lightning and the ships.
 *
 * No ship is sent on hope. Before one joins the night it is played alone:
 *
 *   - with the light coming on at moments from its danger mark onward, to
 *     find the last moment light still saves it. That moment must leave
 *     the player room, and must come after the mark has begun to blink;
 *   - with a short pass of light, 0.3, 0.6 or 1 second long, starting at
 *     moments all through that time. The ship must come home by itself or
 *     be no worse off: light that returns just before its last moment
 *     still saves it, and so does light that returns as its mark blinks.
 *
 * Then the whole night so far is played by a test keeper using the lamp's
 * real turning, and the ship only stays if nothing is wrecked and no two
 * ships sail through each other. The keeper is clumsy on the first nights
 * and sharper on each one after. A pair of ships that need light at the
 * same moment goes through the same test, drawn as close together as that
 * keeper can still manage.
 *
 * Every save has to be the keeper's doing, so a ship is turned away if its
 * mark would show while it is already in the keeper's beam, and few may be
 * in danger where a lamp left at rest would light them.
 *
 * The moments tried are a tenth of a second apart, and every step near the
 * last one. tools/check-nights.mjs tries every single step from outside.
 */

import { RULES, KINDS, nightRules } from './rules.js';
import { createWorld, coast, cast, seeded, fogAt, angleTo } from './world.js';
import { createState, advance, launch, plot, moveShip, speedOf } from './sim.js';
import { createBot, drive } from './bot.js';

const DEGREE = Math.PI / 180;
const STEP = RULES.step;
// Moments are tried one step in this many, then every step near the last.
const COARSE = 6;
// Short passes start one step in this many.
const PASS_EVERY = 3;
// How long a short pass of light lasts, in steps: 0.3, 0.6 and 1 second.
const PASSES = [ 18, 36, 60 ];
// A pass may not bring a ship's last moment forward: light this long
// before it must still save the ship.
const LATE = 0.1;
// Lengths of pass tried at the mark, where a pass may have begun earlier.
const AT_MARK = [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 21, 24, 27, 30, 33, 36, 42, 48, 54, 60 ];
// Steps a marked ship must be lit for before it turns; see sim.js.
const NOTICE = Math.round( RULES.notice / STEP );
// How far below the HUD's edge a ship sets out: the height of the tallest
// sprite above its waterline.
const CLEAR_OF_HUD = 12;
// Two ships closer than this, center to center, are on top of each other.
const HULL = 14;
// A mark may not show this close to the edge of the test keeper's beam.
const BEAM_MARGIN = 6 * DEGREE;
// From night 2 the first ship is marked within this long of setting out.
const SOON = 3.3;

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
		// And the lesson's rock stands alone, with open water to turn into.
		const beside = lane?.alone && Math.abs( x - lane.toX ) < lane.alone;
		if ( ! crowded && ! inLane && ! beside ) {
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

/** A stand-in for the night's state, for playing one ship alone and cheaply. */
function alone( night, tick, light ) {
	return { tick, time: tick * STEP, solo: light, puffs: [], events: [] };
}

/** One step of a ship alone. Returns how its voyage ended, if it did. */
function sail( night, state, ship ) {
	state.tick++;
	state.time = state.tick * STEP;
	if ( night.fog.length && state.solo.from !== Infinity ) {
		state.puffs = fogAt( night.world, night.fog, state.time );
	}
	const fate = moveShip( night, state, ship );
	state.events.length = 0;
	return fate;
}

/**
 * Plays a ship alone to learn its story: what happens in the dark, when its
 * danger mark shows, and the last moment light still brings it home.
 *
 * @param {Object} night
 * @param {Object} spec The ship as it would be queued.
 * @return {?Object} Null when the ship never ends its voyage. The story has a prove() that tries the short passes.
 */
export function study( night, spec ) {
	const { world } = night;
	// Nothing happens before the ship sets out.
	const state = alone( night, Math.max( 0, Math.ceil( spec.at / STEP ) - 1 ), { from: Infinity } );
	const ship = launch( night, spec );
	plot( night, ship );

	// The voyage in the dark. Once the mark shows, keep a copy of the ship
	// at every step.
	const track = [];
	let dangerAt = null;
	let fate = null;
	while ( ! fate && state.tick < spec.at / STEP + 3600 ) {
		if ( dangerAt !== null ) {
			track.push( { tick: state.tick, ship: { ...ship } } );
		}
		fate = sail( night, state, ship );
		if ( dangerAt === null && ship.inDanger ) {
			dangerAt = state.time;
		}
	}
	if ( ! fate ) {
		return null;
	}
	const story = { dark: fate, darkEnd: state.time, dangerAt, deadline: null, idle: false };
	if ( fate === 'home' || ! track.length ) {
		return story;
	}

	/** The voyage again from one of those copies, under a light of the check's own. */
	const play = ( { tick, ship: copy }, light, patient = false ) => {
		const trial = alone( night, tick, light );
		const twin = { ...copy };
		let end = null;
		let side = 0;
		while ( ! end && trial.tick < tick + 3600 ) {
			end = sail( night, trial, twin );
			side ||= twin.side;
			// A ship that has stopped turning, on a course clear all the
			// way in, holds that course, lit or not.
			if ( ! end && twin.side === 0 && twin.impact === Infinity ) {
				end = 'home';
			}
			// A ship that finds no turn is counted lost there and then. It
			// might find one a moment later, but nobody is promised that.
			if ( ! end && twin.stuck && ! patient ) {
				end = 'stuck';
			}
		}
		return { end, time: trial.time, side };
	};
	/** With the light coming on at the next step, and staying, for a ship that turns one way only. */
	const saved = ( entry, bias ) => play( { tick: entry.tick, ship: { ...entry.ship, bias } }, { from: ( entry.tick + 1 ) * STEP } ).end === 'home';

	// Light from the mark must save the ship, and so must light from later
	// moments up to the deadline: the player is never asked to wait for a
	// lucky moment. A coarse pass finds roughly where light stops helping,
	// then every step after the last good one is tried to find the edge.
	// This is done for a ship that turns right and for one that turns
	// left, and the ship is sent turning the way that gives it longer.
	let last = -1;
	for ( const bias of [ 1, -1 ] ) {
		let reach = -1;
		for ( let index = 0; index < track.length; index += COARSE ) {
			if ( ! saved( track[ index ], bias ) ) {
				break;
			}
			reach = index;
		}
		while ( reach >= 0 && reach + 1 < track.length && saved( track[ reach + 1 ], bias ) ) {
			reach++;
		}
		if ( reach > last ) {
			last = reach;
			story.bias = bias;
		}
	}
	if ( last < 0 ) {
		return story;
	}
	for ( const entry of track ) {
		entry.ship.bias = story.bias;
	}
	const deadline = ( track[ last ].tick + 1 ) * STEP;
	// A ship already in the light when its mark shows turns as soon as it
	// can, and that must save it too. Here it is given time to find its
	// turn, since the light is not going anywhere.
	if ( play( { tick: track[ 0 ].tick, ship: { ...track[ 0 ].ship, litFor: NOTICE } }, { from: 0 }, true ).end !== 'home' ) {
		return story;
	}

	// It blinks for the last third of the time light can help, but stays
	// steady for a moment first, and leaves a moment to answer the blink.
	const room = deadline - dangerAt;
	if ( room < RULES.steadyFloor + RULES.blinkRoom ) {
		return story;
	}
	const blinkAt = dangerAt + Math.max( RULES.steadyFloor, Math.min( room * RULES.steadyShare, room - RULES.blinkRoom ) );
	story.blinkAt = blinkAt;
	story.blinkLead = story.darkEnd - blinkAt;
	for ( const entry of track ) {
		entry.ship.blinkLead = story.blinkLead;
		entry.ship.urgent = entry.ship.impact <= story.blinkLead;
		entry.ship.blinkAt = blinkAt;
	}
	story.deadline = deadline;

	// Whether a lamp left pointing straight up would light the ship while
	// it is in danger. Such a ship asks nothing of the keeper.
	const reach = night.rules.half + 2 * DEGREE;
	for ( let index = 0; index <= last && ! story.idle; index += COARSE ) {
		const at = track[ index ].ship;
		const distance = Math.hypot( at.x - world.lampX, at.y - world.lampY );
		story.idle = Math.abs( angleTo( world, at.x, at.y ) ) <= reach + Math.atan2( RULES.beam.grace, distance );
	}

	/**
	 * A short pass of light must never cost the ship its chance. Starting
	 * at moments all through its time in danger, the light stays a while
	 * and goes. The ship must then come home by itself, or be no worse
	 * off: light that returns just before the deadline must still save it,
	 * and so must light that returns as its mark blinks. At the mark more
	 * lengths of pass are tried, which covers a pass that began before the
	 * mark showed.
	 *
	 * @return {boolean} Whether every pass tried leaves the ship savable.
	 */
	story.prove = () => {
		for ( let index = 0; index <= last; index += PASS_EVERY ) {
			const { tick } = track[ index ];
			const lengths = index ? PASSES : AT_MARK;
			// The ship with the light on it from the next step; copies of
			// it are taken as each length of pass runs out.
			const trial = alone( night, tick, { from: ( tick + 1 ) * STEP } );
			// At the mark the ship is taken to have been in the light
			// already, so its helm answers at once.
			const twin = { ...track[ index ].ship, litFor: index ? 0 : NOTICE };
			let lit = 0;
			for ( const length of lengths ) {
				let end = null;
				while ( lit < length && ! end ) {
					end = sail( night, trial, twin );
					lit++;
					if ( ! end && twin.side === 0 && twin.impact === Infinity ) {
						end = 'home';
					}
				}
				if ( end ) {
					// Home before the light left, as any longer pass would
					// be; a wreck here is caught by the deadline.
					break;
				}
				// The light goes; it comes back just before the deadline,
				// or, in a second telling, as the mark blinks.
				const left = { tick: trial.tick, ship: twin };
				const again = deadline - LATE;
				if ( trial.time < again && play( left, { from: Infinity, again } ).end !== 'home' ) {
					return false;
				}
				if ( play( left, { from: Infinity, until: 0, blink: RULES.blinkRoom } ).end !== 'home' ) {
					return false;
				}
			}
		}
		return true;
	};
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
 * Plays on until the bay is empty. False if anything is wrecked on the way.
 * When ships are being tried out it is also false if two ships sail
 * through each other, or if one of the new ships is marked while it is
 * already in the keeper's beam, or about to be.
 */
function survives( night, state, bot, until = Infinity, tried = null ) {
	const { world } = night;
	while ( state.time < until ) {
		if ( until === Infinity && state.next >= state.queue.length && ! state.ships.length ) {
			break;
		}
		drive( night, state, bot );
		advance( night, state );
		if ( state.wrecks.length ) {
			return false;
		}
		if ( tried ) {
			for ( const event of state.events ) {
				if ( event.type !== 'danger' || ! tried.has( event.id ) ) {
					continue;
				}
				tried.delete( event.id );
				const ship = state.ships.find( ( item ) => item.id === event.id );
				const off = Math.abs( angleTo( world, ship.x, ship.y ) - state.beam.angle );
				if ( off <= night.rules.half + BEAM_MARGIN + Math.atan2( RULES.beam.grace, Math.hypot( ship.x - world.lampX, ship.y - world.lampY ) ) ) {
					return false;
				}
			}
			for ( let a = 1; a < state.ships.length; a++ ) {
				for ( let b = 0; b < a; b++ ) {
					if ( Math.hypot( state.ships[ a ].x - state.ships[ b ].x, state.ships[ a ].y - state.ships[ b ].y ) < HULL ) {
						return false;
					}
				}
			}
		}
		state.events.length = 0;
	}
	return true;
}

/**
 * Builds a night for a playfield, a ship at a time. It yields between
 * attempts, so a page without a worker can build a night in slices and
 * never hold a frame for long.
 *
 * @param {Object}  options
 * @param {number}  options.seed
 * @param {number}  options.night   Counted from 1: the number the player sees.
 * @param {number}  options.width   Playfield width in art pixels.
 * @param {number}  options.height
 * @param {number}  options.top     Height of the HUD.
 * @param {boolean} options.lesson  True for a first-time player: night 1 opens slowly.
 * @param {number}  options.ahead   How many nights of the ramp to skip, for a player who has seen the start.
 * @yield {undefined} Between attempts.
 * @return {Object} The night.
 */
export function* buildNight( { seed, night: number, width, height, top, lesson: teach = false, ahead = 0 } ) {
	const random = seeded( seed * 9973 + number * 101 );
	const world = createWorld( { width, height, top } );
	// How hard the night is: its place on the ramp.
	const level = number + ahead;
	const rules = nightRules( level );

	// The first night of all opens with one ship heading for one rock. For
	// a first-time player it is a lesson: the ship sets out in plain view,
	// slow and wary, so its mark shows early and stays a long time, and the
	// lamp starts on the other side, a short drag away.
	let lesson = null;
	if ( level === 1 ) {
		const side = random() < 0.5 ? -1 : 1;
		if ( teach ) {
			const y = Math.round( world.top + world.bayHeight * 0.77 );
			lesson = {
				side,
				rock: { x: Math.round( world.lampX + side * world.width * 0.31 ), y, r: 7, seed: 11 },
				// To one side, clear of the toast that names the night.
				fromX: Math.round( world.lampX + side * world.width * 0.25 ),
				pace: 0.72,
				sense: 9,
				angle: -side * 30 * DEGREE,
				// The second ship comes while the first is still in danger.
				after: 10,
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
	const lane = lesson && { fromX: lesson.fromX, fromY: world.top + CLEAR_OF_HUD, toX: lesson.rock.x, toY: lesson.rock.y, alone: lesson.after ? world.width * 0.27 : 0 };

	const night = {
		seed,
		number,
		level,
		world,
		rules,
		rocks: placeRocks( world, rules.rocks, random, lesson?.rock, lane ),
		fog: placeFog( world, rules.fog, random ),
		lightning: placeLightning( rules.lightning, rules.lastSpawn, random ),
		ships: [],
		pairs: [],
		// The lamp starts well to one side, so that leaving it alone saves
		// next to nobody; in the lesson it starts a short drag away.
		startAngle: lesson?.after ? lesson.angle : ( random() < 0.5 ? -1 : 1 ) * 60 * DEGREE,
		length: 0,
	};

	let nextId = 1;
	// Threats sent so far that a lamp left at rest would save.
	let idle = 0;

	/** Draws a ship that might do, and learns its story. Null if it will not do. */
	const draw = ( kind, intent, at, { half = 0, scripted = false, aside = false, soon = false } = {} ) => {
		let x;
		let y;
		let aimX;
		let aimY;
		const fromSide = ! scripted && level > 1 && random() < 0.28;
		// Ships set out below the HUD, mast and all, never behind it.
		if ( scripted ) {
			// A little either way, so that some draw of it always stands up.
			x = lesson.fromX + Math.round( between( random, -5, 5 ) );
			y = world.top + CLEAR_OF_HUD;
		} else if ( fromSide ) {
			x = random() < 0.5 ? 2 : world.width - 2;
			y = Math.round( between( random, world.top + CLEAR_OF_HUD, world.coastTop - 8 ) );
		} else {
			x = Math.round( between( random, 10, world.width - 10 ) );
			y = world.top + CLEAR_OF_HUD;
			if ( aside && Math.abs( x - world.lampX ) < world.width * 0.25 ) {
				// The night's first ship keeps clear of the toast that names it.
				return null;
			}
		}
		if ( intent === 'safe' ) {
			const edge = coast( world, world.arriveY ) + 16;
			aimX = between( random, edge, world.width - edge );
			aimY = world.arriveY;
		} else if ( ! scripted && level > 1 && random() < 0.12 ) {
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
		if ( soon ) {
			spec.first = true;
		}
		if ( scripted && lesson.pace !== 1 ) {
			Object.assign( spec, { pace: lesson.pace, sense: lesson.sense } );
		}
		// A look down the course settles most ships before the costly study.
		const ahead = cast( world, night.rocks, x, y, heading, RULES.hitPad );
		const voyage = ahead.distance / ( speedOf( night, kind ) * ( spec.pace ?? 1 ) );
		const sense = spec.sense ?? KINDS[ kind ].sense * rules.sense;
		if ( ( intent === 'safe' ) !== ( ahead.distance === Infinity ) || ( intent !== 'safe' && voyage - sense < 1 ) ) {
			return null;
		}
		if ( soon && voyage - sense > SOON ) {
			// A night's first mark shows early, so no night opens on a lull.
			return null;
		}
		if ( intent === 'safe' ) {
			return Object.assign( spec, { dark: 'home', darkEnd: at + voyage, dangerAt: null, deadline: null } );
		}
		// Where the mark will show. If a lamp pointing straight up would
		// light it there, and the night has its share of such ships, the
		// study is not worth making.
		const run = ( voyage - sense ) * speedOf( night, kind ) * ( spec.pace ?? 1 );
		if ( ! scripted && idle >= rules.idle && upright( x + Math.sin( heading ) * run, y + Math.cos( heading ) * run ) ) {
			return null;
		}
		return fit( spec, scripted );
	};

	/** Whether a lamp pointing straight up lights a place. */
	const upright = ( x, y ) => Math.abs( angleTo( world, x, y ) ) <= rules.half + 2 * DEGREE + Math.atan2( RULES.beam.grace, Math.hypot( x - world.lampX, y - world.lampY ) );

	/** Studies a ship and keeps it if its story will do: in view before the mark, with room to act after it. */
	const fit = ( spec, scripted = false ) => {
		const story = study( night, spec );
		if ( ! story || story.deadline === null || story.dangerAt - spec.at < 1 || story.deadline - story.dangerAt < rules.window ) {
			return null;
		}
		if ( story.idle && ! scripted && idle >= rules.idle ) {
			return null;
		}
		// The lesson's own ship is not counted against the night's share.
		story.idle &&= ! scripted;
		return Object.assign( spec, story );
	};

	// The fleet, slow ships first so a night builds.
	const kinds = [];
	for ( const kind of Object.keys( KINDS ) ) {
		for ( let index = 0; index < rules.fleet[ kind ]; index++ ) {
			kinds.push( { kind, order: random() + ( kind === 'fishing' ? 0 : 0.35 ) } );
		}
	}
	kinds.sort( ( a, b ) => a.order - b.order );
	const fleet = kinds.map( ( item ) => item.kind );
	if ( lesson ) {
		// The opening ship is always the slow kind.
		fleet.splice( fleet.indexOf( 'fishing' ), 1 );
		fleet.unshift( 'fishing' );
	}
	/** Takes a ship of the first of these kinds the fleet still has, or failing that the next ship. */
	const take = ( ...wanted ) => {
		const kind = wanted.find( ( item ) => fleet.includes( item ) );
		return fleet.splice( Math.max( 0, fleet.indexOf( kind ) ), 1 )[ 0 ];
	};

	// Slots in time. A pair takes one slot.
	const slots = fleet.length - rules.pairs;
	const first = level === 1 ? 0.5 : 1;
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
	const bot = createBot( { ...rules.keeper, seed } );

	/**
	 * Adds ships if the night's keeper can still clear the night with
	 * them, and if every one of them stands up to short passes of light.
	 * The cheaper test comes first.
	 */
	const admit = ( specs ) => {
		// Ids first: the keeper tells ships apart by them.
		specs.forEach( ( spec, index ) => ( spec.id = nextId + index ) );
		const trial = structuredClone( state );
		const keeper = structuredClone( bot );
		specs.forEach( ( spec ) => enqueue( trial, spec ) );
		const tried = new Set( specs.filter( ( spec ) => spec.prove ).map( ( spec ) => spec.id ) );
		if ( ! survives( night, trial, keeper, Infinity, tried ) || specs.some( ( spec ) => spec.prove && ! spec.prove() ) ) {
			return false;
		}
		nextId += specs.length;
		for ( const spec of specs ) {
			idle += spec.idle ? 1 : 0;
			// What is left is plain data, which a worker can post.
			delete spec.prove;
			enqueue( state, spec );
			night.ships.push( spec );
		}
		return true;
	};

	const single = function* ( kind, at, intent, options ) {
		// The night's first ship has more to satisfy, so it gets more tries,
		// with each kind of ship the fleet has in turn.
		const kinds = options?.soon ? [ kind, ...new Set( fleet ) ] : [ kind ];
		for ( const tried of kinds ) {
			for ( let attempt = 0; attempt < ( options?.soon ? 120 : 60 ); attempt++ ) {
				yield;
				const spec = draw( tried, intent, at, options );
				if ( spec && admit( [ spec ] ) ) {
					if ( tried !== kind ) {
						// The ship it stood in for goes back for a later slot.
						fleet.splice( fleet.indexOf( tried ), 1, kind );
					}
					return true;
				}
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
	const moved = ( spec, at ) => {
		const { prove, bias, blinkLead, ...rest } = spec;
		return fit( { ...rest, at } );
	};

	/**
	 * Two ships, on opposite sides of the bay, that need light at nearly
	 * the same moment. Their last moments are drawn as close together as
	 * the night's keeper can still answer, starting from the night's limit.
	 */
	const pair = function* ( kindA, kindB, at ) {
		for ( let attempt = 0; attempt < 16; attempt++ ) {
			yield;
			const half = random() < 0.5 ? -1 : 1;
			// Each of the two is drawn until one stands up, within reason.
			let a = null;
			let b = null;
			for ( let tries = 0; tries < 8 && ! a; tries++ ) {
				a = draw( kindA, 'threat', at, { half } );
			}
			for ( let tries = 0; tries < 8 && a && ! b; tries++ ) {
				b = draw( kindB, 'threat', at, { half: -half } );
			}
			if ( ! b ) {
				continue;
			}
			for ( const apart of [ rules.tight, rules.tight + 0.3, rules.tight + 0.7, rules.tight + 1.2 ] ) {
				yield;
				// Slide one of them later so the second deadline falls just after the first.
				const shift = a.deadline - b.deadline + apart;
				const one = shift < 0 ? moved( a, at - shift ) : a;
				const other = one && ( shift > 0 ? moved( b, at + shift ) : b );
				if ( ! other || Math.abs( one.deadline - other.deadline ) > apart + 0.5 ) {
					continue;
				}
				if ( admit( [ one, other ] ) ) {
					night.pairs.push( { a: one.id, b: other.id, gap: Math.abs( one.deadline - other.deadline ) } );
					return true;
				}
			}
		}
		return false;
	};

	for ( let slot = 0; slot < slots; slot++ ) {
		// Never before the tested night's own clock.
		const at = Math.max( state.time + STEP, slot === 0 ? first : second + gap * ( slot - ( lesson?.after ? 1 : 0 ) + between( random, -0.22, 0.22 ) ) );
		// Bring the tested night up to the step before this moment, so the
		// ship sets out on the same step here as it will in play.
		survives( night, state, bot, at - STEP );
		if ( paired.has( slot ) ) {
			// A steamer and a trawler for choice: hold the light on the
			// slow turner, or flick to the quick one.
			const kindA = take( 'steamer', 'schooner' );
			const kindB = take( 'fishing' );
			if ( ! ( yield* pair( kindA, kindB, at ) ) ) {
				yield* single( kindA, at, 'threat' );
				survives( night, state, bot, at + 2.5 );
				yield* single( kindB, state.time + STEP, 'threat' );
			}
		} else {
			yield* single( fleet.shift(), at, safeAt.has( slot ) ? 'safe' : 'threat', { scripted: slot === 0 && Boolean( lesson ), aside: slot === 0, soon: slot === 0 && level > 1 } );
		}
	}
	survives( night, state, bot );
	night.length = state.time + RULES.dawn;
	return night;
}

/** Builds a night in one go. See buildNight(). */
export function createNight( options ) {
	const steps = buildNight( options );
	let step = steps.next();
	while ( ! step.done ) {
		step = steps.next();
	}
	return step.value;
}

/**
 * Plays a whole night with a keeper and reports how it went. The check
 * tool uses it, and so does the spawner's own promise: playNight() with
 * the night's own keeper never loses a ship.
 *
 * @param {Object} night
 * @param {Object} bot   From createBot(). Omit for the keeper the night was tested with.
 * @return {{saved: number, lost: number, time: number, wrecks: Array}}
 */
export function playNight( night, bot = createBot( { ...night.rules.keeper, seed: night.seed } ) ) {
	const state = createState( night );
	while ( ! state.done && state.time < 200 ) {
		drive( night, state, bot );
		advance( night, state );
		state.events.length = 0;
	}
	return { saved: state.saved, lost: state.lost, time: state.time, wrecks: state.wrecks };
}
