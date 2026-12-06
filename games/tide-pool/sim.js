/**
 * The pool itself: the crab, the waves, the gull, and everything they touch.
 * It moves in fixed steps and uses one seeded random stream, so the same seed
 * and the same presses always give the same run. No DOM here: the same code
 * runs in the browser and in Node.
 *
 * y grows down the screen. Waves come in from the bottom edge and wash up.
 */

import { WORLD, SIZES, CRAB, WAVE, GULL, ANEMONE, RIVAL, FOOD, STAGES, TIDE } from './rules.js';

const W = WORLD.width;
// How far a wave is put back, a step at a time, while something waits on it.
const STEP_BACK = 0.05;

/** A small seeded random number generator. Its place in the stream can be read and set, so a run can be copied. */
export function seeded( seed ) {
	let state = seed | 0;
	const next = () => {
		state = ( state + 0x6d2b79f5 ) | 0;
		let value = Math.imul( state ^ ( state >>> 15 ), 1 | state );
		value = ( value + Math.imul( value ^ ( value >>> 7 ), 61 | value ) ) ^ value;
		return ( ( value ^ ( value >>> 14 ) ) >>> 0 ) / 4294967296;
	};
	next.save = () => state;
	next.load = ( saved ) => {
		state = saved | 0;
	};
	return next;
}

/** A copy of a run that plays on by itself, for asking "what if". */
export function cloneRun( run ) {
	const copy = structuredClone( { ...run, random: null } );
	copy.random = seeded( 0 );
	copy.random.load( run.random.save() );
	return copy;
}

const clamp = ( value, low, high ) => Math.max( low, Math.min( high, value ) );
const gap = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y );
const between = ( random, [ low, high ] ) => low + random() * ( high - low );

function emit( run, type, data ) {
	run.events.push( { type, time: run.time, ...data } );
	// Whoever reads the events also empties them. If nobody does, keep the list short.
	if ( run.events.length > 240 ) {
		run.events.splice( 0, run.events.length - 240 );
	}
}

/** The rules for the shell the crab is wearing. */
export function stageOf( run ) {
	return STAGES[ run.crab.size ];
}

/** How far one hop carries the crab right now. */
export function hopLength( run ) {
	return CRAB.hop * run.scale * ( run.crab.outgrown ? CRAB.tightHop[ run.crab.size ] : 1 );
}

/** How much extra the crab's next bite is worth, for the bites it has eaten in a row. */
export function biteBonus( crab ) {
	return CRAB.streak[ Math.min( crab.streak, CRAB.streak.length - 1 ) ];
}

/** Whether a point is in the calm water behind a rock, where a wave cannot push. */
export function sheltered( run, x, y ) {
	return run.rocks.some( ( rock ) => Math.abs( x - rock.x ) <= rock.r && y < rock.y && rock.y - y <= rock.r + CRAB.radius + 9 );
}

/** The middle of the calm water behind a rock. */
export function leeOf( rock ) {
	return { x: rock.x, y: rock.y - rock.r - CRAB.radius - 2 };
}

/** The next-size shells still lying in the pool. */
export function nextShells( run ) {
	return run.shells.filter( ( shell ) => shell.size === run.crab.size + 1 && ! shell.taken );
}

/** The nearest shell the crab could move into, or null. */
export function nearestShell( run, from = run.crab ) {
	let best = null;
	for ( const shell of nextShells( run ) ) {
		if ( ! best || gap( from, shell ) < gap( from, best ) ) {
			best = shell;
		}
	}
	return best;
}

/** Moves a point out of the rocks and back inside the pool. */
function settle( run, point, radius ) {
	for ( let pass = 0; pass < 2; pass++ ) {
		for ( const rock of run.rocks ) {
			const reach = rock.r + radius;
			const dx = point.x - rock.x;
			const dy = point.y - rock.y;
			const far = Math.hypot( dx, dy );
			if ( far < reach ) {
				if ( far < 0.001 ) {
					point.y = rock.y - reach;
				} else {
					point.x = rock.x + ( dx / far ) * reach;
					point.y = rock.y + ( dy / far ) * reach;
				}
			}
		}
		point.x = clamp( point.x, WORLD.margin, W - WORLD.margin );
		point.y = clamp( point.y, WORLD.margin, run.height - WORLD.margin );
	}
}

/**
 * One step of the crab's walk: toward a point, and round a rock that is in
 * the way, never through it. This is the only way the crab moves itself.
 *
 * @param {Object} run
 * @param {Object} at   The walker; its x and y are moved.
 * @param {Object} to   Where it is heading.
 * @param {number} move How far to go this step.
 * @param {Object} memo Remembers which way round a rock it has chosen.
 * @return {boolean} Whether it has arrived.
 */
function stride( run, at, to, move, memo ) {
	const dx = to.x - at.x;
	const dy = to.y - at.y;
	const far = Math.hypot( dx, dy );
	if ( far < 0.05 ) {
		return true;
	}
	const go = Math.min( move, far );
	const ux = dx / far;
	const uy = dy / far;
	let x = at.x + ux * go;
	let y = at.y + uy * go;
	const rock = run.rocks.find( ( item ) => Math.hypot( x - item.x, y - item.y ) < item.r + CRAB.radius );
	if ( rock ) {
		let ox = at.x - rock.x;
		let oy = at.y - rock.y;
		const out = Math.hypot( ox, oy );
		ox = out < 0.01 ? 0 : ox / out;
		oy = out < 0.01 ? -1 : oy / out;
		if ( memo.rock !== rock ) {
			// Round the side the heading already leans to; dead on, the side nearer the middle of the pool.
			const lean = -oy * ux + ox * uy;
			const inward = -oy * ( W / 2 - at.x ) + ox * ( run.height / 2 - at.y );
			memo.rock = rock;
			memo.side = Math.abs( lean ) > 0.05 ? Math.sign( lean ) : inward >= 0 ? 1 : -1;
		}
		x = at.x - oy * memo.side * go;
		y = at.y + ox * memo.side * go;
	}
	at.x = x;
	at.y = y;
	settle( run, at, CRAB.radius );
	return ! rock && far - go < 0.05;
}

function layRocks( random, height ) {
	const flip = random() < 0.5;
	const spots = [ [ 0.27, 0.22 ], [ 0.74, 0.4 ], [ 0.28, 0.6 ], [ 0.74, 0.76 ] ];
	return spots.map( ( [ x, y ] ) => {
		const across = x + ( random() - 0.5 ) * 0.14;
		return {
			x: Math.round( ( flip ? 1 - across : across ) * W ),
			y: Math.round( ( y + ( random() - 0.5 ) * 0.07 ) * height ),
			r: 11 + Math.floor( random() * 4 ),
		};
	} );
}

/** Whether something lying at a point would sit on a rock or in an anemone. */
function crowded( run, point ) {
	return (
		run.rocks.some( ( rock ) => gap( rock, point ) < rock.r + 10 ) ||
		run.anemones.some( ( anemone ) => gap( anemone, point ) < ANEMONE.radius + 14 )
	);
}

