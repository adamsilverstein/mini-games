/**
 * A run of Stack Cat: the swing, the drop, the pile, the lean of the tower,
 * the disturbances, the three lives and the collapse. No DOM and no clock:
 * call advance() once per 1/60 of a second and drop() when the player taps.
 * The same seed and the same taps on the same steps always give the same run.
 *
 * Positions are art pixels from the middle of the cushion at floor level, y
 * up. The pile is simulated standing straight; the lean is one angle for the
 * whole tower, and sway() says how far it shifts things at a given height.
 * A falling cat sways with the tower, so it lands on what it was over when
 * the player tapped, however the tower has moved since.
 */

import { FIELD, CATS, CURLED, COATS, OPENING, DEAL, RULES, swingPeriod, heightOf } from './rules.js';
import { STEP, MAX_FALL, createWorld, addBody, removeBody, stepWorld, wake, settleNow, flatten } from './physics.js';

export { STEP };

const TURN = Math.PI * 2;
const clamp = ( value, low, high ) => Math.max( low, Math.min( high, value ) );

/** A small seeded random number generator. */
export function seeded( seed ) {
	let state = seed | 0;
	return () => {
		state = ( state + 0x6d2b79f5 ) | 0;
		let value = Math.imul( state ^ ( state >>> 15 ), 1 | state );
		value = ( value + Math.imul( value ^ ( value >>> 7 ), 61 | value ) ) ^ value;
		return ( ( value ^ ( value >>> 14 ) ) >>> 0 ) / 4294967296;
	};
}

/** Deals the next cat: the opening is fixed, then it depends on the height reached. */
function deal( run ) {
	const count = run.dealt++;
	let type;
	if ( count < OPENING.length ) {
		type = OPENING[ count ];
	} else {
		// A small cat makes a narrow top, so a loaf always follows one. Nothing but a loaf comes twice running.
		const narrow = run.lastType === 'kitten' || run.lastType === 'round';
		const open = Object.entries( DEAL ).filter(
			( [ name, { from } ] ) => name === 'loaf' || ( ! narrow && run.peak >= from && name !== run.lastType )
		);
		let pick = run.random() * open.reduce( ( sum, [ , { weight } ] ) => sum + weight, 0 );
		type = open.find( ( [ , { weight } ] ) => ( pick -= weight ) < 0 )?.[ 0 ] ?? 'loaf';
	}
	run.lastType = type;
	return {
		id: run.nextId++,
		type,
		coat: COATS[ Math.floor( run.random() * COATS.length ) ],
		face: run.random() < 0.5 ? -1 : 1,
		// perch, hang, fall, awake, asleep, tumble (in the collapse), off (down and walking away) or gone.
		state: 'perch',
		body: null,
		walk: null,
		// Steps at which things last happened to it, for the drawing.
		droppedAt: 0,
		landedAt: 0,
		sleptAt: 0,
		startledAt: -999,
		perfect: false,
	};
}

/**
 * Starts a run with the first cat on the yarn.
 *
 * @param {Object} options
 * @param {number} options.seed Decides the cats dealt and the disturbances.
 * @return {Object} The run. Read it freely; change it through the functions here.
 */
export function createRun( { seed = 1 } = {} ) {
	const world = createWorld( { gravity: RULES.gravity } );
	const run = {
		seed,
		random: seeded( seed ),
		world,
		floor: addBody( world, { shape: 'box', x: 0, y: -50, width: 4000, height: 100, fixed: true, friction: 0.6 } ),
		cushion: addBody( world, {
			shape: 'box',
			x: 0,
			y: FIELD.cushionHeight / 2,
			width: FIELD.cushionHalf * 2,
			height: FIELD.cushionHeight,
			fixed: true,
			friction: 1,
		} ),
		step: 0,
		time: 0,
		// swing (a cat is on the yarn), fall, rest (the next is climbing down) or collapse.
		phase: 'swing',
		ended: false,
		// Why it ended: "falls" or "lean".
		cause: '',
		cats: [],
		nextId: 1,
		dealt: 0,
		lastType: '',
		hanger: null,
		next: null,
		falling: null,
		// The swing's angle; the cat is at swingReach times its sine.
		swing: -Math.PI / 2,
		hangY: RULES.hangStart,
		restLeft: 0,
		wantDrop: false,
		lean: { angle: 0, speed: 0, target: 0, rate: RULES.leanQuick, off: 0 },
		slipIn: 0,
		gust: 0,
		lives: RULES.lives,
		fallen: 0,
		// Pixels above the cushion: the highest sleeping cat now, and ever.
		top: 0,
		peak: 0,
		// Pixels above the floor of the highest cat on the pile, asleep or not.
		reach: FIELD.cushionHeight,
		streak: 0,
		perfects: 0,
		drops: 0,
		disturb: null,
		disturbAt: Infinity,
		disturbances: 0,
		flinchAt: -999,
		collapseAt: 0,
		events: [],
	};
	run.hanger = deal( run );
	run.hanger.state = 'hang';
	run.next = deal( run );
	return run;
}

