import test from 'node:test'
import assert from 'node:assert/strict'
import { startSong, codeOf, copy, tracks } from '../src/music/score.ts'
import { defaultForm, lengthOf, sectionAt } from '../src/music/form.ts'
import { makeArrangement, editArrangement } from '../src/music/arrangement.ts'
import { eventsFor } from '../src/music/patterns.ts'
import { stepAt, waveHeader } from '../src/music/engine.ts'
import { changeFor } from '../src/music/commands.ts'
import { groove } from '../src/music/jam.ts'
import { readProposal } from '../src/voice/contract.ts'
import { Session } from '../src/session.ts'

test('English and Finnish support natural durations, explicit parts and temporary breaks', () => {
  const counts = (text: string) => changeFor(text, startSong, 0, 'en').sections!.map((s) => s.bars)
  for (const text of [
    'Tee 32 tahdin sovitus',
    'Tee tästä pidempi pätkä',
    'Make a longer arrangement',
    'Arrange 32 bars',
  ])
    assert.deepEqual(counts(text), [4, 8, 4, 4, 8, 4])
  for (const text of [
    '4 bars of intro, 8 bars of build, 16 bars of drop and 4 bars of outro',
    'Intro 4, build 8, drop 16, outro 4',
    '4 tahdin intro, 8 tahdin nousu, 16 tahdin droppi ja 4 tahdin outro',
    'Intro 4 tahtia, nousu 8 tahtia, droppi 16 tahtia, outro 4 tahtia',
  ])
    assert.deepEqual(counts(text), [4, 8, 16, 4], text)
  assert.equal(lengthOf(changeFor('kahden minuutin trancebiisi', startSong, 0, 'fi').sections!), 69)
  assert.equal(lengthOf(changeFor('A two minute house track', startSong, 0, 'en').sections!), 62)
  assert.equal(lengthOf(changeFor('a 90 second track at 128 BPM', startSong, 0, 'en').sections!), 48)
  assert.equal(lengthOf(changeFor('play a minute of house', startSong, 0, 'en').sections!), 31)
  for (const text of [
    'Play a 2-bar break',
    'Tee kahden tahdin breikki',
    'Give me a two bar breakdown',
  ]) {
    const c = changeFor(text, startSong, 0, 'fi')
    assert.equal(c.sections, undefined)
    assert.equal(c.restoreAfter, 2, text)
  }
  assert.ok(changeFor('Add a groovy bass', startSong, 0, 'en').song?.parts.bass.enabled)
  assert.ok(changeFor('Write a catchy melody', startSong, 0, 'en').song?.parts.lead.enabled)
  assert.ok(changeFor('Take it into trance', startSong, 0, 'en').song?.parts.lead.enabled)
  assert.equal(changeFor('Sing open skies', startSong, 0, 'en').lyric, 'open skies')
})

