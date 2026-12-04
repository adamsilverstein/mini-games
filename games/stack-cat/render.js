/**
 * Draws a run: the room and what is above it, the cushion, the pile, the cat
 * on the yarn and the one waiting, and everything that warns or celebrates.
 *
 * The world is in art pixels from the middle of the cushion at floor level,
 * y up. The view says where that is on the stage. Every position is rounded
 * to a whole pixel before it is drawn, and every color is a palette role.
 */

import { dither, ditherBlend, disc, sprite } from '../../design-system/pixel.js';
import { FIELD, CATS, CURLED, RULES, brinkAimFor } from './rules.js';
import { seeded, sway, swingX } from './sim.js';
import { catSprite, TURN_STEPS } from './cats.js';

// Heights above the floor at which the scenery changes.
const CEILING = 210;
const ROOF = 262;
const SKY_DARK = 560;
const STARS_FROM = 430;
const MOON = { x: 52, y: 730 };
// Half the width of the open skylight the tower grows through.
const SKYLIGHT = 46;
// How far the floor runs on below the cushion, for when the camera looks down at it.
const FLOOR_DEEP = 260;

const rect = ( ctx, fill, x, y, wide, tall ) => {
	ctx.fillStyle = fill;
	ctx.fillRect( x, y, wide, tall );
};

// Chevrons that point the way the tower is leaning.
const CHEVRON = [ 'kk...', 'kvk..', '.kvk.', '..kvk', '.kvk.', 'kvk..', 'kk...' ];
// A solid arrow, for when the lean is past the point where cats start to slide.
const ARROW = [ '....kk...', 'kkkkkvk..', 'kvvvvvvk.', 'kvvvvvvvk', 'kvvvvvvk.', 'kkkkkvk..', '....kk...' ];
// A dog looking in over the bottom edge.
const DOG = [ '.kk.......kk....', 'kttk.....kttk...', 'ktttkkkkktttk...', 'kttttttttttttkk.', 'ktktttttttttttkk', 'kttttttttttttkk.', 'kttttttttttk....', 'kttttttttttk....' ];
const flip = ( rows ) => rows.map( ( row ) => [ ...row ].reverse().join( '' ) );
// A big arrow pointing down at where the saving cat must go.
const DOWN = [ '.kkkkk.', '.kvvvk.', '.kvvvk.', 'kkvvvkk', 'kvvvvvk', '.kvvvk.', '..kvk..', '...k...' ];
const ICONS = {
	wind: [ '.........', '.ppppp...', '......p..', 'ppppppp..', '.........', '..ppppppp', '.........' ],
	mouse: [ '.........', '..pp.....', '.pppppp..', 'pppppppp.', '.pppppp.p', '.......p.', '.........' ],
	bark: [ 'p...p...p', '.p..p..p.', '.........', 'ppp...ppp', '.........', '.p..p..p.', 'p...p...p' ],
};
const TOY = [ '..kk.....', '.kttk.kk.', 'kttttkttk', 'ktttttttk', '.kkkkkkk.' ];
const ZED = [ 'ttt', '.t.', 'ttt' ];
const BANG = [ 'kkk', 'kek', 'kek', 'kek', 'kkk', 'kek', 'kkk' ];
const SPARK = [ '.v.', 'vpv', '.v.' ];
// A hollow heart: a life going.
const HEART = [ '.kk.kk.', 'kekkkek', 'ek.e.ke', 'ek...ke', 'kek.kek', '.kekek.', '..kek..', '...k...' ]
	.map( ( row ) => row.replace( /k/g, 'K' ).replace( /e/g, 'k' ).replace( /K/g, 'e' ) );

const clouds = ( () => {
	const random = seeded( 21 );
	return Array.from( { length: 9 }, ( unused, index ) => ( {
		x: random() * 320 - 160,
		y: 290 + index * 36 + random() * 20,
		size: 5 + Math.floor( random() * 4 ),
		drift: 1.5 + random() * 2.5,
	} ) );
} )();

