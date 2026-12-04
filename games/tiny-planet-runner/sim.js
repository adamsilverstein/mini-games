/**
 * The run itself: the traveller's jump and duck, the lap, and what they hit.
 * Angles are radians clockwise from the flag; heights are world units above
 * the ground. No DOM here, so the same code runs in the browser and in Node.
 */

import { RULES, KINDS, MILESTONES, radiusFor, speedFor } from './rules.js';
import { buildCourse } from './course.js';

const TURN = Math.PI * 2;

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

function layCourse( run ) {
	const perSecond = run.speed / run.radius;
	const options = { lesson: run.lesson, blocked: run.scenery( run.lap - 1 ) };
	run.obstacles = buildCourse( run.lap, run.random, options ).map( ( obstacle ) => ( {
		...obstacle,
		angle: obstacle.at * perSecond,
		age: 0,
		grazed: false,
		passed: false,
	} ) );
}

function setLap( run, lap ) {
	run.lap = lap;
	run.radius = radiusFor( lap );
	run.speed = speedFor( lap );
	run.lapTime = 0;
	layCourse( run );
}

/**
 * Starts a run at the flag on lap 1.
 *
 * @param {Object}   options
 * @param {number}   options.seed    Seeds the courses.
 * @param {boolean}  options.demo    Repeat lap 1 for ever, for the title screen.
 * @param {boolean}  options.lesson  Make lap 1 the scripted first lesson.
 * @param {Function} options.scenery Given the completed laps, returns the angles obstacles must keep off.
 * @return {Object} The run. Read it freely; change it through the functions here.
 */
export function createRun( { seed = 1, demo = false, lesson = true, scenery = () => [] } = {} ) {
	const run = {
		demo,
		lesson,
		scenery,
		random: seeded( seed ),
		alive: true,
		lap: 1,
		radius: 0,
		speed: 0,
		// Where the traveller is on this lap, and in total since the start.
		angle: 0,
		turned: 0,
		time: 0,
		lapTime: 0,
		height: 0,
		velocity: 0,
		grounded: true,
		// The crouch before a jump: whether it is on, how long, and whether a
		// drifting finger is holding it.
		winding: false,
		windAge: 0,
		lingering: false,
		jumpAge: 0,
		jumpHeld: false,
		buffer: 0,
		diving: false,
		ducking: 0,
		duckHeld: false,
		obstacles: [],
		events: [],
	};
	setLap( run, 1 );
	return run;
}

/** Jumps a run to the start of a lap. For the debug hook. */
export function jumpToLap( run, lap ) {
	run.angle = 0;
	run.height = 0;
	run.velocity = 0;
	run.grounded = true;
	run.winding = false;
	run.ducking = 0;
	setLap( run, Math.max( 1, Math.floor( lap ) ) );
}

/** Signed distance along the ground from the traveller to an obstacle. */
export function distanceTo( run, obstacle ) {
	return ( obstacle.angle - run.angle ) * run.radius;
}

/** Whether the traveller is ducking on the ground right now. */
export function isDucking( run ) {
	return run.grounded && run.ducking > 0;
}

function underHigh( run ) {
	return run.obstacles.some(
		( obstacle ) => obstacle.kind === 'high' && Math.abs( distanceTo( run, obstacle ) ) < KINDS.high.half + RULES.halfWidth + 0.5
	);
}

function tryJump( run ) {
	// No standing up into something overhead: the jump waits in the buffer.
	if ( ! run.grounded || run.winding || ( run.ducking > 0 && underHigh( run ) ) ) {
		return;
	}
	run.winding = true;
	run.windAge = 0;
	run.lingering = false;
	run.buffer = 0;
	run.ducking = 0;
}

function liftOff( run ) {
	run.winding = false;
	run.grounded = false;
	run.velocity = RULES.jumpVelocity;
	run.jumpAge = 0;
	run.diving = false;
	run.events.push( { type: 'jump' } );
}

function startDuck( run ) {
	run.ducking = RULES.duckTime;
	run.events.push( { type: 'duck' } );
}

/**
 * Presses a control: "jump" or "duck".
 *
 * @param {Object} run
 * @param {string} control
 */
