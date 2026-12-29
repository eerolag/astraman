import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.ts'
import { beats, starter, nextBeat, countIn } from '../src/music/starters.ts'
import { musicalIdeas } from '../src/music/ideas.ts'
import { eventsFor, validate } from '../src/music/patterns.ts'
import { sectionAt } from '../src/music/form.ts'
import { makeArrangement } from '../src/music/arrangement.ts'
import { originals } from '../src/bank/editions.ts'
import { tracks, codeOf, copy, type Song } from '../src/music/score.ts'
import { groove } from '../src/music/jam.ts'

const context = { language: 'fi' as const, turn: 0, recent: [], archive: true }
function studio(t: TestContext) {
  const s = new Session()
  s.state.language = 'fi'
  t.mock.method(s.engine, 'unlock', () => ({}))
  t.mock.method(s.engine, 'play', () => {})
  t.mock.method(s.engine, 'stop', () => {})
  return s
}

test('All new-session choices are simple, silent until Play and cannot repeat immediately', (t) => {
  const seen = new Set()
  for (const i of beats.keys()) {
    const song = starter(i)
    const result = eventsFor(song, 0)
    assert.ok(result.length >= 2 && result.length <= 8)
    assert.ok(result.every((e) => ['kick', 'snare', 'hats'].includes(e.id)))
    assert.ok(new Set(result.map((e) => e.id)).size <= 2)
    assert.equal(song.fx, undefined)
    assert.match(countIn(song, 'fi'), new RegExp(song.bpm + ' BPM'))
    for (const id of tracks)
      if (song.parts[id].enabled) {
        const p = song.parts[id]
        assert.ok(!p.wave && !p.sample && !p.room && !p.delay && !p.duck && !p.lpf)
      }
    seen.add(result.map((e) => e.start + e.id + e.sound).join(','))
    const others = Array.from({ length: beats.length - 1 }, (_, j) =>
      nextBeat(i, () => j / (beats.length - 1) + 0.0001),
    )
    assert.equal(new Set(others).size, beats.length - 1)
    assert.ok(!others.includes(i))
  }
  assert.equal(seen.size, beats.length)
  const s = studio(t)
  for (let i = 0; i < 32; i++) {
    const prev = s.state.song
    s.reset()
    assert.notEqual(codeOf(prev), codeOf(s.state.song))
    assert.equal(s.state.playing, false)
    assert.equal(s.state.automatic, false)
    assert.equal(s.state.messages.length, 0)
    assert.equal(countIn(s.state.song, 'fi'), s.welcome)
  }
})
test('Starting simply still allows a layered 32-bar arrangement in one request', async (t) => {
  const s = studio(t)
  s.state.song = starter(0)
  await s.send('Tee 32 tahdin sovitus')
  assert.equal(s.state.plan?.bars.length, 32)
  const events = eventsFor(s.state.song, 0)
  assert.ok(new Set(events.map((e) => e.id)).size >= 4)
  assert.ok(s.state.song.fx)
})

