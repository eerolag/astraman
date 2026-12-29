// Analysis runs at 24 kHz, independent of the playback device.
export const rate = 24000
const size = 2048
const windowed = Float64Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)),
)
// Radix-2 Fourier transform of a Hann-windowed frame. Sum the positive
// magnitudes over time to get the centroid and the low-band energy share.
function frame(
  signal: Float32Array,
  start: number,
  magnitudes: Float64Array,
  power: Float64Array,
  re: Float64Array,
  im: Float64Array,
) {
  im.fill(0)
  let reversed = 0
  for (let i = 0; i < size; i++) {
    re[reversed] = (signal[start + i] ?? 0) * windowed[i]
    let bit = size >> 1
    while (bit & reversed) {
      reversed ^= bit
      bit >>= 1
    }
    reversed ^= bit
  }
  for (let half = 1; half < size; half *= 2) {
    const c = Math.cos(-Math.PI / half),
      s = Math.sin(-Math.PI / half)
    for (let i = 0; i < size; i += 2 * half) {
      let x = 1,
        y = 0
      for (let j = i; j < i + half; j++) {
        const a = re[j + half] * x - im[j + half] * y,
          b = im[j + half] * x + re[j + half] * y
        re[j + half] = re[j] - a
        im[j + half] = im[j] - b
        re[j] += a
        im[j] += b
        const nx = x * c - y * s
        y = x * s + y * c
        x = nx
      }
    }
  }
  for (let i = 1; i < size / 2; i++) {
    const p = re[i] * re[i] + im[i] * im[i]
    power[i] += p
    magnitudes[i] += Math.sqrt(p)
  }
}

export function features(left: Float32Array, right: Float32Array) {
  let total = 0,
    side = 0,
    peak = 0
  const block = rate / 250
  const envelope = new Float64Array(Math.ceil(left.length / block))
  for (let i = 0; i < left.length; i++) {
    const l = left[i],
      r = right[i]
    if (!Number.isFinite(l + r)) throw Error('Non-finite audio')
    const p = (l * l + r * r) / 2
    total += p
    side += (l - r) ** 2 / 4
    peak = Math.max(peak, Math.abs(l), Math.abs(r))
    const blockIndex = Math.floor(i / block)
    envelope[blockIndex] = Math.max(envelope[blockIndex], Math.abs(l), Math.abs(r))
  }
  if (!(peak > 0)) throw Error('Silent probe')
  const rise = envelope.findIndex((v) => v >= 0.9 * peak) - envelope.findIndex((v) => v >= 0.2 * peak)
  const end = envelope.findLastIndex((v) => v > peak * 0.025)
  const magnitude = new Float64Array(size / 2),
    power = new Float64Array(size / 2)
  // Reuse FFT storage across both channels and every frame of a long song.
  const re = new Float64Array(size),
    im = new Float64Array(size)
  for (let i = -size / 2; i < Math.min(left.length, (end + 1) * block); i += size / 2) {
    frame(left, i, magnitude, power, re, im)
    if (right !== left) frame(right, i, magnitude, power, re, im)
  }
  let sum = 0,
    moment = 0,
    energy = 0,
    low = 0
  for (let i = 1; i < magnitude.length; i++) {
    const hz = (i * rate) / size
    sum += magnitude[i]
    moment += magnitude[i] * hz
    energy += power[i]
    if (hz < 150) low += power[i]
  }
  return {
    attackMs: 4 * rise,
    durationMs: 4 * (end + 1),
    centroidHz: Math.round(moment / sum),
    lowPct: Math.round((100 * low) / energy),
    sidePct: Math.round((100 * side) / total),
    rmsDb: Math.round(10 * Math.log10(total / left.length) * 10) / 10,
    peak: Math.round(peak * 1000) / 1000,
  }
}
