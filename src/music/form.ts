import { clamp } from './score.ts'

export const kinds = [
  'intro',
  'groove',
  'verse',
  'build',
  'break',
  'drop',
  'chorus',
  'bridge',
  'outro',
] as const
export type Kind = (typeof kinds)[number]
export type Section = { kind: Kind; bars: number; lines?: string | null }
export const labels: Record<Kind, string> = {
  intro: 'Intro',
  groove: 'Groove',
  verse: 'Säkeistö',
  build: 'Nousu',
  break: 'Breikki',
  drop: 'Droppi',
  chorus: 'Kertsi',
  bridge: 'Väliosa',
  outro: 'Outro',
}
export const maxBars = 128
export const maxSections = 12

export function sectionAt(sections: Section[], step: number) {
  let start = 0
  for (const [index, section] of sections.entries()) {
    if (step < start + section.bars) return { index, start, section }
    start += section.bars
  }
  throw RangeError('Tahti ei kuulu sovitukseen.')
}
export const lengthOf = (sections: readonly { bars: number }[]) =>
  sections.reduce((n, s) => n + s.bars, 0)
export function describe(sections: Section[]) {
  return sections.map((s) => labels[s.kind] + ' ' + s.bars).join(' → ')
}

// Apportion whole phrases first, then any leftover bars. Keep the requested
// duration exact even for a 17-bar study or a minute at an odd tempo.
function allocate(kinds: Kind[], weights: number[], bars: number): Section[] {
  const size =
    bars % 4 === 0 && bars >= kinds.length * 4 ? 4 : bars % 2 === 0 && bars >= kinds.length * 2 ? 2 : 1
  const amounts = kinds.map(() => size)
  for (let left = bars - size * kinds.length; left > 0; left -= size) {
    let pick = 0
    for (let i = 1; i < kinds.length; i++)
      if (weights[i] / (amounts[i] + size) > weights[pick] / (amounts[pick] + size)) pick = i
    amounts[pick] += size
  }
  return kinds.map((kind, i) => ({ kind, bars: amounts[i] }))
}
// A shortened study should keep whole two- or four-bar phrases where possible.
export function phraseLengths(sections: readonly Section[], bars: number): number[] {
  if (!Number.isInteger(bars) || bars < sections.length || bars > maxBars || !sections.length)
    throw Error('Tarkista osien ja tahtien määrä.')
  return allocate(
    sections.map((s) => s.kind),
    sections.map((s) => s.bars),
    bars,
  ).map((s) => s.bars)
}
export function defaultForm(count: number, songForm = false): Section[] {
  const n = clamp(Math.round(count), 2, maxBars)
  if (n < 4) return allocate(['build', 'drop'], [1, 1], n)
  if (n < 8) return allocate(['intro', 'drop', 'outro'], [1, 2, 1], n)
  if (n < 16) return allocate(['intro', 'build', 'drop', 'outro'], [1, 1, 1.8, 1], n)
  if (songForm)
    return n >= 32
      ? allocate(
          ['intro', 'verse', 'chorus', 'verse', 'bridge', 'chorus', 'outro'],
          [1, 2, 2, 2, 1, 2, 1],
          n,
        )
      : allocate(['intro', 'verse', 'chorus', 'outro'], [1, 2, 2, 1], n)
  if (n < 24) return allocate(['intro', 'groove', 'build', 'drop', 'outro'], [1, 2, 1, 3, 1], n)
  if (n < 48)
    return allocate(['intro', 'groove', 'build', 'break', 'drop', 'outro'], [1, 2, 1, 1, 2, 1], n)
  return allocate(
    ['intro', 'groove', 'build', 'drop', 'break', 'bridge', 'build', 'drop', 'outro'],
    [1, 2, 1, 3, 2, 1, 2, 3, 1],
    n,
  )
}