function drawSky( ctx, view ) {
	const { p, width, height, time, still } = view;
	const toY = ( y ) => Math.round( height - ( y - view.camY ) );
	rect( ctx, p.void, 0, 0, width, height );
	const top = view.camY + height;
	if ( view.camY < SKY_DARK && top > CEILING ) {
		const middle = ( CEILING + SKY_DARK ) / 2;
		ditherBlend( ctx, 0, toY( SKY_DARK ), width, toY( middle ) - toY( SKY_DARK ), p.void, p.night );
		ditherBlend( ctx, 0, toY( middle ), width, toY( CEILING ) - toY( middle ), p.night, p.dusk );
	}
	// Stars, in bands, thicker the higher the tower goes.
	const firstBand = Math.max( Math.floor( STARS_FROM / 24 ), Math.floor( view.camY / 24 ) );
	for ( let band = firstBand; band * 24 < top; band++ ) {
		const random = seeded( band * 7919 );
		const count = Math.min( 7, 1 + Math.floor( ( band * 24 - STARS_FROM ) / 60 ) );
		for ( let index = 0; index < count; index++ ) {
			const x = Math.floor( random() * width );
			const y = toY( band * 24 + random() * 24 );
			const bright = random() > 0.7;
			// A slow twinkle, a star at a time.
			const lit = still || Math.floor( time * 1.5 + random() * 8 ) % 5 !== 0;
			rect( ctx, bright && lit ? p.paper : p.mist, x, y, 1, 1 );
			if ( bright && lit && random() > 0.6 ) {
				rect( ctx, p.mist, x - 1, y, 3, 1 );
				rect( ctx, p.mist, x, y - 1, 1, 3 );
				rect( ctx, p.paper, x, y, 1, 1 );
			}
		}
	}
	if ( top > MOON.y - 14 && view.camY < MOON.y + 14 ) {
		disc( ctx, view.cx + MOON.x, toY( MOON.y ), 11, p.paper );
		disc( ctx, view.cx + MOON.x + 5, toY( MOON.y + 3 ), 9, p.void );
	}
	for ( const cloud of clouds ) {
		if ( cloud.y < view.camY - 20 || cloud.y > top + 20 ) {
			continue;
		}
		const x = view.cx + Math.round( ( ( ( cloud.x + ( still ? 0 : time * cloud.drift ) + 180 ) % 360 ) + 360 ) % 360 ) - 180;
		const y = toY( cloud.y );
		const { size } = cloud;
		disc( ctx, x - size, y, size - 1, p.dusk );
		disc( ctx, x + size, y + 1, size - 2, p.dusk );
		disc( ctx, x, y - 2, size, p.dusk );
		rect( ctx, p.dusk, x - size * 2 + 1, y, size * 4 - 3, size - 1 );
		ctx.fillStyle = dither( ctx, p.haze, 5 );
		ctx.fillRect( x - size + 1, y - size - 1, size * 2 - 2, 3 );
	}
}

