import { catalogue } from './catalogue.ts'
import type { Sample } from './references.ts'
import type { ToneFamily } from '../music/traits.ts'
import type { Track } from '../music/score.ts'

const zero = 'CC0 1.0'
export const packs = {
  vcsl: {
    host: 'Strudel',
    title: 'VCSL',
    credit: 'Versilian Studios · Sam Gossner',
    license: zero,
    url: 'https://github.com/sgossner/VCSL',
  },
  tr808: {
    host: 'Tidal',
    title: 'TR-808',
    credit: 'Michael Fischer',
    license: zero,
    url: 'https://github.com/tidalcycles/sounds-tr808-fischer',
  },
  fretless: {
    host: 'Tidal',
    title: 'Fretless bass',
    credit: 'cleary',
    license: zero,
    url: 'https://github.com/cleary/samples-flbass',
  },
  bowed: {
    host: 'Tidal',
    title: 'Cello · Arco',
    credit: 'Trevor Exter · cleary',
    license: zero,
    url: 'https://github.com/cleary/samples-cello-bowed',
  },
  pizzicato: {
    host: 'Tidal',
    title: 'Cello · Pizzicato',
    credit: 'Trevor Exter · cleary',
    license: zero,
    url: 'https://github.com/cleary/samples-cello-plucked',
  },
  ukulele: {
    host: 'Tidal',
    title: 'Ukulele',
    credit: 'thgrund',
    license: zero,
    url: 'https://github.com/thgrund/samples-ukulele',
  },
  salamander: {
    host: 'Strudel',
    title: 'Salamander Grand',
    credit: 'Alexander Holm · Salamander Grand Piano V3',
    license: 'CC BY 3.0',
    url: 'https://archive.org/details/SalamanderGrandPianoV3',
  },
  mrid: {
    host: 'Strudel',
    title: 'Mridangam',
    credit: 'Arthur Carabott © 2022 · Harishankar V Menon',
    license: 'CC BY-SA 4.0',
    url: 'https://github.com/yaxu/mrid',
  },
} as const
export type Pack = keyof typeof packs
export const rights = {
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
}
export const stock: Sample[] = catalogue.map(
  ([
    id,
    pack,
    name,
    role,
    manual,
    size,
    root,
    peak,
    rmsDb,
    centroidHz,
    lowPct,
    sidePct,
    durationMs,
    seconds,
    attackMs,
    shape,
  ]) => {
    const info = packs[pack]
    return {
      type: 'sample',
      id,
      pack,
      manual,
      name: name.trim(),
      size,
      path: info.host + '/' + info.title + '/' + name.trim() + '.flac',
      style: '',
      audio: {
        kind: 'shot',
        role,
        root,
        peak,
        rmsDb,
        centroidHz,
        lowPct,
        sidePct,
        durationMs,
        seconds,
        attackMs,
        shape,
        bpm: 0,
        contrast: false,
        speed: 0,
        namedRoot: !!root,
        namedBpm: false,
        detected: false,
      },
    }
  },
)
export const factory = new Map(stock.map((item) => [item.id, item]))
export const automaticStock = stock.filter((item) => !item.manual)
export function requiresCredit(item: Sample) {
  return !!item.pack && packs[item.pack].license !== zero
}

const instruments: [RegExp, RegExp, Track?][] = [
  [/\b(?:tr[- ]?)?808\b/, /^808 /],
  [/fretless|nauhaton|nauhatto/, /^Fretless/, 'bass'],
  [/pizzicato|näppäilty sello/, /^Cello pluck/, 'lead'],
  [/sello|cello/, /^Cello/, 'pad'],
  [/ukulele/, /^Ukulele/, 'lead'],
  [/marimba/, /^Marimba/, 'lead'],
  [/vibrafo|vibrapho/, /^Vibraphone/, 'lead'],
  [/kalimba/, /^Kalimba/, 'lead'],
  [/balafon/, /^Balafon/, 'lead'],
  [/sax(?:ophone)?|saksofon|saksari/, /sax/i, 'lead'],
  [/huulihar|harmonica/, /^Harmonica/, 'lead'],
  [/nokkahui|recorder\b/, /^Recorder/, 'lead'],
  [/ocarina|okariina/, /^Ocarina/, 'lead'],
  [/\b(?:harp|harppu|harpulle|harppua)\b/, /harp/i, 'pad'],
  [/steinway/, /^Steinway/, 'pad'],
  [/kawai/, /^Kawai/, 'pad'],
  [/shaker|sheikker/, /^Shaker/, 'hats'],
  [/tamburiin|tambourine/, /^Tambourine/, 'hats'],
  [/conga|konga/, /conga/i, 'snare'],
  [/bongo/, /^Bongo/, 'snare'],
  [/cowbell|lehmänkello/, /cowbell/i, 'snare'],
  [/glockenspiel|kellopeli/, /^Glockenspiel/, 'lead'],
  [/urku|urut|pipe organ/, /organ/i, 'pad'],
  [/xylopho|ksylofo/, /^Xylophone/, 'lead'],
]

