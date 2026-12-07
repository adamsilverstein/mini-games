/**
 * Draws the bakery: the shop with its window, door and oven, the customer
 * and their bubble, the counter with the box and the bell, and the shelf.
 * Everything is placed by layout.js and coloured by palette role, so both
 * looks are drawn by the same code.
 *
 * The scene keeps the small motions that are not part of the rules: a
 * customer walking up, a pastry dropping into the box, a happy bob. With
 * reduced motion none of them move: each has a still mark that says the
 * same thing.
 */

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { PASTRIES, SHIFT, BEAT } from './rules.js';
import { ICON } from './layout.js';
import { PASTRY_ART, FIGURE_ART, MARK_ART, BELL_ART, BACK_ART, TICK_ART, CROSS_ART, NOTE_ART } from './sprites.js';

// Seconds a pastry takes to drop into the box, a cell to settle after a tap, and the shelf to stop shaking.
const DROP = 0.1;
const SHAKE = 0.25;

/** @return {Object} What the scene remembers between frames. */
export function createScene() {
	return {
		// Seconds since: the last pastry went in the box (and which slot and cell), a refused tap, the bubble changed.
		dropped: 9,
		slot: -1,
		cell: -1,
		refused: 9,
		knocked: 9,
		swapped: 9,
		swapAt: -1,
		shelfNews: 9,
		// Seconds into the phase being drawn, and which phase that is.
		into: 0,
		phase: '',
		index: -1,
		// How long this customer's "enter" lasts, to walk in step with it.
		enter: BEAT.enter,
		// The slot where the box and the order parted ways, after a wrong box.
		wrongAt: -1,
	};
}

/**
 * Moves the scene's clocks on.
 *
 * @param {Object} scene
 * @param {Object} run
 * @param {number} step Seconds.
 */
export function stepScene( scene, run, step ) {
	for ( const key of [ 'dropped', 'refused', 'knocked', 'swapped', 'shelfNews' ] ) {
		scene[ key ] += step;
	}
	if ( scene.phase !== run.phase || scene.index !== run.index ) {
		if ( run.phase === 'enter' ) {
			scene.enter = run.clock || BEAT.enter;
			scene.swapAt = -1;
			scene.wrongAt = -1;
		}
		scene.phase = run.phase;
		scene.index = run.index;
		scene.into = 0;
	}
	scene.into += step;
}

/**
 * Tells the scene what happened.
 *
 * @param {Object} scene
 * @param {Object} event From the run.
 */
export function sceneEvent( scene, event ) {
	switch ( event.type ) {
		case 'pick':
			scene.dropped = 0;
			scene.slot = event.slot;
			scene.cell = event.cell;
			break;
		case 'refused':
			scene.refused = 0;
			break;
		case 'wait':
			scene.knocked = 0;
			break;
		case 'swap':
			scene.swapped = 0;
			scene.swapAt = event.at;
			break;
		case 'shelf':
			scene.shelfNews = 0;
			break;
		case 'wrong':
			scene.wrongAt = event.at;
			break;
	}
}

const resolved = new WeakMap();

/** Art with its legend turned from palette roles into this palette's colours. */
function inked( art, palette ) {
	let cache = resolved.get( palette );
	if ( ! cache ) {
		cache = new Map();
		resolved.set( palette, cache );
	}
	if ( ! cache.has( art ) ) {
		cache.set( art, Object.fromEntries( Object.entries( art.legend ).map( ( [ letter, role ] ) => [ letter, palette[ role ] ] ) ) );
	}
	return cache.get( art );
}

/**
 * Draws one bake.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} palette
 * @param {number} id   Its number in PASTRIES.
 * @param {number} x
 * @param {number} y
 * @param {number} size Canvas pixels to one of the bake's.
 */
export function drawPastry( ctx, palette, id, x, y, size = 1 ) {
	const art = PASTRY_ART[ PASTRIES[ id ] ];
	sprite( ctx, art.rows, inked( art, palette ), x, y, size );
}

/** Draws one customer, standing on `feet`. */
function drawFigure( ctx, palette, who, x, feet ) {
	const art = FIGURE_ART[ who ];
	sprite( ctx, art.rows, inked( art, palette ), x, feet - art.rows.length );
}

/** Draws a one colour glyph. */
function glyph( ctx, rows, colour, x, y, size = 1 ) {
	sprite( ctx, rows, { x: colour }, x, y, size );
}

