import { copy, frequency, tracks, clamp, round, startSong, codeOf } from './score.ts'
import type { Song, Track, Part } from './score.ts'
import { validate, parseCode } from './patterns.ts'
import { cue, liveMix } from './motion.ts'
import { kinds, maxBars, maxSections, lengthOf, sectionAt } from './form.ts'
import type { Kind, Section } from './form.ts'

export type Patches = Partial<Record<Track, Partial<Part>>>
// Optional source-derived envelopes hold one value per bar. Changing just
// one mixer control releases only that envelope in the current movement.
export type Automation = Partial<Record<Track, { gain?: number[]; lpf?: number[] }>>
export type Movement = Section & { changes?: Patches; automation?: Automation }
export type ScorePlan = { source: Song; sections: Movement[] }
export type Arrangement = ScorePlan & { bars: Song[] }

const notePattern = /[a-g][#b]?[1-6]/gi
const spellings = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b']
function midi(note: string) {
  return Math.round(69 + 12 * Math.log2(frequency(note) / 440))
}
function pitch(value: number) {
  const n = clamp(value, 24, 95)
  return spellings[n % 12] + (Math.floor(n / 12) - 1)
}
export function tonality(source: Song) {
  const sounding = (['bass', 'pad', 'lead'] as const).filter((id) => source.parts[id].enabled)
  const notes = sounding.flatMap((id) => source.parts[id].pattern.match(notePattern) || []).map(midi)
  const tonic = (notes[0] ?? 45) % 12
  const intervals = notes.map((n) => (n - tonic + 12) % 12)
  const major = intervals.includes(4) && !intervals.includes(3)
  const scale = major ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]
  const note = (degree: number, octave: number) =>
    pitch(tonic + (octave + 1 + Math.floor(degree / 7)) * 12 + scale[((degree % 7) + 7) % 7])
  return note
}
type Scale = ReturnType<typeof tonality>

// An original call and answer. Keep the same motif across the form, with
// a different cadence on the return. Existing user motifs take precedence.
function harmony(note: Scale, kind: Kind, i: number, occurrence: number) {
  const phrase = Math.floor(i / 4)
  const secondary = kind === 'bridge' || kind === 'break' || (occurrence + phrase) % 2 === 1
  const root = (secondary ? [5, 2, 3, 4] : [0, 5, 6, 3])[i % 4]
  const voiced = [root, root + 2, root + 4].map((d) => note(d >= 5 ? d - 7 : d, 3))
  const chord = '[' + voiced.join(',') + ']'
  const floor = (n: number) => {
    const m = midi(note(n, 1))
    return pitch(m < 32 ? m + 12 : m > 45 ? m - 12 : m)
  }
  const low = floor(root),
    fifth = floor(root + 4),
    high = pitch(midi(low) + 12)
  const bass = [
    low + ' ~ ' + high + ' [~ ' + fifth + '] ~ ' + low + ' ' + fifth + ' ~',
    low + ' [~ ' + high + '] ~ ' + low + ' ' + fifth + ' ~ ' + high + ' ~',
    low + ' ~ ' + fifth + ' ~ [~ ' + high + '] ' + low + ' ~ ' + fifth,
    low + ' [~ ' + low + '] ' + high + ' ~ ' + fifth + ' ' + high + ' [~ ' + low + '] ~',
  ][i % 4]
  const melody = [
    '~ 4 [7 8] ~ 9 ~ 7 ~',
    '4 [~ 2] ~ 5 ~ ~ 2 ~',
    '~ 6 8 [~ 10] 8 ~ 4 ~',
    secondary ? '5 ~ [4 2] ~ 0 ~ ~ ~' : '3 ~ [5 7] 5 ~ 4 ~ ~',
  ][i % 4].replace(/\d+/g, (n) => note(Number(n), 4))
  return { low, bass, chord, melody, fifth, high, root }
}

