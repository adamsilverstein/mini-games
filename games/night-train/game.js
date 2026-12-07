/**
 * Night train: the shell around the line. This file owns the screens, the
 * nights of a session, the taps, the coaching and the debug hook. The rules
 * live in sim.js, the line is laid in track.js and the drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { sfx, isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, STEAM, VIEW, GEO, litWindows, streakTimes } from './rules.js';
import { pieceX } from './track.js';
import { createRun, advance, tapSide, tapJunction, nextNight, score, progress, sunrise } from './sim.js';
import { createBot, drive, PROFILES } from './bot.js';
import { createLayout } from './layout.js';
import { readTap, targets, applyTap, bindTaps } from './input.js';
import { createScene, stepScene, sceneEvent, drawScene } from './render.js';
import { sound, extras } from './audio.js';

const BEST_KEY = 'mg-night-train-best';
const TERMINUS_KEY = 'mg-night-train-terminus';
const PLAYED_KEY = 'mg-night-train-played';

// A result only goes on for a fresh tap, begun after it has been up this
// long: not a tap meant for the points that landed a moment late.
const DIALOG_GUARD = 600;
// The beat between the buffers and the result, so the crash is seen.
const CRASH_BEAT = 0.9;
// At the terminus the windows go dark one by one before the result.
const ARRIVE_BEAT = 1.8;
// Nights that are coached, line by line.
const LESSONS = 2;
// How long a line of news stays up.
const NEWS_TIME = 2;
// Every line that can show under the sky: coaching for the first nights, then news.
const LINES = {
	tap: 'Tap left or right to set the points.',
	buffers: 'A cross means buffers. Steer clear.',
	heads: 'More heads on a sign, more passengers.',
	forks: 'Some branches fork again. Set those too.',
	steam: 'Low steam. Take a coal siding.',
	whistle: 'Whistle!',
	coal: 'Steam up',
	onTime: 'On time',
	terminus: 'Terminus',
	night: ( night ) => `Night ${ night }`,
};

const elements = Object.fromEntries(
	[ 'game', 'hud', 'score', 'steam', 'streak', 'hint', 'pause', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'clatter', 'music', 'result', 'result-title', 'result-note', 'result-label', 'result-score', 'result-best', 'result-go' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);

const query = new URLSearchParams( location.search );
const DEBUG = query.get( 'debug' ) === '1';
const BOT = PROFILES[ query.get( 'bot' ) ] ? query.get( 'bot' ) : 'average';
const stillness = window.matchMedia( '(prefers-reduced-motion: reduce)' );
const still = () => stillness.matches || ( DEBUG && query.get( 'still' ) === '1' );

let palette = readPalette();
onLook( () => {
	palette = readPalette();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

const read = ( key ) => {
	try {
		return Number( localStorage.getItem( key ) ) || 0;
	} catch {
		return 0;
	}
};
const write = ( key, value ) => {
	try {
		localStorage.setItem( key, value );
	} catch {}
};

const game = {
	// title, playing, paused, crashed, arrived or result.
	mode: 'title',
	before: 'playing',
	run: null,
	scene: createScene(),
	layout: null,
	seed: 0,
	best: read( BEST_KEY ),
	terminus: read( TERMINUS_KEY ) === 1,
	played: read( PLAYED_KEY ),
	// Set once the debug hook has helped a session, so it cannot set a best.
	assisted: false,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	bot: null,
	frozen: false,
	// Seconds left of the beat before a result.
	beat: 0,
	// Windows shown lit while they go out at the terminus.
	windows: null,
	news: null,
	// What the HUD last showed, so the page is only touched when it changes.
	shown: {},
	dialogAt: 0,
	downAt: 0,
	// The night that plays itself in the picture on the title.
	demo: null,
};

const stage = createStage( elements.game, { onResize: relayout } );

/** Works out where things go, and tells the stylesheet where the sky ends. */
function relayout( sized = stage ) {
	const box = elements.game.getBoundingClientRect();
	const pixel = box.width / sized.width || 2;
	const hud = elements.hud.hidden ? 0 : elements.hud.getBoundingClientRect().height;
	game.layout = createLayout( { width: sized.width, height: sized.height, pixel, hud } );
	document.documentElement.style.setProperty( '--nt-sky', `${ Math.round( game.layout.sky * pixel ) }px` );
}
relayout();

