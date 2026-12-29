import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { serveLink, safePassword, type Service } from '../server/link-service.ts'
import {
  desktopOrigin,
  grantMs,
  privateOrigin,
  studioOrigin,
  linkOriginAllowed,
} from '../src/voice/link-protocol.ts'
import { permissionScript } from '../server/link-page.ts'
import { codeOf, startSong } from '../src/music/score.ts'

const password = randomUUID()
const key = 'sk-' + randomUUID()
const origin = 'https://astraman-link.example.workers.dev'
const state = { code: codeOf(startSong), language: 'fi', playing: false, improvising: false }
const request = { state, messages: [{ role: 'user', content: 'Tee oma kuvio' }], composer: 'luna' }
const success = {
  reply: 'Valmis.',
  code: null,
  sections: null,
  restoreAfter: null,
  transport: null,
  voice: null,
  lyric: null,
  improvise: null,
}
function fixture(overrides: Partial<Service> = {}) {
  const calls: string[] = []
  const service: Service = {
    origin,
    password,
    key,
    transport: async (url, opts) => {
      const req = new Request(url, opts)
      const parsed = new URL(req.url)
      assert.equal(parsed.origin, 'https://api.openai.com')
      assert.equal(req.headers.get('authorization') === 'Bearer ' + key, true)
      assert.equal(req.redirect, 'error')
      const body = await req.json()
      const live = parsed.pathname === '/v1/live/sessions'
      calls.push(live ? body.session.delegation.responses.model : body.model)
      return Response.json(
        live
          ? { transport: { sdp: 'v=0 local answer' } }
          : { output: [{ name: 'perform', type: 'function_call', arguments: JSON.stringify(success) }] },
      )
    },
    voice: async (_api, script) => {
      calls.push(script.speaker)
      return Uint8Array.of(82, 73, 70, 70)
    },
    ...overrides,
  }
  async function send(
    path: string,
    body?: unknown,
    token?: string,
    headers: Record<string, string> = {},
  ) {
    const req = new Request(service.origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Origin: service.origin,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const r = await serveLink(req, service)
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), null)
    assert.match(r.headers.get('Cache-Control') ?? '', /no-store/)
    assert.equal(r.headers.get('Set-Cookie'), null)
    assert.equal(r.headers.get('Referrer-Policy'), 'no-referrer')
    assert.equal(r.headers.get('X-Frame-Options'), 'DENY')
    const data = await r.clone().text()
    assert.ok(!data.includes(key) && !data.includes(password), 'Response included a secret')
    return r
  }
  async function login() {
    const res = await send('/allow', { pass: service.password })
    assert.equal(res.status, 200)
    return (await res.json()).token as string
  }
  return { send, login, calls, service }
}

test('Link only accepts exact private origins and never the shared studio', () => {
  assert.equal(privateOrigin('astraman-link.example.workers.dev/'), origin)
  assert.ok(linkOriginAllowed(origin))
  assert.ok(linkOriginAllowed(desktopOrigin))
  for (const name of [
    studioOrigin,
    'https://example.net',
    'http://localhost:5188',
    origin + '?key=x',
    origin + '/unsafe',
    'https://astraman-link.a.b.workers.dev',
    'https://u@astraman-link.a.workers.dev',
    origin + '.attacker.test',
    origin + ':8080',
    'https://astraman-link.-bad.workers.dev',
  ]) {
    assert.ok(!linkOriginAllowed(name))
  }
  assert.equal(safePassword('a'.repeat(32)), false)
  assert.equal(safePassword(key), false)
  assert.equal(safePassword(password), true)
  assert.ok(!/localStorage|indexedDB|sessionStorage|document\.cookie/.test(permissionScript))
})

test('Permission pages isolate the key and accept only explicit same-origin approvals', async () => {
  const { send, calls } = fixture()
  for (const path of ['/', '/link.js', '/link.css']) {
    const response = await send(path)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)
  }
  assert.equal(
    (await send('/allow', { pass: password }, undefined, { Origin: studioOrigin })).status,
    403,
  )
  assert.equal(
    (await send('/allow', { pass: password }, undefined, { 'Sec-Fetch-Site': 'cross-site' })).status,
    403,
  )
  assert.equal(
    (await send('/allow', { pass: password }, undefined, { 'Content-Type': 'text/plain' })).status,
    403,
  )
  assert.equal((await send('/allow', { pass: 'wrong' })).status, 403)
  assert.equal((await send('/allow', { pass: key })).status, 403)
  assert.equal((await send('/run/chat', request)).status, 403)
  assert.equal((await send('/run/chat', request, 'broken')).status, 403)
  assert.equal((await send('/run/chat?token=x', request)).status, 404)
  assert.equal((await send('/run/other', request)).status, 404)
  assert.equal((await send('/allow', { pass: 'a'.repeat(1024) })).status, 400)
  assert.deepEqual(calls, [])
})

