/**
 * Star catch: the smallest game that uses every part of the shell. Copy this
 * folder to start a new game, then replace update() and render().
 */

import { createStage, createLoop, readPalette, sprite } from '../design-system/pixel.js';
import { onLook } from '../design-system/look.js';
import { sfx, note, isMuted, setMuted } from '../design-system/sfx.js';
import { seeded } from '../design-system/demo-art.js';

const ROUND = 20;
const BEST_KEY = 'mg-star-catch-best';

// A star and a mine differ in shape as well as color, so they read in sepia.
const STAR = [
	'....k....',
	'...kvk...',
	'.kkkvkkk.',
	'kvvvvvvvk',
	'.kvvpvvk.',
	'..kvvvk..',
	'.kvvkvvk.',
	'.kvk.kvk.',
	'..k...k..',
];
const MINE = [
	'.kkkkkkk.',
	'kmmmmmmmk',
	'kmkmmmkmk',
	'kmmkmkmmk',
	'kmmmkmmmk',
	'kmmkmkmmk',
	'kmkmmmkmk',
	'kmmmmmmmk',
	'.kkkkkkk.',
];
const SIZE = 3;
const REACH = 20; // Tap radius in art pixels, a little bigger than the sprite.

const elements = Object.fromEntries(
	[ 'game', 'hud', 'score', 'time', 'pause', 'title', 'title-art', 'play', 'best-title', 'paused', 'sound', 'result', 'result-title', 'result-score', 'result-best' ].map(
		( id ) => [ id, document.getElementById( id ) ]
	)
);

let palette = readPalette();
onLook( () => {
	palette = readPalette();
	document.querySelector( 'meta[name="theme-color"]' ).content = palette.void;
} );

const stage = createStage( elements.game );
const state = { playing: false, score: 0, time: ROUND, targets: [], untilSpawn: 0 };
let random = seeded( Date.now() );

const readBest = () => {
	try {
		return Number( localStorage.getItem( BEST_KEY ) ) || 0;
	} catch {
		return 0;
	}
};

function update( step ) {
	if ( ! state.playing ) {
		return;
	}
	state.time -= step;
	state.untilSpawn -= step;
	if ( state.untilSpawn <= 0 ) {
		const margin = 24;
		state.targets.push( {
			x: margin + random() * ( stage.width - margin * 2 ),
			y: 90 + random() * ( stage.height - 90 - margin * 2 ),
			mine: random() < 0.22,
			life: 1.6,
		} );
		// Spawns speed up as the round runs out.
		state.untilSpawn = 0.3 + 0.5 * ( state.time / ROUND );
	}
	state.targets.forEach( ( target ) => ( target.life -= step ) );
	state.targets = state.targets.filter( ( target ) => target.life > 0 );
	if ( state.time <= 0 ) {
		finish();
	}
}

function render( time ) {
	const { ctx, width, height } = stage;
	const p = palette;
	ctx.fillStyle = p.void;
	ctx.fillRect( 0, 0, width, height );
	const backdrop = seeded( 3 );
	for ( let index = 0; index < ( width * height ) / 300; index++ ) {
		ctx.fillStyle = backdrop() > 0.8 ? p.mist : p.haze;
		ctx.fillRect( Math.floor( backdrop() * width ), Math.floor( backdrop() * height ), 1, 1 );
	}
	if ( ! elements.title.hidden ) {
		renderTitleArt( time );
	}
	const legend = { k: p.ink, v: p.volt, p: p.paper, m: p.ember };
	for ( const target of state.targets ) {
		// Flicker for the last moment so the player sees it going.
		if ( target.life < 0.4 && Math.floor( time * 16 ) % 2 ) {
			continue;
		}
		const half = ( 9 * SIZE ) / 2;
		sprite( ctx, target.mine ? MINE : STAR, legend, Math.round( target.x - half ), Math.round( target.y - half ), SIZE );
	}
	elements.score.textContent = state.score;
	const left = Math.max( 0, state.time );
	elements.time.style.setProperty( '--value', left / ROUND );
	elements.time.setAttribute( 'aria-valuenow', Math.ceil( left ) );
	elements.time.classList.toggle( 'mg-meter--low', left < 5 );
}

