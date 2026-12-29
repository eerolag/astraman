import { clamp, copy, melodic, round } from './score.ts'
import type { Song } from './score.ts'
import { textFor, trackName } from '../i18n.ts'
import type { Language } from '../i18n.ts'
import type { Change } from './jam.ts'

const names = {
  bass: /^(?:bass|basso(?:a|lle|on|sta|a?n)?|bassoon|bassline|sub)$/,
  pad: /^(?:pads?|padi(?:t|lle|n)?|padeille|sointu(?:ja|ihin)?|soinn(?:ut|uille)|chords?)$/,
  lead: /^(?:leads?|leadi(?:lle|in|a)?|liidi(?:lle|in)?|melodia(?:an|lle)?|melody)$/,
}
const effect =
  /(?:^|\s)(?:duck(?:ia|i|in|aus(?:ta)?|austa|ing(?:i[an]?)?)?|side[ -]?chain(?:ia|i|ing)?)(?=\s|$)/u

// Keep precise performance commands instant in both text modes. A question
// or a compound request belongs to the musician, not a keyword match.
export function duckChange(
  input: string,
  song: Song,
  lang: Language,
  section = [song],
): Change | undefined {
  const clean = input
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
  if (!effect.test(clean)) return
  const parts = clean
    .replace(effect, ' ')
    .replace(/(\d)\s+%/g, '$1%')
    .trim()
    .split(/\s+/)
  const synths = parts.some((word) => /^(?:synths|syntikat|syntikoille)$/.test(word))
  const selected = melodic.filter(
    (id) => (synths && id !== 'bass') || parts.some((word) => names[id].test(word)),
  )
  let direction: 'more' | 'less' | 'off' = 'more'
  let value: number | undefined
  for (const word of parts) {
    if (!word || selected.some((id) => names[id].test(word))) continue
    if (/^(?:more|add|increase|stronger|lisää|enemmän|nosta|voimakkaampi|päälle|on)$/.test(word))
      continue
    if (/^(?:less|reduce|decrease|vähemmän|vähennä|laske|kevennä)$/.test(word)) direction = 'less'
    else if (/^(?:off|no|remove|disable|poista|pois|ota|lopeta)$/.test(word)) direction = 'off'
    else if (/^(?:100|[0-9]{1,2})%$/.test(word)) value = parseInt(word, 10) / 100
    else if (
      !/^(?:a|bit|little|the|of|to|on|for|and|please|set|vähän|vähä|hieman|paljon|vielä|ja|sekä|laita|aseta|vain|only|synths|syntikat|syntikoille)$/.test(
        word,
      )
    )
      return
  }
  const t = textFor(lang)
  const targets = (selected.length ? selected : melodic).filter((id) =>
    section.some((bar) => bar.parts[id].enabled && bar.parts[id].gain > 0),
  )
  if (!targets.length)
    return {
      reply: t(
        'Add a bass, chords or a lead first so the kick has something to duck.',
        'Lisää ensin basso, soinnut tai melodia, niin ne voivat väistyä bassorummun tieltä.',
      ),
    }
  const next = copy(song)
  for (const id of targets) {
    const current = song.parts[id].duck ?? 0
    const depth =
      direction === 'off'
        ? 0
        : (value ?? (direction === 'less' ? current - 0.15 : current ? current + 0.15 : 0.55))
    next.parts[id].duck = round(clamp(depth, 0, 1))
  }
  const levels = targets.map((id) => Math.round(next.parts[id].duck! * 100))
  const min = Math.min(...levels),
    max = Math.max(...levels)
  const label = new Intl.ListFormat(lang).format(targets.map((id) => trackName(id, lang).toLowerCase()))
  const subject = label[0].toUpperCase() + label.slice(1)
  const verb = targets.length > 1 || targets[0] === 'pad' ? ' vaimenevat ' : ' vaimenee '
  const level = (min === max ? String(max) : min + '–' + max) + t('%', ' %')
  const active = section.some((bar) => bar.parts.kick.enabled && bar.parts.kick.gain > 0)
  const changed = targets.some((id) => (song.parts[id].duck ?? 0) !== next.parts[id].duck)
  const reply = !max
    ? t('Ducking is off for ' + label + '.', 'Ducking on pois päältä (' + label + ').')
    : !active
      ? t(
          'Ducking is set to ' + level + '. You’ll hear it when the kick comes back.',
          'Ducking on nyt ' + level + '. Se kuuluu, kun bassorumpu on mukana.',
        )
      : t(
          'Each kick now dips the ' + label + ' by ' + level + '.',
          subject + verb + level + ' jokaisella bassorummun iskulla.',
        )
  return { song: changed ? next : undefined, reply }
}
