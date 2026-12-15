/**
 * Checks, without a browser, that a thumb can play Frog clock on the
 * screens of real phones: that the clock fits, that every fly has room
 * for a finger, and that a tap or a key does what it should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/frog-clock/tools/check-input.mjs
 *
 * It lays the clock out as the page does (layout.js), reads taps and keys
 * as the page does (input.js) and plays them into the real simulation.
 *
 *   1. On every screen the clock is inside the playfield, below the HUD
 *      and the line of coaching, and the slice of the ring that belongs to
 *      one fly is at least 48 CSS pixels wide on every upright phone from
 *      320 by 568 up.
 *   2. A tap is read by its direction alone: on the fly, half way in to
 *      the frog, or out past the rim, it is the same flick.
 *   3. A tap on the frog or up in the HUD is not a flick.
 *   4. A finger put on a fly, at a moment a flick gets through, catches
 *      that fly, on every screen, the dragonfly by tapping where it is
 *      going. A finger a third of the way to the next fly still gets the
 *      one it is nearest.
 *   5. Keys: the arrows move the aim round the face, clockwise for Right
 *      and Down, through every fly and back to the first; Space, Enter and
 *      F flick; a flick from the keys leads a dragonfly and catches it.
 *   6. A tap as the tongue is nearly home is kept and fired when it is; an
 *      earlier one, and one made while the frog is dazed, is dropped. A
 *      tap on a fly that is still flying in is kept until it lands, and
 *      catches it. The second tap of a double tap on a fly is let go: no
 *      flick at the empty place, no miss, whether it comes as the tongue
 *      is on its way home or in the half second after; a second tap on
 *      another fly is still fired.
 *
 * To see that the check can fail, break it on purpose. Each must end with
 * the failure named and exit code 1:
 *
 *   --break=small     the clock is drawn half as wide                    (1)
 *   --break=low       the clock hangs off the foot of the screen         (1)
 *   --break=skew      every tap is read 14 degrees further round         (2, 4)
 *   --break=mirror    every tap is read mirrored                         (2, 4)
 *   --break=frogtap   a tap on the frog is a flick                       (3)
 *   --break=hudtap    a tap in the HUD is a flick                        (3)
 *   --break=nosnap    the tongue goes to the finger, not the fly         (4)
 *   --break=sidetrack a tap that leads a dragonfly is pulled to a fly nearby (4, 5)
 *   --break=lure      a careless tap beside a wasp is drawn onto it      (4)
 *   --break=backward  Right moves the aim anticlockwise                  (5)
 *   --break=deaf      Space does nothing                                 (5)
 *   --break=nolead    a flick from the keys goes where the dragonfly is  (5)
 *   --break=nobuffer  a tap as the tongue comes home is dropped          (6)
 *   --break=hoard     a tap at any moment of a flick is kept             (6)
 *   --break=echo      the second tap of a double tap is flicked at nothing (6)
 *   --break=hasty     a tap on a fly still flying in goes out at once    (6)
 *   --break=undazed   a pinch does not daze the frog                     (6)
 */

import { TAU, DEG, SESSION, ROUND, FACE, HANDS, TONGUE, FLICK, SNAP, APART, blockAngle, wrap } from '../rules.js';
import { createRun, advance, fire, look } from '../sim.js';
import { shotLands, aimAt, flyAngle } from '../plan.js';
import { handAngles } from '../clock.js';
import { createLayout, stageFor, onFace, NOTICE, FIT } from '../layout.js';
import { readTap, readKey, nextAim, aimAngle, keyFlick, applyTap, SLIP, KEYS } from '../input.js';

