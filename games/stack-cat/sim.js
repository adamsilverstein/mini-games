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

import { FIELD, CATS, CURLED, COATS, OPENING, DEAL, RULES, swingPeriod, heightOf, brinkAimFor } from './rules.js';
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
		// How far the swing reaches now: narrow for the opening cats, then wider.
		swingReach: RULES.swingOpen,
		hangY: RULES.hangStart,
		restLeft: 0,
		wantDrop: false,
		// base is the slow lean the weight of the pile has settled into; angle rocks about it.
		lean: { angle: 0, speed: 0, target: 0, base: 0, rate: RULES.leanQuick, off: 0 },
		// Whether the lean warning is showing, and for how long it has been.
		warned: false,
		warnFor: 0,
		// The side the warning says the tower is going: 1, -1, or 0 when there is no warning.
		// warnFor counts only the time it has pointed this way.
		arrow: 0,
		calmFor: 0,
		// Until this time, more cats leaving are part of the same accident and cost nothing.
		graceUntil: 0,
		graceBy: 0,
		lastDropped: null,
		// The furthest the lean has got since the warning came on, and when Phew was last said.
		scarePeak: 0,
		lastPhewAt: -999,
		lastLandAt: -999,
		// The tower hanging at the point of going over: { side, wait, left, cat }.
		brink: null,
		brinks: 0,
		// Scares past leanSlip that settled without a brink.
		scares: 0,
		saves: 0,
		// The lean has been past leanSlip since the warning came on.
		scared: false,
		overFor: 0,
		// Landings still to come that will not rock the tower, after a streak.
		calmDrops: 0,
		// The cat that keeps its sparkle while a streak of perfect drops lives.
		sparkCat: null,
		// When the lean last shook a sleeper loose, and how long the warning had shown by then.
		lastSlipAt: -999,
		lastSlipLead: 0,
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
	return run.swingReach * Math.sin( run.swing );
}

/** How far the lean shifts something this high above the floor, in pixels. */
export function sway( run, y ) {
	return shift( run.lean.angle, run.reach, y );
}

/**
 * The same, for any lean and height of tower. Past leanSlip the top of the
 * tower bends over further than the rest, so the brink looks like one.
 */
function shift( angle, reach, y ) {
	const over = clamp( ( Math.abs( angle ) - RULES.leanSlip ) / ( RULES.leanTopple - RULES.leanSlip ), 0, 1 );
	// A tower taller than swayFull leans by the same distance at its top, not the
	// same angle, or its top would swing out of reach of the cat on the yarn.
	const scale = Math.min( 1, RULES.swayFull / Math.max( 1, reach ) );
	return scale * ( angle * Math.max( 0, y ) + angle * RULES.curl * over * Math.max( 0, y - reach * RULES.curlFrom ) );
}

/** The score: the best height reached, in points. */
export function height( run ) {
	return heightOf( run.peak );
}

/**
 * What would happen if the cat on the yarn were dropped now: the height of
 * the surface it would come down on, the cat it would land on, and, at the
 * brink, whether it would save the tower. The drawing shows this, and the
 * run keeps to it.
 *
 * @param {Object} run
 * @return {{surface: number, onto: ?number, saves: boolean}} onto is where the middle of the cat below is drawn.
 */
export function outlook( run ) {
	const { hanger } = run;
	if ( ! hanger ) {
		return { surface: 0, onto: null, saves: false };
	}
	const spec = CATS[ hanger.type ];
	const half = spec.shape === 'circle' ? spec.radius : spec.width / 2;
	const at = swingX( run );
	let surface = Math.abs( at ) < FIELD.cushionHalf + half - 1 ? FIELD.cushionHeight : 0;
	let onto = null;
	let room = 0;
	for ( const cat of run.cats ) {
		if ( ! onPile( cat ) ) {
			continue;
		}
		const { body } = cat;
		const wide = body.circle ? body.hw : Math.abs( Math.cos( body.angle ) ) * body.hw + Math.abs( Math.sin( body.angle ) ) * body.hh;
		const tip = body.y + rise( body );
		const x = body.x + sway( run, body.y );
		if ( Math.abs( x - at ) < wide + half - 1 && tip > surface ) {
			surface = tip;
			onto = x;
			room = wide;
		}
	}
	let saves = false;
	if ( run.brink && onto !== null ) {
		// Far enough to the high side for this kind of cat, and not so far out that it would not hold.
		const out = ( at - onto ) * -run.brink.side;
		const reach = hanger.type === 'long' ? RULES.clawReachLong : RULES.clawReach;
		saves = out >= brinkAimFor( hanger.type ) && out <= room + Math.min( half - 6, reach );
	}
	return { surface, onto, saves };
}

