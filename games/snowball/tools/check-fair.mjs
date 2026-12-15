/**
 * Rolls whole runs of Snowball headless, many times, and searches every
 * chunk of the mountain for a way through, to check that every chunk can
 * be got through at any size, that gates can be read in time, and that
 * runs come out the shape they should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/snowball/tools/check-fair.mjs
 *
 * It lays out real mountains (plan.js), runs the real simulation (sim.js)
 * and rolls it with players made of numbers (bot.js), seeded as the page
 * seeds them, so a failing run can be watched: open
 * ?debug=1&seed=N&autoplay=1&bot=NAME.
 *
 *   1. The same seed and the same player give the same run.
 *   2. No two runs follow the same script: nearly every mountain has its
 *      own order of chunks, and every chunk, and its mirror, turns up.
 *   3. The mountain is built in order: the opening stretch with nothing
 *      in it, then the four zones, each from its own chunks only, as many
 *      as it draws. Nobody is knocked in the first four seconds.
 *   4. Every chunk can be got through at every size. A search over where
 *      to steer, with the real physics, from either side and at sizes from
 *      the least to the most, finds a way that never breaks the ball,
 *      takes at most one knock, and none at all for a ball up to size 40;
 *      a ball up to size 24 gets through without being held up by a fence,
 *      and no chunk of the final descent drops a ball of any size into a
 *      gully, where the avalanche would gain on it.
 *   5. Gates are read in time: at the fastest a ball ever rolls, the
 *      whole sign of every gap, fence, bridge and thing to roll up, at the
 *      size it is drawn on each phone, is on the screen at least 1.2 s
 *      before the ball first touches its gate, at any size, and each says
 *      the size it takes:
 *      a gap's sign is its width.
 *   6. A run is two to three minutes: nine in ten of the average player's
 *      runs to the village take 120 to 180 s, and none by anyone over 200.
 *   7. Size is felt: powder grows the ball by what the rules say, and a
 *      big one by less, packed snow a little, ice not at all, bare ground
 *      wears it; a big ball
 *      rolls at least half as fast again as a small one; a knock leaves
 *      three quarters of it, one rock is one knock, and under the least
 *      size it breaks apart.
 *   8. Players come out apart: one who never steers, and one who sweeps
 *      blindly from bank to bank, break apart; the average player reaches
 *      the village; sloppy, average and sharp end in that order of size,
 *      clearly; and the average player is seldom at the biggest size there
 *      is, so there is always more to grow.
 *   9. The endings are all reached, at least three of them often, and no
 *      one ending is what the average player gets almost every time. The
 *      smallest is rare and mostly sloppy; a snowman or the doorstop is
 *      the average player's usual end; the giant comes to under a third of
 *      average runs and to more sharp or greedy ones.
 *  10. Greed pays, and costs: ribbons of deep powder lie among the
 *      hazards, so a greedy player ends at least 6 bigger than a timid one
 *      and is knocked half as many times again for it, and the average
 *      player meets gaps in the rocky pass too narrow for the ball as it is.
 *  11. The avalanche: it sets off in the final descent of every run that
 *      gets there; a ball that rolls clean through it is never caught, nor
 *      one that drags along a bank all the way down, nor
 *      is any ball that is not knocked, over 150 final descents rolled from
 *      their start at every size by two players; it buries 3% to 20% of a
 *      sloppy player's runs and at most 5% of an average one's; a close
 *      shave is paid for in size and points; it
 *      comes on screen for many average players, and buries few of them.
 *  12. Rolling things up: only when touching and big enough, every one is
 *      stuck in the ball for good, and the average player rolls up a few
 *      each run. Bumping one costs no size.
 *  13. Every gate does what its sign says, its tick or cross agreeing with
 *      what happens even for a ball a fraction either side of its number,
 *      by the size the HUD shows: a ball fits a gap as wide as it
 *      is, and one wider is knocked; a fence is smashed by a ball its size
 *      or bigger, and stops a smaller one, which slides out at the open end
 *      within two seconds; a bridge holds a ball its size and smaller, and
 *      a bigger one falls to the slower gully, unhurt; a ramp throws the
 *      ball for as long as the rules say and powder under it, plain or
 *      deep, grows the ball.
 *  14. The finish is a thrill: the average player is 40% faster in the
 *      final descent than on the upper slope, and it lasts about half a
 *      minute.
 *  15. Sound is low key: no sound, rumble or step of the tune is louder
 *      than 0.05 with its notes added up, nor anything playing together
 *      through whole runs with the music and the rumble on, nor every sound
 *      there is played at once; all are sine or
 *      triangle waves, none longer than 1.2 s; the rumble deepens as the
 *      ball grows and never sounds more than three times a second; and
 *      what the mixer plays whole are sounds there are.
 *  16. Nothing throws and nothing leaves the course, whatever the thumb does.
 *  17. The score is the final size times ten and what each award paid as
 *      it came, added up apart from the run's own tally; a run that never
 *      reaches the village scores only the second. Nothing is told after
 *      the end of a run in the moment it ends.
 *  18. Never a dull stretch: the average player never rolls more than 8 s
 *      without something new to steer for or away from, up to the end.
 *  19. A knock throws its chunk out ahead, and a ball that rolls over it
 *      gets half of it back.
 *  20. The bots see only what the smallest screen shows when they decide:
 *      a rock just past its top changes nothing in how they weigh a line.
 *
 * To see that the check can fail, break one rule on purpose with
 * --break=NAME. Each must end with the failure named and exit code 1: see
 * BREAKS below, and check-breaks.mjs, which runs every one of them.
 */

import { STEP, COURSE, BALL, GROW, SPEED, THINGS, ZONES, ENDINGS, AVALANCHE, SCORE, cruise, growth, passes } from '../rules.js';
import { createPlan, planOf, CHUNKS, DRAWS, START, PLAN } from '../plan.js';
import { createRun, advance, stepBall, createBall, copyBall, aim, SIM, AHEAD } from '../sim.js';
import { createBot, drive, tryOut, PROFILES, SIGHT } from '../bot.js';
import { SOUNDS, rumble, rumbleEvery, tuneStep, peak, createMixer, level, MIX, RUMBLE, TUNE } from '../audio.js';
import { createLayout, stageFor, AHEAD_LEAST } from '../layout.js';
import { signReach, glyphFor, SIGN_AT } from '../render.js';