function arrangeBar(
  source: Song,
  note: Scale,
  kind: Kind,
  i: number,
  bars: number,
  pass: number,
  isLast: boolean,
) {
  const song = copy(source)
  song.fx ??= liveMix()
  cue(song, kind, i, bars)
  const p = song.parts
  const h = harmony(note, kind, i, pass)
  const move = (i + 1) / bars
  const last = i === bars - 1
  const answer = (i + pass * 4) % 8 >= 4
  const fill = i % 4 === 3
  const b = source.parts
  const use = (id: Track, on = true, volume = 1) => {
    p[id].enabled = on
    p[id].gain = round(clamp((b[id].gain || startSong.parts[id].gain) * volume, 0, 1))
  }
  // The starting rhythm defines the feel. A tempo edit must not recompose
  // other sections when it crosses a BPM threshold.
  const sparse = /^bd\s+~/.test(b.kick.pattern)
  const disco = b.kick.pattern === 'bd*4' && b.lead.wave !== 'sawtooth'
  const melodic = b.bass.enabled || b.pad.enabled || b.lead.enabled
  if (!b.bass.enabled) p.bass.pattern = h.bass
  if (!b.pad.enabled) p.pad.pattern = h.chord
  if (!b.lead.enabled) p.lead.pattern = h.melody
  if (!b.kick.enabled) p.kick.pattern = sparse ? 'bd ~ [~ bd] ~' : 'bd*4'
  if (!b.hats.enabled) p.hats.pattern = '[~ hh]*4'
  if (!b.snare.enabled) p.snare.pattern = '~ cp ~ cp'
  if (!melodic && disco) p.bass.lpf = 680
  // Long sections also develop inside each four/eight-bar phrase.
  switch (kind) {
    case 'intro': {
      use('kick', true, 0.73 + move * 0.25)
      use('hats', true, 0.5 + move * 0.4)
      p.hats.pattern = move <= 0.5 ? '[~ hh] ~ [~ hh] ~' : '[~ hh]*4'
      p.hats.lpf = Math.round(4400 + move * 6400)
      use('snare', true, move > 0.5 ? 0.75 : 0.46)
      if (move <= 0.5) p.snare.pattern = '~ rim ~ [~ cp]'
      use('pad', true, 0.65 + 0.18 * move)
      p.pad.lpf = Math.round(440 + move * 970)
      p.pad.room = 0.56
      use('bass', true, 0.58 + 0.25 * move)
      if (!b.bass.enabled) p.bass.pattern = h.low + ' ~ ~ ' + h.fifth
      use('lead', true, 0.42 + 0.21 * move)
      if (!b.lead.enabled) p.lead.pattern = note(h.root + 4, 4) + ' ~ ~ [~ ' + note(h.root + 2, 4) + ']'
      p.lead.delay = 0.42
      break
    }
    case 'groove':
    case 'verse': {
      use('kick')
      use('hats')
      use('snare')
      use('bass')
      use('pad', true, 0.87)
      if (!b.pad.enabled && disco) p.pad.pattern = '~ ' + h.chord + ' ~ [~ ' + h.chord + ']'
      use('lead', b.lead.enabled || (answer && (i % 2 === 1 || pass > 0)), 0.78)
      if (answer && b.hats.pattern === '[~ hh]*4')
        p.hats.pattern = '[~ hh] [hh ~ oh ~] [~ hh] [hh ~ oh hh]'
      if (fill && !last) p.snare.pattern = '~ cp [~ rim] [cp ~ ~ rim]'
      if (answer && !b.bass.enabled && i % 4 === 2)
        p.bass.pattern =
          h.low + ' ~ ' + h.high + ' ~ ' + h.low + ' [~ ' + h.fifth + '] ' + h.high + ' ' + h.fifth
      break
    }
    case 'build': {
      use('kick', true, 1 - 0.18 * move)
      use('bass', !last, 0.95)
      p.bass.lpf = Math.floor(500 + move * 1550)
      use('pad', true, 0.8 + 0.25 * move)
      p.pad.lpf = Math.floor(500 + move * 4000)
      if (!b.pad.enabled) p.pad.pattern = move > 0.7 ? '[' + h.chord + ' ~]*4' : h.chord
      use('lead', true, 0.5 + move * 0.45)
      p.lead.lpf = Math.floor(650 + move ** 2 * 5200)
      p.lead.delay = 0.31
      use('hats', true, 0.84 + move * 0.16)
      p.hats.pattern = move <= 0.5 ? 'hh*8' : '[hh hh oh hh]*4'
      use('snare', true, 0.5 + move * 0.41)
      p.snare.pattern =
        move < 0.35 ? '~ cp ~ cp' : move < 0.6 ? 'sd*4' : move < 0.83 ? 'sd*8' : '[sd*2 sd*2 sd*4 sd*4]'
      if (last) {
        p.kick.pattern = 'bd bd ~ ~'
        p.snare.pattern = '[sd*2] [sd*4] [sd*4] ~'
        p.hats.pattern = '[hh*4] [hh*4] oh ~'
        p.pad.pattern = h.chord + ' ~ ~ ~'
        p.lead.pattern = note(4, 4) + ' [~ ' + note(5, 4) + '] ' + note(8, 4) + ' ~'
      }
      break
    }
    case 'break':
    case 'bridge': {
      use('kick', false)
      use('bass', false)
      use('snare', kind === 'bridge' && i % 2 === 1, 0.55)
      p.snare.pattern = '~ ~ rim ~'
      use('hats', true, move > 0.5 ? 0.48 : 0.29)
      p.hats.pattern = '~ [~ shaker] ~ [shaker shaker]'
      use('pad', true, 1.07)
      if (!b.pad.enabled) p.pad.pattern = h.chord
      p.pad.lpf = Math.floor(810 + move * 1300)
      p.pad.room = 0.64
      use('lead', true, 0.79)
      p.lead.delay = 0.49
      p.lead.room = 0.43
      if (!b.lead.enabled)
        p.lead.pattern =
          i % 2 === 0
            ? note(h.root, 4) + ' ~ ' + note(h.root + 4, 4) + ' ~'
            : '~ ' + note(h.root + 2, 4) + ' ~ ~'
      if (last && !isLast) {
        use('snare', true, 0.78)
        p.snare.pattern = '~ ~ [rim sd] [sd*3 ~]'
      }
      break
    }
    case 'drop':
    case 'chorus': {
      use('kick')
      use('snare')
      use('hats')
      use('bass', true, 1.04)
      use('pad', true, 0.84)
      use('lead', true, 1.04)
      if (!b.bass.enabled && !sparse)
        p.bass.pattern = i % 2 === 0 ? '[' + h.low + ' ~ ' + h.high + ' ' + h.fifth + ']*2' : h.bass
      if (!b.lead.enabled) {
        p.lead.wave = pass === 0 ? 'triangle' : 'sawtooth'
        p.lead.lpf = pass === 0 ? 4600 : 2100
        p.lead.gain = pass === 0 ? 0.46 : 0.36
      }
      if (!b.pad.enabled && !sparse) p.pad.pattern = '[~ ' + h.chord + ']*2'
      if (!sparse && (!b.hats.enabled || b.hats.pattern === '[~ hh]*4' || answer))
        p.hats.pattern = answer ? '[hh hh oh hh]*4' : '[~ oh] [hh ~ oh ~] [~ oh] [hh hh oh ~]'
      if (i % 4 === 0) p.hats.pattern = 'oh [~ hh] [~ oh] [hh ~ oh hh]'
      if (fill) {
        p.snare.pattern = answer ? '~ cp [~ sd] [cp sd sd ~]' : '~ cp ~ [cp ~ rim rim]'
        if (!b.lead.enabled) p.lead.delay = 0.5
      }
      if (i % 8 === 7 && !last) p.kick.pattern = 'bd bd bd ~'
      break
    }
    case 'outro': {
      use('kick', move <= 0.75, 0.94)
      use('snare', move <= 0.5, 0.77)
      use('hats', !last, 0.88 - move * 0.37)
      use('bass', move <= 0.6, 0.86)
      use('pad', true, 0.99 - move * 0.24)
      p.pad.lpf = Math.floor(570 + 1550 * (1 - move))
      p.pad.room = 0.52
      use('lead', move <= 0.5, 0.7)
      if (last) {
        use('kick', true, 0.83)
        use('bass', true, 0.83)
        p.kick.pattern = 'bd ~ ~ ~'
        p.bass.pattern = note(0, 1) + ' ~ ~ ~'
        p.pad.pattern = '[' + [note(0, 3), note(2, 3), note(4, 3), note(8, 3)].join(',') + ']'
        p.pad.room = 0.65
      }
      break
    }
  }
  if (
    last &&
    !isLast &&
    (kind === 'groove' || kind === 'intro' || kind === 'verse' || kind === 'drop' || kind === 'chorus')
  ) {
    use('snare', true, 0.86)
    p.snare.pattern = '~ cp [~ rim] [sd ~ sd sd]'
    if (!sparse) p.kick.pattern = 'bd bd bd ~'
  }
  return song
}
export function makeArrangement(source: Song, sections: Movement[]): Arrangement {
  validate(source)
  if (!sections.length || sections.length > maxSections || lengthOf(sections) > maxBars)
    throw Error('Sovitus voi sisältää 1–12 osaa ja enintään 128 tahtia.')
  const bars: Song[] = []
  const notes = tonality(source)
  const visits = new Map<Kind, number>()
  for (const [index, s] of sections.entries()) {
    if (!kinds.includes(s.kind) || !Number.isInteger(s.bars) || s.bars < 1)
      throw Error('Tarkista osan nimi ja tahtien määrä.')
    const pass = visits.get(s.kind) || 0
    visits.set(s.kind, pass + 1)
    if (s.lines && /setcpm/.test(s.lines)) throw Error('Sovituksen tempo on yhteinen kaikille osille.')
    const overlay = s.lines ? parseCode(s.lines, source) : undefined
    for (let i = 0; i < s.bars; i++) {
      const bar = arrangeBar(source, notes, s.kind, i, s.bars, pass, index === sections.length - 1)
      for (const id of tracks) {
        if (overlay?.parts[id].enabled) bar.parts[id] = copy(overlay.parts[id])
        if (s.changes?.[id]) Object.assign(bar.parts[id], s.changes[id])
        const curve = s.automation?.[id]
        if (curve)
          for (const key of ['gain', 'lpf'] as const) {
            if (!curve[key]) continue
            if (curve[key].length !== s.bars || !Number.isFinite(curve[key][i]))
              throw Error('Tarkista automaation tahtimäärä.')
            bar.parts[id][key] = curve[key][i]
          }
      }
      bars.push(validate(bar))
    }
  }
  return { source, sections, bars }
}