function newDemo() {
	const seed = 1 + Math.floor( Math.random() * 1e6 );
	game.demo = { run: createRun( { seed } ), bot: createBot( 'steady', seed ), scene: createScene() };
}

/** Starts a session: night 1, nothing aboard. */
function start() {
	game.seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) || 1 : 1 + Math.floor( Math.random() * 1e9 );
	game.assisted = DEBUG && ( query.has( 'seed' ) || game.autoplay || query.has( 'night' ) );
	const night = DEBUG ? Math.max( 1, Math.round( Number( query.get( 'night' ) ) || 1 ) ) : 1;
	begin( createRun( { seed: game.seed, night } ) );
	game.played++;
	write( PLAYED_KEY, game.played );
	sfx.confirm();
}

/** Puts a night on the screen. */
function begin( run ) {
	Object.assign( game, { run, scene: createScene(), mode: 'playing', beat: 0, windows: null, news: null, shown: {} } );
	game.bot = createBot( BOT, game.seed + run.night );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	relayout();
	document.activeElement?.blur?.();
	if ( run.night > 1 ) {
		tell( LINES.night( run.night ) );
	}
}

/** A line of news under the sky for a moment. */
function tell( text, seconds = NEWS_TIME ) {
	game.news = { text, left: seconds };
}

/** The line of coaching for where the first nights have got to. */
function coach() {
	const { run } = game;
	if ( game.played > LESSONS || run.night > 1 || game.autoplay ) {
		return '';
	}
	const roots = run.track.junctions.filter( ( junction ) => junction.root );
	if ( ! roots[ 0 ].passed ) {
		return LINES.tap;
	}
	if ( ! roots[ 1 ].passed ) {
		return LINES.buffers;
	}
	if ( ! roots[ 2 ].passed ) {
		return LINES.forks;
	}
	if ( ! roots[ 3 ].passed ) {
		return LINES.heads;
	}
	return '';
}

function readEvents() {
	const { run, scene } = game;
	for ( const event of run.events ) {
		sceneEvent( scene, event, still() );
		switch ( event.type ) {
			case 'switch':
				sound.clunk();
				break;
			case 'held':
				sound.held();
				break;
			case 'board':
				sound.board();
				break;
			case 'streak':
				sound.streak();
				break;
			case 'cool':
				sound.cool();
				break;
			case 'whistle':
				sound.whistle();
				tell( LINES.whistle );
				break;
			case 'coal':
				sound.coal();
				tell( LINES.coal );
				break;
			case 'crash':
				sound.crash();
				game.mode = 'crashed';
				game.beat = CRASH_BEAT;
				break;
			case 'arrive':
				sound.arrive();
				game.mode = 'arrived';
				game.beat = ARRIVE_BEAT;
				game.windows = litWindows( run.passengers );
				tell( event.onTime ? LINES.onTime : LINES.terminus, ARRIVE_BEAT );
				break;
		}
	}
	run.events.length = 0;
}

