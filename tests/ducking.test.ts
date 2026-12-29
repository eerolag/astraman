import test from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.ts'
import { copy, startSong, codeOf, melodic } from '../src/music/score.ts'
import { eventsFor, parseCode } from '../src/music/patterns.ts'
import { makeArrangement, editArrangement } from '../src/music/arrangement.ts'
import { duckChange } from '../src/music/ducking.ts'
import { sidechain } from '../src/music/synth.ts'
import { groove } from '../src/music/jam.ts'

const score = groove('trance')
const sections = [
  { kind: 'break' as const, bars: 4 },
  { kind: 'drop' as const, bars: 8 },
]

function lastDrop(t: TestContext) {
  const s = new Session()
  const plan = makeArrangement(score, sections)
  s.state = {
    ...s.state,
    gpt: true,
    available: true,
    language: 'fi',
    song: plan.bars[11],
    plan,
    step: 11,
    playing: true,
  }
  t.mock.method(s.engine, 'unlock', () => ({}))
  t.mock.method(s.engine, 'play', () => {})
  t.mock.method(s.engine, 'stop', () => {})
  s.engine.sequence(plan, 11)
  return s
}

test('Ducking reacts to actual kick onsets and releases faster at higher tempos', () => {
  const song = parseCode('kick: s("bd ~ [~ bd] ~")\npad: note("a4").s("sine").duck(0.7)', startSong)
  const times: number[][] = []
  const envelope = {
    cancelScheduledValues() {},
    setTargetAtTime(...args: number[]) {
      times.push(args)
    },
  } as unknown as AudioParam
  for (const hit of eventsFor(song, 0))
    if (hit.id === 'kick') sidechain(envelope, song.parts.pad.duck!, hit.start * 2, 120)
  assert.equal(times.length, 4)
  assert.deepEqual(
    times.map((t) => t[1]),
    [0, 0.055, 1.25, 1.305],
  )
  assert.ok(Math.abs(times[0][0] - 0.3) < 1e-6)
  assert.equal(times[1][0], 1)
  sidechain(envelope, 1, 2, 160)
  assert.ok(times[5][2] < times[1][2])
  song.parts.kick.gain = 0
  assert.ok(!eventsFor(song, 0).some((e) => e.id === 'kick'))
})

test('Per-track ducking leaves pitch, drum hits, faders, and the previous score intact', () => {
  const song = copy(score)
  song.parts.pad.enabled = true
  const ducked = duckChange('lisää duckia!', song, 'fi')!.song!
  for (const id of melodic) assert.equal(ducked.parts[id].duck, 0.55)
  assert.deepEqual(eventsFor(ducked, 0), eventsFor(song, 0))
  assert.equal(codeOf(parseCode(codeOf(ducked), startSong)), codeOf(ducked))
  const less = duckChange('vähemmän duckingia bassolle', ducked, 'fi')!.song!
  assert.equal(less.parts.bass.duck, 0.4)
  assert.equal(less.parts.lead.duck, 0.55)
  const strong = duckChange('sidechain pads 90 %', less, 'en')!.song!
  assert.equal(strong.parts.pad.duck, 0.9)
  assert.equal(duckChange('more ducking', strong, 'en')!.song!.parts.pad.duck, 1)
  assert.equal(codeOf(duckChange('poista ducking', strong, 'fi')!.song!), codeOf(song))
  assert.equal(duckChange('what is ducking?', song, 'en'), undefined)
  assert.equal(duckChange('lisää duckia ja muuta bassokuviota', song, 'fi'), undefined)
  assert.equal(duckChange('lisää duckia', startSong, 'fi')?.song, undefined)
  assert.throws(() => parseCode('kick: s("bd").duck(0.2)', song))
  assert.throws(() => parseCode('lead: note("c5").duck(1.1)', song))
  const plan = makeArrangement(ducked, sections)
  const plain = parseCode(codeOf(plan.bars[6]).replaceAll('.duck(0.55)', ''), plan.bars[6])
  const next = editArrangement(plan, 6, plain)
  assert.ok(next.bars.slice(4).every((b) => !b.parts.bass.duck))
  assert.equal(next.bars[0].parts.pad.duck, 0.55)
})
test('The Finnish request on bar 12 holds the eight-bar drop in GPT mode with no round trip', async (t) => {
  const s = lastDrop(t)
  const remote = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Unexpected')
  })
  const repeat = t.mock.method(s.engine, 'repeat')
  const song = s.state.song
  await s.send('lisää duckia!')
  assert.equal(remote.mock.callCount(), 0)
  assert.equal(s.state.playing, true)
  assert.equal(s.state.repeat, true)
  assert.equal(s.state.step, 11)
  assert.equal(repeat.mock.calls.at(-1)?.arguments[0], true)
  assert.equal(s.state.ended, false)
  assert.equal(s.state.plan!.bars.length, 12)
  assert.ok(s.state.plan!.bars.slice(4).every((b) => b.parts.bass.duck === 0.55))
  assert.ok(s.state.plan!.bars.slice(0, 4).every((b) => !b.parts.pad.duck))
  assert.match(s.state.messages.at(-1)!.content, /55 %/)
  assert.equal(s.state.song.parts.bass.pattern, song.parts.bass.pattern)
  assert.equal(s.state.song.parts.bass.gain, song.parts.bass.gain)
  await s.send('More ducking')
  assert.equal(s.state.song.parts.bass.duck, 0.7)
  assert.equal(repeat.mock.callCount(), 1)
  await s.send('Soita loppuun')
  assert.equal(s.state.repeat, false)
  s.engine.onEnd!()
  assert.equal(s.state.ended, true)
  assert.equal(s.state.playing, false)
  assert.equal(s.state.step, 11)
  await s.send('Toista tätä osaa')
  assert.equal(s.state.step, 4)
  assert.equal(s.state.playing, true)
  assert.equal(s.state.repeat, true)
  assert.equal(s.state.ended, false)
  await s.send('Seuraava osa')
  assert.equal(s.state.step, 0)
  assert.equal(s.state.repeat, false)
  assert.equal(s.state.playing, true)
  assert.doesNotMatch(s.state.messages.at(-1)!.content, /ei ole/)
})

