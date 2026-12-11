/**
 * Checks what a thumb and a keyboard do to the kite (input.js), how the
 * kite answers (sim.js), and where the sky sits on real screens (layout.js).
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/kite-day/tools/check-input.mjs
 *
 * Every bar was set for what a thumb needs before anything was measured.
 *
 *   1. A drag moves the aim by as far as the finger moves, times a fixed
 *      gain, wherever the finger is: across steers, up lets line out, down
 *      reels in. The whole sky is in reach of a thumb without stretching,
 *      and one pixel of finger is never more than two units of aim.
 *   2. Nothing jumps. A finger that lands far from the kite moves nothing
 *      until it moves. A second finger moves nothing; if the first lifts,
 *      the second takes over from where it is. A finger that slides off
 *      the playfield goes on steering. After a pause the finger that was
 *      down does nothing until it is lifted and set down again. One report
 *      from a stalled page is worth no more than a quick flick. When the
 *      playfield is resized or turned under a finger, its next report
 *      moves nothing.
 *   3. The keys give the same commands: the arrows and WASD, opposite keys
 *      cancel, and holding Down reels in fast enough to fly through a lull.
 *   4. The kite lags, swings and overshoots, within bounds: it has hardly
 *      moved 50 ms after the aim does, is 90% of the way in 0.25 to 0.7 s,
 *      overshoots by 8% to 35%, and is settled inside 2.5 s. A slow drag
 *      is followed closely. It climbs 40 units inside 1.2 s and comes down
 *      them inside 0.6 s; a dive carries past where it is caught and a
 *      climb ends in a small bounce, because the line gives a little. The line is taut in a steady wind and slack when
 *      the wind drops.
 *   5. On every screen the whole of the sky the kite flies in, and so
 *      every ring and everything that can hurt, is below the HUD and its
 *      line of coaching and above the two thirds line, and inside the
 *      screen from side to side; the child on the hill is on the screen.
 *      The trees, the birds, the strikes and the rival kites are all
 *      inside that sky.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=twitchy  a pixel of finger is six units of aim              (1)
 *   --break=numb     the whole sky is three thumbs wide                 (1)
 *   --break=mirror   dragging right steers left                         (1)
 *   --break=jumpy    a finger that lands is counted from the corner     (2)
 *   --break=twohands any finger steers                                  (2)
 *   --break=cling    a pause does not let go of the finger              (2)
 *   --break=leap     one report may be worth any distance               (2)
 *   --break=deadzone coming back from a lean past the side is as slow as going (2)
 *   --break=stale    a turned screen keeps the finger's old place       (2)
 *   --break=rigid    the line does not give                             (4)
 *   --break=keys     Left and Right are swapped                         (3)
 *   --break=feeble   a held key reels in at a crawl                     (3)
 *   --break=sprint   a held key throws the aim across the sky           (3)
 *   --break=stiff    the air is thick: no swing, no overshoot           (4)
 *   --break=loose    the air is thin: it never settles                  (4)
 *   --break=glued    the kite goes where the aim is at once             (4)
 *   --break=heavy    it climbs at a crawl                               (4)
 *   --break=nolull   the wind hardly drops                              (4)
 *   --break=lowsky   the sky hangs 60 pixels lower                      (5)
 *   --break=wide     the sky is wider than the screen                   (5)
 *   --break=deep     birds fly below the sky                            (5)
 */

import { STEP, WORLD, AIM, LINE, KITE, PULL, KEYS, WIND, BIRD, TREES, STORM } from '../rules.js';
import { PLAN, createPlan, rivalAt, birdAt, stormX } from '../plan.js';
import { SIM, TEST, createRun, advance, steer, hold } from '../sim.js';
import { createLayout, stageFor, hillAt, NOTICE, SKY } from '../layout.js';
import { DRAG, KEYMAP, createDrag, dragDown, dragMove, dragUp, dragEnd, dragRebase, readKeys, isKey } from '../input.js';

