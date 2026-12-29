import { z } from 'zod'
import type { Kind } from './form.ts'
import type { Song } from './score.ts'

export const knobs = ['bed', 'arp', 'filter', 'space', 'echo', 'drive'] as const
export type Knob = (typeof knobs)[number]
const unit = z.number().min(0).max(1)
export const mixSchema = z.strictObject({
  bed: unit,
  arp: unit,
  filter: unit,
  space: unit,
  echo: unit,
  drive: unit,
  auto: z.boolean(),
  pins: z.array(z.enum(knobs)).max(knobs.length),
})
export type Mix = z.infer<typeof mixSchema>
export const neutral: Mix = {
  bed: 0,
  arp: 0,
  filter: 1,
  space: 0,
  echo: 0,
  drive: 0,
  auto: false,
  pins: [],
}
export function liveMix(overrides: Partial<Mix> = {}): Mix {
  return {
    bed: 0.56,
    arp: 0.36,
    filter: 0.76,
    space: 0.46,
    echo: 0.31,
    drive: 0.2,
    auto: true,
    pins: [],
    ...overrides,
  }
}
export const knobTitle = {
  bed: ['Texture', 'Matto'],
  arp: ['Arp', 'Arp'],
  filter: ['Filter', 'Suodin'],
  space: ['Space', 'Tila'],
  echo: ['Echo', 'Kaiku'],
  drive: ['Drive', 'Särö'],
} as const
export const mixLine = (fx: Mix) =>
  '// @mix ' +
  knobs.map((k) => k + '=' + fx[k]).join(' ') +
  ' ' +
  (fx.auto ? 'auto' : 'manual') +
  (fx.pins.length ? ' hold=' + fx.pins.join(',') : '')
export function readMix(line: string) {
  const values: Record<string, unknown> = { pins: [] }
  for (const item of line.slice(7).trim().split(/\s+/)) {
    if (item === 'auto' || item === 'manual') {
      values.auto = item === 'auto'
      continue
    }
    const [key, value] = item.split('=')
    if (!value) throw Error('Tarkista @mix-rivi.')
    if (key === 'hold') values.pins = value.split(',')
    else values[key] = Number(value)
  }
  const parsed = mixSchema.safeParse(values)
  if (!parsed.success) throw Error('Tarkista @mix-rivi. Säätöalue on 0–1.')
  return parsed.data
}

// Section cues are derived during arrangement rendering. They never enter a
// saved score or a model prompt. A loop uses the same eight-bar phrasing.
const cues = new WeakMap<Song, { kind: Kind; index: number; bars: number }>()
export function cue(song: Song, kind: Kind, index: number, bars: number) {
  cues.set(song, { kind, index, bars })
}
export function transition(song: Song) {
  if (!song.fx?.auto || !song.parts.hats.enabled || !song.parts.hats.gain) return
  const scene = cues.get(song)
  if (!scene) return
  if (scene.index === 0 && (scene.kind === 'drop' || scene.kind === 'chorus')) return 'fall'
  if (
    scene.index === scene.bars - 1 &&
    (scene.kind === 'build' || scene.kind === 'break' || scene.kind === 'bridge')
  )
    return 'rise'
}
export function motion(song: Song, bar: number, phase: number, fx: Mix = song.fx ?? neutral) {
  if (!fx.auto) return fx
  const scene = cues.get(song)
  const t = bar + phase
  const p = scene ? (scene.index + phase) / scene.bars : 0
  const rise = scene?.kind === 'build' ? p : 0
  const open = scene?.kind === 'intro' ? 1 - p : 0
  const space = scene?.kind === 'break' || scene?.kind === 'bridge' ? 1 : 0
  const release = scene?.kind === 'drop' || scene?.kind === 'chorus' ? 1 : 0
  const fade = scene?.kind === 'outro' ? p : 0
  const sin = (bars: number, start = 0) => Math.sin(Math.PI * 2 * (t / bars + start))
  const offsets = {
    bed: 0.12 * sin(8) + 0.065 * sin(2, 0.25) + 0.19 * space + 0.12 * open - 0.1 * release,
    arp: 0.13 * sin(4, -0.17) + 0.05 * sin(1) + 0.26 * rise - 0.16 * fade - 0.08 * open,
    filter:
      0.105 * sin(8, -0.25) +
      0.048 * sin(2) +
      0.18 * rise +
      0.16 * release -
      0.28 * open -
      0.24 * fade -
      0.13 * space,
    space: 0.108 * sin(4, 0.25) + 0.24 * space + 0.16 * fade + 0.12 * open - 0.2 * release + 0.15 * rise,
    echo:
      0.08 * sin(4, -0.42) + 0.05 * sin(2) + 0.23 * space + 0.23 * rise - 0.14 * release + 0.13 * fade,
    drive:
      0.068 * sin(4) + 0.04 * sin(1, 0.25) + 0.16 * release + 0.13 * rise - 0.1 * space - 0.16 * fade,
  }
  const values = { ...fx }
  for (const key of knobs) {
    if (fx.pins.includes(key) || !fx[key]) continue
    values[key] = Math.max(0, Math.min(1, fx[key] + offsets[key] * Math.min(1, fx[key] * 4)))
  }
  return values
}

