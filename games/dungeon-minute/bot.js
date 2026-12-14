/**
 * Players made of numbers, for the fairness check, for ?autoplay=1 and for
 * the robot that plays the real page.
 *
 * A bot sees what is on the screen: the floor, the monsters and whether
 * each is resting, faded or asleep, the spikes as they are now, what lies
 * about, the hero's hearts and pockets. It does not see what a chest
 * holds, the dice a bat rolls, or (unless it has the eye for it) which
 * chest is a mimic. It plays by pressing a way to go, as a thumb does, no
 * faster than its hands allow, and it is a model of a person:
 *
 *   think    steps of the clock between one press and the next
 *   run      the same, for a step that carries on the way it was going
 *   plan     steps it spends looking at a new floor before its first press
 *   care     how much of the time it is thinking about what could bite, in spells of eight presses
 *   slip     how often its thumb goes somewhere it did not mean
 *   greed    how many steps out of its way it will go for a coin
 *   items    how often it remembers what is in its pockets
 *   eye      how likely it is to tell a mimic from a chest
 *   patience how many turns it will wait for a monster to come to it
 *
 * The profiles are assumptions about people, not measurements of them.
 */

import { GRID, MONSTERS, TURN, rng, mix } from './rules.js';
import { at, NEAR, steps } from './plan.js';
import { DIRS, inWay, monsterAt, press } from './sim.js';

// The paces are a person's, as the play tester timed them: two or three seconds to read a new floor, half a
// second and more a step, quicker when the step only carries on the way already being gone.
const AVERAGE = { think: 51, run: 20, plan: 132, care: 0.65, slip: 0.04, greed: 4, items: 0.6, eye: 0.4, patience: 2 };
const SHARP = { think: 42, run: 16, plan: 129, care: 0.92, slip: 0.02, greed: 2, items: 1, eye: 0.8, patience: 3 };

export const PROFILES = {
	// Never touches the screen.
	never: { hands: false },
	// One swipe, then nothing: the clock must do the rest.
	once: { ...AVERAGE, moves: 1 },
	// A first run: has read nothing, walks at things, opens what is near, forgets the pockets.
	sloppy: { think: 69, run: 32, plan: 180, care: 0.15, slip: 0.06, greed: 3, items: 0.15, eye: 0, patience: 1 },
	// A person a few runs in: knows the rules, middling care. The player the game is built around.
	average: { ...AVERAGE },
	// Plans the way, lets monsters come, and takes only what is nearly on the way.
	sharp: { ...SHARP },
	// The same hands as the average player, with no thought for teeth, and with every thought for them.
	careless: { ...AVERAGE, care: 0.05 },
	wary: { ...AVERAGE, care: 0.95 },
	// As fast as the game allows, and never wrong.
	ace: { ...SHARP, think: 9, run: 6, plan: 12, care: 1, slip: 0, eye: 1 },
	// In no hurry at all, and takes no chances: what every floor must allow.
	careful: { ...SHARP, think: 20, run: 20, plan: 40, care: 1, slip: 0, eye: 1, greed: 0, patience: 8 },
	// An average player who goes for nothing but the key and the door.
	rusher: { ...AVERAGE, greed: 0, loot: false },
	// An average player who cannot leave a coin or a chest behind.
	looter: { ...AVERAGE, care: 0.5, greed: 9 },
	// A thumb that goes anywhere: for seeing that nothing throws.
	monkey: { think: 5, plan: 0, random: true },
};

/**
 * @param {string} name One of PROFILES.
 * @param {number} seed
 * @return {Object} A bot.
 */
export function createBot( name, seed = 1 ) {
	return { name, profile: Object.hasOwn( PROFILES, name ) ? PROFILES[ name ] : PROFILES.average, rand: rng( mix( seed, 31337 ) ), wait: 0, depth: 0, waited: 0, moves: 0, seen: new Map(), spot: -1, before: -1, rounds: 0, spell: 0, heed: true, last: null };
}

const N = GRID.w * GRID.h;

/** Whether a monster will do something on the turn about to be taken. */
function acts( monster ) {
	if ( ! monster.awake || monster.stun ) {
		return false;
	}
	if ( MONSTERS[ monster.kind ].period === 2 && ! monster.ready ) {
		return false;
	}
	return monster.kind !== 'ghost' || monster.solid;
}

