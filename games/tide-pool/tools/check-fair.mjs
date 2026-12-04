/**
 * Plays Tide Pool headless, many times, and checks that it is fair and that
 * runs come out the length they should.
 *
 * Run from the repository root, Node 20.10 or later:
 *
 *   node --experimental-default-type=module games/tide-pool/tools/check-fair.mjs
 *
 * It runs the real simulation with players made of numbers (bot.js), who press
 * through the same thumb the game reads (input.js), and fails if any of these
 * does not hold. The bots are seeded as the page seeds them, so a failure can
 * be watched: open ?debug=1&seed=N&autoplay=1&bot=NAME on a screen that gives
 * the pool the height named (372 on a 390 by 844 phone).
 *
 *   1. The same seed and presses give the same run.
 *   2. Every wave shows its foam line for WAVE_WARNING seconds before the
 *      water moves, and every gull is announced GULL_WARNING seconds before
 *      its shadow can touch the pool.
 *   3. A life is only ever lost to an announced gull, never in the first
 *      FIRST_SAFE seconds, and never within LOSS_GAP seconds of the last one.
 *   4. A crab that cannot tuck is never hunted unless a person could still
 *      reach a rock or the shell. This is not worked out from the game's own
 *      sums: at every such cry the run is copied, and a person with a
 *      HUMAN_REACTION reaction taps the copy toward each refuge through the
 *      real thumb, under the real rules, waves and all. One of them must
 *      come through. Nor does the crab lose its shell in the middle of a pass.
 *   5. There is always a next shell in the pool, and a way to walk to it.
 *   6. Sloppy, average and sharp players get the run lengths they should,
 *      players who are not really playing fail, and every run of any kind is
 *      over by RUN_END seconds, because the tide goes out. The tide ends
 *      at most 4% of the runs of any player who is really playing.
 *   7. Nothing throws, whatever is pressed and whether or not anyone reads
 *      the events.
 *   8. Greed has stakes: a player who tucks late finishes clearly sooner than
 *      one who tucks at the first cry, and loses more lives. Ignoring waves
 *      costs time. A player who only comes out after each pass does not win
 *      in comfortable time.
 *   9. The crossing is the heart: the shell stops fitting early in the run,
 *      crossings are a fair share of it, nearly every one has a gull to get
 *      past, the gull never cries within CRY_AFTER_OUTGROWN seconds of the
 *      shell stopping fitting or CALM_AFTER_SWAP seconds of a new one, and on
 *      the first shell its shadow never comes while a wave is surging.
 *  10. One wave tumbles the crab once. A first-timer's first catch costs no
 *      life. Shells and anemones keep clear of the line of coaching.
 *
 * To see that the check can fail, break a rule on purpose:
 *
 *   --break=warning   the last stage's gull is announced far too late
 *   --break=spare     a rival can take the only next shell
 *   --break=grace     no pause after a catch
 *   --break=hunt      an outgrown crab is hunted wherever it stands
 *   --break=surge     an outgrown crab is hunted with a wave still on its way
 *
 * Each of those must end with failures and exit code 1.
 */

import { STEP, WORLD, SIZES, CRAB, WAVE, GULL, STAGES, TIDE, gullTelegraph } from '../rules.js';
import { createRun, cloneRun, advance, setHold, dash, forceWave, forceGull, fillMeter, setSize, seeded, nextShells, sheltered, leeOf, shadowGap } from '../sim.js';
import { createThumb } from '../input.js';
import { createBot, createPassive, PROFILES, HABITS } from '../bot.js';

/* The promises, written out here so that changing rules.js cannot quietly weaken them. */
const WAVE_WARNING = 1.5;
const GULL_WARNING = 1.35;
const FIRST_SAFE = 14;
const LOSS_GAP = 7.5;
const HUMAN_REACTION = 0.45;
const CRY_AFTER_OUTGROWN = 2;
const CALM_AFTER_SWAP = 4;
// A first run: every catch before this is free, and so is the first whenever it comes.
const FIRST_SAFE_LESSON = 30;
// The longest a crab may be made to wait for its last bite.
const LONGEST_WAIT = 10;

const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const SEEDS = Number( args.seeds ) || 150;
const HEIGHTS = [ WORLD.minHeight, WORLD.baseHeight, WORLD.maxHeight ];
const LIMIT = 480;
// Every run, however it is played, is over by this.
const RUN_END = 360;

if ( args.break === 'warning' ) {
	STAGES[ 4 ].gull.warn = 0.4;
} else if ( args.break === 'spare' ) {
	STAGES[ 3 ].shells = 1;
	STAGES[ 4 ].shells = 1;
	STAGES[ 3 ].rival = 2;
	STAGES[ 4 ].rival = 2;
} else if ( args.break === 'grace' ) {
	CRAB.grace = 0;
	GULL.afterCatch = 0;
} else if ( args.break === 'hunt' ) {
	GULL.fairHunt = false;
} else if ( args.break === 'surge' ) {
	GULL.clearFromCry = false;
} else if ( args.break ) {
	console.error( `Unknown --break=${ args.break }` );
	process.exit( 2 );
}

let failures = 0;
const kinds = new Map();
/** Counts a failure under its kind: the message with its names and numbers taken out. */
const fail = ( message ) => {
	failures++;
	const kind = message
		.replace( /^[a-z]+ seed \d+ height \d+( first run)?: /, '' )
		.replace( /-?\d+(\.\d+)?/g, 'N' );
	const seen = kinds.get( kind ) || { count: 0, first: message };
	seen.count++;
	kinds.set( kind, seen );
};

