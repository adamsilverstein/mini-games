/**
 * Everything that stands on the planet, written as shapes, not sprites.
 *
 * The planet turns, so an obstacle is seen from every side. A sprite cannot
 * be turned without blurring it, so each thing here is a function that says
 * what is at a point: u is world units along the ground from its base (the
 * way the traveller runs is positive) and v is world units up from the
 * ground. The renderer asks about one whole art pixel at a time, which keeps
 * every edge hard at any angle and any zoom.
 *
 * A paint function returns a palette letter, or nothing for empty space:
 * k ink, p paper, t mist, h haze, d dusk, n night, e ember, E ember deep,
 * v volt, V volt deep, m moss, M moss deep, u ultra, U ultra deep.
 *
 * It also gets a few facts about the pixel being asked about:
 *   frame  0 or 1, for two-frame motion
 *   pixel  world units across one art pixel, to keep thin parts a pixel wide
 *   bayer  the dither threshold here, 0 to 15
 *   lu, lv the way to the light, which is always the top left of the screen
 */

const thin = ( at, wide, pixel ) => Math.abs( at ) < Math.max( wide, pixel * 0.5 );

/** A spike: wide at the ground, a point at the top, leaning as it rises. */
function spike( u, v, center, wide, tall, lean, pixel ) {
	if ( v < -2 || v >= tall ) {
		return false;
	}
	return thin( u - center - lean * v, wide * ( 1 - Math.max( 0, v ) / tall ), pixel );
}

// Two tones and a dithered step between them, by how much a point faces the light.
const shade = ( facing, light, dark, at ) => {
	if ( facing > 1.2 ) {
		return light;
	}
	if ( facing < -1.2 ) {
		return dark;
	}
	return at.bayer < 8 ? light : dark;
};

/*
 * Low obstacles: jump over. Round or spiky, and always on the ground.
 */

const rock = {
	box: [ -5, 5, -2, 7 ],
	outlined: true,
	paint( u, v, at ) {
		if ( ( u / 4.3 ) ** 2 + ( ( v + 1 ) / 7 ) ** 2 >= 1 ) {
			return '';
		}
		if ( Math.abs( u + 1.4 ) < 0.75 && Math.abs( v - 3.9 ) < 0.75 ) {
			return 'p';
		}
		return shade( u * at.lu + ( v - 2 ) * at.lv, 'e', 'E', at );
	},
};

const sprout = {
	box: [ -5, 5, -2, 8 ],
	outlined: true,
	paint( u, v, at ) {
		if ( spike( u, v, 0, 1.9, 7.6, 0, at.pixel ) ) {
			return u < 0 ? 'e' : 'E';
		}
		if ( spike( u, v, -1.8, 1.5, 5, -0.32, at.pixel ) ) {
			return 'e';
		}
		if ( spike( u, v, 1.8, 1.5, 5, 0.32, at.pixel ) ) {
			return 'E';
		}
		return '';
	},
};

/*
 * High obstacles: duck under. They float at head height with clear sky below.
 */

const bird = {
	box: [ -8, 7, 8, 22 ],
	outlined: true,
	floats: 14.5,
	paint( u, v, at ) {
		// Eye and beak. The bird flies at the traveller, so it faces back.
		if ( Math.abs( u + 3.4 ) < 0.7 && Math.abs( v - 16 ) < 0.7 ) {
			return 'k';
		}
		if ( u > -7.2 && u <= -5 && Math.abs( v - 15.2 ) < ( u + 7.2 ) * 0.6 ) {
			return 'p';
		}
		const head = ( u + 3.2 ) ** 2 + ( v - 15.6 ) ** 2 < 5.3;
		const body = ( u / 4.2 ) ** 2 + ( ( v - 14.4 ) / 2.7 ) ** 2 < 1;
		const reach = 1 - Math.abs( u - 1.2 ) / 3;
		const wing = reach > 0 && ( at.frame ? v <= 13.6 && v > 13.6 - reach * 4.6 : v >= 15.6 && v < 15.6 + reach * 5 );
		const tail = u >= 3.6 && u < 6.4 && Math.abs( v - 14.6 ) < 1.4;
		if ( wing ) {
			return 'E';
		}
		if ( head || body || tail ) {
			return v < 13.6 ? 'E' : 'e';
		}
		return '';
	},
};

const star = {
	box: [ -6, 6, 8.5, 21.5 ],
	outlined: true,
	floats: 15,
	paint( u, v, at ) {
		const across = Math.abs( u );
		const up = Math.abs( v - 15 );
		const size = at.frame ? 0.82 : 1;
		if ( across + up < 1.7 ) {
			return 'p';
		}
		const point = across * up < 3 * size && across < 5.2 * size && up < 5.6 * size;
		if ( point || across + up < 4 ) {
			return u - ( v - 15 ) > 1.5 ? 'E' : 'e';
		}
		return '';
	},
};