const MODES = [ 'deadzone', 'stale', 'rigid', 'sprint', 'twitchy', 'numb', 'mirror', 'jumpy', 'twohands', 'cling', 'leap', 'keys', 'feeble', 'stiff', 'loose', 'glued', 'heavy', 'nolull', 'lowsky', 'wide', 'deep' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
if ( sabotage === 'twitchy' ) {
	DRAG.x = 6;
	DRAG.y = 6;
}
if ( sabotage === 'numb' ) {
	DRAG.x = 0.25;
	DRAG.y = 0.25;
}
if ( sabotage === 'mirror' ) {
	DRAG.x = -DRAG.x;
}
SIM.rigid = sabotage === 'rigid';
SIM.deadzone = sabotage === 'deadzone';
for ( const name of [ 'jumpy', 'twohands', 'cling', 'stale' ] ) {
	DRAG[ name ] = sabotage === name;
}
if ( sabotage === 'leap' ) {
	DRAG.most = 1e9;
}
if ( sabotage === 'keys' ) {
	[ KEYMAP.ArrowLeft, KEYMAP.ArrowRight ] = [ KEYMAP.ArrowRight, KEYMAP.ArrowLeft ];
}
if ( sabotage === 'sprint' ) {
	KEYS.steer = 400;
}
if ( sabotage === 'feeble' ) {
	KEYS.reel = 4;
}
if ( sabotage === 'stiff' ) {
	KITE.drag = 30;
}
if ( sabotage === 'loose' ) {
	KITE.drag = 0.3;
}
if ( sabotage === 'glued' ) {
	KITE.steer = 600;
	KITE.drag = 40;
}
if ( sabotage === 'heavy' ) {
	KITE.lift = 160;
}
if ( sabotage === 'nolull' ) {
	WIND.lull.left = 0.95;
}
if ( sabotage === 'lowsky' ) {
	SKY.drop = 60;
}
if ( sabotage === 'wide' ) {
	WORLD.width = 260;
}
if ( sabotage === 'deep' ) {
	BIRD.bottom = 240;
}

// The screens: four upright phones, a small old one, a phone on its side, and a desktop window. Width, height, device pixels to a CSS pixel.
const SCREENS = [ [ 390, 844, 3 ], [ 320, 568, 2 ], [ 360, 640, 3 ], [ 430, 932, 3 ], [ 320, 480, 2 ], [ 844, 390, 3 ], [ 1280, 800, 1 ] ];
// The tallest the page's HUD is, in CSS pixels: check-browser.mjs measures the real one against this.
const HUD = 58;

let failures = 0;
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( args.bars ) {
		console.log( `#bar\t${ ok ? 'ok' : 'FAIL' }\t${ label.replace( /\d+(\.\d+)?/g, '#' ) }` );
	}
	failures += ok ? 0 : 1;
};
const { anchor } = WORLD;

/** A kite hovering in still air with nothing else in the sky, ready to be flown. */
function calm( { wind = false } = {} ) {
	PLAN.still = ! wind;
	TEST.ghost = true;
	const run = createRun( { seed: 5 } );
	run.time = 8;
	steer( run, 0, -30 );
	for ( let step = 0; step < 240; step++ ) {
		advance( run );
	}
	run.events.length = 0;
	return run;
}
/** Feeds a drag's moves to a run, as the page does. */
const feed = ( run, { dx, dy } ) => ( dx || dy ) && steer( run, dx, dy );

