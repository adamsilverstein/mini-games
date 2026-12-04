/**
 * Canvas helpers shared by every game: a stage that scales by whole device
 * pixels, palette lookup, ordered dithering and text-map sprites.
 */

const ROLES = [
	'ink', 'void', 'night', 'dusk', 'haze', 'mist', 'paper',
	'hot', 'hot-deep', 'ice', 'ice-deep', 'volt', 'volt-deep',
	'moss', 'moss-deep', 'ember', 'ember-deep', 'ultra', 'ultra-deep',
];

/**
 * Reads the active palette from CSS, keyed by role in camelCase.
 *
 * @param {Element} element Where to read from; any element inside a look.
 * @return {Object<string,string>} For example { hot: '#ff3d9a', hotDeep: ... }.
 */
export function readPalette( element = document.documentElement ) {
	const style = getComputedStyle( element );
	const palette = {};
	for ( const role of ROLES ) {
		const key = role.replace( /-(\w)/g, ( match, letter ) => letter.toUpperCase() );
		palette[ key ] = style.getPropertyValue( `--${ role }` ).trim();
	}
	return palette;
}

/**
 * Sizes a canvas so one art pixel is a whole number of device pixels.
 *
 * The canvas fills its parent. By default the largest scale is chosen that
 * still shows the safe area, so the visible art is at least safeWidth by
 * safeHeight art pixels and usually a little more: about 195 by 420 on a
 * current phone, where one art pixel is two CSS pixels. Lay out against
 * stage.width and stage.height, and keep anything essential in the safe area.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Object}   options
 * @param {number}   options.safeWidth  Art pixels always visible across.
 * @param {number}   options.safeHeight Art pixels always visible down.
 * @param {number}   options.pixelSize  Fixed CSS pixels per art pixel, instead of fitting.
 * @param {Function} options.onResize   Called with the stage after each change.
 * @return {{canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, width: number, height: number, scale: number, point: Function, rect: Function}}
 */
export function createStage( canvas, { safeWidth = 180, safeHeight = 320, pixelSize, onResize } = {} ) {
	const ctx = canvas.getContext( '2d' );
	const stage = { canvas, ctx, width: 0, height: 0, scale: 1 };

	const fit = () => {
		const box = canvas.parentElement.getBoundingClientRect();
		const ratio = window.devicePixelRatio || 1;
		const deviceWidth = Math.round( box.width * ratio );
		const deviceHeight = Math.round( box.height * ratio );
		const scale = Math.max(
			1,
			pixelSize
				? Math.round( pixelSize * ratio )
				: Math.floor( Math.min( deviceWidth / safeWidth, deviceHeight / safeHeight ) )
		);
		const width = Math.max( 1, Math.floor( deviceWidth / scale ) );
		const height = Math.max( 1, Math.floor( deviceHeight / scale ) );
		if ( width === stage.width && height === stage.height && scale === stage.scale ) {
			return;
		}
		canvas.width = width;
		canvas.height = height;
		canvas.style.width = `${ ( width * scale ) / ratio }px`;
		canvas.style.height = `${ ( height * scale ) / ratio }px`;
		ctx.imageSmoothingEnabled = false;
		Object.assign( stage, { width, height, scale } );
		onResize?.( stage );
	};

	/**
	 * Converts a pointer event to art pixel coordinates.
	 *
	 * @param {PointerEvent} event
	 * @return {{x: number, y: number}}
	 */
	stage.point = ( event ) => {
		const rect = canvas.getBoundingClientRect();
		return {
			x: ( ( event.clientX - rect.left ) * stage.width ) / rect.width,
			y: ( ( event.clientY - rect.top ) * stage.height ) / rect.height,
		};
	};

	/**
	 * Converts an element's box to art pixels, so art can be drawn inside a
	 * zone the layout reserved for it, such as .mg-screen__art.
	 *
	 * @param {Element} element
	 * @return {{x: number, y: number, width: number, height: number}}
	 */
	stage.rect = ( element ) => {
		const rect = canvas.getBoundingClientRect();
		const box = element.getBoundingClientRect();
		const perPixel = stage.width / ( rect.width || 1 );
		return {
			x: Math.round( ( box.left - rect.left ) * perPixel ),
			y: Math.round( ( box.top - rect.top ) * perPixel ),
			width: Math.round( box.width * perPixel ),
			height: Math.round( box.height * perPixel ),
		};
	};

	new ResizeObserver( fit ).observe( canvas.parentElement );
	fit();
	return stage;
}

