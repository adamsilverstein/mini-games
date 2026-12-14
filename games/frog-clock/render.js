/**
 * Draws the clock: the pond behind it, the dial plate and the arch over it,
 * the face with its numerals, the three hands, the frog on its lily pad,
 * the tongue, and whatever has landed on the rim. Everything is placed by
 * layout.js and coloured by palette role, so both looks are drawn by the
 * same code.
 *
 * The face is an old clock's: a cream dial with ink numerals inside a dark
 * ring that the flies land on, in a brass rim. The hands and the tongue
 * are drawn exactly where the rules have them, at the widths the rules
 * give them, so what looks like a touch is one. The scene keeps only the
 * small motions that are not part of the rules: a fly leaving, points
 * popping up, the hand that blocked a flick flashing. With reduced motion
 * nothing flashes, shakes or circles: each has a still mark that says the
 * same thing.
 */

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { TAU, DEG, SESSION, FACE, HANDS, TONGUE, ARRIVE, RESTLESS, ticks } from './rules.js';
import { handAngles, turnAt } from './clock.js';
import { flyAngle, isLit } from './plan.js';
import { RIM } from './layout.js';
import { FROG, KNOT, FLY_ART, SPARK, AIM_ART, DIGITS, LETTERS, ROMAN, NUMERALS, LILY, LOST_HEART, SPANDREL } from './sprites.js';

// Seconds: a fly takes to fly off, points stay up, the blocking hand flashes, the frog swallows.
const AWAY = 0.35;
const POP = 0.8;
const FLASH = 0.6;
const GULP = 0.35;
// Seconds the tongue is held where a hand caught it before it is tied in a knot, and a spark shows where a fly was taken.
const CAUGHT = 0.15;
const TAKEN = 0.1;
// Seconds a lost heart stays up beside the frog, the frog stays the colour of a sting, and the place a wasp stung stays lit.
const HURT = 1.1;
const SMART = 0.7;
const STUNG = 0.5;
// Seconds the rim flashes when the clock strikes.
const CHIME = 0.9;
// How far in from the flies' ring the points for a catch are drawn: clear of the thumb that made it.
const POP_IN = 34;
// The least the points may be tall, in CSS pixels.
const POP_TALL = 15;
// A firefly's glow is drawn whole only while it has this long left to glow: a small glow is about to go out.
// keep: a firefly that leaves is drawn with the lamp it had as it left. The check turns it off to see that it would notice.
export const GLOW = { safe: ticks( 0.45 ), keep: true };
// How far out the ring round the dial is, in units of the face: the flies land outside it.
const DIAL = 72;

/*
 * The tones that differ between the looks. Sepia is one hue, so the tongue
 * cannot be told from the cream dial and the brass hands by its colour: it
 * is drawn dark with a light line down it, where a hand is light with a
 * dark slot. And the frog, brown on brown, sits on a pad a clear step
 * darker than itself. Neither uses the colour of danger.
 */
const TONES = {
	neon: { tongue: 'hot', core: '', pad: 'mossDeep', padLight: 'moss' },
	sepia: { tongue: 'hotDeep', core: 'hot', pad: 'ultraDeep', padLight: 'mossDeep' },
};
const tonesFor = ( look ) => TONES[ look ] || TONES.neon;

/** @return {Object} What the scene remembers between frames. */
export function createScene() {
	return {
		// Flies on their way off the face: { fly, angle, age, lit, full }, the last two the glow of a firefly.
		away: [],
		// Points over a catch: { angle, points, close, age }.
		pops: [],
		// The hand that blocked the last flick, where the tongue was and how far out it had got: { hand, angle, reach, age }.
		pinch: null,
		// Where a flick found nothing: { angle, age, dark }.
		miss: null,
		// A heart just lost: { age }. Where a wasp stung: { angle, age }. Where a fly was taken: { angle, age, fly }.
		hurt: null,
		sting: null,
		taken: null,
		gulp: 9,
		stung: 9,
		chime: 9,
		// Which way the frog looks: the angle of the last thing to land.
		gaze: null,
	};
}

/**
 * Moves the scene's clocks on.
 *
 * @param {Object} scene
 * @param {number} step  Seconds.
 */
export function stepScene( scene, step ) {
	for ( const key of [ 'gulp', 'stung', 'chime' ] ) {
		scene[ key ] += step;
	}
	for ( const list of [ scene.away, scene.pops ] ) {
		for ( const each of list ) {
			each.age += step;
		}
	}
	scene.away = scene.away.filter( ( each ) => each.age < AWAY );
	scene.pops = scene.pops.filter( ( each ) => each.age < POP );
	for ( const key of [ 'pinch', 'miss', 'hurt', 'sting', 'taken' ] ) {
		if ( scene[ key ] ) {
			scene[ key ].age += step;
		}
	}
}

/** How far out the tip is, in units of the face, this many ticks into a flick: out fast and slowing, back slow and quickening. */
export function tongueReach( age ) {
	if ( age <= TONGUE.extend ) {
		const share = age / TONGUE.extend;
		return FACE.ring * ( 1 - ( 1 - share ) * ( 1 - share ) );
	}
	const share = Math.min( 1, ( age - TONGUE.extend ) / TONGUE.retract );
	return FACE.ring * ( 1 - share * share );
}

/**
 * Tells the scene what happened.
 *
 * @param {Object} scene
 * @param {Object} event From the run.
 * @param {number} tick  When.
 */
