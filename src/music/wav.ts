export function waveHeader(rate: number, frames: number, channels: 1 | 2 = 2) {
  const buffer = new ArrayBuffer(44)
  const view = new DataView(buffer)
  function writeText(at: number, text: string) {
    ;[...text].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)))
  }
  function u32(at: number, n: number) {
    view.setUint32(at, n, true)
  }
  function u16(at: number, n: number) {
    view.setUint16(at, n, true)
  }
  writeText(0, 'RIFF')
  u32(4, 36 + frames * channels * 2)
  writeText(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, channels)
  u32(24, rate)
  u32(28, rate * channels * 2)
  u16(32, channels * 2)
  u16(34, 16)
  writeText(36, 'data')
  u32(40, frames * channels * 2)
  return buffer
}