/** A box with its corners notched by a pixel, an outline and a fill. */
function plate( ctx, rect, fill, line ) {
	const { x, y, width, height } = rect;
	ctx.fillStyle = line;
	ctx.fillRect( x + 1, y, width - 2, height );
	ctx.fillRect( x, y + 1, width, height - 2 );
	ctx.fillStyle = fill;
	ctx.fillRect( x + 1, y + 1, width - 2, height - 2 );
}

/** Dims what is under a rectangle, as if a light were off. */
function dim( ctx, palette, rect, level = 8 ) {
	ctx.fillStyle = dither( ctx, palette.night, level );
	ctx.fillRect( rect.x, rect.y, rect.width, rect.height );
}

/** The shop behind the counter. */
function drawShop( ctx, { layout, palette, run, still } ) {
	const { width, top, counterY } = layout;
	const floor = counterY - 12;
	ctx.fillStyle = palette.night;
	ctx.fillRect( 0, top, width, floor - top );
	// Courses of brick, very quiet.
	ctx.fillStyle = palette.dusk;
	for ( let y = top + 14; y < floor; y += 8 ) {
		ctx.fillRect( 0, y, width, 1 );
		for ( let x = ( ( y - top - 14 ) / 8 ) % 2 ? 6 : 14; x < width; x += 16 ) {
			ctx.fillRect( x, y - 7, 1, 7 );
		}
	}

	// A striped awning along the top, with a scalloped edge.
	for ( let x = 0, stripe = 0; x < width; x += 8, stripe++ ) {
		ctx.fillStyle = stripe % 2 ? palette.paper : palette.hot;
		ctx.fillRect( x, top, 8, 6 );
		ctx.fillRect( x + 1, top + 6, 6, 2 );
		ctx.fillRect( x + 2, top + 8, 4, 1 );
		ctx.fillStyle = stripe % 2 ? palette.mist : palette.hotDeep;
		ctx.fillRect( x, top + 5, 8, 1 );
	}

	// A window on the morning, where the wall has room above the bubble. The sun climbs as the shift goes on.
	const bubbleTop = layout.bubble( 1 ).y;
	const pane = { x: 28, y: top + 16, width: width - 72, height: Math.min( 96, bubbleTop - top - 24 ) };
	if ( pane.height >= 22 && pane.width >= 40 ) {
		plate( ctx, { x: pane.x - 2, y: pane.y - 2, width: pane.width + 4, height: pane.height + 4 }, palette.haze, palette.ink );
		ctx.fillStyle = palette.ultraDeep;
		ctx.fillRect( pane.x, pane.y, pane.width, pane.height );
		ctx.fillStyle = dither( ctx, palette.hotDeep, 8 );
		ctx.fillRect( pane.x, pane.y + Math.round( pane.height * 0.45 ), pane.width, pane.height - Math.round( pane.height * 0.45 ) );
		ctx.fillStyle = dither( ctx, palette.hot, 6 );
		ctx.fillRect( pane.x, pane.y + Math.round( pane.height * 0.75 ), pane.width, pane.height - Math.round( pane.height * 0.75 ) );
		const share = still ? 0.5 : Math.min( 1, ( run ? run.time : 0 ) / SHIFT.length );
		const sunY = pane.y + pane.height - 4 - Math.round( share * ( pane.height - 16 ) );
		ctx.save();
		ctx.beginPath();
		ctx.rect( pane.x, pane.y, pane.width, pane.height );
		ctx.clip();
		disc( ctx, pane.x + Math.round( pane.width * 0.3 ), sunY, 6, palette.volt );
		ctx.restore();
		// Glazing bars.
		ctx.fillStyle = palette.haze;
		ctx.fillRect( pane.x + Math.round( pane.width / 2 ), pane.y, 1, pane.height );
		ctx.fillRect( pane.x, pane.y + Math.round( pane.height / 2 ), pane.width, 1 );
	}

	// The floor: a checkerboard, kept dark so that whoever stands on it reads against it.
	for ( let y = floor, row = 0; y < counterY; y += 6, row++ ) {
		for ( let x = 0, column = 0; x < width; x += 6, column++ ) {
			ctx.fillStyle = ( row + column ) % 2 ? palette.dusk : palette.void;
			ctx.fillRect( x, y, 6, 6 );
		}
	}

	// The door, on the left, with its bell.
	const door = { x: 3, y: counterY - 38, width: 22, height: 38 };
	plate( ctx, door, palette.void, palette.haze );
	ctx.fillStyle = palette.volt;
	ctx.fillRect( door.x + door.width - 6, door.y + 3, 3, 3 );
	ctx.fillStyle = palette.voltDeep;
	ctx.fillRect( door.x + door.width - 5, door.y + 6, 1, 1 );

	// The oven, on the right, with a glow in its window.
	const oven = { x: width - 33, y: counterY - 40, width: 30, height: 40 };
	plate( ctx, oven, palette.dusk, palette.ink );
	ctx.fillStyle = palette.haze;
	ctx.fillRect( oven.x + 3, oven.y + 4, oven.width - 6, 2 );
	ctx.fillRect( oven.x + oven.width - 7, oven.y + 9, 3, 3 );
	const glow = { x: oven.x + 4, y: oven.y + 15, width: oven.width - 8, height: 18 };
	plate( ctx, glow, palette.voltDeep, palette.ink );
	ctx.fillStyle = dither( ctx, palette.volt, 10 );
	ctx.fillRect( glow.x + 2, glow.y + 6, glow.width - 4, glow.height - 8 );
	ctx.fillStyle = palette.volt;
	ctx.fillRect( glow.x + 4, glow.y + 11, glow.width - 8, glow.height - 13 );
	return door;
}