const MODES = [ 'dice', 'fixed', 'narrow', 'solid', 'early', 'long', 'endless', 'armour', 'glass', 'harsh', 'greedy', 'starved', 'flat', 'unbreakable', 'forgetful', 'grabby', 'floaty', 'wall', 'flimsy', 'idle', 'swift', 'harmless', 'hasty', 'stingy', 'samey', 'calm', 'blare', 'drone', 'flatrumble', 'leaky', 'padded', 'liar', 'flatgrow', 'ghostly', 'sticky', 'loudtune', 'square', 'unmixed', 'gully', 'lowcap', 'shallow', 'sparse', 'lost', 'unpaid', 'reckless', 'easygiant', 'nopebble', 'rawsize', 'shallowland', 'grind', 'peek', 'tallsign', 'stalefirst', 'overfirst' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
const RUNS = Number( args.runs ) || 30;
const SEEDS = Number( args.seeds ) || 200;
const FINALS = Number( args.finals ) || 150;

// Each break, and what it changes.
const BREAKS = {
	dice: () => ( PLAN.dice = true ),
	fixed: () => ( PLAN.fixed = true ),
	narrow: () => ( PLAN.narrow = true ),
	solid: () => ( PLAN.solid = true ),
	early: () => ( PLAN.early = true ),
	long: () => ( PLAN.long = true ),
	endless: () => ( SIM.endless = true ),
	armour: () => ( SIM.armour = true ),
	glass: () => ( SIM.glass = true ),
	harsh: () => ( SIM.harsh = true ),
	greedy: () => ( SIM.greedy = true ),
	starved: () => ( SIM.starved = true ),
	flat: () => ( SIM.flat = true ),
	unbreakable: () => ( SIM.unbreakable = true ),
	forgetful: () => ( SIM.forgetful = true ),
	grabby: () => ( SIM.grabby = true ),
	floaty: () => ( SIM.floaty = true ),
	wall: () => ( SIM.wall = true ),
	flimsy: () => ( SIM.flimsy = true ),
	idle: () => ( SIM.idle = true ),
	swift: () => ( SIM.swift = true ),
	harmless: () => ( AVALANCHE.pace = 0.85 ),
	hasty: () => ( SPEED.most = 240 ) && ( SPEED.per = 3 ),
	stingy: () => Object.values( THINGS.pickups ).forEach( ( each ) => ( each.least = 80 ) ),
	samey: () => ENDINGS.slice( 1 ).forEach( ( each ) => ( each.least = 99 ) ),
	calm: () => ( SPEED.zones = [ 0, 0, 0, 0 ] ),
	blare: () => ( SOUNDS.hit[ 0 ][ 1 ].volume = 0.06 ),
	drone: () => ( RUMBLE.turn = 0.03 ),
	flatrumble: () => ( RUMBLE.deepen = 0 ),
	leaky: () => ( SIM.leaky = true ),
	padded: () => ( SIM.padded = true ),
	liar: () => ( PLAN.liar = true ),
	flatgrow: () => Object.assign( GROW, { ref: 1e6, most: 1 } ),
	ghostly: () => ( SIM.ghostly = true ),
	sticky: () => ( THINGS.fence.slide = 6 ),
	loudtune: () => ( TUNE.volume.bass = 0.06 ),
	square: () => ( SOUNDS.tap[ 0 ][ 1 ].wave = 'square' ),
	unmixed: () => ( MIX.duck = false ),
	gully: () => ( PLAN.gully = true ),
	lowcap: () => ( BALL.most = 32 ),
	shallow: () => ( GROW.deep = GROW.powder ),
	sparse: () => ( PLAN.sparse = true ),
	lost: () => ( SIM.lost = true ),
	unpaid: () => ( SIM.unpaid = true ),
	reckless: () => Object.assign( PROFILES.timid, { fear: 0.1, berth: 0 } ),
	easygiant: () => ( ENDINGS[ 3 ].least = 36 ),
	nopebble: () => ( ENDINGS[ 1 ].least = 10 ),
	rawsize: () => ( SIM.rawgate = true ),
	shallowland: () => ( SIM.shallowland = true ),
	grind: () => ( SIM.grind = true ),
	peek: () => ( SIGHT.limited = false ),
	tallsign: () => ( SIGN_AT.gap.lift = 30 ),
	stalefirst: () => ( MIX.first.splice( 0, MIX.first.length, 'strike' ) ),
	overfirst: () => ( SIM.overfirst = true ),
};
BREAKS[ sabotage ]?.();

let failures = 0;
const started = Date.now();
const bar = ( ok, label, measured, wanted ) => {
	if ( args.time ) {
		console.log( `    ${ ( ( Date.now() - started ) / 1000 ).toFixed( 1 ) } s` );
	}
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( args.bars ) {
		console.log( `#bar\t${ ok ? 'ok' : 'FAIL' }\t${ label.replace( /\d+(\.\d+)?/g, '#' ) }` );
	}
	failures += ok ? 0 : 1;
};
const median = ( list ) => {
	const sorted = [ ...list ].sort( ( a, b ) => a - b );
	return sorted.length ? sorted[ Math.floor( sorted.length / 2 ) ] : NaN;
};
const mean = ( list ) => ( list.length ? list.reduce( ( a, b ) => a + b, 0 ) / list.length : NaN );
const share = ( list, test ) => ( list.length ? list.filter( test ).length / list.length : 0 );
const fixed = ( value, places = 1 ) => ( Number.isFinite( value ) ? value.toFixed( places ) : String( value ) );
const pct = ( value ) => `${ Math.round( value * 100 ) }%`;

/** Rolls one run with a bot, and says what happened in it. */
function play( name, seed, { limit = 400 } = {} ) {
	const run = createRun( { seed } );
	const bot = createBot( name, seed );
	const seen = { gaps: 0, narrow: 0, firstKnock: Infinity, knocks: [], speed: [ [], [], [], [] ], sounds: [], avalancheAt: null, finalFrom: run.plan.zones[ 3 ].from, finalClean: true, buriedClean: false, quiet: 0, quietAt: 0, shaves: [] };
	// Everything there is to steer for or away from, in the order it comes into sight.
	const things = run.plan.parts.filter( ( part ) => [ 'rock', 'tree', 'pickup', 'gap', 'fence', 'crevasse', 'ramp' ].includes( part.type ) || part.kind === 'deep' ).map( ( part ) => part.s0 ).sort( ( a, b ) => a - b );
	let next = 0;
	let lastSeen = 0;
	// Every opening of every row of boulders in the rocky pass, met in turn, and what each award was worth as it came.
	const openings = run.plan.parts.filter( ( part ) => part.type === 'gap' && part.zone === 2 ).sort( ( a, b ) => a.s - b.s );
	let nextOpening = 0;
	seen.paid = 0;
	seen.afterOver = 0;
	while ( ! run.over && run.time < limit ) {
		drive( bot, run );
		advance( run );
		seen.speed[ run.zone ].push( run.ball.speed );
		while ( next < things.length && things[ next ] <= run.ball.s + AHEAD ) {
			if ( run.time - lastSeen > seen.quiet ) {
				seen.quiet = run.time - lastSeen;
				seen.quietAt = run.ball.s;
			}
			lastSeen = run.time;
			next++;
		}
		// The ball meets a row when its front reaches it: its size then, by the size the HUD shows, against each opening.
		while ( nextOpening < openings.length && run.ball.s + run.ball.size / 2 >= openings[ nextOpening ].s ) {
			seen.gaps++;
			seen.narrow += passes( true, run.ball.size, openings[ nextOpening ].size ) ? 0 : 1;
			nextOpening++;
		}
		const overAt = run.events.findIndex( ( event ) => event.type === 'over' );
		if ( overAt >= 0 && overAt < run.events.length - 1 ) {
			seen.afterOver++;
		}
		for ( const event of run.events ) {
			seen.paid += [ 'pickup', 'smash', 'landing', 'shave' ].includes( event.type ) ? event.worth : 0;
			seen.sounds.push( [ run.time, event ] );
			if ( event.type === 'hit' ) {
				seen.firstKnock = Math.min( seen.firstKnock, run.time );
				if ( run.zone === 3 ) {
					seen.finalClean = false;
				}
			}
			if ( ( event.type === 'blocked' || event.type === 'fell' || event.type === 'bump' ) && run.zone === 3 ) {
				seen.finalClean = false;
			}
			if ( event.type === 'avalanche' ) {
				seen.avalancheAt = run.ball.s;
			}
			if ( event.type === 'shave' ) {
				seen.shaves.push( event );
			}
		}
		run.events.length = 0;
	}
	seen.buriedClean = run.ended === 'buried' && seen.finalClean;
	// And the stretch from the last new thing to the end of the run, the village included.
	if ( run.time - lastSeen > seen.quiet ) {
		seen.quiet = run.time - lastSeen;
		seen.quietAt = run.ball.s;
	}
	return { name, seed, run, seen, time: run.time, ended: run.ended, ending: run.ending, size: run.finalSize, stats: run.stats };
}

console.log( `Snowball fairness check${ sabotage ? ` (broken on purpose: ${ sabotage })` : '' }` );

// 1. The same seed and the same player give the same run.
console.log( '\n1. Repeatable' );
{
	const sign = ( result ) => JSON.stringify( [ result.time, result.ended, result.size, result.run.score, result.stats.hits, result.run.plan.chunks.map( ( chunk ) => chunk.key + chunk.mirror ) ] );
	const same = [ 3, 11, 29 ].every( ( seed ) => sign( play( 'average', seed ) ) === sign( play( 'average', seed ) ) );
	bar( same, 'the same seed and player give the same run', same ? 'the same, three times over' : 'different', 'identical' );
}

// 2. No two runs follow the same script.
console.log( '\n2. Every run its own' );
{
	const orders = new Map();
	const used = new Set();
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		const plan = createPlan( seed );
		const order = plan.chunks.map( ( chunk ) => chunk.key + ( chunk.mirror ? '~' : '' ) ).join( ',' );
		orders.set( order, ( orders.get( order ) || 0 ) + 1 );
		plan.chunks.forEach( ( chunk ) => used.add( chunk.key + ( chunk.mirror ? '~' : '' ) ) );
	}
	const alone = [ ...orders.values() ].filter( ( count ) => count === 1 ).length / SEEDS;
	bar( alone >= 0.95, 'mountains with an order of chunks no other has', pct( alone ), 'at least 95%' );
	const every = Object.values( CHUNKS ).flat().flatMap( ( chunk ) => [ chunk.key, `${ chunk.key }~` ] );
	const missing = every.filter( ( key ) => ! used.has( key ) );
	bar( ! missing.length, 'chunks and mirrors that never turn up', missing.length ? missing.slice( 0, 6 ).join( ', ' ) : 'none', 'none' );
}