/** Where the cat on the yarn is, in pixels from the middle of the screen. */
export function swingX( run ) {
	return RULES.swingReach * Math.sin( run.swing );
}

/** How far the lean shifts something this high above the floor, in pixels. */
export function sway( run, y ) {
	return run.lean.angle * Math.max( 0, y );
}

/** The score: the best height reached, in points. */
export function height( run ) {
	return heightOf( run.peak );
}

/** Asks for the cat to be dropped on the next step. Ignored unless one is on the yarn. */
export function drop( run ) {
	if ( run.phase === 'swing' && run.hanger ) {
		run.wantDrop = true;
	}
}

const emit = ( run, type, detail ) => run.events.push( { type, ...detail } );

const onPile = ( cat ) => cat.state === 'awake' || cat.state === 'asleep';

/** How far a body reaches above its center. */
function rise( body ) {
	return body.circle ? body.hw : Math.abs( Math.sin( body.angle ) ) * body.hw + Math.abs( Math.cos( body.angle ) ) * body.hh;
}

/**
 * A falling cat twists in the air to land better: it makes up part of the
 * distance to the middle of the cat it is about to land on. Returns how far
 * it will move sideways on the way down.
 */
function steerFor( run, body ) {
	let under = null;
	let high = -Infinity;
	for ( const cat of run.cats ) {
		if ( ! onPile( cat ) ) {
			continue;
		}
		const other = cat.body;
		const wide = other.circle ? other.hw : Math.abs( Math.cos( other.angle ) ) * other.hw + Math.abs( Math.sin( other.angle ) ) * other.hh;
		const tip = other.y + rise( other );
		if ( Math.abs( other.x - body.x ) <= wide + 3 && tip > high ) {
			under = other;
			high = tip;
		}
	}
	return under ? clamp( ( under.x - body.x ) * RULES.steerShare, -RULES.steerMost, RULES.steerMost ) : 0;
}

function release( run, startled = false ) {
	const cat = run.hanger;
	run.hanger = null;
	cat.dropX = swingX( run );
	// The lean at the moment of the tap; the fall is straight in the tower as it stood then.
	cat.dropLean = run.lean.angle;
	cat.state = 'fall';
	cat.droppedAt = run.step;
	cat.body = addBody( run.world, { ...CATS[ cat.type ], x: cat.dropX - sway( run, run.hangY ), y: run.hangY } );
	cat.body.cat = cat;
	cat.steer = startled ? 0 : steerFor( run, cat.body );
	run.cats.push( cat );
	if ( startled ) {
		return;
	}
	run.falling = cat;
	run.phase = 'fall';
	run.drops++;
	emit( run, 'drop', { cat } );
}

/** The dropped cat is down, one way or the other: the next one may come. */
function settleTurn( run, cat ) {
	if ( run.falling === cat ) {
		run.falling = null;
		if ( run.phase === 'fall' ) {
			run.phase = 'rest';
			run.restLeft = RULES.rest;
		}
	}
}

