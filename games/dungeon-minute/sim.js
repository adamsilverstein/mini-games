/**
 * Dungeon minute: the rules. A run is turn-based under a clock that is
 * not: advance() moves the clock on by one step and takes the turn that
 * has been asked for, if there is one and the last has had its moment.
 * Nothing here touches the page, and the same seed and the same presses
 * at the same steps always give the same run.
 *
 * A turn: the hero does one thing, then every monster does, then the
 * spikes change. What the screen shows before a turn is what is true for
 * it: spikes that are up hurt whoever steps on them, a ghost that is
 * faded cannot be hit and does not bite, a monster that rests does
 * nothing this turn.
 *
 *   - Walking into a monster hits it. A blow that does not kill staggers
 *     it, so it does nothing on its turn: two quick swipes at a skeleton
 *     are two blows, and it never gets one in between. The keepers of
 *     floor 6 and deeper are not staggered: they are hit while they rest.
 *   - A monster beside the hero when its turn comes bites instead of
 *     moving. So the one who steps up to the other is the one who is hit.
 *   - A sleeping mimic bites whoever steps beside it. It can be told from
 *     a chest by its latch, gone round, or bombed from a corner.
 *   - No more than one heart is lost in a turn.
 *   - A swipe into a wall or a locked door costs no turn.
 *   - The clock waits for the first turn. A tap, which waits a turn, does
 *     nothing until then.
 */

import { STEP, GRID, CLOCK, TURN, RUN, HERO, HEROES, MONSTERS, BAT, BOMB, LOOT, rng, mix, bonusFor } from './rules.js';
import { createFloor, at, xOf, yOf, inside, NEAR, steps, spread } from './plan.js';

// Set by the checks, to see that they notice.
export const SIM = {
	dice: false, eager: false, meek: false, gang: false, sticky: false, rush: false, numb: false, dull: false, frozen: false, brittle: false,
	keyfree: false, tireless: false, unbuffered: false, hoard: false, reckless: false, glue: false, dud: false, lost: false, stingy: false,
	generous: false, forever: false, drowsy: false, costly: false, lead: false, ghostly: false, firm: false, ghostwalk: false, hasty: false, pileup: false, tapstart: false, blind: false, wasteful: false, late: false, soft: false,
};

export const DIRS = { up: [ 0, -1 ], right: [ 1, 0 ], down: [ 0, 1 ], left: [ -1, 0 ] };

/**
 * @param {Object} options
 * @param {number} options.seed
 * @param {string} options.hero One of HEROES.
 * @return {Object} A run on its first floor, its clock not yet started.
 */
export function createRun( { seed = 1, hero = 'scout' } = {} ) {
	const who = Object.hasOwn( HEROES, hero ) ? hero : 'scout';
	const floor = createFloor( seed, 1 );
	return {
		seed,
		who,
		// The bats' dice and the drops': the run's own, so the same presses give the same run.
		rand: SIM.dice ? Math.random : rng( mix( seed, 977 ) ),
		depth: 1,
		floor,
		time: CLOCK.start,
		// The clock waits for the first press.
		started: SIM.eager,
		ticks: 0,
		turn: 0,
		gold: 0,
		over: false,
		ended: null,
		cause: null,
		hero: { x: floor.start.x, y: floor.start.y, hearts: HEROES[ who ].hearts, most: HEROES[ who ].hearts, attack: HERO.attack + ( HEROES[ who ].sword ? HERO.sword : 0 ), key: false, spare: HEROES[ who ].keys, face: 'down' },
		slots: new Array( HERO.slots ).fill( null ),
		// The press waiting its turn, the way being run, steps until the next turn may begin, and what the last turn was.
		next: null,
		hold: null,
		cool: 0,
		arrive: 0,
		last: null,
		hit: false,
		events: [],
		blows: 0,
		stats: { turns: 0, kills: 0, hurt: 0, worst: 0, by: {}, chests: 0, offered: 0, earned: 0, found: {}, used: {}, floors: [], floorAt: 0, waits: 0, most: 0 },
	};
}

