import { textFor, type Language } from '../i18n.ts'
import type { Entry, Version } from '../library.ts'
import { makeArrangement, tonality } from './arrangement.ts'
import { eventsFor, validate } from './patterns.ts'
import { describeWave, type Wave } from './instruments.ts'
import { copy, isNote, startSong, round, type Song, type Track } from './score.ts'
import type { Change } from './jam.ts'
import { traits, type Traits } from './traits.ts'

const results = new WeakMap<Version, Traits>()
const percent = (n: number, total: number) => (total ? Math.round((n * 100) / total) : 0)

// Analyse the rendered form, not just its seed. A loop is sampled through
// eight cycles to include alternating patterns. Simultaneous notes count
// as one chord attack. The cache is tied to the immutable library entry.
export function study(version: Version): Traits {
  const cached = results.get(version)
  if (cached) return cached
  const sections = version.sections
  const bars: Song[] = sections
    ? makeArrangement(version.song, sections).bars
    : Array(8).fill(version.song)
  const sounds: Traits['sounds'] = {}
  let kickBars = 0,
    straight = 0,
    hats = 0,
    snares = 0,
    bass = 0,
    withKick = 0,
    between = 0,
    voices = 0,
    chordCount = 0,
    chordDuration = 0,
    melody = 0,
    sync = 0,
    attacks = 0,
    duck = 0
  let low = 7,
    high = 0
  for (const [index, song] of bars.entries()) {
    const events = eventsFor(song, index)
    const kicks = new Set(events.filter((e) => e.id === 'kick').map((e) => e.start))
    if (kicks.size) {
      kickBars++
      if ([0, 0.25, 0.5, 0.75].every((onset) => kicks.has(onset))) straight++
    }
    const chords = new Map<number, number>()
    const played = new Set<Track>()
    for (const ev of events) {
      const id = ev.id
      played.add(id)
      if (id === 'snare') snares++
      if (id === 'hats') hats++
      if (!isNote(id)) continue
      const part = song.parts[id]
      sounds[id] ??= part.wave
      duck = Math.max(duck, part.duck ?? 0)
      if (id === 'bass') {
        bass++
        if (kicks.size) {
          withKick++
          if (!kicks.has(ev.start)) between++
        }
      }
      if (id === 'lead') melody++
      if (id === 'pad') {
        const count = chords.get(ev.start) ?? 0
        chords.set(ev.start, count + 1)
        if (count) continue
        chordDuration += ev.length
      }
      attacks++
      if (Math.abs(ev.start * 4 - Math.round(ev.start * 4)) > 0.00001) sync++
    }
    for (const stack of chords.values()) voices += stack
    chordCount += chords.size
    low = Math.min(low, played.size)
    high = Math.max(high, played.size)
  }
  const average = (total: number) => round(total / bars.length)
  const result = traits.parse({
    bpm: version.song.bpm,
    kick: !kickBars ? 'none' : straight / kickBars >= 0.65 ? 'straight' : 'broken',
    hatsPerBar: average(hats),
    snarePerBar: average(snares),
    bassPerBar: average(bass),
    bassBetweenKicksPct: withKick ? percent(between, withKick) : null,
    chords: !chordCount ? 'none' : chordDuration / chordCount >= 0.375 ? 'held' : 'stabs',
    chordVoices: chordCount ? Math.round(voices / chordCount) : 0,
    leadPerBar: average(melody),
    offbeatPct: percent(sync, attacks),
    duckPct: Math.round(duck * 100),
    sounds,
    contrasts: high - low >= 2,
    breakBeforeDrop: !!sections?.some(
      (part, i) => part.kind === 'break' && sections[i + 1]?.kind === 'drop',
    ),
  })
  results.set(version, result)
  return result
}

export function relevantExamples(entries: Entry[], song: Song): Traits[] {
  const nearest = entries
    .filter((entry) => entry.starred)
    .sort((a, b) => Math.abs(a.song.bpm - song.bpm) - Math.abs(b.song.bpm - song.bpm) || b.at - a.at)
  const selected: Traits[] = []
  for (const entry of nearest) {
    try {
      const data = study(entry)
      if (!selected.some((item) => JSON.stringify(item) === JSON.stringify(data))) selected.push(data)
      if (selected.length === 3) break
    } catch {
      /* A damaged example should never interrupt a jam. */
    }
  }
  return selected
}