// 3. The mountain is built in order.
console.log( '\n3. Built in order' );
{
	let wrong = '';
	for ( let seed = 1; seed <= 60 && ! wrong; seed++ ) {
		const plan = createPlan( seed );
		if ( plan.chunks[ 0 ].key !== START.key ) {
			wrong = `seed ${ seed } does not open with the start`;
		}
		ZONES.forEach( ( zone, which ) => {
			const mine = plan.chunks.filter( ( chunk ) => chunk.zone === which && chunk.key !== START.key );
			if ( mine.length !== DRAWS[ zone.key ] || mine.some( ( chunk ) => ! CHUNKS[ zone.key ].some( ( each ) => each.key === chunk.key ) ) ) {
				wrong ||= `seed ${ seed }: ${ zone.name } has ${ mine.map( ( chunk ) => chunk.key ).join( ', ' ) }`;
			}
		} );
		const zones = plan.chunks.map( ( chunk ) => chunk.zone );
		if ( zones.some( ( zone, index ) => index && zone < zones[ index - 1 ] ) ) {
			wrong ||= `seed ${ seed }: zones out of order`;
		}
	}
	bar( ! wrong, 'zones in order, each from its own chunks, as many as it draws', wrong || 'every mountain', 'every mountain' );
	const opening = createPlan( 1 ).parts.filter( ( part ) => part.s < START.length && [ 'rock', 'tree', 'fence', 'crevasse', 'pickup' ].includes( part.type ) );
	bar( ! opening.length, 'things in the way in the opening stretch', opening.length, 'none' );
}

// The players, each over the same seeds.
const PLAYERS = [ 'never', 'wild', 'sloppy', 'average', 'sharp', 'greedy', 'timid' ];
const results = {};
for ( const name of PLAYERS ) {
	// The sloppy player is cheap to roll and its burials are rare by design, so it always rolls at least forty.
	const count = name === 'never' || name === 'wild' ? Math.min( RUNS, 20 ) : name === 'sharp' ? Math.ceil( RUNS / 2 ) : name === 'sloppy' ? Math.max( RUNS, 40 ) : RUNS;
	results[ name ] = Array.from( { length: count }, ( each, index ) => play( name, 1001 + index * 7919 ) );
}
const all = Object.values( results ).flat();
const arrived = ( name ) => results[ name ].filter( ( result ) => result.ended === 'village' );
{
	const early = all.filter( ( result ) => result.seen.firstKnock < 4 );
	bar( ! early.length, 'runs knocked in the first 4 s', early.length ? `${ early.length }, as ${ early[ 0 ].name } on seed ${ early[ 0 ].seed }` : 'none', 'none' );
}

// 4. Every chunk can be got through at every size.
console.log( '\n4. Every chunk at every size' );
{
	const SIZES = args.quick ? [ 6.5, 24, BALL.most ] : [ 6.5, 12, 24, 40, 56, BALL.most ];
	// The biggest ball each zone lets through without a knock, by some way: about as big as a good player is by then.
	// Bigger than that, a gate bites.
	const FREE = { upper: 28, forest: 34, rocky: 40, final: 46 };
	// Fewest knocks; then, in the final descent, where the avalanche is, fewest drops into a gully; then fewest fences.
	const better = ( a, b ) => ( a.knocks !== b.knocks ? a.knocks < b.knocks : a.falls !== b.falls ? a.falls < b.falls : a.blocks !== b.blocks ? a.blocks < b.blocks : a.ball.size > b.ball.size );
	/** The best way through a chunk from a size and a side: fewest knocks, then fewest fences, then biggest. */
	const search = ( zone, key, size, x ) => {
		const run = createRun( { seed: 1, only: [ [ zone, key, false ] ], size, x } );
		const end = run.plan.chunks[ 0 ].to + 10;
		let nodes = [ { ball: run.ball, taken: new Map(), knocks: 0, blocks: 0, falls: 0, time: 0 } ];
		// No chunk takes half a minute to roll through: a way still on it by then has stopped.
		while ( nodes.some( ( node ) => node.ball.s < end && node.time < 30 ) ) {
			const next = new Map();
			let done = 0;
			for ( const node of nodes ) {
				if ( node.ball.s >= end || node.time >= 30 ) {
					next.set( `done${ done++ }`, node );
					continue;
				}
				for ( let target = COURSE.bank; target <= COURSE.width - COURSE.bank; target += 10 ) {
					const ball = copyBall( node.ball );
					const taken = new Map( node.taken );
					const events = [];
					let time = node.time;
					for ( let step = 0; step < 10; step++ ) {
						time += STEP;
						stepBall( ball, run.plan, target, time, taken, events );
					}
					if ( ball.broke ) {
						continue;
					}
					const child = { ball, taken, time, knocks: node.knocks + events.filter( ( event ) => event.type === 'hit' ).length, blocks: node.blocks + events.filter( ( event ) => event.type === 'blocked' ).length, falls: node.falls + ( zone === 'final' ? events.filter( ( event ) => event.type === 'fell' ).length : 0 ) };
					// One way kept for each place across, so the search never bunches up on one side.
					const place = `${ Math.round( ball.x / 6 ) },${ ball.blocked ? 1 : 0 }`;
					if ( ! next.has( place ) || better( child, next.get( place ) ) ) {
						next.set( place, child );
					}
				}
			}
			nodes = [ ...next.values() ];
			if ( ! nodes.length ) {
				return { broke: true };
			}
		}
		const through = nodes.filter( ( node ) => node.ball.s >= end );
		return through.length ? through.sort( ( a, b ) => ( better( a, b ) ? -1 : 1 ) )[ 0 ] : { broke: true };
	};
	const broke = [];
	const knocked = [];
	const twice = [];
	const held = [];
	const dropped = [];
	for ( const [ zone, list ] of Object.entries( CHUNKS ) ) {
		for ( const chunk of list ) {
			// Each row of boulders or pines may cost a ball too big for every opening in it one knock, and no more.
			const rows = Math.max( 1, new Set( chunk.parts.filter( ( part ) => part.type === 'gap' ).map( ( part ) => part.y ) ).size );
			for ( const size of [ ...new Set( [ ...SIZES, FREE[ zone ] ] ) ] ) {
				for ( const x of [ 30, 150 ] ) {
					const t0 = Date.now();
					const way = search( zone, chunk.key, size, x );
					if ( args.time ) {
						console.log( `      ${ chunk.key } ${ size } ${ x }: ${ Date.now() - t0 } ms at ${ ( ( Date.now() - started ) / 1000 ).toFixed( 1 ) } s` );
					}
					const name = `${ chunk.key } at size ${ size } from x ${ x }`;
					if ( way.broke ) {
						broke.push( name );
					} else {
						if ( size <= FREE[ zone ] && way.knocks > 0 ) {
							knocked.push( `${ name }: ${ way.knocks }` );
						}
						// A ball bigger than any the slope was first laid out for may take one more among loose rocks.
						if ( way.knocks > rows + ( size > 56 ? 1 : 0 ) ) {
							twice.push( `${ name }: ${ way.knocks } for ${ rows } ${ rows === 1 ? 'row' : 'rows' }` );
						}
						if ( size <= 24 && way.blocks > 0 ) {
							held.push( name );
						}
						if ( way.falls > 0 ) {
							dropped.push( name );
						}
					}
				}
			}
		}
	}
	const total = broke.length + Object.values( CHUNKS ).flat().length * 2;
	bar( ! broke.length, 'chunk, size and side with no way through that holds together', broke.length ? `${ broke.length }: ${ broke.slice( 0, 3 ).join( '; ' ) }` : `none, of ${ total - broke.length } chunks and sides at every size`, 'none' );
	bar( ! knocked.length, `ways through that take a knock, for a ball as big as its zone lets by free (${ Object.values( FREE ).join( ', ' ) })`, knocked.length ? `${ knocked.length }: ${ knocked.slice( 0, 3 ).join( '; ' ) }` : 'none', 'none' );
	bar( ! twice.length, 'ways through for any size that take more than one knock a row of boulders or pines', twice.length ? `${ twice.length }: ${ twice.slice( 0, 3 ).join( '; ' ) }` : 'none', 'none' );
	bar( ! held.length, 'ways through for a ball up to size 24 that are held up by a fence', held.length ? `${ held.length }: ${ held.slice( 0, 3 ).join( '; ' ) }` : 'none', 'none' );
	bar( ! dropped.length, 'ways through a chunk of the final descent, at any size, that drop into a gully', dropped.length ? `${ dropped.length }: ${ dropped.slice( 0, 3 ).join( '; ' ) }` : 'none', 'none' );
}

