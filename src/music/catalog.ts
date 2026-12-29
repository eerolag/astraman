import {
  instruments,
  colors,
  waves,
  foundations,
  shades,
  soundParts,
  isFamily,
  isPatch,
  combine,
  colored,
  type Color,
  type Foundation,
  type Role,
  type Preset,
  type Wave,
} from './instruments.ts'
import { measurements } from './measurements.ts'
import { clamp, frequency, melodic, type Song } from './score.ts'
import { eventsFor } from './patterns.ts'
import type { Traits } from './traits.ts'

// Match longer names first so e.g. "Reed organ" and "Electric piano" don't
// accidentally select the generic organ or piano. Preserve order for blends.
export function namedSounds(input: string) {
  const text = input.toLowerCase()
  const matches = foundations
    .flatMap((id) => {
      const v = instruments[id]
      const match = v.match.exec(text)
      // Avoid reading "organic house" as a request for an organ. Inflected
      // names and aliases are covered separately by each instrument's match.
      const exact = v.title
        .map((n) => n.toLowerCase())
        .find((n) => {
          const i = text.indexOf(n)
          return i >= 0 && !/\p{L}/u.test(text[i - 1] ?? '') && !/\p{L}/u.test(text[i + n.length] ?? '')
        })
      if (exact || match || text === id) {
        const label = exact ?? match?.[0] ?? id
        const start = text.indexOf(label)
        return [{ id, start, end: start + label.length }]
      }
      return []
    })
    .sort((a, b) => a.start - b.start || b.end - a.end)
  const result: Foundation[] = []
  let end = -1
  for (const hit of matches) {
    if (hit.start < end) continue
    result.push(hit.id)
    end = hit.end
  }
  return result
}
const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
const body = waves.map((id) => {
  const { family, color } = soundParts(id)
  const f = instruments[family]
  const [lo, hi] = f.register.toLowerCase().split('–').map(frequency)
  const searchable = words(
    [id, ...f.title, ...f.sound, ...(color ? [...colors[color].hint, ...colors[color].title] : [])].join(
      ' ',
    ),
  )
  return { id, family, color, role: f.role, lo, hi, searchable, metrics: measurements[id] }
})
// Keep several compatible choices per role so recent-use rotation can
// change the orchestration without moving outside the requested style.
const styles: [RegExp, Foundation[]][] = [
  [
    /organic house|afro house/,
    ['upright', 'rubber', 'sub', 'nylon', 'epiano', 'reed', 'kalimba', 'marimba', 'flute'],
  ],
  [/deep house/, ['sub', 'rubber', 'fmbass', 'organ', 'epiano', 'tape', 'pluck', 'marimba', 'vibes']],
  [
    /lo[ -]?fi|jazz|chill|downtempo/,
    ['upright', 'sub', 'rubber', 'epiano', 'nylon', 'tape', 'piano', 'vibes', 'kalimba', 'flute'],
  ],
  [/dis[ck]o|funk/, ['octave', 'rubber', 'fmbass', 'clav', 'brass', 'epiano', 'solo', 'pluck', 'vibes']],
  [
    /drum (?:and|&) bass|dnb|jungle|breakbeat|breaks/,
    ['reese', 'warp', 'sub', 'reed', 'haze', 'strings', 'steel', 'bell', 'pluck'],
  ],
  [
    /ambient|avaruus|cinematic|elokuva/,
    ['sub', 'sine', 'upright', 'haze', 'strings', 'choir', 'celesta', 'flute', 'bell', 'vibes'],
  ],
  [
    /house|garage/,
    ['rubber', 'fmbass', 'sub', 'organ', 'epiano', 'celesta', 'pluck', 'marimba', 'kalimba'],
  ],
  [/techno|tekno|rave/, ['acid', 'buzz', 'warp', 'brass', 'clav', 'organ', 'solo', 'pluck', 'steel']],
  [/tranc/, ['octave', 'sub', 'fmbass', 'strings', 'choir', 'haze', 'supersaw', 'pluck', 'bell']],
  [/trap|hip[ -]?hop/, ['sub', 'fmbass', 'reese', 'piano', 'tape', 'choir', 'koto', 'whistle', 'steel']],
  [
    /rock|rokki|punk/,
    ['buzz', 'octave', 'upright', 'clav', 'organ', 'brass', 'solo', 'steel', 'square'],
  ],
  [
    /\bdub(?!step)|reggae/,
    ['rubber', 'sub', 'upright', 'organ', 'brass', 'epiano', 'flute', 'marimba', 'solo'],
  ],
]
export const stylePool = (text: string) => styles.find(([re]) => re.test(text.toLowerCase()))?.[1] ?? []
const genreMatches: [RegExp, Foundation[]][] = [
  ...styles,
  [/metall|metallic|glass|lasin|kimal|helis/, ['fmbass', 'celesta', 'bell', 'vibes', 'steel']],
  [/woody|puinen|puis|acoustic|akusti/, ['upright', 'nylon', 'piano', 'kalimba', 'marimba']],
  [/growl|murise|murina|särö|aggress|rajump|raju/, ['reese', 'buzz', 'warp', 'brass', 'solo']],
  [/air[y ]|ilmava|hengitt|ethereal|eetter/, ['strings', 'flute', 'haze', 'choir']],
  [/deep|syv[äe]|matala|clean|puhdas/, ['sub', 'sine', 'whistle', 'flute', 'piano']],
]
export function requestedColors(query: string) {
  return shades.filter((id) => colors[id].match.test(query.toLowerCase()))
}
function fit(color: Color, m: (typeof measurements)[Preset]) {
  const brightness = clamp(Math.log2(m.centroidHz / m.hz) / 3, 0, 1)
  const length = clamp(m.durationMs / 850, 0, 1)
  const speed = 1 - clamp(m.attackMs / 165, 0, 1)
  switch (color) {
    case 'velvet':
      return 1 - brightness * 0.75 - speed * 0.25
    case 'snap':
      return 0.6 * (1 - length) + 0.4 * speed
    case 'shine':
      return brightness
    case 'wide':
      return clamp(m.sidePct / 19, 0, 1)
    case 'swell':
      return 0.55 * length + 0.45 * (1 - speed)
    case 'hollow':
      return 0.5
    case 'motion':
      return length
  }
}

