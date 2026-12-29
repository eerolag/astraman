import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { zodResponsesFunction } from 'openai/helpers/zod'
import { prepareKey, sealedRecord, vaultName } from '../src/voice/key-vault.ts'
import { storeVault, readVault, forgetVault } from '../src/voice/key-storage.ts'
import { isProjectKey } from '../src/voice/link-protocol.ts'
import { directRequest } from '../src/voice/direct-request.ts'
import { performance, variation } from '../src/voice/schema.ts'
import { chatRequest, liveRequest } from '../server/assistant.ts'

const key = 'sk-proj-' + randomUUID()
const pass = 'test ' + randomUUID()
const encode = (value: string) => new TextEncoder().encode(value)
const decode = (value: ArrayBuffer) => JSON.parse(new TextDecoder().decode(value))
const state = { code: 'setcpm(120 / 4)', playing: false, improvising: false }
const message = {
  state,
  composer: 'luna' as const,
  messages: [{ role: 'user' as const, content: 'Play an original beat' }],
}

test('Memory is the default and no saved document is generated for it', async () => {
  const { key: active, sealed } = await prepareKey({ action: 'use', apiKey: encode(key) })
  assert.ok(new TextDecoder().decode(active) === key)
  assert.equal(sealed, undefined)
  assert.equal(isProjectKey('sk-admin-' + randomUUID()), false)
  const wrong = encode('not a project key')
  await assert.rejects(prepareKey({ action: 'use', apiKey: wrong }))
  assert.ok(wrong.every((x) => !x))
})

test('Saving uses fresh encryption parameters and independent password input, with no silent fallback', async () => {
  const save = async () => {
    const phrase = encode(pass)
    const { sealed } = await prepareKey({ action: 'use', apiKey: encode(key), passphrase: phrase })
    assert(phrase.every((x) => !x))
    assert(sealed && sealedRecord(sealed))
    assert.ok(!sealed.includes(key) && !sealed.includes(pass))
    return sealed
  }
  const one = await save(),
    two = await save()
  for (const field of ['salt', 'iv', 'ciphertext'])
    assert.notEqual(JSON.parse(one)[field], JSON.parse(two)[field])
  const open = async (record: string, value = pass) =>
    prepareKey({ action: 'unlock', record, passphrase: encode(value) })
  const result = await open(one)
  assert.ok(new TextDecoder().decode(result.key) === key)
  await assert.rejects(open(one, pass + '!'))
  const invalid = JSON.parse(one)
  invalid.ciphertext = JSON.parse(two).ciphertext
  await assert.rejects(open(JSON.stringify(invalid)))
  for (const bad of ['abcd', key, ' '.repeat(24)]) {
    const apiKey = encode(key),
      passphrase = encode(bad)
    await assert.rejects(prepareKey({ action: 'use', apiKey, passphrase }))
    assert(apiKey.every((x) => !x) && passphrase.every((x) => !x))
  }
  for (const bad of [
    '{}',
    key,
    'garbage',
    one.repeat(12),
    JSON.stringify({ ...JSON.parse(one), v: 2 }),
    JSON.stringify({ ...JSON.parse(one), extra: true }),
  ]) {
    assert(!sealedRecord(bad))
  }
})

