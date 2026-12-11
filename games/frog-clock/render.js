/**
 * Draws the clock: the pond behind it, the face with its numerals, the
 * three hands, the frog on its lily pad, the tongue, and whatever has
 * landed on the rim. Everything is placed by layout.js and coloured by
 * palette role, so both looks are drawn by the same code.
 *
 * The hands and the tongue are drawn exactly where the rules have them, at
 * the widths the rules give them, so what looks like a touch is one. The
 * scene keeps only the small motions that are not part of the rules: a fly
 * leaving, points popping up, the hand that blocked a flick flashing. With
 * reduced motion nothing flashes, shakes or wobbles: each has a still mark
 * that says the same thing.
 */

import { dither, disc, sprite } from '../../design-system/pixel.js';
import { TAU, DEG, FACE, HANDS, TONGUE, ARRIVE, RESTLESS } from './rules.js';
import { handAngles, turnAt } from './clock.js';
import { flyAngle, isLit } from './plan.js';
import { RIM } from './layout.js';
import { FROG, FLY_ART, SPARK, AIM_ART, DIGITS, ROMAN, NUMERALS, LILY, LOST_HEART } from './sprites.js';

// Seconds: a fly takes to fly off, points stay up, the blocking hand flashes, the frog swallows.
const AWAY = 0.35;
const POP = 0.8;
const FLASH = 0.6;
const GULP = 0.22;
// Seconds a lost heart stays up beside the frog, and the place a wasp stung stays lit.
const HURT = 1.1;
const STUNG = 0.5;
// How far in from the flies' ring the points for a catch are drawn: clear of the thumb that made it.
const POP_IN = 34;
// How far out the ring round the dial is, in units of the face: the flies land outside it.
const DIAL = 72;

/** @return {Object} What the scene remembers between frames. */
export function createScene() {
	return {
		// Flies on their way off the face: { fly, angle, age }.
		away: [],
		// Points over a catch: { angle, points, close, age }.
		pops: [],
		// The hand that blocked the last flick, and where the tongue was: { hand, angle, age }.
		pinch: null,
		// Where a flick found nothing: { angle, age, dark }.
		miss: null,
		// A heart just lost: { age }. And where a wasp stung: { angle, age }.
		hurt: null,
		sting: null,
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
	for ( const key of [ 'pinch', 'miss', 'hurt', 'sting' ] ) {
		if ( scene[ key ] ) {
			scene[ key ].age += step;
		}
	}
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
		case 'drop':
			scene.away.push( { fly: event.fly, angle: flyAngle( event.fly, tick ), age: 0 } );
			break;
		case 'gulp':
			scene.gulp = 0;
			scene.pops.push( { angle: flyAngle( event.fly, tick ), points: event.points, close: event.close, age: 0 } );
			break;
		case 'pinch':
			scene.pinch = { hand: event.hand, angle: event.angle, age: 0 };
			// The first pinch of a first session costs nothing, and shows nothing lost.
			scene.hurt = event.spared ? scene.hurt : { age: 0 };
			break;
		case 'sting':
			scene.stung = 0;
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
		legends.set( palette, { frog: colours( palette, FROG.legend ), stung: colours( palette, { ...FROG.legend, g: 'ember', d: 'emberDeep' } ), lily: colours( palette, LILY.legend ), flies } );
	}
	return legends.get( palette );
}

/** A straight bar of whole pixels, for a hand or the tongue: squares laid along a line. */
function bar( ctx, fromX, fromY, toX, toY, width, colour ) {
	ctx.fillStyle = colour;
	const steps = Math.max( 1, Math.ceil( Math.hypot( toX - fromX, toY - fromY ) * 1.5 ) );
	const half = width / 2;
	for ( let step = 0; step <= steps; step++ ) {
		const x = fromX + ( ( toX - fromX ) * step ) / steps;
		const y = fromY + ( ( toY - fromY ) * step ) / steps;
		// A hair past the half, so a bar that lies exactly along a row of pixels does not waver between two.
		ctx.fillRect( Math.floor( x - half + 0.501 ), Math.floor( y - half + 0.501 ), width, width );
	}
}