/**
 * Finds a clear spot in the pool. `penalty` says how far a point is from
 * what is wanted, 0 for fine; the best of the tries is used if none is.
 * `top` keeps it that far below the pool's upper edge.
 */
function findSpot( run, penalty, top = 15 ) {
	const pad = 15;
	let best = null;
	let least = Infinity;
	for ( let tries = 0; tries < 60; tries++ ) {
		const point = { x: pad + run.random() * ( W - pad * 2 ), y: top + run.random() * ( run.height - pad - top ) };
		const score = ( crowded( run, point ) ? 1000 : 0 ) + penalty( point );
		if ( score <= 0 ) {
			return point;
		}
		if ( score < least ) {
			least = score;
			best = point;
		}
	}
	return best;
}

const short = ( have, want ) => Math.max( 0, want - have );

function addFood( run, kind, point ) {
	const item = { id: run.nextId++, kind, value: kind === 'shrimp' ? 2 : 1, x: point.x, y: point.y, ty: point.y, vx: 0, vy: 0, turn: 0, waves: 0 };
	run.food.push( item );
	return item;
}

/** Tops the pool up with food, away from the next shell on later stages. */
function deliver( run, { quiet = false, upTo = FOOD.max } = {} ) {
	const { crab } = run;
	if ( crab.ripe || crab.size >= SIZES ) {
		return;
	}
	const stage = stageOf( run );
	const away = stage.foodAway * run.height;
	let added = 0;
	while ( run.food.length < upTo ) {
		const shrimp = run.food.filter( ( item ) => item.kind === 'shrimp' ).length;
		const point = findSpot( run, ( at ) => {
			let score = short( gap( at, crab ), upTo < FOOD.max ? FOOD.far * run.scale : 26 );
			for ( const shell of nextShells( run ) ) {
				score += short( gap( at, shell ), away );
			}
			for ( const item of run.food ) {
				score += short( gap( at, item ), FOOD.apart );
			}
			return score;
		} );
		addFood( run, shrimp < stage.shrimp ? 'shrimp' : 'fleck', point );
		added++;
	}
	if ( added && ! quiet ) {
		emit( run, 'food', { count: added } );
	}
}

function placeShell( run, size, penalty ) {
	const point = findSpot( run, penalty, run.headroom );
	const shell = { id: run.nextId++, size, x: point.x, y: point.y, tx: point.x, ty: point.y, restX: point.x, restY: point.y, taken: false };
	run.shells.push( shell );
	return shell;
}

/** Sets the pool up for the shell the crab has just put on. */
function enterStage( run ) {
	const { crab } = run;
	const stage = stageOf( run );
	run.stageAt = run.time;
	if ( crab.size >= SIZES ) {
		return;
	}
	const [ low, high ] = stage.near.map( ( share ) => share * run.height );
	const first = placeShell( run, crab.size + 1, ( at ) => {
		const far = gap( at, crab );
		return short( far, low ) + short( high, far );
	} );
	if ( stage.shells > 1 ) {
		// A spare, so a rival that takes one never leaves the pool without one.
		// It is as far off but on the other side: which to go for is a choice.
		placeShell( run, crab.size + 1, ( at ) => short( gap( at, first ), 84 ) + short( gap( at, crab ), low ) );
	}
	while ( run.anemones.length < stage.anemones ) {
		const point = findSpot( run, ( at ) => {
			let score = short( gap( at, crab ), 46 ) + ( sheltered( run, at.x, at.y ) ? 40 : 0 );
			for ( const shell of run.shells ) {
				score += short( gap( at, shell ), 30 );
			}
			for ( const other of run.anemones ) {
				score += short( gap( at, other ), 52 );
			}
			for ( const item of run.food ) {
				score += short( gap( at, item ), 20 );
			}
			return score;
		}, run.headroom );
		run.anemones.push( { id: run.nextId++, x: point.x, y: point.y, r: ANEMONE.radius, opensAt: run.time + ANEMONE.bud } );
		emit( run, 'sprout', { x: point.x, y: point.y } );
	}
	if ( run.time === 0 ) {
		deliver( run, { quiet: true } );
	}
}

/**
 * Starts a run.
 *
 * @param {Object}  options
 * @param {number}  options.seed   Seeds everything random.
 * @param {number}  options.height Pool height in world units; clamped to the limits in rules.js.
 * @param {boolean} options.lesson A first run: the gull waits until tucking has been tried, and its first catch costs nothing.
 * @param {number}  options.head   Bites already in the meter, for a player who has been far before.
 * @param {number}  options.headroom How far below the top edge shells and anemones keep, if more than usual.
 * @return {Object} The run. Read it freely; change it through the functions here.
 */
export function createRun( { seed = 1, height = WORLD.baseHeight, lesson = false, head = 0, headroom = WORLD.headroom } = {} ) {
	const tall = clamp( Math.round( height ), WORLD.minHeight, WORLD.maxHeight );
	const random = seeded( seed );
	const run = {
		seed,
		width: W,
		height: tall,
		scale: tall / WORLD.baseHeight,
		headroom: clamp( headroom, WORLD.headroom, tall * 0.3 ),
		lesson,
		// Whether the first, free catch of a lesson has been used.
		scared: false,
		random,
		time: 0,
		// play, won or lost.
		mode: 'play',
		// How far the tide has gone: 0 in, 1 going, 2 low. And whether it ended the run.
		tide: 0,
		stranded: false,
		lives: CRAB.lives,
		wonTime: null,
		stageAt: 0,
		nextId: 1,
		events: [],
		rocks: layRocks( random, tall ),
		anemones: [],
		shells: [],
		// Shells nobody wants any more; the next wave carries them off.
		cast: [],
		food: [],
		rival: null,
		crab: {
			x: W / 2,
			y: Math.round( tall * 0.86 ),
			size: 1,
			food: Math.max( 0, Math.min( head, STAGES[ 1 ].need - 3 ) ),
			// Bites in a row since it last hid.
			streak: 0,
			breathers: 0,
			// The wave that last washed over it, so one wave pushes it once.
			washed: -1,
			// When the bite that would fill the meter was last left alone.
			refusedAt: -99,
			// When it was first made to wait for that bite, or null; and whether it would be now.
			heldBack: null,
			waiting: false,
			// The gull pass that cannot catch it, having been under way when it swapped shells.
			safeFrom: 0,
			// Full, and outgrown as soon as no gull is passing.
			ripe: false,
			outgrown: false,
			// idle, hop, tumble, held, swap or yoink.
			state: 'idle',
			timer: 0,
			// Whether a finger is down, and whether that has the crab in its shell.
			holding: false,
			heldFor: 0,
			tucked: false,
			tuckedOnce: false,
			strained: false,
			facing: 1,
			hop: null,
			// The place the last hops were heading, and the way round a rock chosen for it.
			walk: null,
			queued: null,
			rest: 0,
			munch: 0,
			// Distance a wave has still to carry the crab; up the screen is positive.
			drag: 0,
			grace: 0,
			immune: 0,
		},
		wave: { phase: 'calm', at: lesson ? WAVE.firstLesson : WAVE.first, following: 0, last: -99, front: tall + 12, push: 0, count: 0, warnedAt: 0 },
		gull: { phase: 'away', at: GULL.first, notBefore: 0, count: 0, side: 0, forced: false, dir: 1, pos: 0, length: 0, travelled: 0, speed: 0, warn: 0, announcedAt: 0, enterAt: 0, over: false, caught: false },
		stats: { eaten: 0, hops: 0, tucks: 0, relief: 0, tumbles: 0, stolen: 0, held: 0, scares: 0, washed: 0, bonus: 0, food: 0, losses: [], stages: [], gulls: [], waves: [] },
	};
	run.wave.following = run.wave.at + between( random, STAGES[ 1 ].wave.period );
	settle( run, run.crab, CRAB.radius );
	enterStage( run );
	// The very first bite is right in front of the crab, to be found by one tap.
	const bite = { x: run.crab.x + ( random() < 0.5 ? -8 : 8 ), y: run.crab.y - 30 * run.scale };
	settle( run, bite, 8 );
	Object.assign( run.food[ 0 ], { x: bite.x, y: bite.y, ty: bite.y } );
	return run;
}

