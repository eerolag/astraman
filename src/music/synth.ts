import { acidInput } from './envelope.ts'
import type { EventNote } from './patterns.ts'
import { makeMotion } from './layers.ts'
import { transition } from './motion.ts'
import { trigger } from '../bank/playback.ts'
import { isFamily, soundParts, instruments, type Preset } from './instruments.ts'
import { measurements } from './measurements.ts'
import { patchVoice } from './timbre.ts'
import { clamp, tracks, melodic, isNote } from './score.ts'
import type { Song, Track, Part } from './score.ts'

type Context = BaseAudioContext
export function level(ctx: Context, gain: number, output: AudioNode) {
  const node = ctx.createGain()
  node.gain.value = gain
  node.connect(output)
  return node
}
export function filter(ctx: Context, kind: BiquadFilterType, hz: number, q = 0.7) {
  const f = ctx.createBiquadFilter()
  f.type = kind
  f.frequency.value = hz
  f.Q.value = q
  return f
}
function noiseBuffer(ctx: Context, seconds: number, decay = false) {
  const length = Math.floor(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(decay ? 2 : 1, length, ctx.sampleRate)
  // Seed the impulse so offline bounces and live playback share the same room.
  let seed = 246813579
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      data[i] = (seed / 2147483648 - 1) * (decay ? Math.pow(1 - i / length, 3.8) : 1)
    }
  }
  return buffer
}
const floor = 0.00001
function tone(
  ctx: Context,
  dest: AudioNode,
  t: number,
  duration: number,
  hz: number,
  form: OscillatorType,
  volume: number,
  options: { attack?: number; sustain?: number; bend?: number } = {},
) {
  const { attack = 0.002, sustain = 0, bend = 0 } = options
  const osc = ctx.createOscillator()
  osc.type = form
  osc.frequency.setValueAtTime(bend || hz, t)
  if (bend) osc.frequency.exponentialRampToValueAtTime(hz, t + Math.min(0.062, duration * 0.55))
  const envelope = level(ctx, 0, dest)
  const env = envelope.gain
  osc.connect(envelope)
  env.setValueAtTime(0, t).linearRampToValueAtTime(volume, t + attack)
  if (sustain > attack) env.exponentialRampToValueAtTime(volume * 0.52, t + sustain)
  env.exponentialRampToValueAtTime(floor, t + duration)
  osc.start(t)
  osc.stop(t + duration + 0.01)
}
function hiss(
  ctx: Context,
  buffer: AudioBuffer,
  dest: AudioNode,
  t: number,
  len: number,
  amp: number,
  offset: number,
) {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  const envelope = level(ctx, 0, dest)
  envelope.gain
    .setValueAtTime(0, t)
    .linearRampToValueAtTime(amp, t + 0.001)
    .exponentialRampToValueAtTime(floor, t + len)
  src.connect(envelope)
  src.start(t, offset % 1.5, len + 0.01)
}
function drum(
  ctx: Context,
  noise: AudioBuffer,
  dest: AudioNode,
  event: EventNote,
  t: number,
  bar: number,
) {
  const offset = (bar * 0.173 + event.start * 6.37) % 1.5
  if (event.id === 'kick') {
    // A pitched drum body, a short mid knock and a filtered beater.
    const osc = ctx.createOscillator()
    osc.frequency
      .setValueAtTime(164, t)
      .exponentialRampToValueAtTime(58, t + 0.033)
      .exponentialRampToValueAtTime(46, t + 0.21)
    const v = level(ctx, 0, dest)
    v.gain
      .setValueAtTime(0, t)
      .linearRampToValueAtTime(0.94, t + 0.002)
      .exponentialRampToValueAtTime(0.54, t + 0.081)
      .exponentialRampToValueAtTime(0.05, t + 0.27)
      .exponentialRampToValueAtTime(floor, t + 0.43)
    osc.connect(v)
    osc.start(t)
    osc.stop(t + 0.45)
    tone(ctx, dest, t, 0.105, 104, 'triangle', 0.23, { bend: 260 })
    const click = filter(ctx, 'lowpass', 4000)
    click.connect(dest)
    hiss(ctx, noise, click, t, 0.026, 0.29, offset)
    return
  }
  if (event.id === 'snare') {
    if (event.sound === 'cb') {
      const bell = filter(ctx, 'bandpass', 820, 1.3)
      bell.connect(dest)
      for (const hz of [540, 800]) tone(ctx, bell, t, 0.42, hz, 'square', 0.26, { sustain: 0.025 })
      return
    }
    if (['ht', 'mt', 'lt'].includes(event.sound)) {
      const pitch = event.sound === 'ht' ? 192 : event.sound === 'mt' ? 142 : 99
      tone(ctx, dest, t, 0.59, pitch, 'sine', 0.46, { bend: pitch * 1.76, sustain: 0.057 })
      tone(ctx, dest, t, 0.13, pitch * 1.61, 'triangle', 0.128)
      hiss(ctx, noise, dest, t, 0.055, 0.15, offset)
      return
    }
    const clap = event.sound === 'cp' || event.sound === 'clap'
    const rim = event.sound === 'rim'
    const shell = filter(ctx, 'bandpass', clap ? 1350 : 2300, clap ? 0.95 : 0.58)
    shell.connect(dest)
    if (clap) {
      for (let i = 0; i < 3; i++)
        hiss(ctx, noise, shell, t + 0.009 * i, 0.028, 0.92 - i * 0.13, offset + i * 0.09)
      hiss(ctx, noise, shell, t + 0.027, 0.25, 0.69, offset + 0.4)
      tone(ctx, dest, t, 0.095, 210, 'triangle', 0.13)
    } else {
      tone(ctx, dest, t, rim ? 0.08 : 0.18, rim ? 473 : 178, 'triangle', 0.57, { bend: rim ? 710 : 292 })
      tone(ctx, dest, t, 0.123, rim ? 1040 : 330, 'sine', 0.22)
      hiss(ctx, noise, shell, t, rim ? 0.055 : 0.29, rim ? 0.3 : 0.8, offset)
    }
    return
  }
  if (event.sound === 'rd' || event.sound === 'cr' || event.sound === 'tb') {
    const ride = event.sound === 'rd',
      crash = event.sound === 'cr'
    const len = crash ? 2.36 : ride ? 1.21 : 0.43
    const metal = filter(ctx, 'highpass', crash ? 3150 : ride ? 4100 : 5200)
    metal.connect(dest)
    hiss(ctx, noise, metal, t, len, crash ? 0.57 : ride ? 0.21 : 0.42, offset)
    if (!ride && !crash) hiss(ctx, noise, metal, t + 0.026, 0.19, 0.29, offset + 0.16)
    for (const hz of [3553, 5407, 7870, 9634])
      tone(ctx, metal, t, len * 0.68, hz, 'square', ride ? 0.058 : 0.027)
    if (ride) tone(ctx, dest, t, 0.45, 1190, 'sine', 0.13)
    return
  }
  const open = event.sound === 'oh'
  const shaker = event.sound === 'shaker' || event.sound === 'sh'
  const metal = filter(ctx, 'highpass', shaker ? 4300 : 6700, 0.86)
  const amp = (event.start * 4) % 1 === 0.5 ? 1 : 0.73
  metal.connect(dest)
  hiss(ctx, noise, metal, t, open ? 0.44 : shaker ? 0.17 : 0.104, amp * (open ? 0.43 : 0.54), offset)
  if (!shaker) {
    for (const hz of [5311, 7187, 9803])
      tone(ctx, metal, t, open ? 0.31 : 0.069, hz, 'square', 0.036 * amp)
  }
}
// Keep sensible changes of dynamics without flattening short accents.
// The measured reference is dry and untrimmed. Leave the legacy waves alone.
export function trimFor(id: Preset) {
  const { family } = soundParts(id)
  const m = measurements[id]
  if (!m || !isFamily(family)) return 1
  const target = { bass: -20, pad: -27, lead: -25.5 }[instruments[family].role]
  const db = clamp(0.65 * (target - m.rmsDb), -4.5, 7)
  return Math.min(0.9 / m.peak, 10 ** (db / 20))
}
export function instrument(
  ctx: Context,
  dest: AudioNode,
  event: EventNote,
  p: Part,
  t: number,
  barSeconds: number,
  calibrated = true,
) {
  const bass = event.id === 'bass',
    pad = event.id === 'pad'
  const gate = clamp(event.length * barSeconds, 0.06, 3.8)
  dest = acidInput(ctx, dest, p, t, gate)
  if (p.acidenv) p = { ...p, lpf: 0 }
  const { family: wave, color, layer, base } = soundParts(p.wave!)
  if (isFamily(wave)) {
    const main = calibrated ? level(ctx, trimFor(base) * (layer ? 0.82 : 1), dest) : dest
    patchVoice(ctx, main, wave, event.hz, t, gate, p.lpf, color, barSeconds)
    if (layer)
      patchVoice(
        ctx,
        level(ctx, 0.34 * (calibrated ? trimFor(layer) : 1), dest),
        layer,
        event.hz,
        t,
        gate,
        p.lpf,
        undefined,
        barSeconds,
      )
    return
  }
  const duration = bass ? gate * 0.95 + 0.07 : pad ? gate + 0.62 : Math.min(0.52, gate) + 0.25
  const filt = filter(ctx, 'lowpass', p.lpf || 4200, bass ? 2.4 : 0.6)
  filt.connect(dest)
  if (bass) {
    const cutoff = p.lpf || 920
    filt.frequency
      .setValueAtTime(cutoff, t)
      .exponentialRampToValueAtTime(Math.max(100, cutoff * 0.31), t + Math.min(0.26, gate))
    tone(ctx, filt, t, duration, event.hz, wave, 0.43, { attack: 0.006, sustain: gate * 0.61 })
    tone(ctx, filt, t, duration, event.hz, 'sine', 0.32, { attack: 0.007, sustain: gate * 0.68 })
    tone(ctx, filt, t, 0.14, event.hz * 2, 'triangle', 0.15)
    return
  }
  for (const sign of [-1, 1]) {
    const pan = ctx.createStereoPanner()
    pan.pan.value = sign * (pad ? 0.66 : 0.29)
    pan.connect(filt)
    const hz = event.hz * (1 + sign * (pad ? 0.004 : 0.002))
    tone(ctx, pan, t, duration, hz, wave, pad ? 0.135 : 0.23, {
      attack: pad ? Math.min(0.19, gate * 0.35) : 0.009,
      sustain: pad ? gate * 0.88 : Math.min(0.15, gate * 0.51),
    })
  }
  if (!pad) tone(ctx, filt, t, 0.17, event.hz * 2, 'sine', 0.069, { attack: 0.004 })
}