const terms: Record<Kind, string> = {
  intro: 'intro|alkusoit|alustus',
  groove: 'groove|groovi|komppiosa',
  verse: 'säkeis|verse|a-osa',
  build: 'nousu|nostatus|nostato|nostatuk|build(?:[ -]?up)?|kiihdytys',
  break: 'breik|break(?:down)?|suvanto',
  drop: 'drop',
  chorus: 'kertsi|kerts|kertosä|chorus|b-osa',
  bridge: 'väliosa|välik|silta|bridge|c-osa',
  outro: 'outro|lopetus|loppusoit|häivytys',
}
const partWord = new RegExp('(?<![a-zåäö])(' + Object.values(terms).join('|') + ')[a-zåäö]*', 'gu')
const kindFor = (word: string) => kinds.find((k) => new RegExp('^(?:' + terms[k] + ')').test(word))!
export function namedSection(text: string) {
  const token = text.toLocaleLowerCase('fi').match(partWord)?.[0]
  return token ? kindFor(token) : undefined
}
const counts = [
  ['satakaksikymmentäkahdeksan', 128],
  ['kuusikymmentäneljä', 64],
  ['kolmekymmentäkaksi', 32],
  ['kolmenkymmenenkahden', 32],
  ['kuudentoista|kuusitoista', 16],
  ['kahdeksan|kahdeksaksi', 8],
  ['kuuden|kuusi', 6],
  ['neljän|neljä', 4],
  ['kolmen|kolme', 3],
  ['kahden|kaksi', 2],
  ['yhden|yksi', 1],
] as const
const unit = '(?:tah(?:ti|di|te|de|tinen)[a-zåäö]*|bars?)'
const countRe = new RegExp('(\\d{1,3})[ -]*' + unit, 'gu')
function expanded(input: string) {
  let t = input
    .trim()
    .toLocaleLowerCase('fi')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/puolentoista|puolitoista/g, '1.5')
    .replace(/puoli(?=\s*min)/g, '0.5')
  for (const [word, n] of counts)
    t = t.replace(new RegExp('(?<![a-zåäö])(?:' + word + ')(?![a-zåäö])', 'gu'), String(n))
  return t
}

export function wantsForm(text: string) {
  const t = expanded(text)
  if (/^(miten|mikä|mitä|kerro|selitä|kuinka|miksi|paljonko|what|how|explain|show)\s/.test(t))
    return false
  if (/^(kumoa|lopeta|pysäytä|ota pois|poista|laula|älä|peru|seis|stop)\b/u.test(t)) return false
  if (/^(?:drop|remove|take out) (?:the |my )?(?:bass|kick|snare|chords|lead|hats|drums)/.test(t))
    return false
  const named = t.match(partWord) || []
  if (named.length >= 2) return true
  const hasTime = /\d+(?:\.\d+)?\s*(?:min|sek|sec|s\b)|minuutin|minuutti/.test(t)
  const hasCount = [...t.matchAll(countRe)].length > 0
  const structural =
    /rakente|rakenne|sovitu|sovita|sovittais|kokonai\w* (?:biis|kappale|raid|teos)|koko (?:biis|kappale)|pidem[pä]|pitem[pä]|pitemm|pidemm|pidentä|pidennä|pitkä|pitkän|pätkä|osioita|osasta|muuttuva|kehitt[yä]|arrang|longer|full song|sekvenssi/.test(
      t,
    )
  if (named.length === 1 && kindFor(named[0]) === 'break' && !structural && !hasTime) return false
  if (named.length === 1 && kindFor(named[0]) === 'groove' && !structural && !hasCount && !hasTime)
    return false
  if (
    hasCount &&
    /(pois|tauko|looppi[an]?$|luup(p|i)|improvisoi.*välein)/.test(t) &&
    !structural &&
    !named.length
  )
    return false
  return (
    structural ||
    hasCount ||
    hasTime ||
    (named.length > 0 && /(tee|soita|rakenna|lisää|alkuun|loppuun|haluan)/.test(t)) ||
    /(?:tee|luo|rakenna|make|compose|build|create|write|play|sävel[l]?ä|kehitä|muuta|vedä|tuota|soita|saisko|haluaisin).*(biisi|biisin|kappale|kappaleen|teos|kappaletta|kokonaisuus|song\b)/.test(
      t,
    )
  )
}

