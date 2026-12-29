import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeAudio,
  fundamental,
  namedRole,
  namedPitch,
  pitchName,
  namedTempo,
} from '../src/bank/analysis.ts'
import { rate } from '../src/music/spectrum.ts'
import { fileKind } from '../src/bank/bank.ts'
import { character } from '../src/bank/labels.ts'
import { inStyle } from '../src/bank/selection.ts'
import { audioItem, readReference, editionRefs, type Sample } from '../src/bank/references.ts'
import { Musician, shortlist, referenceChange, closestReferences } from '../src/bank/selection.ts'
import { originals } from '../src/bank/editions.ts'
import { aiffToWav } from '../src/bank/pcm.ts'
import { codeOf, copy, startSong, type Track } from '../src/music/score.ts'
import { eventsFor, parseCode, validate } from '../src/music/patterns.ts'
import { editArrangement, makeArrangement, signature } from '../src/music/arrangement.ts'
import { traits, localSound } from '../src/music/traits.ts'
import { changeMix, knobs, motion, neutral } from '../src/music/motion.ts'
import { readProposal } from '../src/voice/contract.ts'
import { stateSchema } from '../server/assistant.ts'

const tone = (hz: number, seconds = 1) =>
  Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, i) => Math.sin((Math.PI * 2 * i * hz) / rate) * 0.8,
  )
const id = (n: number) => 'u_' + n.toString(16).padStart(24, '0')
function sample(n: number, role: Track, hz: number, sec = 0.5): Sample {
  const path = 'my-private-kit/' + role + '/unnamed-' + n + '.wav'
  const t = tone(hz, sec)
  return audioItem(path, id(n), t.length * 2, analyzeAudio(path, t, t)) as Sample
}

test('Folder hints favor specific instruments, tagged tempo and note over opaque file names', () => {
  assert.equal(namedRole('House/Bass Drums/Dry01.wav'), 'kick')
  assert.equal(namedRole('Electronic/Kit/Kicks/808 01.AIF'), 'kick')
  assert.equal(namedRole('A/B/Snares/clap-2.mp3'), 'snare')
  assert.equal(namedRole('Pack/Drums/Closed Hi-Hat/07.wav'), 'hats')
  assert.equal(namedRole('A/B/Chords & Pads/Slow strings_C#4.wav'), 'pad')
  assert.equal(namedRole('Techno/Melodic/Lead01.flac'), 'lead')
  assert.equal(namedRole('SynthBass/Deep 03.ogg'), 'bass')
  assert.equal(namedRole('Unknown/h.wav'), undefined)
  assert.equal(namedTempo('Deep_house/loops-122_BPM/Drums.wav'), 122)
  assert.equal(namedTempo('1000bpm.wav'), 0)
  assert.ok(Math.abs(namedPitch('soft-f#3-C2.wav') - 184.997) < 0.01)
  assert.equal(pitchName(namedPitch('Bell_Eb4.aiff')), 'Eb4')
  assert.equal(namedPitch('808.wav'), 0)
  for (const ext of ['wav', 'Aiff', 'aif', 'flac', 'MP3', 'M4A', 'OGG', 'opus'])
    assert.equal(fileKind('Library/Folder/file.' + ext), 'audio')
  for (const ext of ['strudel', 'str', 'js', 'txt', 'mjs'])
    assert.equal(fileKind('Strudel/code.' + ext), 'code')
  for (const file of [
    'file.pdf',
    '.hidden/song.js',
    '__MACOSX/._sound.wav',
    'node_modules/top.js',
    'Samples/.DS_Store',
    's.wav.command',
  ])
    assert.equal(fileKind(file), undefined)
})

test('Pitch, spectral balance and stereo width are calculated from PCM at multiple octaves', () => {
  for (const hz of [32.703, 55, 110, 220, 440, 493.88, 659.26, 880, 1760, 2093]) {
    const x = tone(hz)
    assert.ok(Math.abs(1200 * Math.log2(fundamental(x, x) / hz)) < 1, hz + ' Hz')
  }
  const bass = tone(55),
    note = tone(440)
  const low = analyzeAudio('Sub.wav', bass, bass)
  const high = analyzeAudio('Plucks/sample.wav', note, note)
  assert.ok(low.lowPct > 95 && high.lowPct < 3)
  assert.equal(high.root, 440.01)
  assert.equal(low.role, 'bass')
  assert.equal(low.sidePct, 0)
  assert.equal(high.shape.length, 44)
  assert.ok(analyzeAudio('Pads/Stereo.wav', bass, note).sidePct > 40)
  assert.equal(analyzeAudio('Pads/Noise_A3.wav', bass, bass).root, 220)
  assert.throws(() => analyzeAudio('x', new Float32Array(500), new Float32Array(500)))
  assert.throws(() => analyzeAudio('bad', new Float32Array(400).fill(NaN), new Float32Array(400)))
})