/** A sprite with its middle on a point. */
function stamp( ctx, rows, legend, x, y, size = 1 ) {
	sprite( ctx, rows, legend, Math.round( x - ( rows[ 0 ].length * size ) / 2 ), Math.round( y - ( rows.length * size ) / 2 ), size );
}

const turned = ( rows ) => Array.from( { length: rows[ 0 ].length }, ( unused, column ) => rows.map( ( row ) => row[ column ] ).join( '' ) );
const flipped = ( rows ) => rows.map( ( row ) => row.split( '' ).reverse().join( '' ) );

/** How wide a hand or the tongue is drawn, in art pixels. */
export function drawnWidth( width, layout ) {
	return Math.max( 1, Math.round( width * layout.unit ) );
}

/** The parts of the clock that never move: rim, dial, minute marks and numerals. */
function paintFace( ctx, layout, palette, numerals = true ) {
	const { x, y } = layout.centre;
	const { radius, unit } = layout;
	disc( ctx, x, y, radius, palette.ink );
	disc( ctx, x, y, radius - 1, palette.voltDeep );
	// Brass, lit from the top left.
	disc( ctx, x - 1, y - 1, radius - 2, dither( ctx, palette.volt, 6 ) );
	disc( ctx, x, y, radius - RIM + 1, palette.ink );
	disc( ctx, x, y, radius - RIM, palette.night );
	// The dial inside the ring the flies land on is a shade lighter.
	const dial = Math.round( DIAL * unit );
	disc( ctx, x, y, dial, palette.haze );
	disc( ctx, x, y, dial - 1, palette.night );
	disc( ctx, x, y, dial - 1, dither( ctx, palette.dusk, 7 ) );
	for ( let mark = 0; mark < 60; mark++ ) {
		const angle = ( mark * TAU ) / 60;
		const outer = layout.point( angle, 98 );
		if ( mark % 5 ) {
			ctx.fillStyle = palette.haze;
			ctx.fillRect( Math.round( outer.x ), Math.round( outer.y ), 1, 1 );
		} else {
			const inner = layout.point( angle, 93 );
			bar( ctx, inner.x, inner.y, outer.x, outer.y, 1, palette.mist );
		}
	}
	if ( ! numerals ) {
		return;
	}
	NUMERALS.forEach( ( numeral, hour ) => {
		const middle = layout.point( ( hour * TAU ) / 12, FACE.numerals );
		const width = numeral.split( '' ).reduce( ( sum, stroke ) => sum + ROMAN[ stroke ][ 0 ].length + 1, -1 );
		let left = Math.round( middle.x - width / 2 );
		for ( const stroke of numeral ) {
			sprite( ctx, ROMAN[ stroke ], { p: palette.paper }, left, Math.round( middle.y - 2.5 ), 1 );
			left += ROMAN[ stroke ][ 0 ].length + 1;
		}
	} );
}