/*
 * The flag at the start and finish: the tallest thing on the planet, and the
 * only tall thin one.
 */

const flag = {
	box: [ -11, 3, -2, 25 ],
	outlined: true,
	paint( u, v, at ) {
		if ( u * u + ( v - 22.6 ) ** 2 < 2.4 ) {
			return 'v';
		}
		if ( v < 22 && thin( u, 1, at.pixel ) ) {
			return 'p';
		}
		// The pennant streams behind, like the scarf, and flutters.
		const along = -u - 1;
		if ( along > 0 && along < 8.6 ) {
			const middle = 17.6 + ( at.frame ? 0.9 : -0.9 ) * ( along / 8.6 );
			const half = 3.6 * ( 1 - along / 8.6 );
			if ( Math.abs( v - middle ) < half ) {
				return v < middle ? 'V' : 'v';
			}
		}
		return '';
	},
};

/*
 * Scenery. No outline and quiet colors, so it sits behind the obstacles.
 */

const tuft = {
	box: [ -3, 3, -2, 4 ],
	paint( u, v, at ) {
		return spike( u, v, 0, 0.8, 3.6, 0, at.pixel ) || spike( u, v, -1.3, 0.7, 2.6, -0.3, at.pixel ) || spike( u, v, 1.3, 0.7, 2.6, 0.3, at.pixel )
			? 'm'
			: '';
	},
};

const flower = {
	box: [ -2.5, 2.5, -2, 7.5 ],
	paint( u, v, at ) {
		const petal = u * u + ( v - 5.2 ) ** 2;
		if ( petal < 0.5 ) {
			return 'p';
		}
		if ( petal < 3.4 ) {
			return 'u';
		}
		return v < 5 && thin( u, 0.5, at.pixel ) ? 'm' : '';
	},
};

const tree = {
	box: [ -8, 8, -2, 23 ],
	paint( u, v, at ) {
		const crown = u * u + ( v - 15 ) ** 2;
		if ( crown < 46 ) {
			// Two lanterns hang in the crown.
			if ( ( Math.abs( u + 2.4 ) < 0.9 && Math.abs( v - 13 ) < 0.9 ) || ( Math.abs( u - 2.8 ) < 0.9 && Math.abs( v - 16.4 ) < 0.9 ) ) {
				return 'v';
			}
			const facing = u * at.lu + ( v - 15 ) * at.lv;
			if ( facing > 2 ) {
				return at.bayer < 10 ? 'm' : 'M';
			}
			return facing > -2 && at.bayer < 4 ? 'm' : 'M';
		}
		return v < 10 && thin( u, 1.4, at.pixel ) ? 'U' : '';
	},
};

const bush = {
	box: [ -5, 5, -2, 6 ],
	paint( u, v, at ) {
		if ( ( u / 4.4 ) ** 2 + ( ( v + 0.5 ) / 5.4 ) ** 2 >= 1 ) {
			return '';
		}
		return u * at.lu + ( v - 2 ) * at.lv > 0.5 && at.bayer < 8 ? 'm' : 'M';
	},
};

const house = {
	box: [ -10, 10, -2, 21 ],
	paint( u, v ) {
		if ( v >= 11 ) {
			// Roof, with a chimney on the far side.
			if ( Math.abs( u ) < 9 * ( 1 - ( v - 11 ) / 9 ) ) {
				return 'U';
			}
			return u > 3 && u < 5.6 && v < 17.5 ? 'h' : '';
		}
		if ( Math.abs( u ) >= 7 ) {
			return '';
		}
		if ( u > 1.4 && u < 5 && v > 4 && v < 8 ) {
			return 'v';
		}
		if ( u > -5 && u < -2 && v < 6.6 ) {
			return 'n';
		}
		return u > 4 ? 'h' : 't';
	},
};

const tower = {
	box: [ -5, 5, -2, 27 ],
	paint( u, v, at ) {
		if ( v >= 23 ) {
			return Math.abs( u ) < 4 * ( 1 - ( v - 23 ) / 3.6 ) ? 'U' : '';
		}
		if ( v >= 19 ) {
			// The lamp room. Its light turns, so it shows on every other beat.
			return Math.abs( u ) < 3.5 ? ( at.frame ? 'v' : 'V' ) : '';
		}
		if ( Math.abs( u ) >= 3.2 - v * 0.04 ) {
			return '';
		}
		return Math.floor( ( v + 2 ) / 3.5 ) % 2 ? 'h' : 't';
	},
};

export const SHAPES = { rock, sprout, bird, star, flag, tuft, flower, tree, bush, house, tower };
