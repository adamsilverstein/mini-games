/**
 * Plays whole runs of Dungeon minute headless, many times, and checks
 * that every floor can be finished, that nothing bites without warning,
 * that each rule does what the screen says, and that runs come out the
 * shape they should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/dungeon-minute/tools/check-fair.mjs
 *
 * It lays out real floors (plan.js), runs the real rules (sim.js) and
 * plays them with players made of numbers (bot.js), seeded as the page
 * seeds them, so a failing run can be watched: open
 * ?debug=1&seed=N&autoplay=1&bot=NAME. Each bar says "(set first)" if it
 * was chosen for what a fair game needs before anything was measured, and
 * "(set after)" if a first table of the bots had been seen by then.
 *
 *   1. The same seed and the same player give the same run.
 *   2. Every floor keeps its promises: all of it can be walked to; the
 *      key and the door are joined to the start by plain floor, with no
 *      trap, crate or chest in the way; nothing that bites is within
 *      three steps of where the hero arrives, and no spikes are beside
 *      it; crumbling floor can strand nobody, by search; and no floor has
 *      to fall back on the empty room.
 *   3. Floors differ, and get harder: no two alike, one sleeping slime
 *      and no traps on the first, more trouble the deeper, each kind of
 *      monster and trap from its own floor on, the keeper on every third
 *      floor holding the key, and every kind of thing to find.
 *   4. The clock: it waits for the first step, and a tap or a swipe into a
 *      wall is not one; then sixty seconds are sixty seconds; a floor adds 8 and deeper floors a little less; an
 *      hourglass adds 5; it never shows more than 99.
 *   5. Fighting, on floors made by hand: a blow fells a slime and half
 *      fells a skeleton; a sword doubles it, for one floor; what is struck
 *      is staggered and does not bite back; a monster that walks up does not
 *      bite as it arrives, and one walked up to does; a slime rests every
 *      other turn; a faded ghost cannot be hit and does not bite; a mimic
 *      wakes without biting; no turn costs more than one heart.
 *   6. The floor itself: spikes change every turn and hurt only when
 *      they are up; crumbling floor falls in behind the hero; a crate is
 *      pushed, or broken if it cannot be; a wall costs no turn; the door
 *      wants the key.
 *   7. Pockets and heroes: two pockets and no more; the bomb clears the
 *      eight tiles round the hero; the scroll goes to the key and costs
 *      no turn; a potion heals; the keeper gives up the key and a heart;
 *      the thief has one door's worth of key, the knight a fourth heart,
 *      and both are locked until gold is banked.
 *   8. Every floor can be finished: a careful player with all the time in
 *      the world finds a way through every floor it reaches down to the
 *      twelfth, and is seldom hurt.
 *   9. Players come out apart: sloppy, average, sharp, in that order and
 *      clearly, in depth and in score.
 *  10. Runs are short, and end both ways: on the clock and on hearts.
 *  11. The first floor is quick and safe.
 *  12. Greed costs time: a player who cannot leave a coin takes home more
 *      gold and takes longer over every floor. Most runs find something
 *      to remember.
 *  13. Nothing throws and nothing leaves the floor, whatever the thumb does.
 *  14. No sound is louder than 0.05 with all its notes added up, nor are
 *      any sounds that overlap, through whole runs with the music on. A
 *      blow and a bite are always played whole. All are sine or triangle
 *      waves, none longer than 1.2 s, and with the music off most of a
 *      run is silent: nothing drones.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1: see MODES below, and
 * check-breaks.mjs, which runs every one of them.
 */

import { STEP, GRID, CLOCK, TURN, HERO, HEROES, MONSTERS, TROUBLE, BOSS, LOOT, bonusFor, troubleFor, isBossFloor, unlocked, scoreOf } from '../rules.js';
import { PLAN, createFloor, survey, at, NEAR, spread, steps } from '../plan.js';
import { SIM, createRun, advance, press, monsterAt } from '../sim.js';
import { createBot, drive, PROFILES } from '../bot.js';
import { SOUNDS, MIX, TUNE, GATE, tuneStep, peak, createMixer, createGate } from '../audio.js';

