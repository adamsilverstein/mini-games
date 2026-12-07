/**
 * Works whole shifts of Bit bakery headless, many times, and checks that
 * every order can be got right from what was shown, and that shifts come
 * out the shape they should.
 *
 * Run from the repository root, Node 22:
 *
 *   node --experimental-default-type=module games/bit-bakery/tools/check-fair.mjs
 *
 * It plans real shifts (plan.js), runs the real simulation (sim.js) and
 * plays it with players made of numbers (bot.js), seeded as the page seeds
 * them, so a failing shift can be watched: open
 * ?debug=1&seed=N&autoplay=1&bot=NAME. Every bar below was chosen for what
 * a fair shift needs, before anything was measured, unless it says
 * otherwise where it is set.
 *
 *   1. The same seed and the same player give the same shift.
 *   2. Every order can be answered from what was shown. A watcher that sees
 *      only what look() gives a player (the bubble while it is open, the
 *      marks beside the customer) works out what belongs in the box, and
 *      that is compared with what the game wants: for a plain order, for
 *      one that changed, one boxed backwards, one with an item crossed out
 *      and for "the usual". The crossed item is the only one of its kind.
 *      Everything asked for is on the shelf. A player who forgets nothing
 *      never loses a heart.
 *   3. The shelf never changes while an order is shown or boxed, and not
 *      at all in the first third of a shift. Every whole shift sees it grow.
 *      When it grows no bake that was there changes its cell; when it is
 *      moved about only two or three do, and the cells that changed are
 *      marked. The bubble opens at least a
 *      second after, and that customer's order is plain and one shorter.
 *   4. The first three customers are very easy: three different bakes, no
 *      twist, a long look, a long wait, the shelf as it started. On a
 *      player's first shifts a wrong box for one of them costs no heart.
 *   5. Each twist is met alone before it is met in a pair, the customer
 *      after a twist's first showing has none, and each has a line of words
 *      short enough to read at a glance. A whole shift meets all five.
 *   6. The regular's first order is three bakes shown for three seconds or
 *      more, and they are back for it within three customers and 45 s.
 *      They ask for the usual at most twice in a shift, the second time
 *      within six customers of the first.
 *   7. Every bubble can be read: at least 0.4 s for each pastry, 0.25 s for
 *      someone in a hurry, and a change is seen for at least a second, no
 *      sooner than 0.8 s after the bubble opened.
 *   8. A shift that is not cut short is about three minutes.
 *   9. It gets harder: longer orders, less time for each pastry, less
 *      patience, more twists.
 *  10. Players come out apart. Never tapping is over inside 75 s. A weak
 *      memory loses hearts but lasts a while. An average one usually sees
 *      closing time, with a heart or so gone. A sharp one nearly always
 *      does, and scores clearly more. Scores are in that order.
 *  11. Speed pays, and so does a streak: quick hands earn clearly more
 *      than slow ones that are just as right. A miss takes the multiplier
 *      down one step, never more. A customer with two twists at once pays
 *      more than a plain order of the going length, and every shift is
 *      dealt the same number of them at the same customers. A hurry or a
 *      change of mind pays a quarter more.
 *  12. Each twist is what costs the heart: a player who boxes exactly what
 *      the bubble said fails every changed, backwards and crossed order and
 *      no plain or hurried one; a player who forgets the regular fails
 *      "the usual" and nothing else.
 *  13. Nothing throws and nothing sticks, whatever is tapped, and the box
 *      never holds more than was asked for.
 *  14. No sound is louder than 0.05 with all its notes added up, nor are
 *      any sounds that overlap, an order's tune and the taps that follow
 *      it included. The tune plays what is to be boxed in the order it is
 *      shown, so never a backwards order already turned round, a note
 *      about every 0.2 s and as loud as a tap, and is over before the
 *      bubble closes. A pastry going in the box is always played whole. All
 *      are sine or triangle waves. Every bake's note is its own, and in
 *      the range a phone's speaker plays.
 *
 * To see that the check can fail, break one rule on purpose. Each must end
 * with the failure named and exit code 1:
 *
 *   --break=dice      the plan is not made from the seed alone           (1)
 *   --break=ghost     an order asks for a bake that is not on the shelf  (2)
 *   --break=unmarked  the backwards customer has no mark                 (2)
 *   --break=liar      a changed order wants what it first showed         (2)
 *   --break=forward   a backwards order wants it forwards                (2)
 *   --break=mirror    a backwards order may read the same both ways      (12)
 *   --break=cross     the crossed item is wanted after all               (2)
 *   --break=twin      the crossed item's kind is in the bubble twice     (2)
 *   --break=amnesia   "the usual" is something never ordered             (2)
 *   --break=few       one of the twists never comes                      (2, 5)
 *   --break=blank     a changed shelf does not mark what changed         (3)
 *   --break=reflow    the new bakes push the old ones out of their cells (3)
 *   --break=scramble  the whole shelf is moved about                     (3)
 *   --break=rush      the bubble opens as the shelf changes              (3)
 *   --break=busy      the shelf changes for a customer in a hurry        (3)
 *   --break=full      and their order is not one shorter                 (3)
 *   --break=shuffle   the shelf is moved about while a box is filled     (3)
 *   --break=bare      the shelf never changes                            (3)
 *   --break=early     the shelf grows for the third customer             (3, 4)
 *   --break=hard      the first three get five items, one backwards      (4)
 *   --break=combo     two twists at once before either is met alone      (5)
 *   --break=crowd     a twist follows straight after the first one       (5)
 *   --break=wordy     a twist's line is a paragraph                      (5)
 *   --break=glance    the regular's first order shows for a second       (6)
 *   --break=stale     the regular comes back much later                  (6)
 *   --break=clingy    the regular keeps coming back all shift            (6)
 *   --break=blink     bubbles show for a fifth of the time               (7)
 *   --break=snap      a change comes 0.15 s before the bubble closes     (7)
 *   --break=long      last call is at five minutes                       (8)
 *   --break=flat      orders never grow                                  (9)
 *   --break=saint     customers wait for ever                            (10)
 *   --break=kind      nine hearts                                        (10)
 *   --break=cramped   orders start at six                                (10)
 *   --break=cruel     a miss does not shorten the next order             (10)
 *   --break=thankless the regular gives no heart back                    (10)
 *   --break=unspared  a coached shift's first three cost hearts          (4)
 *   --break=hasty     patience is half a second a pastry                 (11)
 *   --break=stingy    speed earns nothing                                (11)
 *   --break=patient   waiting earns the bonus, and speed loses it        (11)
 *   --break=plainjane there is no multiplier                             (11)
 *   --break=sticky    a miss does not lower the multiplier               (11)
 *   --break=harsh     a miss puts the multiplier back to one             (11)
 *   --break=cheap     two twists at once pay no more than one            (11)
 *   --break=lucky     pairs fall where the dice put them                 (11)
 *   --break=flatfee   one twist pays no more than none                   (11)
 *   --break=echo      the regular takes whatever is in the box           (12)
 *   --break=throw     a tap off the shelf throws                         (13)
 *   --break=overfill  a full box takes another pastry                    (13)
 *   --break=loud      the till is two notes at 0.05 at once              (14)
 *   --break=pile      sounds that overlap are not turned down            (14)
 *   --break=meek      a pastry's note waits its turn like any other      (14)
 *   --break=same      two bakes share a note                             (14)
 *   --break=low       the notes are too low for a phone                  (14)
 *   --break=square    one sound is a square wave                         (14)
 *   --break=drone     the bell rings for three seconds                   (14)
 *   --break=singsong  the tune plays the crossed pastry too              (14)
 *   --break=spoiler   the tune plays a backwards order turned round      (14)
 *   --break=dirge     the tune is a note every 0.6 s                     (14)
 *   --break=faint     the tune is half as loud as a tap                  (14)
 *   --break=gabble    the tune is a note every 0.08 s                    (14)
 */