const say = ( run, type, more = {} ) => run.events.push( { type, ...more } );

export function monsterAt( floor, x, y ) {
	return floor.monsters.find( ( each ) => each.x === x && each.y === y ) || null;
}

/** Whether a monster that walks may stand on a tile, as the floor is now. */
export function walkable( run, x, y, flies = false ) {
	const { floor, hero } = run;
	if ( ! inside( x, y ) ) {
		return false;
	}
	const index = at( x, y );
	const tile = floor.tiles[ index ];
	if ( tile === '#' || floor.blocks.has( index ) || monsterAt( floor, x, y ) || ( hero.x === x && hero.y === y ) ) {
		return false;
	}
	// Nothing that walks steps onto a pit or onto spikes that are up.
	return flies || ( tile !== 'o' && ! ( tile === '^' && floor.spikesUp ) );
}

/** What stops the hero walking onto a tile: 'wall', 'pit', 'monster', 'crate', 'chest', 'door', or nothing. */
export function inWay( run, x, y ) {
	const { floor } = run;
	if ( x === floor.exit.x && y === floor.exit.y ) {
		return 'door';
	}
	if ( monsterAt( floor, x, y ) ) {
		return 'monster';
	}
	if ( ! SIM.ghostwalk && ( ! inside( x, y ) || floor.tiles[ at( x, y ) ] === '#' ) ) {
		return 'wall';
	}
	if ( floor.tiles[ at( x, y ) ] === 'o' ) {
		return 'pit';
	}
	return floor.blocks.get( at( x, y ) )?.kind || '';
}

const beside = ( a, b ) => Math.abs( a.x - b.x ) + Math.abs( a.y - b.y ) === 1;

function end( run, ended, cause = null ) {
	if ( run.over ) {
		return;
	}
	Object.assign( run, { over: true, ended, cause, next: null, hold: null } );
	say( run, 'over', { ended, cause } );
}

function hurt( run, cause ) {
	// One heart a turn, however many teeth.
	if ( ( run.hit && ! SIM.gang ) || ( SIM.meek && cause !== 'spikes' ) ) {
		return;
	}
	run.hit = true;
	run.hero.hearts -= SIM.brittle ? 3 : 1;
	run.stats.hurt++;
	run.blows++;
	run.stats.worst = Math.max( run.stats.worst, run.blows * ( SIM.brittle ? 3 : 1 ) );
	run.stats.by[ cause ] = ( run.stats.by[ cause ] || 0 ) + 1;
	say( run, 'hurt', { cause, hearts: Math.max( 0, run.hero.hearts ) } );
	if ( run.hero.hearts <= 0 ) {
		run.hero.hearts = 0;
		end( run, 'hearts', cause );
	}
}

/** Costs the hero a heart outside any turn: for the page's debug hook, to see a run end on hearts. */
export function wound( run, cause ) {
	run.hit = false;
	hurt( run, cause );
}

/** Puts seconds on the clock, never past what it can show, and says so. */
function earn( run, seconds, x, y, from ) {
	if ( seconds > 0 ) {
		run.time = Math.min( SIM.forever ? 999 : CLOCK.most, run.time + seconds );
		run.stats.earned += seconds;
		say( run, 'time', { worth: seconds, x, y, from } );
	}
}

function found( run, kind ) {
	run.stats.found[ kind ] = ( run.stats.found[ kind ] || 0 ) + 1;
}

/**
 * Gives the hero a thing. @return {boolean} False if it cannot be taken
 * just now: a pocket item with both pockets full.
 */
