/**
 * What the player sees and hears for each thing that happens in a run: dust,
 * sparkles, praise, sounds, the hearts. It is worked out here, apart from the
 * screen, so the checks can run it in Node over every event a run can make.
 *
 * Positions are art pixels in the world as drawn, lean included. They come
 * from the event, never from the cat, which may already be gone.
 */

/**
 * @param {Object}  event            One event from run.events.
 * @param {Object}  options
 * @param {boolean} options.still     The player asked for reduced motion.
 * @param {boolean} options.firstRun  The player has no best yet, so gets a word of coaching.
 * @param {number}  options.fallen    Lives lost so far in the run, this event included.
 * @return {Object} puffs to add, sounds to play as [name, argument], and what to show.
 */
export function effectsOf( event, { still = false, firstRun = false, fallen = 0 } = {} ) {
	const out = {
		puffs: [],
		sounds: [],
		// Words rising from a spot: { text, x, y }.
		pop: null,
		// A line of coaching: { text, seconds }.
		say: null,
		clearHint: false,
		// The hearts need redrawing; lost and gained say which one to animate.
		lives: false,
		lost: false,
		gained: false,
		announce: '',
		collapse: false,
		// A lost cat to send trotting across the bottom of the screen: { type, coat, dir }.
		trot: null,
	};
	const puff = ( kind, x, y, options = {} ) => out.puffs.push( { kind, x, y, vx: 0, vy: 0, span: 0.4, ...options } );
	const { at } = event;

	switch ( event.type ) {
		case 'drop':
			out.sounds.push( [ 'drop' ] );
			out.clearHint = true;
			break;
		case 'land': {
			const foot = at.y - at.hh;
			puff( 'dust', at.x - at.hw, foot + 1, { vx: -18, vy: 6, span: 0.3 } );
			puff( 'dust', at.x + at.hw, foot + 1, { vx: 18, vy: 6, span: 0.3 } );
			out.sounds.push( [ 'land', at.mass ] );
			if ( event.perfect ) {
				const count = still ? 3 : 9;
				for ( let index = 0; index < count; index++ ) {
					const angle = ( index / count ) * Math.PI * 2;
					puff( 'spark', at.x + Math.cos( angle ) * ( at.hw + 3 ), at.y + Math.sin( angle ) * ( at.hh + 3 ), {
						vx: Math.cos( angle ) * 22,
						vy: Math.sin( angle ) * 22 + 10,
						span: 0.5 + ( index % 3 ) * 0.12,
					} );
				}
				out.sounds.push( [ 'perfect', event.streak ] );
				out.pop = { text: event.streak > 1 ? `Perfect x${ event.streak }` : 'Perfect', x: at.x, y: at.y + at.hh + 8 };
			}
			break;
		}
		case 'fall':
			if ( event.spared ) {
				// Part of an accident already paid for.
				break;
			}
			out.sounds.push( [ 'fall' ] );
			out.lives = true;
			out.lost = true;
			// A hollow heart goes up from where the cat left.
			puff( 'heart', at.x, at.y + at.hh + 4, { vy: 16, span: 1.1 } );
			out.announce = `A cat fell. ${ event.lives } ${ event.lives === 1 ? 'fall' : 'falls' } left.`;
			out.trot = { type: event.cat.type, coat: event.cat.coat, dir: at.x < 0 ? -1 : 1 };
			if ( firstRun && event.stray && event.lives > 0 ) {
				out.say = { text: 'Too far', seconds: 2 };
			} else if ( firstRun && fallen === 1 && event.lives > 0 ) {
				out.say = { text: 'Three falls end the nap', seconds: 2.6 };
			}
			break;
		case 'heal':
			out.lives = true;
			out.gained = true;
			out.sounds.push( [ 'heal' ] );
			out.pop = { text: 'Life back', x: at.x, y: at.y + at.hh + 20 };
			break;
		case 'brink':
			out.sounds.push( [ 'brink' ] );
			break;
		case 'saved': {
			// The tower pulled back from the brink: the big moment.
			out.sounds.push( [ 'saved' ] );
			out.pop = { text: 'Saved', x: at.x, y: at.y + at.hh + 12, big: true };
			const count = still ? 4 : 12;
			for ( let index = 0; index < count; index++ ) {
				const angle = ( index / count ) * Math.PI * 2;
				puff( 'spark', at.x + Math.cos( angle ) * ( at.hw + 4 ), at.y + Math.sin( angle ) * ( at.hh + 4 ), { vx: Math.cos( angle ) * 30, vy: Math.sin( angle ) * 30 + 12, span: 0.7 } );
			}
			break;
		}
		case 'phew':
			// A close scare survived: a breath out, where the eye is.
			out.sounds.push( [ 'phew' ] );
			out.pop = { text: 'Phew', x: at.x, y: at.y + at.hh + 10 };
			break;
		case 'rescue': {
			// A long cat laid across the lean: a row of sparkles along it, and a word, so its job is learned.
			out.pop = { text: 'Nice', x: at.x, y: at.y + at.hh + 10 };
			for ( let index = -2; index <= 2; index++ ) {
				puff( 'spark', at.x + ( index * at.hw ) / 2.5, at.y + at.hh + 3, { vy: 14, span: 0.5 + Math.abs( index ) * 0.1 } );
			}
			break;
		}
		case 'calm':
			out.pop = { text: 'Steady', x: at.x, y: at.y + at.hh + 20 };
			break;
		case 'scramble':
			puff( 'dust', at.x - at.hw, at.y - at.hh + 1, { vx: -10, vy: -8, span: 0.3 } );
			puff( 'dust', at.x + at.hw, at.y - at.hh + 1, { vx: 10, vy: -8, span: 0.3 } );
			out.sounds.push( [ 'scramble' ] );
			break;
		case 'slip':
			puff( 'bang', at.x, at.y + at.hh + 4, { span: 0.6 } );
			break;
		case 'warn':
			out.sounds.push( [ 'warn' ] );
			break;
		case 'hit':
			out.sounds.push( [ { wind: 'gust', mouse: 'squeak', bark: 'bark' }[ event.kind ] ] );
			for ( const cat of event.startled ) {
				puff( 'bang', cat.x + cat.hw, cat.y + cat.hh + 4, { span: 0.6 } );
			}
			break;
		case 'feet':
			puff( 'dust', at.x - 5, at.y + 1, { vx: -14, vy: 5, span: 0.25 } );
			puff( 'dust', at.x + 5, at.y + 1, { vx: 14, vy: 5, span: 0.25 } );
			break;
		case 'collapse':
			out.collapse = true;
			out.sounds.push( [ 'collapse' ] );
			break;
	}
	return out;
}
