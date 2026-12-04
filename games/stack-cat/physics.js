/**
 * Rigid bodies for the cat pile: boxes and circles, gravity, friction and
 * sleep. No DOM and no clock, so the same code runs in the browser and in
 * Node, and the same calls always give the same pile.
 *
 * Units are art pixels and seconds. x runs right, y runs up, and angles are
 * radians anticlockwise.
 *
 * The solver is sequential impulses with warm starting. What keeps a tall
 * pile calm is sleep: a body that has been still for a moment while resting
 * on something stops being simulated and acts as fixed ground. It wakes when
 * something moving touches it, or when what it rests on moves away.
 */

export const STEP = 1 / 60;

// Each step is cut in two, so the fastest fall moves about four pixels at a
// time and cannot pass through the thinnest cat.
const SUBSTEPS = 2;
const ITERATIONS = 16;
// Bodies may sink this far into each other before they are pushed apart.
const SLOP = 0.3;
// The share of an overlap corrected per substep, and the fastest it may push.
// The push moves bodies apart without adding to their speed, so a hard
// landing sinks in and eases out, and never bounces.
const BIAS = 0.2;
const MAX_BIAS = 90;

export const MAX_FALL = 480;
const MAX_SPEED = 600;
const MAX_SPIN = 12;
// Spin and speed lost per second by a body that is touching another.
const HELD_DRAG = 6;
const HELD_SLOW = 1;

// A body this slow and this steady, for this long, falls asleep.
const SLEEP_SPEED = 5;
const SLEEP_SPIN = 0.12;
const SLEEP_TIME = 0.45;
// A sleeper wakes when something moving at least this fast touches it. If
// the mover was itself asleep, it must also have gone this far since it woke,
// so the jolt of a landing wakes the cat under it and not the whole tower.
const WAKE_SPEED = 14;
const WAKE_SHIFT = 0.7;
const WAKE_TURN = 0.03;
// A touched sleeper wakes after this long. Until then it is still solid
// ground, so it takes the blow of a landing without being knocked about, and
// wakes to find the newcomer already at rest on it.
const WAKE_DELAY = 0.1;
// It also wakes when a body it rests on has moved this far.
const REST_SHIFT = 0.8;
const REST_TURN = 0.04;
// A sleeping cat grips a little harder than a waking one.
const SLEEP_GRIP = 1.25;
// A round cat is not a ball: it resists rolling, and stays put on a slope
// gentler than about one in ten.
const ROLL_GRIP = 0.1;
// An overlap deeper than this with a sleeper wakes it.
const JAM = 0.9;
const JAM_TIME = 0.25;

/**
 * @param {Object} options
 * @param {number} options.gravity Pixels per second squared, downward.
 * @return {Object} An empty world.
 */
export function createWorld( { gravity = 1200 } = {} ) {
	return {
		gravity,
		bodies: [],
		contacts: new Map(),
		nextId: 1,
		// Set to keep every body awake, for the collapse.
		restless: false,
	};
}

/**
 * Adds a body. A box is given by width and height, a circle by radius.
 *
 * @param {Object}  world
 * @param {Object}  spec
 * @param {string}  spec.shape    "box" or "circle".
 * @param {number}  spec.x        Center.
 * @param {number}  spec.y        Center.
 * @param {number}  spec.width    Of a box.
 * @param {number}  spec.height   Of a box.
 * @param {number}  spec.radius   Of a circle.
 * @param {number}  spec.mass     Ignored for a fixed body.
 * @param {number}  spec.friction
 * @param {boolean} spec.fixed    True for ground: it never moves.
 * @return {Object} The body.
 */