test('Bar-aligned rhythmic recordings can be loops, long recordings keep only analyzed traits', () => {
  for (const bpm of [72, 90, 120, 128, 165]) {
    const data = Float32Array.from(
      { length: Math.round((rate * 480) / bpm) },
      (_, i) => Math.sin(i * 0.05) * Math.exp(-((i / rate + 0.0001) % (60 / bpm)) * 42),
    )
    const a = analyzeAudio('Drum loops/Pattern.wav', data, data)
    assert.equal(a.kind, 'loop')
    assert.equal(a.bpm, bpm)
    assert.equal(analyzeAudio('One shots/Hats.wav', data, data).kind, 'shot')
    const audio = audioItem('test.wav', id(100), data.length, analyzeAudio('test.wav', data, data, 44))
    assert.equal(audio.type, 'audio')
    assert.ok(!('version' in audio))
    assert.ok(!('buffer' in audio))
  }
})

test('Uncompressed AIFF conversion respects endian, sample rate, padding and channels', () => {
  const data = new ArrayBuffer(62),
    v = new DataView(data)
  const tag = (at: number, s: string) =>
    new Uint8Array(data, at, s.length).set(new TextEncoder().encode(s))
  tag(0, 'FORM')
  v.setUint32(4, 54)
  tag(8, 'AIFF')
  tag(12, 'COMM')
  v.setUint32(16, 18)
  v.setUint16(20, 1)
  v.setUint32(22, 4)
  v.setUint16(26, 16)
  v.setUint16(28, 0x400e)
  v.setUint32(30, 0xac440000)
  tag(38, 'SSND')
  v.setUint32(42, 16)
  const samples = [-32767, 0, 110, 32000]
  samples.forEach((value, i) => v.setInt16(54 + i * 2, value))
  const wave = new DataView(aiffToWav(data))
  assert.equal(wave.getUint32(24, true), 44100)
  samples.forEach((x, i) => {
    for (const n of [0, 2]) assert.equal(wave.getInt16(44 + 4 * i + n, true), x)
  })
  v.setUint32(22, 0xffffffff)
  assert.throws(() => aiffToWav(data))
  assert.throws(() => aiffToWav(new ArrayBuffer(16)))
})

test('Text imports distinguish playable scores from static studies and never evaluate JS', () => {
  const own = copy(originals[0].song)
  own.parts.hats.sample = id(11)
  const valid = readReference('b/y.strudel', id(1), codeOf(own))
  assert.equal(valid?.type, 'code')
  assert.ok(valid?.version)
  assert.equal(valid.version.song.parts.hats.sample, undefined)
  assert.ok(valid.idea?.bassPerBar)
  const source =
    'setcpm(126/4)\n$: stack(s("bd*4"),s("~ cp ~ cp").room(.2),s("hh*8"))\n$: note("e1 ~ a1 ~").s("sawtooth").delay(.3)\nthrow Error("must not execute")'
  const idea = readReference('personal-title.js', id(2), source)
  assert.equal(idea?.bpm, 126)
  assert.equal(idea.version, undefined)
  assert.equal(idea.idea?.kick, 'straight')
  assert.equal(idea.idea?.hatsPerBar, 8)
  assert.equal(idea.idea?.bassPerBar, 2)
  assert.deepEqual(idea.fx, ['room', 'delay'])
  assert.doesNotMatch(JSON.stringify(idea.idea), /personal|title|throw|sawtooth|e1 /)
  assert.equal(readReference('test.js', id(4), '// note("c3")\nconsole.log(5)'), undefined)
  assert.equal(readReference('test.js', id(4), 'alert("no")'), undefined)
  assert.equal(readReference('test.js', id(4), 'note("a3")'.repeat(15000)), undefined)
  assert.ok(referenceChange(startSong, idea, 0, 'en').song?.parts.bass.enabled)
})