export function describeIdea(data: Traits, lang: Language) {
  const t = textFor(lang)
  const points: string[] = []
  if (data.bassBetweenKicksPct !== null)
    points.push(
      data.bassBetweenKicksPct +
        t('% of bass notes between kicks', ' % bassoäänistä bassorummun iskujen välissä'),
    )
  if (data.chords !== 'none')
    points.push(
      data.chords === 'held'
        ? t('held chords', 'pitkät soinnut')
        : t('short chord stabs', 'lyhyet sointuiskut'),
    )
  if (data.breakBeforeDrop) points.push(t('a break before the drop', 'breikki ennen droppia'))
  if (data.duckPct) points.push(t('ducking ', 'ducking ') + data.duckPct + ' %')
  if (data.kick !== 'none')
    points.push(
      data.kick === 'straight'
        ? t('steady kick', 'suora komppi')
        : t('broken kick', 'rikkonainen komppi'),
    )
  if (data.hatsPerBar) points.push(t('hat hits per bar ', 'hi-hat-iskuja tahdissa ') + data.hatsPerBar)
  if (data.leadPerBar) points.push(t('lead notes per bar ', 'melodiaääniä tahdissa ') + data.leadPerBar)
  if (data.snarePerBar)
    points.push(t('snare hits per bar ', 'virveli-iskuja tahdissa ') + data.snarePerBar)
  if (!points.length && data.sounds.bass) points.push(t(...describeWave(data.sounds.bass).title))
  if (!points.length) return t('No sounding parts', 'Ei soivia raitoja')
  const label = points.slice(0, 3).join(' · ')
  return label[0].toUpperCase() + label.slice(1)
}
// Place bass attacks around this jam's actual kick grid. Only aggregate
// density and coincidence come from the example. Quarter notes act as
// anchors if the kick is silent. Alternate the turnaround every other bar.
function bassFromTraits(current: Song, data: Traits, phase: number) {
  const ratio = (data.bassBetweenKicksPct ?? data.offbeatPct) / 100
  const count = Math.max(1, Math.min(10, Math.round(data.bassPerBar)))
  const note = tonality(current)
  const kicks = eventsFor(current, 0)
    .filter((ev) => ev.id === 'kick')
    .map((ev) => ev.start)
  const anchors = kicks.length ? kicks : [0, 0.25, 0.5, 0.75]
  const grid = Array.from({ length: 16 }, (_, i) => i)
  const on = grid.filter((i) => anchors.some((k) => Math.abs(k - i / 16) < 0.00001))
  const off = grid.filter((i) => !on.includes(i))
  const choose = (steps: number[], amount: number, preferred: number[]) => {
    const candidates = [...steps]
    const chosen: number[] = []
    while (chosen.length < amount && candidates.length) {
      const weight = (step: number) => {
        const gap = Math.min(
          8,
          ...chosen.map((s) => Math.min(Math.abs(s - step), 16 - Math.abs(s - step))),
        )
        const preference = preferred.indexOf(step)
        return gap + (preference === -1 ? 0 : 1.75 - preference * 0.07)
      }
      candidates.sort((a, b) => weight(b) - weight(a))
      chosen.push(candidates.shift()!)
    }
    return chosen
  }
  const aligned = Math.max(count - off.length, Math.min(on.length, Math.round(count * (1 - ratio))))
  const straight = choose(on, aligned, [0, 8, 4, 12])
  const between = choose(off, count - aligned, phase % 2 ? [2, 10, 7, 15, 6, 14] : [2, 10, 6, 14, 3, 11])
  const slots = [...straight, ...between].sort((a, b) => a - b)
  const width = slots.every((i) => i % 2 === 0) ? 2 : 1
  const steps = Array<string>(16 / width).fill('~')
  const degrees = [
    [0, 4, 0, 7, 2, 4, 0, 6],
    [0, 7, 4, 0, 2, 0, 4, 7],
    [0, 2, 4, 7, 0, 6, 4, 2],
  ][phase % 3]
  const pitch = (degree: number) => note(degree, 1)
  for (const [index, slot] of slots.entries()) {
    const n = pitch(degrees[index % degrees.length])
    steps[slot / width] =
      index === slots.length - 1 ? '<' + n + ' ' + pitch([7, 4, 2][phase % 3]) + '>' : n
  }
  return steps.join(' ')
}

