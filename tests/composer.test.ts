import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import OpenAI from 'openai'
import { chat, chatSchema, liveRequest, liveSchema } from '../server/assistant.ts'
import { localComposer } from '../server/key.ts'
import { codeOf, startSong } from '../src/music/score.ts'
import { Session } from '../src/session.ts'
import { liveEvents } from '../src/voice/live.ts'
import { preferredComposer } from '../src/voice/composer.ts'
import type { ServerEvent } from 'openai/resources/live/live'

const state = { code: codeOf(startSong), playing: false, improvising: false, language: 'fi' as const }
const sdp = 'v=0 local test offer'
const messages = [{ role: 'user' as const, content: 'Tee uusi sovitus' }]
const empty = {
  reply: 'Selvä.',
  code: null,
  voice: null,
  lyric: null,
  transport: null,
  sections: null,
  restoreAfter: null,
  improvise: null,
}

test('Astra and Luna both reach the SDK and only the music model changes', async () => {
  for (const [composer, expected] of [
    ['astra', 'gpt-6.3-astra'],
    ['luna', 'gpt-6-luna'],
    [undefined, 'gpt-6-luna'],
  ] as const) {
    const sent: string[] = []
    const api = new OpenAI({
      apiKey: 'offline-test',
      maxRetries: 0,
      fetch: async (input, init) => {
        const request = new Request(input, init)
        const path = new URL(request.url).pathname
        const data = await request.json()
        sent.push(path)
        const isLive = path === '/v1/live/sessions'
        if (isLive) {
          assert.equal(data.session.model, 'gpt-live-1.2')
          assert.equal(data.session.audio.output.voice, 'marin')
          assert.equal(data.session.delegation.type, 'responses')
          assert.equal(data.session.store, false)
          assert.equal(data.session.delegation.responses.include_input_audio, false)
          assert.ok(!data.session.client.data_channel.allowed_client_events.includes('session.update'))
        } else {
          assert.equal(path, '/v1/responses')
          assert.equal(data.store, false)
          assert.equal(data.include_input_audio, undefined)
        }
        const target = isLive ? data.session.delegation.responses : data
        assert.equal(target.model, expected)
        assert.equal(target.reasoning.effort, 'low')
        assert.equal(target.max_output_tokens, 2200)
        assert.equal(target.service_tier, undefined)
        assert.equal(target.parallel_tool_calls, false)
        assert.equal(target.tools.length, 1)
        assert.equal(target.tools[0].name, 'perform')
        assert.equal(target.tools[0].strict, true)
        assert.equal(target.tool_choice, isLive ? 'auto' : 'required')
        assert.match(target.instructions, /Finnish/)
        return Response.json(
          isLive
            ? { transport: { sdp: 'v=0 answer' } }
            : {
                output: [{ type: 'function_call', name: 'perform', arguments: JSON.stringify(empty) }],
              },
        )
      },
    })
    await api.live.create(liveRequest(liveSchema.parse({ composer, state, voice: 'marin', sdp })))
    assert.deepEqual(await chat(api, chatSchema.parse({ state, composer, messages })), empty)
    assert.deepEqual(sent, ['/v1/live/sessions', '/v1/responses'])
  }
})

test('Recent mic audio is opt-in per Astra call, never a setting for Luna or chat', () => {
  const enabled = liveRequest(
    liveSchema.parse({ state, sdp, composer: 'astra', includeInputAudio: true }),
  ).session
  if (enabled.delegation?.type !== 'responses') throw Error('missing delegation')
  assert.equal(enabled.delegation.responses.include_input_audio, true)
  assert.match(enabled.delegation.responses.instructions || '', /tapped rhythm/)
  assert.match(enabled.instructions || '', /wait for the full example/)
  for (const composer of [undefined, 'luna']) {
    assert.throws(() => liveSchema.parse({ state, sdp, composer, includeInputAudio: true }))
  }
  assert.throws(() => liveSchema.parse({ state, sdp, composer: 'astra', includeInputAudio: 'true' }))
  assert.ok(
    !(
      'includeInputAudio' in
      chatSchema.parse({ state, messages, composer: 'astra', includeInputAudio: true })
    ),
  )
  for (const composer of ['external', 'gpt-6.3-astra', '', null, 42, {}, 'constructor', '__proto__']) {
    assert.throws(() => chatSchema.parse({ state, messages, composer }))
    assert.throws(() => liveSchema.parse({ state, sdp, composer }))
  }
})