export function sceneEvent( scene, event, tick ) {
	switch ( event.type ) {
		case 'land':
			scene.gaze = event.fly;
			break;
		case 'left':
			// A firefly that leaves dark stays dark: lit, it would look like one still worth a flick. Nor is its glow
			// ever the full one that says it is safe to go for.
			scene.away.push( { fly: event.fly, angle: flyAngle( event.fly, tick ), age: 0, lit: ! GLOW.keep || isLit( event.fly, tick ), full: ! GLOW.keep } );
			break;
		case 'drop':
			// Dropped from the tongue: it was lit when it was caught.
			scene.away.push( { fly: event.fly, angle: flyAngle( event.fly, tick ), age: 0, lit: true, full: true } );
			break;
		case 'catch':
			scene.taken = { angle: flyAngle( event.fly, tick ), age: 0, fly: event.fly };
			break;
		case 'gulp':
			scene.gulp = 0;
			// Where it was taken: a dragonfly is reckoned to fly on after that, and the points would follow it.
			scene.pops.push( { angle: scene.taken && scene.taken.fly === event.fly ? scene.taken.angle : flyAngle( event.fly, tick ), points: event.points, close: event.close, age: 0 } );
			break;
		case 'pinch':
			// Held for a moment where it was caught: never drawn shorter than just past the hand's own root.
			scene.pinch = { hand: event.hand, angle: event.angle, reach: Math.max( FACE.pad + 16, tongueReach( event.age ) ), age: 0 };
			// The first pinch of a first session costs nothing, and shows nothing lost.
			scene.hurt = event.spared ? scene.hurt : { age: 0 };
			// A pinch is not a sting: the frog is not left the colour of one.
			scene.stung = 9;
			break;
		case 'sting':
			scene.stung = 0;
			scene.pinch = null;
			scene.hurt = { age: 0 };
			scene.sting = { angle: flyAngle( event.fly, tick ), age: 0 };
			// The wasp is seen to fly off, none the worse.
			scene.away.push( { fly: event.fly, angle: flyAngle( event.fly, tick ), age: 0 } );
			break;
		case 'miss':
			scene.miss = { angle: event.angle, age: 0, dark: event.dark };
			break;
		case 'chime':
			scene.chime = 0;
			break;
		case 'round':
			scene.pinch = null;
			break;
	}
}

// One set of colours for each sprite, worked out once for each palette.
const legends = new WeakMap();
const colours = ( palette, legend ) => Object.fromEntries( Object.entries( legend ).map( ( [ key, role ] ) => [ key, palette[ role ] ] ) );

function legendsFor( palette ) {
	if ( ! legends.has( palette ) ) {
		const flies = {};
		for ( const [ type, art ] of Object.entries( FLY_ART ) ) {
			flies[ type ] = colours( palette, art.legend );
			if ( art.dark ) {
				flies[ `${ type }Dark` ] = colours( palette, { ...art.legend, ...art.dark } );
			}
		}
		legends.set( palette, {
			frog: colours( palette, FROG.legend ),
			// Stung, the frog is the colour of danger all over.
			stung: colours( palette, { ...FROG.legend, g: 'ember', d: 'emberDeep' } ),
			lily: colours( palette, LILY.legend ),
			knot: colours( palette, KNOT.legend ),
			spandrel: colours( palette, SPANDREL.legend ),
			flies,
		} );
	}
	return legends.get( palette );
}

/**
 * A line of whole pixels with even steps: one run of `width` cells for each
 * step along its longer axis. A hand or the tongue drawn this way has the
 * same number of pixels across at every step, so it never wavers between
 * two thicknesses as it turns.
 */
function line( ctx, fromX, fromY, toX, toY, width, colour ) {
	ctx.fillStyle = colour;
	const x0 = Math.round( fromX );
	const y0 = Math.round( fromY );
	const x1 = Math.round( toX );
	const y1 = Math.round( toY );
	const wide = Math.abs( x1 - x0 ) >= Math.abs( y1 - y0 );
	const steps = Math.max( 1, wide ? Math.abs( x1 - x0 ) : Math.abs( y1 - y0 ) );
	const lead = Math.floor( width / 2 );
	for ( let step = 0; step <= steps; step++ ) {
		const x = Math.round( x0 + ( ( x1 - x0 ) * step ) / steps );
		const y = Math.round( y0 + ( ( y1 - y0 ) * step ) / steps );
		if ( wide ) {
			ctx.fillRect( x, y - lead, 1, width );
		} else {
			ctx.fillRect( x - lead, y, width, 1 );
		}
	}
}

/** A sprite with its middle on a point. */
function stamp( ctx, rows, legend, x, y, size = 1 ) {
	sprite( ctx, rows, legend, Math.round( x - ( rows[ 0 ].length * size ) / 2 ), Math.round( y - ( rows.length * size ) / 2 ), size );
}

