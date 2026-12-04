/**
 * Builds nights off the main thread. A night is tested ship by ship before
 * it is sent, which takes a moment, and that moment should not cost a frame.
 */

import { createNight } from './spawner.js';

self.onmessage = ( { data } ) => {
	self.postMessage( { key: data.key, night: createNight( data.options ) } );
};
