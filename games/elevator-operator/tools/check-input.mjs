/**
 * Checks the thumb (input.js) and the layout (layout.js) with finger-like
 * movements, and drives the real simulation through them.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/elevator-operator/tools/check-input.mjs
 *
 *   1. A tap is a tap however much the finger lingers, and though it rolls
 *      up to ROLL pixels as it presses. A tap never steers.
 *   2. A drag moves the car by exactly what the thumb moved, slop included,
 *      at any sampling rate, and ends in exactly one release.
 *   3. Letting go anywhere within half a floor of a floor lands on it, and
 *      the doors open: snapping is forgiving.
 *   4. A second finger changes nothing. A cancelled pointer lets go.
 *   5. A finger that lands or moves while play is held does nothing then,
 *      and nothing jumps when play goes on.
 *   6. A drag never waits for the doors: whether they are open, opening or
 *      closing, the car is away within LEAVES seconds of the thumb moving,
 *      and still ends where the thumb let go.
 *   7. Nine floors fit a 320 by 568 phone, every floor is tall enough to
 *      read and to tap, and a tap lands on the floor it was aimed at.
 *
 * --break=slop makes the thumb swallow the first pixels of a drag,
 * --break=snap makes the car need to be let go exactly on a floor,
 * --break=tap brings back the 9 px tap, and --break=gain the old fixed
 * 56 px floor. Each must fail.
 */

import { STEP, CAR, SHIFT, MAX_FLOORS } from '../rules.js';
import { createRun, advance, hold, steer, release, goTo } from '../sim.js';
import { createThumb, THUMB } from '../input.js';
import { createLayout, SIZES } from '../layout.js';

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
if ( args.break && ! [ 'slop', 'snap', 'tap', 'gain' ].includes( args.break ) ) {
	console.error( `Unknown --break=${ args.break }` );
	process.exit( 2 );
}

// How far, in CSS pixels, a thumb may roll while pressing and still be tapping.
const ROLL = 12;
// The longest the car may sit still once the thumb has moved, in seconds.
const LEAVES = 0.1;

if ( args.break === 'tap' ) {
	THUMB.slop = 9;
}

let failures = 0;
const kinds = new Map();
const fail = ( message ) => {
	failures++;
	const kind = message.replace( /-?\d+(\.\d+)?/g, 'N' );
	const seen = kinds.get( kind ) || { count: 0, first: message };
	seen.count++;
	kinds.set( kind, seen );
};

/** A repeatable source of wobble. */
function dice( seed ) {
	let value = seed * 7919;
	return () => {
		value = ( Math.imul( value, 1103515245 ) + 12345 ) | 0;
		return ( ( value >>> 8 ) & 0xffff ) / 0x10000;
	};
}

/** Sends a thumb's commands to a run, as the game does. */
function apply( run, commands, layout ) {
	for ( const command of commands ) {
		if ( command.type === 'steer' ) {
			steer( run, args.break === 'slop' && Math.abs( command.floors ) > 0.2 ? 0 : command.floors );
		} else if ( command.type === 'release' ) {
			if ( args.break === 'snap' && Math.abs( run.car.goal - Math.round( run.car.goal ) ) > 0.05 ) {
				// The broken game: let go off a floor and the car stays between floors.
				continue;
			}
			release( run );
		} else if ( command.type === 'tap' && layout ) {
			const floor = layout.floorAt( command.y / layout.pixel );
			if ( floor >= 0 ) {
				goTo( run, floor );
			}
		}
	}
}

const total = ( commands, type ) => commands.filter( ( command ) => command.type === type );
const sum = ( commands ) => total( commands, 'steer' ).reduce( ( all, command ) => all + command.floors, 0 );

/* 1. Taps. */