function drawRoom( ctx, view ) {
	const { p, width, height, cx } = view;
	if ( view.camY > ROOF + 40 ) {
		return;
	}
	const toY = ( y ) => Math.round( height - ( y - view.camY ) );
	// A piece of the room, given from its bottom left corner in the world.
	const piece = ( fill, x, y, wide, tall ) => rect( ctx, fill, cx + x, toY( y + tall ), wide, tall );
	const left = -cx;

	// The wall, with a faint paper.
	piece( p.night, left, 0, width, CEILING );
	for ( let y = 46; y < CEILING - 8; y += 14 ) {
		for ( let x = -112 + ( ( y / 14 ) % 2 ) * 8; x < 112; x += 16 ) {
			piece( p.dusk, x, y, 1, 3 );
			piece( p.dusk, x - 1, y + 1, 3, 1 );
		}
	}
	// Panelling below.
	piece( dither( ctx, p.dusk, 7 ), left, 0, width, 34 );
	piece( p.dusk, left, 34, width, 2 );
	for ( let x = -108; x < 112; x += 24 ) {
		piece( p.night, x, 4, 1, 26 );
	}

	// The window, and the last of the sun through it.
	const beam = dither( ctx, p.voltDeep, 3 );
	for ( let y = 0; y < 150; y += 2 ) {
		const x = -52 + Math.round( ( 150 - y ) * 0.62 );
		piece( beam, x, y, 30, 2 );
	}
	piece( p.haze, -88, 90, 44, 64 );
	piece( p.voltDeep, -85, 93, 38, 58 );
	piece( dither( ctx, p.volt, 6 ), -85, 93, 38, 58 );
	piece( p.haze, -67, 93, 2, 58 );
	piece( p.haze, -85, 121, 38, 2 );
	piece( p.mist, -90, 88, 48, 2 );

	// A shelf of books and a plant.
	piece( p.haze, 46, 116, 44, 2 );
	piece( p.dusk, 50, 110, 2, 6 );
	piece( p.dusk, 84, 110, 2, 6 );
	const books = [ [ 'ultraDeep', 4, 13 ], [ 'dusk', 3, 10 ], [ 'iceDeep', 4, 12 ], [ 'ultraDeep', 3, 9 ], [ 'mossDeep', 5, 11 ] ];
	let at = 49;
	for ( const [ role, wide, tall ] of books ) {
		piece( p[ role ], at, 118, wide, tall );
		piece( p.haze, at, 118 + tall - 3, wide, 1 );
		at += wide + 1;
	}
	piece( p.voltDeep, 76, 118, 8, 6 );
	piece( p.mossDeep, 77, 124, 6, 5 );
	piece( p.moss, 78, 128, 2, 4 );
	piece( p.moss, 81, 126, 2, 5 );
	// A picture of a fish.
	piece( p.haze, 54, 150, 26, 20 );
	piece( p.ultraDeep, 56, 152, 22, 16 );
	piece( p.iceDeep, 61, 158, 9, 4 );
	piece( p.iceDeep, 70, 157, 3, 6 );
	// A basket of yarn on a low shelf.
	piece( p.haze, -90, 60, 30, 2 );
	piece( p.voltDeep, -84, 62, 16, 7 );
	disc( ctx, cx - 76, toY( 71 ), 4, p.hotDeep );

	// The ceiling, open in the middle, and the roof above it.
	piece( p.dusk, left, CEILING, cx - SKYLIGHT, 6 );
	piece( p.dusk, SKYLIGHT, CEILING, width, 6 );
	piece( p.haze, left, CEILING, cx - SKYLIGHT, 1 );
	piece( p.haze, SKYLIGHT, CEILING, width, 1 );
	for ( const side of [ -1, 1 ] ) {
		const from = side < 0 ? left : SKYLIGHT;
		const wide = side < 0 ? cx - SKYLIGHT : width;
		piece( p.night, from, CEILING + 6, wide, ROOF - CEILING - 6 );
		piece( dither( ctx, p.ultraDeep, 8 ), from, CEILING + 6, wide, ROOF - CEILING - 6 );
		// Rows of tiles, each row half a tile along from the last.
		for ( let row = 0; row * 7 < ROOF - CEILING - 8; row++ ) {
			const y = CEILING + 6 + row * 7;
			piece( p.ink, from, y, wide, 1 );
			for ( let x = -140 + ( row % 2 ) * 5; x < 140; x += 10 ) {
				if ( side < 0 ? x < -SKYLIGHT - 1 : x >= SKYLIGHT ) {
					piece( p.ink, x, y, 1, 7 );
					piece( p.ultraDeep, x + 2, y + 5, 5, 1 );
				}
			}
		}
		piece( p.haze, from, ROOF - 2, wide, 2 );
		// The frame of the skylight.
		piece( p.mist, side < 0 ? -SKYLIGHT - 2 : SKYLIGHT, CEILING, 2, ROOF - CEILING );
	}
	// A chimney.
	piece( p.dusk, 60, ROOF, 16, 26 );
	piece( p.haze, 58, ROOF + 26, 20, 3 );
	for ( let y = ROOF + 4; y < ROOF + 26; y += 6 ) {
		piece( p.night, 60, y, 16, 1 );
	}

	// The floor: boards, and a rug under the cushion.
	piece( p.dusk, left, -FLOOR_DEEP, width, FLOOR_DEEP );
	piece( dither( ctx, p.voltDeep, 3 ), left, -FLOOR_DEEP, width, FLOOR_DEEP );
	piece( dither( ctx, p.voltDeep, 7 ), left, -9, width, 9 );
	piece( p.voltDeep, left, -1, width, 1 );
	// Boards running toward the viewer, in rows that step along.
	for ( let row = 0; row * 22 < FLOOR_DEEP; row++ ) {
		const y = -9 - row * 22;
		piece( p.night, left, y, width, 1 );
		for ( let x = -130 + ( row % 2 ) * 13; x < 140; x += 26 ) {
			piece( p.night, x, y + 1, 1, row ? 21 : 8 );
		}
	}
	piece( p.ultraDeep, -66, -6, 132, 6 );
	piece( p.ultra, -66, -1, 132, 1 );
	for ( let x = -60; x < 62; x += 8 ) {
		piece( p.hotDeep, x, -4, 4, 2 );
		piece( p.mist, x + 1, -4, 2, 1 );
	}
	for ( const end of [ -69, 66 ] ) {
		for ( let y = -6; y < 0; y += 2 ) {
			piece( p.mist, end, y, 3, 1 );
		}
	}
}