const OUTLINE = [ [ -1, 0 ], [ 1, 0 ], [ 0, -1 ], [ 0, 1 ], [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ];

/** A one colour sprite with its middle on a point and an ink line round it, so that it reads on the cream dial as on the dark ring. */
function mark( ctx, palette, rows, x, y, colour, size = 1 ) {
	for ( const [ across, down ] of OUTLINE ) {
		stamp( ctx, rows, { p: palette.ink }, x + across, y + down, size );
	}
	stamp( ctx, rows, { p: colour }, x, y, size );
}

const turned = ( rows ) => Array.from( { length: rows[ 0 ].length }, ( unused, column ) => rows.map( ( row ) => row[ column ] ).join( '' ) );
const flipped = ( rows ) => rows.map( ( row ) => row.split( '' ).reverse().join( '' ) );

/** How wide a hand or the tongue is drawn, in art pixels. */
export function drawnWidth( width, layout ) {
	return Math.max( 1, Math.round( width * layout.unit ) );
}

/** One numeral of the dial, its middle on its place: strokes 7 tall, a bar over and under. */
function drawNumeral( ctx, layout, hour, tone ) {
	const numeral = NUMERALS[ hour ];
	const middle = layout.point( ( hour * TAU ) / 12, FACE.numerals );
	const width = numeral.split( '' ).reduce( ( sum, stroke ) => sum + ROMAN[ stroke ][ 0 ].length + 1, -1 );
	let left = Math.round( middle.x - width / 2 );
	const top = Math.round( middle.y - 3.5 );
	ctx.fillStyle = tone;
	ctx.fillRect( left - 1, top - 1, width + 2, 1 );
	ctx.fillRect( left - 1, top + 7, width + 2, 1 );
	for ( const stroke of numeral ) {
		sprite( ctx, ROMAN[ stroke ], { p: tone }, left, top, 1 );
		left += ROMAN[ stroke ][ 0 ].length + 1;
	}
	return { left: Math.round( middle.x - width / 2 ) - 1, top: top - 1, width: width + 2, height: 9 };
}

/** The parts of the clock that never move: rim, the dark ring, the cream dial, minute marks and numerals. */
function paintFace( ctx, layout, palette, numerals = true ) {
	const { x, y } = layout.centre;
	const { radius, unit } = layout;
	// Brass with a bevel: a line of light round the top left, shade round the bottom right.
	disc( ctx, x, y, radius, palette.ink );
	disc( ctx, x, y, radius - 1, palette.voltDeep );
	disc( ctx, x - 1, y - 1, radius - 2, palette.volt );
	disc( ctx, x, y, radius - 3, palette.voltDeep );
	disc( ctx, x, y, radius - RIM + 1, palette.ink );
	// The dark ring the flies land on.
	disc( ctx, x, y, radius - RIM, palette.night );
	// The dial inside it: cream enamel in a thin brass ring, with a crescent of shade at the bottom right.
	const dial = Math.round( DIAL * unit );
	disc( ctx, x, y, dial + 1, palette.ink );
	disc( ctx, x, y, dial, palette.voltDeep );
	disc( ctx, x, y, dial - 1, palette.ink );
	disc( ctx, x, y, dial - 2, palette.mist );
	disc( ctx, x - 1, y - 1, dial - 3, palette.paper );
	for ( let tick = 0; tick < 60; tick++ ) {
		const angle = ( tick * TAU ) / 60;
		const outer = layout.point( angle, 98 );
		if ( tick % 5 ) {
			ctx.fillStyle = palette.haze;
			ctx.fillRect( Math.round( outer.x ), Math.round( outer.y ), 1, 1 );
		} else {
			// The quarter hours are twice as wide.
			const inner = layout.point( angle, 93 );
			line( ctx, inner.x, inner.y, outer.x, outer.y, tick % 15 ? 1 : 2, palette.paper );
		}
	}
	if ( numerals ) {
		NUMERALS.forEach( ( unused, hour ) => drawNumeral( ctx, layout, hour, palette.ink ) );
	}
}

/**
 * Everything behind the clock: the night, the arch over the dial with the
 * moon in it, the square dial plate with an ornament in each corner, and
 * under it the water with the clock's light on it, lilies and reeds.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} layout
 * @param {Object} palette
 * @param {number} hour    Which hour of the session, from 0: the moon moves a third of the way across the arch for each.
 */
function paintPond( ctx, layout, palette, hour ) {
	const { width, height, plate, arch, plaque } = layout;
	const { x } = layout.centre;
	const radius = layout.radius;
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, width, height );
	const water = Math.min( height - 8, plate.y + plate.size - 1 );
	// Stars over everything above the water.
	ctx.fillStyle = palette.haze;
	for ( let star = 0; star < 26; star++ ) {
		const starX = ( star * 53 + 11 ) % width;
		const starY = layout.top + ( ( star * 37 + 5 ) % Math.max( 1, water - layout.top ) );
		ctx.fillRect( starX, starY, 1, 1 );
	}
	// The water.
	ctx.fillStyle = palette.night;
	ctx.fillRect( 0, water, width, height - water );
	ctx.fillStyle = dither( ctx, palette.dusk, 4 );
	for ( let row = water + 5; row < height; row += 7 ) {
		ctx.fillRect( ( row * 13 ) % 17, row, width, 1 );
	}
	// The clock's own light on the water: broken bars of brass under it.
	ctx.fillStyle = palette.voltDeep;
	for ( let row = 0; row < 4; row++ ) {
		const span = Math.round( radius * ( 0.8 - row * 0.17 ) );
		for ( let across = -span; across < span; across += 6 ) {
			ctx.fillRect( x + across + ( row % 2 ) * 3, water + 3 + row * 4, 3, 1 );
		}
	}
	// The arch over the dial, when there is room: a window of night sky with the moon in it.
	if ( arch ) {
		const foot = plate.y + 1;
		disc( ctx, x, foot, arch, palette.ink );
		disc( ctx, x, foot, arch - 1, palette.voltDeep );
		disc( ctx, x - 1, foot - 1, arch - 2, palette.volt );
		disc( ctx, x, foot, arch - 2, palette.voltDeep );
		disc( ctx, x, foot, arch - 3, palette.ink );
		disc( ctx, x, foot, arch - 4, palette.night );
		// The sky is kept plain along the foot of a tall arch, where the line of coaching lies.
		const clear = plaque ? plaque + 2 : 0;
		ctx.fillStyle = palette.mist;
		for ( let star = 0; star < 14; star++ ) {
			const angle = ( ( ( star * 47 ) % 170 ) + 5 ) * DEG;
			const reach = ( ( star * 29 ) % ( arch - 10 ) ) + 3;
			const up = Math.sin( angle ) * reach;
			if ( up > clear ) {
				ctx.fillRect( Math.round( x - Math.cos( angle ) * reach ), Math.round( foot - up ), 1, 1 );
			}
		}
		// The moon crosses the arch as the hours go by: left, middle, right.
		const up = Math.max( Math.round( arch * 0.5 ), clear + 8 );
		const most = Math.sqrt( Math.max( 0, ( arch - 12 ) * ( arch - 12 ) - up * up ) );
		const across = Math.max( -most, Math.min( most, ( hour - 1 ) * arch * 0.36 ) );
		const moon = { x: Math.round( x + across ), y: foot - up };
		disc( ctx, moon.x, moon.y, 7, palette.ink );
		disc( ctx, moon.x, moon.y, 6, palette.paper );
		disc( ctx, moon.x - 3, moon.y - 2, 5, palette.night );
	}
	// The dial plate: a square of brass edged wood behind the round face, an ornament in each corner.
	ctx.fillStyle = palette.ink;
	ctx.fillRect( plate.x, plate.y, plate.size, plate.size );
	ctx.fillStyle = palette.voltDeep;
	ctx.fillRect( plate.x + 1, plate.y + 1, plate.size - 2, plate.size - 2 );
	ctx.fillStyle = palette.volt;
	ctx.fillRect( plate.x + 1, plate.y + 1, plate.size - 2, 1 );
	ctx.fillRect( plate.x + 1, plate.y + 1, 1, plate.size - 2 );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( plate.x + 2, plate.y + 2, plate.size - 4, plate.size - 4 );
	ctx.fillStyle = palette.night;
	ctx.fillRect( plate.x + 3, plate.y + 3, plate.size - 6, plate.size - 6 );
	ctx.fillStyle = dither( ctx, palette.dusk, 8 );
	ctx.fillRect( plate.x + 3, plate.y + 3, plate.size - 6, plate.size - 6 );
	const legend = legendsFor( palette ).spandrel;
	const rows = SPANDREL.rows;
	const far = plate.size - 4 - rows.length;
	sprite( ctx, rows, legend, plate.x + 4, plate.y + 4, 1 );
	sprite( ctx, flipped( rows ), legend, plate.x + far, plate.y + 4, 1 );
	sprite( ctx, [ ...rows ].reverse(), legend, plate.x + 4, plate.y + far, 1 );
	sprite( ctx, flipped( [ ...rows ].reverse() ), legend, plate.x + far, plate.y + far, 1 );
	// Lily pads on the water, and reeds in front at the foot of the screen.
	if ( height - water >= 16 ) {
		const lily = legendsFor( palette ).lily;
		sprite( ctx, LILY.rows, lily, 24, Math.min( height - 13, water + 22 ), 1 );
		sprite( ctx, flipped( LILY.rows ), lily, width - 44, Math.min( height - 13, water + 34 ), 1 );
		for ( const side of [ 0, 1 ] ) {
			for ( const [ inset, tall, head ] of [ [ 3, 34, true ], [ 7, 20, false ], [ 11, 44, true ], [ 15, 14, false ] ] ) {
				const stalk = side ? width - 1 - inset : inset;
				const top = Math.max( water + 4, height - tall );
				ctx.fillStyle = palette.mossDeep;
				ctx.fillRect( stalk, top, 1, height - top );
				if ( head && height - top > 16 ) {
					ctx.fillStyle = palette.ink;
					ctx.fillRect( stalk - 2, top + 2, 5, 10 );
					ctx.fillStyle = palette.voltDeep;
					ctx.fillRect( stalk - 1, top + 3, 3, 8 );
					ctx.fillStyle = palette.moss;
					ctx.fillRect( stalk, top - 2, 1, 4 );
				}
			}
		}
	}
}