export function press( run, control ) {
	if ( ! run.alive ) {
		return;
	}
	if ( control === 'jump' ) {
		run.jumpHeld = true;
		run.buffer = RULES.jumpBuffer;
		tryJump( run );
	} else {
		run.duckHeld = true;
		run.buffer = 0;
		// A crouch that has not lifted off yet simply stays down.
		run.winding = false;
		if ( run.grounded ) {
			if ( ! run.ducking ) {
				startDuck( run );
			}
		} else {
			// In the air, ducking is a dive that lands in a slide.
			run.diving = true;
		}
	}
}

/** Releases a control: "jump" or "duck". */
export function release( run, control ) {
	if ( control === 'jump' ) {
		run.jumpHeld = false;
		run.lingering = false;
	} else {
		run.duckHeld = false;
	}
}

/**
 * Holds the crouch a little longer. Called while the finger that pressed
 * jump is drifting down, in case it is the start of a slow swipe.
 */
export function linger( run ) {
	if ( run.winding ) {
		run.lingering = true;
	}
}

/**
 * Brings a jump straight back down, to land in a duck. For a swipe that was
 * too slow to be caught in the crouch.
 */
export function cancelJump( run ) {
	if ( run.grounded ) {
		return;
	}
	run.velocity = Math.min( run.velocity, -240 );
	run.diving = true;
	run.jumpHeld = false;
}

function fall( run, step ) {
	run.jumpAge += step;
	let gravity = RULES.gravity;
	if ( run.diving ) {
		gravity *= RULES.diveGravity;
	} else if ( run.jumpHeld && run.velocity > 0 && run.jumpAge < RULES.holdTime ) {
		gravity *= RULES.holdGravity;
	}
	run.velocity -= gravity * step;
	run.height += run.velocity * step;
	if ( run.height > 0 ) {
		return;
	}
	run.height = 0;
	run.velocity = 0;
	run.grounded = true;
	run.events.push( { type: 'land' } );
	if ( run.diving || run.duckHeld ) {
		startDuck( run );
	}
	run.diving = false;
}

function meet( run, obstacle ) {
	const kind = KINDS[ obstacle.kind ];
	const across = Math.abs( distanceTo( run, obstacle ) );
	const reach = kind.half + RULES.halfWidth;
	const feet = run.height;
	const head = feet + ( isDucking( run ) ? RULES.duckHeight : RULES.standHeight );

	if ( across < reach && feet < kind.top && head > kind.bottom ) {
		run.alive = false;
		run.events.push( { type: 'hit', obstacle } );
		return;
	}
	if ( across < reach + kind.grazeAcross && feet < kind.top + kind.grazeUp && head > kind.bottom - kind.grazeUp ) {
		obstacle.grazed = true;
	}
	if ( ! obstacle.passed && distanceTo( run, obstacle ) < -( reach + kind.grazeAcross ) ) {
		obstacle.passed = true;
		run.events.push( { type: 'pass', obstacle, grazed: obstacle.grazed } );
	}
}

/**
 * Advances a run by one fixed step. Things that happened are added to
 * run.events for the caller to read and clear: jump, land, duck, pass, lap
 * and hit.
 *
 * @param {Object} run
 * @param {number} step Seconds.
 */
export function advance( run, step ) {
	if ( ! run.alive ) {
		return;
	}
	run.time += step;
	run.lapTime += step;

	if ( run.buffer > 0 ) {
		run.buffer -= step;
		tryJump( run );
	}
	if ( run.winding ) {
		run.windAge += step;
		const held = run.lingering && run.windAge < RULES.lingerLimit;
		if ( run.windAge >= RULES.windup - 1e-9 && ! held ) {
			liftOff( run );
		}
	} else if ( ! run.grounded ) {
		fall( run, step );
		if ( run.grounded && run.buffer > 0 ) {
			tryJump( run );
		}
	}
	if ( run.ducking > 0 ) {
		run.ducking -= step;
		if ( run.ducking <= 0 ) {
			// Stay down while the control is held or something is overhead.
			run.ducking = run.duckHeld || underHigh( run ) ? step : 0;
		}
	}

	const turn = ( run.speed / run.radius ) * step;
	run.angle += turn;
	run.turned += turn;

	for ( const obstacle of run.obstacles ) {
		obstacle.age += step;
		meet( run, obstacle );
		if ( ! run.alive ) {
			return;
		}
	}

	if ( run.angle >= TURN ) {
		run.angle -= TURN;
		const laps = run.demo ? 0 : run.lap;
		setLap( run, run.demo ? 1 : run.lap + 1 );
		run.events.push( { type: 'lap', laps, milestone: MILESTONES.includes( laps ) } );
	}
}
