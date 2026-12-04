/**
 * Draws the pool. Everything is placed in whole art pixels and colored from
 * palette roles, so it reads in both looks: things are told apart by shape
 * and by how bright they are, and ember is kept for the gull and the anemone.
 */

import { dither, disc } from '../../design-system/pixel.js';
import { WORLD, SIZES, CRAB, WAVE, GULL, TIDE } from './rules.js';
import { TAP_TIME } from './input.js';
import { seeded, stageOf, biteBonus } from './sim.js';
import { SHELLS, BODY_WIDTH, FLECK, SHRIMP, CHEVRON, GULL as GULL_ART, fromRows, outlined, body, bodyHeight, anemone, bud } from './sprites.js';

const W = WORLD.width;

/** Which palette role each letter of a sprite takes, per kind of thing. */
const LEGENDS = {
	crab: ( p ) => ( { a: p.hot, b: p.hotDeep, p: p.paper, e: p.paper, k: p.ink } ),
	// The rival is pale where the crab is bright, under a dull shell; its scowl and one big claw are drawn in sprites.js.
	rival: ( p ) => ( { a: p.mist, b: p.haze, p: p.paper, e: p.paper, k: p.ink } ),
	rivalShell: ( p ) => ( { a: p.haze, b: p.dusk, p: p.mist, k: p.ink } ),
	rivalMark: ( p ) => ( { a: p.mist, k: p.ink } ),
	shell: ( p ) => ( { a: p.volt, b: p.voltDeep, p: p.paper, k: p.ink } ),
	dull: ( p ) => ( { a: p.mist, b: p.haze, p: p.paper, k: p.ink } ),
	food: ( p ) => ( { a: p.ice, b: p.iceDeep, p: p.paper, k: p.ink } ),
	danger: ( p ) => ( { a: p.ember, b: p.emberDeep, p: p.paper, k: p.ink } ),
	gull: ( p ) => ( { a: p.paper, b: p.mist, p: p.mist, e: p.ember, k: p.ink } ),
	mark: ( p ) => ( { a: p.paper, k: p.ink } ),
};

let palette = null;
const images = new Map();
let backdrop = null;

/** Call when the look changes: every cached drawing is thrown away. */
export function usePalette( next ) {
	palette = next;
	images.clear();
	backdrop = null;
}

/** A sprite as a small canvas with its ink outline, made once and kept. */
function image( key, legend, make ) {
	const id = `${ legend }/${ key }`;
	let picture = images.get( id );
	if ( ! picture ) {
		const cells = outlined( make() );
		const colors = LEGENDS[ legend ]( palette );
		picture = new OffscreenCanvas( cells[ 0 ].length, cells.length );
		const ctx = picture.getContext( '2d' );
		cells.forEach( ( row, y ) =>
			row.forEach( ( letter, x ) => {
				if ( colors[ letter ] ) {
					ctx.fillStyle = colors[ letter ];
					ctx.fillRect( x, y, 1, 1 );
				}
			} )
		);
		images.set( id, picture );
	}
	return picture;
}

/** Draws a picture with its bottom middle at a point. */
function stamp( ctx, picture, x, bottom, scale = 1 ) {
	ctx.drawImage( picture, Math.round( x - ( picture.width * scale ) / 2 ), Math.round( bottom - picture.height * scale ), picture.width * scale, picture.height * scale );
}

const shellImage = ( size, legend = 'shell', mirror = false ) => image( `shell${ size }${ mirror ? 'm' : '' }`, legend, () => fromRows( SHELLS[ size ], mirror ) );

function bodyImage( legend, width, options ) {
	const key = `body${ width }/${ options.step || 0 }/${ options.eyes || 'ahead' }/${ options.cheer ? 1 : 0 }/${ options.puff ? 1 : 0 }/${ options.mean ? 1 : 0 }`;
	return image( key, legend, () => body( width, options ).cells );
}

/**
 * Draws a crab: the shell first, then the body in front of it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x    Middle, in canvas pixels.
 * @param {number} y    The ground under its middle.
 * @param {Object} look What it is doing; see drawScene for how the crab's state maps to this.
 */
export function drawCrab( ctx, x, y, { legend = 'crab', shellLegend = 'shell', size, facing = 1, pose = 'idle', step = 0, eyes = 'ahead', lift = 0, shake = 0, time = 0, scale = 1, swell = 0 } ) {
	// A well-fed crab is a size wider under the same shell.
	const width = BODY_WIDTH[ size ] + swell * 2;
	const shell = shellImage( size, shellLegend, facing < 0 );
	const tall = bodyHeight( BODY_WIDTH[ size ] );
	const feet = y + Math.round( tall / 2 ) * scale + 2 * scale;

	if ( pose === 'tucked' || pose === 'empty' ) {
		// The shell sits on the sand. Tucked, two eyes look out from under its rim.
		stamp( ctx, shell, x + shake, feet, scale );
		if ( pose === 'tucked' ) {
			const slot = Math.min( 11, shell.width - 4 );
			const deep = Math.min( 5, shell.height - 4 );
			ctx.fillStyle = palette.ink;
			ctx.fillRect( Math.round( x - ( slot * scale ) / 2 ), feet - ( deep + 1 ) * scale, slot * scale, deep * scale );
			// The eyes dart from side to side, and blink now and then.
			const glance = [ -1, -1, 0, 1, 1, 0, -1, 1 ][ Math.floor( time * 3 ) % 8 ];
			const blink = Math.floor( time * 3 ) % 11 === 7;
			const high = Math.min( 3, deep - 1 );
			for ( const sign of [ -1, 1 ] ) {
				const eye = Math.round( x + ( sign < 0 ? -4 : 1 ) * scale );
				ctx.fillStyle = palette.paper;
				ctx.fillRect( eye, feet - ( blink ? 3 : high + 1 ) * scale, 3 * scale, ( blink ? 1 : high ) * scale );
				if ( ! blink ) {
					ctx.fillStyle = palette.ink;
					ctx.fillRect( eye + ( glance + 1 ) * scale, feet - 3 * scale, scale, scale );
				}
			}
			// The tips of its claws.
			ctx.fillStyle = LEGENDS[ legend ]( palette ).a;
			ctx.fillRect( Math.round( x - ( slot / 2 + 2 ) * scale ), feet - scale, 2 * scale, scale );
			ctx.fillRect( Math.round( x + ( slot / 2 ) * scale ), feet - scale, 2 * scale, scale );
		}
		return;
	}

	const puff = pose === 'tight';
	const picture = bodyImage( legend, puff ? width + 4 : width, { step, eyes, cheer: pose === 'cheer', puff, mean: legend === 'rival' } );
	const ground = feet - lift;
	if ( pose !== 'bare' ) {
		// The shell rides on its back, its lower edge behind the eyes. A
		// shell that is too tight perches on top and wobbles.
		const perch = puff ? ( tall + 5 ) * scale : ( tall + 2 ) * scale;
		stamp( ctx, shell, x - facing * scale + shake, ground - perch, scale );
	}
	stamp( ctx, picture, x, ground, scale );
}