// The pond and the face, painted once for each size, look and hour and then copied every frame.
let backdrop = { key: '', canvas: null };

function background( layout, palette, hour ) {
	const key = [ layout.width, layout.height, layout.centre.y, layout.radius, layout.top, layout.arch, layout.plaque, palette.void, palette.volt, hour ].join();
	if ( backdrop.key !== key ) {
		const canvas = new OffscreenCanvas( layout.width, layout.height );
		const ctx = canvas.getContext( '2d' );
		paintPond( ctx, layout, palette, hour );
		paintFace( ctx, layout, palette );
		backdrop = { key, canvas };
	}
	return backdrop.canvas;
}

// The brass of the rim painted over in another tone, from twelve round to some part of the way: kept by name, and
// painted again only when it has moved on a step.
const bands = new Map();
const RIM_STEPS = 720;

/**
 * Part of the rim in other tones. The rim is the timer: from twelve round
 * to the minute hand it has gone dull, and what is still brass is how much
 * of the hour is left. And when the clock strikes the whole of it flashes.
 *
 * @param {string} name    Which band this is, for keeping it.
 * @param {Object} layout
 * @param {string} tone    The colour of the band.
 * @param {string} edge    The colour of its innermost pixel.
 * @param {number} share   How far round from twelve it goes, 0 to 1.
 * @return {OffscreenCanvas|null} To be drawn over the face, or nothing if it goes no way round.
 */
function rimBand( name, layout, tone, edge, share ) {
	const step = Math.round( Math.max( 0, Math.min( 1, share ) ) * RIM_STEPS );
	if ( step === 0 ) {
		return null;
	}
	const key = [ layout.width, layout.height, layout.centre.y, layout.radius, tone, step ].join();
	const kept = bands.get( name );
	if ( ! kept || kept.key !== key ) {
		const canvas = kept && kept.canvas.width === layout.width && kept.canvas.height === layout.height ? kept.canvas : new OffscreenCanvas( layout.width, layout.height );
		const ctx = canvas.getContext( '2d' );
		ctx.clearRect( 0, 0, layout.width, layout.height );
		const { x, y } = layout.centre;
		const outer = layout.radius - 1;
		const inner = layout.radius - RIM + 2;
		const end = ( step / RIM_STEPS ) * TAU;
		// Every pixel of the band whose middle lies between twelve and the end.
		for ( let down = -outer; down <= outer; down++ ) {
			for ( let across = -outer; across <= outer; across++ ) {
				const far = Math.hypot( across, down );
				if ( far > outer + 0.3 || far < inner - 0.3 ) {
					continue;
				}
				const angle = ( Math.atan2( across, -down ) + TAU ) % TAU;
				if ( angle <= end ) {
					ctx.fillStyle = far < inner + 0.7 ? edge : tone;
					ctx.fillRect( x + across, y + down, 1, 1 );
				}
			}
		}
		bands.set( name, { key, canvas } );
	}
	return bands.get( name ).canvas;
}

/**
 * One hand, from under the lily pad to its tip, as wide as the rules say it
 * is. The two brass hands are pierced with a dark slot and end in a shape
 * of their own, a round one on the hour hand and a point on the minute
 * hand, so that neither is ever one plain bar like the tongue. The second
 * hand is a thin line in the colour of danger. The hand that has just
 * blocked a flick is lit: the brass ones in the colour of danger, the
 * second hand in white.
 */
