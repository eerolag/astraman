import { textFor, type Language } from '../i18n.ts'
import { tonality } from '../music/arrangement.ts'
import { liveMix } from '../music/motion.ts'
import { eventsFor, validate } from '../music/patterns.ts'
import { clamp, copy, part, round, type Song } from '../music/score.ts'
import type { Change } from '../music/jam.ts'
import type { ProfileHint } from '../music/traits.ts'
import { dances, textures } from './profiles.ts'
import type { Reference } from './references.ts'

type Rhythm = Extract<ProfileHint, { kind: 'dance' }>
type Timbre = Extract<ProfileHint, { kind: 'texture' }>
export type Study = Reference & { profile: ProfileHint; credit: string }
const base = { size: 0, path: '', type: 'study' } as const
const modern = textures.map(
  ([id, artist, name, style, bpm, centroidHz, spreadHz, rolloffHz, variation, source]): Study => ({
    ...base,
    id: 'fma-' + id,
    name,
    credit: artist,
    style,
    bpm,
    source: 'https://freemusicarchive.org/music/' + source + '/',
    fx: [],
    profile: { kind: 'texture', centroidHz, spreadHz, rolloffHz, variation },
  }),
)
const historical = dances.map(
  (
    [name, year, no, meter, bars, hits, offPulse, short, repeated, variation, phrase, rising],
    i,
  ): Study => ({
    ...base,
    id: 'walsh-' + year + '-' + no + '-' + i,
    name,
    credit: 'John Walsh · London · ' + year,
    printedBars: bars,
    style: 'Country dance',
    bpm: 0,
    fx: [],
    profile: {
      kind: 'dance',
      meter: (meter === 'C' ? '4/4' : meter === 'C|' ? '2/2' : meter) as Rhythm['meter'],
      hits,
      offPulse,
      short,
      repeated,
      variation,
      phrase,
      rising,
    },
  }),
)
export const studies = [...modern, ...historical]

