#!/usr/bin/env node
/**
 * Zero-tolerance offline audit for Paytaca Cold.
 *
 *   npm run build && npm run audit:offline
 *   node scripts/audit-offline.mjs --dir dist
 *
 * Fails when:
 *   - any emitted text asset contains an http://, https://, ws:// or wss:// string
 *   - index.html is missing the strict Content-Security-Policy
 *   - AndroidManifest.xml declares INTERNET or ACCESS_NETWORK_STATE, or drops
 *     the CAMERA / USE_BIOMETRIC permissions the app actually needs
 *   - a merged Android manifest (when present) still declares network permissions
 *
 * There is no host allowlist. Every hit is reported with surrounding context.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const dirIndex = args.indexOf('--dir')
const explicitDir = dirIndex >= 0 ? args[dirIndex + 1] : null

const SCANNED_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.html',
  '.htm',
  '.json',
  '.svg',
  '.xml',
  '.txt',
  '.map'
])

const URL_PATTERN = /\b(?:https?|wss?):\/\//gi
const REQUIRED_CSP = [
  "default-src 'self'",
  "connect-src 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:"
]
// libauth 3.0.0 compiles its embedded crypto WASM locally. CSP3 requires the
// wasm-unsafe-eval source expression for WebAssembly.instantiate; it allows no
// remote or inline JavaScript. Only 'self' and 'wasm-unsafe-eval' are accepted.
const SCRIPT_SRC_TOKENS = new Set(["'self'", "'wasm-unsafe-eval'"])

const failures = []
const notes = []

function fail(message) {
  failures.push(message)
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const stats = statSync(full)
    if (stats.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

function lineAndColumn(text, index) {
  const before = text.slice(0, index)
  const line = before.split('\n').length
  const column = index - before.lastIndexOf('\n')
  return { line, column }
}

function scanWebDirectory(dir, { required = true } = {}) {
  if (!existsSync(dir)) {
    if (required) fail(`Web bundle not found: ${relative(ROOT, dir)} (run "npm run build" first)`)
    return
  }
  const files = walk(dir).filter((file) => SCANNED_EXTENSIONS.has(extname(file).toLowerCase()))
  let urlHits = 0

  for (const file of files) {
    let text
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    URL_PATTERN.lastIndex = 0
    let match
    while ((match = URL_PATTERN.exec(text)) !== null) {
      urlHits++
      const { line, column } = lineAndColumn(text, match.index)
      const excerpt = text.slice(Math.max(0, match.index - 50), match.index + 95).replace(/\s+/g, ' ')
      fail(`URL literal in ${relative(ROOT, file)}:${line}:${column} → …${excerpt}…`)
    }
  }

  const indexHtml = join(dir, 'index.html')
  if (!existsSync(indexHtml)) {
    fail(`index.html not found in ${relative(ROOT, dir)}`)
  } else {
    const html = readFileSync(indexHtml, 'utf8')
    // Vite's HTML minifier removes attribute quotes, so accept quoted or bare.
    const metaMatch = html.match(/<meta\b[^>]*http-equiv=(?:"Content-Security-Policy"|'Content-Security-Policy'|Content-Security-Policy)[^>]*>/i)
    if (!metaMatch) {
      fail(`Content-Security-Policy meta tag missing from ${relative(ROOT, indexHtml)}`)
    } else {
      const contentMatch = metaMatch[0].match(/content=(["'])([\s\S]*?)\1/i)
      const policy = contentMatch ? contentMatch[2] : ''
      const directives = policy.split(';').map((part) => part.trim().toLowerCase()).filter(Boolean)
      for (const requiredDirective of REQUIRED_CSP) {
        if (!directives.includes(requiredDirective.toLowerCase())) {
          fail(`CSP in ${relative(ROOT, indexHtml)} is missing directive: ${requiredDirective}`)
        }
      }
      const scriptSrc = directives.find((directive) => directive.startsWith('script-src '))
      if (!scriptSrc) {
        fail(`CSP in ${relative(ROOT, indexHtml)} is missing script-src`)
      } else {
        const tokens = scriptSrc.split(/\s+/).slice(1)
        if (!tokens.includes("'self'")) fail(`CSP script-src must allow 'self'`)
        for (const token of tokens) {
          if (!SCRIPT_SRC_TOKENS.has(token)) fail(`CSP script-src contains a forbidden source: ${token}`)
        }
      }
      if (/\b(?:https?|wss?):\/\//i.test(policy)) {
        fail(`CSP in ${relative(ROOT, indexHtml)} contains a remote origin`)
      }
      if (directives.includes("connect-src 'none'")) notes.push('CSP enforces connect-src \'none\'')
      if (scriptSrc?.includes("'wasm-unsafe-eval'")) notes.push('CSP allows local WebAssembly only via wasm-unsafe-eval (libauth crypto)')
    }
  }

  notes.push(`scanned ${files.length} files in ${relative(ROOT, dir)} — ${urlHits} URL literal hit${urlHits === 1 ? '' : 's'}`)
}

function stripXmlComments(xml) {
  return xml.replace(/<!--[\s\S]*?-->/g, '')
}

function checkManifest(manifestPath, label) {
  if (!existsSync(manifestPath)) return false
  const xml = stripXmlComments(readFileSync(manifestPath, 'utf8'))
  const declarations = [...xml.matchAll(/<uses-permission\b[^>]*>/gi)].map((match) => match[0])
  const findPermission = (permission) =>
    declarations.some((tag) => new RegExp(`android:name\\s*=\\s*["']${permission.replace(/\./g, '\\.')}["']`, 'i').test(tag))

  for (const forbidden of ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE']) {
    if (findPermission(forbidden)) {
      fail(`${label} declares ${forbidden} (must be completely absent, not stripped with tools:node)`)
    }
  }
  if (label === 'AndroidManifest.xml') {
    if (!findPermission('android.permission.CAMERA')) fail(`${label} is missing android.permission.CAMERA for QR scanning`)
    if (!findPermission('android.permission.USE_BIOMETRIC')) fail(`${label} is missing android.permission.USE_BIOMETRIC`)
    if (/android:usesCleartextTraffic\s*=\s*["']true["']/i.test(xml)) fail(`${label} enables cleartext traffic`)
    if (/android:allowBackup\s*=\s*["']true["']/i.test(xml)) fail(`${label} allows Android backups`)
  }
  notes.push(`${label}: no INTERNET / ACCESS_NETWORK_STATE declarations`)
  return true
}

function findMergedManifests() {
  const intermediates = join(ROOT, 'src-capacitor/android/app/build/intermediates')
  if (!existsSync(intermediates)) return []
  return walk(intermediates).filter((file) => {
    const rel = relative(intermediates, file).replace(/\\/g, '/')
    return /(^|\/)merged_manifests?\//.test(rel) && rel.endsWith('AndroidManifest.xml')
  })
}

// 1. Web bundles
if (explicitDir) {
  scanWebDirectory(join(ROOT, explicitDir))
} else {
  const candidates = [join(ROOT, 'dist'), join(ROOT, 'src-capacitor/www')]
  const present = candidates.filter((dir) => existsSync(join(dir, 'index.html')))
  if (present.length === 0) {
    fail('No web bundle found (run "npm run build" or the Capacitor build first)')
  }
  for (const dir of present) scanWebDirectory(dir)
}

// 2. Source Android manifest
const sourceManifest = join(ROOT, 'src-capacitor/android/app/src/main/AndroidManifest.xml')
if (!checkManifest(sourceManifest, 'AndroidManifest.xml')) {
  fail(`Android manifest not found: ${relative(ROOT, sourceManifest)}`)
}

// 3. Merged manifests, when an Android build has produced them
for (const merged of findMergedManifests()) {
  checkManifest(merged, relative(ROOT, merged))
}

// 4. Report
if (failures.length) {
  console.error(`\nOffline audit FAILED (${failures.length} issue${failures.length === 1 ? '' : 's'}):\n`)
  for (const failure of failures) console.error(`  ✗ ${failure}`)
  console.error('')
  process.exit(1)
}

console.log('\nOffline audit passed.\n')
for (const note of notes) console.log(`  ✓ ${note}`)
console.log('')