/*
 * Input. A finger going down is a hold: the crab is in its shell on that very
 * step. A short press is a tap, sent as a dash when the finger lifts.
 */

function endStreak( run ) {
	if ( run.crab.streak > 0 ) {
		run.crab.streak = 0;
		emit( run, 'streakEnd' );
	}
}

/** A wave or a shadow sat out in the weeds: a breather the streak survives once. */
function breathe( run ) {
	const { crab } = run;
	crab.breathers++;
	if ( crab.breathers > CRAB.breathers ) {
		endStreak( run );
	}
}

function refreshTuck( run ) {
	const { crab } = run;
	const can = crab.holding && ! crab.outgrown && run.mode === 'play' && [ 'idle', 'hop', 'tumble', 'held' ].includes( crab.state );
	if ( can && ! crab.tucked ) {
		crab.tucked = true;
		crab.queued = null;
		run.stats.tucks++;
		emit( run, 'tuck' );
	} else if ( ! can && crab.tucked ) {
		crab.tucked = false;
		emit( run, 'untuck' );
	}
}

/**
 * A finger goes down or comes up.
 *
 * @param {Object}  run
 * @param {boolean} on True while the finger is down.
 */
export function setHold( run, on ) {
	const { crab } = run;
	on = Boolean( on );
	if ( crab.holding === on ) {
		return;
	}
	crab.holding = on;
	crab.heldFor = 0;
	crab.strained = false;
	refreshTuck( run );
}

function startHop( run, x, y ) {
	const { crab } = run;
	const far = Math.hypot( x - crab.x, y - crab.y );
	if ( far < 3 ) {
		return false;
	}
	const reach = hopLength( run );
	const length = Math.min( far, reach );
	const time = CRAB.hopTime[ crab.size ] * Math.max( 0.55, length / reach );
	// It heads for the tap itself and stops when the hop is spent, so a hop
	// that has to go round a rock still covers its full length.
	// While the taps keep asking for the same place, it keeps going the
	// same way round a rock instead of choosing again each hop.
	const same = crab.walk && Math.hypot( x - crab.walk.x, y - crab.walk.y ) < 8;
	const memo = same ? crab.walk.memo : {};
	crab.walk = { x, y, memo };
	crab.hop = { x, y, age: 0, time, speed: length / time, memo };
	if ( Math.abs( x - crab.x ) > 2 ) {
		crab.facing = x > crab.x ? 1 : -1;
	}
	crab.state = 'hop';
	run.stats.hops++;
	emit( run, 'hop' );
	return true;
}

/**
 * A tap: the crab hops toward a point. A tap while it cannot move is kept
 * for when it can, so quick taps chain and none is lost.
 *
 * @return {boolean} Whether the tap did anything.
 */
export function dash( run, x, y ) {
	const { crab } = run;
	if ( run.mode !== 'play' || crab.tucked ) {
		return false;
	}
	if ( crab.state === 'held' ) {
		crab.timer -= ANEMONE.wriggle;
		emit( run, 'wriggle' );
		return true;
	}
	if ( crab.state !== 'idle' || crab.rest > 0 || crab.munch > 0 ) {
		// Mid-hop, chewing, tumbling, swapping shells or in the gull's beak:
		// the last tap is kept and taken as soon as the crab can move.
		crab.queued = { x, y, at: run.time };
		return true;
	}
	return startHop( run, x, y );
}

/*
 * The wave. A foam line warns, the water surges up the pool, then drains back.
 */

function spill( run ) {
	const { crab } = run;
	// Nothing is knocked out of a crab that is waiting on its last bite.
	if ( crab.ripe || crab.food <= 0 || crab.heldBack !== null ) {
		return;
	}
	const lost = Math.min( crab.food, WAVE.spill );
	crab.food -= lost;
	emit( run, 'spill', { x: crab.x, y: crab.y, lost } );
}

function washCrab( run, surging ) {
	const { crab, wave } = run;
	if ( run.mode !== 'play' || [ 'yoink', 'swap', 'held' ].includes( crab.state ) ) {
		return;
	}
	if ( surging ) {
		// The crab is carried slower than the front moves, but a front that
		// stops just short of it would cross it again on the next step.
		if ( crab.washed === wave.count ) {
			return;
		}
		crab.washed = wave.count;
	}
	if ( sheltered( run, crab.x, crab.y ) ) {
		if ( surging ) {
			emit( run, 'sheltered' );
			breathe( run );
		}
		return;
	}
	const push = wave.push * CRAB.sturdy[ crab.size ];
	if ( ! surging ) {
		crab.drag -= push * WAVE.backShare * ( crab.tucked ? WAVE.tuckedShare : 1 );
		return;
	}
	if ( crab.tucked ) {
		crab.drag += push * WAVE.tuckedShare;
		emit( run, 'rocked' );
		return;
	}
	crab.drag += push;
	crab.state = 'tumble';
	crab.timer = WAVE.stun;
	crab.hop = null;
	crab.queued = null;
	run.stats.tumbles++;
	endStreak( run );
	run.stats.waves.push( { time: run.time, warned: run.time - wave.warnedAt } );
	emit( run, 'tumble' );
	spill( run );
}

/** Keeps a loose shell out of the rocks and out of reach of the anemones. */
function clearShell( run, point ) {
	for ( let pass = 0; pass < 2; pass++ ) {
		for ( const anemone of run.anemones ) {
			const reach = anemone.r + 18;
			const dx = point.x - anemone.x;
			const dy = point.y - anemone.y;
			const far = Math.hypot( dx, dy );
			if ( far < reach ) {
				// Away from the middle; straight down if it is dead centre.
				point.x = anemone.x + ( far < 0.001 ? 0 : dx / far ) * reach;
				point.y = anemone.y + ( far < 0.001 ? 1 : dy / far ) * reach;
			}
		}
		settle( run, point, 10 );
		point.y = Math.max( run.headroom, point.y );
	}
}

