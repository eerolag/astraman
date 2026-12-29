import test from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type OpenAI from 'openai'
import { chat, liveRequest, liveSchema } from '../server/assistant.ts'
import { speechSchema, speechRequest, asSpeechWave } from '../server/speech.ts'
import { isSurprise, InvalidProposal } from '../src/voice/schema.ts'
import { openAIVoices } from '../src/voice/voices.ts'
import { Session } from '../src/session.ts'
import { originals } from '../src/bank/editions.ts'
import { codeOf, startSong } from '../src/music/score.ts'
import { readProposal } from '../src/voice/contract.ts'

// Use a complete arrangement to exercise live controls, independently of the random starter.
const openingSong = originals[0].song
const initial = { code: codeOf(startSong), playing: false, improvising: false }
const change = { code: 'setcpm(125 / 4)\nkick: s("bd ~ bd bd").gain(0.7)', reply: 'Uusi rytmi.' }
const base = {
  ...change,
  voice: null,
  transport: 'play',
  lyric: null,
  restoreAfter: null,
  improvise: null,
  sections: null,
}

function studio(t: TestContext, language: 'fi' | 'en' = 'fi') {
  const session = new Session()
  session.engine.setSong(openingSong)
  session.state = { ...session.state, song: openingSong, language, gpt: true, available: true }
  t.mock.method(session.engine, 'unlock', () => ({}))
  t.mock.method(session.engine, 'play', () => {})
  t.mock.method(session.engine, 'stop', () => {})
  return session
}
function apiWith(result: unknown, keys: string[][]) {
  return {
    responses: {
      create: async (req: { tools: Array<{ parameters: { properties: Record<string, unknown> } }> }) => {
        keys.push(Object.keys(req.tools[0].parameters.properties).sort())
        return {
          output: [{ type: 'function_call', name: 'perform', arguments: JSON.stringify(result) }],
        }
      },
    },
  } as unknown as OpenAI
}

test('Both Surprise buttons request a musical variation, never contradictory automation', async () => {
  for (const text of ['Yllätä minut', 'Surprise me', '  YLLÄTÄ MINUT! ']) {
    const keys: string[][] = []
    const result = await chat(apiWith(change, keys), {
      state: initial,
      messages: [{ role: 'user', content: text }],
    })
    assert.deepEqual(keys, [['code', 'reply']])
    assert.deepEqual(result, base)
    assert.equal(readProposal(result, startSong).song?.bpm, 125)
  }
  assert.equal(isSurprise('Surprise me with a 32 bar track'), false)
  const keys: string[][] = []
  const song = { ...base, sections: [{ kind: 'groove', bars: 8, lines: null }] }
  const longer = await chat(apiWith(song, keys), {
    state: initial,
    messages: [{ role: 'user', content: 'Tee 8 tahdin sovitus' }],
  })
  assert.ok(keys[0].includes('sections'))
  assert.deepEqual(longer.sections, song.sections)
  await assert.rejects(
    chat(apiWith({ ...change, voice: 'echo' }, []), {
      state: initial,
      messages: [{ role: 'user', content: 'Yllätä minut' }],
    }),
    InvalidProposal,
  )
})

test('A complete GPT arrangement takes precedence over extra improvise and restore flags', async (t) => {
  const session = studio(t)
  const sections = [
    { kind: 'intro', bars: 4, lines: null },
    { kind: 'drop', bars: 8, lines: null },
  ]
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ...base, sections, improvise: true, restoreAfter: 2 }),
  )
  await session.send('Tee pidempi sovitus')
  assert.equal(session.state.plan?.bars.length, 12)
  assert.equal(session.state.playing, true)
  assert.equal(session.state.automatic, false)
  assert.equal(session.state.messages.at(-1)?.content, change.reply)
  assert.deepEqual(session.state.entries[0].sections, sections)
})