const sorted = ( list ) => list.slice().sort( ( a, b ) => a - b );
const at = ( list, share ) => ( list.length ? sorted( list )[ Math.min( list.length - 1, Math.floor( list.length * share ) ) ] : NaN );
const mean = ( list ) => ( list.length ? list.reduce( ( sum, value ) => sum + value, 0 ) / list.length : NaN );
const minutes = ( seconds ) => `${ Math.floor( Math.round( seconds ) / 60 ) }:${ String( Math.round( seconds ) % 60 ).padStart( 2, '0' ) }`;

/** Whether there is a walk across the pool, on a grid, that goes round the rocks and keeps clear of the anemones. */
function canWalk( run, from, to ) {
	const cell = 4;
	const columns = Math.ceil( run.width / cell );
	const rows = Math.ceil( run.height / cell );
	const open = ( column, row ) => {
		const x = column * cell + cell / 2;
		const y = row * cell + cell / 2;
		if ( x < WORLD.margin || x > run.width - WORLD.margin || y < WORLD.margin || y > run.height - WORLD.margin ) {
			return false;
		}
		return (
			run.rocks.every( ( rock ) => Math.hypot( rock.x - x, rock.y - y ) >= rock.r + CRAB.radius ) &&
			run.anemones.every( ( anemone ) => Math.hypot( anemone.x - x, anemone.y - y ) >= anemone.r + 4 )
		);
	};
	const seen = new Uint8Array( columns * rows );
	const queue = [];
	// An anemone is a hazard, not a wall: a crab it has just let go stands
	// inside its reach and hops out. So the walk starts from any clear cell
	// within a hop of the crab.
	for ( let row = 0; row < rows; row++ ) {
		for ( let column = 0; column < columns; column++ ) {
			if ( Math.hypot( column * cell + cell / 2 - from.x, row * cell + cell / 2 - from.y ) <= 15 && open( column, row ) ) {
				seen[ row * columns + column ] = 1;
				queue.push( [ column, row ] );
			}
		}
	}
	while ( queue.length ) {
		const [ column, row ] = queue.shift();
		if ( Math.hypot( column * cell + cell / 2 - to.x, row * cell + cell / 2 - to.y ) <= CRAB.swap - 3 ) {
			return true;
		}
		for ( const [ dx, dy ] of [ [ 1, 0 ], [ -1, 0 ], [ 0, 1 ], [ 0, -1 ] ] ) {
			const nextColumn = column + dx;
			const nextRow = row + dy;
			const index = nextRow * columns + nextColumn;
			if ( nextColumn >= 0 && nextRow >= 0 && nextColumn < columns && nextRow < rows && ! seen[ index ] && open( nextColumn, nextRow ) ) {
				seen[ index ] = 1;
				queue.push( [ nextColumn, nextRow ] );
			}
		}
	}
	return false;
}

const act = ( run, actions ) => actions.forEach( ( action ) => ( action.type === 'hold' ? setHold( run, action.on ) : dash( run, action.x, action.y ) ) );

/**
 * Whether a person could get the crab out of sight before the shadow that
 * has just been announced. Nothing is worked out: the run is copied, and the
 * copy is played by someone who waits a reaction time and then taps toward
 * one refuge until the pass is over. True if any refuge works.
 */
function personCouldHide( run ) {
	if ( sheltered( run, run.crab.x, run.crab.y ) ) {
		return true;
	}
	return [ ...run.rocks.map( leeOf ), ...nextShells( run ) ].some( ( place ) => {
		const copy = cloneRun( run );
		const thumb = createThumb();
		const pass = copy.gull.count;
		const from = copy.time + HUMAN_REACTION;
		let upAt = null;
		copy.events.length = 0;
		setHold( copy, false );
		for ( let step = 0; step < 600; step++ ) {
			if ( upAt !== null && copy.time >= upAt ) {
				act( copy, thumb.up( 1, copy.time ) );
				upAt = null;
			} else if ( upAt === null && copy.time >= from && ! sheltered( copy, copy.crab.x, copy.crab.y ) ) {
				// A shell may still be rolling: aim at where it is now.
				const aim = copy.shells.find( ( shell ) => shell.id === place.id ) || place;
				act( copy, thumb.down( 1, aim.x, aim.y, copy.time ) );
				upAt = copy.time + 0.08;
			}
			advance( copy, STEP );
			if ( copy.events.some( ( event ) => event.type === 'yoink' ) ) {
				return false;
			}
			if ( copy.gull.count !== pass || copy.gull.phase === 'away' || copy.crab.size !== run.crab.size ) {
				return true;
			}
			copy.events.length = 0;
		}
		return true;
	} );
}

/** A number that sums up where a run has got to, for comparing two runs. */
function digest( run ) {
	const { crab, gull, wave } = run;
	const parts = [ run.time, crab.x, crab.y, crab.size, crab.food, run.lives, gull.pos, gull.count, wave.count, run.food.length, ...run.shells.flatMap( ( shell ) => [ shell.x, shell.y ] ) ];
	return parts.map( ( value ) => value.toFixed( 4 ) ).join( ',' );
}

/**
 * Plays one run to the end and watches every step.
 *
 * @return {Object} What happened, and a trace to compare runs by.
 */