function drawHand( ctx, layout, palette, hand, angle, lit ) {
	const width = drawnWidth( hand.width, layout );
	const { x, y } = layout.centre;
	const tip = layout.point( angle, hand.length );
	if ( hand.name === 'second' ) {
		line( ctx, x, y, tip.x, tip.y, width + 2, palette.ink );
		line( ctx, x, y, tip.x, tip.y, width, lit ? palette.paper : palette.ember );
		return;
	}
	const body = lit ? palette.ember : palette.voltDeep;
	const round = hand.name === 'hour';
	// The shaft stops short, and the end is drawn on it.
	const neck = layout.point( angle, hand.length - ( round ? width / 2 : width ) / layout.unit );
	line( ctx, x, y, neck.x, neck.y, width + 2, palette.ink );
	if ( round ) {
		disc( ctx, neck.x, neck.y, width / 2 + 1, palette.ink );
		line( ctx, x, y, neck.x, neck.y, width, body );
		disc( ctx, neck.x, neck.y, width / 2, body );
	} else {
		line( ctx, neck.x, neck.y, tip.x, tip.y, 3, palette.ink );
		line( ctx, x, y, neck.x, neck.y, width, body );
		line( ctx, neck.x, neck.y, tip.x, tip.y, 1, body );
	}
	if ( width > 4 ) {
		const from = layout.point( angle, FACE.pad + 4 );
		const to = layout.point( angle, hand.length - ( round ? width * 1.2 : width * 1.6 ) / layout.unit );
		line( ctx, from.x, from.y, to.x, to.y, width - 4, palette.ink );
		if ( round ) {
			disc( ctx, neck.x, neck.y, Math.max( 1, width / 2 - 2 ), palette.ink );
		}
	}
}

/**
 * The lily pad on the centre pin. The hands go under it; the frog and the
 * tongue go over it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} layout
 * @param {Object} palette
 * @param {number} least   The least its radius may be, in art pixels: the frog has to fit on it.
 * @param {Object} tones   From TONES.
 */
function drawPad( ctx, layout, palette, least = 0, tones = TONES.neon ) {
	const { x, y } = layout.centre;
	const radius = Math.max( least, Math.round( FACE.pad * layout.unit ) );
	const reach = radius / layout.unit;
	disc( ctx, x, y, radius, palette.ink );
	disc( ctx, x, y, radius - 1, palette[ tones.pad ] );
	disc( ctx, x - 1, y - 1, radius - 3, dither( ctx, palette[ tones.padLight ], 2 ) );
	for ( const vein of [ 20, 75, 200, 255, 310 ] ) {
		const from = layout.point( vein * DEG, reach * 0.3 );
		const to = layout.point( vein * DEG, reach * 0.85 );
		line( ctx, from.x, from.y, to.x, to.y, 1, palette[ tones.padLight ] );
	}
	// The notch every lily pad has: a wedge of the dial showing through, widening to the edge.
	[ [ 0.5, 0.7, 1 ], [ 0.7, 0.86, 2 ], [ 0.86, 1.04, 3 ] ].forEach( ( [ start, end, wide ] ) => {
		const from = layout.point( 128 * DEG, reach * start );
		const to = layout.point( 128 * DEG, reach * end );
		line( ctx, from.x, from.y, to.x, to.y, wide, palette.paper );
	} );
}

/**
 * The frog, its mouth on the centre pin.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} layout
 * @param {Object} palette
 * @param {Object} how
 * @param {string} how.frame sit, puff, open, gulp, dazed or stung.
 * @param {Object} how.look  Which way it looks: x and y, each -1, 0 or 1.
 */
function drawFrog( ctx, layout, palette, { frame, look } ) {
	const { x, y } = layout.centre;
	const set = legendsFor( palette );
	const left = x - FROG.mouth.x;
	const top = y - FROG.mouth.y;
	sprite( ctx, FROG[ frame ], frame === 'stung' ? set.stung : set.frog, left, top, 1 );
	if ( FROG.baked.includes( frame ) ) {
		return;
	}
	for ( const eye of FROG.eyes ) {
		const pupilX = left + eye.x - 1 + look.x * 2;
		const pupilY = top + eye.y - 1 + look.y;
		ctx.fillStyle = palette.ink;
		ctx.fillRect( pupilX, pupilY, 3, 3 );
		ctx.fillStyle = palette.paper;
		ctx.fillRect( pupilX, pupilY, 1, 1 );
	}
}

function drawTongue( ctx, layout, palette, angle, reach, slack, tones = TONES.neon ) {
	const width = drawnWidth( TONGUE.width, layout );
	// On its way back it goes slack and ripples, like elastic let go.
	const points = [];
	const parts = 8;
	for ( let part = 0; part <= parts; part++ ) {
		const along = part / parts;
		const sway = slack * Math.sin( along * Math.PI * 3 ) * Math.sin( along * Math.PI );
		const at = layout.point( angle, reach * along );
		points.push( { x: at.x + Math.cos( angle ) * sway, y: at.y + Math.sin( angle ) * sway } );
	}
	const body = palette[ tones.tongue ];
	// In the look that has one, a light line down the middle of a tongue wide enough to hold it.
	const strokes = [ [ width + 2, palette.ink ], [ width, body ], ...( tones.core && width >= 3 ? [ [ 1, palette[ tones.core ] ] ] : [] ) ];
	for ( const [ wide, colour ] of strokes ) {
		for ( let part = 0; part < parts; part++ ) {
			line( ctx, points[ part ].x, points[ part ].y, points[ part + 1 ].x, points[ part + 1 ].y, wide, colour );
		}
	}
	// A round wet tip with a glint on it: no hand ends like this.
	const tip = points[ parts ];
	disc( ctx, tip.x, tip.y, 4, palette.ink );
	disc( ctx, tip.x, tip.y, 3, body );
	ctx.fillStyle = palette.paper;
	ctx.fillRect( Math.round( tip.x ) - 2, Math.round( tip.y ) - 2, 2, 1 );
	ctx.fillRect( Math.round( tip.x ) - 2, Math.round( tip.y ) - 1, 1, 1 );
	return tip;
}

