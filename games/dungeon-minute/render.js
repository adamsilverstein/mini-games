/**
 * Dungeon minute: the drawing. The rules decide a turn at once; what is
 * here only shows it, in under a tenth of a second, so nothing drawn ever
 * keeps the player waiting.
 */

import { dither, sprite as paint } from '../../design-system/pixel.js';
import { GRID } from './rules.js';
import { TILE, BOARD } from './layout.js';
import { DIRS } from './sim.js';
import { legend, HERO_ART, HELD_SWORD, monsterArt, CHEST, CRATE, ITEM_ART, TILE_ART, DOOR, DOOR_LIT, DOOR_OPEN, TORCH, KEY_HOLLOW, KEY_BONE, KEY_GLINT, PUFF, HIT } from './sprites.js';

// How long a step, a blow or a shove takes to be drawn, in seconds: under a tenth of one.
export const MOVE = 0.08;

// Each sheet of art is painted once for each legend it is drawn with, and stamped from then on: a floor is some
// forty sprites, sixty times a second, on a phone.
const stamps = new WeakMap();

/** Draws a sheet of art at whole pixels, as sprite() in the design system does, from a copy painted once. */
function sprite( ctx, rows, legend, x, y ) {
	let sheets = stamps.get( legend );
	if ( ! sheets ) {
		stamps.set( legend, ( sheets = new Map() ) );
	}
	let sheet = sheets.get( rows );
	if ( ! sheet ) {
		sheet = new OffscreenCanvas( rows[ 0 ].length, rows.length );
		paint( sheet.getContext( '2d' ), rows, legend, 0, 0 );
		sheets.set( rows, sheet );
	}
	ctx.drawImage( sheet, x, y );
}
// How far the hero leans into a blow, in art pixels.
const LUNGE = 5;
// The timings of what is shown, in seconds. None of them holds play up: the rules have already moved on.
export const SHOW = {
	// A struck monster is pale, and 2 pixels further from the hero, for this long; the star where the blow landed, for this.
	flash: 0.07,
	star: 0.05,
	// Dust: three frames.
	puff: 0.18,
	// The hero hit: ember for a tenth of a second, a twentieth off, a tenth on again.
	hurt: 0.25,
	// The old floor is held, its door open, for this long as the hero goes through; then the new one comes up out of the dark.
	leave: 0.08,
	wipe: 0.12,
	// The key's glint changes this often.
	glint: 0.4,
};
// The frame round the screen in the last ten seconds: how wide, and for how much of each beat it is lit.
export const FRAME = { width: 3, lit: 0.3, quick: 0.15, last: 3 };
// Rows of unlit rock drawn round the room, so that a tall screen is not a room floating in nothing.
export const ROCK = { rows: 3 };

/** @return {Object} What is in the middle of being drawn. */
export function createScene() {
	return { hero: null, lunge: null, moves: new Map(), flashes: new Map(), bites: new Map(), crates: [], puffs: [], sparks: [], nudge: null, wipe: 0, hurt: 0, blast: null, warp: null, star: null, leaving: null };
}

/**
 * Something has happened in the run: start showing it.
 *
 * @param {Object}  scene
 * @param {Object}  event As the rules say it.
 * @param {boolean} still Whether reduced motion is asked for: no shake and no flashes.
 */