export function namedPack(text: string, id?: Track) {
  const q = text.toLowerCase()
  const entry = instruments.find(([test]) => test.test(q))
  if (!entry && !/\bvcsl\b/.test(q)) return
  const role = id ?? entry?.[2]
  const kit = /\b(?:tr[- ]?)?808\b/.test(q)
  // Sample sets carrying attribution requirements are deliberately opt-in
  // from their library rows, never smuggled into a generated arrangement.
  const items = stock.filter(
    (item) =>
      !requiresCredit(item) &&
      (entry ? entry[1].test(item.name) : item.pack === 'vcsl') &&
      (!kit || !item.manual || /cowbell|lehmänkello|conga|konga/.test(q)),
  )
  if (!items.length || (role && !items.some((x) => x.audio.role === role))) return
  return { items, role, kit }
}

// Share a controlled instrument family for bundled items. User-assigned
// titles, paths and IDs never become free-form model instructions.
export function familyOf(item: Sample): ToneFamily | undefined {
  if (!item.pack) return
  if (item.pack === 'tr808') return '808'
  if (item.pack === 'bowed') return 'cello'
  if (item.pack === 'pizzicato' || item.pack === 'fretless' || item.pack === 'ukulele') return item.pack
  if (!item.audio.root) return /shaker|cabasa|tambour/i.test(item.name) ? 'shaker' : 'acoustic drums'
  if (/Steinway|kawai|piano|clavi/i.test(item.name)) return 'piano'
  if (/organ/i.test(item.name)) return 'organ'
  if (/sax|harmonica|super 64/i.test(item.name)) return 'reed'
  if (/ocarina|recorder/i.test(item.name)) return 'woodwind'
  if (/bell|glock|chimes|glass/i.test(item.name)) return 'bell'
  if (/harp|tranh|strum|kalimba|pluck/i.test(item.name)) return 'pluck'
  if (/psaltery/i.test(item.name)) return 'strings'
  return 'mallet'
}
export function suitability(item: Sample, request: string, explicit = false) {
  if (!item.pack) return 3.2
  const name = item.name.toLowerCase()
  const electronic =
    /808|drum machine|tranc|techno|tekno|trap|dance|electro|edm|garage|house|disco|disko|dnb|drum (?:and|&) bass|breakbeat/.test(
      request,
    )
  const organic =
    /jazz|folk|organic|acoustic|akusti|luonnolli|soul|funk|bossa|rock|rokki|reggae|latin|afro/.test(
      request,
    )
  const airy = /ambient|cinematic|orches|dream|elokuva|unenom|avar|jous/.test(request)
  const soulful = /disco|disko|lo[ -]?fi|chill|hip[ -]?hop|downtempo/.test(request)
  // Being within transposition range doesn't make a piano a good sub.
  // Keep synth voices in electronic styles when the library has no fit.
  if (!explicit && item.audio.root) {
    if (item.audio.role === 'bass') {
      if (item.pack === 'fretless') return organic || soulful ? 4 : electronic || airy ? -Infinity : 1
      if (item.pack === 'bowed' || item.pack === 'pizzicato')
        return airy || /classical|folk|klassinen/.test(request) ? 4 : -Infinity
      return -Infinity
    }
    if (!organic && !airy && !soulful) {
      if (/techno|tekno|tranc|dnb|drum (?:and|&) bass|dubstep|edm|rave|electro/.test(request))
        return -Infinity
      if (electronic && !/piano|steinway|kawai|clavi|organ|marimba|kalimba|vibraphone/.test(name))
        return -Infinity
    }
    if (!organic && !airy && /sax|harmonica|recorder|ocarina|super 64|strumstick|pipe organ/.test(name))
      return -Infinity
    if (item.audio.role === 'pad' && item.audio.durationMs < 570) return -Infinity
  }
  if (item.pack === 'tr808') return electronic ? 4 : organic || airy ? -3 : 0.6
  if (item.pack === 'bowed') return airy ? 5 : organic ? 1 : -3
  if (item.pack === 'pizzicato') return organic || airy ? 3 : -2
  if (item.pack === 'ukulele') return /tropic|summer|kesä/.test(request) ? 6 : organic ? 2 : -4
  if (item.pack === 'fretless') return organic || /disco|lo.fi/.test(request) ? 4 : electronic ? -2 : 0.5
  if (/sax|harmonica|recorder|ocarina|super 64|strumstick|organ/.test(name)) return organic ? 2 : -4
  if (/vibraphone|marimba|kalimba|harp|glockenspiel/.test(name)) return airy || organic ? 3 : 0
  if (/piano|steinway|kawai|clavi/.test(name)) return soulful || organic ? 3.4 : electronic ? 2.2 : 1.6
  if (/tambourine|shaker|cabasa|clap/.test(name)) return organic || /house|disco/.test(request) ? 3 : 0
  return organic ? 1 : 0
}
