#!/usr/bin/env node
/**
 * Tiny zero-dependency static server for the built SPA (`dist/`).
 *
 *   npm run start                 -> http://localhost:4173
 *   npm run start -- --port 8080
 *   npm run start -- --host 0.0.0.0   (LAN testing; camera needs HTTPS on non-localhost)
 *
 * Hash routing means no history fallback is required, but non-asset paths fall
 * back to index.html for convenience. Nothing here reaches the network.
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const argValue = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const port = Number(argValue('--port', process.env.PORT || '4173'))
const host = argValue('--host', '127.0.0.1')
const dirArg = argValue('--dir', 'dist')
const webRoot = resolve(ROOT, dirArg)

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Invalid --port value')
  process.exit(2)
}
if (!existsSync(join(webRoot, 'index.html'))) {
  console.error(`\nNo SPA bundle found at ${webRoot}/index.html`)
  console.error('Run "npm run build" first (or use "npm run preview").\n')
  process.exit(1)
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
}

const CSP =
  "default-src 'self'; connect-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:;"

function sendFile(req, res, filePath, status = 200) {
  const ext = extname(filePath).toLowerCase()
  const isHtml = ext === '.html'
  res.writeHead(status, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': statSync(filePath).size,
    'Cache-Control': isHtml ? 'no-store' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': CSP
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(filePath).pipe(res)
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' })
    res.end('Method Not Allowed')
    return
  }
  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname)
  } catch {
    res.writeHead(400)
    res.end('Bad Request')
    return
  }
  if (pathname.includes('\0')) {
    res.writeHead(400)
    res.end('Bad Request')
    return
  }

  let filePath = resolve(webRoot, `.${pathname}`)
  if (filePath !== webRoot && !filePath.startsWith(webRoot + sep)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  try {
    if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, 'index.html')
    if (existsSync(filePath) && statSync(filePath).isFile()) {
      sendFile(req, res, filePath)
      return
    }
    // Unknown asset-like paths are real 404s; paths without an extension fall
    // back to the SPA shell.
    if (extname(pathname)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not Found')
      return
    }
    sendFile(req, res, join(webRoot, 'index.html'))
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Internal Server Error')
  }
})

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\nPort ${port} is already in use. Try: npm run start -- --port ${port + 1}\n`)
  } else {
    console.error(error.message)
  }
  process.exit(1)
})

server.listen(port, host, () => {
  const shownHost = host === '0.0.0.0' || host === '::' ? 'localhost' : host
  console.log(`\nPaytaca Cold SPA is running at http://${shownHost}:${port}`)
  console.log(`Serving ${webRoot}`)
  if (host !== '127.0.0.1' && host !== 'localhost') {
    console.log('Note: camera access requires localhost or HTTPS in browsers; use the paste-PSBT fallback on plain HTTP LAN addresses.')
  }
  console.log('Press Ctrl+C to stop.\n')
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 500).unref()
  })
}
