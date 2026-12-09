/**
 * Kite day: the weather and the traffic of one afternoon, laid out from a
 * seed before anyone flies it. The wind, its gusts and lulls, the birds,
 * the storm clouds and the rival kites are all here, each a plain function
 * of the time, so the check can look at every one of them and a failing
 * day can be flown again. The rings are not here: they come to wherever
 * the kite is, so sim.js deals those.
 *
 * Nothing here touches the page.
 */

import { DAY, WORLD, WIND, BIRD, STORM, RIVAL, RING, GENTLE_DAY, phaseAt, rng, clamp, between, smooth } from './rules.js';

// Set by the check, to see that it notices: see tools/check-fair.mjs.
export const PLAN = { dice: false, warn: 1, early: false, crowd: false, script: false, noLull: false, still: false, stormy: false };

/** Whether a moment is too near a change of part for anything new to begin. */
const hushed = ( time, before = 0 ) =>
	! PLAN.crowd && DAY.phases.slice( 1 ).some( ( phase ) => time > phase.from - DAY.quiet - before && time < phase.from + DAY.quiet );

/**
 * @param {number} seed
 * @param {Object} options
 * @param {boolean} options.gentle A first day: the afternoon leans less hard in its first part.
 * @return {Object} The afternoon: { seed, wind: { keys, gusts, lulls, waves }, birds, storms, rivals }.
 */