/** The pond behind the clock: water, reeds up the sides, a lily in each bottom corner. */
function paintPond( ctx, layout, palette ) {
	const { width, height } = layout;
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, width, height );
	const water = Math.min( height - 8, Math.round( layout.centre.y + layout.radius * 0.62 ) );
	ctx.fillStyle = palette.night;
	ctx.fillRect( 0, water, width, height - water );
	ctx.fillStyle = dither( ctx, palette.dusk, 4 );
	for ( let row = water + 3; row < height; row += 7 ) {
		ctx.fillRect( ( row * 13 ) % 17, row, width, 1 );
	}
	ctx.fillStyle = palette.haze;
	ctx.fillRect( 0, water, width, 1 );
	// A night sky over the pond: a few stars and a thin moon, kept to the corners so the clock is clear of them.
	ctx.fillStyle = palette.haze;
	for ( let star = 0; star < 26; star++ ) {
		const starX = ( star * 53 + 11 ) % width;
		const starY = layout.top + ( ( star * 37 + 5 ) % Math.max( 1, water - layout.top ) );
		if ( Math.hypot( starX - layout.centre.x, starY - layout.centre.y ) > layout.radius + 3 ) {
			ctx.fillRect( starX, starY, 1, 1 );
		}
	}
	const moon = { x: width - 15, y: layout.top + 12 };
	if ( Math.hypot( moon.x - layout.centre.x, moon.y - layout.centre.y ) > layout.radius + 10 ) {
		disc( ctx, moon.x, moon.y, 6, palette.mist );
		disc( ctx, moon.x - 3, moon.y - 2, 5, palette.void );
	}
	// Reeds in the bottom corners: stalks of different heights, some with a seed head.
	const reeds = [ [ 3, 0.5, true ], [ 7, 0.3, false ], [ 12, 0.66, true ], [ 17, 0.22, false ] ];
	for ( const side of [ 0, 1 ] ) {
		for ( const [ inset, tall, head ] of reeds ) {
			const stalk = side ? width - 1 - inset : inset;
			const top = Math.max( layout.top + 4, Math.round( water - layout.radius * tall ) );
			ctx.fillStyle = palette.mossDeep;
			ctx.fillRect( stalk, top, 1, Math.max( 0, water + 4 + ( inset % 5 ) - top ) );
			// A leaf, bent away from the stalk.
			ctx.fillRect( stalk + ( side ? -1 : 1 ), top + 12, 1, 7 );
			ctx.fillRect( stalk + ( side ? -2 : 2 ), top + 9, 1, 4 );
			if ( head ) {
				ctx.fillStyle = palette.voltDeep;
				ctx.fillRect( stalk - 1, top + 3, 3, 8 );
				ctx.fillStyle = palette.moss;
				ctx.fillRect( stalk, top - 1, 1, 4 );
			}
		}
	}
	if ( height - water >= 16 ) {
		const legend = legendsFor( palette ).lily;
		const rows = LILY.rows;
		sprite( ctx, rows, legend, 22, height - rows.length - 3, 1 );
		sprite( ctx, flipped( rows ), legend, width - 22 - rows[ 0 ].length, Math.max( water + 2, height - rows.length - 9 ), 1 );
	}
}

// The pond and the face, painted once for each size and look and then copied every frame.
let backdrop = { key: '', canvas: null };

function background( layout, palette ) {
	const key = [ layout.width, layout.height, layout.centre.y, layout.radius, layout.top, palette.void, palette.volt ].join();
	if ( backdrop.key !== key ) {
		const canvas = new OffscreenCanvas( layout.width, layout.height );
		const ctx = canvas.getContext( '2d' );
		paintPond( ctx, layout, palette );
		paintFace( ctx, layout, palette );
		backdrop = { key, canvas };
	}
	return backdrop.canvas;
}

// The part of the brass rim the minute hand has passed, painted again only when it has moved on a step.
let spent = { key: '', canvas: null };
const RIM_STEPS = 720;

/**
 * The rim is the timer: from twelve round to the minute hand it has gone
 * dull, and what is still brass is how much of the hour is left.
 *
 * @param {Object} layout
 * @param {Object} palette
 * @param {number} share   How much of the hour has gone, 0 to 1.
 * @return {OffscreenCanvas|null} To be drawn over the face, or nothing before the hour has begun.
 */
function spentRim( layout, palette, share ) {
	const step = Math.round( Math.max( 0, Math.min( 1, share ) ) * RIM_STEPS );
	if ( step === 0 ) {
		return null;
	}
	const key = [ layout.width, layout.height, layout.centre.y, layout.radius, palette.haze, step ].join();
	if ( spent.key !== key ) {
		const canvas = spent.canvas && spent.canvas.width === layout.width && spent.canvas.height === layout.height ? spent.canvas : new OffscreenCanvas( layout.width, layout.height );
		const ctx = canvas.getContext( '2d' );
		ctx.clearRect( 0, 0, layout.width, layout.height );
		const { x, y } = layout.centre;
		const outer = layout.radius - 1;
		const inner = layout.radius - RIM + 2;
		const end = ( step / RIM_STEPS ) * TAU;
		// Every pixel of the band whose middle lies between twelve and the hand.
		for ( let down = -outer; down <= outer; down++ ) {
			for ( let across = -outer; across <= outer; across++ ) {
				const far = Math.hypot( across, down );
				if ( far > outer + 0.3 || far < inner - 0.3 ) {
					continue;
				}
				const angle = ( Math.atan2( across, -down ) + TAU ) % TAU;
				if ( angle <= end ) {
					// Dull, with the brass's own dark edge kept, so the rim is still a rim.
					ctx.fillStyle = far < inner + 0.7 ? palette.haze : palette.dusk;
					ctx.fillRect( x + across, y + down, 1, 1 );
				}
			}
		}
		spent = { key, canvas };
	}
	return spent.canvas;
}