export function sceneEvent( scene, event, still ) {
	const nudge = ( dir ) => ! still && ( scene.nudge = { dir, left: 0.06 } );
	switch ( event.type ) {
		case 'move':
			scene.hero = { from: event.from, left: MOVE };
			break;
		case 'strike':
			scene.lunge = { dir: event.dir, left: MOVE };
			if ( ! still ) {
				scene.flashes.set( event.id, { dir: event.dir, left: SHOW.flash } );
				// A star on the edge between the hero's tile and the monster's.
				scene.star = { x: event.x, y: event.y, dir: event.dir, left: SHOW.star };
			}
			nudge( event.dir );
			break;
		case 'whiff':
		case 'bump':
		case 'locked':
		case 'smash':
			scene.lunge = { dir: event.dir, left: MOVE };
			break;
		case 'open':
			scene.sparks.push( { x: event.x, y: event.y, left: 0.2, role: 'volt' } );
			break;
		case 'walk':
			scene.moves.set( event.id, { from: event.from, left: MOVE } );
			break;
		case 'bite':
			scene.bites.set( event.id, { to: event.to, left: MOVE } );
			break;
		case 'hurt':
			scene.hurt = still ? 0 : SHOW.hurt;
			nudge( 'down' );
			break;
		case 'die':
			scene.puffs.push( { x: event.x, y: event.y, left: SHOW.puff } );
			scene.moves.delete( event.id );
			break;
		case 'push':
			scene.crates.push( { from: event.from, to: event.to, left: MOVE } );
			break;
		case 'pick':
			scene.sparks.push( { x: event.x, y: event.y, left: 0.2, role: event.kind === 'gold' ? 'volt' : event.kind === 'heart' ? 'ember' : 'ice' } );
			break;
		case 'crumble':
			scene.puffs.push( { x: event.x, y: event.y, left: SHOW.puff } );
			break;
		case 'use':
			if ( event.kind === 'bomb' ) {
				scene.blast = { x: event.x, y: event.y, left: 0.2 };
				nudge( 'down' );
			} else if ( event.kind === 'scroll' ) {
				scene.warp = { from: { x: event.x, y: event.y }, to: event.to, left: 0.18 };
				scene.hero = null;
			}
			break;
		case 'door':
			// The floor that is being left is held for a moment, its door open and the hero going through it.
			scene.leaving = SHOW.leave > 0 && event.floor ? { floor: event.floor, at: event.from, dir: event.dir, left: SHOW.leave } : null;
			break;
		case 'descend':
			Object.assign( scene, { hero: null, lunge: null, crates: [], puffs: [], sparks: [], blast: null, warp: null, star: null, wipe: still || scene.leaving ? 0 : SHOW.wipe, wiped: ! still && Boolean( scene.leaving ) } );
			scene.moves.clear();
			scene.flashes.clear();
			scene.bites.clear();
			break;
	}
}

/** Moves what is being shown on by a step of the clock. */
export function stepScene( scene, step ) {
	for ( const name of [ 'hero', 'lunge', 'nudge', 'blast', 'warp', 'star' ] ) {
		if ( scene[ name ] && ( scene[ name ].left -= step ) <= 0 ) {
			scene[ name ] = null;
		}
	}
	if ( scene.leaving && ( scene.leaving.left -= step ) <= 0 ) {
		// Through the door: now the new floor comes up out of the dark.
		scene.leaving = null;
		scene.wipe = scene.wiped ? SHOW.wipe : 0;
	}
	for ( const map of [ scene.moves, scene.bites, scene.flashes ] ) {
		for ( const [ id, move ] of map ) {
			if ( ( move.left -= step ) <= 0 ) {
				map.delete( id );
			}
		}
	}
	for ( const name of [ 'crates', 'puffs', 'sparks' ] ) {
		scene[ name ] = scene[ name ].filter( ( each ) => ( each.left -= step ) > 0 );
	}
	scene.wipe = Math.max( 0, scene.wipe - step );
	scene.hurt = Math.max( 0, scene.hurt - step );
}

// A legend that paints every letter one colour: for the flash of a blow that lands. One for each colour, kept.
const flats = new Map();
function flat( colour ) {
	if ( ! flats.has( colour ) ) {
		flats.set( colour, new Proxy( {}, { get: ( unused, letter ) => ( letter === '.' ? undefined : colour ) } ) );
	}
	return flats.get( colour );
}

// The legend for a palette, kept for as long as the palette is: the look changes it, and nothing else does.
const legends = new WeakMap();
function keyFor( palette ) {
	if ( ! legends.has( palette ) ) {
		legends.set( palette, legend( palette ) );
	}
	return legends.get( palette );
}

