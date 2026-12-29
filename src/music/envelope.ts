import type { Part } from './score.ts'

// Per-note resonant sweep. A shared track filter would cut off the tails
// of earlier notes, most noticeably on chords and short answering phrases.
export function acidInput(ctx: BaseAudioContext, dest: AudioNode, p: Part, t: number, length: number) {
  const depth = p.acidenv ?? 0
  if (!depth) return dest
  const f = ctx.createBiquadFilter()
  f.type = 'lowpass'
  const low = Math.min(p.lpf || 540, ctx.sampleRate * 0.36)
  const high = Math.min(ctx.sampleRate * 0.45, low * 2 ** (depth * 4.5))
  f.Q.value = 0.75 + depth * 4.2
  f.frequency
    .setValueAtTime(low, t)
    .exponentialRampToValueAtTime(high, t + 0.006)
    .exponentialRampToValueAtTime(low, t + Math.max(0.05, Math.min(length * 0.94, 0.08 + depth * 0.32)))
  f.connect(dest)
  return f
}