export function createPlan( seed, { gentle = false } = {} ) {
	const stream = ( name ) => rng( PLAN.dice ? Math.floor( Math.random() * 1e9 ) : ( seed * 7919 + name * 104729 ) >>> 0 );
	const fixed = PLAN.script ? 1 : seed;
	const script = ( name ) => rng( ( fixed * 7919 + name * 104729 ) >>> 0 );

	// The lulls first: everything else keeps out of their way.
	let roll = PLAN.script ? script( 1 ) : stream( 1 );
	const lulls = PLAN.noLull ? [] : WIND.lull.windows.map( ( window, index ) => {
		const at = PLAN.early ? 6 + window[ 0 ] / 20 : between( roll(), window );
		const warn = WIND.lull.warn * PLAN.warn;
		// The last lull of the day is a short one: sunset has little enough time for rings as it is.
		const length = between( roll(), WIND.lull.length ) * ( index === WIND.lull.windows.length - 1 ? WIND.lull.last : 1 );
		return { at, warn, start: at + warn, length, end: at + warn + length };
	} );
	const lulled = ( from, to, before = 1, after = 1.5 ) => lulls.some( ( lull ) => from < lull.end + after && to > lull.at - before );

	// The wind the afternoon leans on, which changes sides more often as the day goes on.
	roll = PLAN.script ? script( 2 ) : stream( 2 );
	const keys = [];
	let side = roll() < 0.5 ? -1 : 1;
	keys.push( { at: 0, value: side * between( roll(), [ 0.2, 0.4 ] ) * ( gentle ? GENTLE_DAY.share : 1 ) } );
	for ( let time = DAY.phases[ 1 ].from + 2; time < DAY.length; ) {
		side = -side;
		const late = phaseAt( time ) === 2;
		keys.push( { at: time, value: side * between( roll(), late ? [ 0.45, 0.8 ] : [ 0.35, 0.6 ] ) } );
		time += between( roll(), late ? [ 8, 12 ] : [ 12, 18 ] );
	}
	const waves = [ 1.1, 2.3, 3.7 ].map( ( pace ) => ( { pace, shift: roll() * Math.PI * 2 } ) );

	// Gusts, more of them and stronger as the day goes on.
	roll = PLAN.script ? script( 3 ) : stream( 3 );
	const gusts = [];
	let turn = roll() < 0.5 ? -1 : 1;
	for ( let time = ( PLAN.early ? 2 : WIND.gust.first ) + roll() * 5; time < DAY.length - 8; ) {
		const phase = phaseAt( time );
		const speed = WIND.gust.speed[ phase ];
		const blow = between( roll(), WIND.gust.blow[ phase ] );
		const warn = WIND.gust.warn * PLAN.warn;
		const over = time + warn + ( WORLD.width + 2 * WIND.gust.lead + speed * blow ) / speed;
		if ( hushed( time, warn ) || lulled( time, over ) ) {
			time += 1.5;
			continue;
		}
		turn = roll() < 0.62 ? -turn : turn;
		gusts.push( { id: gusts.length, at: time, warn, dir: turn, strength: between( roll(), WIND.gust.strength[ phase ] ), speed, blow, over } );
		time += between( roll(), WIND.gust.every[ phase ] );
	}

	// Birds, one at a time and then in twos and threes.
	roll = PLAN.script ? script( 4 ) : stream( 4 );
	const birds = [];
	// None set off so late that they would still be about when the last light comes: the birds have gone home by then.
	for ( let time = ( PLAN.early ? 1 : BIRD.first ) + roll() * 4; time < RING.finale.at - 5; ) {
		const phase = phaseAt( time );
		const speed = between( roll(), BIRD.speed[ phase ] );
		const warn = BIRD.warn * PLAN.warn;
		const enter = time + warn;
		const count = roll() < BIRD.flock[ phase ] ? ( roll() < 0.5 ? 2 : 3 ) : 1;
		const exit = enter + ( WORLD.width + 16 + BIRD.spread.x ) / speed;
		const room = count > 1 ? BIRD.spread.y : 0;
		const y = BIRD.top + room + ( BIRD.bottom - BIRD.top - 2 * room ) * roll();
		const dir = roll() < 0.5 ? -1 : 1;
		const lean = roll() < 0.5 ? -1 : 1;
		if ( hushed( time, warn ) || ( ! PLAN.crowd && lulled( time, exit, 1, 1 ) ) ) {
			time += 1.2;
			continue;
		}
		const each = [ { back: 0, y } ];
		if ( count > 1 ) {
			each.push( { back: BIRD.spread.x, y: y + lean * BIRD.spread.y } );
		}
		if ( count > 2 ) {
			each.push( { back: BIRD.spread.x, y: y - lean * BIRD.spread.y } );
		}
		birds.push( { id: birds.length, at: time, warn, enter, exit, dir, speed, each } );
		time += between( roll(), BIRD.every[ phase ] );
	}

	// Storm clouds at sunset, and on some afternoons one comes early.
	roll = PLAN.script ? script( 5 ) : stream( 5 );
	const storms = [];
	const starts = [];
	if ( roll() < 0.4 ) {
		starts.push( 97 + roll() * 6 );
	}
	if ( PLAN.stormy ) {
		starts.push( 24, 62, 84 );
	}
	for ( let time = DAY.phases[ 2 ].from + DAY.quiet + 1 + roll() * 5; time < DAY.length - 14; time += between( roll(), [ 15, 21 ] ) ) {
		starts.push( time );
	}
	for ( const at of starts ) {
		const dir = roll() < 0.5 ? -1 : 1;
		const speed = between( roll(), STORM.speed );
		const y = between( roll(), [ STORM.top, STORM.bottom ] );
		const storm = { id: storms.length, at, dir, speed, y, exit: at + ( WORLD.width + STORM.width ) / speed, strikes: [] };
		const whole = at + STORM.width / speed;
		for ( let time = whole + STORM.settle + roll() * 1.5; ; ) {
			const warn = STORM.warn * PLAN.warn;
			const hit = time + warn;
			const x = stormX( storm, hit );
			// And the clouds hold their fire for the last light.
			if ( x < 16 || x > WORLD.width - 16 || hit + STORM.strike > RING.finale.at ) {
				break;
			}
			if ( hushed( time, warn ) || lulled( time, hit + STORM.strike, 0.5, 0.5 ) ) {
				time += 1;
				continue;
			}
			storm.strikes.push( { at: time, warn, hit, end: hit + STORM.strike, shift: Math.round( between( roll(), [ -12, 12 ] ) ) } );
			time += between( roll(), STORM.every );
		}
		storms.push( storm );
	}

	// A rival kite in the evening, and on some afternoons another at sunset from the other side.
	roll = PLAN.script ? script( 6 ) : stream( 6 );
	const rivals = [];
	const first = roll() < 0.5 ? -1 : 1;
	const visits = [ [ 82 + roll() * 12, first, between( roll(), RIVAL.stay ) ] ];
	// A second one is gone again before the last light.
	if ( roll() < 0.45 ) {
		visits.push( [ 138 + roll() * 5, -first, between( roll(), [ 7, 10 ] ) ] );
	}
	for ( const [ at, flank, stay ] of visits ) {
		const warn = RIVAL.warn * PLAN.warn;
		rivals.push( {
			id: rivals.length,
			warnAt: at - warn,
			at,
			side: flank,
			stay,
			end: at + RIVAL.enter * 2 + stay,
			pace: [ between( roll(), [ 0.3, 0.4 ] ), between( roll(), [ 0.26, 0.36 ] ) ],
			shift: [ roll() * Math.PI * 2, roll() * Math.PI * 2 ],
		} );
	}

	return { seed, wind: { keys, gusts, lulls, waves }, birds, storms, rivals };
}