/** A rock, lit from the top left. */
function drawRock( ctx, x, y, radius ) {
	const p = palette;
	disc( ctx, x, y, radius + 1, p.ink );
	disc( ctx, x, y, radius, p.haze );
	disc( ctx, x + 2, y + 2, radius - 2, dither( ctx, p.dusk, 9 ) );
	disc( ctx, x - 2, y - 2, radius - 4, p.haze );
	ctx.fillStyle = p.mist;
	ctx.fillRect( x - Math.round( radius * 0.55 ), y - Math.round( radius * 0.6 ), 3, 1 );
	ctx.fillRect( x - Math.round( radius * 0.7 ), y - Math.round( radius * 0.4 ), 1, 2 );
	ctx.fillStyle = p.dusk;
	ctx.fillRect( x + 1, y + Math.round( radius * 0.3 ), 4, 1 );
	ctx.fillRect( x - 4, y + Math.round( radius * 0.55 ), 3, 1 );
}

/** The floor of the pool, its rim and its rocks: drawn once and kept. */
function drawBackdrop( width, height, view, run ) {
	const p = palette;
	const picture = new OffscreenCanvas( width, height );
	const ctx = picture.getContext( '2d' );
	const random = seeded( 77 );
	const tall = run.height;

	// The rock the pool sits in.
	ctx.fillStyle = p.void;
	ctx.fillRect( 0, 0, width, height );
	ctx.fillStyle = dither( ctx, p.night, 7 );
	ctx.fillRect( 0, 0, width, height );
	for ( let index = 0; index < ( width * height ) / 420; index++ ) {
		const x = Math.floor( random() * width );
		const y = Math.floor( random() * height );
		const r = 3 + Math.floor( random() * 5 );
		disc( ctx, x, y, r, p.night );
		ctx.fillStyle = p.dusk;
		ctx.fillRect( x - r + 2, y - r + 1, Math.max( 2, r - 1 ), 1 );
	}

	// The water: a lit sandy floor, deeper toward the middle.
	ctx.fillStyle = p.ink;
	ctx.fillRect( view.x - 1, view.y + 2, W + 2, tall - 4 );
	ctx.fillRect( view.x + 2, view.y - 1, W - 4, tall + 2 );
	ctx.fillStyle = p.dusk;
	ctx.fillRect( view.x, view.y + 3, W, tall - 6 );
	ctx.fillRect( view.x + 3, view.y, W - 6, tall );
	ctx.fillRect( view.x + 1, view.y + 1, W - 2, tall - 2 );
	ctx.save();
	ctx.beginPath();
	ctx.rect( view.x + 1, view.y + 1, W - 2, tall - 2 );
	ctx.clip();
	for ( let index = 0; index < 7; index++ ) {
		disc( ctx, view.x + 20 + random() * ( W - 40 ), view.y + 20 + random() * ( tall - 40 ), 16 + Math.floor( random() * 16 ), dither( ctx, p.night, 5 ) );
	}
	// A darker band along the walls, where the rock overhangs.
	ctx.fillStyle = dither( ctx, p.night, 9 );
	ctx.fillRect( view.x, view.y, W, 3 );
	ctx.fillRect( view.x, view.y, 3, tall );
	ctx.fillRect( view.x + W - 3, view.y, 3, tall );
	ctx.fillRect( view.x, view.y + tall - 3, W, 3 );
	// Water over it all, and a few grains of sand, dim so that food outranks them.
	ctx.fillStyle = dither( ctx, p.iceDeep, 3 );
	ctx.fillRect( view.x, view.y, W, tall );
	for ( let index = 0; index < ( W * tall ) / 260; index++ ) {
		ctx.fillStyle = random() < 0.3 ? p.haze : p.voltDeep;
		ctx.fillRect( view.x + 4 + Math.floor( random() * ( W - 8 ) ), view.y + 4 + Math.floor( random() * ( tall - 8 ) ), 1, 1 );
	}
	ctx.restore();
	// Light on the water's edge, along the top and the left.
	ctx.fillStyle = p.ice;
	ctx.fillRect( view.x + 3, view.y, W - 6, 1 );
	ctx.fillRect( view.x, view.y + 3, 1, tall - 6 );
	ctx.fillStyle = p.iceDeep;
	ctx.fillRect( view.x + 3, view.y + tall - 1, W - 6, 1 );
	ctx.fillRect( view.x + W - 1, view.y + 3, 1, tall - 6 );

	// Rocks, lit from the top left, each with calm dark water on its upper side.
	for ( const rock of run.rocks ) {
		const x = view.x + rock.x;
		const y = view.y + rock.y;
		ctx.fillStyle = dither( ctx, p.night, 10 );
		ctx.fillRect( x - rock.r, y - rock.r - 13, rock.r * 2, 16 );
		ctx.fillRect( x - rock.r + 2, y - rock.r - 15, rock.r * 2 - 4, 2 );
		drawRock( ctx, x, y, rock.r );
	}
	return picture;
}