function drawCushion( ctx, view ) {
	const { p, cx, height } = view;
	const { cushionHalf: half, cushionHeight: tall } = FIELD;
	const y = Math.round( height - ( tall - view.camY ) );
	rect( ctx, p.ink, cx - half - 1, y - 1, half * 2 + 2, tall + 1 );
	rect( ctx, p.ink, cx - half - 2, y + 1, half * 2 + 4, tall - 2 );
	rect( ctx, p.moss, cx - half, y, half * 2, tall );
	rect( ctx, p.moss, cx - half - 1, y + 2, half * 2 + 2, tall - 4 );
	rect( ctx, p.mossDeep, cx - half, y + tall - 3, half * 2, 3 );
	ctx.fillStyle = dither( ctx, p.paper, 4 );
	ctx.fillRect( cx - half + 3, y, half * 2 - 10, 1 );
	// Buttons, so it reads as a cushion and not a block.
	for ( let x = -half + 10; x < half - 4; x += 14 ) {
		rect( ctx, p.mossDeep, cx + x, y + 2, 2, 2 );
	}
}

/** How big a cat is as it stands now: a round one that has curled up is squat. */
function sizeOf( cat ) {
	if ( cat.type === 'round' ) {
		return cat.body && ! cat.body.circle ? { wide: CURLED.width, tall: CURLED.height } : { wide: 18, tall: 18 };
	}
	return { wide: CATS[ cat.type ].width, tall: CATS[ cat.type ].height };
}

function stamp( ctx, view, spec, x, y ) {
	const { image, half } = catSprite( view.p, spec );
	ctx.drawImage( image, Math.round( x ) - half, Math.round( y ) - half );
}

/** The pose of a cat on the pile or in the air. */
function poseOf( cat, view ) {
	const { run, time } = view;
	const { body } = cat;
	const spec = { type: cat.type, coat: cat.coat, face: cat.face, pose: 'awake', frame: 0, curled: cat.type === 'round' && ! body.circle };
	const turn = Math.round( ( body.angle / ( Math.PI * 2 ) ) * TURN_STEPS );
	spec.turn = ( ( turn % TURN_STEPS ) + TURN_STEPS ) % TURN_STEPS;
	// Past the point where cats slide, and at the brink, the top third of the tower is wide awake.
	const brink = ( run.brink || ( run.warned && Math.abs( run.lean.angle ) > RULES.leanSlip ) ) && body.y > run.reach * RULES.curlFrom;
	const startled = brink || run.step - cat.startledAt < 50 || run.step - run.flinchAt < 36;
	if ( cat.state === 'fall' || cat.state === 'tumble' ) {
		spec.pose = 'fall';
		spec.frame = Math.floor( time * 9 + cat.id ) % 2;
	} else if ( cat.state === 'asleep' ) {
		spec.pose = startled ? 'alarm' : 'sleep';
		// Each cat breathes in its own time.
		spec.frame = Math.floor( time * 0.7 + cat.id * 0.37 ) % 2;
	} else {
		const since = run.step - cat.landedAt;
		if ( since < 5 && spec.turn === 0 ) {
			spec.pose = 'land';
		} else if ( since < 10 && spec.turn === 0 ) {
			spec.pose = 'land';
			spec.frame = 1;
		} else if ( startled || Math.abs( run.lean.angle ) > RULES.leanWarn ) {
			spec.pose = 'alarm';
		} else {
			// It turns about to get comfortable before it curls up, and blinks now and then.
			if ( since >= 10 && since < 34 && Math.floor( ( since - 10 ) / 8 ) % 2 === 0 ) {
				spec.face = -cat.face;
			}
			spec.frame = Math.floor( time * 6 + cat.id * 3 ) % 23 === 0 ? 1 : 0;
		}
	}
	return spec;
}