// 5. Gates are read in time.
console.log( '\n5. Read in time' );
{
	const SCREENS = [ [ 390, 844, 3 ], [ 320, 568, 2 ], [ 360, 640, 3 ], [ 430, 932, 3 ], [ 320, 480, 2 ], [ 320, 568, 1 ] ];
	const fastest = Math.max( ...Array.from( { length: BALL.most - BALL.least + 1 }, ( each, index ) => cruise( BALL.least + index, 3 ) ) );
	// On each phone, the slope ahead under the coaching, less how far above its gate the tallest sign reaches at the
	// scale signs are drawn there: the whole sign is on the screen from then until the fastest ball gets to the gate.
	let worst = null;
	for ( const [ width, height, ratio ] of SCREENS ) {
		const stage = stageFor( width, height, ratio );
		const layout = createLayout( { ...stage, hud: 58 } );
		const scale = glyphFor( stage.pixel );
		// Measured to where the ball first meets each gate: the front of the ball, which the camera follows, a boulder's
		// reach short of a row of them, or at a fence; the front less the reach of the thing itself at something to roll up; its middle, which
		// is the ball's radius further on, at a crevasse; taken here at the smallest ball, which gives it least.
		const meet = { gap: THINGS.boulder, fence: 0, pickup: Math.max( ...Object.values( THINGS.pickups ).map( ( each ) => each.radius ) ), crevasse: -BALL.least / 2 };
		const [ kind, reach ] = Object.keys( SIGN_AT ).map( ( each ) => [ each, signReach( each, scale ) + meet[ each ] ] ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] )[ 0 ];
		const lead = ( layout.ahead - reach ) / fastest;
		if ( ! worst || lead < worst.lead ) {
			worst = { lead, width, height, ratio, kind, reach, ahead: layout.ahead };
		}
	}
	bar( worst.lead >= 1.2 && worst.ahead >= AHEAD_LEAST, 'seconds a whole sign is on the screen before the fastest ball first touches its gate, on the worst phone', `${ fixed( worst.lead, 2 ) } s, a ${ worst.kind }'s sign reaching ${ worst.reach } over ${ worst.ahead } units of slope, at ${ worst.width } by ${ worst.height }`, `at least 1.2 s, and ${ AHEAD_LEAST } units` );
	let unsigned = '';
	for ( const part of [ 1, 2, 3, 4, 5 ].flatMap( ( seed ) => createPlan( seed ).parts ) ) {
		if ( part.type === 'gap' && part.size !== Math.round( part.x1 - part.x0 ) ) {
			unsigned ||= `a gap ${ Math.round( part.x1 - part.x0 ) } wide says ${ part.size }`;
		}
		if ( part.type === 'fence' && ! ( part.least > 0 ) ) {
			unsigned ||= 'a fence with no size';
		}
		if ( part.type === 'crevasse' && ! ( part.most > 0 ) ) {
			unsigned ||= 'a bridge with no size';
		}
	}
	bar( ! unsigned, 'gates whose sign is not the size they take', unsigned || 'none', 'none' );
}

// 6. A run is two to three minutes.
console.log( '\n6. Two to three minutes' );
{
	const times = arrived( 'average' ).map( ( result ) => result.time );
	const inside = share( times, ( time ) => time >= 120 && time <= 180 );
	bar( times.length && inside >= 0.9, 'average runs to the village that take 120 to 180 s', `${ pct( inside ) }, median ${ fixed( median( times ) ) } s`, 'at least 90%' );
	const longest = Math.max( ...all.map( ( result ) => result.time ) );
	bar( longest <= 200, 'the longest run by anyone', `${ fixed( longest ) } s`, 'at most 200 s' );
}

// 7. Size is felt.
console.log( '\n7. Size is felt' );
{
	/** Rolls a ball straight down a stretch of one kind of ground, and says how much it grew for each unit. */
	const measured = ( kind ) => {
		const plan = planOf( kind === 'packed' ? [] : [ { type: 'surface', kind, x: 90, s: 600, rx: 80, ry: 600 } ], 1200 );
		const ball = createBall( 90, 30, 100 );
		const from = { s: ball.s, size: ball.size };
		const taken = new Map();
		for ( let step = 0; step < 240; step++ ) {
			stepBall( ball, plan, 90, step * STEP, taken, [] );
		}
		return ( ball.size - from.size ) / ( ball.s - from.s );
	};
	const rates = Object.fromEntries( [ 'powder', 'packed', 'ice', 'bare' ].map( ( kind ) => [ kind, measured( kind ) ] ) );
	const close = ( got, want ) => Math.abs( got - want ) <= Math.abs( want ) * 0.05 + 1e-9;
	const kinds = [ 'powder', 'packed', 'ice', 'bare' ];
	bar( kinds.every( ( kind ) => close( rates[ kind ], growth( kind, 30 ) ) ) && rates.powder > rates.packed * 4 && rates.packed > 0 && rates.bare < 0, 'growth for each unit rolled by a ball of size 30 on powder, packed snow, ice and bare ground', kinds.map( ( kind ) => `${ kind } ${ fixed( rates[ kind ] * 1000, 2 ) }` ).join( ', ' ) + ' per thousand', `as the rules say: ${ kinds.map( ( kind ) => `${ kind } ${ fixed( growth( kind, 30 ) * 1000, 2 ) }` ).join( ', ' ) }` );
	bar( growth( 'powder', 48 ) < growth( 'powder', 24 ) && growth( 'powder', 24 ) < growth( 'powder', 12 ), 'growth on powder at sizes 12, 24 and 48', [ 12, 24, 48 ].map( ( size ) => fixed( growth( 'powder', size ) * 1000, 2 ) ).join( ', ' ) + ' per thousand', 'less for a bigger ball' );
	const pace = ( size ) => {
		const plan = planOf( [], 2000 );
		const ball = createBall( 90, size, 100 );
		for ( let step = 0; step < 60; step++ ) {
			stepBall( ball, plan, 90, step * STEP, new Map(), [] );
		}
		return ball.speed;
	};
	const ratio = pace( 50 ) / pace( 12 );
	bar( ratio >= 1.5, 'how much faster a ball of size 50 rolls than one of size 12', `${ fixed( ratio, 2 ) } times`, 'at least 1.5 times' );
	/** Rolls a ball into one rock, aiming through it, and counts the knocks. */
	const knock = ( size ) => {
		const plan = planOf( [ { type: 'rock', x: 90, s: 200, r: 7 } ], 600 );
		const ball = createBall( 90, size, 100 );
		const events = [];
		for ( let step = 0; step < 180 && ! ball.broke; step++ ) {
			stepBall( ball, plan, 90, step * STEP, new Map(), events );
		}
		return { ball, hits: events.filter( ( event ) => event.type === 'hit' ) };
	};
	const one = knock( 30 );
	const left = one.hits.length ? one.hits[ 0 ].size / one.hits[ 0 ].was : 1;
	bar( Math.abs( left - BALL.chip ) < 0.01, 'what a knock leaves of the ball', pct( left ), `${ pct( BALL.chip ) }` );
	bar( one.hits.length === 1, 'knocks from one rock, steering straight at it', one.hits.length, 'one' );
	const small = knock( 7 );
	bar( small.ball.broke, 'a ball of size 7 knocked under the least size', small.ball.broke ? 'breaks apart' : `holds together at ${ fixed( small.ball.size ) }`, `breaks apart under ${ BALL.least }` );
}

