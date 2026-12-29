import type { ScoreMap, SourceRecord } from './score-map.ts'
import type { Pack } from './stock.ts'
import type { ProfileHint } from '../music/traits.ts'
import { copy, clamp, startSong, type Song, type Track, tracks } from '../music/score.ts'
import { parseCode } from '../music/patterns.ts'
import { traits, type Traits } from '../music/traits.ts'
import { study } from '../music/examples.ts'
import type { Version } from '../library.ts'
import { namedRole, namedTempo, type Analysis } from './analysis.ts'
import { originals } from './editions.ts'
import { styleWords } from '../music/jam.ts'
import { liveMix } from '../music/motion.ts'

type FileInfo = { id: string; name: string; path: string; style: string; size: number }
export type Sample = FileInfo & { type: 'sample'; audio: Analysis; pack?: Pack; manual?: boolean }
export type Reference = FileInfo & {
  type: 'original' | 'code' | 'audio' | 'study' | 'score'
  score?: ScoreMap
  storedCode?: boolean
  record?: SourceRecord
  credit?: string
  source?: string
  profile?: ProfileHint
  printedBars?: number
  audio?: Analysis
  idea?: Traits
  version?: Version
  fx: string[]
  bpm: number
}
export type Asset = Sample | Reference
export function fileInfo(path: string, id: string, size: number): FileInfo {
  const name = path
    .split('/')
    .pop()!
    .replace(/\.[^.]+$/, '')
  const style =
    styleWords.find(([, match]) => match.test(path.toLowerCase()))?.[0] ??
    /ambient|garage|dub(?!step)|electro(?!nic)|jazz|folk|classical|chill/i
      .exec(path)?.[0]
      .toLowerCase() ??
    ''
  return { id, name, path, style, size }
}
export function audioItem(path: string, id: string, size: number, audio: Analysis): Asset {
  const info = fileInfo(path, id, size)
  if (audio.kind !== 'song') return { ...info, type: 'sample', audio }
  return { ...info, type: 'audio', audio, fx: [], bpm: audio.bpm }
}
function scoreEffects(song: Song) {
  return (['room', 'delay', 'duck', 'lpf'] as const).filter((k) =>
    tracks.some((t) => song.parts[t].enabled && song.parts[t][k]),
  )
}
export function editionRefs(): Reference[] {
  return originals.map((version, i) => ({
    type: 'original',
    name: version.title,
    style: version.style!,
    bpm: version.song.bpm,
    path: '',
    id: 'edition-' + i,
    version,
    size: 0,
    fx: scoreEffects(version.song),
    get idea() {
      return study(version)
    },
  }))
}
const codeFx =
  /\.(room|delay|duck|lpf|hpf|bpf|phaser|chorus|distort|crush|vowel|shape|fm|jux|every|sometimes|degrade|slow|fast|euclid)\s*\(/gi
const calls = /\b(s|sound|note|n|chord)\s*\(\s*["'\x60]([^"'\x60]{1,512})["'\x60]\s*\)/gi
// A bounded read-only pass for Strudel outside the editable subset. Don't
// import JS, follow sample URLs, execute expressions or retain source code.
export function readReference(path: string, id: string, source: string): Reference | undefined {
  if (source.length > 131072) return
  const body = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ')
  const info = fileInfo(path, id, source.length)
  if (/^\s*(?:kick|snare|hats|pad|lead|bass)\s*:/m.test(body) && source.length <= 4000) {
    try {
      const song = parseCode(source, startSong)
      if (!tracks.some((t) => song.parts[t].enabled && song.parts[t].gain)) return
      // An imported score can't reach into an existing local sample library.
      for (const id of tracks) delete song.parts[id].sample
      const version = { title: info.name.slice(0, 40), song }
      return {
        ...info,
        type: 'code',
        idea: study(version),
        version,
        fx: scoreEffects(song),
        bpm: song.bpm,
      }
    } catch {
      /* Extract musical features below. */
    }
  }
  const clips = [...body.matchAll(calls)].slice(0, 128)
  if (!clips.length) return
  const tempo = /\bset(cpm|cps)\s*\(\s*([0-9.]+)(?:\s*\/\s*([0-9.]+))?/i.exec(body)
  const tempoHint = tempo
    ? Math.round(
        (Number(tempo[2]) * (tempo[1].toLowerCase() === 'cpm' ? 4 : 240)) / (Number(tempo[3]) || 1),
      )
    : 0
  const bpm = tempoHint >= 50 && tempoHint <= 200 ? tempoHint : namedTempo(path) || 120
  const count: Record<Track, number> = { kick: 0, snare: 0, hats: 0, bass: 0, pad: 0, lead: 0 }
  let width = 0,
    stagger = 0,
    pulses = 0
  for (const token of clips) {
    const type = token[1].toLowerCase(),
      value = token[2].toLowerCase()
    const melodic = ['note', 'n', 'chord'].includes(type)
    // .s("...") on a pitched line is a sound choice, not another onset.
    if (!melodic && body[token.index! - 1] === '.') continue
    const voices = Math.max(
      1,
      ...(value.match(/\[[^[]*?\]/g) ?? [value]).map((item) => item.split(',').length),
    )
    const register = value.match(/[a-g][b#]?[0-8]\b/g) ?? []
    if (
      melodic &&
      !register.length &&
      !/(?:^|[\s[<,])-?\d+/.test(value) &&
      !(type === 'chord' && /[a-g](?:#|b)?(?:m|maj|dim|7|\b)/i.test(value))
    )
      continue
    const low =
      register.length && register.filter((n) => Number(n.at(-1)) < 3).length > register.length / 2
    const role = low ? 'bass' : voices > 1 || type === 'chord' ? 'pad' : 'lead'
    const notes = [...value.matchAll(/([a-z][a-z0-9_#-]*|-?\d+|~)(?:[:!]\d+)?(?:\*(\d{1,2}))?/g)]
    for (const [i, n] of notes.entries()) {
      if (n[1] === '~') continue
      const part = melodic ? role : namedRole(n[1])
      if (!part) continue
      if (part === 'pad') width = Math.max(width, voices)
      count[part] += (Number(n[2]) || 1) / (part === 'pad' ? voices : 1)
      pulses++
      if (i % 2 && notes.length >= 8) stagger++
    }
  }
  if (!pulses) return
  const fx = [...new Set(Array.from(body.matchAll(codeFx), (m) => m[1].toLowerCase()))]
  const bounded = (n: number) => Math.min(96, Math.round(n * 10) / 10)
  const idea = traits.parse({
    bpm: clamp(bpm, 50, 200),
    kick: !count.kick ? 'none' : count.kick === 4 ? 'straight' : 'broken',
    hatsPerBar: bounded(count.hats),
    snarePerBar: bounded(count.snare),
    bassPerBar: bounded(count.bass),
    bassBetweenKicksPct: null,
    chords: !count.pad ? 'none' : count.pad > 2 ? 'stabs' : 'held',
    chordVoices: Math.min(width, 96),
    leadPerBar: bounded(count.lead),
    offbeatPct: Math.round((100 * stagger) / pulses),
    duckPct: clamp(Math.round(Number(/\.duck\(\s*([\d.]+)/.exec(body)?.[1] ?? 0) * 100) || 0, 0, 100),
    contrasts: /\b(?:arrange|cat|slowcat|seq|stack|every)\s*\(/.test(body),
    breakBeforeDrop: false,
    sounds: {},
  })
  return { ...info, type: 'code', idea, fx, bpm: idea.bpm }
}

// Use high-level production cues from recordings. No source separation,
// pitch sequences or replay claims are needed to vary texture, density & tone.
export function borrowTexture(current: Song, reference: Reference) {
  const song = copy(current)
  const fx = (song.fx ??= liveMix())
  const a = reference.audio
  if (a) {
    fx.bed = clamp(0.42 + a.sidePct / 95 + (a.contrast ? 0.08 : 0), 0.35, 0.86)
    fx.arp = clamp(0.12 + a.speed * 0.06, 0.13, 0.68)
    fx.filter = clamp(0.38 + a.centroidHz / 5500, 0.44, 0.96)
    fx.space = clamp(0.24 + a.sidePct / 70, 0.24, 0.8)
    fx.drive = clamp(0.12 + a.lowPct / 135, 0.12, 0.58)
    fx.echo = a.contrast ? 0.43 : 0.27
  } else {
    if (reference.fx.includes('room')) fx.space = 0.64
    if (reference.fx.includes('delay')) fx.echo = 0.55
    if (reference.fx.includes('distort') || reference.fx.includes('crush')) fx.drive = 0.51
    if (reference.fx.includes('lpf')) fx.filter = 0.65
    if (reference.idea?.chords === 'held') fx.bed = 0.72
    if ((reference.idea?.leadPerBar ?? 0) > 5) fx.arp = 0.44
  }
  for (const key of fx.pins) if (current.fx) fx[key] = current.fx[key]
  return song
}