function play( { seed, height, lesson, drive, label, watch = true } ) {
	// Every third seed asks for the taller headroom a small screen's two-line coaching needs.
	const run = createRun( { seed, height, lesson, headroom: seed % 3 === 0 ? 56 : undefined } );
	const where = `${ label } seed ${ seed } height ${ height }${ lesson ? ' first run' : '' }`;
	const out = { run, trace: [], crossings: [], firstLoss: null, lastLoss: -Infinity, hunted: 0, closest: Infinity, firstOutgrown: null, crossed: 0, tuckedSteps: 0, steps: 0, waits: [] };
	let outgrownAt = null;
	let fullAt = null;
	let heldAt = null;
	let swapAt = -Infinity;
	let tumbles = 0;
	let foamAt = null;
	let cryAt = null;
	let touched = true;
	let huntedPass = false;
	let calmPass = false;
	let crossing = null;
	let steps = 0;
	while ( run.mode === 'play' && run.time < LIMIT ) {
		drive( run );
		const before = { outgrown: run.crab.outgrown };
		advance( run, STEP );
		steps++;
		const { crab, gull, wave } = run;
		out.steps++;
		out.tuckedSteps += crab.tucked ? 1 : 0;
		if ( ! watch ) {
			run.events.length = 0;
			continue;
		}
		if ( ! Number.isFinite( crab.x ) || ! Number.isFinite( crab.y ) ) {
			fail( `${ where }: the crab is nowhere at ${ run.time.toFixed( 2 ) } s` );
			break;
		}
		if ( crab.x < WORLD.margin - 0.01 || crab.x > run.width - WORLD.margin + 0.01 || crab.y < WORLD.margin - 0.01 || crab.y > run.height - WORLD.margin + 0.01 ) {
			fail( `${ where }: the crab left the pool at ${ run.time.toFixed( 2 ) } s` );
		}
		if ( crab.ripe && ! crab.outgrown ) {
			fullAt ??= run.time;
		}
		if ( heldAt !== null && run.time - heldAt > LONGEST_WAIT && ! out.overWait ) {
			out.overWait = true;
			fail( `${ where }: the crab was made to wait for its last bite for over ${ LONGEST_WAIT } s from ${ heldAt.toFixed( 1 ) } s` );
		}
		if ( crab.outgrown && ! before.outgrown ) {
			if ( heldAt !== null ) {
				holds.push( run.time - heldAt );
				heldAt = null;
			}
			// How long the meter sat full before the shell stopped fitting.
			out.waits.push( { size: crab.size, lesson: run.lesson, seconds: run.time - ( fullAt ?? run.time ) } );
			fullAt = null;
			if ( crab.state === 'yoink' || crab.grace > 0 ) {
				fail( `${ where }: the shell stopped fitting in the gull's beak or just after at ${ run.time.toFixed( 2 ) } s` );
			}
		}
		if ( crab.outgrown && ! before.outgrown && gull.phase !== 'away' ) {
			fail( `${ where }: the shell stopped fitting in the middle of a gull pass at ${ run.time.toFixed( 2 ) } s` );
		}
		if ( crab.size < SIZES && nextShells( run ).length < 1 ) {
			fail( `${ where }: no next shell in the pool at ${ run.time.toFixed( 2 ) } s` );
			break;
		}
		if ( gull.phase === 'sweep' && ! touched && ( gull.dir > 0 ? gull.pos + GULL.half >= 0 : gull.pos - GULL.half <= run.width ) ) {
			touched = true;
			const warned = run.time - cryAt;
			out.closest = Math.min( out.closest, warned );
			if ( warned < GULL_WARNING - 0.02 ) {
				fail( `${ where }: a shadow reached the pool ${ warned.toFixed( 2 ) } s after its warning` );
			}
		}
		if ( huntedPass && gull.phase === 'sweep' && wave.phase === 'surge' ) {
			fail( `${ where }: a wave surged while an outgrown crab was being hunted at ${ run.time.toFixed( 2 ) } s` );
			huntedPass = false;
		}
		if ( calmPass && gull.phase === 'sweep' && wave.phase === 'surge' ) {
			fail( `${ where }: on the first shell a wave surged under the gull's shadow at ${ run.time.toFixed( 2 ) } s` );
			calmPass = false;
		}
		if ( steps % 30 === 0 && [ ...run.shells, ...run.anemones ].some( ( thing ) => thing.y < run.headroom - 4 ) ) {
			fail( `${ where }: a shell or an anemone sat under the line of coaching at ${ run.time.toFixed( 2 ) } s` );
		}
		if ( steps % 120 === 0 && crab.outgrown && crab.state !== 'yoink' ) {
			if ( ! nextShells( run ).some( ( shell ) => canWalk( run, crab, shell ) ) ) {
				fail( `${ where }: no way to the next shell at ${ run.time.toFixed( 2 ) } s` );
			}
		}
		for ( const event of run.events ) {
			switch ( event.type ) {
				case 'notYet':
					heldAt ??= run.time;
					break;
				case 'waveWarn':
					foamAt = run.time;
					break;
				case 'surge':
					tumbles = 0;
					if ( foamAt === null || run.time - foamAt < WAVE_WARNING - 0.02 ) {
						fail( `${ where }: a wave came ${ ( run.time - foamAt ).toFixed( 2 ) } s after its foam line` );
					}
					break;
				case 'gullWarn':
					cryAt = run.time;
					touched = false;
					huntedPass = crab.outgrown;
					calmPass = crab.size === 1;
					if ( run.lesson && gull.count === 1 && crab.outgrown ) {
						fail( `${ where }: a first-timer's first gull came when the crab could no longer tuck` );
					}
					if ( outgrownAt !== null && run.time - outgrownAt < CRY_AFTER_OUTGROWN - 0.02 ) {
						fail( `${ where }: the gull cried ${ ( run.time - outgrownAt ).toFixed( 2 ) } s after the shell stopped fitting` );
					}
					if ( run.time - swapAt < CALM_AFTER_SWAP - 0.02 ) {
						fail( `${ where }: the gull cried ${ ( run.time - swapAt ).toFixed( 2 ) } s after a new shell` );
					}
					if ( crab.outgrown ) {
						out.hunted++;
						if ( ! personCouldHide( run ) ) {
							fail( `${ where }: an outgrown crab was hunted with nowhere to reach at ${ run.time.toFixed( 2 ) } s` );
						}
					}
					if ( crossing ) {
						crossing.gulls++;
					}
					break;
				case 'gullGone':
					huntedPass = false;
					calmPass = false;
					break;
				case 'outgrown':
					if ( run.lesson && crab.size === 1 && ( wave.count < 1 || gull.count < 1 ) ) {
						fail( `${ where }: a first-timer's shell stopped fitting before both lessons, the wave and the gull` );
					}
					outgrownAt = run.time;
					out.firstOutgrown ??= run.time;
					// Straight after a catch the gull is owed a rest, so no shadow is expected.
					crossing = { size: crab.size, from: run.time, gulls: 0, losses: 0, tumbles: 0, stolen: 0, quiet: gull.notBefore > run.time + CRY_AFTER_OUTGROWN + 1 };
					if ( ! nextShells( run ).some( ( shell ) => canWalk( run, crab, shell ) ) ) {
						fail( `${ where }: no way to the next shell when outgrown at ${ run.time.toFixed( 2 ) } s` );
					}
					break;
				case 'tumble':
					tumbles++;
					if ( tumbles > 1 ) {
						fail( `${ where }: one wave tumbled the crab twice at ${ run.time.toFixed( 2 ) } s` );
					}
					if ( crossing ) {
						crossing.tumbles++;
					}
					break;
				case 'stolen':
					if ( crossing ) {
						crossing.stolen++;
					}
					break;
				case 'swap':
					swapAt = run.time;
					outgrownAt = null;
					if ( crossing ) {
						crossing.seconds = run.time - crossing.from;
						out.crossed += crossing.seconds;
						out.crossings.push( crossing );
						crossing = null;
					}
					break;
				case 'yoink': {
					if ( event.free ) {
						// The lesson: lifted and dropped, and it must cost nothing.
						if ( ! run.lesson || ( run.stats.scares !== 1 && run.time >= FIRST_SAFE_LESSON + CRAB.yoinkTime ) ) {
							fail( `${ where }: a free catch outside a first run's lesson at ${ run.time.toFixed( 2 ) } s` );
						}
						break;
					}
					if ( run.lesson && run.time < FIRST_SAFE_LESSON ) {
						fail( `${ where }: a first-timer lost a life ${ run.time.toFixed( 1 ) } s into the run` );
					}
					if ( crossing ) {
						crossing.losses++;
					}
					if ( cryAt === null || gull.phase !== 'sweep' ) {
						fail( `${ where }: a life was lost with no gull announced at ${ run.time.toFixed( 2 ) } s` );
					} else if ( run.time - cryAt < GULL_WARNING - 0.02 ) {
						fail( `${ where }: a life was lost ${ ( run.time - cryAt ).toFixed( 2 ) } s after the warning` );
					}
					if ( Math.abs( shadowGap( run, crab ) ) > GULL.half + 0.01 ) {
						fail( `${ where }: caught outside the shadow at ${ run.time.toFixed( 2 ) } s` );
					}
					if ( run.time < FIRST_SAFE ) {
						fail( `${ where }: a life was lost ${ run.time.toFixed( 1 ) } s into the run` );
					}
					if ( run.time - out.lastLoss < LOSS_GAP ) {
						fail( `${ where }: two lives lost ${ ( run.time - out.lastLoss ).toFixed( 2 ) } s apart` );
					}
					out.firstLoss ??= run.time;
					out.lastLoss = run.time;
					break;
				}
			}
		}
		run.events.length = 0;
		if ( steps % 30 === 0 ) {
			out.trace.push( digest( run ) );
		}
	}
	out.trace.push( digest( run ) );
	if ( watch && run.stranded && run.crab.outgrown && run.time < TIDE.out + TIDE.wait - 0.1 ) {
		fail( `${ where }: the tide stranded a crab in the middle of its dash at ${ run.time.toFixed( 0 ) } s` );
	}
	if ( watch && run.time > RUN_END ) {
		fail( `${ where }: the run was still going at ${ run.time.toFixed( 0 ) } s` );
	}
	return out;
}