function drawCats( ctx, view ) {
	const { run, height, cx, time } = view;
	const toY = ( y ) => height - ( y - view.camY );
	const pile = run.cats.filter( ( cat ) => cat.body ).sort( ( a, b ) => a.body.y - b.body.y || a.id - b.id );
	for ( const cat of pile ) {
		const { body } = cat;
		const spec = poseOf( cat, view );
		// A squashed cat keeps its feet where they were.
		const squash = spec.pose === 'land' ? ( spec.frame ? 0.5 : 1 ) : 0;
		stamp( ctx, view, spec, cx + body.x + sway( run, body.y ), toY( body.y ) + squash );
	}
	for ( const cat of run.cats ) {
		if ( cat.state !== 'off' ) {
			continue;
		}
		const mover = cat.walk;
		const { tall } = sizeOf( cat );
		const ground = Math.abs( mover.x ) < FIELD.cushionHalf ? FIELD.cushionHeight : 0;
		const spec = { type: cat.type, coat: cat.coat, face: mover.dir, pose: 'awake', frame: 0, turn: 0, curled: false };
		let lift = 0;
		if ( mover.y > ground ) {
			spec.pose = 'fall';
			spec.frame = Math.floor( time * 9 + cat.id ) % 2;
		} else if ( cat.stays ) {
			// The one that is not bothered: it sits where it is and yawns now and then.
			spec.pose = Math.floor( time * 0.5 + cat.id ) % 3 === 0 ? 'yawn' : 'awake';
			spec.frame = Math.floor( time * 3 ) % 17 === 0 ? 1 : 0;
			spec.face = cat.face;
		} else if ( mover.stray && ! mover.walking ) {
			// Too far from the tower: it looks up at it, then goes.
			spec.pose = 'alarm';
			spec.face = -mover.dir;
		} else if ( mover.walking ) {
			spec.pose = 'walk';
			spec.frame = Math.floor( time * 7 + cat.id ) % 2;
			lift = 2;
		} else if ( run.step - mover.landedAt < 8 ) {
			spec.pose = 'land';
		}
		stamp( ctx, view, spec, cx + mover.x, toY( mover.y + tall / 2 + lift ) + ( spec.pose === 'land' ? 1 : 0 ) );
	}
}

function line( ctx, fill, x0, y0, x1, y1 ) {
	const steps = Math.max( Math.abs( x1 - x0 ), Math.abs( y1 - y0 ), 1 );
	ctx.fillStyle = fill;
	for ( let index = 0; index <= steps; index++ ) {
		ctx.fillRect( Math.round( x0 + ( ( x1 - x0 ) * index ) / steps ), Math.round( y0 + ( ( y1 - y0 ) * index ) / steps ), 1, 1 );
	}
}

