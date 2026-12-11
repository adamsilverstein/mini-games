/**
 * Checks what a thumb and a keyboard do to the hero (input.js), how
 * presses are kept and turns paced (sim.js), and where the floor sits on
 * real screens (layout.js).
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/dungeon-minute/tools/check-input.mjs
 *
 * Every bar was set for what a thumb needs before anything was measured.
 *
 *   1. A swipe is read while the finger is still moving: the step is
 *      asked for the moment the finger has gone 12 pixels, not when it
 *      lifts. Any angle is taken for the nearest of the four ways. A long
 *      swipe is one step; a swipe that turns a square corner is two, and
 *      one that curls at its end, as a thumb's arc does, is one. The jitter
 *      of a thumb at rest asks for nothing.
 *   2. A tap waits a turn. A flick of 8 pixels or more, too short to be
 *      read on the way, is a step when the finger lifts. A long press
 *      asks for nothing. A second finger does nothing. On a pocket a tap
 *      uses the item and a swipe moves the hero.
 *   3. A finger that rests on the glass a fifth of a second after its
 *      swipe is holding: the hero runs on that way. A slow swipe that is
 *      still moving is not. Lifting, or a pause, lets go.
 *   4. One press ahead is kept: a swipe made while the last turn is still
 *      being shown is taken the moment that turn has had its time, and if
 *      there are two, the newer one. A turn has its time in under a tenth
 *      of a second.
 *   5. Running: a held way takes a step every turn down a clear passage,
 *      through coins, and stops at the wall without spending a turn on
 *      it. It stops with a monster two steps off, a tile short of being
 *      beside a chest, and in front of spikes that are up. It never runs on from a blow.
 *   6. The keys give the same commands: the arrows and WASD, Space to
 *      wait, 1 and 2 for the pockets.
 *   7. On every screen the whole floor, ring of wall and all, is below
 *      the HUD and above the line of coaching and the pockets, and inside
 *      the screen from side to side. A tile is at least 16 CSS pixels on
 *      a phone lying down, and at least 24 on any upright one.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1: see MODES below, and
 * check-breaks.mjs, which runs every one of them.
 */

import { STEP, TURN, MONSTERS, GRID } from '../rules.js';
import { at } from '../plan.js';
import { SIM, createRun, advance, press, hold } from '../sim.js';
import { SWIPE, KEYMAP, createSwipe, swipeDown, swipeMove, swipeUp, swipeHeld, swipeEnd, onLift } from '../input.js';
import { createLayout, stageFor, STAGE, SAG, BOARD, TILE, HUD, FOOT } from '../layout.js';

const MODES = [ 'lazy', 'fussy', 'mirror', 'greedy', 'stiff', 'curly', 'twitchy', 'numb', 'tappy', 'noflick', 'grabby', 'twohands', 'nohold', 'hurried', 'cling', 'unbuffered', 'pileup', 'sluggish', 'hasty', 'reckless', 'keys', 'lowfloor', 'middling', 'small' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
for ( const name of [ 'lazy', 'fussy', 'mirror', 'greedy', 'twohands', 'cling', 'hurried', 'noflick', 'grabby' ] ) {
	SWIPE[ name ] = sabotage === name;
}
for ( const name of [ 'unbuffered', 'pileup', 'hasty', 'reckless' ] ) {
	SIM[ name ] = sabotage === name;
}
if ( sabotage === 'stiff' ) {
	SWIPE.turn = 999;
}
if ( sabotage === 'curly' ) {
	SWIPE.turn = 16;
	SWIPE.square = 9;
}
if ( sabotage === 'twitchy' ) {
	SWIPE.reach = 3;
}
if ( sabotage === 'numb' ) {
	SWIPE.reach = 60;
}
if ( sabotage === 'tappy' ) {
	SWIPE.tap = 11;
	SWIPE.tapTime = 9;
}
if ( sabotage === 'nohold' ) {
	SWIPE.holdAfter = 5;
}
if ( sabotage === 'sluggish' ) {
	TURN.ticks = 12;
}
if ( sabotage === 'keys' ) {
	KEYMAP.ArrowLeft = 'right';
	KEYMAP.Digit2 = 0;
}
if ( sabotage === 'middling' ) {
	SAG.share = 2;
}
if ( sabotage === 'lowfloor' ) {
	SAG.drop = 60;
}
if ( sabotage === 'small' ) {
	STAGE.safeWidth = 240;
	STAGE.safeHeight = 420;
}

let failures = 0;
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( args.bars ) {
		console.log( `#bar\t${ ok ? 'ok' : 'FAIL' }\t${ label.replace( /\d+(\.\d+)?/g, '#' ) }` );
	}
	failures += ok ? 0 : 1;
};