function washShell( run, shell, surging ) {
	if ( shell.taken || sheltered( run, shell.x, shell.y ) ) {
		return;
	}
	const push = run.wave.push * WAVE.shellShare;
	if ( surging ) {
		const up = { x: shell.restX, y: shell.restY - push };
		clearShell( run, up );
		shell.tx = up.x;
		shell.ty = up.y;
		return;
	}
	// Back to where it lay, give or take: a loose shell wanders.
	const rest = {
		x: shell.restX + ( run.random() - 0.5 ) * 2 * WAVE.shellJitter,
		y: shell.restY + ( run.random() - 0.5 ) * 2 * WAVE.shellJitter,
	};
	rest.x = clamp( rest.x, 15, W - 15 );
	rest.y = clamp( rest.y, run.headroom, run.height - 15 );
	clearShell( run, rest );
	Object.assign( shell, { restX: rest.x, restY: rest.y, tx: rest.x, ty: rest.y } );
}

function wash( run, from, to, surging ) {
	const crossed = ( y ) => ( surging ? from > y && to <= y : from < y && to >= y );
	if ( crossed( run.crab.y ) ) {
		washCrab( run, surging );
	}
	for ( const shell of run.shells ) {
		if ( crossed( shell.y ) ) {
			washShell( run, shell, surging );
		}
	}
	if ( surging ) {
		// Cast-off shells go out with the water.
		run.cast = run.cast.filter( ( shell ) => ! crossed( shell.y ) );
		// So do specks nobody has eaten by their second wave; fresher ones
		// are carried a little way up the pool.
		for ( const item of run.food ) {
			if ( item.kind !== 'fleck' || ! crossed( item.y ) || item.washed === run.wave.count ) {
				continue;
			}
			item.washed = run.wave.count;
			item.waves++;
			if ( item.waves >= FOOD.waves ) {
				item.gone = true;
				run.stats.washed++;
				emit( run, 'washed', { x: item.x, y: item.y } );
			} else if ( ! sheltered( run, item.x, item.y ) ) {
				item.ty = Math.max( 14, item.y - run.wave.push * FOOD.washShare );
			}
		}
		run.food = run.food.filter( ( item ) => ! item.gone );
	}
	const { rival } = run;
	if ( rival && crossed( rival.y ) ) {
		rival.pause = Math.max( rival.pause, RIVAL.pause + 0.4 );
	}
}

function updateWave( run ) {
	const { wave } = run;
	const span = run.height + 24;
	if ( wave.phase === 'calm' && run.time >= wave.at - WAVE.warn && run.crab.heldBack !== null && ! ( run.lesson && wave.count === 0 ) ) {
		// The crab has been made to wait for its last bite: no new wave
		// starts until the shell has stopped fitting.
		const later = run.time + STEP_BACK - ( wave.at - WAVE.warn );
		wave.at += later;
		wave.following += later;
	}
	if ( wave.phase === 'calm' && run.time >= wave.at - WAVE.warn ) {
		wave.phase = 'warn';
		wave.push = stageOf( run ).wave.push;
		wave.warnedAt = run.time;
		emit( run, 'waveWarn' );
	}
	if ( wave.phase === 'warn' && run.time >= wave.at ) {
		wave.phase = 'surge';
		wave.putBack = wave.putBack === 'following' ? 'at' : null;
		wave.front = run.height + 12;
		wave.count++;
		emit( run, 'surge' );
	}
	if ( wave.phase === 'surge' ) {
		const share = Math.min( 1, ( run.time - wave.at ) / WAVE.surge );
		const front = run.height + 12 - share * span;
		wash( run, wave.front, front, true );
		wave.front = front;
		if ( share >= 1 ) {
			wave.phase = 'back';
			emit( run, 'backwash' );
		}
	} else if ( wave.phase === 'back' ) {
		const share = Math.min( 1, ( run.time - wave.at - WAVE.surge ) / WAVE.back );
		const front = -12 + share * span;
		wash( run, wave.front, front, false );
		wave.front = front;
		if ( share >= 1 ) {
			wave.phase = 'calm';
			// Remembered, because its shells are still rolling to rest.
			wave.last = wave.at;
			wave.at = wave.following;
			wave.following = wave.at + between( run.random, stageOf( run ).wave.period );
			wave.front = run.height + 12;
			emit( run, 'calm' );
			deliver( run );
		}
	}
}

/*
 * The gull. Its shadow is as wide as the pool: it comes in from one side and
 * sweeps to the other, wings trailing. Anything out in the open as it passes
 * is caught. A shell hides the crab, and so does the nook behind a rock.
 */

/** How far the wing at a height trails behind the middle of the shadow. */
function trail( run, y ) {
	return Math.abs( y - run.height / 2 ) * GULL.sweepBack;
}

/**
 * How far ahead of the middle of the shadow a point is, along the way the
 * shadow flies. Inside plus or minus GULL.half it is under the shadow.
 */
export function shadowGap( run, point, gull = run.gull ) {
	return ( point.x - gull.pos ) * gull.dir + trail( run, point.y );
}

/** Seconds until the shadow's leading edge reaches a point; negative once it has. */
export function shadowEta( run, point, gull = run.gull ) {
	return Math.max( 0, gull.enterAt - run.time ) + ( shadowGap( run, point, gull ) - GULL.half ) / gull.speed;
}

/** How fast the shadow flies for the crab as it is now: slower for one that cannot tuck. */
function hunting( run ) {
	return stageOf( run ).gull.speed * ( run.crab.outgrown ? GULL.slower : 1 );
}

/** How long the gull's warning is for the crab as it is now: longer for one that cannot tuck. */
function warning( run ) {
	return stageOf( run ).gull.warn + ( run.crab.outgrown ? GULL.longer : 0 );
}

/** Where the shadow starts and how far it flies, for a side. */
function flight( run, dir ) {
	const sweep = trail( run, 0 );
	return { dir, pos: dir > 0 ? -GULL.out : W + GULL.out, length: W + GULL.out * 2 + sweep + GULL.half };
}

/** The places an outgrown crab can get out of sight: behind a rock, or in the shell. */
function refuges( run ) {
	// A shell a rival is walking to may be gone before the crab gets there.
	const wanted = run.rival && run.rival.state === 'walk' ? run.rival.target : null;
	return [ ...run.rocks.map( leeOf ), ...nextShells( run ).filter( ( shell ) => shell.id !== wanted ) ];
}

/**
 * Whether a crab that cannot tuck could still get out of sight, were a pass
 * announced now from this side. A person is walked there: a reaction time,
 * then the crab's own pace and its own way round the rocks, with the shadow
 * flying as it will. A way that touches an anemone or the shadow does not count.
 */