/** Something faded: every other pixel of its inside, in one pale colour, and no outline. */
function faded( ctx, rows, colour, x, y ) {
	ctx.fillStyle = colour;
	rows.forEach( ( row, rowIndex ) => {
		for ( let column = 0; column < row.length; column++ ) {
			if ( row[ column ] !== '.' && row[ column ] !== 'k' && ( column + rowIndex ) % 2 === 0 ) {
				ctx.fillRect( x + column, y + rowIndex, 1, 1 );
			}
		}
	} );
}

/** A tile of plain stone floor: dark, with a few specks that are always in the same places. */
function floorTile( ctx, palette, x, y, column, row ) {
	ctx.fillStyle = palette.night;
	ctx.fillRect( x, y, TILE, TILE );
	ctx.fillStyle = palette.void;
	ctx.fillRect( x + TILE - 1, y, 1, TILE );
	ctx.fillRect( x, y + TILE - 1, TILE, 1 );
	ctx.fillStyle = palette.dusk;
	const seed = ( column * 37 + row * 101 ) % 16;
	ctx.fillRect( x + 2 + ( seed % 7 ), y + 3 + ( ( seed * 3 ) % 8 ), 2, 1 );
	ctx.fillRect( x + 9 - ( seed % 5 ), y + 11 - ( seed % 4 ), 1, 1 );
}

/** Whether a brick, by its place, is one of the one in four that shows its age. */
const worn = ( column, row, course ) => ( column * 7 + row * 13 + course * 5 + 40 ) % 4 === 0;

/**
 * A tile of wall: two courses of brick, lit from the top left. Deeper
 * down the walls show their age: moss on some bricks from the fourth
 * floor, a crack in some from the seventh.
 */
function wallTile( ctx, palette, x, y, column, row, depth = 1 ) {
	ctx.fillStyle = palette.dusk;
	ctx.fillRect( x, y, TILE, TILE );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( x, y + 7, TILE, 1 );
	ctx.fillRect( x, y + 15, TILE, 1 );
	const shift = ( column + row ) % 2 ? 4 : 11;
	const lower = ( shift + 8 ) % 16;
	ctx.fillRect( x + shift, y, 1, 7 );
	ctx.fillRect( x + lower, y + 8, 1, 7 );
	// One line of light, along the top of the tile.
	ctx.fillStyle = palette.haze;
	ctx.fillRect( x, y, shift, 1 );
	ctx.fillRect( x + shift + 1, y, TILE - shift - 1, 1 );
	for ( const [ course, joint ] of [ [ 0, shift ], [ 1, lower ] ] ) {
		if ( depth < 4 || ! worn( column, row, course ) ) {
			continue;
		}
		const from = x + ( ( joint + 3 ) % 12 );
		if ( depth >= 7 ) {
			// A crack, two pixels of ink down from the top of the brick.
			ctx.fillStyle = palette.ink;
			ctx.fillRect( from + 2, y + course * 8 + 1, 1, 2 );
		} else {
			// Moss along the foot of the brick.
			ctx.fillStyle = palette.mossDeep;
			ctx.fillRect( from, y + course * 8 + 6, 2, 1 );
			ctx.fillRect( from + 3, y + course * 8 + 6, 1, 1 );
		}
	}
}

/** A tile of the rock the room is cut from: the same bricks, unlit. */
function rockTile( ctx, palette, x, y, column, row ) {
	ctx.fillStyle = palette.night;
	ctx.fillRect( x, y, TILE, TILE );
	ctx.fillStyle = palette.void;
	ctx.fillRect( x, y + 7, TILE, 1 );
	ctx.fillRect( x, y + 15, TILE, 1 );
	const shift = ( column + row ) % 2 ? 4 : 11;
	ctx.fillRect( x + shift, y, 1, 7 );
	ctx.fillRect( x + ( ( shift + 8 ) % 16 ), y + 8, 1, 7 );
}