// Seeded as game.js seeds its autoplay bot.
const botFor = ( name, seed ) => createBot( PROFILES[ name ], seeded( seed + 1 ) );

/* 1. The same seed and presses give the same run. */
{
	let same = 0;
	const ends = new Set();
	for ( let seed = 1; seed <= 12; seed++ ) {
		const once = play( { seed, height: HEIGHTS[ seed % 3 ], lesson: false, drive: botFor( 'average', seed ), label: 'repeat', watch: false } );
		const twice = play( { seed, height: HEIGHTS[ seed % 3 ], lesson: false, drive: botFor( 'average', seed ), label: 'repeat', watch: false } );
		if ( once.trace.join( '|' ) === twice.trace.join( '|' ) ) {
			same++;
		} else {
			fail( `seed ${ seed } played twice gave two different runs` );
		}
		ends.add( once.trace.at( -1 ) );
	}
	if ( ends.size < 12 ) {
		fail( 'different seeds gave the same run' );
	}
	console.log( `determinism: ${ same } of 12 runs repeat exactly; ${ ends.size } different endings from 12 seeds` );
}

/* 2 to 6. Whole runs by players of three kinds. */
const BANDS = {
	// [ least, most ] for the middle run length in seconds, and for the share of runs won.
	sloppy: { length: [ 90, 150 ], wins: [ 0, 0.15 ] },
	// The average thumb that thinks of the weeds only half the time.
	casual: { length: [ 150, 300 ], wins: [ 0.4, 0.65 ] },
	average: { length: [ 190, 230 ], wins: [ 0.35, 0.9 ] },
	sharp: { length: [ 160, 200 ], wins: [ 0.9, 1 ] },
};
let closest = Infinity;
let hunted = 0;
// How many runs of each kind of player the tide ended, of how many.
const stranded = {};
const played = {};
console.log( '\nplayer    runs   won   length p10 / mid / p90   lives lost   first loss   shells reached' );
const tables = [];
const fullWaits = [];
// Every wait for a last bite, in seconds, across all players.
const holds = [];
for ( const name of [ 'sloppy', 'casual', 'average', 'sharp' ] ) {
	const lengths = [];
	const lost = [];
	const firsts = [];
	const sizes = [ 0, 0, 0, 0, 0, 0 ];
	const crossings = [];
	const stages = [ [], [], [], [], [] ];
	const firstOutgrown = [];
	const shares = [];
	const waits = [];
	let wins = 0;
	let stalled = 0;
	for ( let seed = 1; seed <= SEEDS; seed++ ) {
		const result = play( { seed, height: HEIGHTS[ seed % 3 ], lesson: seed % 2 === 0, drive: botFor( name, seed ), label: name } );
		const { run } = result;
		lengths.push( run.time );
		lost.push( CRAB.lives - run.lives );
		sizes[ run.crab.size ]++;
		wins += run.mode === 'won' ? 1 : 0;
		stalled += run.mode === 'play' ? 1 : 0;
		stranded[ name ] = ( stranded[ name ] || 0 ) + ( run.stranded ? 1 : 0 );
		played[ name ] = ( played[ name ] || 0 ) + 1;
		if ( result.firstLoss !== null ) {
			firsts.push( result.firstLoss );
		}
		crossings.push( ...result.crossings );
		waits.push( ...result.waits );
		if ( result.firstOutgrown !== null ) {
			firstOutgrown.push( result.firstOutgrown );
		}
		if ( run.mode === 'won' ) {
			shares.push( result.crossed / run.time );
		}
		run.stats.stages.forEach( ( stage ) => stages[ stage.size ].push( stage.seconds ) );
		closest = Math.min( closest, result.closest );
		hunted += result.hunted;
	}
	const middle = at( lengths, 0.5 );
	const share = wins / SEEDS;
	console.log(
		`${ name.padEnd( 9 ) } ${ String( SEEDS ).padStart( 4 ) }  ${ ( share * 100 ).toFixed( 0 ).padStart( 3 ) }%   ${ minutes( at( lengths, 0.1 ) ) } / ${ minutes( middle ) } / ${ minutes( at( lengths, 0.9 ) ) }         ${ mean( lost ).toFixed( 2 ) }         ${ firsts.length ? minutes( Math.min( ...firsts ) ) : '   -' }         ${ sizes.slice( 1 ).join( ' ' ) }`
	);
	const band = BANDS[ name ];
	if ( ! args.break ) {
		if ( middle < band.length[ 0 ] || middle > band.length[ 1 ] ) {
			fail( `${ name }: the middle run lasts ${ middle.toFixed( 0 ) } s, outside ${ band.length.join( ' to ' ) } s` );
		}
		if ( share < band.wins[ 0 ] || share > band.wins[ 1 ] ) {
			fail( `${ name }: wins ${ ( share * 100 ).toFixed( 0 ) }% of runs, outside ${ band.wins.map( ( value ) => value * 100 ).join( ' to ' ) }%` );
		}
		if ( stalled ) {
			fail( `${ name }: ${ stalled } runs were still going after ${ LIMIT } s` );
		}
		if ( name !== 'sloppy' && at( lengths, 0.9 ) > 345 ) {
			fail( `${ name }: one run in ten lasts over ${ minutes( at( lengths, 0.9 ) ) }` );
		}
	}
	const due = crossings.filter( ( crossing ) => ! crossing.quiet );
	// A full meter with nothing to eat is dead time: it must be short, in a first run above all.
	const firstWaits = waits.filter( ( wait ) => wait.lesson && wait.size === 1 ).map( ( wait ) => wait.seconds );
	const allWaits = waits.map( ( wait ) => wait.seconds );
	fullWaits.push( `${ name }: first run, first shell middle ${ at( firstWaits, 0.5 ).toFixed( 1 ) } s, nine in ten under ${ at( firstWaits, 0.9 ).toFixed( 1 ) } s; all shells nine in ten under ${ at( allWaits, 0.9 ).toFixed( 1 ) } s, longest ${ Math.max( ...allWaits ).toFixed( 1 ) } s` );
	if ( ! args.break && Math.max( ...allWaits ) > 3 ) {
		fail( `${ name }: a full meter waited ${ Math.max( ...allWaits ).toFixed( 1 ) } s before the shell stopped fitting` );
	}
	const gulled = due.filter( ( crossing ) => crossing.gulls > 0 ).length / Math.max( 1, due.length );
	if ( name === 'average' && ! args.break ) {
		// On the two shells with a rival, going for the near shell should be about a coin flip.
		for ( const size of [ 3, 4 ] ) {
			const mine = crossings.filter( ( crossing ) => crossing.size === size );
			const stolen = mine.filter( ( crossing ) => crossing.stolen > 0 ).length / Math.max( 1, mine.length );
			if ( stolen < 0.3 || stolen > 0.6 ) {
				fail( `average: the rival takes the near shell in ${ ( stolen * 100 ).toFixed( 0 ) }% of shell ${ size } crossings, outside 30 to 60%` );
			}
		}
	}
	if ( ! args.break ) {
		if ( gulled < 0.95 ) {
			fail( `${ name }: only ${ ( gulled * 100 ).toFixed( 0 ) }% of crossings had a gull to get past` );
		}
		if ( name === 'average' && at( firstOutgrown, 0.5 ) > 24 ) {
			fail( `average: the shell first stops fitting at ${ at( firstOutgrown, 0.5 ).toFixed( 0 ) } s, later than 24 s` );
		}
		// The player who seldom hides in the weeds crosses quicker, so less is asked of it.
		const least = name === 'casual' ? 0.17 : 0.2;
		if ( name !== 'sloppy' && at( shares, 0.5 ) < least ) {
			fail( `${ name }: crossings are ${ ( at( shares, 0.5 ) * 100 ).toFixed( 1 ) }% of a won run, under ${ least * 100 }%` );
		}
	}
	tables.push( { name, crossings, stages, firstOutgrown: at( firstOutgrown, 0.5 ), share: at( shares, 0.5 ), gulled } );
}
console.log( '\nseconds per shell (middle run), then the crossing once outgrown: seconds, gulls, lives lost, tumbles, shells stolen per crossing' );
for ( const { name, crossings, stages, firstOutgrown, share, gulled } of tables ) {
	const rows = [ 1, 2, 3, 4 ].map( ( size ) => {
		const mine = crossings.filter( ( crossing ) => crossing.size === size );
		const per = ( key ) => mean( mine.map( ( crossing ) => crossing[ key ] ) ).toFixed( 2 );
		return `  shell ${ size }: ${ at( stages[ size ], 0.5 ).toFixed( 0 ).padStart( 3 ) } s | crossing ${ at( mine.map( ( crossing ) => crossing.seconds ), 0.5 ).toFixed( 1 ).padStart( 4 ) } s, ${ per( 'gulls' ) } gulls, ${ per( 'losses' ) } lost, ${ per( 'tumbles' ) } tumbles, ${ per( 'stolen' ) } stolen (${ mine.length })`;
	} );
	console.log( `${ name }: shell first too tight at ${ firstOutgrown.toFixed( 0 ) } s; crossings are ${ ( share * 100 ).toFixed( 0 ) }% of a won run; ${ ( gulled * 100 ).toFixed( 0 ) }% of crossings had a gull (leaving out those begun within the gull's rest after a catch)\n${ rows.join( '\n' ) }` );
}
console.log( `\nseconds a full meter waits before the shell stops fitting\n  ${ fullWaits.join( '\n  ' ) }` );
console.log( `the crab was made to wait for its last bite ${ holds.length } times so far: middle ${ at( holds, 0.5 ).toFixed( 1 ) } s, nine in ten under ${ at( holds, 0.9 ).toFixed( 1 ) } s, longest ${ Math.max( 0, ...holds ).toFixed( 1 ) } s (never over ${ LONGEST_WAIT } s)` );
console.log( `\nwarnings: foam line ${ WAVE.warn.toFixed( 2 ) } s before every wave; shortest gap seen from a gull's cry to its shadow touching the pool ${ closest.toFixed( 2 ) } s (promised ${ GULL_WARNING } s)` );
console.log( `by stage, cry to shadow: ${ [ 1, 2, 3, 4 ].map( ( size ) => `${ gullTelegraph( STAGES[ size ] ).toFixed( 2 ) } s` ).join( ', ' ) }; the shadow covers a point for ${ [ 1, 2, 3, 4 ].map( ( size ) => `${ ( ( GULL.half * 2 ) / STAGES[ size ].gull.speed ).toFixed( 2 ) } s` ).join( ', ' ) }` );
console.log( `outgrown crabs were hunted ${ hunted } times; each time the run was copied and a person with a ${ HUMAN_REACTION } s reaction got the copy to a rock or the shell` );