function canHide( run, plan ) {
	const { crab } = run;
	if ( sheltered( run, crab.x, crab.y ) ) {
		return true;
	}
	if ( crab.state !== 'idle' && crab.state !== 'hop' ) {
		return false;
	}
	const stage = stageOf( run );
	const reach = hopLength( run );
	const hopTime = CRAB.hopTime[ crab.size ];
	const pace = reach / ( hopTime + CRAB.rest );
	const mock = { ...plan, speed: hunting( run ) };
	const tick = 1 / 60;
	const margin = GULL.half + hunting( run ) * GULL.spare;
	// What the crab is already committed to before the person can react:
	// the hop it is in, and one more if a tap is waiting.
	const legs = [];
	let free = 0;
	if ( crab.hop ) {
		free = crab.hop.time - crab.hop.age;
		legs.push( { to: crab.hop, from: 0, until: free, speed: crab.hop.speed } );
		free += CRAB.rest;
	} else {
		free = Math.max( crab.rest, crab.munch );
	}
	if ( crab.queued ) {
		legs.push( { to: crab.queued, from: free, until: free + hopTime, speed: reach / hopTime } );
		free += hopTime + CRAB.rest;
	}
	const start = Math.max( GULL.reaction, free );
	return refuges( run ).some( ( place ) => {
		const walker = { x: crab.x, y: crab.y };
		const memo = {};
		const shell = place.size !== undefined;
		for ( let time = 0; time < 7; time += tick ) {
			mock.pos = plan.pos + plan.dir * hunting( run ) * Math.max( 0, time - warning( run ) );
			if ( Math.abs( shadowGap( run, walker, mock ) ) < margin ) {
				return false;
			}
			if ( shell ? gap( walker, place ) <= CRAB.swap - 1 : sheltered( run, walker.x, walker.y ) ) {
				return true;
			}
			const leg = legs.find( ( item ) => time >= item.from && time < item.until );
			if ( leg ) {
				stride( run, walker, leg.to, leg.speed * tick, leg );
			} else if ( time >= start ) {
				stride( run, walker, place, pace * tick, memo );
			}
			if ( run.anemones.some( ( item ) => gap( item, walker ) < item.r + 7 ) ) {
				return false;
			}
		}
		return false;
	} );
}

function clashesWithWave( run, start, end ) {
	const { wave } = run;
	return [ wave.at, wave.following ].some( ( at ) => start < at + WAVE.surge + GULL.waveAfter && end > at - GULL.waveBefore );
}

/**
 * Clears the water for a hunt of a crab that cannot tuck: from the cry until
 * the shadow has gone, no wave may be coming in or draining out. A wave that
 * has not shown its foam line yet is put back, once, until the pass is over;
 * one that has is waited for.
 *
 * @return {boolean} Whether the pool will be clear.
 */
function clearWater( run, start, end ) {
	const { wave } = run;
	if ( start < wave.last + WAVE.surge + GULL.settleAfter ) {
		return false;
	}
	for ( const key of [ 'at', 'following' ] ) {
		const due = wave[ key ];
		if ( start >= due + WAVE.surge + GULL.settleAfter || end <= due - GULL.waveBefore ) {
			continue;
		}
		const shown = due - WAVE.warn <= run.time;
		if ( shown || wave.putBack === key ) {
			return false;
		}
		const later = end + GULL.waveBefore + 0.05 - due;
		wave[ key ] += later;
		if ( key === 'at' ) {
			wave.following += later;
		}
		wave.putBack = key;
	}
	return true;
}

function gullMayCome( run ) {
	const { crab, gull, wave } = run;
	if ( run.time < gull.notBefore || crab.grace > 0 || crab.state === 'yoink' || crab.state === 'swap' || crab.size >= SIZES ) {
		return false;
	}
	if ( gull.forced ) {
		return true;
	}
	// Nor does a new pass begin while the crab is being made to wait for its
	// last bite, unless it is the first-timer's lesson that it is waiting for.
	if ( crab.heldBack !== null && ! ( run.lesson && gull.count === 0 ) ) {
		return false;
	}
	// A first-timer is shown the wave, and how to tuck, before the gull.
	// But it does come before the shell stops fitting, while holding still hides.
	const nearlyFull = crab.food >= stageOf( run ).need - GULL.lessonBites;
	if ( run.lesson && gull.count === 0 && ( wave.count < 1 || ( ! nearlyFull && ! crab.tuckedOnce && run.time < GULL.lessonBy ) ) ) {
		return false;
	}
	return true;
}

/** Sets when the next pass is announced, counted from this announcement. */
function schedule( run ) {
	const { gull, crab } = run;
	const period = between( run.random, stageOf( run ).gull.period ) * ( crab.outgrown ? GULL.outgrownPeriod : 1 );
	gull.at = run.time + period;
	gull.side = 0;
}

function catchCrab( run ) {
	const { crab, gull } = run;
	crab.state = 'yoink';
	crab.timer = CRAB.yoinkTime;
	crab.hop = null;
	crab.queued = null;
	crab.drag = 0;
	gull.caught = true;
	gull.notBefore = run.time + CRAB.yoinkTime + GULL.afterCatch;
	endStreak( run );
	// The first catch of a first run is a lesson: lifted, dropped, no life
	// lost. So is any other in its first half minute.
	const free = run.lesson && ( ! run.scared || run.time < GULL.lessonSafe );
	if ( free ) {
		run.scared = true;
		run.stats.scares++;
	} else {
		run.lives--;
		run.stats.losses.push( { time: run.time, warned: run.time - gull.announcedAt, size: crab.size, outgrown: crab.outgrown } );
	}
	emit( run, 'yoink', { x: crab.x, y: crab.y, lives: run.lives, free, outgrown: crab.outgrown } );
}

function updateGull( run, step ) {
	const { gull, crab } = run;
	if ( gull.phase === 'away' ) {
		if ( run.time < gull.at || ! gullMayCome( run ) ) {
			return;
		}
		const stage = stageOf( run );
		// One draw per pass decides the side, however long the pass has to wait.
		gull.side ||= run.random() < 0.5 ? 1 : -1;
		let plan = flight( run, gull.side );
		if ( ( crab.outgrown || crab.size === 1 ) && ! gull.forced ) {
			// A crab that cannot tuck is never hunted while a wave could knock
			// it off its feet: from the cry until the shadow has gone, no
			// wave is on its way. Nor does the shadow of a pass over the
			// first shell meet a wave, so that a first loss has one cause.
			const enter = run.time + warning( run );
			const end = enter + plan.length / hunting( run );
			// A first-timer's first gull does not wait behind a wave that has not shown yet: the wave waits.
			const lessonPass = run.lesson && gull.count === 0;
			if ( crab.outgrown && GULL.clearFromCry ? ! clearWater( run, run.time, end ) : lessonPass ? ! clearWater( run, enter, end ) : clashesWithWave( run, enter, end ) ) {
				return;
			}
		}
		if ( crab.outgrown && ! gull.forced && GULL.fairHunt ) {
			// And it is only hunted when it could still get out of sight.
			if ( ! canHide( run, plan ) ) {
				plan = flight( run, -gull.side );
				if ( ! canHide( run, plan ) ) {
					return;
				}
			}
		}
		Object.assign( gull, plan, {
			phase: 'warn',
			forced: false,
			travelled: 0,
			speed: hunting( run ),
			warn: warning( run ),
			announcedAt: run.time,
			enterAt: run.time + warning( run ),
			over: false,
			caught: false,
		} );
		gull.count++;
		schedule( run );
		run.stats.gulls.push( { time: run.time, warn: gull.warn, speed: gull.speed, outgrown: crab.outgrown } );
		emit( run, 'gullWarn', { warn: gull.warn, dir: gull.dir } );
		return;
	}
	if ( gull.phase === 'warn' ) {
		if ( run.time < gull.enterAt ) {
			return;
		}
		gull.phase = 'sweep';
		emit( run, 'gullSweep' );
	}
	gull.travelled += gull.speed * step;
	gull.pos += gull.dir * gull.speed * step;
	const ahead = shadowGap( run, crab );
	const open = run.mode === 'play' && crab.grace <= 0 && crab.state !== 'yoink' && crab.state !== 'swap' && crab.safeFrom !== gull.count;
	if ( open && ! gull.caught && Math.abs( ahead ) < GULL.half ) {
		if ( crab.tucked || sheltered( run, crab.x, crab.y ) ) {
			gull.over = true;
			gull.overWeeds = ! crab.tucked;
		} else {
			catchCrab( run );
		}
	}
	if ( gull.over && ahead < -GULL.half - 6 ) {
		gull.over = false;
		if ( gull.overWeeds ) {
			breathe( run );
		}
		run.stats.relief++;
		emit( run, 'relief' );
	}
	if ( gull.travelled >= gull.length ) {
		gull.phase = 'away';
		emit( run, 'gullGone' );
	}
}

