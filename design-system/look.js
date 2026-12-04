/**
 * The look is the palette the whole arcade is drawn in: "neon" or "sepia".
 * It is stored once and shared by every game.
 */

const KEY = 'mg-look';
export const LOOKS = [ 'neon', 'sepia' ];

/** @return {string} The active look. */
export function getLook() {
	return document.documentElement.dataset.look || 'neon';
}

/**
 * Switches the look and tells canvases to repaint.
 *
 * @param {string} look One of LOOKS.
 */
export function setLook( look ) {
	if ( ! LOOKS.includes( look ) ) {
		return;
	}
	document.documentElement.dataset.look = look;
	try {
		localStorage.setItem( KEY, look );
	} catch {}
	document.dispatchEvent( new CustomEvent( 'mg:look', { detail: look } ) );
}

/**
 * Runs a callback now and again whenever the look changes.
 *
 * @param {Function} callback Receives the look name.
 */
export function onLook( callback ) {
	callback( getLook() );
	document.addEventListener( 'mg:look', ( event ) => callback( event.detail ) );
}

try {
	const saved = localStorage.getItem( KEY );
	if ( LOOKS.includes( saved ) ) {
		document.documentElement.dataset.look = saved;
	}
} catch {}
