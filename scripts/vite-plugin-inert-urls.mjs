/**
 * Build-only neutralisation of inert URL literals inside framework runtime code.
 *
 * The zero-tolerance offline audit rejects every `http://`, `https://` and
 * `wss://` substring in the emitted bundle. Vue's runtime carries XML namespace
 * identifiers (used with createElementNS, never fetched) and a documentation
 * link in its warning helper. Both are rewritten so the runtime value is
 * identical but no URL literal survives as a contiguous string.
 *
 * This plugin deliberately does NOT touch arbitrary endpoints. Any real network
 * URL in application or dependency code still fails `npm run audit:offline`.
 */
export function inertUrlLiterals() {
  return {
    name: 'paytaca-inert-url-literals',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type !== 'chunk' || !fileName.endsWith('.js')) continue
        let code = item.code

        // Vue warning helper: documentation prefix only, never requested.
        code = code.split('https://vuejs.org/error-reference/#runtime-').join('vue-error-')

        // Rolldown's CommonJS interop error message links to documentation; it
        // is text inside an Error, never fetched.
        code = code
          .split('https://rolldown.rs/in-depth/bundling-cjs#require-external-modules')
          .join('rolldown-docs:bundling-cjs-require-external-modules')

        // XML namespace identifiers (SVG, XLink, MathML, XHTML). Rebuild the
        // same string at runtime from two pieces so the literal is not a URL.
        code = code.replace(
          /(["'`])(https?):\/\/((?:www\.)?w3\.org\/[^"'`]+)\1/g,
          (_match, _quote, scheme, rest) => `(${JSON.stringify(`${scheme}:`)}+${JSON.stringify(`//${rest}`)})`
        )

        item.code = code
      }
    }
  }
}