// Rank across the whole bank before sending a small shortlist to the model.
// A role is a preference, never a restriction on creative instrument swaps.
export function rankSounds(
  song: Song,
  role: Role,
  input = '',
  inspirations: Traits[] = [],
  search = false,
) {
  const query = input.trim().toLowerCase()
  const named = namedSounds(query)
  const desired = requestedColors(query)
  const tokens = words(query)
  const favorites = inspirations.map((i) => i.sounds[role]).filter((x) => x != null)
  const styles = genreMatches.filter(([r]) => r.test(query)).flatMap(([, ids]) => ids)
  const occupied = melodic
    .filter((track) => track !== role && song.parts[track].enabled)
    .map((track) => soundParts(song.parts[track].wave!).family)
  const notes = song.parts[role].pattern.match(/[a-g][#b]?[1-6]/gi)?.map(frequency) ?? []
  const events = eventsFor(song, 0).filter((e) => e.id === role)
  const hits = new Set(events.map((e) => e.start)).size
  const gap = 240000 / song.bpm / (hits || (role === 'pad' ? 2 : 5))
  const kickSpace =
    role === 'bass' &&
    /(?:kick|potku|bassorumm|basari).*(?:space|room|tilaa)|(?:space|room|tilaa).*(?:kick|potku|bassorumm|basari)/.test(
      query,
    )
  const list: { id: Preset; score: number }[] = []
  for (const item of body) {
    const { id, family, color, metrics: m } = item
    const nameHit = named.includes(family)
    const colorHit = !!color && desired.includes(color)
    const sameRole = item.role === role
    let score = sameRole ? 11 : 0
    if (!isFamily(family)) score -= 2
    if (!color) score += 2.5
    if (notes.length)
      score += (3 * notes.filter((n) => n >= item.lo && n <= item.hi).length) / notes.length
    if (nameHit) score += 35
    if (query === id) score += 60
    if (colorHit) score += 7
    if (favorites.includes(id)) score += 4
    if (styles.includes(family)) score += 6
    if (occupied.includes(family)) score -= 2
    if ((role === 'pad' && hits <= 2) || /ambient|leiju|matto/.test(query)) {
      score += Math.min(m.durationMs / 900, 1) * 2
    } else {
      score += 1.2 * clamp(1 - m.attackMs / gap, 0, 1)
      score -= 1.4 * clamp(m.durationMs / gap - 1, 0, 2)
    }
    if (kickSpace) score += (1 - m.lowPct / 100) * 3 + 2 * fit('snap', m)
    for (const c of desired) score += fit(c, m) * 4
    if (
      search &&
      tokens.length &&
      !tokens.every((token) => item.searchable.some((word) => word.includes(token)))
    ) {
      if (!nameHit && !colorHit && !styles.includes(family)) continue
      if (named.length && !nameHit) continue
      if (desired.length && !colorHit) continue
      // An unknown term must not turn a search into an arbitrary sound.
      if (
        tokens.some(
          (token) =>
            !item.searchable.some((w) => w.includes(token)) &&
            !desired.some((c) => colors[c].match.test(token)) &&
            !instruments[family].match.test(token) &&
            !genreMatches.some(([re, keys]) => re.test(token) && keys.includes(family)),
        )
      )
        continue
    }
    list.push({ id, score })
  }
  return list.sort((a, b) => b.score - a.score).map((r) => r.id)
}

export function designSound(song: Song, role: Role, input: string, likes: Traits[] = []): Wave {
  const named = namedSounds(input)
  const [first, second] = named
  const color = requestedColors(input)[0]
  if (first && !isFamily(first)) return first
  const candidates = rankSounds(song, role, input, likes)
  const own =
    /(?:custom|original|unique|hybrid|oma\b|uusi |yhdis|kerrosta|sekoit).*(?:sound|soitin|yhdistel|sointiväri|bass|lead|chord|pad|instrument|melodi)|\b(?:hybrid|blend|combine|mix|layer|kerrosta|yhdistä|sekoita)(?=\s|$)/i.test(
      input,
    )
  const sameRole = candidates.filter((id) => instruments[soundParts(id).family].role === role)
  const base = first
    ? color
      ? colored(first, color)
      : first
    : ((own ? sameRole.find(isPatch) : undefined) ?? candidates[0])
  if (!isPatch(base)) return base
  if (own) {
    const main = soundParts(base).family
    const alt =
      second ?? sameRole.map((id) => soundParts(id).family).find((id) => isFamily(id) && main !== id)
    if (alt && isFamily(alt) && main !== alt) return combine(base, alt)
  }
  return base
}

export function soundHints(song: Song, input: string, likes: Traits[], recent?: Record<Role, Wave[]>) {
  const named = namedSounds(input)
  const pool = stylePool(input)
  return melodic.flatMap((role) => {
    const used = new Set<Foundation>()
    const heard = new Set(recent?.[role].slice(0, 2).map((w) => soundParts(w).family))
    const avoid = (id: Wave) => {
      const family = soundParts(id).family
      if (named.includes(family)) return -2
      if (likes.some((l) => l.sounds[role] === id)) return -1
      return (pool.length && !pool.includes(family) ? 2 : 0) + (heard.has(family) ? 1 : 0)
    }
    return rankSounds(song, role, input, likes)
      .sort((a, b) => avoid(a) - avoid(b))
      .filter((id) => {
        const name = soundParts(id).family
        if (used.size >= 3 || used.has(name) || instruments[name].role !== role) return false
        used.add(name)
        return true
      })
      .map((wave) => {
        const { attackMs, durationMs, centroidHz, lowPct, sidePct } = measurements[wave]
        return { role, wave, attackMs, durationMs, centroidHz, lowPct, sidePct }
      })
  })
}