/*
 * Rivals: another crab that walks to the shell and takes it if it gets there first.
 */

function sendRival( run ) {
	const stage = stageOf( run );
	const shell = nearestShell( run );
	if ( ! stage.rival || ! shell || run.rival ) {
		return;
	}
	// Come in from the rim, well away from the crab and far enough to give a race.
	let best = null;
	let most = -Infinity;
	for ( let index = 0; index < 20; index++ ) {
		const turn = ( index / 20 ) * Math.PI * 2;
		const edge = {
			x: clamp( W / 2 + Math.cos( turn ) * W, -10, W + 10 ),
			y: clamp( run.height / 2 + Math.sin( turn ) * run.height, -10, run.height + 10 ),
		};
		const score = Math.min( gap( edge, shell ), 150 ) + Math.min( gap( edge, run.crab ), 120 ) * 0.5;
		if ( score > most ) {
			most = score;
			best = edge;
		}
	}
	run.rival = {
		x: best.x,
		y: best.y,
		size: run.crab.size,
		// walk, steal, sulk or leave.
		state: 'walk',
		target: shell.id,
		speed: gap( best, shell ) / stage.rival,
		pause: 0,
		timer: 0,
		facing: shell.x > best.x ? 1 : -1,
		exitX: best.x,
		exitY: best.y,
	};
	emit( run, 'rival', { x: best.x, y: best.y } );
}

function walkRival( run, rival, to, speed, step ) {
	const far = gap( rival, to );
	if ( far < 0.5 ) {
		return true;
	}
	const move = Math.min( far, speed * step );
	rival.x += ( ( to.x - rival.x ) / far ) * move;
	rival.y += ( ( to.y - rival.y ) / far ) * move;
	if ( Math.abs( to.x - rival.x ) > 2 ) {
		rival.facing = to.x > rival.x ? 1 : -1;
	}
	// Inside the pool it goes round the rocks; the rim is its way in and out.
	if ( rival.x > WORLD.margin && rival.x < W - WORLD.margin && rival.y > WORLD.margin && rival.y < run.height - WORLD.margin ) {
		settle( run, rival, CRAB.radius );
	}
	return move >= far;
}

function updateRival( run, step ) {
	const { rival, gull } = run;
	if ( ! rival ) {
		return;
	}
	// It hides from the shadow like anyone would.
	if ( gull.phase === 'sweep' && Math.abs( shadowGap( run, rival ) ) < GULL.half + 26 ) {
		rival.pause = Math.max( rival.pause, RIVAL.pause );
	}
	if ( rival.pause > 0 ) {
		rival.pause -= step;
		return;
	}
	if ( rival.state === 'walk' ) {
		const shell = run.shells.find( ( item ) => item.id === rival.target && ! item.taken );
		if ( ! shell ) {
			rival.state = 'sulk';
			rival.timer = 1;
			emit( run, 'sulk' );
			return;
		}
		if ( walkRival( run, rival, shell, rival.speed, step ) || gap( rival, shell ) < CRAB.swap ) {
			shell.taken = true;
			run.shells = run.shells.filter( ( item ) => item !== shell );
			run.cast.push( { x: rival.x - rival.facing * 10, y: rival.y + 2, size: rival.size } );
			rival.size = shell.size;
			rival.state = 'steal';
			rival.timer = RIVAL.stealTime;
			run.stats.stolen++;
			emit( run, 'stolen', { x: rival.x, y: rival.y } );
		}
	} else if ( rival.state === 'steal' || rival.state === 'sulk' ) {
		rival.timer -= step;
		if ( rival.timer <= 0 ) {
			rival.state = 'leave';
		}
	} else if ( walkRival( run, rival, { x: rival.exitX, y: rival.exitY }, 46, step ) ) {
		run.rival = null;
	}
}

/*
 * The crab.
 */

function grow( run ) {
	const { crab, gull } = run;
	crab.outgrown = true;
	crab.rest = Math.max( crab.rest, CRAB.burst );
	refreshTuck( run );
	emit( run, 'outgrown' );
	// A crab bulging out of its shell is easy to spot from the air: the gull
	// cries a moment later, so every crossing has a shadow to get past. A
	// wave that has not shown its foam line yet waits until that pass is over.
	const stage = stageOf( run );
	gull.at = run.time + GULL.attract;
	const cry = Math.max( gull.at, gull.notBefore );
	clearWater( run, cry, cry + warning( run ) + flight( run, 1 ).length / hunting( run ) );
	sendRival( run );
}

function swap( run, shell ) {
	const { crab } = run;
	run.stats.stages.push( { size: crab.size, seconds: run.time - run.stageAt } );
	run.cast.push( { x: crab.x - crab.facing * 9, y: crab.y + 3, size: crab.size } );
	shell.taken = true;
	// A spare of the old size is of no use to anyone now.
	for ( const other of run.shells ) {
		if ( other !== shell ) {
			run.cast.push( { x: other.x, y: other.y, size: other.size } );
		}
	}
	run.shells = [];
	run.gull.notBefore = Math.max( run.gull.notBefore, run.time + CRAB.swapTime + GULL.afterSwap );
	// A pass already under way cannot catch a crab that has just moved house.
	crab.safeFrom = run.gull.phase === 'away' ? 0 : run.gull.count;
	Object.assign( crab, { x: shell.x, y: shell.y, size: shell.size, food: 0, streak: 0, heldBack: null, ripe: false, outgrown: false, state: 'swap', timer: CRAB.swapTime, hop: null, queued: null, drag: 0 } );
	emit( run, 'swap', { size: crab.size, x: crab.x, y: crab.y } );
	if ( crab.size >= SIZES ) {
		run.wonTime = run.time;
		run.food = [];
	}
	enterStage( run );
}

