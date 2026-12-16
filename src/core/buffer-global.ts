/**
 * Several bc-ur internals reference a global `Buffer`. Install the browser
 * polyfill before any bc-ur module is evaluated. This is a local polyfill;
 * it performs no I/O.
 */
import { Buffer } from 'buffer'

if (typeof (globalThis as { Buffer?: unknown }).Buffer === 'undefined') {
  ;(globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer
}
