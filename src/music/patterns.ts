import { slider, widgetsSchema, type View, type Field } from './widgets.ts'
import { isWave } from './instruments.ts'
import { note, s } from '@strudel/core'
import type { Pattern } from '@strudel/core'
import { mini } from '@strudel/mini'
import { copy, frequency, isNote, names, tracks, samplePattern } from './score.ts'
import { readMix, mixSchema } from './motion.ts'
import type { Part, Song, Track, Wave } from './score.ts'

const percussion: Partial<Record<Track, string[]>> = {
  kick: ['bd', 'kick'],
  snare: ['sd', 'cp', 'sn', 'clap', 'rim', 'lt', 'mt', 'ht', 'cb'],
  hats: ['hh', 'oh', 'ch', 'shaker', 'sh', 'rd', 'tb', 'cr'],
}

// Only the quoted mini-notation reaches Strudel. Bound expansion *before*
// parsing so a typo like [[bd*999]*999] cannot stall the audio thread.
function checkPattern(id: Track, pattern: string) {
  if (!pattern.trim() || pattern.length > 156) throw Error('Kuviossa voi olla 1–156 merkkiä.')
  const tokens = pattern.match(/[a-z][#a-z0-9]*|\*\d+|[<>\[\]~,]|\s+|./gi)!
  const groups: { close: string; events: number }[] = [{ close: '', events: 0 }]
  let hasValue = false
  let last = 0
  for (const token of tokens) {
    if (!token.trim()) continue
    const g = groups.at(-1)!
    if (token === '[' || token === '<') {
      if (groups.length > 4) throw Error('Enintään neljä sisäkkäistä ryhmää.')
      groups.push({ close: token === '[' ? ']' : '>', events: 0 })
      last = 0
    } else if (token === ']' || token === '>') {
      if (g.close !== token || !g.events) throw Error('Tarkista kuvion sulkeet ja ryhmät.')
      groups.pop()
      last = g.events
      groups.at(-1)!.events += last
    } else if (token[0] === '*') {
      const n = Number(token.slice(1))
      if (!last || !Number.isInteger(n) || n < 1 || n > 32)
        throw Error('Käytä toistossa lukua 1–32, esimerkiksi hh*8.')
      g.events += last * (n - 1)
      last = 0
    } else if (token === ',') {
      last = 0
    } else {
      if (token !== '~') {
        hasValue = true
        if (isNote(id)) frequency(token)
        else if (!percussion[id]?.includes(token))
          throw Error('Tämän raidan äänet ovat ' + percussion[id]?.join(', ') + '.')
      }
      last = 1
      g.events++
    }
  }
  if (groups.length !== 1) throw Error('Tarkista kuvion sulkeet.')
  if (!hasValue || groups[0].events > 96)
    throw Error('Kirjoita kuvioon ainakin yksi ääni ja enintään 96 askelta.')
}

const cache = new Map<string, Pattern>()
export function compilePart(id: Track, p: Part) {
  const key = id + ':' + p.pattern + ':' + (p.wave || '')
  const existing = cache.get(key)
  if (existing) return existing
  checkPattern(id, p.pattern)
  if (isNote(id) && (!p.wave || !isWave(p.wave)))
    throw Error('Valitse soittoääneksi jokin Mikserin Soittimet-valikon äänistä, esimerkiksi epiano.')
  if (!isNote(id) && p.wave) throw Error('Rumpuraita käyttää s-kutsua.')
  let pattern: Pattern
  try {
    const m = mini(p.pattern)
    pattern = p.wave ? note(m).s(p.wave) : s(m)
    pattern.queryArc(0, 1)
  } catch {
    throw Error('Tarkista Strudel-kuvio. Käytä välilyöntejä, taukoja (~) ja hakasulkeita.')
  }
  if (cache.size >= 128) cache.delete(cache.keys().next().value!)
  cache.set(key, pattern)
  return pattern
}

export type EventNote = {
  id: Track
  start: number
  length: number
  sound: string
  hz: number
  token: number
}
export function eventsFor(song: Song, bar: number) {
  const events: EventNote[] = []
  for (const id of tracks) {
    const p = song.parts[id]
    if (!p.enabled || !p.gain) continue
    const pattern = compilePart(id, p)
    for (const h of pattern.queryArc(bar, bar + 1)) {
      if (!h.hasOnset()) continue
      const begin = Number(h.whole.begin)
      events.push({
        id,
        start: begin - bar,
        length: Number(h.whole.end) - begin,
        sound: h.value.s || '',
        hz: h.value.note ? frequency(h.value.note) : 0,
        token: (h.context.locations?.[0]?.start ?? 1) - 1,
      })
    }
  }
  return events.sort((a, b) => a.start - b.start)
}
export function validate(song: Song): Song {
  if (song.fx && !mixSchema.safeParse(song.fx).success) throw Error('Tarkista @mix-rivi.')
  if (!Number.isInteger(song.bpm) || song.bpm < 50 || song.bpm > 200)
    throw Error('Valitse tempo väliltä 50–200 BPM.')
  for (const id of tracks) {
    const p = song.parts[id]
    if (p.sample != null && !samplePattern.test(p.sample)) throw Error('Tarkista samplen tunniste.')
    if (p.widgets) {
      if (
        !widgetsSchema.safeParse(p.widgets).success ||
        new Set(p.widgets.sliders.map((x) => x.key)).size !== p.widgets.sliders.length
      )
        throw Error('Tarkista slider-arvo, rajat ja askel.')
      for (const s of p.widgets.sliders) {
        slider(s.key, [s.min, s.min, s.max, s.step])
        if (s.key === 'duck' && !isNote(id))
          throw Error('Ducking sopii basso-, sointu- ja melodiaraidoille.')
      }
    }
    if ([p.gain, p.room, p.delay, p.duck ?? 0, p.acidenv ?? 0].some((n) => !(n >= 0 && n <= 1)))
      throw Error('Käytä gain-, room-, delay-, acidenv- ja duck-arvoissa lukua 0–1.')
    if (p.duck !== undefined && !isNote(id))
      throw Error('Ducking sopii basso-, sointu- ja melodiaraidoille.')
    if (p.lpf !== 0 && !(p.lpf >= 80 && p.lpf <= 18000))
      throw Error('Suotimen rajataajuus on 80–18 000 Hz.')
    try {
      compilePart(id, p)
    } catch (e) {
      throw Error(names[id] + '. ' + (e as Error).message)
    }
  }
  return song
}

// A deliberately small data grammar. Never evaluate arbitrary JavaScript from
// the editor or the model, even when running on localhost.
export function parseCode(code: string, current: Song): Song {
  if (code.length > 4000) throw Error('Enintään 4 000 merkkiä.')
  const song = copy(current)
  for (const id of tracks) song.parts[id].enabled = false
  let hasTempo = false
  let hasMix = false
  // Attach continuation methods to the previous track without evaluating
  // any expressions. Keep the original line numbers for diagnostics.
  const lines = code.split('\n')
  let previous = -1
  for (const [i, raw] of lines.entries()) {
    const currentLine = raw.split('//')[0].trim()
    if (raw.trim().startsWith('// @mix ')) {
      previous = -1
      continue
    }
    if (!currentLine) continue
    if (previous >= 0 && currentLine.startsWith('.')) {
      lines[previous] = lines[previous].split('//')[0].trimEnd() + currentLine
      lines[i] = ''
    } else previous = i
  }
  for (const [i, raw] of lines.entries()) {
    if (raw.trim().startsWith('// @mix ')) {
      if (hasMix) throw Error('Anna mikserin asetukset vain kerran.')
      song.fx = readMix(raw.trim())
      hasMix = true
      continue
    }
    const line = raw.split('//')[0].trim().replace(/;$/, '').trim()
    if (!line) continue
    const prefix = 'Rivi ' + (i + 1) + '. '
    const tempo = /^setcpm\(\s*(\d+(?:\.\d+)?)\s*(\/\s*4)?\s*\)$/.exec(line)
    if (tempo) {
      if (hasTempo) throw Error(prefix + 'Anna tempo vain kerran.')
      song.bpm = Number(tempo[1]) * (tempo[2] ? 1 : 4)
      hasTempo = true
      continue
    }
    const match = /^(\w+)\s*:\s*(s|note)\(\s*["']([^"']+)["']\s*\)(.*)$/.exec(line)
    if (!match || !tracks.includes(match[1] as Track))
      throw Error(prefix + 'Käytä raidan nimeä ja s- tai note-kutsua, esim. kick: s("bd*4").')
    const id = match[1] as Track
    if (song.parts[id].enabled) throw Error(prefix + 'Sama raita esiintyy kahdesti.')
    if (isNote(id) !== (match[2] === 'note'))
      throw Error(prefix + 'Käytä tällä raidalla ' + (isNote(id) ? 'note' : 's') + '-kutsua.')
    const p: Part = { enabled: true, pattern: match[3], gain: 1, lpf: 0, room: 0, delay: 0 }
    let rest = match[4].trim()
    if (isNote(id)) {
      const tone = /^\.s\(\s*["'](\w+)["']\s*\)/.exec(rest)
      p.wave = (tone?.[1] || 'sine') as Wave
      if (tone) rest = rest.slice(tone[0].length).trim()
    }
    const used = new Set<string>()
    while (rest) {
      const sample = /^\.sample\(\s*["'](u_[a-f0-9]{24})["']\s*\)/.exec(rest)
      if (sample) {
        if (p.sample) throw Error(prefix + 'Anna vain yksi sample.')
        p.sample = sample[1]
        rest = rest.slice(sample[0].length).trim()
        continue
      }
      const draw = /^\._(pianoroll|scope|spectrum)\(\s*\)/.exec(rest)
      if (draw) {
        if (p.widgets?.view) throw Error(prefix + 'Anna vain yksi visualisointi raidalle.')
        p.widgets ??= { sliders: [] }
        p.widgets.view = draw[1] as View
        rest = rest.slice(draw[0].length).trim()
        continue
      }
      const fx =
        /^\.(gain|lpf|delay|room|duck|acidenv)\(\s*(?:(\d*\.?\d+)|slider\(\s*(\d*\.?\d+(?:\s*,\s*\d*\.?\d+){0,3})\s*\))\s*\)/.exec(
          rest,
        )
      if (!fx)
        throw Error(prefix + 'Tuntematon tehoste. Kokeile gain, room, delay, duck, acidenv tai lpf.')
      const key = fx[1] as Field
      if (used.has(key)) throw Error(prefix + 'Anna tehoste vain kerran.')
      used.add(key)
      if (fx[3]) {
        const values = fx[3].split(',').map(Number)
        p.widgets ??= { sliders: [] }
        try {
          p.widgets.sliders.push(slider(key, values))
        } catch (e) {
          throw Error(prefix + (e as Error).message)
        }
        p[key] = values[0]
      } else p[key] = Number(fx[2])
      rest = rest.slice(fx[0].length).trim()
    }
    try {
      compilePart(id, p)
    } catch (e) {
      throw Error(prefix + (e as Error).message)
    }
    song.parts[id] = p
  }
  if (!tracks.some((id) => song.parts[id].enabled))
    throw Error('Anna ainakin yksi raita. Pysäytä soitto välilyönnillä.')
  return validate(song)
}
