/**
 * Example art for the style guide and the starter game. It follows the pixel
 * art rules in docs/design-system.md and doubles as a reference for them.
 * Every function takes the palette as an argument and names no colors.
 */

import { dither, ditherBlend, disc, sprite } from './pixel.js';

/** A small seeded random number generator, so scenes are stable per frame. */
export function seeded( seed ) {
	let state = seed;
	return () => {
		state = ( state + 0x6d2b79f5 ) | 0;
		let value = Math.imul( state ^ ( state >>> 15 ), 1 | state );
		value = ( value + Math.imul( value ^ ( value >>> 7 ), 61 | value ) ) ^ value;
		return ( ( value ^ ( value >>> 14 ) ) >>> 0 ) / 4294967296;
	};
}

// k outline, e eyes, p skin, h scarf, d scarf shade, i coat, j coat shade.
export const TRAVELLER = [
	'.....kkkkkk.....',
	'....kppppppk....',
	'....kppppppk....',
	'....kpeppepk....',
	'....kppppppk....',
	'.kkkkhhhhhhk....',
	'khhhhhhhhhhk....',
	'.kkkdkiiiiik....',
	'....kiiiiiik....',
	'....kiijjiik....',
	'....kiiiiiik....',
	'.....kjjjjk.....',
	'.....kik.kik....',
	'.....kjk.kjk....',
	'....kkkk.kkkk...',
];

export const travellerLegend = ( p, outlined = true ) => ( {
	k: outlined ? p.ink : undefined,
	e: p.ink,
	p: p.paper,
	h: p.hot,
	d: p.hotDeep,
	i: p.ice,
	j: p.iceDeep,
} );

/** A lit sphere: ink outline, deep base, dithered mid tone, color, highlight. */
export function orb( ctx, x, y, radius, deep, color, p ) {
	disc( ctx, x, y, radius + 1, p.ink );
	disc( ctx, x, y, radius, deep );
	disc( ctx, x - 1, y - 1, radius - 1, dither( ctx, color, 8 ) );
	disc( ctx, x - radius * 0.22, y - radius * 0.22, radius * 0.68, color );
	if ( radius > 3 ) {
		const glint = radius > 12 ? 2 : 1;
		ctx.fillStyle = p.paper;
		ctx.fillRect( Math.round( x - radius * 0.5 ), Math.round( y - radius * 0.5 ), glint, glint );
	}
}

function stars( ctx, width, height, p, time, random ) {
	const count = Math.round( ( width * height ) / 260 );
	for ( let index = 0; index < count; index++ ) {
		const x = Math.floor( random() * width );
		const y = Math.floor( random() * height );
		const phase = random() * 6.28;
		const bright = random() > 0.8;
		const speed = 0.6 + random();
		const cross = random() > 0.5;
		// Every random value is drawn before the early exit, so the sequence
		// stays in step from frame to frame.
		if ( Math.sin( time * speed + phase ) < -0.55 ) {
			continue;
		}
		ctx.fillStyle = bright ? p.paper : p.mist;
		ctx.fillRect( x, y, 1, 1 );
		if ( bright && cross ) {
			ctx.fillRect( x - 1, y, 3, 1 );
			ctx.fillRect( x, y - 1, 1, 3 );
		}
	}
}

function train( ctx, x, y, p, carriages = 4 ) {
	for ( let index = 0; index < carriages; index++ ) {
		const left = x + index * 19;
		ctx.fillStyle = p.ink;
		ctx.fillRect( left, y, 18, 7 );
		ctx.fillStyle = p.haze;
		ctx.fillRect( left + 1, y + 1, 16, 5 );
		ctx.fillStyle = p.volt;
		for ( let pane = 0; pane < 4; pane++ ) {
			ctx.fillRect( left + 2 + pane * 4, y + 2, 2, 2 );
		}
	}
	// Headlamp on the leading carriage.
	ctx.fillStyle = p.ice;
	ctx.fillRect( x + carriages * 19 - 1, y + 3, 2, 2 );
}