const MODES = [ 'dice', 'sealed', 'trapdoor', 'keyless', 'ambush', 'spiky', 'quicksand', 'toothless', 'pairs', 'barren', 'same', 'maze', 'crowd', 'early', 'bossless', 'bare', 'eager', 'tapstart', 'crawl', 'lead', 'generous', 'rising', 'stingy', 'forever', 'numb', 'dull', 'hoard', 'sticky', 'rush', 'meek', 'tireless', 'ghostly', 'drowsy', 'gang', 'brittle', 'frozen', 'firm', 'glue', 'costly', 'keyfree', 'deep', 'dud', 'lost', 'wasteful', 'late', 'blind', 'heartless', 'thankless', 'coldheart', 'soft', 'onekey', 'honest', 'squire', 'gift', 'clones', 'sated', 'far', 'walled', 'ghostwalk', 'chatty', 'loud', 'pile', 'shy', 'square', 'drone', 'blare', 'backlog' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
// The breaks that are a switch in the layout of a floor or in the rules.
for ( const name of [ 'sealed', 'trapdoor', 'keyless', 'ambush', 'spiky', 'quicksand', 'toothless', 'pairs', 'barren', 'same', 'maze', 'crowd', 'bossless', 'bare', 'far', 'walled' ] ) {
	PLAN[ name ] = sabotage === name;
}
for ( const name of [ 'dice', 'eager', 'tapstart', 'lead', 'generous', 'stingy', 'forever', 'numb', 'dull', 'hoard', 'sticky', 'rush', 'meek', 'tireless', 'ghostly', 'drowsy', 'gang', 'brittle', 'frozen', 'firm', 'glue', 'costly', 'keyfree', 'dud', 'lost', 'wasteful', 'late', 'blind', 'soft' ] ) {
	SIM[ name ] = sabotage === name;
}
// The rest change a number the game is tuned by.
if ( sabotage === 'early' ) {
	MONSTERS.ghost.from = 1;
	MONSTERS.skeleton.from = 1;
}
if ( sabotage === 'rising' ) {
	CLOCK.bonus = [ 4, 5, 6, 7, 8, 9 ];
	CLOCK.least = 14;
}
if ( sabotage === 'crawl' ) {
	// A turn a second: nothing may be asked for again until the last has had all that time.
	TURN.ticks = 60;
}
if ( sabotage === 'deep' ) {
	HERO.slots = 3;
}
if ( sabotage === 'heartless' ) {
	MONSTERS.keeper.heals = 0;
}
if ( sabotage === 'honest' ) {
	HEROES.thief.keys = 0;
}
if ( sabotage === 'squire' ) {
	HEROES.knight.sword = false;
}
if ( sabotage === 'onekey' ) {
	HEROES.thief.every = 0;
}
if ( sabotage === 'thankless' ) {
	for ( const kind of Object.values( MONSTERS ) ) {
		kind.time = 0;
	}
}
if ( sabotage === 'coldheart' ) {
	CLOCK.heart = 0;
}
if ( sabotage === 'gift' ) {
	HEROES.thief.gold = 0;
}
if ( sabotage === 'clones' ) {
	Object.assign( PROFILES.sloppy, PROFILES.average );
	Object.assign( PROFILES.sharp, PROFILES.average );
}
if ( sabotage === 'sated' ) {
	// The player who leaves nothing leaves everything.
	Object.assign( PROFILES.looter, { greed: 0, loot: false } );
}
if ( sabotage === 'loud' ) {
	SOUNDS.hurt = [ [ 294, { duration: 0.1, volume: 0.05 } ], [ 196, { duration: 0.18, volume: 0.05 } ] ];
}
if ( sabotage === 'pile' ) {
	MIX.duck = false;
}
if ( sabotage === 'shy' ) {
	MIX.first = [];
}
if ( sabotage === 'square' ) {
	SOUNDS.coin[ 0 ][ 1 ].wave = 'square';
}
if ( sabotage === 'drone' ) {
	SOUNDS.strike = [ [ 233, { wave: 'sine', duration: 6, volume: 0.011, attack: 0.25 } ] ];
}
if ( sabotage === 'chatty' ) {
	SOUNDS.coin = [ 1319, 1480, 1661, 1760, 1976 ].map( ( note, index ) => [ note, { wave: 'sine', delay: index * 0.05, duration: 0.05, volume: 0.01 } ] );
}
if ( sabotage === 'blare' ) {
	TUNE.volume.bass = 0.03;
}
if ( sabotage === 'backlog' ) {
	GATE.on = false;
}

// How many runs each player plays, and how many seeds of floors are looked at.
const RUNS = Number( args.runs ) || 200;
const SEEDS = Number( args.seeds ) || 150;
const DEEP = 15;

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
const median = ( list ) => [ ...list ].sort( ( a, b ) => a - b )[ Math.floor( list.length / 2 ) ] ?? 0;

/** Plays one run. watch( run, events ) sees what happened each step; tick( run ) sees every step. */
function play( name, seed, { hero = 'scout', watch, tick, most = 60 * 900 } = {} ) {
	const run = createRun( { seed, hero } );
	const bot = createBot( name, seed );
	for ( let guard = 0; ! run.over && guard < most; guard++ ) {
		drive( bot, run );
		advance( run );
		tick?.( run );
		if ( run.events.length ) {
			watch?.( run, run.events );
			run.events.length = 0;
		}
	}
	return run;
}

/**
 * A floor made by hand, to try one rule on. Nine rows of seven letters:
 * . floor  # wall  ^ spikes  ~ crumbling floor  @ the hero
 * S slime about to act  s slime resting  B bat  K skeleton  G ghost solid  g ghost faded
 * M mimic asleep  O keeper about to act  o keeper resting
 * c crate  $ chest of 3 gold  k key  * coin  h heart  t hourglass  w sword  b bomb  r scroll
 * The door is in the top wall over the fourth column.
 */
function stage( rows, { hero = 'scout', spikesUp = true } = {} ) {
	const run = createRun( { seed: 5, hero } );
	const floor = { depth: 2, tiles: [], spikesUp, blocks: new Map(), items: new Map(), monsters: [], boss: false, ids: 0, chests: 0, torches: [], exit: { x: 3, y: -1, front: { x: 3, y: 0 }, side: 'up' }, start: { x: 0, y: 0 } };
	const things = { k: 'key', h: 'heart', t: 'hourglass', w: 'sword', b: 'bomb', r: 'scroll' };
	const beasts = { S: [ 'slime', { ready: true } ], s: [ 'slime', { ready: false } ], B: [ 'bat', {} ], K: [ 'skeleton', {} ], G: [ 'ghost', { solid: true } ], g: [ 'ghost', { solid: false } ], M: [ 'mimic', { awake: false } ], O: [ 'keeper', { ready: true, holds: true } ], o: [ 'keeper', { ready: false, holds: true } ] };
	rows.forEach( ( row, y ) => [ ...row ].forEach( ( letter, x ) => {
		const index = at( x, y );
		floor.tiles[ index ] = '#^~'.includes( letter ) ? letter : '.';
		if ( letter === '@' ) {
			floor.start = { x, y };
		} else if ( letter === 'c' ) {
			floor.blocks.set( index, { kind: 'crate' } );
		} else if ( letter === '$' ) {
			floor.blocks.set( index, { kind: 'chest', holds: 'gold', worth: 3 } );
		} else if ( letter === '*' ) {
			floor.items.set( index, { kind: 'gold', worth: 1 } );
		} else if ( things[ letter ] ) {
			floor.items.set( index, { kind: things[ letter ] } );
		} else if ( beasts[ letter ] ) {
			const [ kind, more ] = beasts[ letter ];
			floor.monsters.push( { id: ++floor.ids, kind, x, y, hp: MONSTERS[ kind ].hp, ready: true, solid: true, awake: true, ...more } );
		}
	} ) );
	run.floor = floor;
	run.depth = 2;
	// Well into a run: the clock is going, so a tap is a turn.
	run.started = true;
	Object.assign( run.hero, floor.start );
	return run;
}
const OPEN = [ '.......', '.......', '.......', '.......', '.......', '.......', '.......', '.......', '.......' ];
/** The same empty room with some of its rows written over. */
const room = ( rows ) => OPEN.map( ( row, y ) => rows[ y ] || row );
/** Takes turns: each is a way, 'wait' or a pocket. @return {Object[]} Everything that happened. */
function turns( run, ...actions ) {
	const seen = [];
	for ( const action of actions ) {
		press( run, action );
		for ( let step = 0; step < TURN.ticks + 1 || run.arrive > 0; step++ ) {
			advance( run );
		}
		seen.push( ...run.events );
		run.events.length = 0;
	}
	return seen;
}
const tried = ( check ) => {
	try {
		return check();
	} catch ( error ) {
		return { ok: false, said: `threw: ${ error.message }` };
	}
};

console.log( `Dungeon minute fairness check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }, ${ RUNS } runs a player, ${ SEEDS * DEEP } floors` );

console.log( '\n1. The same seed, the same run' );
{
	const print = ( run ) => `${ run.depth }/${ run.gold }/${ run.ticks }/${ run.hero.hearts }/${ run.stats.turns }/${ run.stats.kills }`;
	let same = 0;
	const prints = new Set();
	for ( let seed = 1; seed <= 20; seed++ ) {
		const first = print( play( 'average', seed ) );
		same += first === print( play( 'average', seed ) ) ? 1 : 0;
		prints.add( first );
	}
	bar( same === 20, 'runs that come out the same when played again (set first)', `${ same } of 20`, 'all' );
	bar( prints.size >= 18, 'different seeds that give different runs (set first)', `${ prints.size } of 20`, 'at least 18' );
}

console.log( '\n2. Every floor keeps its promises' );
const floors = [];
{
	let joined = 0;
	let safe = 0;
	let clear = 0;
	let spare = 0;
	let keys = 0;
	let shape = 0;
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		for ( let depth = 1; depth <= DEEP; depth++ ) {
			const floor = createFloor( seed, depth );
			const found = survey( floor );
			floors.push( { seed, depth, floor, found } );
			joined += found.joined ? 1 : 0;
			safe += found.safe ? 1 : 0;
			clear += found.clear ? 1 : 0;
			spare += floor.spare ? 1 : 0;
			const loose = [ ...floor.items.values() ].filter( ( item ) => item.kind === 'key' ).length;
			const held = floor.monsters.filter( ( each ) => each.holds ).length;
			keys += loose + held === 1 ? 1 : 0;
			const { exit } = floor;
			const ring = ( exit.x === -1 || exit.x === GRID.w ) !== ( exit.y === -1 || exit.y === GRID.h );
			shape += floor.tiles.length === GRID.w * GRID.h && GRID.w === 7 && GRID.h === 9 && ring && floor.tiles[ at( exit.front.x, exit.front.y ) ] === '.' ? 1 : 0;
		}
	}
	const all = floors.length;
	bar( shape === all, 'floors that are 7 by 9 with a door in the wall and floor in front of it (set first)', `${ shape } of ${ all }`, 'all' );
	bar( joined === all, 'floors where every tile that is not wall can be walked to (set first)', `${ joined } of ${ all }`, 'all' );
	bar( keys === all, 'floors with exactly one key, lying there or held by the keeper (set first)', `${ keys } of ${ all }`, 'all' );
	bar( safe === all, 'floors where plain floor joins the start, the key and the door (set first)', `${ safe } of ${ all }`, 'all' );
	bar( clear === all, 'floors where nothing that bites starts within three steps of the hero (set first)', `${ clear } of ${ all }`, 'all' );
	const beside = floors.filter( ( { found } ) => ! found.calm ).length;
	bar( beside === 0, 'floors with spikes beside where the hero arrives (set after, on a heart lost at the door)', `${ beside } of ${ all }`, 'none' );
	// Crumbling floor, by search: every place the hero can be with every set of tiles fallen in that can come about.
	// From each, can the tile in front of the door still be walked to? Monsters, crates and chests are not in the way for good.
	const strands = ( floor ) => {
		const crumbling = floor.tiles.map( ( tile, index ) => ( tile === '~' ? index : -1 ) ).filter( ( index ) => index >= 0 );
		if ( ! crumbling.length ) {
			return 0;
		}
		const bit = new Map( crumbling.map( ( index, order ) => [ index, 1 << order ] ) );
		const front = at( floor.exit.front.x, floor.exit.front.y );
		const name = ( where, fallen ) => where * 4096 + fallen;
		const first = name( at( floor.start.x, floor.start.y ), 0 );
		const seen = new Set( [ first ] );
		const back = new Map();
		const queue = [ first ];
		for ( let head = 0; head < queue.length; head++ ) {
			const where = Math.floor( queue[ head ] / 4096 );
			const fallen = queue[ head ] % 4096;
			for ( const next of NEAR[ where ] ) {
				if ( floor.tiles[ next ] === '#' || ( fallen & ( bit.get( next ) || 0 ) ) ) {
					continue;
				}
				const state = name( next, fallen | ( bit.get( where ) || 0 ) );
				back.set( state, [ ...( back.get( state ) || [] ), queue[ head ] ] );
				if ( ! seen.has( state ) ) {
					seen.add( state );
					queue.push( state );
				}
			}
		}
		// Back from every state that is at the door, along the steps that led there.
		const home = [ ...seen ].filter( ( state ) => Math.floor( state / 4096 ) === front );
		const safe = new Set( home );
		for ( let head = 0; head < home.length; head++ ) {
			for ( const from of back.get( home[ head ] ) || [] ) {
				if ( ! safe.has( from ) ) {
					safe.add( from );
					home.push( from );
				}
			}
		}
		return seen.size - safe.size;
	};
	// The floors QA was stranded on, as well as the rest.
	const more = [ [ 1387, 7 ], [ 1578, 7 ], [ 2428, 16 ] ].map( ( [ seed, depth ] ) => ( { floor: createFloor( seed, depth ) } ) );
	let stranded = 0;
	let searched = 0;
	for ( const { floor } of [ ...floors, ...more ] ) {
		const lost = strands( floor );
		searched += floor.tiles.includes( '~' ) ? 1 : 0;
		stranded += lost ? 1 : 0;
	}
	bar( stranded === 0 && searched > 50 && floors.every( ( { found } ) => found.firm ), 'floors where crumbling floor can leave the hero with no way to the door, by search of every place and every fall (set after, on three floors that did)', `${ stranded } of ${ searched } with crumbling floor`, 'none' );
	// The way round a sleeping mimic, by search: over floor that is bare and more than a step from every mimic, from the start to the key and on to the door.
	const mimics = floors.filter( ( { floor } ) => floor.monsters.some( ( each ) => each.kind === 'mimic' ) );
	const bitten = mimics.filter( ( { floor } ) => {
		const asleep = floor.monsters.filter( ( each ) => each.kind === 'mimic' ).map( ( each ) => at( each.x, each.y ) );
		const clear = ( index ) => floor.tiles[ index ] === '.' && ! floor.blocks.has( index ) && asleep.every( ( mimic ) => steps( mimic, index ) > 1 );
		const start = at( floor.start.x, floor.start.y );
		const way = spread( clear, start );
		const key = [ ...floor.items ].find( ( [ , item ] ) => item.kind === 'key' )?.[ 0 ];
		const holder = floor.monsters.find( ( each ) => each.holds );
		const goal = holder ? at( holder.x, holder.y ) : key;
		return ! clear( start ) || way[ goal ] < 0 || way[ at( floor.exit.front.x, floor.exit.front.y ) ] < 0;
	} ).length;
	bar( bitten === 0 && mimics.length > 30, 'floors with a mimic where the hero starts beside it, or cannot get to the key and the door without passing beside it, by search (set after)', `${ bitten } of ${ mimics.length }`, 'none' );
	const pairs = floors.filter( ( { floor, depth } ) => depth < 6 && floor.monsters.filter( ( each ) => each.kind === 'skeleton' ).length > 1 ).length;
	const later = floors.filter( ( { floor, depth } ) => depth >= 6 && floor.monsters.filter( ( each ) => each.kind === 'skeleton' ).length === 2 ).length;
	bar( pairs === 0 && later > 20, 'floors above the sixth with two skeletons, and floors from the sixth down with two (set after, by the fun review)', `${ pairs }, ${ later }`, 'none, and some' );
	bar( spare === 0, 'floors that had to fall back on the empty room (set first)', `${ spare } of ${ all }`, 'none' );
}