import { STEP, SHIFT, PASTRIES, STARTERS, ORDER, PATIENCE, TIP, STREAK, LINES, tipFor, streakTimes, isPair, rng } from '../rules.js';
import { FREE, RETURN, AGAIN, USUALS, PAIRS, PAIRS_AT } from '../plan.js';
import { createRun, advance, pick, undo, bell, look, tuneOrder, TUNEFUL } from '../sim.js';
import { createBot, drive, PROFILES } from '../bot.js';
import { SOUNDS, NOTES, MIX, TUNE, peak, createMixer, melody, pickNotes, swapNotes } from '../audio.js';

const MODES = [ 'spoiler', 'lucky', 'flatfee', 'blank', 'singsong', 'dirge', 'faint', 'gabble', 'harsh', 'cheap', 'busy', 'full', 'rush', 'scramble', 'reflow', 'unspared', 'clingy', 'few', 'bare', 'crowd', 'glance', 'hasty', 'plainjane', 'echo', 'throw', 'drone', 'dice', 'ghost', 'unmarked', 'liar', 'forward', 'mirror', 'cross', 'twin', 'amnesia', 'shuffle', 'early', 'hard', 'combo', 'wordy', 'stale', 'blink', 'snap', 'long', 'flat', 'saint', 'kind', 'cramped', 'cruel', 'thankless', 'stingy', 'patient', 'sticky', 'overfill', 'loud', 'pile', 'meek', 'same', 'low', 'square' ];
const args = Object.fromEntries( process.argv.slice( 2 ).map( ( arg ) => arg.replace( /^--/, '' ).split( '=' ) ) );
const sabotage = args.break || '';
if ( sabotage && ! MODES.includes( sabotage ) ) {
	console.error( `Unknown --break=${ sabotage }. Known: ${ MODES.join( ', ' ) }` );
	process.exit( 2 );
}
if ( sabotage === 'wordy' ) {
	LINES.reverse = 'This customer would like everything boxed in the opposite order to the one shown.';
}
if ( sabotage === 'long' ) {
	SHIFT.lastCall = 300;
	SHIFT.length = 310;
}
if ( sabotage === 'flat' ) {
	ORDER.every = 999;
}
if ( sabotage === 'saint' ) {
	PATIENCE.base = 9999;
}
if ( sabotage === 'kind' ) {
	SHIFT.hearts = 9;
}
if ( sabotage === 'cramped' ) {
	ORDER.first = 6;
}
if ( sabotage === 'hasty' ) {
	PATIENCE.perItem = 0.5;
	PATIENCE.base = 1;
}
if ( sabotage === 'plainjane' ) {
	STREAK.top = 1;
}
if ( sabotage === 'patient' ) {
	TIP.speed = -TIP.perItem;
}
if ( sabotage === 'singsong' ) {
	TUNEFUL.crossed = true;
}
if ( sabotage === 'spoiler' ) {
	TUNEFUL.reversed = true;
}
if ( sabotage === 'flatfee' ) {
	TIP.single = 1;
}
if ( sabotage === 'dirge' ) {
	TUNE.gap = 0.6;
	TUNE.hurry = 0.6;
}
if ( sabotage === 'faint' ) {
	TUNE.volume = 0.01;
}
if ( sabotage === 'gabble' ) {
	TUNE.gap = 0.08;
}
if ( sabotage === 'cheap' ) {
	TIP.pair = 1;
}
if ( args.regain ) {
	// Not a sabotage: a way to try how many right it should take to grow back after a miss.
	ORDER.regain = Number( args.regain );
}
if ( sabotage === 'stingy' ) {
	TIP.speed = 0;
}

// How many shifts each player works.
const SHIFTS = Number( args.shifts ) || 200;
// The longest line of teaching that can be read at a glance, in letters.
const GLANCE = 34;

let failures = 0;
const kinds = new Map();
const fail = ( message ) => {
	failures++;
	const kind = message.replace( /-?\d+(\.\d+)?/g, 'N' );
	const seen = kinds.get( kind ) || { count: 0, first: message };
	seen.count++;
	kinds.set( kind, seen );
};
const bar = ( ok, label, measured, wanted ) => {
	console.log( `  ${ ok ? 'ok  ' : 'FAIL' }  ${ label }: ${ measured } (bar: ${ wanted })` );
	if ( ! ok ) {
		fail( `${ label }: ${ measured }, bar ${ wanted }` );
	}
};
const median = ( list ) => ( list.length ? list.slice().sort( ( a, b ) => a - b )[ Math.floor( list.length / 2 ) ] : 0 );
const mean = ( list ) => ( list.length ? list.reduce( ( sum, value ) => sum + value, 0 ) / list.length : 0 );
const percent = ( share ) => `${ Math.round( share * 100 ) }%`;
const same = ( a, b ) => a.length === b.length && a.every( ( value, place ) => value === b[ place ] );

/**
 * Works one shift to its end.
 *
 * @param {string}   name  A bot from PROFILES.
 * @param {number}   seed
 * @param {Function} watch Called after every step with the run.
 * @return {Object} The run.
 */
function play( name, seed, watch, coached = false ) {
	const run = createRun( { seed: sabotage === 'dice' ? seed + Math.floor( Math.random() * 1e6 ) : seed, coached, sabotage } );
	const bot = createBot( name, seed );
	for ( let guard = 0; guard < 60 * 900 && run.phase !== 'over'; guard++ ) {
		drive( bot, run );
		advance( run );
		watch?.( run );
	}
	return run;
}

/**
 * Watches a shift as a player would, through look() alone, and works out
 * for each customer what belongs in the box. Everything it finds wrong is
 * counted in `out`.
 */
