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
import { ICON, FIGURE, shows } from './layout.js';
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
		// The places in the bubble in the order their notes are played, and how far apart the notes are.
		tune: [],
		tuneGap: 0.2,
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
			scene.tune = [];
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
		case 'tune':
			scene.tune = event.places;
			scene.tuneGap = event.gap;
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

/** Where a customer's feet are, so that as much of them shows above the counter as shows() says. */
function feetOf( who, counterY ) {
	const rows = FIGURE_ART[ who ].rows.length;
	return counterY + rows * FIGURE.scale - shows( rows );
}

/** Draws one customer at `size` times their art, standing on `feet`. */
function drawFigure( ctx, palette, who, x, feet, size = 1 ) {
	const art = FIGURE_ART[ who ];
	sprite( ctx, art.rows, inked( art, palette ), x, feet - art.rows.length * size, size );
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

	// The wall above the bubble: a window on the morning, a menu board, and shelves of jars and boxes,
	// as many of them as there is room for. None of it is shaped like a bake, so none of it reads as an order.
	const wall = { x: 8, y: top + 14, width: width - 16, height: layout.bubble( 1 ).y - top - 20 };
	const half = Math.floor( ( wall.width - 8 ) / 2 );
	const tall = Math.min( 52, wall.height );
	if ( tall >= 24 ) {
		// The window. The sun climbs as the shift goes on.
		const pane = { x: wall.x + 2, y: wall.y + 2, width: half - 4, height: tall - 4 };
		plate( ctx, { x: pane.x - 2, y: pane.y - 2, width: pane.width + 4, height: pane.height + 4 }, palette.haze, palette.ink );
		ctx.fillStyle = palette.ultraDeep;
		ctx.fillRect( pane.x, pane.y, pane.width, pane.height );
		ctx.fillStyle = dither( ctx, palette.hotDeep, 8 );
		ctx.fillRect( pane.x, pane.y + Math.round( pane.height * 0.45 ), pane.width, pane.height - Math.round( pane.height * 0.45 ) );
		ctx.fillStyle = dither( ctx, palette.hot, 6 );
		ctx.fillRect( pane.x, pane.y + Math.round( pane.height * 0.75 ), pane.width, pane.height - Math.round( pane.height * 0.75 ) );
		const share = still ? 0.5 : Math.min( 1, ( run ? run.time : 0 ) / SHIFT.length );
		const sunY = pane.y + pane.height - 4 - Math.round( share * ( pane.height - 14 ) );
		ctx.save();
		ctx.beginPath();
		ctx.rect( pane.x, pane.y, pane.width, pane.height );
		ctx.clip();
		disc( ctx, pane.x + Math.round( pane.width * 0.3 ), sunY, 5, palette.volt );
		ctx.restore();
		ctx.fillStyle = palette.haze;
		ctx.fillRect( pane.x + Math.round( pane.width / 2 ), pane.y, 1, pane.height );
		ctx.fillRect( pane.x, pane.y + Math.round( pane.height / 2 ), pane.width, 1 );

		// The menu: a dark board, a heading, and lines of chalk with a price at the end of each.
		const board = { x: wall.x + half + 8, y: wall.y, width: half, height: tall };
		plate( ctx, board, palette.void, palette.voltDeep );
		ctx.fillStyle = palette.paper;
		ctx.fillRect( board.x + Math.round( board.width / 2 ) - 12, board.y + 4, 24, 2 );
		for ( let line = 0, y = board.y + 11; y < board.y + board.height - 5; line++, y += 6 ) {
			ctx.fillStyle = palette.mist;
			ctx.fillRect( board.x + 5, y, 14 + ( ( line * 7 ) % 12 ), 1 );
			ctx.fillStyle = palette.haze;
			for ( let dot = board.x + 34; dot < board.x + board.width - 14; dot += 3 ) {
				ctx.fillRect( dot, y, 1, 1 );
			}
			ctx.fillStyle = palette.volt;
			ctx.fillRect( board.x + board.width - 11, y - 1, 6, 2 );
		}
	}
	// Shelves under them: jars on the first, cake boxes tied with ribbon on the second.
	for ( let plank = 0; plank < 2; plank++ ) {
		const y = wall.y + tall + 24 + plank * 28;
		if ( tall < 24 || y + 4 > wall.y + wall.height ) {
			break;
		}
		ctx.fillStyle = palette.voltDeep;
		ctx.fillRect( wall.x, y, wall.width, 2 );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( wall.x, y + 2, wall.width, 1 );
		ctx.fillStyle = palette.haze;
		ctx.fillRect( wall.x + 6, y + 3, 2, 3 );
		ctx.fillRect( wall.x + wall.width - 8, y + 3, 2, 3 );
		for ( let x = wall.x + 6, item = plank * 3; x < wall.x + wall.width - 16; item++ ) {
			if ( plank === 0 ) {
				// A jar: a body, a lid, a label.
				const high = 9 + ( ( item * 5 ) % 3 ) * 2;
				const wide = 8 + ( item % 2 ) * 2;
				plate( ctx, { x, y: y - high, width: wide, height: high }, [ palette.iceDeep, palette.mossDeep, palette.hotDeep, palette.ultraDeep ][ item % 4 ], palette.ink );
				ctx.fillStyle = palette.haze;
				ctx.fillRect( x + 1, y - high - 2, wide - 2, 2 );
				ctx.fillStyle = palette.mist;
				ctx.fillRect( x + 2, y - Math.round( high / 2 ) - 1, wide - 4, 2 );
				x += wide + 5 + ( ( item * 3 ) % 4 );
			} else {
				// A cake box: pale card, a ribbon round it.
				const wide = 14 + ( item % 2 ) * 4;
				const high = 8 + ( item % 3 );
				plate( ctx, { x, y: y - high, width: wide, height: high }, palette.mist, palette.ink );
				ctx.fillStyle = palette.hotDeep;
				ctx.fillRect( x + Math.round( wide / 2 ) - 1, y - high + 1, 2, high - 2 );
				ctx.fillRect( x + 1, y - Math.round( high / 2 ) - 1, wide - 2, 1 );
				x += wide + 7 + ( ( item * 5 ) % 5 );
			}
		}
	}

	// The floor: a checkerboard, kept dark so that whoever stands on it reads against it.
	for ( let y = floor, row = 0; y < counterY; y += 6, row++ ) {
		for ( let x = 0, column = 0; x < width; x += 6, column++ ) {
			ctx.fillStyle = ( row + column ) % 2 ? palette.dusk : palette.void;
			ctx.fillRect( x, y, 6, 6 );
		}
	}

	// The door, on the left, with its bell.
	const door = { x: 3, y: counterY - 44, width: FIGURE.width + 6, height: 44 };
	plate( ctx, door, palette.void, palette.haze );
	ctx.fillStyle = palette.volt;
	ctx.fillRect( door.x + door.width - 6, door.y + 3, 3, 3 );
	ctx.fillStyle = palette.voltDeep;
	ctx.fillRect( door.x + door.width - 5, door.y + 6, 1, 1 );

	// The oven, on the right, with a glow in its window.
	const oven = { x: width - 37, y: counterY - 44, width: 34, height: 44 };
	plate( ctx, oven, palette.dusk, palette.ink );
	ctx.fillStyle = palette.haze;
	ctx.fillRect( oven.x + 3, oven.y + 4, oven.width - 6, 2 );
	ctx.fillRect( oven.x + oven.width - 7, oven.y + 9, 3, 3 );
	const glow = { x: oven.x + 4, y: oven.y + 15, width: oven.width - 8, height: 22 };
	plate( ctx, glow, palette.voltDeep, palette.ink );
	ctx.fillStyle = dither( ctx, palette.volt, 10 );
	ctx.fillRect( glow.x + 2, glow.y + 6, glow.width - 4, glow.height - 8 );
	ctx.fillStyle = palette.volt;
	ctx.fillRect( glow.x + 4, glow.y + 11, glow.width - 8, glow.height - 13 );
	return door;
}

