import type { Track, Wave } from '../music/score.ts'

export const techniques = [
  'lpf',
  'hpf',
  'bpf',
  'room',
  'delay',
  'pan',
  'phaser',
  'fm',
  'drive',
  'duck',
  'envelope',
  'voicing',
  'arp',
  'euclid',
  'variation',
  'swing',
  'width',
  'vibrato',
  'tremolo',
  'compressor',
  'slice',
  'slider',
  'mask',
  'gain',
  'pitch',
  'chop',
  'scope',
  'pianoroll',
] as const
export type Technique = (typeof techniques)[number]
export type SoundControl = 'lpf' | 'room' | 'delay' | 'duck' | 'envelope'
export type SourcePart = {
  role: Track
  label: string
  line: number
  sounds: string[]
  bank?: string
  wave?: Wave
  // Only provenance for the local inspector. Never feed source strings to a model.
  effects: Partial<Record<Technique, number>>
  motion: Technique[]
  settings: Partial<Record<SoundControl, number>>
  sweep?: [number, number]
}
export type Passage = {
  bars: number
  line: number
  label?: string
  // Per-source-layer intensity relative to the same part at its loudest, 0–100.
  levels: number[]
  cutoffs?: Record<number, number>
  // Residual per-bar envelopes survive the twelve-section summary.
  swells?: Record<number, number[]>
  sweeps?: Record<number, number[]>
}
export type ScoreMap = {
  timing: 'sequence' | 'layers' | 'masks' | 'loop'
  tempo?: number
  parts: SourcePart[]
  passages: Passage[]
  // Strudel cycles are mapped to whole Astraman bars. Independent lanes can
  // have different periods. The window is deliberately not labelled duration.
  cycles: number
  periods?: number[]
  simplified?: boolean
}
export interface SourceRecord {
  id: string
  title: string
  artist: string
  style: string
  license: 'CC0-1.0'
  file: string
  size: number
  sha256: string
  original: string
  source: string
  rights: string
}
export const effectNames: Record<Technique, readonly [string, string]> = {
  lpf: ['Low-pass', 'Alipäästö'],
  hpf: ['High-pass', 'Ylipäästö'],
  bpf: ['Band-pass', 'Kaistanpäästö'],
  room: ['Reverb', 'Tilakaiku'],
  delay: ['Delay', 'Viive'],
  pan: ['Pan', 'Panorointi'],
  phaser: ['Phaser', 'Phaser'],
  fm: ['FM', 'FM'],
  drive: ['Drive', 'Särö'],
  duck: ['Ducking', 'Dukkaus'],
  envelope: ['Filter envelope', 'Suodinverho'],
  voicing: ['Voicing', 'Sointuhajotus'],
  arp: ['Arpeggio', 'Arpeggio'],
  euclid: ['Euclidean rhythm', 'Euklidinen rytmi'],
  variation: ['Variation', 'Muuntelu'],
  swing: ['Timing', 'Ajoitus'],
  width: ['Doubling', 'Tuplaus'],
  vibrato: ['Vibrato', 'Vibrato'],
  tremolo: ['Tremolo', 'Tremolo'],
  compressor: ['Compression', 'Kompressio'],
  slice: ['Sample position', 'Samplen aloituskohta'],
  slider: ['Slider', 'Liukusäädin'],
  mask: ['Mask', 'Maski'],
  gain: ['Level', 'Taso'],
  pitch: ['Pitch bend', 'Säveltaivutus'],
  chop: ['Slicing', 'Pilkkominen'],
  scope: ['Scope', 'Aaltomuoto'],
  pianoroll: ['Piano roll', 'Nuottirulla'],
}

export function foundEffects(score: ScoreMap) {
  return techniques.filter((key) => score.parts.some((p) => p.effects[key]))
}
export function instrumentsOf(score: ScoreMap) {
  return [...new Set(score.parts.flatMap((p) => (p.bank ? [p.bank, ...p.sounds] : p.sounds)))]
}
