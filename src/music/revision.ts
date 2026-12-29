import { z } from 'zod'
import { factory } from '../bank/stock.ts'
import { textFor, trackName, type Language } from '../i18n.ts'
import { soundParts, instruments } from './instruments.ts'
import { isNote, tracks, type Song, type Track } from './score.ts'
import { fields } from './widgets.ts'

// History only needs a track and the kind of change. This keeps old entries
// readable, names translatable, and prompts and personal filenames out.
export const focusSchema = z.union([
  z.enum(['tempo', 'mix', 'kit', 'break']),
  z.strictObject({
    track: z.enum(tracks),
    field: z.enum(['on', 'off', 'sound', 'pattern', 'view', ...fields]),
  }),
])
export type Focus = z.infer<typeof focusSchema>
export function changeFocus(old: Song, song: Song): Focus | undefined {
  const audible = (s: Song, id: Track) => s.parts[id].enabled && s.parts[id].gain > 0
  const changed = tracks.filter(
    (id) =>
      (audible(old, id) || audible(song, id)) &&
      JSON.stringify(old.parts[id]) !== JSON.stringify(song.parts[id]),
  )
  if (!changed.length) {
    if (old.bpm !== song.bpm) return 'tempo'
    if (JSON.stringify(old.fx) !== JSON.stringify(song.fx)) return 'mix'
  }
  if (changed.length > 1) {
    if (changed.every((id) => !isNote(id) && old.parts[id].sample !== song.parts[id].sample))
      return 'kit'
    if (
      changed.length === 2 &&
      changed.every((id) => (id === 'kick' || id === 'bass') && !audible(song, id))
    )
      return 'break'
  }
  if (changed.length !== 1) return
  const track = changed[0],
    a = old.parts[track],
    b = song.parts[track]
  if (!audible(song, track)) return { track, field: 'off' }
  if (b.sample !== a.sample || b.wave !== a.wave) return { track, field: 'sound' }
  if (!audible(old, track)) return { track, field: 'on' }
  if (b.pattern !== a.pattern) return { track, field: 'pattern' }
  for (const field of fields) if ((a[field] ?? 0) !== (b[field] ?? 0)) return { track, field }
  if (a.widgets?.view !== b.widgets?.view) return { track, field: 'view' }
}

export function changeName(song: Song, focus: Focus, lang: Language) {
  const t = textFor(lang)
  if (focus === 'break') return t('Bass break', 'Alapään breikki')
  if (focus === 'kit')
    return song.parts.kick.sample && factory.get(song.parts.kick.sample)?.pack === 'tr808'
      ? t('808 drum kit', '808-rummut')
      : t('Drum swap', 'Uusi rumpusetti')
  if (focus === 'mix') return t('Effects mix', 'Tehostemiksaus')
  if (focus === 'tempo') return t('Tempo', 'Tempo') + ' · ' + song.bpm + ' BPM'
  const { track, field } = focus
  const label = trackName(track, lang)
  const p = song.parts[track]
  if (field === 'off') return label + ' · ' + t('muted', 'tauko')
  if (field === 'view') return label + ' · ' + (p.widgets?.view || t('view', 'näkymä'))
  if (field === 'sound' || field === 'on') {
    if (p.sample) {
      const item = factory.get(p.sample)
      if (!item) return label + ' · ' + t('Sample', 'Sample')
      if (item.pack === 'fretless') return t('Fretless bass', 'Nauhaton basso')
      if (item.pack === 'bowed') return t('Bowed cello', 'Jousisello')
      if (item.pack === 'pizzicato') return t('Cello pizzicato', 'Näppäilty sello')
      return item.name.replace(/ [A-G][#b]?\d$/, '').slice(0, 40)
    }
    if (p.wave) return instruments[soundParts(p.wave).family].title[lang === 'fi' ? 1 : 0]
  }
  if (field === 'pattern' || field === 'on' || field === 'sound') {
    if (track === 'hats') {
      if (/\boh\b/.test(p.pattern)) return t('Open hi-hat', 'Avoin hi-hat')
      if (p.pattern === '[~ hh]*4') return t('Offbeat hats', 'Hatut väli-iskuilla')
    }
    if (track === 'snare') {
      if (p.pattern.includes('rim')) return t('Rim accents', 'Kantti-iskut')
      if (p.pattern === '~ cp ~ cp') return t('Clap on 2 and 4', 'Taputus 2 ja 4')
    }
    if (track === 'lead' && p.pattern.includes('<')) return t('Melodic reply', 'Melodiavastaus')
    if (track === 'pad' && p.pattern.includes('~')) return t('Chord stabs', 'Sointuiskut')
    return label + ' · ' + t('pattern', 'kuvio')
  }
  const value =
    field === 'lpf'
      ? p.lpf
        ? p.lpf + ' Hz'
        : t('off', 'pois')
      : Math.round(100 * (p[field] ?? 0)) + ' %'
  return label + ' · ' + (field === 'gain' ? '' : field + ' ') + value
}
