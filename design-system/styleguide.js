import { createStage, readPalette, dither, sprite } from './pixel.js';
import { getLook, setLook, onLook } from './look.js';
import { sfx, isMuted, setMuted } from './sfx.js';
import { cityScene, planetScene, poolScene, trainScene, orb, TRAVELLER, travellerLegend } from './demo-art.js';

const reducedMotion = window.matchMedia( '(prefers-reduced-motion: reduce)' );

// Each entry repaints one canvas; all of them rerun when the look changes.
const painters = [];

function mount( canvas, paint, options ) {
	let stage;
	const render = ( time = 0 ) => {
		if ( stage?.width > 1 ) {
			paint( stage.ctx, stage.width, stage.height, readPalette( canvas ), time );
		}
	};
	stage = createStage( canvas, { pixelSize: 2, ...options, onResize: () => render() } );
	painters.push( render );
	render();
	return render;
}

/* Hero */

const renderHero = mount( document.getElementById( 'hero' ), cityScene, {
	pixelSize: window.innerWidth >= 900 ? 3 : 2,
} );

let lastFrame = 0;
function tick( now ) {
	// Twelve frames a second is plenty for a backdrop and keeps it feeling hand-animated.
	if ( now - lastFrame > 83 && ! document.hidden ) {
		lastFrame = now;
		renderHero( now / 1000 );
	}
	if ( ! reducedMotion.matches ) {
		requestAnimationFrame( tick );
	}
}
if ( ! reducedMotion.matches ) {
	requestAnimationFrame( tick );
}

/* Scenes */

document.querySelectorAll( '.js-pair' ).forEach( ( canvas ) => mount( canvas, planetScene ) );

// The title mock-up keeps its art inside the zone the layout leaves clear,
// the same way a game does with stage.rect().
function zoneOf( canvas, width ) {
	const element = canvas.dataset.zone && canvas.closest( '.sg-phone' ).querySelector( canvas.dataset.zone );
	if ( ! element ) {
		return undefined;
	}
	const frame = canvas.getBoundingClientRect();
	const box = element.getBoundingClientRect();
	const perPixel = width / ( frame.width || 1 );
	return { y: Math.round( ( box.top - frame.top ) * perPixel ), height: Math.round( box.height * perPixel ) };
}

document.querySelectorAll( '.js-phone' ).forEach( ( canvas ) =>
	mount( canvas, ( ctx, width, height, p ) => planetScene( ctx, width, height, p, 0, { dim: canvas.dataset.dim === '1', zone: zoneOf( canvas, width ) } ) )
);

// Zones move when the fonts arrive, so paint once more.
document.fonts.ready.then( () => painters.forEach( ( paint ) => paint() ) );

const cardArt = { planet: planetScene, pool: poolScene, train: trainScene };
document.querySelectorAll( '.js-card' ).forEach( ( canvas ) => mount( canvas, cardArt[ canvas.dataset.art ] ) );

/* Pixel rules */

mount( document.getElementById( 'rule-grid' ), ( ctx, width, height, p ) => {
	ctx.fillStyle = p.night;
	ctx.fillRect( 0, 0, width, height );
	const size = Math.max( 2, Math.floor( ( height - 12 ) / TRAVELLER.length ) );
	const left = Math.round( width * 0.62 - 8 * size );
	const top = Math.round( ( height - TRAVELLER.length * size ) / 2 );
	sprite( ctx, TRAVELLER, travellerLegend( p ), left, top, size );
	ctx.fillStyle = p.night;
	for ( let line = 0; line <= 16; line++ ) {
		ctx.fillRect( left + line * size, top, 1, TRAVELLER.length * size );
	}
	for ( let line = 0; line <= TRAVELLER.length; line++ ) {
		ctx.fillRect( left, top + line * size, 16 * size, 1 );
	}
	sprite( ctx, TRAVELLER, travellerLegend( p ), Math.round( width * 0.14 ), top + TRAVELLER.length * ( size - 1 ) );
} );

mount( document.getElementById( 'rule-outline' ), ( ctx, width, height, p ) => {
	ctx.fillStyle = p.dusk;
	ctx.fillRect( 0, 0, width, height );
	ctx.fillStyle = dither( ctx, p.haze, 6 );
	ctx.fillRect( 0, 0, width, height );
	ctx.fillStyle = dither( ctx, p.mist, 5 );
	ctx.fillRect( 0, Math.round( height * 0.72 ), width, height );
	const size = 3;
	const top = Math.round( height * 0.72 ) - TRAVELLER.length * size + size;
	const mark = ( x, good ) => {
		ctx.fillStyle = p.ink;
		ctx.fillRect( x - 1, height - 12, 9, 9 );
		ctx.fillStyle = good ? p.moss : p.ember;
		if ( good ) {
			// A tick and a cross: shape carries the meaning, color backs it up.
			[ [ 0, 3 ], [ 1, 4 ], [ 2, 5 ], [ 3, 4 ], [ 4, 3 ], [ 5, 2 ], [ 6, 1 ] ].forEach( ( [ dx, dy ] ) => ctx.fillRect( x + dx, height - 11 + dy, 1, 2 ) );
		} else {
			for ( let step = 0; step < 7; step++ ) {
				ctx.fillRect( x + step, height - 11 + step, 1, 1 );
				ctx.fillRect( x + 6 - step, height - 11 + step, 1, 1 );
			}
		}
	};
	const first = Math.round( width * 0.27 ) - 8 * size;
	const second = Math.round( width * 0.73 ) - 8 * size;
	sprite( ctx, TRAVELLER, travellerLegend( p ), first, top, size );
	sprite( ctx, TRAVELLER, travellerLegend( p, false ), second, top, size );
	mark( first + 8 * size - 3, true );
	mark( second + 8 * size - 3, false );
} );