function watcher( out ) {
	let index = -1;
	let visit = null;
	let usual = null;
	let shelfAtShow = null;
	let shelfWas = null;
	let changedAt = -1;
	return ( run ) => {
		const seen = look( run );
		if ( seen.index !== index ) {
			index = seen.index;
			// What a change to the shelf did to it.
			changedAt = -1;
			if ( shelfWas && shelfWas.join() !== seen.shelf.join() ) {
				changedAt = seen.time;
				out.shelfChanges++;
				if ( seen.shelf.length > shelfWas.length ) {
					out.grown++;
					out.displaced += shelfWas.some( ( id, cell ) => seen.shelf[ cell ] !== id ) ? 1 : 0;
				} else {
					const movedCells = shelfWas.filter( ( id, cell ) => seen.shelf[ cell ] !== id ).length;
					out.moves++;
					out.badMoves += movedCells === 2 || movedCells === 3 ? 0 : 1;
				}
			}
			// The cells marked on the shelf are the ones that changed, and only those.
			if ( shelfWas ) {
				const differ = seen.shelf.map( ( id, cell ) => cell ).filter( ( cell ) => seen.shelf[ cell ] !== shelfWas[ cell ] );
				out.markChecks++;
				out.badMarks += same( differ, seen.marked ) ? 0 : 1;
			}
			shelfWas = seen.shelf;
			visit = { first: null, last: null, shown: 0, changedAt: -1, marks: seen.marks, judged: false };
			shelfAtShow = null;
			if ( seen.time < SHIFT.length / 3 && seen.shelf.length !== STARTERS ) {
				out.earlyShelf++;
			}
		}
		if ( seen.bubble ) {
			out.badMarks += seen.marked.length ? 1 : 0;
			if ( changedAt >= 0 ) {
				out.leastSettle = Math.min( out.leastSettle, seen.time - changedAt );
				changedAt = -1;
			}
			shelfAtShow ??= seen.shelf.join();
			visit.first ??= seen.bubble;
			if ( visit.last && ! same( visit.last.items, seen.bubble.items ) ) {
				visit.changedAt = visit.shown;
				out.changes++;
			}
			visit.last = seen.bubble;
			visit.shown += STEP;
		}
		if ( shelfAtShow && ! visit.judged && seen.shelf.join() !== shelfAtShow ) {
			out.shelfMoved++;
			shelfAtShow = seen.shelf.join();
		}
		if ( ( seen.phase === 'happy' || seen.phase === 'unhappy' || seen.phase === 'over' ) && ! visit.judged && run.customer.right !== null ) {
			visit.judged = true;
			const truth = run.customer.answer;
			let derived = null;
			if ( visit.marks.includes( 'usual' ) ) {
				derived = usual;
			} else if ( visit.last ) {
				derived = visit.last.items.filter( ( id, place ) => ! visit.marks.includes( 'no' ) || place !== visit.last.crossed );
				if ( visit.marks.includes( 'reverse' ) ) {
					derived.reverse();
				}
				if ( visit.marks.includes( 'regular' ) ) {
					usual = derived.slice();
				}
			}
			out.orders++;
			// The tune the bubble plays: what is to be boxed, in the order shown. For the backward kid that is the
			// answer back to front, never the answer itself, which would do the twist for the player.
			if ( visit.last && visit.last.items.length ) {
				const tune = tuneOrder( visit.last, visit.marks ).map( ( place ) => visit.last.items[ place ] );
				const backwards = visit.marks.includes( 'reverse' );
				out.tunes++;
				out.offTune += same( backwards ? tune.slice().reverse() : tune, truth ) ? 0 : 1;
				if ( backwards ) {
					out.kidTunes++;
					out.spoiled += same( tune, truth ) ? 1 : 0;
				}
				const hurried = visit.marks.includes( 'hurry' );
				const lasts = ( tune.length - 1 ) * ( hurried ? TUNE.hurry : TUNE.gap ) + ( hurried ? TUNE.hurryDuration : TUNE.duration );
				out.mostTune = Math.max( out.mostTune, lasts / visit.shown );
			}
			const twists = run.customer.twists;
			const kind = [ 'usual', 'regular', 'change', 'reverse', 'no', 'hurry' ].filter( ( name ) => twists[ name ] ).join( '+' ) || 'plain';
			out.byKind[ kind ] = ( out.byKind[ kind ] || 0 ) + 1;
			if ( ! derived || ! same( derived, truth ) ) {
				out.unanswerable++;
				out.firstUnanswerable ||= `seed ${ run.seed }, customer ${ index } (${ kind }): shown ${ visit.last ? visit.last.items.join( ' ' ) : 'nothing' }, wanted ${ truth.join( ' ' ) }`;
			}
			if ( truth.some( ( id ) => ! seen.shelf.includes( id ) ) || ( visit.last && visit.last.items.some( ( id ) => ! seen.shelf.includes( id ) ) ) ) {
				out.offShelf++;
			}
			if ( visit.marks.includes( 'no' ) ) {
				out.crossed++;
				const crossed = visit.first.items[ visit.first.crossed ];
				if ( visit.first.crossed < 0 || visit.first.items.filter( ( id ) => id === crossed ).length !== 1 ) {
					out.crossedTwice++;
				}
			}
			// How long each pastry could be looked at.
			if ( visit.last && visit.last.items.length ) {
				const each = visit.shown / visit.last.items.length;
				const hurried = visit.marks.includes( 'hurry' );
				out[ hurried ? 'leastHurried' : 'leastLook' ] = Math.min( out[ hurried ? 'leastHurried' : 'leastLook' ], each );
			}
			if ( twists.change ) {
				out.swaps++;
				out.leastBefore = Math.min( out.leastBefore, visit.changedAt < 0 ? 0 : visit.changedAt );
				out.leastAfter = Math.min( out.leastAfter, visit.changedAt < 0 ? 0 : visit.shown - visit.changedAt );
			}
		}
	};
}

const fresh = () => ( { orders: 0, unanswerable: 0, firstUnanswerable: '', offShelf: 0, crossed: 0, crossedTwice: 0, shelfMoved: 0, earlyShelf: 0, changes: 0, swaps: 0, leastLook: Infinity, leastHurried: Infinity, leastBefore: Infinity, leastAfter: Infinity, leastSettle: Infinity, tunes: 0, offTune: 0, kidTunes: 0, spoiled: 0, markChecks: 0, badMarks: 0, mostTune: 0, shelfChanges: 0, grown: 0, displaced: 0, moves: 0, badMoves: 0, byKind: {} } );

console.log( `Bit bakery fairness check${ sabotage ? `, with --break=${ sabotage }` : '' }` );

// 1. The same seed, the same shift.
console.log( '\n1. The same seed and the same player give the same shift' );
{
	let differ = 0;
	for ( let seed = 1; seed <= 20; seed++ ) {
		const a = play( 'average', seed );
		const b = play( 'average', seed );
		const line = ( run ) => JSON.stringify( [ run.tips, run.time, run.hearts, run.log.map( ( each ) => [ each.who, each.length, each.right, each.tip ] ) ] );
		differ += line( a ) === line( b ) ? 0 : 1;
	}
	bar( differ === 0, 'shifts that came out differently the second time', `${ differ } of 20`, '0' );
}

// Whole shifts by every player, watched.
const NAMES = [ 'never', 'sloppy', 'average', 'sharp', 'perfect', 'slow', 'literal', 'goldfish' ];
const seen = {};
const runs = {};
for ( const name of NAMES ) {
	seen[ name ] = fresh();
	runs[ name ] = [];
	for ( let seed = 1; seed <= SHIFTS; seed++ ) {
		// A watcher for each shift: what it remembers of the regular is that shift's.
		runs[ name ].push( play( name, seed, watcher( seen[ name ] ) ) );
	}
}
const all = fresh();
for ( const name of NAMES ) {
	for ( const key of Object.keys( all ) ) {
		if ( typeof all[ key ] === 'number' ) {
			all[ key ] = key.startsWith( 'least' ) ? Math.min( all[ key ], seen[ name ][ key ] ) : key.startsWith( 'most' ) ? Math.max( all[ key ], seen[ name ][ key ] ) : all[ key ] + seen[ name ][ key ];
		}
	}
	for ( const [ kind, count ] of Object.entries( seen[ name ].byKind ) ) {
		all.byKind[ kind ] = ( all.byKind[ kind ] || 0 ) + count;
	}
	all.firstUnanswerable ||= seen[ name ].firstUnanswerable;
}
const logs = ( name ) => runs[ name ].flatMap( ( run ) => run.log );
const whole = ( name ) => runs[ name ].filter( ( run ) => run.ended === 'closed' );

console.log( `\n2. Every order can be answered from what was shown (${ SHIFTS } shifts each by ${ NAMES.length } players)` );
{
	bar( all.orders > 5000 && all.unanswerable === 0, 'orders where what was shown does not give what was wanted', `${ all.unanswerable } of ${ all.orders }${ all.firstUnanswerable ? `, first: ${ all.firstUnanswerable }` : '' }`, '0' );
	console.log( `   by kind: ${ Object.entries( all.byKind ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).map( ( [ kind, count ] ) => `${ kind } ${ count }` ).join( ', ' ) }` );
	const kindsSeen = [ 'plain', 'hurry', 'change', 'reverse', 'no', 'regular', 'usual', 'reverse+hurry', 'no+hurry' ].filter( ( kind ) => ! all.byKind[ kind ] );
	bar( kindsSeen.length === 0, 'kinds of order that were never seen, so never checked', kindsSeen.join( ', ' ) || 'none', 'none' );
	bar( all.offShelf === 0, 'orders asking for a bake that is not on the shelf', all.offShelf, '0' );
	bar( all.crossed > 100 && all.crossedTwice === 0, 'crossed items that are not the only one of their kind', `${ all.crossedTwice } of ${ all.crossed }`, '0' );
	const lost = runs.perfect.filter( ( run ) => run.hearts < SHIFT.hearts ).length;
	bar( lost === 0, 'shifts where a player who forgets nothing lost a heart', `${ lost } of ${ SHIFTS }`, '0' );
}

