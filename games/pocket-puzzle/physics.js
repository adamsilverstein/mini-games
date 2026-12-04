/**
 * Pocket Puzzle physics: pure, deterministic, and free of the DOM.
 *
 * Everything is in table units (the bed is 100 by 200, a ball has radius 4),
 * so a shot plays out the same on every screen. Time moves in fixed steps and
 * collisions are found at their exact moment inside a step, using only
 * + - * / and Math.sqrt. Those are exactly rounded in every JavaScript
 * engine, so the same shot gives the same result bit for bit everywhere.
 * There is no Math.sin, Math.cos or Math.random in here: aim is an index into
 * a direction table built from polynomials.
 */

export const WIDTH = 100;
export const HEIGHT = 200;
export const RADIUS = 4;

/** Aim is one of ANGLES directions (an eighth of a degree apart) and one of POWERS strengths. */
export const ANGLES = 2880;
export const POWERS = 20;

/** Seconds per simulation step. */
export const DT = 1 / 120;
export const STEPS_PER_SECOND = 120;

export const MAX_SPEED = 400;
const DECEL = 45; // Rolling resistance, units per second squared.
const DRAG = 0.7; // Speed-proportional loss per second, so fast balls settle sooner.
const BALL_BOUNCE = 0.96;
const CUSHION_BOUNCE = 0.8;
const CUSHION_GRIP = 0.97; // Speed kept along the cushion.
const MAX_EVENTS = 32; // Collisions handled inside one step.
const MAX_SHOT_STEPS = STEPS_PER_SECOND * 20;

/**
 * Pockets catch a ball when its center crosses their circle. The centers sit
 * just past the cushion line so a ball rolling along a rail drops in.
 */
export const POCKETS = [
	{ x: 1, y: 1, r: 8 },
	{ x: WIDTH - 1, y: 1, r: 8 },
	{ x: -1, y: HEIGHT / 2, r: 7.5 },
	{ x: WIDTH + 1, y: HEIGHT / 2, r: 7.5 },
	{ x: 1, y: HEIGHT - 1, r: 8 },
	{ x: WIDTH - 1, y: HEIGHT - 1, r: 8 },
];

export const EVENT_BALL = 1;
export const EVENT_CUSHION = 2;
export const EVENT_POCKET = 3;

const POCKET_COUNT = POCKETS.length;
const POCKET_X = POCKETS.map( ( pocket ) => pocket.x );
const POCKET_Y = POCKETS.map( ( pocket ) => pocket.y );
const POCKET_R2 = POCKETS.map( ( pocket ) => pocket.r * pocket.r );
// A ball further away than this cannot reach the pocket within one step.
const POCKET_NEAR2 = POCKETS.map( ( pocket ) => ( pocket.r + MAX_SPEED * DT + 1 ) * ( pocket.r + MAX_SPEED * DT + 1 ) );
const TOUCH2 = 4 * RADIUS * RADIUS;
const MIN_X = RADIUS;
const MAX_X = WIDTH - RADIUS;
const MIN_Y = RADIUS;
const MAX_Y = HEIGHT - RADIUS;

/*
 * Direction table. Sine and cosine come from Taylor polynomials on the first
 * eighth of a turn and are mirrored into the rest, so the table is identical
 * in every engine.
 */
const ANGLE_STEP = 0.0021816615649929119; // 2 * pi / 2880
const QUARTER = ANGLES / 4;
const EIGHTH = ANGLES / 8;

function sinSmall( x ) {
	const s = x * x;
	return x * ( 1 - ( s / 6 ) * ( 1 - ( s / 20 ) * ( 1 - ( s / 42 ) * ( 1 - ( s / 72 ) * ( 1 - ( s / 110 ) * ( 1 - ( s / 156 ) * ( 1 - s / 210 ) ) ) ) ) ) );
}

function cosSmall( x ) {
	const s = x * x;
	return 1 - ( s / 2 ) * ( 1 - ( s / 12 ) * ( 1 - ( s / 30 ) * ( 1 - ( s / 56 ) * ( 1 - ( s / 90 ) * ( 1 - ( s / 132 ) * ( 1 - s / 182 ) ) ) ) ) );
}

export const DIR_X = new Float64Array( ANGLES );
export const DIR_Y = new Float64Array( ANGLES );