/** Whether the bot takes a monster for a chest. */
function fooled( bot, monster ) {
	if ( monster.awake || monster.kind !== 'mimic' ) {
		return false;
	}
	if ( ! bot.seen.has( monster.id ) ) {
		bot.seen.set( monster.id, bot.rand() >= bot.profile.eye );
	}
	return bot.seen.get( monster.id );
}

/** What it costs to step onto each tile, as the bot sees the floor: Infinity where it cannot. */
function costs( bot, run, goal ) {
	const { floor } = run;
	const cost = new Float32Array( N );
	for ( let index = 0; index < N; index++ ) {
		const tile = floor.tiles[ index ];
		const block = floor.blocks.get( index );
		let price = 1;
		if ( tile === '#' || tile === 'o' ) {
			price = Infinity;
		} else if ( block ) {
			price = index === goal ? 1 : block.kind === 'crate' ? 3 : Infinity;
		} else if ( tile === '^' ) {
			price = 2.5;
		}
		cost[ index ] = price;
	}
	for ( const monster of floor.monsters ) {
		const index = at( monster.x, monster.y );
		if ( ! monster.awake ) {
			cost[ index ] = index === goal ? 1 : Infinity;
			if ( ! fooled( bot, monster ) ) {
				// A mimic it has seen through: the tiles beside it are where it bites.
				for ( const near of NEAR[ index ] ) {
					cost[ near ] += 12;
				}
			}
			continue;
		}
		if ( monster.kind === 'ghost' || MONSTERS[ monster.kind ].flies ) {
			continue;
		}
		if ( index !== goal ) {
			cost[ index ] += 3;
		}
		// The tiles beside a monster are worth going round, if that is cheap.
		for ( const near of NEAR[ index ] ) {
			cost[ near ] += 1.2;
		}
	}
	return cost;
}

/** The cheapest way from every tile to one, over those costs. */
function reach( cost, goal ) {
	const far = new Float32Array( N ).fill( Infinity );
	far[ goal ] = 0;
	const done = new Uint8Array( N );
	for ( let round = 0; round < N; round++ ) {
		let here = -1;
		for ( let index = 0; index < N; index++ ) {
			if ( ! done[ index ] && far[ index ] < Infinity && ( here < 0 || far[ index ] < far[ here ] ) ) {
				here = index;
			}
		}
		if ( here < 0 ) {
			break;
		}
		done[ here ] = 1;
		for ( const next of NEAR[ here ] ) {
			// Stepping from next onto here costs what here costs.
			const price = far[ here ] + ( here === goal ? 1 : cost[ here ] );
			if ( price < far[ next ] && ( cost[ next ] < Infinity || next === goal ) ) {
				far[ next ] = price;
			}
		}
	}
	return far;
}

/** Where the bot is headed for the key or the door: a tile, and whether it is the tile in front of the door. */
function errand( run ) {
	const { hero, floor } = run;
	const front = at( floor.exit.front.x, floor.exit.front.y );
	const holder = floor.monsters.find( ( each ) => each.holds );
	const key = [ ...floor.items ].find( ( [ , item ] ) => item.kind === 'key' )?.[ 0 ];
	// A skeleton key is kept for a keeper's floor.
	if ( hero.key || ( hero.spare > 0 && holder ) || ( ! holder && key === undefined ) ) {
		return { goal: front, door: true };
	}
	return { goal: holder ? at( holder.x, holder.y ) : key, door: false };
}

/**
 * What the bot presses next: a way, 'wait' or a pocket's number.
 *
 * @param {Object} bot
 * @param {Object} run
 * @return {string|number}
 */