/** Open water from edge to edge, for behind the title. */
function drawOpenWater( width, height ) {
	const p = palette;
	const picture = new OffscreenCanvas( width, height );
	const ctx = picture.getContext( '2d' );
	const random = seeded( 21 );
	ctx.fillStyle = p.dusk;
	ctx.fillRect( 0, 0, width, height );
	for ( let index = 0; index < 9; index++ ) {
		disc( ctx, random() * width, random() * height, 18 + Math.floor( random() * 18 ), dither( ctx, p.night, 5 ) );
	}
	ctx.fillStyle = dither( ctx, p.iceDeep, 3 );
	ctx.fillRect( 0, 0, width, height );
	for ( let index = 0; index < ( width * height ) / 260; index++ ) {
		ctx.fillStyle = random() < 0.3 ? p.haze : p.voltDeep;
		ctx.fillRect( Math.floor( random() * width ), Math.floor( random() * height ), 1, 1 );
	}
	return picture;
}

/** Light through the water: a broken net of ripples on the floor, drifting in steps. */
function drawCaustics( ctx, view, tall, time, still, rocks = [] ) {
	const p = palette;
	const random = seeded( 5 );
	const beat = still ? 0 : Math.floor( time * 5 ) / 5;
	for ( let index = 0; index < ( W * tall ) / 520; index++ ) {
		const phase = random() * 6.28;
		const x = Math.round( view.x + 6 + random() * ( W - 26 ) + Math.sin( beat * 0.7 + phase ) * 4 );
		const y = Math.round( view.y + 8 + random() * ( tall - 18 ) + Math.cos( beat * 0.5 + phase ) * 3 );
		const wide = 3 + Math.floor( random() * 3 );
		const lit = Math.sin( beat * 0.9 + phase * 3 );
		// Light falls on the floor, not across the top of a rock.
		const onRock = rocks.some( ( rock ) => Math.abs( x + wide * 1.5 - view.x - rock.x ) < rock.r + wide * 1.5 + 1 && Math.abs( y - view.y - rock.y ) < rock.r + 3 );
		if ( lit < -0.4 || onRock ) {
			continue;
		}
		// Two sides of a mesh: a sagging line and a strand down from its end.
		ctx.fillStyle = lit > 0.75 ? p.ice : p.iceDeep;
		ctx.fillRect( x, y, wide, 1 );
		ctx.fillRect( x + wide, y + 1, wide, 1 );
		ctx.fillRect( x + wide * 2, y, wide - 1, 1 );
		ctx.fillRect( x + wide * 2 - 1, y + 2, 1, 2 );
	}
}

/** The rock the crab is hiding behind, or undefined. */
function hidingRock( run ) {
	const { crab } = run;
	return run.rocks.find( ( rock ) => Math.abs( crab.x - rock.x ) <= rock.r && crab.y < rock.y && rock.y - crab.y <= rock.r + CRAB.radius + 9 );
}

/**
 * Weed on the upper side of a rock: the place to hide without a shell. The
 * fronds stand as tall as the hiding place is deep, outlined in ink with pale
 * tips, so they read in sepia too.
 */
function drawWeed( ctx, view, rock, time, still, lit ) {
	const p = palette;
	const base = view.y + rock.y - rock.r + 3;
	const count = 6;
	for ( const pass of [ 'ink', 'leaf' ] ) {
		for ( let frond = 0; frond < count; frond++ ) {
			const x = view.x + rock.x - rock.r + 1 + Math.round( ( frond * ( rock.r * 2 - 4 ) ) / ( count - 1 ) );
			const tall = CRAB.radius + 12 + ( ( frond * 5 ) % 3 ) * 2;
			for ( let rise = 0; rise < tall; rise++ ) {
				const sway = still ? 0 : Math.round( Math.sin( time * 2 + frond + rise * 0.4 ) * ( rise / tall ) * 1.6 );
				if ( pass === 'ink' ) {
					ctx.fillStyle = p.ink;
					ctx.fillRect( x + sway - 1, base - rise - ( rise === tall - 1 ? 1 : 0 ), 4, rise === tall - 1 ? 2 : 1 );
				} else {
					ctx.fillStyle = rise >= tall - 3 ? p.paper : lit && rise % 2 ? p.paper : p.moss;
					ctx.fillRect( x + sway, base - rise, 2, 1 );
				}
			}
		}
	}
}