function update( step ) {
	if ( game.mode === 'title' ) {
		// The picture on the title is a night playing itself.
		const demo = game.demo;
		if ( ! demo || ( demo.run.phase !== 'run' && demo.run.phase !== 'arriving' ) ) {
			newDemo();
			return;
		}
		drive( demo.bot, demo.run );
		advance( demo.run );
		demo.run.events.forEach( ( event ) => sceneEvent( demo.scene, event, still() ) );
		demo.run.events.length = 0;
		stepScene( demo.scene, demo.run, step, still() );
		return;
	}
	if ( game.frozen || ! game.run ) {
		return;
	}
	const { run, scene } = game;
	if ( game.news ) {
		game.news.left -= step;
		if ( game.news.left <= 0 ) {
			game.news = null;
		}
	}
	if ( game.mode === 'playing' ) {
		if ( game.autoplay ) {
			drive( game.bot, run );
		}
		const steam = run.steam;
		advance( run );
		extras.tick( run.speed * step, true );
		if ( steam >= STEAM.low && run.steam < STEAM.low && game.played <= LESSONS + 2 ) {
			tell( LINES.steam, 3 );
		}
		readEvents();
		stepScene( scene, run, step, still(), game.layout.ahead );
	} else if ( game.mode === 'crashed' || game.mode === 'arrived' ) {
		stepScene( scene, run, step, still(), game.layout.ahead );
		game.beat -= step;
		if ( game.mode === 'arrived' ) {
			// Everyone gets off: the windows go dark from the back of the train.
			game.windows = Math.round( litWindows( run.passengers ) * Math.max( 0, ( game.beat - 0.4 ) / ( ARRIVE_BEAT - 0.4 ) ) );
		}
		if ( game.beat <= 0 ) {
			showResult();
		}
	}
}

function showHud() {
	const { run, shown } = game;
	const total = score( run );
	if ( shown.score !== total ) {
		shown.score = total;
		elements.score.textContent = total;
	}
	const steam = Math.round( run.steam * 20 ) / 20;
	if ( shown.steam !== steam ) {
		shown.steam = steam;
		elements.steam.style.setProperty( '--value', steam );
		elements.steam.setAttribute( 'aria-valuenow', Math.round( steam * 100 ) );
		elements.steam.classList.toggle( 'mg-meter--low', run.steam < STEAM.low );
	}
	const times = streakTimes( run.streak );
	if ( shown.times !== times ) {
		elements.streak.hidden = times < 2;
		elements.streak.textContent = `x${ times }`;
		elements.streak.classList.toggle( 'is-new', times > ( shown.times || 1 ) );
		shown.times = times;
	}
	const hint = game.mode === 'result' ? '' : game.news?.text || coach();
	if ( shown.hint !== hint ) {
		shown.hint = hint;
		elements.hint.textContent = hint;
		elements.hint.hidden = ! hint;
	}
}

function render( time ) {
	const { ctx } = stage;
	if ( game.mode === 'title' ) {
		// Night sky, with the picture in the room the title keeps for it.
		ctx.fillStyle = palette.void;
		ctx.fillRect( 0, 0, stage.width, stage.height );
		for ( let index = 0; index < ( stage.width * stage.height ) / 420; index++ ) {
			ctx.fillStyle = index % 4 ? palette.haze : palette.mist;
			ctx.fillRect( ( index * 73 ) % stage.width, ( index * 151 ) % stage.height, 1, 1 );
		}
		const zone = stage.rect( elements[ 'title-art' ] );
		if ( game.demo && zone.height > 30 ) {
			const layout = createLayout( { width: zone.width, height: zone.height, pixel: game.layout.pixel, headFromBottom: Math.min( 84, Math.round( zone.height * 0.55 ) ) } );
			ctx.save();
			ctx.beginPath();
			ctx.rect( zone.x, zone.y, zone.width, zone.height );
			ctx.clip();
			ctx.translate( zone.x, zone.y );
			drawScene( ctx, { run: game.demo.run, layout, palette, scene: game.demo.scene, time, still: still(), bare: true } );
			ctx.restore();
			ctx.fillStyle = palette.haze;
			ctx.fillRect( zone.x, zone.y, zone.width, 1 );
			ctx.fillRect( zone.x, zone.y + zone.height - 1, zone.width, 1 );
		}
		return;
	}
	drawScene( ctx, { run: game.run, layout: game.layout, palette, scene: game.scene, time, still: still(), windows: game.windows } );
	showHud();
}

const loop = createLoop( { update, render, step: STEP } );

function saveBest() {
	const total = score( game.run );
	const previous = game.best;
	if ( ! game.assisted && total > game.best ) {
		game.best = total;
		write( BEST_KEY, total );
	}
	return total > previous && ! game.assisted;
}