test('The built-in library is original, varied, playable and classified from its actual arrangements', () => {
  const refs = editionRefs()
  assert.equal(refs.length, 12)
  assert.equal(new Set(refs.map((r) => r.version!.song.parts.lead.wave)).size, 12)
  assert.equal(new Set(refs.map((r) => signature(r.version!.song))).size, 12)
  for (const ref of refs) {
    assert.ok(traits.safeParse(ref.idea).success)
    const v = ref.version!,
      song = v.song
    assert.deepEqual(parseCode(codeOf(song), startSong), song)
    const plan = makeArrangement(song, v.sections!)
    assert.ok(plan.bars.length >= 16)
    assert.equal(new Set(eventsFor(plan.bars[0], 0).map((e) => e.id)).size, 6, ref.name)
    assert.ok(song.fx?.auto)
    for (const [i, b] of plan.bars.entries())
      assert.ok(eventsFor(b, i).length >= 2, ref.name + ' bar ' + i)
    assert.ok(ref.fx.length >= 3)
  }
  assert.equal(closestReferences(refs, startSong, 'trance', 0)[0].style, 'Trance')
})

test('Sample matching respects role, tuning and loop tempo, rotates recent sounds and omits private metadata', () => {
  const samples = [
    sample(1, 'bass', 55),
    sample(2, 'bass', 82),
    sample(3, 'lead', 440),
    sample(4, 'pad', 220),
    sample(5, 'bass', 1600),
  ]
  const bad = sample(6, 'hats', 4000)
  bad.audio.kind = 'loop'
  bad.audio.bpm = 178
  const flat = sample(7, 'pad', 220)
  flat.audio.root = 0
  samples.push(bad, flat)
  const s = copy(originals[0].song)
  const one = shortlist(samples, s, '')
  assert.equal(one.palette.bass?.length, 2)
  assert.ok(!one.palette.bass.includes(id(5)))
  assert.deepEqual(one.palette.pad, [id(4)])
  assert.equal(one.palette.hats, undefined)
  const two = shortlist(samples, s, '', [one.palette.bass[0]])
  assert.notEqual(two.palette.bass?.[0], one.palette.bass[0])
  for (const hint of one.hints) assert.ok(localSound.safeParse(hint).success)
  assert.doesNotMatch(JSON.stringify(one.hints), /private|wav|u_|kit|unnamed/)
  const state = {
    code: codeOf(s),
    playing: true,
    improvising: false,
    sampleHints: one.hints,
    libraryIdeas: [editionRefs()[0].idea],
  }
  assert.ok(stateSchema.safeParse(state).success)
  assert.ok(
    !stateSchema.safeParse({ ...state, sampleHints: [{ ...one.hints[0], name: 'anything' }] }).success,
  )
})
test('The musician varies repeated requests, while a named bass takes precedence over auto-pick', () => {
  const player = new Musician()
  const song = originals[0].song
  player.remember(song)
  const takes = Array.from({ length: 6 }, () => player.arrange(song, [], 'techno', [], true))
  for (const id of ['bass', 'pad', 'lead'] as const)
    assert.ok(new Set(takes.map((s) => s.parts[id].wave)).size >= 3)
  const named = player.arrange(song, [sample(1, 'bass', 55)], 'acid bass', [], true)
  assert.ok(named.parts.bass.wave?.startsWith('acid'))
  assert.equal(named.parts.bass.sample, undefined)
  const only = player.arrange(startSong, [], 'only drums', [], true)
  assert.equal(only.parts.bass.enabled, false)
})
test('Motion and local samples round trip, propagate through arranged edits, and respect locks', () => {
  const song = copy(originals[0].song)
  song.parts.snare.sample = id(237)
  song.fx!.pins = ['bed', 'arp']
  const restored = parseCode(codeOf(song), startSong)
  assert.deepEqual(restored, song)
  const initial = motion(song, 0, 0),
    later = motion(song, 2, 0.25)
  assert.equal(initial.bed, later.bed)
  assert.equal(initial.arp, later.arp)
  assert.notEqual(initial.filter, later.filter)
  const plan = makeArrangement(song, [
    { kind: 'build', bars: 4 },
    { kind: 'drop', bars: 4 },
  ])
  const cut = copy(plan.bars[2])
  delete cut.parts.snare.sample
  cut.fx!.filter = 0.19
  const edited = editArrangement(plan, 2, cut)
  assert.ok(!edited.bars[0].parts.snare.sample)
  assert.equal(edited.bars[6].parts.snare.sample, id(237))
  assert.ok(edited.bars.every((b) => b.fx?.filter === 0.19))
  assert.notEqual(motion(edited.bars[0], 0, 0).space, motion(edited.bars[4], 0, 0).space)
  assert.throws(() => parseCode(codeOf(song).replace(id(237), '../secret'), song))
  assert.throws(() => parseCode(codeOf(song).replace('bed=0.65', 'bed=50'), song))
  assert.throws(() => validate({ ...song, fx: { ...song.fx!, arp: NaN } }))
  assert.equal(changeMix(song, 'enemmän kaikua')?.fx?.echo, 0.54)
  assert.equal(changeMix(song, 'turn off automation')?.fx?.auto, false)
  assert.equal(changeMix(song, 'more texture')?.fx?.bed, 0.87)
  assert.equal(changeMix(song, 'filter 40%')?.fx?.filter, 0.4)
  assert.equal(changeMix(song, 'turn off echo')?.fx?.echo, 0)
  assert.deepEqual(motion(startSong, 0, 0.4), neutral)
})