/** @return {number} Where the middle of a storm cloud is, across. */
export function stormX( storm, time ) {
	const gone = storm.speed * ( time - storm.at ) - STORM.width / 2;
	return storm.dir > 0 ? gone : WORLD.width - gone;
}

/** @return {{x: number, y: number}} Where one bird of a flight is. */
export function birdAt( flight, bird, time ) {
	const gone = flight.speed * ( time - flight.enter ) - BIRD.radius - bird.back;
	return { x: flight.dir > 0 ? gone : WORLD.width - gone, y: bird.y };
}

/**
 * @return {?{x: number, y: number, anchor: {x: number, y: number}}} Where a
 * rival kite is and where its line is held, or null when it is not about.
 */
export function rivalAt( rival, time ) {
	const since = time - rival.at;
	if ( since < 0 || time > rival.end ) {
		return null;
	}
	const share = Math.min( smooth( since / RIVAL.enter ), smooth( ( rival.end - time ) / RIVAL.enter ) );
	const roamX = RIVAL.home.x + RIVAL.roam.x * Math.sin( rival.pace[ 0 ] * since + rival.shift[ 0 ] );
	const roamY = RIVAL.home.y + RIVAL.roam.y * Math.sin( rival.pace[ 1 ] * since + rival.shift[ 1 ] );
	const x = RIVAL.from.x + ( roamX - RIVAL.from.x ) * share;
	const y = RIVAL.from.y + ( roamY - RIVAL.from.y ) * share;
	const flip = ( across ) => ( rival.side > 0 ? across : WORLD.width - across );
	return { x: flip( x ), y, anchor: { x: flip( RIVAL.anchor.x ), y: RIVAL.anchor.y } };
}

/** How much of a gust there is at a place and a moment, 0 to 1, and where its front is. */
export function gustAt( gust, x, time ) {
	const gone = gust.speed * ( time - gust.at - gust.warn ) - WIND.gust.lead;
	const length = gust.speed * gust.blow;
	// How far behind the front this place is.
	const behind = gust.dir > 0 ? gone - x : x - ( WORLD.width - gone );
	if ( behind <= 0 || behind >= length ) {
		return 0;
	}
	return Math.min( smooth( behind / WIND.gust.soft ), smooth( ( length - behind ) / WIND.gust.soft ) );
}

/** @return {number} Where the front of a gust is, across; before it sets off it waits outside the sky. */
export function gustFront( gust, time ) {
	const gone = gust.speed * Math.max( 0, time - gust.at - gust.warn ) - WIND.gust.lead;
	return gust.dir > 0 ? gone : WORLD.width - gone;
}

