import { waveHeader } from '../music/wav.ts'

// AIFF/AIFF-C uncompressed integer PCM. Some browsers don't decode this
// common sample-pack format. Convert to PCM16 only for their playback path.
export function aiffToWav(bytes: ArrayBuffer): ArrayBuffer {
  const view = new DataView(bytes)
  const tag = (i: number) => String.fromCharCode(...new Uint8Array(bytes, i, 4))
  if (tag(0) !== 'FORM' || !['AIFF', 'AIFC'].includes(tag(8))) throw Error('Unsupported sound')
  let channels = 0,
    frames = 0,
    bits = 0,
    rate = 0,
    start = 0,
    end = 0,
    little = false
  for (let i = 12; i + 8 <= view.byteLength;) {
    const type = tag(i),
      len = view.getUint32(i + 4),
      data = i + 8
    if (data + len > view.byteLength) throw Error('Broken AIFF')
    if (type === 'COMM' && len >= 18) {
      channels = view.getUint16(data)
      frames = view.getUint32(data + 2)
      bits = view.getUint16(data + 6)
      const exponent = view.getUint16(data + 8)
      rate = Math.round(
        (view.getUint32(data + 10) + view.getUint32(data + 14) / 2 ** 32) * 2 ** (exponent - 16383 - 31),
      )
      if (tag(8) === 'AIFC') {
        const compression = tag(data + 18)
        if (!['NONE', 'twos', 'sowt'].includes(compression)) throw Error('Compressed AIFF')
        little = compression === 'sowt'
      }
    }
    if (type === 'SSND' && len >= 8) {
      start = data + 8 + view.getUint32(data)
      end = data + len
    }
    i = data + len + (len % 2)
  }
  const step = bits / 8
  if (
    ![8, 16, 24, 32].includes(bits) ||
    ![1, 2].includes(channels) ||
    !start ||
    !frames ||
    start + frames * channels * step > end ||
    !(rate >= 3000 && rate <= 384000)
  )
    throw Error('Broken AIFF')
  const wav = new Uint8Array(44 + frames * 4)
  wav.set(new Uint8Array(waveHeader(rate, frames)))
  const out = new DataView(wav.buffer)
  for (let i = 0; i < frames; i++)
    for (let c = 0; c < 2; c++) {
      const at = start + (i * channels + (c % channels)) * step
      const sample =
        bits === 8 ? view.getInt8(at) * 256 : view.getInt16(at + (little ? step - 2 : 0), little)
      out.setInt16(44 + (i * 2 + c) * 2, sample, true)
    }
  return wav.buffer
}

export async function decode(ctx: BaseAudioContext, bytes: ArrayBuffer) {
  const header = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength))
  const aiff = String.fromCharCode(...header) === 'FORM'
  try {
    return await ctx.decodeAudioData(aiff ? bytes.slice(0) : bytes)
  } catch (e) {
    if (!aiff) throw e
    return await ctx.decodeAudioData(aiffToWav(bytes))
  }
}
