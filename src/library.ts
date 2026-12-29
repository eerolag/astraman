import { widgetsSchema } from './music/widgets.ts'
import { changeFocus, changeName, focusSchema, type Focus } from './music/revision.ts'
import { soundId } from './music/traits.ts'
import { z } from 'zod'
import type { Language } from './i18n.ts'
import { defaultTitle, textFor, trackName, sectionName } from './i18n.ts'
import type { ScorePlan } from './music/arrangement.ts'
import { signature } from './music/arrangement.ts'
import { kinds, lengthOf, maxBars, maxSections } from './music/form.ts'
import { tracks, startSong, codeOf, samplePattern } from './music/score.ts'
import { mixSchema } from './music/motion.ts'
import type { Song } from './music/score.ts'
import { validate } from './music/patterns.ts'

export type Version = { title: string; song: Song; style?: string; sections?: ScorePlan['sections'] }
export type Entry = Version & {
  focus?: Focus
  id: string
  at: number
  custom?: string
  starred?: boolean
  autoName: string
  number: number
}
const prefix = 'astraman.score.v1.'
const part = z.strictObject({
  enabled: z.boolean(),
  gain: z.number().min(0).max(1),
  pattern: z.string().min(1).max(156),
  room: z.number().min(0).max(1),
  delay: z.number().min(0).max(1),
  widgets: widgetsSchema.nullable().optional(),
  acidenv: z.number().min(0).max(1).optional(),
  duck: z.number().min(0).max(1).optional(),
  lpf: z.number().min(0).max(18000),
  wave: soundId.optional(),
  sample: z.string().regex(samplePattern).nullable().optional(),
})
const song = z.strictObject({
  bpm: z.number().int().min(50).max(200),
  parts: z.record(z.enum(tracks), part),
  fx: mixSchema.optional(),
})
const form = z
  .array(
    z.strictObject({
      kind: z.enum(kinds),
      bars: z.number().int().min(1).max(maxBars),
      lines: z.string().max(800).nullable().optional(),
      changes: z.partialRecord(z.enum(tracks), part.partial()).optional(),
      automation: z
        .partialRecord(
          z.enum(tracks),
          z.strictObject({
            gain: z.array(z.number().min(0).max(1)).max(maxBars).optional(),
            lpf: z.array(z.number().min(80).max(18000)).max(maxBars).optional(),
          }),
        )
        .optional(),
    }),
  )
  .min(1)
  .max(maxSections)
  .refine((a) => lengthOf(a) <= maxBars)
const stored = z.strictObject({
  id: z.string().min(1).max(60),
  at: z.number().int().min(0).max(8640000000000000),
  title: z.string().max(40),
  custom: z.string().max(70).optional(),
  starred: z.boolean().optional(),
  autoName: z.string().max(96),
  focus: focusSchema.optional(),
  number: z.number().int().positive(),
  song,
  style: z.string().max(24).optional(),
  sections: form.optional(),
})