for ( let index = 0; index < ANGLES; index++ ) {
	const quadrant = ( index - ( index % QUARTER ) ) / QUARTER;
	const within = index % QUARTER;
	let cos;
	let sin;
	if ( within <= EIGHTH ) {
		cos = cosSmall( within * ANGLE_STEP );
		sin = sinSmall( within * ANGLE_STEP );
	} else {
		cos = sinSmall( ( QUARTER - within ) * ANGLE_STEP );
		sin = cosSmall( ( QUARTER - within ) * ANGLE_STEP );
	}
	// Index 0 points right and angles turn clockwise on screen, where y runs down.
	if ( quadrant === 0 ) {
		DIR_X[ index ] = cos;
		DIR_Y[ index ] = sin;
	} else if ( quadrant === 1 ) {
		DIR_X[ index ] = -sin;
		DIR_Y[ index ] = cos;
	} else if ( quadrant === 2 ) {
		DIR_X[ index ] = -cos;
		DIR_Y[ index ] = -sin;
	} else {
		DIR_X[ index ] = sin;
		DIR_Y[ index ] = -cos;
	}
}

/**
 * Wraps any integer to a valid angle index.
 *
 * @param {number} angle
 * @return {number} 0 to ANGLES - 1.
 */
export function wrapAngle( angle ) {
	return ( ( angle % ANGLES ) + ANGLES ) % ANGLES;
}

/**
 * Makes a table from ball positions. Ball 0 is the cue ball.
 *
 * @param {Array<{x: number, y: number}>} balls
 * @return {Object} The state: positions, velocities, which balls are on the table.
 */
export function createState( balls ) {
	const count = balls.length;
	const state = {
		count,
		x: new Float64Array( count ),
		y: new Float64Array( count ),
		vx: new Float64Array( count ),
		vy: new Float64Array( count ),
		on: new Uint8Array( count ),
		// Bit i is set once ball i has dropped during the current shot.
		potted: 0,
	};
	balls.forEach( ( ball, index ) => {
		state.x[ index ] = ball.x;
		state.y[ index ] = ball.y;
		state.on[ index ] = 1;
	} );
	return state;
}

/**
 * Copies one state over another of the same size.
 *
 * @param {Object} from
 * @param {Object} to
 * @return {Object} The target.
 */
export function copyState( from, to ) {
	to.x.set( from.x );
	to.y.set( from.y );
	to.vx.set( from.vx );
	to.vy.set( from.vy );
	to.on.set( from.on );
	to.potted = from.potted;
	return to;
}

/**
 * @param {Object} state
 * @return {Object} An independent copy.
 */
export function cloneState( state ) {
	return {
		count: state.count,
		x: state.x.slice(),
		y: state.y.slice(),
		vx: state.vx.slice(),
		vy: state.vy.slice(),
		on: state.on.slice(),
		potted: state.potted,
	};
}

/**
 * Strikes the cue ball. Clears the record of what dropped on the last shot.
 *
 * @param {Object} state
 * @param {number} angle Index into the direction table.
 * @param {number} power 1 to POWERS.
 */
export function strike( state, angle, power ) {
	const speed = ( MAX_SPEED * power ) / POWERS;
	state.potted = 0;
	state.vx[ 0 ] = DIR_X[ angle ] * speed;
	state.vy[ 0 ] = DIR_Y[ angle ] * speed;
}

/**
 * @param {Object} state
 * @return {boolean} Whether any ball is still rolling.
 */
export function isMoving( state ) {
	for ( let index = 0; index < state.count; index++ ) {
		if ( state.on[ index ] && ( state.vx[ index ] !== 0 || state.vy[ index ] !== 0 ) ) {
			return true;
		}
	}
	return false;
}

/**
 * Advances the table by one fixed step.
 *
 * @param {Object} state
 * @param {Array}  events Optional. Collisions, cushions and drops are pushed here
 *                        for sound and drawing. Collecting them changes nothing.
 * @return {boolean} Whether any ball is still rolling afterwards.
 */