/** The style guide hero: a city, a viaduct and the last train, over water. */
export function cityScene( ctx, width, height, p, time = 0 ) {
	const random = seeded( 7 );
	const horizon = Math.round( height * 0.52 );

	ditherBlend( ctx, 0, 0, width, Math.round( horizon * 0.55 ), p.void, p.night, 8 );
	ditherBlend( ctx, 0, Math.round( horizon * 0.55 ), width, horizon - Math.round( horizon * 0.55 ), p.night, p.ultraDeep, 8 );
	stars( ctx, width, Math.round( horizon * 0.8 ), p, time, random );

	// The moon: the one big signal-colored shape in the scene.
	const radius = Math.round( Math.min( width * 0.19, horizon * 0.3 ) );
	const moonX = Math.round( width * 0.7 );
	const moonY = Math.round( horizon * 0.42 );
	disc( ctx, moonX, moonY, radius, p.hotDeep );
	disc( ctx, moonX - 2, moonY - 2, radius - 2, dither( ctx, p.hot, 8 ) );
	disc( ctx, moonX - radius * 0.2, moonY - radius * 0.2, radius * 0.72, p.hot );

	// Far skyline, flat and unlit so it sits back.
	for ( let x = -4; x < width; ) {
		const wide = 8 + Math.floor( random() * 12 );
		const tall = Math.round( horizon * ( 0.14 + random() * 0.3 ) );
		ctx.fillStyle = p.dusk;
		ctx.fillRect( x, horizon - tall, wide, tall );
		x += wide + Math.floor( random() * 3 );
	}

	// Near skyline with lit windows.
	for ( let x = -6; x < width; ) {
		const wide = 11 + Math.floor( random() * 16 );
		const tall = Math.round( horizon * ( 0.08 + random() * 0.2 ) ) + 10;
		ctx.fillStyle = p.night;
		ctx.fillRect( x, horizon - tall, wide, tall );
		for ( let row = horizon - tall + 3; row < horizon - 12; row += 5 ) {
			for ( let column = x + 2; column < x + wide - 3; column += 4 ) {
				const roll = random();
				if ( roll < 0.38 ) {
					ctx.fillStyle = roll < 0.27 ? p.volt : p.ice;
					ctx.fillRect( column, row, 2, 2 );
				}
			}
		}
		if ( random() > 0.6 ) {
			ctx.fillStyle = p.night;
			ctx.fillRect( x + ( wide >> 1 ), horizon - tall - 6, 1, 6 );
			if ( Math.floor( time + x ) % 2 === 0 ) {
				ctx.fillStyle = p.ember;
				ctx.fillRect( x + ( wide >> 1 ), horizon - tall - 7, 1, 1 );
			}
		}
		x += wide + 1 + Math.floor( random() * 4 );
	}

	// Viaduct and train.
	const deck = horizon - 8;
	ctx.fillStyle = p.ink;
	ctx.fillRect( 0, deck, width, 2 );
	for ( let x = 6; x < width; x += 22 ) {
		ctx.fillRect( x, deck, 3, 8 );
	}
	const trainLength = 4 * 19;
	const trainX = Math.floor( ( time * 14 ) % ( width + trainLength * 2 ) ) - trainLength;
	train( ctx, trainX, deck - 7, p );

	// Water, with the moon broken into dithered rows.
	ditherBlend( ctx, 0, horizon, width, height - horizon, p.night, p.ink, 8 );
	for ( let row = 2; row < radius * 2.4 && horizon + row < height; row += 2 + Math.floor( row / 14 ) ) {
		const fade = 1 - row / ( radius * 2.4 );
		const half = Math.round( radius * ( 0.35 + 0.65 * fade ) * ( 0.6 + 0.4 * random() ) );
		const wobble = Math.round( Math.sin( row * 0.7 + time * 1.5 ) * 3 );
		ctx.fillStyle = fade > 0.6 ? p.hot : dither( ctx, p.hot, fade > 0.3 ? 8 : 4 );
		ctx.fillRect( moonX - half + wobble, horizon + row, half * 2, 1 );
	}
	for ( let index = 0; index < width / 6; index++ ) {
		const x = Math.floor( random() * width );
		const y = horizon + 3 + Math.floor( random() * ( height - horizon - 3 ) );
		const drift = Math.round( Math.sin( time * 0.8 + index ) * 2 );
		ctx.fillStyle = dither( ctx, p.haze, 8 );
		ctx.fillRect( x + drift, y, 4 + Math.floor( random() * 8 ), 1 );
	}
}