console.log( '\n3. The shelf holds still' );
{
	bar( all.shelfMoved === 0, 'times the shelf changed while an order was shown or boxed', all.shelfMoved, '0' );
	bar( all.earlyShelf === 0, 'customers in the first third of a shift who met a changed shelf', all.earlyShelf, '0' );
	const grown = whole( 'perfect' ).filter( ( run ) => run.shelf.length === PASTRIES.length ).length;
	const shuffled = whole( 'perfect' ).filter( ( run ) => run.plan.customers.slice( 0, run.index + 1 ).some( ( spec ) => spec.shelf === 'shuffle' ) ).length;
	bar( whole( 'perfect' ).length > 0 && grown === whole( 'perfect' ).length, 'whole shifts where the shelf grew to eight', `${ grown } of ${ whole( 'perfect' ).length }`, 'all' );
	console.log( `   and in ${ shuffled } of them it was moved about as well` );
	bar( all.grown > 100 && all.displaced === 0, 'times the shelf grew and a bake that was already there changed its cell', `${ all.displaced } of ${ all.grown }`, '0' );
	bar( all.moves > 100 && all.badMoves === 0, 'times the shelf was moved about and other than two or three bakes changed cells', `${ all.badMoves } of ${ all.moves }`, '0' );
	bar( all.shelfChanges > 200 && all.leastSettle >= 1, 'shortest time between the shelf changing and the bubble opening', `${ all.leastSettle.toFixed( 2 ) } s`, 'at least 1 s' );
	bar( all.markChecks > 5000 && all.badMarks === 0, 'customers for whom the cells marked on the shelf were not exactly the ones that had changed', `${ all.badMarks } of ${ all.markChecks }`, '0' );
	const restocks = NAMES.flatMap( ( name ) => logs( name ) ).filter( ( each ) => each.restock );
	const tricky = restocks.filter( ( each ) => Object.keys( each.twists ).some( ( key ) => key !== 'gentle' && each.twists[ key ] ) ).length;
	const long = restocks.filter( ( each ) => each.shown !== Math.max( ORDER.first, each.going - 1 ) ).length;
	bar( restocks.length > 200 && tricky === 0 && long === 0, 'customers who found the shelf changed and had a twist, or an order not one shorter than the going length', `${ tricky } and ${ long } of ${ restocks.length }`, '0' );
}

console.log( '\n4. The first three customers are very easy' );
{
	let hard = 0;
	let count = 0;
	let least = Infinity;
	let wait = Infinity;
	for ( const name of NAMES ) {
		for ( const run of runs[ name ] ) {
			for ( const each of run.log.filter( ( line ) => line.index < 3 ) ) {
				count++;
				const twisted = Object.keys( each.twists ).some( ( key ) => key !== 'gentle' && each.twists[ key ] );
				hard += each.shown !== 3 || each.length !== 3 || twisted || each.shelf !== STARTERS ? 1 : 0;
				least = Math.min( least, each.view );
				wait = Math.min( wait, each.patience );
			}
		}
	}
	bar( count > 0 && hard === 0, 'of the first three, those with a twist, more or fewer than three bakes, or a changed shelf', `${ hard } of ${ count }`, '0' );
	bar( least >= 3 && wait >= 10, 'their shortest look and shortest wait', `${ least.toFixed( 1 ) } s and ${ wait.toFixed( 1 ) } s`, 'at least 3 s and 10 s' );
	const first = runs.average.map( ( run ) => run.log.filter( ( line ) => line.index < 3 && line.right ).length );
	bar( mean( first ) >= 2.85, 'how many of the first three an average player gets right', mean( first ).toFixed( 2 ), 'at least 2.85 of 3' );
	// A player's first shifts: nothing is tapped, three boxes go unfilled, and no heart is lost for them.
	let spared = 0;
	let taken = 0;
	let after = 0;
	for ( let seed = 1; seed <= 60; seed++ ) {
		const run = play( 'never', seed, null, true );
		spared += run.log.filter( ( each ) => each.index < 3 && ! each.right && each.hearts === SHIFT.hearts ).length;
		taken += run.log.filter( ( each ) => each.index < 3 ).length;
		after += run.log.length === 3 + SHIFT.hearts && run.ended === 'hearts' ? 1 : 0;
	}
	bar( taken === 180 && spared === taken && after === 60, 'coached shifts: wrong boxes among the first three that cost no heart, and shifts that then cost one each as usual', `${ spared } of ${ taken }, and ${ after } of 60`, 'all, and all' );
}

console.log( '\n5. Each twist is met alone first' );
{
	const TWISTS = [ 'hurry', 'change', 'reverse', 'no', 'usual' ];
	// The regular's first visit is news as well: it has a line of its own.
	const NEWS = [ ...TWISTS, 'regular' ];
	let paired = 0;
	let crowded = 0;
	let shifts = 0;
	let metAll = 0;
	let metFour = 0;
	const firstAt = Object.fromEntries( TWISTS.map( ( name ) => [ name, [] ] ) );
	for ( const run of runs.perfect ) {
		const met = {};
		shifts++;
		run.log.forEach( ( each, place ) => {
			const names = TWISTS.filter( ( name ) => each.twists[ name ] );
			if ( names.length > 1 && names.some( ( name ) => ! met[ name ] ) ) {
				paired++;
			}
			if ( names.length > 1 && each.index < FREE ) {
				paired++;
			}
			for ( const name of NEWS.filter( ( each ) => run.log[ place ].twists[ each ] ) ) {
				if ( ! met[ name ] ) {
					met[ name ] = true;
					firstAt[ name ]?.push( each.at );
					// The customer after a first showing asks for nothing tricky.
					const next = run.log[ place + 1 ];
					if ( next && NEWS.some( ( other ) => next.twists[ other ] ) ) {
						crowded++;
					}
				}
			}
		} );
		if ( run.ended === 'closed' ) {
			metAll += TWISTS.every( ( name ) => met[ name ] ) ? 1 : 0;
			metFour += TWISTS.filter( ( name ) => met[ name ] ).length >= 4 ? 1 : 0;
		}
	}
	bar( paired === 0, 'twists met in a pair before they were met alone', paired, '0' );
	bar( crowded === 0, 'first showings followed straight away by another twist', crowded, '0' );
	bar( metAll === whole( 'perfect' ).length && metFour === whole( 'perfect' ).length && metAll > 0, 'whole shifts that met all five twists', `${ metAll } of ${ whole( 'perfect' ).length }`, 'all' );
	console.log( `   first met, median: ${ TWISTS.map( ( name ) => `${ name } ${ median( firstAt[ name ] ).toFixed( 0 ) } s` ).join( ', ' ) }` );
	const long = [ 'hurry', 'change', 'reverse', 'no', 'regular', 'usual', 'hurryReverse', 'hurryNo', 'expand', 'shuffle' ].filter( ( name ) => ! LINES[ name ] || LINES[ name ].length > GLANCE );
	bar( long.length === 0, 'twists and shelf changes with no line of words, or one too long to read at a glance', long.join( ', ' ) || 'none', `none: each has a line of ${ GLANCE } letters or fewer` );
}

