// Run the built personal Worker in workerd. All outbound requests terminate
// in the fake service below. This test needs neither keys nor a microphone.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'

const {
  Miniflare,
  convertV4MiniflareOptions,
  WebSocketPair,
  Response: WorkerResponse,
} = createRequire(import.meta.url)('miniflare')
const dir = resolve('.cloudflare/output/v1/workers/default')
const config = JSON.parse(readFileSync(dir + '/worker.config.json', 'utf8'))
assert.equal(config.name, 'astraman-link')
assert.equal(config.observability.enabled, false)
assert.deepEqual(config.env, {
  ASTRAMAN_OPENAI_KEY: { type: 'secret' },
  ASTRAMAN_LINK_PASSWORD: { type: 'secret' },
})
assert.deepEqual(readdirSync(dir + '/assets'), ['link-help.html'])
assert.deepEqual(readdirSync(dir + '/bundle'), ['index.js'])

const origin = 'https://astraman-link.example.workers.dev'
const pass = randomUUID()
const key = 'sk-' + randomUUID()
const calls = []
const worker = new Miniflare(
  convertV4MiniflareOptions({
    cf: false,
    modules: true,
    scriptPath: dir + '/bundle/index.js',
    compatibilityDate: config.compatibilityDate,
    bindings: { ASTRAMAN_OPENAI_KEY: key, ASTRAMAN_LINK_PASSWORD: pass },
    outboundService: async (request) => {
      const url = new URL(request.url)
      assert.equal(url.origin, 'https://api.openai.com')
      assert.ok(request.headers.get('authorization') === 'Bearer ' + key)
      if (url.pathname === '/v1/realtime') {
        assert.equal(request.headers.get('upgrade'), 'websocket')
        const [client, broker] = Object.values(new WebSocketPair())
        broker.accept()
        broker.addEventListener('message', (evt) => {
          const msg = JSON.parse(evt.data)
          calls.push([url.searchParams.get('model'), msg.response.audio.output.voice])
          broker.send(
            JSON.stringify({
              type: 'response.output_audio.delta',
              delta: Buffer.alloc(8000).toString('base64'),
            }),
          )
          broker.send(JSON.stringify({ type: 'response.done', response: { status: 'completed' } }))
        })
        return new WorkerResponse(null, { status: 101, webSocket: client })
      }
      const body = await request.json()
      if (url.pathname === '/v1/live/sessions') {
        calls.push([body.session.model, body.session.delegation.responses.model])
        return Response.json({ transport: { sdp: 'v=0 local answer' } })
      }
      assert.equal(url.pathname, '/v1/responses')
      calls.push([body.model, body.store])
      const reply = {
        reply: 'Simulated musician.',
        code: null,
        sections: null,
        restoreAfter: null,
        transport: null,
        voice: null,
        lyric: null,
        improvise: null,
      }
      return Response.json({
        output: [{ name: 'perform', type: 'function_call', arguments: JSON.stringify(reply) }],
      })
    },
  }),
)
async function send(path, body, token) {
  const res = await worker.dispatchFetch(origin + path, {
    method: 'POST',
    headers: {
      origin,
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
  const bytes = Buffer.from(await res.arrayBuffer())
  assert.ok(!bytes.includes(key) && !bytes.includes(pass), 'Credential in worker response')
  assert.match(res.headers.get('cache-control') ?? '', /no-store/)
  return { status: res.status, bytes }
}
try {
  const blocked = await send('/run/chat', {})
  assert.equal(blocked.status, 403)
  const login = await send('/allow', { pass })
  assert.equal(login.status, 200)
  const { token } = JSON.parse(login.bytes)
  assert.ok(token)
  assert.deepEqual(calls, [])
  const state = { code: 'setcpm(120 / 4)', playing: false, improvising: false }
  const chat = await send(
    '/run/chat',
    { state, composer: 'luna', messages: [{ role: 'user', content: 'Play an original beat' }] },
    token,
  )
  assert.equal(chat.status, 200)
  assert.equal(JSON.parse(chat.bytes).reply, 'Simulated musician.')
  const live = await send('/run/live', { state, composer: 'astra', sdp: 'v=0 local test offer' }, token)
  assert.equal(live.status, 201)
  assert.deepEqual(JSON.parse(live.bytes), { sdp: 'v=0 local answer' })
  const voice = await send(
    '/run/voice',
    { speaker: 'marin', language: 'fi', text: 'Hyvää iltaa' },
    token,
  )
  assert.equal(voice.status, 200)
  assert.equal(voice.bytes.toString('utf8', 0, 4), 'RIFF')
  assert.equal(voice.bytes.length, 8044)
  assert.deepEqual(calls, [
    ['gpt-6-luna', false],
    ['gpt-live-1.2', 'gpt-6.3-astra'],
    ['gpt-realtime-2.1-mini', 'marin'],
  ])
  console.log('Personal Worker passed isolated chat, Live and narration checks.')
} finally {
  await worker.dispose()
}