/**
 * A game loop with a fixed update step, so play is identical at any frame
 * rate. Rendering happens once per animation frame.
 *
 * @param {Object}   options
 * @param {Function} options.update Called with the step in seconds, zero or more times a frame.
 * @param {Function} options.render Called once a frame with the time in seconds.
 * @param {number}   options.step   Seconds per update.
 * @return {{start: Function, stop: Function}}
 */
export function createLoop( { update, render, step = 1 / 60 } ) {
	let frame = 0;
	let last = 0;
	let owed = 0;

	const tick = ( now ) => {
		frame = requestAnimationFrame( tick );
		// Clamp long gaps, such as a backgrounded tab, so play does not jump ahead.
		owed += Math.min( 0.1, ( now - last ) / 1000 );
		last = now;
		while ( owed >= step ) {
			update( step );
			owed -= step;
		}
		render( now / 1000 );
	};

	return {
		start() {
			if ( ! frame ) {
				last = performance.now();
				frame = requestAnimationFrame( tick );
			}
		},
		stop() {
			cancelAnimationFrame( frame );
			frame = 0;
		},
	};
}

// 4 by 4 Bayer matrix: the order pixels switch on as coverage rises.
const BAYER = [ 0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5 ];
const patterns = new Map();

/**
 * A fill style that paints one color at a given coverage, leaving the rest
 * transparent. Paint the darker tone solid first, then dither the lighter
 * tone over it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} color
 * @param {number} level Coverage from 0 (none) to 16 (solid).
 * @return {CanvasPattern|string}
 */
export function dither( ctx, color, level ) {
	if ( level >= 16 ) {
		return color;
	}
	const key = `${ color }/${ level }`;
	if ( ! patterns.has( key ) ) {
		const tile = new OffscreenCanvas( 4, 4 );
		const tileCtx = tile.getContext( '2d' );
		tileCtx.fillStyle = color;
		BAYER.forEach( ( threshold, index ) => {
			if ( threshold < level ) {
				tileCtx.fillRect( index % 4, index >> 2, 1, 1 );
			}
		} );
		patterns.set( key, tile );
	}
	return ctx.createPattern( patterns.get( key ), 'repeat' );
}

/**
 * Paints a vertical blend from one color to another in dithered bands.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {string} from  Color at the top.
 * @param {string} to    Color at the bottom.
 * @param {number} bands How many dither steps to use, up to 16.
 */
export function ditherBlend( ctx, x, y, width, height, from, to, bands = 8 ) {
	ctx.fillStyle = from;
	ctx.fillRect( x, y, width, height );
	for ( let band = 1; band <= bands; band++ ) {
		const top = y + Math.round( ( height * ( band - 0.5 ) ) / bands );
		const bottom = y + Math.round( ( height * ( band + 0.5 ) ) / bands );
		ctx.fillStyle = dither( ctx, to, Math.round( ( band / bands ) * 16 ) );
		ctx.fillRect( x, top, width, Math.min( bottom, y + height ) - top );
	}
}

/**
 * Fills a hard-edged circle, row by row, with no anti-aliasing.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} centerX
 * @param {number} centerY
 * @param {number} radius
 * @param {string|CanvasPattern} fill
 */
export function disc( ctx, centerX, centerY, radius, fill ) {
	ctx.fillStyle = fill;
	for ( let row = -radius; row <= radius; row++ ) {
		const half = Math.round( Math.sqrt( radius * radius - row * row ) );
		if ( half > 0 ) {
			ctx.fillRect( Math.round( centerX ) - half, Math.round( centerY ) + row, half * 2, 1 );
		}
	}
}

/**
 * Draws a sprite written as rows of characters.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {string[]}              rows   One string per row; "." is transparent.
 * @param {Object<string,string>} legend Character to color.
 * @param {number}                x
 * @param {number}                y
 * @param {number}                size   Canvas pixels per sprite pixel.
 */
export function sprite( ctx, rows, legend, x, y, size = 1 ) {
	rows.forEach( ( row, rowIndex ) => {
		for ( let column = 0; column < row.length; column++ ) {
			const color = legend[ row[ column ] ];
			if ( color ) {
				ctx.fillStyle = color;
				ctx.fillRect( x + column * size, y + rowIndex * size, size, size );
			}
		}
	} );
}