test('Surprise recovers from malformed, oversized and unchanged replies in both languages', async (t) => {
  let reply: Response
  t.mock.method(globalThis, 'fetch', async () => reply)
  for (const lang of ['en', 'fi'] as const) {
    for (const result of [
      Response.json({ error: 'proposal' }, { status: 422 }),
      Response.json({ ...base, code: 'fetch("unsafe")' }),
      Response.json({ ...base, code: codeOf(openingSong) }),
      Response.json({
        ...base,
        sections: [
          { kind: 'intro', bars: 128, lines: null },
          { kind: 'drop', bars: 1, lines: null },
        ],
      }),
    ]) {
      reply = result
      const session = studio(t, lang)
      await session.send(lang === 'fi' ? 'Yllätä minut' : 'Surprise me')
      assert.equal(session.state.playing, true)
      assert.equal(session.state.song.parts.bass.enabled, true)
      assert.equal(session.state.busy, false)
      assert.equal(session.state.entries.length, 2)
      const message = session.state.messages.at(-1)!.content
      assert.match(message, lang === 'fi' ? /paikallista/ : /local variation/)
      assert.doesNotMatch(message, /Invalid arrangement|fetch|unsafe/)
      assert.ok(session.undo())
      assert.equal(codeOf(session.state.song), codeOf(openingSong))
    }
  }
})

test('Invalid edits, expired keys and late replies preserve the latest song', async (t) => {
  const session = studio(t)
  let response = async () =>
    Response.json({ ...base, sections: [{ kind: 'intro', bars: 10, lines: 'not a score' }] })
  t.mock.method(globalThis, 'fetch', () => response())
  await session.send('Tee alkuun intro')
  assert.equal(session.state.playing, false)
  assert.match(session.state.messages.at(-1)!.content, /Edellinen versio säilyi/)
  response = async () => Response.json({ error: 'upstream' }, { status: 401 })
  await session.send('Yllätä minut')
  assert.match(session.state.messages.at(-1)!.content, /avain ei kelvannut/)
  assert.equal(session.state.playing, false)
  response = async () => {
    session.setTempo(138)
    return Response.json({ error: 'proposal' }, { status: 422 })
  }
  await session.send('Yllätä minut')
  assert.equal(session.state.song.bpm, 138)
  assert.deepEqual(session.state.song.parts, openingSong.parts)
  assert.equal(session.state.playing, false)
})

test('Only built-in names go to OpenAI and local speech remains the default', () => {
  const text = 'Kuuntele bassoa.'
  const legacy = speechSchema.parse({ text })
  assert.equal(legacy.speaker, 'robot')
  assert.throws(() => speechRequest(legacy))
  assert.equal(openAIVoices.length, 10)
  assert.equal(
    liveRequest({ state: initial, sdp: 'v=0 local offer' }).session.audio?.output?.voice,
    'cedar',
  )
  for (const speaker of openAIVoices) {
    const r = speechRequest(speechSchema.parse({ text, speaker, language: 'fi' }))
    assert.equal(r.response?.audio?.output?.voice, speaker)
    assert.equal(r.response?.conversation, 'none')
    assert.match(r.response?.instructions ?? '', /Finnish/)
    assert.equal(r.response?.tools, undefined)
    assert.deepEqual(r.response?.input, [
      { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
    ])
    const call = liveRequest(
      liveSchema.parse({ state: initial, sdp: 'v=0 local offer', voice: speaker }),
    )
    assert.equal(call.session.audio?.output?.voice, speaker)
  }
  assert.throws(() => speechSchema.parse({ text, speaker: 'external' }))
  assert.throws(() => speechSchema.parse({ text: 'a'.repeat(511), speaker: 'alloy' }))
  assert.throws(() => speechSchema.parse({ text, speaker: 'ash', url: 'https://example.com' }))
  assert.throws(() => liveSchema.parse({ state: initial, sdp: 'v=0 local offer', voice: 'robot' }))
})

test('Speech WAV is 24 kHz mono PCM16, partial or empty audio is rejected', () => {
  const pcm = Buffer.from([1, 0, 2, 0, 3, 0])
  const wav = asSpeechWave(pcm)
  assert.equal(wav.readUInt32LE(4), wav.length - 8)
  assert.equal(wav.readUInt16LE(22), 1)
  assert.equal(wav.readUInt32LE(24), 24000)
  assert.equal(wav.readUInt32LE(28), 48000)
  assert.equal(wav.readUInt16LE(32), 2)
  assert.equal(wav.readUInt32LE(40), pcm.length)
  assert.deepEqual(wav.subarray(44), pcm)
  assert.throws(() => asSpeechWave(Buffer.alloc(0)))
  assert.throws(() => asSpeechWave(Buffer.alloc(3)))
})

test('Voice levels, speaker choice and monitoring are independent and silent until needed', async (t) => {
  const session = studio(t)
  const network = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Unexpected request')
  })
  session.speaker('marin')
  session.callVoice('sage')
  session.speechVolume(0.35)
  session.muteSpeech()
  session.previewVoice()
  assert.equal(session.state.speechVolume, 0)
  assert.equal(session.state.volume, 0.7)
  session.muteSpeech()
  session.speechVolume(NaN)
  session.speechVolume(1.1)
  assert.equal(session.state.speechVolume, 0.35)
  session.volume(0.93)
  session.reset()
  assert.equal(session.state.volume, 0.93)
  assert.equal(session.state.speechVolume, 0.35)
  assert.equal(session.state.speaker, 'marin')
  assert.equal(session.state.callVoice, 'sage')
  assert.equal(session.state.voice, 'off')
  assert.equal(network.mock.callCount(), 0)
})
const track = {
  track: 'bass',
  pattern: null,
  wave: null,
  enabled: null,
  room: null,
  gain: null,
  delay: null,
  duck: null,
  lpf: null,
}
const edited = {
  ...base,
  code: { bpm: null, tracks: [{ ...track, pattern: 'A1 ~ F♯2 ~', duck: 0.65 }] },
}