let taps = 0;
for ( let seed = 1; seed <= 200; seed++ ) {
	const roll = dice( seed );
	const thumb = createThumb( { perFloor: 48 } );
	const commands = [];
	const x = 100 + roll() * 100;
	const y = 200 + roll() * 300;
	commands.push( ...thumb.down( 1, x, y ) );
	// A finger rolls as it presses, for 60 to 700 ms: up to ROLL pixels from where it landed.
	const samples = 2 + Math.floor( roll() * 40 );
	const lean = roll() * Math.PI * 2;
	const reach = roll() * ROLL;
	for ( let index = 0; index < samples; index++ ) {
		const part = ( index + 1 ) / samples;
		commands.push( ...thumb.move( 1, x + Math.cos( lean ) * reach * part + ( roll() - 0.5 ) * 2, y + Math.sin( lean ) * reach * part + ( roll() - 0.5 ) * 2 ) );
	}
	commands.push( ...thumb.up( 1, x, y ) );
	if ( total( commands, 'tap' ).length !== 1 || total( commands, 'steer' ).length || total( commands, 'release' ).length ) {
		fail( `tap ${ seed }: a wobbling press gave ${ JSON.stringify( commands.map( ( command ) => command.type ) ) }` );
	} else if ( Math.abs( commands[ 0 ].y - y ) > 0.001 ) {
		fail( `tap ${ seed }: the tap was reported ${ Math.abs( commands[ 0 ].y - y ).toFixed( 1 ) } px from where the finger landed` );
	} else {
		taps++;
	}
}

/* 2 and 3. Drags on the real simulation. */

let drags = 0;
let worst = 0;
for ( let seed = 1; seed <= 300; seed++ ) {
	const roll = dice( seed + 1000 );
	const floors = 4 + ( seed % 6 );
	const layout = createLayout( { width: 180, height: 320, top: 30, floors, pixel: 2 } );
	const thumb = createThumb( { perFloor: layout.thumbFloor } );
	const run = createRun( { seed, round: floors - 3 } );
	// Start settled on a floor with the doors open.
	const start = Math.floor( roll() * floors );
	goTo( run, start );
	for ( let step = 0; step < 240; step++ ) {
		advance( run );
	}
	let target = Math.floor( roll() * floors );
	if ( target === start ) {
		target = ( start + 1 ) % floors;
	}
	// Let go up to 0.42 of a floor off, either way.
	const off = ( roll() - 0.5 ) * 0.84;
	const travel = ( target + off - start ) * layout.thumbFloor;
	// From a slow drag sampled at 120 Hz to a flick seen in three events.
	const samples = [ 3, 5, 12, 30, 80 ][ seed % 5 ];
	const duration = [ 0.06, 0.12, 0.25, 0.5, 0.9 ][ seed % 5 ];
	const y0 = 400;
	const all = [];
	const send = ( commands ) => {
		all.push( ...commands );
		apply( run, commands, layout );
	};
	send( thumb.down( 1, 150, y0 ) );
	let done = 0;
	for ( let index = 1; index <= samples; index++ ) {
		const wobble = index === samples ? 0 : ( roll() - 0.5 ) * 3;
		send( thumb.move( 1, 150 + ( roll() - 0.5 ) * 30, y0 - ( travel * index ) / samples + wobble ) );
		for ( ; done < ( duration * index ) / samples; done += STEP ) {
			advance( run );
		}
	}
	const steered = sum( all );
	if ( Math.abs( steered * layout.thumbFloor - travel ) > 0.01 && Math.abs( travel ) >= THUMB.slop ) {
		fail( `drag ${ seed }: the thumb moved ${ travel.toFixed( 1 ) } px and the car was steered ${ ( steered * layout.thumbFloor ).toFixed( 1 ) }` );
	}
	// Hold a moment, as a thumb does, then let go.
	for ( let step = 0; step < 4; step++ ) {
		advance( run );
	}
	send( thumb.up( 1, 150, y0 - travel ) );
	if ( Math.abs( travel ) >= THUMB.slop && total( all, 'release' ).length !== 1 ) {
		fail( `drag ${ seed }: ${ total( all, 'release' ).length } releases for one drag` );
	}
	let steps = 0;
	for ( ; steps < 600 && ! ( run.car.floor === target && run.car.doors === 'open' ); steps++ ) {
		advance( run );
	}
	if ( run.car.floor !== target || run.car.doors !== 'open' ) {
		fail( `drag ${ seed }: let go ${ off.toFixed( 2 ) } floors off floor ${ target }, and the car is at ${ run.car.pos.toFixed( 2 ) } with doors ${ run.car.doors }` );
	} else {
		drags++;
		if ( ! run.riders.some( ( rider ) => rider.type === 'kid' ) ) {
			// A kid aboard stops the car at every floor, which is another matter.
			worst = Math.max( worst, steps * STEP );
		}
	}
}

/* 4. A second finger, and a cancelled one. */

