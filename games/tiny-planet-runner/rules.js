/**
 * The numbers that define Tiny Planet Runner. Everything is in world units
 * (one unit is one art pixel at the closest zoom) and seconds. No DOM here,
 * so the check in tools/check-course.mjs can run the same rules in Node.
 */

export const RULES = Object.freeze( {
	// Planet. The radius grows by a fixed step, a share of the first radius.
	baseRadius: 40,
	growth: 0.13,
	// The planet is fully grown here: any wider and the camera would have to
	// pull back until the traveller could not be read on a narrow screen.
	maxRadius: 132,

	// Running. The pace holds until lap 5, then rises a little each lap.
	baseSpeed: 28,
	speedFromLap: 5,
	speedStep: 0.04,
	speedSteps: 10,

	// Jumping. A press is a short crouch, then lift-off: the crouch is what
	// lets a swipe be told from a tap before the feet leave the ground. A
	// finger that is drifting down can hold the crouch a little longer.
	windup: 0.05,
	lingerLimit: 0.25,
	// Holding eases gravity for the first moments of the rise.
	jumpVelocity: 98,
	gravity: 340,
	holdGravity: 0.4,
	holdTime: 0.14,
	diveGravity: 3,
	jumpBuffer: 0.12,

	// Ducking lasts at least this long, and longer while held.
	duckTime: 0.6,

	// The traveller's hitbox, narrower and shorter than the sprite.
	halfWidth: 2.5,
	standHeight: 13.5,
	duckHeight: 7,
} );

/**
 * Obstacle hitboxes, smaller than the art. A low one is jumped, a high one is
 * ducked: its top is out of reach of the highest jump. The graze margins say
 * how close a clean pass must come to count as a near miss.
 */
export const KINDS = Object.freeze( {
	low: Object.freeze( { half: 1.5, bottom: -99, top: 4, grazeAcross: 2, grazeUp: 3 } ),
	high: Object.freeze( { half: 3.5, bottom: 11, top: 19, grazeAcross: 1.5, grazeUp: 1.5 } ),
} );

/** Laps completed that add a landmark to the planet for the rest of the run. */
export const MILESTONES = Object.freeze( [ 3, 5, 8, 12 ] );

const TURN = Math.PI * 2;

/**
 * @param {number} lap The lap being run, from 1.
 * @return {number} Planet radius in world units.
 */
export function radiusFor( lap ) {
	return Math.min( RULES.maxRadius, RULES.baseRadius * ( 1 + RULES.growth * ( lap - 1 ) ) );
}

/**
 * @param {number} lap The lap being run, from 1.
 * @return {number} Run speed in world units a second.
 */
export function speedFor( lap ) {
	const steps = Math.max( 0, Math.min( RULES.speedSteps, lap - RULES.speedFromLap + 1 ) );
	return RULES.baseSpeed * ( 1 + RULES.speedStep * steps );
}

/**
 * @param {number} lap The lap being run, from 1.
 * @return {number} Seconds one lap takes.
 */
export function lapSeconds( lap ) {
	return ( TURN * radiusFor( lap ) ) / speedFor( lap );
}
