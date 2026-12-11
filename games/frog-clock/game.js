/**
 * Frog clock: the shell around the clock. This file owns the screens, the
 * taps and keys, the coaching, what is said aloud and the debug hook. The
 * rules live in sim.js, the session is planned in plan.js, the hands are
 * in clock.js and the drawing is in render.js.
 */

import { createStage, createLoop, readPalette } from '../../design-system/pixel.js';
import { onLook } from '../../design-system/look.js';
import { isMuted, setMuted } from '../../design-system/sfx.js';
import { STEP, SESSION, FACE, HANDS, COMBO, HOURS, LINES, comboTimes, resultNote } from './rules.js';
import { createRun, advance, look } from './sim.js';
import { handAngles } from './clock.js';
import { createBot, drive, PROFILES } from './bot.js';
import { createLayout, NOTICE } from './layout.js';
import { applyTap, bindInput, nextAim, aimAngle } from './input.js';
import { createScene, stepScene, sceneEvent, drawScene, drawTitle, digitSize } from './render.js';
import { sound, ticks } from './audio.js';

const BEST_KEY = 'mg-frog-clock-best';
const PLAYED_KEY = 'mg-frog-clock-played';
const SVG = 'http://www.w3.org/2000/svg';

// A result only goes on for a fresh tap, begun after it has been up this
// long: not a tap meant for a fly that landed a moment late.
const DIALOG_GUARD = 600;
// And only for a press with this long a quiet before it: a player still tapping at the last swarm has to stop first.
const QUIET = 350;
// A click this soon after a key went down was made by that key.
const KEY_CLICK = 1000;
// The beat between the end and the result, so the end is seen.
const END_BEAT = 0.9;
// Sessions that are coached: told what to tap, and forgiven their first pinch.
const LESSONS = 2;
// How long a line of news stays up.
const NEWS_TIME = 1.8;
const HOW = {
	title: ( keys ) => ( keys ? 'Arrow keys aim, Space catches.\nMind the clock\'s hands: they pinch.' : 'Tap a fly to catch it.\nMind the clock\'s hands: they pinch.' ),
	paused: ( keys ) => ( keys ? 'Arrow keys aim, Space flicks, P pauses. Wait for a hand to pass, then flick.' : 'A tap anywhere in line with a fly will do. Wait for a hand to pass, then flick.' ),
};