/** One hand, from under the lily pad to its tip, as wide as the rules say it is. */
function drawHand( ctx, layout, palette, hand, angle, lit ) {
	const width = drawnWidth( hand.width, layout );
	const { x, y } = layout.centre;
	const tip = layout.point( angle, hand.length );
	bar( ctx, x, y, tip.x, tip.y, width + 2, palette.ink );
	bar( ctx, x, y, tip.x, tip.y, width, lit ? palette.paper : hand.name === 'second' ? palette.ember : palette.voltDeep );
	if ( width >= 3 && ! lit ) {
		// Brass: a line of light down the middle.
		bar( ctx, x, y, tip.x, tip.y, Math.max( 1, Math.floor( width / 3 ) ), palette.volt );
		// And a point at the end.
		const point = layout.point( angle, hand.length + 3 / layout.unit );
		bar( ctx, tip.x, tip.y, point.x, point.y, width, palette.ink );
		bar( ctx, tip.x, tip.y, point.x, point.y, width - 2, palette.voltDeep );
	}
}

/** The lily pad on the centre pin. The hands go under it; the frog and the tongue go over it. */
function drawPad( ctx, layout, palette ) {
	const { x, y } = layout.centre;
	const radius = Math.round( FACE.pad * layout.unit );
	disc( ctx, x, y, radius, palette.ink );
	disc( ctx, x, y, radius - 1, palette.mossDeep );
	disc( ctx, x - 1, y - 1, radius - 3, dither( ctx, palette.moss, 5 ) );
	// The notch every lily pad has.
	const from = layout.point( 128 * DEG, FACE.pad * 0.55 );
	const to = layout.point( 128 * DEG, FACE.pad );
	bar( ctx, from.x, from.y, to.x, to.y, 2, palette.ink );
}

function drawFrog( ctx, layout, palette, { frame, look, crossed, stung } ) {
	const { x, y } = layout.centre;
	const set = legendsFor( palette );
	const size = FROG.scale;
	const left = x - FROG.mouth.x * size - 1;
	const top = y - FROG.mouth.y * size - 1;
	sprite( ctx, FROG[ frame ], stung ? set.stung : set.frog, left, top, size );
	ctx.fillStyle = palette.ink;
	FROG.eyes.forEach( ( eye, index ) => {
		const across = crossed ? ( index ? -1 : 1 ) : look.x;
		ctx.fillRect( left + ( eye.x + across ) * size, top + ( eye.y + ( crossed ? 0 : look.y ) ) * size, size * 2, size * 2 );
	} );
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

function drawTongue( ctx, layout, palette, angle, reach, slack ) {
	const { x, y } = layout.centre;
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
	for ( const [ extra, colour ] of [ [ 2, palette.ink ], [ 0, palette.hot ] ] ) {
		for ( let part = 0; part < parts; part++ ) {
			bar( ctx, points[ part ].x, points[ part ].y, points[ part + 1 ].x, points[ part + 1 ].y, width + extra, colour );
		}
	}
	const tip = points[ parts ];
	disc( ctx, tip.x, tip.y, 3, palette.ink );
	disc( ctx, tip.x, tip.y, 2, palette.hot );
	ctx.fillStyle = palette.paper;
	ctx.fillRect( Math.round( tip.x ) - 1, Math.round( tip.y ) - 1, 1, 1 );
	return tip;
}

/** One insect, its middle on a point. */
function drawFly( ctx, palette, fly, x, y, { frame = 0, lit = true, heading = 0 } = {} ) {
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
		disc( ctx, x, y + 2, 10, dither( ctx, palette.volt, 3 ) );
		disc( ctx, x, y + 2, 7, dither( ctx, palette.volt, 6 ) );
	}
	stamp( ctx, rows, fly.type === 'firefly' && ! lit ? set.fireflyDark : set[ fly.type ], x, y );
}