/** The yarn, the cat on it, the shelf and the cat waiting there. */
function drawYarn( ctx, view ) {
	const { run, p, cx, height, perch } = view;
	if ( run.ended || ! perch ) {
		return;
	}
	const toY = ( y ) => Math.round( height - ( y - view.camY ) );
	const x = cx + Math.round( swingX( run ) );
	const y = toY( run.hangY );
	// The yarn comes down from far above, so it only tilts a little.
	const topX = cx + Math.round( swingX( run ) * 0.55 );
	const hanger = run.hanger;
	const holdY = hanger ? y - Math.ceil( sizeOf( hanger ).tall / 2 ) - 2 : y - 8;
	line( ctx, p.mist, topX, 0, x, holdY );
	if ( hanger ) {
		stamp( ctx, view, { type: hanger.type, coat: hanger.coat, face: hanger.face, pose: 'hang', frame: 0, turn: 0 }, x, y );
		// A dotted line down to whatever it would land on, and a bar there as wide as the cat.
		const size = sizeOf( hanger );
		const at = swingX( run );
		let surface = Math.abs( at ) < FIELD.cushionHalf + size.wide / 2 - 1 ? FIELD.cushionHeight : 0;
		// The cat it would land on, and where that cat's middle is drawn.
		let onto = null;
		for ( const cat of run.cats ) {
			if ( ! cat.body || ( cat.state !== 'asleep' && cat.state !== 'awake' ) ) {
				continue;
			}
			const { body } = cat;
			const wide = body.circle ? body.hw : Math.abs( Math.cos( body.angle ) ) * body.hw + Math.abs( Math.sin( body.angle ) ) * body.hh;
			const tip = body.y + ( body.circle ? body.hw : Math.abs( Math.sin( body.angle ) ) * body.hw + Math.abs( Math.cos( body.angle ) ) * body.hh );
			if ( Math.abs( body.x + sway( run, body.y ) - at ) < wide + size.wide / 2 - 1 && tip > surface ) {
				surface = tip;
				onto = body.x + sway( run, body.y );
			}
		}
		const down = toY( surface );
		ctx.fillStyle = p.mist;
		for ( let dot = y + Math.ceil( size.tall / 2 ) + 5; dot < down - 4; dot += 5 ) {
			ctx.fillRect( x, dot, 1, 2 );
		}
		const left = x - Math.floor( size.wide / 2 );
		// At the brink the bar shows whether this drop would save the tower: it turns
		// to the reward color and grows thick, with a cap at each end, when it would.
		const saves = run.brink && onto !== null && ( at - onto ) * -run.brink.side >= brinkAimFor( hanger.type );
		if ( saves ) {
			rect( ctx, p.ink, left - 1, down - 6, size.wide + 2, 6 );
			rect( ctx, p.volt, left, down - 4, size.wide, 3 );
			rect( ctx, p.volt, left, down - 5, 2, 1 );
			rect( ctx, p.volt, left + size.wide - 2, down - 5, 2, 1 );
			ctx.fillStyle = p.volt;
			for ( let dot = y + Math.ceil( size.tall / 2 ) + 5; dot < down - 8; dot += 5 ) {
				ctx.fillRect( x - 1, dot, 3, 2 );
			}
		} else {
			ctx.fillRect( left, down - 2, size.wide, 1 );
		}
	} else {
		// A loose end, with a knot.
		rect( ctx, p.mist, x - 1, holdY, 3, 2 );
	}

	// The shelf.
	rect( ctx, p.ink, perch.x - 21, perch.y - 1, 42, 5 );
	rect( ctx, p.voltDeep, perch.x - 20, perch.y, 40, 3 );
	rect( ctx, p.volt, perch.x - 20, perch.y, 40, 1 );
	const { next } = run;
	if ( ! next ) {
		return;
	}
	const size = sizeOf( next );
	let nx = perch.x;
	let ny = perch.y - size.tall / 2;
	let pose = 'awake';
	// In the last moments of the rest it hops across to the yarn, in a few steps.
	const hop = run.phase === 'rest' ? 1 - Math.min( 1, run.restLeft / 0.32 ) : 0;
	if ( hop > 0 ) {
		const part = Math.ceil( hop * 4 ) / 4;
		nx += ( x - nx ) * part;
		ny += ( y - ny ) * part - Math.sin( part * Math.PI ) * 10;
		pose = 'fall';
	}
	stamp( ctx, view, { type: next.type, coat: next.coat, face: 1, pose, frame: Math.floor( view.time * 6 ) % 29 === 0 ? 1 : 0, turn: 0 }, nx, ny );
}