function land( run, cat ) {
	const { body } = cat;
	// What it landed on: the touch that holds it up the most.
	const support = body.touching.reduce( ( best, touch ) => ( ! best || touch.ny > best.ny ? touch : best ), null ).other;
	if ( support === run.floor ) {
		// Missed the pile altogether; the fall is counted below.
		return;
	}
	cat.state = 'awake';
	cat.landedAt = run.step;
	const onCushion = support === run.cushion;
	const off = body.x - support.x;
	cat.perfect = Math.abs( off ) <= RULES.perfect;
	const { lean } = run;
	if ( cat.perfect ) {
		lean.speed *= RULES.calm;
		run.streak++;
		run.perfects++;
		if ( run.streak % RULES.healEvery === 0 && run.lives < RULES.lives ) {
			run.lives++;
			emit( run, 'heal', { lives: run.lives } );
		}
	} else {
		run.streak = 0;
		if ( ! onCushion ) {
			// A landing off the middle sets the tower rocking, more for a heavy cat high up.
			const kick = RULES.leanKick * body.mass * ( off / 10 ) * ( body.y / 300 );
			lean.speed += clamp( kick, -RULES.leanKickMost, RULES.leanKickMost ) * lean.rate;
		}
	}
	emit( run, 'land', { cat, perfect: cat.perfect, streak: run.streak, off } );
	settleTurn( run, cat );
}

/** A cat has left the pile. It lands on its feet and walks off. */
function lose( run, cat, counted = true ) {
	const { body } = cat;
	removeBody( run.world, body );
	cat.body = null;
	cat.state = 'off';
	cat.walk = {
		x: body.x + sway( run, body.y ),
		y: Math.max( 0, body.y - body.hh ),
		vx: body.vx,
		vy: body.vy,
		// Away from the pile.
		dir: body.x < 0 ? -1 : 1,
		wait: 0.35 + run.random() * 0.7,
		pace: 26 + run.random() * 14,
		landedAt: 0,
		walking: false,
	};
	if ( ! counted || run.ended ) {
		return;
	}
	run.lives--;
	run.fallen++;
	run.streak = 0;
	emit( run, 'fall', { cat, lives: run.lives } );
	settleTurn( run, cat );
	if ( run.lives <= 0 ) {
		collapse( run, 'falls' );
	}
}

/** The nap is over: every cat wakes, the tower goes, and they all walk away. */
function collapse( run, cause ) {
	if ( run.ended ) {
		return;
	}
	run.ended = true;
	run.cause = cause;
	run.phase = 'collapse';
	run.collapseAt = run.step;
	run.world.restless = true;
	run.disturb = null;
	run.gust = 0;
	const side = run.lean.angle < 0 ? -1 : 1;
	const tall = Math.max( 40, run.reach );
	if ( run.hanger ) {
		// The cat on the yarn lets go in surprise.
		release( run, true );
	}
	run.falling = null;
	for ( const cat of run.cats ) {
		const { body } = cat;
		if ( ! body ) {
			continue;
		}
		cat.state = 'tumble';
		cat.startledAt = run.step;
		wake( body );
		// A startled hop, and a shove that grows with height, like a tower going over.
		body.vx += side * ( 30 + ( 150 * body.y ) / tall ) * ( 0.5 + run.random() );
		body.vy += 40 + run.random() * 110;
		body.spin += -side * ( 0.5 + run.random() * 3 );
		body.push = 0;
	}
	emit( run, 'collapse', { cause, side } );
}

/** The highest cats on the pile, highest first. */
function topCats( run, count, test = onPile ) {
	return run.cats
		.filter( test )
		.sort( ( a, b ) => b.body.y - a.body.y || a.id - b.id )
		.slice( 0, count );
}

function startle( run, cat, vx, vy ) {
	const { body } = cat;
	if ( body.asleep ) {
		wake( body );
	}
	body.vx += vx;
	body.vy += vy;
	cat.startledAt = run.step;
}

/** Starts the warning for a disturbance. It hits disturbWarn seconds later. */
export function startDisturbance( run, kind, side ) {
	const span = { wind: RULES.windSpan, mouse: RULES.mouseSpan, bark: RULES.barkSpan }[ kind ];
	if ( ! span || run.ended ) {
		return;
	}
	run.disturb = { kind, side: side || ( run.random() < 0.5 ? -1 : 1 ), age: 0, hit: false, span };
	run.disturbances++;
	emit( run, 'warn', { kind, side: run.disturb.side } );
}

