/**
 * Lighthouse keeper: every number that shapes play. Nothing here touches the
 * page, so the check tool in tools/ reads the same values as the game.
 *
 * Lengths are art pixels, times are seconds, angles are radians. A ship's
 * heading is measured from straight down the screen (toward the harbor),
 * positive to the right. The beam's angle is measured from straight up,
 * positive to the right.
 */

const DEGREE = Math.PI / 180;

export const RULES = {
	step: 1 / 60,
	lives: 3,
	// The session is this many nights; later ones are the endless mode.
	nights: 4,

	// The town and quay along the bottom, and the harbor water above them.
	shore: 34,
	// A ship is home once it is this far above the quay.
	arriveGap: 20,
	// The lamp's height above the quay.
	lampRise: 27,
	// The bay's sides close in from this share of the way down.
	coastStart: 0.3,
	coastMax: 13,

	// A ship never points further than this from straight down.
	fan: 65 * DEGREE,
	// How long a marked ship must be in the light before its helm answers.
	// Long enough that a beam sweeping past does nothing.
	notice: 0.25,
	// A turn may point a ship, for a moment, at something this much sooner
	// than the wreck it is turning from: the middle of the same rock.
	sooner: 0.1,
	// How close a ship's center may come to a rock's edge, or the coast.
	hitPad: 3,
	// The least extra room a late turn may leave.
	graze: 0.5,
	// A danger mark blinks for the last part of the time light can help:
	// this share of it is steady, and never less than the floor in seconds.
	// A ship sent without a study blinks when the wreck is its kind's lead
	// plus "urgent" seconds away.
	steadyShare: 2 / 3,
	steadyFloor: 0.3,
	urgent: 0.9,
	// A ship lit this soon after its mark shows, and before the mark
	// blinks, was reached swiftly.
	swift: 1,
	// Light that arrives this long after a mark starts to blink still saves
	// the ship; the spawner sends no ship for which it would not.
	blinkRoom: 0.3,
	// A save this close to the last moment is a close call.
	close: 0.5,

	beam: {
		// The beam cannot point into the town.
		limit: 80 * DEGREE,
		// The lamp's real top speed: a flick across the bay lands in well
		// under half a second. The spawner's keeper is slower than this.
		maxRate: 4,
		// How hard the lamp chases the thumb; higher is lighter.
		follow: 14,
		// Always lit around the lamp.
		glow: 9,
		// A ship counts as lit when any of its middle is in the beam.
		grace: 3,
		// Arrow keys turn the lamp this fast.
		keyRate: 1.9,
	},

	// How far the beam reaches into a fog bank.
	fogReach: 22,
	// How long a lightning strike shows the bay.
	flash: 0.5,
	// A beat after the last ship before the night ends.
	dawn: 1.2,
	// Everything stops this long on a wreck, so it can be seen.
	wreckStop: 0.9,
};

/**
 * The three ships. Speed is for a bay 300 pixels deep and scales with the
 * real one, so a crossing takes the same time on every screen.
 *
 * sense: a ship is marked, and turns when lit, once it would reach a rock
 *        within this many seconds.
 * lead:  roughly how long before the rock light stops helping; the bot
 *        and the blink of the danger mark use it, the rules do not.
 * clear: the room a lit ship leaves when it steers past something, if it
 *        has the room to; a late turn may scrape by.
 */
export const KINDS = {
	fishing: { name: 'Trawler', speed: 20, turn: 1.5, clear: 6, sense: 4.2, lead: 1 },
	schooner: { name: 'Schooner', speed: 28, turn: 0.7, clear: 7, sense: 3.8, lead: 1.3 },
	steamer: { name: 'Steamer', speed: 38, turn: 0.32, clear: 8, sense: 3.6, lead: 1.8 },
};

/**
 * What a night holds. Night 1 teaches, and every night after it turns a
 * screw: more ships in less time, a narrower beam, marks that show later,
 * pairs that fall closer together. The turning never stops. A night is
 * always one that can be cleared, but by a sharper keeper each time: the
 * spawner tests each night with the keeper described here.
 *
 * @param {number} night Counted from 1.
 * @return {Object} The night's tuning.
 */
export function nightRules( night ) {
	// tight: the least time, in seconds, between the last moments of a pair.
	const table = [
		{ fleet: [ 4, 0, 0 ], rocks: 3, fog: 0, lightning: 0, pairs: 0, lastSpawn: 20, half: 12.5, safe: 0, window: 2.2, tight: 1 },
		{ fleet: [ 3, 3, 0 ], rocks: 5, fog: 0, lightning: 2, pairs: 1, lastSpawn: 26, half: 11.25, safe: 1, window: 1.6, tight: 0.8 },
		{ fleet: [ 3, 4, 2 ], rocks: 6, fog: 1, lightning: 2, pairs: 2, lastSpawn: 30, half: 10, safe: 1, window: 1.3, tight: 0.4 },
		{ fleet: [ 3, 5, 3 ], rocks: 7, fog: 2, lightning: 3, pairs: 3, lastSpawn: 35, half: 9.5, safe: 1, window: 1.1, tight: 0.1 },
	];
	const extra = Math.max( 0, night - table.length );
	// Nights past the gentle first two.
	const late = Math.max( 0, night - 2 );
	const base = table[ Math.min( night, table.length ) - 1 ];
	const fleet = base.fleet.slice();
	// Later nights add a ship a night, steamers and schooners in turn.
	for ( let index = 0; index < Math.min( extra, 6 ); index++ ) {
		fleet[ 2 - ( index % 2 ) ]++;
	}
	const ships = fleet[ 0 ] + fleet[ 1 ] + fleet[ 2 ];
	return {
		...base,
		fleet: { fishing: fleet[ 0 ], schooner: fleet[ 1 ], steamer: fleet[ 2 ] },
		ships,
		pairs: Math.min( Math.floor( ships / 2 ) - 1, base.pairs + extra ),
		safe: extra > 2 ? 0 : base.safe,
		half: Math.max( 8, base.half - extra * 0.25 ) * DEGREE,
		// Never less than a steady moment and a blinking one.
		window: Math.max( 0.6, base.window - extra * 0.06 ),
		tight: Math.max( 0, base.tight - extra * 0.1 ),
		// Ships quicken a little every night, without end.
		speed: 1 + extra * 0.07,
		// Marks show later: a share of each kind's usual warning.
		// The squeeze starts on night 2 and is even: 1, 0.9, 0.8 and so on
		// down to half by night 6, then a little more each night.
		sense: Math.max( 0.38, night <= 6 ? 1.1 - night * 0.1 : 0.5 - ( night - 6 ) * 0.015 ),
		// How many ships may be in danger where a lamp left pointing straight
		// up would light them: the middle of the bay cannot be left empty.
		idle: Math.min( 3, night + 1 ),
		keeper: {
			// Sharper every night, quickly to a good hand by night 6 and
			// then slowly on toward the best a person can do.
			reaction: night <= 5 ? 0.5 - night * 0.05 : Math.max( 0.18, 0.25 - ( night - 5 ) * 0.01 ),
			error: Math.max( 1.5, 3.5 - late * 0.3 ) * DEGREE,
			hand: Math.min( 3.9, 2.24 + late * 0.35 ),
		},
	};
}