function drawWave( ctx, view, run, time, still, over ) {
	const p = palette;
	const { wave } = run;
	const tall = run.height;
	const ripple = ( x ) => ( still ? 0 : Math.round( Math.sin( x * 0.35 + time * 9 ) * 1.2 ) );
	if ( wave.phase === 'warn' ) {
		if ( ! over ) {
			return;
		}
		// The foam line creeps up the bottom edge, with arrows showing the way it will go.
		const grown = 1 - ( wave.at - run.time ) / WAVE.warn;
		const high = 6 + Math.round( grown * 5 );
		for ( let x = 1; x < W - 1; x += 2 ) {
			const top = view.y + tall - high + ripple( x );
			ctx.fillStyle = p.paper;
			ctx.fillRect( view.x + x, top, 2, 2 );
			ctx.fillStyle = dither( ctx, p.ice, 10 );
			ctx.fillRect( view.x + x, top + 2, 2, view.y + tall - top - 2 );
		}
		// The arrows climb as they wait, and flicker just before the water moves.
		if ( still || grown < 0.7 || Math.floor( time * 10 ) % 2 === 0 ) {
			// Along the bottom, and up both walls where the thumb does not cover them.
			const climb = still ? 0 : ( Math.floor( time * 6 ) % 3 ) * 2;
			const marks = [ 0.14, 0.38, 0.62, 0.86 ].map( ( share ) => [ view.x + Math.round( W * share ), view.y + tall - high - 9 - climb ] );
			for ( const share of [ 0.2, 0.4, 0.6, 0.8 ] ) {
				const y = view.y + Math.round( tall * share ) - climb;
				marks.push( [ view.x + 7, y ], [ view.x + W - 8, y ] );
			}
			for ( const [ x, y ] of marks ) {
				ctx.fillStyle = p.ink;
				ctx.fillRect( x - 4, y + 1, 9, 4 );
				ctx.fillRect( x - 1, y - 1, 3, 2 );
				ctx.fillStyle = p.paper;
				ctx.fillRect( x, y, 1, 1 );
				ctx.fillRect( x - 1, y + 1, 3, 1 );
				ctx.fillRect( x - 2, y + 2, 2, 1 );
				ctx.fillRect( x + 1, y + 2, 2, 1 );
				ctx.fillRect( x - 3, y + 3, 2, 1 );
				ctx.fillRect( x + 2, y + 3, 2, 1 );
			}
		}
		return;
	}
	if ( wave.phase !== 'surge' && wave.phase !== 'back' ) {
		return;
	}
	const front = Math.round( Math.max( 0, Math.min( tall, wave.front ) ) );
	const surging = wave.phase === 'surge';
	if ( ! over ) {
		// The water itself lies under everything that stands in it.
		ctx.fillStyle = dither( ctx, p.iceDeep, surging ? 7 : 4 );
		ctx.fillRect( view.x + 1, view.y + front, W - 2, tall - front - 1 );
		return;
	}
	if ( front <= 0 || front >= tall ) {
		return;
	}
	for ( let x = 1; x < W - 1; x += 2 ) {
		const top = view.y + front + ripple( x );
		ctx.fillStyle = surging ? p.paper : p.mist;
		ctx.fillRect( view.x + x, top - 1, 2, surging ? 3 : 1 );
		if ( surging ) {
			ctx.fillStyle = dither( ctx, p.ice, 9 );
			ctx.fillRect( view.x + x, top + 2, 2, 4 );
		}
	}
}

/** The gull's shadow, the bird that casts it, and the warning at the edge before it comes. */
function drawGull( ctx, view, run, time, still, over ) {
	const p = palette;
	const { gull } = run;
	const tall = run.height;
	if ( gull.phase === 'away' ) {
		return;
	}
	const mid = view.y + Math.round( tall / 2 );
	if ( gull.phase === 'warn' ) {
		if ( ! over ) {
			return;
		}
		// Arrows down the side it will come from, and the bird's head looking in.
		const left = gull.dir > 0;
		const urgent = gull.enterAt - run.time < 0.6;
		// Always there; they flicker only in the last moment before the shadow.
		const on = still || ! urgent || Math.floor( time * 10 ) % 2 === 0;
		const edge = left ? view.x + 2 : view.x + W - 3;
		ctx.fillStyle = p.ember;
		for ( let y = 4; y < tall - 4; y += 4 ) {
			ctx.fillRect( edge, view.y + y, 1, 2 );
		}
		if ( on ) {
			for ( let index = 0; index < 5; index++ ) {
				const y = view.y + Math.round( ( tall * ( index + 0.5 ) ) / 5 );
				const x = left ? view.x + 7 : view.x + W - 8;
				const march = still ? 0 : ( Math.floor( time * 8 ) % 3 ) * 2;
				for ( let row = -5; row <= 5; row++ ) {
					const reach = 5 - Math.abs( row );
					ctx.fillStyle = p.ink;
					ctx.fillRect( x + gull.dir * ( reach + march ) - 2, y + row, 5, 1 );
				}
				for ( let row = -4; row <= 4; row++ ) {
					const reach = 4 - Math.abs( row );
					ctx.fillStyle = p.ember;
					ctx.fillRect( x + gull.dir * ( reach + march ) - 1, y + row, 3, 1 );
				}
			}
		}
		const head = image( `gull0${ left ? '' : 'm' }`, 'gull', () => fromRows( GULL_ART[ 0 ], ! left ) );
		const peek = Math.round( Math.min( 1, ( run.time - gull.announcedAt ) / 0.3 ) * 9 );
		ctx.drawImage( head, left ? view.x - head.width * 2 + peek * 2 : view.x + W - peek * 2, mid - head.height, head.width * 2, head.height * 2 );
		return;
	}

	if ( over ) {
		if ( run.crab.state !== 'yoink' ) {
			const flap = still ? 0 : Math.floor( time * 6 ) % 2;
			const bird = image( `gull${ flap }${ gull.dir > 0 ? '' : 'm' }`, 'gull', () => fromRows( GULL_ART[ flap ], gull.dir < 0 ) );
			ctx.drawImage( bird, view.x + Math.round( gull.pos ) - bird.width - 4, mid - bird.height - 8, bird.width * 2, bird.height * 2 );
		}
		return;
	}
	// The shadow lies on the floor, under everything that stands in the pool,
	// so a crab in its shell can still be seen peeking out. It is as tall as
	// the pool, wings swept back from the middle.
	ctx.save();
	ctx.beginPath();
	ctx.rect( view.x, view.y, W, tall );
	ctx.clip();
	const shade = dither( ctx, p.ink, 11 );
	const block = 3;
	for ( let y = 0; y < tall; y += block ) {
		const back = Math.abs( y + block / 2 - tall / 2 ) * GULL.sweepBack;
		const middle = gull.pos - gull.dir * back;
		// Feathered at the back, so it reads as wings and not as a bar.
		const feather = ( Math.floor( y / block ) % 3 ) * 2;
		const front = Math.round( middle + gull.dir * GULL.half );
		const rear = Math.round( middle - gull.dir * ( GULL.half + feather ) );
		ctx.fillStyle = shade;
		ctx.fillRect( view.x + Math.min( front, rear ), view.y + y, Math.abs( front - rear ), block );
		ctx.fillStyle = p.ember;
		ctx.fillRect( view.x + front - ( gull.dir > 0 ? 0 : 1 ), view.y + y, 1, 2 );
	}
	ctx.restore();
}