console.log( '\n6. The regular' );
{
	let visits = 0;
	let returns = 0;
	let far = 0;
	let late = 0;
	let unlike = 0;
	let twisted = 0;
	let least = Infinity;
	let longest = 0;
	for ( const name of [ 'perfect', 'average', 'sloppy' ] ) {
		for ( const run of runs[ name ] ) {
			let last = null;
			let firstReturn = true;
			for ( const each of run.log ) {
				if ( each.twists.regular ) {
					visits++;
					least = Math.min( least, each.view );
					unlike += each.shown !== ORDER.usual || each.length !== ORDER.usual ? 1 : 0;
					twisted += Object.keys( each.twists ).some( ( key ) => key !== 'regular' && each.twists[ key ] ) ? 1 : 0;
					last = each;
				} else if ( each.twists.usual ) {
					returns++;
					if ( ! last ) {
						far++;
						continue;
					}
					const between = each.index - last.index;
					if ( firstReturn ) {
						const seconds = each.startedAt - last.at;
						longest = Math.max( longest, seconds );
						far += between > RETURN ? 1 : 0;
						late += seconds > 45 ? 1 : 0;
						firstReturn = false;
					} else {
						far += between > AGAIN[ 1 ] ? 1 : 0;
					}
					unlike += each.length !== ORDER.usual ? 1 : 0;
					last = each;
				}
			}
		}
	}
	bar( visits > 100 && least >= 3 && unlike === 0 && twisted === 0, 'the first visit', `${ visits } seen, shortest look ${ least.toFixed( 1 ) } s, ${ unlike } not three bakes, ${ twisted } with another twist`, 'at least 3 s, always three bakes, never another twist' );
	bar( returns > 100 && far === 0, 'returns that came too many customers later', `${ far } of ${ returns }`, `0: the first within ${ RETURN } customers, later ones within ${ AGAIN[ 1 ] }` );
	const most = Math.max( ...NAMES.flatMap( ( name ) => runs[ name ].map( ( run ) => run.log.filter( ( each ) => each.twists.usual ).length ) ) );
	bar( most <= USUALS && most > 0, 'most times the regular asked for the usual in one shift', most, `at most ${ USUALS }` );
	bar( late === 0, 'longest wait between the first visit and the return', `${ longest.toFixed( 0 ) } s`, 'at most 45 s' );
}

console.log( '\n7. Every bubble can be read' );
{
	bar( all.leastLook >= 0.4, 'shortest look at each pastry', `${ all.leastLook.toFixed( 2 ) } s`, 'at least 0.4 s' );
	bar( all.leastHurried >= 0.25, 'and for someone in a hurry', `${ all.leastHurried.toFixed( 2 ) } s`, 'at least 0.25 s' );
	bar( all.swaps > 100 && all.leastAfter >= 1 && all.leastBefore >= 0.8, 'a change in the bubble', `${ all.swaps } seen; shown at least ${ all.leastBefore.toFixed( 2 ) } s before it and ${ all.leastAfter.toFixed( 2 ) } s after`, 'at least 0.8 s before and 1 s after' );
}

console.log( '\n8. A shift is about three minutes' );
{
	const times = [ 'perfect', 'sharp', 'average', 'slow' ].flatMap( ( name ) => whole( name ).map( ( run ) => run.time ) );
	const counts = whole( 'average' ).map( ( run ) => run.log.length );
	bar( times.length > 0 && Math.min( ...times ) >= 165 && Math.max( ...times ) <= 195, 'whole shifts ran for', `${ Math.min( ...times ).toFixed( 0 ) } to ${ Math.max( ...times ).toFixed( 0 ) } s, median ${ median( times ).toFixed( 0 ) } s`, '165 to 195 s' );
	bar( counts.length > 0 && Math.min( ...counts ) >= 12 && Math.max( ...counts ) <= 28, 'customers in a whole shift by an average player', `${ Math.min( ...counts ) } to ${ Math.max( ...counts ) }, median ${ median( counts ) }`, '12 to 28' );
}

console.log( '\n9. It gets harder' );
{
	for ( const name of [ 'perfect', 'sharp' ] ) {
		const lines = whole( name ).flatMap( ( run ) => run.log.filter( ( each ) => ! each.twists.usual && ! each.twists.regular ) );
		const third = ( from, to ) => lines.filter( ( each ) => each.at >= SHIFT.lastCall * from && each.at < SHIFT.lastCall * to + ( to === 1 ? 60 : 0 ) );
		const start = third( 0, 1 / 3 );
		const end = third( 2 / 3, 1 );
		const plain = ( list ) => list.filter( ( each ) => ! each.twists.hurry && ! each.twists.change && ! each.twists.gentle );
		const twists = ( list ) => list.filter( ( each ) => [ 'hurry', 'change', 'reverse', 'no' ].some( ( key ) => each.twists[ key ] ) ).length / ( list.length || 1 );
		const length = [ mean( start.map( ( each ) => each.shown ) ), mean( end.map( ( each ) => each.shown ) ) ];
		const look = [ mean( plain( start ).map( ( each ) => each.view / each.shown ) ), mean( plain( end ).map( ( each ) => each.view / each.shown ) ) ];
		const wait = [ mean( plain( start ).map( ( each ) => each.patience / each.length ) ), mean( plain( end ).map( ( each ) => each.patience / each.length ) ) ];
		bar( length[ 1 ] >= length[ 0 ] + 2, `${ name }: bakes in an order, first third and last`, `${ length[ 0 ].toFixed( 1 ) } and ${ length[ 1 ].toFixed( 1 ) }`, 'at least 2 more' );
		bar( look[ 1 ] <= look[ 0 ] * 0.8, `${ name }: seconds to look at each, first third and last`, `${ look[ 0 ].toFixed( 2 ) } and ${ look[ 1 ].toFixed( 2 ) }`, 'at least a fifth less' );
		bar( wait[ 1 ] <= wait[ 0 ] * 0.8, `${ name }: seconds of patience for each, first third and last`, `${ wait[ 0 ].toFixed( 2 ) } and ${ wait[ 1 ].toFixed( 2 ) }`, 'at least a fifth less' );
		bar( twists( end ) >= twists( start ) + 0.2, `${ name }: share of customers with a twist, first third and last`, `${ percent( twists( start ) ) } and ${ percent( twists( end ) ) }`, 'at least 20 points more' );
	}
	const top = whole( 'perfect' ).filter( ( run ) => run.longest >= ORDER.most ).length;
	bar( top >= whole( 'perfect' ).length * 0.9, 'whole shifts where a player who forgets nothing reached the longest order', `${ top } of ${ whole( 'perfect' ).length }`, 'at least 90%' );
}