{
	const thumb = createThumb( { perFloor: 40 } );
	const commands = [];
	commands.push( ...thumb.down( 1, 100, 400 ), ...thumb.move( 1, 100, 360 ) );
	commands.push( ...thumb.down( 2, 300, 200 ), ...thumb.move( 2, 300, 500 ), ...thumb.up( 2, 300, 500 ) );
	commands.push( ...thumb.move( 1, 100, 320 ), ...thumb.up( 1, 100, 320 ) );
	if ( Math.abs( sum( commands ) - 2 ) > 1e-9 || total( commands, 'release' ).length !== 1 || total( commands, 'tap' ).length ) {
		fail( `second finger: steered ${ sum( commands ) } floors with ${ total( commands, 'release' ).length } releases and ${ total( commands, 'tap' ).length } taps, should be 2, 1 and 0` );
	}
	// The second finger stays down after the first lifts: it must not take over.
	const other = createThumb( { perFloor: 40 } );
	const more = [ ...other.down( 1, 0, 400 ), ...other.down( 2, 0, 300 ), ...other.move( 1, 0, 300 ), ...other.up( 1, 0, 300 ), ...other.move( 2, 0, 100 ), ...other.up( 2, 0, 100 ) ];
	if ( Math.abs( sum( more ) - 2.5 ) > 1e-9 || total( more, 'release' ).length !== 1 || total( more, 'tap' ).length ) {
		fail( `second finger left down: steered ${ sum( more ) } floors, ${ total( more, 'release' ).length } releases, ${ total( more, 'tap' ).length } taps` );
	}
	const third = createThumb( { perFloor: 40 } );
	const cancelled = [ ...third.down( 1, 0, 400 ), ...third.move( 1, 0, 300 ), ...third.cancel( 1 ), ...third.move( 1, 0, 100 ), ...third.up( 1, 0, 100 ) ];
	if ( total( cancelled, 'release' ).length !== 1 || Math.abs( sum( cancelled ) - 2.5 ) > 1e-9 ) {
		fail( `cancel: ${ total( cancelled, 'release' ).length } releases and ${ sum( cancelled ) } floors after a cancelled drag` );
	}
	// Strays: nothing was down.
	const stray = createThumb();
	const nothing = [ ...stray.move( 9, 0, 0 ), ...stray.up( 9, 0, 0 ), ...stray.cancel( 9 ), ...stray.drop(), ...stray.move( 1, NaN, NaN ) ];
	if ( nothing.length ) {
		fail( `strays: ${ nothing.length } commands from pointers that were never down` );
	}
}

/* 5. A finger that lands while play is held. */

{
	const thumb = createThumb( { perFloor: 40 } );
	const commands = [];
	// Down and dragging a long way during a summary...
	commands.push( ...thumb.down( 1, 100, 500 ), ...thumb.move( 1, 100, 300, false ), ...thumb.move( 1, 100, 200, false ) );
	if ( commands.length ) {
		fail( `held: ${ commands.length } commands while play was held` );
	}
	// ...then play goes on and the same finger moves two floors more.
	commands.push( ...thumb.move( 1, 100, 160 ), ...thumb.move( 1, 100, 120 ), ...thumb.up( 1, 100, 120 ) );
	if ( Math.abs( sum( commands ) - 2 ) > 1e-9 || total( commands, 'release' ).length !== 1 ) {
		fail( `held: after play resumed the car was steered ${ sum( commands ) } floors, should be 2 and no jump` );
	}
	// A pause in the middle of a drag lets go, and the finger is followed on.
	const paused = createThumb( { perFloor: 40 } );
	const during = [ ...paused.down( 1, 0, 400 ), ...paused.move( 1, 0, 360 ), ...paused.drop(), ...paused.move( 1, 0, 300, false ), ...paused.up( 1, 0, 300, false ) ];
	if ( total( during, 'release' ).length !== 1 || total( during, 'tap' ).length || Math.abs( sum( during ) - 1 ) > 1e-9 ) {
		fail( `pause: a drag cut by a pause gave ${ JSON.stringify( during.map( ( command ) => command.type ) ) }` );
	}
}

/* 6. A drag that starts while the doors are open, and one while they close. */