/* 8. Ways of playing: the same average thumb with one habit changed. */
console.log( '\nhabits (the average player, never missing a cry, with one habit changed)' );
{
	const seen = {};
	for ( const name of Object.keys( HABITS ) ) {
		const lengths = [];
		const lost = [];
		let wins = 0;
		let tucked = 0;
		let steps = 0;
		let bonus = 0;
		let food = 0;
		const count = SEEDS;
		for ( let seed = 1; seed <= count; seed++ ) {
			const result = play( { seed, height: HEIGHTS[ seed % 3 ], lesson: false, drive: createBot( HABITS[ name ], seeded( seed + 1 ) ), label: name } );
			lengths.push( result.run.time );
			lost.push( CRAB.lives - result.run.lives );
			bonus += result.run.stats.bonus;
			food += result.run.stats.food;
			wins += result.run.mode === 'won' ? 1 : 0;
			stranded[ name ] = ( stranded[ name ] || 0 ) + ( result.run.stranded ? 1 : 0 );
			played[ name ] = ( played[ name ] || 0 ) + 1;
			tucked += result.tuckedSteps;
			steps += result.steps;
		}
		seen[ name ] = { middle: at( lengths, 0.5 ), lost: mean( lost ), wins: wins / count, bonus: bonus / Math.max( 1, food ) };
		console.log( `  ${ name.padEnd( 9 ) } won ${ ( ( wins / count ) * 100 ).toFixed( 0 ).padStart( 3 ) }%, middle run ${ minutes( at( lengths, 0.5 ) ) }, lives lost ${ mean( lost ).toFixed( 2 ) }, tucked ${ ( ( tucked / steps ) * 100 ).toFixed( 0 ) }% of the time, ${ ( ( bonus / Math.max( 1, food ) ) * 100 ).toFixed( 0 ) }% of its food was streak bonus` );
	}
	if ( ! args.break ) {
		const { steady, greedy, cautious, patient, careless, camper } = seen;
		if ( camper.middle < steady.middle * 1.05 ) {
			fail( `sitting every wave and shadow out in the weeds (${ camper.middle.toFixed( 0 ) } s) is not 5% slower than tucking (${ steady.middle.toFixed( 0 ) } s)` );
		}
		if ( greedy.middle > cautious.middle * 0.85 ) {
			fail( `tucking late (${ greedy.middle.toFixed( 0 ) } s) is not 15% quicker than tucking at the cry (${ cautious.middle.toFixed( 0 ) } s)` );
		}
		if ( greedy.bonus < cautious.bonus + 0.1 ) {
			fail( `tucking late keeps ${ ( greedy.bonus * 100 ).toFixed( 0 ) }% of its food as streak bonus, not 10 points more than tucking at the cry (${ ( cautious.bonus * 100 ).toFixed( 0 ) }%)` );
		}
		if ( greedy.lost < cautious.lost + 0.05 ) {
			fail( `tucking late loses ${ greedy.lost.toFixed( 2 ) } lives a run, no more than tucking at the cry (${ cautious.lost.toFixed( 2 ) })` );
		}
		if ( careless.middle < steady.middle * 1.05 ) {
			fail( `ignoring waves (${ careless.middle.toFixed( 0 ) } s) costs under 5% against tucking for them (${ steady.middle.toFixed( 0 ) } s)` );
		}
		if ( patient.wins > 0.4 ) {
			fail( `only coming out after a pass wins ${ ( patient.wins * 100 ).toFixed( 0 ) }% of runs: too comfortable` );
		}
	}
	console.log( '  wanted: late at least 15% quicker than at-the-cry, 10 points more of its food from the streak, and 0.05 more lives lost; ignoring waves at least 5% slower; camping in the weeds at least 5% slower; coming out only after a pass wins under 40%, the tide going out on the rest' );
}