// 8. Players come out apart.
console.log( '\n8. Players apart' );
{
	for ( const name of [ 'never', 'wild' ] ) {
		const broke = share( results[ name ], ( result ) => result.ended === 'broke' );
		bar( broke >= 0.9, `runs by a player who ${ name === 'never' ? 'never steers' : 'sweeps blindly' } that break apart`, pct( broke ), 'at least 90%' );
	}
	const reach = share( results.average, ( result ) => result.ended === 'village' );
	bar( reach >= 0.85, 'average runs that reach the village', pct( reach ), 'at least 85%' );
	const sizes = Object.fromEntries( [ 'sloppy', 'average', 'sharp' ].map( ( name ) => [ name, median( results[ name ].map( ( result ) => ( result.ended === 'village' ? result.size : 0 ) ) ) ] ) );
	bar( sizes.average - sizes.sloppy >= 4 && sizes.sharp - sizes.average >= 4, 'median final size, sloppy, average and sharp', `${ sizes.sloppy }, ${ sizes.average }, ${ sizes.sharp }`, 'in that order, each at least 4 apart' );
	const topped = share( arrived( 'average' ), ( result ) => result.size >= BALL.most - 1 );
	bar( topped <= 0.25, 'average runs that end at the biggest size there is', pct( topped ), 'at most 25%' );
}

// 9. The endings.
console.log( '\n9. Endings' );
{
	const reached = [ 'sloppy', 'average', 'sharp', 'greedy', 'timid' ].flatMap( arrived );
	const counts = Object.fromEntries( ENDINGS.map( ( ending ) => [ ending.key, reached.filter( ( result ) => result.ending === ending.key ).length ] ) );
	const never = ENDINGS.filter( ( ending ) => ! counts[ ending.key ] ).map( ( ending ) => ending.key );
	bar( ! never.length, 'endings nobody reaches', never.length ? never.join( ', ' ) : 'none', 'none' );
	const often = ENDINGS.filter( ( ending ) => counts[ ending.key ] >= reached.length * 0.05 ).length;
	bar( often >= 3, 'endings reached in at least 5% of runs to the village', `${ often }: ${ Object.entries( counts ).map( ( [ key, count ] ) => `${ key } ${ count }` ).join( ', ' ) }`, 'at least three' );
	// The spread: the smallest ending is a real but rare one, mostly for a sloppy or knocked-about run; a snowman or
	// the doorstop is the usual end for an average player; the giant is mostly for sharp or greedy play.
	// Each kind of player counts the same, however many of its runs are rolled.
	const kinds = [ 'sloppy', 'average', 'sharp', 'greedy', 'timid' ];
	const rare = mean( kinds.map( ( name ) => share( results[ name ], ( result ) => result.ending === 'pebble' ) ) );
	const sloppyPebbles = results.sloppy.filter( ( result ) => result.ending === 'pebble' ).length;
	const otherPebbles = kinds.slice( 1 ).reduce( ( sum, name ) => sum + results[ name ].filter( ( result ) => result.ending === 'pebble' ).length, 0 );
	bar( sloppyPebbles >= 1 && rare <= 0.15, 'runs that end at a child\'s boots, over the five kinds of player alike, and how many are sloppy ones', `${ pct( rare ) }, ${ sloppyPebbles } sloppy and ${ otherPebbles } others`, 'some sloppy ones, and at most 15% in all' );
	const average = results.average;
	const usual = share( average, ( result ) => result.ending === 'snowman' || result.ending === 'door' );
	const giant = share( average, ( result ) => result.ending === 'giant' );
	const bold = share( [ ...results.sharp, ...results.greedy ], ( result ) => result.ending === 'giant' );
	bar( usual >= 0.5 && giant <= 0.33 && bold > giant, 'average runs that end as a snowman or the doorstop, average and sharp or greedy runs that end as the giant', `${ pct( usual ) }; giant ${ pct( giant ) } and ${ pct( bold ) }`, 'at least half; under a third, and more for sharp or greedy' );
	const most = Math.max( ...ENDINGS.map( ( ending ) => share( arrived( 'average' ), ( result ) => result.ending === ending.key ) ) );
	bar( most <= 0.75, 'the share of average runs that get the commonest ending', pct( most ), 'at most 75%' );
}

// 10. Growing is a dilemma.
console.log( '\n10. The dilemma' );
{
	const ended = ( name ) => median( results[ name ].map( ( result ) => ( result.ended === 'village' ? result.size : 0 ) ) );
	const greedy = ended( 'greedy' );
	const timid = ended( 'timid' );
	const knocks = [ mean( results.greedy.map( ( result ) => result.stats.hits ) ), mean( results.timid.map( ( result ) => result.stats.hits ) ) ];
	bar( greedy >= timid + 6, 'median final size, a greedy player and a timid one', `${ greedy } and ${ timid }`, 'at least 6 more for the greedy player' );
	bar( knocks[ 0 ] >= knocks[ 1 ] * 1.5, 'knocks a run, greedy and timid', `${ fixed( knocks[ 0 ] ) } and ${ fixed( knocks[ 1 ] ) }`, 'half as many again for the greedy player' );
	const gaps = results.average.reduce( ( sum, result ) => sum + result.seen.gaps, 0 );
	const narrow = results.average.reduce( ( sum, result ) => sum + result.seen.narrow, 0 ) / ( gaps || 1 );
	bar( narrow >= 0.15, 'gaps in the rocky pass narrower than the average player\'s ball as it meets them', pct( narrow ), 'at least 15%' );
}