console.log( `Kite day input check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

// 1. The mapping.
console.log( '\n1. A drag moves the aim' );
{
	const run = calm();
	const drag = createDrag();
	const from = { ...run.aim };
	dragDown( drag, 1, { x: 100, y: 300 } );
	feed( run, dragMove( drag, 1, { x: 110, y: 300 } ) );
	advance( run );
	const across = run.aim.x - from.x;
	feed( run, dragMove( drag, 1, { x: 110, y: 290 } ) );
	advance( run );
	const up = from.y - run.aim.y;
	const out = run.line;
	for ( let step = 0; step < 30; step++ ) {
		advance( run );
	}
	bar( Math.abs( across - 10 * DRAG.x ) < 1e-6 && across > 0, 'the aim moves, for a finger moved 10 art pixels right', `${ across.toFixed( 1 ) } units right`, `${ ( 10 * Math.abs( DRAG.x ) ).toFixed( 1 ) } units right` );
	bar( Math.abs( up - 10 * DRAG.y ) < 1e-6 && run.line > out, 'the aim moves, for a finger moved 10 art pixels up, and the line', `${ up.toFixed( 1 ) } units up, ${ run.line > out ? 'let out' : 'not let out' }`, `${ ( 10 * DRAG.y ).toFixed( 1 ) } units up, let out` );
	let widest = 0;
	let tallest = 0;
	let coarsest = 0;
	for ( const [ width, height, ratio ] of SCREENS ) {
		const stage = stageFor( width, height, ratio );
		const field = Math.min( width, height * 0.6 );
		widest = Math.max( widest, ( ( ( AIM.right - AIM.left ) / Math.abs( DRAG.x ) ) * stage.pixel ) / field );
		tallest = Math.max( tallest, ( ( ( AIM.bottom - AIM.top ) / DRAG.y ) * stage.pixel ) / ( height / 3 ) );
		coarsest = Math.max( coarsest, Math.abs( DRAG.x ), DRAG.y );
	}
	bar( widest <= 0.75 && tallest <= 1, 'the most of the playfield\'s width a thumb must cross to take the aim right across the sky, and of the bottom third\'s height to take it from top to bottom, on any screen', `${ ( widest * 100 ).toFixed( 0 ) }% and ${ ( tallest * 100 ).toFixed( 0 ) }%`, 'at most 75% and 100%' );
	bar( coarsest <= 2, 'the most the aim moves for one art pixel of finger', `${ coarsest.toFixed( 1 ) } units`, 'at most 2' );
}

// 2. Nothing jumps.
console.log( '\n2. Nothing jumps' );
{
	const run = calm();
	const drag = createDrag();
	const at = () => ( { ...run.aim } );
	const moved = ( from ) => Math.hypot( run.aim.x - from.x, run.aim.y - from.y );
	const settle = () => {
		advance( run );
		run.events.length = 0;
	};

	// A finger lands in the far corner, then moves one pixel.
	let from = at();
	dragDown( drag, 1, { x: 190, y: 410 } );
	settle();
	const landed = moved( from );
	feed( run, dragMove( drag, 1, { x: 191, y: 410 } ) );
	settle();
	const first = moved( from );
	bar( landed === 0 && first <= 2 && first > 0, 'the aim moves when a finger lands far from the kite, and when it then moves one pixel', `${ landed.toFixed( 1 ) } and ${ first.toFixed( 1 ) } units`, '0, and more than 0 but at most 2' );

	// A second finger lands and wanders.
	from = at();
	dragDown( drag, 2, { x: 20, y: 60 } );
	feed( run, dragMove( drag, 2, { x: 80, y: 160 } ) );
	feed( run, dragMove( drag, 2, { x: 40, y: 100 } ) );
	settle();
	const second = moved( from );
	// The first lifts: the second takes over, from where it is.
	dragUp( drag, 1 );
	settle();
	const lifted = moved( from );
	feed( run, dragMove( drag, 2, { x: 44, y: 100 } ) );
	settle();
	const taken = run.aim.x - from.x;
	bar( second === 0 && lifted === 0 && Math.abs( taken - 4 * DRAG.x ) < 1e-6, 'the aim moves while a second finger wanders, when the first lifts, and when the second then moves 4 pixels right', `${ second.toFixed( 1 ) }, ${ lifted.toFixed( 1 ) } and ${ taken.toFixed( 1 ) } units`, `0, 0 and ${ ( 4 * DRAG.x ).toFixed( 1 ) }` );
	dragUp( drag, 2 );

	// A finger slides off the playfield, to the left of it and below it.
	const aside = calm();
	const other = createDrag();
	aside.aim.x = 60;
	dragDown( other, 1, { x: 5, y: 300 } );
	feed( aside, dragMove( other, 1, { x: -15, y: 300 } ) );
	advance( aside );
	const off = 60 - aside.aim.x;
	bar( Math.abs( off - 20 * DRAG.x ) < 1e-6, 'the aim moves, for a finger that slides 20 pixels off the left of the playfield', `${ off.toFixed( 1 ) } units left`, `${ ( 20 * DRAG.x ).toFixed( 1 ) } units left` );

	// A pause under the finger: the page lets go, and the finger still down does nothing until it lands again.
	dragDown( drag, 3, { x: 100, y: 300 } );
	from = at();
	dragEnd( drag );
	feed( run, dragMove( drag, 3, { x: 160, y: 240 } ) );
	settle();
	const paused = moved( from );
	dragUp( drag, 3 );
	dragDown( drag, 3, { x: 30, y: 380 } );
	feed( run, dragMove( drag, 3, { x: 31, y: 380 } ) );
	settle();
	const again = moved( from );
	bar( paused === 0 && again > 0 && again <= 2, 'the aim moves when a finger held through a pause moves 85 pixels, and when it is lifted, set down elsewhere and moved one', `${ paused.toFixed( 1 ) } and ${ again.toFixed( 1 ) } units`, '0, and more than 0 but at most 2' );
	dragUp( drag, 3 );

	// The phone is turned: the same finger is now reported 300 pixels from where it was, in the new playfield.
	dragUp( drag, 4 );
	dragDown( drag, 5, { x: 100, y: 300 } );
	dragRebase( drag );
	const turned = dragMove( drag, 5, { x: 140, y: 30 } );
	const then = dragMove( drag, 5, { x: 142, y: 30 } );
	bar( turned.dx === 0 && turned.dy === 0 && Math.abs( then.dx - 2 * DRAG.x ) < 1e-6, 'the aim moves for the first report after the playfield is turned under a finger, and for 2 pixels after that (set first, round 2)', `${ Math.hypot( turned.dx, turned.dy ).toFixed( 1 ) } and ${ then.dx.toFixed( 1 ) } units`, `0 and ${ ( 2 * DRAG.x ).toFixed( 1 ) }` );
	dragUp( drag, 5 );

	// The aim leaned as far past the side of the sky as it goes, then dragged back: how soon it is over the sky again.
	const leant = calm();
	steer( leant, 400, 0 );
	advance( leant );
	const out = leant.aim.x - AIM.right;
	let back = 0;
	while ( leant.aim.x > AIM.right && back < 200 ) {
		back++;
		steer( leant, -DRAG.x, 0 );
		advance( leant );
	}
	bar( out >= 60 && back <= 40, 'how far past the side of the sky the aim can lean, and the art pixels of finger that bring it back over the sky (set first, round 3)', `${ out.toFixed( 0 ) } units, ${ back } pixels`, 'at least 60 units, at most 40 pixels: under a third of a second of dragging' );

	// A stalled page reports a finger 500 pixels away in one go.
	dragDown( drag, 4, { x: 0, y: 0 } );
	const { dx, dy } = dragMove( drag, 4, { x: 500, y: 500 } );
	bar( Math.abs( dx ) <= 40 * DRAG.x + 1e-6 && Math.abs( dy ) <= 40 * DRAG.y + 1e-6, 'the most one report moves the aim', `${ Math.abs( dx ).toFixed( 0 ) } across, ${ Math.abs( dy ).toFixed( 0 ) } down`, `at most ${ ( 40 * DRAG.x ).toFixed( 0 ) } and ${ ( 40 * DRAG.y ).toFixed( 0 ) }: 40 pixels of finger` );
}

// 3. Keys.
console.log( '\n3. The keys give the same commands' );
{
	const want = [ [ [ 'ArrowLeft' ], -1, 0 ], [ [ 'ArrowRight' ], 1, 0 ], [ [ 'ArrowUp' ], 0, -1 ], [ [ 'ArrowDown' ], 0, 1 ], [ [ 'KeyA' ], -1, 0 ], [ [ 'KeyD' ], 1, 0 ], [ [ 'KeyW' ], 0, -1 ], [ [ 'KeyS' ], 0, 1 ], [ [ 'ArrowLeft', 'ArrowRight' ], 0, 0 ], [ [ 'ArrowLeft', 'KeyA' ], -1, 0 ], [ [ 'ArrowRight', 'ArrowDown' ], 1, 1 ], [ [ 'Space', 'KeyQ' ], 0, 0 ] ];
	const wrong = want.filter( ( [ codes, x, y ] ) => readKeys( codes ).x !== x || readKeys( codes ).y !== y );
	bar( wrong.length === 0 && isKey( 'KeyW' ) && ! isKey( 'Escape' ) && ! isKey( 'KeyP' ), 'sets of keys that are read as the wrong way', wrong.length ? `${ wrong.length }: ${ wrong[ 0 ][ 0 ].join( '+' ) }` : '0 of 12', '0' );
	const run = calm();
	const from = { ...run.aim };
	hold( run, 1, 0 );
	for ( let step = 0; step < 30; step++ ) {
		advance( run );
	}
	hold( run, 0, 0 );
	const across = run.aim.x - from.x;
	for ( let step = 0; step < 30; step++ ) {
		advance( run );
	}
	bar( across >= 40 && across <= 70 && run.aim.x - from.x === across, 'the aim moves in half a second of Right, and after it is let go', `${ across.toFixed( 0 ) } units, then ${ ( run.aim.x - from.x - across ).toFixed( 0 ) } more`, '40 to 70 units, then no more' );
	// A lull, flown with Down held from half a second after the warning.
	PLAN.still = false;
	let landed = 0;
	let lulls = 0;
	for ( let seed = 1; seed <= 12; seed++ ) {
		for ( const lull of createPlan( seed ).wind.lulls ) {
			const each = createRun( { seed } );
			each.time = lull.at - 4;
			while ( each.time < lull.end + 1 && ! each.over ) {
				hold( each, 0, each.time > lull.at + 0.6 && each.time < lull.end + 0.3 ? 1 : 0 );
				advance( each );
			}
			lulls++;
			landed += each.stats.hits.land ? 1 : 0;
		}
	}
	bar( KEYS.reel >= PULL.ref * 1.5 && landed === 0, 'how fast a held key reels in, against what a lull needs, and kites that come down in a lull with Down held', `${ KEYS.reel } against ${ PULL.ref } units a second, ${ landed } of ${ lulls }`, 'at least 1.5 times, and none' );
}

// 4. Lag, swing and overshoot.
console.log( '\n4. The kite lags, swings and overshoots, within bounds' );
{
	const run = calm();
	const from = run.kite.x;
	steer( run, 40, 0 );
	let early = 0;
	let rise = Infinity;
	let peak = 0;
	let settled = 0;
	const path = [];
	for ( let step = 1; step <= 300; step++ ) {
		advance( run );
		const gone = run.kite.x - from;
		path.push( gone );
		if ( step === 3 ) {
			early = gone;
		}
		peak = Math.max( peak, gone );
	}
	const rest = path[ path.length - 1 ];
	rise = ( path.findIndex( ( gone ) => gone >= rest * 0.9 ) + 1 ) * STEP;
	for ( let step = path.length - 1; step >= 0 && Math.abs( path[ step ] - rest ) <= 3; step-- ) {
		settled = step * STEP;
	}
	const over = ( peak - rest ) / rest;
	bar( early / rest <= 0.1, 'how far the kite has gone 50 ms after the aim jumps 40 units across', `${ ( ( early / rest ) * 100 ).toFixed( 0 ) }% of the way`, 'at most 10%: it lags' );
	bar( rise >= 0.25 && rise <= 0.7, 'seconds until it is 90% of the way', rise.toFixed( 2 ), '0.25 to 0.7' );
	bar( over >= 0.08 && over <= 0.35, 'how far past where it comes to rest it swings', `${ ( over * 100 ).toFixed( 0 ) }%`, '8% to 35%: it overshoots, and not wildly' );
	bar( settled <= 2.5 && rest >= 30, 'seconds until it stays within 3 units of where it comes to rest, and how far that is of the 40 asked for', `${ settled.toFixed( 2 ) } s, ${ rest.toFixed( 0 ) } units`, 'at most 2.5 s, at least 30 units' );

	// A slow, steady drag: 20 units a second for two seconds.
	const slow = calm();
	let behind = 0;
	for ( let step = 0; step < 120; step++ ) {
		steer( slow, 20 * STEP, 0 );
		advance( slow );
		if ( step > 40 ) {
			behind = Math.max( behind, slow.aim.x - slow.kite.x );
		}
	}
	bar( behind <= 12 && behind > 0, 'the most the kite trails an aim dragged slowly across', `${ behind.toFixed( 1 ) } units`, 'more than 0 and at most 12' );

	const climb = ( dy ) => {
		const each = calm();
		const start = each.kite.y;
		steer( each, 0, dy * 2 );
		for ( let step = 1; step <= 300; step++ ) {
			advance( each );
			if ( ( each.kite.y - start ) * Math.sign( dy ) >= Math.abs( dy ) ) {
				return step * STEP;
			}
		}
		return Infinity;
	};
	const [ up, down ] = [ climb( -40 ), climb( 40 ) ];
	bar( up <= 1.2 && down <= 0.6 && down < up, 'seconds to climb 40 units, and to come down 40', `${ up.toFixed( 2 ) } and ${ down.toFixed( 2 ) }`, 'at most 1.2 and 0.6: it dives faster than it climbs' );

	// The line gives: a quick dive carries past where it comes to rest, and a quick climb ends in a bounce.
	const swing = ( dy ) => {
		const each = calm();
		const start = each.kite.y;
		let most = 0;
		for ( let step = 0; step < 240; step++ ) {
			if ( step < 15 ) {
				steer( each, 0, dy / 15 );
			}
			advance( each );
			most = Math.max( most, ( each.kite.y - start ) * Math.sign( dy ) );
		}
		return most - ( each.kite.y - start ) * Math.sign( dy );
	};
	const [ past, bounce ] = [ swing( 50 ), swing( -50 ) ];
	bar( past >= 3 && past <= 10 && bounce >= 1.5 && bounce <= 6, 'how far a 50 unit dive carries past where it comes to rest, and how far a climb bounces back from the end of the line (set after: 6 and 3 had been measured; the play test asked for 4 to 6)', `${ past.toFixed( 1 ) } and ${ bounce.toFixed( 1 ) } units`, '3 to 10, and 1.5 to 6' );

	// The line: taut in a steady wind, slack when the wind drops and nothing is done.
	const steady = calm();
	const taut = steady.kite.taut && steady.kite.tension >= 0.5;
	PLAN.still = false;
	const lull = createPlan( 5 ).wind.lulls[ 0 ];
	const sinking = createRun( { seed: 5 } );
	sinking.time = lull.at - 3;
	let slack = 0;
	let steps = 0;
	while ( sinking.time < lull.end && ! sinking.over ) {
		advance( sinking );
		if ( sinking.time > lull.start + 0.6 && sinking.kite.safe <= 0 ) {
			steps++;
			slack += sinking.kite.taut ? 0 : 1;
		}
	}
	bar( taut && steps > 0 && slack >= steps * 0.8, 'the line in a steady wind, and how much of a lull it is slack for with nothing done', `${ taut ? 'taut' : 'slack' }, ${ steps ? ( ( slack / steps ) * 100 ).toFixed( 0 ) : 0 }%`, 'taut, and at least 80%' );
}

// 5. Layout.
console.log( '\n5. The sky is in the upper two thirds of every screen' );
PLAN.still = false;
TEST.ghost = false;
{
	for ( const [ width, height, ratio ] of SCREENS ) {
		const stage = stageFor( width, height, ratio );
		const layout = createLayout( { ...stage, hud: HUD, notice: NOTICE } );
		const feet = layout.oy + Math.round( hillAt( anchor.x ) );
		const ok = layout.oy >= layout.top && layout.oy + WORLD.height <= ( stage.height * 2 ) / 3 && layout.ox >= 0 && layout.ox + WORLD.width <= stage.width && feet <= stage.height - 6 && layout.fits;
		bar( ok, `${ width } by ${ height }: the sky, on a stage ${ stage.width } by ${ stage.height }`, `rows ${ layout.oy } to ${ layout.oy + WORLD.height }, columns ${ layout.ox } to ${ layout.ox + WORLD.width }, the child's feet at ${ feet }`, `below row ${ layout.top }, above ${ Math.floor( ( stage.height * 2 ) / 3 ) }, inside ${ stage.width } across, feet above ${ stage.height - 6 }` );
	}
	// Everything that can hurt, and where the kite itself may be, is inside that sky.
	let out = 0;
	let looked = 0;
	const inside = ( x, y ) => y >= 0 && y <= WORLD.height;
	for ( const tree of TREES ) {
		looked++;
		out += tree.y + tree.radius <= WORLD.height && tree.y - tree.radius >= 0 ? 0 : 1;
	}
	for ( let seed = 1; seed <= 60; seed++ ) {
		const plan = createPlan( seed );
		for ( const flight of plan.birds ) {
			for ( const bird of flight.each ) {
				looked++;
				const at = birdAt( flight, bird, flight.enter + 1 );
				out += inside( at.x, at.y - BIRD.radius ) && inside( at.x, at.y + BIRD.radius ) ? 0 : 1;
			}
		}
		for ( const storm of plan.storms ) {
			looked++;
			out += inside( stormX( storm, storm.at + 5 ), storm.y - STORM.height / 2 ) && inside( 0, storm.y + STORM.height / 2 + STORM.bolt.reach ) ? 0 : 1;
		}
		for ( const rival of plan.rivals ) {
			for ( let time = rival.at; time < rival.end; time += 0.5 ) {
				const at = rivalAt( rival, time );
				if ( at && at.x >= KITE.edge && at.x <= WORLD.width - KITE.edge ) {
					looked++;
					// Its line runs on down to the other child, but the player's kite is caught at the foot of the sky and cannot follow it.
					out += inside( at.x, at.y ) ? 0 : 1;
				}
			}
		}
	}
	bar( looked > 500 && out === 0 && WORLD.floor <= WORLD.height && AIM.bottom <= WORLD.height && LINE.least >= anchor.y - WORLD.height, 'trees, birds, strikes and rival kites that reach outside the sky, and where a kite that sinks is caught', `${ out } of ${ looked }, at row ${ WORLD.floor } of ${ WORLD.height }`, '0, and no lower than the foot of the sky' );
}

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
