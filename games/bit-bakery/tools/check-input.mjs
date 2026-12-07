/**
 * Checks the taps of Bit bakery (input.js, layout.js) and what the
 * simulation makes of them (sim.js), on the layouts of real screens.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/bit-bakery/tools/check-input.mjs
 *
 *   1. Targets. On every screen, with six bakes on the shelf and with
 *      eight, every cell of the shelf, the box and the bell is at least 48
 *      CSS pixels each way, wholly on the screen, and no two overlap: there
 *      is a strip of at least 4 CSS pixels between any two cells that
 *      belongs to neither. When the shelf grows from six to eight, each
 *      of the six stays in its column and row, left of the new ones.
 *   2. Nothing that is tapped sits under anything that is read: the widest
 *      bubble and the customer are clear of the box, the bell and the
 *      shelf, the bubble is below the rows kept for coaching, and seven
 *      slots fit inside the box. After a wrong box the right order sits
 *      directly above the slots, each pastry over its own, no wider than
 *      they are, and covers nothing of the customer. Every one of the
 *      cast shows at least 24 art pixels above the counter: a face and
 *      shoulders.
 *   3. Every point of every screen is read as the thing it is on, and as
 *      nothing if it is on nothing. A tap never lands on the wrong cell.
 *   4. What is boxed is what was tapped: through whole shifts, shelf
 *      changes included, a tap on the middle of a cell boxes the bake that
 *      is on the shelf in that cell.
 *   5. Undo always works. Any pastry in the box can be taken back, the
 *      last slot included: a full box waits BEAT.settle, at least 0.9 s,
 *      before it goes, and a tap on the box in that time takes the last
 *      one back and stops the hand over. Patience does not run down while
 *      a full box waits. A wrong tap in any slot, taken back and put
 *      right, still makes the order right: a mis-tap is never fatal.
 *   6. The bell hands over a full box at once, and does nothing to one
 *      that is not full. Left alone, a full box is handed over after
 *      BEAT.settle. A full box takes no more pastries.
 *   7. Taps at the wrong time do no harm. While the customer steps up,
 *      after the box is judged and when the shift is over, nothing
 *      changes. While the bubble is open a tap does not close it or
 *      shorten it and puts nothing in the box, except in its last
 *      BEAT.early seconds, when the tap is kept and counts as the bubble
 *      closes. No tap is ever carried over to the next customer.
 *   8. The keys give the same commands: 1 to 8 for the cells that are on
 *      the shelf and no others, Backspace for the box, B for the bell,
 *      and Enter for the bell only when the box is full.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=rowmajor  a grown shelf is numbered along its rows     (1)
 *   --break=enter     Enter is the bell on any box                 (8)
 *   --break=small     targets may be 30 CSS pixels                 (1)
 *   --break=gutter    cells touch                                  (1)
 *   --break=wide      the shelf is wider than the screen           (1)
 *   --break=cover     the customer stands in front of the counter  (2)
 *   --break=giant     the customer is taller than the shop         (2)
 *   --break=cram      slots are too wide for the box               (2)
 *   --break=askew     the right order is drawn out of line with the box (2)
 *   --break=smother   the right order is laid over the customer    (2)
 *   --break=sunk      short customers stand as low as tall ones    (2)
 *   --break=drift     every tap is read one cell to the right      (3, 4)
 *   --break=count     the page lays out six cells whatever is there (4)
 *   --break=noundo    a full box cannot be undone                  (5)
 *   --break=instant   a full box goes at once                      (5)
 *   --break=tick      patience runs down while a full box waits    (5)
 *   --break=halfbell  the bell hands over whatever is in the box   (6)
 *   --break=overfill  a full box takes another pastry              (6)
 *   --break=eager     a tap closes the bubble                      (7)
 *   --break=deaf      a tap just before the bubble closes is lost  (7)
 *   --break=buffer    taps between customers are kept for the next (7)
 *   --break=keys      the digit keys are one out                   (8)
 */