export function addBody( world, spec ) {
	const circle = spec.shape === 'circle';
	const hw = circle ? spec.radius : spec.width / 2;
	const hh = circle ? spec.radius : spec.height / 2;
	const mass = spec.fixed ? 0 : spec.mass;
	const inertia = circle ? ( mass * hw * hw ) / 2 : ( mass * ( spec.width ** 2 + spec.height ** 2 ) ) / 12;
	const body = {
		id: world.nextId++,
		circle,
		hw,
		hh,
		// Everything of the body is within this far of its center.
		reach: circle ? hw : Math.hypot( hw, hh ),
		x: spec.x,
		y: spec.y,
		angle: spec.angle || 0,
		vx: 0,
		vy: 0,
		spin: 0,
		// The push apart from overlaps this substep; it moves the body and is then forgotten.
		ex: 0,
		ey: 0,
		espin: 0,
		mass,
		invMass: mass ? 1 / mass : 0,
		invInertia: inertia ? 1 / inertia : 0,
		friction: spec.friction ?? 0.8,
		// Spin lost per second in the air.
		drag: circle ? 2 : 0.6,
		fixed: Boolean( spec.fixed ),
		asleep: false,
		still: 0,
		// A sideways push, in pixels per second squared, set by the game.
		push: 0,
		// False lets a body pass through everything, such as one being carried.
		solid: true,
		// True for a body too light on its feet to wake a sleeper it lands on.
		gentle: false,
		// The bodies this one rested on when it fell asleep.
		rests: [],
		// Where it was when it last woke; null if it has never slept.
		from: null,
		// Seconds until a touch wakes it; zero when nothing has touched it.
		rouse: 0,
		// What it touches now: { other, nx, ny, depth }, the normal pointing into this body.
		touching: [],
	};
	world.bodies.push( body );
	return body;
}

/** Takes a body out of the world. Anything asleep on it wakes on the next step. */
export function removeBody( world, body ) {
	const index = world.bodies.indexOf( body );
	if ( index >= 0 ) {
		world.bodies.splice( index, 1 );
	}
	for ( const [ key, contact ] of world.contacts ) {
		if ( contact.a === body || contact.b === body ) {
			world.contacts.delete( key );
		}
	}
}

/** Wakes a sleeping body. */
export function wake( body ) {
	body.asleep = false;
	body.still = 0;
	body.rests = [];
	body.rouse = 0;
	body.from = { x: body.x, y: body.y, angle: body.angle };
}

/** Puts a body to sleep where it is, resting on whatever it touches. For building a pile by hand. */
export function settleNow( body ) {
	body.asleep = true;
	body.vx = 0;
	body.vy = 0;
	body.spin = 0;
}

/**
 * Turns a circle into a box lying on whatever the circle rests on, if there
 * is room for the corners. A round cat does this when it curls up, so it can
 * be built on.
 *
 * @param {Object} world
 * @param {Object} body   A circle.
 * @param {number} width
 * @param {number} height
 * @return {boolean} Whether it changed.
 */
export function flatten( world, body, width, height ) {
	const before = { ...body };
	// The touch that holds it up the most; its normal is the way up for the box.
	const under = body.touching.reduce( ( best, touch ) => ( ! best || touch.ny > best.ny ? touch : best ), null );
	const nx = under ? under.nx : 0;
	const ny = under ? under.ny : 1;
	const sink = body.hw - height / 2;
	Object.assign( body, {
		circle: false,
		hw: width / 2,
		hh: height / 2,
		reach: Math.hypot( width, height ) / 2,
		x: body.x - nx * sink,
		y: body.y - ny * sink,
		angle: Math.atan2( -nx, ny ),
		invInertia: 12 / ( body.mass * ( width * width + height * height ) ),
		drag: 0.6,
	} );
	const fits = world.bodies.every( ( other ) => other === body || ! other.solid || overlap( body, other ) <= SLOP + 0.2 );
	if ( ! fits ) {
		Object.assign( body, before );
	}
	return fits;
}

const movable = ( body ) => ! body.fixed && ! body.asleep;

/** Whether a body is moving enough to wake a sleeper it touches. */
function rouses( body ) {
	if ( body.gentle ) {
		return false;
	}
	if ( body.vx * body.vx + body.vy * body.vy <= WAKE_SPEED * WAKE_SPEED ) {
		return false;
	}
	const { from } = body;
	return ! from || Math.hypot( body.x - from.x, body.y - from.y ) > WAKE_SHIFT || Math.abs( body.angle - from.angle ) > WAKE_TURN;
}

/*
 * Collision. Each function returns the points where two bodies touch, with a
 * normal pointing from the first body to the second and a separation that is
 * negative when they overlap.
 */