mount( document.getElementById( 'rule-dither' ), ( ctx, width, height, p ) => {
	const steps = 9;
	const band = Math.floor( ( width - 8 ) / steps );
	const left = Math.round( ( width - band * steps ) / 2 );
	const rows = [ [ p.hotDeep, p.hot ], [ p.iceDeep, p.ice ], [ p.voltDeep, p.volt ] ];
	const tall = Math.floor( ( height - 8 - ( rows.length - 1 ) * 2 ) / rows.length );
	rows.forEach( ( [ deep, color ], row ) => {
		for ( let step = 0; step < steps; step++ ) {
			const x = left + step * band;
			const y = 4 + row * ( tall + 2 );
			ctx.fillStyle = deep;
			ctx.fillRect( x, y, band, tall );
			ctx.fillStyle = dither( ctx, color, step * 2 );
			ctx.fillRect( x, y, band, tall );
		}
	} );
} );

mount( document.getElementById( 'rule-light' ), ( ctx, width, height, p ) => {
	ctx.fillStyle = p.night;
	ctx.fillRect( 0, 0, width, height );
	const radius = Math.floor( Math.min( width / 8, height / 3.2 ) );
	const y = Math.round( height / 2 );
	orb( ctx, Math.round( width * 0.2 ), y, radius, p.hotDeep, p.hot, p );
	orb( ctx, Math.round( width * 0.5 ), y, radius, p.voltDeep, p.volt, p );
	orb( ctx, Math.round( width * 0.8 ), y, radius, p.mossDeep, p.moss, p );
} );

/* Swatches */

const neutral = [
	[ 'ink', 'Outlines on anything the player touches' ],
	[ 'void', 'Sky and empty space' ],
	[ 'night', 'Panels and near scenery' ],
	[ 'dusk', 'Raised surfaces and far scenery' ],
	[ 'haze', 'Borders and inactive marks' ],
	[ 'mist', 'Secondary text and dim lights' ],
	[ 'paper', 'Text and highlights' ],
];

const signal = [
	[ 'hot', 'The player and the main action' ],
	[ 'ice', 'Things to collect or read' ],
	[ 'volt', 'Score, rewards and lit windows' ],
	[ 'moss', 'Safe ground and growth' ],
	[ 'ember', 'Danger. The one color that stays a color in sepia' ],
	[ 'ultra', 'Atmosphere and distance' ],
];

function swatch( [ role, use ], paired ) {
	const item = document.createElement( 'li' );
	item.className = 'sg-swatch';
	const chip = document.createElement( 'div' );
	chip.className = 'sg-swatch__chip';
	const tones = paired ? [ role, `${ role }-deep` ] : [ role ];
	tones.forEach( ( tone ) => {
		const block = document.createElement( 'span' );
		block.style.background = `var(--${ tone })`;
		chip.append( block );
	} );
	const name = document.createElement( 'code' );
	const note = document.createElement( 'small' );
	note.textContent = use;
	item.append( chip, name, note );
	const label = () => {
		const style = getComputedStyle( document.documentElement );
		name.textContent = tones.map( ( tone ) => `${ tone } ${ style.getPropertyValue( `--${ tone }` ).trim() }` ).join( ' / ' );
	};
	painters.push( label );
	label();
	return item;
}

document.getElementById( 'swatches-neutral' ).append( ...neutral.map( ( entry ) => swatch( entry, false ) ) );
document.getElementById( 'swatches-signal' ).append( ...signal.map( ( entry ) => swatch( entry, true ) ) );

/* Look switch */

const themeColor = document.querySelector( 'meta[name="theme-color"]' );
document.querySelectorAll( 'input[name="look"]' ).forEach( ( input ) => {
	input.checked = input.value === getLook();
	input.addEventListener( 'change', () => {
		setLook( input.value );
		sfx.confirm();
	} );
} );

let first = true;
onLook( () => {
	themeColor.content = readPalette().void;
	if ( ! first ) {
		painters.forEach( ( paint ) => paint() );
	}
	first = false;
} );

/* Sound and dialog */

const soundSwitch = document.getElementById( 'sound-switch' );
soundSwitch.checked = ! isMuted();
soundSwitch.addEventListener( 'change', () => {
	setMuted( ! soundSwitch.checked );
	sfx.tap();
} );

document.addEventListener( 'click', ( event ) => {
	const name = event.target.closest( '[data-sfx]' )?.dataset.sfx;
	if ( name ) {
		sfx[ name ]();
	}
} );

const dialog = document.getElementById( 'demo-dialog' );
document.getElementById( 'open-dialog' ).addEventListener( 'click', () => dialog.showModal() );