function moveCrab( run, step ) {
	const { crab } = run;
	crab.grace = Math.max( 0, crab.grace - step );
	crab.immune = Math.max( 0, crab.immune - step );
	crab.rest = Math.max( 0, crab.rest - step );
	crab.munch = Math.max( 0, crab.munch - step );
	if ( crab.holding ) {
		crab.heldFor += step;
		if ( crab.tucked && crab.heldFor >= CRAB.streakTuck ) {
			// Hidden for a good while: the roll is over.
			endStreak( run );
		}
		if ( crab.tucked && ! crab.tuckedOnce && crab.heldFor >= CRAB.learnTime ) {
			// A real tuck, not the press at the start of a tap.
			crab.tuckedOnce = true;
			emit( run, 'learned' );
		}
		if ( crab.outgrown && ! crab.strained && crab.heldFor >= CRAB.strainAfter && run.mode === 'play' && crab.state !== 'yoink' && crab.state !== 'swap' ) {
			crab.strained = true;
			emit( run, 'strain' );
		}
	}

	if ( crab.state === 'hop' ) {
		const { hop } = crab;
		hop.age += step;
		const there = stride( run, crab, hop, hop.speed * step, hop.memo );
		if ( there || hop.age >= hop.time ) {
			crab.state = 'idle';
			crab.hop = null;
			crab.rest = CRAB.rest;
			emit( run, 'land' );
		}
	} else if ( crab.state === 'tumble' ) {
		crab.timer -= step;
		if ( crab.timer <= 0 ) {
			crab.state = 'idle';
		}
	} else if ( crab.state === 'held' ) {
		crab.timer -= step;
		if ( crab.timer <= 0 ) {
			crab.state = 'idle';
			crab.immune = ANEMONE.immune;
			emit( run, 'free' );
		}
	} else if ( crab.state === 'swap' ) {
		crab.timer -= step;
		if ( crab.timer <= 0 ) {
			crab.state = 'idle';
			if ( crab.size >= SIZES ) {
				run.mode = 'won';
				emit( run, 'won', { seconds: run.wonTime } );
			}
		}
	} else if ( crab.state === 'yoink' ) {
		crab.timer -= step;
		if ( crab.timer <= 0 ) {
			if ( run.lives <= 0 ) {
				run.mode = 'lost';
				emit( run, 'lost' );
			} else {
				crab.state = 'idle';
				crab.grace = CRAB.grace;
				emit( run, 'dropped' );
			}
		}
	}

	if ( crab.drag !== 0 && crab.state !== 'yoink' && crab.state !== 'swap' ) {
		const move = Math.sign( crab.drag ) * Math.min( Math.abs( crab.drag ), WAVE.carry * step );
		crab.y -= move;
		crab.drag -= move;
		if ( crab.hop ) {
			crab.hop.y -= move;
		}
		settle( run, crab, CRAB.radius );
	}

	if ( crab.state === 'idle' && crab.rest <= 0 && crab.munch <= 0 && crab.queued && ! crab.tucked ) {
		const { x, y, at } = crab.queued;
		crab.queued = null;
		// A tap that has waited too long is no longer what the thumb means.
		if ( run.time - at > CRAB.keepTap ) {
			return;
		}
		startHop( run, x, y );
	}
}

/**
 * Whether the shell may stop fitting now. Not with the gull about, nor in
 * its beak or just dropped, since the crab could no longer tuck; not with a
 * wave coming in; and in a first run not before both lessons, the wave and
 * the gull, have been had on the first shell.
 */
function mayOutgrow( run ) {
	const { crab, gull, wave } = run;
	return (
		gull.phase === 'away' &&
		( wave.phase === 'calm' || wave.phase === 'back' ) &&
		crab.state !== 'yoink' &&
		crab.grace <= 0 &&
		! ( run.lesson && ( gull.count === 0 || wave.count === 0 ) )
	);
}

/** What a crab that may not outgrow yet is waiting for: 'gull', 'wave' or 'breath'. */
function waitingFor( run ) {
	const { gull, wave } = run;
	if ( gull.phase !== 'away' || ( run.lesson && gull.count === 0 && wave.count > 0 ) ) {
		return 'gull';
	}
	if ( wave.phase === 'warn' || wave.phase === 'surge' || ( run.lesson && wave.count === 0 ) ) {
		return 'wave';
	}
	return 'breath';
}

function touch( run ) {
	const { crab } = run;
	if ( run.mode !== 'play' ) {
		return;
	}
	const out = ! crab.tucked && ( crab.state === 'idle' || crab.state === 'hop' );
	if ( out && ! crab.ripe ) {
		for ( const item of run.food ) {
			if ( gap( item, crab ) <= CRAB.eat ) {
				const need = stageOf( run ).need;
				const worth = item.value + biteBonus( crab );
				if ( crab.food + worth >= need && ! mayOutgrow( run ) ) {
					// The bite that would fill the meter is left on the floor
					// until the shell can stop fitting at once, so the meter
					// never sits full with nothing to do.
					crab.heldBack ??= run.time;
					if ( run.time - crab.refusedAt > 0.9 ) {
						crab.refusedAt = run.time;
						emit( run, 'notYet', { why: waitingFor( run ) } );
					}
					continue;
				}
				run.food = run.food.filter( ( other ) => other !== item );
				run.stats.bonus += worth - item.value;
				run.stats.food += worth;
				crab.food = Math.min( need, crab.food + worth );
				crab.streak++;
				crab.breathers = 0;
				run.stats.eaten++;
				// It stops to chew, and cannot hop until it has.
				if ( crab.state === 'hop' ) {
					crab.state = 'idle';
					crab.hop = null;
				}
				crab.munch = CRAB.munch;
				emit( run, 'eat', { x: item.x, y: item.y, kind: item.kind, food: crab.food, need, worth, streak: crab.streak } );
				if ( crab.food >= need ) {
					crab.ripe = true;
				}
				break;
			}
		}
	}
	if ( run.lesson && run.gull.count === 0 && run.gull.phase === 'away' && run.wave.count >= 1 && crab.food >= stageOf( run ).need - GULL.lessonBites ) {
		// A first-timer's gull is brought on a few bites early, so that its
		// lesson is over about when the meter can fill.
		run.gull.at = Math.min( run.gull.at, run.time );
	}
	// Whether the next bite would be left alone, for the drawing to show.
	crab.waiting = ! crab.ripe && crab.size < SIZES && stageOf( run ).need - crab.food <= 1 + biteBonus( crab ) && ! mayOutgrow( run );
	if ( crab.heldBack !== null && ! crab.ripe && mayOutgrow( run ) ) {
		// It was made to wait for its last bite, and the wait is over: the
		// shell stops fitting now, bite or no bite, so the wait is never long.
		crab.food = stageOf( run ).need;
		crab.ripe = true;
	}
	if ( crab.ripe && ! crab.outgrown && mayOutgrow( run ) ) {
		crab.heldBack = null;
		grow( run );
	}
	if ( crab.outgrown && ( out || crab.state === 'tumble' ) ) {
		const shell = nextShells( run ).find( ( item ) => gap( item, crab ) <= CRAB.swap );
		if ( shell ) {
			swap( run, shell );
			return;
		}
	}
	if ( crab.immune <= 0 && [ 'idle', 'hop', 'tumble' ].includes( crab.state ) ) {
		const anemone = run.anemones.find( ( item ) => run.time >= item.opensAt && gap( item, crab ) < item.r + 3 );
		if ( anemone ) {
			crab.state = 'held';
			crab.timer = ANEMONE.hold;
			crab.hop = null;
			crab.queued = null;
			crab.drag = 0;
			run.stats.held++;
			emit( run, 'held', { x: anemone.x, y: anemone.y } );
		}
	}
}