/** One insect, its middle on a point. */
function drawFly( ctx, palette, fly, x, y, { frame = 0, lit = true, full = true, heading = 0 } = {} ) {
	const set = legendsFor( palette ).flies;
	const art = FLY_ART[ fly.type ];
	let rows = art.frames[ frame % art.frames.length ];
	if ( fly.type === 'dragon' ) {
		// Flying the way it is going: along the top and bottom of the face it is level, up the sides it is on end.
		const across = Math.cos( heading ) * Math.sign( fly.speed || 1 );
		const down = Math.sin( heading ) * Math.sign( fly.speed || 1 );
		if ( Math.abs( across ) >= Math.abs( down ) ) {
			rows = across < 0 ? flipped( rows ) : rows;
		} else {
			rows = down < 0 ? turned( rows ).reverse() : turned( rows );
		}
	}
	if ( fly.type === 'firefly' && lit ) {
		// A full glow is safe to go for. When the glow is about to go out the outer ring of it is gone: a
		// smaller glow, with motion or without, is a gamble.
		if ( full ) {
			disc( ctx, x, y + 2, 10, dither( ctx, palette.volt, 3 ) );
		}
		disc( ctx, x, y + 2, 7, dither( ctx, palette.volt, 6 ) );
	}
	stamp( ctx, rows, fly.type === 'firefly' && ! lit ? set.fireflyDark : set[ fly.type ], x, y );
}

/**
 * How many art pixels to a cell the digits are drawn at: as few as make
 * them tall enough to read on this screen.
 *
 * @param {Object} layout
 * @return {number}
 */
export function digitSize( layout ) {
	return Math.max( 1, Math.ceil( POP_TALL / ( 7 * ( layout.pixel || 2 ) ) ) );
}

/** Words in the digits and letters, outlined so they read over anything, their middle on a point. Returns how wide they are. */
function drawDigits( ctx, palette, text, x, y, colour, size ) {
	const width = ( text.length * 6 - 1 ) * size;
	const left = Math.round( x - width / 2 );
	const top = Math.round( y - ( 7 * size ) / 2 );
	for ( const [ across, down, fill ] of [ ...OUTLINE.map( ( [ dx, dy ] ) => [ dx, dy, palette.ink ] ), [ 0, 0, colour ] ] ) {
		[ ...text ].forEach( ( character, place ) => sprite( ctx, DIGITS[ character ] || LETTERS[ character ], { p: fill }, left + place * 6 * size + across, top + down, size ) );
	}
	return width;
}

/** A heart lost: "-1" and a hollow heart, in the colour of danger, beside the frog. */
function drawLost( ctx, palette, x, y, size ) {
	const heart = LOST_HEART[ 0 ].length * size;
	const width = 11 * size + 3 + heart;
	drawDigits( ctx, palette, '-1', x - width / 2 + ( 11 * size ) / 2, y, palette.ember, size );
	const left = Math.round( x + width / 2 - heart );
	const top = Math.round( y - ( LOST_HEART.length * size ) / 2 );
	for ( const [ across, down, fill ] of [ ...OUTLINE.map( ( [ dx, dy ] ) => [ dx, dy, palette.ink ] ), [ 0, 0, palette.ember ] ] ) {
		sprite( ctx, LOST_HEART, { p: fill }, left + across, top + down, size );
	}
}

/**
 * Draws one frame of play.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  view
 * @param {Object}  view.run
 * @param {Object}  view.layout
 * @param {Object}  view.palette
 * @param {Object}  view.scene
 * @param {number}  view.time    Seconds, for the small motions.
 * @param {boolean} view.still   Reduced motion.
 * @param {number}  view.aim     The id of the fly a keyboard is aimed at, or -1.
 * @param {string}  view.look    neon or sepia.
 */