function take( run, item, x, y, from = 'floor' ) {
	const { hero } = run;
	const pop = ( worth = 0, more = {} ) => say( run, 'pick', { kind: item.holds || item.kind, x, y, worth, from, ...more } );
	const kind = item.holds || item.kind;
	const pocket = ( thing ) => {
		const slot = run.slots.indexOf( null );
		if ( slot < 0 ) {
			return false;
		}
		run.slots[ slot ] = thing;
		say( run, 'pick', { kind: thing, x, y, worth: 0, from, slot } );
		return true;
	};
	switch ( kind ) {
		case 'gold':
			run.gold += item.worth;
			pop( item.worth );
			break;
		case 'key':
			hero.key = true;
			pop();
			break;
		case 'hourglass':
			run.time = Math.min( SIM.forever ? 999 : CLOCK.most, run.time + ( SIM.stingy ? 0 : CLOCK.hourglass ) );
			pop( CLOCK.hourglass );
			break;
		case 'sword':
			if ( hero.attack > HERO.attack ) {
				// A second sword is only its weight in gold.
				run.gold += LOOT.spare;
				say( run, 'pick', { kind: 'gold', x, y, worth: LOOT.spare, from } );
			} else {
				hero.attack = HERO.attack + ( SIM.dull ? 0 : HERO.sword );
				pop();
			}
			break;
		case 'heart':
			if ( hero.hearts < hero.most ) {
				hero.hearts++;
				pop( 0, { hearts: hero.hearts } );
			} else if ( from === 'chest' ) {
				// From a chest, with no heart missing, it is kept as a potion.
				if ( ! pocket( 'potion' ) ) {
					return false;
				}
			} else {
				// Lying on the floor, with no heart missing, it is worth a few seconds instead.
				earn( run, CLOCK.heart, x, y, 'heart' );
			}
			break;
		default:
			if ( ! pocket( kind ) ) {
				return false;
			}
	}
	found( run, kind );
	return true;
}

/** Whatever lies where the hero stands is picked up, if it can be. */
function gather( run ) {
	const { hero, floor } = run;
	const index = at( hero.x, hero.y );
	const item = floor.items.get( index );
	if ( ! item ) {
		return false;
	}
	if ( take( run, item, hero.x, hero.y ) ) {
		floor.items.delete( index );
		return true;
	}
	say( run, 'full', { kind: item.kind } );
	return false;
}

function kill( run, monster, how = 'blow' ) {
	const { floor, hero } = run;
	floor.monsters.splice( floor.monsters.indexOf( monster ), 1 );
	run.stats.kills++;
	say( run, 'die', { id: monster.id, kind: monster.kind, x: monster.x, y: monster.y, how } );
	const [ chance, worth ] = MONSTERS[ monster.kind ].gold;
	if ( run.rand() < chance ) {
		run.gold += worth;
		say( run, 'pick', { kind: 'gold', x: monster.x, y: monster.y, worth, from: 'monster' } );
	}
	// Every monster felled is time earned.
	earn( run, MONSTERS[ monster.kind ].time || 0, monster.x, monster.y, 'kill' );
	if ( monster.holds ) {
		// The keeper's key goes straight to the hand that felled it.
		hero.key = true;
		say( run, 'pick', { kind: 'key', x: monster.x, y: monster.y, worth: 0, from: 'monster' } );
	}
	const heals = MONSTERS[ monster.kind ].heals || 0;
	if ( heals && hero.hearts < hero.most && hero.hearts > 0 ) {
		// And felling it puts heart back into the hero.
		hero.hearts = Math.min( hero.most, hero.hearts + heals );
		say( run, 'pick', { kind: 'heart', x: monster.x, y: monster.y, worth: 0, from: 'monster', hearts: hero.hearts } );
	}
}

/** Opens a chest: what it holds is taken, or left on its tile if it cannot be. */
function open( run, index ) {
	const { floor } = run;
	const chest = floor.blocks.get( index );
	floor.blocks.delete( index );
	run.stats.chests++;
	say( run, 'open', { x: xOf( index ), y: yOf( index ), holds: chest.holds } );
	if ( ! take( run, chest, xOf( index ), yOf( index ), 'chest' ) ) {
		floor.items.set( index, { kind: chest.holds } );
		say( run, 'full', { kind: chest.holds } );
	}
}