// Rank descriptions using only quantities that are actually present in the
// source. Rotate through close matches to avoid getting stuck on one title.
export function studyFor(song: Song, text: string, turn: number, source?: ProfileHint['kind']): Study {
  const q = text.toLowerCase()
  const rhythm = source
    ? source === 'dance'
    : /triplet|6\/8|swing|trio[l]|kolmijako|walsh|tanssiask|shuffle|garage|rytmi|groove/.test(q) ||
      (!/ambient|tone|texture|sound|sävy|sointi|fma/.test(q) && turn % 3 === 2)
  const candidates = rhythm ? historical : modern
  const bright = /bright|kirk|shimmer|hele/.test(q)
  const dark = /dark|warm|mellow|pehme|lämm|tumm|lo.fi/.test(q)
  const space = /ambient|drift|ilmav|avar|space|avaru/.test(q)
  const compound = /shuffle|swing|triplet|6\/8|kolmijako|triol/.test(q)
  const hits = eventsFor(song, 0).filter((e) => e.id === 'hats' || e.id === 'kick').length
  const busy = /busy|faster|tihe|nopea|enemmän/.test(q) ? 7 : hits > 10 ? 3.5 : 5.2
  const ranking = candidates
    .map((study) => {
      const p = study.profile
      let score = q.includes(study.name.toLowerCase()) && study.name.length > 6 ? 200 : 0
      if (p.kind === 'dance') {
        score -= Math.abs(p.hits - busy) * 3
        if (compound && /^[69]\//.test(p.meter)) score += 22
        if (/funk|synco|synko/.test(q)) score += p.offPulse * 0.35
        if (/ghost|tih|short|lyhy/.test(q)) score += p.short * 0.15
      } else {
        if (study.bpm) score += Math.max(-8, 8 - Math.abs(song.bpm - study.bpm) * 0.55)
        if (space && study.style === 'Ambient') score += 28
        if (/synth|disco|pop/.test(q) && study.style === 'Synth Pop') score += 22
        if (/chip|game|8.bit|peli/.test(q) && study.style === 'Chiptune') score += 28
        if (/garage|beat|hip.?hop|trap/.test(q) && study.style === 'Hip-Hop Beats') score += 20
        if (/electro|techno|house|trance|edm/.test(q) && study.style === 'Electronic') score += 15
        if (/rock|guitar|kitara|shoegaze/.test(q) && study.style === 'Shoegaze') score += 24
        score -= Math.abs(p.centroidHz - (dark ? 800 : bright ? 3200 : 1850)) / 320
        if (/build|dynamic|vaihtele|kontrasti/.test(q)) score += p.variation * 0.1
      }
      return { study, score }
    })
    .sort((a, b) => b.score - a.score)
  const top = ranking.filter((x) => x.score >= ranking[0].score - 7).slice(0, 12)
  return top[turn % top.length].study
}

function rhythmicAnswer(song: Song, p: Rhythm, turn: number) {
  const next = copy(song)
  const key = tonality(song)
  const triples = /^[69]\//.test(p.meter)
  const grid = triples ? 12 : 16
  const count = clamp(Math.round(p.hits * (song.bpm > 142 ? 0.82 : 1)), 2, 8)
  // The archive contains no note sequences. Generate each answer from this
  // jam's tonic and holes in its kick/snare grid, in two alternating bars.
  const phrase = (b: number) => {
    const busy = eventsFor(song, b).filter((e) => ['kick', 'snare', 'bass'].includes(e.id))
    const n = clamp(count + (b === 1 ? Math.round((p.variation - 23) / 13) : 0), 2, 8)
    const steps = Array<string>(grid).fill('~')
    const sync = Math.round((n * p.offPulse) / 100)
    const main = [0, 1, 2, 3].map((v) => (v * grid) / 4)
    const between = Array.from(steps.keys()).filter((i) => !main.includes(i))
    const weight = (i: number) =>
      (busy.some((e) => Math.abs(e.start - i / grid) < 0.025) ? -2 : 0) +
      (i % (grid / 4) === 2 ? 1 : 0) +
      Math.sin((i + 1) * 1.89 + turn + b + p.rising * 0.21)
    const order = (x: number, y: number) => weight(y) - weight(x)
    const straight = clamp(n - sync, 0, 4)
    const slots = [
      ...main.sort(order).slice(0, straight),
      ...between.sort(order).slice(0, n - straight),
    ].sort((a, c) => a - c)
    const degrees = p.rising >= 46 ? [0, 2, 4, 7, 5, 4, 2, 1] : [7, 4, 2, 0, 4, 5, 2, 0]
    let previous = ''
    for (const [j, i] of slots.entries()) {
      const step = (j + b * (p.phrase === 4 ? 3 : 2) + turn) % degrees.length
      const pitch = j === n - 1 && b ? key(0, 4) : key(degrees[step], 4)
      steps[i] = j && (j * 23 + turn) % 100 < p.repeated ? previous : pitch
      previous = steps[i]
    }
    return '[' + steps.join(' ') + ']'
  }
  const line = next.parts.lead
  line.pattern = '<' + phrase(0) + ' ' + phrase(1) + '>'
  if (!line.enabled || !line.gain) {
    line.wave = triples ? 'marimba' : 'epiano'
    line.gain = 0.36
    delete line.sample
  }
  line.enabled = true
  line.room = round(0.18 + (0.22 * (100 - p.short)) / 100)
  line.delay = round(0.11 + 0.26 * Math.min(1, p.variation / 50))
  return next
}

function color(song: Song, p: Timbre) {
  const next = copy(song)
  const a = clamp((p.centroidHz - 480) / 2800, 0.03, 1)
  const b = clamp(p.variation / 90, 0.14, 1)
  const air = clamp(p.rolloffHz / 5800, 0, 1)
  const movement = clamp(p.spreadHz / 1350, 0, 1)
  const fx = (next.fx ??= liveMix())
  const settings = {
    filter: round(0.32 + 0.62 * a),
    bed: round(0.72 - 0.37 * b),
    space: round(0.25 + 0.35 * (1 - air)),
    echo: round(0.14 + 0.32 * movement),
    arp: round(0.09 + 0.45 * b),
  }
  for (const k of Object.keys(settings) as (keyof typeof settings)[])
    if (!fx.pins.includes(k)) fx[k] = settings[k]
  const pad = next.parts.pad
  if (!pad.enabled || !pad.gain) {
    const key = tonality(song)
    const chord = (d: number) => '[' + [d, d + 2, d + 4].map((n) => key(n, 3)).join(',') + ']'
    next.parts.pad = part(
      b > 0.67
        ? '~ ' + chord(0) + ' ~ <' + chord(-2) + ' ' + chord(-1) + '>'
        : '<' + chord(0) + ' ' + chord(-2) + ' ' + chord(-1) + ' ' + chord(0) + '>',
      0.38,
      { wave: a > 0.62 ? 'epiano' : 'strings', duck: 0.34 },
    )
  }
  next.parts.pad.lpf = Math.round(620 + 4200 * a)
  next.parts.pad.room = round(0.52 - 0.28 * air)
  next.parts.pad.delay = round(0.07 + 0.22 * movement)
  return next
}
export function adaptProfile(song: Song, p: ProfileHint, turn: number, language: Language): Change {
  const t = textFor(language)
  if (p.kind === 'dance') {
    const swing = /^[69]\//.test(p.meter)
    return {
      song: validate(rhythmicAnswer(song, p, turn)),
      reply: swing
        ? t(
            'I’ll fit a lilting answer between the drums. The next bar changes the ending.',
            'Pujotan kolmijakoisen vastauksen rumpujen väliin. Toinen tahti päättyy eri tavalla.',
          )
        : t(
            'I’ll borrow the dance’s balance of strong and weak beats for a new two-bar answer.',
            'Teen kahden tahdin vastauksen. Painot ja väli-iskut saavat idean tanssisävelmästä.',
          ),
    }
  }
  return {
    song: validate(color(song, p)),
    reply:
      p.centroidHz < 1850
        ? t(
            'I’ll soften the chords and shape the echo around the reference’s changes in brightness.',
            'Pehmennän sointuja ja säädän niiden kaikua esimerkin sävyvaihtelun mukaan.',
          )
        : t(
            'I’ll open up the chords and use the reference’s dynamics to set the arpeggio level.',
            'Kirkastan sointuja ja mitoitan murtosoinnun voimakkuuden esimerkin dynamiikan mukaan.',
          ),
  }
}