test('Model requests resolve only an offered role and slot, with manual controls protected', () => {
  const base = copy(originals[0].song)
  base.fx!.pins = ['bed']
  const mix = { ...Object.fromEntries(knobs.map((k) => [k, null])), bed: 0.1, echo: 0.68, auto: true }
  const code = {
    tracks: [],
    bpm: null,
    mix,
    samples: [
      { track: 'lead', slot: 1 },
      { track: 'bass', slot: 2 },
    ],
  }
  const response = {
    code,
    reply: 'A wider echo.',
    transport: 'play',
    lyric: null,
    voice: null,
    improvise: null,
    restoreAfter: null,
    sections: null,
  }
  const next = readProposal(response, base, { lead: [id(1)], bass: [id(2)] }).song!
  assert.equal(next.parts.lead.sample, id(1))
  assert.equal(next.parts.bass.sample, undefined)
  assert.equal(next.fx?.bed, base.fx?.bed)
  assert.equal(next.fx?.echo, 0.68)
  assert.equal(
    readProposal({ ...response, code: { ...code, samples: [{ track: 'lead', slot: 0 }] } }, next).song
      ?.parts.lead.sample,
    undefined,
  )
  assert.throws(() =>
    readProposal({ ...response, code: { ...code, samples: [{ track: 'lead', slot: 3 }] } }, base),
  )
  assert.throws(() => readProposal({ ...response, code: { ...code, mix: { ...mix, space: 3 } } }, base))
})
test('Short imports can also be studied as references without unbounded model metrics', () => {
  for (const time of [0.014, 0.024, 0.049, 0.25]) {
    const x = tone(440, time)
    const path = 'Samples/keys/A4.wav'
    const shot = analyzeAudio(path, x, x)
    const reference = analyzeAudio(path, x, x, time, true)
    assert.equal(shot.kind, 'shot')
    assert.equal(reference.kind, 'song')
    const { bpm, centroidHz, sidePct, lowPct, contrast, speed } = reference
    assert.ok(
      stateSchema.safeParse({
        code: codeOf(startSong),
        playing: false,
        improvising: false,
        textures: [{ bpm, centroidHz, sidePct, lowPct, contrast, speed }],
      }).success,
    )
  }
})

test('Matching uses measured tone, width, envelope and duration even for numbered sounds', () => {
  const song = copy(originals[0].song)
  const a = sample(101, 'lead', 440)
  const b: Sample = {
    ...a,
    id: id(102),
    audio: { ...a.audio, sidePct: 32, centroidHz: 6400, durationMs: 1560, attackMs: 116 },
  }
  const best = (text: string) => shortlist([b, a], song, text).palette.lead![0]
  assert.equal(best('leveä sample melodialle'), b.id)
  assert.equal(best('kirkas sample'), b.id)
  assert.equal(best('short and punchy'), a.id)
  assert.equal(best('lämmin ja kuiva'), a.id)
  assert.equal(best('wide stereo'), b.id)
  const roll = sample(111, 'hats', 4020),
    hit = sample(112, 'hats', 4210)
  Object.assign(roll.audio, { kind: 'loop', bpm: 120 })
  assert.deepEqual(shortlist([roll, hit], song, 'sample one shot').palette.hats, [hit.id])
  assert.deepEqual(shortlist([roll, hit], song, 'loop sample').palette.hats, [roll.id])
})

