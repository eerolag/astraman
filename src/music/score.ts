import { widgetValue, widgetsFor, type Field, type WidgetMode, type Widgets } from './widgets.ts'
import type { Wave } from './instruments.ts'
import { mixLine, type Mix } from './motion.ts'
export type { Wave } from './instruments.ts'

// The score is the shared source for the code editor, chat, mixer and scheduler.
export const tracks = ['kick', 'snare', 'hats', 'bass', 'pad', 'lead'] as const
export type Track = (typeof tracks)[number]
export const names: Record<Track, string> = {
  kick: 'Bassorumpu',
  snare: 'Virveli',
  hats: 'Hi-hat',
  bass: 'Basso',
  pad: 'Soinnut',
  lead: 'Melodia',
}
export type Part = {
  pattern: string
  wave?: Wave
  sample?: string | null
  gain: number
  room: number
  delay: number
  duck?: number
  acidenv?: number
  widgets?: Widgets | null
  lpf: number
  enabled: boolean
}
export const samplePattern = /^u_[a-f0-9]{24}$/
export type Song = { bpm: number; parts: Record<Track, Part>; fx?: Mix }
export { clamp, round } from './numbers.ts'
export const melodic = ['bass', 'pad', 'lead'] as const
export const isNote = (id: Track): id is (typeof melodic)[number] =>
  id === 'bass' || id === 'pad' || id === 'lead'
export function part(pattern: string, gain: number, options: Partial<Part> = {}): Part {
  return { pattern, gain, lpf: 0, delay: 0, room: 0, enabled: true, ...options }
}
export const startSong: Song = {
  bpm: 120,
  parts: {
    kick: part('bd*4', 0.9),
    snare: part('~ cp ~ cp', 0.62, { room: 0.16 }),
    hats: part('[~ hh]*4', 0.46),
    bass: part('a1 ~ a2 [~ e2] ~ g2 e2 ~', 0.69, { wave: 'sawtooth', lpf: 720, enabled: false }),
    pad: part('<[a3,c4,e4] [f3,a3,c4] [g3,b3,d4] [d3,a3,c4]>', 0.54, {
      wave: 'triangle',
      room: 0.38,
      lpf: 1800,
      enabled: false,
    }),
    lead: part('<[~ c5 b4 ~ e5 ~ g4 ~] [a4 ~ e5 ~ ~ d5 ~ c5]>', 0.44, {
      wave: 'triangle',
      delay: 0.34,
      room: 0.23,
      enabled: false,
    }),
  },
}
export const copy = <T>(obj: T): T => structuredClone(obj)
export function lineFor(id: Track, p: Part, mode: WidgetMode = 'written') {
  let str =
    id + ': ' + (p.wave ? 'note("' + p.pattern + '").s("' + p.wave + '")' : 's("' + p.pattern + '")')
  if (p.sample) str += '.sample("' + p.sample + '")'
  const widgets = widgetsFor(id, p, mode)
  const add = (key: Field) => {
    const value = p[key] ?? 0
    const spec = widgets?.sliders.find((s) => s.key === key)
    if (value || spec || key === 'gain') str += '.' + key + '(' + widgetValue(value, spec) + ')'
  }
  add('lpf')
  add('acidenv')
  add('room')
  add('delay')
  add('duck')
  add('gain')
  if (widgets?.view) str += '._' + widgets.view + '()'
  return str
}
export function scoreLines(
  song: Song,
  lang: 'fi' | 'en' = 'fi',
  mode: WidgetMode = 'written',
): { text: string; id?: Track }[] {
  const lines: { text: string; id?: Track }[] = [{ text: 'setcpm(' + song.bpm + ' / 4)' }]
  if (song.fx) lines.push({ text: mixLine(song.fx) })
  if (tracks.filter((id) => song.parts[id].enabled).length >= 4) {
    for (const id of tracks)
      if (song.parts[id].enabled) lines.push({ text: lineFor(id, song.parts[id], mode), id })
    return lines
  }
  for (const [label, ids] of [
    [lang === 'fi' ? 'Rummut' : 'Drums', ['kick', 'snare', 'hats']],
    [lang === 'fi' ? 'Basso' : 'Bass', ['bass']],
    [lang === 'fi' ? 'Syntikat' : 'Synths', ['pad', 'lead']],
  ] as const) {
    if (ids.some((id) => song.parts[id].enabled)) {
      lines.push({ text: '' }, { text: '// ' + label })
      for (const id of ids)
        if (song.parts[id].enabled) lines.push({ text: lineFor(id, song.parts[id], mode), id })
    }
  }
  return lines
}
export const codeOf = (song: Song, lang: 'en' | 'fi' = 'fi', mode: WidgetMode = 'written') =>
  scoreLines(song, lang, mode)
    .map((l) => l.text)
    .join('\n')
export function frequency(note: string) {
  const match = /^([a-g])([#b]?)([1-6])$/i.exec(note)
  if (!match) throw Error('Sävelen pitää olla välillä c1–b6. Kokeile esimerkiksi a2 tai f#4.')
  const semi =
    'c d ef g a b'.indexOf(match[1].toLowerCase()) + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0)
  return 440 * 2 ** ((semi - 9 + 12 * (Number(match[3]) - 4)) / 12)
}