/** A tiny planet with a traveller on top. Uses every signal color. */
export function planetScene( ctx, width, height, p, time = 0, { dim = false, titled = false } = {} ) {
	const random = seeded( 21 );
	ctx.fillStyle = p.void;
	ctx.fillRect( 0, 0, width, height );
	stars( ctx, width, height, p, time, random );

	// A title screen keeps the top of the frame clear for the name.
	if ( ! titled ) {
		orb( ctx, Math.round( width * 0.8 ), Math.round( height * 0.16 ), Math.round( Math.min( width, height ) * 0.07 ), p.hotDeep, p.hot, p );
	}

	const radius = Math.round( Math.min( width * 0.34, height * 0.26 ) );
	const centerX = Math.round( width / 2 );
	const centerY = Math.round( height * ( titled ? 0.72 : 0.62 ) );
	orb( ctx, centerX, centerY, radius, p.mossDeep, p.moss, p );
	disc( ctx, centerX + radius * 0.35, centerY + radius * 0.3, radius * 0.16, p.mossDeep );
	disc( ctx, centerX - radius * 0.1, centerY + radius * 0.55, radius * 0.1, p.mossDeep );

	// Finish flag, a little way round the curve.
	const flagX = centerX + Math.round( radius * 0.55 );
	const flagY = centerY - Math.round( Math.sqrt( radius * radius - ( radius * 0.55 ) ** 2 ) );
	ctx.fillStyle = p.ink;
	ctx.fillRect( flagX - 1, flagY - 13, 8, 7 );
	ctx.fillRect( flagX - 1, flagY - 13, 3, 14 );
	ctx.fillStyle = p.paper;
	ctx.fillRect( flagX, flagY - 12, 1, 13 );
	ctx.fillStyle = p.ember;
	ctx.fillRect( flagX + 1, flagY - 12, 5, 5 );

	// Stars to collect, arcing ahead of the traveller.
	ctx.fillStyle = p.volt;
	[ [ 0.2, 1.32 ], [ 0.42, 1.42 ] ].forEach( ( [ turn, lift ] ) => {
		const x = centerX + Math.round( Math.sin( turn ) * radius * lift );
		const y = centerY - Math.round( Math.cos( turn ) * radius * lift );
		ctx.fillRect( x - 1, y, 3, 1 );
		ctx.fillRect( x, y - 1, 1, 3 );
	} );

	const bob = Math.floor( time * 4 ) % 2;
	sprite( ctx, TRAVELLER, travellerLegend( p ), centerX - 9, centerY - radius - 15 - bob );

	if ( dim ) {
		ctx.fillStyle = dither( ctx, p.ink, 10 );
		ctx.fillRect( 0, 0, width, height );
	}
}