function drawWarnings( ctx, view ) {
	const { run, p, cx, width, height, time, still } = view;
	const toY = ( y ) => Math.round( height - ( y - view.camY ) );
	if ( run.ended ) {
		return;
	}
	const topY = Math.max( 60, Math.min( height - 40, toY( run.reach ) ) );

	// The lean. Arrows on the high side of the tower, pointing that way: where
	// the next cat should go. One, then two, then a solid arrow and a bang
	// once cats are about to slide. They sit level with the drop line, where
	// the player is looking.
	const lean = Math.abs( run.lean.angle );
	if ( run.warned ) {
		const high = -run.arrow || 1;
		const level = run.brink || lean >= RULES.leanSlip ? 3 : lean >= ( RULES.leanWarn + RULES.leanSlip ) / 2 ? 2 : 1;
		const blink = still ? 0 : Math.floor( time * ( run.brink ? 10 : 6 ) ) % 2;
		// Beside the top cat, on its high side.
		const top = run.cats.reduce( ( best, cat ) => ( cat.body && ( cat.state === 'asleep' || cat.state === 'awake' ) && ( ! best || cat.body.y > best.y ) ? cat.body : best ), null );
		const x = cx + Math.round( top ? top.x + sway( run, top.y ) : 0 ) + high * 24;
		const y = Math.max( 50, topY - 34 );
		const turned = ( rows ) => ( high > 0 ? rows : flip( rows ) );
		if ( run.brink && top ) {
			// The brink: a big arrow bobbing over the half of the top cat that will save it,
			// and every cat near the top calling out.
			const legend = { k: p.ink, v: p.ember, e: p.ember };
			const topX = cx + Math.round( top.x + sway( run, top.y ) );
			const bob = still ? 0 : Math.floor( time * 5 ) % 2 ? 2 : 0;
			const overY = Math.round( height - ( top.y + top.hh - view.camY ) );
			sprite( ctx, DOWN, legend, topX + high * Math.round( top.hw / 2 + 2 ) - 10, overY - 34 + bob, 3 );
			for ( const cat of run.cats ) {
				if ( cat.body && cat.state !== 'fall' && cat.body.y > run.reach * RULES.curlFrom && ( still || Math.floor( time * 5 + cat.id ) % 2 ) ) {
					sprite( ctx, BANG, legend, cx + Math.round( cat.body.x + sway( run, cat.body.y ) ) - high * ( cat.body.hw + 6 ), Math.round( height - ( cat.body.y + 4 - view.camY ) ) );
				}
			}
		} else if ( level === 3 ) {
			const legend = { k: p.ink, v: p.ember, e: p.ember };
			sprite( ctx, turned( ARROW ), legend, high > 0 ? x : x - 18, y, 2 );
			if ( ! blink ) {
				sprite( ctx, BANG, legend, high > 0 ? x + 22 : x - 28, y, 2 );
			}
		} else {
			const legend = { k: p.ink, v: p.volt };
			for ( let index = 0; index < level; index++ ) {
				if ( index === level - 1 && blink ) {
					continue;
				}
				sprite( ctx, turned( CHEVRON ), legend, high > 0 ? x + index * 10 : x - 10 - index * 10, y, 2 );
			}
		}
	}

	const active = run.disturb;
	if ( ! active ) {
		return;
	}
	const from = -active.side;
	const since = active.age - RULES.disturbWarn;
	if ( active.kind === 'bark' ) {
		// The dog looks in over the bottom edge, a little further each moment, and then barks.
		const up = Math.min( 16, 4 + Math.floor( ( active.age / RULES.disturbWarn ) * 4 ) * 4 );
		const x = from < 0 ? 6 : width - 38;
		sprite( ctx, from < 0 ? DOG : flip( DOG ), { k: p.ink, t: p.mist }, x, height - up, 2 );
		if ( since >= 0 ) {
			const bx = from < 0 ? x + 34 : x - 20;
			rect( ctx, p.ink, bx - 1, height - 33, 20, 16 );
			sprite( ctx, ICONS.bark, { p: p.paper }, bx, height - 32, 2 );
		}
	}
	if ( since < 0 ) {
		// A badge at the edge it will come from, flashing in steps.
		if ( still || Math.floor( time * 5 ) % 3 !== 0 ) {
			const x = from < 0 ? 3 : width - 27;
			const y = Math.max( 60, Math.min( height - 70, topY - 20 ) );
			rect( ctx, p.ink, x - 1, y - 1, 26, 22 );
			rect( ctx, p.paper, x, y, 24, 20 );
			rect( ctx, p.ink, x + 1, y + 1, 22, 18 );
			sprite( ctx, ICONS[ active.kind ], { p: p.paper }, x + 3, y + 3, 2 );
			// An arrow into the screen.
			sprite( ctx, from < 0 ? CHEVRON : flip( CHEVRON ), { k: p.ink, v: p.paper }, from < 0 ? x + 27 : x - 13, y + 3, 2 );
		}
		if ( active.kind === 'wind' ) {
			drawWind( ctx, view, active.side, 4, still ? 0 : 70 );
		}
		return;
	}
	if ( active.kind === 'wind' ) {
		// With reduced motion a few streaks stand still, so the gust is still seen.
		drawWind( ctx, view, active.side, still ? 4 : 16, still ? 0 : 230 );
	} else if ( active.kind === 'mouse' ) {
		// A toy mouse on a string, swung across just above the pile.
		const part = Math.min( 1, since / active.span );
		const x = Math.round( cx + from * ( width / 2 + 12 ) * ( 1 - part * 2 ) );
		const y = topY - 16 + Math.round( Math.sin( part * Math.PI ) * 8 );
		line( ctx, p.mist, cx + Math.round( ( x - cx ) * 0.5 ), 0, x, y - 2 );
		sprite( ctx, active.side > 0 ? flip( TOY ) : TOY, { k: p.ink, t: p.mist }, x - 4, y - 2 );
	}
}

function drawWind( ctx, view, side, count, speed ) {
	const { p, width, height, time } = view;
	const random = seeded( 77 );
	ctx.fillStyle = p.mist;
	for ( let index = 0; index < count; index++ ) {
		const y = Math.floor( random() * height * 0.8 ) + 30;
		const start = random() * ( width + 40 );
		const along = ( start + time * speed * ( 0.7 + random() * 0.6 ) ) % ( width + 40 );
		const x = Math.round( side > 0 ? along - 20 : width + 20 - along );
		ctx.fillRect( x, y, 6 + ( index % 3 ) * 3, 1 );
	}
}