function clip( points, nx, ny, offset ) {
	const d0 = nx * points[ 0 ].x + ny * points[ 0 ].y - offset;
	const d1 = nx * points[ 1 ].x + ny * points[ 1 ].y - offset;
	if ( d0 > 0 && d1 > 0 ) {
		return false;
	}
	if ( d0 > 0 || d1 > 0 ) {
		const part = d0 / ( d0 - d1 );
		const cut = {
			x: points[ 0 ].x + part * ( points[ 1 ].x - points[ 0 ].x ),
			y: points[ 0 ].y + part * ( points[ 1 ].y - points[ 0 ].y ),
		};
		// The cut point takes the place of the one outside, so points keep their order.
		points[ d0 > 0 ? 0 : 1 ] = cut;
	}
	return true;
}

/** The edge of a box that faces most against a direction. */
function incidentEdge( body, cos, sin, nx, ny ) {
	// The direction in the box's own frame, reversed.
	const lx = -( cos * nx + sin * ny );
	const ly = -( -sin * nx + cos * ny );
	const { hw, hh } = body;
	let ends;
	if ( Math.abs( lx ) > Math.abs( ly ) ) {
		ends = lx > 0 ? [ [ hw, -hh ], [ hw, hh ] ] : [ [ -hw, hh ], [ -hw, -hh ] ];
	} else {
		ends = ly > 0 ? [ [ hw, hh ], [ -hw, hh ] ] : [ [ -hw, -hh ], [ hw, -hh ] ];
	}
	return ends.map( ( [ x, y ] ) => ( { x: body.x + cos * x - sin * y, y: body.y + sin * x + cos * y } ) );
}

function boxBox( a, b ) {
	const ca = Math.cos( a.angle );
	const sa = Math.sin( a.angle );
	const cb = Math.cos( b.angle );
	const sb = Math.sin( b.angle );
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	// The offset between centers in each box's frame.
	const dax = ca * dx + sa * dy;
	const day = -sa * dx + ca * dy;
	const dbx = cb * dx + sb * dy;
	const dby = -sb * dx + cb * dy;
	// How the two frames turn into each other.
	const c11 = Math.abs( ca * cb + sa * sb );
	const c12 = Math.abs( -ca * sb + sa * cb );
	const c21 = Math.abs( -sa * cb + ca * sb );
	const c22 = Math.abs( sa * sb + ca * cb );

	// Separation along each of the four face directions.
	const faceAx = Math.abs( dax ) - a.hw - ( c11 * b.hw + c12 * b.hh );
	const faceAy = Math.abs( day ) - a.hh - ( c21 * b.hw + c22 * b.hh );
	if ( faceAx > 0 || faceAy > 0 ) {
		return null;
	}
	const faceBx = Math.abs( dbx ) - ( c11 * a.hw + c21 * a.hh ) - b.hw;
	const faceBy = Math.abs( dby ) - ( c12 * a.hw + c22 * a.hh ) - b.hh;
	if ( faceBx > 0 || faceBy > 0 ) {
		return null;
	}

	// The face with the least overlap, with a small bias so the choice is steady.
	let axis = 0;
	let best = faceAx;
	let nx = dax > 0 ? ca : -ca;
	let ny = dax > 0 ? sa : -sa;
	if ( faceAy > 0.95 * best + 0.01 * a.hh ) {
		axis = 1;
		best = faceAy;
		nx = day > 0 ? -sa : sa;
		ny = day > 0 ? ca : -ca;
	}
	if ( faceBx > 0.95 * best + 0.01 * b.hw ) {
		axis = 2;
		best = faceBx;
		nx = dbx > 0 ? cb : -cb;
		ny = dbx > 0 ? sb : -sb;
	}
	if ( faceBy > 0.95 * best + 0.01 * b.hh ) {
		axis = 3;
		best = faceBy;
		nx = dby > 0 ? -sb : sb;
		ny = dby > 0 ? cb : -cb;
	}

	// The reference face belongs to one box; the other box's facing edge is clipped to it.
	const onA = axis < 2;
	const ref = onA ? a : b;
	const cos = onA ? ca : cb;
	const sin = onA ? sa : sb;
	const frontX = onA ? nx : -nx;
	const frontY = onA ? ny : -ny;
	const alongX = axis % 2 === 0;
	const front = ref.x * frontX + ref.y * frontY + ( alongX ? ref.hw : ref.hh );
	// The side direction runs along the reference face.
	const sideX = alongX ? -sin : cos;
	const sideY = alongX ? cos : sin;
	const side = ref.x * sideX + ref.y * sideY;
	const half = alongX ? ref.hh : ref.hw;

	const edge = onA ? incidentEdge( b, cb, sb, frontX, frontY ) : incidentEdge( a, ca, sa, frontX, frontY );
	if ( ! clip( edge, -sideX, -sideY, -side + half ) || ! clip( edge, sideX, sideY, side + half ) ) {
		return null;
	}

	const points = [];
	for ( let index = 0; index < 2; index++ ) {
		const separation = frontX * edge[ index ].x + frontY * edge[ index ].y - front;
		if ( separation <= 0 ) {
			points.push( {
				// Moved onto the reference face.
				x: edge[ index ].x - separation * frontX,
				y: edge[ index ].y - separation * frontY,
				separation,
				id: axis * 2 + index,
			} );
		}
	}
	return points.length ? { nx, ny, points } : null;
}