console.log( '\n10. Players come out apart' );
const table = {};
{
	for ( const name of NAMES ) {
		const list = runs[ name ];
		table[ name ] = {
			closed: list.filter( ( run ) => run.ended === 'closed' ).length / list.length,
			time: median( list.map( ( run ) => run.time ) ),
			tips: median( list.map( ( run ) => run.tips ) ),
			lost: mean( list.map( ( run ) => SHIFT.hearts - run.hearts ) ),
			missed: mean( list.map( ( run ) => run.missed ) ),
			mended: mean( list.map( ( run ) => run.mended ) ),
			longest: median( list.map( ( run ) => run.longest ) ),
			right: mean( list.map( ( run ) => run.log.filter( ( each ) => each.right ).length / ( run.log.length || 1 ) ) ),
			customers: median( list.map( ( run ) => run.log.length ) ),
			late: mean( list.map( ( run ) => run.log.filter( ( each ) => each.late ).length ) ),
		};
	}
	console.log( '   player     saw closing   median time   median tips   hearts down   misses   mended   longest   right   customers   too slow' );
	for ( const name of NAMES ) {
		const row = table[ name ];
		console.log( `   ${ name.padEnd( 10 ) } ${ percent( row.closed ).padStart( 10 ) }   ${ `${ row.time.toFixed( 0 ) } s`.padStart( 11 ) }   ${ String( row.tips ).padStart( 11 ) }   ${ row.lost.toFixed( 2 ).padStart( 11 ) }   ${ row.missed.toFixed( 2 ).padStart( 6 ) }   ${ row.mended.toFixed( 2 ).padStart( 6 ) }   ${ String( row.longest ).padStart( 7 ) }   ${ percent( row.right ).padStart( 5 ) }   ${ String( row.customers ).padStart( 9 ) }   ${ row.late.toFixed( 2 ).padStart( 8 ) }` );
	}
	// How often each player runs out of hearts, on an ordinary shift and on a first one, where the first three forgive.
	const first = Object.fromEntries( [ 'sloppy', 'average', 'sharp' ].map( ( name ) => {
		let out = 0;
		for ( let seed = 1; seed <= SHIFTS; seed++ ) {
			out += play( name, seed, null, true ).ended === 'hearts' ? 1 : 0;
		}
		return [ name, out / SHIFTS ];
	} ) );
	console.log( `   ran out of hearts: ${ NAMES.map( ( name ) => `${ name } ${ percent( 1 - table[ name ].closed ) }` ).join( ', ' ) }` );
	console.log( `   ran out of hearts on a coached first shift: ${ Object.entries( first ).map( ( [ name, share ] ) => `${ name } ${ percent( share ) }` ).join( ', ' ) }` );
	console.log( `   shifts that ended with every heart: ${ NAMES.map( ( name ) => `${ name } ${ percent( runs[ name ].filter( ( run ) => run.hearts === SHIFT.hearts ).length / SHIFTS ) }` ).join( ', ' ) }; that never lost one: ${ NAMES.map( ( name ) => `${ name } ${ percent( runs[ name ].filter( ( run ) => run.missed === 0 ).length / SHIFTS ) }` ).join( ', ' ) }` );
	const { never, sloppy, average, sharp } = table;
	bar( never.closed === 0 && Math.max( ...runs.never.map( ( run ) => run.time ) ) <= 75 && never.tips === 0, 'never tapping', `saw closing ${ percent( never.closed ) }, over by ${ Math.max( ...runs.never.map( ( run ) => run.time ) ).toFixed( 0 ) } s, tips ${ never.tips }`, 'never sees closing, over inside 75 s, no tips' );
	bar( sloppy.closed <= 0.5 && sloppy.lost >= 2, 'a weak memory loses hearts', `saw closing ${ percent( sloppy.closed ) }, ${ sloppy.lost.toFixed( 2 ) } hearts lost`, 'sees closing at most half the time, 2 hearts or more lost' );
	bar( sloppy.time >= 90, 'but lasts a while', `median ${ sloppy.time.toFixed( 0 ) } s`, 'at least 90 s' );
	bar( average.closed >= 0.7, 'an average memory usually sees closing', percent( average.closed ), 'at least 70%' );
	bar( average.lost >= 0.8 && average.lost <= 2.5, 'and is kept at the edge of what it can hold', `${ average.lost.toFixed( 2 ) } hearts lost`, '0.8 to 2.5' );
	bar( sharp.closed >= 0.95, 'a sharp memory nearly always does', percent( sharp.closed ), 'at least 95%' );
	bar( sharp.tips >= average.tips * 1.5 && average.tips >= sloppy.tips * 1.5 && sloppy.tips > 0, 'median tips: sloppy, average, sharp', `${ sloppy.tips }, ${ average.tips }, ${ sharp.tips }`, 'each at least half as much again as the last' );
	bar( sharp.longest > average.longest && average.longest > sloppy.longest, 'median longest order: sloppy, average, sharp', `${ sloppy.longest }, ${ average.longest }, ${ sharp.longest }`, 'each longer than the last' );
	// A miss makes the next order shorter: without that a weak memory is shown the door.
	const after = logs( 'sloppy' ).filter( ( each, place, list ) => place > 0 && list[ place - 1 ].index === each.index - 1 && ! list[ place - 1 ].right && ! each.twists.usual && ! each.twists.regular );
	const before = logs( 'sloppy' ).filter( ( each, place, list ) => place + 1 < list.length && list[ place + 1 ].index === each.index + 1 && ! each.right && ! each.twists.usual && ! each.twists.regular );
	bar( mean( after.map( ( each ) => each.shown ) ) <= mean( before.map( ( each ) => each.shown ) ) - 0.5, 'bakes in the order missed, and in the one after it', `${ mean( before.map( ( each ) => each.shown ) ).toFixed( 2 ) } and ${ mean( after.map( ( each ) => each.shown ) ).toFixed( 2 ) }`, 'at least half a bake fewer' );
}

console.log( '\n11. Speed pays, and so does a streak' );
{
	const quick = table.perfect.tips;
	const slow = table.slow.tips;
	bar( table.slow.closed === 1 && table.slow.lost === 0, 'slow hands that are always right', `saw closing ${ percent( table.slow.closed ) }, ${ table.slow.lost.toFixed( 2 ) } hearts lost, ${ table.slow.late.toFixed( 2 ) } too slow`, 'always see closing, no hearts lost: patience allows 1.1 s a tap' );
	bar( quick >= slow * 1.25, 'median tips, quick hands and slow, both always right', `${ quick } and ${ slow }`, 'quick at least a quarter more' );
	// Added after measuring: quick hands also serve more customers, so the bar above passes even when speed earns nothing. This one counts the same pastries.
	const each = ( name ) => mean( runs[ name ].flatMap( ( run ) => run.log.filter( ( line ) => line.right && ! line.twists.usual && line.index >= 12 ).map( ( line ) => line.tip / line.length ) ) );
	bar( each( 'perfect' ) >= each( 'slow' ) * 1.25, 'tips for each pastry from the twelfth customer on, quick hands and slow', `${ each( 'perfect' ).toFixed( 1 ) } and ${ each( 'slow' ).toFixed( 1 ) }`, 'quick at least a quarter more' );
	const top = STREAK.step * 3;
	bar( tipFor( 5, 1, 0 ) === tipFor( 5, 0, 0 ) * 2 && tipFor( 5, 0.5, top ) >= tipFor( 5, 0.5, 0 ) * 3, 'a box handed over at once, and one after nine right in a row', `${ tipFor( 5, 1, 0 ) } against ${ tipFor( 5, 0, 0 ) }; ${ tipFor( 5, 0.5, top ) } against ${ tipFor( 5, 0.5, 0 ) }`, 'twice, and at least 3 times' );
	// The customer after a miss: the multiplier is one step down from where it was, and no further.
	let steps = 0;
	let off = 0;
	let high = 0;
	for ( const name of [ 'sloppy', 'average', 'sharp' ] ) {
		for ( const run of runs[ name ] ) {
			run.log.forEach( ( each, place ) => {
				const before = run.log[ place - 1 ];
				if ( before && ! before.right ) {
					steps++;
					off += each.times === Math.max( 1, before.times - 1 ) ? 0 : 1;
					high += before.times >= 3 ? 1 : 0;
				}
			} );
		}
	}
	bar( steps > 200 && high > 20 && off === 0, 'customers after a miss whose multiplier was not exactly one step down', `${ off } of ${ steps }, ${ high } of them from three times or more`, '0' );
	// Two twists at once are worth more than a plain order of the going length.
	let cheaper = 0;
	let tried = 0;
	for ( let going = ORDER.first; going <= ORDER.most; going++ ) {
		for ( const left of [ 0, 0.5, 1 ] ) {
			for ( const twists of [ { hurry: true, reverse: true }, { hurry: true, no: true } ] ) {
				tried++;
				const boxed = twists.reverse ? Math.max( ORDER.first, going - ORDER.kid ) : going - 1;
				cheaper += tipFor( boxed, left, 0, twists ) > tipFor( going, left, 0, {} ) ? 0 : 1;
			}
		}
	}
	bar( cheaper === 0, 'pairs of twists that pay no more than a plain order of the going length, at the same speed', `${ cheaper } of ${ tried }`, '0' );
	// Every shift is dealt the same pairs: the same number, at the same customers, whatever the seed.
	const places = new Set();
	const counts = new Set();
	let dealt = 0;
	for ( const name of NAMES ) {
		for ( const run of runs[ name ] ) {
			run.log.filter( ( each ) => isPair( each.twists ) ).forEach( ( each ) => places.add( each.index ) );
			if ( run.log.length > PAIRS_AT[ 0 ] + PAIRS ) {
				dealt++;
				counts.add( run.log.filter( ( each ) => isPair( each.twists ) ).length );
			}
		}
	}
	const where = [ ...places ].sort( ( a, b ) => a - b );
	bar( dealt > 300 && counts.size === 1 && counts.has( PAIRS ) && where.join() === Array.from( { length: PAIRS }, ( unused, place ) => PAIRS_AT[ 0 ] + place ).join(), 'pairs of twists in a shift that gets as far as them all, and which customers they are', `${ [ ...counts ].sort().join( ' or ' ) } in each of ${ dealt } shifts, at customers ${ where.map( ( index ) => index + 1 ).join( ', ' ) }`, `${ PAIRS } in every one, always customers ${ PAIRS_AT[ 0 ] + 1 } to ${ PAIRS_AT[ 0 ] + PAIRS }` );
	for ( const name of [ 'perfect', 'sharp', 'average' ] ) {
		const seenAll = whole( name ).filter( ( run ) => run.log.filter( ( each ) => isPair( each.twists ) ).length === PAIRS ).length;
		console.log( `   whole shifts by ${ name } that got as far as all ${ PAIRS }: ${ seenAll } of ${ whole( name ).length }` );
	}
	// One twist handled is worth something too: a quarter more for a hurry or a change of mind.
	let flat = 0;
	for ( let length = ORDER.first; length <= ORDER.most; length++ ) {
		for ( const twists of [ { hurry: true }, { change: true } ] ) {
			flat += tipFor( length, 0.5, 0, twists ) >= tipFor( length, 0.5, 0, {} ) * 1.2 && tipFor( length, 0.5, 0, twists ) < tipFor( length, 0.5, 0, { hurry: true, no: true } ) ? 0 : 1;
		}
		flat += tipFor( length, 0.5, 0, { reverse: true } ) === tipFor( length, 0.5, 0, {} ) && tipFor( length, 0.5, 0, { no: true } ) === tipFor( length, 0.5, 0, {} ) ? 0 : 1;
	}
	bar( flat === 0, 'lengths at which a hurry or a change of mind does not pay about a quarter more than a plain order, and less than a pair', flat, '0' );
	const paid = [ 'perfect', 'sharp' ].flatMap( ( name ) => logs( name ) ).filter( ( each ) => each.right && each.going >= 5 );
	const worth = ( list ) => mean( list.map( ( each ) => each.tip / each.times ) );
	const pairs = paid.filter( ( each ) => isPair( each.twists ) );
	const plain = paid.filter( ( each ) => ! Object.keys( each.twists ).some( ( key ) => each.twists[ key ] ) && ! each.restock );
	bar( pairs.length > 100 && worth( pairs ) >= worth( plain ) * 1.2, 'tips before the multiplier, pairs of twists and plain orders, once orders are five long', `${ worth( pairs ).toFixed( 0 ) } and ${ worth( plain ).toFixed( 0 ) } (${ pairs.length } and ${ plain.length } orders)`, 'pairs at least a fifth more' );
	const topped = whole( 'perfect' ).filter( ( run ) => streakTimes( run.streak ) >= 4 ).length;
	bar( topped === whole( 'perfect' ).length, 'whole shifts where a player who forgets nothing reached four times', `${ topped } of ${ whole( 'perfect' ).length }`, 'all' );
}

