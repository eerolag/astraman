import assert from 'node:assert/strict'
import test from 'node:test'
import type { ClientEvent, ServerEvent } from 'openai/resources/live/live'
import { instrumentMessages, typedMessages } from '../src/voice/live-context.ts'
import { Live, liveEvents, type InstrumentState } from '../src/voice/live.ts'
import { Engine } from '../src/music/engine.ts'
import { startSong } from '../src/music/score.ts'

const initial: InstrumentState = {
  code: 'setcpm(120 / 4)',
  language: 'fi',
  playing: false,
  improvising: false,
  revision: 1,
  form: 'Intro | bar 1',
}

function read(parts: string[]) {
  return JSON.parse(
    parts
      .map((part, i) => {
        assert.ok(Buffer.byteLength(part, 'utf8') <= 500)
        assert.equal(Buffer.from(part).toString('utf8'), part)
        assert.ok(part.includes('part ' + (i + 1) + '/' + parts.length + '.'))
        return part.slice(part.indexOf('\n') + 1)
      })
      .join(''),
  )
}

test('Live sends only changed instrument fields and explicitly clears removed ones', () => {
  const next = { ...initial, playing: true, form: undefined, revision: 2 }
  assert.deepEqual(instrumentMessages(initial, { ...initial }), [])
  assert.deepEqual(read(instrumentMessages(initial, next)), {
    playing: true,
    revision: 2,
    form: null,
  })
  const manual = { ...next, inspirations: [], sampled: ['pad' as const] }
  assert.deepEqual(read(instrumentMessages(next, manual)), { inspirations: [], sampled: ['pad'] })
  assert.deepEqual(read(instrumentMessages(manual, next)), { inspirations: null, sampled: null })
})

test('Large score changes fit the Live append limit, preserving complete Unicode data', () => {
  for (const n of [1, 359, 360, 361, 362, 363, 364, 365, 366, 367, 368, 369, 370, 371, 3990]) {
    const code = 'x'.repeat(n) + '🎸♭🪘 ♯\n\tääni "×"'
    const state = { ...initial, code }
    assert.deepEqual(read(instrumentMessages(initial, state)), { code })
    assert.deepEqual(read(instrumentMessages(undefined, state)), state)
  }
})

test('Typed Live turns request a single reply, even for long multilingual messages', () => {
  assert.equal(typedMessages('Lisää bassoa.').length, 1)
  for (const message of ['ä'.repeat(700), '🔉'.repeat(350), '"\n'.repeat(350), '音'.repeat(700)]) {
    const parts = typedMessages(message)
    assert.equal(read(parts), message)
    assert.equal(parts.filter((p) => p.includes('Reply aloud')).length, 1)
    assert.ok(parts.at(-1)?.includes('Reply aloud'))
  }
})

test('Changes to shared favorites take effect while the microphone prompt is open', () => {
  let refreshed = false
  const live = new Live(new Engine(startSong), {
    ready: () => {},
    end: () => {},
    warn: () => {},
    transcript: () => {},
    perform: () => '',
    state: (refresh) => {
      refreshed = !!refresh
      return initial
    },
  })
  live.update(true)
  assert.equal(refreshed, true)
})

test('An in-flight proposal cannot use a sample slot after the library has changed', () => {
  const results: ClientEvent[] = []
  let current: InstrumentState = {
    ...initial,
    sampleHints: [
      {
        role: 'kick',
        slot: 1,
        kind: 'shot',
        bpm: 0,
        root: 55,
        centroidHz: 180,
        lowPct: 90,
        sidePct: 4,
        attackMs: 1,
        durationMs: 330,
      },
    ],
  }
  let edits = 0
  const receive = liveEvents(
    {
      ready: () => {},
      end: () => {},
      warn: () => {},
      transcript: () => {},
      state: () => current,
      perform: () => {
        edits++
        return 'done'
      },
    },
    (event) => results.push(event),
  )
  const emit = (event: unknown) => receive(event as ServerEvent)
  emit({ type: 'session.delegation.created', delegation: { id: 'd' } })
  current = { ...initial, sampleHints: [] }
  emit({
    type: 'response.event',
    delegation_id: 'd',
    event: {
      type: 'response.output_item.done',
      item: { type: 'function_call', name: 'perform', arguments: '{}', call_id: '1' },
    },
  })
  assert.equal(edits, 0)
  assert.match(JSON.stringify(results[0]), /Do not retry/)
})

test('A successful Live edit is already reported in the tool result and needs no repeated append', () => {
  const outgoing: ClientEvent[] = [],
    warnings: string[] = [],
    pending: boolean[] = []
  let current = initial
  let previous = initial
  const receive = liveEvents(
    {
      ready: () => {},
      end: () => {},
      transcript: () => {},
      state: () => current,
      warn: (message) => warnings.push(message),
      pending: (value) => pending.push(value),
      perform: () => {
        current = { ...initial, code: 'setcpm(137 / 4)', playing: true, revision: 2 }
        return 'Done'
      },
      delivered: (state) => {
        previous = state
      },
    },
    (event) => outgoing.push(event),
  )
  const emit = (event: unknown) => receive(event as ServerEvent)
  emit({ type: 'session.delegation.created', delegation: { id: 'd' } })
  emit({ type: 'error', error: { code: 'invalid_value', client_event_id: 'instrument-1' } })
  assert.deepEqual(pending, [true])
  assert.match(warnings[0], /Soittimen tietoja/)
  emit({
    type: 'response.event',
    delegation_id: 'd',
    event: {
      type: 'response.output_item.done',
      item: { type: 'function_call', name: 'perform', arguments: '{}', call_id: '1' },
    },
  })
  assert.deepEqual(pending, [true, false])
  assert.deepEqual(
    outgoing.map((e) => e.type),
    ['response.item.create', 'response.create'],
  )
  const first = outgoing[0]
  assert.ok(first.type === 'response.item.create' && first.item.type === 'function_call_output')
  assert.deepEqual(JSON.parse(String(first.item.output)).state, current)
  assert.deepEqual(instrumentMessages(previous, current), [])
  assert.deepEqual(read(instrumentMessages(previous, { ...current, playing: false })), {
    playing: false,
  })
})
