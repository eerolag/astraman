import type { Family, Color } from './instruments.ts'
import { clamp } from './score.ts'

// Build each note independently so a program change can leave its tail ringing.
// Amplitudes are pre-balanced for the existing bass, pad and lead faders.
export function patchVoice(
  ctx: BaseAudioContext,
  output: AudioNode,
  voice: Family,
  hz: number,
  t: number,
  gate: number,
  cutoff: number,
  color?: Color,
  barSeconds = 2,
) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = clamp(cutoff || 11000, 80, ctx.sampleRate * 0.46)
  filter.Q.value = 0.3
  let volumeTarget = output
  filter.connect(output)
  const open = cutoff || 5600
  function sweep(top: number, bottom: number, time: number, resonance: number) {
    filter.Q.value = resonance
    filter.frequency.setValueAtTime(clamp(top, 80, ctx.sampleRate * 0.46), t)
    filter.frequency.exponentialRampToValueAtTime(clamp(bottom, 80, ctx.sampleRate * 0.46), t + time)
  }

  function tremolo(rate: number, depth: number) {
    const mod = ctx.createOscillator(),
      range = ctx.createGain(),
      v = ctx.createGain()
    mod.frequency.value = rate
    v.gain.value = 1 - depth / 2
    range.gain.value = depth / 2
    mod.connect(range).connect(v.gain)
    const dest = volumeTarget
    filter.disconnect(dest)
    filter.connect(v).connect(dest)
    mod.start(t)
    mod.stop(t + Math.max(3, gate + 4))
  }
  function bend(osc: OscillatorNode | undefined, ratio: number, seconds: number) {
    if (!osc) return
    const base = osc.frequency.value
    osc.frequency.setValueAtTime(base * ratio, t).exponentialRampToValueAtTime(base, t + seconds)
  }
  // Apply the color to the envelope and spectrum before the common effect sends.
  // Time constants are bounded even for very short notes and dense chords.
  if (color === 'motion') {
    const pulse = ctx.createGain()
    filter.connect(pulse)
    filter.disconnect(output)
    pulse.connect(output)
    volumeTarget = pulse
    const beat = barSeconds / 8
    for (let i = 0; i < Math.ceil((gate + 1) / beat); i++) {
      const when = t + i * beat
      pulse.gain.setValueAtTime(i ? 0.14 : 1, when)
      pulse.gain.linearRampToValueAtTime(i % 2 ? 0.72 : 1, when + 0.009)
      pulse.gain.exponentialRampToValueAtTime(0.14, when + beat * 0.88)
    }
  }
  function partial(
    wave: OscillatorType,
    ratio: number,
    amplitude: number,
    attack: number,
    hold: number,
    release: number,
    pan = 0,
    phase = 0,
  ) {
    if (color === 'velvet') {
      attack = Math.max(attack, 0.017)
      if (ratio > 1.3) amplitude *= 0.42
      if (wave === 'square' || wave === 'sawtooth') wave = 'triangle'
    } else if (color === 'snap') {
      attack = Math.min(0.004, attack)
      hold = Math.min(hold, 0.064)
      release = Math.min(0.39, release * 0.61)
    } else if (color === 'swell') {
      attack = Math.max(attack, Math.min(0.31, gate * 0.77))
      hold = Math.max(hold, gate * 0.83)
      release = Math.max(1.38, release)
      amplitude *= 0.84
    } else if (color === 'hollow') {
      if (ratio > 1.35) amplitude *= 0.43
      else if (wave === 'sine') wave = 'triangle'
      amplitude *= 0.84
    } else if (color === 'wide') {
      amplitude *= 0.76
      pan = clamp(pan * 1.38, -1, 1)
    } else if (color === 'shine') amplitude *= 0.88
    const frequency = hz * ratio
    if (frequency >= ctx.sampleRate * 0.46) return
    const osc = ctx.createOscillator(),
      envelope = ctx.createGain()
    osc.type = wave
    osc.frequency.value = frequency
    osc.connect(envelope)
    if (pan) {
      const field = ctx.createStereoPanner()
      field.pan.value = pan
      envelope.connect(field).connect(filter)
    } else envelope.connect(filter)
    const begin = phase ? t + phase / frequency : t
    const end = begin + Math.max(attack, hold)
    const level = envelope.gain
    level.setValueAtTime(0, begin).linearRampToValueAtTime(amplitude, begin + attack)
    if (end > begin + attack) level.exponentialRampToValueAtTime(amplitude * 0.68, end)
    level.exponentialRampToValueAtTime(0.00001, end + release)
    osc.start(begin)
    osc.stop(end + release + 0.01)
    return osc
  }
  function modulate(osc: OscillatorNode | undefined, rate: number, depth: number, decay?: number) {
    if (!osc || rate >= ctx.sampleRate * 0.46) return
    const mod = ctx.createOscillator(),
      amount = ctx.createGain()
    mod.frequency.value = rate
    amount.gain.setValueAtTime(depth, t)
    if (decay) amount.gain.exponentialRampToValueAtTime(0.01, t + decay)
    mod.connect(amount).connect(osc.frequency)
    mod.start(t)
    mod.stop(t + (decay ?? gate + 2))
  }
  if (color === 'hollow') partial('sine', 3.002, 0.36, 0.009, gate * 0.73, 0.67, -0.18)
  if (color === 'shine') {
    partial('triangle', 2, 0.16, 0.002, gate * 0.43, 0.51, 0.27)
    partial('sine', 4.012, 0.084, 0.002, 0.038, 0.43, -0.29)
  }
  if (color === 'wide') {
    partial('triangle', 0.991, 0.195, 0.017, gate * 0.74, 0.67, -0.97)
    partial('triangle', 1.01, 0.195, 0.017, gate * 0.76, 0.69, 0.97)
  }
  if (color === 'velvet') partial('sine', 1, 0.09, 0.018, gate * 0.7, 0.92)
  if (color === 'snap') partial('triangle', 2, 0.11, 0.002, 0.008, 0.17)
  if (color === 'swell') partial('triangle', 1.004, 0.074, 0.08, gate, 1.74, 0.54)
  switch (voice) {
    case 'rubber':
      sweep(open * 2.7, Math.max(160, hz * 2.6), 0.124, 4.7)
      bend(partial('triangle', 1, 0.5, 0.006, gate * 0.53, 0.29), 1.68, 0.041)
      bend(partial('square', 1, 0.17, 0.002, 0.07, 0.29), 1.3, 0.067)
      partial('sine', 2, 0.16, 0.003, 0.02, 0.12)
      break
    case 'fmbass': {
      const core = partial('sine', 1, 0.54, 0.003, gate * 0.66, 0.23)
      modulate(core, hz * 2, hz * 4.8, 0.29)
      partial('triangle', 1.004, 0.17, 0.006, gate * 0.45, 0.09)
      partial('sine', 3, 0.11, 0.001, 0.025, 0.14)
      break
    }
    case 'upright':
      partial('sine', 1, 0.46, 0.012, 0.08, gate * 0.8 + 0.71)
      partial('triangle', 1.003, 0.14, 0.006, 0.052, 0.59, -0.14)
      partial('sine', 2.006, 0.22, 0.006, 0.047, 0.55)
      partial('sine', 3.014, 0.14, 0.005, 0.038, 0.39, 0.2)
      partial('sawtooth', 7.4, 0.039, 0.001, 0.004, 0.067)
      break
    case 'octave':
      sweep(open * 1.72, Math.max(hz * 3, 310), 0.28, 0.6)
      partial('sawtooth', 1, 0.28, 0.009, gate * 0.75, 0.2)
      partial('sine', 1, 0.29, 0.006, gate * 0.78, 0.24)
      partial('square', 1.997, 0.15, 0.014, gate * 0.62, 0.21, 0.23)
      partial('sawtooth', 2.009, 0.12, 0.02, gate * 0.48, 0.18, -0.21)
      break
    case 'buzz':
      partial('square', 1, 0.245, 0.003, gate * 0.85, 0.13)
      partial('square', 0.994, 0.14, 0.005, gate * 0.72, 0.16, -0.32)
      partial('sawtooth', 1.501, 0.09, 0.007, gate * 0.72, 0.18, 0.43)
      partial('sawtooth', 2.017, 0.094, 0.005, gate * 0.51, 0.11, 0.16)
      partial('sine', 1, 0.19, 0.005, gate * 0.9, 0.23)
      break
    case 'warp':
      filter.Q.value = 5
      for (let i = 0; i < Math.ceil((gate * 8) / barSeconds) + 2; i++) {
        const when = t + (i * barSeconds) / 8
        filter.frequency.setValueAtTime(Math.max(hz * 1.6, 150), when)
        filter.frequency.exponentialRampToValueAtTime(
          clamp(open * 1.6, 260, ctx.sampleRate * 0.46),
          when + barSeconds / 18,
        )
        filter.frequency.exponentialRampToValueAtTime(Math.max(hz * 1.6, 150), when + barSeconds / 8)
      }
      partial('sine', 1, 0.29, 0.012, gate, 0.26)
      partial('sawtooth', 0.995, 0.24, 0.007, gate, 0.17, -0.55)
      partial('square', 1.003, 0.15, 0.009, gate, 0.21, 0.43)
      break
    case 'clav':
      sweep(open * 1.35, Math.max(hz * 1.7, 450), 0.084, 1.8)
      partial('square', 1, 0.22, 0.001, 0.054, 0.4, -0.14)
      partial('triangle', 2, 0.2, 0.004, 0.025, 0.31, 0.16)
      partial('sine', 3.001, 0.13, 0.001, 0.04, 0.32)
      partial('sawtooth', 5.022, 0.052, 0.002, 0.007, 0.084)
      break
    case 'brass':
      filter.Q.value = 2
      filter.frequency
        .setValueAtTime(370, t)
        .exponentialRampToValueAtTime(clamp(open, 700, 7800), t + 0.061)
        .exponentialRampToValueAtTime(1250, t + 0.21)
      for (const sign of [-1, 1]) {
        bend(
          partial('sawtooth', 1 + sign * 0.0036, 0.188, 0.043, gate * 0.95, 0.17, 0.36 * sign),
          0.952,
          0.064,
        )
      }
      partial('square', 2, 0.073, 0.06, gate * 0.87, 0.17)
      break
    case 'choir':
      for (const [ratio, amp, pan] of [
        [1, 0.2, -0.37],
        [1.005, 0.13, 0.45],
        [2, 0.088, 0.12],
        [3, 0.066, 0.26],
        [4, 0.022, -0.36],
      ]) {
        const part = partial('triangle', ratio, amp, Math.min(0.185, gate * 0.76), gate, 1.63, pan)
        modulate(part, 4.75 + pan, hz * ratio * 0.0052)
      }
      break
    case 'tape':
      for (const [ratio, amp, pan] of [
        [0.991, 0.17, -0.5],
        [1.007, 0.16, 0.33],
        [2.003, 0.078, 0.18],
        [3.011, 0.036, -0.32],
      ]) {
        const part = partial('triangle', ratio, amp, 0.027, gate * 0.67, 1.11, pan)
        modulate(part, 1.17 + pan * 0.51, hz * ratio * 0.01)
      }
      break
    case 'celesta':
      partial('sine', 1, 0.268, 0.003, 0.024, gate + 0.89)
      partial('sine', 2.996, 0.116, 0.002, 0.012, 0.78, -0.31)
      partial('sine', 5.4, 0.06, 0.002, 0.015, 0.39, 0.34)
      partial('triangle', 1.004, 0.104, 0.005, 0.037, 0.9, 0.16)
      break
    case 'reed':
      sweep(430, Math.min(2600, open), 0.105, 0.99)
      partial('square', 1, 0.104, 0.048, gate, 0.27, -0.17)
      partial('triangle', 1.003, 0.194, 0.063, gate, 0.46, 0.23)
      partial('sine', 1.996, 0.077, 0.064, gate, 0.38, -0.2)
      modulate(partial('sawtooth', 2.004, 0.081, 0.08, gate, 0.24, 0.26), 5.4, hz * 0.0025)
      break
    case 'haze': {
      const a = Math.min(gate * 0.61, 0.32)
      for (const [ratio, amp, pan] of [
        [1, 0.145, -0.6],
        [0.994, 0.165, 0.67],
        [1.501, 0.093, 0.37],
        [2.008, 0.072, -0.52],
      ]) {
        modulate(partial('triangle', ratio, amp, a, gate, 2.38, pan), 0.71 + pan * 0.31, hz * 0.007)
      }
      break
    }
    case 'nylon':
      bend(partial('sine', 1, 0.32, 0.005, 0.067, gate * 0.92 + 0.91), 1.009, 0.027)
      partial('sine', 2.002, 0.175, 0.002, 0.044, 0.74, -0.23)
      partial('sine', 3.004, 0.094, 0.001, 0.021, 0.63, 0.24)
      partial('triangle', 4.007, 0.058, 0.001, 0.012, 0.37)
      partial('sine', 6.014, 0.05, 0.002, 0.009, 0.18)
      break
    case 'flute': {
      const core = partial('sine', 1, 0.36, 0.045, gate * 0.93, 0.41)
      bend(core, 0.987, 0.061)
      modulate(core, 5.27, hz * 0.005)
      partial('sine', 2.003, 0.078, 0.07, gate * 0.88, 0.33, -0.18)
      partial('sine', 3.001, 0.026, 0.008, 0.01, 0.32, 0.15)
      modulate(partial('sine', 1.02, 0.04, 0.012, 0.035, 0.28), hz * 1.66, hz * 1.2, 0.26)
      break
    }
    case 'vibes':
      tremolo(5.3, 0.31)
      partial('sine', 1, 0.38, 0.003, 0.093, gate + 1.86)
      partial('sine', 3.988, 0.09, 0.002, 0.047, 1.23, 0.38)
      partial('sine', 10.12, 0.032, 0.001, 0.005, 0.15, -0.28)
      break
    case 'kalimba':
      bend(partial('sine', 1, 0.426, 0.001, 0.044, 0.72), 1.018, 0.03)
      partial('sine', 2.035, 0.13, 0.001, 0.02, 0.34, -0.16)
      partial('sine', 5.92, 0.133, 0.003, 0.013, 0.18, 0.22)
      partial('sine', 8.8, 0.039, 0.001, 0.015, 0.116, -0.2)
      break
    case 'koto': {
      const part = partial('triangle', 1, 0.31, 0.003, 0.071, gate + 0.74)
      bend(part, 1.095, 0.079)
      modulate(part, 6, hz * 0.006)
      partial('sine', 2.007, 0.12, 0.001, 0.034, 0.53, 0.2)
      partial('sawtooth', 3.006, 0.067, 0.002, 0.019, 0.42, -0.19)
      partial('sine', 5.019, 0.087, 0.002, 0.012, 0.18)
      break
    }
    case 'whistle': {
      const core = partial('sine', 1, 0.342, 0.028, gate * 0.9, 0.31)
      bend(core, 0.84, 0.078)
      modulate(core, 6.14, hz * 0.009)
      partial('sine', 2.005, 0.033, 0.039, gate * 0.82, 0.23)
      break
    }
    case 'solo':
      sweep(open, Math.max(980, hz * 2.5), 0.26, 0.78)
      modulate(partial('square', 1, 0.184, 0.016, gate * 0.79, 0.39), 5.8, hz * 0.006)
      partial('triangle', 0.996, 0.197, 0.012, gate * 0.93, 0.44, 0.28)
      partial('sawtooth', 2.009, 0.079, 0.011, gate * 0.68, 0.27, -0.28)
      break
    case 'steel':
      modulate(partial('sine', 1, 0.351, 0.002, 0.051, gate + 0.87), hz * 2.018, hz * 1.32, 0.21)
      partial('sine', 2.013, 0.126, 0.003, 0.04, 0.69, 0.34)
      partial('sine', 3.008, 0.084, 0.002, 0.036, 0.52, -0.22)
      partial('sine', 4.196, 0.051, 0.003, 0.021, 0.24, -0.31)
      break
    case 'sub':
      partial('sine', 1, 0.64, 0.009, gate * 0.82, 0.21)
      partial('triangle', 2, 0.11, 0.004, gate * 0.46, 0.18)
      break
    case 'reese':
      sweep(open * 1.7, open * 0.49, Math.max(0.3, gate), 2)
      partial('sawtooth', 0.989, 0.26, 0.012, gate * 0.9, 0.27, -0.48)
      partial('sawtooth', 1.011, 0.26, 0.012, gate * 0.9, 0.27, 0.48)
      partial('sine', 1, 0.34, 0.012, gate * 0.84, 0.3)
      break
    case 'acid':
      sweep(open * 3.1, Math.max(95, hz * 1.6), Math.min(0.28, gate * 0.91), 12)
      partial('sawtooth', 1, 0.41, 0.002, gate * 0.67, 0.19)
      partial('square', 1, 0.11, 0.002, gate * 0.38, 0.12)
      break
    case 'epiano': {
      const carrier = partial(
        'sine',
        1,
        0.272,
        0.005,
        Math.min(0.2, gate * 0.6),
        Math.min(3.9, gate * 1.9 + 0.84),
        -0.18,
      )
      modulate(carrier, hz * 2, hz * 1.84, 1.08)
      partial('sine', 1.002, 0.111, 0.006, gate * 0.4, 1.35, 0.25)
      partial('sine', 4.006, 0.048, 0.002, 0.015, 0.43)
      break
    }
    case 'piano': {
      const fade = Math.min(4.6, gate * 2.7 + 0.73)
      partial('sine', 0.999, 0.17, 0.006, 0.07, fade, -0.37)
      partial('sine', 1.001, 0.17, 0.005, 0.04, fade, 0.37)
      partial('sine', 2.002, 0.137, 0.003, 0.035, fade * 0.8)
      partial('sine', 3.007, 0.05, 0.002, 0.022, fade * 0.59)
      partial('sine', 5.022, 0.035, 0.002, 0.012, 0.33)
      break
    }
    case 'organ':
      for (const [ratio, amp, pan] of [
        [1, 0.22, 0],
        [2, 0.13, -0.4],
        [3, 0.075, 0.4],
        [4, 0.04, -0.5],
        [6, 0.025, 0.52],
      ]) {
        const osc = partial('sine', ratio, amp, 0.008, gate, 0.108, pan)
        modulate(osc, 5.6, hz * ratio * 0.003)
      }
      break
    case 'strings': {
      const rise = Math.min(0.38, gate * 0.43)
      sweep(Math.min(600, open), open, Math.max(rise, 0.1), 0.45)
      for (const side of [-1, 1]) {
        const osc = partial('sawtooth', 1 + side * 0.0049, 0.129, rise, gate, 1.5, side * 0.72)
        modulate(osc, 4.7 + side * 0.33, hz * 0.0035)
      }
      partial('triangle', 1, 0.1, rise, gate, 1.28)
      break
    }
    case 'supersaw': {
      // Starting all five detuned oscillators in phase makes an unintended
      // comb sweep on each chord. Stagger the outer voices by a fraction
      // of one cycle. The centre starts on the beat, even in offline renders.
      const offsets = [0.17, 0.73, 0, 0.43, 0.86]
      for (const [i, spread] of [-1, -0.49, 0, 0.53, 1].entries())
        partial(
          'sawtooth',
          2 ** (spread * 0.012),
          0.114,
          0.014,
          gate * 0.94,
          0.46,
          spread * 0.84,
          offsets[i],
        )
      break
    }
    case 'pluck':
      sweep(open * 1.4, Math.max(110, hz * 0.76), Math.min(0.36, gate + 0.08), 5.4)
      partial('sawtooth', 1, 0.49, 0.002, 0.055, 0.64)
      partial('triangle', 2, 0.25, 0.002, 0.024, 0.33)
      break
    case 'bell': {
      const carrier = partial('sine', 1, 0.31, 0.004, 0.043, Math.min(4.2, gate + 2.35))
      modulate(carrier, hz * 2.71, hz * 2.34, 1.87)
      partial('sine', 2.004, 0.11, 0.006, 0.015, 2.1, -0.47)
      partial('sine', 3.012, 0.05, 0.004, 0.018, 1.79, 0.48)
      break
    }
    case 'marimba':
      partial('sine', 1, 0.5, 0.003, 0.047, 1.1)
      partial('sine', 4.014, 0.17, 0.002, 0.006, 0.17)
      partial('sine', 9.13, 0.059, 0.001, 0.003, 0.06)
      break
  }
}