/** The customer, the marks beside them and whoever is next at the door. */
function drawPeople( ctx, { layout, palette, run, scene, still, time }, door ) {
	const { centre, counterY, figure } = layout;
	const customer = run.customer;
	// Who is next, waiting in the doorway.
	if ( run.phase !== 'over' ) {
		const next = run.plan.customers[ ( run.index + 1 ) % run.plan.customers.length ];
		ctx.save();
		ctx.beginPath();
		ctx.rect( door.x + 1, door.y + 1, door.width - 2, door.height - 1 );
		ctx.clip();
		drawFigure( ctx, palette, next.who, door.x + 3, counterY );
		dim( ctx, palette, door, 7 );
		ctx.restore();
	}

	let x = figure.x;
	let lift = 0;
	if ( ! still ) {
		if ( run.phase === 'enter' ) {
			// Walks up from the door, with a step in it.
			const share = Math.min( 1, scene.into / Math.max( 0.3, Math.min( scene.enter, 0.7 ) ) );
			x = Math.round( door.x + 3 + ( figure.x - door.x - 3 ) * share );
			lift = share < 1 && Math.floor( scene.into * 10 ) % 2 ? 1 : 0;
		} else if ( run.phase === 'happy' ) {
			// A little dance, then off past the oven.
			lift = scene.into < 0.6 ? ( Math.floor( scene.into * 10 ) % 2 ? 2 : 0 ) : 0;
			x += scene.into > 0.6 ? Math.round( ( scene.into - 0.6 ) * 160 ) : 0;
		} else if ( run.phase === 'unhappy' ) {
			// A stamp of the foot, then off, slowly enough for the right order to be read.
			x += scene.into < 0.5 ? ( Math.floor( scene.into * 16 ) % 2 ? 1 : -1 ) : 0;
			// The one who takes the last heart stays where they are, under the order they wanted.
			x += scene.into > 1.2 && run.hearts > 0 ? Math.round( ( scene.into - 1.2 ) * 120 ) : 0;
		}
	}
	if ( run.phase !== 'over' || run.ended === 'hearts' ) {
		drawFigure( ctx, palette, customer.who, x, counterY - lift );
	}

	// How it went, over their head: a note for a right order, a cross for a wrong one.
	if ( run.phase === 'happy' ) {
		glyph( ctx, NOTE_ART, palette.volt, x + 18, figure.y - 4 - ( still ? 0 : Math.floor( scene.into * 6 ) % 2 ) );
	}

	// The marks: what this customer asks of the player, for as long as they stand there.
	if ( [ 'enter', 'show', 'fill', 'settle' ].includes( run.phase ) ) {
		const marks = [ 'hurry', 'change', 'reverse', 'no', 'regular', 'usual' ].filter( ( name ) => customer.twists[ name ] );
		marks.forEach( ( name, place ) => {
			const tag = { x: centre + 13 + place * 15, y: counterY - 24, width: 13, height: 13 };
			plate( ctx, tag, palette.paper, palette.ink );
			glyph( ctx, MARK_ART[ name ], name === 'no' ? palette.emberDeep : palette.ink, tag.x + 2, tag.y + 2 );
		} );
	}
	void time;
}

