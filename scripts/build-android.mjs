#!/usr/bin/env node
/**
 * Android release build wrapper.
 *
 * Capacitor 9 compiles its Android libraries with Java 21 source/target
 * compatibility. If the shell defaults to an older JDK, Gradle fails with
 * "invalid source release: 21". This wrapper finds a JDK 21+ installation
 * (including Android Studio's bundled JBR) and runs the Quasar Capacitor build
 * with JAVA_HOME/PATH pointed at it.
 *
 *   npm run build:android
 *   npm run build:android -- --skip-pkg
 */
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const QUASAR_BIN = fileURLToPath(new URL('../node_modules/@quasar/app-vite/bin/quasar.js', import.meta.url))

function javaMajor(home) {
  const java = join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
  if (!existsSync(java)) return null
  const result = spawnSync(java, ['-version'], { encoding: 'utf8' })
  const output = `${result.stdout || ''}\n${result.stderr || ''}`
  const match = output.match(/version "(\d+)(?:\.(\d+))?/)
  if (!match) return null
  return Number(match[1])
}

const home = process.env.HOME || process.env.USERPROFILE || ''

const candidates = [
  process.env.JAVA_HOME,
  '/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home',
  '/usr/local/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home',
  '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
  home && join(home, 'Applications/Android Studio.app/Contents/jbr/Contents/Home'),
  '/usr/lib/jvm/java-21-openjdk-amd64',
  '/usr/lib/jvm/java-21-openjdk-arm64',
  '/usr/lib/jvm/java-21-openjdk'
].filter(Boolean)


let selectedHome = null
let selectedMajor = null
for (const candidate of candidates) {
  const major = javaMajor(candidate)
  if (major !== null && major >= 21) {
    selectedHome = candidate
    selectedMajor = major
    break
  }
}

if (!selectedHome) {
  const pathJava = spawnSync('java', ['-version'], { encoding: 'utf8' })
  const output = `${pathJava.stdout || ''}\n${pathJava.stderr || ''}`
  const match = output.match(/version "(\d+)/)
  const currentMajor = match ? Number(match[1]) : null
  if (currentMajor !== null && currentMajor >= 21) {
    selectedMajor = currentMajor
  } else {
    console.error('\n[builder] Capacitor 9 requires JDK 21 or newer to build Android.')
    console.error(`[builder] Current java on PATH: ${currentMajor ? `Java ${currentMajor}` : 'not found'}`)
    console.error('[builder] Install JDK 21 (e.g. Android Studio\'s bundled JBR or `brew install openjdk@21`)')
    console.error('[builder] or set JAVA_HOME to a JDK 21 installation, then rerun `npm run build:android`.\n')
    process.exit(1)
  }
}

if (!existsSync(QUASAR_BIN)) {
  console.error('[builder] Quasar CLI not found. Run `npm install` in the project root first.')
  process.exit(1)
}

const env = { ...process.env }
if (selectedHome) {
  env.JAVA_HOME = selectedHome
  env.PATH = `${join(selectedHome, 'bin')}${delimiter}${env.PATH || ''}`
  console.log(`[builder] Using Java ${selectedMajor} at ${selectedHome}`)
}

const result = spawnSync(process.execPath, [QUASAR_BIN, 'build', '-m', 'capacitor', '-T', 'android', ...process.argv.slice(2)], {
  cwd: ROOT,
  stdio: 'inherit',
  env
})

process.exit(result.status ?? 1)