test('Only an explicit machine preference enables Astra by default', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'astraman-composer-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, '.env.music.local')
  assert.equal(localComposer(dir), 'luna')
  writeFileSync(config, 'ASTRAMAN_COMPOSER=unknown')
  assert.equal(localComposer(dir), 'luna')
  writeFileSync(config, 'ASTRAMAN_COMPOSER=astra\n')
  assert.equal(localComposer(dir), 'astra')
  rmSync(config)
  const other = join(dir, 'other')
  writeFileSync(other, 'ASTRAMAN_COMPOSER=astra\n')
  symlinkSync(other, config)
  assert.equal(localComposer(dir), 'luna')
})

test('Each composer preference persists independently, with the current Live call locked', async (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = new Map([['astraman.liveComposer', 'invalid']])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  assert.equal(preferredComposer('liveComposer'), undefined)
  const sent: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (path: string, init?: RequestInit) => {
    if (path === '/api/status') return Response.json({ gpt: true, composer: 'astra' })
    assert.equal(path, '/api/chat')
    sent.push(JSON.parse(String(init?.body)).composer)
    return Response.json(empty)
  })
  const s = new Session()
  t.mock.method(s.engine, 'unlock', () => ({}))
  t.mock.method(s.engine, 'stop', () => {})
  await s.status()
  assert.equal(s.state.liveComposer, 'astra')
  assert.equal(s.state.chatComposer, 'astra')
  s.useGpt(true)
  await s.send('Write an original rhythmic answer for these chords')
  s.composer('chatComposer', 'luna')
  await s.send('Rework that musical idea around the snare')
  assert.deepEqual(sent, ['astra', 'luna'])
  assert.equal(s.state.liveComposer, 'astra')
  s.state = { ...s.state, live: 'on' }
  s.composer('liveComposer', 'luna')
  assert.equal(s.state.liveComposer, 'astra')
  s.state = { ...s.state, live: 'off' }
  s.reset()
  assert.equal(s.state.chatComposer, 'luna')
  assert.equal(s.state.liveComposer, 'astra')
  const another = new Session()
  await another.status()
  assert.equal(another.state.liveComposer, 'astra')
  assert.equal(another.state.chatComposer, 'luna')
  another.composer('liveComposer', 'luna')
  another.composer('chatComposer', 'astra')
  await another.status()
  assert.equal(another.state.liveComposer, 'luna')
  assert.equal(another.state.chatComposer, 'astra')
})

test('A disconnected or connecting Live call never redirects typed requests to paid chat', async (t) => {
  const s = new Session()
  t.mock.method(s.engine, 'unlock', () => ({}))
  const warnings = t.mock.method(s, 'notify', () => {})
  const api = t.mock.method(globalThis, 'fetch', async () => Response.json(empty))
  for (const live of ['starting', 'on', 'closing'] as const) {
    s.state = {
      ...s.state,
      live,
      gpt: true,
      available: true,
      liveComposer: 'luna',
      chatComposer: 'astra',
    }
    await s.send('Try a darker texture for this passage')
  }
  assert.equal(warnings.mock.callCount(), 3)
  assert.equal(api.mock.callCount(), 0)
  assert.ok(s.state.messages.every((m) => m.local))
})

test('If delegation fails, clear the busy state and report it without a second paid request', () => {
  for (const type of ['response.failed', 'response.incomplete', 'error']) {
    const pending: boolean[] = [],
      warnings: string[] = []
    const handle = liveEvents(
      {
        ready: () => {},
        end: () => {},
        state: () => state,
        transcript: () => {},
        perform: () => {
          throw Error('unexpected edit')
        },
        warn: (w) => warnings.push(w),
        pending: (p) => pending.push(p),
      },
      () => {
        throw Error('unexpected retry')
      },
    )
    handle({ type: 'session.delegation.created', delegation: { id: 'd' } } as ServerEvent)
    handle({ type: 'response.event', event_id: 'e', delegation_id: 'd', event: { type } } as ServerEvent)
    assert.deepEqual(pending, [true, false])
    assert.equal(warnings.length, 1)
  }
})
