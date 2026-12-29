import test from 'node:test'
import assert from 'node:assert/strict'
import { codeOf, copy, frequency, startSong, tracks } from '../src/music/score.ts'
import { parseCode, validate, eventsFor } from '../src/music/patterns.ts'
import { localChange, surprise } from '../src/music/jam.ts'
import { asWave } from '../src/music/engine.ts'

test('Strudel puts the four kicks, two claps and open spaces exactly on the grid', () => {
  const hits = eventsFor(startSong, 0)
  assert.deepEqual(
    hits.filter((e) => e.id === 'kick').map((e) => e.start),
    [0, 0.25, 0.5, 0.75],
  )
  assert.deepEqual(
    hits.filter((e) => e.id === 'snare').map((e) => e.start),
    [0.25, 0.75],
  )
  assert.deepEqual(
    hits.filter((e) => e.id === 'hats').map((e) => e.start),
    [0.125, 0.375, 0.625, 0.875],
  )
  assert.ok(hits.every((e) => e.length > 0 && e.sound))
  assert.equal(hits.length, 10)
  assert.equal(hits.find((e) => e.id === 'snare')?.token, 2)
  assert.deepEqual(eventsFor(startSong, 512), hits)
})

test('All generated scores round-trip and alternate without drift or unbounded values', () => {
  for (const name of [
    'disco',
    'trance',
    'house',
    'funk',
    'techno',
    'rock',
    'drum and bass',
    'lo-fi',
    'trap',
    'lisää matala basso',
    'lisää hi-hattia',
    'lisää syntikkaa',
  ]) {
    const song = localChange(name, startSong).song!
    const parsed = parseCode(codeOf(song), startSong)
    assert.deepEqual(song, parsed, name)
    for (let i = 0; i < 8; i++) {
      const events = eventsFor(parsed, i)
      assert.ok(events.length > 0)
      for (const e of events) {
        assert.ok(e.start >= 0 && e.start < 1 && e.length > 0 && Number.isFinite(e.hz))
        assert.ok(e.token >= 0 && e.token < song.parts[e.id].pattern.length)
      }
    }
  }
})

test('The note editor understands chords, groups, accidentals and cycle alternation', () => {
  const song = parseCode(
    'setcpm(30)\npad: note("<[e3,g3,b3] [d3,f#3,a3]>").s("sine").lpf(1100).gain(.55)',
    startSong,
  )
  assert.equal(song.bpm, 120)
  assert.equal(eventsFor(song, 0).length, 3)
  assert.equal(eventsFor(song, 1)[1].hz, frequency('gb3'))
  assert.equal(frequency('a4'), 440)
  assert.equal(frequency('C#4'), frequency('db4'))
  assert.deepEqual(eventsFor(song, 4), eventsFor(song, 0))
})

test('An invalid live edit is rejected without changing the last good pattern', () => {
  const saved = copy(startSong)
  for (const bad of [
    'kick: s("bd*1000000")',
    'kick: s("[bd*32]*32")',
    'kick: s("bd").gain(10)',
    'kick: s("bd").room(1.1)',
    'bass: note("a99")',
    'lead: note("e4").s("unknown")',
    'kick: s("bd")\nkick: s("bd*2")',
    'kick: s("hh")',
    'hats: s("hh").fast(128)',
    'setcpm(0 / 4)\nkick: s("bd")',
    'setcpm(201 / 4)\nkick: s("bd")',
    'kick: s("bd")\nalert("test")',
    'kick: s("bd").lpf(19500)',
    'kick: s("bd]")',
    'kick: s("~")',
    'kick: s("bd*0")',
    'kick: s("bd").delay(-1)',
    '// nothing',
    'hats: s("hh*8").room(NaN)',
    'kick: s("bd").constructor("return 1")()',
  ])
    assert.throws(() => parseCode(bad, startSong), bad)
  assert.deepEqual(startSong, saved)
})

test('Finnish requests keep the intended scope of each operation', () => {
  const first = localChange('Lisää groovaava basso ja nosta tempo 128 BPM', startSong).song!
  assert.equal(first.parts.bass.enabled, true)
  assert.equal(first.bpm, 128)
  const second = localChange('ota bassorumpu pois', first).song!
  assert.equal(second.parts.kick.enabled, false)
  assert.equal(second.parts.bass.enabled, true)
  const third = localChange('poista rummut ja lisää basso', startSong).song!
  assert.deepEqual(
    tracks.filter((i) => third.parts[i].enabled),
    ['bass'],
  )
  assert.equal(localChange('Hidasta 5', first).song!.bpm, 123)
  assert.equal(localChange('Nopeuta 10 bpm', first).song!.bpm, 138)
  assert.equal(localChange('Poista rummut', startSong).transport, 'stop')
  assert.equal(localChange('Pysäytä!', first).transport, 'stop')
  assert.equal(localChange('Kumoa', first).transport, 'undo')
  assert.equal(localChange('Mitä soitat nyt?', first).song, undefined)
  assert.equal(localChange('Tee kahden tahdin breikki', first).restoreAfter, 2)
  assert.equal(localChange('laula yö vaihtuu valoon', first).lyric, 'yö vaihtuu valoon')
  assert.equal(localChange('Selostus pois', first).voice, 'off')
  assert.equal(localChange('Puhu vocoderilla', first).voice, 'vocoder')
  assert.equal(localChange('improvisoi', first).improvise, true)
  assert.equal(localChange('lopeta improvisointi', first).improvise, false)
  assert.deepEqual(localChange('mitä mieltä säästä', first).song, undefined)
  assert.equal(startSong.parts.bass.enabled, false)
  assert.equal(startSong.bpm, 120)
})

test('Each automatic change affects only one part and is still playable after many cycles', () => {
  let song = copy(startSong)
  for (let turn = 0; turn < 70; turn++) {
    const next = validate(surprise(song, turn).song!)
    const changes = tracks.filter(
      (id) => JSON.stringify(next.parts[id]) !== JSON.stringify(song.parts[id]),
    )
    assert.equal(changes.length, 1)
    assert.ok(eventsFor(next, turn * 8).length > 0)
    song = next
  }
})

test('WAV has interleaved stereo PCM16 frames with peak protection', async () => {
  const blob = asWave({ channels: [new Float32Array([0, 2]), new Float32Array([-1, 0.5])], rate: 44100 })
  const bytes = new DataView(await blob.arrayBuffer())
  assert.equal(bytes.byteLength, 52)
  assert.equal(bytes.getUint16(22, true), 2)
  assert.equal(bytes.getUint32(24, true), 44100)
  assert.equal(bytes.getUint32(40, true), 8)
  assert.deepEqual(
    [44, 46, 48, 50].map((i) => bytes.getInt16(i, true)),
    [0, -16000, 32000, 8000],
  )
})