function mood(v: Version & { focus?: Focus }, lang: Language) {
  const t = textFor(lang)
  const p = v.song.parts
  const audible = tracks.filter((id) => p[id].enabled && p[id].gain > 0)
  if (v.sections) {
    if (v.sections.length === 1) return sectionName(v.sections[0].kind, lang)
    if (v.style) return v.style
    if (v.sections.length === 2) {
      const [a, b] = v.sections.map((s) => sectionName(s.kind, lang))
      return a + t(' & ', ' ja ') + (lang === 'fi' ? b.toLowerCase() : b)
    }
    if (v.sections.some((s) => s.kind === 'chorus')) return t('Verse & chorus', 'Säkeistö ja kertsi')
    return v.sections.some((s) => s.kind === 'drop')
      ? t('Rise & release', 'Nousu ja droppi')
      : t('Arrangement', 'Sovitus')
  }
  if (!audible.length) return t('Muted tracks', 'Mykistetyt raidat')
  if (v.focus) return changeName(v.song, v.focus, lang)
  if (audible.length === 1) return trackName(audible[0], lang) + ' ' + t('solo', 'soolo')
  if (v.style) return v.style + (p.lead.enabled ? ' · ' + t('Lead', 'Melodia') : '')
  if (codeOf(v.song) === codeOf(startSong)) return t('Disco beat', 'Diskokomppi')
  if (!audible.includes('kick')) return t('Floating break', 'Ilmava breikki')
  if (p.lead.enabled && p.pad.enabled) return t('Chords & lead', 'Soinnut ja melodia')
  if (p.lead.enabled)
    return p.lead.delay > 0 ? t('Echo melody', 'Kaikumelodia') : t('Lead synth', 'Syntikkamelodia')
  if (p.pad.enabled)
    return p.bass.enabled ? t('Bass & chords', 'Basso ja soinnut') : t('Soft chords', 'Pehmeät soinnut')
  if (p.bass.enabled)
    return p.bass.wave === 'sine' ? t('Deep bass', 'Syvä basso') : t('Synth bass', 'Synabasso')
  return p.snare.pattern.includes('sd')
    ? t('Snare beat', 'Virvelikomppi')
    : t('Drum groove', 'Rumpukomppi')
}
export function automaticName(v: Version, lang: Language) {
  const title = [defaultTitle('en'), defaultTitle('fi')].includes(v.title) ? defaultTitle(lang) : v.title
  const bars = v.sections ? ' · ' + lengthOf(v.sections) + textFor(lang)(' bars', ' tahtia') : ''
  return title + ' · ' + mood(v, lang) + bars
}
export function displayName(entry: Entry, lang: Language) {
  return (
    entry.custom ||
    automaticName(entry, lang) + (entry.number === 1 ? '' : ' ' + String(entry.number).padStart(2, '0'))
  )
}
export function patternName(entry: Entry, lang: Language) {
  return (
    entry.custom ||
    mood(entry, lang) + (entry.number === 1 ? '' : ' ' + String(entry.number).padStart(2, '0'))
  )
}

// One local key per version keeps sessions from different tabs independent.
// Only validated musical data and names are persisted, never conversation text.
export class Library {
  entries: Entry[] = []
  protected storage?: Storage
  failed = false
  constructor(storage?: Storage) {
    try {
      this.storage = storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
      this.refresh()
    } catch {
      this.failed = true
    }
  }
  refresh() {
    if (!this.storage) return
    const list: Entry[] = []
    for (let i = 0; i < this.storage.length; i++) {
      const key = this.storage.key(i)
      if (!key?.startsWith(prefix)) continue
      try {
        const entry = stored.parse(JSON.parse(this.storage.getItem(key) ?? ''))
        if (prefix + entry.id !== key) continue
        validate(entry.song)
        list.push(entry)
      } catch {
        /* Ignore only the damaged record. */
      }
    }
    this.entries = list.sort((a, b) => b.at - a.at)
  }
  private put(entry: Entry) {
    this.entries = [entry, ...this.entries.filter((e) => e.id !== entry.id)].sort((a, b) => b.at - a.at)
    try {
      this.storage?.setItem(prefix + entry.id, JSON.stringify(entry))
    } catch {
      this.failed = true
    }
    return entry
  }
  save(v: Version, lang: Language, replace?: string, baseline?: Version) {
    const same = this.entries.find(
      (e) => e.title === v.title && signature(e.song, e.sections) === signature(v.song, v.sections),
    )
    if (same && !replace) return same
    const previous = this.entries.find((e) => e.id === replace && !e.custom && !e.starred)
    const focus =
      baseline &&
      baseline.title === v.title &&
      !baseline.sections &&
      !v.sections &&
      baseline.style === v.style
        ? changeFocus(baseline.song, v.song)
        : undefined
    const revision = { ...v, focus }
    const autoName = automaticName(revision, lang)
    const number =
      previous?.autoName === autoName
        ? previous.number
        : 1 +
          this.entries.reduce(
            (n, e) => (automaticName(e, lang) === autoName ? Math.max(n, e.number) : n),
            0,
          )
    return this.put({
      ...revision,
      id: previous?.id ?? crypto.randomUUID(),
      autoName,
      number,
      at: Math.max(Date.now(), (this.entries[0]?.at || 0) + 1),
    })
  }
  name(id: string, custom: string) {
    const old = this.entries.find((e) => e.id === id)
    return old ? this.put({ ...old, custom: custom.trim().slice(0, 70) || undefined }) : undefined
  }
  star(id: string, on: boolean) {
    const entry = this.entries.find((e) => e.id === id)
    return entry ? this.put({ ...entry, starred: on }) : undefined
  }
  remove(id: string) {
    try {
      this.storage?.removeItem(prefix + id)
    } catch {
      this.failed = true
      return false
    }
    this.entries = this.entries.filter((e) => e.id !== id)
    return true
  }
}
