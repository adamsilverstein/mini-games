/**
 * Checks the pull: node games/pocket-puzzle/tools/check-input.mjs
 *
 * One rule: the aim shown while pulling is the aim that fires. This drives
 * input.js with made-up thumb paths (arcs, creeps, holds, flicks and wobbly
 * lifts) at several frame rates and confirms that what is reported at the
 * lift is exactly what was last reported while pulling. It also confirms
 * that a pull resting on a power notch shows that notch.
 */

const listeners = {};
const surface = {
	addEventListener: ( type, handler ) => ( listeners[ type ] = handler ),
	setPointerCapture() {},
};
globalThis.document = { addEventListener() {} };
const stage = {
	width: 195,
	canvas: { getBoundingClientRect: () => ( { width: 390 } ) },
	point: ( event ) => ( { x: event.clientX / 2, y: event.clientY / 2 } ),
};

const { CANCEL_RADIUS, createInput } = await import( '../input.js' );

let shown = null;
let fired = null;
const input = createInput( {
	surface,
	stage,
	canStart: () => true,
	onDrag: ( drag ) => ( shown = { angle: drag.angle, power: drag.power, cancel: drag.cancel } ),
	onRelease: ( drag ) => ( fired = { angle: drag.angle, power: drag.power, cancel: drag.cancel } ),
	onKey: () => false,
} );

const failures = [];

/**
 * Plays one pull.
 *
 * @param {string}   name
 * @param {Function} path     Time in ms to an [ x, y ] offset from the start, in CSS pixels.
 * @param {number}   duration Ms until the lift.
 * @param {number}   frame    Ms between frames.
 * @return {Object} What fired.
 */
function pull( name, path, duration, frame ) {
	const event = ( time ) => {
		const [ x, y ] = path( time );
		return { pointerId: 1, pointerType: 'touch', clientX: 195 + x, clientY: 430 + y, type: 'pointermove' };
	};
	shown = null;
	fired = null;
	listeners.pointerdown( event( 0 ) );
	let nextFrame = frame;
	// Thumb samples arrive every 4 ms, out of step with the frames.
	for ( let time = 4; time <= duration; time += 4 ) {
		listeners.pointermove( event( time ) );
		while ( nextFrame <= time ) {
			input.tick( frame / 1000 );
			nextFrame += frame;
		}
	}
	listeners.pointerup( { ...event( duration ), type: 'pointerup' } );
	if ( ! fired || ! shown || fired.cancel !== shown.cancel || ( ! fired.cancel && ( fired.angle !== shown.angle || fired.power !== shown.power ) ) ) {
		failures.push( `${ name } at ${ Math.round( 1000 / frame ) } fps: showed ${ JSON.stringify( shown ) } but fired ${ JSON.stringify( fired ) }` );
	}
	return fired;
}

const PATHS = {
	// The cases QA found: a slow arc lifted while moving, a slow outward creep, and a pull that is held.
	'slow arc': [ ( t ) => [ -80 * Math.cos( t / 1300 ), 80 * Math.sin( t / 1300 ) ], 1500 ],
	'slow creep': [ ( t ) => [ -0.03 * t, 0.045 * t ], 1800 ],
	'pull and hold': [ ( t ) => [ -75 * Math.min( 1, t / 250 ), 50 * Math.min( 1, t / 250 ) ], 750 ],
	'quick flick': [ ( t ) => [ 0, Math.min( 110, t * 1.4 ) ], 90 ],
	'short flick': [ ( t ) => [ t * 0.9, t * 0.3 ], 40 ],
	'wobbly lift': [ ( t ) => [ ( t > 780 ? ( t - 780 ) * 0.4 : 0 ) - 60, 70 - ( t > 780 ? ( t - 780 ) * 0.3 : 0 ) ], 800 ],
	'tremor': [ ( t ) => [ 40 + Math.sin( t / 7 ) * 1.5, -85 + Math.cos( t / 11 ) * 1.5 ], 900 ],
	'out and back': [ ( t ) => [ 0, 90 * Math.sin( ( Math.PI * t ) / 1000 ) ], 990 ],
	'tap': [ () => [ 1, 1 ], 60 ],
};

let pulls = 0;
for ( const [ name, [ path, duration ] ] of Object.entries( PATHS ) ) {
	for ( const frame of [ 1000 / 144, 1000 / 60, 1000 / 30, 1000 / 20 ] ) {
		pull( name, path, duration, frame );
		pulls++;
	}
}

// A pull resting on each notch shows that notch: full power arrives at exactly 115 pixels.
for ( let power = 1; power <= 20; power++ ) {
	const length = CANCEL_RADIUS + ( power - 1 ) * 5;
	const result = pull( `rest on notch ${ power }`, ( t ) => [ 0, Math.min( length, t * 0.5 ) ], 700, 1000 / 60 );
	pulls++;
	if ( result.cancel || result.power !== power ) {
		failures.push( `a pull resting at ${ length } pixels should show power ${ power }, not ${ result.cancel ? 'cancel' : result.power }` );
	}
}

console.log( `${ pulls } pulls checked: the aim shown is the aim fired.` );
if ( failures.length ) {
	console.error( `\n${ failures.length } problems:` );
	failures.forEach( ( message ) => console.error( `  ${ message }` ) );
	process.exit( 1 );
}
console.log( 'All good.' );