/** Sets the result's line of words, with its numbers in the face for numbers. */
function note( text ) {
	elements[ 'result-note' ].replaceChildren(
		...text.split( /(\d+%?)/ ).map( ( part ) => {
			if ( ! /^\d/.test( part ) ) {
				return part;
			}
			const number = document.createElement( 'span' );
			number.className = 'mg-num';
			number.textContent = part;
			return number;
		} )
	);
}

function showResult() {
	const { run } = game;
	const total = score( run );
	const arrived = run.phase === 'arrived';
	if ( arrived && ! game.assisted && ! game.terminus ) {
		game.terminus = true;
		write( TERMINUS_KEY, 1 );
	}
	const beaten = saveBest();
	game.mode = 'result';
	if ( arrived ) {
		elements[ 'result-title' ].textContent = run.night > 1 ? `Night ${ run.night } done` : 'Terminus';
		note( run.onTime ? `In before sunrise. ${ run.bonus } more made their connection.` : 'The sun was up first. No bonus tonight.' );
		elements[ 'result-label' ].textContent = 'Delivered';
		elements[ 'result-go' ].textContent = 'Next night';
	} else {
		const share = Math.round( progress( run ) * 100 );
		elements[ 'result-title' ].textContent = beaten ? 'New best' : 'End of the line';
		note( run.night > 1 ? `Buffers on night ${ run.night }, ${ share }% of the way to the sea.` : `Buffers, ${ share }% of the way to the sea.` );
		elements[ 'result-label' ].textContent = 'Passengers';
		elements[ 'result-go' ].textContent = 'Play again';
	}
	elements[ 'result-score' ].textContent = total;
	elements[ 'result-best' ].textContent = Math.max( game.best, 0 );
	game.dialogAt = performance.now();
	elements.result.showModal();
	if ( ! arrived ) {
		( beaten ? sound.best : sound.over )();
	}
}

function pause() {
	if ( game.mode !== 'playing' && game.mode !== 'crashed' && game.mode !== 'arrived' ) {
		return;
	}
	game.before = game.mode;
	game.mode = 'paused';
	elements.paused.showModal();
}

function tap( point ) {
	const { run, layout } = game;
	const command = readTap( point, layout, targets( run, layout ) );
	applyTap( run, command );
	readEvents();
}

// Held still by the debug hook, the points can still be set: a check taps, then looks.
const live = () => game.mode === 'playing' && ! game.autoplay;
bindTaps( {
	stage,
	isLive: live,
	onTap: tap,
	onSide( side ) {
		tapSide( game.run, side );
		readEvents();
	},
	onNext() {
		if ( game.run.next ) {
			tapJunction( game.run, game.run.next.id );
			readEvents();
		}
	},
} );

elements.play.addEventListener( 'click', start );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
document.addEventListener( 'keydown', ( event ) => {
	if ( ( event.code === 'Escape' || event.code === 'KeyP' ) && ! event.repeat && ! document.querySelector( 'dialog[open]' ) ) {
		event.preventDefault();
		pause();
	}
} );
elements.paused.addEventListener( 'close', () => {
	if ( game.mode !== 'paused' ) {
		return;
	}
	game.mode = game.before;
	document.activeElement?.blur?.();
	sfx.confirm();
} );
// A click on the pause dialog's padding takes focus off its button, and the keyboard with it. Hand it back.
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

// When a finger or a key last went down anywhere, dialogs included.
document.addEventListener( 'pointerdown', () => ( game.downAt = performance.now() ), true );
document.addEventListener( 'keydown', ( event ) => ! event.repeat && ( game.downAt = performance.now() ), true );

/** Whether the result may go on now: it has been up for its guard, and the press began after it showed. */
function fresh() {
	return performance.now() - game.dialogAt >= DIALOG_GUARD && game.downAt > game.dialogAt + 150;
}