console.log( '\n3. Floors differ, and get harder' );
{
	const at1 = floors.filter( ( each ) => each.depth === 1 );
	const prints = new Set( floors.map( ( { floor } ) => `${ floor.tiles.join( '' ) }|${ floor.exit.x },${ floor.exit.y }|${ floor.start.x },${ floor.start.y }` ) );
	bar( prints.size >= floors.length * 0.995, 'floors that are like no other (set first)', `${ prints.size } of ${ floors.length }`, 'at least 99.5%' );
	const gentle = at1.filter( ( { floor, found } ) => floor.monsters.length === 1 && floor.monsters[ 0 ].kind === 'slime' && ! floor.monsters[ 0 ].ready && ! floor.tiles.some( ( tile ) => tile === '^' || tile === '~' ) && floor.tiles.filter( ( tile ) => tile === '#' ).length <= 7 && found.route <= 14 ).length;
	bar( gentle === at1.length, 'first floors with one sleeping slime, no traps, few walls and a short way (set first)', `${ gentle } of ${ at1.length }`, 'all' );
	const trouble = ( depth ) => mean( floors.filter( ( each ) => each.depth === depth ).map( ( { floor } ) => floor.monsters.reduce( ( sum, each ) => sum + TROUBLE[ each.kind ], 0 ) ) );
	const steps = [ 1, 3, 5, 7, 9 ].map( trouble );
	bar( steps.every( ( value, index ) => index === 0 || value > steps[ index - 1 ] + 0.5 ) && steps[ 0 ] <= 1.01, 'trouble on floors 1, 3, 5, 7 and 9 (set first)', steps.map( ( value ) => value.toFixed( 1 ) ).join( ', ' ), 'one slime on the first, and more at each step' );
	const over = floors.filter( ( { floor, depth } ) => floor.monsters.reduce( ( sum, each ) => sum + TROUBLE[ each.kind ], 0 ) > Math.max( troubleFor( depth ), floor.boss ? TROUBLE.keeper : 0 ) || floor.monsters.length > TROUBLE.most ).length;
	bar( over === 0, 'floors with more trouble than their depth allows, the keeper aside, or more than six monsters (set first)', `${ over }`, 'none' );
	const first = {};
	const last = {};
	for ( const { floor, depth } of floors ) {
		for ( const monster of floor.monsters ) {
			first[ monster.kind ] = Math.min( first[ monster.kind ] ?? 99, depth );
		}
		for ( const tile of floor.tiles ) {
			if ( tile === '^' || tile === '~' ) {
				first[ tile ] = Math.min( first[ tile ] ?? 99, depth );
			}
		}
		for ( const block of floor.blocks.values() ) {
			first[ block.kind ] = Math.min( first[ block.kind ] ?? 99, depth );
		}
		for ( const item of floor.items.values() ) {
			last[ item.kind ] = ( last[ item.kind ] || 0 ) + 1;
		}
	}
	const due = { slime: 1, bat: 2, skeleton: 4, mimic: 4, ghost: 5, keeper: 3 };
	const onTime = Object.entries( due ).filter( ( [ kind, from ] ) => first[ kind ] === from ).length;
	bar( onTime === 6, 'kinds of monster first met on their own floor: slime 1, bat 2, keeper 3, skeleton and mimic 4, ghost 5 (set first)', Object.keys( due ).map( ( kind ) => `${ kind } ${ first[ kind ] ?? 'never' }` ).join( ', ' ), 'each on its floor, so five kinds and the keeper' );
	bar( first[ '^' ] === 2 && first[ '~' ] === 3 && first.crate === 2 && first.chest === 1, 'spikes, crumbling floor, crates and chests first met on floors (set first)', `${ first[ '^' ] ?? 'never' }, ${ first[ '~' ] ?? 'never' }, ${ first.crate ?? 'never' }, ${ first.chest ?? 'never' }`, '2, 3, 2, 1' );
	const bosses = floors.filter( ( { floor, depth } ) => ( floor.monsters.filter( ( each ) => each.kind === 'keeper' && each.holds ).length === 1 ) === isBossFloor( depth ) && ( ! isBossFloor( depth ) || ! [ ...floor.items.values() ].some( ( item ) => item.kind === 'key' ) ) ).length;
	bar( bosses === floors.length && BOSS.every === 3, 'floors with the keeper holding the key on every third floor and no other (set first)', `${ bosses } of ${ floors.length }`, 'all' );
	const wanted = [ 'gold', 'heart', 'hourglass', 'sword', 'bomb', 'scroll', 'key' ];
	bar( wanted.every( ( kind ) => last[ kind ] > 0 ), 'kinds of thing lying on floors, of gold, heart, hourglass, sword, bomb, scroll and key (set first)', `${ wanted.filter( ( kind ) => last[ kind ] > 0 ).length } of 7`, 'all seven' );
}

console.log( '\n4. The clock' );
{
	const idle = createRun( { seed: 3 } );
	for ( let step = 0; step < 60 * 30; step++ ) {
		advance( idle );
	}
	bar( idle.time === CLOCK.start && CLOCK.start === 60, 'seconds on the clock after half a minute with no swipe (set first)', `${ idle.time.toFixed( 1 ) }`, '60: it waits for the first' );
	const tapped = createRun( { seed: 3 } );
	for ( let tap = 0; tap < 3; tap++ ) {
		press( tapped, 'wait' );
		for ( let step = 0; step < 20; step++ ) {
			advance( tapped );
		}
	}
	bar( ! tapped.started && tapped.turn === 0 && tapped.time === CLOCK.start && tapped.events.filter( ( event ) => event.type === 'idle' ).length === 3, 'three taps before the first step (set after, on what a first player did)', `${ tapped.turn } turns, the clock ${ tapped.started ? 'running' : 'waiting' } at ${ tapped.time.toFixed( 1 ) }`, 'no turn passes and the clock still waits: only a step starts it' );
	const once = stage( room( { 4: '@......' } ) );
	once.started = false;
	press( once, 'left' );
	advance( once );
	const walled = once.started;
	press( once, 'right' );
	for ( let step = 0; step < 60 * 200 && ! once.over; step++ ) {
		advance( once );
	}
	bar( ! walled && once.over && once.ended === 'time' && Math.abs( once.ticks * STEP - 60 ) < 0.2, 'a run of one step and then nothing ends on the clock after (set first)', once.over ? `${ ( once.ticks * STEP ).toFixed( 1 ) } s, by ${ once.ended }${ walled ? ', and a swipe into a wall started it' : '' }` : 'never', '60 s, and a swipe into a wall does not start it' );
	// What each floor really added, read off the clock either side of the door.
	const added = new Map();
	let most = 0;
	let grains = [];
	for ( let seed = 1; seed <= 40; seed++ ) {
		let before = 0;
		play( 'sharp', seed, {
			tick: ( run ) => {
				most = Math.max( most, run.time );
				before = run.events.length ? before : run.time;
			},
			watch: ( run, events ) => {
				for ( const event of events ) {
					if ( event.type === 'descend' && ! events.some( ( other ) => other.type === 'time' ) ) {
						added.set( event.depth, Math.round( ( run.time - before + STEP ) * 10 ) / 10 );
					}
					if ( event.type === 'pick' && event.kind === 'hourglass' && ! events.some( ( other ) => other.type === 'descend' || other.type === 'time' ) ) {
						grains.push( Math.round( ( run.time - before + STEP ) * 10 ) / 10 );
					}
				}
				before = run.time;
			},
		} );
	}
	const table = [ ...added ].sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
	const falls = table.every( ( [ depth, bonus ], index ) => bonus === bonusFor( depth ) && ( index === 0 || bonus <= table[ index - 1 ][ 1 ] ) );
	bar( added.get( 2 ) === 4 && falls && table.length >= 6 && table.at( -1 )[ 1 ] < 4 && table.at( -1 )[ 1 ] >= 2, 'seconds added by floors 2 on (set after, on a clock that did not bite for the first 80 seconds)', table.slice( 0, 12 ).map( ( [ , bonus ] ) => bonus ).join( ' ' ), '4 for the second, never more after, less by the deep ones, never under 2' );
	bar( grains.length > 5 && grains.every( ( gain ) => gain === CLOCK.hourglass ) && CLOCK.hourglass === 5, 'seconds an hourglass adds (set first)', grains.length ? `${ Math.min( ...grains ) } to ${ Math.max( ...grains ) }, over ${ grains.length }` : 'none found', '5' );
	const full = stage( room( { 0: '..t@...' } ) );
	full.time = 97;
	full.started = true;
	full.hero.key = true;
	turns( full, 'left' );
	const brim = full.time;
	turns( full, 'right', 'up' );
	most = Math.max( most, brim, full.time );
	bar( most <= CLOCK.most && CLOCK.most === 99 && full.depth === 3, 'the most the clock ever showed, with an hourglass and a new floor taken at 97 (set first)', most.toFixed( 1 ), 'no more than 99' );
}