/** @return {number} How much of the wind's lift a lull leaves at a moment: 1 when there is none. */
export function lullAt( wind, time ) {
	for ( const lull of wind.lulls ) {
		if ( time > lull.start - WIND.lull.ramp && time < lull.end + WIND.lull.ramp ) {
			const share = Math.min( smooth( ( time - lull.start + WIND.lull.ramp ) / WIND.lull.ramp ), smooth( ( lull.end + WIND.lull.ramp - time ) / WIND.lull.ramp ) );
			return 1 - ( 1 - WIND.lull.left ) * share;
		}
	}
	return 1;
}

/** @return {number} How much more of the wind there is at a height. */
export function aloft( y ) {
	const share = clamp( 1 - y / WORLD.height, 0, 1 );
	return WIND.low + ( WIND.high - WIND.low ) * share;
}

/**
 * The wind at a place and a moment.
 *
 * @param {Object} wind The plan's wind.
 * @param {number} x
 * @param {number} y
 * @param {number} time
 * @return {{x: number, lift: number, gust: number, lull: number}} Its push
 * sideways (about -2 to 2), its lift (1 on an ordinary day), how much of a
 * gust is here (signed, -1 to 1) and how much of the lift a lull leaves.
 */
export function windAt( wind, x, y, time ) {
	const { keys, gusts, waves } = wind;
	// The lean of the afternoon, eased over two and a half seconds at each change.
	let lean = keys[ 0 ].value;
	for ( let index = 1; index < keys.length && keys[ index ].at - 2.5 < time; index++ ) {
		lean += ( keys[ index ].value - lean ) * smooth( ( time - keys[ index ].at + 2.5 ) / 2.5 );
	}
	const high = clamp( 1 - y / WORLD.height, 0, 1 );
	const more = aloft( y );
	// How rough the air is: more as the day goes on, eased over each change of part, and much more higher up.
	let rough = WIND.rough[ 0 ];
	for ( let phase = 1; phase < 3; phase++ ) {
		rough += ( WIND.rough[ phase ] - WIND.rough[ phase - 1 ] ) * smooth( ( time - DAY.phases[ phase ].from ) / 4 );
	}
	const wander = PLAN.still ? 0 : rough * high ** 1.5 * ( 0.5 * Math.sin( waves[ 0 ].pace * time + waves[ 0 ].shift ) + 0.3 * Math.sin( waves[ 1 ].pace * time + waves[ 1 ].shift + x * 0.02 ) + 0.2 * Math.sin( waves[ 2 ].pace * time + waves[ 2 ].shift ) );
	let blown = 0;
	let lift = 1;
	for ( const gust of gusts ) {
		if ( time > gust.at + gust.warn && time < gust.over ) {
			const here = gustAt( gust, x, time );
			blown += gust.dir * gust.strength * here;
			lift += WIND.gust.lift * here;
		}
	}
	const lull = lullAt( wind, time );
	return { x: ( PLAN.still ? 0 : lean * more ) + wander + blown * more, lift: lift * lull, gust: blown, lull };
}

/**
 * What the sky is telling the player about the wind to come.
 *
 * @param {Object} wind
 * @param {number} time
 * @return {{gusts: Object[], lull: ?Object}} The gusts announced or blowing,
 * and the lull announced or on: { coming, left } in seconds.
 */
export function forecast( wind, time ) {
	const gusts = wind.gusts.filter( ( gust ) => time >= gust.at && time < gust.over ).map( ( gust ) => ( { id: gust.id, dir: gust.dir, strength: gust.strength, blowing: time >= gust.at + gust.warn, front: gustFront( gust, time ), length: gust.speed * gust.blow } ) );
	const lull = wind.lulls.find( ( each ) => time >= each.at && time < each.end + WIND.lull.ramp );
	return { gusts, lull: lull ? { on: time >= lull.start, coming: Math.max( 0, lull.start - time ), left: Math.max( 0, lull.end - time ) } : null };
}
