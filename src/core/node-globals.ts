/**
 * Browser polyfills for Node globals referenced by @ngraveio/bc-ur and its
 * dependencies (notably the `assert` package, which reads `process.emitWarning`
 * and `process.stderr`).
 *
 * Import this module before any bc-ur module is evaluated. Both polyfills are
 * bundled locally and perform no I/O.
 */
import { Buffer } from 'buffer'
import browserProcess from 'process'

const globals = globalThis as unknown as {
  Buffer?: typeof Buffer
  process?: typeof browserProcess
}

if (typeof globals.Buffer === 'undefined') {
  globals.Buffer = Buffer
}

if (typeof globals.process === 'undefined') {
  globals.process = browserProcess
}