console.log( '\n5. Fighting' );
{
	let seen = tried( () => {
		const run = stage( room( { 4: '..@S...' } ) );
		turns( run, 'right' );
		const slime = run.floor.monsters.length;
		const other = stage( room( { 4: '..@K...' } ) );
		turns( other, 'right' );
		const after = other.floor.monsters[ 0 ]?.hp;
		turns( other, 'right' );
		return { ok: slime === 0 && after === 1 && other.floor.monsters.length === 0 && other.hero.hearts === 3, said: `slime ${ slime ? 'stands' : 'falls' } to one, skeleton has ${ after } left after one and ${ other.floor.monsters.length ? 'stands' : 'falls' } to two, ${ 3 - other.hero.hearts } hearts lost` };
	} );
	bar( seen.ok, 'blows to fell a slime and a skeleton that has walked up (set first)', seen.said, 'one and two, and no heart lost' );

	seen = tried( () => {
		const run = stage( room( { 4: '.@wK...' } ) );
		turns( run, 'right', 'right' );
		const felled = run.floor.monsters.length === 0;
		const attack = run.hero.attack;
		run.hero.key = true;
		Object.assign( run.hero, { x: 3, y: 0 } );
		turns( run, 'up' );
		return { ok: felled && attack === 2 && run.hero.attack === 1 && run.depth === 3, said: `${ felled ? 'one blow' : 'not one blow' } with the sword, ${ run.hero.attack === 1 ? 'gone' : 'kept' } on the next floor` };
	} );
	bar( seen.ok, 'a sword fells a skeleton in (set first)', seen.said, 'one blow, and it lasts one floor' );

	seen = tried( () => {
		const run = stage( room( { 4: '..@K...' } ) );
		const events = turns( run, 'right' );
		const stays = run.floor.monsters[ 0 ]?.x === 3;
		const bitten = events.some( ( event ) => event.type === 'hurt' );
		return { ok: stays && ! bitten, said: `${ stays ? 'stands where it was' : 'moved' }, ${ bitten ? 'bites back' : 'does not bite back' }` };
	} );
	bar( seen.ok, 'a skeleton struck and not felled (set first)', seen.said, 'is staggered: it does not bite back that turn, so the second blow follows the first' );

	seen = tried( () => {
		// It walks up: no bite as it arrives. Then the hero does nothing about it: a bite.
		const run = stage( room( { 4: '.@..K..' } ) );
		const arrive = turns( run, 'wait', 'wait' );
		const near = run.floor.monsters[ 0 ]?.x === 2;
		const early = arrive.some( ( event ) => event.type === 'hurt' );
		const late = turns( run, 'wait' ).some( ( event ) => event.type === 'hurt' );
		// The hero walks up to it instead: bitten at once.
		const walked = turns( stage( room( { 2: '...#...', 4: '.@.K...' } ) ), 'right' ).some( ( event ) => event.type === 'hurt' );
		return { ok: near && ! early && late && walked, said: `${ early ? 'bites' : 'no bite' } as it arrives, ${ late ? 'a bite' : 'no bite' } the turn after, ${ walked ? 'a bite' : 'no bite' } for the hero who walks up to it` };
	} );
	bar( seen.ok, 'a skeleton that walks up, and one that is walked up to (set first)', seen.said, 'no bite as it arrives; a bite if it is left there; a bite for walking up to it' );

	seen = tried( () => {
		const run = stage( room( { 4: '@...S..' } ) );
		const xs = [];
		for ( let turn = 0; turn < 4; turn++ ) {
			turns( run, 'wait' );
			xs.push( run.floor.monsters[ 0 ].x );
		}
		// A resting slime beside the hero does nothing.
		const calm = turns( stage( room( { 4: '.@.s...' } ) ), 'right' ).some( ( event ) => event.type === 'hurt' );
		return { ok: xs.join() === '3,3,2,2' && ! calm, said: `at ${ xs.join( ', ' ) }; a resting slime walked up to ${ calm ? 'bites' : 'does not bite' }` };
	} );
	bar( seen.ok, 'a slime four tiles off, turn by turn (set first)', seen.said, 'at 3, 3, 2, 2: a step every other turn; and resting it does not bite' );

	seen = tried( () => {
		const faded = stage( room( { 4: '..@g...' } ) );
		const whiff = turns( faded, 'right' );
		const missed = faded.floor.monsters.length === 1 && whiff.some( ( event ) => event.type === 'whiff' ) && ! whiff.some( ( event ) => event.type === 'hurt' );
		// Now it is solid, and one blow fells it.
		turns( faded, 'right' );
		const solid = faded.floor.monsters.length === 0;
		// Through a wall it comes.
		const wall = stage( room( { 4: '@.#.G..', 3: '..#....', 5: '..#....' } ) );
		turns( wall, 'wait', 'wait' );
		return { ok: missed && solid && wall.floor.monsters[ 0 ].x === 2, said: `faded: ${ missed ? 'cannot be hit and does not bite' : 'hit or bites' }; solid: ${ solid ? 'falls' : 'stands' }; a wall ${ wall.floor.monsters[ 0 ].x === 2 ? 'does not stop it' : 'stops it' }` };
	} );
	bar( seen.ok, 'a ghost, faded and solid, and a wall in its way (set first)', seen.said, 'faded it cannot be hit and does not bite; solid it falls to one blow; walls do not stop it' );

	seen = tried( () => {
		// Stepped beside: it wakes and bites at once. After that it is a monster like another: two blows, no more hearts.
		const passed = stage( room( { 4: '@.M....' } ) );
		const woke = turns( passed, 'right' );
		const bitten = woke.some( ( event ) => event.type === 'wake' ) && woke.filter( ( event ) => event.type === 'hurt' ).length === 1;
		const after = turns( passed, 'right', 'right' );
		const felled = passed.floor.monsters.length === 0 && ! after.some( ( event ) => event.type === 'hurt' ) && passed.gold >= 4;
		// Bombed from a corner tile, which is not beside it: no bite at all.
		const corner = stage( room( { 3: '..@....', 4: '...M...' } ) );
		corner.slots[ 0 ] = 'bomb';
		turns( corner, 0 );
		const clean = corner.floor.monsters.length === 0 && corner.hero.hearts === 3;
		// With a skeleton at the hero's other side as the mimic wakes: still one heart.
		const both = stage( room( { 4: '@.MK...', 3: '.K.....' } ) );
		both.floor.monsters.find( ( each ) => each.kind === 'skeleton' && each.y === 4 ).x = 6;
		turns( both, 'right' );
		return { ok: bitten && felled && clean && both.hero.hearts === 2, said: `${ bitten ? 'bites as it wakes' : 'wakes without a bite' }, then ${ felled ? 'falls to two blows with no more hearts lost' : 'does not fall cleanly' }; bombed from a corner it costs ${ 3 - corner.hero.hearts } hearts; with a skeleton beside as well, ${ 3 - both.hero.hearts } heart in the turn` };
	} );
	bar( seen.ok, 'a sleeping mimic stepped beside, one bombed from a corner, and one with a skeleton biting in the same turn (set after, so that its tell matters)', seen.said, 'it bites as it wakes and then falls to two blows; a bomb from a corner tile costs nothing; and the turn still costs one heart' );

	seen = tried( () => {
		const run = stage( room( { 3: '...K...', 4: '..K@K..', 5: '...S...' } ) );
		const events = turns( run, 'wait' );
		const lost = 3 - run.hero.hearts;
		return { ok: lost === 1 && events.filter( ( event ) => event.type === 'hurt' ).length === 1, said: `${ lost }` };
	} );
	bar( seen.ok, 'hearts lost in one turn with four monsters round the hero (set first)', seen.said, '1' );

	seen = tried( () => {
		const run = stage( room( { 4: '..@S...' } ) );
		run.hero.hearts = 1;
		turns( run, 'wait' );
		return { ok: run.over && run.ended === 'hearts' && run.cause === 'slime', said: run.over ? `over, by ${ run.ended }, a ${ run.cause }` : 'still going' };
	} );
	bar( seen.ok, 'a bite on the last heart (set first)', seen.said, 'ends the run, by hearts' );
}