/** A box, then a circle. */
function boxCircle( box, ball ) {
	const cos = Math.cos( box.angle );
	const sin = Math.sin( box.angle );
	const dx = ball.x - box.x;
	const dy = ball.y - box.y;
	const lx = cos * dx + sin * dy;
	const ly = -sin * dx + cos * dy;
	const cx = Math.max( -box.hw, Math.min( box.hw, lx ) );
	const cy = Math.max( -box.hh, Math.min( box.hh, ly ) );
	let nlx;
	let nly;
	let separation;
	let px = cx;
	let py = cy;
	if ( cx === lx && cy === ly ) {
		// The center is inside the box: leave by the nearest face.
		const toX = box.hw - Math.abs( lx );
		const toY = box.hh - Math.abs( ly );
		if ( toX < toY ) {
			nlx = lx > 0 ? 1 : -1;
			nly = 0;
			px = nlx * box.hw;
			separation = -toX - ball.hw;
		} else {
			nlx = 0;
			nly = ly > 0 ? 1 : -1;
			py = nly * box.hh;
			separation = -toY - ball.hw;
		}
	} else {
		const gapX = lx - cx;
		const gapY = ly - cy;
		const gap = Math.hypot( gapX, gapY );
		if ( gap > ball.hw ) {
			return null;
		}
		nlx = gapX / gap;
		nly = gapY / gap;
		separation = gap - ball.hw;
	}
	return {
		nx: cos * nlx - sin * nly,
		ny: sin * nlx + cos * nly,
		points: [ { x: box.x + cos * px - sin * py, y: box.y + sin * px + cos * py, separation, id: 0 } ],
	};
}

function circleCircle( a, b ) {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const gap = Math.hypot( dx, dy );
	const reach = a.hw + b.hw;
	if ( gap > reach ) {
		return null;
	}
	const nx = gap > 1e-6 ? dx / gap : 0;
	const ny = gap > 1e-6 ? dy / gap : 1;
	return { nx, ny, points: [ { x: a.x + nx * a.hw, y: a.y + ny * a.hw, separation: gap - reach, id: 0 } ] };
}

function collide( a, b ) {
	if ( a.circle && b.circle ) {
		return circleCircle( a, b );
	}
	if ( ! a.circle && ! b.circle ) {
		return boxBox( a, b );
	}
	if ( b.circle ) {
		return boxCircle( a, b );
	}
	const found = boxCircle( b, a );
	if ( found ) {
		found.nx = -found.nx;
		found.ny = -found.ny;
	}
	return found;
}

/**
 * Finds every pair that touches and keeps what the solver learned about them
 * last time.
 */
function findContacts( world, stamp ) {
	const { bodies, contacts } = world;
	for ( let i = 0; i < bodies.length; i++ ) {
		const a = bodies[ i ];
		for ( let j = i + 1; j < bodies.length; j++ ) {
			const b = bodies[ j ];
			if ( ( ! movable( a ) && ! movable( b ) ) || ! a.solid || ! b.solid ) {
				continue;
			}
			const reach = a.reach + b.reach;
			// Ground is far wider than it is near, so only bodies are tested by distance.
			if ( ! a.fixed && ! b.fixed && ( Math.abs( a.x - b.x ) > reach || Math.abs( a.y - b.y ) > reach ) ) {
				continue;
			}
			const found = collide( a, b );
			if ( ! found ) {
				continue;
			}
			// Something moving wakes what it touches, in a moment.
			if ( a.asleep && ! a.rouse && rouses( b ) ) {
				a.rouse = WAKE_DELAY;
			} else if ( b.asleep && ! b.rouse && rouses( a ) ) {
				b.rouse = WAKE_DELAY;
			}
			const key = a.id * 65536 + b.id;
			const old = contacts.get( key );
			for ( const point of found.points ) {
				const before = old?.points.find( ( other ) => other.id === point.id );
				point.pn = before ? before.pn : 0;
				point.pt = before ? before.pt : 0;
				point.pe = 0;
			}
			const grip = ( body ) => body.friction * ( body.asleep ? SLEEP_GRIP : 1 );
			contacts.set( key, {
				a,
				b,
				nx: found.nx,
				ny: found.ny,
				points: found.points,
				friction: Math.sqrt( grip( a ) * grip( b ) ),
				// The turning impulse spent on resisting a roll this substep.
				pr: 0,
				stamp,
			} );
		}
	}
}