function updateDisturbance( run ) {
	run.gust = 0;
	if ( run.ended ) {
		return;
	}
	const active = run.disturb;
	if ( ! active ) {
		if ( run.reach < RULES.disturbFrom ) {
			return;
		}
		if ( run.disturbAt === Infinity ) {
			run.disturbAt = run.time + 3;
		} else if ( run.time >= run.disturbAt ) {
			const kinds = run.reach >= RULES.barkFrom ? [ 'wind', 'mouse', 'bark' ] : [ 'wind', 'mouse' ];
			startDisturbance( run, kinds[ Math.floor( run.random() * kinds.length ) ] );
		}
		return;
	}
	active.age += STEP;
	const since = active.age - RULES.disturbWarn;
	if ( since < 0 ) {
		return;
	}
	const { lean } = run;
	const full = clamp( run.reach / RULES.leanFullAt, 0, 1 );
	if ( ! active.hit ) {
		active.hit = true;
		emit( run, 'hit', { kind: active.kind, side: active.side } );
		if ( active.kind === 'mouse' ) {
			// The top cats wake and pounce a little toward the mouse.
			for ( const cat of topCats( run, 3 ) ) {
				startle( run, cat, active.side * 25, 60 );
			}
			lean.speed += active.side * 0.012 * lean.rate * full;
		} else if ( active.kind === 'bark' ) {
			// Every cat flinches; the top ones jump.
			for ( const cat of topCats( run, 5 ) ) {
				startle( run, cat, 0, 90 );
			}
			run.flinchAt = run.step;
			lean.speed += ( run.random() < 0.5 ? -1 : 1 ) * 0.02 * lean.rate * full;
		}
	}
	if ( active.kind === 'wind' ) {
		// The gust swells and dies away.
		run.gust = active.side * Math.sin( ( Math.PI * since ) / active.span );
	}
	if ( since >= active.span ) {
		run.disturb = null;
		run.gust = 0;
		const [ low, high ] = RULES.disturbGap;
		run.disturbAt = run.time + low + run.random() * ( high - low );
	}
}

/** Moves the lean on: a spring toward where the weight of the pile wants it. */
function updateLean( run ) {
	const { lean } = run;
	let moment = 0;
	let mass = 0;
	if ( ! run.ended ) {
		for ( const cat of run.cats ) {
			// A cat in mid air, on its way off, no longer weighs on the tower.
			if ( cat.state === 'asleep' || ( cat.state === 'awake' && cat.body.touching.length ) ) {
				moment += cat.body.mass * cat.body.x;
				mass += cat.body.mass;
			}
		}
	}
	// How far the weight of the pile sits off the middle of the cushion.
	lean.off = mass ? moment / mass : 0;
	const tall = run.reach / 300;
	const full = clamp( run.reach / RULES.leanFullAt, 0, 1 );
	lean.rate = RULES.leanQuick + ( RULES.leanSlow - RULES.leanQuick ) * clamp( run.reach / RULES.leanSlowAt, 0, 1 );
	// A tall tower is never quite still: it breathes from side to side.
	const idle = RULES.leanIdle * tall * Math.sin( run.time * RULES.leanIdleRate );
	lean.target = lean.off * RULES.leanPerPixel * tall * ( 1 + ( run.reach / RULES.leanSoftAt ) ** 2 ) + run.gust * RULES.windLean * full + idle;
	lean.speed += ( lean.rate * lean.rate * ( lean.target - lean.angle ) - 2 * RULES.leanDamping * lean.rate * lean.speed ) * STEP;
	lean.angle += lean.speed * STEP;
}

/** The sideways pull the lean puts on a waking cat, in pixels per second squared. */
function slide( run ) {
	const { angle } = run.lean;
	const lean = Math.abs( angle );
	// As a share of gravity: nothing below leanDead, half at leanWarn, just
	// more than the grip between two cats at leanSlip, and a little more
	// again by leanTopple. A round cat rolls at any of it.
	const marks = [ [ RULES.leanDead, 0 ], [ RULES.leanWarn, 0.5 ], [ RULES.leanSlip, 0.92 ], [ RULES.leanTopple, 1.1 ] ];
	let part = lean >= RULES.leanTopple ? 1.1 : 0;
	for ( let index = 1; index < marks.length && ! part; index++ ) {
		const [ from, low ] = marks[ index - 1 ];
		const [ to, high ] = marks[ index ];
		if ( lean > from && lean <= to ) {
			part = low + ( ( high - low ) * ( lean - from ) ) / ( to - from );
		}
	}
	return Math.sign( angle ) * part * RULES.gravity + run.gust * 80;
}