const elements = Object.fromEntries(
	[ 'game', 'hud', 'score', 'times', 'lives', 'hour', 'notice', 'hint', 'said', 'how', 'paused-how', 'pause', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'ticking', 'result', 'result-title', 'result-note', 'result-score', 'result-flies', 'result-combo', 'result-best', 'result-best-label', 'result-go', 'safe' ].map(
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

/**
 * What was stored may be anything: only a whole number from zero to `most`
 * is believed.
 */
const read = ( key, most ) => {
	try {
		const text = localStorage.getItem( key );
		const value = Number( text );
		return text !== null && /^\d{1,6}$/.test( text ) && Number.isInteger( value ) && value >= 0 && value <= most ? value : 0;
	} catch {
		return 0;
	}
};
const write = ( key, value ) => {
	try {
		localStorage.setItem( key, value );
	} catch {}
};
// More than any session could score.
const MOST = 99999;

const game = {
	// title, playing, paused, ending or result.
	mode: 'title',
	before: 'playing',
	run: null,
	scene: createScene(),
	layout: null,
	seed: 0,
	best: read( BEST_KEY, MOST ),
	played: read( PLAYED_KEY, MOST ),
	// Set once the debug hook has helped a session, so it cannot set a best.
	assisted: false,
	autoplay: DEBUG && query.get( 'autoplay' ) === '1',
	bot: null,
	frozen: false,
	// Seconds left of the beat before a result.
	beat: 0,
	news: null,
	// What the player has been told of this session, so each thing is news once.
	met: {},
	catches: 0,
	// What the HUD last showed, so the page is only touched when it changes.
	shown: {},
	dialogAt: 0,
	downAt: 0,
	// And the press before that one.
	beforeAt: 0,
	// The fly a keyboard is aimed at, and where it was, so the aim can move on when it goes.
	aim: -1,
	aimAt: 0,
	// Whether the player is on a keyboard: guessed from the device, then learned from what they use.
	keys: window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches,
};

/** Sets a line of words, with any numbers in it in the face for numbers. */
function words( element, text ) {
	element.replaceChildren(
		...String( text ).split( /([+x]?\d+)/ ).map( ( part ) => {
			if ( ! /\d/.test( part ) ) {
				return part;
			}
			const number = document.createElement( 'span' );
			number.className = 'mg-num';
			number.textContent = part;
			return number;
		} )
	);
}

/** Says how to play in the words for what the player is using. */
function wording() {
	elements.how.textContent = HOW.title( game.keys );
	elements[ 'paused-how' ].textContent = HOW.paused( game.keys );
}

const stage = createStage( elements.game, { onResize: relayout } );

/** Works out where things go, and puts the page's own pieces over them. */
function relayout( sized = stage ) {
	const box = elements.game.getBoundingClientRect();
	const pixel = box.width / sized.width || 2;
	const frame = elements.game.closest( '.mg-game' ).getBoundingClientRect();
	// The HUD's foot, measured from the top of the canvas; before there is a HUD, about what it will be.
	const hud = elements.hud.hidden ? 66 : Math.max( 0, elements.hud.getBoundingClientRect().bottom - box.top );
	// The home indicator's strip at the bottom of the screen, which is not for tapping.
	const foot = elements.safe.getBoundingClientRect().height;
	game.layout = createLayout( { width: sized.width, height: sized.height, pixel, hud, notice: NOTICE, foot } );
	// The canvas's corner, from the corner of the window.
	game.origin = { left: box.left, top: box.top };
	const under = Math.round( hud + box.top - frame.top );
	document.documentElement.style.setProperty( '--fc-hud', `${ under }px` );
	// The line of coaching sits just above the clock, and never over the HUD.
	// Along the foot of the arch over the dial when it is tall, above the arch when it is low: the layout says which.
	const above = Math.round( box.top - frame.top + ( game.layout.centre.y - game.layout.radius - game.layout.lift ) * pixel );
	document.documentElement.style.setProperty( '--fc-notice', `${ Math.max( under, above ) }px` );
}

/** The hearts in the HUD: a lost one is hollow, and the one just lost or won blinks. */
function hearts( left, pulse = -1 ) {
	const icons = [];
	for ( let index = 0; index < SESSION.lives; index++ ) {
		const lost = index >= left;
		const icon = document.createElementNS( SVG, 'svg' );
		icon.setAttribute( 'class', `mg-icon${ lost ? ' is-lost' : '' }${ index === pulse ? ' fc-pulse' : '' }` );
		icon.setAttribute( 'aria-hidden', 'true' );
		const use = document.createElementNS( SVG, 'use' );
		use.setAttribute( 'href', `../../design-system/icons.svg#${ lost ? 'heart-empty' : 'heart' }` );
		icon.append( use );
		icons.push( icon );
	}
	elements.lives.replaceChildren( ...icons );
	elements.lives.setAttribute( 'aria-label', `${ left } ${ left === 1 ? 'heart' : 'hearts' }` );
}

/** Starts a session. */
function start() {
	game.seed = DEBUG && query.has( 'seed' ) ? Number( query.get( 'seed' ) ) || 1 : 1 + Math.floor( Math.random() * 1e9 );
	game.assisted = DEBUG && ( query.has( 'seed' ) || game.autoplay );
	game.played++;
	write( PLAYED_KEY, game.played );
	// A player's first sessions are coached, and forgive the first pinch.
	game.coached = game.played <= LESSONS && ! game.autoplay;
	const run = createRun( { seed: game.seed, coached: game.coached } );
	Object.assign( game, { run, scene: createScene(), mode: 'playing', beat: 0, news: null, met: {}, catches: 0, shown: {}, aim: -1 } );
	game.bot = createBot( BOT, game.seed );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	elements.pause.style.visibility = '';
	elements.notice.hidden = false;
	elements.said.textContent = '';
	hearts( run.lives );
	relayout();
	document.activeElement?.blur?.();
	sound.start();
	readEvents();
}

/** A line of news in the rows under the HUD for a moment. */
function tell( line, seconds = NEWS_TIME ) {
	game.news = { line, left: seconds };
}

/** Tells a thing the first time it happens in a session. */
function once( line, seconds ) {
	if ( ! game.met[ line ] ) {
		game.met[ line ] = true;
		tell( line, seconds );
	}
}

const heartsLeft = ( count ) => `${ count } ${ count === 1 ? 'heart' : 'hearts' } left.`;

function readEvents() {
	const { run, scene } = game;
	for ( const event of run.events ) {
		sceneEvent( scene, event, run.tick );
		sound.event( event );
		switch ( event.type ) {
			case 'round':
				// The first hour of a coached session opens with what to tap instead.
				if ( event.round > 0 || ! game.coached ) {
					tell( `round${ event.round + 1 }`, 2.4 );
				}
				break;
			case 'land':
				if ( event.fly.type !== 'house' && ! event.fly.swarm ) {
					once( event.fly.type, 2.4 );
				}
				break;
			case 'gulp':
				game.catches++;
				if ( event.close ) {
					once( 'close', 1.6 );
				}
				break;
			case 'miss':
				if ( event.dark ) {
					tell( 'dark', 1.4 );
				}
				break;
			case 'pinch':
				if ( event.spared ) {
					tell( 'spared', 2.8 );
				} else {
					hearts( event.lives, event.lives );
					tell( `pinch${ event.hand[ 0 ].toUpperCase() }${ event.hand.slice( 1 ) }` );
				}
				elements.said.textContent = `Pinched by the ${ event.hand } hand. ${ event.spared ? 'No heart lost this time.' : heartsLeft( event.lives ) }`;
				break;
			case 'sting':
				hearts( event.lives, event.lives );
				tell( 'sting' );
				elements.said.textContent = `Stung by a wasp. ${ heartsLeft( event.lives ) }`;
				break;
			case 'halt':
				// Not over what is said as the clock strikes: the hand halts on the hour too.
				if ( run.phase === 'play' ) {
					tell( 'reverse', 1.4 );
				}
				break;
			case 'chime':
				tell( event.round + 1 >= SESSION.rounds ? 'last' : 'swarm', 2.2 );
				elements.said.textContent = `${ HOURS[ event.round + 1 ] } o'clock. A swarm of ${ event.swarm }.`;
				break;
			case 'mend':
				hearts( event.lives, event.lives - 1 );
				tell( 'mend', 2 );
				break;
			case 'over':
				game.mode = 'ending';
				game.beat = END_BEAT;
				break;
		}
	}
	run.events.length = 0;
}

/** The line of coaching or news for this moment, by its name in LINES. */
function lineNow() {
	if ( game.news ) {
		return game.news.line;
	}
	const { run } = game;
	if ( game.mode !== 'playing' || ! game.coached || run.round > 0 || run.phase !== 'play' ) {
		return '';
	}
	// A first session: what to tap, until something has been caught, and then what to mind.
	if ( game.catches === 0 ) {
		return game.keys ? 'tapKeys' : 'tap';
	}
	return game.catches < 4 && run.pinches === 0 ? 'hands' : '';
}

/** Keeps the keyboard's aim on something: when the fly it was on goes, it moves to the nearest. */
function keepAim() {
	const { run } = game;
	if ( ! game.keys || ! run ) {
		game.aim = -1;
		return;
	}
	const flies = look( run ).flies;
	const now = flies.find( ( fly ) => fly.id === game.aim );
	if ( now ) {
		game.aimAt = now.angle;
		return;
	}
	let nearest = Infinity;
	game.aim = -1;
	for ( const fly of flies ) {
		const off = Math.abs( Math.atan2( Math.sin( fly.angle - game.aimAt ), Math.cos( fly.angle - game.aimAt ) ) );
		if ( off < nearest ) {
			nearest = off;
			game.aim = fly.id;
		}
	}
}

function update( step ) {
	if ( game.mode === 'title' || game.frozen || ! game.run ) {
		return;
	}
	const { run, scene } = game;
	if ( game.mode !== 'playing' && game.mode !== 'ending' ) {
		return;
	}
	if ( game.news ) {
		game.news.left -= step;
		if ( game.news.left <= 0 ) {
			game.news = null;
		}
	}
	stepScene( scene, step );
	if ( game.mode === 'playing' ) {
		if ( game.autoplay ) {
			drive( game.bot, run );
		}
		advance( run );
		readEvents();
		keepAim();
	} else {
		game.beat -= step;
		if ( game.beat <= 0 ) {
			showResult();
		}
	}
}

function showHud() {
	const { run, shown } = game;
	if ( shown.score !== run.score ) {
		shown.score = run.score;
		elements.score.textContent = run.score;
	}
	// What the next catch is multiplied by, once it is more than one.
	const times = game.mode === 'result' ? 1 : comboTimes( run.combo );
	if ( shown.times !== times ) {
		elements.times.hidden = times < 2;
		words( elements.times, `x${ times }` );
		elements.times.setAttribute( 'aria-label', `Points times ${ times }` );
		elements.times.classList.toggle( 'is-new', times > ( shown.times || 1 ) );
		shown.times = times;
	}
	// A row about to go cold shows it.
	const cold = times > 1 && run.comboLeft < COMBO.hold / 4;
	if ( shown.cold !== cold ) {
		shown.cold = cold;
		elements.times.classList.toggle( 'is-cold', cold );
	}
	if ( shown.round !== run.round ) {
		shown.round = run.round;
		// "Hour" is left out where the HUD is at its narrowest, on a phone lying down.
		words( elements.hour, `Hour ${ run.round + 1 } of ${ SESSION.rounds }` );
		const word = document.createElement( 'span' );
		word.className = 'fc-word';
		word.textContent = elements.hour.firstChild.textContent;
		elements.hour.firstChild.replaceWith( word );
	}
	const line = lineNow();
	if ( shown.line !== line ) {
		shown.line = line;
		words( elements.hint, line ? LINES[ line ] : '' );
		elements.hint.hidden = ! line;
		// What is taught is said aloud too. A pinch, a sting and the clock striking say more than their line, themselves.
		if ( line && ! /^(pinch|spared|sting|swarm|last)/.test( line ) ) {
			elements.said.textContent = LINES[ line ];
		}
	}
}

function render( time ) {
	const { ctx } = stage;
	if ( game.mode === 'title' ) {
		ctx.fillStyle = palette.void;
		ctx.fillRect( 0, 0, stage.width, stage.height );
		// Ripples, very quiet, behind the words.
		ctx.fillStyle = palette.night;
		for ( let y = 5; y < stage.height; y += 9 ) {
			ctx.fillRect( ( y * 7 ) % 23, y, stage.width, 1 );
		}
		game.picture = drawTitle( ctx, palette, stage.rect( elements[ 'title-art' ] ), time, still(), document.documentElement.dataset.look );
		return;
	}
	drawScene( ctx, { run: game.run, layout: game.layout, palette, look: document.documentElement.dataset.look, scene: game.scene, time, still: still(), aim: game.keys && game.mode === 'playing' ? game.aim : -1 } );
	showHud();
}

const loop = createLoop( { update, render, step: STEP } );

function showResult() {
	const { run } = game;
	const previous = game.best;
	const beaten = ! game.assisted && run.score > previous;
	if ( beaten ) {
		game.best = run.score;
		write( BEST_KEY, run.score );
	}
	game.mode = 'result';
	game.news = null;
	const twelve = run.ended === 'twelve';
	const flies = Object.values( run.caught ).reduce( ( sum, each ) => sum + each, 0 );
	elements[ 'result-title' ].textContent = twelve ? 'Twelve o\'clock' : 'Out of hearts';
	// The rank the score earns and the thing most worth saying: how far short of the best it fell, when it was near.
	// With nothing caught, how to play.
	words( elements[ 'result-note' ], resultNote( { score: run.score, best: previous, beaten, flies, closes: run.closes, twelve, hour: run.round + 1 } ) );
	// There is nothing to pause behind a result. It keeps its room, so the HUD does not move.
	elements.pause.style.visibility = 'hidden';
	// A new best is said beside the number it is.
	elements[ 'result-best-label' ].textContent = beaten ? 'New best' : 'Best';
	elements[ 'result-score' ].textContent = run.score;
	elements[ 'result-flies' ].textContent = flies;
	elements[ 'result-combo' ].textContent = run.bestCombo;
	elements[ 'result-best' ].textContent = game.best;
	elements.said.textContent = '';
	game.dialogAt = performance.now();
	elements.result.showModal();
	if ( ! twelve ) {
		sound.over();
	} else if ( beaten ) {
		sound.best();
	}
	showBest();
}

function showBest() {
	if ( game.best ) {
		words( elements[ 'best-title' ], `Best ${ game.best }` );
		elements[ 'best-title' ].hidden = false;
	}
}

function pause() {
	if ( game.mode !== 'playing' && game.mode !== 'ending' ) {
		return;
	}
	game.before = game.mode;
	game.mode = 'paused';
	elements.paused.showModal();
}

/** Does what a tap or a key asks, and learns from it what the player is using. */
function command( asked, how ) {
	if ( game.mode !== 'playing' || game.autoplay ) {
		return;
	}
	// Whatever was used last is what the words are for: a mouse that clicks a fly is not told about keys.
	const keys = how === 'key';
	if ( keys !== game.keys ) {
		game.keys = keys;
		wording();
		keepAim();
	}
	const { run } = game;
	if ( asked.type === 'aim' ) {
		game.aim = nextAim( look( run ).flies, game.aim, asked.step );
		keepAim();
		return;
	}
	if ( asked.type === 'flick' ) {
		const fly = look( run ).flies.find( ( each ) => each.id === game.aim );
		if ( ! fly ) {
			return;
		}
		asked = { type: 'fire', angle: aimAngle( fly ) };
	}
	applyTap( run, asked );
	readEvents();
}

bindInput( {
	stage,
	isLive: () => game.mode === 'playing' && ! game.autoplay,
	onCommand: command,
	layout: () => game.layout,
} );

elements.play.addEventListener( 'click', start );
elements.pause.addEventListener( 'click', () => {
	sound.tap();
	pause();
} );
document.addEventListener( 'keydown', ( event ) => {
	if ( ( event.code === 'Escape' || event.code === 'KeyP' ) && ! event.repeat && ! document.querySelector( 'dialog[open]' ) ) {
		event.preventDefault();
		pause();
	} else if ( event.code === 'KeyP' && ! event.repeat && elements.paused.open ) {
		// P goes on as well as pausing. Escape already does: it closes a dialog.
		event.preventDefault();
		elements.paused.close();
	}
} );
elements.paused.addEventListener( 'close', () => {
	if ( game.mode !== 'paused' ) {
		return;
	}
	game.mode = game.before;
	document.activeElement?.blur?.();
	sound.tap();
} );
// A click on the pause dialog's padding takes focus off its button, and the keyboard with it. Hand it back.
elements.paused.addEventListener( 'click', ( event ) => {
	if ( ! event.target.closest( 'button, label, input' ) ) {
		elements.paused.querySelector( 'form button' ).focus();
	}
} );

// When a finger or a key last went down anywhere, dialogs included.
const pressed = () => {
	game.beforeAt = game.downAt;
	game.downAt = performance.now();
};
document.addEventListener( 'pointerdown', pressed, true );
document.addEventListener( 'keydown', ( event ) => {
	if ( ! event.repeat ) {
		pressed();
		game.keyAt = performance.now();
	}
}, true );

/**
 * Whether the result may go on now: it has been up for its guard, the press
 * began after it showed, and there was a quiet moment before that press. A
 * run of taps carried on from the last swarm never goes on; one tap made
 * after a pause does, at once.
 */
function fresh() {
	return performance.now() - game.dialogAt >= DIALOG_GUARD && game.downAt > game.dialogAt + 150 && game.downAt - game.beforeAt >= QUIET;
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
	start();
} );
// A result is only left by going on, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
elements.result.querySelector( 'form' ).addEventListener( 'submit', ( event ) => {
	if ( ! fresh() ) {
		event.preventDefault();
	}
} );
// A click with no press behind it, as a screen reader or a switch makes, goes on once the guard is up: it is
// counted as a press of its own. One that a key made is not counted again, since the key going down was the
// press, and counting it twice would leave no quiet moment before it. One made by a key that is being held down
// does not go on: that key was pressed for the game, not for this.
document.addEventListener( 'keydown', ( event ) => event.repeat && ( game.heldAt = performance.now() ), true );
elements[ 'result-go' ].addEventListener( 'click', ( event ) => {
	if ( event.detail === 0 && performance.now() - game.dialogAt >= DIALOG_GUARD && performance.now() - ( game.heldAt || 0 ) > 300 && performance.now() - ( game.keyAt || 0 ) > KEY_CLICK ) {
		pressed();
	}
}, true );
// One tap anywhere on it goes on: the title, the numbers and the padding.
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
elements.ticking.disabled = isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	elements.ticking.disabled = isMuted();
	sound.tap();
} );
elements.ticking.checked = ticks.isOn();
elements.ticking.addEventListener( 'change', () => {
	ticks.setOn( elements.ticking.checked );
	sound.tap();
} );