/** The hero leaves a tile: crumbling floor falls in behind. */
function leave( run, index ) {
	if ( run.floor.tiles[ index ] === '~' && ! SIM.firm ) {
		run.floor.tiles[ index ] = 'o';
		say( run, 'crumble', { x: xOf( index ), y: yOf( index ) } );
	}
}

function strike( run, monster, dir ) {
	const { hero } = run;
	if ( monster.kind === 'ghost' && ! monster.solid && ! SIM.ghostly ) {
		say( run, 'whiff', { id: monster.id, x: monster.x, y: monster.y, dir } );
		return;
	}
	if ( monster.kind === 'mimic' && ! monster.awake ) {
		// Caught napping: it loses its turn.
		monster.awake = true;
		monster.stun = true;
		say( run, 'wake', { id: monster.id, x: monster.x, y: monster.y } );
	}
	monster.hp -= SIM.numb ? 0 : hero.attack;
	say( run, 'strike', { id: monster.id, kind: monster.kind, x: monster.x, y: monster.y, dir, dead: monster.hp <= 0 } );
	if ( monster.hp <= 0 ) {
		kill( run, monster );
		return;
	}
	// A blow that lands staggers it: it does nothing on its turn, so a second blow can follow the first.
	// A keeper of the deeper floors is not: it bites back unless it is resting.
	monster.stun = ! SIM.sticky && ( ! monster.firm || SIM.soft );
}

/** One step towards the hero for a monster, by its own way of coming. @return {?{x: number, y: number}} */
function approach( run, monster ) {
	const { hero, floor } = run;
	const kind = MONSTERS[ monster.kind ];
	const dx = Math.sign( hero.x - monster.x );
	const dy = Math.sign( hero.y - monster.y );
	const wide = Math.abs( hero.x - monster.x ) >= Math.abs( hero.y - monster.y );
	const straight = ( wide ? [ [ dx, 0 ], [ 0, dy ] ] : [ [ 0, dy ], [ dx, 0 ] ] ).filter( ( [ sx, sy ] ) => sx || sy );
	if ( kind.path === 'ghost' ) {
		// Through walls and crates, but not through another monster.
		for ( const [ sx, sy ] of straight ) {
			const [ x, y ] = [ monster.x + sx, monster.y + sy ];
			if ( inside( x, y ) && ! monsterAt( floor, x, y ) && ! ( hero.x === x && hero.y === y ) ) {
				return { x, y };
			}
		}
		return null;
	}
	if ( kind.path === 'flit' ) {
		const [ sx, sy ] = run.rand() < BAT.aim && straight.length ? straight[ 0 ] : Object.values( DIRS )[ Math.floor( run.rand() * 4 ) ];
		return { x: monster.x + sx, y: monster.y + sy };
	}
	if ( kind.path === 'seek' ) {
		// The shortest way round, over what it can walk on now.
		const far = spread( ( index ) => walkable( run, xOf( index ), yOf( index ) ) || index === at( monster.x, monster.y ), at( hero.x, hero.y ) );
		let best = null;
		for ( const index of NEAR[ at( monster.x, monster.y ) ] ) {
			if ( far[ index ] >= 0 && walkable( run, xOf( index ), yOf( index ) ) && ( ! best || far[ index ] < far[ best.index ] ) ) {
				best = { index };
			}
		}
		if ( best && far[ best.index ] < ( far[ at( monster.x, monster.y ) ] < 0 ? 999 : far[ at( monster.x, monster.y ) ] ) ) {
			return { x: xOf( best.index ), y: yOf( best.index ) };
		}
	}
	for ( const [ sx, sy ] of straight ) {
		const [ x, y ] = [ monster.x + sx, monster.y + sy ];
		if ( walkable( run, x, y ) ) {
			return { x, y };
		}
	}
	return null;
}