function substep( world, dt, stamp ) {
	const { bodies, contacts } = world;

	for ( const body of bodies ) {
		if ( ! movable( body ) ) {
			continue;
		}
		body.vy -= world.gravity * dt;
		body.vx += body.push * dt;
		// A cat touching something is soft and settles; without this a tall
		// column can rock on a narrow cat for a long time.
		const held = body.touching.length > 0;
		body.spin *= Math.max( 0, 1 - ( held ? HELD_DRAG : body.drag ) * dt );
		if ( held ) {
			body.vx *= 1 - HELD_SLOW * dt;
			body.vy *= 1 - HELD_SLOW * dt;
		}
		body.vy = Math.max( body.vy, -MAX_FALL );
		const speed = Math.hypot( body.vx, body.vy );
		if ( speed > MAX_SPEED ) {
			body.vx *= MAX_SPEED / speed;
			body.vy *= MAX_SPEED / speed;
		}
		body.spin = Math.max( -MAX_SPIN, Math.min( MAX_SPIN, body.spin ) );
	}

	findContacts( world, stamp );
	for ( const [ key, contact ] of contacts ) {
		if ( contact.stamp !== stamp ) {
			contacts.delete( key );
		}
	}

	// Prepare each point and give back the impulse it ended on last time.
	for ( const contact of contacts.values() ) {
		const { a, b, nx, ny } = contact;
		const ima = movable( a ) ? a.invMass : 0;
		const imb = movable( b ) ? b.invMass : 0;
		const iia = movable( a ) ? a.invInertia : 0;
		const iib = movable( b ) ? b.invInertia : 0;
		contact.ima = ima;
		contact.imb = imb;
		contact.iia = iia;
		contact.iib = iib;
		for ( const point of contact.points ) {
			const rax = point.x - a.x;
			const ray = point.y - a.y;
			const rbx = point.x - b.x;
			const rby = point.y - b.y;
			const ran = rax * nx + ray * ny;
			const rbn = rbx * nx + rby * ny;
			const rat = rax * ny - ray * nx;
			const rbt = rbx * ny - rby * nx;
			const kn = ima + imb + iia * ( rax * rax + ray * ray - ran * ran ) + iib * ( rbx * rbx + rby * rby - rbn * rbn );
			const kt = ima + imb + iia * ( rax * rax + ray * ray - rat * rat ) + iib * ( rbx * rbx + rby * rby - rbt * rbt );
			point.rax = rax;
			point.ray = ray;
			point.rbx = rbx;
			point.rby = rby;
			point.massN = kn > 0 ? 1 / kn : 0;
			point.massT = kt > 0 ? 1 / kt : 0;
			point.bias = Math.min( MAX_BIAS, ( -BIAS / dt ) * Math.min( 0, point.separation + SLOP ) );
			const px = point.pn * nx + point.pt * ny;
			const py = point.pn * ny - point.pt * nx;
			a.vx -= ima * px;
			a.vy -= ima * py;
			a.spin -= iia * ( rax * py - ray * px );
			b.vx += imb * px;
			b.vy += imb * py;
			b.spin += iib * ( rbx * py - rby * px );
		}
	}

	for ( let round = 0; round < ITERATIONS; round++ ) {
		for ( const contact of contacts.values() ) {
			const { a, b, nx, ny, ima, imb, iia, iib } = contact;
			// The tangent is the normal turned a quarter clockwise.
			const tx = ny;
			const ty = -nx;
			for ( const point of contact.points ) {
				const { rax, ray, rbx, rby } = point;
				// Push apart along the normal.
				let dvx = b.vx - b.spin * rby - a.vx + a.spin * ray;
				let dvy = b.vy + b.spin * rbx - a.vy - a.spin * rax;
				let change = point.massN * -( dvx * nx + dvy * ny );
				const pn = Math.max( point.pn + change, 0 );
				change = pn - point.pn;
				point.pn = pn;
				let px = change * nx;
				let py = change * ny;
				a.vx -= ima * px;
				a.vy -= ima * py;
				a.spin -= iia * ( rax * py - ray * px );
				b.vx += imb * px;
				b.vy += imb * py;
				b.spin += iib * ( rbx * py - rby * px );

				// Ease any overlap apart, on its own account so it adds no speed.
				if ( point.bias > 0 ) {
					const evx = b.ex - b.espin * rby - a.ex + a.espin * ray;
					const evy = b.ey + b.espin * rbx - a.ey - a.espin * rax;
					change = point.massN * ( -( evx * nx + evy * ny ) + point.bias );
					const pe = Math.max( point.pe + change, 0 );
					change = pe - point.pe;
					point.pe = pe;
					px = change * nx;
					py = change * ny;
					a.ex -= ima * px;
					a.ey -= ima * py;
					a.espin -= iia * ( rax * py - ray * px );
					b.ex += imb * px;
					b.ey += imb * py;
					b.espin += iib * ( rbx * py - rby * px );
				}

				// Friction along the face, limited by how hard they press.
				dvx = b.vx - b.spin * rby - a.vx + a.spin * ray;
				dvy = b.vy + b.spin * rbx - a.vy - a.spin * rax;
				change = point.massT * -( dvx * tx + dvy * ty );
				const limit = contact.friction * point.pn;
				const pt = Math.max( -limit, Math.min( limit, point.pt + change ) );
				change = pt - point.pt;
				point.pt = pt;
				px = change * tx;
				py = change * ty;
				a.vx -= ima * px;
				a.vy -= ima * py;
				a.spin -= iia * ( rax * py - ray * px );
				b.vx += imb * px;
				b.vy += imb * py;
				b.spin += iib * ( rbx * py - rby * px );
			}
			for ( const [ roller, inverse ] of [ [ a, iia ], [ b, iib ] ] ) {
				if ( roller.circle && inverse ) {
					const limit = ROLL_GRIP * contact.points[ 0 ].pn * roller.hw;
					const pr = Math.max( -limit, Math.min( limit, contact.pr - roller.spin / inverse ) );
					roller.spin += ( pr - contact.pr ) * inverse;
					contact.pr = pr;
				}
			}
		}
	}

	for ( const body of bodies ) {
		if ( movable( body ) ) {
			// A light cat struck by a heavy one must not be shot away.
			const speed = Math.hypot( body.vx, body.vy );
			if ( speed > MAX_SPEED ) {
				body.vx *= MAX_SPEED / speed;
				body.vy *= MAX_SPEED / speed;
			}
			body.x += ( body.vx + body.ex ) * dt;
			body.y += ( body.vy + body.ey ) * dt;
			body.angle += ( body.spin + body.espin ) * dt;
		}
		body.ex = 0;
		body.ey = 0;
		body.espin = 0;
	}
}