const MODES = [ 'echo', 'hasty', 'undazed', 'sidetrack', 'lure', 'small', 'low', 'skew', 'mirror', 'frogtap', 'hudtap', 'nosnap', 'backward', 'deaf', 'nolead', 'nobuffer', 'hoard' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( 'break' in args && ! MODES.includes( args.break ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
( {
	small: () => Object.assign( FIT, { widest: 50, thumb: 0 } ),
	low: () => ( FIT.above = 4 ),
	skew: () => ( SLIP.turn = 14 * DEG ),
	mirror: () => ( SLIP.mirror = true ),
	frogtap: () => ( SLIP.frog = 0 ),
	hudtap: () => ( SLIP.hud = false ),
	backward: () => ( SLIP.way = -1 ),
	deaf: () => delete KEYS.Space,
	nolead: () => ( SLIP.lead = -1 ),
	nobuffer: () => ( TONGUE.buffer = 0 ),
	hoard: () => ( TONGUE.buffer = FLICK ),
	undazed: () => ( TONGUE.daze = 0 ),
}[ sabotage ] || ( () => {} ) )();
// The simulation's own break: the tongue goes where the tap was, however near a fly.
const broken = [ 'nosnap', 'sidetrack', 'lure', 'hasty', 'echo' ].includes( sabotage ) ? sabotage : '';

let failures = 0;
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( args.bars ) {
		console.log( `#bar\t${ ok ? 'ok' : 'FAIL' }\t${ label.replace( /\d+(\.\d+)?/g, '#' ) }` );
	}
	failures += ok ? 0 : 1;
};

// The most ticks a session can run, and a second over, by its own clock or by the steps a search loops it over.
const LIMIT = SESSION.rounds * ROUND + 60;
const steps = new WeakMap();
/**
 * Whether a search has looped a run past the longest a session can be: call it once a step. If it has, that is a
 * failed bar, naming the run and the search, so that a run whose clock stops cannot keep the check going forever.
 *
 * @param {Object} run
 * @param {string} what Which search.
 * @return {boolean}
 */
function hung( run, what ) {
	const step = ( steps.get( run ) || 0 ) + 1;
	steps.set( run, step );
	if ( run.tick <= LIMIT && step <= LIMIT ) {
		return false;
	}
	bar( false, 'a search over a session that never ends', `seed ${ run.seed }, ${ what }, tick ${ run.tick }, in its ${ run.phase }`, `over within ${ LIMIT } ticks` );
	return true;
}

// The screens: four upright phones, the smallest of them again at one device pixel to the CSS pixel, a small old one,
// two phones on their sides, a tablet and a desktop window. Width, height, device pixels to a CSS pixel.
const SCREENS = [ [ 390, 844, 3 ], [ 320, 568, 2 ], [ 320, 568, 1 ], [ 360, 640, 3 ], [ 430, 932, 3 ], [ 320, 480, 2 ], [ 844, 390, 3 ], [ 568, 320, 2 ], [ 768, 1024, 2 ], [ 1280, 800, 1 ] ];
// The tallest the page's HUD is, in CSS pixels: check-browser.mjs measures the real one against this.
const HUD = 66;
const layouts = SCREENS.map( ( [ width, height, ratio ] ) => ( { width, height, layout: createLayout( { ...stageFor( width, height, ratio ), hud: HUD, notice: NOTICE, foot: 0 } ) } ) );
const upright = ( screen ) => screen.height >= 568 && screen.height > screen.width;
// What a thumb needs of the ring on an upright phone, in CSS pixels: the check's own, not the game's.
const THUMB = 48;

console.log( `Frog clock input check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

// 1. The clock fits, and a fly has room for a finger.
console.log( '\n1. The clock fits every screen' );
{
	let out = 0;
	let worst = '';
	let narrow = Infinity;
	let lying = Infinity;
	for ( const screen of layouts ) {
		const { layout } = screen;
		const fits = layout.face.x >= 0 && layout.face.x + layout.face.width <= layout.width && layout.face.y >= layout.top && layout.face.y + layout.face.height <= layout.bottom + 1;
		if ( ! fits ) {
			out++;
			worst ||= `${ screen.width } by ${ screen.height }`;
		}
		if ( upright( screen ) ) {
			narrow = Math.min( narrow, layout.target() );
		} else {
			lying = Math.min( lying, layout.target() );
		}
	}
	bar( out === 0, 'screens on which the clock is not inside the playfield, below the HUD and the coaching', `${ out } of ${ layouts.length }${ worst ? ` (${ worst })` : '' }`, '0' );
	bar( narrow >= THUMB && lying >= 28, 'the narrowest slice of the ring one fly has, on an upright phone of 320 by 568 or more, and on a short or sideways screen', `${ narrow.toFixed( 0 ) } and ${ lying.toFixed( 0 ) } CSS px`, `at least ${ THUMB }, and at least 28` );
}

// 2. A tap is its direction.
console.log( '\n2. A tap is read by its direction' );
{
	let off = 0;
	let taps = 0;
	for ( const { layout } of layouts ) {
		for ( let step = 0; step < 36; step++ ) {
			const angle = ( ( step + 0.3 ) * TAU ) / 36;
			for ( const reach of [ 40, FACE.ring, 112 ] ) {
				const read = readTap( layout.point( angle, reach ), layout );
				taps++;
				off = Math.max( off, read.type === 'fire' ? Math.abs( wrap( read.angle - angle ) ) : Math.PI );
			}
		}
	}
	bar( off < 0.01 * DEG, 'the most a tap is read off its direction, on a fly, half way in and out past the rim', `${ ( off / DEG ).toFixed( 2 ) } degrees over ${ taps } taps`, 'under 0.01' );
}

// 3. Not a flick.
console.log( '\n3. The frog and the HUD are not flicked at' );
{
	let frog = 0;
	let hud = 0;
	for ( const { layout } of layouts ) {
		for ( let step = 0; step < 12; step++ ) {
			frog += readTap( layout.point( ( step * TAU ) / 12, FACE.pad - 3 ), layout ).type === 'fire' ? 1 : 0;
			hud += readTap( { x: ( ( step + 0.5 ) * layout.width ) / 12, y: layout.top - 1 }, layout ).type === 'fire' ? 1 : 0;
		}
	}
	bar( frog === 0, 'taps on the lily pad that are read as a flick', frog, '0' );
	bar( hud === 0, 'taps in the HUD and the coaching above the clock that are read as a flick', hud, '0' );
}

/** A finger set down on the screen where this angle is on the ring, in whole CSS pixels as a phone reports it. */
function finger( run, layout, angle ) {
	const at = layout.point( angle, FACE.ring );
	const css = { x: Math.round( at.x * layout.pixel ), y: Math.round( at.y * layout.pixel ) };
	return applyTap( run, readTap( { x: css.x / layout.pixel, y: css.y / layout.pixel }, layout ) );
}

/** Whether a flick at this angle, begun now, stays a degree clear of every hand: a finger is a pixel or so out, and that must not be what decides it. */
function roomy( run, angle ) {
	for ( let tick = run.tick; tick <= run.tick + FLICK; tick += 0.25 ) {
		if ( handAngles( run.clock, tick ).some( ( hand, index ) => Math.abs( wrap( hand - angle ) ) < blockAngle( HANDS[ index ] ) + DEG ) ) {
			return false;
		}
	}
	return true;
}

// 4. A finger on a fly catches it.
console.log( '\n4. A finger on a fly catches that fly' );
{
	let taps = 0;
	let wrong = 0;
	let dragons = 0;
	let worst = '';
	for ( const [ index, screen ] of layouts.entries() ) {
		const run = createRun( { seed: 20 + index, sabotage: broken } );
		let aimed = null;
		while ( run.phase !== 'over' && ! hung( run, 'fingers on flies' ) ) {
			if ( ! run.tongue && run.daze <= 0 ) {
				// A dragonfly is led once it has set off: while it flies in it is tapped where it is, like anything else.
				const fly = run.flies.find( ( each ) => each.type !== 'wasp' && ! ( each.speed && each.land > run.tick ) && shotLands( run.clock, each, run.tick ) && roomy( run, aimAt( each, run.tick ) ) );
				if ( fly ) {
					// Half the time dead on it, half the time a third of the way to where the next fly could be.
					const slip = fly.speed ? 0 : ( taps % 2 ) * ( taps % 4 === 1 ? 1 : -1 ) * ( APART / 3 );
					finger( run, screen.layout, aimAt( fly, run.tick ) + slip );
					aimed = fly;
					taps++;
					dragons += fly.speed ? 1 : 0;
				}
			}
			advance( run );
			if ( aimed && ! run.tongue ) {
				if ( ! run.log.some( ( line ) => line.id === aimed.id && line.fate === 'caught' ) ) {
					wrong++;
					worst ||= `${ screen.width } by ${ screen.height }, a ${ aimed.type } at ${ ( run.tick / 60 ).toFixed( 1 ) } s`;
				}
				aimed = null;
			}
			run.events.length = 0;
		}
	}
	bar( taps > 1000 && dragons > 20 && wrong === 0, 'fingers put on a fly at a moment a flick gets through with a degree to spare, half of them a third of the way to the next, that do not catch it', `${ wrong } of ${ taps }, ${ dragons } of them dragonflies${ worst ? ` (${ worst })` : '' }`, '0' );
}

// A careless tap beside a wasp, nearer the wasp than anything, is not drawn onto it; a tap on the wasp is stung.
{
	const beside = ( off ) => {
		const run = createRun( { seed: 41, sabotage: broken } );
		while ( run.phase !== 'over' && ! hung( run, 'a tap beside a wasp' ) ) {
			const wasp = run.flies.find( ( fly ) => fly.type === 'wasp' && fly.land <= run.tick );
			if ( wasp && roomy( run, wasp.angle + off ) && run.flies.every( ( fly ) => fly === wasp || Math.abs( wrap( flyAngle( fly, run.tick ) - wasp.angle - off ) ) > SNAP + 12 * DEG ) ) {
				fire( run, wasp.angle + off );
				for ( let tick = 0; tick < FLICK; tick++ ) {
					advance( run );
				}
				return run.stings;
			}
			advance( run );
		}
		return -1;
	};
	const [ near, on ] = [ beside( SNAP - 2 * DEG ), beside( 2 * DEG ) ];
	bar( near === 0 && on === 1, `stings from a tap ${ ( SNAP / DEG - 2 ).toFixed( 0 ) } degrees to one side of a wasp, and from one on it`, `${ near } and ${ on }`, '0 and 1: only a tap on the wasp eats it' );
}

// 5. Keys.
console.log( '\n5. The keyboard' );
{
	const flies = [ 300, 10, 200, 100 ].map( ( degrees, id ) => ( { id, angle: degrees * DEG } ) );
	const walk = ( code ) => {
		const order = [];
		let aim = -1;
		for ( let press = 0; press < 5; press++ ) {
			const key = readKey( code );
			aim = key.type === 'aim' ? nextAim( flies, aim, key.step ) : aim;
			order.push( aim < 0 ? '-' : flies[ aim ].angle / DEG );
		}
		return order.map( ( angle ) => ( angle === '-' ? angle : Math.round( angle ) ) ).join( ' ' );
	};
	bar( walk( 'ArrowRight' ) === '10 100 200 300 10' && walk( 'ArrowDown' ) === '10 100 200 300 10' && walk( 'ArrowLeft' ) === '300 200 100 10 300' && walk( 'ArrowUp' ) === '300 200 100 10 300', 'where the aim goes for five presses of Right and of Left, with flies at 10, 100, 200 and 300 degrees', `${ walk( 'ArrowRight' ) }; ${ walk( 'ArrowLeft' ) }`, 'clockwise through each and round again; and the other way' );
	const flicks = [ 'Space', 'Enter', 'NumpadEnter', 'KeyF' ].filter( ( code ) => readKey( code ).type === 'flick' );
	const idle = [ 'KeyA', 'Tab', 'Escape', 'KeyP' ].filter( ( code ) => readKey( code ).type === 'none' );
	bar( flicks.length === 4 && idle.length === 4 && nextAim( [], -1, 1 ) === -1, 'keys that flick, of Space, Enter, the other Enter and F, and keys that do nothing, of A, Tab, Escape and P', `${ flicks.length } and ${ idle.length }`, '4 and 4' );

	// A flick from the keys at every dragonfly, at a moment a flick gets through: as the page does it, Right until
	// the aim is on the dragonfly, then Space.
	let tried = 0;
	let caught = 0;
	let led = 0;
	for ( let seed = 30; seed < 36; seed++ ) {
		const run = createRun( { seed, sabotage: broken } );
		let aimed = null;
		while ( run.phase !== 'over' && ! hung( run, 'keys on dragonflies' ) ) {
			const flies = look( run ).flies;
			const seen = flies.find( ( fly ) => fly.type === 'dragon' && fly.landed );
			const real = seen && run.flies.find( ( fly ) => fly.id === seen.id );
			if ( real && ! run.tongue && shotLands( run.clock, real, run.tick ) && roomy( run, aimAt( real, run.tick ) ) ) {
				let aim = -1;
				for ( let press = 0; press <= flies.length && aim !== seen.id; press++ ) {
					const key = readKey( 'ArrowRight' );
					aim = key.type === 'aim' ? nextAim( flies, aim, key.step ) : aim;
				}
				const key = readKey( 'Space' );
				const asked = key.type === 'flick' ? keyFlick( flies, aim ) : key;
				led += asked.type === 'fire' && asked.angle === aimAngle( seen ) ? 1 : 0;
				applyTap( run, asked );
				aimed = real;
				tried++;
			}
			advance( run );
			if ( aimed && ! run.tongue ) {
				caught += run.log.some( ( line ) => line.id === aimed.id && line.fate === 'caught' ) ? 1 : 0;
				aimed = null;
			}
			run.events.length = 0;
		}
	}
	bar( tried >= 20 && caught === tried && led === tried, 'dragonflies caught by a flick from Space, the aim walked onto them with Right, of those aimed at when a flick gets through, and flicks that went where the game leads them', `${ caught } of ${ tried }, ${ led }`, 'all of them, each way: a key cannot lead, so the game does' );
}

// 6. A tap as the tongue comes home.
console.log( '\n6. A tap while the tongue is out' );
{
	const start = () => {
		const run = createRun( { seed: 3 } );
		for ( let tick = 0; tick < 40; tick++ ) {
			advance( run );
		}
		return run;
	};
	// Away from the hour hand, where nothing is in the way for a while.
	const clear = ( run ) => {
		const hands = handAngles( run.clock, run.tick );
		for ( let step = 0; step < 72; step++ ) {
			const angle = ( step * TAU ) / 72;
			if ( hands.every( ( hand ) => Math.abs( wrap( hand - angle ) ) > 50 * DEG ) && ! run.flies.some( ( fly ) => Math.abs( wrap( fly.angle - angle ) ) < 30 * DEG ) ) {
				return angle;
			}
		}
		return 0;
	};
	const during = ( age ) => {
		const run = start();
		const angle = clear( run );
		fire( run, angle );
		for ( let tick = 0; tick < age; tick++ ) {
			advance( run );
		}
		// A little further round, so that it is a tap of its own and not the second of a double tap.
		const said = fire( run, angle + 14 * DEG );
		for ( let tick = 0; tick < FLICK * 3; tick++ ) {
			advance( run );
		}
		return `${ said } ${ run.shots }`;
	};
	const early = during( 4 );
	const late = during( FLICK - 3 );
	bar( early === 'busy 1' && late === 'queued 2', `a second tap 4 ticks into a flick, and one ${ FLICK - 3 } ticks into it: what is made of it, and the flicks there have been a moment later`, `${ early }; ${ late }`, 'busy 1; queued 2: only a tap as the tongue comes home is kept' );

	const run = start();
	fire( run, handAngles( run.clock, run.tick )[ 0 ] );
	for ( let tick = 0; tick < 4; tick++ ) {
		advance( run );
	}
	const said = fire( run, clear( run ) );
	for ( let tick = 0; tick < 120; tick++ ) {
		advance( run );
	}
	bar( run.pinches === 1 && said === 'dazed' && run.shots === 1, 'a tap while the frog is dazed by a pinch: what is made of it, and the flicks there have been two seconds later', `${ said } ${ run.shots }`, 'dazed 1: it is dropped' );
	// A finger on the first fly of a session the moment it is seen, a quarter of a second before it lands.
	let flying = 0;
	let had = 0;
	let wasted = 0;
	// Flicks begun so soon that the tip would be at the ring before the fly is; and seeds on which no fly came.
	let soon = 0;
	const flyless = [];
	for ( let seed = 50; seed < 80; seed++ ) {
		const trial = createRun( { seed, sabotage: broken } );
		while ( ! trial.flies.length && trial.phase !== 'over' && trial.tick < ROUND && ! hung( trial, 'waiting for the first fly' ) ) {
			advance( trial );
		}
		if ( ! trial.flies.length ) {
			flyless.push( seed );
			continue;
		}
		const fly = trial.flies[ 0 ];
		flying += fly.land > trial.tick + TONGUE.extend ? 1 : 0;
		finger( trial, layouts[ seed % layouts.length ].layout, fly.angle );
		let began = trial.tongue ? trial.tongue.from : null;
		for ( let tick = 0; tick < 40; tick++ ) {
			advance( trial );
			began ??= trial.tongue ? trial.tongue.from : null;
		}
		soon += began !== null && began + TONGUE.extend < fly.land ? 1 : 0;
		had += trial.log.some( ( line ) => line.id === fly.id && line.fate === 'caught' ) ? 1 : 0;
		wasted += trial.misses;
	}
	bar( flying === 30 && had === 30 && wasted === 0 && soon === 0, 'first flies of a session caught by a finger put on them as they fly in, flicks that find nothing, and flicks begun too soon to meet the fly as it lands', `${ had } of ${ flying }, ${ wasted }, ${ soon }${ flyless.length ? ` (no fly came on seed ${ flyless.join( ', ' ) })` : '' }`, 'all 30, 0, 0: the tongue waits for the fly to land' );
	// A double tap on a fly, the second tap as the tongue comes home with it; and the same with the second tap on another fly.
	const twice = ( other, after = FLICK - 3 ) => {
		for ( let seed = 60; seed < 90; seed++ ) {
			const trial = createRun( { seed, sabotage: broken } );
			while ( trial.phase !== 'over' && trial.round === 0 && ! hung( trial, 'a double tap' ) ) {
				const sitting = trial.flies.filter( ( fly ) => fly.type === 'house' && fly.land <= trial.tick && fly.leave > trial.tick + 60 && shotLands( trial.clock, fly, trial.tick ) && shotLands( trial.clock, fly, trial.tick + FLICK ) && roomy( trial, fly.angle ) );
				if ( sitting.length >= 2 ) {
					fire( trial, sitting[ 0 ].angle );
					for ( let tick = 0; tick < after; tick++ ) {
						advance( trial );
					}
					const said = fire( trial, ( other ? sitting[ 1 ] : sitting[ 0 ] ).angle + 2 * DEG );
					for ( let tick = 0; tick < FLICK * 2; tick++ ) {
						advance( trial );
					}
					// A second tap on another fly is meant for that fly: it has to be the one caught.
					const second = other ? `, the other ${ trial.log.some( ( line ) => line.id === sitting[ 1 ].id && line.fate === 'caught' ) ? 'caught' : 'not caught' }` : '';
					return `${ said }, ${ trial.shots } ${ trial.shots === 1 ? 'flick' : 'flicks' }, ${ trial.misses } missed, a row of ${ trial.combo }${ second }`;
				}
				advance( trial );
			}
		}
		return 'never tried';
	};
	const [ same, another ] = [ twice( false ), twice( true ) ];
	// And a slower double tap: the second tap a third of a second after the first, once the tongue is home.
	const [ slow, slowOther, overdue ] = [ twice( false, 20 ), twice( true, 20 ), twice( false, 70 ) ];
	bar( slow === 'spent, 1 flick, 0 missed, a row of 1' && /^fired, 2 flicks, 0 missed, a row of [12], the other caught$/.test( slowOther ) && /^fired, 2 flicks, 1 missed/.test( overdue ), 'a second tap a third of a second after the first, the tongue home with the fly: on the same place, and on another fly; and one on the same place over a second later', `${ slow }; ${ slowOther }; ${ overdue }`, 'on the same place it is let go; on another fly it is fired and catches that fly; over a second later it is a flick like any other' );
	bar( same === 'queued, 1 flick, 0 missed, a row of 1' && /^queued, 2 flicks, 0 missed, a row of [12], the other caught$/.test( another ), 'a second tap as the tongue comes home with a fly: on the same fly, and on another', `${ same }; ${ another }`, 'on the same fly it is let go: 1 flick, nothing missed, the row kept; on another it is fired and catches that fly' );
	// A point on the screen is where the layout says it is.
	const { layout } = layouts[ 0 ];
	const back = onFace( layout, layout.point( 123 * DEG, 70 ) );
	bar( Math.abs( back.angle - 123 * DEG ) < 1e-9 && Math.abs( back.reach - 70 ) < 1e-9 && TONGUE.buffer > 0 && TONGUE.buffer < FLICK, 'a place on the face, put on the screen and read back, and the ticks of a flick in which a tap is kept', `${ ( back.angle / DEG ).toFixed( 1 ) } degrees, ${ back.reach.toFixed( 1 ) } out; ${ TONGUE.buffer } of ${ FLICK }`, '123.0 degrees, 70.0 out; some but not all' );
}

console.log( '' );
// For check-breaks.mjs: the check got to its end, so its bars are all there is to it.
if ( args.bars ) {
	console.log( '#done' );
}
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