/** Asks for the cat to be dropped on the next step. Ignored unless one is on the yarn. */
export function drop( run ) {
	if ( run.phase === 'swing' && run.hanger ) {
		run.wantDrop = true;
	}
}

const emit = ( run, type, detail ) => run.events.push( { type, ...detail } );

/**
 * Where a body is and how big, as seen on the screen, for an event. Events
 * carry this because the body may be gone by the time the event is read.
 */
const spot = ( run, body ) => ( { x: body.x + sway( run, body.y ), y: body.y, hw: body.hw, hh: body.hh, mass: body.mass } );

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
function steerFor( run, cat ) {
	if ( cat.type === 'long' || run.brink ) {
		// A long cat goes exactly where it is put: it is the one for laying across a lean. And at
		// the brink every cat does, so that what the landing bar promised is what happens.
		return 0;
	}
	let under = null;
	let high = -Infinity;
	let gap = 0;
	let room = 0;
	for ( const other of run.cats ) {
		if ( ! onPile( other ) ) {
			continue;
		}
		const below = other.body;
		const wide = below.circle ? below.hw : Math.abs( Math.cos( below.angle ) ) * below.hw + Math.abs( Math.sin( below.angle ) ) * below.hh;
		const tip = below.y + rise( below );
		// Where the falling cat will be when it gets down to this one: the tower leans, so its line slants.
		const x = cat.dropX - shift( cat.dropLean, cat.dropReach, tip );
		if ( Math.abs( below.x - x ) <= wide + 3 && tip > high ) {
			under = below;
			high = tip;
			gap = below.x - x;
			room = wide;
		}
	}
	if ( ! under ) {
		return 0;
	}
	const leaning = run.arrow;
	if ( run.warned && gap * leaning > 0 ) {
		// A drop on the high side of a leaning tower is where the arrows point, so it is left
		// alone, unless it is nearly off the edge: then it is drawn back to a safe spot there.
		const safe = room * RULES.steerHigh;
		const past = Math.abs( gap ) - safe;
		return past > 0 ? clamp( leaning * past * RULES.steerShare, -RULES.steerMost, RULES.steerMost ) : 0;
	}
	return clamp( gap * RULES.steerShare, -RULES.steerMost, RULES.steerMost );
}