/** The speech bubble: the order while it shows, and the right answer after a wrong box. */
function drawBubble( ctx, { layout, palette, run, scene, still, hidden } ) {
	const customer = run.customer;
	const reveal = run.phase === 'unhappy' || ( run.phase === 'over' && run.ended === 'hearts' );
	if ( run.phase !== 'show' && ! reveal ) {
		return;
	}
	const items = reveal ? customer.answer : customer.shown;
	const usual = ! reveal && customer.twists.usual;
	// After a wrong box the bubble leads with a tick: this is what was wanted.
	const lead = reveal ? 1 : 0;
	const bubble = layout.bubble( usual ? 2 : items.length + lead );
	plate( ctx, bubble, palette.paper, palette.ink );
	// The tail, down to the customer.
	const tailX = layout.centre - 2;
	ctx.fillStyle = palette.ink;
	ctx.fillRect( tailX - 1, bubble.y + bubble.height - 1, 7, 1 );
	for ( let row = 0; row < bubble.tail; row++ ) {
		ctx.fillStyle = palette.ink;
		ctx.fillRect( tailX + row - 1, bubble.y + bubble.height + row, 7 - row * 2 + 1, 1 );
		ctx.fillStyle = palette.paper;
		ctx.fillRect( tailX + row, bubble.y + bubble.height + row - 1, Math.max( 0, 5 - row * 2 ), 1 );
	}
	if ( hidden ) {
		// Paused: the order is not there to be studied.
		ctx.fillStyle = palette.mist;
		for ( let dot = 0; dot < 3; dot++ ) {
			ctx.fillRect( bubble.x + Math.round( bubble.width / 2 ) - 7 + dot * 6, bubble.y + Math.round( bubble.height / 2 ) - 1, 3, 3 );
		}
		return;
	}
	if ( usual ) {
		glyph( ctx, MARK_ART.usual, palette.ember, bubble.x + Math.round( bubble.width / 2 ) - 9, bubble.y + Math.round( bubble.height / 2 ) - 9, 2 );
		return;
	}
	if ( reveal ) {
		glyph( ctx, TICK_ART, palette.mossDeep, bubble.items[ 0 ].x + 4, bubble.items[ 0 ].y + 5 );
	}
	items.forEach( ( id, place ) => {
		const spot = bubble.items[ place + lead ];
		// Each pops in as its note is played.
		const pop = ! still && run.phase === 'show' && scene.into < 0.08 ? 1 : 0;
		drawPastry( ctx, palette, id, spot.x, spot.y + pop - ( reveal ? 0 : 2 ) );
		if ( ! reveal && place === customer.crossed ) {
			// Crossed out: a heavy cross over it, in the colour of "no".
			ctx.fillStyle = palette.ember;
			for ( let step = 0; step < ICON; step++ ) {
				ctx.fillRect( spot.x + step, spot.y - 2 + step, 2, 2 );
				ctx.fillRect( spot.x + ICON - 2 - step, spot.y - 2 + step, 2, 2 );
			}
		}
		if ( ! reveal && place === scene.swapAt ) {
			// The one that changed: a caret under it, which blinks as it changes.
			const lit = still || scene.swapped > 0.5 || Math.floor( scene.swapped * 12 ) % 2 === 0;
			ctx.fillStyle = lit ? palette.ink : palette.mist;
			ctx.fillRect( spot.x + 7, spot.y + 15, 2, 1 );
			ctx.fillRect( spot.x + 6, spot.y + 16, 4, 1 );
			ctx.fillRect( spot.x + 5, spot.y + 17, 6, 1 );
		}
	} );
	if ( ! reveal && customer.twists.reverse && items.length ) {
		// Backwards: an arrow under the order, from its last pastry to its first.
		const first = bubble.items[ 0 ];
		const last = bubble.items[ items.length - 1 ];
		const y = first.y + 17;
		ctx.fillStyle = palette.ink;
		ctx.fillRect( first.x + 2, y, last.x + ICON - first.x - 4, 1 );
		ctx.fillRect( first.x + 3, y - 1, 1, 3 );
		ctx.fillRect( first.x + 4, y - 2, 1, 5 );
	}
}