/** Every monster takes its turn, then the spikes change. */
function others( run ) {
	const { floor, hero } = run;
	for ( const monster of [ ...floor.monsters ] ) {
		if ( run.over || ! floor.monsters.includes( monster ) ) {
			continue;
		}
		const kind = MONSTERS[ monster.kind ];
		if ( monster.stun ) {
			monster.stun = false;
			continue;
		}
		if ( ! monster.awake ) {
			// A mimic wakes when the hero comes beside it, and bites as it wakes: the one monster that does not wait
			// its turn. Its latch gives it away to whoever looks; the way round it is always there.
			if ( beside( monster, hero ) ) {
				monster.awake = true;
				say( run, 'wake', { id: monster.id, x: monster.x, y: monster.y } );
				if ( ! SIM.drowsy ) {
					say( run, 'bite', { id: monster.id, kind: monster.kind, x: monster.x, y: monster.y, to: { x: hero.x, y: hero.y } } );
					hurt( run, monster.kind );
				}
			}
			continue;
		}
		if ( kind.period === 2 && ! SIM.tireless ) {
			if ( ! monster.ready ) {
				monster.ready = true;
				continue;
			}
			monster.ready = false;
		}
		const bites = monster.kind !== 'ghost' || monster.solid;
		if ( kind.path === 'flit' ) {
			// A bat beside the hero does not always bite: it bites only when its flit, half at random, lands on the hero.
			const to = approach( run, monster );
			if ( to.x === hero.x && to.y === hero.y ) {
				say( run, 'bite', { id: monster.id, kind: monster.kind, x: monster.x, y: monster.y, to } );
				hurt( run, monster.kind );
			} else if ( walkable( run, to.x, to.y, true ) ) {
				say( run, 'walk', { id: monster.id, from: { x: monster.x, y: monster.y }, to } );
				Object.assign( monster, to );
			}
		} else if ( beside( monster, hero ) ) {
			if ( bites ) {
				say( run, 'bite', { id: monster.id, kind: monster.kind, x: monster.x, y: monster.y, to: { x: hero.x, y: hero.y } } );
				hurt( run, monster.kind );
			}
		} else {
			const to = approach( run, monster );
			if ( to ) {
				say( run, 'walk', { id: monster.id, from: { x: monster.x, y: monster.y }, to } );
				Object.assign( monster, to );
				if ( SIM.rush && beside( monster, hero ) ) {
					// Broken on purpose: it bites as it arrives.
					hurt( run, monster.kind );
				}
			}
		}
		if ( monster.kind === 'ghost' ) {
			monster.solid = ! monster.solid;
		}
	}
	if ( ! SIM.frozen ) {
		floor.spikesUp = ! floor.spikesUp;
	}
	run.turn++;
	run.stats.turns++;
}

/** Goes down to the next floor. */
function descend( run, spare ) {
	const { hero, stats } = run;
	// The floor being left goes with the news of it, so that it can be shown a moment longer.
	say( run, 'door', { x: run.floor.exit.x, y: run.floor.exit.y, spare, floor: run.floor, from: { x: hero.x, y: hero.y }, dir: run.floor.exit.side } );
	stats.floors.push( run.ticks - stats.floorAt );
	// How many chests the floor being left had on it when the hero arrived, opened or not.
	stats.offered += run.floor.chests;
	stats.floorAt = run.ticks;
	run.depth++;
	const bonus = SIM.generous ? 30 : bonusFor( run.depth );
	run.time = Math.min( SIM.forever ? 999 : CLOCK.most, run.time + bonus );
	run.floor = createFloor( run.seed, run.depth );
	// A sword found is left behind with the floor; the knight's own comes along. The thief finds a fresh skeleton key every few floors.
	const kind = HEROES[ run.who ];
	Object.assign( hero, { x: run.floor.start.x, y: run.floor.start.y, key: false, attack: SIM.hoard ? hero.attack : HERO.attack + ( kind.sword ? HERO.sword : 0 ), face: 'down' } );
	if ( kind.every && ( run.depth - 1 ) % kind.every === 0 ) {
		hero.spare = Math.max( hero.spare, kind.keys );
	}
	// Whatever was asked for at the door was asked of the old floor: it is let go, and for a moment nothing more is taken.
	run.hold = null;
	run.next = null;
	run.arrive = SIM.blind ? 0 : TURN.arrive;
	say( run, 'descend', { depth: run.depth, bonus } );
}

