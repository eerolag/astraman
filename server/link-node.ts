import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { stdin, stdout } from 'node:process'
import { serveLink, isProjectKey } from './link-service.ts'
import { synthesize } from './speech.ts'
import { desktopOrigin, grantMs, maxPayload, studioOrigin } from '../src/voice/link-protocol.ts'

// Allow neither an argument in shell history nor an inherited project key.
// Input stays in the foreground terminal and is never echoed or persisted.
async function askKey() {
  if (!stdin.isTTY || !stdout.isTTY) throw Error('Open in a terminal.')
  stdin.setRawMode(true)
  stdin.setEncoding('utf8')
  stdin.resume()
  let key = ''
  try {
    console.log(
      'Astraman Link · ' +
        studioOrigin +
        '\nUse this terminal for the Link key. / Syötä Linkin avain tähän päätteeseen.',
    )
    stdout.write(
      'OpenAI project key (hidden, memory only) / OpenAI-avain (piilotettu, vain muistissa)\n> ',
    )
    await new Promise<void>((resolve, reject) => {
      function read(chunk: string) {
        for (const c of chunk) {
          if (c === '\u0003' || c === '\u0004' || c === '\r' || c === '\n') {
            stdin.off('data', read)
            if (c === '\u0003' || c === '\u0004') reject(Error('Cancelled'))
            else resolve()
            return
          }
          if (c === '\u007f' || c === '\b') key = key.slice(0, -1)
          else if (key.length < 501) key += c
        }
      }
      stdin.on('data', read)
    })
  } finally {
    stdin.setRawMode(false)
    stdin.pause()
    stdout.write('\n')
  }
  return key.trim()
}

async function start() {
  const key = await askKey()
  if (!isProjectKey(key)) throw Error('Check project key.')
  const password = randomBytes(8).toString('hex')
  let used = false,
    revoked = false,
    attempts = 0,
    inflight = 0
  const starts: number[] = []
  const stop = () => process.exit(0)
  let timer = setTimeout(stop, 10 * 60_000)
  const server = createServer(async (req, res) => {
    const reject = (code: number) => {
      res.writeHead(code, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' })
      res.end('{}')
    }
    if (
      req.headers.host !== '127.0.0.1:5188' ||
      req.socket.remoteAddress !== '127.0.0.1' ||
      !req.url?.startsWith('/') ||
      req.url.startsWith('//') ||
      !['GET', 'POST'].includes(req.method || '')
    )
      return reject(403)
    const post = req.method === 'POST'
    if (post && req.headers.origin !== desktopOrigin) return reject(403)
    while (starts.length && starts[0] < Date.now() - 60_000) starts.shift()
    const limited = post && req.url !== '/present' && req.url !== '/release'
    if (limited && (inflight >= 2 || starts.length >= 16)) return reject(429)
    if (limited) {
      inflight++
      starts.push(Date.now())
    }
    try {
      const data: Buffer[] = []
      let size = 0
      for await (const part of req) {
        size += part.byteLength
        if (size > maxPayload) return reject(413)
        data.push(part)
      }
      const ctl = new AbortController()
      res.once('close', () => ctl.abort())
      if (res.destroyed) return
      const request = new Request(desktopOrigin + req.url, {
        method: req.method,
        headers: req.headers as HeadersInit,
        body: post ? Buffer.concat(data) : undefined,
        signal: ctl.signal,
      })
      if (post && req.url === '/allow' && ++attempts > 8) return reject(429)
      const result = await serveLink(request, {
        origin: desktopOrigin,
        key,
        password,
        voice: synthesize,
        revoked: () => revoked,
        release: () => {
          revoked = true
          console.log('Disconnected. / Yhteys suljettu.')
          setTimeout(stop, 250)
        },
        activate: () => {
          if (used) return false
          used = true
          clearTimeout(timer)
          timer = setTimeout(stop, grantMs)
          console.log(
            'Connected for 30 minutes. Press Ctrl+C to stop. / Yhdistetty 30 minuutiksi. Ctrl+C lopettaa.',
          )
          return true
        },
      })
      const bytes = Buffer.from(await result.arrayBuffer())
      res.writeHead(result.status, Object.fromEntries(result.headers))
      res.end(bytes)
    } catch {
      if (!res.headersSent && !res.destroyed) reject(400)
    } finally {
      if (limited) inflight--
    }
  })
  server.requestTimeout = 12_000
  server.headersTimeout = 9_000
  server.maxConnections = 16
  server.on('error', () => {
    console.error('Port 5188 is unavailable. Close the other Link first. / Portti on varattu.')
    process.exit(1)
  })
  server.listen(5188, '127.0.0.1', () => {
    console.log('Open Settings → OpenAI → Astraman Link. / Avaa Asetukset → OpenAI → Astraman Link.')
    console.log('One-time code / Kertakoodi  ' + password)
    console.log(
      'Enter it only at ' +
        desktopOrigin +
        ' · 10 min.\nKeep this window open. Ctrl+C to exit. / Pidä ikkuna auki. Ctrl+C sulkee.',
    )
  })
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
void start().catch(() => {
  console.error(
    'Link not started. Use a terminal and a valid project key. / Tarkista avain ja käynnistä päätteessä.',
  )
  process.exitCode = 1
})