import { STEP, BEAT, PASTRIES, STARTERS, ORDER, SHIFT } from '../rules.js';
import { createRun, advance, pick, undo, bell, look } from '../sim.js';
import { createLayout, stageFor, spot, shows, TOUCH, GRID, FIGURE, TICKET, NOTICE } from '../layout.js';
import { FIGURE_ART } from '../sprites.js';
import { readTap, readKey, applyTap, targets, SLIP, ENTER } from '../input.js';

const MODES = [ 'smother', 'sunk', 'askew', 'rowmajor', 'enter', 'small', 'gutter', 'wide', 'cover', 'giant', 'cram', 'deaf', 'drift', 'count', 'noundo', 'instant', 'tick', 'halfbell', 'overfill', 'eager', 'buffer', 'keys' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const mode = args.break || '';
if ( mode && ! MODES.includes( mode ) ) {
	console.error( `Unknown --break=${ mode }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
// The rules the simulation can break itself.
const sabotage = [ 'noundo', 'tick', 'halfbell', 'overfill', 'eager', 'buffer' ].includes( mode ) ? mode : '';
// What a thumb needs, as the game ships it: the bars below do not move with the sabotage.
const LEAST = 48;
const GUTTER = 4;
if ( mode === 'small' ) {
	TOUCH.least = 30;
}
if ( mode === 'gutter' ) {
	TOUCH.gutter = 0;
}
if ( mode === 'smother' ) {
	TICKET.lift = 20;
}
if ( mode === 'sunk' ) {
	FIGURE.least = 0;
}
if ( mode === 'askew' ) {
	TICKET.askew = 5;
}
if ( mode === 'rowmajor' ) {
	GRID.rowMajor = true;
}
if ( mode === 'enter' ) {
	ENTER.always = true;
}
if ( mode === 'wide' ) {
	TOUCH.margin = -24;
}
if ( mode === 'giant' ) {
	FIGURE.height = 200;
}
// How close to the end of the bubble a tap is kept, as the game ships it.
const EARLY = BEAT.early;
if ( mode === 'deaf' ) {
	BEAT.early = 0;
}
if ( mode === 'cover' ) {
	FIGURE.height = -20;
}
if ( mode === 'drift' ) {
	SLIP.cells = 1;
}
if ( mode === 'instant' ) {
	BEAT.settle = 0;
}

// Window sizes in CSS pixels and the device's pixel ratio; the HUD is taken to be this tall, which the browser check measures.
const SCREENS = [
	[ 390, 844, 3 ],
	[ 320, 568, 2 ],
	[ 360, 640, 3 ],
	[ 430, 932, 3 ],
	[ 320, 480, 2 ],
	[ 844, 390, 3 ],
	[ 1280, 800, 1 ],
];
const HUD = 66;
const layouts = SCREENS.map( ( [ width, height, ratio ] ) => ( { name: `${ width } by ${ height }`, layout: createLayout( { ...stageFor( width, height, ratio ), hud: HUD, notice: NOTICE } ) } ) );

let failures = 0;
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	failures += ok ? 0 : 1;
};
const meet = ( a, b, apart = 0 ) => a.x < b.x + b.width + apart && b.x < a.x + a.width + apart && a.y < b.y + b.height + apart && b.y < a.y + a.height + apart;
const within = ( rect, layout ) => rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= layout.width && rect.y + rect.height <= layout.height;
const middle = ( rect ) => ( { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } );
const frozen = ( run ) => JSON.stringify( { ...run, events: null, random: null, time: null, clock: null, customer: { ...run.customer, left: null } } );

console.log( `Bit bakery input check${ mode ? `, with --break=${ mode }` : '' }` );

console.log( '\n1. Targets' );
{
	let smallest = Infinity;
	let where = '';
	let closest = Infinity;
	let outside = 0;
	let overlaps = 0;
	let count = 0;
	for ( const { name, layout } of layouts ) {
		for ( const bakes of [ STARTERS, PASTRIES.length ] ) {
			const list = targets( layout, bakes );
			for ( const each of list ) {
				count++;
				const size = Math.min( each.rect.width, each.rect.height ) * layout.pixel;
				if ( size < smallest ) {
					smallest = size;
					where = `${ each.type }${ each.cell ?? '' } on ${ name } with ${ bakes } bakes`;
				}
				outside += within( each.rect, layout ) ? 0 : 1;
				for ( const other of list ) {
					if ( other === each ) {
						continue;
					}
					overlaps += meet( each.rect, other.rect ) ? 1 : 0;
					if ( each.type === 'pick' && other.type === 'pick' ) {
						const apart = Math.max( each.rect.x - other.rect.x - other.rect.width, other.rect.x - each.rect.x - each.rect.width, each.rect.y - other.rect.y - other.rect.height, other.rect.y - each.rect.y - each.rect.height );
						closest = Math.min( closest, apart * layout.pixel );
					}
				}
			}
		}
	}
	bar( smallest >= LEAST, 'smallest target', `${ smallest.toFixed( 1 ) } CSS px (${ where })`, `at least ${ LEAST }` );
	bar( outside === 0 && overlaps === 0, 'targets off the screen, and pairs that overlap', `${ outside } and ${ overlaps / 2 } of ${ count }`, '0' );
	// The six bakes the shelf starts with, when it grows to eight.
	let shifted = 0;
	let leftmost = 0;
	for ( const { layout } of layouts ) {
		const before = layout.cells( STARTERS );
		const after = layout.cells( PASTRIES.length );
		for ( let cell = 0; cell < STARTERS; cell++ ) {
			const was = spot( cell, STARTERS );
			const now = spot( cell, PASTRIES.length );
			shifted += was.column === now.column && was.row === now.row && Math.abs( after[ cell ].y - before[ cell ].y ) < 0.01 ? 0 : 1;
		}
		leftmost += after.slice( STARTERS ).every( ( fresh ) => after.slice( 0, STARTERS ).every( ( old ) => fresh.x > old.x ) ) ? 0 : 1;
	}
	bar( shifted === 0 && leftmost === 0, 'bakes that change column or row when the shelf grows, and screens where a new one is not to the right of them all', `${ shifted } and ${ leftmost }`, '0' );
	bar( closest >= GUTTER, 'closest two cells of the shelf', `${ closest.toFixed( 1 ) } CSS px apart`, `at least ${ GUTTER }` );
}

console.log( '\n2. Nothing tapped sits under anything read' );
{
	let covered = 0;
	let high = 0;
	let spill = 0;
	let off = 0;
	let tight = Infinity;
	for ( const { layout } of layouts ) {
		const list = targets( layout, PASTRIES.length ).map( ( each ) => each.rect );
		for ( let items = 0; items <= layout.widest; items++ ) {
			const bubble = layout.bubble( items );
			const whole = { ...bubble, height: bubble.height + bubble.tail };
			covered += list.some( ( rect ) => meet( rect, whole ) ) ? 1 : 0;
			off += within( whole, layout ) ? 0 : 1;
			high += bubble.y < layout.top ? 1 : 0;
			off += bubble.items.some( ( item ) => item.x < bubble.x || item.x + item.width > bubble.x + bubble.width ) ? 1 : 0;
		}
		covered += list.some( ( rect ) => meet( rect, layout.figure ) ) ? 1 : 0;
		high += layout.figure.y < layout.top ? 1 : 0;
		tight = Math.min( tight, layout.bubble( layout.widest ).y - layout.top );
		for ( let slots = 1; slots <= ORDER.most; slots++ ) {
			const places = layout.slots( mode === 'cram' ? slots * 2 : slots );
			spill += places.some( ( slot ) => slot.x < layout.box.x || slot.x + slot.width > layout.box.x + layout.box.width || slot.y < layout.box.y || slot.y + slot.height > layout.box.y + layout.box.height ) ? 1 : 0;
			spill += places.some( ( slot, place ) => place > 0 && slot.x < places[ place - 1 ].x + places[ place - 1 ].width ) ? 1 : 0;
		}
	}
	bar( covered === 0, 'bubbles and customers that overlap the box, the bell or the shelf', covered, '0' );
	bar( high === 0 && off === 0, 'bubbles and customers that reach up into the coaching, or off the screen', `${ high } and ${ off }; the tightest bubble is ${ tight } art px below the coaching`, '0' );
	bar( spill === 0, 'orders whose slots do not fit in the box, or overlap each other', spill, '0' );
	// The right order, after a wrong box.
	let crooked = 0;
	let adrift = 0;
	let over = 0;
	let tickets = 0;
	for ( const { layout } of layouts ) {
		const others = [ ...layout.cells( PASTRIES.length ), layout.bell ];
		for ( let slots = 1; slots <= ORDER.most; slots++ ) {
			tickets++;
			const ticket = layout.ticket( slots );
			const places = layout.slots( slots );
			const last = places[ places.length - 1 ];
			crooked += ticket.items.some( ( item, place ) => item.x !== places[ place ].x || item.y + item.height > places[ place ].y || places[ place ].y - item.y - item.height > 3 ) ? 1 : 0;
			adrift += ! within( ticket, layout ) || ! within( ticket.tick, layout ) || others.some( ( rect ) => meet( rect, ticket ) || meet( rect, ticket.tick ) ) || ticket.tick.x < layout.box.x || ticket.x + ticket.width > layout.box.x + layout.box.width || ticket.x < places[ 0 ].x - 3 || ticket.x + ticket.width > last.x + last.width + 3 || ticket.items.some( ( item ) => item.x < ticket.x || item.x + item.width > ticket.x + ticket.width || item.y < ticket.y ) ? 1 : 0;
			// The customer is everything above the counter top, where they stand and where they walk off.
			over += ticket.y < layout.counterY || ticket.tick.y < layout.counterY || meet( ticket, layout.figure ) || meet( ticket.tick, layout.figure ) ? 1 : 0;
		}
	}
	bar( crooked === 0 && adrift === 0, 'right orders not drawn pastry over slot, wider than the slots, or over the shelf or the bell', `${ crooked } and ${ adrift } of ${ tickets }`, '0' );
	bar( over === 0, 'right orders that reach above the counter top, where the customer is', `${ over } of ${ tickets }`, '0' );
	const cast = Object.entries( FIGURE_ART ).map( ( [ who, art ] ) => [ who, shows( art.rows.length ) ] ).sort( ( a, b ) => a[ 1 ] - b[ 1 ] );
	bar( cast.length === 8 && cast[ 0 ][ 1 ] >= 24, 'how much of the shortest customer shows above the counter', `${ cast[ 0 ][ 1 ] } art px (${ cast[ 0 ][ 0 ] }); the tallest ${ cast[ 7 ][ 1 ] } (${ cast[ 7 ][ 0 ] })`, 'at least 24: twelve rows of their art, a face and shoulders' );
}

console.log( '\n3. Every point is read as what it is on' );
{
	let wrong = 0;
	let points = 0;
	let dead = 0;
	for ( const { layout } of layouts ) {
		for ( const bakes of [ STARTERS, PASTRIES.length ] ) {
			const list = targets( layout, bakes );
			for ( let y = 0.5; y < layout.height; y += 1 ) {
				for ( let x = 0.5; x < layout.width; x += 1 ) {
					points++;
					const on = list.find( ( each ) => x >= each.rect.x && x < each.rect.x + each.rect.width && y >= each.rect.y && y < each.rect.y + each.rect.height );
					const read = readTap( { x, y }, layout, bakes );
					dead += on ? 0 : 1;
					if ( on ? read.type !== on.type || read.cell !== on.cell : read.type !== 'none' ) {
						wrong++;
					}
				}
			}
		}
	}
	bar( wrong === 0, 'points read as something they are not on', `${ wrong } of ${ points }`, '0' );
	console.log( `   ${ Math.round( ( dead / points ) * 100 ) }% of the screen is on nothing, and a tap there does nothing` );
}

/** Steps a run until its phase is one of these. */
function until( run, phases, limit = 60 * 60 ) {
	for ( let guard = 0; guard < limit && ! phases.includes( run.phase ); guard++ ) {
		advance( run );
	}
	return phases.includes( run.phase );
}

/** What belongs in the box, from what the bubble showed: the check's own working, not the game's. */
function answerFrom( run, memory ) {
	const seen = look( run );
	if ( seen.marks.includes( 'usual' ) ) {
		return memory.usual;
	}
	const items = seen.bubble.items.filter( ( id, place ) => place !== seen.bubble.crossed );
	if ( seen.marks.includes( 'reverse' ) ) {
		items.reverse();
	}
	if ( seen.marks.includes( 'regular' ) ) {
		memory.usual = items.slice();
	}
	return items;
}

/** Steps to the last moment of the bubble and reads the order off it. */
function readOrder( run, memory ) {
	until( run, [ 'show' ] );
	while ( run.phase === 'show' && run.clock > STEP * 1.5 ) {
		advance( run );
	}
	const answer = answerFrom( run, memory );
	until( run, [ 'fill' ] );
	return answer;
}

console.log( '\n4. What is boxed is what was tapped' );
{
	let taps = 0;
	let wrong = 0;
	let changed = 0;
	const layout = layouts[ 0 ].layout;
	for ( let seed = 1; seed <= 30; seed++ ) {
		const run = createRun( { seed, sabotage } );
		const memory = {};
		let shelf = run.shelf.join();
		while ( run.phase !== 'over' ) {
			const answer = readOrder( run, memory );
			if ( run.phase !== 'fill' ) {
				break;
			}
			changed += run.shelf.join() === shelf ? 0 : 1;
			shelf = run.shelf.join();
			for ( const wanted of answer ) {
				const seen = look( run );
				const cells = layout.cells( mode === 'count' ? STARTERS : seen.shelf.length );
				const cell = Math.min( seen.shelf.indexOf( wanted ), cells.length - 1 );
				applyTap( run, readTap( middle( cells[ cell ] ), layout, mode === 'count' ? STARTERS : seen.shelf.length ) );
				taps++;
				wrong += run.box[ run.box.length - 1 ] === seen.shelf[ seen.shelf.indexOf( wanted ) ] ? 0 : 1;
			}
			until( run, [ 'enter', 'over' ] );
		}
	}
	bar( taps > 1000 && wrong === 0, 'taps on the middle of a cell that boxed some other bake', `${ wrong } of ${ taps }, over ${ changed } changes of the shelf`, '0' );
}

console.log( '\n5. Undo always works, and a mis-tap is never fatal' );
{
	let orders = 0;
	let lost = 0;
	let stuck = 0;
	let lastSlot = 0;
	let drained = 0;
	let emptied = 0;
	for ( let seed = 1; seed <= 20; seed++ ) {
		const run = createRun( { seed, sabotage } );
		const memory = {};
		while ( run.phase !== 'over' ) {
			const answer = readOrder( run, memory );
			if ( run.phase !== 'fill' ) {
				break;
			}
			orders++;
			const hearts = run.hearts;
			// A wrong tap in one slot, a different one for each order: taken back, then put right.
			const slip = orders % answer.length;
			answer.forEach( ( wanted, place ) => {
				if ( place === slip ) {
					const other = run.shelf.find( ( id ) => id !== wanted );
					pick( run, run.shelf.indexOf( other ) );
					if ( place === answer.length - 1 ) {
						lastSlot++;
						// The box is full and waiting: let most of the wait go by, then take the pastry back.
						const left = run.customer.left;
						for ( let step = 0; step < Math.round( ( BEAT.settle * 0.8 ) / STEP ) && run.phase === 'settle'; step++ ) {
							advance( run );
						}
						drained += Math.abs( run.customer.left - left ) > 1e-9 ? 1 : 0;
					}
					stuck += undo( run ) === 'undone' && run.phase === 'fill' && run.box.length === place ? 0 : 1;
				}
				pick( run, run.shelf.indexOf( wanted ) );
			} );
			until( run, [ 'happy', 'unhappy', 'over' ] );
			lost += run.hearts < hearts ? 1 : 0;
			until( run, [ 'enter', 'over' ] );
		}
		// And every pastry can come back out, however many are in.
		const again = createRun( { seed, sabotage } );
		until( again, [ 'fill' ] );
		const slots = again.customer.answer.length;
		for ( let count = 0; count < slots; count++ ) {
			pick( again, count % again.shelf.length );
		}
		for ( let count = 0; count < slots; count++ ) {
			undo( again );
		}
		emptied += again.box.length === 0 && again.phase === 'fill' && undo( again ) === 'ignored' ? 0 : 1;
	}
	bar( orders > 200 && stuck === 0, 'wrong taps that could not be taken back', `${ stuck } of ${ orders }, ${ lastSlot } of them in the last slot`, '0' );
	bar( lost === 0, 'orders lost after a wrong tap was taken back and put right', `${ lost } of ${ orders }`, '0' );
	bar( BEAT.settle >= 0.9, 'a full box waits', `${ BEAT.settle } s`, 'at least 0.9 s' );
	bar( lastSlot > 20 && drained === 0, 'full boxes that cost patience while they waited', `${ drained } of ${ lastSlot }`, '0' );
	bar( emptied === 0, 'boxes that could not be emptied one pastry at a time', `${ emptied } of 20`, '0' );
}

console.log( '\n6. The bell, and a full box' );
{
	let half = 0;
	let rung = 0;
	let slow = 0;
	let over = 0;
	let tries = 0;
	for ( let seed = 1; seed <= 30; seed++ ) {
		const run = createRun( { seed, sabotage } );
		const memory = {};
		const answer = readOrder( run, memory );
		tries++;
		// The bell on an empty box, and on one a pastry short.
		const before = run.hearts;
		bell( run );
		answer.slice( 0, -1 ).forEach( ( wanted ) => pick( run, run.shelf.indexOf( wanted ) ) );
		bell( run );
		half += run.phase === 'fill' && run.hearts === before ? 0 : 1;
		if ( run.phase !== 'fill' ) {
			continue;
		}
		pick( run, run.shelf.indexOf( answer[ answer.length - 1 ] ) );
		// A full box takes no more.
		const full = run.box.join();
		pick( run, 0 );
		pick( run, 1 );
		over += run.box.join() === full && run.phase === 'settle' ? 0 : 1;
		if ( seed % 2 ) {
			bell( run );
			rung += run.phase === 'happy' ? 0 : 1;
		} else {
			let steps = 0;
			for ( ; steps < 600 && run.phase === 'settle'; steps++ ) {
				advance( run );
			}
			slow += run.phase === 'happy' && Math.abs( steps * STEP - BEAT.settle ) < 0.05 ? 0 : 1;
		}
	}
	bar( half === 0, 'bells on a box that was not full that handed it over', `${ half } of ${ tries }`, '0' );
	bar( rung === 0 && slow === 0, 'full boxes not handed over at once on the bell, or after the wait without it', `${ rung } and ${ slow }`, '0' );
	bar( over === 0, 'full boxes that took another pastry', `${ over } of ${ tries }`, '0' );
}

console.log( '\n7. Taps at the wrong time do no harm' );
{
	let harmed = 0;
	let tries = 0;
	let closed = 0;
	let kept = 0;
	let carried = 0;
	const every = ( run ) => {
		for ( let cell = -1; cell <= run.shelf.length; cell++ ) {
			pick( run, cell );
		}
		undo( run );
		bell( run );
		pick( run, 0 );
	};
	for ( let seed = 1; seed <= 30; seed++ ) {
		const run = createRun( { seed, sabotage } );
		const memory = {};
		// While the customer steps up.
		let was = frozen( run );
		every( run );
		tries++;
		harmed += frozen( run ) === was ? 0 : 1;
		// While the bubble is open: it stays open for as long as it would have, and nothing is boxed.
		until( run, [ 'show' ] );
		const view = run.customer.view;
		let steps = 0;
		while ( run.phase === 'show' && run.clock > EARLY + 0.1 ) {
			if ( steps % 7 === 0 ) {
				every( run );
			}
			advance( run );
			steps++;
		}
		closed += run.phase === 'show' && run.box.length === 0 && run.held.length === 0 && Math.abs( steps * STEP + run.clock - view ) < 0.05 ? 0 : 1;
		if ( run.phase !== 'show' ) {
			// The bubble is gone: there is nothing left to read the order from.
			continue;
		}
		// In its last moments a tap is kept, and counts when it closes; one taken back does not.
		const answer = answerFrom( run, memory );
		while ( run.phase === 'show' && run.clock > EARLY - 0.05 ) {
			advance( run );
		}
		pick( run, run.shelf.indexOf( answer[ 0 ] ) );
		pick( run, run.shelf.indexOf( answer[ 0 ] ) );
		undo( run );
		until( run, [ 'fill', 'settle' ] );
		kept += run.box.length === 1 && run.box[ 0 ] === answer[ 0 ] ? 0 : 1;
		answer.slice( 1 ).forEach( ( wanted ) => pick( run, run.shelf.indexOf( wanted ) ) );
		bell( run );
		// After the box is judged, and as the next customer steps up.
		tries++;
		was = frozen( run );
		every( run );
		harmed += frozen( run ) === was ? 0 : 1;
		until( run, [ 'enter' ] );
		every( run );
		until( run, [ 'fill', 'settle', 'happy', 'unhappy' ] );
		carried += run.phase === 'fill' && run.box.length === 0 ? 0 : 1;
		// When the shift is over.
		run.hearts = 1;
		until( run, [ 'unhappy' ], 60 * 60 );
		until( run, [ 'over' ] );
		tries++;
		was = frozen( run );
		every( run );
		advance( run );
		harmed += frozen( run ) === was && run.phase === 'over' ? 0 : 1;
	}
	bar( harmed === 0, 'taps while a customer stepped up, after a box was judged or after the shift that changed anything', `${ harmed } of ${ tries }`, '0' );
	bar( closed === 0, 'bubbles that a tap closed, shortened or boxed something under', `${ closed } of 30`, '0' );
	bar( kept === 0, `taps in a bubble's last ${ EARLY } s that were not kept, or were kept after being taken back`, `${ kept } of 30`, '0' );
	bar( carried === 0, 'taps between customers that were carried over to the next', `${ carried } of 30`, '0' );
}

console.log( '\n8. The keys' );
{
	const digit = ( number ) => readKey( `Digit${ mode === 'keys' ? number + 1 : number }`, STARTERS );
	const right = [ 1, 2, 3, 4, 5, 6 ].every( ( number ) => digit( number ).type === 'pick' && digit( number ).cell === number - 1 );
	const none = [ 7, 8, 9 ].every( ( number ) => readKey( `Digit${ number }`, STARTERS ).type === 'none' ) && readKey( 'Digit8', PASTRIES.length ).cell === 7 && readKey( 'KeyQ', PASTRIES.length ).type === 'none';
	const rest = readKey( 'Backspace', STARTERS ).type === 'undo' && readKey( 'KeyB', STARTERS ).type === 'bell' && readKey( 'Numpad3', STARTERS ).cell === 2;
	const enter = readKey( 'Enter', STARTERS, true ).type === 'bell' && readKey( 'NumpadEnter', STARTERS, true ).type === 'bell' && readKey( 'Enter', STARTERS, false ).type === 'none' && readKey( 'Enter', STARTERS ).type === 'none';
	bar( enter, 'Enter', enter ? 'the bell on a full box, nothing on any other' : 'the bell on a box that is not full, or not the bell on a full one', 'the bell on a full box only' );
	bar( right && none && rest, 'the digit keys, Backspace and B', `${ right ? '1 to 6 pick cells 1 to 6' : 'a digit picks the wrong cell' }; ${ none ? '7 and 8 only when there are eight' : 'a digit picks a cell that is not there' }; ${ rest ? 'Backspace undoes, B rings' : 'Backspace or B is wrong' }`, 'each key its own cell, and no others' );
}

void SHIFT;
console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } bars` );
	process.exit( 1 );
}
console.log( 'All checks passed.' );