test('Timeline repeat, chat edits and returning to loop can all revive a finished arrangement', async (t) => {
  for (const action of ['button', 'duck', 'start', 'exit']) {
    const s = lastDrop(t)
    s.engine.onEnd!()
    assert.equal(s.state.ended, true)
    if (action === 'button') s.repeat()
    if (action === 'duck') await s.send('lisää duckia!')
    if (action === 'start') await s.send('Play from start')
    if (action === 'exit') s.exitPlan()
    assert.equal(s.state.playing, true)
    assert.equal(s.state.ended, false)
    const hold = action === 'button' || action === 'duck'
    assert.equal(s.state.repeat, hold)
    assert.equal(s.state.step, hold ? 4 : 0)
    if (action === 'duck') assert.equal(s.state.song.parts.pad.duck, 0.55)
    if (action === 'exit') assert.equal(s.state.plan, undefined)
  }
})
test('Ordinary finite pieces still end, and a manual stop cancels a late GPT change', async (t) => {
  const s = lastDrop(t)
  let release!: (r: Response) => void
  const request = new Promise<Response>((resolve) => (release = resolve))
  t.mock.method(globalThis, 'fetch', () => request)
  assert.equal(s.engine.waitingForEdit!(), false)
  const turn = s.send('Make the lead sparkle')
  assert.equal(s.engine.waitingForEdit!(), true)
  s.stop()
  release(Response.json({ error: 'proposal' }, { status: 422 }))
  await turn
  assert.equal(s.engine.waitingForEdit!(), false)
  assert.equal(s.state.playing, false)
  assert.equal(s.state.repeat, false)
  assert.equal(s.state.step, 0)
  assert.equal(s.state.messages.length, 1)
})
test('Asking for synth ducking preserves the bass unless it is named', () => {
  for (const input of ['lisää duckia vain syntikoille', 'duck the synths 55%']) {
    const next = duckChange(input, score, 'fi')!.song!
    assert.deepEqual(next.parts.bass, score.parts.bass)
    assert.equal(next.parts.pad.duck, 0.55)
    assert.equal(next.parts.lead.duck, 0.55)
  }
  const both = duckChange('lisää duckia bassolle ja syntikoille', score, 'fi')!.song!
  for (const id of melodic) assert.equal(both.parts[id].duck, 0.55)
})