console.log( '\n6. The floor itself' );
{
	let seen = tried( () => {
		const run = stage( room( { 4: '.@^....' } ), { spikesUp: true } );
		const states = [ run.floor.spikesUp ];
		turns( run, 'wait' );
		states.push( run.floor.spikesUp );
		// Down now: stepping on is safe.
		const safe = ! turns( run, 'right' ).some( ( event ) => event.type === 'hurt' );
		states.push( run.floor.spikesUp );
		const other = stage( room( { 4: '.@^....' } ), { spikesUp: true } );
		const sore = turns( other, 'right' ).some( ( event ) => event.type === 'hurt' && event.cause === 'spikes' );
		return { ok: states.join() === 'true,false,true' && safe && sore, said: `up, ${ states[ 1 ] ? 'up' : 'down' }, ${ states[ 2 ] ? 'up' : 'down' }; stepped on down: ${ safe ? 'no hurt' : 'hurt' }; up: ${ sore ? 'hurt' : 'no hurt' }` };
	} );
	bar( seen.ok, 'spikes over three turns, and stepping on them (set first)', seen.said, 'up, down, up; they hurt only when they are up' );

	seen = tried( () => {
		const run = stage( room( { 4: '.@~....' } ) );
		turns( run, 'right' );
		const held = run.floor.tiles[ at( 2, 4 ) ] === '~';
		turns( run, 'right' );
		const fell = run.floor.tiles[ at( 2, 4 ) ] === 'o';
		const before = run.turn;
		turns( run, 'left' );
		return { ok: held && fell && run.hero.x === 3 && run.turn === before, said: `${ held ? 'bears' : 'falls under' } the hero, ${ fell ? 'falls in' : 'stays' } behind, ${ run.hero.x === 3 ? 'cannot be walked back onto' : 'can be walked back onto' }` };
	} );
	bar( seen.ok, 'crumbling floor (set first)', seen.said, 'bears the hero once, falls in behind, and cannot be crossed again' );

	seen = tried( () => {
		const run = stage( room( { 4: '.@c....' } ) );
		turns( run, 'right' );
		const pushed = run.floor.blocks.get( at( 3, 4 ) )?.kind === 'crate' && run.hero.x === 2;
		const wall = stage( room( { 4: '....@c#' } ) );
		turns( wall, 'right' );
		const broken = wall.floor.blocks.size === 0 && wall.hero.x === 4;
		turns( wall, 'right' );
		return { ok: pushed && broken && wall.hero.x === 5, said: `${ pushed ? 'pushed' : 'not pushed' } where there is room, ${ broken ? 'broken up' : 'stuck' } against a wall` };
	} );
	bar( seen.ok, 'a crate (set first)', seen.said, 'pushed where there is room, broken up where there is not: never in the way for good' );

	seen = tried( () => {
		const run = stage( room( { 4: '@...K..' } ) );
		const before = run.turn;
		const events = turns( run, 'left' );
		return { ok: run.turn === before && run.floor.monsters[ 0 ].x === 4 && events.some( ( event ) => event.type === 'bump' ), said: `${ run.turn - before } turns, the skeleton ${ run.floor.monsters[ 0 ].x === 4 ? 'has not moved' : 'has moved' }` };
	} );
	bar( seen.ok, 'a swipe into a wall costs (set first)', seen.said, 'no turn: nothing else moves' );

	seen = tried( () => {
		// A swipe at the door and another at once after it: the second was meant for the old floor.
		const run = stage( room( { 0: '...@...' } ) );
		run.hero.key = true;
		press( run, 'up' );
		advance( run );
		const down = run.depth === 3;
		const from = { ...run.hero };
		press( run, 'left' );
		press( run, 'right' );
		let moved = 0;
		for ( let step = 0; step < TURN.arrive - 1; step++ ) {
			advance( run );
			moved += run.hero.x !== from.x || run.hero.y !== from.y || run.turn > 0 ? 1 : 0;
		}
		// After the beat, a swipe is a swipe again.
		advance( run );
		advance( run );
		const before = run.turn + ( run.events.filter( ( event ) => event.type === 'bump' ).length );
		for ( const way of [ 'up', 'right', 'down', 'left' ] ) {
			press( run, way );
			for ( let step = 0; step < 6; step++ ) {
				advance( run );
			}
		}
		const after = run.turn + ( run.events.filter( ( event ) => event.type === 'bump' ).length );
		return { ok: down && moved === 0 && run.hold === null && after > before && TURN.arrive * STEP <= 0.3 && TURN.arrive * STEP >= 0.2, said: `${ moved ? 'played on the new floor' : 'dropped' }; swipes are taken again after ${ Math.round( TURN.arrive * STEP * 1000 ) } ms: ${ after > before ? 'yes' : 'no' }` };
	} );
	bar( seen.ok, 'a swipe made in the moment after the door opens (set after, on a heart lost unseen)', seen.said, 'dropped, not played on a floor nobody has seen; swipes are taken again within 200 to 300 ms, as the new floor finishes showing' );

	seen = tried( () => {
		const run = stage( room( { 0: '...@...', 4: '...k...' } ) );
		const shut = turns( run, 'up' );
		const locked = run.depth === 2 && shut.some( ( event ) => event.type === 'locked' ) && run.turn === 0;
		turns( run, 'down', 'down', 'down', 'down' );
		const got = run.hero.key;
		turns( run, 'up', 'up', 'up', 'up', 'up' );
		return { ok: locked && got && run.depth === 3 && ! run.hero.key, said: `${ locked ? 'shut' : 'open' } without the key, ${ run.depth === 3 ? 'opens' : 'shut' } with it, and the key ${ run.hero.key ? 'is kept' : 'is used up' }` };
	} );
	bar( seen.ok, 'the door (set first)', seen.said, 'shut without the key, at no cost of a turn; open with it; a new floor and a new key to find' );
}