/**
 * A finger: lands, moves in small reports as a real one does, and lifts.
 *
 * @param {Array}  path  Points to go through, each [ x, y ], from where it lands.
 * @param {Object} how   seconds: how long the whole movement takes; lift: whether it lifts at the end.
 * @return {{asked: string[], during: string[], swipe: Object}} What was asked for in all, and before the finger lifted.
 */
function finger( path, { seconds = 0.08, lift = true, swipe = createSwipe(), id = 1, from = 0 } = {} ) {
	const asked = [];
	swipeDown( swipe, id, { x: path[ 0 ][ 0 ], y: path[ 0 ][ 1 ] }, from );
	const legs = path.length - 1;
	let time = from;
	for ( let leg = 0; leg < legs; leg++ ) {
		const [ ax, ay ] = path[ leg ];
		const [ bx, by ] = path[ leg + 1 ];
		const reports = Math.max( 1, Math.ceil( Math.hypot( bx - ax, by - ay ) / 4 ) );
		for ( let report = 1; report <= reports; report++ ) {
			time += seconds / legs / reports;
			asked.push( ...swipeMove( swipe, id, { x: ax + ( ( bx - ax ) * report ) / reports, y: ay + ( ( by - ay ) * report ) / reports }, time ) );
		}
	}
	const during = [ ...asked ];
	if ( lift ) {
		const last = path.at( -1 );
		const up = swipeUp( swipe, id, { x: last[ 0 ], y: last[ 1 ] }, legs ? time : from + seconds );
		if ( up ) {
			asked.push( up );
		}
	}
	return { asked, during, swipe, time };
}