// The kick drives its own gain stage before each melodic fader and FX send.
// A new hit can interrupt the release, even in a fast roll or across a bar.
export function sidechain(control: AudioParam, depth: number, t: number, bpm: number) {
  const beat = 60 / bpm
  control.cancelScheduledValues(t)
  control.setTargetAtTime(1 - depth, t, 0.003)
  control.setTargetAtTime(1, t + 0.11 * beat, 0.21 * beat)
}

// Both AudioContext and OfflineAudioContext use the same graph.
export function makeRack(ctx: Context, output: AudioNode) {
  const noise = noiseBuffer(ctx, 2.1)
  const master = level(ctx, 0.91, output)
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -12
  compressor.knee.value = 9
  compressor.ratio.value = 5
  compressor.attack.value = 0.002
  compressor.release.value = 0.15
  compressor.connect(master)
  const room = ctx.createConvolver()
  room.buffer = noiseBuffer(ctx, 2.2, true)
  const wet = filter(ctx, 'highpass', 330)
  room.connect(wet).connect(level(ctx, 0.69, compressor))
  const echo = ctx.createDelay(1.5)
  const feedback = level(ctx, 0.34, echo)
  const shadow = filter(ctx, 'lowpass', 3100)
  echo.connect(shadow)
  shadow.connect(feedback)
  const left = ctx.createStereoPanner(),
    right = ctx.createStereoPanner()
  left.pan.value = -0.52
  right.pan.value = 0.57
  const offset = ctx.createDelay(0.7)
  shadow.connect(left).connect(level(ctx, 0.61, compressor))
  shadow
    .connect(offset)
    .connect(right)
    .connect(level(ctx, 0.39, compressor))
  const movement = makeMotion(ctx, compressor, room, echo)
  const channels = Object.fromEntries(
    tracks.map((id) => {
      const fader = level(ctx, 0, isNote(id) ? movement.filter : compressor)
      const input = isNote(id) ? level(ctx, 1, fader) : fader
      return [id, { input, fader, room: level(ctx, 0, room), echo: level(ctx, 0, echo) }]
    }),
  ) as Record<Track, { input: GainNode; fader: GainNode; room: GainNode; echo: GainNode }>
  for (const c of Object.values(channels)) {
    c.fader.connect(c.room)
    c.fader.connect(c.echo)
  }
  movement.texture.connect(channels.pad.input)
  for (const id of ['pad', 'lead', 'snare', 'hats'] as const) {
    const levelSend = isNote(id) ? 1 : 0.28
    const send = level(ctx, levelSend, movement.space)
    if (isNote(id)) send.connect(movement.echo)
    channels[id].fader.connect(send)
  }
  let first = true
  function mix(song: Song, t: number, bar = 0, events: EventNote[] = []) {
    movement.perform(song, events, bar, t)
    const lift = transition(song)
    if (lift) {
      // Sweep into a return and let it decay across the downbeat. Goes
      // through the hats fader, so a mute really silences the transition.
      const duration = 240 / song.bpm,
        rise = lift === 'rise'
      const air = ctx.createBufferSource(),
        sweep = filter(ctx, 'bandpass', 900, 1.1)
      air.buffer = noise
      air.loop = true
      const size = duration * (rise ? 0.76 : 0.59)
      const at = t + (rise ? duration - size : 0)
      const pan = ctx.createStereoPanner()
      pan.pan
        .setValueAtTime(rise ? -0.7 : 0.66, at)
        .linearRampToValueAtTime(rise ? 0.66 : -0.45, at + size)
      sweep.frequency
        .setValueAtTime(rise ? 490 : 7200, at)
        .exponentialRampToValueAtTime(rise ? 8200 : 620, at + size)
      const env = level(ctx, 0, channels.hats.input)
      env.gain
        .setValueAtTime(0, at)
        .linearRampToValueAtTime(rise ? 0.23 : 0.3, at + (rise ? size * 0.92 : 0.014))
        .exponentialRampToValueAtTime(0.0001, at + size)
      air.connect(sweep).connect(pan).connect(env)
      air.start(at)
      air.stop(at + size + 0.01)
    }
    for (const id of tracks) {
      const c = channels[id],
        p = song.parts[id]
      const volume = p.enabled ? p.gain : 0
      if (first) c.fader.gain.setValueAtTime(volume, t)
      else setGain(id, volume, t)
      c.room.gain.setValueAtTime(p.room, t)
      c.echo.gain.setValueAtTime(p.delay, t)
      if (volume && p.sample) trigger(ctx, c.input, id, p, t, bar, 240 / song.bpm)
    }
    if (first) offset.delayTime.setValueAtTime(15 / song.bpm, t)
    else offset.delayTime.setTargetAtTime(15 / song.bpm, t, 0.025)
    if (first) echo.delayTime.setValueAtTime(45 / song.bpm, t)
    else echo.delayTime.setTargetAtTime(45 / song.bpm, t, 0.025)
    first = false
  }
  // Only allocate analysers for tracks actually in view. This tap is
  // downstream of the fader and ducking, outside the recording path.
  const taps = new Map<Track, AnalyserNode>()
  function analyser(id: Track) {
    const existing = taps.get(id)
    if (existing) return existing
    const node = ctx.createAnalyser()
    node.fftSize = 2048
    node.smoothingTimeConstant = 0.54
    node.minDecibels = -90
    node.maxDecibels = -15
    channels[id].fader.connect(node)
    taps.set(id, node)
    return node
  }
  function setGain(id: Track, gain: number, t: number) {
    const control = channels[id].fader.gain
    control.cancelScheduledValues(t)
    control.setTargetAtTime(gain, t, 0.006)
    if (id === 'kick' && gain === 0) {
      // The scheduler may already have queued several kicks in this bar.
      for (const track of melodic) {
        const duck = channels[track].input.gain
        duck.cancelScheduledValues(t)
        duck.setTargetAtTime(1, t, 0.018)
      }
    }
  }
  return {
    mix,
    move: movement.move,
    values: movement.read,
    setGain,
    analyser,
    send(id: Track, key: 'delay' | 'room', value: number) {
      const control = (key === 'room' ? channels[id].room : channels[id].echo).gain
      control.cancelScheduledValues(ctx.currentTime)
      control.setTargetAtTime(value, ctx.currentTime, 0.009)
    },
    play(song: Song, event: EventNote, t: number, bar: number) {
      const p = song.parts[event.id]
      const channel = channels[event.id].input
      if (event.id === 'kick' && p.enabled && p.gain) {
        for (const id of melodic) {
          const target = song.parts[id]
          if (target.enabled && target.duck) sidechain(channels[id].input.gain, target.duck, t, song.bpm)
        }
      }
      if (p.sample && trigger(ctx, channel, event.id, p, t, bar, 240 / song.bpm, event)) return
      if (p.wave) instrument(ctx, channel, event, p, t, 240 / song.bpm)
      else {
        const node = p.lpf && !p.acidenv ? filter(ctx, 'lowpass', p.lpf) : null
        if (node) node.connect(channel)
        drum(
          ctx,
          noise,
          node || acidInput(ctx, channel, p, t, (event.length * 240) / song.bpm),
          event,
          t,
          bar,
        )
      }
    },
    close() {
      for (const [id, tap] of taps) channels[id].fader.disconnect(tap)
      taps.clear()
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.009)
      setTimeout(() => {
        master.disconnect()
        feedback.disconnect()
        echo.disconnect()
        room.disconnect()
      }, 120)
    },
  }
}