// 11. The avalanche.
console.log( '\n11. The avalanche' );
{
	const reached = results.average.filter( ( result ) => result.run.ball.s >= result.seen.finalFrom + AVALANCHE.from + 10 || result.ended === 'village' );
	const started = share( reached, ( result ) => result.seen.avalancheAt !== null && result.seen.avalancheAt <= result.seen.finalFrom + AVALANCHE.from + 5 );
	bar( reached.length && started === 1, 'runs into the final descent where the avalanche sets off as it starts', pct( started ), 'every one' );
	const clean = all.filter( ( result ) => result.seen.buriedClean );
	bar( ! clean.length, 'balls buried that rolled the final descent clean', clean.length ? `${ clean.length }, as ${ clean[ 0 ].name } on seed ${ clean[ 0 ].seed }` : 'none', 'none' );
	// And one that rolls clean down a long empty final descent, as fast as it can, at every size.
	let caught = '';
	for ( const size of [ 8, 20, 40, 56 ] ) {
		const run = createRun( { seed: 1, only: [ [ 'final', 'rush', false ], [ 'final', 'rush', true ] ], size } );
		run.plan.parts.length = 0;
		run.plan.buckets.forEach( ( bucket ) => ( bucket.length = 0 ) );
		run.plan.zones = ZONES.map( () => ( { from: 0 } ) );
		while ( ! run.over && run.time < 60 ) {
			aim( run, 90 );
			advance( run );
		}
		if ( run.ended === 'buried' ) {
			caught ||= `size ${ size }`;
		}
	}
	bar( ! caught, 'a clean ball buried on an empty final descent', caught || 'never', 'never' );
	// And one that is steered hard against a bank the whole way down, dragging along it.
	let ground = '';
	for ( const size of [ 12, 20, 30 ] ) {
		const run = createRun( { seed: 1, only: [ 0, 1, 2, 3, 4, 5 ].map( ( k ) => [ 'final', 'rush', Boolean( k % 2 ) ] ), size } );
		run.plan.parts.length = 0;
		run.plan.buckets.forEach( ( bucket ) => ( bucket.length = 0 ) );
		run.plan.zones = ZONES.map( () => ( { from: 0 } ) );
		while ( ! run.over && run.time < 60 ) {
			aim( run, 0 );
			advance( run );
			run.events.length = 0;
		}
		if ( run.ended === 'buried' ) {
			ground ||= `size ${ size }, after ${ fixed( run.time ) } s`;
		}
	}
	bar( ! ground, 'a ball buried, never knocked, for dragging along a bank the whole final descent', ground || 'never', 'never' );
	// Many more final descents, each rolled from its start at sizes from small to the biggest: nobody is buried who
	// was not knocked on the way down it.
	let unfair = '';
	let buriedRuns = 0;
	for ( let seed = 1; seed <= FINALS; seed++ ) {
		for ( const name of [ 'average', 'sharp' ] ) {
			const run = createRun( { seed, size: 20 + ( ( seed * 7 ) % ( BALL.most - 19 ) ) } );
			run.ball.s = run.plan.zones[ 3 ].from - 20;
			const bot = createBot( name, seed );
			let knocked = 0;
			while ( ! run.over && run.time < 120 ) {
				drive( bot, run );
				advance( run );
				knocked += run.events.filter( ( event ) => event.type === 'hit' ).length;
				run.events.length = 0;
			}
			if ( run.ended === 'buried' ) {
				buriedRuns++;
				if ( ! knocked ) {
					unfair ||= `${ name } on seed ${ seed } at size ${ fixed( run.stats.most ) }`;
				}
			}
		}
	}
	bar( ! unfair, `final descents rolled from their start, ${ FINALS } seeds by two players, buried with no knock on the way`, unfair ? `one: ${ unfair }` : `none, of ${ buriedRuns } buried`, 'none' );
	const close = share( reached, ( result ) => result.stats.closest < 110 );
	bar( close >= 0.4, 'average runs where the avalanche comes on screen', pct( close ), 'at least 40%' );
	const buried = share( results.average, ( result ) => result.ended === 'buried' );
	bar( buried <= 0.05, 'average runs buried', pct( buried ), 'at most 5%' );
	const sloppy = share( results.sloppy, ( result ) => result.ended === 'buried' );
	bar( sloppy >= 0.03 && sloppy <= 0.2, 'sloppy runs buried', pct( sloppy ), '3% to 20%: it bites a player who is knocked about' );
	const into = [ ...results.sloppy, ...results.average ].filter( ( result ) => result.seen.avalancheAt !== null );
	const shaved = into.filter( ( result ) => result.seen.shaves.length );
	const paid = shaved.every( ( result ) => result.seen.shaves.every( ( event ) => event.grow > 0 && event.worth > 0 ) );
	bar( shaved.length >= into.length * 0.1 && paid, 'sloppy and average runs that pull away from a close shave, and are paid for it', `${ pct( shaved.length / ( into.length || 1 ) ) }, ${ paid ? 'each paid' : 'not paid' }`, 'at least 10%, each paid in size and points' );
}

// 12. Rolling things up.
console.log( '\n12. Rolled up' );
{
	const stuck = all.filter( ( result ) => result.run.stuck.length !== Object.values( result.stats.pickups ).reduce( ( a, b ) => a + b, 0 ) );
	bar( ! stuck.length, 'runs where what was rolled up is not all stuck in the ball', stuck.length ? `${ stuck.length }, as ${ stuck[ 0 ].name } on seed ${ stuck[ 0 ].seed }` : 'none', 'none' );
	const many = median( results.average.map( ( result ) => Object.values( result.stats.pickups ).reduce( ( a, b ) => a + b, 0 ) ) );
	bar( many >= 3, 'things the average player rolls up in a run', `${ many } at the median`, 'at least 3' );
	/** A ball rolled past a skier, this far off to the side of it. */
	const pass = ( size, off ) => {
		const plan = planOf( [ { type: 'pickup', kind: 'skier', x: 90, s: 200, sway: 0, rate: 0 } ], 600 );
		const ball = createBall( 90 + off, size, 100 );
		const events = [];
		const taken = new Map();
		for ( let step = 0; step < 150; step++ ) {
			stepBall( ball, plan, 90 + off, step * STEP, taken, events );
		}
		return { ball, events, size };
	};
	const spec = THINGS.pickups.skier;
	const reach = ( size ) => size / 2 + spec.radius;
	const far = pass( 30, reach( 30 ) + 3 );
	const near = pass( 30, reach( 30 ) - 3 );
	const tiny = pass( spec.least - 4, 0 );
	bar( ! far.events.some( ( event ) => event.type === 'pickup' ) && near.events.some( ( event ) => event.type === 'pickup' ), 'a skier is rolled up only by a ball that touches them', `${ far.events.some( ( event ) => event.type === 'pickup' ) ? 'from 3 units clear' : 'not from 3 units clear' }, ${ near.events.some( ( event ) => event.type === 'pickup' ) ? 'and by one that touches' : 'nor by one that touches' }`, 'touching only' );
	const bumped = tiny.events.find( ( event ) => event.type === 'bump' );
	bar( bumped && ! tiny.events.some( ( event ) => event.type === 'pickup' ) && tiny.ball.size >= spec.least - 4 - 1e-9, `a ball of size ${ spec.least - 4 } that runs into a skier`, bumped ? `bumps them over, size ${ fixed( tiny.ball.size ) }` : 'rolls them up', 'bumps them over and keeps its size' );
}