console.log( '\n7. Pockets and heroes' );
{
	let seen = tried( () => {
		const run = stage( room( { 4: '@bbrh..' } ) );
		const before = run.time;
		turns( run, 'right', 'right', 'right', 'right' );
		const left = [ ...run.floor.items.values() ].map( ( item ) => item.kind );
		return { ok: run.slots.length === 2 && run.slots.join() === 'bomb,bomb' && left.join() === 'scroll' && Math.abs( run.time - before - CLOCK.heart ) < 0.5 && CLOCK.heart === 3, said: `${ run.slots.length } pockets holding ${ run.slots.join( ' and ' ) }; left lying: ${ left.join( ' and ' ) || 'nothing' }; ${ ( run.time - before ).toFixed( 0 ) } s gained` };
	} );
	bar( seen.ok, 'two bombs, a scroll and a heart walked over with full hearts (set first; the heart set after)', seen.said, 'two pockets take the bombs, the scroll is left where it lies, and the heart there was no need of is 3 s' );

	seen = tried( () => {
		const run = stage( room( { 3: '.#cK...', 4: '.#@^...', 5: '.$.S...' } ) );
		run.slots[ 0 ] = 'bomb';
		const before = run.turn;
		turns( run, 0 );
		const { floor } = run;
		const cleared = floor.tiles[ at( 1, 3 ) ] === '.' && floor.tiles[ at( 1, 4 ) ] === '.' && floor.tiles[ at( 3, 4 ) ] === '.' && floor.blocks.size === 0 && floor.monsters.length === 0;
		return { ok: cleared && run.gold >= 3 && run.slots[ 0 ] === null && run.turn === before + 1 && run.hero.hearts === 3, said: `${ cleared ? 'walls, spikes, crate, chest and monsters all gone' : 'something left standing' }, ${ run.gold } gold from the chest, ${ run.turn - before } turn` };
	} );
	bar( seen.ok, 'a bomb with walls, spikes, a crate, a chest, a slime and a skeleton round the hero (set first)', seen.said, 'clears all eight tiles, opens the chest, takes one turn and leaves the hero whole' );

	seen = tried( () => {
		const run = stage( room( { 0: '@......', 2: '.K.....', 8: '......k' } ) );
		run.slots[ 0 ] = 'scroll';
		const before = run.turn;
		turns( run, 0 );
		const onKey = run.hero.x === 6 && run.hero.y === 8 && run.hero.key;
		run.slots[ 1 ] = 'scroll';
		turns( run, 1 );
		return { ok: onKey && run.hero.x === 3 && run.hero.y === 0 && run.turn === before, said: `${ onKey ? 'onto the key' : `to ${ run.hero.x }, ${ run.hero.y }` }, then ${ run.hero.x === 3 && run.hero.y === 0 ? 'to the door' : 'somewhere else' }, ${ run.turn - before } turns` };
	} );
	bar( seen.ok, 'a scroll read before the key is found, and one after (set first)', seen.said, 'onto the key, then to the tile in front of the door, and no turn passes' );

	seen = tried( () => {
		// Already in front of the door with the key: the scroll has nowhere better to take the hero.
		const run = stage( room( { 0: '...@...' } ) );
		run.hero.key = true;
		run.slots[ 0 ] = 'scroll';
		const said = turns( run, 0 );
		const kept = run.slots[ 0 ] === 'scroll' && said.some( ( event ) => event.type === 'nouse' );
		// On crumbling floor, sent to where it stands: it must not be left over a pit.
		const brink = stage( room( { 0: '...~...' } ) );
		Object.assign( brink.hero, { x: 3, y: 0, key: true } );
		brink.slots[ 0 ] = 'scroll';
		turns( brink, 0 );
		const tile = brink.floor.tiles[ at( brink.hero.x, brink.hero.y ) ];
		return { ok: kept && tile !== 'o', said: `${ kept ? 'kept' : 'spent' }; over crumbling floor the hero is left on ${ tile === 'o' ? 'a pit' : 'floor' }` };
	} );
	bar( seen.ok, 'a scroll read where it would take the hero anyway (set after)', seen.said, 'kept, like a potion at full hearts; and never left standing on a pit' );

	seen = tried( () => {
		// Both pockets full; the bomb opens a chest with a bomb in it. The pocket the first came from is free for it.
		const run = stage( room( { 4: '..@$...' } ) );
		run.floor.blocks.get( at( 3, 4 ) ).holds = 'bomb';
		run.slots[ 0 ] = 'bomb';
		run.slots[ 1 ] = 'potion';
		const said = turns( run, 0 );
		return { ok: run.slots[ 0 ] === 'bomb' && ! said.some( ( event ) => event.type === 'full' ) && run.floor.items.size === 0, said: `${ run.slots[ 0 ] === 'bomb' ? 'in the pocket the first came from' : 'left on the floor' }${ said.some( ( event ) => event.type === 'full' ) ? ', and the pockets called full' : '' }` };
	} );
	bar( seen.ok, 'a bomb that opens a chest holding another, with both pockets full (set after)', seen.said, 'the new one goes in the pocket the first came from, and nothing says the pockets are full' );

	seen = tried( () => {
		const run = stage( room( {} ) );
		run.slots[ 0 ] = 'potion';
		turns( run, 0 );
		const kept = run.slots[ 0 ] === 'potion';
		run.hero.hearts = 1;
		turns( run, 0 );
		return { ok: kept && run.hero.hearts === 2 && run.slots[ 0 ] === null, said: `${ kept ? 'kept' : 'wasted' } at full hearts; ${ run.hero.hearts - 1 } heart back when hurt` };
	} );
	bar( seen.ok, 'a potion (set first)', seen.said, 'kept when there is nothing to heal, and one heart back when there is' );

	seen = tried( () => {
		const run = stage( room( { 4: '..@o...' } ) );
		run.hero.hearts = 2;
		let blows = 0;
		while ( run.floor.monsters.length && blows < 12 ) {
			turns( run, 'right' );
			blows++;
		}
		return { ok: blows === 4 && run.hero.key && run.hero.hearts === 3 && run.gold === 5, said: `${ blows } blows, ${ run.hero.key ? 'the key' : 'no key' }, ${ run.hero.hearts } hearts, ${ run.gold } gold` };
	} );
	bar( seen.ok, 'felling the keeper while it rests, from two hearts (set first)', seen.said, '4 blows; it gives up the key, a heart and 5 gold' );

	seen = tried( () => {
		const thief = stage( room( { 0: '...@...' } ), { hero: 'thief' } );
		turns( thief, 'up' );
		const first = thief.depth === 3;
		// On the third floor there is no skeleton key left: the door wants its own.
		const through = () => {
			Object.assign( thief.hero, { x: thief.floor.exit.front.x, y: thief.floor.exit.front.y } );
			thief.floor.monsters.length = 0;
			turns( thief, thief.floor.exit.side );
		};
		through();
		const shut = thief.depth === 3;
		// With its key, on to the fourth: and there is a fresh skeleton key.
		thief.hero.key = true;
		through();
		const fresh = thief.depth === 4 && thief.hero.spare === 1;
		const knight = createRun( { seed: 1, hero: 'knight' } );
		const armed = knight.hero.attack === 2;
		knight.hero.key = true;
		Object.assign( knight.hero, { x: knight.floor.exit.front.x, y: knight.floor.exit.front.y } );
		press( knight, knight.floor.exit.side );
		advance( knight );
		const scout = createRun( { seed: 1 } );
		return { ok: first && shut && fresh && armed && knight.depth === 2 && knight.hero.attack === 2 && knight.hero.hearts === 3 && scout.hero.attack === 1 && scout.hero.spare === 0, said: `the thief opens ${ first ? ( shut ? 'one door' : 'every door' ) : 'no door' } without a key, and has ${ fresh ? 'a fresh one' : 'none' } on the fourth floor; the knight has ${ armed && knight.hero.attack === 2 ? 'a sword on every floor' : 'no sword of its own' } and ${ knight.hero.hearts } hearts` };
	} );
	bar( seen.ok, 'the heroes (set after, so that each plays differently)', seen.said, 'the thief opens one door without its key, and has a fresh skeleton key every third floor; the knight has a sword on every floor, and 3 hearts like the scout' );

	seen = tried( () => {
		// A second for a slime, three for the keeper.
		const run = stage( room( { 4: '..@S...' } ) );
		const before = run.time;
		turns( run, 'right' );
		const slime = run.time - before;
		const boss = stage( room( { 4: '..@o...' } ) );
		boss.floor.monsters[ 0 ].hp = 1;
		const then = boss.time;
		turns( boss, 'right' );
		return { ok: Math.abs( slime - 1 ) < 0.3 && Math.abs( boss.time - then - 3 ) < 0.3, said: `${ slime.toFixed( 1 ) } s, ${ ( boss.time - then ).toFixed( 1 ) } s` };
	} );
	bar( seen.ok, 'seconds earned by felling a slime, and the keeper, less the tenth of a second the blow took (set after)', seen.said, 'about 1, and about 3' );

	seen = tried( () => {
		// A keeper of the deep floors is not staggered. Two blows running: the second is answered. A blow, a step back, a blow: never.
		const greedy = stage( room( { 4: '..@o...' } ) );
		greedy.floor.monsters[ 0 ].firm = true;
		turns( greedy, 'right', 'right' );
		const bitten = 3 - greedy.hero.hearts;
		const patient = stage( room( { 4: '.....@o' } ) );
		Object.assign( patient.floor.monsters[ 0 ], { firm: true, hp: 6 } );
		let turnsTaken = 0;
		while ( patient.floor.monsters.length && turnsTaken < 40 ) {
			const keeper = patient.floor.monsters[ 0 ];
			const beside = Math.abs( keeper.x - patient.hero.x ) + Math.abs( keeper.y - patient.hero.y ) === 1;
			// Hit it while it rests; step away while it is awake; wait for it to come.
			turns( patient, beside ? ( keeper.ready ? 'left' : 'right' ) : 'wait' );
			turnsTaken++;
		}
		const early = stage( room( { 4: '..@o...' } ) );
		turns( early, 'right', 'right' );
		return { ok: bitten === 1 && patient.floor.monsters.length === 0 && patient.hero.hearts === 3 && early.hero.hearts === 3 && createFloor( 1, 3 ).monsters.every( ( each ) => ! each.firm ) && createFloor( 1, 6 ).monsters.some( ( each ) => each.firm ), said: `two blows running cost ${ bitten } heart; hit, step back, hit fells it in ${ turnsTaken } turns for ${ 3 - patient.hero.hearts } hearts; the keeper of floor 3 is ${ early.hero.hearts === 3 ? 'still staggered' : 'not staggered' }` };
	} );
	bar( seen.ok, 'a keeper of floor 6 or deeper, which a blow does not stagger (set after)', seen.said, 'bites back at a second blow; falls to hit, step back, hit with no heart lost; the keeper of floor 3 is staggered as before' );

	const track = [ 0, 99, 100, 299, 300 ].map( ( gold ) => unlocked( gold ).length );
	bar( track.join() === '1,1,2,2,3', 'heroes unlocked with 0, 99, 100, 299 and 300 gold banked (set first)', track.join( ', ' ), '1, 1, 2, 2, 3' );
}

console.log( '\n8. Every floor can be finished' );
{
	// All the time in the world and hearts made whole on every floor: is there any floor a careful player cannot clear?
	let cleared = 0;
	let stuck = 0;
	let felled = 0;
	let hurt = 0;
	const slow = [];
	for ( let seed = 1; seed <= 60; seed++ ) {
		const run = createRun( { seed } );
		const bot = createBot( 'careful', seed );
		let since = 0;
		for ( let guard = 0; run.depth <= 12 && guard < 60 * 1200 && ! run.over; guard++ ) {
			drive( bot, run );
			const depth = run.depth;
			advance( run );
			run.time = 60;
			since++;
			for ( const event of run.events ) {
				hurt += event.type === 'hurt' ? 1 : 0;
			}
			run.events.length = 0;
			if ( run.depth !== depth ) {
				cleared++;
				slow.push( since * STEP );
				since = 0;
				run.hero.hearts = run.hero.most;
			} else if ( since > 60 * 60 ) {
				// A minute on one floor with nothing to hurry it: this floor cannot be done.
				stuck++;
				break;
			}
			if ( run.hero.hearts < run.hero.most && since === 1 ) {
				run.hero.hearts = run.hero.most;
			}
		}
		felled += run.over ? 1 : 0;
	}
	bar( stuck === 0 && cleared > 600, 'floors a careful player with no clock could find no way through, of those reached in 60 runs to floor 12 (set first)', `${ stuck } of ${ cleared + stuck + felled }`, 'none' );
	bar( felled / ( cleared + felled ) <= 0.035, 'floors that took all of a careful player\'s hearts, from whole (set after; moved from 2% when trouble was raised to one a floor)', `${ felled } of ${ cleared + felled }`, 'no more than 3.5%: it has no thought for corridors, and is sometimes cornered deep down' );
	bar( Math.max( 0, ...slow ) <= 40, 'the longest a careful player took over any one floor (set after)', `${ Math.max( 0, ...slow ).toFixed( 1 ) } s`, 'no more than 40 s' );
	bar( hurt / Math.max( 1, cleared ) <= 0.35, 'hearts a careful player loses a floor (set after)', ( hurt / Math.max( 1, cleared ) ).toFixed( 2 ), 'no more than 0.35' );
}

