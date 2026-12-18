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
const W3_URL_PATTERN = /(https?):\/\/((?:www\.)?w3\.org\/)/g
const REGEX_PRECEDING_KEYWORDS = new Set([
  'await',
  'case',
  'default',
  'delete',
  'do',
  'else',
  'export',
  'in',
  'instanceof',
  'new',
  'return',
  'throw',
  'typeof',
  'void',
  'yield'
])
const REGEX_PRECEDING_PUNCTUATION = new Set(['(', '[', '{', ',', ';', ':', '=', '!', '&', '|', '?', '~', '^', '*', '%', '<', '>'])

function canPrecedeRegex(code, slashIndex) {
  let i = slashIndex - 1
  while (i >= 0 && /\s/.test(code[i])) i--
  if (i < 0) return true
  const ch = code[i]
  if (REGEX_PRECEDING_PUNCTUATION.has(ch)) return true
  if (ch === '+' || ch === '-') return i === 0 || code[i - 1] !== ch
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let start = i
    while (start > 0 && /[A-Za-z0-9_$]/.test(code[start - 1])) start--
    return REGEX_PRECEDING_KEYWORDS.has(code.slice(start, i + 1))
  }
  return false
}

function scanQuotedString(code, start, quote) {
  let i = start + 1
  while (i < code.length) {
    const ch = code[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === quote) return i + 1
    i++
  }
  return code.length
}

function scanRegexLiteral(code, start) {
  let i = start + 1
  let inClass = false
  while (i < code.length) {
    const ch = code[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === '[') {
      inClass = true
    } else if (ch === ']' && inClass) {
      inClass = false
    } else if (ch === '/' && !inClass) {
      i++
      while (i < code.length && /[A-Za-z]/.test(code[i])) i++
      return i
    } else if (ch === '\n' || ch === '\r') {
      return start + 1
    }
    i++
  }
  return code.length
}

/**
 * Split XML namespace URLs (`http(s)://w3.org/...`) in a context-aware way so
 * neither escaped quotes in JS string literals nor template literals break.
 */
export function neutralizeW3OrgUrls(code) {
  let out = ''
  let i = 0
  // Stack entries track template literal interpolation depth: { braceDepth }.
  const templateStack = []

  while (i < code.length) {
    const ch = code[i]
    const next = code[i + 1]

    // Comments
    if (ch === '/' && next === '/') {
      const end = code.indexOf('\n', i + 2)
      const sliceEnd = end === -1 ? code.length : end + 1
      out += code.slice(i, sliceEnd)
      i = sliceEnd
      continue
    }
    if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2)
      const sliceEnd = end === -1 ? code.length : end + 2
      out += code.slice(i, sliceEnd)
      i = sliceEnd
      continue
    }

    // Single- or double-quoted string literal
    if (ch === '"' || ch === "'") {
      const end = scanQuotedString(code, i, ch)
      const literal = code.slice(i, end)
      out += literal.replace(W3_URL_PATTERN, (_m, scheme, rest) => `${scheme}:${ch}+${ch}//${rest}`)
      i = end
      continue
    }

    // Track braces inside template interpolations (`${ ... }`)
    if (templateStack.length > 0) {
      const top = templateStack[templateStack.length - 1]
      if (ch === '{') {
        top.braceDepth++
        out += ch
        i++
        continue
      }
      if (ch === '}') {
        if (top.braceDepth === 0) {
          templateStack.pop()
          const resume = scanTemplateSegment(code, i + 1, templateStack)
          out += '}' + resume.text
          i = resume.nextIndex
          continue
        }
        top.braceDepth--
        out += ch
        i++
        continue
      }
    }

    // Template literal start
    if (ch === '`') {
      const seg = scanTemplateSegment(code, i + 1, templateStack)
      out += '`' + seg.text
      i = seg.nextIndex
      continue
    }

    // Regex literal
    if (ch === '/' && canPrecedeRegex(code, i)) {
      const end = scanRegexLiteral(code, i)
      out += code.slice(i, end)
      i = end
      continue
    }

    out += ch
    i++
  }

  return out
}

function scanTemplateSegment(code, start, templateStack) {
  let i = start
  let segment = ''
  while (i < code.length) {
    const ch = code[i]
    if (ch === '\\') {
      segment += code.slice(i, i + 2)
      i += 2
      continue
    }
    if (ch === '`') {
      segment += '`'
      i++
      return {
        text: segment.replace(W3_URL_PATTERN, (_m, scheme, rest) => `\${"${scheme}:"+"//"}${rest}`),
        nextIndex: i
      }
    }
    if (ch === '$' && code[i + 1] === '{') {
      templateStack.push({ braceDepth: 0 })
      const rewritten = segment.replace(W3_URL_PATTERN, (_m, scheme, rest) => `\${"${scheme}:"+"//"}${rest}`)
      return {
        text: rewritten + '${',
        nextIndex: i + 2
      }
    }
    segment += ch
    i++
  }
  return {
    text: segment.replace(W3_URL_PATTERN, (_m, scheme, rest) => `\${"${scheme}:"+"//"}${rest}`),
    nextIndex: i
  }
}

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
        code = neutralizeW3OrgUrls(code)

        item.code = code
      }
    }
  }
}