/** The counter: patience, the box with its slots, and the bell. */
function drawCounter( ctx, { layout, palette, run, scene, still, time } ) {
	const { width, counterY, shelf, box, bell } = layout;
	const customer = run.customer;
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( 0, counterY, width, shelf.y - counterY );
	ctx.fillStyle = palette.haze;
	ctx.fillRect( 0, counterY, width, 1 );

	// Patience: a strip that runs down, and turns to the colour of danger when it is nearly gone.
	const strip = layout.patience;
	ctx.fillStyle = palette.ink;
	ctx.fillRect( strip.x, strip.y, strip.width, strip.height );
	if ( run.phase === 'fill' || run.phase === 'settle' ) {
		const left = customer.left / customer.patience;
		ctx.fillStyle = left < 0.25 ? palette.ember : palette.ice;
		ctx.fillRect( strip.x, strip.y, Math.round( strip.width * left ), strip.height );
		// Notches, so that how much is left is not told by colour alone.
		ctx.fillStyle = palette.ink;
		for ( let notch = 1; notch < 4; notch++ ) {
			ctx.fillRect( strip.x + Math.round( ( strip.width * notch ) / 4 ), strip.y, 1, strip.height );
		}
	}

	// The box. It lights up when it is full and about to go.
	const settling = run.phase === 'settle';
	const lit = settling && ( still || Math.floor( time * 6 ) % 2 === 0 );
	plate( ctx, box, palette.night, lit ? palette.volt : palette.voltDeep );
	const filling = run.phase === 'fill' || settling;
	// The arrow that says a tap takes one back: bright when there is one to take.
	plate( ctx, { x: box.x + 2, y: box.y + 2, width: 11, height: box.height - 4 }, filling && run.box.length ? palette.voltDeep : palette.night, palette.voltDeep );
	glyph( ctx, BACK_ART, filling && run.box.length ? palette.paper : palette.haze, box.x + 3, box.y + Math.round( box.height / 2 ) - 4 );

	const slots = layout.slots( customer.answer.length );
	const judged = run.phase === 'happy' || run.phase === 'unhappy' || run.phase === 'over';
	slots.forEach( ( slot, place ) => {
		const id = run.box[ place ];
		if ( id === undefined ) {
			// An empty slot: four corners.
			ctx.fillStyle = palette.haze;
			for ( const [ dx, dy ] of [ [ 0, 0 ], [ ICON - 3, 0 ], [ 0, ICON - 1 ], [ ICON - 3, ICON - 1 ] ] ) {
				ctx.fillRect( slot.x + dx, slot.y + dy, 3, 1 );
			}
			for ( const [ dx, dy ] of [ [ 0, 0 ], [ ICON - 1, 0 ], [ 0, ICON - 3 ], [ ICON - 1, ICON - 3 ] ] ) {
				ctx.fillRect( slot.x + dx, slot.y + dy, 1, 3 );
			}
			return;
		}
		const dropping = ! still && place === scene.slot && scene.dropped < DROP ? -2 : 0;
		drawPastry( ctx, palette, id, slot.x, slot.y + dropping );
		if ( filling && place === run.box.length - 1 ) {
			// The one a tap on the box takes back: underlined.
			ctx.fillStyle = palette.paper;
			ctx.fillRect( slot.x + 2, slot.y + ICON + 1, ICON - 4, 1 );
		}
		if ( judged && customer.right === false && place === scene.wrongAt ) {
			glyph( ctx, CROSS_ART, palette.ember, slot.x + 5, slot.y - 3 );
		}
	} );
	if ( judged && customer.right === false && scene.wrongAt >= run.box.length && slots[ scene.wrongAt ] ) {
		// Too slow: the first slot that was never filled is the one marked.
		glyph( ctx, CROSS_ART, palette.ember, slots[ scene.wrongAt ].x + 5, slots[ scene.wrongAt ].y + 5 );
	}
	if ( run.phase === 'happy' ) {
		glyph( ctx, TICK_ART, palette.moss, box.x + box.width - 10, box.y + 2 );
	}

	// The bell: lit when there is a full box to ring for, dim when there is not.
	const shake = ! still && scene.refused < SHAKE ? ( Math.floor( scene.refused * 24 ) % 2 ? 1 : -1 ) : 0;
	plate( ctx, bell, settling ? palette.dusk : palette.void, settling ? palette.volt : palette.haze );
	const art = BELL_ART;
	sprite( ctx, art.rows, inked( art, palette ), bell.x + Math.round( ( bell.width - 16 ) / 2 ) + shake, bell.y + Math.round( ( bell.height - art.rows.length ) / 2 ) );
}