/** The gull has the crab: down it comes, up they go, and it lets go. */
function drawYoink( ctx, view, run, time, still ) {
	const { crab } = run;
	const age = CRAB.yoinkTime - crab.timer;
	const x = view.x + Math.round( crab.x );
	const y = view.y + Math.round( crab.y );
	drawCrab( ctx, x, y, { size: crab.size, facing: crab.facing, pose: 'empty' } );
	const last = run.lives <= 0;
	let lift;
	if ( age < 0.25 ) {
		lift = 0;
	} else if ( age < 0.8 ) {
		lift = Math.round( ( ( age - 0.25 ) / 0.55 ) * 30 );
	} else if ( last ) {
		// The last life: up and away, off the top of the screen.
		lift = 30 + Math.round( ( age - 0.8 ) * 700 );
	} else if ( age < 1.2 ) {
		lift = 30;
	} else {
		lift = Math.round( 30 * ( 1 - ( age - 1.2 ) / 0.3 ) );
	}
	const fuss = still ? 0 : Math.floor( time * 14 ) % 2;
	const pinch = ! last && age >= 0.8 && age < 1.2;
	drawCrab( ctx, x + ( pinch && fuss ? 1 : 0 ), y, { size: crab.size, pose: pinch ? 'cheer' : 'bare', eyes: 'wide', step: fuss, lift: lift + 2 } );
	const dive = age < 0.25 ? Math.round( ( 1 - age / 0.25 ) * 40 ) : 0;
	const away = ! last && age >= 1.2 ? Math.round( ( ( age - 1.2 ) / 0.3 ) * 60 ) : 0;
	const bird = image( `gull${ fuss }${ run.gull.dir > 0 ? '' : 'm' }`, 'gull', () => fromRows( GULL_ART[ fuss ], run.gull.dir < 0 ) );
	const held = age < 1.2 || last ? lift : 30;
	ctx.drawImage( bird, x - bird.width + ( pinch && fuss ? -1 : 0 ), y - held - dive - away - bird.height * 2 - 2, bird.width * 2, bird.height * 2 );
}