/**
 * The hero's turn: a way to go, or 'wait'.
 *
 * @return {string} 'turn' if a turn was spent, 'bump' if the way was shut and nothing was, 'down' for a new floor.
 */
function act( run, action ) {
	const { hero, floor } = run;
	run.hit = false;
	run.blows = 0;
	if ( action === 'wait' ) {
		run.stats.waits++;
		say( run, 'wait', { x: hero.x, y: hero.y } );
		run.last = { type: 'wait' };
		others( run );
		return 'turn';
	}
	const [ dx, dy ] = DIRS[ action ];
	const [ x, y ] = [ hero.x + dx, hero.y + dy ];
	hero.face = action;
	const way = inWay( run, x, y );
	run.last = { type: way || 'move', dir: action };
	if ( way === 'door' ) {
		if ( hero.key || SIM.keyfree ) {
			descend( run, false );
			return 'down';
		}
		if ( hero.spare > 0 ) {
			hero.spare--;
			descend( run, true );
			return 'down';
		}
		say( run, 'locked', { x, y, dir: action } );
		return 'bump';
	}
	if ( way === 'wall' || way === 'pit' ) {
		say( run, 'bump', { x, y, dir: action, way } );
		if ( SIM.costly ) {
			others( run );
			return 'turn';
		}
		return 'bump';
	}
	if ( way === 'monster' ) {
		strike( run, monsterAt( floor, x, y ), action );
	} else if ( way === 'chest' ) {
		open( run, at( x, y ) );
	} else if ( way === 'crate' ) {
		// Pushed if there is bare floor behind it, and broken up if there is not: a crate can never shut the hero in.
		const [ bx, by ] = [ x + dx, y + dy ];
		const clear = inside( bx, by ) && floor.tiles[ at( bx, by ) ] === '.' && ! floor.blocks.has( at( bx, by ) ) && ! monsterAt( floor, bx, by ) && ! floor.items.has( at( bx, by ) );
		const crate = floor.blocks.get( at( x, y ) );
		floor.blocks.delete( at( x, y ) );
		if ( clear && ! SIM.glue ) {
			floor.blocks.set( at( bx, by ), crate );
			say( run, 'push', { from: { x, y }, to: { x: bx, y: by }, dir: action } );
			const from = at( hero.x, hero.y );
			say( run, 'move', { from: { x: hero.x, y: hero.y }, to: { x, y }, dir: action } );
			hero.x = x;
			hero.y = y;
			leave( run, from );
		} else if ( SIM.glue ) {
			floor.blocks.set( at( x, y ), crate );
			say( run, 'bump', { x, y, dir: action, way } );
		} else {
			say( run, 'smash', { x, y, dir: action } );
		}
	} else {
		const from = at( hero.x, hero.y );
		say( run, 'move', { from: { x: hero.x, y: hero.y }, to: { x, y }, dir: action } );
		hero.x = x;
		hero.y = y;
		leave( run, from );
		if ( floor.tiles[ at( x, y ) ] === '^' && floor.spikesUp ) {
			hurt( run, 'spikes' );
		}
		if ( ! run.over ) {
			gather( run );
		}
	}
	if ( ! run.over ) {
		others( run );
	}
	return 'turn';
}

/** Where the scroll takes the hero: onto the key, or beside the keeper, or to the door once the key is held. */
export function warpTo( run ) {
	const { hero, floor } = run;
	const holder = floor.monsters.find( ( each ) => each.holds );
	const key = [ ...floor.items ].find( ( [ , item ] ) => item.kind === 'key' )?.[ 0 ];
	const target = hero.key || ( ! holder && key === undefined ) ? at( floor.exit.front.x, floor.exit.front.y ) : holder ? at( holder.x, holder.y ) : key;
	// The nearest tile to there that can be stood on; beside the keeper means two steps off, out of its reach.
	const least = holder && ! hero.key ? 2 : 0;
	let best = -1;
	for ( let index = 0; index < GRID.w * GRID.h; index++ ) {
		const tile = floor.tiles[ index ];
		const standable = ( tile === '.' || tile === '~' ) && ! floor.blocks.has( index ) && ! monsterAt( floor, xOf( index ), yOf( index ) );
		const quiet = ! floor.monsters.some( ( each ) => each.awake && steps( at( each.x, each.y ), index ) === 1 ) || least === 0;
		if ( standable && quiet && steps( index, target ) >= least && ( best < 0 || steps( index, target ) < steps( best, target ) ) ) {
			best = index;
		}
	}
	return best;
}

