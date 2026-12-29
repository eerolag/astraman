import test from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { copy, startSong, codeOf, tracks } from '../src/music/score.ts'
import { eventsFor, parseCode, validate } from '../src/music/patterns.ts'
import { borrowIdea, describeIdea, relevantExamples, study } from '../src/music/examples.ts'
import { defaultForm } from '../src/music/form.ts'
import { groove } from '../src/music/jam.ts'
import { Library } from '../src/library.ts'
import { Session } from '../src/session.ts'
import { stateSchema } from '../server/assistant.ts'

const pattern = parseCode(
  'setcpm(146 / 4)\nkick: s("bd*4")\nbass: note("~ f#1 ~ d#2 ~ f#2 ~ b1").s("reese").duck(0.7)\npad: note("<[f#3,a3,c#4,e4] [b3,d4,f#4,a4]>").s("epiano").gain(.43)\nhats: s("hh*8")',
  startSong,
)
const source = { title: 'DO NOT SEND THIS TITLE', song: pattern }
test('An example describes timing, timbre and harmony without embedding musical or personal content', () => {
  const example = study(source)
  assert.equal(example.bpm, 146)
  assert.equal(example.bassBetweenKicksPct, 100)
  assert.equal(example.bassPerBar, 4)
  assert.equal(example.chordVoices, 4)
  assert.equal(example.chords, 'held')
  assert.equal(example.hatsPerBar, 8)
  assert.equal(example.kick, 'straight')
  assert.equal(example.sounds.bass, 'reese')
  assert.equal(example.sounds.pad, 'epiano')
  assert.equal(example.duckPct, 70)
  assert.match(describeIdea(example, 'fi'), /100 %/)
  assert.doesNotMatch(JSON.stringify(example), /f#|DO NOT SEND|\\n|bd\*4|pattern|gain|title|e4/)
  const plan = study({ title: '', song: startSong, sections: defaultForm(32) })
  assert.equal(plan.breakBeforeDrop, true)
  assert.equal(plan.contrasts, true)
  assert.ok(plan.leadPerBar > 0)
  assert.ok(
    !stateSchema.safeParse({
      code: '',
      playing: false,
      improvising: false,
      inspirations: [{ ...example, pattern: 'hi' }],
    }).success,
  )
})

test('Selection is limited to three distinct opted-in examples near the current tempo', () => {
  const lib = new Library()
  const tempos = [120, 130, 80, 121, 125, 70, 130]
  tempos.forEach((bpm, i) => {
    const e = lib.save({ title: String(i), song: { ...pattern, bpm } }, 'fi')
    if (bpm !== 120) lib.star(e.id, true)
  })
  assert.deepEqual(
    relevantExamples(lib.entries, startSong).map((t) => t.bpm),
    [121, 125, 130],
  )
  const alt = lib.entries.find((e) => e.song.bpm === 121)!
  lib.remove(alt.id)
  assert.deepEqual(
    relevantExamples(lib.entries, startSong).map((t) => t.bpm),
    [125, 130, 80],
  )
})

test('Local inspiration stays in the current harmony and varies one track at a time', () => {
  const data = study(source)
  const current = parseCode('kick: s("bd*4")\npad: note("[d3,f3,a3]").s("triangle")', startSong)
  const next = borrowIdea(current, data, 0, 'fi')!.song!
  assert.equal(next.bpm, 120)
  assert.match(next.parts.bass.pattern, /d1/)
  assert.doesNotMatch(next.parts.bass.pattern, /f#|d#/)
  assert.equal(next.parts.bass.wave, 'reese')
  assert.equal(next.parts.bass.duck, 0.7)
  assert.deepEqual(next.parts.pad, current.parts.pad)
  const kicks = eventsFor(next, 0)
    .filter((e) => e.id === 'kick')
    .map((e) => e.start)
  assert.ok(
    eventsFor(next, 0)
      .filter((e) => e.id === 'bass')
      .every((e) => !kicks.includes(e.start)),
  )
  assert.equal(current.parts.bass.enabled, false)
  for (const style of [
    'disco',
    'trance',
    'lofi',
    'breaks',
    'techno',
    'house',
    'trap',
    'rock',
  ] as const) {
    const example = study({ song: groove(style), title: '' })
    let previous = copy(startSong)
    for (let i = 0; i < 30; i++) {
      const variant = validate(borrowIdea(previous, example, i, 'en')!.song!)
      assert.equal(
        tracks.filter(
          (track) => JSON.stringify(variant.parts[track]) !== JSON.stringify(previous.parts[track]),
        ).length,
        1,
        style + ' ' + i,
      )
      assert.ok(eventsFor(variant, i).length)
      previous = variant
    }
  }
})

function studio(t: TestContext) {
  const s = new Session()
  s.state = { ...s.state, language: 'fi', available: true }
  t.mock.method(s.engine, 'unlock', () => ({}))
  t.mock.method(s.engine, 'play', () => {})
  t.mock.method(s.engine, 'stop', () => {})
  return s
}

test('Unstarring or deleting stops future sharing. GPT gets no history names, recordings or note sequences', async (t) => {
  const s = studio(t)
  s.applyCode(codeOf(pattern))
  const saved = s.state.entryId!
  s.rename(saved, 'Never share this name')
  s.reset()
  s.useGpt(true)
  const sent: unknown[][] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, options: RequestInit) => {
    const raw = String(options.body)
    assert.doesNotMatch(raw, /146 \/|f#|Never share|reese".*gain|recordAt/)
    const state = stateSchema.parse(JSON.parse(raw).state)
    sent.push(state.inspirations!)
    return Response.json({
      code: null,
      sections: null,
      transport: null,
      improvise: null,
      reply: 'Selvä.',
      lyric: null,
      voice: null,
      restoreAfter: null,
    })
  })
  await s.send('Mikä tempo on?')
  s.star(saved, true)
  await s.send('Miten rytmi etenee?')
  s.star(saved, false)
  await s.send('Entä nyt?')
  s.star(saved, true)
  s.remove(saved)
  await s.send('Entä nyt?')
  assert.deepEqual(
    sent.map((list) => list.length),
    [0, 1, 0, 0],
  )
  assert.deepEqual(sent[1][0], study(source))
})

test('A star guides explicit requests, Surprise, and automatic local playing without external calls', async (t) => {
  const s = studio(t)
  const network = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Network access')
  })
  s.applyCode(codeOf(pattern))
  const saved = s.state.entryId!
  s.star(saved, true)
  s.reset()
  await s.send('Mitä opit tähdistä?')
  assert.match(s.state.messages.at(-1)!.content, /100 %/)
  await s.send('Yllätä minut')
  assert.equal(s.state.song.parts.bass.wave, 'reese')
  assert.notEqual(s.state.song.bpm, 146)
  s.useExample(saved)
  assert.equal(s.state.song.parts.pad.wave, 'epiano')
  s.automatic(true)
  t.mock.method(s.engine, 'position', () => ({ bar: 8, phase: 0 }))
  s.arrange()
  assert.match(s.state.messages.at(-1)!.content, /tähdittämästäsi/)
  s.star(saved, false)
  const before = codeOf(s.state.song)
  await s.send('Ota idea tähdistä')
  assert.equal(codeOf(s.state.song), before)
  assert.match(s.state.messages.at(-1)!.content, /ensin kuvio/)
  assert.equal(network.mock.callCount(), 0)
})
test('Borrowed bass density follows the example and avoids irregular kick hits, even for sparse lines', () => {
  const data = study(source)
  for (const pattern of ['bd*4', 'bd ~ bd [~ bd]', 'bd ~ [~ bd] ~', 'bd ~ ~ bd ~ bd ~ ~']) {
    const current = parseCode(
      'kick: s("' + pattern + '")\npad: note("[d3,f3,a3]").s("epiano")',
      startSong,
    )
    for (const bassPerBar of [1, 2, 3, 4, 6, 8]) {
      const song = borrowIdea(current, { ...data, bassPerBar }, 0, 'fi')!.song!
      const events = eventsFor(song, 0)
      const kicks = events.filter((e) => e.id === 'kick').map((e) => e.start)
      const bass = events.filter((e) => e.id === 'bass')
      assert.equal(bass.length, bassPerBar)
      assert.ok(bass.every((e) => !kicks.includes(e.start)))
    }
  }
})