test('GPT and GPT-Live request constrained edits and retain all untouched parameters', async () => {
  const change = readProposal(edited, startSong)
  const { song } = change
  assert.ok(song)
  assert.deepEqual(song.parts.kick, startSong.parts.kick)
  assert.deepEqual(song.parts.bass, {
    ...startSong.parts.bass,
    enabled: true,
    pattern: 'a1 ~ f#2 ~',
    duck: 0.65,
  })
  const darker = readProposal(
    { ...edited, code: { bpm: 122, tracks: [{ ...track, lpf: 400 }] } },
    song,
  ).song!
  assert.equal(darker.bpm, 122)
  assert.deepEqual(darker.parts.bass, { ...song.parts.bass, lpf: 400 })
  const mute = readProposal(
    { ...edited, code: { bpm: null, tracks: [{ ...track, pattern: '~ ~ ~ ~' }] } },
    song,
  ).song!
  assert.equal(mute.parts.bass.enabled, false)
  assert.equal(mute.parts.bass.pattern, song.parts.bass.pattern)
  assert.equal(startSong.parts.bass.duck, undefined)
  const speech = liveRequest({ state: initial, sdp: 'v=0 local offer' }).session.delegation
  if (speech?.type !== 'responses') throw Error('Missing backend')
  const schema = JSON.stringify(speech.responses.tools)
  assert.match(schema, /"duck"/)
  assert.match(schema, /"tracks"/)
  const result = await chat(apiWith(edited, []), {
    state: initial,
    messages: [{ role: 'user', content: 'Funkier bass' }],
  })
  assert.deepEqual(result, edited)
  for (const invalid of [
    { pattern: 'a1*99999' },
    { pattern: 'c9' },
    { pattern: 'eval()' },
    { gain: 4 },
    { lpf: 10 },
    { duck: 1.9 },
    { track: 'invalid' },
    { wave: 'unknown' },
  ]) {
    assert.throws(() =>
      readProposal({ ...edited, code: { bpm: null, tracks: [{ ...track, ...invalid }] } }, song),
    )
  }
  assert.equal(song.parts.bass.pattern, 'a1 ~ f#2 ~')
})