test('Rotation explores each role independently across long sessions', () => {
  const palette = new Musician()
  const kit = [
    sample(11, 'kick', 60),
    sample(12, 'snare', 410),
    sample(13, 'hats', 2500),
    sample(14, 'lead', 440),
    sample(15, 'pad', 176),
    sample(16, 'bass', 66),
  ]
  const variations = Array.from({ length: 10 }, (_, i) =>
    kit.map((x) => ({ ...x, id: id(i * 10 + Number.parseInt(x.id.slice(-2), 16)) })),
  ).flat()
  let song = originals[0].song
  const chosen = new Set<string>()
  for (let i = 0; i < 10; i++) {
    song = palette.playSamples(song, variations, '', undefined, true, true).song
    palette.remember(song)
    for (const [track, part] of Object.entries(song.parts)) {
      assert.ok(part.sample, track)
      chosen.add(part.sample)
    }
  }
  assert.equal(chosen.size, 60)
})

test('Direct FX requests enable the needed backing and remove residual track sends without mutating saved scores', () => {
  assert.equal(changeMix(startSong, 'more texture')!.parts.pad.enabled, true)
  assert.equal(startSong.parts.pad.enabled, false)
  const original = originals[0].song
  const dry = changeMix(original, 'sammuta kaiku ja tilakaiku eli echo ja reverb')!
  assert.ok(Object.values(dry.parts).every((p) => !p.room && !p.delay))
  assert.equal(dry.fx?.space, 0)
  assert.equal(dry.fx?.echo, 0)
  assert.ok(original.parts.pad.room && original.parts.lead.delay)
})
test('The same acoustic descriptors support English and Finnish search and musical matching', () => {
  const asset = sample(1, 'kick', 60, 0.18)
  assert.ok(character(asset).flat().includes('napakka'))
  assert.ok(character(asset).flat().includes('punchy'))
  const plain = audioItem('01.wav', id(91), 256, {
    ...asset.audio,
    kind: 'song',
    sidePct: 0,
    centroidHz: 500,
  })
  const airy = audioItem('02.wav', id(92), 256, {
    ...asset.audio,
    kind: 'song',
    sidePct: 30,
    centroidHz: 5400,
  })
  assert.ok(plain.type === 'audio' && airy.type === 'audio')
  assert.equal(closestReferences([plain, airy], startSong, 'leveä', 0)[0].id, airy.id)
  assert.equal(closestReferences([plain, airy], startSong, 'dark', 0)[0].id, plain.id)
  assert.equal(inStyle('try deep house', 'Trance'), 'try deep house')
  assert.equal(inStyle('softer sounds', 'Trance'), 'softer sounds Trance')
})
test('Paired controls distinguish reverb and echo, and leave open-ended instructions for GPT', () => {
  const v = originals[0].song
  const fx = changeMix(v, 'tilakaiku 40 % ja kaiku 10 %')?.fx
  assert.equal(fx?.space, 0.4)
  assert.equal(fx.echo, 0.1)
  assert.equal(changeMix(v, 'lisää tilantuntua ja keksi jotain'), undefined)
  assert.equal(changeMix(v, 'more reverb and less echo')?.fx?.echo, 0.1)
})
test('Periodic tremolo on a pitched instrument is not a tempo unless labelled as a loop', () => {
  const x = Float32Array.from(
    { length: rate * 3.2 },
    (_, i) => Math.sin((i * 220 * 2 * Math.PI) / rate) * Math.exp(-((i / rate + 0.0001) % 0.4) * 12),
  )
  for (const path of ['Packs/Pads/Aura_A3.wav', 'Packs/Lead/Cloud_A3.wav', 'Packs/Lead/Halo.wav']) {
    const a = analyzeAudio(path, x, x)
    assert.equal(a.kind, 'shot')
    assert.equal(a.bpm, 0)
    assert.ok(Math.abs(a.root - 220) < 2)
  }
  const loop = analyzeAudio('Packs/Loops/Aura_A3_150bpm.wav', x, x)
  assert.equal(loop.kind, 'loop')
  assert.equal(loop.bpm, 150)
})