console.log( `Dungeon minute input check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

console.log( '\n1. A swipe is read as it is made' );
{
	const early = finger( [ [ 100, 300 ], [ 130, 300 ] ], { lift: false } );
	bar( early.asked.join() === 'right', 'a swipe of 30 px to the right, before the finger lifts, asks for', early.asked.join( ', ' ) || 'nothing', 'right, at once' );
	// How far the finger had gone when the step was asked for.
	let gone = 0;
	const probe = createSwipe();
	swipeDown( probe, 1, { x: 100, y: 300 }, 0 );
	for ( let x = 101; x <= 160 && ! gone; x++ ) {
		gone = swipeMove( probe, 1, { x, y: 300 }, x / 1000 ).length ? x - 100 : 0;
	}
	bar( gone >= 8 && gone <= 16, 'how far the finger has gone when the step is asked for', `${ gone || 'over 60' } px`, '8 to 16 px: quick, but more than a thumb\'s tremble' );
	const ways = { right: 0, down: 90, left: 180, up: 270 };
	let right = 0;
	let tried = 0;
	const wrong = [];
	for ( const [ way, angle ] of Object.entries( ways ) ) {
		for ( const off of [ -40, -20, 0, 20, 40 ] ) {
			const turn = ( ( angle + off ) * Math.PI ) / 180;
			const got = finger( [ [ 200, 400 ], [ 200 + Math.cos( turn ) * 40, 400 + Math.sin( turn ) * 40 ] ] ).asked.join();
			tried++;
			right += got === way ? 1 : 0;
			if ( got !== way ) {
				wrong.push( `${ way }${ off >= 0 ? '+' : '' }${ off }: ${ got || 'nothing' }` );
			}
		}
	}
	bar( right === tried, 'swipes up to 40 degrees off true that are taken for the nearest way', `${ right } of ${ tried }${ wrong.length ? ` (${ wrong.slice( 0, 3 ).join( '; ' ) })` : '' }`, 'all, in all four ways' );
	const long = finger( [ [ 40, 300 ], [ 300, 310 ] ], { seconds: 0.2 } );
	bar( long.asked.join() === 'right', 'a swipe of 260 px asks for', long.asked.join( ', ' ) || 'nothing', 'right, once' );
	const corner = finger( [ [ 100, 300 ], [ 150, 302 ], [ 152, 350 ] ], { seconds: 0.2 } );
	const back = finger( [ [ 100, 300 ], [ 150, 300 ], [ 100, 300 ] ], { seconds: 0.2 } );
	bar( corner.asked.join() === 'right,down' && back.asked.join() === 'right,left', 'a swipe right that turns down, and one that comes back, ask for', `${ corner.asked.join( ' then ' ) || 'nothing' }; ${ back.asked.join( ' then ' ) || 'nothing' }`, 'right then down; right then left' );
	// A thumb swings in an arc: a swipe right that curls up at its end is still one swipe. A square corner is two.
	const curl = ( across, rise ) => {
		const path = [];
		for ( let turn = 0; turn <= 1.0001; turn += 0.05 ) {
			path.push( [ 100 + across * Math.sin( ( turn * Math.PI ) / 2 ), 400 - rise * ( 1 - Math.cos( ( turn * Math.PI ) / 2 ) ) ] );
		}
		return path;
	};
	const curls = [ [ 45, 44 ], [ 45, 30 ], [ 60, 60 ], [ 70, 40 ] ].map( ( [ across, rise ] ) => `${ across } by ${ rise }: ${ finger( curl( across, rise ), { seconds: 0.15 } ).asked.join( '+' ) || 'nothing' }` );
	bar( curls.every( ( each ) => each.endsWith( ': right' ) ), 'swipes right that curl upwards, by how far across and up', curls.join( ', ' ), 'right, once: the curl of a thumb is not a second step' );
	// Square corners of 30 px a leg, one cut a little round, and one whose second leg leans 15 degrees.
	const corners = [
		[ [ 100, 300 ], [ 130, 300 ], [ 130, 330 ] ],
		[ [ 100, 300 ], [ 124, 300 ], [ 129, 302 ], [ 131, 307 ], [ 131, 334 ] ],
		[ [ 100, 300 ], [ 140, 300 ], [ 150, 338 ] ],
	].map( ( path ) => finger( path, { seconds: 0.2 } ).asked.join( ' then ' ) || 'nothing' );
	bar( corners.every( ( each ) => each === 'right then down' ) && SWIPE.turn >= 20 && SWIPE.turn <= 30, 'swipes right then down: a square corner, a rounded one, and a leaning second leg', corners.join( '; ' ), 'right then down, all three' );
	const jitter = finger( [ [ 100, 300 ], [ 104, 303 ], [ 99, 298 ], [ 103, 301 ], [ 100, 300 ] ], { seconds: 0.6, lift: false } );
	bar( jitter.asked.length === 0, 'a thumb resting on the glass and trembling by 5 px asks for', jitter.asked.join( ', ' ) || 'nothing', 'nothing' );
}

console.log( '\n2. Taps, and what is neither a tap nor a swipe' );
{
	const tap = finger( [ [ 100, 300 ] ], { seconds: 0.1 } );
	const nudge = finger( [ [ 100, 300 ], [ 103, 302 ] ], { seconds: 0.1 } );
	const slip = finger( [ [ 100, 300 ], [ 107, 300 ] ], { seconds: 0.1 } );
	bar( tap.asked.join() === 'wait' && nudge.asked.join() === 'wait' && slip.asked.join() === 'wait', 'a tap, and taps that slip 4 px and 7 px, ask for', `${ tap.asked.join() || 'nothing' }; ${ nudge.asked.join() || 'nothing' }; ${ slip.asked.join() || 'nothing' }`, 'wait, all three: a tap meant to wait is not a step' );
	// Flicks too short to be read on the way are read when the finger lifts.
	const flicks = [ 8, 9, 10, 11, 12, 13 ].map( ( far ) => `${ far }: ${ finger( [ [ 100, 300 ], [ 100 + far, 300 ] ], { seconds: 0.06 } ).asked.join( '+' ) || 'nothing' }` );
	const down = finger( [ [ 100, 300 ], [ 102, 309 ] ], { seconds: 0.06 } );
	bar( flicks.every( ( each ) => each.endsWith( ': right' ) ) && down.asked.join() === 'down', 'flicks of 8 to 13 px to the right, and one of 9 px down', `${ flicks.join( ', ' ) }; ${ down.asked.join() || 'nothing' }`, 'one step each, the way it went: from 8 px up something always happens' );
	const press1 = finger( [ [ 100, 300 ] ], { seconds: 0.8 } );
	const drift = finger( [ [ 100, 300 ], [ 109, 300 ] ], { seconds: 0.9 } );
	// On a pocket: a finger that goes nowhere uses it; one that swipes moves the hero and spends nothing.
	const lifts = [ onLift( 0, true, 'wait' ), onLift( 1, true, null ), onLift( 0, false, 'right' ), onLift( 0, false, null ), onLift( null, true, 'wait' ), onLift( null, false, 'up' ) ];
	bar( JSON.stringify( lifts ) === JSON.stringify( [ 0, 1, 'right', null, 'wait', 'up' ] ), 'a finger lifting from a pocket: a tap, a long press, a swipe, a swipe already read; and from the floor a tap and a flick', lifts.map( ( each ) => ( each === null ? 'nothing' : typeof each === 'number' ? `use ${ each + 1 }` : each ) ).join( ', ' ), 'use 1, use 2, right, nothing, wait, up' );
	bar( press1.asked.length === 0 && drift.asked.length === 0, 'a press held most of a second, and one that drifts 9 px in that time, ask for', `${ press1.asked.join() || 'nothing' }; ${ drift.asked.join() || 'nothing' }`, 'nothing; nothing' );
	// A second finger while the first is down.
	const both = createSwipe();
	swipeDown( both, 1, { x: 100, y: 300 }, 0 );
	swipeDown( both, 2, { x: 200, y: 500 }, 0.01 );
	const second = [];
	for ( let x = 200; x <= 260; x += 4 ) {
		second.push( ...swipeMove( both, 2, { x, y: 500 }, 0.02 ) );
	}
	const lifted = swipeUp( both, 2, { x: 260, y: 500 }, 0.05 );
	bar( second.length === 0 && ! lifted && both.id === 1, 'a second finger swiping while the first is down asks for', second.join( ', ' ) || 'nothing', 'nothing, and the first is still the one that counts' );
}

console.log( '\n3. Holding' );
{
	const held = finger( [ [ 100, 300 ], [ 140, 300 ] ], { lift: false } );
	const soon = swipeHeld( held.swipe, held.time + 0.1 );
	const later = swipeHeld( held.swipe, held.time + 0.3 );
	bar( soon === null && later === 'right' && SWIPE.holdAfter >= 0.15 && SWIPE.holdAfter <= 0.3, 'a finger still down a tenth of a second after its swipe, and three tenths after', `${ soon || 'not holding' }; ${ later || 'not holding' }`, 'not holding; holding right' );
	// A slow swipe, half a second long and still moving, is not a hold.
	const slow = finger( [ [ 60, 300 ], [ 260, 300 ] ], { seconds: 0.5, lift: false } );
	const moving = swipeHeld( slow.swipe, slow.time );
	const rested = swipeHeld( slow.swipe, slow.time + 0.25 );
	bar( slow.asked.join() === 'right' && moving === null && rested === 'right', 'a slow swipe half a second long: at its end, and a quarter second after it comes to rest', `${ moving || 'not holding' }; ${ rested || 'not holding' }`, 'not holding while it is still moving; holding once it rests' );
	swipeUp( held.swipe, 1, { x: 140, y: 300 }, held.time + 0.4 );
	const gone = swipeHeld( held.swipe, held.time + 0.5 );
	const paused = finger( [ [ 100, 300 ], [ 140, 300 ] ], { lift: false } );
	swipeEnd( paused.swipe );
	const after = swipeHeld( paused.swipe, paused.time + 0.5 );
	const more = swipeMove( paused.swipe, 1, { x: 200, y: 300 }, paused.time + 0.6 );
	bar( gone === null && after === null && more.length === 0, 'after the finger lifts, and after a pause under a finger that stays down', `${ gone || 'let go' }; ${ after || more.join() || 'let go' }`, 'let go; let go, and it does nothing more until it is set down again' );
}

/** A run on a floor made by hand: see check-fair.mjs for the letters. Here only walls, coins, chests, spikes and skeletons. */
function stage( rows ) {
	const run = createRun( { seed: 5 } );
	const floor = { depth: 2, tiles: [], spikesUp: true, blocks: new Map(), items: new Map(), monsters: [], boss: false, ids: 0, chests: 0, torches: [], exit: { x: 3, y: -1, front: { x: 3, y: 0 }, side: 'up' }, start: { x: 0, y: 0 } };
	rows.forEach( ( row, y ) => [ ...row ].forEach( ( letter, x ) => {
		const index = at( x, y );
		floor.tiles[ index ] = '#^~'.includes( letter ) ? letter : '.';
		if ( letter === '@' ) {
			floor.start = { x, y };
		} else if ( letter === '$' ) {
			floor.blocks.set( index, { kind: 'chest', holds: 'gold', worth: 3 } );
		} else if ( letter === '*' ) {
			floor.items.set( index, { kind: 'gold', worth: 1 } );
		} else if ( letter === 'K' ) {
			floor.monsters.push( { id: ++floor.ids, kind: 'skeleton', x, y, hp: MONSTERS.skeleton.hp, ready: true, solid: true, awake: true } );
		}
	} ) );
	run.floor = floor;
	Object.assign( run.hero, floor.start );
	return run;
}
const OPEN = Array.from( { length: GRID.h }, () => '.......' );
const room = ( rows ) => OPEN.map( ( row, y ) => rows[ y ] || row );

console.log( '\n4. One press ahead is kept' );
{
	// A press, then another two steps of the clock later, while the first is still being shown.
	const run = stage( room( { 4: '@......' } ) );
	press( run, 'right' );
	const when = [];
	for ( let step = 1; step <= 20; step++ ) {
		if ( step === 3 ) {
			press( run, 'right' );
		}
		const x = run.hero.x;
		advance( run );
		if ( run.hero.x !== x ) {
			when.push( step );
		}
	}
	bar( when.join() === `1,${ 1 + TURN.ticks }`, 'a swipe made two steps of the clock into the last turn is taken at step', when.join( ' and ' ) || 'never', `1 and ${ 1 + TURN.ticks }: the moment the first has had its time` );
	const turn = TURN.ticks * STEP;
	bar( when.length === 2 && ( when[ 1 ] - when[ 0 ] ) * STEP < 0.1 && ( when[ 1 ] - when[ 0 ] ) * STEP >= 0.05 && turn < 0.1, 'how long a turn is shown before the next may begin', when.length === 2 ? `${ ( ( when[ 1 ] - when[ 0 ] ) * STEP * 1000 ).toFixed( 0 ) } ms` : 'no second turn', 'under 100 ms, and at least 50: seen, and never waited for' );
	// Three presses in one turn's time: the first is taken, and of the other two only the newer.
	const many = stage( room( { 4: '...@...' } ) );
	press( many, 'right' );
	advance( many );
	press( many, 'up' );
	advance( many );
	press( many, 'down' );
	for ( let step = 0; step < 30; step++ ) {
		advance( many );
	}
	bar( many.hero.x === 4 && many.hero.y === 5, 'right, then up and down both swiped before right is done: the hero ends', `${ many.hero.x - 3 } across, ${ many.hero.y - 4 } down`, '1 across and 1 down: one press is kept, the newer' );
}

console.log( '\n5. Running' );
{
	const steps = ( run, way, most = 80 ) => {
		press( run, way );
		advance( run );
		hold( run, way );
		for ( let step = 0; step < most; step++ ) {
			advance( run );
		}
		return run;
	};
	const clear = steps( stage( room( { 4: '@.*.*..' } ) ), 'right' );
	bar( clear.hero.x === 6 && clear.gold === 2 && clear.stats.turns === 6 && ! clear.events.some( ( event ) => event.type === 'bump' ), 'a held swipe down a clear passage of six tiles with two coins in it', `${ clear.hero.x } tiles, ${ clear.gold } coins, ${ clear.stats.turns } turns, ${ clear.events.filter( ( event ) => event.type === 'bump' ).length } bumps`, '6 tiles, 2 coins, 6 turns, and no bump at the wall' );
	const pace = stage( room( { 4: '@......' } ) );
	press( pace, 'right' );
	advance( pace );
	hold( pace, 'right' );
	let ticks = 1;
	while ( pace.hero.x < 6 && ticks < 200 ) {
		advance( pace );
		ticks++;
	}
	bar( ticks === 1 + 5 * TURN.ticks, 'steps of the clock to run six tiles', `${ ticks }`, `${ 1 + 5 * TURN.ticks }: a tile every turn` );
	const monster = steps( stage( room( { 4: '@.....K', 3: '.....#.', 5: '.....#.' } ) ), 'right', 4 * TURN.ticks );
	const chest = steps( stage( room( { 4: '@......', 5: '...$...' } ) ), 'right' );
	// Two turns on, the spikes are up again, with the hero in front of them.
	const spikes = steps( stage( room( { 4: '@..^...' } ) ), 'right' );
	const brink = steps( stage( room( { 4: '@...~..' } ) ), 'right' );
	bar( brink.hero.x === 3 && brink.floor.tiles[ at( 4, 4 ) ] === '~', 'a run at crumbling floor', `stops ${ brink.hero.x === 3 ? 'in front of it' : `at ${ brink.hero.x }` }`, 'stops in front of it: crossing it is for the player to choose' );
	bar( monster.hero.hearts === 3 && chest.hero.x === 2 && spikes.hero.x === 2 && spikes.hero.hearts === 3, 'a run towards a skeleton, past a chest, and at spikes that are up', `${ 3 - monster.hero.hearts } hearts lost; stops ${ chest.hero.x === 2 ? 'a tile short of the chest' : `at ${ chest.hero.x }` }; stops ${ spikes.hero.x === 2 ? 'in front of the spikes' : `at ${ spikes.hero.x }` } with ${ 3 - spikes.hero.hearts } hearts lost`, 'no heart lost; stops a tile short of being beside the chest, which might have teeth; stops in front of the spikes' );
	const blow = stage( room( { 4: '.@K....' } ) );
	blow.floor.monsters[ 0 ].hp = 9;
	steps( blow, 'right', 40 );
	const left = blow.floor.monsters[ 0 ]?.hp ?? 0;
	bar( left === 8, 'blows struck by a swipe into a monster that is then held', `${ 9 - left }`, '1: holding runs, it does not fight' );
}

console.log( '\n6. The keys' );
{
	const want = { ArrowUp: 'up', KeyW: 'up', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', Space: 'wait', Digit1: 0, Digit2: 1 };
	const right = Object.entries( want ).filter( ( [ code, action ] ) => KEYMAP[ code ] === action ).length;
	bar( right === Object.keys( want ).length, 'keys that ask for what they should, of the arrows, WASD, Space, 1 and 2', `${ right } of ${ Object.keys( want ).length }`, 'all' );
}

console.log( '\n7. The floor fits every screen' );
{
	const SCREENS = [ [ 320, 568, 2 ], [ 360, 640, 3 ], [ 375, 667, 2 ], [ 390, 844, 3 ], [ 393, 852, 3 ], [ 412, 915, 2.625 ], [ 430, 932, 3 ], [ 320, 480, 2 ], [ 768, 1024, 2 ], [ 568, 320, 2 ], [ 844, 390, 3 ], [ 1280, 800, 1 ], [ 1920, 1080, 2 ] ];
	let fits = 0;
	let least = Infinity;
	let leastUp = Infinity;
	const bad = [];
	for ( const [ width, height, ratio ] of SCREENS ) {
		const stage1 = stageFor( width, height, ratio );
		const layout = createLayout( { ...stage1, hud: HUD, foot: FOOT } );
		const ok = layout.fits && layout.oy + BOARD.height <= layout.bottom && layout.oy >= layout.top && layout.ox >= 0 && layout.ox + BOARD.width <= stage1.width;
		fits += ok ? 1 : 0;
		if ( ! ok ) {
			bad.push( `${ width } by ${ height }` );
		}
		least = Math.min( least, TILE * stage1.pixel );
		if ( height > width && width <= 480 ) {
			leastUp = Math.min( leastUp, TILE * stage1.pixel );
		}
	}
	// On a tall phone there is height to spare: a third of it above the floor, and the rest below, where the thumb is.
	const tall = createLayout( { ...stageFor( 390, 844, 3 ), hud: HUD, foot: FOOT } );
	const above = tall.oy - tall.top;
	const below = tall.bottom - tall.foot;
	bar( above > 0 && below >= above * 1.8 && below <= above * 2.3 && tall.foot === tall.oy + BOARD.height, 'art pixels left over above the floor and below its line of coaching, on a 390 by 844 phone', `${ above } and ${ below }`, 'about one to two: the floor sits up, and the coaching under it is clear of the thumb' );
	bar( fits === SCREENS.length, 'screens where the whole floor is between the HUD and the coaching, and inside from side to side', `${ fits } of ${ SCREENS.length }${ bad.length ? ` (not ${ bad.join( ', ' ) })` : '' }`, 'all' );
	bar( least >= 16 && leastUp >= 24, 'the smallest a tile is on any screen, and on any upright phone', `${ least.toFixed( 0 ) } px, ${ leastUp.toFixed( 0 ) } px`, 'at least 16 px, and 24 px' );
}

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures }` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