// 13. Every gate does what its sign says.
console.log( '\n13. Gates' );
{
	/** Rolls a ball at a gate, steering to one place across, and says what happened. */
	const roll = ( parts, size, x, steps = 300, zone = 0 ) => {
		const plan = planOf( parts, 1000, zone );
		const ball = createBall( x, size, 100 );
		const events = [];
		const taken = new Map();
		let blockedFor = 0;
		let air = 0;
		for ( let step = 0; step < steps && ! ball.broke; step++ ) {
			stepBall( ball, plan, x, step * STEP, taken, events );
			blockedFor += ball.blocked ? STEP : 0;
			air += ball.air > 0 ? STEP : 0;
		}
		const kinds = events.map( ( event ) => event.type );
		return { ball, kinds, blockedFor, air, events };
	};
	// A gap 30 wide: a ball of 28 lined up fits, one of 34 does not.
	const row = [ { type: 'rock', x: 67, s: 250, r: 8 }, { type: 'rock', x: 113, s: 250, r: 8 }, { type: 'rock', x: 55, s: 250, r: 8 }, { type: 'rock', x: 125, s: 250, r: 8 } ];
	const fits = roll( row, 28, 90 );
	const wide = roll( row, 34, 90 );
	bar( ! fits.kinds.includes( 'hit' ) && wide.kinds.includes( 'hit' ), 'a gap 30 wide, to sizes 28 and 34', `${ fits.kinds.includes( 'hit' ) ? '28 is knocked' : '28 fits' }, ${ wide.kinds.includes( 'hit' ) ? '34 is knocked' : '34 fits' }`, '28 fits, 34 is knocked' );
	const fence = [ { type: 'fence', x0: 6, x1: 120, s: 250, least: 30 } ];
	const smash = roll( fence, 31, 60 );
	const stop = roll( fence, 20, 60 );
	bar( smash.kinds.includes( 'smash' ) && ! smash.kinds.includes( 'blocked' ), 'a ball of size 31 at a fence that takes 30', smash.kinds.includes( 'smash' ) ? 'smashes it' : 'is stopped', 'smashes it' );
	bar( stop.kinds.includes( 'blocked' ) && stop.blockedFor <= 2 && stop.ball.s > 300 && stop.ball.size >= 20 - 1e-9, 'a ball of size 20 at the same fence', stop.kinds.includes( 'blocked' ) ? `is stopped, slides out in ${ fixed( stop.blockedFor, 2 ) } s, at size ${ fixed( stop.ball.size ) }` : 'goes through', 'stopped, out in 2 s, unhurt' );
	const bridge = [ { type: 'crevasse', s: 250, depth: 30, x0: 60, x1: 120, most: 30 } ];
	const holds = roll( bridge, 28, 90 );
	const falls = roll( bridge, 36, 90 );
	bar( ! holds.kinds.includes( 'fell' ) && falls.kinds.includes( 'fell' ) && ! falls.kinds.includes( 'hit' ) && falls.ball.size >= 36 - 1e-9, 'a bridge that holds 30, to sizes 28 and 36', `${ holds.kinds.includes( 'fell' ) ? '28 falls' : '28 crosses' }, ${ falls.kinds.includes( 'fell' ) ? `36 falls, at size ${ fixed( falls.ball.size ) }` : '36 crosses' }`, '28 crosses, 36 falls unhurt' );
	const open = roll( [], 36, 90 );
	bar( falls.ball.s < open.ball.s - 30, 'how far the ball that fell is behind one that rolled on, after five seconds', `${ fixed( open.ball.s - falls.ball.s, 0 ) } units`, 'more than 30' );
	// What each sign says, a tick or a cross, against what the gate does, for balls a little either side of its number.
	const disagree = [];
	for ( const size of [ 29.4, 29.6, 30.4, 30.6 ] ) {
		const opening = [ { type: 'rock', x: 67, s: 250, r: 8, row: true }, { type: 'rock', x: 113, s: 250, r: 8, row: true }, { type: 'rock', x: 55, s: 250, r: 8, row: true }, { type: 'rock', x: 125, s: 250, r: 8, row: true } ];
		const gaps = [ [ 'a gap 30 wide', opening, true, ( kinds ) => ! kinds.includes( 'hit' ) ], [ 'a fence that takes 30', [ { type: 'fence', x0: 6, x1: 120, s: 250, least: 30 } ], false, ( kinds ) => kinds.includes( 'smash' ) ], [ 'a bridge that holds 30', [ { type: 'crevasse', s: 250, depth: 30, x0: 50, x1: 130, most: 30, cx0: 0, cx1: 180 } ], true, ( kinds ) => ! kinds.includes( 'fell' ) ], [ 'a skier for 16', [ { type: 'pickup', kind: 'skier', x: 90, s: 250, sway: 0, rate: 0 } ], false, ( kinds ) => kinds.includes( 'pickup' ) ] ];
		for ( const [ name, parts, most, through ] of gaps ) {
			const limit = name.includes( 'skier' ) ? THINGS.pickups.skier.least : 30;
			const ball = Math.round( ( size + limit - 30 ) * 10 ) / 10;
			// On ice, where it does not grow on the way.
			const run = roll( [ ...parts, { type: 'surface', kind: 'ice', x: 90, s: 400, rx: 90, ry: 400 } ], ball, name.includes( 'fence' ) ? 60 : 90, 300 );
			const said = passes( most, ball, limit );
			if ( said !== through( run.kinds ) ) {
				disagree.push( `${ name } at size ${ ball }: the sign says ${ said ? 'yes' : 'no' }` );
			}
		}
	}
	bar( ! disagree.length, 'signs whose tick or cross disagrees with what the gate does, for balls just either side of its number', disagree.length ? `${ disagree.length }: ${ disagree.slice( 0, 2 ).join( '; ' ) }` : 'none, of sixteen', 'none' );
	const ramp = [ { type: 'ramp', x: 90, s: 200, w: 26, h: 16 }, { type: 'surface', kind: 'powder', x: 90, s: 300, rx: 60, ry: 80 } ];
	const jump = roll( ramp, 20, 90, 200 );
	const landing = jump.events.find( ( event ) => event.type === 'landing' );
	bar( Math.abs( jump.air - THINGS.ramp.air ) <= 0.05 && landing && landing.grow >= THINGS.ramp.burst, 'a ramp into powder', `${ fixed( jump.air, 2 ) } s in the air, ${ landing ? `grows ${ fixed( landing.grow ) }` : 'no landing in powder' }`, `${ THINGS.ramp.air } s, and grows at least ${ THINGS.ramp.burst }` );
	// And a ball that grows on landing against a bank is pushed back off it.
	const edge = roll( [ { type: 'ramp', x: 20, s: 200, w: 26, h: 16 }, { type: 'surface', kind: 'powder', x: 20, s: 300, rx: 30, ry: 80 } ], 20, 16, 200 );
	bar( edge.events.some( ( event ) => event.type === 'landing' ) && edge.ball.x - edge.ball.size / 2 >= COURSE.bank - 0.01, 'a ball of size 20 at the bank that grows on landing', `its edge at ${ fixed( edge.ball.x - edge.ball.size / 2 ) }`, `inside the bank at ${ COURSE.bank }` );
	// And into a ribbon of deep powder lying across plain powder.
	const deepJump = roll( [ ...ramp, { type: 'surface', kind: 'deep', x: 90, s: 300, rx: 10, ry: 80 } ], 20, 90, 200 );
	const deepLanding = deepJump.events.find( ( event ) => event.type === 'landing' );
	bar( deepLanding && deepLanding.grow >= THINGS.ramp.burst, 'a ramp into deep powder', deepLanding ? `grows ${ fixed( deepLanding.grow ) }` : 'no landing burst', `grows at least ${ THINGS.ramp.burst }, as into powder` );
}

// 14. The finish is a thrill.
console.log( '\n14. The last stretch' );
{
	const runs = arrived( 'average' );
	const ratio = mean( runs.map( ( result ) => mean( result.seen.speed[ 3 ] ) / mean( result.seen.speed[ 0 ] ) ) );
	bar( ratio >= 1.4, 'how much faster the average player rolls in the final descent than on the upper slope', `${ fixed( ratio, 2 ) } times`, 'at least 1.4 times' );
	const final = median( runs.map( ( result ) => result.stats.zoneTime[ 3 ] ) );
	bar( final >= 22 && final <= 40, 'how long the final descent takes the average player', `${ fixed( final ) } s at the median`, '22 to 40 s' );
}

// 15. Sound is low key.
console.log( '\n15. Sound' );
{
	const loudest = Object.entries( SOUNDS ).map( ( [ name, notes ] ) => [ name, peak( notes ) ] ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] )[ 0 ];
	bar( loudest[ 1 ] <= MIX.limit, 'the loudest sound, its notes added up', `${ loudest[ 0 ] } at ${ fixed( loudest[ 1 ], 4 ) }`, `at most ${ MIX.limit }` );
	const rumbles = Array.from( { length: 51 }, ( each, index ) => rumble( BALL.least + index ) );
	const tunes = Array.from( { length: 32 }, ( each, index ) => tuneStep( index ) );
	const others = Math.max( ...rumbles.map( peak ), ...tunes.map( peak ) );
	bar( others <= MIX.limit, 'the loudest rumble or step of the tune', fixed( others, 4 ), `at most ${ MIX.limit }` );
	const stale = MIX.first.filter( ( name ) => ! SOUNDS[ name ] );
	bar( ! stale.length && MIX.first.length, 'sounds the mixer plays whole that are not sounds', stale.length ? stale.join( ', ' ) : `none: ${ MIX.first.join( ', ' ) }`, 'none, and at least one' );
	const notes = [ ...Object.values( SOUNDS ), ...rumbles, ...tunes ].flat();
	const odd = notes.filter( ( [ , options ] ) => ! [ undefined, 'sine', 'triangle' ].includes( options.wave ) || ( options.duration || 0.07 ) > 1.2 );
	bar( ! odd.length, 'notes that are not sine or triangle, or longer than 1.2 s', odd.length, 'none' );
	const deep = rumbles.every( ( notes, index ) => ! index || notes[ 0 ][ 0 ] < rumbles[ index - 1 ][ 0 ][ 0 ] );
	bar( deep && rumbles[ 50 ][ 0 ][ 0 ] <= rumbles[ 0 ][ 0 ][ 0 ] * 0.6, 'the rumble from the smallest ball to the biggest', `${ fixed( rumbles[ 0 ][ 0 ][ 0 ], 0 ) } Hz down to ${ fixed( rumbles[ 50 ][ 0 ][ 0 ], 0 ) } Hz`, 'deeper all the way, by at least 40%' );
	const often = Math.max( ...Array.from( { length: 51 }, ( each, index ) => cruise( BALL.least + index, 3 ) / rumbleEvery( BALL.least + index ) ) );
	bar( often <= 3, 'rumbles a second, at the most', fixed( often, 2 ), 'at most 3' );
	// Whole runs, with every sound they would make, the rumble and the tune, through the game's own mixer.
	let worst = 0;
	for ( const result of results.average.slice( 0, 6 ) ) {
		const mixer = createMixer();
		const names = { hit: 'hit', bump: 'bump', blocked: 'blocked', smash: 'smash', ramp: 'ramp', landing: 'landing', land: 'land', fell: 'fell', zone: 'zone', avalanche: 'avalanche', close: 'close' };
		const queue = [];
		for ( const [ time, event ] of result.seen.sounds ) {
			const name = event.type === 'pickup' ? event.kind : names[ event.type ];
			if ( name ) {
				queue.push( [ time, SOUNDS[ name ], MIX.first.includes( name ) ] );
			}
		}
		for ( let time = 0, beat = 0; time < result.time; time += TUNE.quick, beat++ ) {
			queue.push( [ time, tuneStep( beat ), false ] );
		}
		for ( let time = 0; time < result.time; time += 0.4 ) {
			queue.push( [ time, rumble( 20 ), false ] );
		}
		queue.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
		for ( const [ time, notes, first ] of queue ) {
			mixer.add( notes, time, first );
			for ( let at = time; at < time + 0.3; at += 0.004 ) {
				worst = Math.max( worst, mixer.notes.reduce( ( sum, each ) => sum + level( each, at ), 0 ) );
			}
		}
	}
	// And the worst there could be: every sound there is, a step of the tune and a rumble, all at once.
	const pile = createMixer();
	for ( const [ name, notes ] of Object.entries( SOUNDS ) ) {
		pile.add( notes, 0, MIX.first.includes( name ) );
	}
	pile.add( tuneStep( 0 ), 0 );
	pile.add( rumble( BALL.least ), 0 );
	for ( let at = 0; at < 1.2; at += 0.002 ) {
		worst = Math.max( worst, pile.notes.reduce( ( sum, each ) => sum + level( each, at ), 0 ) );
	}
	bar( worst <= MIX.limit, 'everything playing together through six whole runs with the music and the rumble on, and every sound at once', fixed( worst, 4 ), `at most ${ MIX.limit }` );
}