export function drawScene( ctx, { run, layout, palette, scene, time, still, aim = -1, look: which = 'neon' } ) {
	const tones = tonesFor( which );
	ctx.drawImage( background( layout, palette, run.round ), 0, 0 );
	const { clock, tick } = run;
	const { x, y } = layout.centre;
	const angles = handAngles( clock, tick );
	const size = digitSize( layout );

	// The rim: dull where the hour is spent, and all of it flashing as the clock strikes.
	const gone = rimBand( 'spent', layout, palette.dusk, palette.haze, angles[ 1 ] / TAU );
	if ( gone ) {
		ctx.drawImage( gone, 0, 0 );
	}
	if ( scene.chime < CHIME && ( still || Math.floor( scene.chime / 0.15 ) % 2 === 0 ) ) {
		ctx.drawImage( rimBand( 'chime', layout, palette.paper, palette.volt, 1 ), 0, 0 );
	}
	// In the breath before the next hour, its numeral is picked out in brass.
	if ( run.phase === 'rest' ) {
		const next = ( SESSION.firstHour + run.round + 1 ) % 12;
		const box = drawNumeral( ctx, layout, next, palette.ink );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( box.left - 3, box.top - 2, box.width + 6, box.height + 4 );
		ctx.fillStyle = palette.volt;
		ctx.fillRect( box.left - 2, box.top - 1, box.width + 4, box.height + 2 );
		drawNumeral( ctx, layout, next, palette.ink );
	}

	const beat = still ? 0 : Math.floor( time * 12 );
	const where = ( fly ) => {
		const angle = flyAngle( fly, tick );
		// It flies in from outside the rim.
		const coming = Math.max( 0, ( fly.land - tick ) / ARRIVE );
		return { angle, ...layout.point( angle, FACE.ring + coming * 24 ) };
	};
	const drawOne = ( fly ) => {
		const at = where( fly );
		const restless = fly.leave - tick <= RESTLESS;
		let frame = still ? 0 : ( beat * ( restless ? 2 : 1 ) + fly.id ) % 2;
		let across = 0;
		let down = 0;
		if ( fly.type === 'wasp' && ! still ) {
			// A wasp never sits still.
			across = Math.round( Math.sin( time * 19 + fly.id ) );
			down = Math.round( Math.cos( time * 23 + fly.id ) );
		} else if ( restless && fly.type !== 'dragon' ) {
			// About to go: it lifts off the face, and with motion it hops.
			down = still ? -2 : -( beat % 2 ) * 2;
			frame = still ? 1 : frame;
		}
		drawFly( ctx, palette, fly, Math.round( at.x ) + across, Math.round( at.y ) + down, { frame, lit: isLit( fly, tick ), full: isLit( fly, tick + GLOW.safe ), heading: at.angle } );
		if ( fly.type === 'golden' ) {
			for ( let star = 0; star < 3; star++ ) {
				const round = ( still ? 0 : time * 3 ) + ( star * TAU ) / 3;
				stamp( ctx, SPARK[ ( beat + star ) % 6 ? 0 : 1 ], { p: palette.paper }, at.x + Math.sin( round ) * 11, at.y - Math.cos( round ) * 10 );
			}
		}
		if ( fly.id === aim ) {
			stamp( ctx, AIM_ART, { p: palette.paper }, at.x, at.y, 2 );
		}
	};

	// A golden fly is behind the hand; everything else sits on the glass, over the hands.
	run.flies.filter( ( fly ) => fly.type === 'golden' ).forEach( drawOne );

	const pinch = scene.pinch && scene.pinch.age < FLASH ? scene.pinch : null;
	HANDS.forEach( ( hand, index ) => {
		const lit = Boolean( pinch ) && pinch.hand === hand.name && ( still || Math.floor( pinch.age / 0.075 ) % 2 === 0 );
		drawHand( ctx, layout, palette, hand, angles[ index ], lit );
	} );
	// A dot on the second hand's tip, on the side it is heading for: bright and in the middle when it has halted to turn.
	const turn = turnAt( clock, tick );
	const tip = layout.point( angles[ 2 ] + Math.sign( turn.speed ) * 2.2 * DEG, HANDS[ 2 ].length - 2 );
	if ( turn.speed === 0 ) {
		disc( ctx, tip.x, tip.y, 2, palette.ink );
		disc( ctx, tip.x, tip.y, 1, palette.paper );
	} else {
		ctx.fillStyle = palette.ember;
		ctx.fillRect( Math.round( tip.x ), Math.round( tip.y ), 1, 1 );
	}

	drawPad( ctx, layout, palette, 0, tones );

	const tongue = run.tongue;
	const dazed = run.daze > 0;
	// A hand has the tongue: for a moment it is held where it was caught, before anything else is shown.
	const caught = ! tongue && scene.pinch && scene.pinch.age < CAUGHT ? scene.pinch : null;
	// Then, for as long as the frog is dazed by it, the tongue hangs in a knot.
	const knotted = ! tongue && ! caught && dazed && Boolean( scene.pinch ) && scene.stung >= SMART;
	// The frog watches the last thing to land, for as long as it is there.
	const watched = scene.gaze && run.flies.includes( scene.gaze ) ? flyAngle( scene.gaze, tick ) : null;
	// With a tap kept for a fly still flying in, it faces that fly with its mouth open, so the tap is seen to have been taken.
	const facing = tongue ? tongue.angle : caught ? caught.angle : run.held ? run.held.angle : watched;
	const look = facing === null ? { x: 0, y: 0 } : { x: Math.round( Math.sin( facing ) * 1.2 ), y: Math.round( -Math.cos( facing ) * 0.8 ) };
	const idle = ! still && Math.floor( time * 2.5 ) % 6 === 0;
	let frame = 'sit';
	if ( scene.stung < SMART ) {
		// Stung: eyes screwed shut and throat swollen, in the colour of danger, held and not blinking.
		frame = 'stung';
	} else if ( knotted ) {
		frame = 'dazed';
	} else if ( tongue || caught || dazed || run.held ) {
		frame = 'open';
	} else if ( scene.gulp < GULP ) {
		frame = 'gulp';
	} else if ( idle ) {
		frame = 'puff';
	}
	drawFrog( ctx, layout, palette, { frame, look } );

	run.flies.filter( ( fly ) => fly.type !== 'golden' ).forEach( drawOne );

	for ( const each of scene.away ) {
		// With motion off it does not fly off: it is shown once, a little out past where it sat, until it is gone.
		const at = layout.point( each.angle, FACE.ring + ( still ? 10 : ( each.age / AWAY ) * 30 ) );
		drawFly( ctx, palette, each.fly, at.x, at.y, { frame: still ? 1 : Math.floor( each.age * 30 ) % 2, lit: each.lit ?? true, full: each.full ?? true, heading: each.angle } );
	}

	if ( tongue ) {
		const age = tick - tongue.from;
		const back = Math.max( 0, age - TONGUE.extend ) / TONGUE.retract;
		const end = drawTongue( ctx, layout, palette, tongue.angle, tongueReach( age ), still ? 0 : back * 2.5, tones );
		if ( tongue.carry ) {
			drawFly( ctx, palette, tongue.carry, end.x, end.y, { frame: 1, heading: tongue.angle } );
		}
	} else if ( caught ) {
		// Slack, from the mouth to where the hand has it.
		drawTongue( ctx, layout, palette, caught.angle, caught.reach, still ? 0 : 3, tones );
	} else if ( knotted ) {
		// Tied in a knot: it hangs out of the mouth, and swings unless motion is off.
		const swing = still ? 0 : Math.round( Math.sin( time * 9 ) * 1.5 );
		// The knot keeps the tongue's light tone in both looks: it hangs over the pad, not over the dial.
		sprite( ctx, KNOT.rows, legendsFor( palette ).knot, x - 5 + swing, y + 1, 1 );
		// Stars going round its head: three of them, standing still if motion is off.
		for ( let star = 0; star < 3; star++ ) {
			const round = ( still ? 0.4 : time * 5 ) + ( star * TAU ) / 3;
			mark( ctx, palette, SPARK[ 0 ], x + Math.cos( round ) * 15, y - 15 + Math.sin( round ) * 3, palette.volt );
		}
	}
	if ( pinch ) {
		// Where the hand caught it: just outside the lily pad.
		const at = layout.point( pinch.angle, FACE.pad + 8 );
		mark( ctx, palette, SPARK[ 1 ], at.x, at.y, palette.paper );
	}
	if ( scene.taken && scene.taken.age < TAKEN ) {
		// The tip lands on a fly: a spark where it sat.
		const at = layout.point( scene.taken.angle, FACE.ring );
		stamp( ctx, SPARK[ 1 ], { p: palette.paper }, at.x, at.y );
	}
	if ( scene.miss && scene.miss.age < 0.3 ) {
		const at = layout.point( scene.miss.angle, FACE.ring );
		stamp( ctx, SPARK[ 0 ], { p: palette.mist }, at.x, at.y, 2 );
	}

	if ( scene.sting && scene.sting.age < STUNG ) {
		// Where the wasp was: a burst in the colour of danger, so the sting is seen on the face and not only in the HUD.
		const at = layout.point( scene.sting.angle, FACE.ring );
		if ( still || Math.floor( scene.sting.age / 0.08 ) % 2 === 0 ) {
			disc( ctx, at.x, at.y, 11, dither( ctx, palette.ember, 4 ) );
		}
		mark( ctx, palette, SPARK[ 1 ], at.x, at.y, palette.paper, 3 );
	}

	// Where the points are drawn, so that the heart lost is not drawn over them.
	const taken = [];
	for ( const pop of scene.pops ) {
		const at = layout.point( pop.angle, FACE.ring - POP_IN );
		const rise = still ? 6 : Math.round( ( pop.age / POP ) * 10 );
		const width = drawDigits( ctx, palette, `+${ pop.points }`, at.x, at.y - rise, palette.volt, size );
		taken.push( { x: at.x, y: at.y - rise, width, height: 7 * size } );
		if ( pop.close ) {
			// A close shave says so, every time, over what it paid, in the colour of the hand it shaved: kept inside the
			// dial, whichever side the fly was. Where the dial is too small for it over the points, near twelve, it
			// goes under them; and if not there either, as near over them as the dial allows.
			const half = ( 5 * 6 - 1 ) * size / 2 + 2;
			const span = Math.round( DIAL * layout.unit ) - 6;
			const tall = ( 7 * size ) / 2 + 1;
			const reach = Math.sqrt( Math.max( 0, span * span - half * half ) ) - tall;
			const over = at.y - rise - 8 * size - 1;
			const under = at.y - rise + 8 * size + 1;
			const fits = ( place ) => Math.abs( place - y ) <= reach;
			const up = [ over, under ].find( fits ) ?? y + Math.max( -reach, Math.min( reach, over - y ) );
			// The room either way at its edge nearer the rim, so that its corners are inside the dial too.
			const edge = Math.abs( up - y ) + tall;
			const room = Math.max( 0, Math.sqrt( Math.max( 0, span * span - edge * edge ) ) - half );
			const across = x + Math.max( -room, Math.min( room, at.x - x ) );
			drawDigits( ctx, palette, 'CLOSE', across, up, palette.ember, size );
			taken.push( { x: across, y: up, width: half * 2, height: 7 * size } );
		}
	}

	if ( scene.hurt && scene.hurt.age < HURT ) {
		// Over the frog's head, where the player is looking, and over everything. If the points of a catch are
		// there, it goes under the frog instead; and if they are there too, higher up.
		const rise = still ? 4 : Math.round( ( scene.hurt.age / HURT ) * 8 );
		const pad = Math.round( FACE.pad * layout.unit );
		const box = { width: 11 * size + 3 + LOST_HEART[ 0 ].length * size, height: 7 * size };
		const clear = ( place ) => taken.every( ( other ) => Math.abs( other.x - x ) > ( other.width + box.width ) / 2 + 3 || Math.abs( other.y - place ) > ( other.height + box.height ) / 2 + 3 );
		const places = [ y - pad - 6 - 4 * size - rise, y + pad + 6 + 4 * size + rise, y - pad - 10 - 12 * size - rise ];
		drawLost( ctx, palette, x, places.find( clear ) ?? places[ 0 ], size );
	}
}