/** The customer, the marks beside them and whoever is next at the door. */
function drawPeople( ctx, { layout, palette, run, scene, still }, door ) {
	const { centre, counterY, figure } = layout;
	const customer = run.customer;
	// Everyone stands behind the counter, which hides their legs: nothing of them is drawn below its top.
	ctx.save();
	ctx.beginPath();
	ctx.rect( 0, 0, layout.width, counterY );
	ctx.clip();
	// Who is next, waiting in the doorway.
	if ( run.phase !== 'over' ) {
		const next = run.plan.customers[ ( run.index + 1 ) % run.plan.customers.length ];
		ctx.save();
		ctx.beginPath();
		ctx.rect( door.x + 1, door.y + 1, door.width - 2, door.height - 1 );
		ctx.clip();
		drawFigure( ctx, palette, next.who, door.x + 3, feetOf( next.who, counterY ), FIGURE.scale );
		dim( ctx, palette, door, 8 );
		ctx.restore();
	}

	let x = figure.x;
	let lift = 0;
	if ( ! still ) {
		if ( run.phase === 'enter' ) {
			// Walks up from the door, with a step in it.
			const share = Math.min( 1, scene.into / Math.max( 0.3, Math.min( scene.enter, 0.7 ) ) );
			x = Math.round( door.x + 3 + ( figure.x - door.x - 3 ) * share );
			lift = share < 1 && Math.floor( scene.into * 10 ) % 2 ? 2 : 0;
		} else if ( run.phase === 'happy' ) {
			// A little dance, then off past the oven.
			lift = scene.into < 0.6 ? ( Math.floor( scene.into * 10 ) % 2 ? 2 : 0 ) : 0;
			x += scene.into > 0.6 ? Math.round( ( scene.into - 0.6 ) * 200 ) : 0;
		} else if ( run.phase === 'unhappy' ) {
			// A stamp of the foot, then off, slowly enough for the right order to be read.
			x += scene.into < 0.5 ? ( Math.floor( scene.into * 16 ) % 2 ? 2 : -2 ) : 0;
			// The one who takes the last heart stays where they are, over the order they wanted.
			x += scene.into > 1.2 && run.hearts > 0 ? Math.round( ( scene.into - 1.2 ) * 160 ) : 0;
		}
	}
	const here = run.phase !== 'over' || run.ended === 'hearts';
	if ( here ) {
		drawFigure( ctx, palette, customer.who, x, feetOf( customer.who, counterY ) - lift, FIGURE.scale );
	}
	ctx.restore();

	// How it went, beside their head: a note for a right order, a cross for a wrong one.
	if ( run.phase === 'happy' ) {
		glyph( ctx, NOTE_ART, palette.volt, x + FIGURE.width + 2, figure.y - ( still ? 0 : Math.floor( scene.into * 6 ) % 2 ) );
	} else if ( here && customer.right === false ) {
		glyph( ctx, CROSS_ART, palette.ember, x + FIGURE.width + 2, figure.y + 2 );
	}

	// The marks: what this customer asks of the player, for as long as they stand there.
	if ( [ 'enter', 'show', 'fill', 'settle' ].includes( run.phase ) ) {
		const marks = [ 'hurry', 'change', 'reverse', 'no', 'regular', 'usual' ].filter( ( name ) => customer.twists[ name ] );
		marks.forEach( ( name, place ) => {
			const tag = { x: centre + FIGURE.width / 2 + 4 + place * 15, y: counterY - 22, width: 13, height: 13 };
			plate( ctx, tag, palette.paper, palette.ink );
			glyph( ctx, MARK_ART[ name ], name === 'no' ? palette.emberDeep : palette.ink, tag.x + 2, tag.y + 2 );
		} );
	}
}