elements.result.addEventListener( 'close', () => {
	if ( game.jump ) {
		// The debug hook closed it to go elsewhere.
		game.jump = false;
		return;
	}
	if ( performance.now() - game.dialogAt < DIALOG_GUARD ) {
		elements.result.showModal();
		return;
	}
	if ( game.run.phase === 'arrived' ) {
		begin( nextNight( game.run ) );
		sfx.confirm();
	} else {
		start();
	}
} );
// A result is only left by going on, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements.result.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
	if ( ! fresh() ) {
		event.preventDefault();
	}
} );
// One tap anywhere on it goes on: the title, the numbers, the padding and the line behind.
elements.result.addEventListener( 'click', ( event ) => {
	if ( event.target.closest( 'button' ) ) {
		return;
	}
	if ( fresh() ) {
		elements.result.close();
	} else {
		elements[ 'result-go' ].focus();
	}
} );

document.addEventListener( 'visibilitychange', () => document.hidden && pause() );

elements.sound.checked = ! isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	sfx.tap();
} );
for ( const name of [ 'clatter', 'music' ] ) {
	elements[ name ].checked = extras[ name ].isOn();
	elements[ name ].addEventListener( 'change', () => {
		extras[ name ].setOn( elements[ name ].checked );
		sfx.tap();
	} );
}

if ( game.best || game.terminus ) {
	elements[ 'best-title' ].textContent = game.terminus ? `Best ${ game.best }, terminus reached` : `Best ${ game.best }`;
	elements[ 'best-title' ].hidden = false;
}

/*
 * A hook for testing. Reading is always allowed; anything that changes play
 * needs ?debug=1 in the address. With it: ?seed=7 fixes the line, ?night=3
 * starts on a later night, ?autoplay=1 lets a bot play, ?bot=NAME picks which
 * (never, sloppy, average, sharp, careful, greedy, steady, bold, dry) and
 * ?still=1 behaves as if reduced motion were asked for. A session the hook has
 * helped, a fixed seed included, does not set a best.
 */
const snapshot = () => {
	const { run, layout } = game;
	const base = {
		mode: game.mode,
		seed: game.seed,
		best: game.best,
		terminus: game.terminus,
		played: game.played,
		autoplay: game.autoplay,
		assisted: game.assisted,
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		streakTag: elements.streak.hidden ? '' : elements.streak.textContent,
		layout: layout && { width: layout.width, height: layout.height, pixel: layout.pixel, sky: layout.sky, headY: layout.headY, ahead: layout.ahead, need: VIEW.look, lever: layout.lever },
	};
	if ( ! run ) {
		return base;
	}
	const spot = ( junction ) => ( {
		id: junction.id,
		ways: junction.branches.length,
		lever: junction.lever,
		root: junction.root,
		signs: junction.signs.map( ( sign ) => `${ sign.icon }${ sign.pips || '' }${ sign.fork ? '+fork' : '' }` ),
		// Where its points are on the page, in CSS pixels from the canvas's corner.
		x: layout.x( junction.x ) * layout.pixel,
		y: layout.y( junction.at, run.s ) * layout.pixel,
		gantryY: layout.y( junction.gantryAt, run.s ) * layout.pixel,
		// Where its arrow is drawn: its middle, and how big it is across.
		arrowX: layout.x( pieceX( junction.branches[ junction.lever ], junction.at + ( junction.root ? GEO.arrow : GEO.arrowFork ) ) ) * layout.pixel,
		arrowY: layout.y( junction.at + ( junction.root ? GEO.arrow : GEO.arrowFork ), run.s ) * layout.pixel,
		arrowSize: ( junction === run.next ? 16 : 9 ) * layout.pixel,
		// The left and right edges of its signs.
		signs0: ( layout.x( junction.x ) + ( junction.root ? -Math.floor( ( junction.signs.length * 14 - 1 ) / 2 ) - 3 : junction.side < 0 ? -10 - junction.signs.length * 14 : 6 ) ) * layout.pixel,
		signs1: ( layout.x( junction.x ) + ( junction.root ? Math.ceil( ( junction.signs.length * 14 - 1 ) / 2 ) + 3 : junction.side < 0 ? -6 : 11 + junction.signs.length * 14 ) ) * layout.pixel,
	} );
	return {
		...base,
		night: run.night,
		phase: run.phase,
		time: run.time,
		sunrise: sunrise( run ),
		s: run.s,
		length: run.track.length,
		progress: progress( run ),
		speed: run.speed,
		steam: run.steam,
		dark: run.dark,
		score: score( run ),
		passengers: run.passengers,
		streak: run.streak,
		times: streakTimes( run.streak ),
		windows: game.windows ?? litWindows( run.passengers ),
		onTime: run.onTime,
		stats: { ...run.stats },
		next: run.next && spot( run.next ),
		// Those still ahead and on screen: not passed, and not a fork on a branch the train did not take.
		junctions: run.track.junctions.filter( ( junction ) => ! junction.passed && junction.at > run.s && layout.y( junction.at, run.s ) > layout.sky && ! ( junction.parent && junction.parent.passed && run.piece.end.junction !== junction ) ).map( spot ),
	};
};