test('GPT track and section changes can be combined without flattening the arrangement', async (t) => {
  const s = studio(t)
  const sections = [
    { kind: 'break', bars: 4, changes: null },
    { kind: 'drop', bars: 8, changes: [{ ...track, duck: 0.73 }] },
  ]
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ...edited, sections }))
  await s.send('Tee ensin neljän tahdin breikki ja sitten droppi')
  const plan = s.state.plan!
  assert.equal(plan.bars.length, 12)
  assert.equal(plan.bars[3].parts.kick.enabled, false)
  assert.equal(plan.bars[3].parts.bass.duck, 0.65)
  assert.ok(plan.bars.slice(4).every((b) => b.parts.bass.duck === 0.73))
  assert.equal(plan.bars[11].parts.bass.pattern, 'a1 ~ f#2 ~')
  assert.notEqual(plan.bars[8].parts.hats.pattern, plan.bars[11].parts.hats.pattern)
  assert.equal(s.state.repeat, false)
})

test('On invalid GPT output, known requests recover locally without more API calls', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ...base, code: { bpm: null, tracks: [{ ...track, pattern: 'b9' }] } }),
  )
  for (const [command, lang] of [
    ['Lisää groovaava basso', 'fi'],
    ['Add bass', 'en'],
    ['Lisää melodia', 'fi'],
    ['Tee 32 tahdin sovitus', 'fi'],
    ['Arrange 32 bars', 'en'],
    ['128 BPM', 'en'],
    ['Take it into trance', 'en'],
    ['Vie tämä tranceen', 'fi'],
  ] as const) {
    const s = studio(t, lang)
    const previous = fetch.mock.callCount()
    await s.send(command)
    assert.equal(s.state.playing, true, command)
    assert.equal(fetch.mock.callCount(), previous + 1)
    assert.match(s.state.messages.at(-1)!.content, lang === 'fi' ? /paikallisesti/ : /locally/)
    assert.equal(s.state.busy, false)
    if (command.includes('32')) assert.equal(s.state.plan!.bars.length, 32)
  }
  const question = studio(t)
  await question.send('Mikä on hyvä bassokuvio?')
  assert.equal(question.state.playing, false)
  assert.equal(question.state.song, openingSong)
})
test('Live controls accept mixed Finnish requests, lock exact levels and keep the music playing without a model', async (t) => {
  const s = studio(t)
  const unused = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('No network expected')
  })
  const first = s.state.song.fx!
  await s.send('Lisää äänimattoa ja kaikua')
  assert.ok(s.state.playing)
  assert.ok(s.state.song.fx!.bed > first.bed)
  assert.ok(s.state.song.fx!.echo > first.echo)
  await s.send('Avaa filtteri 77 %')
  assert.equal(s.state.song.fx?.filter, 0.77)
  assert.ok(s.state.song.fx!.pins.includes('filter'))
  s.releaseKnob('filter')
  s.setKnob('drive', 0.38)
  assert.deepEqual(s.state.song.fx?.pins, ['drive'])
  s.useGpt(false)
  await s.send('Tee 32 tahdin deep house')
  assert.equal(s.state.plan?.bars.length, 32)
  assert.equal(s.state.song.fx?.drive, 0.38)
  assert.ok(s.state.song.fx!.pins.includes('drive'))
  assert.ok(Object.values(s.state.song.parts).every((p) => p.enabled && p.gain))
  const notes = s.state.song.parts.pad.pattern
  await s.send('Vaihda soundeja')
  assert.equal(s.state.song.parts.pad.pattern, notes)
  assert.equal(unused.mock.callCount(), 0)
  s.stop()
})

test('An original reference starts the whole scored piece and can be adapted to a new tempo', async (t) => {
  const s = studio(t, 'en')
  const { bank } = await import('../src/bank/bank.ts')
  const v = bank.originals[1]
  s.useReference(v, true)
  assert.equal(s.state.title, v.name)
  assert.equal(s.state.plan?.bars.length, 32)
  assert.ok(s.state.playing)
  s.setTempo(129)
  s.useReference(bank.originals[2])
  assert.equal(s.state.song.bpm, 129)
  assert.equal(s.state.plan?.bars.length, 32)
  assert.ok(s.state.playing)
  s.stop()
})
