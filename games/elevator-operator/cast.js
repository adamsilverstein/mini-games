/**
 * Where everyone is drawn. The simulation only knows who is waiting and who
 * is riding; this gives each of them a place to stand and walks them between
 * places, and keeps the people who have left on screen long enough to see
 * them go: a tip of the hat on the way out, or a stamp and a storm-off.
 *
 * It holds no rules. Whatever it is handed that it does not recognise, it
 * skips, so a missing passenger can never stop the game.
 */

import { TIPS } from './rules.js';
import { SIZES } from './layout.js';

const WALK = 70; // Art pixels a second.
const EXIT_TIME = 2.4;
// Seconds between one passenger stepping out and the next, on screen.
export const STAGGER = 0.11;

export function createCast() {
	const cast = {
		// Passengers still in the building, by id.
		actors: new Map(),
		// Those who have left: on their way out, happy or not.
		ghosts: [],
		// Numbers and marks that rise and fade.
		pops: [],
		// Seconds since the car last arrived, for its bounce.
		arrived: 10,
		// Seconds the operator's salute lasts.
		salute: 0,
	};

	/** Takes in what just happened in the run. */
	cast.read = ( run, events, layout ) => {
		for ( const event of events ) {
			if ( event.type === 'arrive' ) {
				cast.arrived = 0;
			} else if ( event.type === 'deliver' ) {
				const actor = cast.actors.get( event.id );
				cast.actors.delete( event.id );
				const x = actor ? actor.x : layout.seatX( 0 );
				// Out one after another, each a beat behind the last.
				const wait = ( event.index || 0 ) * STAGGER;
				cast.ghosts.push( { id: event.id, type: event.kind, x, floor: event.floor, age: -wait, happy: event.happy, storming: false } );
				// The tip rises beside the doors; a combo's tips fan out so each reads.
				const column = event.index || 0;
				cast.pops.push( { kind: 'tip', text: event.tip, x: layout.shaftX + layout.shaftW + 9 + ( column % 2 ) * 24, floor: event.floor + ( column > 1 ? 0.35 : 0 ), age: -wait, span: 0.9 } );
				if ( event.happy ) {
					cast.salute = 0.5;
				}
			} else if ( event.type === 'combo' ) {
				cast.pops.push( { kind: 'combo', text: `x${ TIPS.combo[ Math.min( event.count, TIPS.combo.length - 1 ) ] }`, x: layout.carX + layout.carW / 2, floor: event.floor + 0.55, age: 0, span: 1.1 } );
			} else if ( event.type === 'strike' ) {
				const actor = cast.actors.get( event.id );
				cast.actors.delete( event.id );
				const x = actor ? actor.x : layout.queueX( 0 );
				cast.ghosts.push( { id: event.id, type: event.kind, x, floor: event.floor, age: 0, happy: false, storming: true } );
				cast.pops.push( { kind: 'strike', x: Math.round( x ) + 1, floor: event.floor, age: 0, span: 1.2 } );
			}
		}
	};

	/** Moves everyone toward where they belong. */
	cast.update = ( run, layout, step ) => {
		cast.arrived += step;
		cast.salute = Math.max( 0, cast.salute - step );
		const car = run.car;
		const seen = new Set();
		const place = ( passenger, target, inCar, floor ) => {
			seen.add( passenger.id );
			let actor = cast.actors.get( passenger.id );
			if ( ! actor ) {
				// New in the building: they walk in from the outer wall, past the floor's plate.
				actor = { id: passenger.id, type: passenger.type, x: layout.left + SIZES.plate, floor, inCar: false, passenger };
				cast.actors.set( passenger.id, actor );
			}
			actor.passenger = passenger;
			actor.floor = floor;
			if ( inCar && ! actor.inCar ) {
				actor.inCar = true;
			}
			const gap = target - actor.x;
			actor.x += Math.sign( gap ) * Math.min( Math.abs( gap ), WALK * step );
		};
		const queues = new Map();
		for ( const waiter of run.waiting ) {
			const index = queues.get( waiter.from ) || 0;
			queues.set( waiter.from, index + 1 );
			let target = layout.queueX( index );
			if ( car.boarding?.id === waiter.id ) {
				// Stepping in: from the head of the queue to their place, over the time it takes them.
				const done = 1 - Math.max( 0, car.boarding.left ) / car.boarding.full;
				const from = layout.queueX( 0 );
				const actor = cast.actors.get( waiter.id );
				target = from + ( layout.seatX( run.riders.length ) - from ) * done;
				if ( actor ) {
					// Paced by the simulation, not by the walk.
					actor.x = Math.max( actor.x, target );
				}
			}
			place( waiter, target, false, waiter.from );
		}
		run.riders.forEach( ( rider, index ) => place( rider, layout.seatX( index ), true, car.pos ) );
		for ( const id of cast.actors.keys() ) {
			if ( ! seen.has( id ) ) {
				// Gone without a word from the run (a new session, a debug jump).
				cast.actors.delete( id );
			}
		}
		for ( const ghost of cast.ghosts ) {
			ghost.age += step;
			if ( ghost.storming ) {
				// A stamp on the spot, then off to the street.
				if ( ghost.age > 0.45 ) {
					ghost.x -= WALK * 1.3 * step;
				}
			} else if ( ghost.age > 0.1 ) {
				ghost.x += WALK * 0.75 * step;
			}
		}
		cast.ghosts = cast.ghosts.filter( ( ghost ) => ghost.age < EXIT_TIME && ghost.x > layout.left - 12 && ghost.x < layout.right - 10 );
		for ( const pop of cast.pops ) {
			pop.age += step;
		}
		cast.pops = cast.pops.filter( ( pop ) => pop.age < pop.span );
	};

	/** Everyone to draw, back to front. */
	cast.list = () => {
		const list = [];
		for ( const ghost of cast.ghosts ) {
			const stamping = ghost.storming && ghost.age < 0.45;
			list.push( {
				id: ghost.id,
				type: ghost.type,
				x: ghost.x,
				floor: ghost.floor,
				passenger: null,
				gone: true,
				storming: ghost.storming,
				flip: ghost.storming,
				hop: stamping ? ( Math.floor( ghost.age * 12 ) % 2 ? 3 : 0 ) : 0,
				// The hat comes up as they step out, and goes back on.
				lift: ghost.happy && ghost.age > 0.15 && ghost.age < 0.8 ? 3 : 0,
				// Still in the car until their turn to step out.
				inCar: ghost.age < 0,
			} );
		}
		for ( const actor of cast.actors.values() ) {
			list.push( actor );
		}
		return list;
	};

	/** The car's settle: down a little as it lands, up, and still. */
	cast.bounce = () => ( cast.arrived < 0.05 ? 2 : cast.arrived < 0.11 ? 1 : cast.arrived < 0.17 ? -1 : 0 );

	cast.reset = () => {
		cast.actors.clear();
		cast.ghosts = [];
		cast.pops = [];
		cast.arrived = 10;
	};

	return cast;
}
