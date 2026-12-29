import { adaptScore } from './interpret.ts'
import { hasScore } from './scores.ts'
import {
  copy,
  clamp,
  frequency,
  isNote,
  melodic,
  tracks,
  type Song,
  type Track,
  type Wave,
} from '../music/score.ts'
import { rankSounds, namedSounds, soundHints, stylePool } from '../music/catalog.ts'
import { instruments, soundParts, type Role } from '../music/instruments.ts'
import { eventsFor } from '../music/patterns.ts'
import type { Traits } from '../music/traits.ts'
import { changeMix, liveMix } from '../music/motion.ts'
import { type Asset, type Reference, type Sample, borrowTexture } from './references.ts'
import { suitability, familyOf } from './stock.ts'
import { drumKey, drumTokens } from './articulations.ts'
import { adaptProfile } from './studies.ts'
import { words } from './analysis.ts'
import { character } from './labels.ts'
import { styleWords } from '../music/jam.ts'
import { borrowIdea } from '../music/examples.ts'
import type { Language } from '../i18n.ts'
import { textFor } from '../i18n.ts'
import type { Change } from '../music/jam.ts'

export type Palette = Partial<Record<Track, string[]>>
export const styleTag = (text: string) =>
  styleWords.find(([, re]) => re.test(text.toLowerCase()))?.[0] ??
  /ambient|garage|dub(?!step)|electro(?!nic)|jazz|folk|classical|chill|breaks/i
    .exec(text)?.[0]
    .toLowerCase()
/** Only use the previous style if the musician didn't just ask for a different one. */
export const inStyle = (request: string, previous?: string) =>
  previous && !styleTag(request) ? request + ' ' + previous : request