/** Notes, on each body, what it is touching after the step. */
function noteTouches( world ) {
	for ( const body of world.bodies ) {
		body.touching.length = 0;
	}
	for ( const { a, b, nx, ny, points } of world.contacts.values() ) {
		let depth = 0;
		for ( const point of points ) {
			depth = Math.max( depth, -point.separation );
		}
		a.touching.push( { other: b, nx: -nx, ny: -ny, depth } );
		b.touching.push( { other: a, nx, ny, depth } );
	}
}

function find( parents, index ) {
	while ( parents[ index ] !== index ) {
		parents[ index ] = parents[ parents[ index ] ];
		index = parents[ index ];
	}
	return index;
}

/**
 * Wakes sleepers whose support has gone, and puts to sleep each group of
 * touching bodies that has been still for long enough and rests on something
 * that will not move.
 */
function updateSleep( world, dt ) {
	const { bodies } = world;
	if ( world.restless ) {
		for ( const body of bodies ) {
			if ( body.asleep ) {
				wake( body );
			}
		}
		return;
	}

	for ( const body of bodies ) {
		if ( ! body.asleep ) {
			continue;
		}
		if ( body.rouse > 0 ) {
			body.rouse -= dt;
			if ( body.rouse <= 0 ) {
				wake( body );
				continue;
			}
		}
		for ( const rest of body.rests ) {
			const { other } = rest;
			const gone = ! bodies.includes( other ) || ! other.solid;
			if ( gone || Math.hypot( other.x - rest.x, other.y - rest.y ) > REST_SHIFT || Math.abs( other.angle - rest.angle ) > REST_TURN ) {
				wake( body );
				break;
			}
		}
	}

	// A body jammed deep into a sleeper cannot be pushed out of it, since a sleeper will not
	// move. Wake the sleeper, and the two can ease apart before they both sleep again.
	for ( const body of bodies ) {
		// Only once it has stopped: every landing sinks in for a moment, and that is not a jam.
		if ( ! movable( body ) || body.still < JAM_TIME ) {
			continue;
		}
		for ( const touch of body.touching ) {
			if ( touch.depth > JAM && touch.other.asleep ) {
				wake( touch.other );
			}
		}
	}

	const parents = bodies.map( ( body, index ) => index );
	const place = new Map( bodies.map( ( body, index ) => [ body, index ] ) );
	for ( const body of bodies ) {
		if ( ! movable( body ) ) {
			continue;
		}
		const slow = body.vx * body.vx + body.vy * body.vy < SLEEP_SPEED * SLEEP_SPEED && Math.abs( body.spin ) < SLEEP_SPIN;
		body.still = slow ? body.still + dt : 0;
	}
	for ( const { a, b } of world.contacts.values() ) {
		if ( movable( a ) && movable( b ) ) {
			parents[ find( parents, place.get( a ) ) ] = find( parents, place.get( b ) );
		}
	}
	// A group may sleep if all of it is still and some of it rests on ground or on a sleeper.
	const ready = new Map();
	bodies.forEach( ( body, index ) => {
		if ( ! movable( body ) ) {
			return;
		}
		const root = find( parents, index );
		const group = ready.get( root ) ?? { still: true, held: false };
		group.still &&= body.still >= SLEEP_TIME;
		// Held up from below, or wedged between two things that will not move.
		const firm = body.touching.filter( ( touch ) => ! movable( touch.other ) );
		group.held ||= firm.some( ( touch ) => touch.ny > 0.2 ) || firm.length >= 2;
		ready.set( root, group );
	} );
	bodies.forEach( ( body, index ) => {
		if ( ! movable( body ) ) {
			return;
		}
		const group = ready.get( find( parents, index ) );
		if ( group.still && group.held ) {
			body.asleep = true;
			body.vx = 0;
			body.vy = 0;
			body.spin = 0;
			// Remember what holds it up, to notice if that ever moves.
			const under = body.touching.some( ( touch ) => touch.ny > 0.2 );
			body.rests = body.touching
				// A wedged body rests on everything it touches.
				.filter( ( touch ) => ( touch.ny > 0.2 || ! under ) && ! touch.other.fixed )
				.map( ( { other } ) => ( { other, x: other.x, y: other.y, angle: other.angle } ) );
		}
	} );
}