wording();
showBest();
relayout();
// The playfield can move on the page without changing size, as when a wide window is made narrower: where it is, is measured again.
window.addEventListener( 'resize', () => relayout() );

/*
 * A hook for testing. Reading is always allowed, and gives only what
 * look() gives: what a person watching the clock can see. Anything that
 * changes play needs ?debug=1 in the address. With it: ?seed=7 fixes the
 * session, ?autoplay=1 lets a bot play, ?bot=NAME picks which (see
 * PROFILES in bot.js) and ?still=1 behaves as if reduced motion were asked
 * for. A session the hook has helped, a fixed seed included, does not set
 * a best.
 */
const snapshot = () => {
	const { run, layout } = game;
	const base = {
		mode: game.mode,
		seed: game.seed,
		best: game.best,
		played: game.played,
		coached: Boolean( game.coached ),
		autoplay: game.autoplay,
		assisted: game.assisted,
		keys: game.keys,
		hint: elements.hint.hidden ? '' : elements.hint.textContent,
		audio: sound.awake(),
		muted: isMuted(),
		ticking: ticks.isOn(),
		still: still(),
		said: elements.said.textContent,
		// Seconds since a heart was last lost, while that is still shown beside the frog.
		lost: game.scene.hurt && game.scene.hurt.age < 1.1 ? game.scene.hurt.age : null,
		// Where the picture on the title is, and the room kept for it, in art pixels.
		picture: game.picture || null,
		pictureRoom: game.mode === 'title' ? stage.rect( elements[ 'title-art' ] ) : null,
	};
	if ( ! run || ! layout ) {
		return base;
	}
	const seen = look( run );
	const { pixel } = layout;
	// A place on the face, in CSS pixels from the corner of the window.
	const page = ( angle, reach ) => {
		const at = layout.point( angle, reach );
		return { x: game.origin.left + at.x * pixel, y: game.origin.top + at.y * pixel };
	};
	return {
		...base,
		...seen,
		ended: run.ended,
		shots: run.shots,
		misses: run.misses,
		pinches: run.pinches,
		stings: run.stings,
		spared: run.spared,
		mended: run.mended,
		closes: run.closes,
		caught: Object.values( run.caught ).reduce( ( sum, each ) => sum + each, 0 ),
		bestCombo: run.bestCombo,
		note: elements[ 'result-note' ].textContent,
		aim: game.aim,
		pixel,
		// Where things are on the page, in CSS pixels from the corner of the window.
		face: { ...page( 0, 0 ), radius: layout.radius * pixel, top: game.origin.top + ( layout.centre.y - layout.radius ) * pixel, bottom: game.origin.top + ( layout.centre.y + layout.radius ) * pixel },
		floor: game.origin.top + layout.top * pixel,
		target: layout.target(),
		pad: FACE.pad * layout.unit * pixel,
		// The arch over the dial: how tall, and whether the line of coaching lies along its foot. And how tall the points for a catch are drawn.
		arch: layout.arch * pixel,
		plaque: layout.plaque > 0,
		pop: digitSize( layout ) * 7 * pixel,
		flies: seen.flies.map( ( fly ) => ( { ...fly, ...page( fly.angle, FACE.ring ) } ) ),
		tips: handAngles( run.clock, run.tick ).map( ( angle, index ) => page( angle, HANDS[ index ].length ) ),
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
	Object.assign( window.__game, {
		/** Turns a bot on (by name, or true for the one in the address) or off. */
		autoplay( on ) {
			game.autoplay = Boolean( on );
			if ( helped() ) {
				game.bot = createBot( PROFILES[ on ] ? on : BOT, game.seed );
			}
		},
		/** Holds everything still, to be looked at; skip() still moves it on. */
		freeze( on = true ) {
			helped();
			game.frozen = Boolean( on );
		},
		/** Runs the session forward by this many seconds at once, a bot playing if one is named. */
		skip( seconds, name = '' ) {
			if ( ! helped() ) {
				return;
			}
			const frozen = game.frozen;
			const autoplay = game.autoplay;
			const bot = game.bot;
			game.frozen = false;
			if ( PROFILES[ name ] ) {
				if ( game.helperFor !== game.run || game.helperName !== name ) {
					game.helperFor = game.run;
					game.helperName = name;
					game.helper = createBot( name, game.seed );
				}
				game.autoplay = true;
				game.bot = game.helper;
			} else {
				game.autoplay = false;
			}
			for ( let left = Number( seconds ) || 0; left > 1e-9 && ( game.mode === 'playing' || game.mode === 'ending' ); left -= STEP ) {
				update( STEP );
			}
			Object.assign( game, { frozen, autoplay, bot } );
		},
		/**
		 * Runs on, a bot playing if one is named, until something that can be seen is so: a kind of
		 * fly has landed ('wasp'), a phase has come ('swarm'), the tongue is out ('tongue') or the
		 * second hand has halted ('halt').
		 */
		seek( what, name = '' ) {
			const found = () => {
				const seen = look( game.run );
				return what === 'tongue' ? Boolean( seen.tongue ) : what === 'halt' ? seen.hands[ 2 ].speed === 0 : seen.phase === what || seen.flies.some( ( fly ) => fly.type === what && fly.landed && ( fly.type !== 'firefly' || fly.lit ) );
			};
			for ( let guard = 0; guard < 60 * 240 && game.mode === 'playing' && ! found(); guard++ ) {
				window.__game.skip( STEP, name );
			}
			return game.mode === 'playing' && found();
		},
		/** Sets the score and the row of catches, to see how the HUD holds its biggest numbers. */
		tally( score, row ) {
			if ( helped() ) {
				game.run.score = Math.max( 0, Math.round( Number( score ) || 0 ) );
				game.run.combo = Math.max( 0, Math.round( Number( row ) || 0 ) );
				game.run.comboLeft = COMBO.hold;
			}
		},
		/** Sets the hearts left. */
		lives( left ) {
			if ( helped() ) {
				game.run.lives = Math.max( 1, Math.min( SESSION.lives, Math.round( Number( left ) || 1 ) ) );
				hearts( game.run.lives );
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
		// Every line that can show, for a check to measure.
		lines: Object.values( LINES ),
	} );
}

loop.start();