// A mixer drag changes just that parameter across this section. Preserve the
// programmed movement of all other parameters, fills and chord changes.
export function editArrangement(
  plan: Arrangement,
  step: number,
  song: Song,
  reference = plan.bars[step],
): Arrangement {
  validate(song)
  const { index } = sectionAt(plan.sections, step)
  const sections = copy(plan.sections)
  const changes = (sections[index].changes ??= {})
  for (const id of tracks) {
    const before = reference.parts[id],
      after = song.parts[id]
    const patch: Partial<Part> = { ...changes[id] }
    // Removing .duck() in the editor must override a value inherited from the source.
    if (before.acidenv && !after.acidenv) patch.acidenv = 0
    if (before.widgets && !after.widgets) patch.widgets = null
    if (before.duck && !after.duck) patch.duck = 0
    if (before.sample && !after.sample) patch.sample = null
    for (const key of Object.keys(after) as (keyof Part)[]) {
      if (key === 'widgets' && JSON.stringify(before[key]) === JSON.stringify(after[key])) continue
      if (before[key] !== after[key]) {
        Object.assign(patch, { [key]: after[key] })
        const curve = sections[index].automation?.[id]
        if (curve && (key === 'gain' || key === 'lpf')) delete curve[key]
      }
    }
    if (Object.keys(patch).length) changes[id] = patch
  }
  return makeArrangement({ ...plan.source, bpm: song.bpm, fx: song.fx }, sections)
}

export function signature(source: Song, sections?: Movement[]) {
  return codeOf(source) + '|' + JSON.stringify(sections || [])
}