// The small digits are drawn at twice their size: 10 art pixels tall, so they can be read on the smallest phone.
const DIGIT = 2;
const OUTLINE = [ [ -1, 0 ], [ 1, 0 ], [ 0, -1 ], [ 0, 1 ], [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ];

/** Words in the small digits, outlined so they read over anything, their middle on a point. Returns how wide they are. */
function drawDigits( ctx, palette, text, x, y, colour ) {
	const width = text.length * 4 * DIGIT - DIGIT;
	const left = Math.round( x - width / 2 );
	const top = Math.round( y - ( 5 * DIGIT ) / 2 );
	for ( const [ across, down, fill ] of [ ...OUTLINE.map( ( [ dx, dy ] ) => [ dx, dy, palette.ink ] ), [ 0, 0, colour ] ] ) {
		[ ...text ].forEach( ( character, place ) => sprite( ctx, DIGITS[ character ], { p: fill }, left + place * 4 * DIGIT + across, top + down, DIGIT ) );
	}
	return width;
}

/** A number with a plus sign. */
function drawPoints( ctx, palette, points, x, y, colour ) {
	drawDigits( ctx, palette, `+${ points }`, x, y, colour );
}

/** A heart lost: "-1" and a hollow heart, in the colour of danger, beside the frog. */
function drawLost( ctx, palette, x, y ) {
	const width = drawDigits( ctx, palette, '-1', x - 8, y, palette.ember );
	const left = Math.round( x - 8 + width / 2 + 3 );
	const top = Math.round( y - LOST_HEART.length );
	for ( const [ across, down, fill ] of [ ...OUTLINE.map( ( [ dx, dy ] ) => [ dx, dy, palette.ink ] ), [ 0, 0, palette.ember ] ] ) {
		sprite( ctx, LOST_HEART, { p: fill }, left + across, top + down, 2 );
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
 */
export function drawScene( ctx, { run, layout, palette, scene, time, still, aim = -1 } ) {
	ctx.drawImage( background( layout, palette ), 0, 0 );
	const { clock, tick } = run;
	const gone = spentRim( layout, palette, handAngles( clock, tick )[ 1 ] / TAU );
	if ( gone ) {
		ctx.drawImage( gone, 0, 0 );
	}
	const { x, y } = layout.centre;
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
		drawFly( ctx, palette, fly, Math.round( at.x ) + across, Math.round( at.y ) + down, { frame, lit: isLit( fly, tick ), heading: at.angle } );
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

	// When the clock strikes, the ring round the dial lights.
	if ( scene.chime < 0.9 && ( still || Math.floor( scene.chime / 0.15 ) % 2 === 0 ) ) {
		const dial = Math.round( DIAL * layout.unit );
		ctx.fillStyle = palette.volt;
		for ( let step = 0; step < 240; step++ ) {
			const angle = ( step * TAU ) / 240;
			ctx.fillRect( Math.round( x + Math.sin( angle ) * dial ), Math.round( y - Math.cos( angle ) * dial ), 1, 1 );
		}
	}

	// A golden fly is behind the hand; everything else sits on the glass, over the hands.
	run.flies.filter( ( fly ) => fly.type === 'golden' ).forEach( drawOne );

	const angles = handAngles( clock, tick );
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

	drawPad( ctx, layout, palette );

	const tongue = run.tongue;
	const dazed = run.daze > 0;
	// The frog watches the last thing to land, for as long as it is there.
	const watched = scene.gaze && run.flies.includes( scene.gaze ) ? flyAngle( scene.gaze, tick ) : null;
	// With a tap kept for a fly still flying in, it faces that fly with its mouth open, so the tap is seen to have been taken.
	const facing = tongue ? tongue.angle : run.held ? run.held.angle : watched;
	const look = facing === null ? { x: 0, y: 0 } : { x: Math.round( Math.sin( facing ) * 1.2 ), y: Math.round( -Math.cos( facing ) * 0.8 ) };
	const idle = ! still && Math.floor( time * 2.5 ) % 6 === 0;
	drawFrog( ctx, layout, palette, {
		frame: tongue || dazed || run.held ? 'open' : scene.gulp < GULP || idle ? 'puff' : 'sit',
		look,
		crossed: dazed,
		stung: scene.stung < 0.5 && ( still || Math.floor( scene.stung / 0.1 ) % 2 === 0 ),
	} );

	run.flies.filter( ( fly ) => fly.type !== 'golden' ).forEach( drawOne );

	for ( const each of scene.away ) {
		const at = layout.point( each.angle, FACE.ring + ( each.age / AWAY ) * 30 );
		drawFly( ctx, palette, each.fly, at.x, at.y, { frame: still ? 1 : Math.floor( each.age * 30 ) % 2, heading: each.angle } );
	}

	if ( tongue ) {
		const age = tick - tongue.from;
		const back = Math.max( 0, age - TONGUE.extend ) / TONGUE.retract;
		const end = drawTongue( ctx, layout, palette, tongue.angle, tongueReach( age ), still ? 0 : back * 2.5 );
		if ( tongue.carry ) {
			drawFly( ctx, palette, tongue.carry, end.x, end.y, { frame: 1, heading: tongue.angle } );
		}
	} else if ( dazed && scene.pinch ) {
		// Tied in a knot: the tongue hangs out of the mouth, and swings unless motion is off.
		const swing = still ? 0 : Math.round( Math.sin( time * 9 ) * 1.5 );
		bar( ctx, x, y + 1, x + swing, y + 13, 5, palette.ink );
		bar( ctx, x, y + 1, x + swing, y + 13, 3, palette.hot );
		disc( ctx, x + swing, y + 8, 4, palette.ink );
		disc( ctx, x + swing, y + 8, 3, palette.hot );
		ctx.fillStyle = palette.ink;
		ctx.fillRect( x + swing - 2, y + 8, 4, 1 );
		ctx.fillRect( x + swing, y + 6, 1, 4 );
	}
	if ( pinch ) {
		// Where the hand caught it: just outside the lily pad.
		const at = layout.point( pinch.angle, FACE.pad + 8 );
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
		stamp( ctx, SPARK[ 1 ], { p: palette.ink }, at.x + 1, at.y + 1, 3 );
		stamp( ctx, SPARK[ 1 ], { p: palette.paper }, at.x, at.y, 3 );
	}

	for ( const pop of scene.pops ) {
		const at = layout.point( pop.angle, FACE.ring - POP_IN );
		const rise = still ? 6 : Math.round( ( pop.age / POP ) * 10 );
		drawPoints( ctx, palette, pop.points, at.x, at.y - rise, pop.close ? palette.paper : palette.volt );
		if ( pop.close ) {
			stamp( ctx, SPARK[ 1 ], { p: palette.volt }, at.x + ( String( pop.points ).length + 1 ) * 4 + 5, at.y - 4 - rise );
		}
	}

	if ( scene.hurt && scene.hurt.age < HURT ) {
		// Over the frog's head, where the player is looking, and over everything.
		const rise = still ? 4 : Math.round( ( scene.hurt.age / HURT ) * 8 );
		drawLost( ctx, palette, x, y - Math.round( FACE.pad * layout.unit ) - 10 - rise );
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
 * @return {Object} Where the picture was drawn.
 */
export function drawTitle( ctx, palette, zone, time, still ) {
	const radius = Math.max( 24, Math.min( 62, Math.floor( Math.min( zone.width, zone.height ) / 2 ) - 2 ) );
	const centre = { x: Math.round( zone.x + zone.width / 2 ), y: Math.round( zone.y + zone.height / 2 ) };
	const unit = ( radius - RIM ) / FACE.radius;
	const layout = { centre, radius, unit, point: ( angle, reach ) => ( { x: centre.x + Math.sin( angle ) * reach * unit, y: centre.y - Math.cos( angle ) * reach * unit } ) };
	paintFace( ctx, layout, palette, radius >= 50 );
	const second = still ? 200 * DEG : ( time * 40 * DEG ) % TAU;
	[ 305 * DEG, 60 * DEG, second ].forEach( ( angle, index ) => drawHand( ctx, layout, palette, HANDS[ index ], angle, false ) );
	drawPad( ctx, layout, palette );
	const fly = { type: 'house', id: 0 };
	const wasp = { type: 'wasp', id: 1 };
	const flick = still ? 1 : Math.min( 1, ( ( time * 0.8 ) % 1 ) * 3 );
	drawFrog( ctx, layout, palette, { frame: 'open', look: { x: 1, y: 0 }, crossed: false, stung: false } );
	const end = drawTongue( ctx, layout, palette, 118 * DEG, FACE.ring * flick, 0 );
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