// 16. Nothing throws and nothing leaves the course.
console.log( '\n16. Whatever the thumb does' );
{
	let wrong = '';
	for ( let seed = 1; seed <= 12 && ! wrong; seed++ ) {
		const run = createRun( { seed } );
		let flip = 0;
		try {
			while ( ! run.over && run.time < 240 ) {
				flip++;
				// Each wild place is held for a second, long enough to get there.
				const wild = [ NaN, Infinity, -1e9, 1e9, 0, 180, ( flip % 200 ) - 10 ][ Math.floor( run.time ) % 7 ];
				aim( run, wild );
				advance( run );
				const { ball } = run;
				if ( ! Number.isFinite( ball.x ) || ! Number.isFinite( ball.s ) || ! Number.isFinite( ball.size ) ) {
					wrong = `seed ${ seed }: the ball is not a number`;
					break;
				}
				if ( ball.x - ball.size / 2 < COURSE.bank - 0.01 || ball.x + ball.size / 2 > COURSE.width - COURSE.bank + 0.01 ) {
					wrong = `seed ${ seed }: the ball is over the bank at x ${ fixed( ball.x ) }`;
					break;
				}
				run.events.length = 0;
			}
		} catch ( error ) {
			wrong = `seed ${ seed }: ${ error.message }`;
		}
	}
	bar( ! wrong, 'runs steered at random, nowhere and off the edge', wrong || 'twelve, none of them broken', 'none broken' );
}

// 17. The score.
console.log( '\n17. Score' );
{
	// The bonuses added up from what was paid out as it happened, not from the run's own tally.
	const wrong = all.filter( ( result ) => result.run.score !== ( result.ended === 'village' ? result.size * SCORE.size : 0 ) + result.seen.paid );
	bar( ! wrong.length, 'runs whose score is not the size times ten and what each award paid as it came', wrong.length ? `${ wrong.length }, as ${ wrong[ 0 ].name } on seed ${ wrong[ 0 ].seed }` : 'none', 'none' );
	const late = all.filter( ( result ) => result.seen.afterOver );
	bar( ! late.length, 'runs where something is told after the end of the run in the same moment', late.length ? `${ late.length }, as ${ late[ 0 ].name } on seed ${ late[ 0 ].seed }` : 'none', 'none' );
}

// 18. Never a dull stretch.
console.log( '\n18. Something to steer for' );
{
	const longest = results.average.reduce( ( most, result ) => ( result.seen.quiet > most.seen.quiet ? result : most ) );
	const chunk = longest.run.plan.chunks.find( ( each ) => each.from <= longest.seen.quietAt + AHEAD && each.to > longest.seen.quietAt + AHEAD - 1 );
	bar( longest.seen.quiet <= 8, 'the longest the average player rolls with nothing new to steer for or away from', `${ fixed( longest.seen.quiet ) } s, on seed ${ longest.seed }${ chunk ? ` in ${ chunk.key }` : '' }`, 'at most 8 s' );
}

// 20. The bots see only the screen.
console.log( '\n20. What the bots see' );
{
	// A rock just past the top of the smallest screen, on the line of a big fast ball: trying the line out, a bot must
	// not know it is there.
	// It is tried out over two seconds, long enough to reach the rock, so only the bot's sight can keep it out.
	const at = 300;
	const ahead = 32 + AHEAD + 9;
	const values = [ false, true ].map( ( rocky ) => {
		const run = createRun( { seed: 1, size: 64 } );
		run.plan = planOf( rocky ? [ { type: 'rock', x: 90, s: at + ahead, r: 8 } ] : [], 2000, 3 );
		Object.assign( run.ball, { x: 90, s: at, vx: 0, slow: 1 } );
		return tryOut( run, 90, PROFILES.average, Math.round( 2 / STEP ) );
	} );
	bar( values[ 0 ] === values[ 1 ], 'how a bot weighs a line with a rock just past the top of the smallest screen, and with none', `${ fixed( values[ 1 ] ) } and ${ fixed( values[ 0 ] ) }`, 'the same: it cannot see it yet' );
}

// 19. A knock can be partly undone.
console.log( '\n19. Snow rolled back up' );
{
	const plan = planOf( [ { type: 'rock', x: 90, s: 200, r: 7 } ], 800 );
	const ball = createBall( 92, 30, 100 );
	const events = [];
	let target = 92;
	for ( let step = 0; step < 240 && ! ball.broke; step++ ) {
		stepBall( ball, plan, target, step * STEP, new Map(), events );
		const hit = events.find( ( event ) => event.type === 'hit' );
		if ( hit?.loose ) {
			target = hit.loose.x;
		}
	}
	const hit = events.find( ( event ) => event.type === 'hit' );
	const back = events.find( ( event ) => event.type === 'regain' );
	const lost = hit ? hit.was - hit.size : 0;
	bar( hit && back && Math.abs( back.give - lost * THINGS.loose.give ) < 0.01, 'a ball of size 30 that knocks a rock and steers over the chunk it lost', back ? `gets ${ fixed( back.give ) } of ${ fixed( lost ) } back` : 'gets nothing back', `${ pct( THINGS.loose.give ) } of what it lost` );
}

// The table of the players, to read.
console.log( '\nThe players' );
for ( const name of PLAYERS ) {
	const list = results[ name ];
	const ends = {};
	list.forEach( ( result ) => ( ends[ result.ended === 'village' ? result.ending : result.ended ] = ( ends[ result.ended === 'village' ? result.ending : result.ended ] || 0 ) + 1 ) );
	console.log( `  ${ name.padEnd( 8 ) } ${ String( list.length ).padStart( 3 ) } runs, ${ fixed( median( list.map( ( result ) => result.time ) ) ) } s, size ${ median( list.map( ( result ) => result.size ) ) }, knocks ${ fixed( mean( list.map( ( result ) => result.stats.hits ) ) ) }, score ${ median( list.map( ( result ) => result.run.score ) ) }  ${ JSON.stringify( ends ) }` );
}

console.log( '' );
// Every bar has been weighed: a check that stopped part way never says so, and check-breaks does not count it.
if ( args.bars ) {
	console.log( '#done' );
}
if ( failures ) {
	console.log( `FAILED: ${ failures }` );
	process.exit( 1 );
}
console.log( 'All fair.' );