function drawEffects( ctx, view ) {
	const { p, cx, height, fx, run, time } = view;
	const legend = { k: p.ink, t: p.mist, e: p.ember, v: p.volt, p: p.paper };
	// The cat that began a streak of perfect drops keeps a sparkle for as long as the streak lives.
	const lucky = run.sparkCat?.body;
	if ( lucky && run.streak > 0 && ! run.ended ) {
		const beat = view.still ? 0 : Math.floor( time * 4 );
		const spots = [ [ -1, 1 ], [ 1, 1.2 ], [ 0, 1.6 ], [ -0.6, 1.5 ] ];
		for ( let index = 0; index < 2; index++ ) {
			const [ across, up ] = spots[ ( beat + index * 2 ) % spots.length ];
			const x = cx + Math.round( lucky.x + sway( run, lucky.y ) + across * ( lucky.hw + 2 ) );
			const y = Math.round( height - ( lucky.y + up * lucky.hh + 2 - view.camY ) );
			sprite( ctx, SPARK, legend, x - 1, y - 1 );
		}
	}
	for ( const item of fx ) {
		const x = cx + Math.round( item.x );
		const y = Math.round( height - ( item.y - view.camY ) );
		if ( item.kind === 'dust' ) {
			rect( ctx, p.mist, x, y, item.life > item.span / 2 ? 2 : 1, 1 );
		} else if ( item.kind === 'spark' ) {
			if ( item.life > item.span * 0.35 ) {
				sprite( ctx, SPARK, legend, x - 1, y - 1 );
			} else {
				rect( ctx, p.volt, x, y, 1, 1 );
			}
		} else if ( item.kind === 'zed' ) {
			sprite( ctx, ZED, legend, x, y );
		} else if ( item.kind === 'heart' ) {
			sprite( ctx, HEART, legend, x - 3, y - 8 );
		} else if ( item.kind === 'bang' ) {
			sprite( ctx, BANG, legend, x - 1, y - 7 );
		}
	}
}

/**
 * Draws one frame.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  view
 * @param {Object}  view.p      The palette, from readPalette().
 * @param {number}  view.width  Of the stage, in art pixels.
 * @param {number}  view.height
 * @param {number}  view.cx     Where the middle of the cushion is across the stage.
 * @param {number}  view.camY   The height above the floor at the bottom edge of the stage.
 * @param {Object}  view.run    The run to draw.
 * @param {number}  view.time   Seconds, for anything that only animates.
 * @param {Object}  view.perch  Where the shelf for the waiting cat is on the stage; none on the title.
 * @param {Array}   view.fx     Sparkles, dust and the like, in world positions.
 * @param {number}  view.best   The best height in pixels above the cushion, or 0.
 * @param {number}  view.bestFlash Seconds left of the best line flashing, as the tower passes it.
 * @param {Array}   view.trotters  Lost cats trotting along the bottom edge: { type, coat, x, dir, wait }.
 * @param {boolean} view.still  True when the player asked for reduced motion.
 */
export function drawScene( ctx, view ) {
	drawSky( ctx, view );
	drawRoom( ctx, view );
	if ( view.best > 0 ) {
		// The best so far: a dashed line across.
		const y = Math.round( view.height - ( view.best + FIELD.cushionHeight - view.camY ) );
		// It flashes as the tower passes it.
		const flash = view.bestFlash > 0 && Math.floor( view.bestFlash * 10 ) % 2 === 0;
		ctx.fillStyle = flash ? view.p.paper : view.p.volt;
		for ( let x = 2; x < view.width; x += 7 ) {
			ctx.fillRect( x, flash ? y - 1 : y, flash ? 5 : 3, flash ? 3 : 1 );
		}
	}
	drawCushion( ctx, view );
	drawCats( ctx, view );
	drawYarn( ctx, view );
	drawEffects( ctx, view );
	drawWarnings( ctx, view );
	// Cats lost high up, seen again a moment later trotting off along the bottom edge.
	for ( const cat of view.trotters ?? [] ) {
		if ( cat.wait <= 0 ) {
			const tall = cat.type === 'round' ? 18 : CATS[ cat.type ].height;
			const spec = { type: cat.type, coat: cat.coat, face: cat.dir, pose: 'walk', frame: Math.floor( view.time * 7 ) % 2, turn: 0 };
			stamp( ctx, view, spec, cat.x, view.height - tall / 2 - 3 );
		}
	}
}