/**
 * The rock round a room whose ring of wall has its corner at x, y: so
 * many rows of it on every side, the outermost half lost in the dark.
 * Only what is between `top` and `bottom` is drawn, so the HUD and the
 * foot of the screen keep their plain ground.
 */
function rock( ctx, palette, x, y, across, down, top, bottom, width ) {
	ctx.save();
	ctx.beginPath();
	ctx.rect( 0, top, width, Math.max( 0, bottom - top ) );
	ctx.clip();
	for ( let row = -ROCK.rows; row < down + ROCK.rows; row++ ) {
		for ( let column = -ROCK.rows; column < across + ROCK.rows; column++ ) {
			if ( row >= 0 && row < down && column >= 0 && column < across ) {
				continue;
			}
			rockTile( ctx, palette, x + column * TILE, y + row * TILE, column, row );
		}
	}
	// The outermost row fades into the dark.
	ctx.fillStyle = dither( ctx, palette.void, 8 );
	const far = ROCK.rows * TILE;
	ctx.fillRect( x - far, y - far, across * TILE + far * 2, TILE );
	ctx.fillRect( x - far, y + down * TILE + far - TILE, across * TILE + far * 2, TILE );
	ctx.fillRect( x - far, y - far + TILE, TILE, down * TILE + far * 2 - TILE * 2 );
	ctx.fillRect( x + across * TILE + far - TILE, y - far + TILE, TILE, down * TILE + far * 2 - TILE * 2 );
	ctx.restore();
}

/**
 * How many blows a monster will still take, when it is more than one: a
 * row of ember pips on ink over its head, clear of its sprite.
 */
function pips( ctx, palette, x, y, count ) {
	const wide = count * 3 + 1;
	const left = x + Math.floor( ( TILE - wide ) / 2 );
	ctx.fillStyle = palette.ink;
	ctx.fillRect( left, y - 4, wide, 4 );
	ctx.fillStyle = palette.ember;
	for ( let pip = 0; pip < count; pip++ ) {
		ctx.fillRect( left + 1 + pip * 3, y - 3, 2, 2 );
	}
}

/** How far through a movement something is, from where it was (0) to where it is (1). */
const through = ( move ) => 1 - Math.max( 0, move.left ) / MOVE;

/**
 * Draws the floor, everything on it and the foot of the screen.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object}  options
 * @param {Object}  options.run     The run, as the rules keep it.
 * @param {Object}  options.layout  From createLayout().
 * @param {Object}  options.palette From readPalette().
 * @param {Object}  options.scene   From createScene().
 * @param {number}  options.time    Seconds, for what flickers and breathes.
 * @param {boolean} options.still   Whether reduced motion is asked for.
 * @param {boolean} options.low     Whether these are the last ten seconds.
 * @param {Array}   options.pockets Where the two pockets are, in art pixels.
 * @param {Object}  options.keyBox  Where the key is shown.
 * @param {Object}  options.aim     A tile to point at, on a first run: { x, y } or null.
 */