/** The shelf: two rows of bakes, lit when it is time to tap them. */
function drawShelf( ctx, { layout, palette, run, scene, still } ) {
	const { shelf, width, height } = layout;
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, shelf.y, width, height - shelf.y );
	const cells = layout.cells( run.shelf.length );
	const open = run.phase === 'fill';
	const knock = ! still && scene.knocked < SHAKE ? ( Math.floor( scene.knocked * 24 ) % 2 ? 1 : -1 ) : 0;
	const fresh = scene.shelfNews < 1.2 && ( still || Math.floor( scene.shelfNews * 6 ) % 2 === 0 );
	cells.forEach( ( cell, index ) => {
		// Open for tapping: a lit cell with a bright edge. Not yet: a dark one. The bakes themselves never change.
		plate( ctx, cell, open ? palette.dusk : palette.night, fresh ? palette.volt : open ? palette.paper : palette.haze );
		// A board under each bake.
		ctx.fillStyle = open ? palette.volt : palette.voltDeep;
		ctx.fillRect( cell.x + 2, cell.y + cell.height - 4, cell.width - 4, 2 );
		const size = Math.min( cell.width, cell.height - 4 ) >= ICON * 2 + 2 ? 2 : 1;
		const tapped = ! still && index === scene.cell && scene.dropped < DROP ? -2 : 0;
		drawPastry( ctx, palette, run.shelf[ index ], cell.x + Math.round( ( cell.width - ICON * size ) / 2 ) + knock, cell.y + Math.round( ( cell.height - 4 - ICON * size ) / 2 ) + tapped, size );
	} );
}

/**
 * Draws a shift.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  view
 * @param {Object}  view.run
 * @param {Object}  view.layout
 * @param {Object}  view.palette
 * @param {Object}  view.scene
 * @param {number}  view.time   Seconds, for what blinks.
 * @param {boolean} view.still  Reduced motion: nothing slides, bobs, shakes or blinks.
 * @param {boolean} view.hidden Paused: the bubble is drawn without its order.
 */
export function drawScene( ctx, view ) {
	const { layout, palette } = view;
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, layout.width, layout.height );
	const door = drawShop( ctx, view );
	drawPeople( ctx, view, door );
	drawCounter( ctx, view );
	drawShelf( ctx, view );
	// Last, so that nothing is ever drawn over an order.
	drawBubble( ctx, view );
}

// Who stands in the picture on the title.
const LINE_UP = [ 'chef', 'kid', 'dog', 'granny', 'student' ];

/**
 * The picture on the title: the six bakes the shelf starts with, and some
 * of the people who will come for them. One bake at a time hops, unless
 * motion is reduced.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  palette
 * @param {Object}  zone  { x, y, width, height } in art pixels.
 * @param {number}  hop   Which bake is up, or -1 for none.
 */
export function drawTitle( ctx, palette, zone, hop ) {
	const big = zone.width >= 124 && zone.height >= 78;
	const size = big ? 2 : 1;
	const pitch = ICON * size + 6;
	const people = zone.height >= ( big ? 116 : 60 );
	const tall = ICON * size * 2 + 8 + ( people ? 36 : 0 );
	const left = zone.x + Math.round( ( zone.width - pitch * 3 + 6 ) / 2 );
	const top = zone.y + Math.max( 0, Math.round( ( zone.height - tall ) / 2 ) );
	if ( zone.height < ICON * 2 + 8 ) {
		return;
	}
	for ( let id = 0; id < 6; id++ ) {
		drawPastry( ctx, palette, id, left + ( id % 3 ) * pitch, top + Math.floor( id / 3 ) * ( ICON * size + 8 ) + ( id === hop ? -2 : 0 ), size );
	}
	if ( people ) {
		const feet = top + tall;
		const start = zone.x + Math.round( ( zone.width - LINE_UP.length * 22 + 6 ) / 2 );
		ctx.fillStyle = palette.haze;
		ctx.fillRect( start - 4, feet, LINE_UP.length * 22 + 2, 1 );
		LINE_UP.forEach( ( who, place ) => drawFigure( ctx, palette, who, start + place * 22, feet ) );
	}
}