function react( run ) {
	let top = 0;
	let reach = FIELD.cushionHeight;
	for ( const cat of run.cats ) {
		const { body } = cat;
		if ( ! body ) {
			continue;
		}
		if ( cat.state === 'fall' && body.touching.length ) {
			land( run, cat );
		}
		if ( cat.state === 'awake' && body.asleep ) {
			cat.state = 'asleep';
			cat.sleptAt = run.step;
			if ( body.circle && ! flatten( run.world, body, CURLED.width, CURLED.height ) ) {
				// No room to curl up flat: it stays a ball, but a sleepy one that hardly rolls.
				body.drag = 40;
			}
			emit( run, 'sleep', { cat } );
		} else if ( cat.state === 'asleep' && ! body.asleep ) {
			cat.state = 'awake';
		}
		const down = body.touching.some( ( touch ) => touch.other === run.floor ) || body.y < FIELD.cushionHeight;
		const out = Math.abs( body.x ) > FIELD.half + 30;
		if ( cat.state === 'tumble' ) {
			// In the collapse a cat is done once it reaches the floor or the cushion.
			if ( down || out || body.y < 14 || body.touching.some( ( touch ) => touch.other === run.cushion ) ) {
				lose( run, cat, false );
			}
			continue;
		}
		if ( down || out ) {
			lose( run, cat );
			continue;
		}
		if ( onPile( cat ) ) {
			const tip = body.y + rise( body );
			reach = Math.max( reach, tip );
			if ( cat.state === 'asleep' ) {
				top = Math.max( top, tip - FIELD.cushionHeight );
			}
		}
	}
	if ( run.ended ) {
		return;
	}
	run.top = top;
	run.reach = reach;
	run.peak = Math.max( run.peak, top );

	const { angle } = run.lean;
	if ( Math.abs( angle ) > RULES.leanTopple && reach > 60 ) {
		collapse( run, 'lean' );
		return;
	}
	if ( Math.abs( angle ) > RULES.leanSlip ) {
		run.slipIn -= STEP;
		if ( run.slipIn <= 0 ) {
			run.slipIn = RULES.slipEvery;
			// The lean shakes the top sleeper awake, and it starts to slide.
			const [ cat ] = topCats( run, 1, ( other ) => other.state === 'asleep' );
			if ( cat ) {
				startle( run, cat, 0, 0 );
				emit( run, 'slip', { cat } );
			}
		}
	} else {
		run.slipIn = 0;
	}
}

function walkOff( run ) {
	for ( const cat of run.cats ) {
		const mover = cat.walk;
		if ( cat.state !== 'off' ) {
			continue;
		}
		const ground = Math.abs( mover.x ) < FIELD.cushionHalf ? FIELD.cushionHeight : 0;
		if ( mover.y > ground || mover.vy > 0 ) {
			mover.vy = Math.max( mover.vy - RULES.gravity * STEP, -MAX_FALL );
			mover.y += mover.vy * STEP;
			mover.x += mover.vx * STEP;
			mover.vx *= 0.97;
			if ( mover.y <= ground ) {
				mover.y = ground;
				mover.vy = 0;
				mover.vx = 0;
				if ( ! mover.landedAt ) {
					mover.landedAt = run.step;
					emit( run, 'feet', { cat } );
				}
			}
		} else if ( mover.wait > 0 ) {
			mover.wait -= STEP;
		} else {
			mover.walking = true;
		}
		if ( mover.walking ) {
			mover.x += mover.dir * mover.pace * STEP;
			if ( Math.abs( mover.x ) > FIELD.half + 70 ) {
				cat.state = 'gone';
			}
		}
	}
	if ( run.cats.some( ( cat ) => cat.state === 'gone' ) ) {
		run.cats = run.cats.filter( ( cat ) => cat.state !== 'gone' );
	}
}

/**
 * Moves the run on by one step of 1/60 of a second.
 *
 * @param {Object} run
 */
