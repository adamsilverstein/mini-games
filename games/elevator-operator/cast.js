/**
 * Where everyone is drawn. The simulation only knows who is waiting and who
 * is riding; this gives each of them a place to stand and walks them between
 * places, and keeps the people who have left on screen long enough to see
 * them go: a tip of the hat on the way out, or a stamp and a storm-off.
 *
 * It holds no rules. Whatever it is handed that it does not recognise, it
 * skips, so a missing passenger can never stop the game.
 */

import { SIZES } from './layout.js';

const WALK = 70; // Art pixels a second.
const EXIT_TIME = 2.4;
// Seconds between one passenger stepping out and the next, on screen.
export const STAGGER = 0.11;
// Seconds someone stamps on the spot before storming off.
const STAMP = 0.45;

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
		// Seconds the shaft is lit for a big combo.
		flash: 0,
		// A streak of light up the shaft when a chain is banked: { from, to, age }.
		streak: null,
		// Where the last delivery was, for that streak.
		lastStop: 0,
	};

	/** Takes in what just happened in the run. */
	cast.read = ( run, events, layout ) => {
		const landing = layout.shaftX + layout.shaftW + 2;
		for ( const event of events ) {
			if ( event.type === 'arrive' ) {
				cast.arrived = 0;
			} else if ( event.type === 'deliver' ) {
				cast.actors.delete( event.id );
				// Out one after another, each a beat behind the last, and straight
				// onto the landing: nobody is left walking across an empty shaft.
				const wait = ( event.index || 0 ) * STAGGER;
				cast.ghosts.push( { id: event.id, type: event.kind, x: landing, floor: event.floor, age: -wait, happy: event.happy, storming: false } );
				// The tip rises beside the doors; a combo's tips stack, one above the other, so each reads.
				const column = event.index || 0;
				cast.pops.push( { kind: 'tip', text: event.tip, happy: event.happy, x: landing + 9, floor: event.floor + column * 0.26, age: -wait, span: 1 } );
				if ( event.happy ) {
					cast.salute = 0.6;
				}
			} else if ( event.type === 'combo' ) {
				cast.pops.push( { kind: 'combo', text: `x${ event.times }`, times: event.times, paid: event.paid, x: layout.carX + layout.carW / 2, floor: event.floor + 0.6, age: 0, span: 1.2 } );
				cast.salute = 0.9;
				if ( event.times >= 3 ) {
					cast.flash = 0.07;
				}
			} else if ( event.type === 'chain' ) {
				if ( event.bonus > 0 ) {
					cast.pops.push( { kind: 'chain', text: event.bonus, x: layout.carX + layout.carW + 10, floor: event.floor + 0.7, age: 0, span: 0.9 } );
					cast.streak = { from: cast.lastStop, to: event.floor, age: 0 };
				}
				if ( event.count > 0 ) {
					cast.lastStop = event.floor;
				}
			} else if ( event.type === 'strike' ) {
				const actor = cast.actors.get( event.id );
				cast.actors.delete( event.id );
				// A rider is put out on the far landing to do their stamping, where
				// nobody is queueing, and storms off that way.
				const x = actor && ! event.riding ? actor.x : landing;
				cast.ghosts.push( { id: event.id, type: event.kind, x, floor: event.floor, age: 0, happy: false, storming: true, right: Boolean( event.riding ) } );
			} else if ( event.type === 'starLeft' ) {
				// Off without a word, the way they came.
				const actor = cast.actors.get( event.id );
				cast.actors.delete( event.id );
				cast.ghosts.push( { id: event.id, type: 'star', x: actor && ! event.riding ? actor.x : layout.queueX( 0 ), floor: event.floor, age: STAMP, happy: false, storming: false, away: true } );
			} else if ( event.type === 'left' ) {
				const actor = cast.actors.get( event.id );
				if ( actor ) {
					actor.wave = 1;
				}
			}
		}
	};

	/** Moves everyone toward where they belong. */
	cast.update = ( run, layout, step ) => {
		cast.arrived += step;
		cast.salute = Math.max( 0, cast.salute - step );
		cast.flash = Math.max( 0, cast.flash - step );
		if ( cast.streak ) {
			cast.streak.age += step;
			if ( cast.streak.age > 0.35 ) {
				cast.streak = null;
			}
		}
		const car = run.car;
		const seen = new Set();
		const place = ( passenger, target, inCar, floor ) => {
			seen.add( passenger.id );
			let actor = cast.actors.get( passenger.id );
			if ( ! actor ) {
				// New in the building: they walk in from the outer wall, past the floor's plate.
				actor = { id: passenger.id, type: passenger.type, x: layout.left + SIZES.plate, floor, inCar: false, passenger, wave: 0 };
				cast.actors.set( passenger.id, actor );
			}
			actor.passenger = passenger;
			actor.floor = floor;
			actor.wave = Math.max( 0, ( actor.wave || 0 ) - step );
			if ( inCar && ! actor.inCar ) {
				actor.inCar = true;
				// Hopped in at a kid's stop: there at once.
				actor.x = Math.max( actor.x, target - 6 );
			}
			const gap = target - actor.x;
			actor.x += Math.sign( gap ) * Math.min( Math.abs( gap ), WALK * step );
		};
		// While someone stamps at the head of a queue, the queue keeps its
		// places behind them, so the cross is never over the next in line.
		const queues = new Map();
		for ( const ghost of cast.ghosts ) {
			if ( ghost.storming && ! ghost.right && ghost.age < STAMP ) {
				queues.set( ghost.floor, ( queues.get( ghost.floor ) || 0 ) + 1 );
			}
		}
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
				if ( ghost.age > STAMP ) {
					ghost.x += ( ghost.right ? 1 : -1 ) * WALK * 1.3 * step;
				}
			} else if ( ghost.away ) {
				ghost.x -= WALK * step;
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

	/** Everyone to draw, back to front: those leaving happy, those still here, and anyone storming off on top. */
	cast.list = () => {
		const ghost = ( one ) => ( {
			id: one.id,
			type: one.type,
			x: one.x,
			floor: one.floor,
			passenger: null,
			gone: true,
			storming: one.storming,
			flip: ( one.storming && ! one.right ) || Boolean( one.away ),
			hop: one.storming && one.age < STAMP ? ( Math.floor( one.age * 12 ) % 2 ? 3 : 0 ) : 0,
			// The cross goes with them.
			cross: one.storming,
			// The hat comes up as they step out, and goes back on.
			lift: one.happy && one.age > 0.15 && one.age < 0.8 ? 3 : 0,
			inCar: false,
		} );
		return [
			...cast.ghosts.filter( ( one ) => ! one.storming && one.age >= 0 ).map( ghost ),
			...cast.actors.values(),
			...cast.ghosts.filter( ( one ) => one.storming ).map( ghost ),
		];
	};

	/** The car's settle: down a little as it lands, up, and still. */
	cast.bounce = () => ( cast.arrived < 0.05 ? 2 : cast.arrived < 0.11 ? 1 : cast.arrived < 0.17 ? -1 : 0 );

	cast.reset = () => {
		cast.actors.clear();
		cast.ghosts = [];
		cast.pops = [];
		cast.arrived = 10;
		cast.streak = null;
		cast.flash = 0;
	};

	return cast;
}
