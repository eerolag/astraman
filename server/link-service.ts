import OpenAI from 'openai'
import { z } from 'zod'
import { chat, chatSchema, liveRequest, liveSchema } from './assistant.ts'
import { InvalidProposal } from '../src/voice/schema.ts'
import { speechSchema, type Script } from './voice-request.ts'
import { grantMs, linkOriginAllowed, maxPayload, desktopOrigin } from '../src/voice/link-protocol.ts'
import { permissionCss, permissionPage, permissionScript } from './link-page.ts'

export type Service = {
  origin: string
  key: string
  password: string
  // Local pairing codes are spent atomically on their first successful use.
  activate?: () => boolean
  release?: () => void
  revoked?: () => boolean
  voice: (api: OpenAI, script: Script, signal: AbortSignal) => Promise<Uint8Array>
  // Tests use an in-process transport, never an upstream URL supplied by a caller.
  transport?: typeof fetch
}
const baseHeaders = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
}
const encoder = new TextEncoder()
function reply(status: number, data: unknown, extra: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { ...baseHeaders, ...extra } })
}
function asset(type: string, text: string) {
  return new Response(text, { headers: { ...baseHeaders, 'Content-Type': type + '; charset=utf-8' } })
}
export const isProjectKey = (key: string) => /^sk-(?!admin-)[\w-]{25,480}$/.test(key)
export const safePassword = (value: string) =>
  !/^sk-/i.test(value) && /^[!-~]{24,160}$/.test(value) && new Set(value).size >= 10

async function payload(request: Request, limit: number) {
  const reader = request.body?.getReader()
  if (!reader || Number(request.headers.get('Content-Length') ?? 0) > limit) throw new RangeError()
  const buf = new Uint8Array(limit)
  let count = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (count + value.length > limit) {
      void reader.cancel()
      throw new RangeError()
    }
    buf.set(value, count)
    count += value.length
  }
  return JSON.parse(new TextDecoder().decode(buf.subarray(0, count)))
}

const signingKey = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ])
async function matches(password: string, attempt: string) {
  const check = encoder.encode('astraman-link:approve')
  const signature = await crypto.subtle.sign('HMAC', await signingKey(password), check)
  return crypto.subtle.verify('HMAC', await signingKey(attempt), signature, check)
}
function signed(origin: string, value: string) {
  return encoder.encode('astraman-link:v1:' + origin + ':' + value)
}
async function grant(config: Service) {
  const value = String(Date.now() + grantMs) + '.' + crypto.randomUUID()
  const mac = await crypto.subtle.sign(
    'HMAC',
    await signingKey(config.password),
    signed(config.origin, value),
  )
  return value + '.' + btoa(String.fromCharCode(...new Uint8Array(mac)))
}
async function authorized(config: Service, header: string | null) {
  const match = /^Bearer ((\d{13})\.[a-f0-9-]{36})\.([A-Za-z0-9+/]{43}=)$/.exec(header ?? '')
  if (!match || Number(match[2]) <= Date.now() || Number(match[2]) > Date.now() + grantMs + 10_000)
    return false
  return crypto.subtle.verify(
    'HMAC',
    await signingKey(config.password),
    Uint8Array.from(atob(match[3]), (ch) => ch.charCodeAt(0)),
    signed(config.origin, match[1]),
  )
}

export async function serveLink(request: Request, config: Service): Promise<Response> {
  const { origin, pathname, search } = new URL(request.url)
  const desktop = origin === desktopOrigin
  if (!linkOriginAllowed(origin) || origin !== config.origin || search) return reply(404, {})
  if (request.method === 'GET') {
    if (pathname === '/') return asset('text/html', permissionPage(desktop))
    if (pathname === '/link.css') return asset('text/css', permissionCss)
    if (pathname === '/link.js') return asset('text/javascript', permissionScript)
    return reply(404, {})
  }
  if (
    request.method !== 'POST' ||
    request.headers.get('Origin') !== origin ||
    request.headers.get('Content-Type') !== 'application/json' ||
    !['same-origin', null].includes(request.headers.get('Sec-Fetch-Site')) ||
    request.headers.has('Content-Encoding')
  )
    return reply(403, {})
  if (
    !isProjectKey(config.key) ||
    !(desktop ? /^[a-f0-9]{16}$/.test(config.password) : safePassword(config.password))
  )
    return reply(503, {})
  try {
    if (pathname === '/allow') {
      const { pass } = z
        .strictObject({ pass: z.string().min(1).max(160) })
        .parse(await payload(request, 768))
      if (!(await matches(config.password, pass)) || (config.activate && !config.activate()))
        return reply(403, {})
      return reply(200, { token: await grant(config) })
    }
    const control = desktop && (pathname === '/release' || pathname === '/present')
    if (!control && !['/run/chat', '/run/live', '/run/voice'].includes(pathname)) return reply(404, {})
    if (config.revoked?.() || !(await authorized(config, request.headers.get('Authorization'))))
      return reply(403, {}, { 'X-Link-Expired': '1' })
    if (control) {
      if (pathname === '/release') config.release?.()
      return reply(200, {})
    }
    const data = await payload(request, maxPayload)
    const api = new OpenAI({
      apiKey: config.key,
      baseURL: 'https://api.openai.com/v1',
      maxRetries: 0,
      logLevel: 'off',
      timeout: 24000,
      fetch: (url, opts) =>
        (config.transport ?? fetch)(url, {
          ...opts,
          redirect: 'error',
          signal: AbortSignal.any([request.signal, ...(opts?.signal ? [opts.signal] : [])]),
        }),
    })
    if (pathname === '/run/chat') return reply(200, await chat(api, chatSchema.parse(data)))
    if (pathname === '/run/live') {
      const session = await api.live.create(liveRequest(liveSchema.parse(data)))
      return reply(201, { sdp: session.transport.sdp })
    }
    const script = speechSchema.parse(data)
    if (script.speaker === 'robot') return reply(400, { error: 'input' })
    const audio = await config.voice(api, script, request.signal)
    return new Response(new Uint8Array(audio), {
      headers: { ...baseHeaders, 'Content-Type': 'audio/wav' },
    })
  } catch (e) {
    // Never pass on upstream response text, request headers, keys or stack traces.
    if (e instanceof InvalidProposal) return reply(422, { error: 'proposal' })
    if (e instanceof OpenAI.APIError)
      return reply(e.status && e.status >= 400 && e.status < 600 ? e.status : 502, {
        error: 'upstream',
        code: e.code === 'insufficient_quota' ? 'quota' : undefined,
      })
    if (e instanceof RangeError || e instanceof SyntaxError || e instanceof z.ZodError)
      return reply(400, { error: 'input' })
    return reply(502, { error: 'unavailable' })
  }
}
