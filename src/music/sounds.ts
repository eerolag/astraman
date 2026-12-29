import type { Traits } from './traits.ts'
import { textFor, trackName, type Language } from '../i18n.ts'
import { designSound, namedSounds, requestedColors } from './catalog.ts'
import { copy, startSong, tracks, type Song } from './score.ts'
import {
  instruments,
  drumColors,
  drums,
  describeWave,
  isWave,
  soundParts,
  type DrumColor,
  type Role,
  type Wave,
} from './instruments.ts'
import type { Change } from './jam.ts'

export type Sound = { role: Role; wave: Wave } | { drum: DrumColor }

function drumPattern(pattern: string, drum: DrumColor) {
  // Retain the timing and rests of the part. Cycle tom pitches for a fill.
  let index = 0
  return pattern.replace(/[a-z]+/gi, () => (drum === 'toms' ? ['ht', 'mt', 'lt'][index++ % 3] : drum))
}

export function usesDrum(song: Song, drum: DrumColor) {
  const part = song.parts[drumColors[drum].track]
  if (!part.enabled || !part.gain) return false
  const hits = part.pattern.match(/[a-z]+/g) ?? []
  return (
    hits.length > 0 &&
    hits.every((hit) =>
      drum === 'toms'
        ? ['lt', 'mt', 'ht'].includes(hit)
        : hit === drum || (hit === 'sh' && drum === 'shaker'),
    )
  )
}

export function swapSound(song: Song, choice: Sound, lang: Language): Change {
  const t = textFor(lang)
  const next = copy(song)
  const id = 'drum' in choice ? drumColors[choice.drum].track : choice.role
  const part = next.parts[id]
  delete part.sample
  const title = 'drum' in choice ? drumColors[choice.drum].title : describeWave(choice.wave).title
  if ('drum' in choice) {
    part.pattern = drumPattern(part.pattern, choice.drum)
    if (part.pattern.length > 156 && choice.drum === 'shaker')
      part.pattern = part.pattern.replaceAll('shaker', 'sh')
  } else part.wave = choice.wave
  part.enabled = true
  if (!part.gain) part.gain = startSong.parts[id].gain
  const name = t(...title)
    .replace(' · ', ', ')
    .replace(' + ', t(' with a touch of ', ' ja sen taustalla '))
  const partName = {
    bass: 'Basson',
    lead: 'Melodian',
    pad: 'Sointujen',
    snare: 'Virveliraidan',
    hats: 'Hi-hat-raidan',
  }[id]
  return {
    song: next,
    reply: t(
      'I’ll play the ' + trackName(id, lang).toLowerCase() + ' part with ' + name + '.',
      partName + ' uusi soundi on ' + name + '.',
    ),
  }
}

export function auditionSong(choice: Sound): Song {
  const next = copy(startSong)
  for (const id of tracks) next.parts[id].enabled = false
  const id = 'drum' in choice ? drumColors[choice.drum].track : choice.role
  const part = next.parts[id]
  part.enabled = true
  part.lpf = 0
  part.delay = 0
  part.room = 0.07
  if ('drum' in choice)
    part.pattern = choice.drum === 'toms' ? 'ht mt lt ~ ~ ~ ~ ~' : choice.drum + ' ~ ~ ~'
  else {
    part.wave = choice.wave
    part.pattern = id === 'bass' ? 'a1 ~ ~' : id === 'pad' ? '[a3,c4,e4] ~ ~' : 'e4 ~ ~'
  }
  return next
}

// Only interpret short, unambiguous sound selections locally. Longer requests
// (arrangements, negation, etc.) continue through the usual command path.
export function soundRequest(
  input: string,
  current = startSong,
  likes: Traits[] = [],
): Sound | undefined {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, '')
  const blend = /(?:^|\s)(?:yhdistä|kerrosta|sekoita|blend|mix|combine|layer)(?=\s)/.test(text)
  if (!blend && /\s(?:ja|and|sekä)\s/.test(text)) return
  if (
    text.length > 110 ||
    /[?,]|\d|(?:^| )(?:don't|do not|not|no|never|why|stop|without|miksi|selitä|en|älkää|lopeta|mykistä|älä|ei|what|tell|how|miten|mikä|mitä|kerro|remove|off|pois|poista|hiljennä|mute|laula|sing|ilman|softer|louder|lisääkö|quieter|laske|vaimenna|hiljempaa|kovemmalle|vähennä|nosta|leikkaa|äänetön|hidasta|nopeuta)(?=\s|$)/u.test(
      text,
    )
  )
    return
  const [first, second] = namedSounds(text)
  const id = text.split(/\s+/).find((token) => token.includes('_') && isWave(token))
  const explicit = id && isWave(id) ? id : undefined
  const family = explicit ? soundParts(explicit).family : first
  const role = /melodi|lead|liidi/.test(text)
    ? 'lead'
    : /soin[tn]|chords?|\bpad/.test(text)
      ? 'pad'
      : /\bbass(?!or)/.test(text)
        ? 'bass'
        : family
          ? instruments[family].role
          : /oma (?:soundi|soitin)|custom (?:instrument|sound)/.test(text)
            ? 'lead'
            : undefined
  if (explicit && role) return { role, wave: explicit }
  if (second && !blend) return
  if (
    role &&
    (first ||
      requestedColors(text).length ||
      /sound|soitin|timbre|instrument|preset|metall|lasinen|ilmava|murise|syvä|akusti|(?:valitse|choose|pick) /.test(
        text,
      ))
  ) {
    return { role, wave: designSound(current, role, text, likes) }
  }
  const drum = drums.find((id) => drumColors[id].match.test(text))
  if (drum) return { drum }
}