/**
 * Uses what is in a pocket. The bomb takes a turn; the potion and the
 * scroll do not.
 *
 * @return {string} 'turn', 'free' or 'bump' (nothing there, or no use for it).
 */
function use( run, slot ) {
	const { hero, floor } = run;
	const item = run.slots[ slot ];
	run.hit = false;
	run.blows = 0;
	if ( ! item || SIM.dud ) {
		return 'bump';
	}
	// The pocket is empty before anything the item brings is handed out: a chest a bomb opens may fill it again.
	const clear = () => ( run.slots[ slot ] = SIM.late ? item : null );
	if ( item === 'potion' ) {
		if ( hero.hearts >= hero.most ) {
			say( run, 'nouse', { slot, kind: item } );
			return 'bump';
		}
		clear();
		hero.hearts++;
		say( run, 'use', { kind: item, slot, x: hero.x, y: hero.y, hearts: hero.hearts } );
	} else if ( item === 'scroll' ) {
		const to = SIM.lost ? at( floor.start.x, floor.start.y ) : warpTo( run );
		const from = at( hero.x, hero.y );
		// Nowhere to go, or already there: the scroll is kept, as a potion is at full hearts.
		if ( to < 0 || ( to === from && ! SIM.wasteful ) ) {
			say( run, 'nouse', { slot, kind: item } );
			return 'bump';
		}
		clear();
		say( run, 'use', { kind: item, slot, x: hero.x, y: hero.y, to: { x: xOf( to ), y: yOf( to ) } } );
		hero.x = xOf( to );
		hero.y = yOf( to );
		leave( run, from );
		gather( run );
	} else if ( item === 'bomb' ) {
		clear();
		say( run, 'use', { kind: item, slot, x: hero.x, y: hero.y } );
		for ( let by = hero.y - 1; by <= hero.y + 1; by++ ) {
			for ( let bx = hero.x - 1; bx <= hero.x + 1; bx++ ) {
				if ( ! inside( bx, by ) || ( bx === hero.x && by === hero.y ) ) {
					continue;
				}
				const index = at( bx, by );
				const monster = monsterAt( floor, bx, by );
				if ( monster ) {
					monster.awake = true;
					monster.hp -= BOMB.damage;
					if ( monster.hp <= 0 ) {
						kill( run, monster, 'bomb' );
					}
				}
				const block = floor.blocks.get( index );
				if ( block?.kind === 'crate' ) {
					floor.blocks.delete( index );
				} else if ( block?.kind === 'chest' ) {
					open( run, index );
				}
				if ( '#^~'.includes( floor.tiles[ index ] ) ) {
					floor.tiles[ index ] = '.';
				}
			}
		}
	}
	if ( SIM.late ) {
		run.slots[ slot ] = null;
	}
	run.stats.used[ item ] = ( run.stats.used[ item ] || 0 ) + 1;
	run.last = { type: 'use' };
	if ( item === 'bomb' ) {
		others( run );
		return 'turn';
	}
	return 'free';
}