export function advance( run ) {
	run.step++;
	run.time = run.step * STEP;
	run.swing = ( run.swing + ( TURN / swingPeriod( run.peak ) ) * STEP ) % TURN;

	if ( run.wantDrop ) {
		run.wantDrop = false;
		if ( run.phase === 'swing' && run.hanger ) {
			release( run );
		}
	}
	if ( run.phase === 'rest' ) {
		run.restLeft -= STEP;
		if ( run.restLeft <= 0 ) {
			run.phase = 'swing';
			run.hanger = run.next;
			run.hanger.state = 'hang';
			run.next = deal( run );
			emit( run, 'ready', { cat: run.hanger } );
		}
	}

	// The yarn is hauled up as the tower grows, and let down more slowly.
	const want = Math.max( RULES.hangStart, run.reach + RULES.hangGap );
	run.hangY += clamp( want - run.hangY, -RULES.hangRate * 0.4 * STEP, RULES.hangRate * STEP );

	updateDisturbance( run );
	updateLean( run );

	const pull = run.ended ? 0 : slide( run );
	for ( const cat of run.cats ) {
		const { body } = cat;
		if ( ! body ) {
			continue;
		}
		if ( cat.state === 'fall' ) {
			cat.dropX += run.gust * RULES.windDrift * STEP;
			// The twist toward the cat below happens early in the fall.
			const turn = clamp( cat.steer, -RULES.steerMost * STEP * 4, RULES.steerMost * STEP * 4 );
			cat.dropX += turn;
			cat.steer -= turn;
			body.x = cat.dropX - cat.dropLean * body.y;
			body.vx = 0;
			body.spin = 0;
			body.angle = 0;
			body.push = 0;
		} else {
			body.push = cat.state === 'tumble' ? 0 : pull;
		}
	}

	stepWorld( run.world );
	react( run );
	walkOff( run );
}

/*
 * Helpers for testing. The game only calls these behind ?debug=1.
 */

/** Makes the cat waiting on the perch one of a given type. */
export function forceCat( run, type ) {
	if ( CATS[ type ] && run.next ) {
		run.next.type = type;
	}
}

/**
 * Stands a neat tower of sleeping cats up to at least a height in pixels
 * above the cushion, on top of whatever is there.
 *
 * @param {Object} run
 * @param {number} pixels
 * @param {number} offset How far off the middle to build it, to make it lean.
 */
export function buildTower( run, pixels, offset = 0 ) {
	let top = run.reach;
	while ( top - FIELD.cushionHeight < pixels && ! run.ended ) {
		const cat = deal( run );
		const spec = CATS[ cat.type ];
		const half = spec.shape === 'circle' ? spec.radius : spec.height / 2;
		cat.body = addBody( run.world, { ...spec, x: offset, y: top + half } );
		cat.body.cat = cat;
		settleNow( cat.body );
		cat.state = 'asleep';
		cat.landedAt = cat.sleptAt = -999;
		run.cats.push( cat );
		top += half * 2;
	}
	run.reach = top;
	run.top = top - FIELD.cushionHeight;
	run.peak = Math.max( run.peak, run.top );
	run.hangY = Math.max( RULES.hangStart, run.reach + RULES.hangGap );
}

/** Tips the tower over now. */
export function topple( run ) {
	collapse( run, 'lean' );
}

/**
 * A fingerprint of the whole run. Two runs with the same fingerprint are in
 * exactly the same state, to the last bit.
 *
 * @param {Object} run
 * @return {string}
 */
export function digest( run ) {
	const view = new DataView( new ArrayBuffer( 8 ) );
	let hash = 2166136261;
	const mix = ( value ) => {
		view.setFloat64( 0, value );
		for ( let index = 0; index < 8; index++ ) {
			hash = Math.imul( hash ^ view.getUint8( index ), 16777619 );
		}
	};
	[ run.step, run.swing, run.hangY, run.lean.angle, run.lean.speed, run.lives, run.peak, run.streak, run.cats.length ].forEach( mix );
	for ( const body of run.world.bodies ) {
		[ body.id, body.x, body.y, body.angle, body.vx, body.vy, body.spin, body.asleep ? 1 : 0 ].forEach( mix );
	}
	for ( const cat of run.cats ) {
		if ( cat.walk ) {
			[ cat.id, cat.walk.x, cat.walk.y ].forEach( mix );
		}
	}
	return ( hash >>> 0 ).toString( 16 ).padStart( 8, '0' );
}