test('Only ciphertext may persist. Never overwrite another tab or downgrade after a failed storage write', async () => {
  const storage = new Map<string, string>()
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (name: string) => storage.get(name) ?? null,
        setItem: (name: string, value: string) => storage.set(name, value),
        removeItem: (name: string) => storage.delete(name),
      },
    })
    const { sealed } = await prepareKey({ action: 'use', apiKey: encode(key), passphrase: encode(pass) })
    assert(sealed)
    assert.equal(readVault(), null)
    assert.throws(() => storeVault(key))
    assert.equal(storage.size, 0)
    storeVault(sealed)
    assert.equal(storage.size, 1)
    assert.ok(storage.has(vaultName) && storage.get(vaultName) === sealed)
    assert.throws(() => storeVault(sealed))
    assert.throws(() => forgetVault('stale'))
    forgetVault(sealed)
    assert.equal(storage.size, 0)
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw Error('disabled')
      },
    })
    assert.equal(readVault(), undefined)
    assert.throws(() => storeVault(sealed))
  } finally {
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('Browser and server tools match the SDK strict schemas for complete scores and variations', () => {
  const full = chatRequest(message)
  const compact = chatRequest({ ...message, messages: [{ role: 'user', content: 'Surprise me' }] })
  for (const [request, schema] of [
    [full, performance],
    [compact, variation],
  ] as const) {
    const tool = request.tools[0]
    const sdk = zodResponsesFunction({
      name: 'perform',
      description: tool.description,
      parameters: schema,
    })
    assert.deepEqual(JSON.parse(JSON.stringify(tool)), JSON.parse(JSON.stringify(sdk)))
  }
  const live = liveRequest({ state, sdp: 'v=0 test offer' })
  assert.deepEqual(
    live.session.delegation?.type === 'responses' && live.session.delegation.responses.tools?.[0],
    full.tools[0],
  )
})

test('Direct requests permit only the selected musical operations, omit cookies and suppress upstream errors', async (t) => {
  const endpoints: string[] = []
  const empty = {
    reply: 'Ready',
    code: null,
    sections: null,
    restoreAfter: null,
    transport: null,
    voice: null,
    lyric: null,
    improvise: null,
  }
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init: RequestInit) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    assert.equal(url.origin, 'https://api.openai.com')
    assert.equal(url.search, '')
    assert.ok(req.headers.get('Authorization') === 'Bearer ' + key)
    assert.equal(req.credentials, 'omit')
    assert.equal(req.redirect, 'error')
    assert.equal(req.cache, 'no-store')
    assert.equal(req.referrerPolicy, 'no-referrer')
    const body = await req.text()
    assert.ok(!body.includes(key))
    endpoints.push(url.pathname)
    if (url.pathname === '/v1/responses') {
      if (JSON.parse(body).model === 'gpt-6.3-astra')
        return Response.json({ error: { message: key, code: 'insufficient_quota' } }, { status: 429 })
      assert.equal(JSON.parse(body).store, false)
      return Response.json({
        output: [{ name: 'perform', type: 'function_call', arguments: JSON.stringify(empty) }],
        debug: key,
      })
    }
    if (url.pathname === '/v1/live/sessions') {
      assert.equal(JSON.parse(body).session.delegation.responses.model, 'gpt-6.3-astra')
      return Response.json({ transport: { sdp: 'v=0 test answer' }, debug: key })
    }
    throw Error('unexpected path')
  })
  const send = (route: 'chat' | 'live' | 'voice', data: unknown) =>
    directRequest(encode(key), route, data, new AbortController().signal)
  const chat = await send('chat', message)
  assert.equal(chat.status, 200)
  assert.deepEqual(decode(chat.bytes), empty)
  const fail = await send('chat', { ...message, composer: 'astra' })
  assert.equal(fail.status, 429)
  assert.deepEqual(decode(fail.bytes), { error: 'upstream', code: 'quota' })
  const live = await send('live', { state, composer: 'astra', sdp: 'v=0 test offer' })
  assert.equal(live.status, 201)
  assert.deepEqual(decode(live.bytes), { sdp: 'v=0 test answer' })
  assert.equal((await send('chat', { ...message, composer: 'unlisted' })).status, 400)
  assert.equal(
    (await send('live', { state, composer: 'luna', includeInputAudio: true, sdp: 'v=0 test offer' }))
      .status,
    400,
  )
  assert.equal((await send('voice', { speaker: 'robot', text: 'Hi' })).status, 400)
  assert.deepEqual(endpoints, ['/v1/responses', '/v1/responses', '/v1/live/sessions'])
})

test('Realtime narration uses a short-lived client secret. It never uses the full project key as a socket credential', async (t) => {
  const short = 'ek_' + randomUUID()
  let sockets = 0
  let realFormat = false
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.openai.com/v1/realtime/client_secrets')
    const body = JSON.parse(init.body as string)
    assert.equal(body.expires_after.seconds, 30)
    assert.equal(body.session.model, 'gpt-realtime-2.1-mini')
    assert.ok(!JSON.stringify(body).includes('Hello'))
    return Response.json({ value: realFormat ? short : key })
  })
  const original = globalThis.WebSocket
  class MockSocket {
    onopen?: () => void
    onmessage?: (e: { data: string }) => void
    constructor(url: string, protocols: string[]) {
      sockets++
      assert.equal(url, 'wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini')
      assert.ok(!JSON.stringify(protocols).includes(key) && protocols[1].endsWith(short))
      queueMicrotask(() => this.onopen?.())
    }
    send(data: string) {
      assert.ok(data.includes('Hello') && !data.includes(key))
      this.onmessage?.({
        data: JSON.stringify({ type: 'response.output_audio.delta', delta: btoa('abcd') }),
      })
      this.onmessage?.({
        data: JSON.stringify({ type: 'response.done', response: { status: 'completed' } }),
      })
    }
    close() {}
  }
  const request = () =>
    directRequest(
      encode(key),
      'voice',
      { text: 'Hello', speaker: 'marin' },
      new AbortController().signal,
    )
  try {
    globalThis.WebSocket = MockSocket as unknown as typeof WebSocket
    assert.equal((await request()).status, 502)
    assert.equal(sockets, 0)
    realFormat = true
    const result = await request()
    assert.equal(result.status, 200)
    assert.equal(sockets, 1)
    assert.equal(result.bytes.byteLength, 48)
    assert.equal(new TextDecoder().decode(result.bytes.slice(0, 4)), 'RIFF')
  } finally {
    globalThis.WebSocket = original
  }
})