/** Whether a run that is being held may take another step that way: nothing in the way, and nothing of interest beside the hero. */
export function canRun( run, dir ) {
	const { hero, floor, last } = run;
	if ( SIM.reckless ) {
		return true;
	}
	if ( ! last || last.type !== 'move' || last.dir !== dir || run.hit ) {
		return false;
	}
	const [ dx, dy ] = DIRS[ dir ];
	const [ x, y ] = [ hero.x + dx, hero.y + dy ];
	// Nothing runs onto spikes that are up, or onto floor that will fall in behind: that is for the player to choose.
	if ( inWay( run, x, y ) || ( floor.tiles[ at( x, y ) ] === '^' && floor.spikesUp ) || floor.tiles[ at( x, y ) ] === '~' ) {
		return false;
	}
	// A monster within two steps, or a chest or a crate at the hero's side, is something to stop and look at.
	for ( const monster of floor.monsters ) {
		const far = Math.abs( monster.x - hero.x ) + Math.abs( monster.y - hero.y );
		if ( far <= ( monster.awake ? RUN.near : 1 ) ) {
			return false;
		}
	}
	// And so is a chest: the run stops a tile short of being beside one, since what looks like a chest may bite whoever is.
	const chest = ( index ) => floor.blocks.get( index )?.kind === 'chest' || floor.monsters.some( ( each ) => ! each.awake && at( each.x, each.y ) === index );
	return ! NEAR[ at( x, y ) ].some( chest ) && ! NEAR[ at( hero.x, hero.y ) ].some( chest );
}

function perform( run, action ) {
	if ( action === 'wait' && ! run.started && ! SIM.tapstart ) {
		// A tap before the first step waits for nothing: no turn passes, and the clock stays where it is.
		say( run, 'idle', { x: run.hero.x, y: run.hero.y } );
		run.cool = TURN.bump;
		return 'bump';
	}
	const did = typeof action === 'number' ? use( run, action ) : act( run, action );
	// The clock starts with the first thing that takes a turn, not with a swipe into a wall.
	run.started ||= did !== 'bump';
	run.cool = SIM.hasty ? 0 : did === 'bump' ? TURN.bump : did === 'free' ? 0 : TURN.ticks;
	if ( run.hero.hearts > 0 && did !== 'bump' ) {
		run.stats.most = Math.max( run.stats.most, run.depth );
	}
	return did;
}

/**
 * Asks for a turn: 'up', 'right', 'down', 'left', 'wait', or a pocket's
 * number. It is taken at the next step of the clock if the last turn has
 * had its moment, and kept until then if not. One press is kept: a newer
 * one takes its place.
 */
export function press( run, action ) {
	if ( run.over ) {
		return;
	}
	if ( SIM.unbuffered && run.cool > 0 ) {
		return;
	}
	if ( run.arrive > 0 ) {
		// Just arrived: the floor has not been seen yet.
		return;
	}
	if ( SIM.pileup ) {
		// Broken on purpose: every press is kept, and played out one after another.
		( run.pile ||= [] ).push( action );
		return;
	}
	run.next = action;
}

/** Holds a way to run on in, or lets go with null. */
export function hold( run, dir ) {
	run.hold = run.over ? null : dir;
}

/** One step of the clock. */
export function advance( run ) {
	if ( run.over ) {
		return;
	}
	run.ticks++;
	if ( run.started ) {
		const before = run.time;
		run.time -= STEP;
		if ( before > CLOCK.low && run.time <= CLOCK.low ) {
			say( run, 'low' );
		}
		if ( run.time <= CLOCK.low && Math.ceil( before ) !== Math.ceil( run.time ) && run.time > 0 ) {
			say( run, 'tick', { left: Math.ceil( run.time ) } );
		}
		if ( run.time <= 0 && ! SIM.lead ) {
			run.time = 0;
			end( run, 'time' );
			return;
		}
	}
	if ( run.cool > 0 ) {
		run.cool--;
	}
	if ( run.arrive > 0 ) {
		run.arrive--;
		return;
	}
	if ( run.cool > 0 ) {
		return;
	}
	if ( SIM.pileup && run.pile?.length ) {
		perform( run, run.pile.shift() );
	} else if ( run.next !== null ) {
		const action = run.next;
		run.next = null;
		perform( run, action );
	} else if ( run.hold && canRun( run, run.hold ) ) {
		perform( run, run.hold );
	}
}