/* The tide ends passive play and leaves everyone who is really playing alone. */
{
	const active = [ 'sloppy', 'casual', 'average', 'sharp', 'steady', 'greedy', 'cautious', 'careless', 'camper' ];
	console.log( `\nruns ended by the tide: ${ [ ...active, 'patient' ].map( ( name ) => `${ name } ${ stranded[ name ] } of ${ played[ name ] }` ).join( ', ' ) }` );
	if ( ! args.break ) {
		for ( const name of active ) {
			// A rate, with room for the odd slow run: 4 in 100 at most.
			const rate = stranded[ name ] / played[ name ];
			if ( rate > 0.04 ) {
				fail( `${ name }: the tide ended ${ ( rate * 100 ).toFixed( 1 ) }% of the runs of a player who was playing, over 4%` );
			}
		}
		if ( stranded.patient < played.patient * 0.9 ) {
			fail( `patient: the tide ended only ${ stranded.patient } of ${ played.patient } runs` );
		}
	}
}

/* 6. Players who are not really playing. */
console.log( '\nnot really playing' );
{
	const rows = [];
	for ( const kind of [ 'tucked', 'idle', 'random' ] ) {
		const lengths = [];
		let lostRuns = 0;
		let progress = 0;
		const count = Math.max( 20, Math.round( SEEDS / 3 ) );
		for ( let seed = 1; seed <= count; seed++ ) {
			const result = play( { seed, height: HEIGHTS[ seed % 3 ], lesson: seed % 2 === 0, drive: createPassive( kind, seeded( seed * 31 ) ), label: kind } );
			lengths.push( result.run.time );
			lostRuns += result.run.mode === 'lost' ? 1 : 0;
			progress = Math.max( progress, result.run.crab.size );
		}
		rows.push( `  ${ kind.padEnd( 7 ) } lost ${ lostRuns } of ${ count }, middle run ${ minutes( at( lengths, 0.5 ) ) }, best shell ${ progress }` );
		if ( args.break ) {
			continue;
		}
		if ( kind === 'tucked' && ( lostRuns !== count || progress !== 1 || at( lengths, 0 ) < TIDE.out - 1 ) ) {
			fail( 'staying tucked for ever should get nowhere and end when the tide goes out, not before' );
		}
		if ( kind === 'idle' && ( lostRuns !== count || at( lengths, 0.9 ) > 100 ) ) {
			fail( 'never touching the screen should lose all three lives within 100 s' );
		}
		if ( kind === 'random' && ( lostRuns < count * 0.9 || progress > 3 ) ) {
			fail( 'tapping at nothing should lose, and not get past the third shell' );
		}
	}
	console.log( rows.join( '\n' ) );
}