/** A pool table from above. */
export function poolScene( ctx, width, height, p ) {
	ctx.fillStyle = p.night;
	ctx.fillRect( 0, 0, width, height );
	const inset = 8;
	ctx.fillStyle = p.ink;
	ctx.fillRect( inset - 1, inset - 1, width - inset * 2 + 2, height - inset * 2 + 2 );
	ctx.fillStyle = p.voltDeep;
	ctx.fillRect( inset, inset, width - inset * 2, height - inset * 2 );
	ctx.fillStyle = p.mossDeep;
	ctx.fillRect( inset + 4, inset + 4, width - inset * 2 - 8, height - inset * 2 - 8 );
	ctx.fillStyle = dither( ctx, p.moss, 3 );
	ctx.fillRect( inset + 4, inset + 4, width - inset * 2 - 8, height - inset * 2 - 8 );
	for ( const x of [ inset + 4, width / 2, width - inset - 4 ] ) {
		for ( const y of [ inset + 4, height - inset - 4 ] ) {
			disc( ctx, x, y, 3, p.ink );
		}
	}
	const cueX = Math.round( width * 0.26 );
	const cueY = Math.round( height * 0.62 );
	ctx.fillStyle = p.paper;
	for ( let step = 1; step < 9; step++ ) {
		ctx.fillRect( cueX + step * 5, cueY - step * 2, 2, 1 );
	}
	orb( ctx, cueX, cueY, 4, p.mist, p.paper, p );
	orb( ctx, Math.round( width * 0.6 ), Math.round( height * 0.4 ), 4, p.hotDeep, p.hot, p );
	orb( ctx, Math.round( width * 0.72 ), Math.round( height * 0.6 ), 4, p.voltDeep, p.volt, p );
	orb( ctx, Math.round( width * 0.5 ), Math.round( height * 0.7 ), 4, p.iceDeep, p.ice, p );
}

/** A junction at night with the train approaching. */
export function trainScene( ctx, width, height, p ) {
	const random = seeded( 5 );
	ctx.fillStyle = p.night;
	ctx.fillRect( 0, 0, width, height );
	ctx.fillStyle = dither( ctx, p.dusk, 5 );
	ctx.fillRect( 0, 0, width, height );
	for ( let index = 0; index < 14; index++ ) {
		disc( ctx, random() * width, random() * height, 2 + random() * 4, p.dusk );
	}
	const y = Math.round( height * 0.66 );
	// Lit houses: scenery, so no outline.
	[ 0.16, 0.34, 0.86 ].forEach( ( at, index ) => {
		const x = Math.round( width * at );
		const base = Math.round( height * ( 0.3 + index * 0.06 ) );
		ctx.fillStyle = p.void;
		ctx.fillRect( x, base, 12, 8 );
		ctx.fillRect( x + 2, base - 2, 8, 2 );
		ctx.fillRect( x + 4, base - 4, 4, 2 );
		ctx.fillStyle = p.volt;
		ctx.fillRect( x + 2, base + 3, 2, 2 );
		ctx.fillRect( x + 7, base + 3, 2, 2 );
	} );
	const junction = Math.round( width * 0.52 );
	ctx.fillStyle = p.haze;
	for ( let x = 2; x < width; x += 5 ) {
		ctx.fillRect( x, y - 1, 2, 5 );
	}
	ctx.fillStyle = p.mist;
	ctx.fillRect( 0, y, width, 1 );
	ctx.fillRect( 0, y + 2, width, 1 );
	for ( let step = 0; junction + step * 2 < width; step++ ) {
		ctx.fillStyle = p.haze;
		if ( step % 3 === 0 ) {
			ctx.fillRect( junction + step * 2, y - step - 2, 2, 5 );
		}
		ctx.fillStyle = p.mist;
		ctx.fillRect( junction + step * 2, y - step, 2, 1 );
		ctx.fillRect( junction + step * 2, y - step + 2, 2, 1 );
	}
	// Signal: shape and color both say "clear".
	ctx.fillStyle = p.ink;
	ctx.fillRect( junction - 9, y - 16, 5, 13 );
	ctx.fillStyle = p.moss;
	ctx.fillRect( junction - 8, y - 15, 3, 3 );
	ctx.fillStyle = p.dusk;
	ctx.fillRect( junction - 8, y - 10, 3, 3 );
	train( ctx, Math.round( width * 0.06 ), y - 6, p, 2 );
}