export function drawScene( ctx, { run, layout, palette, scene, time, still, low, pockets, keyBox, aim } ) {
	const key = keyFor( palette );
	// For the moment the hero goes through the door it is still the old floor that is shown, with the door open.
	const { leaving } = scene;
	const floor = leaving ? leaving.floor : run.floor;
	const hero = leaving ? { ...run.hero, ...leaving.at, key: true } : run.hero;
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, layout.width, layout.height );

	// A blow nudges the whole floor a pixel the way it went.
	const [ nx, ny ] = scene.nudge ? DIRS[ scene.nudge.dir ] : [ 0, 0 ];
	const px = ( column ) => layout.x( column ) + nx;
	const py = ( row ) => layout.y( row ) + ny;
	const beat = still ? 0 : Math.floor( time * 2.5 );

	// The rock the room is cut from, between the HUD and the foot of the screen.
	rock( ctx, palette, px( -1 ), py( -1 ), GRID.w + 2, GRID.h + 2, layout.top, layout.ground, layout.width );

	for ( let row = -1; row <= GRID.h; row++ ) {
		for ( let column = -1; column <= GRID.w; column++ ) {
			const ring = row < 0 || column < 0 || row >= GRID.h || column >= GRID.w;
			const tile = ring ? '#' : floor.tiles[ row * GRID.w + column ];
			if ( tile === '#' ) {
				wallTile( ctx, palette, px( column ), py( row ), column, row, floor.depth );
				continue;
			}
			floorTile( ctx, palette, px( column ), py( row ), column, row );
			if ( tile === '^' ) {
				// Spikes do not hurt whoever is already standing on them: under the hero they are drawn down, so that it does not look as if they should.
				const under = hero.x === column && hero.y === row;
				sprite( ctx, floor.spikesUp && ! under ? TILE_ART.spikesUp : TILE_ART.spikesDown, key, px( column ), py( row ) );
			} else if ( tile === '~' ) {
				// Rubble, paler than the floor, under the cracks.
				ctx.fillStyle = dither( ctx, palette.dusk, 8 );
				ctx.fillRect( px( column ) + 1, py( row ) + 1, TILE - 2, TILE - 2 );
				sprite( ctx, TILE_ART.crumble, key, px( column ), py( row ) );
			} else if ( tile === 'o' ) {
				sprite( ctx, TILE_ART.pit, key, px( column ), py( row ) );
			}
		}
	}

	// The door: lit, and blinking, once there is a key to open it with.
	const open = hero.key || hero.spare > 0;
	sprite( ctx, leaving ? DOOR_OPEN : open && ( still || Math.floor( time * 4 ) % 2 === 0 ) ? DOOR_LIT : DOOR, key, px( floor.exit.x ), py( floor.exit.y ) );
	for ( const torch of floor.torches ) {
		sprite( ctx, TORCH[ still ? 0 : Math.floor( time * 7 + torch.x ) % 2 ], key, px( torch.x ), py( torch.y ) );
	}

	for ( const [ index, item ] of floor.items ) {
		const [ column, row ] = [ index % GRID.w, Math.floor( index / GRID.w ) ];
		// The key bobs, so that it is the first thing seen.
		const bob = item.kind === 'key' && ! still && beat % 2 ? -1 : 0;
		sprite( ctx, ITEM_ART[ item.kind ], key, px( column ), py( row ) + bob );
		if ( item.kind === 'key' ) {
			// And glints, two ways by turns; with reduced motion, the first way only.
			sprite( ctx, KEY_GLINT[ still ? 0 : Math.floor( time / SHOW.glint ) % 2 ], key, px( column ), py( row ) + bob );
		}
	}
	for ( const [ index, block ] of floor.blocks ) {
		let [ x, y ] = [ px( index % GRID.w ), py( Math.floor( index / GRID.w ) ) ];
		const pushed = block.kind === 'crate' && scene.crates.find( ( each ) => each.to.x === index % GRID.w && each.to.y === Math.floor( index / GRID.w ) );
		if ( pushed ) {
			const share = 1 - through( pushed );
			x += Math.round( ( pushed.from.x - pushed.to.x ) * TILE * share );
			y += Math.round( ( pushed.from.y - pushed.to.y ) * TILE * share );
		}
		sprite( ctx, block.kind === 'crate' ? CRATE : CHEST, key, x, y );
	}

	// The tile a first run points at: four corners round it, blinking.
	if ( aim && ( still || Math.floor( time * 3 ) % 2 === 0 ) ) {
		const [ x, y ] = [ px( aim.x ), py( aim.y ) ];
		ctx.fillStyle = palette.paper;
		for ( const [ cx, cy ] of [ [ 0, 0 ], [ TILE - 4, 0 ], [ 0, TILE - 1 ], [ TILE - 4, TILE - 1 ] ] ) {
			ctx.fillRect( x + cx, y + cy, 4, 1 );
		}
		for ( const [ cx, cy ] of [ [ 0, 0 ], [ TILE - 1, 0 ], [ 0, TILE - 4 ], [ TILE - 1, TILE - 4 ] ] ) {
			ctx.fillRect( x + cx, y + cy, 1, 4 );
		}
	}

	// How many blows each will still take is drawn last of all, over the hero too, so that it is never hidden.
	const marked = [];
	for ( const monster of floor.monsters ) {
		let [ x, y ] = [ px( monster.x ), py( monster.y ) ];
		const move = scene.moves.get( monster.id );
		if ( move ) {
			const share = 1 - through( move );
			x += Math.round( ( move.from.x - monster.x ) * TILE * share );
			y += Math.round( ( move.from.y - monster.y ) * TILE * share );
		}
		const bite = scene.bites.get( monster.id );
		if ( bite ) {
			// A bite: a lean at the hero and back.
			const lean = Math.round( LUNGE * ( 1 - Math.abs( through( bite ) * 2 - 1 ) ) );
			x += Math.sign( bite.to.x - monster.x ) * lean;
			y += Math.sign( bite.to.y - monster.y ) * lean;
		}
		const frames = monsterArt( monster );
		const rows = frames[ ( beat + monster.id ) % frames.length ];
		const flash = scene.flashes.get( monster.id );
		if ( flash ) {
			// Struck: pale, and knocked two pixels the way the blow went. Only drawn so: it has not moved.
			sprite( ctx, rows, flat( palette.paper ), x + DIRS[ flash.dir ][ 0 ] * 2, y + DIRS[ flash.dir ][ 1 ] * 2 );
		} else if ( monster.kind === 'ghost' && ! monster.solid ) {
			faded( ctx, rows, palette.mist, x, y );
		} else {
			sprite( ctx, rows, key, x, y );
		}
		if ( monster.hp > 1 && monster.awake ) {
			marked.push( [ x, y, monster.hp ] );
		}
	}

	// The hero, last, so that nothing is drawn over it.
	let [ hx, hy ] = [ px( hero.x ), py( hero.y ) ];
	if ( scene.hero ) {
		const share = 1 - through( scene.hero );
		hx += Math.round( ( scene.hero.from.x - hero.x ) * TILE * share );
		hy += Math.round( ( scene.hero.from.y - hero.y ) * TILE * share );
	}
	if ( leaving ) {
		// Half way into the doorway.
		hx += DIRS[ leaving.dir ][ 0 ] * 8;
		hy += DIRS[ leaving.dir ][ 1 ] * 8;
	} else if ( scene.lunge ) {
		const lean = Math.round( LUNGE * ( 1 - Math.abs( through( scene.lunge ) * 2 - 1 ) ) );
		hx += DIRS[ scene.lunge.dir ][ 0 ] * lean;
		hy += DIRS[ scene.lunge.dir ][ 1 ] * lean;
	}
	const art = HERO_ART[ run.who ][ beat % 2 ];
	// Hit: the hero blinks ember twice, a tenth of a second each with a twentieth between, unless nothing is to flash.
	const since = SHOW.hurt - scene.hurt;
	const sore = scene.hurt > 0 && ! still && ( since < 0.1 || since >= 0.15 );
	if ( ! scene.warp || scene.warp.left < 0.09 ) {
		sprite( ctx, art, sore ? flat( palette.ember ) : key, hx, hy );
		if ( hero.attack > 1 ) {
			sprite( ctx, HELD_SWORD, sore ? flat( palette.ember ) : key, hx, hy + ( beat % 2 ) );
		}
	}
	for ( const [ x, y, count ] of marked ) {
		pips( ctx, palette, x, y, count );
	}
	if ( scene.star ) {
		// Where the blow landed: a star on the edge the two tiles share.
		sprite( ctx, HIT, key, px( scene.star.x ) - DIRS[ scene.star.dir ][ 0 ] * 8, py( scene.star.y ) - DIRS[ scene.star.dir ][ 1 ] * 8 );
	}

	// What is left behind for a moment: dust where something fell, a glint where something was taken.
	for ( const puff of scene.puffs ) {
		const frame = Math.min( PUFF.length - 1, Math.floor( ( ( SHOW.puff - puff.left ) / SHOW.puff ) * PUFF.length ) );
		sprite( ctx, PUFF[ Math.max( 0, frame ) ], key, px( puff.x ), py( puff.y ) );
	}
	for ( const spark of scene.sparks ) {
		const gone = 1 - spark.left / 0.2;
		const out = Math.round( gone * 5 );
		// Gold rises as it scatters.
		const lift = spark.role === 'volt' ? Math.round( gone * 3 ) : 0;
		ctx.fillStyle = palette[ spark.role ];
		for ( const [ dx, dy ] of [ [ 0, -1 ], [ 1, 0 ], [ 0, 1 ], [ -1, 0 ] ] ) {
			ctx.fillRect( px( spark.x ) + 7 + dx * ( 3 + out ), py( spark.y ) + 7 + dy * ( 3 + out ) - lift, 2, 2 );
		}
	}
	if ( scene.blast ) {
		// The bomb: the eight tiles round the hero, lit for a moment.
		const share = scene.blast.left / 0.2;
		ctx.fillStyle = dither( ctx, share > 0.5 || still ? palette.paper : palette.volt, still ? 6 : Math.round( share * 12 ) );
		for ( let row = scene.blast.y - 1; row <= scene.blast.y + 1; row++ ) {
			for ( let column = scene.blast.x - 1; column <= scene.blast.x + 1; column++ ) {
				if ( ( row !== scene.blast.y || column !== scene.blast.x ) && row >= 0 && column >= 0 && row < GRID.h && column < GRID.w ) {
					ctx.fillRect( px( column ), py( row ), TILE, TILE );
				}
			}
		}
	}
	if ( scene.warp ) {
		// The scroll: a column of light where the hero was, and where the hero is.
		ctx.fillStyle = dither( ctx, palette.ice, still ? 6 : Math.round( ( scene.warp.left / 0.18 ) * 12 ) );
		for ( const spot of [ scene.warp.from, scene.warp.to ] ) {
			ctx.fillRect( px( spot.x ) + 3, py( spot.y ) - 6, 10, TILE + 6 );
		}
	}
	if ( scene.wipe > 0 ) {
		// A new floor comes up out of the dark, in a tenth of a second.
		ctx.fillStyle = dither( ctx, palette.void, Math.round( ( scene.wipe / SHOW.wipe ) * 14 ) );
		ctx.fillRect( layout.ox, layout.oy, BOARD.width, BOARD.height );
	}

	// The last ten seconds: a frame closes round the screen under the HUD and beats with the clock, lit for the
	// first part of every second and dim for the rest; twice a second in the last three. With reduced motion it is simply lit.
	if ( low && ! run.over ) {
		const into = Math.ceil( run.time ) - run.time;
		const lit = still || ( run.time <= FRAME.last ? into % 0.5 < FRAME.quick : into < FRAME.lit );
		ctx.fillStyle = lit ? palette.ember : dither( ctx, palette.emberDeep, 8 );
		const wide = FRAME.width;
		ctx.fillRect( 0, layout.top, layout.width, wide );
		ctx.fillRect( 0, layout.top, wide, layout.height - layout.top );
		ctx.fillRect( layout.width - wide, layout.top, wide, layout.height - layout.top );
		ctx.fillRect( 0, layout.height - wide, layout.width, wide );
	}

	// The foot of the screen: what is in each pocket, and the key.
	( pockets || [] ).forEach( ( box, index ) => {
		if ( ! box || ! box.width ) {
			return;
		}
		ctx.fillStyle = palette.night;
		ctx.fillRect( box.x, box.y, box.width, box.height );
		const item = run.slots[ index ];
		if ( item ) {
			sprite( ctx, ITEM_ART[ item ], key, box.x + Math.floor( ( box.width - TILE ) / 2 ), box.y + Math.floor( ( box.height - TILE ) / 2 ) );
		}
	} );
	if ( keyBox && keyBox.width ) {
		const rows = hero.key ? ITEM_ART.key : hero.spare > 0 ? KEY_BONE : KEY_HOLLOW;
		sprite( ctx, rows, key, keyBox.x + Math.floor( ( keyBox.width - TILE ) / 2 ), keyBox.y + Math.floor( ( keyBox.height - TILE ) / 2 ) );
	}
}

