import test from 'node:test'
import assert from 'node:assert/strict'
import { soundHints, rankSounds } from '../src/music/catalog.ts'
import {
  waves,
  patches,
  isWave,
  soundParts,
  describeWave,
  foundations,
} from '../src/music/instruments.ts'
import { measurements } from '../src/music/measurements.ts'
import { features } from '../src/music/measure.ts'
import { trimFor } from '../src/music/synth.ts'
import { startSong, codeOf, copy } from '../src/music/score.ts'
import { validate, parseCode } from '../src/music/patterns.ts'
import { soundRequest } from '../src/music/sounds.ts'
import { soundId } from '../src/music/traits.ts'
import { study } from '../src/music/examples.ts'
import { changeFor, localAlternative } from '../src/music/commands.ts'
import { stateSchema } from '../server/assistant.ts'

test('Dry reference bank covers each sound once and trims peaks within range', () => {
  assert.equal(patches.length, 32)
  assert.equal(foundations.length, 36)
  assert.equal(waves.length, 260)
  assert.equal(new Set(waves).size, waves.length)
  assert.deepEqual(Object.keys(measurements).sort(), [...waves].sort())
  assert.equal(new Set(Object.values(measurements).map((row) => JSON.stringify(row))).size, waves.length)
  for (const id of waves) {
    const m = measurements[id]
    assert.ok(m.attackMs >= 0 && m.durationMs > m.attackMs && m.durationMs < 2000, id)
    assert.ok(m.centroidHz > 0 && m.centroidHz < 12000, id)
    assert.ok(m.lowPct >= 0 && m.lowPct <= 100)
    assert.ok(trimFor(id) * m.peak <= 0.901 && m.peak > 0, id)
    assert.ok(isWave(id))
  }
})

test('The measurement code identifies frequency, attack and stereo side energy on known probes', () => {
  for (const frequency of [55, 220, 440, 990]) {
    const tone = Float32Array.from({ length: 24000 }, (_, i) =>
      i >= 12000
        ? 0
        : Math.min(1, i / 2400, (12000 - i) / 480) * Math.sin((2 * Math.PI * frequency * i) / 24000),
    )
    const f = features(tone, tone)
    // A 20 ms fade prevents a broadband click at the end of the tone.
    assert.ok(Math.abs(f.centroidHz - frequency) <= 2, JSON.stringify(f))
    assert.ok(f.attackMs >= 50 && f.attackMs <= 95)
    assert.equal(f.durationMs, 500)
    assert.equal(f.sidePct, 0)
    assert.equal(f.lowPct, frequency === 55 ? 100 : 0)
    assert.equal(
      features(
        tone,
        tone.map((v) => -v),
      ).sidePct,
      100,
    )
  }
  assert.throws(() => features(new Float32Array(2), new Float32Array(2)))
})

test('Search understands instrument aliases, timbres and explicit combinations in both languages', () => {
  for (const [text, role, wave] of [
    ['soita lämmin sähköpiano', 'pad', 'epiano_velvet'],
    ['add a wide Reese bass', 'bass', 'reese_wide'],
    ['Lisää kirkas huilu', 'lead', 'flute_shine'],
    ['blend a warm electric piano and bell', 'pad', 'epiano_velvet__bell'],
    ['Yhdistä sähköpiano ja kello', 'pad', 'epiano__bell'],
    ['Vaihda melodiaan marimba_snap', 'lead', 'marimba_snap'],
    ['soita reed organ', 'pad', 'reed'],
  ] as const) {
    assert.deepEqual(soundRequest(text), { role, wave }, text)
    const result = changeFor(text, startSong, 0, 'fi')
    assert.equal(result.song?.parts[role].wave, wave)
    assert.equal(result.song?.parts[role].pattern, startSong.parts[role].pattern)
  }
  for (const input of [
    'do not add piano',
    'Älä lisää urkuja',
    'What is a kalimba?',
    'Mikä on hyvä sähköpiano',
    'En halua kelloa',
    'stop piano',
    'poista piano',
    'add piano and lower the bass',
  ]) {
    assert.equal(soundRequest(input), undefined, input)
    assert.equal(localAlternative(input, startSong, 0, 'fi'), undefined, input)
  }
  assert.equal(rankSounds(startSong, 'pad', 'pehmeä sähköpiano', [], true)[0], 'epiano_velvet')
  assert.equal(rankSounds(startSong, 'lead', 'kalimba', [], true).length, 8)
  assert.equal(rankSounds(startSong, 'bass', 'xyz', [], true).length, 0)
  assert.equal(rankSounds(startSong, 'pad', '', [], true).length, 260)
})

test('Generated hybrids survive code, example analysis, and model validation with bounded synthesis', () => {
  const song = changeFor('tee oma soundi bassolle', startSong, 0, 'fi').song!
  const wave = song.parts.bass.wave!
  assert.ok(soundParts(wave).layer)
  assert.equal(study({ title: 'Hybrid', song }).sounds.bass, wave)
  assert.equal(parseCode(codeOf(song), startSong).parts.bass.wave, wave)
  for (const invalid of [
    'piano__bell__tape',
    'sine__rubber',
    'choir__marimba_velvet',
    'epiano();',
    'sub__xyz',
    'bass___bell',
    '__proto__',
    'acid_wide_snap',
    'constructor',
    'synth_wide',
    'piano\\n',
  ]) {
    assert.ok(!soundId.safeParse(invalid).success)
    assert.throws(() => parseCode('lead: note("a4").s("' + invalid + '")', startSong))
  }
})

test('Suggestions use measured attack and length, preserve user priorities and leave the song intact', () => {
  const early = rankSounds(startSong, 'pad', 'short chords')
  const long = rankSounds(startSong, 'pad', 'slow swelling chords')
  assert.ok(measurements[early[0]].durationMs < measurements[long[0]].durationMs)
  assert.ok(measurements[early[0]].attackMs < measurements[long[0]].attackMs)
  const ref = changeFor('add reese bass', startSong, 0, 'en').song!
  const liked = study({ title: 'private', song: ref })
  const original = copy(startSong)
  const hints = soundHints(startSong, '', [liked])
  assert.equal(hints.length, 9)
  assert.equal(hints[0].wave, 'reese')
  assert.equal(soundHints(startSong, 'sub bass', [liked])[0].wave, 'sub')
  assert.equal(new Set(hints.map((h) => soundParts(h.wave).family)).size, 9)
  for (const hint of hints) assert.equal(describeWave(hint.wave).role, hint.role)
  assert.deepEqual(startSong, original)
  const state = { playing: false, improvising: false, code: codeOf(startSong), soundHints: hints }
  assert.ok(stateSchema.safeParse(state).success)
  assert.ok(!stateSchema.safeParse({ ...state, soundHints: [...hints, hints[0]] }).success)
  assert.ok(
    !stateSchema.safeParse({ ...state, soundHints: [{ ...hints[0], title: 'injected text' }] }).success,
  )
  validate(ref)
})