window.__game = {
	debug: DEBUG,
	get state() {
		return snapshot();
	},
};

if ( DEBUG ) {
	const helped = () => game.run && ( game.assisted = true );
	// One steady bot a night, so that what it has read is not forgotten between calls.
	const steady = () => {
		if ( game.helperFor !== game.run ) {
			game.helperFor = game.run;
			game.helper = createBot( 'steady', game.seed );
		}
		return game.helper;
	};
	Object.assign( window.__game, {
		/** Turns a bot on (by name, or true for the one in the address) or off. */
		autoplay( on ) {
			game.autoplay = Boolean( on );
			if ( helped() ) {
				game.bot = createBot( PROFILES[ on ] ? on : BOT, game.seed + game.run.night );
			}
		},
		/** Holds everything still, to be looked at; skip() still moves it on. */
		freeze( on = true ) {
			helped();
			game.frozen = Boolean( on );
		},
		/** Runs the game forward by this many seconds at once, a steady bot at the points if asked. */
		skip( seconds, steered = false ) {
			if ( ! helped() ) {
				return;
			}
			const frozen = game.frozen;
			const helper = steered ? steady() : null;
			game.frozen = false;
			for ( let left = Number( seconds ) || 0; left > 0 && ( game.mode === 'playing' || game.mode === 'crashed' || game.mode === 'arrived' ); left -= STEP ) {
				if ( helper && game.mode === 'playing' ) {
					drive( helper, game.run );
				}
				update( STEP );
			}
			game.frozen = frozen;
		},
		/** Runs on, steered by a steady bot, until this share of the night is done. */
		reach( share ) {
			if ( ! helped() ) {
				return;
			}
			const helper = steady();
			const frozen = game.frozen;
			game.frozen = false;
			for ( let guard = 0; guard < 60 * 400 && game.mode === 'playing' && progress( game.run ) < share; guard++ ) {
				drive( helper, game.run );
				update( STEP );
			}
			game.frozen = frozen;
		},
		/** Sets the steam, 0 to 1. */
		steam( value ) {
			if ( helped() ) {
				game.run.steam = Math.max( 0, Math.min( 1, Number( value ) || 0 ) );
			}
		},
		/** Puts passengers aboard, to see the windows. */
		aboard( count ) {
			if ( helped() ) {
				game.run.passengers = Math.max( 0, Math.round( Number( count ) || 0 ) );
			}
		},
		/** Closes a result without going on, so a test can look and then start over. */
		dismiss() {
			if ( elements.result.open ) {
				game.jump = true;
				elements.result.close();
			}
		},
		start,
		lines: [ LINES.tap, LINES.buffers, LINES.heads, LINES.forks, LINES.steam, LINES.whistle, LINES.coal, LINES.onTime, LINES.terminus, LINES.night( 12 ) ],
	} );
}

loop.start();