/**
 * The picture on the title: a strip of dungeon with the hero, the key, a
 * slime and the door, as big as its room allows.
 *
 * @return {{x: number, y: number, width: number, height: number}} Where it was drawn; no height if there was no room.
 */
export function drawTitle( ctx, { zone, width, height, palette, time, still, who = 'scout' } ) {
	const key = keyFor( palette );
	ctx.fillStyle = palette.void;
	ctx.fillRect( 0, 0, width, height );
	const across = 7;
	// The strip of dungeon is three tiles tall; with room for it, a row of rock above and below.
	const fit = ( rows ) => [ 2, 1 ].find( ( scale ) => across * TILE * scale <= zone.width && rows * TILE * scale <= zone.height );
	const rocky = fit( 5 ) === fit( 3 ) && fit( 5 ) !== undefined;
	const down = rocky ? 5 : 3;
	const size = fit( down );
	if ( ! size ) {
		return { x: zone.x, y: zone.y, width: 0, height: 0 };
	}
	const x = zone.x + Math.floor( ( zone.width - across * TILE * size ) / 2 );
	const y = zone.y + Math.floor( ( zone.height - down * TILE * size ) / 2 );
	// Drawn small on a sheet of its own, then set down at whole pixels.
	const sheets = ( drawTitle.sheets ||= {} );
	const sheet = ( sheets[ down ] ||= new OffscreenCanvas( across * TILE, down * TILE ) );
	const art = sheet.getContext( '2d' );
	const top = rocky ? TILE : 0;
	if ( rocky ) {
		for ( let column = 0; column < across; column++ ) {
			rockTile( art, palette, column * TILE, 0, column, -1 );
			rockTile( art, palette, column * TILE, 4 * TILE, column, 3 );
		}
		art.fillStyle = dither( art, palette.void, 8 );
		art.fillRect( 0, 0, across * TILE, 8 );
		art.fillRect( 0, 5 * TILE - 8, across * TILE, 8 );
	}
	for ( let column = 0; column < across; column++ ) {
		wallTile( art, palette, column * TILE, top, column, 0 );
		floorTile( art, palette, column * TILE, top + TILE, column, 1 );
		wallTile( art, palette, column * TILE, top + 2 * TILE, column, 2 );
	}
	const beat = still ? 0 : Math.floor( time * 2.5 );
	sprite( art, DOOR, key, 5 * TILE, top );
	sprite( art, TORCH[ still ? 0 : Math.floor( time * 7 ) % 2 ], key, TILE, top );
	sprite( art, TORCH[ still ? 0 : Math.floor( time * 7 + 1 ) % 2 ], key, 3 * TILE, top );
	sprite( art, HERO_ART[ who ][ beat % 2 ], key, TILE, top + TILE );
	const bob = ! still && beat % 2 ? -1 : 0;
	sprite( art, ITEM_ART.key, key, 3 * TILE - 8, top + TILE + bob );
	sprite( art, KEY_GLINT[ still ? 0 : Math.floor( time / SHOW.glint ) % 2 ], key, 3 * TILE - 8, top + TILE + bob );
	const slime = monsterArt( { kind: 'slime', ready: true } );
	sprite( art, slime[ ( beat + 1 ) % 2 ], key, 4 * TILE, top + TILE );
	sprite( art, CHEST, key, 6 * TILE - 8, top + TILE );
	ctx.imageSmoothingEnabled = false;
	ctx.drawImage( sheet, x, y, across * TILE * size, down * TILE * size );
	return { x, y, width: across * TILE * size, height: down * TILE * size };
}