test('All lengths are finite and deterministic, and each form fits its bar budget', () => {
  for (let n = 2; n <= 128; n++) {
    for (const song of [true, false]) {
      const sections = defaultForm(n, song)
      assert.equal(lengthOf(sections), n)
      assert.ok(sections.every((s) => Number.isInteger(s.bars) && s.bars > 0))
      assert.equal(sectionAt(sections, n - 1).index, sections.length - 1)
    }
  }
  const plan = makeArrangement(startSong, defaultForm(32))
  assert.ok(new Set(plan.bars.map((b) => codeOf(b))).size >= 21)
  assert.ok(plan.bars.slice(16, 20).every((b) => !b.parts.kick.enabled && !b.parts.bass.enabled))
  assert.ok(plan.bars[20].parts.kick.enabled && plan.bars[20].parts.lead.enabled)
  assert.ok(plan.bars[14].parts.lead.lpf > plan.bars[12].parts.lead.lpf)
  assert.equal(plan.bars.at(-1)?.parts.kick.pattern, 'bd ~ ~ ~')
  assert.deepEqual(plan, makeArrangement(startSong, defaultForm(32)))
})
test('Every arrangement is playable with timing from Strudel and existing parts survive', () => {
  for (const style of [
    'house',
    'techno',
    'trance',
    'lofi',
    'disco',
    'rock',
    'breaks',
    'trap',
  ] as const) {
    const base = groove(style),
      original = copy(base)
    const plan = makeArrangement(base, defaultForm(64))
    for (const [i, b] of plan.bars.entries()) {
      const hits = eventsFor(b, i)
      assert.ok(hits.length)
      assert.ok(hits.every((hit) => Number.isFinite(hit.hz) && hit.start >= 0 && hit.start < 1))
    }
    assert.equal(plan.bars[4].parts.bass.pattern, base.parts.bass.pattern)
    assert.deepEqual(base, original)
  }
})
test('Sequencing keeps the requested entry point and can hold one section', () => {
  const plan = makeArrangement(startSong, defaultForm(32))
  const run = { plan, anchor: 233, first: 12, repeat: true }
  assert.deepEqual(
    Array.from({ length: 10 }, (_, i) => stepAt(run, i + 233)),
    [12, 13, 14, 15, 12, 13, 14, 15, 12, 13],
  )
  assert.equal(stepAt({ ...run, repeat: false }, 253), 32)
  assert.equal(stepAt({ ...run, first: 15 }, 234), 12)
})
test('Section edits keep the drum fills, other sections and undo source intact', () => {
  const plan = makeArrangement(startSong, defaultForm(32))
  const song = copy(plan.bars[12])
  song.bpm = 135
  song.parts.snare.gain = 0.28
  song.parts.lead.enabled = false
  const next = editArrangement(plan, 12, song)
  for (const [i, b] of next.bars.entries()) {
    assert.equal(b.bpm, 135)
    if (i >= 12 && i < 16) {
      assert.equal(b.parts.snare.gain, 0.28)
      assert.equal(b.parts.snare.pattern, plan.bars[i].parts.snare.pattern)
      assert.equal(b.parts.lead.enabled, false)
    } else assert.deepEqual(b.parts, plan.bars[i].parts)
  }
  assert.equal(plan.bars[12].parts.lead.enabled, true)
  assert.equal(plan.source.bpm, 120)
})
test('Tool plans accept bounded section overrides and reject invalid scores', () => {
  const raw = {
    reply: 'OK',
    code: null,
    improvise: null,
    transport: 'play',
    voice: null,
    lyric: null,
    restoreAfter: null,
  }
  const section = { kind: 'drop', bars: 8, lines: 'bass: note("d2 ~ f2 ~").s("sine").gain(0.65)' }
  const accepted = readProposal({ ...raw, sections: [section] }, startSong)
  const plan = makeArrangement(startSong, accepted.sections!)
  assert.ok(plan.bars.every((b) => b.parts.bass.pattern === 'd2 ~ f2 ~'))
  for (const bad of [
    { bars: 0 },
    { bars: 129 },
    { bars: 2.5 },
    { kind: 'nonsense' },
    { lines: 'setcpm(33)\nkick: s("bd")' },
    { lines: 'kick: s("bd*2000")' },
  ]) {
    assert.throws(() => readProposal({ ...raw, sections: [{ ...section, ...bad }] }, startSong))
  }
  assert.throws(() =>
    readProposal(
      {
        ...raw,
        sections: [
          { ...section, bars: 120 },
          { ...section, bars: 10 },
        ],
      },
      startSong,
    ),
  )
  for (const transport of ['undo', 'stop'])
    assert.throws(() => readProposal({ ...raw, sections: [section], transport }, startSong))
  const mixed = readProposal(
    { ...raw, sections: [section], improvise: true, restoreAfter: 2 },
    startSong,
  )
  assert.deepEqual(mixed.sections, [section])
  assert.equal(mixed.improvise, undefined)
  assert.equal(mixed.restoreAfter, undefined)
})
test('Interleaved Finnish speech stays in one message per participant', () => {
  const session = new Session()
  session.transcript('user', ' Hei, esi', 1100, 1250)
  session.transcript('assistant', ' Olen Astr', 1240, 1310)
  session.transcript('user', 'ttele itsesi', 1280, 1480)
  session.transcript('assistant', 'aman.', 1320, 1550)
  session.transcript('user', ' .', 1490, 1520)
  session.transcript('user', ' Soita', 3700, 3800)
  assert.deepEqual(
    session.state.messages.map((m) => m.content),
    ['Hei, esittele itsesi.', 'Olen Astraman.', 'Soita'],
  )
})
test('Long-session WAV headers use the actual sample rate and stereo frame count', () => {
  const rate = 48000,
    frames = rate * 60 * 25
  const v = new DataView(waveHeader(rate, frames))
  assert.equal(v.byteLength, 44)
  assert.equal(v.getUint32(4, true), 36 + frames * 4)
  assert.equal(v.getUint32(24, true), rate)
  assert.equal(v.getUint32(40, true), frames * 4)
  assert.equal(tracks.length, 6)
})
