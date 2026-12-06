/**
 * The art, as rows of characters and as small painters that place each pixel.
 *
 * Every body is told from the others by its outline, not its colour: a rock
 * is round and cratered, ice is a faceted octagon, a cloud has no edge at
 * all, and the hungry pebble is a small spiked ball. Each garden grows a
 * flower of its own shape.
 */

// The gardener: a wide hat, overalls and a watering can. Faces right.
export const GARDENER = [
	'....kkkkk....',
	'...khhhhhk...',
	'.kkkhHhhhkkk.',
	'khhhhhhhhhhhk',
	'.kkkkkkkkkkk.',
	'...kpppppk...',
	'...kpkpkpk.k.',
	'..kkmmmmmkkik',
	'..kmmMmmmiiik',
	'..kkmmmmmkik.',
	'...kmmkmmk...',
	'...kkk.kkk...',
];
// Arm up, mid throw.
export const GARDENER_THROW = [
	'....kkkkk....',
	'...khhhhhk...',
	'.kkkhHhhhkkk.',
	'khhhhhhhhhhhk',
	'.kkkkkkkkkkk.',
	'...kpppppk.kk',
	'...kpkpkpkkik',
	'..kkmmmmmiiik',
	'..kmmMmmmkkk.',
	'..kkmmmmmk...',
	'...kmmkmmk...',
	'...kkk.kkk...',
];
export const GARDENER_SIZE = { width: 13, height: 12 };

/*
 * Flower heads, five pixels square so the shape reads at a glance. "f" is a
 * petal and "c" the flower's centre. Every rock in a level grows a different
 * one, and each garden plants its own seven and its own kind of tree, so the
 * third garden does not look like the first.
 */
const HEADS = {
	daisy: [ '.f.f.', 'fffff', '.fcf.', 'fffff', '.f.f.' ],
	tulip: [ 'f.f.f', 'fffff', 'fffff', '.fff.', '..f..' ],
	bell: [ '..f..', '.fff.', '.fff.', 'fffff', 'f.c.f' ],
	spire: [ '..f..', '.ff..', '..ff.', '.ff..', '..ff.' ],
	star: [ 'f...f', '.f.f.', '..c..', '.f.f.', 'f...f' ],
	pom: [ '.fff.', 'fffff', 'ffcff', 'fffff', '.fff.' ],
	twin: [ 'ff.ff', 'ff.ff', '.f.f.', '.f.f.', '..f..' ],
	fan: [ 'f.f.f', 'f.f.f', '.fff.', '.fcf.', '..f..' ],
	ring: [ '.fff.', 'f...f', 'f.c.f', 'f...f', '.fff.' ],
	lily: [ 'f...f', 'ff.ff', '.fcf.', '..f..', '..f..' ],
};
const ROLES = [ 'hot', 'volt', 'ice', 'ultra', 'paper' ];
const PLANTINGS = [
	{ tree: 'round', heads: [ 'daisy', 'tulip', 'bell', 'star', 'pom', 'spire', 'twin' ] },
	{ tree: 'pine', heads: [ 'fan', 'ring', 'lily', 'tulip', 'spire', 'daisy', 'star' ] },
	{ tree: 'palm', heads: [ 'lily', 'pom', 'twin', 'fan', 'bell', 'ring', 'daisy' ] },
	{ tree: 'blossom', heads: [ 'star', 'bell', 'ring', 'twin', 'lily', 'pom', 'fan' ] },
];

/**
 * What grows on a rock: its flower's shape and colour role, and the garden's tree.
 *
 * @param {number} garden Which garden, from 0.
 * @param {number} flower The rock's place among those that bloom, from 0.
 * @return {{rows: string[], role: string, tree: string}}
 */
export function plantingFor( garden, flower ) {
	const planting = PLANTINGS[ ( ( garden % PLANTINGS.length ) + PLANTINGS.length ) % PLANTINGS.length ];
	return { rows: HEADS[ planting.heads[ flower % planting.heads.length ] ], role: ROLES[ ( flower + garden * 2 ) % ROLES.length ], tree: planting.tree };
}