function release( run, startled = false ) {
	const cat = run.hanger;
	// Whether the landing bar was promising a save when the player tapped.
	cat.promised = ! startled && outlook( run ).saves;
	run.hanger = null;
	cat.dropX = swingX( run );
	// The lean at the moment of the tap; the fall is straight in the tower as it stood then.
	cat.dropLean = run.lean.angle;
	cat.dropReach = run.reach;
	cat.state = 'fall';
	cat.droppedAt = run.step;
	cat.body = addBody( run.world, { ...CATS[ cat.type ], x: cat.dropX - sway( run, run.hangY ), y: run.hangY } );
	cat.body.cat = cat;
	// Only a chonk lands hard enough to wake the cat it lands on, and tip a weak top.
	cat.body.gentle = cat.type !== 'chonk' && ! startled;
	cat.steer = startled ? 0 : steerFor( run, cat );
	run.cats.push( cat );
	if ( startled ) {
		return;
	}
	if ( run.brink && run.brink.wait <= 0 && ! run.brink.cat ) {
		// This is the cat that decides it.
		run.brink.cat = cat;
	}
	run.falling = cat;
	run.lastDropped = cat;
	run.phase = 'fall';
	run.drops++;
	emit( run, 'drop', { cat, deciding: run.brink?.cat === cat, promised: cat.promised } );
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

function land( run, cat, support ) {
	const { body } = cat;
	if ( support === run.cushion && run.reach - FIELD.cushionHeight > RULES.strayTall ) {
		// On the cushion beside a tower already a few cats tall: too far from it. It leaves at
		// once, so the miss and its cost are seen together. A cat that lands on other cats never does.
		lose( run, cat, true, true );
		return;
	}
	cat.state = 'awake';
	cat.landedAt = run.step;
	run.lastLandAt = run.step;
	const onCushion = support === run.cushion;
	const off = body.x - support.x;
	const { lean } = run;
	// The side the arrows point to, and whether this cat has gone there.
	const high = -run.arrow;
	// Judged as the player sees it: the tower is drawn leaning, so a cat that looks
	// square on the one below is, in the tower's own frame, a little to the high side.
	const seen = off + sway( run, body.y ) - sway( run, support.y );
	const onHigh = run.warned && seen * high > 0.5;
	cat.perfect = Math.abs( off ) <= RULES.perfect;

	// A cat that has only just caught the edge hangs on by its claws and scrambles up.
	const holds = body.touching.filter( ( touch ) => touch.ny > 0.3 ).length;
	if ( ! onCushion && holds === 1 ) {
		const wide = support.circle ? support.hw : Math.abs( Math.cos( support.angle ) ) * support.hw + Math.abs( Math.sin( support.angle ) ) * support.hh;
		const past = Math.abs( off ) - wide;
		// A long cat may hang half of itself over the edge, and only pulls back to where it balances.
		const reach = cat.type === 'long' ? RULES.clawReachLong : RULES.clawReach;
		const grip = cat.type === 'long' ? 0 : RULES.clawGrip;
		// Not if another cat is in the way of the climb: it would hang there and then fall, which is worse than falling.
		const blocked = body.touching.some( ( touch ) => Math.abs( touch.ny ) <= 0.3 && touch.nx * Math.sign( off ) > 0.5 );
		// And only onto a sleeping cat lying level, which is something to hold on to.
		const firm = support.asleep && ! support.circle && Math.abs( Math.sin( support.angle * 2 ) ) < 0.2;
		// A chonk is too heavy to haul itself up, and wakes whatever it lands on.
		if ( past > -grip && past <= reach && ! blocked && firm && cat.type !== 'chonk' ) {
			body.angle = 0;
			body.spin = 0;
			cat.scramble = { to: support.x + Math.sign( off ) * ( wide - grip - 1 ), left: 0.6, floor: support.y + rise( support ) - 6, angle: 0 };
			emit( run, 'scramble', { cat, at: spot( run, body ) } );
		}
	}

	let steady = false;
	if ( cat.perfect ) {
		steady = true;
		run.streak++;
		run.perfects++;
		run.sparkCat = cat;
		if ( run.streak % RULES.healEvery === 0 ) {
			if ( run.lives < RULES.lives ) {
				run.lives++;
				emit( run, 'heal', { lives: run.lives, at: spot( run, body ) } );
			} else {
				// Nothing to give back, so the streak steadies the tower for the next cats.
				run.calmDrops = RULES.calmDrops;
				emit( run, 'calm', { at: spot( run, body ) } );
			}
		}
	} else {
		run.streak = 0;
		run.sparkCat = null;
		if ( run.calmDrops > 0 ) {
			run.calmDrops--;
			steady = true;
		} else if ( cat.type === 'chonk' && Math.abs( off ) <= RULES.chonkCalm ) {
			// A chonk set down square settles everything under it.
			steady = true;
		} else if ( ! onCushion && cat.type !== 'kitten' ) {
			// A landing off the middle sets the tower rocking, more for a heavy cat high up. A kitten is too light to.
			const kick = RULES.leanKick * body.mass * ( off / 10 ) * ( body.y / 300 );
			lean.speed += clamp( kick, -RULES.leanKickMost, RULES.leanKickMost ) * lean.rate;
		}
	}
	if ( steady ) {
		lean.speed *= RULES.calm;
	}
	if ( onHigh && ! run.brink ) {
		// A cat set down where the arrows point pulls the tower back at once, a little.
		const ease = Math.min( Math.abs( lean.base ), RULES.highEase );
		lean.base -= Math.sign( lean.base ) * ease;
		lean.speed += high * ease * lean.rate;
	}
	if ( cat.type === 'long' && onHigh && ! run.brink ) {
		// A long cat laid across the lean takes it down a level.
		const ease = Math.min( Math.abs( lean.base ), RULES.longRescue );
		lean.base -= Math.sign( lean.base ) * ease;
		lean.speed += high * ease * lean.rate;
		emit( run, 'rescue', { cat, at: spot( run, body ) } );
	}
	emit( run, 'land', { cat, perfect: cat.perfect, streak: run.streak, off, at: spot( run, body ) } );
	if ( run.brink?.cat === cat ) {
		// The bar's promise at the moment of the tap is kept, whichever way.
		if ( cat.promised ) {
			saveBrink( run, cat );
		} else {
			collapse( run, 'lean' );
			return;
		}
	}
	settleTurn( run, cat );
}

/**
 * The tower has reached the point of going over. It hangs there until the
 * next cat the player drops has landed, or brinkHold seconds if they wait.
 */
function startBrink( run ) {
	run.brink = {
		side: Math.sign( run.lean.angle ),
		// The deciding cat must be dropped after this long, so there is always a full turn to answer
		// the warning. Only time the warning has pointed this way counts.
		wait: Math.max( 0, RULES.brinkAfter - ( run.arrow === Math.sign( run.lean.angle ) ? run.warnFor : 0 ) ),
		left: RULES.brinkHold,
		cat: null,
	};
	run.warned = true;
	if ( run.arrow !== run.brink.side ) {
		run.arrow = run.brink.side;
		run.warnFor = 0;
	}
	run.scared = true;
	run.brinks++;
	emit( run, 'brink', { side: run.brink.side } );
}

/** The cat went on the high side: the tower rocks back with a big swing. */
function saveBrink( run, cat ) {
	const { side } = run.brink;
	const { lean } = run;
	run.brink = null;
	run.saves++;
	run.scared = false;
	lean.base *= RULES.brinkEase;
	lean.angle = side * RULES.leanTopple * 0.97;
	lean.speed = -side * RULES.brinkSwing * lean.rate;
	emit( run, 'saved', { cat, at: spot( run, cat.body ) } );
}

/**
 * A cat has left the pile. It lands on its feet and walks off.
 *
 * Cats that go within fallGrace seconds of one another are one accident and
 * cost one life between them, so a single slip can never end a run.
 *
 * @param {Object}  run
 * @param {Object}  cat
 * @param {boolean} counted False in the collapse, when nothing is counted any more.
 * @param {boolean} stray   True for a cat that settled off the tower and is hopping down.
 */
function lose( run, cat, counted = true, stray = false ) {
	const { body } = cat;
	const at = spot( run, body );
	removeBody( run.world, body );
	cat.body = null;
	cat.state = 'off';
	// Away from the pile; in the collapse some go the other way.
	let dir = body.x < 0 ? -1 : 1;
	if ( ! counted && run.random() < 0.35 ) {
		dir = -dir;
	}
	cat.walk = {
		x: at.x,
		y: Math.max( 0, body.y - body.hh ),
		vx: stray ? 0 : body.vx,
		vy: stray ? 0 : body.vy,
		dir,
		// Each sets off in its own time and at its own pace.
		// A stray looks up at the tower for a moment first.
		wait: stray ? 0.7 : 0.1 + run.random() * ( counted ? 0.9 : 0.5 ),
		stray,
		pace: 22 + run.random() * 20,
		landedAt: 0,
		walking: false,
		// A cat lost in play floats down with its legs out, slowly enough to be watched.
		slow: counted,
	};
	if ( ! counted || run.ended ) {
		return;
	}
	run.streak = 0;
	run.sparkCat = null;
	// The player's own drop going astray always costs its life. Only cats it, or the lean,
	// or a disturbance knocks loose along with the first are part of the same accident.
	const fresh = ! cat.sleptAt;
	// One drop is one accident too: if this drop knocked a sleeper off and now falls itself, that is one life.
	// And while the tower hangs at the brink nothing costs a life: the brink is the consequence,
	// and the run must not end any other way before the cat that decides it has landed.
	const atBrink = Boolean( run.brink );
	const spared = ( run.time < run.graceUntil && ( ! fresh || run.graceBy === cat.id ) ) || atBrink;
	if ( ! spared ) {
		run.lives--;
		run.fallen++;
		run.graceUntil = run.time + RULES.fallGrace;
		// The drop this accident belongs to: the cat itself, or the one just dropped that knocked it off.
		run.graceBy = fresh ? cat.id : run.lastDropped?.id ?? 0;
	}
	emit( run, 'fall', {
		cat,
		at,
		lives: run.lives,
		spared,
		stray,
		// For the checks: what led to it.
		// fresh: it had never settled, so it is the player's own drop going astray.
		fresh,
		atBrink,
		// The cat most recently dropped, which may be what knocked this one off.
		dropId: run.lastDropped?.id ?? 0,
		sinceSlip: run.time - run.lastSlipAt,
		slipLead: run.lastSlipLead,
		sinceLanding: ( run.step - run.lastLandAt ) * STEP,
		warnFor: run.warnFor,
		disturbed: run.disturb?.hit ? run.disturb.kind : '',
	} );
	settleTurn( run, cat );
	if ( run.lives <= 0 ) {
		collapse( run, 'falls' );
	} else if ( run.brink?.cat === cat ) {
		// The cat that was to save the tower missed it.
		collapse( run, 'lean' );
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
	// One cat on the cushion is not bothered. It stays, and yawns.
	const calm = run.cats
		// Sleepers keep no record of touching the ground, so this goes by where they are.
		.filter( ( cat ) => cat.body && cat !== run.cats[ run.cats.length - 1 ] && cat.body.y - rise( cat.body ) < FIELD.cushionHeight + 1.5 && Math.abs( cat.body.x ) < FIELD.cushionHalf - 8 )
		.sort( ( a, b ) => Math.abs( a.body.x ) - Math.abs( b.body.x ) || a.id - b.id )[ 0 ];
	if ( calm ) {
		calm.stays = true;
		calm.body.vx = 0;
		calm.body.vy = 0;
		calm.body.spin = 0;
	}
	run.brink = null;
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
	if ( run.ended || run.brink ) {
		// Nothing else happens while the tower hangs at the brink.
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
		// The cats it startles, for the drawing.
		let startled = [];
		if ( active.kind === 'mouse' ) {
			// The top cats wake and pounce a little toward the mouse.
			startled = topCats( run, 3 );
			startled.forEach( ( cat ) => startle( run, cat, active.side * 14, 45 ) );
			lean.speed += active.side * 0.012 * lean.rate * full;
		} else if ( active.kind === 'bark' ) {
			// Every cat flinches; the top ones jump.
			startled = topCats( run, 5 );
			startled.forEach( ( cat ) => startle( run, cat, 0, 60 ) );
			run.flinchAt = run.step;
			lean.speed += ( run.random() < 0.5 ? -1 : 1 ) * 0.02 * lean.rate * full;
		}
		emit( run, 'hit', { kind: active.kind, side: active.side, startled: startled.map( ( cat ) => spot( run, cat.body ) ) } );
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
		// The top of the tower counts for most: each cat down counts for less
		// than the one above. So the lean follows where the top has wandered,
		// and the next cat or two can pull it back.
		const pile = run.cats
			// A cat in mid air, on its way off, no longer weighs on the tower.
			.filter( ( cat ) => cat.state === 'asleep' || ( cat.state === 'awake' && cat.body.touching.length ) )
			.sort( ( a, b ) => b.body.y - a.body.y || a.id - b.id );
		let share = 1;
		for ( const { body } of pile ) {
			moment += share * body.mass * body.x;
			mass += share * body.mass;
			share *= RULES.leanFade;
		}
	}
	// How far the weight of the top of the pile sits off the middle of the cushion.
	lean.off = mass ? moment / mass : 0;
	const tall = run.reach / 300;
	const full = clamp( run.reach / RULES.leanFullAt, 0, 1 );
	lean.rate = RULES.leanQuick + ( RULES.leanSlow - RULES.leanQuick ) * clamp( run.reach / RULES.leanSlowAt, 0, 1 );
	// The weight tips the tower slowly, over seconds, so the player sees it coming.
	const settled = lean.off * RULES.leanPerPixel * tall * ( 1 + ( run.reach / RULES.leanSoftAt ) ** 2 );
	lean.base += ( ( settled - lean.base ) * STEP ) / RULES.leanCreep;
	// A tall tower is never quite still: it breathes from side to side.
	// Even a tower of five cats sways a little, harmlessly, so the lean is met early.
	const early = RULES.leanEarly * clamp( ( run.reach - 45 ) / 30, 0, 1 );
	const idle = ( RULES.leanIdle * tall + early ) * Math.sin( run.time * RULES.leanIdleRate );
	lean.target = lean.base + run.gust * RULES.windLean * full + idle;
	if ( run.brink ) {
		// Hanging at the brink: it neither goes nor comes back until the next cat decides.
		lean.angle = run.brink.side * RULES.leanTopple;
		lean.speed = 0;
		run.warnFor += STEP;
		return;
	}
	lean.speed += ( lean.rate * lean.rate * ( lean.target - lean.angle ) - 2 * RULES.leanDamping * lean.rate * lean.speed ) * STEP;
	lean.angle += lean.speed * STEP;

	// The warning comes on once the lean has held past leanWarn for a moment,
	// so it does not flicker, and stays on until the tower has been calm for a moment.
	const size = Math.abs( lean.angle );
	if ( run.ended ) {
		run.warned = false;
		run.scared = false;
	} else if ( size >= RULES.leanWarn ) {
		run.overFor += STEP;
		run.calmFor = 0;
		if ( run.overFor >= RULES.warnHold ) {
			run.warned = true;
		}
		if ( run.warned && size > RULES.leanSlip ) {
			run.scared = true;
		}
		run.scarePeak = Math.max( run.scarePeak, size );
	} else {
		run.overFor = 0;
		if ( size < RULES.leanDead ) {
			run.calmFor += STEP;
			if ( run.calmFor > 0.5 && run.warned ) {
				run.warned = false;
				if ( run.scared ) {
					// A scare past leanSlip has settled.
					run.scared = false;
					run.scares++;
					// Said only for a close one, and not too often.
					if ( run.scarePeak >= RULES.phewLean && run.time - run.lastPhewAt >= RULES.phewEvery ) {
						run.lastPhewAt = run.time;
						const [ top ] = topCats( run, 1 );
						emit( run, 'phew', { at: top ? spot( run, top.body ) : { x: 0, y: run.reach, hw: 0, hh: 0, mass: 0 } } );
					}
				}
			}
		}
	}
	// The arrow goes by the settled lean, which is where the next cat is needed, and only
	// changes sides once the settled lean is clearly the other way. It never flips mid-swing.
	if ( ! run.warned ) {
		run.arrow = 0;
		run.warnFor = 0;
		run.scarePeak = 0;
	} else {
		const settled = Math.abs( lean.base ) > RULES.arrowHold ? Math.sign( lean.base ) : run.arrow || Math.sign( lean.angle );
		if ( settled !== run.arrow ) {
			run.arrow = settled;
			run.warnFor = 0;
		}
		run.warnFor += STEP;
	}
}

/** The sideways pull the lean puts on a waking cat, in pixels per second squared. */
function slide( run ) {
	const { angle } = run.lean;
	const lean = Math.abs( angle );
	// As a share of gravity: nothing below leanDead, next to nothing until
	// half way to leanSlip, enough to roll a round cat soon after that, and
	// never near the grip between two cats. So a cat put down on a leaning
	// tower stays, and the player can use it to pull the tower back.
	const middle = ( RULES.leanWarn + RULES.leanSlip ) / 2;
	const marks = [ [ RULES.leanDead, 0 ], [ RULES.leanWarn, 0.02 ], [ middle, 0.06 ], [ RULES.leanSlip, 0.3 ], [ RULES.leanTopple, 0.45 ] ];
	let part = lean >= RULES.leanTopple ? 0.45 : 0;
	for ( let index = 1; index < marks.length && ! part; index++ ) {
		const [ from, low ] = marks[ index - 1 ];
		const [ to, high ] = marks[ index ];
		if ( lean > from && lean <= to ) {
			part = low + ( ( high - low ) * ( lean - from ) ) / ( to - from );
		}
	}
	// Nothing slides until the warning has been showing for warnLead seconds; then it comes on over half a second.
	// And only toward the side the warning has been pointing.
	const ready = Math.sign( angle ) === run.arrow ? clamp( ( run.warnFor - RULES.warnLead ) / 0.5, 0, 1 ) : 0;
	return Math.sign( angle ) * part * ready * RULES.gravity + run.gust * 80;
}

function react( run ) {
	let top = 0;
	let reach = FIELD.cushionHeight;
	for ( const cat of run.cats ) {
		const { body } = cat;
		if ( ! body ) {
			continue;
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
		if ( cat.state === 'fall' ) {
			// It has landed once something holds it up. A touch on the side only knocks it loose.
			const under = body.touching.reduce( ( best, touch ) => ( ! best || touch.ny > best.ny ? touch : best ), null );
			// Every drop must end. A cat that has fallen asleep, or been coming down too long, is down.
			const over = body.asleep || ( run.step - cat.droppedAt ) * STEP > RULES.fallLimit;
			if ( under && under.ny > 0.3 ) {
				land( run, cat, under.other );
			} else if ( under || over ) {
				cat.loose = true;

				// Wedged between two cats with nothing under it, and going nowhere: that is where it has landed.
				cat.wedged = Math.hypot( body.vx, body.vy ) < 5 ? ( cat.wedged || 0 ) + STEP : 0;
				if ( cat.wedged > 0.3 || over ) {
					const held = under?.other ?? body.rests[ 0 ]?.other;
					if ( held ) {
						land( run, cat, held );
					} else {
						lose( run, cat );
						continue;
					}
				}
			}
			if ( ! cat.body ) {
				// It landed on the cushion beside the tower, and has left.
				continue;
			}
		}
		if ( cat.state === 'awake' && body.asleep ) {
			const first = ! cat.sleptAt;
			cat.slipping = false;
			body.gentle = false;
			cat.state = 'asleep';
			cat.sleptAt = run.step;
			// A dropped cat that ends up on the cushion beside a tower a few cats tall has missed it, and leaves.
			const above = run.cats.some( ( other ) => other.body && other.body.rests.some( ( rest ) => rest.other === body ) ) || body.touching.some( ( touch ) => touch.ny < -0.2 );
			const onCushionOnly = body.touching.some( ( touch ) => touch.ny > 0.2 ) && body.touching.every( ( touch ) => touch.ny <= 0.2 || touch.other === run.cushion );
			if ( first && ! above && onCushionOnly && run.reach - FIELD.cushionHeight > RULES.strayTall ) {
				lose( run, cat, true, true );
				continue;
			}
			if ( body.circle && ! flatten( run.world, body, CURLED.width, CURLED.height ) ) {
				// No room to curl up flat: it stays a ball, but a sleepy one that hardly rolls.
				body.drag = 40;
			}
			emit( run, 'sleep', { cat } );
		} else if ( cat.state === 'asleep' && ! body.asleep ) {
			cat.state = 'awake';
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
	const ready = run.warnFor >= RULES.warnLead && Math.sign( angle ) === run.arrow;
	if ( run.brink ) {
		const { brink } = run;
		if ( brink.wait > 0 ) {
			brink.wait -= STEP;
		} else if ( ! brink.cat && run.phase === 'swing' ) {
			// The player is waiting. The tower will not.
			brink.left -= STEP;
			if ( brink.left <= 0 ) {
				collapse( run, 'lean' );
			}
		}
		return;
	}
	if ( Math.abs( angle ) >= RULES.leanTopple && reach > 60 ) {
		startBrink( run );
		return;
	}
	if ( Math.abs( angle ) > RULES.leanSlip && ready ) {
		// A lean held past leanSlip for slipAfter seconds shakes the top sleeper loose, and it starts to slide.
		run.slipIn += STEP;
		if ( run.slipIn >= RULES.slipAfter ) {
			run.slipIn -= RULES.slipEvery;
			const [ cat ] = topCats( run, 1, ( other ) => other.state === 'asleep' );
			if ( cat ) {
				startle( run, cat, 0, 0 );
				cat.slipping = true;
				run.lastSlipAt = run.time;
				run.lastSlipLead = run.warnFor;
				emit( run, 'slip', { cat, at: spot( run, cat.body ) } );
			}
		}
	} else {
		run.slipIn = Math.max( 0, run.slipIn - STEP );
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
			mover.vy = Math.max( mover.vy - RULES.gravity * STEP, mover.slow ? -RULES.floatDown : -MAX_FALL );
			mover.y += mover.vy * STEP;
			mover.x += mover.vx * STEP;
			mover.vx *= 0.97;
			if ( mover.y <= ground ) {
				mover.y = ground;
				mover.vy = 0;
				mover.vx = 0;
				if ( ! mover.landedAt ) {
					mover.landedAt = run.step;
					emit( run, 'feet', { cat, at: { x: mover.x, y: mover.y } } );
				}
			}
		} else if ( mover.wait > 0 ) {
			mover.wait -= STEP;
		} else if ( ! cat.stays ) {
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
	// A tap drops the cat from where it was when the player tapped, before the swing moves on,
	// so what the drop line showed at that moment is what happens.
	if ( run.wantDrop ) {
		run.wantDrop = false;
		if ( run.phase === 'swing' && run.hanger ) {
			release( run );
		}
	}
	run.swing = ( run.swing + ( TURN / swingPeriod( run.peak ) ) * STEP ) % TURN;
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

	// The swing opens out once the first cats are down.
	const reachWanted = run.drops < RULES.openDrops ? RULES.swingOpen : RULES.swingReach;
	run.swingReach += clamp( reachWanted - run.swingReach, -RULES.swingOpenRate * STEP, RULES.swingOpenRate * STEP );

	// The yarn is hauled up as the tower grows, and let down more slowly.
	const want = Math.max( RULES.hangStart, run.reach + RULES.hangGap );
	run.hangY += clamp( want - run.hangY, -RULES.hangRate * 0.4 * STEP, RULES.hangRate * STEP );

	updateDisturbance( run );
	updateLean( run );

	// While the tower hangs at the brink nothing slides or rolls: the brink is the consequence.
	const pull = run.ended || run.brink ? 0 : slide( run );
	for ( const cat of run.cats ) {
		const { body } = cat;
		if ( ! body ) {
			continue;
		}
		if ( cat.state === 'fall' && ! cat.loose ) {
			cat.dropX += run.gust * RULES.windDrift * STEP;
			// The twist toward the cat below happens early in the fall.
			const turn = clamp( cat.steer, -RULES.steerMost * STEP * 4, RULES.steerMost * STEP * 4 );
			cat.dropX += turn;
			cat.steer -= turn;
			body.x = cat.dropX - shift( cat.dropLean, cat.dropReach, body.y );
			body.vx = 0;
			body.spin = 0;
			body.angle = 0;
			body.push = 0;
		} else {
			if ( ! cat.sleptAt && body.touching.some( ( touch ) => Math.abs( touch.ny ) <= 0.3 && touch.depth > RULES.squeeze && ! touch.other.fixed ) ) {
				// It has dropped into a gap too narrow for it, faster than the gap could stop it.
				// It wriggles back up until it sits on the cats either side.
				body.y += 1.5;
				body.vy = 0;
				body.vx = 0;
				body.still = 0;
			}
			if ( cat.scramble && cat.state === 'awake' ) {
				// Hauling itself up onto the cat below, paw over paw.
				const { scramble } = cat;
				const gap = scramble.to - body.x;
				// It is given a speed, not moved, so the pile pushes back if there is no room.
				body.vx = Math.abs( gap ) > 0.5 ? Math.sign( gap ) * RULES.clawPace : 0;
				// It holds itself level as it goes, so a cat that starts a scramble makes it.
				body.spin = 0;
				body.angle = scramble.angle;
				body.vy = Math.max( body.vy, 0 );
				body.still = 0;
				scramble.left -= STEP;
				// If it has slipped down beside the cat it was climbing, it has lost its hold.
				if ( scramble.left <= 0 || Math.abs( gap ) <= 0.5 || body.y - rise( body ) < scramble.floor ) {
					cat.scramble = null;
				}
			}
			body.push = cat.state === 'tumble' ? 0 : pull;
			// The one cat the lean has shaken loose slides for as long as the lean is past leanSlip.
			if ( cat.slipping && cat.state === 'awake' && ! run.brink && Math.abs( run.lean.angle ) > RULES.leanSlip ) {
				body.push = Math.sign( run.lean.angle ) * 1.05 * RULES.gravity;
			}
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
	[ run.step, run.swing, run.swingReach, run.hangY, run.lean.angle, run.lean.speed, run.lean.base, run.warnFor, run.graceUntil, run.lives, run.peak, run.streak, run.cats.length, run.brinks, run.saves, run.calmDrops ].forEach( mix );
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