export function changeMix(song: Song, text: string) {
  const lower = text.toLowerCase()
  const fx = structuredClone(song.fx ?? neutral)
  if (
    /(?:automat|automaa|auto mix|liikuta säätimi)/.test(lower) &&
    !/(?:impro|jam|soittami)/.test(lower)
  ) {
    fx.auto = !/(?:lopeta|pois|off|stop|disable|sammuta|pysäytä|manual|lukitse)/.test(lower)
    if (fx.auto) fx.pins = []
    return { ...song, fx }
  }
  const rows: [Knob, RegExp][] = [
    [
      'bed',
      /äänimat|sointumat|(?:^|\s)matto|kerrok|ääniä|tekstuur|tausta(?:ää|mat)|layers?|texture|soundscape|sound bed/,
    ],
    ['arp', /arpegg|murtosoint|arpp|(?:^|\s)arp\b/],
    ['filter', /suodi|suoti|filtter|filter|cutoff/],
    ['echo', /kaiku|kaikua|kaikuu|kaiu|delay|echo/],
    ['space', /tilakai|avaruutt|reverb|space|tilantunt|tilaa|tilavuu/],
    ['drive', /särö|drive|saturat|distort/],
  ]
  const instruction =
    /(?:lisää|nosta|enemmän|vähem|vähenn|pienen|isom|sulje|avaa|pois|poista|sammuta|kytke|tuuhe|more|less|open|close|remove|turn|increase|reduce|add|off|\d+\s*%)/
  const clauses = lower.split(/\s+(?:ja|and|mutta|but)\s+|,\s+/)
  if (!instruction.test(lower) || clauses.some((clause) => !rows.some(([, re]) => re.test(clause))))
    return
  let parts = song.parts
  let inherited = lower
  for (const clause of clauses) {
    const found = rows.filter(([, re]) => re.test(clause))
    if (instruction.test(clause)) inherited = clause
    const pct = /(\d{1,3})\s*%/.exec(inherited)
    const zero = /pois|remove|\boff\b|poista|sammuta/.test(inherited)
    const decrease = /vähem|vähenn|pienen|sulje|less|close|down|reduce/.test(inherited)
    for (const [key] of found) {
      if (key === 'echo' && !/delay|echo|kai[kun]/.test(clause.replace(/tilakai\S*/g, ''))) continue
      const target = pct
        ? Number(pct[1]) / 100
        : zero
          ? key === 'filter'
            ? 1
            : 0
          : fx[key] + (decrease ? -0.22 : 0.22)
      fx[key] = Math.max(0, Math.min(1, Math.round(target * 100) / 100))
      if ((pct || (zero && key === 'filter')) && !fx.pins.includes(key)) fx.pins.push(key)
      // Global sends and per-track sends share the same effects. An explicit
      // "remove echo" should silence both. A manual knob only edits its bus.
      if (zero && (key === 'space' || key === 'echo')) {
        if (parts === song.parts) parts = structuredClone(song.parts)
        for (const part of Object.values(parts)) part[key === 'space' ? 'room' : 'delay'] = 0
      }
      if (
        (key === 'bed' || key === 'arp') &&
        fx[key] &&
        !decrease &&
        (!parts.pad.enabled || !parts.pad.gain)
      ) {
        if (parts === song.parts) parts = structuredClone(song.parts)
        parts.pad.enabled = true
        parts.pad.gain ||= 0.36
      }
    }
  }
  return { ...song, parts, fx }
}