// 4 by 4 Bayer matrix, the same order pixel.js dithers in.
const BAYER = [ 0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5 ];
/** Picks one of two tones for a pixel, so that `share` of them get the second. */
const blend = ( x, y, share ) => share * 16 > BAYER[ ( ( y & 3 ) << 2 ) | ( x & 3 ) ];
/** A tone from a ladder, darkest first, for a brightness from 0 to 1. */
function tone( ladder, x, y, bright ) {
	const scaled = Math.max( 0, Math.min( 0.999, bright ) ) * ( ladder.length - 1 );
	const low = Math.floor( scaled );
	return blend( x, y, scaled - low ) ? ladder[ low + 1 ] : ladder[ low ];
}

/** A cheap fixed scatter: the same numbers for the same body every time. */
function scatter( seed ) {
	let state = ( seed * 2654435761 ) >>> 0;
	return () => {
		state = ( Math.imul( state ^ ( state >>> 15 ), 2246822519 ) + 0x9e3779b9 ) >>> 0;
		return state / 4294967296;
	};
}

// Where the grass stops, column by column: an uneven hem.
const HEM = [ 0, 1, 2, 1, 0, -1, 0, 2, 1 ];

/**
 * Paints one body onto its own small canvas.
 *
 * @param {Object} body    { kind, r, index }.
 * @param {number} grown   How far the grass has spread, 0 (bare) to 4 (a garden).
 * @param {Object} p       The palette.
 * @return {{canvas: OffscreenCanvas, half: number}} Draw it at centre minus half.
 */