export function step( state, events ) {
	const { count, x, y, vx, vy, on } = state;
	let remaining = DT;

	for ( let pass = 0; pass < MAX_EVENTS; pass++ ) {
		// Find the earliest thing that happens in the time left.
		let soonest = remaining;
		let kind = 0;
		let first = -1;
		let second = -1;

		for ( let i = 0; i < count; i++ ) {
			if ( ! on[ i ] ) {
				continue;
			}
			const vxi = vx[ i ];
			const vyi = vy[ i ];
			if ( vxi !== 0 || vyi !== 0 ) {
				const xi = x[ i ];
				const yi = y[ i ];
				for ( let k = 0; k < POCKET_COUNT; k++ ) {
					const dx = xi - POCKET_X[ k ];
					const dy = yi - POCKET_Y[ k ];
					const c = dx * dx + dy * dy - POCKET_R2[ k ];
					let t;
					if ( c <= 0 ) {
						t = 0;
					} else {
						if ( c > POCKET_NEAR2[ k ] ) {
							continue;
						}
						const b = dx * vxi + dy * vyi;
						if ( b >= 0 ) {
							continue;
						}
						const a = vxi * vxi + vyi * vyi;
						const disc = b * b - a * c;
						if ( disc < 0 ) {
							continue;
						}
						t = ( -b - Math.sqrt( disc ) ) / a;
					}
					if ( t < soonest ) {
						soonest = t;
						kind = EVENT_POCKET;
						first = i;
						second = k;
					}
				}
				if ( vxi < 0 ) {
					let t = ( MIN_X - xi ) / vxi;
					if ( t < 0 ) {
						t = 0;
					}
					if ( t < soonest ) {
						soonest = t;
						kind = EVENT_CUSHION;
						first = i;
						second = 0;
					}
				} else if ( vxi > 0 ) {
					let t = ( MAX_X - xi ) / vxi;
					if ( t < 0 ) {
						t = 0;
					}
					if ( t < soonest ) {
						soonest = t;
						kind = EVENT_CUSHION;
						first = i;
						second = 0;
					}
				}
				if ( vyi < 0 ) {
					let t = ( MIN_Y - yi ) / vyi;
					if ( t < 0 ) {
						t = 0;
					}
					if ( t < soonest ) {
						soonest = t;
						kind = EVENT_CUSHION;
						first = i;
						second = 1;
					}
				} else if ( vyi > 0 ) {
					let t = ( MAX_Y - yi ) / vyi;
					if ( t < 0 ) {
						t = 0;
					}
					if ( t < soonest ) {
						soonest = t;
						kind = EVENT_CUSHION;
						first = i;
						second = 1;
					}
				}
			}
			for ( let j = i + 1; j < count; j++ ) {
				if ( ! on[ j ] ) {
					continue;
				}
				const rvx = vxi - vx[ j ];
				const rvy = vyi - vy[ j ];
				if ( rvx === 0 && rvy === 0 ) {
					continue;
				}
				const dx = x[ i ] - x[ j ];
				const dy = y[ i ] - y[ j ];
				const b = dx * rvx + dy * rvy;
				if ( b >= 0 ) {
					continue; // Moving apart.
				}
				const c = dx * dx + dy * dy - TOUCH2;
				let t;
				if ( c <= 0 ) {
					t = 0;
				} else {
					const a = rvx * rvx + rvy * rvy;
					const disc = b * b - a * c;
					if ( disc < 0 ) {
						continue;
					}
					t = ( -b - Math.sqrt( disc ) ) / a;
				}
				if ( t < soonest ) {
					soonest = t;
					kind = EVENT_BALL;
					first = i;
					second = j;
				}
			}
		}

		if ( soonest > 0 ) {
			for ( let i = 0; i < count; i++ ) {
				if ( on[ i ] ) {
					x[ i ] += vx[ i ] * soonest;
					y[ i ] += vy[ i ] * soonest;
				}
			}
		}
		remaining -= soonest;

		if ( kind === 0 ) {
			break;
		}
		if ( kind === EVENT_POCKET ) {
			if ( events ) {
				events.push( { type: EVENT_POCKET, ball: first, pocket: second, x: x[ first ], y: y[ first ], speed: Math.sqrt( vx[ first ] * vx[ first ] + vy[ first ] * vy[ first ] ) } );
			}
			on[ first ] = 0;
			vx[ first ] = 0;
			vy[ first ] = 0;
			state.potted |= 1 << first;
		} else if ( kind === EVENT_CUSHION ) {
			let speed;
			if ( second === 0 ) {
				speed = vx[ first ] < 0 ? -vx[ first ] : vx[ first ];
				vx[ first ] = -vx[ first ] * CUSHION_BOUNCE;
				vy[ first ] *= CUSHION_GRIP;
			} else {
				speed = vy[ first ] < 0 ? -vy[ first ] : vy[ first ];
				vy[ first ] = -vy[ first ] * CUSHION_BOUNCE;
				vx[ first ] *= CUSHION_GRIP;
			}
			if ( events ) {
				events.push( { type: EVENT_CUSHION, ball: first, x: x[ first ], y: y[ first ], speed } );
			}
		} else {
			// Equal masses: swap the part of the velocities along the line of centers.
			const dx = x[ first ] - x[ second ];
			const dy = y[ first ] - y[ second ];
			const distance = Math.sqrt( dx * dx + dy * dy );
			const nx = dx / distance;
			const ny = dy / distance;
			const closing = ( vx[ first ] - vx[ second ] ) * nx + ( vy[ first ] - vy[ second ] ) * ny;
			const push = ( ( 1 + BALL_BOUNCE ) / 2 ) * closing;
			vx[ first ] -= push * nx;
			vy[ first ] -= push * ny;
			vx[ second ] += push * nx;
			vy[ second ] += push * ny;
			if ( events ) {
				events.push( {
					type: EVENT_BALL,
					ball: first,
					other: second,
					x: x[ first ],
					y: y[ first ],
					otherX: x[ second ],
					otherY: y[ second ],
					vx: vx[ first ],
					vy: vy[ first ],
					otherVx: vx[ second ],
					otherVy: vy[ second ],
					speed: closing < 0 ? -closing : closing,
				} );
			}
		}
	}

	// Friction, once per step.
	let moving = false;
	for ( let i = 0; i < count; i++ ) {
		if ( ! on[ i ] ) {
			continue;
		}
		const vxi = vx[ i ];
		const vyi = vy[ i ];
		if ( vxi === 0 && vyi === 0 ) {
			continue;
		}
		const speed = Math.sqrt( vxi * vxi + vyi * vyi );
		const slower = speed - ( DECEL + DRAG * speed ) * DT;
		if ( slower <= 0 ) {
			vx[ i ] = 0;
			vy[ i ] = 0;
		} else {
			const keep = slower / speed;
			vx[ i ] = vxi * keep;
			vy[ i ] = vyi * keep;
			moving = true;
		}
	}
	return moving;
}