/* The first things a new player tries are safe, and do what they should. */
{
	const hold = createRun( { seed: 5, lesson: true } );
	setHold( hold, true );
	advance( hold, STEP );
	if ( ! hold.crab.tucked ) {
		fail( 'a press did not tuck the crab on the same step' );
	}
	setHold( hold, false );
	advance( hold, STEP );
	if ( hold.crab.tucked ) {
		fail( 'lifting the finger did not bring the crab out' );
	}
	const tap = createRun( { seed: 5, lesson: true } );
	const start = { x: tap.crab.x, y: tap.crab.y };
	setHold( tap, true );
	advance( tap, STEP );
	setHold( tap, false );
	dash( tap, tap.food[ 0 ].x, tap.food[ 0 ].y );
	for ( let step = 0; step < 90; step++ ) {
		advance( tap, STEP );
		if ( tap.crab.state === 'idle' && tap.crab.rest <= 0 && tap.crab.food === 0 ) {
			setHold( tap, true );
			advance( tap, STEP );
			setHold( tap, false );
			dash( tap, tap.food[ 0 ].x, tap.food[ 0 ].y );
		}
	}
	if ( Math.hypot( tap.crab.x - start.x, tap.crab.y - start.y ) < 10 || tap.crab.food < 1 ) {
		fail( 'two taps toward the first bite did not reach it' );
	}
	const tight = createRun( { seed: 9 } );
	fillMeter( tight );
	setHold( tight, true );
	for ( let step = 0; step < 30; step++ ) {
		advance( tight, STEP );
	}
	if ( tight.crab.tucked || ! tight.events.some( ( event ) => event.type === 'strain' ) ) {
		fail( 'an outgrown crab could tuck, or did not show that it cannot' );
	}
	// Head-on into a rock: the crab goes one way round, without a step back.
	let slowest = 0;
	for ( const height of HEIGHTS ) {
		for ( let seed = 1; seed <= 12; seed++ ) {
			for ( let index = 0; index < 4; index++ ) {
				const run = createRun( { seed, height } );
				const rock = run.rocks[ index ];
				const lee = leeOf( rock );
				fillMeter( run );
				Object.assign( run.crab, { x: rock.x, y: rock.y + rock.r + CRAB.radius + 1 } );
				let reached = null;
				let nearest = Infinity;
				let back = 0;
				for ( let step = 0; step < 420 && reached === null; step++ ) {
					if ( step % 18 === 0 ) {
						dash( run, lee.x, lee.y );
					}
					advance( run, STEP );
					const far = Math.hypot( run.crab.x - rock.x, run.crab.y - rock.y );
					if ( far < rock.r + CRAB.radius - 0.2 ) {
						fail( `seed ${ seed } height ${ height }: the crab went through a rock` );
					}
					// How far round it has got, as the angle from straight down.
					const round = Math.abs( Math.atan2( run.crab.x - rock.x, run.crab.y - rock.y ) );
					back = Math.max( back, nearest === Infinity ? 0 : Math.max( 0, nearest - round ) );
					nearest = Math.max( nearest === Infinity ? 0 : nearest, round );
					if ( sheltered( run, run.crab.x, run.crab.y ) ) {
						reached = step * STEP;
					}
				}
				slowest = Math.max( slowest, reached ?? 99 );
				if ( reached === null || reached > 2.2 ) {
					fail( `seed ${ seed } height ${ height }: from under a rock the weeds took ${ reached === null ? 'over 7' : reached.toFixed( 1 ) } s` );
				}
				if ( back > 0.3 ) {
					fail( `seed ${ seed } height ${ height }: the crab turned back on its way round a rock` );
				}
			}
		}
	}
	console.log( `\nfirst moves: a press tucks on the same step, two taps reach the first bite, an outgrown crab cannot tuck; from dead under a rock an outgrown crab reaches the weeds in at most ${ slowest.toFixed( 1 ) } s, one way round` );
}

