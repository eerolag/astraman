import test from 'node:test'
import assert from 'node:assert/strict'
import type { ClientEvent, ServerEvent } from 'openai/resources/live/live'
import { liveEvents } from '../src/voice/live.ts'
import { liveRequest } from '../server/assistant.ts'
import { readProposal } from '../src/voice/contract.ts'
import { codeOf, startSong } from '../src/music/score.ts'
import { Session } from '../src/session.ts'

const initial = { code: codeOf(startSong), playing: false, improvising: false }
const change = {
  code: 'setcpm(128 / 4)\nkick: s("bd*4").gain(0.8)',
  reply: 'Nostan tempoa.',
  transport: 'play',
  lyric: null,
  voice: null,
  improvise: null,
  restoreAfter: null,
}

test('The server configures an audio session with a single bounded music tool', () => {
  const { session, transport } = liveRequest({ sdp: 'v=0 local offer', state: initial })
  assert.equal(transport.sdp, 'v=0 local offer')
  assert.equal(transport.type, 'webrtc')
  assert.equal(session.model, 'gpt-live-1.2')
  assert.equal(session.store, false)
  assert.equal(session.delegation?.type, 'responses')
  assert.ok((session.delegation?.acknowledgement_delay_ms ?? 0) <= 800)
  if (session.delegation?.type !== 'responses') throw Error('Missing backend')
  const backend = session.delegation.responses
  assert.equal(backend.tools?.length, 1)
  assert.equal(backend.tools[0].type, 'function')
  assert.equal(backend.tools[0].name, 'perform')
  assert.equal(backend.tools[0].strict, true)
  assert.equal(backend.parallel_tool_calls, false)
  assert.ok(!JSON.stringify(session).includes('OPENAI_API_KEY'))
})

test('Incoming text and voice proposals are constrained and validated before use', () => {
  const accepted = readProposal(change, startSong)
  assert.equal(accepted.song?.bpm, 128)
  assert.equal(accepted.song?.parts.hats.enabled, false)
  assert.equal(accepted.song?.parts.kick.gain, 0.8)
  assert.equal(readProposal({ ...change, code: null, transport: null }, startSong).song, undefined)
  assert.throws(() => readProposal({ ...change, transport: 'connect' }, startSong))
  assert.throws(() => readProposal({ ...change, code: 'fetch("test")' }, startSong))
  assert.throws(() => readProposal({ ...change, lyric: 'a'.repeat(121) }, startSong))
  assert.throws(() => readProposal({ ...change, restoreAfter: 100 }, startSong))
})

test('GPT-Live transcript and nested Responses events have one acknowledged side effect per call', () => {
  let calls = 0
  const outbound: ClientEvent[] = []
  const transcript: string[] = []
  const handle = liveEvents(
    {
      ready: () => transcript.push('started'),
      end: () => transcript.push('closed'),
      state: () => initial,
      warn: () => transcript.push('warning'),
      transcript: (role, delta) => transcript.push(role + ' ' + delta),
      perform: (value) => {
        const parsed = readProposal(value, startSong)
        calls++
        return parsed.reply
      },
    },
    (event) => outbound.push(event),
  )
  const send = (event: unknown) => handle(event as ServerEvent)
  const functionEvent = (id: string, data: unknown) => ({
    type: 'response.event',
    delegation_id: 'd1',
    event: {
      type: 'response.output_item.done',
      item: { type: 'function_call', name: 'perform', call_id: id, arguments: JSON.stringify(data) },
    },
  })
  send({ type: 'session.started' })
  send({ type: 'session.input_transcript.delta', delta: '128' })
  send({ type: 'response.event', event: { type: 'response.function_call_arguments.done' } })
  send(functionEvent('a', change))
  send(functionEvent('a', change))
  send(functionEvent('b', { ...change, code: 'invalid' }))
  send({ type: 'session.output_transcript.delta', delta: 'Selvä' })
  send({ type: 'session.closed' })
  assert.equal(calls, 1)
  assert.deepEqual(
    outbound.map((c) => c.type),
    ['response.item.create', 'response.create', 'response.item.create', 'response.create'],
  )
  assert.match(JSON.stringify(outbound[0]), /Nostan tempoa/)
  assert.match(JSON.stringify(outbound[2]), /No change/)
  assert.deepEqual(transcript, ['started', 'user 128', 'warning', 'assistant Selvä', 'closed'])
})