console.log( '\n12. Each twist is what costs the heart' );
{
	const literal = logs( 'literal' );
	const of = ( list, test ) => list.filter( test );
	const tricky = of( literal, ( each ) => each.twists.change || each.twists.reverse || each.twists.no );
	const straight = of( literal, ( each ) => ! each.twists.change && ! each.twists.reverse && ! each.twists.no && ! each.twists.usual );
	// A backwards order that reads the same both ways cannot be told from one boxed forwards.
	bar( tricky.length > 100 && of( tricky, ( each ) => each.right ).length <= tricky.length * 0.02, 'changed, backwards and crossed orders got right by boxing what the bubble first said', `${ of( tricky, ( each ) => each.right ).length } of ${ tricky.length }`, 'at most 2%' );
	bar( straight.length > 100 && of( straight, ( each ) => ! each.right ).length === 0, 'plain and hurried orders it got wrong', `${ of( straight, ( each ) => ! each.right ).length } of ${ straight.length }`, '0' );
	const goldfish = logs( 'goldfish' );
	const usual = of( goldfish, ( each ) => each.twists.usual );
	const rest = of( goldfish, ( each ) => ! each.twists.usual );
	bar( usual.length > 100 && of( usual, ( each ) => each.right ).length <= usual.length * 0.05, '"the usual" got right by a player who forgets the regular', `${ of( usual, ( each ) => each.right ).length } of ${ usual.length }`, 'at most 5%' );
	bar( of( rest, ( each ) => ! each.right ).length === 0, 'and everything else it got wrong', `${ of( rest, ( each ) => ! each.right ).length } of ${ rest.length }`, '0' );
	// The peak: in a hurry, backwards, six in the bubble.
	for ( const name of [ 'average', 'sharp' ] ) {
		const peak = logs( name ).filter( ( each ) => each.twists.hurry && each.twists.reverse && each.shown === 6 );
		console.log( `   in a hurry and backwards with six in the bubble, ${ name }: ${ peak.filter( ( each ) => each.right ).length } right of ${ peak.length }, shown for ${ peak.length ? mean( peak.map( ( each ) => each.view ) ).toFixed( 1 ) : 0 } s` );
	}
	const kept = logs( 'average' ).filter( ( each ) => each.twists.usual );
	bar( kept.length > 100 && of( kept, ( each ) => each.right ).length >= kept.length * 0.7, '"the usual" got right by an average player', `${ percent( of( kept, ( each ) => each.right ).length / ( kept.length || 1 ) ) } of ${ kept.length }`, 'at least 70%' );
}

console.log( '\n13. Nothing throws and nothing sticks, whatever is tapped' );
{
	let threw = 0;
	let stuck = 0;
	let over = 0;
	let odd = 0;
	for ( let seed = 1; seed <= 100; seed++ ) {
		const random = rng( seed * 977 );
		try {
			const run = createRun( { seed, sabotage } );
			let guard = 0;
			for ( ; guard < 60 * 900 && run.phase !== 'over'; guard++ ) {
				if ( random() < 0.2 ) {
					const roll = random();
					if ( roll < 0.7 ) {
						const cell = Math.floor( random() * 10 ) - 1;
						pick( run, cell );
					} else if ( roll < 0.85 ) {
						undo( run );
					} else {
						bell( run );
					}
				}
				advance( run );
				over += run.box.length > run.customer.answer.length ? 1 : 0;
				odd += run.hearts < 0 || run.hearts > SHIFT.hearts || ! Number.isInteger( run.tips ) || run.tips < 0 ? 1 : 0;
				run.events.length = 0;
			}
			stuck += run.phase === 'over' ? 0 : 1;
		} catch ( error ) {
			threw++;
			console.log( `   seed ${ seed } threw: ${ error.message }` );
		}
	}
	bar( threw === 0 && stuck === 0, 'shifts of random taps that threw, or never ended', `${ threw } and ${ stuck } of 100`, '0' );
	bar( over === 0 && odd === 0, 'steps where the box held more than was asked for, or the hearts or tips were not whole and in range', `${ over } and ${ odd }`, '0' );
}