function drift( run, step ) {
	for ( const shell of run.shells ) {
		const far = Math.hypot( shell.tx - shell.x, shell.ty - shell.y );
		if ( far > 0.01 ) {
			const move = Math.min( far, 46 * step );
			shell.x += ( ( shell.tx - shell.x ) / far ) * move;
			shell.y += ( ( shell.ty - shell.y ) / far ) * move;
			// It rolls round a rock or an anemone, never through one.
			clearShell( run, shell );
		}
	}
	for ( const item of run.food ) {
		// Nothing to eat ever lies where an anemone could grab the crab for it.
		for ( const anemone of run.anemones ) {
			const far = gap( anemone, item );
			if ( far < anemone.r + 12 ) {
				const reach = anemone.r + 12;
				item.x = anemone.x + ( far < 0.01 ? 0 : ( item.x - anemone.x ) / far ) * reach;
				item.y = anemone.y + ( far < 0.01 ? 1 : ( item.y - anemone.y ) / far ) * reach;
				item.ty = item.y;
				settle( run, item, 8 );
			}
		}
		if ( item.kind !== 'shrimp' ) {
			if ( item.y > item.ty ) {
				item.y = Math.max( item.ty, item.y - 46 * step );
				settle( run, item, 8 );
			}
			continue;
		}
		item.turn -= step;
		if ( item.turn <= 0 ) {
			const turn = run.random() * Math.PI * 2;
			item.vx = Math.cos( turn ) * FOOD.shrimpSpeed;
			item.vy = Math.sin( turn ) * FOOD.shrimpSpeed;
			item.turn = 0.8 + run.random() * 1.2;
		}
		item.x += item.vx * step;
		item.y += item.vy * step;
		const before = { x: item.x, y: item.y };
		item.x = clamp( item.x, 14, W - 14 );
		item.y = clamp( item.y, 14, run.height - 14 );
		settle( run, item, 8 );
		if ( before.x !== item.x || before.y !== item.y ) {
			item.turn = 0;
		}
	}
}

/**
 * Moves the run on by one step.
 *
 * @param {Object} run
 * @param {number} step Seconds; the game always passes 1/60.
 */
export function advance( run, step ) {
	if ( run.mode !== 'play' ) {
		return;
	}
	run.time += step;
	// The tide goes out on every run alike, so that none lasts for ever. It
	// is announced twice before it ends anything, and a crab in the middle
	// of moving house or in the gull's beak is let finish. So is one that
	// is outgrown and on its dash, for a while: that ends in a shell or a yoink.
	if ( run.tide < 1 && run.time >= TIDE.warn ) {
		run.tide = 1;
		emit( run, 'tideGoing' );
	} else if ( run.tide < 2 && run.time >= TIDE.low ) {
		run.tide = 2;
		emit( run, 'tideLow' );
	} else if ( run.time >= TIDE.out && run.crab.state !== 'swap' && run.crab.state !== 'yoink' && run.crab.size < SIZES && ( ! run.crab.outgrown || run.time >= TIDE.out + TIDE.wait ) ) {
		run.mode = 'lost';
		run.stranded = true;
		emit( run, 'stranded' );
		return;
	}
	updateWave( run );
	updateGull( run, step );
	updateRival( run, step );
	drift( run, step );
	moveCrab( run, step );
	refreshTuck( run );
	touch( run );
	if ( run.food.length < FOOD.min ) {
		// There is always something to go and get, a little way off.
		deliver( run, { upTo: FOOD.min } );
	}
}

/**
 * Fits a run that is under way to a pool of another height, as when the
 * screen is turned or resized: everything keeps its place in proportion.
 */
export function resizeRun( run, height, headroom = run.headroom ) {
	const tall = clamp( Math.round( height ), WORLD.minHeight, WORLD.maxHeight );
	const room = clamp( headroom, WORLD.headroom, tall * 0.3 );
	if ( tall === run.height && room === run.headroom ) {
		return;
	}
	run.headroom = room;
	const ratio = tall / run.height;
	const { crab, wave, rival } = run;
	run.height = tall;
	run.scale = tall / WORLD.baseHeight;
	for ( const thing of [ crab, crab.hop, crab.queued, crab.walk, rival, ...run.rocks, ...run.anemones, ...run.shells, ...run.cast, ...run.food ] ) {
		if ( thing ) {
			for ( const key of [ 'y', 'ty', 'restY', 'exitY' ] ) {
				if ( typeof thing[ key ] === 'number' ) {
					thing[ key ] *= ratio;
				}
			}
		}
	}
	wave.front *= ratio;
	settle( run, crab, CRAB.radius );
	for ( const shell of run.shells ) {
		clearShell( run, shell );
		Object.assign( shell, { tx: shell.x, ty: shell.y, restX: shell.x, restY: shell.y } );
	}
	for ( const anemone of run.anemones ) {
		anemone.y = Math.max( run.headroom, anemone.y );
	}
}

/*
 * For the debug hook and the checks.
 */

/** Brings the next wave on now, foam line first. */
export function forceWave( run ) {
	const { wave } = run;
	if ( wave.phase === 'calm' ) {
		wave.following += run.time + WAVE.warn - wave.at;
		wave.at = run.time + WAVE.warn;
	}
}

/** Announces a gull pass now, whatever the waves are doing. */
export function forceGull( run ) {
	const { gull } = run;
	if ( gull.phase === 'away' ) {
		gull.at = run.time;
		gull.notBefore = 0;
		gull.forced = true;
	}
}

/** Fills the growth meter, so the crab is outgrown. */
export function fillMeter( run ) {
	const { crab } = run;
	if ( run.mode === 'play' && ! crab.outgrown && crab.size < SIZES ) {
		crab.food = stageOf( run ).need;
		crab.ripe = true;
		grow( run );
	}
}

/** Puts the crab in a shell of the given size, at the start of that stage. */
export function setSize( run, size ) {
	const { crab } = run;
	if ( run.mode !== 'play' ) {
		return;
	}
	Object.assign( crab, { size: clamp( Math.round( size ), 1, SIZES - 1 ), food: 0, ripe: false, outgrown: false, state: 'idle', hop: null, queued: null, drag: 0 } );
	run.shells = [];
	run.cast = [];
	run.rival = null;
	refreshTuck( run );
	enterStage( run );
}