// Title art goes in the zone the layout keeps clear between the words and the
// button. Here it shows the whole game: one star to tap, two mines to leave.
function renderTitleArt( time ) {
	const zone = stage.rect( elements[ 'title-art' ] );
	const legend = { k: palette.ink, v: palette.volt, p: palette.paper, m: palette.ember };
	const big = Math.max( 2, Math.min( 7, Math.floor( Math.min( zone.width * 0.5, zone.height * 0.7 ) / 9 ) ) );
	const small = Math.max( 1, Math.round( big / 2 ) );
	const centerX = zone.x + Math.round( zone.width / 2 );
	const centerY = zone.y + Math.round( zone.height / 2 );
	const bob = Math.floor( time * 2 ) % 2;
	sprite( stage.ctx, STAR, legend, centerX - Math.round( ( 9 * big ) / 2 ), centerY - Math.round( ( 9 * big ) / 2 ) - bob, big );
	const reach = Math.round( 9 * big * 0.5 + 3 * small );
	sprite( stage.ctx, MINE, legend, centerX - reach - 9 * small, centerY + 2 * small, small );
	sprite( stage.ctx, MINE, legend, centerX + reach, centerY - 6 * small, small );
}

const loop = createLoop( { update, render } );

function start() {
	Object.assign( state, { playing: true, score: 0, time: ROUND, targets: [], untilSpawn: 0.4 } );
	random = seeded( Date.now() );
	elements.title.hidden = true;
	elements.hud.hidden = false;
	sfx.confirm();
}

function finish() {
	state.playing = false;
	state.targets = [];
	const previous = readBest();
	const best = Math.max( previous, state.score );
	try {
		localStorage.setItem( BEST_KEY, best );
	} catch {}
	elements[ 'result-title' ].textContent = state.score > previous ? 'New best' : 'Time';
	elements[ 'result-score' ].textContent = state.score;
	elements[ 'result-best' ].textContent = best;
	elements.result.showModal();
	if ( state.score > previous ) {
		sfx.win();
	} else {
		sfx.lose();
	}
}

function pause() {
	if ( state.playing && ! elements.paused.open ) {
		state.playing = false;
		elements.paused.showModal();
	}
}

elements.game.addEventListener( 'pointerdown', ( event ) => {
	if ( ! state.playing ) {
		return;
	}
	const point = stage.point( event );
	const hit = state.targets.find( ( target ) => Math.hypot( target.x - point.x, target.y - point.y ) <= REACH );
	if ( ! hit ) {
		return;
	}
	state.targets.splice( state.targets.indexOf( hit ), 1 );
	if ( hit.mine ) {
		state.time -= 3;
		note( 165, { duration: 0.12, wave: 'sine', volume: 0.04 } );
	} else {
		state.score += 1;
		sfx.score();
	}
} );

elements.play.addEventListener( 'click', start );
elements.pause.addEventListener( 'click', () => {
	sfx.tap();
	pause();
} );
elements.paused.addEventListener( 'close', () => {
	state.playing = true;
	sfx.confirm();
} );
elements.result.addEventListener( 'close', start );
// A result is only left by playing again, so Escape should not strand the player.
elements.result.addEventListener( 'cancel', ( event ) => event.preventDefault() );
document.addEventListener( 'visibilitychange', () => document.hidden && pause() );

elements.sound.checked = ! isMuted();
elements.sound.addEventListener( 'change', () => {
	setMuted( ! elements.sound.checked );
	sfx.tap();
} );

const best = readBest();
if ( best ) {
	elements[ 'best-title' ].textContent = `Best ${ best }`;
	elements[ 'best-title' ].hidden = false;
}

loop.start();