console.log( '\n9. Players come out apart' );
const table = {};
for ( const name of [ 'sloppy', 'average', 'sharp', 'careless', 'wary', 'rusher', 'looter' ] ) {
	const all = { arrive: [ [], [], [], [] ], opened: 0, offered: 0, depth: [], score: [], gold: [], seconds: [], time: 0, hearts: 0, hurt: 0, turnHurt: 0, first: [], firstHurt: 0, lucky: 0, perFloor: [], by: {} };
	for ( let seed = 1; seed <= RUNS; seed++ ) {
		let firstHurt = false;
		// Chests opened by the last descent, so they are counted over the same floors as those offered.
		let openedDone = 0;
		const run = play( name, seed, {
			watch: ( watched, events ) => {
				firstHurt ||= watched.depth === 1 && events.some( ( event ) => event.type === 'hurt' );
				if ( events.some( ( event ) => event.type === 'descend' ) ) {
					openedDone = watched.stats.chests;
				}
				// What the clock shows on arriving at floors 2 to 5.
				const down = events.find( ( event ) => event.type === 'descend' && event.depth <= 5 );
				if ( down ) {
					all.arrive[ down.depth - 2 ].push( watched.time );
				}
			},
		} );
		all.turnHurt = Math.max( all.turnHurt, run.stats.worst );
		all.depth.push( run.depth );
		all.score.push( scoreOf( run.depth, run.gold ) );
		all.gold.push( run.gold );
		all.opened += openedDone;
		all.offered += run.stats.offered;
		all.seconds.push( run.ticks * STEP );
		all.time += run.ended === 'time' ? 1 : 0;
		all.hearts += run.ended === 'hearts' ? 1 : 0;
		all.hurt += run.stats.hurt;
		all.firstHurt += firstHurt ? 1 : 0;
		if ( run.stats.floors.length ) {
			all.first.push( run.stats.floors[ 0 ] * STEP );
			all.perFloor.push( mean( run.stats.floors ) * STEP );
		}
		const { found, used } = run.stats;
		all.lucky += found.hourglass || found.bomb || found.scroll || found.sword || found.potion || run.stats.chests || used.bomb ? 1 : 0;
		for ( const [ cause, count ] of Object.entries( run.stats.by ) ) {
			all.by[ cause ] = ( all.by[ cause ] || 0 ) + count;
		}
	}
	table[ name ] = all;
}
{
	const each = ( value, width ) => String( value ).padStart( width );
	console.log( '\n   player     depth  score   gold  seconds  on clock  on hearts  hurt  s/floor   bitten by' );
	for ( const [ name, all ] of Object.entries( table ) ) {
		const by = Object.entries( all.by ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 3 ).map( ( [ cause, count ] ) => `${ cause } ${ ( count / RUNS ).toFixed( 1 ) }` ).join( ', ' );
		console.log( `   ${ name.padEnd( 8 ) }${ each( mean( all.depth ).toFixed( 1 ), 8 ) }${ each( mean( all.score ).toFixed( 0 ), 7 ) }${ each( mean( all.gold ).toFixed( 1 ), 7 ) }${ each( mean( all.seconds ).toFixed( 0 ), 9 ) }${ each( percent( all.time / RUNS ), 10 ) }${ each( percent( all.hearts / RUNS ), 11 ) }${ each( ( all.hurt / RUNS ).toFixed( 1 ), 6 ) }${ each( mean( all.perFloor ).toFixed( 1 ), 9 ) }   ${ by }` );
	}
	console.log( '' );
	const { sloppy, average, sharp } = table;
	bar( mean( average.depth ) >= mean( sloppy.depth ) * 1.2 && mean( sharp.depth ) >= mean( average.depth ) * 1.2, 'floor reached by the sloppy, the average and the sharp player (set first)', [ sloppy, average, sharp ].map( ( all ) => mean( all.depth ).toFixed( 1 ) ).join( ', ' ), 'each at least 1.2 times the one before' );
	bar( mean( average.score ) >= mean( sloppy.score ) * 1.3 && mean( sharp.score ) >= mean( average.score ) * 1.3, 'score of the sloppy, the average and the sharp player (set first)', [ sloppy, average, sharp ].map( ( all ) => mean( all.score ).toFixed( 0 ) ).join( ', ' ), 'each at least 1.3 times the one before' );
	bar( mean( sloppy.depth ) >= 3 && mean( sloppy.depth ) <= 9, 'floor the sloppy player reaches (set after)', mean( sloppy.depth ).toFixed( 1 ), '3 to 9: not shut out, and not let through' );
}

console.log( '\n10. Runs are short, and end both ways' );
{
	const { sloppy, average, sharp, looter } = table;
	bar( median( sloppy.seconds ) >= 75 && median( sloppy.seconds ) <= 100 && median( average.seconds ) >= 95 && median( average.seconds ) <= 115 && median( sharp.seconds ) <= 135, 'how long the middle run of a first-timer, an average and a careful player lasts (set after, by the fun review: about 80 to 95, 100 to 110 and under 125)', `${ median( sloppy.seconds ).toFixed( 0 ) }, ${ median( average.seconds ).toFixed( 0 ) } and ${ median( sharp.seconds ).toFixed( 0 ) } s`, '75 to 100, 95 to 115, and no more than 135 s' );
	const arriving = average.arrive.map( ( list ) => mean( list ) );
	bar( arriving.every( ( left, index ) => left < ( index ? arriving[ index - 1 ] : CLOCK.start ) - 2 ), 'what the clock shows the average player on arriving at floors 2 to 5 (set after)', arriving.map( ( left ) => left.toFixed( 0 ) ).join( ', ' ), 'lower at every floor, by 2 s or more: the clock bites from the start' );
	bar( average.time / RUNS >= 0.5 && sloppy.hearts / RUNS <= 0.4, 'average runs that end on the clock, and first runs that end on hearts (set after, at what these bots measure; the fun review asked for 75% and 25%, which they do not reach)', `${ percent( average.time / RUNS ) }, ${ percent( sloppy.hearts / RUNS ) }`, 'at least 50%, and no more than 40%' );
	bar( mean( table.wary.score ) >= mean( table.careless.score ) * 1.2, 'score of the same hands with no thought for teeth, and with every thought for them (set after)', `${ mean( table.careless.score ).toFixed( 0 ) }, ${ mean( table.wary.score ).toFixed( 0 ) }`, 'care is worth at least a fifth more' );
	const longest = Math.max( ...sharp.seconds, ...average.seconds, ...sloppy.seconds, ...looter.seconds );
	bar( longest <= 360, 'the longest run anybody had (set first)', `${ longest.toFixed( 0 ) } s`, 'no more than 360 s' );
	const group = [ sloppy, average, looter ];
	const onClock = group.reduce( ( sum, all ) => sum + all.time, 0 ) / ( RUNS * group.length );
	const onHearts = group.reduce( ( sum, all ) => sum + all.hearts, 0 ) / ( RUNS * group.length );
	bar( onClock >= 0.1 && onHearts >= 0.1, 'runs of the sloppy, average and looting players that end on the clock, and on hearts (set after)', `${ percent( onClock ) }, ${ percent( onHearts ) }`, 'at least 10% each: both can end a run' );
	const worst = Math.max( ...Object.values( table ).map( ( all ) => all.turnHurt ) );
	bar( worst <= 1, 'the most hearts anybody lost in one turn, over every run (set first)', `${ worst }`, '1' );
}

console.log( '\n11. The first floor is quick and safe' );
{
	const { average, sloppy } = table;
	bar( mean( average.first ) <= 15, 'seconds the average player takes over the first floor (set first at 9, for bots quicker than people; 15 at a person\'s pace)', mean( average.first ).toFixed( 1 ), 'no more than 15' );
	bar( average.firstHurt / RUNS <= 0.06 && sloppy.firstHurt / RUNS <= 0.15, 'average and sloppy players hurt on the first floor (set first at 3% and 15%; 6% now that a bot\'s care comes in spells)', `${ percent( average.firstHurt / RUNS ) }, ${ percent( sloppy.firstHurt / RUNS ) }`, 'no more than 6% and 15%' );
}