/* 7. Nothing throws, whatever is pressed, and unread events do not pile up. */
{
	let steps = 0;
	try {
		for ( let seed = 1; seed <= 40; seed++ ) {
			const random = seeded( seed * 13 );
			const run = createRun( { seed, height: HEIGHTS[ seed % 3 ], lesson: seed % 2 === 0 } );
			for ( let step = 0; step < 3600 && run.mode === 'play'; step++ ) {
				const roll = random();
				if ( roll < 0.08 ) {
					dash( run, random() * 260 - 40, random() * 420 - 40 );
				} else if ( roll < 0.12 ) {
					setHold( run, random() < 0.5 );
				} else if ( roll < 0.124 ) {
					forceGull( run );
				} else if ( roll < 0.128 ) {
					forceWave( run );
				} else if ( roll < 0.13 ) {
					fillMeter( run );
				} else if ( roll < 0.131 ) {
					setSize( run, 1 + Math.floor( random() * 5 ) );
				}
				advance( run, STEP );
				steps++;
				if ( run.events.length > 240 ) {
					fail( `seed ${ seed }: ${ run.events.length } unread events piled up` );
					break;
				}
				// Read like the game does on some seeds, never on others.
				if ( seed % 2 ) {
					run.events.length = 0;
				}
			}
		}
		console.log( `fuzz: ${ steps } steps of random presses and debug calls without an error` );
	} catch ( error ) {
		fail( `random presses threw: ${ error.stack }` );
	}
}

if ( failures ) {
	console.error( `\n${ failures } failures, of ${ kinds.size } kinds:` );
	for ( const [ kind, seen ] of [ ...kinds ].sort( ( one, other ) => other[ 1 ].count - one[ 1 ].count ) ) {
		console.error( `${ String( seen.count ).padStart( 6 ) } x ${ kind }\n         first: ${ seen.first }` );
	}
}
console.log( failures ? `\n${ failures } failures` : '\nAll checks passed.' );
if ( args.break ) {
	console.log( failures ? `--break=${ args.break } was caught, as it should be.` : `--break=${ args.break } was NOT caught: the check is too weak.` );
}
process.exit( failures ? 1 : 0 );