test('Only configured personal workers and an unused desktop code may authorize a studio', async () => {
  for (const overrides of [
    { key: '' },
    { password: '' },
    { password: key },
    { password: 'too-short' },
  ]) {
    assert.equal((await fixture(overrides).send('/allow', { pass: 'x' })).status, 503)
  }
  let used = false
  const desk = fixture({
    origin: desktopOrigin,
    password: randomUUID().replaceAll('-', '').slice(0, 16),
    activate: () => {
      if (used) return false
      used = true
      return true
    },
  })
  await desk.login()
  assert.equal((await desk.send('/allow', { pass: desk.service.password })).status, 403)
})

test('Link uses the existing chat, Live and narration contracts and has no arbitrary forwarding route', async () => {
  const { send, login, calls } = fixture()
  const token = await login()
  const message = await send('/run/chat', request, token)
  assert.equal(message.status, 200)
  assert.deepEqual(await message.json(), success)
  const answer = await send(
    '/run/live',
    { state, composer: 'astra', includeInputAudio: true, sdp: 'v=0 example offer' },
    token,
  )
  assert.equal(answer.status, 201)
  assert.deepEqual(await answer.json(), { sdp: 'v=0 local answer' })
  const wav = await send('/run/voice', { text: 'Hello', speaker: 'marin' }, token)
  assert.equal(wav.headers.get('Content-Type'), 'audio/wav')
  assert.equal((await send('/run/chat', { ...request, composer: 'gpt-other' }, token)).status, 400)
  assert.equal((await send('/run/voice', { speaker: 'robot', text: 'Hi' }, token)).status, 400)
  assert.equal((await send('/run/chat', { ...request, more: 'x'.repeat(66_000) }, token)).status, 400)
  assert.equal(
    (
      await send(
        '/run/live',
        { state, composer: 'luna', includeInputAudio: true, sdp: 'v=0 blocked' },
        token,
      )
    ).status,
    400,
  )
  assert.deepEqual(calls, ['gpt-6-luna', 'gpt-6.3-astra', 'marin'])
})

test('A grant is limited to the approved service and expires after 30 minutes', async (t) => {
  const { send, login, calls } = fixture()
  const token = await login()
  const other = fixture({ origin: 'https://astraman-link.another.workers.dev' })
  assert.equal((await other.send('/run/chat', request, token)).status, 403)
  assert.equal((await fixture({ password: randomUUID() }).send('/run/chat', request, token)).status, 403)
  assert.equal((await send('/run/chat', request, token, { Origin: studioOrigin })).status, 403)
  const after = Date.now() + grantMs + 1
  t.mock.method(Date, 'now', () => after)
  assert.equal((await send('/run/chat', request, token)).status, 403)
  assert.deepEqual(calls, [])
})

test('A denied API request never returns headers, credentials or OpenAI diagnostics to the page', async () => {
  const { send, login } = fixture({
    transport: async () =>
      Response.json(
        { error: { message: key, code: 'invalid_api_key' } },
        { status: 401, headers: { 'X-Debug': password } },
      ),
  })
  const res = await send('/run/chat', request, await login())
  assert.equal(res.status, 401)
  assert.equal(res.headers.get('X-Debug'), null)
  assert.deepEqual(await res.json(), { error: 'upstream' })
})

test('A desktop disconnect invalidates its grant, including presence checks and further paid work', async () => {
  let revoked = false
  const desk = fixture({
    origin: desktopOrigin,
    password: randomUUID().replaceAll('-', '').slice(0, 16),
    revoked: () => revoked,
    release: () => {
      revoked = true
    },
  })
  const token = await desk.login()
  assert.equal((await desk.send('/present', {}, token)).status, 200)
  assert.equal((await desk.send('/release', {})).status, 403)
  assert.equal(revoked, false)
  assert.equal((await desk.send('/release', {}, token)).status, 200)
  assert.equal(revoked, true)
  for (const path of ['/present', '/run/chat', '/run/live', '/run/voice']) {
    const response = await desk.send(path, request, token)
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('X-Link-Expired'), '1')
  }
  assert.deepEqual(desk.calls, [])
})