export function decide( bot, run ) {
	const { hero, floor } = run;
	const { profile } = bot;
	const ways = Object.keys( DIRS );
	if ( profile.random ) {
		const roll = bot.rand();
		return roll < 0.1 ? Math.floor( bot.rand() * 2 ) : roll < 0.16 ? 'wait' : ways[ Math.floor( bot.rand() * 4 ) ];
	}
	if ( bot.rand() < profile.slip ) {
		return ways[ Math.floor( bot.rand() * 4 ) ];
	}
	const here = at( hero.x, hero.y );
	const { goal, door } = errand( run );
	const awake = floor.monsters.filter( ( each ) => each.awake );

	// The pockets.
	if ( bot.rand() < profile.items ) {
		const potion = run.slots.indexOf( 'potion' );
		if ( potion >= 0 && hero.hearts < hero.most ) {
			return potion;
		}
		const bomb = run.slots.indexOf( 'bomb' );
		const close = awake.filter( ( each ) => Math.max( Math.abs( each.x - hero.x ), Math.abs( each.y - hero.y ) ) === 1 );
		if ( bomb >= 0 && ( close.length >= 2 || close.some( ( each ) => each.holds || each.hp >= 2 ) ) ) {
			return bomb;
		}
		const scroll = run.slots.indexOf( 'scroll' );
		if ( scroll >= 0 && steps( here, goal ) >= 6 ) {
			return scroll;
		}
	}

	// Something worth a few steps out of the way.
	let target = goal;
	const toGoal = reach( costs( bot, run, goal ), goal );
	if ( profile.loot !== false ) {
		const pockets = run.slots.includes( null );
		const worth = ( kind ) => {
			switch ( kind ) {
				case 'gold': return profile.greed;
				case 'chest': return profile.greed + 1;
				case 'hourglass': return profile.greed + 4;
				case 'heart': return hero.hearts < hero.most ? 6 + profile.greed : pockets ? profile.greed : -1;
				case 'sword': return hero.attack > 1 ? -1 : floor.boss ? 6 + profile.greed : profile.greed + 1;
				case 'bomb':
				case 'scroll': return pockets ? profile.greed + 1 : -1;
				default: return -1;
			}
		};
		const wants = [];
		for ( const [ index, item ] of floor.items ) {
			wants.push( [ index, item.kind ] );
		}
		for ( const [ index, block ] of floor.blocks ) {
			if ( block.kind === 'chest' ) {
				wants.push( [ index, 'chest' ] );
			}
		}
		for ( const monster of floor.monsters ) {
			if ( fooled( bot, monster ) ) {
				wants.push( [ at( monster.x, monster.y ), 'chest' ] );
			}
		}
		let best = Infinity;
		for ( const [ index, kind ] of wants ) {
			const allowed = worth( kind );
			if ( allowed < 0 || index === here ) {
				continue;
			}
			const toIt = reach( costs( bot, run, index ), index );
			// A chest cannot be stood on: the way on to the goal is measured from the best tile beside it.
			const onward = toGoal[ index ] < Infinity ? toGoal[ index ] : 1 + Math.min( ...NEAR[ index ].map( ( near ) => toGoal[ near ] ) );
			const detour = toIt[ here ] + onward - toGoal[ here ];
			if ( toIt[ here ] < Infinity && detour <= allowed && toIt[ here ] < best ) {
				best = toIt[ here ];
				target = index;
			}
		}
	}
	const far = target === goal ? toGoal : reach( costs( bot, run, target ), target );
	// Back where it was two presses ago, again and again: it is being herded. After a few rounds it stands and fights, teeth or no teeth.
	bot.rounds = here === bot.before ? bot.rounds + 1 : 0;
	bot.before = bot.spot;
	// Care comes and goes in spells, not press by press: a person who is watching the teeth watches them through a fight.
	if ( bot.spell <= 0 ) {
		bot.heed = bot.rand() < profile.care;
		bot.spell = 8;
	}
	bot.spell--;
	const careful = bot.heed && bot.rounds < 6;

	// How many teeth are beside a tile once the hero is on it, leaving out a monster that will not be there.
	const teeth = ( index, gone = null ) => {
		let count = 0;
		// A mimic it has seen through bites whoever comes beside it.
		for ( const monster of floor.monsters ) {
			if ( ! monster.awake && index !== here && ! fooled( bot, monster ) && steps( at( monster.x, monster.y ), index ) === 1 ) {
				count++;
			}
		}
		for ( const monster of awake ) {
			if ( monster === gone ) {
				continue;
			}
			const near = steps( at( monster.x, monster.y ), index );
			if ( MONSTERS[ monster.kind ].flies ) {
				count += near === 1 ? 0.6 : 0;
			} else if ( near === 1 && acts( monster ) ) {
				count++;
			}
		}
		return count;
	};
	// Whether a monster not yet beside the hero is on its way, so that waiting for it is worth a turn.
	const coming = awake.some( ( each ) => steps( at( each.x, each.y ), here ) === 2 && ! MONSTERS[ each.kind ].flies ) || ( floor.tiles.includes( '^' ) && floor.spikesUp );

	let choice = 'wait';
	let top = -Infinity;
	const offer = ( action, score ) => {
		// A hair of chance, so that two ways as good as each other are not always taken in the same order.
		const worth = score + bot.rand() * 0.5;
		if ( worth > top ) {
			top = worth;
			choice = action;
		}
	};
	for ( const way of ways ) {
		const [ dx, dy ] = DIRS[ way ];
		const [ x, y ] = [ hero.x + dx, hero.y + dy ];
		const stop = inWay( run, x, y );
		if ( stop === 'door' ) {
			if ( hero.key || ( hero.spare > 0 && door ) ) {
				return way;
			}
			continue;
		}
		if ( stop === 'wall' || stop === 'pit' ) {
			continue;
		}
		const there = at( x, y );
		let score = 0;
		let bitten = 0;
		if ( stop === 'monster' ) {
			const monster = monsterAt( floor, x, y );
			if ( fooled( bot, monster ) ) {
				// A chest, as far as the bot knows.
				if ( there !== target ) {
					continue;
				}
				score = 14;
				bitten = teeth( here );
			} else if ( monster.kind === 'ghost' && ! monster.solid ) {
				continue;
			} else if ( ! monster.awake && there !== target && far[ there ] >= far[ here ] ) {
				// A mimic it has seen through, and not in the way: let it sleep.
				continue;
			} else {
				const dead = monster.hp - hero.attack <= 0;
				// Whatever is struck is staggered, and does nothing this turn: all but the keepers of the deep floors.
				const back = ! monster.firm;
				bitten = teeth( here, dead || back || ! monster.awake ? monster : null );
				// With teeth on more than one side, the one that falls soonest goes first; the keeper can wait.
				score = 9 + ( dead ? 8 : 0 ) + ( far[ there ] < far[ here ] ? 6 : 0 ) + ( bitten ? 6 - monster.hp * 2 : monster.holds ? 8 : 0 );
			}
		} else if ( stop === 'chest' ) {
			if ( there !== target ) {
				continue;
			}
			score = 14;
			bitten = teeth( here );
		} else if ( stop === 'crate' ) {
			if ( far[ there ] >= far[ here ] ) {
				continue;
			}
			score = 4;
			bitten = teeth( here );
		} else {
			if ( far[ there ] === Infinity ) {
				continue;
			}
			score = ( far[ here ] - far[ there ] ) * 10;
			bitten = teeth( there ) + ( floor.tiles[ there ] === '^' && floor.spikesUp ? 1 : 0 );
			// Not back to where it has just come from, unless there is a reason.
			if ( there === bot.spot ) {
				score -= 3;
			}
		}
		offer( way, score - ( careful ? Math.min( 1, bitten ) * 60 : 0 ) );
	}
	// Waiting is for when something is coming, and not for ever.
	const still = teeth( here );
	offer( 'wait', ( coming ? -4 : -25 ) - bot.waited * ( 56 / profile.patience ) - ( careful ? Math.min( 1, still ) * 60 : 0 ) );
	bot.waited = choice === 'wait' ? bot.waited + 1 : 0;
	if ( choice !== 'wait' ) {
		bot.spot = here;
	}
	return choice;
}

/**
 * Lets a bot play one step of the clock: call before advance().
 *
 * @param {Object} bot
 * @param {Object} run
 */
export function drive( bot, run ) {
	const { profile } = bot;
	if ( profile.hands === false || run.over ) {
		return;
	}
	if ( profile.moves && bot.moves >= profile.moves ) {
		return;
	}
	if ( bot.depth !== run.depth ) {
		// A new floor: a moment to look at it.
		bot.depth = run.depth;
		bot.wait = profile.plan;
		bot.seen.clear();
		bot.waited = 0;
		bot.spot = -1;
	}
	if ( bot.wait > 0 ) {
		bot.wait--;
		return;
	}
	if ( run.next !== null || run.cool > 0 || run.arrive > 0 ) {
		return;
	}
	const action = decide( bot, run );
	press( run, action );
	bot.moves++;
	// A step that carries on the way it was going comes quicker than one that has to be thought about.
	const onward = action === bot.last && run.last?.type === 'move' && profile.run;
	bot.last = action;
	bot.wait = Math.max( TURN.ticks, onward ? profile.run : profile.think ) - 1;
}