/**
 * The picture on the title: a small clock at ten past ten, the frog in the
 * middle of it with its tongue on a fly, and a wasp looking on.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  palette
 * @param {Object}  zone    The room kept for the picture, in art pixels.
 * @param {number}  time    Seconds.
 * @param {boolean} still   Reduced motion.
 * @param {string}  look    neon or sepia.
 * @return {Object} Where the picture was drawn.
 */
export function drawTitle( ctx, palette, zone, time, still, look = 'neon' ) {
	const tones = tonesFor( look );
	const radius = Math.max( 30, Math.min( 76, Math.floor( Math.min( zone.width, zone.height ) / 2 ) - 2 ) );
	const centre = { x: Math.round( zone.x + zone.width / 2 ), y: Math.round( zone.y + zone.height / 2 ) };
	const unit = ( radius - RIM ) / FACE.radius;
	const layout = { centre, radius, unit, point: ( angle, reach ) => ( { x: centre.x + Math.sin( angle ) * reach * unit, y: centre.y - Math.cos( angle ) * reach * unit } ) };
	// Under 70 pixels there is no room for numerals that can be read: the dial is left plain.
	paintFace( ctx, layout, palette, radius >= 70 );
	const second = still ? 200 * DEG : ( time * 40 * DEG ) % TAU;
	[ 305 * DEG, 60 * DEG, second ].forEach( ( angle, index ) => drawHand( ctx, layout, palette, HANDS[ index ], angle, false ) );
	// The frog is as big here as on the clock itself, so the pad under it is never less than 19 pixels.
	drawPad( ctx, layout, palette, 19, tones );
	const fly = { type: 'house', id: 0 };
	const wasp = { type: 'wasp', id: 1 };
	const flick = still ? 1 : Math.min( 1, ( ( time * 0.8 ) % 1 ) * 3 );
	drawFrog( ctx, layout, palette, { frame: 'open', look: { x: 1, y: 0 } } );
	const end = drawTongue( ctx, layout, palette, 118 * DEG, FACE.ring * flick, 0, tones );
	const sits = layout.point( 118 * DEG, FACE.ring );
	if ( flick >= 1 ) {
		drawFly( ctx, palette, fly, end.x, end.y, { frame: 1 } );
	} else {
		drawFly( ctx, palette, fly, sits.x, sits.y, { frame: still ? 0 : Math.floor( time * 12 ) % 2 } );
	}
	const hovers = layout.point( 236 * DEG, FACE.ring );
	drawFly( ctx, palette, wasp, hovers.x, hovers.y, { frame: still ? 0 : Math.floor( time * 12 ) % 2 } );
	return { x: centre.x - radius, y: centre.y - radius, width: radius * 2, height: radius * 2 };
}