export function paintBody( body, grown, p ) {
	const { r, kind } = body;
	// A cloud spreads well past the radius it is counted as having.
	const spread = Math.ceil( r * 1.45 );
	const half = kind === 'puff' ? spread + 1 : r + 4;
	const size = half * 2 + 1;
	const canvas = new OffscreenCanvas( size, size );
	const ctx = canvas.getContext( '2d' );
	const random = scatter( body.index * 7 + r );
	const put = ( x, y, color ) => {
		ctx.fillStyle = color;
		ctx.fillRect( x + half, y + half, 1, 1 );
	};

	if ( kind === 'puff' ) {
		// No outline: a cloud is scenery with pull. Thick in the middle, thin at the edge.
		for ( let y = -spread; y <= spread; y++ ) {
			for ( let x = -spread; x <= spread; x++ ) {
				const share = 1 - Math.hypot( x, y ) / spread;
				if ( share > 0 && blend( x + half, y + half, share * 1.25 ) ) {
					put( x, y, share > 0.5 ? p.ultra : p.ultraDeep );
				}
			}
		}
		return { canvas, half };
	}

	if ( kind === 'pebble' ) {
		for ( let y = -r - 1; y <= r + 1; y++ ) {
			for ( let x = -r - 1; x <= r + 1; x++ ) {
				const away = Math.hypot( x, y );
				if ( away <= r - 0.5 ) {
					put( x, y, p.ink );
				} else if ( away <= r + 0.6 ) {
					// Its rim is the danger colour, where everything else has ink.
					put( x, y, x + y < 0 ? p.ember : p.emberDeep );
				}
			}
		}
		return { canvas, half };
	}

	const icy = kind === 'ice';
	// Ice is an octagon with flat sides; a rock is round.
	const reach = ( x, y ) => ( icy ? Math.max( Math.abs( x ), Math.abs( y ), ( Math.abs( x ) + Math.abs( y ) ) * 0.7071 ) : Math.hypot( x, y ) );
	const craters = [];
	for ( let count = Math.max( 1, Math.round( r / 3 ) ); count > 0; count-- ) {
		const turn = random() * Math.PI * 2;
		const away = random() * r * 0.6;
		craters.push( { x: Math.cos( turn ) * away, y: Math.sin( turn ) * away * 0.8 + r * 0.15, r: 1 + random() * ( r > 8 ? 2 : 1.2 ) } );
	}
	// A bare rock is dim, so that a garden is the brighter thing in both looks.
	const rockTones = [ p.night, p.dusk, p.haze, p.haze ];
	const iceTones = [ p.iceDeep, p.ice, p.paper ];
	const grassTones = [ p.mossDeep, p.moss ];
	// How far down the grass has come: from nothing to a little past the middle.
	// On ice it stops short, so the facets still show under the garden.
	const hemAt = ( x ) => -r - 2 + ( ( r * ( icy ? 0.6 : 1.05 ) + 2 ) * grown ) / 4 + ( grown ? HEM[ ( ( x + r + body.index * 2 ) % 9 + 9 ) % 9 ] : 0 );

	for ( let y = -half; y <= half; y++ ) {
		for ( let x = -half; x <= half; x++ ) {
			const away = reach( x, y );
			if ( away > r + 0.5 ) {
				// Blades of grass standing up past the edge.
				if ( grown >= 3 && y < 0 && away <= r + ( ( x * 5 + body.index ) % 3 === 0 ? 2.5 : 1.5 ) && ( x + r + body.index ) % 2 === 0 && y <= hemAt( x ) - 2 ) {
					put( x, y, p.moss );
				}
				continue;
			}
			if ( away > r - 0.5 ) {
				put( x, y, p.ink );
				continue;
			}
			// Lit from the top left.
			let bright = 0.5 + ( -x - y ) / ( r * 2.6 );
			if ( grown && y <= hemAt( x ) && reach( x, y - 1 ) > r - 0.5 ) {
				// A bright rim along the top: the mark of a garden, in either look.
				put( x, y, p.paper );
				continue;
			}
			if ( grown && y <= hemAt( x ) ) {
				// Dew on the lit side: the grass is the brightest ground there is.
				put( x, y, bright > 0.5 && blend( x + half + 2, y + half + 1, ( bright - 0.5 ) * 1.1 ) ? p.paper : tone( grassTones, x + half, y + half, bright * 1.6 - 0.1 ) );
				continue;
			}
			if ( grown && y <= hemAt( x ) + 1 ) {
				// The shadow under the hem.
				put( x, y, icy ? p.iceDeep : p.night );
				continue;
			}
			if ( icy ) {
				// Flat facets and a bright crack, never dithered: ice is hard-edged.
				const facet = y < -Math.abs( x ) * 0.5 ? 0.99 : x + y < 0 ? 0.5 : 0;
				const crack = ( x - y * 2 + r * 4 ) % 9 === 0 && Math.abs( x ) + Math.abs( y ) < r;
				put( x, y, crack ? p.paper : iceTones[ Math.round( facet * 2 ) ] );
				continue;
			}
			for ( const crater of craters ) {
				const inside = Math.hypot( x - crater.x, y - crater.y );
				if ( inside < crater.r ) {
					bright -= 0.4;
				} else if ( inside < crater.r + 1 && x - crater.x + y - crater.y > 0 ) {
					bright += 0.3;
				}
			}
			put( x, y, tone( rockTones, x + half, y + half, bright ) );
		}
	}
	return { canvas, half };
}

/**
 * Where the flowers and the tree stand on a garden: offsets from the body's
 * middle, left to right.
 *
 * @return {Array<{x: number, y: number, tree: boolean, stem: number}>}
 */
export function plantSpots( body ) {
	const { r } = body;
	const count = r >= 11 ? 4 : r >= 7 ? 3 : 2;
	const spots = [];
	const tree = r >= 7 ? ( body.index % 2 ? 0 : count - 1 ) : -1;
	for ( let slot = 0; slot < count; slot++ ) {
		const x = Math.round( ( ( slot + 0.5 ) / count - 0.5 ) * r * 1.9 );
		// Short and tall by turns, so the heads stand in two rows and none hides another.
		spots.push( { x, y: -Math.round( Math.sqrt( Math.max( 0, r * r - x * x ) ) ), tree: slot === tree, stem: ( slot + body.index ) % 2 ? 7 : 2 } );
	}
	return spots;
}
