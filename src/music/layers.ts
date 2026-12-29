import type { EventNote } from './patterns.ts'
import type { Song } from './score.ts'
import { knobs, motion, neutral, type Knob, type Mix } from './motion.ts'

function gain(ctx: BaseAudioContext, volume: number, dest: AudioNode) {
  const node = ctx.createGain()
  node.gain.value = volume
  node.connect(dest)
  return node
}
function pan(ctx: BaseAudioContext, value: number, dest: AudioNode) {
  const node = ctx.createStereoPanner()
  node.pan.value = value
  node.connect(dest)
  return node
}

// The two additional voices follow the actual Strudel chord onsets. Chord
// timbres, volume, mute, ducking and FX all share the same signal path.
function backing(
  ctx: BaseAudioContext,
  bed: GainNode,
  arp: GainNode,
  events: EventNote[],
  t: number,
  bar: number,
  seconds: number,
) {
  const chords = new Map<number, number[]>()
  for (const ev of events) {
    if (ev.id !== 'pad' || !ev.hz) continue
    const voices = chords.get(ev.start) ?? []
    if (!voices.includes(ev.hz) && voices.length < 5) voices.push(ev.hz)
    chords.set(ev.start, voices)
  }
  if (!chords.size) return
  const sequence = [...chords].slice(0, 8)
  for (const [index, [start, frequencies]] of sequence.entries()) {
    const from = index === 0 ? 0 : start,
      to = sequence[index + 1]?.[0] ?? 1
    const width = (to - from) * seconds
    const at = t + from * seconds
    const volume = 0.168 / Math.sqrt(frequencies.length)
    const voices = frequencies.sort((x, y) => x - y)
    for (const [i, hz] of voices.entries()) {
      const position = (i % 2 === 0 ? 1 : -1) * (0.35 + i * 0.08)
      for (const sign of [-1, 1]) {
        const env = gain(ctx, 0, pan(ctx, sign * position, bed))
        const attack = Math.min(0.25, width * 0.41)
        env.gain
          .setValueAtTime(0, at)
          .linearRampToValueAtTime(volume, at + attack)
          .linearRampToValueAtTime(volume * 0.65, at + width)
          .exponentialRampToValueAtTime(0.00001, at + width + Math.min(width * 0.6, 0.68))
        const osc = ctx.createOscillator()
        osc.type = sign === 1 ? 'triangle' : 'sine'
        osc.frequency.value = hz * (sign === 1 && i === 0 ? 2 : 1)
        osc.detune.setValueAtTime(sign * (3 + i), at).linearRampToValueAtTime(sign * 8, at + width)
        osc.connect(env)
        osc.start(at)
        osc.stop(at + width + 0.7)
      }
    }
  }

  // A sparse 16th-note answer to the chord. Three recurring shapes avoid
  // a metronomic upward scale and let the delayed notes breathe.
  const contour = [
    [0, 2, -1, 1, -1, 3, 2, -1, 1, -1, 2, -1, 0, 2, -1, 3],
    [0, -1, 1, -1, 3, 2, -1, 1, -1, 0, -1, 2, 4, -1, 1, -1],
    [1, -1, 2, 3, -1, 1, -1, 2, 0, -1, 4, -1, 2, -1, -1, 1],
  ][Math.floor(bar / 2) % 3]
  for (const [step, degree] of contour.entries()) {
    if (degree < 0) continue
    const tones = (sequence.findLast(([start]) => start <= step / 16) ?? sequence[0])[1]
    const pitch = tones[degree % tones.length]
    const hz = pitch * (degree >= tones.length || pitch < 250 ? 2 : 1)
    const at = t + (seconds * step) / 16
    const offset = Math.sin((step + bar * 3) * 2.1) * 0.7
    const env = gain(ctx, 0, pan(ctx, offset, arp))
    const volume = step % 4 === 0 ? 0.34 : 0.24
    env.gain
      .setValueAtTime(0, at)
      .linearRampToValueAtTime(volume, at + 0.005)
      .exponentialRampToValueAtTime(0.038, at + seconds / 16)
      .exponentialRampToValueAtTime(0.00001, at + seconds * 0.22)
    const osc = ctx.createOscillator()
    osc.type = step % 3 === 0 ? 'triangle' : 'sine'
    osc.frequency.value = hz
    osc.connect(env)
    osc.start(at)
    osc.stop(at + seconds * 0.23)
  }
}

export function makeMotion(ctx: BaseAudioContext, dest: AudioNode, room: AudioNode, delay: AudioNode) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = Math.min(18000, ctx.sampleRate * 0.46)
  filter.Q.value = -0.8
  filter.connect(dest)
  const texture = ctx.createGain()
  const bed = gain(ctx, 0, texture)
  const arp = gain(ctx, 0, texture)
  const space = gain(ctx, 0, gain(ctx, 0.47, room))
  const echo = gain(ctx, 0, gain(ctx, 0.38, delay))
  // Parallel gentle saturation on a high-passed copy, preserving kick/sub.
  const drive = gain(ctx, 0, gain(ctx, 0.33, dest))
  const color = ctx.createWaveShaper()
  color.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 3))
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 165
  filter.connect(hp).connect(color).connect(drive)
  const params: Record<Knob, AudioParam> = {
    bed: bed.gain,
    arp: arp.gain,
    filter: filter.frequency,
    space: space.gain,
    echo: echo.gain,
    drive: drive.gain,
  }
  const map = (k: Knob, v: number) =>
    k === 'filter' ? Math.min(ctx.sampleRate * 0.46, 260 * 2 ** (v * 6.2)) : v
  let started = false
  function move(song: Song, bar: number, t: number, phase = 0, fx: Mix = song.fx ?? neutral) {
    const duration = 240 / song.bpm
    const start = motion(song, bar, phase, fx)
    for (const k of knobs) {
      const p = params[k]
      const v = map(k, start[k])
      if (!started) {
        p.setValueAtTime(v, t)
      } else {
        // Smooth a manual grab as well as a sudden section change. Preserve
        // the preceding scheduled ramp, even on offline renders.
        p.cancelScheduledValues(t + 0.0001)
        p.setTargetAtTime(v, t, 0.005)
        p.setValueAtTime(v, t + 0.028)
      }
    }
    started = true
    if (!fx.auto) return
    for (let i = 1; i <= 8; i++) {
      const progress = i / 8
      const time = t + (progress - phase) * duration
      if (time <= t + 0.03) continue
      const target = motion(song, bar, progress, fx)
      for (const k of knobs) params[k].linearRampToValueAtTime(map(k, target[k]), time)
    }
  }
  function read(): Record<Knob, number> {
    return {
      bed: bed.gain.value,
      arp: arp.gain.value,
      filter: Math.max(0, Math.log2(filter.frequency.value / 260) / 6.2),
      space: space.gain.value,
      echo: echo.gain.value,
      drive: drive.gain.value,
    }
  }
  return {
    filter,
    texture,
    space,
    echo,
    move,
    read,
    perform(song: Song, events: EventNote[], bar: number, t: number) {
      move(song, bar, t)
      if (song.fx && (song.fx.bed || song.fx.arp || song.fx.auto))
        backing(ctx, bed, arp, events, t, bar, 240 / song.bpm)
    },
  }
}
