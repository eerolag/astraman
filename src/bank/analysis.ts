import type { Track } from '../music/score.ts'
import { clamp, round } from '../music/numbers.ts'
import { features, rate } from '../music/spectrum.ts'

export const roles: [Track, RegExp][] = [
  ['kick', /^(?:kicks?|bassdrums?|bd|kik|potku|bassorumpu|kickdrums?)$/],
  [
    'snare',
    /^(?:snares?|snr?|sd|claps?|cp|rims?(?:shots?)?|toms?|cowbells?|percs?|percussion|bongos?|virveli|taputus)$/,
  ],
  [
    'hats',
    /^(?:hats?|(?:hi|high)hats?|hh|oh|ch|crashes|crash|rides?|cymbals?|tamb(?:ourine)?s?|shakers?|tops?|hiha[ct]s?|pellit)$/,
  ],
  ['bass', /^(?:basses|basso?|subs?(?:bass)?|reese|lowend|808s?)$/],
  [
    'pad',
    /^(?:pads?|chords?|keys?|pianos?|e?piano|strings?|textures?|choirs?|organs?|atmo(?:spheres?)?|drones?|plucks?chord|beds?|soinnut|jouset)$/,
  ],
  [
    'lead',
    /^(?:leads?|synths?|plucks?|flutes?|bells?|vox|vocal?s?|guitars?|arps?|mallets?|brass|melod(?:y|ia)|fx|stab[s]?)$/,
  ],
]
export function words(name: string) {
  return name
    .replace(/\.[a-z0-9]{1,10}$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/bass[\s_-]+drum/g, 'bassdrum')
    .replace(/hi[\s_-]+hat/g, 'hihat')
    .split(/[^a-z0-9#äöå]+/)
    .filter(Boolean)
}
export function namedRole(path: string) {
  let bass808 = false
  for (const piece of path.split('/').reverse()) {
    const row = words(piece).map((w) => (w === '808' ? w : w.replace(/\d+$/, '')))
    bass808 ||= row.includes('808')
    for (const [id, re] of roles) if (row.some((w) => w !== '808' && re.test(w))) return id
  }
  if (bass808) return 'bass'
}
export function namedTempo(path: string) {
  const match = /(?:^|[^0-9a-z])(?:(\d{2,3})[\s_-]*bpm|bpm[\s_-]*(\d{2,3}))(?!\d)/i.exec(path)
  const bpm = Number(match?.[1] || match?.[2])
  return bpm >= 45 && bpm <= 240 ? bpm : 0
}
export function pitchName(hz: number) {
  if (!hz) return ''
  const midi = Math.round(69 + 12 * Math.log2(hz / 440))
  return (
    ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][midi % 12] +
    (Math.floor(midi / 12) - 1)
  )
}
export function namedPitch(name: string) {
  const match = /(?:^|[^a-z0-9])([a-g])([#b]?)([0-8])(?=$|[^a-z0-9])/i.exec(name)
  if (!match) return 0
  const n = 'c d ef g a b'.indexOf(match[1].toLowerCase()) + (match[2] === '#' ? 1 : match[2] ? -1 : 0)
  return 440 * 2 ** ((n - 9 + 12 * (Number(match[3]) - 4)) / 12)
}

// Work on one short, energetic section after the initial transient. A normalized
// difference curve rejects noise. Interpolate the first convincing minimum so
// the measured tuning can be used directly, including slightly detuned samples.
export function fundamental(left: Float32Array, right: Float32Array) {
  const n = Math.min(3600, Math.floor(left.length / 2))
  if (n < 240) return 0
  let best = -1,
    start = 0
  const width = Math.min(n * 2, 2400)
  for (let i = 0; i < Math.min(rate * 2, left.length - width + 1); i += 600) {
    let energy = 0
    for (let j = i; j < i + width; j += 4) energy += left[j] ** 2 + right[j] ** 2
    if (energy > best) {
      best = energy
      start = i
    }
  }
  start = clamp(start + Math.min(width >> 1, 960), 0, left.length - n * 2)
  const x = new Float32Array(n)
  let mean = 0
  for (let i = 0; i < n; i++) {
    const j = start + i * 2
    x[i] = (left[j] + left[j + 1] + right[j] + right[j + 1]) / 4
    mean += x[i]
  }
  for (let i = 0; i < n; i++) x[i] -= mean / n
  const max = Math.min(440, Math.floor(n / 3))
  const diff = new Float64Array(max + 1)
  let sum = 0
  for (let lag = 1; lag <= max; lag++) {
    let d = 0
    for (let j = 0; j < n - max; j += 2) d += (x[j] - x[j + lag]) ** 2
    sum += d
    diff[lag] = sum ? (lag * d) / sum : 1
  }
  for (let i = 4; i < max; i++) {
    const a = diff[i - 1],
      b = diff[i],
      c = diff[i + 1]
    if (b < 0.16 && b <= a && b < c) {
      const offset = clamp((0.5 * (a - c)) / (a - 2 * b + c), -0.5, 0.5)
      // A wider span gives much better precision in the top octaves.
      let period = i + offset
      const multiple = Math.min(8, Math.floor((max - 3) / period))
      if (multiple >= 2) {
        const center = Math.round(period * multiple)
        let valley = center
        for (let j = center - 2; j <= center + 2; j++) if (diff[j] < diff[valley]) valley = j
        const l = diff[valley - 1],
          m = diff[valley],
          r = diff[valley + 1]
        if (m < 0.2 && l + r > 2 * m)
          period = (valley + clamp((0.5 * (l - r)) / (l - 2 * m + r), -0.5, 0.5)) / multiple
      }
      return round(rate / 2 / period)
    }
  }
  return 0
}

// Positive changes in 5 ms RMS envelopes give a coarse onset curve. Scores
// reward repeated beats at several multiples without retaining any waveform.
function rhythm(left: Float32Array, right: Float32Array) {
  const hop = rate / 200
  const env = new Float32Array(Math.floor(left.length / hop))
  let smooth = 0,
    max = 0,
    energy = 0
  const sections: number[] = []
  for (let i = 0; i < env.length; i++) {
    let x = 0
    for (let j = i * hop; j < (i + 1) * hop; j += 3) x += left[j] ** 2 + right[j] ** 2
    x = Math.sqrt(x)
    energy += x
    if ((i + 1) % 400 === 0) {
      sections.push(energy)
      energy = 0
    }
    env[i] = Math.max(0, x - smooth)
    smooth += 0.28 * (x - smooth)
    max = Math.max(max, env[i])
  }
  const peaks: number[] = []
  for (let i = 0; i < env.length; i++) {
    if (
      env[i] > max * 0.125 &&
      env[i] >= (env[i - 1] ?? 0) &&
      env[i] > (env[i + 1] ?? 0) &&
      i - (peaks.at(-1) ?? -50) > 12
    )
      peaks.push(i)
  }
  const corr = (lag: number) => {
    let dot = 0,
      left = 0,
      right = 0
    for (let i = lag; i < env.length; i++) {
      dot += env[i] * env[i - lag]
      left += env[i] ** 2
      right += env[i - lag] ** 2
    }
    return dot / (Math.sqrt(left * right) + 1e-8)
  }
  let bpm = 0,
    confidence = 0.18
  if (peaks.length >= 3)
    for (let lag = 60; lag <= 200; lag++) {
      if (lag > env.length * 0.54) break
      const score =
        (corr(lag) + 0.32 * corr(lag * 2) + 0.18 * corr(lag * 3)) * (1 - 0.0017 * Math.abs(lag - 100))
      if (score > confidence) {
        confidence = score
        bpm = Math.round(12000 / lag)
      }
    }
  const ordered = sections.sort((a, b) => a - b)
  const contrast =
    ordered.length >= 4 &&
    ordered[Math.floor(ordered.length * 0.2)] < ordered[Math.floor(ordered.length * 0.8)] * 0.73
  return {
    bpm,
    contrast,
    onsets: peaks.length,
    // A single short shot has no reliable rhythmic subdivision.
    speed: peaks.length < 2 ? 0 : clamp(round((peaks.length * 200) / Math.max(1, env.length)), 0, 20),
  }
}

export type Analysis = ReturnType<typeof analyzeAudio>
export function analyzeAudio(
  path: string,
  left: Float32Array,
  right: Float32Array,
  seconds = left.length / rate,
  reference = false,
) {
  if (seconds < 0.005 || left.length !== right.length) throw Error('Empty sound')
  const m = features(left, right)
  if (!m.peak || !Number.isFinite(m.rmsDb + m.centroidHz)) throw Error('Empty sound')
  const hint = namedRole(path)
  const tokens = words(path)
  const grid = rhythm(left, right)
  const named = namedTempo(path)
  const loop = tokens.some((w) => /^(?:loops?|grooves?|beats?|breaks?|riffs?)$/.test(w))
  const shot = tokens.some((w) => /^(?:oneshots?|shots?|hits?)$/.test(w))
  const song = tokens.some((w) =>
    /^(?:songs?|biisit?|references?|tracks?|masters?|mixdowns?|kappaleet)$/.test(w),
  )
  const isReference = reference || seconds > 32 || (seconds > 8 && song && !loop)
  // Prefer tagged tempo, then the best repeating pulse. A loop ending exactly
  // on a bar boundary gives a more precise estimate than a rounded onset lag.
  let bpm = named || grid.bpm
  const lengthTempo =
    [1, 2, 4, 8, 16, 32, 64, 128]
      .map((beats) => (60 * beats) / seconds)
      .filter((n) => n >= 50 && n <= 205)
      .sort((a, b) => Math.abs(a - (bpm || 118)) - Math.abs(b - (bpm || 118)))[0] ?? 0
  const aligned = Math.abs(lengthTempo - (bpm || 118)) < 3
  const inName = namedPitch(path.split('/').pop()!)
  // Vibrato, beating and tremolo can be very periodic within a single note.
  // Honor note labels unless the pack also explicitly labels a loop/tempo.
  const measured = !isReference && !loop && !inName ? fundamental(left, right) : 0
  const tonalShot = inName || (measured && (hint === 'bass' || hint === 'lead' || hint === 'pad'))
  const isLoop =
    !isReference &&
    !shot &&
    seconds >= 0.4 &&
    !!(
      loop ||
      (named && grid.onsets >= 3) ||
      (!tonalShot && grid.bpm && aligned && grid.onsets >= 4 && seconds > 1.3)
    )
  if (isLoop && !named && (aligned || !bpm)) bpm = Math.round(lengthTempo)
  if (!isLoop && !isReference) bpm = 0
  const pitch = isLoop ? 0 : inName || measured
  const role: Track =
    hint ??
    (m.lowPct >= 60 && seconds < 0.82 && (m.attackMs <= 28 || !pitch)
      ? 'kick'
      : m.lowPct >= 47 || (pitch && pitch < 140)
        ? 'bass'
        : m.centroidHz > 4000 && !pitch
          ? 'hats'
          : !pitch && seconds < 0.95
            ? 'snare'
            : (m.attackMs > 85 || seconds >= 1.8) && !isLoop
              ? 'pad'
              : !pitch && isLoop
                ? 'hats'
                : 'lead')
  const kind: 'song' | 'loop' | 'shot' = isReference ? 'song' : isLoop ? 'loop' : 'shot'
  const root = kind === 'shot' && ['lead', 'pad', 'bass'].includes(role) ? round(pitch) : 0
  return {
    ...m,
    seconds: Math.max(0.005, Math.round(seconds * 1000) / 1000),
    role,
    kind,
    bpm,
    root,
    namedRoot: !!inName,
    namedBpm: !!named,
    detected: !hint,
    contrast: grid.contrast,
    speed: grid.speed,
    // Small navigational overview. No image needs to be sent to a model.
    shape: Array.from({ length: 44 }, (_, i) => {
      const start = Math.floor((left.length * i) / 44),
        end = Math.floor((left.length * (i + 1)) / 44)
      let peak = 0
      for (let j = start; j < end; j++) peak = Math.max(peak, Math.abs(left[j]), Math.abs(right[j]))
      return clamp(Math.round(100 * Math.sqrt(peak / m.peak)), 0, 100)
    }),
  }
}