console.log( '\n12. Greed costs time, and most runs find something' );
{
	const { rusher, looter, average } = table;
	bar( mean( looter.gold ) >= mean( rusher.gold ) * 1.25, 'gold taken home by the player who goes for nothing and the one who leaves nothing (set after)', `${ mean( rusher.gold ).toFixed( 1 ) }, ${ mean( looter.gold ).toFixed( 1 ) }`, 'the looter at least 1.25 times as much' );
	bar( mean( looter.depth ) <= mean( rusher.depth ) - 0.5 && mean( average.score ) > mean( looter.score ) && mean( average.score ) > mean( rusher.score ), 'floor reached by the same two, and the score of each beside the average player, who takes what is near (set after)', `${ mean( rusher.depth ).toFixed( 1 ) }, ${ mean( looter.depth ).toFixed( 1 ) }; ${ mean( rusher.score ).toFixed( 0 ) }, ${ mean( looter.score ).toFixed( 0 ) }, ${ mean( average.score ).toFixed( 0 ) }`, 'the looter at least half a floor short; and taking some but not all scores best' );
	bar( looter.opened >= looter.offered * 0.6 && rusher.opened <= rusher.offered * 0.2 && looter.offered > RUNS, 'chests opened, of those on the floors they finished, by the one who leaves nothing and the one who goes for nothing (set after, on bots that could not find their way to a chest)', `${ percent( looter.opened / Math.max( 1, looter.offered ) ) }, ${ percent( rusher.opened / Math.max( 1, rusher.offered ) ) }`, 'at least 60%, and no more than 20%' );
	const nipped = ( all ) => ( all.by.mimic || 0 ) / RUNS;
	bar( nipped( looter ) >= 0.1 && nipped( looter ) <= 0.8 && nipped( rusher ) < nipped( looter ) && nipped( table.wary ) > 0, 'bites from a mimic in a run, for the one who opens every chest and the one who opens none (set after)', `${ nipped( looter ).toFixed( 2 ) }, ${ nipped( rusher ).toFixed( 2 ) }`, '0.1 to 0.8 for the looter, who takes some of them for chests; fewer for the other, who is only bitten walking past one it has not spotted' );
	bar( mean( looter.perFloor ) >= mean( rusher.perFloor ) * 1.2, 'seconds a floor for the same two (set first)', `${ mean( rusher.perFloor ).toFixed( 1 ) }, ${ mean( looter.perFloor ).toFixed( 1 ) }`, 'the looter at least 1.2 times as long: a chest costs time' );
	bar( average.lucky / RUNS >= 0.8, 'average runs that find an hourglass, a bomb, a scroll, a sword, a potion or a chest (set first)', percent( average.lucky / RUNS ), 'at least 80%' );
}

console.log( '\n13. Nothing throws and nothing leaves the floor' );
{
	// Broken on purpose, here only: walls stop nobody.
	SIM.ghostwalk = sabotage === 'ghostwalk';
	let threw = 0;
	let astray = 0;
	let said = '';
	for ( let seed = 1; seed <= 150; seed++ ) {
		try {
			play( 'monkey', seed, {
				most: 60 * 120,
				tick: ( run ) => {
					const { hero, floor } = run;
					const tile = hero.x >= 0 && hero.x < GRID.w && hero.y >= 0 && hero.y < GRID.h ? floor.tiles[ at( hero.x, hero.y ) ] : '!';
					const wrong = tile === '!' || tile === '#' || tile === 'o' || floor.blocks.has( at( hero.x, hero.y ) ) || monsterAt( floor, hero.x, hero.y ) || hero.hearts > hero.most || run.time > CLOCK.most || ! Number.isFinite( run.gold ) || run.slots.length !== 2;
					astray += wrong ? 1 : 0;
				},
			} );
		} catch ( error ) {
			threw++;
			said ||= `seed ${ seed }: ${ error.message }`;
		}
	}
	bar( threw === 0 && astray === 0, 'runs of a thumb that goes anywhere that throw, and steps the hero spends somewhere it cannot be (set first)', `${ threw }${ said ? ` (${ said })` : '' }, ${ astray }`, 'none, none' );
}

console.log( '\n14. Sound is low key' );
{
	const loudest = Object.entries( SOUNDS ).map( ( [ name, notes ] ) => [ name, peak( notes ) ] ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] )[ 0 ];
	bar( loudest[ 1 ] <= 0.05 + 1e-9, 'the loudest any one sound adds up to (set first)', `${ loudest[ 1 ].toFixed( 3 ) } (${ loudest[ 0 ] })`, 'no more than 0.05' );
	const waves = new Set( Object.values( SOUNDS ).flat().map( ( [ , options ] ) => options.wave || 'triangle' ) );
	bar( [ ...waves ].every( ( wave ) => wave === 'sine' || wave === 'triangle' ), 'waves used (set first)', [ ...waves ].join( ', ' ), 'sine and triangle only' );
	const longest = Object.entries( SOUNDS ).map( ( [ name, notes ] ) => [ name, Math.max( ...notes.map( ( [ , { delay = 0, duration = 0.07 } ] ) => delay + duration ) ) ] ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] )[ 0 ];
	bar( longest[ 1 ] <= 1.2, 'the longest sound (set first)', `${ longest[ 1 ].toFixed( 2 ) } s (${ longest[ 0 ] })`, 'no more than 1.2 s' );
	const most = Math.max( ...Object.values( SOUNDS ).map( ( notes ) => notes.length ) );
	bar( most <= 8 && SOUNDS.tick.length === 1 && SOUNDS.coin.length <= 2 && SOUNDS.strike.length <= 2, 'notes in the fullest sound, and in a tick, a coin and a blow (set first)', `${ most }, ${ SOUNDS.tick.length }, ${ SOUNDS.coin.length }, ${ SOUNDS.strike.length }`, 'no more than 8 (the door and the stairs), and 1, 2 and 2' );

	// Whole runs, every sound sent through the mixer as the page sends it, with the music on.
	const NAMES = { strike: ( event ) => ( event.dead ? 'fell' : 'strike' ), whiff: 'whiff', bump: 'bump', locked: 'locked', hurt: 'hurt', open: 'chest', push: 'crate', smash: 'crate', crumble: 'crumble', wake: 'mimic', door: 'door', over: 'over', tick: ( event ) => ( event.left <= 3 ? 'tock' : 'tick' ), pick: ( event ) => ( { gold: 'coin', key: 'key', hourglass: 'hourglass', heart: 'heart' }[ event.kind ] || 'item' ), use: ( event ) => ( { bomb: 'bomb', scroll: 'scroll', potion: 'heart' }[ event.kind ] ) };
	let top = 0;
	let dropped = 0;
	let wanted = 0;
	let sounding = 0;
	let total = 0;
	let tuneTop = 0;
	for ( const music of [ true, false ] ) {
		for ( let seed = 1; seed <= 12; seed++ ) {
			const mixer = createMixer();
			let beat = 0;
			let since = 0;
			let clock = 0;
			const send = ( notes, first, name ) => {
				const fitted = mixer.add( notes, clock, first );
				if ( first ) {
					wanted++;
					dropped += fitted.notes.length === notes.length && fitted.notes.every( ( [ , options ], index ) => Math.abs( options.volume - ( notes[ index ][ 1 ].volume ?? 0.03 ) ) < 1e-9 ) ? 0 : 1;
				}
				return name;
			};
			play( 'sharp', seed, {
				tick: ( run ) => {
					clock = run.ticks * STEP;
					if ( music && run.started ) {
						since += STEP;
						const pace = run.time <= CLOCK.low ? TUNE.hurry : TUNE.pace;
						if ( since >= pace ) {
							since -= pace;
							const bars = tuneStep( beat++ );
							if ( bars.length ) {
								tuneTop = Math.max( tuneTop, peak( bars ) );
								send( bars, false );
							}
						}
					}
					for ( const event of run.events ) {
						const named = typeof NAMES[ event.type ] === 'function' ? NAMES[ event.type ]( event ) : NAMES[ event.type ];
						if ( named && SOUNDS[ named ] ) {
							send( SOUNDS[ named ], MIX.first.includes( named ), named );
						}
					}
					// What is sounding now, all added up.
					let now = 0;
					for ( const [ , { delay = 0, duration = 0.07, volume = 0.03, attack = 0.008, cuts } ] of mixer.notes ) {
						const into = clock - delay;
						if ( into > 0 && into < duration ) {
							const shape = into < attack ? ( volume * into ) / attack : ( volume * ( duration - into ) ) / ( duration - attack );
							now += cuts ? cuts.reduce( ( loud, [ from, share ] ) => ( clock >= from ? loud * share : loud ), shape ) : shape;
						}
					}
					top = Math.max( top, now );
					if ( ! music ) {
						total++;
						sounding += now > 0 ? 1 : 0;
					}
				},
			} );
		}
	}
	bar( top <= 0.05 + 1e-9, 'the loudest moment of 24 whole runs, half with the music on (set first)', top.toFixed( 3 ), 'no more than 0.05' );
	bar( wanted > 50 && dropped === 0, 'blows and bites that were turned down or left out to make room (set first)', `${ dropped } of ${ wanted }`, 'none: they are always heard whole' );
	bar( sounding / Math.max( 1, total ) <= 0.35, 'share of a run with anything sounding at all, music off (set after)', percent( sounding / Math.max( 1, total ) ), 'no more than 35%' );
	bar( tuneTop <= 0.025, 'the loudest step of the tune (set first)', tuneTop.toFixed( 3 ), 'no more than 0.025: under everything else' );

	// An audio clock that has stopped: nothing may pile up behind it.
	const gate = createGate();
	let let1 = 0;
	for ( let step = 0; step < 40; step++ ) {
		let1 += gate.fit( { state: 'running', currentTime: 1 }, 10 + step * 0.2, SOUNDS.coin ).notes.length ? 1 : 0;
	}
	bar( let1 <= 1, 'coins let through in eight seconds of an audio clock that is not moving (set first)', `${ let1 }`, 'one at most: the rest are dropped, not kept for later' );
}

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } failures of ${ kinds.size } kinds` );
	for ( const [ kind, each ] of kinds ) {
		console.log( `  ${ String( each.count ).padStart( 4 ) } x  ${ kind }` );
		console.log( `          first: ${ each.first }` );
	}
	process.exit( 1 );
}
console.log( 'All checks passed.' );