// Keep filenames local. Match descriptive requests against what was actually
// measured, even when the whole folder is called "01, 02, 03...".
const descriptors: [RegExp, (a: Sample['audio']) => number][] = [
  [/bright|metal|kirk|shiny|spark|heleä/, (a) => a.centroidHz / 4800],
  [/dark|deep|soft|warm|tumm|syv|pehm|lämmi/, (a) => 1 - a.centroidHz / 4300],
  [/wide|broad|stereo|leve|avar/, (a) => a.sidePct / 25],
  [/mono\b|narrow|kapea|kapee/, (a) => 1 - a.sidePct / 16],
  [/punch|tight|snap|sharp|napak|terävä|iskevä|lyövä/, (a) => 1 - a.attackMs / 64],
  [/swell|slow attack|fade in|hitaa\w* (?:alk|sytt|nouse)|pehm/, (a) => a.attackMs / 120],
  [/short|dry|staccato|lyhy|napak|kuiv/, (a) => 1 - a.durationMs / 980],
  [
    /sustain|linger|long (?:note|sound|sample|decay|pad)|soiva|pitkä\w* (?:ään|häntä|sampl|sound)/,
    (a) => a.durationMs / 2100,
  ],
  [/sub\b|heavy|weight|tukeva|matala|jytise|painava|jykev/, (a) => a.lowPct / 80],
]
const tagCache = new WeakMap<Sample, string[]>()
function tagsOf(s: Sample) {
  let names = tagCache.get(s)
  if (!names) {
    names = words(s.path)
    tagCache.set(s, names)
  }
  return names
}
export function shortlist(
  samples: Asset[],
  song: Song,
  request: string,
  recent: string[] = [],
  explicit = false,
) {
  const text = request.toLowerCase()
  const genre = styleTag(text)
  const fitting = descriptors.filter(([re]) => re.test(text))
  const wantsLoop = /\bloop(?:s|pi\w*|peja)?\b|rumpukiert/.test(text) && requestForSamples(text)
  const wantsShot = /one[ -]?shot|kertaään|yksittäi/.test(text)
  const recentSet = new Set(recent)
  const query = words(text).filter(
    (w) =>
      w.length >= 3 &&
      !['bass', 'lead', 'pad', 'kick', 'sample', 'samples', 'loop', 'snare', 'hats'].includes(w),
  )
  const notes = eventsFor(song, 0)
  const palette: Palette = {}
  const hints = []
  for (const id of tracks) {
    const hits = new Set(notes.filter((e) => e.id === id).map((e) => e.start)).size
    const wants = drumTokens(song.parts[id].pattern)
    const gap = 240000 / song.bpm / (hits || 4)
    const freqs = song.parts[id].pattern.match(/[a-g][#b]?[1-6]/gi)?.map(frequency) ?? []
    const target = freqs.reduce((sum, n) => sum + n, 0) / (freqs.length || 1)
    const scored: { sample: Sample; score: number }[] = []
    const pool = samples.filter((s): s is Sample => s.type === 'sample' && s.audio.role === id)
    const heard = new Set(pool.filter((s) => recentSet.has(s.id)).map((s) => s.id))
    const history = recent.filter((key) => heard.has(key))
    for (const sample of pool) {
      const a = sample.audio
      const loop = a.kind === 'loop'
      const tags = tagsOf(sample)
      const match = query.some((word) => tags.includes(word))
      // Avoid transposing entire melodic phrases across keys or substituting
      // an unpitched hit for a chord or bass. Manual assignments remain free.
      if (loop && (isNote(id) || !a.bpm || Math.abs(a.bpm / song.bpm - 1) > 0.105)) continue
      if ((wantsShot && loop) || (wantsLoop && !loop)) continue
      if (isNote(id) && (!a.root || !target || Math.abs(Math.log2(target / a.root)) > 1.55)) continue
      if (!loop && !isNote(id) && a.seconds > 3.5) continue
      if (!loop && a.attackMs > Math.max(120, gap * 0.87) && id !== 'pad') continue
      const fit = suitability(sample, text, explicit)
      if (!Number.isFinite(fit)) continue
      const label = styleTag(sample.style)
      const pos = history.indexOf(sample.id)
      let score =
        10 +
        fit +
        (genre && label ? (label === genre ? 7 : -5) : 0) +
        (match ? 5 : 0) -
        (pos >= 0 ? Math.max(0.5, 8 - pos * 0.7) : 0) -
        (song.parts[id].sample === sample.id ? 12 : 0)
      if (loop) score += 1 - Math.abs(a.bpm - song.bpm) / 6
      const drum = drumKey(sample)
      if (drum && !wants.has(drum)) score -= 5
      if (isNote(id) && a.root) score -= Math.abs(Math.log2(target / a.root)) * 1.6
      if (id === 'pad') score += Math.min(1.7, a.seconds) + Math.min(1.5, a.sidePct / 16)
      else if (!loop) score -= clamp(a.durationMs / gap - 1, 0, 3)
      for (const [, fit] of fitting) score += 4 * clamp(fit(a), 0, 1)
      if (id === 'hats' && a.centroidHz < 950) score -= 4
      if (id === 'kick' && a.lowPct < 12) score -= 4
      if (id === 'kick' && sample.pack === 'tr808') {
        // A tight tail still needs weight. Leave space for the next bass
        // attack unless a longer kick was specifically requested.
        const tail = /boomy|long|pitkä|sub\b|trap/.test(text)
          ? 1.05
          : /short|tight|lyhy|napak/.test(text)
            ? 0.15
            : song.parts.bass.enabled
              ? 0.38
              : 0.62
        score +=
          a.lowPct / 100 -
          2 * Math.min(1.75, Math.abs(Math.log2(Math.max(1, a.durationMs) / (gap * tail))))
      }
      scored.push({ sample, score })
    }
    const best = scored
      .sort((a, b) => b.score - a.score || a.sample.id.localeCompare(b.sample.id))
      .slice(0, 2)
    if (!best.length) continue
    palette[id] = best.map(({ sample }) => sample.id)
    for (const [i, { sample }] of best.entries()) {
      const { kind, bpm, centroidHz, lowPct, attackMs, sidePct, durationMs, root } = sample.audio
      if (kind === 'song') continue
      hints.push({
        role: id,
        slot: i + 1,
        family: familyOf(sample),
        kind,
        bpm,
        centroidHz,
        lowPct,
        attackMs,
        sidePct,
        durationMs,
        root,
      })
    }
  }
  return { palette, hints }
}
export function closestReferences(items: Reference[], song: Song, text: string, turn: number) {
  const style = styleTag(text)
  const query = words(text).filter((w) => w.length >= 4)
  const fitting = descriptors.filter(([re]) => re.test(text.toLowerCase()))
  const matches = (x: Reference) => {
    if (!query.length) return 0
    const terms = character(x).flat().join(' ')
    return query.some((w) => terms.includes(w)) ? 13 : 0
  }
  const priority = (x: Reference) =>
    (style && styleTag(x.style) === style ? 35 : 0) +
    matches(x) +
    (x.audio ? fitting.reduce((s, [, fit]) => s + clamp(fit(x.audio!), 0, 1) * 5, 0) : 0) +
    (x.type !== 'original' ? 11 : 0) -
    Math.min(30, Math.abs((x.bpm || song.bpm) - song.bpm) * 0.56)
  const list = items.map((x) => ({ x, score: priority(x) })).sort((a, b) => b.score - a.score)
  const near = list
    .slice(0, 4)
    .filter(({ score }) => list[0].score - score < 12)
    .map(({ x }) => x)
  if (near.length) near.unshift(...near.splice(turn % near.length))
  return near
}
export function referenceChange(song: Song, ref: Reference, turn: number, lang: Language): Change {
  const t = textFor(lang)
  if (hasScore(ref)) return adaptScore(song, ref, lang)
  if (ref.profile) return { ...adaptProfile(song, ref.profile, turn, lang), studyId: ref.id }
  const idea = ref.idea && borrowIdea(song, ref.idea, turn, lang)
  const next = borrowTexture(idea?.song ?? song, ref)
  if (ref.audio) {
    const spaces = next.fx!
    const tone =
      spaces.filter > 0.68
        ? t('a brighter filter', 'kirkkaamman suotimen')
        : t('a softer top end', 'pehmeämmän yläpään')
    return {
      song: next,
      reply: t(
        'I’ll take the recording’s pulse and width as a guide for the arpeggio and space, with ' +
          tone +
          '.',
        'Säädän murtosointua ja tilaa äänitteen sykkeen ja leveyden mukaan. Valitsen ' + tone + '.',
      ),
    }
  }
  return {
    song: next,
    reply:
      idea?.reply
        .replace('from a starred pattern', 'from the library')
        .replace('tähdittämästäsi kuviosta', 'kirjastosta') ??
      t(
        'I’ll borrow the way the effects sit around the chords.',
        'Poimin kirjastosta sointujen ympärille tilaa ja kaikua.',
      ),
  }
}
export function fromSample(song: Song, id: Track, sample?: string): Song {
  const next = copy(song),
    part = next.parts[id]
  if (sample) {
    part.sample = sample
    part.enabled = true
    if (!part.gain) part.gain = id === 'kick' ? 0.84 : id === 'bass' ? 0.69 : 0.45
  } else delete part.sample
  return next
}
export function requestForSamples(text: string) {
  return /(?:sampl|sämpl|kirjaston (?:ääni|sound|loop)|library sound|my (?:sound|loop)|omi[as]\w* (?:ääni|sound|loop)|omat (?:ään|sound|loop))/i.test(
    text,
  )
}
export function roleIn(text: string): Track | undefined {
  const t = text.toLowerCase()
  if (/kick|bass?ari|bassor|bass drum|potku/.test(t)) return 'kick'
  if (/virve|snare|clap|taput|percus/.test(t)) return 'snare'
  if (/\bhi[ -]?hat|\bhat(?:s?\b|[utio])|shaker|pelti|hattu/.test(t)) return 'hats'
  if (/bass|subb/.test(t)) return 'bass'
  if (/padi|pad\b|chord|soin[tn]|matto/.test(t)) return 'pad'
  if (/lead|liidi|melod/.test(t)) return 'lead'
}

export class Musician {
  private used: string[] = []
  private phrase = 0
  private choices: Record<Role, Wave[]> = { bass: [], lead: [], pad: [] }
  hints(song: Song, text: string, likes: Traits[]) {
    return soundHints(song, text, likes, this.choices)
  }
  palette(assets: Asset[], song: Song, text: string) {
    return shortlist(assets, song, text, this.used)
  }
  remember(song: Song) {
    for (const id of tracks) {
      const p = song.parts[id]
      if (!p.enabled) continue
      if (p.sample) this.used = [p.sample, ...this.used.filter((s) => s !== p.sample)].slice(0, 72)
      if (isNote(id) && p.wave)
        this.choices[id] = [p.wave, ...this.choices[id].filter((w) => w !== p.wave)].slice(0, 8)
    }
  }
  playSamples(song: Song, assets: Asset[], text: string, role?: Track, all = false, force = false) {
    const { palette } = shortlist(assets, song, text, this.used, force)
    const next = copy(song)
    const roles = tracks.filter(
      (id) => (!role || id === role) && (role || next.parts[id].enabled) && palette[id]?.length,
    )
    const offset = this.phrase % Math.max(1, roles.length)
    let count = 0
    for (const id of [...roles.slice(offset), ...roles.slice(0, offset)]) {
      const part = next.parts[id]
      const first = palette[id]![0]
      if (!force && (part.sample === first || this.used.slice(0, 4).includes(first))) continue
      part.sample = first
      part.enabled = true
      if (!part.gain) part.gain = 0.54
      count++
      if (!all && count >= (role ? 1 : 2)) break
    }
    return { song: next, count }
  }
  fresh(song: Song, id: Role, text: string, likes: Traits[]) {
    const last = this.choices[id]
    const current = song.parts[id].wave
    const used = new Set(
      [current, ...last.slice(0, 2)].filter((x) => x != null).map((w) => soundParts(w).family),
    )
    const named = namedSounds(text)
    const all = rankSounds(song, id, text, likes).filter(
      (x) => instruments[soundParts(x).family].role === id,
    )
    const families = [...new Set(all.map((w) => soundParts(w).family))]
    const pool = stylePool(text)
    const matching = families.filter((f) => pool.includes(f))
    const preferred = matching.length ? matching : families.slice(0, 4)
    const best =
      families.find((f) => named.includes(f)) ??
      preferred.find((f) => !used.has(f)) ??
      preferred.find((f) => !last.slice(0, 1).some((w) => soundParts(w).family === f)) ??
      preferred[0]
    const group = all.filter((w) => soundParts(w).family === best && !last.includes(w))
    return group.length ? group[this.phrase % Math.min(group.length, 3)] : all[0]
  }
  revoice(song: Song, assets: Asset[], text: string, likes: Traits[]) {
    this.phrase++
    const next = copy(song)
    for (const id of melodic) {
      if (!next.parts[id].enabled) continue
      delete next.parts[id].sample
      next.parts[id].wave = this.fresh(next, id, text, likes)
    }
    const result = assets.length ? this.playSamples(next, assets, text).song : next
    this.remember(result)
    return result
  }
  arrange(song: Song, assets: Asset[], text: string, likes: Traits[], big: boolean) {
    const next = copy(song)
    this.phrase++
    const request = text.toLowerCase()
    const restrained =
      /solo|only|just |vain |pelkk|minimal|harva|no (?:bass|drum|lead)|without|ilman|jätä pois|riisu/.test(
        request,
      )
    if (big && !restrained) {
      next.fx ??= liveMix()
      for (const [index, id] of melodic.entries()) {
        const p = next.parts[id]
        if (!p.enabled) {
          p.enabled = true
          p.gain = [0.69, 0.39, 0.31][index]
        }
        p.duck ??= [0.42, 0.51, 0.29][index]
        p.room = Math.max(p.room, id === 'bass' ? 0 : 0.26)
        p.delay = Math.max(p.delay, [0, 0.09, 0.26][index])
        if (!p.sample) p.wave = this.fresh(next, id, text, likes)
      }
    }
    let result = next
    if (assets.length && !restrained && !namedSounds(request).length) {
      result = this.playSamples(next, assets, text, undefined, false).song
    }
    this.remember(result)
    return changeMix(result, text) ?? result
  }
  vary(song: Song, assets: Asset[], text: string, likes: Traits[]) {
    const shift = melodic[this.phrase++ % melodic.length]
    const next = copy(song)
    if (next.parts[shift].enabled) {
      delete next.parts[shift].sample
      next.parts[shift].wave = this.fresh(next, shift, text, likes)
    }
    const result = assets.length ? this.playSamples(next, assets, text, undefined, false).song : next
    this.remember(result)
    return result
  }
}