/**
 * Moves the world on by one step of 1/60 of a second.
 *
 * @param {Object} world
 */
export function stepWorld( world ) {
	const dt = STEP / SUBSTEPS;
	for ( let index = 0; index < SUBSTEPS; index++ ) {
		world.stamp = ( world.stamp || 0 ) + 1;
		substep( world, dt, world.stamp );
	}
	noteTouches( world );
	updateSleep( world, STEP );
}

/** The energy of motion in the world, for checking that a pile comes to rest. */
export function kineticEnergy( world ) {
	let total = 0;
	for ( const body of world.bodies ) {
		if ( movable( body ) ) {
			total += 0.5 * body.mass * ( body.vx * body.vx + body.vy * body.vy );
			total += body.invInertia ? ( 0.5 * body.spin * body.spin ) / body.invInertia : 0;
		}
	}
	return total;
}

/**
 * How far two bodies overlap, in pixels: zero if they do not touch.
 *
 * @param {Object} a
 * @param {Object} b
 * @return {number}
 */
export function overlap( a, b ) {
	const [ first, second ] = a.id < b.id ? [ a, b ] : [ b, a ];
	const found = collide( first, second );
	if ( ! found ) {
		return 0;
	}
	return Math.max( 0, ...found.points.map( ( point ) => -point.separation ) );
}