/** The speech bubble: the order, for as long as it shows. */
function drawBubble( ctx, { layout, palette, run, scene, still, hidden } ) {
	const customer = run.customer;
	if ( run.phase !== 'show' ) {
		return;
	}
	const items = customer.shown;
	const usual = customer.twists.usual;
	const bubble = layout.bubble( usual ? 2 : items.length );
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
	// Which pastry's note is sounding: it hops as it is played.
	const beat = Math.floor( scene.into / scene.tuneGap );
	const sounding = ! still && scene.into - beat * scene.tuneGap < 0.1 ? scene.tune[ beat ] : -1;
	items.forEach( ( id, place ) => {
		const spot = bubble.items[ place ];
		drawPastry( ctx, palette, id, spot.x, spot.y - 2 - ( place === sounding ? 2 : 0 ) );
		if ( place === customer.crossed ) {
			// Crossed out: a heavy cross over it, in the colour of "no".
			ctx.fillStyle = palette.ember;
			for ( let step = 0; step < ICON; step++ ) {
				ctx.fillRect( spot.x + step, spot.y - 2 + step, 2, 2 );
				ctx.fillRect( spot.x + ICON - 2 - step, spot.y - 2 + step, 2, 2 );
			}
		}
		if ( place === scene.swapAt ) {
			// The one that changed: a caret under it, which blinks as it changes.
			const lit = still || scene.swapped > 0.5 || Math.floor( scene.swapped * 12 ) % 2 === 0;
			ctx.fillStyle = lit ? palette.ink : palette.mist;
			ctx.fillRect( spot.x + 7, spot.y + 15, 2, 1 );
			ctx.fillRect( spot.x + 6, spot.y + 16, 4, 1 );
			ctx.fillRect( spot.x + 5, spot.y + 17, 6, 1 );
		}
	} );
	if ( customer.twists.reverse && items.length ) {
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

/**
 * After a wrong box: the right order on a ticket laid across the top of
 * the box, each pastry over the slot it belonged in, with a tick on a tab
 * at its left edge. It sits below the counter top, so the customer's face
 * and their stamp of the foot stay in view above it.
 */
function drawTicket( ctx, { layout, palette, run } ) {
	const customer = run.customer;
	if ( customer.right !== false || ! ( run.phase === 'unhappy' || ( run.phase === 'over' && run.ended === 'hearts' ) ) ) {
		return;
	}
	const ticket = layout.ticket( customer.answer.length );
	plate( ctx, ticket.tick, palette.paper, palette.ink );
	plate( ctx, ticket, palette.paper, palette.ink );
	// The tab and the ticket are one piece of paper.
	ctx.fillStyle = palette.paper;
	ctx.fillRect( ticket.x, ticket.tick.y + 1, 1, ticket.tick.height - 2 );
	glyph( ctx, TICK_ART, palette.mossDeep, ticket.tick.x + 2, ticket.tick.y + 2 );
	customer.answer.forEach( ( id, place ) => drawPastry( ctx, palette, id, ticket.items[ place ].x, ticket.items[ place ].y ) );
}

/** The counter: patience, the box with its slots, and the bell. */
function drawCounter( ctx, { layout, palette, run, scene, still, time } ) {
	const { width, counterY, shelf, box, bell } = layout;
	const customer = run.customer;
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( 0, counterY, width, shelf.y - counterY );
	ctx.fillStyle = palette.haze;
	ctx.fillRect( 0, counterY, width, 1 );

	// The strip along the counter. While the bubble is open it shows how long the bubble has left, in
	// dashes; once it closes it shows the customer's patience, solid and notched in quarters. Either
	// turns to the colour of danger when it is nearly gone.
	const strip = layout.patience;
	ctx.fillStyle = palette.ink;
	ctx.fillRect( strip.x, strip.y, strip.width, strip.height );
	if ( run.phase === 'show' ) {
		const left = Math.max( 0, run.clock / customer.view );
		const full = Math.round( strip.width * left );
		ctx.fillStyle = left < 0.25 ? palette.ember : palette.volt;
		for ( let x = 0; x < full; x += 5 ) {
			ctx.fillRect( strip.x + x, strip.y, Math.min( 3, full - x ), strip.height );
		}
	} else if ( run.phase === 'fill' || run.phase === 'settle' ) {
		const left = customer.left / customer.patience;
		ctx.fillStyle = left < 0.25 ? palette.ember : palette.ice;
		ctx.fillRect( strip.x, strip.y, Math.round( strip.width * left ), strip.height );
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
	} );
	if ( judged && customer.right === false ) {
		// Every slot that does not match the pastry above it is crossed, the ones never filled included.
		slots.forEach( ( slot, place ) => {
			if ( run.box[ place ] !== customer.answer[ place ] ) {
				glyph( ctx, CROSS_ART, palette.ember, slot.x + 9, slot.y + 9 );
			}
		} );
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
	// The cells that have just changed, for as long as the customer is still walking up.
	const marked = run.phase === 'enter' ? run.marked : [];
	const flash = ! still && Math.floor( scene.shelfNews * 6 ) % 2 === 1;
	cells.forEach( ( cell, index ) => {
		const fresh = marked.includes( index );
		// Open for tapping: a lit cell with a bright edge. Not yet: a dark one. The bakes themselves never change.
		plate( ctx, cell, open || ( fresh && flash ) ? palette.dusk : palette.night, fresh ? palette.volt : open ? palette.paper : palette.haze );
		if ( fresh ) {
			// A changed cell: a second outline inside the first and a heavy bracket at each corner, which hold still.
			ctx.fillStyle = palette.volt;
			ctx.fillRect( cell.x + 2, cell.y + 2, cell.width - 4, 1 );
			ctx.fillRect( cell.x + 2, cell.y + cell.height - 3, cell.width - 4, 1 );
			ctx.fillRect( cell.x + 2, cell.y + 2, 1, cell.height - 4 );
			ctx.fillRect( cell.x + cell.width - 3, cell.y + 2, 1, cell.height - 4 );
			ctx.fillStyle = palette.paper;
			for ( const [ right, bottom ] of [ [ 0, 0 ], [ 1, 0 ], [ 0, 1 ], [ 1, 1 ] ] ) {
				const x = right ? cell.x + cell.width - 9 : cell.x + 2;
				const y = bottom ? cell.y + cell.height - 9 : cell.y + 2;
				ctx.fillRect( x, bottom ? y + 5 : y, 7, 2 );
				ctx.fillRect( right ? x + 5 : x, y, 2, 7 );
			}
		}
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
	drawTicket( ctx, view );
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
 * @return {?Object} The rectangle the picture was drawn in, or null if there was no room for one.
 */
export function drawTitle( ctx, palette, zone, hop ) {
	// The biggest picture that fits: big bakes with people, big bakes, small bakes with people, small bakes.
	const fits = [ [ 2, true ], [ 2, false ], [ 1, true ], [ 1, false ] ].find( ( [ size, people ] ) => zone.width >= ( ICON * size + 6 ) * 3 + 4 && zone.height >= ICON * size * 2 + 8 + ( people ? 38 : 0 ) + 4 );
	if ( ! fits ) {
		return null;
	}
	const [ size, people ] = fits;
	const pitch = ICON * size + 6;
	const tall = ICON * size * 2 + 8 + ( people ? 38 : 0 );
	const left = zone.x + Math.round( ( zone.width - pitch * 3 + 6 ) / 2 );
	const top = zone.y + Math.round( ( zone.height - tall ) / 2 );
	for ( let id = 0; id < 6; id++ ) {
		drawPastry( ctx, palette, id, left + ( id % 3 ) * pitch, top + Math.floor( id / 3 ) * ( ICON * size + 8 ) + ( id === hop ? -2 : 0 ), size );
	}
	if ( people ) {
		const feet = top + tall - 1;
		const start = zone.x + Math.round( ( zone.width - LINE_UP.length * 22 + 6 ) / 2 );
		ctx.fillStyle = palette.haze;
		ctx.fillRect( start - 4, feet, LINE_UP.length * 22 + 2, 1 );
		LINE_UP.forEach( ( who, place ) => drawFigure( ctx, palette, who, start + place * 22, feet ) );
	}
	// Where the picture is, for a check to see that it stays in its room: a hop takes it 2 higher.
	return { x: Math.min( left, zone.x + Math.round( ( zone.width - LINE_UP.length * 22 + 6 ) / 2 ) - 4 ), y: top - 2, width: Math.max( pitch * 3 - 6, people ? LINE_UP.length * 22 + 2 : 0 ), height: tall + 2 };
}