test('A later manual stop wins over a delayed voice edit', () => {
  const events: ClientEvent[] = []
  let playing = true
  let calls = 0
  const listener = liveEvents(
    {
      ready: () => {},
      end: () => {},
      transcript: () => {},
      warn: () => {},
      state: () => ({ ...initial, playing }),
      perform: () => {
        calls++
        return 'changed'
      },
    },
    (e) => events.push(e),
  )
  const emit = (event: unknown) => listener(event as ServerEvent)
  emit({ type: 'session.delegation.created', delegation: { id: 'old' } })
  playing = false
  emit({
    type: 'response.event',
    delegation_id: 'old',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        name: 'perform',
        call_id: 'delayed',
        arguments: JSON.stringify(change),
      },
    },
  })
  assert.equal(calls, 0)
  assert.match(JSON.stringify(events[0]), /Do not retry/)
  assert.equal(events[1].type, 'response.create')
})

test('Switching to local mode while waiting for mic permission releases even a late stream', async (t) => {
  const session = new Session()
  session.state = { ...session.state, available: true, gpt: true }
  let releasePermission!: (stream: unknown) => void
  const permission = new Promise((resolve) => {
    releasePermission = resolve
  })
  const stop = t.mock.fn()
  const post = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Unexpected request')
  })
  t.mock.method(session.engine, 'unlock', () => ({}))
  const win = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const devices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
  t.after(() => {
    if (win) Object.defineProperty(globalThis, 'window', win)
    else Reflect.deleteProperty(globalThis, 'window')
    if (devices) Object.defineProperty(navigator, 'mediaDevices', devices)
    else Reflect.deleteProperty(navigator, 'mediaDevices')
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { setTimeout, RTCPeerConnection: class {} },
  })
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => permission },
  })
  session.connect()
  assert.equal(session.state.live, 'starting')
  session.useGpt(false)
  assert.equal(session.state.live, 'off')
  assert.equal(session.state.gpt, false)
  releasePermission({ getTracks: () => [{ stop }] })
  await new Promise((resolve) => setImmediate(resolve))
  await session.send('Mitä soitat nyt?')
  assert.ok(session.state.messages.at(-1)!.content.includes(String(session.state.song.bpm)))
  assert.equal(stop.mock.callCount(), 1)
  assert.equal(post.mock.callCount(), 0)
})
test('The Live musician keeps the audio clock running only until the last pending edit resolves', () => {
  const results: boolean[] = []
  const listener = liveEvents(
    {
      ready: () => {},
      end: () => {},
      warn: () => {},
      transcript: () => {},
      state: () => initial,
      perform: () => 'ok',
      pending: (value) => results.push(value),
    },
    () => {},
  )
  const emit = (event: unknown) => listener(event as ServerEvent)
  const create = (id: string) => emit({ type: 'session.delegation.created', delegation: { id } })
  const complete = (id: string, type: string) =>
    emit({ type: 'response.event', delegation_id: id, event: { type } })
  create('first')
  create('second')
  complete('first', 'response.completed')
  assert.equal(results.at(-1), true)
  emit({
    type: 'response.event',
    delegation_id: 'second',
    event: {
      type: 'response.output_item.done',
      item: { type: 'function_call', name: 'perform', call_id: '1', arguments: JSON.stringify(change) },
    },
  })
  assert.equal(results.at(-1), false)
  for (const type of [
    'response.completed',
    'response.failed',
    'response.incomplete',
    'response.cancelled',
  ]) {
    create(type)
    assert.equal(results.at(-1), true)
    complete(type, type)
    assert.equal(results.at(-1), false)
  }
  for (const type of ['error', 'session.closed']) {
    create(type)
    emit({ type })
    assert.equal(results.at(-1), false)
  }
})
