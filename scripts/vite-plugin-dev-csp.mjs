/**
 * Development-only CSP adjustment for `quasar dev`.
 *
 * Vite's HMR client opens a WebSocket back to the local dev server. The strict
 * production policy (`connect-src 'none'`) blocks it (the app still loads, but
 * the console shows a CSP violation and HMR is dead). During `serve` only, add
 * loopback WebSocket origins so devtool HMR works cleanly.
 *
 * `apply: 'serve'` guarantees this never touches a production or Capacitor
 * build: those keep `connect-src 'none'` exactly as written in index.html.
 */
export function devOnlyCsp() {
  return {
    name: 'paytaca-dev-only-csp',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(
        "connect-src 'none'",
        "connect-src 'self' ws://localhost:* ws://127.0.0.1:*"
      )
    }
  }
}