export function requestedForm(input: string, bpm: number): Section[] {
  const t = expanded(input)
  const mmss = t.match(/(\d{1,2}):([0-5]\d)/)
  const minutes = t.match(/(\d+(?:\.\d+)?)\s*min/)
  const seconds = t.match(/(\d+(?:\.\d+)?)\s*(?:sek|sec|s\b)/)
  const duration = mmss
    ? Number(mmss[1]) * 60 + Number(mmss[2])
    : (minutes ? Number(minutes[1]) * 60 : /minuutin|minuutti/.test(t) ? 60 : 0) +
      Number(seconds?.[1] || 0)
  const timeBars = duration > 0 ? Math.round((duration * bpm) / 240) : 0
  const counts = [...t.matchAll(countRe)]
  const names = [...t.matchAll(partWord)].filter(
    (m) => !/(?:ilman|ei|pois)\s+$/.test(t.slice(0, m.index)),
  )
  const explicit = names.slice(0, maxSections).map((m) => {
    const short = t
      .slice(m.index + m[0].length)
      .match(/^\s*(?::|=|×|x)?\s*(\d{1,3})(?=\s*(?:$|[.,/+→]|ja\b|and\b))/)
    return { kind: kindFor(m[0]), bars: short ? clamp(Number(short[1]), 1, maxBars) : 0 }
  })
  let total = 0
  // Accept both ‘4 tahdin intro’ and ‘intro 4 tahtia’. Keep a standalone
  // leading duration separate when the rest is a list of sections.
  const after = names.length > 0 && counts.length > 0 && counts[0].index > names[0].index
  for (const m of counts) {
    const len = Number(m[1])
    const matchIndex = after
      ? names.findLastIndex((n) => n.index < m.index)
      : names.findIndex((n) => n.index > m.index)
    const n = names[matchIndex]
    const gap =
      n && (after ? t.slice(n.index + n[0].length, m.index) : t.slice(m.index + m[0].length, n.index))
    if (
      n &&
      gap !== undefined &&
      /^[\s,.:–-]*(?:pituisen|mittainen|pitkä|kestävä|of|of a|of an)?\s*$/.test(gap) &&
      !(!after && counts.length === 1 && names.length > 1 && (len >= 16 || /[:,]/.test(gap))) &&
      explicit[matchIndex]
    ) {
      explicit[matchIndex].bars = clamp(len, 1, maxBars)
    } else if (!total) total = len
  }
  const target = clamp(
    total ||
      timeBars ||
      (/kokonai|koko biisi|koko kappale/.test(t) ? 64 : /\bshort\b|lyhy/.test(t) ? 16 : 32),
    2,
    maxBars,
  )
  if (
    explicit.length >= 2 ||
    (explicit.length === 1 &&
      (explicit[0].bars || (!total && !timeBars && !/biisi|kappale|sovitu|pidem|pitem/.test(t))))
  ) {
    const fixed = lengthOf(explicit)
    const missing = explicit.filter((s) => !s.bars)
    if (missing.length) {
      const available =
        total || timeBars
          ? Math.max(missing.length, target - fixed)
          : explicit.length === 1
            ? 8
            : fixed
              ? missing.length * 4
              : target
      const amounts = allocate(
        missing.map((s) => s.kind),
        missing.map((s) => (['drop', 'groove', 'verse', 'chorus'].includes(s.kind) ? 1.8 : 1)),
        available,
      )
      missing.forEach((s, i) => (s.bars = amounts[i].bars))
    }
    if (lengthOf(explicit) > maxBars)
      return allocate(
        explicit.map((s) => s.kind),
        explicit.map((s) => s.bars),
        maxBars,
      )
    return explicit
  }
  const form = defaultForm(target, /säkeis|kerts|kertosä|laulu|verse|chorus|poppi|rokk|rock/.test(t))
  const omit = [...t.matchAll(/(?:ilman |ei )([a-zåäö-]+)/gu)]
    .map((m) => namedSection(m[1]))
    .filter(Boolean)
  const remaining = form.filter((s) => !omit.includes(s.kind))
  if (remaining.length && remaining.length < form.length)
    return allocate(
      remaining.map((s) => s.kind),
      remaining.map((s) => s.bars),
      target,
    )
  return form
}