// Generate new material in the current harmony. This function only receives
// aggregate traits, so it cannot replay the starred pattern.
export function borrowIdea(
  current: Song,
  data: Traits,
  turn: number,
  lang: Language,
): Change | undefined {
  const t = textFor(lang)
  const options: Track[] = []
  if (data.bassPerBar) options.push('bass')
  if (data.chords !== 'none') options.push('pad')
  if (data.leadPerBar) options.push('lead')
  if (data.hatsPerBar) options.push('hats')
  if (data.snarePerBar) options.push('snare')
  if (data.kick !== 'none') options.push('kick')
  if (!options.length) return
  const note = tonality(current)
  const at = (d: number) => note(d, 4)
  const chord = (root: number) => {
    const shape = data.chordVoices >= 4 ? [0, 2, 4, 6] : data.chordVoices === 2 ? [0, 4] : [0, 2, 4]
    return '[' + shape.map((i) => note(root + i, 3)).join(',') + ']'
  }
  const phase = Math.floor(turn / options.length)
  const target = options[turn % options.length]
  const song = copy(current)
  const part = song.parts[target]
  const pick = (a: string, b: string) => {
    const next = phase % 2 === 0 ? a : b
    return next === part.pattern ? (next === a ? b : a) : next
  }
  let idea = ''
  switch (target) {
    case 'bass': {
      const between = (data.bassBetweenKicksPct ?? data.offbeatPct) >= 55
      const pattern = bassFromTraits(current, data, phase)
      part.pattern = pattern === part.pattern ? bassFromTraits(current, data, phase + 1) : pattern
      idea = between
        ? t('an offbeat bass', 'iskujen väliin osuvan basson')
        : t('a bass pulse on the beat', 'pääiskuja tukevan basson')
      break
    }
    case 'pad': {
      const held = data.chords === 'held'
      const a = chord(0),
        b = chord(phase % 2 ? -2 : -1),
        c = chord(-2)
      part.pattern = held
        ? pick('<' + a + ' ' + b + ' ' + a + ' ' + c + '>', '<' + b + ' ' + a + '>')
        : pick('~ ' + a + ' ~ [~ <' + b + ' ' + c + '>]', '[~ ' + a + '] ~ ' + b + ' ~')
      idea = held
        ? t('slowly changing chords', 'pitkät soinnut')
        : t('short answering chords', 'lyhyet vastaussoinnut')
      break
    }
    case 'lead': {
      const voice = phase % 2 ? 2 : 4
      const a = at(voice),
        b = at(voice + 1),
        c = at(voice + 3)
      const answer = '<' + b + ' ' + at(voice - 2) + '>'
      part.pattern =
        data.leadPerBar >= 4
          ? pick(
              '~ ' + a + ' [' + b + ' ' + c + '] ~ ' + answer + ' ~ ' + a + ' ~',
              a + ' ~ [~ ' + b + '] ' + c + ' ~ ' + answer + ' ~ ' + a,
            )
          : pick('~ ' + a + ' ~ ' + answer, a + ' ~ [~ ' + c + '] ~')
      idea =
        data.leadPerBar >= 4
          ? t('a quick melodic reply', 'nopean vastausfraasin')
          : t('space between melody notes', 'tilaa melodiaäänien väliin')
      break
    }
    case 'hats':
      part.pattern =
        data.hatsPerBar >= 8
          ? pick(
              '[hh hh ~ oh] [hh ~ hh hh] [hh hh ~ hh] [~ oh]',
              '[hh ~ oh hh] [hh hh] [~ oh hh hh] [hh <sh hh> hh ~]',
            )
          : pick('[~ hh] ~ [~ hh] [~ <oh hh>]', '~ hh [~ sh] hh')
      idea =
        data.hatsPerBar >= 8
          ? t('a busy hi-hat', 'tiheän hi-hatin')
          : t('a lighter hi-hat pulse', 'harvan hi-hatin')
      break
    case 'snare':
      part.pattern =
        data.snarePerBar >= 2
          ? pick('~ cp ~ <cp [cp ~ rim rim]>', '~ sd [~ rim] sd')
          : pick('~ ~ rim ~', '~ ~ <cp sd> ~')
      idea = t('a different backbeat', 'virvelin uuden painotuksen')
      break
    case 'kick':
      part.pattern =
        data.kick === 'straight'
          ? pick('bd bd bd <bd [bd ~ bd ~]>', 'bd bd <bd [bd bd]> bd')
          : pick('bd ~ [~ bd] ~', 'bd ~ ~ bd ~ [~ bd] ~ ~')
      idea =
        data.kick === 'straight'
          ? t('a steady kick with a small pickup', 'suoran kompin ja pienen lisäiskun')
          : t('a broken kick pattern', 'rikkonaisen bassorumpukuvion')
      break
  }
  part.enabled = true
  if (!part.gain) part.gain = startSong.parts[target].gain
  if (isNote(target)) {
    const sound: Wave | undefined = data.sounds[target]
    if (sound) part.wave = sound
    if (data.duckPct) part.duck = data.duckPct / 100
  }
  return {
    song: validate(song),
    reply: t(
      'I took ' + idea + ' from a starred pattern and wrote a new part.',
      'Poimin tähdittämästäsi kuviosta ' + idea + '. Soitan siitä oman muunnelman.',
    ),
  }
}