function drawMarker( ctx, x, y, time, still, strong, below = 0 ) {
	const p = palette;
	const bob = still ? 0 : Math.floor( time * ( strong ? 5 : 2.5 ) ) % 2;
	const flip = below ? 'up' : '';
	const picture = image( `${ strong ? 'chevron-strong' : 'chevron' }${ flip }`, strong ? 'shell' : 'mark', () => fromRows( below ? [ ...CHEVRON ].reverse() : CHEVRON ) );
	// Under the line of coaching the marker moves below the shell and points up at it.
	stamp( ctx, picture, x, below ? below + picture.height * ( strong ? 2 : 1 ) + bob : y - bob, strong ? 2 : 1 );
	if ( strong ) {
		// Corner marks round the shell, so it is found at a glance.
		const reach = 14 + bob;
		ctx.fillStyle = p.paper;
		for ( const [ dx, dy ] of [ [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ] ) {
			ctx.fillRect( x + dx * reach - ( dx > 0 ? 3 : 0 ), y + 14 + dy * 10, 4, 1 );
			ctx.fillRect( x + dx * reach - ( dx > 0 ? 0 : 0 ), y + 14 + dy * 10 - ( dy > 0 ? 3 : 0 ), 1, 4 );
		}
	}
}

function drawEffects( ctx, view, effects ) {
	const p = palette;
	for ( const effect of effects ) {
		const x = view.x + Math.round( effect.x );
		const y = view.y + Math.round( effect.y );
		const young = effect.life / effect.span > 0.4;
		switch ( effect.kind ) {
			case 'bubble':
				ctx.fillStyle = p.ink;
				ctx.fillRect( x - 1, y - 1, young ? 4 : 3, young ? 4 : 3 );
				ctx.fillStyle = p.ice;
				ctx.fillRect( x, y, young ? 2 : 1, young ? 2 : 1 );
				ctx.fillStyle = p.paper;
				ctx.fillRect( x, y, 1, 1 );
				break;
			case 'spark':
				ctx.fillStyle = effect.bright ? p.paper : p.volt;
				ctx.fillRect( x, y, 1, 1 );
				if ( young ) {
					ctx.fillRect( x - 1, y, 3, 1 );
					ctx.fillRect( x, y - 1, 1, 3 );
				}
				break;
			case 'splash':
				ctx.fillStyle = p.paper;
				ctx.fillRect( x, y, young ? 2 : 1, 1 );
				break;
			case 'sweat':
				ctx.fillStyle = p.ink;
				ctx.fillRect( x - 1, y - 1, 3, 4 );
				ctx.fillStyle = p.paper;
				ctx.fillRect( x, y, 1, 2 );
				break;
			case 'speck':
				ctx.fillStyle = p.ink;
				ctx.fillRect( x - 1, y - 1, 4, 4 );
				ctx.fillStyle = p.ice;
				ctx.fillRect( x, y, 2, 2 );
				break;
			case 'dust':
				ctx.fillStyle = p.mist;
				ctx.fillRect( x, y, young ? 2 : 1, 1 );
				break;
			case 'bang': {
				// An exclamation mark: surprise, or "that will not fit".
				const color = effect.danger ? p.ember : p.paper;
				ctx.fillStyle = p.ink;
				ctx.fillRect( x - 1, y - 1, 4, 9 );
				ctx.fillStyle = color;
				ctx.fillRect( x, y, 2, 4 );
				ctx.fillRect( x, y + 5, 2, 2 );
				break;
			}
		}
	}
}

/** What the player's crab is doing, as a pose for drawCrab. */
function crabLook( run, time, still, pop, refuse = 0 ) {
	const { crab } = run;
	const quick = still ? 0 : Math.floor( time * 12 ) % 2;
	const look = { size: crab.size, facing: crab.facing, pose: 'idle', eyes: 'ahead', step: 0, lift: 0, shake: 0, swell: 0, time };
	if ( crab.state === 'swap' ) {
		// The happy wiggle.
		look.pose = 'cheer';
		look.step = quick;
		look.shake = quick ? 1 : -1;
		look.lift = still ? 0 : [ 0, 2, 3, 2 ][ Math.floor( time * 10 ) % 4 ];
		look.eyes = 'shut';
		return look;
	}
	// The full tucked pose waits until the press has outlasted a tap, so a
	// tap never flickers into it; until then the crab is drawn ducking.
	if ( crab.tucked && crab.heldFor >= TAP_TIME ) {
		look.pose = 'tucked';
		return look;
	}
	const need = stageOf( run ).need;
	if ( crab.outgrown ) {
		look.pose = 'tight';
		look.eyes = 'wide';
		// The shell rattles when the crab tries to squeeze into it.
		look.shake = crab.holding && crab.strained ? ( quick ? 1 : -1 ) : still ? 0 : [ 0, 1, 0, -1 ][ Math.floor( time * 3 ) % 4 ];
	} else if ( crab.size < SIZES ) {
		// It fills out as it eats, and the shell wobbles at one bite to go.
		look.swell = crab.food >= need * 0.5 ? 1 : 0;
		if ( crab.ripe || need - crab.food <= 1 + biteBonus( crab ) ) {
			look.shake = still ? 0 : [ 0, 1, 0, -1 ][ Math.floor( time * 6 ) % 4 ];
		}
	}
	if ( crab.tucked ) {
		// From the first frame of a press it ducks under its shell: safe
		// already, and on its way in.
		look.eyes = 'shut';
		look.lift = -2;
		look.swell = 0;
	} else if ( crab.state === 'hop' ) {
		const share = crab.hop ? crab.hop.age / crab.hop.time : 0;
		look.lift = Math.round( Math.sin( share * Math.PI ) * 4 );
		look.step = share < 0.5 ? 1 : 0;
	} else if ( crab.state === 'tumble' ) {
		look.eyes = 'cross';
		look.step = quick;
		look.lift = quick * 2;
		look.facing = quick ? 1 : -1;
	} else if ( crab.state === 'held' ) {
		look.eyes = 'wide';
		look.shake = quick ? 1 : -1;
		look.step = quick;
	} else if ( refuse > 0 ) {
		// Not yet: a shake of the head at the bite it may not take.
		look.eyes = 'shut';
		look.facing = still || Math.floor( time * 12 ) % 2 ? 1 : -1;
		look.shake = still ? 0 : Math.floor( time * 12 ) % 2 ? 1 : -1;
	} else if ( pop > 0 ) {
		// Phew: a little hop as the danger passes.
		look.lift = still ? 0 : Math.round( Math.sin( ( 1 - pop / 0.3 ) * Math.PI ) * 4 );
		look.pose = crab.outgrown ? 'tight' : 'cheer';
	} else if ( hidingRock( run ) ) {
		// Down in the weeds, with only its eyes moving.
		look.lift = -2;
		look.eyes = still || Math.floor( time * 2 ) % 2 ? 'left' : 'right';
	} else if ( crab.munch > 0 ) {
		look.eyes = 'shut';
		look.lift = still ? 0 : Math.floor( time * 8 ) % 2;
	} else if ( run.gull.phase !== 'away' || run.wave.phase === 'warn' ) {
		// Something is coming: it looks that way.
		look.eyes = run.gull.phase !== 'away' ? ( run.gull.dir > 0 ? 'left' : 'right' ) : 'wide';
	}
	return look;
}

/** A square that closes in on the crab and opens again: press here, and hold. */
function drawPressRing( ctx, x, y, time, still ) {
	const p = palette;
	const reach = still ? 13 : 17 - ( Math.floor( time * 6 ) % 4 ) * 2;
	for ( const [ color, grow ] of [ [ p.ink, 1 ], [ p.paper, 0 ] ] ) {
		ctx.fillStyle = color;
		for ( const [ dx, dy ] of [ [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ] ) {
			const cx = x + dx * reach;
			const cy = y - 4 + dy * reach;
			ctx.fillRect( cx - ( dx > 0 ? 5 : 0 ) - grow, cy - grow, 6 + grow * 2, 2 + grow * 2 );
			ctx.fillRect( cx - ( dx > 0 ? 1 : 0 ) - grow, cy - ( dy > 0 ? 4 : 0 ) - grow, 2 + grow * 2, 6 + grow * 2 );
		}
	}
}

/**
 * Draws one frame of the pool.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}   scene
 * @param {number}   scene.width   Canvas size in art pixels.
 * @param {number}   scene.height
 * @param {Object}   scene.view    Where the pool's top left corner is on the canvas.
 * @param {Object}   scene.run     The run to draw.
 * @param {Object[]} scene.effects Bubbles, sparks and the like, in pool coordinates.
 * @param {number}   scene.time    Seconds, for animation.
 * @param {boolean}  scene.still   Reduced motion: no blinking, bobbing or swaying.
 * @param {boolean}  scene.bare    Draw only open water, for behind the title.
 * @param {number}   scene.pop     Seconds left of the hop after a danger has passed.
 * @param {number}   scene.refuse  Seconds left of the shake of the head at a bite it may not take.
 * @param {boolean}  scene.ring    Show the press-and-hold ring on the crab.
 * @param {number}   scene.hintBottom How far down the pool, in art pixels, the line of coaching reaches; 0 for none.
 */
export function drawScene( ctx, { width, height, view, run, effects, time, still, bare, pop = 0, refuse = 0, ring = false, hintBottom = 0 } ) {
	const p = palette;
	const key = bare ? `${ width }x${ height }/open` : `${ width }x${ height }/${ view.x },${ view.y }/${ run.height }/${ run.rocks.map( ( rock ) => `${ rock.x }.${ rock.y }.${ rock.r }` ).join( '/' ) }`;
	if ( ! backdrop || backdrop.key !== key ) {
		backdrop = { key, picture: bare ? drawOpenWater( width, height ) : drawBackdrop( width, height, view, run ) };
	}
	ctx.drawImage( backdrop.picture, 0, 0 );
	if ( bare ) {
		drawCaustics( ctx, { x: -( W - width ) / 2, y: 0 }, height, time, still );
		return;
	}
	const won = run.mode === 'won';
	const over = run.mode !== 'play';
	drawCaustics( ctx, view, run.height, time, still, run.rocks );
	if ( run.tide > 0 && ! won ) {
		// The tide going out: the water's edge creeps down from the top,
		// slowly at first and then well down the pool in the last half
		// minute, leaving wet sand. It is only a clock: it lies under the
		// rocks, the shells and the crab, and changes nothing.
		const early = Math.min( 1, ( run.time - TIDE.warn ) / ( TIDE.low - TIDE.warn ) );
		const late = Math.max( 0, Math.min( 1, ( run.time - TIDE.low ) / ( TIDE.out - TIDE.low ) ) );
		const edge = Math.round( run.height * ( early * 0.1 + late * 0.5 ) );
		ctx.fillStyle = p.dusk;
		ctx.fillRect( view.x + 1, view.y + 1, W - 2, edge );
		ctx.fillStyle = dither( ctx, p.voltDeep, 4 );
		ctx.fillRect( view.x + 1, view.y + 1, W - 2, edge );
		for ( let x = 1; x < W - 1; x += 2 ) {
			const dip = still ? 0 : Math.round( Math.sin( x * 0.3 + time * 3 ) * 1.2 );
			ctx.fillStyle = p.paper;
			ctx.fillRect( view.x + x, view.y + edge + dip, 2, 1 );
			ctx.fillStyle = p.ice;
			ctx.fillRect( view.x + x, view.y + edge + dip + 1, 2, 1 );
		}
		for ( const rock of run.rocks ) {
			if ( rock.y - rock.r - 2 < edge + 2 ) {
				drawRock( ctx, view.x + rock.x, view.y + rock.y, rock.r );
			}
		}
	}
	if ( ! won ) {
		drawWave( ctx, view, run, time, still, false );
		drawGull( ctx, view, run, time, still, false );
	}
	const { crab } = run;
	const refuge = over || crab.state === 'yoink' ? undefined : hidingRock( run );
	// While a crab that cannot tuck is hunted, the nearest weeds flash: go there.
	let beacon;
	if ( ! over && crab.outgrown && run.gull.phase !== 'away' && ! refuge ) {
		beacon = run.rocks.reduce( ( best, rock ) => ( ! best || Math.hypot( rock.x - crab.x, rock.y - rock.r - 7 - crab.y ) < Math.hypot( best.x - crab.x, best.y - best.r - 7 - crab.y ) ? rock : best ), null );
	}
	for ( const rock of run.rocks ) {
		if ( rock !== refuge ) {
			drawWeed( ctx, view, rock, time, still, rock === beacon && ( still || Math.floor( time * 6 ) % 2 === 0 ) );
			if ( rock === beacon ) {
				drawMarker( ctx, view.x + rock.x, view.y + rock.y - rock.r - CRAB.radius - 16, time, still, false );
			}
		}
	}

	const at = ( thing ) => [ view.x + Math.round( thing.x ), view.y + Math.round( thing.y ) ];

	if ( ! won ) {
		for ( const shell of run.cast ) {
			const [ x, y ] = at( shell );
			stamp( ctx, shellImage( shell.size, 'dull' ), x, y + 4 );
		}
	}
	for ( const item of run.anemones ) {
		const [ x, y ] = at( item );
		const opening = item.opensAt - run.time;
		if ( opening > 0 ) {
			const grown = 1 - opening / 3;
			const beat = still ? 0 : Math.floor( time * 4 ) % 2;
			stamp( ctx, image( `bud${ Math.round( grown * 3 ) }/${ beat }`, 'danger', () => bud( grown, beat ) ), x, y + 5 );
		} else {
			const sway = still ? 1 : [ 0, 1, 2, 1 ][ Math.floor( time * 3 + item.id ) % 4 ];
			stamp( ctx, image( `anemone${ sway }`, 'danger', () => anemone( sway ) ), x, y + 7 );
		}
	}
	// While the crab may not take its last bite, every bite is drawn dull,
	// with a mark over it that says wait: three dots, filling in turn.
	const wait = crab.waiting && ! over;
	const foodLegend = wait ? 'dull' : 'food';
	for ( const item of run.food ) {
		const [ x, y ] = at( item );
		if ( item.kind === 'shrimp' ) {
			const frame = still ? 0 : Math.floor( time * 5 + item.id ) % 2;
			stamp( ctx, image( `shrimp${ frame }${ item.vx < 0 ? '' : 'm' }`, foodLegend, () => fromRows( SHRIMP[ frame ], item.vx >= 0 ) ), x, y + 4 );
		} else {
			const bob = still || wait ? 0 : Math.floor( time * 3 + item.id ) % 2;
			stamp( ctx, image( 'fleck', foodLegend, () => fromRows( FLECK ) ), x, y + 4 - bob );
			// A glint that comes and goes, so a speck is never taken for sand.
			if ( ! still && ! wait && Math.floor( time * 3 + item.id * 0.7 ) % 4 === 0 ) {
				ctx.fillStyle = p.paper;
				ctx.fillRect( x + 3, y - 6 - bob, 1, 3 );
				ctx.fillRect( x + 2, y - 5 - bob, 3, 1 );
			}
		}
	}
	const wanted = crab.size + 1;
	const { rival } = run;
	for ( const shell of run.shells ) {
		const [ x, y ] = at( shell );
		const picture = shellImage( shell.size );
		stamp( ctx, picture, x, y + Math.round( picture.height / 2 ) );
		if ( over || shell.size !== wanted || crab.size >= SIZES ) {
			continue;
		}
		const top = y - Math.round( picture.height / 2 ) - 4;
		// The marker's own top edge, against the bottom of the line of coaching.
		const hidden = top - ( crab.outgrown ? 14 : 7 ) - view.y < hintBottom;
		drawMarker( ctx, x, top, time, still, crab.outgrown, hidden ? y + Math.round( picture.height / 2 ) + 3 : 0 );
		if ( rival && rival.state === 'walk' && rival.target === shell.id ) {
			// The rival's own mark, beside the crab's: this is the one it wants.
			const bob = still ? 0 : Math.floor( time * 4 ) % 2;
			stamp( ctx, image( 'rival-mark', 'rivalMark', () => fromRows( CHEVRON ) ), x + 13, top - ( crab.outgrown ? 4 : 0 ) - bob );
		}
	}

	if ( rival && ! over ) {
		const [ x, y ] = at( rival );
		const hiding = rival.pause > 0;
		const quick = still ? 0 : Math.floor( time * 8 ) % 2;
		drawCrab( ctx, x, y, {
			legend: 'rival',
			shellLegend: 'rivalShell',
			size: rival.size,
			facing: rival.facing,
			pose: hiding ? 'tucked' : rival.state === 'steal' ? 'cheer' : 'idle',
			eyes: rival.state === 'sulk' ? 'shut' : 'ahead',
			step: rival.state === 'walk' || rival.state === 'leave' ? quick : 0,
			shake: rival.state === 'steal' ? ( quick ? 1 : -1 ) : 0,
			time: time + 1.3,
		} );
	}

	if ( crab.state === 'yoink' ) {
		drawYoink( ctx, view, run, time, still );
	} else if ( ! won ) {
		// Just dropped by the gull: it flickers while nothing can catch it.
		const hidden = crab.grace > 0 && ! still && Math.floor( time * 10 ) % 2 === 0;
		const [ x, y ] = at( crab );
		if ( ! hidden ) {
			drawCrab( ctx, x, y, crabLook( run, time, still, pop, refuse ) );
		}
		if ( refuge ) {
			// The weeds close over it: only the top of the crab shows.
			drawWeed( ctx, view, refuge, time, still, true );
		}
		if ( ring ) {
			drawPressRing( ctx, x, y, time, still );
		}
	}
	if ( wait ) {
		// The wait marks go on last, lifted clear of a crab standing on the bite.
		const lit = still ? 3 : 1 + ( Math.floor( time * 4 ) % 3 );
		for ( const item of run.food ) {
			const [ x, y ] = at( item );
			const top = y - ( Math.hypot( item.x - crab.x, item.y - crab.y ) < 16 ? 34 : 14 );
			ctx.fillStyle = p.ink;
			ctx.fillRect( x - 7, top, 15, 5 );
			for ( let dot = 0; dot < 3; dot++ ) {
				ctx.fillStyle = dot < lit ? p.paper : p.haze;
				ctx.fillRect( x - 6 + dot * 5, top + 1, 3, 3 );
			}
		}
	}
	// An anemone's arms close over a crab it holds.
	if ( crab.state === 'held' ) {
		const item = run.anemones.find( ( other ) => Math.hypot( other.x - crab.x, other.y - crab.y ) < other.r + 6 );
		if ( item ) {
			const [ x, y ] = at( item );
			ctx.fillStyle = p.ember;
			for ( const dx of [ -5, 0, 5 ] ) {
				ctx.fillRect( x + dx, y - 6, 1, 6 );
			}
		}
	}

	if ( won ) {
		// Home: the crab in its conch, large, where the result cannot cover it.
		const quick = still ? 0 : Math.floor( time * 8 ) % 2;
		drawCrab( ctx, view.x + Math.round( W / 2 ), view.y + Math.round( run.height * 0.3 ), {
			size: SIZES,
			pose: 'cheer',
			step: quick,
			lift: still ? 0 : [ 0, 3, 6, 3 ][ Math.floor( time * 8 ) % 4 ],
			shake: quick ? 3 : -3,
			scale: 3,
		} );
	} else {
		drawWave( ctx, view, run, time, still, true );
		drawGull( ctx, view, run, time, still, true );
	}
	drawEffects( ctx, view, effects );
}

/**
 * The title picture: the five shells in a row, smallest to grandest, and the
 * crab beside the first of them.
 */
export function drawTitleArt( ctx, zone, time, still ) {
	const gapWide = 1;
	const pictures = [ 1, 2, 3, 4, 5 ].map( ( size ) => shellImage( size ) );
	const span = pictures.reduce( ( sum, picture ) => sum + picture.width, 0 ) + gapWide * 4;
	// Twice the size where there is room; the row may run a little into the screen's side padding.
	const scale = zone.width + 16 >= span * 2 && zone.height >= 110 ? 2 : 1;
	const base = zone.y + Math.round( zone.height / 2 ) + 14 * scale;
	let x = zone.x + Math.round( ( zone.width - span * scale ) / 2 );
	pictures.forEach( ( picture, index ) => {
		const middle = x + Math.round( ( picture.width * scale ) / 2 );
		stamp( ctx, picture, middle, base, scale );
		if ( index === 1 ) {
			const bob = still ? 0 : Math.floor( time * 2.5 ) % 2;
			stamp( ctx, image( 'chevron', 'mark', () => fromRows( CHEVRON ) ), middle, base - ( picture.height + 3 + bob ) * scale, scale );
		}
		x += ( picture.width + gapWide ) * scale;
	} );
	const first = zone.x + Math.round( ( zone.width - span * scale ) / 2 ) + Math.round( ( pictures[ 0 ].width * scale ) / 2 );
	const hop = still ? 0 : [ 0, 1, 2, 1 ][ Math.floor( time * 4 ) % 4 ];
	drawCrab( ctx, first, base - 24 * scale, { size: 1, pose: 'tight', eyes: 'wide', step: hop % 2, lift: hop * scale, shake: still ? 0 : ( hop % 2 ) * scale, time, scale } );
}