/**
 * Runs the table until every ball is at rest.
 *
 * @param {Object} state
 * @return {number} Steps taken.
 */
export function settle( state ) {
	let steps = 0;
	while ( steps < MAX_SHOT_STEPS && step( state ) ) {
		steps++;
	}
	return steps;
}

/**
 * @param {Object} state
 * @param {number} x
 * @param {number} y
 * @param {number} skip A ball to ignore, usually the one being placed.
 * @return {boolean} Whether a ball can rest here: on the bed, clear of pockets and other balls.
 */
export function isFree( state, x, y, skip = -1 ) {
	if ( x < MIN_X || x > MAX_X || y < MIN_Y || y > MAX_Y ) {
		return false;
	}
	for ( let k = 0; k < POCKET_COUNT; k++ ) {
		const dx = x - POCKET_X[ k ];
		const dy = y - POCKET_Y[ k ];
		const reach = POCKETS[ k ].r + 1;
		if ( dx * dx + dy * dy < reach * reach ) {
			return false;
		}
	}
	for ( let i = 0; i < state.count; i++ ) {
		if ( i === skip || ! state.on[ i ] ) {
			continue;
		}
		const dx = x - state.x[ i ];
		const dy = y - state.y[ i ];
		if ( dx * dx + dy * dy < ( 2 * RADIUS + 0.5 ) * ( 2 * RADIUS + 0.5 ) ) {
			return false;
		}
	}
	return true;
}

/**
 * Puts the cue ball back after a scratch: on its starting spot, or the
 * nearest free place to it, searched in a fixed order.
 *
 * @param {Object} state
 * @param {number} homeX
 * @param {number} homeY
 */
export function respotCue( state, homeX, homeY ) {
	state.vx[ 0 ] = 0;
	state.vy[ 0 ] = 0;
	for ( let ring = 0; ring < 100; ring++ ) {
		for ( let dy = -ring; dy <= ring; dy++ ) {
			for ( let dx = -ring; dx <= ring; dx++ ) {
				if ( ( dx < 0 ? -dx : dx ) !== ring && ( dy < 0 ? -dy : dy ) !== ring ) {
					continue;
				}
				const x = homeX + dx * 2;
				const y = homeY + dy * 2;
				if ( isFree( state, x, y, 0 ) ) {
					state.x[ 0 ] = x;
					state.y[ 0 ] = y;
					state.on[ 0 ] = 1;
					return;
				}
			}
		}
	}
}