console.log( '\n14. Sound stays low key' );
{
	if ( sabotage === 'loud' ) {
		SOUNDS.paid = [
			[ 1319, { duration: 0.1, volume: 0.05 } ],
			[ 1760, { duration: 0.1, volume: 0.05 } ],
		];
	}
	if ( sabotage === 'pile' ) {
		MIX.duck = false;
	}
	if ( sabotage === 'meek' ) {
		MIX.first = [];
	}
	if ( sabotage === 'same' ) {
		NOTES[ 3 ] = NOTES[ 2 ];
	}
	if ( sabotage === 'low' ) {
		NOTES.forEach( ( frequency, id ) => ( NOTES[ id ] = frequency / 4 ) );
	}
	if ( sabotage === 'drone' ) {
		SOUNDS.bell[ 0 ][ 1 ].duration = 3;
	}
	if ( sabotage === 'square' ) {
		SOUNDS.bell[ 0 ][ 1 ].wave = 'square';
	}
	// Every sound the game can make, as lists of notes: the table, each bake going in the box, and tunes of every length.
	const longest = Array.from( { length: ORDER.most }, ( unused, place ) => place % PASTRIES.length );
	const made = {
		...SOUNDS,
		...Object.fromEntries( PASTRIES.map( ( name, id ) => [ `pick ${ name }`, pickNotes( id ) ] ) ),
		'swap': swapNotes( 5 ),
		'tune of 3': melody( longest.slice( 0, 3 ) ),
		'tune of 7': melody( longest ),
		'hurried tune of 7': melody( longest, true ),
	};
	const names = Object.keys( made );
	const first = ( name ) => name.startsWith( 'pick ' ) && MIX.first.includes( 'pick' );
	const alone = names.map( ( name ) => [ peak( made[ name ] ), name ] ).sort( ( a, b ) => b[ 0 ] - a[ 0 ] )[ 0 ];
	bar( alone[ 0 ] <= MIX.limit + 1e-9, 'loudest single sound, all its notes added up', `${ alone[ 0 ].toFixed( 3 ) } (${ alone[ 1 ] })`, `at most ${ MIX.limit }` );

	let worst = [ 0, '' ];
	// The least of itself a pastry's note is ever played at: 0 if it is left out.
	let whole = 1;
	const heard = ( mixer, label ) => {
		const most = peak( mixer.notes );
		if ( most > worst[ 0 ] ) {
			worst = [ most, label ];
		}
	};
	const add = ( mixer, name, now ) => {
		const fitted = mixer.add( made[ name ], now, first( name ) );
		if ( name.startsWith( 'pick ' ) ) {
			whole = Math.min( whole, fitted.notes.length ? fitted.notes[ 0 ][ 1 ].volume / made[ name ][ 0 ][ 1 ].volume : 0 );
		}
		return fitted.notes.length;
	};
	for ( const one of names ) {
		for ( const two of names ) {
			for ( const apart of [ 0, 0.004, 0.01, 0.03, 0.06, 0.1, 0.2 ] ) {
				const mixer = createMixer();
				add( mixer, one, 0 );
				add( mixer, two, apart );
				heard( mixer, `${ two } ${ apart } s after ${ one }` );
			}
		}
	}
	let dice = 12345;
	const roll = () => {
		dice = ( Math.imul( dice, 1103515245 ) + 12345 ) | 0;
		return ( ( dice >>> 8 ) & 0xffff ) / 0x10000;
	};
	let dropped = 0;
	let asked = 0;
	for ( let burst = 0; burst < 300; burst++ ) {
		const mixer = createMixer();
		let now = 0;
		for ( let count = 0; count < 8; count++ ) {
			now += roll() * 0.08;
			asked++;
			// Every other sound in a burst is a pastry, as when a player is tapping an order out through it.
			dropped += add( mixer, count % 2 ? `pick ${ PASTRIES[ Math.floor( roll() * PASTRIES.length ) ] }` : names[ Math.floor( roll() * names.length ) ], now ) ? 0 : 1;
			heard( mixer, 'eight sounds inside two thirds of a second' );
		}
	}
	// A tune still playing as the player taps the whole order out as fast as fingers go.
	for ( const gap of [ 0.05, 0.09, 0.14, 0.2 ] ) {
		const mixer = createMixer();
		add( mixer, 'door', 0 );
		add( mixer, 'hurried tune of 7', 0.05 );
		for ( let tap = 0; tap < ORDER.most; tap++ ) {
			add( mixer, `pick ${ PASTRIES[ tap % PASTRIES.length ] }`, 0.2 + tap * gap );
			heard( mixer, `an order tapped out every ${ gap } s over its tune` );
		}
		add( mixer, 'bell', 0.2 + ORDER.most * gap );
		add( mixer, 'paid', 0.22 + ORDER.most * gap );
		add( mixer, 'streak', 0.22 + ORDER.most * gap );
		heard( mixer, `the bell and the till after an order tapped out every ${ gap } s` );
	}
	bar( worst[ 0 ] <= MIX.limit + 1e-9, 'loudest any sounds get when they overlap', `${ worst[ 0 ].toFixed( 3 ) } (${ worst[ 1 ] })`, `at most ${ MIX.limit }` );
	bar( whole >= 0.999, 'least of itself a pastry going in the box is ever played at, under anything', whole.toFixed( 2 ), '1: never turned down, never left out' );
	console.log( `   in bursts of eight sounds inside two thirds of a second, half of them pastries, ${ percent( dropped / asked ) } were left out to keep to the limit` );
	const waves = Object.values( made ).flat().filter( ( [ , options ] ) => ! [ 'sine', 'triangle', undefined ].includes( options.wave ) ).length;
	bar( waves === 0, 'notes that are not sine or triangle waves', waves, '0' );
	const sorted = NOTES.slice().sort( ( a, b ) => a - b );
	const closest = Math.min( ...sorted.slice( 1 ).map( ( frequency, place ) => frequency / sorted[ place ] ) );
	bar( NOTES.length === PASTRIES.length && closest >= 2 ** ( 2 / 12 ) - 1e-3, 'the closest two bakes\' notes', `${ ( Math.log2( closest ) * 12 ).toFixed( 1 ) } semitones apart, ${ NOTES.length } notes for ${ PASTRIES.length } bakes`, 'at least 2 semitones, one note each' );
	bar( sorted[ 0 ] >= 400 && sorted[ sorted.length - 1 ] <= 1400, 'the bakes\' notes run from', `${ sorted[ 0 ].toFixed( 0 ) } to ${ sorted[ sorted.length - 1 ].toFixed( 0 ) } Hz`, '400 to 1400 Hz, which a phone speaker plays' );
	const length = Math.max( ...Object.values( made ).map( ( notes ) => Math.max( ...notes.map( ( [ , { delay = 0, duration = 0.07 } ] ) => delay + duration ) ) ) );
	bar( length <= 1.6, 'the longest sound', `${ length.toFixed( 2 ) } s`, 'at most 1.6 s: seven notes of a tune at 0.2 s each' );
	// The bubble's tune: a note about every 0.2 s, quicker in a hurry, and as loud as a pastry going in the box.
	const tap = pickNotes( 0 )[ 0 ][ 1 ].volume;
	bar( TUNE.gap >= 0.18 && TUNE.gap <= 0.22 && TUNE.hurry >= 0.1 && TUNE.hurry <= TUNE.gap, 'seconds between the notes of a tune, and in a hurry', `${ TUNE.gap } and ${ TUNE.hurry }`, '0.18 to 0.22, and 0.1 up to that' );
	bar( Math.abs( TUNE.volume - tap ) < 1e-9, 'how loud a note of a tune is, and a pastry going in the box', `${ TUNE.volume } and ${ tap }`, 'the same' );
	bar( all.tunes > 5000 && all.offTune === 0, 'tunes that do not play what is to be boxed, in the order shown', `${ all.offTune } of ${ all.tunes }`, '0' );
	bar( all.kidTunes > 500 && all.spoiled === 0, 'backwards orders whose tune plays the answer, already turned round', `${ all.spoiled } of ${ all.kidTunes }`, '0' );
	bar( all.mostTune <= 1, 'the most of a bubble\'s time its tune takes', percent( all.mostTune ), 'at most all of it: the tune is over before the bubble closes' );
}

console.log( '' );
if ( failures ) {
	console.log( `FAILED: ${ failures } failures of ${ kinds.size } kinds` );
	for ( const [ kind, each ] of [ ...kinds ].sort( ( a, b ) => b[ 1 ].count - a[ 1 ].count ) ) {
		console.log( `  ${ String( each.count ).padStart( 4 ) } x  ${ kind }` );
		console.log( `          first: ${ each.first }` );
	}
	process.exit( 1 );
}
console.log( 'All checks passed.' );