test('Button choices respond to pulse, density, overlap, section and recent use', () => {
  const straight = musicalIdeas(starter(0), context)
  const broken = musicalIdeas(starter(3), context)
  assert.ok(straight.slice(0, 3).some((x) => x.key === 'offhat'))
  assert.ok(broken.slice(0, 3).some((x) => x.key === 'triplets'))
  assert.ok(!broken.some((x) => x.key === 'offhat'))
  const response = straight.find((x) => x.key === 'bass')!.apply(starter(0)).song!
  assert.ok(
    eventsFor(response, 0)
      .filter((e) => e.id === 'bass')
      .every((e) => e.start % 0.25 !== 0),
  )
  const clash = copy(response)
  clash.parts.bass.pattern = 'a1*4'
  assert.ok(musicalIdeas(clash, context).some((x) => x.key === 'separate'))
  assert.ok(!musicalIdeas(response, context).some((x) => x.key === 'separate'))
  const dense = groove('trance')
  dense.parts.hats.pattern = 'hh*16'
  assert.ok(musicalIdeas(dense, context).some((x) => x.key === 'air'))
  const breakIdeas = musicalIdeas(dense, { ...context, section: 'break' })
  assert.ok(!breakIdeas.some((x) => x.key === 'roll' || x.key === 'clap' || x.key === 'bass'))
  assert.notEqual(
    musicalIdeas(starter(0), { ...context, recent: [straight[0].label] })[0].label,
    straight[0].label,
  )
})
test('Every offer across the available pieces produces a playable edit', () => {
  const seen = new Set<string>()
  const unchanged = new Set<string>()
  const exercise = (s: Song, ctx: Parameters<typeof musicalIdeas>[1]) => {
    const before = codeOf(s)
    const choices = musicalIdeas(s, ctx)
    assert.ok(choices.length >= 2, 'Expected two musical options in ' + (ctx.section || 'loop'))
    assert.equal(new Set(choices.map((i) => i.label)).size, choices.length)
    for (const i of choices) {
      seen.add(i.key)
      const change = i.apply(s)
      assert.ok(change.song)
      const output = validate(change.song)
      if (codeOf(output) === before) unchanged.add(i.key)
      assert.equal(output.bpm, i.key === 'pace' ? change.song.bpm : s.bpm)
      assert.ok(eventsFor(output, 0).length + eventsFor(output, 1).length > 0)
      assert.equal(codeOf(s), before)
    }
  }
  for (const i of beats.keys()) exercise(starter(i), { ...context, turn: i })
  for (const [turn, piece] of originals.entries()) {
    const ctx = { ...context, turn, style: piece.style }
    exercise(piece.song, ctx)
    const plan = makeArrangement(piece.song, piece.sections!)
    for (const [index, s] of plan.bars.entries()) {
      exercise(s, { ...ctx, section: sectionAt(plan.sections, index).section.kind, language: 'en' })
    }
  }
  assert.ok(seen.size >= 20)
  assert.deepEqual([...unchanged], [])
})
test('A quick action is immediate, undoable and local even in GPT mode', (t) => {
  const s = studio(t)
  s.state.gpt = true
  s.state.available = true
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Network access')
  })
  const prior = s.state.song
  const first = musicalIdeas(prior, context).find((x) => x.key === 'bass')!
  s.performIdea(first)
  assert.ok(s.state.song.parts.bass.enabled)
  assert.equal(s.state.messages.at(-2)?.content, first.label)
  assert.equal(s.state.messages.at(-1)?.content, first.detail)
  assert.ok(s.state.playing)
  assert.ok(s.undo())
  assert.equal(codeOf(s.state.song), codeOf(prior))
  assert.equal(fetch.mock.callCount(), 0)
})

test('A break still brings the lows back after edits to other parts', (t) => {
  const s = studio(t)
  s.state.song = groove('trance')
  const cut = musicalIdeas(s.state.song, context).find((i) => i.key === 'cut')!
  s.performIdea(cut)
  assert.ok(s.breaking)
  assert.equal(s.state.song.parts.bass.enabled, false)
  s.slider('pad', 'room', 0.53)
  s.visual('pad', 'scope')
  t.mock.method(s.engine, 'position', () => ({ bar: 2, phase: 0 }))
  s.arrange()
  assert.ok(!s.breaking && s.state.playing)
  assert.ok(s.state.song.parts.kick.enabled && s.state.song.parts.bass.enabled)
  assert.equal(s.state.song.parts.pad.room, 0.53)
  assert.equal(s.state.song.parts.pad.widgets?.view, 'scope')
})
test('The last open hat preserves every onset in the original groove on both cycles', async (t) => {
  const session = studio(t)
  session.state.song = starter(2)
  await session.send('Kokeile 808-rumpuja')
  const s = session.state.song
  assert.ok(s.parts.hats.sample)
  for (const pattern of ['[~ hh]*4', 'hh*8', '~ hh ch ~ hh', 'hh [hh ~] [~ hh] ~', '[hh ~ hh]*4']) {
    s.parts.hats.pattern = pattern
    const option = musicalIdeas(s, context).find((x) => x.key === 'open')!
    assert.ok(option, pattern)
    const next = validate(option.apply(s).song!)
    assert.equal(next.parts.hats.sample, s.parts.hats.sample)
    for (const i of [0, 1]) {
      const hits = (song: Song) => eventsFor(song, i).filter((e) => e.id === 'hats')
      const a = hits(s)
      const b = hits(next)
      assert.deepEqual(
        b.map((e) => e.start),
        a.map((e) => e.start),
      )
      assert.deepEqual(
        b.map((e) => e.sound),
        a.map((e, j) => (i === 1 && j === a.length - 1 ? 'oh' : e.sound)),
      )
    }
  }
  s.parts.hats.pattern = 'shaker*4'
  assert.ok(!musicalIdeas(s, context).some((x) => x.key === 'open'))
})