for ( const when of [ 'open', 'closing', 'opening' ] ) {
	const run = createRun( { seed: 5, round: 3 } );
	const layout = createLayout( { width: 195, height: 422, top: 32, floors: run.floors, pixel: 2 } );
	const thumb = createThumb( { perFloor: layout.thumbFloor } );
	goTo( run, 1 );
	for ( let step = 0; step < 600 && run.car.doors !== 'open'; step++ ) {
		advance( run );
	}
	if ( when === 'closing' ) {
		// Sent away and called straight back, so the doors are part shut on a floor.
		goTo( run, 2 );
		for ( let step = 0; step < 3; step++ ) {
			advance( run );
		}
		goTo( run, 1 );
		for ( let step = 0; step < 600 && run.car.floor !== 1; step++ ) {
			advance( run );
		}
	} else if ( when === 'opening' ) {
		goTo( run, 2 );
		for ( let step = 0; step < 600 && ! ( run.car.floor === 2 && run.car.doors === 'opening' ); step++ ) {
			advance( run );
		}
	}
	const from = run.car.floor >= 0 ? run.car.floor : run.car.pos;
	apply( run, thumb.down( 1, 100, 500 ) );
	let moved = 0;
	const start = run.time;
	let left = null;
	for ( let index = 1; index <= 20; index++ ) {
		moved += ( 3 * layout.thumbFloor ) / 20;
		apply( run, thumb.move( 1, 100, 500 - moved ) );
		advance( run );
		if ( left === null && run.car.floor < 0 ) {
			left = run.time - start;
		}
	}
	apply( run, thumb.up( 1, 100, 500 - moved ) );
	const want = Math.round( Math.min( run.floors - 1, from + 3 ) );
	let steps = 0;
	for ( ; steps < 600 && ! ( run.car.floor === want && run.car.doors === 'open' ); steps++ ) {
		advance( run );
		if ( left === null && run.car.floor < 0 ) {
			left = run.time - start;
		}
	}
	if ( run.car.floor !== want ) {
		fail( `doors ${ when }: a drag of 3 floors from ${ from } ended at ${ run.car.pos.toFixed( 2 ) }, not ${ want }` );
	}
	if ( left === null || left > LEAVES ) {
		fail( `doors ${ when }: the car took ${ left === null ? 'forever' : left.toFixed( 2 ) + ' s' } to leave after the thumb moved` );
	}
}

/* 7. Layouts: nine floors on small phones, and taps land where they are aimed. */

