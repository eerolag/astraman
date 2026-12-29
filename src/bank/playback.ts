import { acidInput } from '../music/envelope.ts'
import { clipFor } from './cache.ts'
import { recordingFor } from './articulations.ts'
import type { EventNote } from '../music/patterns.ts'
import { clamp, isNote, type Part, type Track } from '../music/score.ts'

export function trigger(
  ctx: BaseAudioContext,
  dest: AudioNode,
  id: Track,
  p: Part,
  t: number,
  bar: number,
  seconds: number,
  note?: EventNote,
) {
  const key = p.sample && note ? recordingFor(p.sample, p.pattern, note.sound, note.hz) : p.sample
  const clip = clipFor(key) ?? clipFor(p.sample)
  if (!clip) return false
  const {
    buffer,
    item: { audio },
  } = clip
  const loop = audio.kind === 'loop'
  // Loop sources are scheduled once per bar by the common live/export clock.
  if (loop === !!note) return loop
  const src = ctx.createBufferSource(),
    gain = ctx.createGain()
  src.buffer = buffer
  src.connect(gain)
  if (p.acidenv) gain.connect(acidInput(ctx, dest, p, t, note ? note.length * seconds : seconds))
  else if (p.lpf) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = p.lpf
    filter.Q.value = 0.6
    gain.connect(filter).connect(dest)
  } else gain.connect(dest)
  let length: number,
    offset = 0
  if (loop) {
    const beats = Math.max(1, Math.round(((audio.bpm || 120) * buffer.duration) / 60))
    src.loop = true
    src.playbackRate.value = clamp((4 * buffer.duration) / (seconds * beats), 0.25, 4)
    offset = (((bar * 4) % beats) * buffer.duration) / beats
    length = seconds
  } else {
    const rate = note!.hz && audio.root ? clamp(note!.hz / audio.root, 0.125, 8) : 1
    src.playbackRate.value = rate
    const gate = isNote(id)
      ? note!.length * seconds + (id === 'pad' ? 0.38 : 0.095)
      : id === 'kick'
        ? 0.58
        : 1.75
    length = Math.min(buffer.duration / rate, gate)
  }
  const peak = Math.max(audio.peak, 0.005)
  const peakTarget = { kick: 0.93, snare: 0.72, hats: 0.47, bass: 0.58, pad: 0.25, lead: 0.4 }[id]
  const rmsTarget = { kick: 0.33, snare: 0.22, hats: 0.135, bass: 0.23, pad: 0.082, lead: 0.116 }[id]
  const accent = clip.item.pack === 'tr808' && note?.sound === 'oh' ? 0.72 : 1
  const amp =
    Math.min(peakTarget / peak, rmsTarget / 10 ** (audio.rmsDb / 20), 6) * (loop ? 0.82 : accent)
  const fadeIn = Math.min(length / 5, loop ? 0.0015 : isNote(id) ? 0.002 : 0.00045)
  const fadeOut = Math.min(
    length * 0.4,
    loop ? 0.0015 : id === 'pad' ? 0.21 : isNote(id) ? 0.065 : 0.008,
  )
  gain.gain
    .setValueAtTime(0, t)
    .linearRampToValueAtTime(amp, t + fadeIn)
    .setValueAtTime(amp, t + length - fadeOut)
    .linearRampToValueAtTime(0, t + length)
  src.start(t, offset)
  src.stop(t + length + 0.002)
  return true
}