/**
 * Plays a shot on a scratch copy and reports what the aim line needs: where
 * the cue ball goes until it first meets another ball, and where that ball
 * then goes until the first thing happens to it. This is the same simulation
 * the real shot uses, so the line cannot disagree with the table: if it says
 * a ball drops, the ball drops.
 *
 * @param {Object} state The table, left untouched.
 * @param {Object} work  A scratch state of the same size.
 * @param {number} angle
 * @param {number} power
 * @return {Object} points: x, y pairs along the cue ball's path. end: "ball", "pocket" or "stop".
 *                  After a contact: hit (the ball struck), cueDirX/Y (the cue ball's new direction),
 *                  hitPoints (the struck ball's path), hitEnd ("pocket", "ball", "cushion" or "stop"),
 *                  hitPocket (which pocket), next (the ball it meets, at nextX/Y, sent toward nextDirX/Y).
 */
export function preview( state, work, angle, power ) {
	copyState( state, work );
	strike( work, angle, power );
	const result = {
		points: [ work.x[ 0 ], work.y[ 0 ] ],
		end: 'stop',
		hit: -1,
		cueDirX: 0,
		cueDirY: 0,
		hitPoints: [],
		hitEnd: 'stop',
		hitPocket: -1,
		next: -1,
		nextX: 0,
		nextY: 0,
		nextDirX: 0,
		nextDirY: 0,
	};
	const events = [];
	for ( let steps = 0; steps < MAX_SHOT_STEPS; steps++ ) {
		events.length = 0;
		const moving = step( work, events );
		for ( const event of events ) {
			if ( result.hit < 0 ) {
				// Still following the cue ball, the only thing moving.
				result.points.push( event.x, event.y );
				if ( event.type === EVENT_POCKET ) {
					result.end = 'pocket';
					return result;
				}
				if ( event.type === EVENT_BALL ) {
					result.end = 'ball';
					result.hit = event.other;
					result.hitPoints.push( event.otherX, event.otherY );
					const cueSpeed = Math.sqrt( event.vx * event.vx + event.vy * event.vy );
					// A full hit stops the cue ball dead, so there is no direction to show.
					result.cueDirX = cueSpeed > 1 ? event.vx / cueSpeed : 0;
					result.cueDirY = cueSpeed > 1 ? event.vy / cueSpeed : 0;
				}
				continue;
			}
			// Now following the struck ball to the first thing that happens to it.
			const hit = result.hit;
			if ( event.type === EVENT_BALL && ( event.ball === hit || event.other === hit ) ) {
				const first = event.ball === hit;
				result.hitPoints.push( first ? event.x : event.otherX, first ? event.y : event.otherY );
				result.hitEnd = 'ball';
				result.next = first ? event.other : event.ball;
				result.nextX = first ? event.otherX : event.x;
				result.nextY = first ? event.otherY : event.y;
				const vx = first ? event.otherVx : event.vx;
				const vy = first ? event.otherVy : event.vy;
				const speed = Math.sqrt( vx * vx + vy * vy );
				result.nextDirX = speed > 1 ? vx / speed : 0;
				result.nextDirY = speed > 1 ? vy / speed : 0;
				return result;
			}
			if ( event.type !== EVENT_BALL && event.ball === hit ) {
				result.hitPoints.push( event.x, event.y );
				result.hitEnd = event.type === EVENT_POCKET ? 'pocket' : 'cushion';
				result.hitPocket = event.type === EVENT_POCKET ? event.pocket : -1;
				return result;
			}
		}
		if ( result.hit >= 0 && work.vx[ result.hit ] === 0 && work.vy[ result.hit ] === 0 ) {
			break; // The struck ball has stopped short.
		}
		if ( ! moving ) {
			break;
		}
	}
	if ( result.hit < 0 ) {
		result.points.push( work.x[ 0 ], work.y[ 0 ] );
	} else {
		result.hitPoints.push( work.x[ result.hit ], work.y[ result.hit ] );
	}
	return result;
}
