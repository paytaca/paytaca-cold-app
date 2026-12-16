/**
 * CSP-safe patch for @bitjson/qr-code 1.0.2.
 *
 * Its Stencil 0.10 runtime subclasses HTMLElement with
 *   new Function("w", "return class extends w.HTMLElement{}")(window)
 * even in browsers with native custom elements. That requires
 * `script-src 'unsafe-eval'`, which Paytaca Cold deliberately does not allow.
 *
 * Replace only that constructor-eval with an equivalent native class
 * expression. No other package code is changed.
 */
const EVAL_SUBCLASS = 'new Function("w","return class extends w.HTMLElement{}")(n)'
const NATIVE_SUBCLASS = 'class extends n.HTMLElement {}'

export function bitjsonQrCodeCspPatch() {
  return {
    name: 'paytaca-bitjson-qr-code-csp',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('@bitjson/qr-code') || !code.includes(EVAL_SUBCLASS)) return null
      return {
        code: code.split(EVAL_SUBCLASS).join(NATIVE_SUBCLASS),
        map: null
      }
    }
  }
}