// Each phone: the playfield in art pixels, the HUD's share of it, CSS pixels
// per art pixel. Under the HUD the game keeps NEWS_ROW CSS pixels for news.
// A stage is as many whole device pixels to the art pixel as fit, so the
// same phone at another density is another playfield.
const NEWS_ROW = 38;
const HUD = 72;
const PHONES = [ [ 390, 844 ], [ 360, 640 ], [ 320, 568 ] ].flatMap( ( [ wide, tall ] ) =>
	[ 2, 3 ].map( ( density ) => {
		const scale = Math.floor( Math.min( ( wide * density ) / 180, ( tall * density ) / 320 ) );
		const pixel = scale / density;
		return {
			name: `${ wide } by ${ tall } at ${ density }x`,
			width: Math.floor( ( wide * density ) / scale ),
			height: Math.floor( ( tall * density ) / scale ),
			hud: Math.ceil( HUD / pixel ),
			pixel,
		};
	} )
).map( ( phone ) => ( { ...phone, top: phone.hud + Math.ceil( NEWS_ROW / phone.pixel ) } ) );
const sizes = [];
for ( const phone of PHONES ) {
	for ( let floors = 4; floors <= MAX_FLOORS; floors++ ) {
		const layout = createLayout( { ...phone, floors } );
		if ( args.break === 'gain' ) {
			layout.thumbFloor = Math.min( layout.thumbFloor, 56 );
		}
		const label = `${ phone.name }, ${ floors } floors`;
		// The crown of the roof never goes under the HUD, and no floor reaches
		// into the row kept for news. The one case let off is nine floors on
		// a short screen, a debug-only round no session reaches, where the top
		// floor takes a few pixels of that row.
		const roofTop = layout.roofY - layout.roof;
		const ninthOnShort = floors === MAX_FLOORS && phone.height <= 340;
		if ( roofTop < phone.hud && ! ninthOnShort ) {
			fail( `${ label }: the roof reaches ${ phone.hud - roofTop } px under the HUD` );
		} else if ( layout.roofY < phone.top && ! ninthOnShort ) {
			fail( `${ label }: the top floor reaches ${ phone.top - layout.roofY } px into the row kept for news` );
		}
		if ( layout.floorH < SIZES.floorMin ) {
			fail( `${ label }: floors are ${ layout.floorH } px tall, too short to read` );
		}
		// Up to the session's tallest building, a sign never sits over a hat.
		if ( floors <= 8 && layout.floorH < SIZES.floorFull ) {
			fail( `${ label }: floors are ${ layout.floorH } px tall, so signs overlap the people holding them` );
		}
		if ( layout.floorH * phone.pixel < 48 ) {
			fail( `${ label }: a floor is ${ ( layout.floorH * phone.pixel ).toFixed( 1 ) } CSS px tall, under a 48 px touch target` );
		}
		// The queue and the plate fit the wing, and the car's places fit the car.
		if ( layout.queueX( SHIFT.perFloor - 1 ) < layout.left + SIZES.plate - 1 ) {
			fail( `${ label }: the last in a full queue stands at ${ layout.queueX( SHIFT.perFloor - 1 ) }, over the floor's plate` );
		}
		if ( layout.seatX( CAR.capacity - 1 ) + 11 > layout.carX + layout.carW - 1 ) {
			fail( `${ label }: the last place in the car does not fit` );
		}
		// A tap anywhere in a floor's row is that floor; a thumb's width above the roof is the top floor.
		for ( let floor = 0; floor < floors; floor++ ) {
			for ( const part of [ 0.05, 0.5, 0.95 ] ) {
				const y = layout.rowTop( floor ) + layout.floorH * part;
				if ( layout.floorAt( y ) !== floor ) {
					fail( `${ label }: a tap ${ part } of the way down floor ${ floor } gave floor ${ layout.floorAt( y ) }` );
				}
			}
		}
		if ( layout.floorAt( layout.height - 1 ) !== 0 || layout.floorAt( layout.roofY - 4 ) !== floors - 1 ) {
			fail( `${ label }: taps just outside the building miss the nearest floor` );
		}
		// A whole-building drag is within a thumb's reach, and a floor is not a hair's width.
		const span = layout.thumbFloor * ( floors - 1 );
		const floorCss = layout.floorH * phone.pixel;
		if ( span > SIZES.thumbSpan + 0.01 || layout.thumbFloor < 30 ) {
			fail( `${ label }: the thumb travels ${ span.toFixed( 0 ) } px for the building, ${ layout.thumbFloor.toFixed( 0 ) } a floor` );
		}
		// One for one with the thumb whenever the building is within a thumb's reach, and never slower than the thumb.
		if ( layout.thumbFloor > floorCss + 0.01 || ( floorCss * ( floors - 1 ) <= SIZES.thumbSpan && Math.abs( layout.thumbFloor - floorCss ) > 0.01 ) ) {
			fail( `${ label }: a floor is ${ floorCss.toFixed( 0 ) } CSS px and the thumb moves ${ layout.thumbFloor.toFixed( 0 ) } for it, should be one for one` );
		}
		if ( floors <= 5 && phone.width >= 190 && Math.abs( layout.thumbFloor - floorCss ) > 0.01 ) {
			fail( `${ label }: the first two rounds should be one for one on a full-size phone, and the car moves ${ ( floorCss / layout.thumbFloor ).toFixed( 2 ) }x the thumb` );
		}
		if ( floors === MAX_FLOORS ) {
			sizes.push( `${ phone.name }: ${ layout.floorH } px floors (${ ( layout.floorH * phone.pixel ).toFixed( 0 ) } CSS), thumb ${ layout.thumbFloor.toFixed( 0 ) }` );
		}
	}
}

console.log( `Elevator Operator input${ args.break ? `, with --break=${ args.break }` : '' }` );
console.log( `  taps: ${ taps } of 200 wobbling presses were one tap each` );
console.log( `  drags: ${ drags } of 300 landed on the floor aimed at from up to 0.42 of a floor off; the slowest arrival took ${ worst.toFixed( 2 ) } s after letting go` );
console.log( `  nine floors: ${ sizes.join( '; ' ) }` );
console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } failures of ${ kinds.size } kinds` );
	for ( const [ kind, seen ] of [ ...kinds ].sort( ( a, b ) => b[ 1 ].count - a[ 1 ].count ) ) {
		console.log( `  ${ String( seen.count ).padStart( 4 ) } x  ${ kind }` );
		console.log( `          first: ${ seen.first }` );
	}
	process.exit( 1 );
}
console.log( 'All checks passed.' );
