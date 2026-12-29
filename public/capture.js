// Called on the browser's real-time audio thread. Send half-second blocks
// to the page for local storage; no files, network or live mic on this bus.
function pcm(sample) {
  // Leave 1.5 dB of room for speech over a loud downbeat. Soft-limit only
  // peaks that exceed the normal mix level, before quantizing to 16 bits.
  const value = sample * 0.8414
  const peak = Math.abs(value)
  const safe = peak <= 0.85 ? value : Math.sign(value) * (0.85 + 0.1 * Math.tanh((peak - 0.85) * 10))
  return Math.round(safe * 32767)
}

class StereoCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frames = Math.floor(sampleRate / 2)
    this.data = new Int16Array(this.frames * 2)
    this.written = 0
    this.stopped = false
    this.port.onmessage = ({ data }) => {
      if (data !== 'stop' || this.stopped) return
      this.stopped = true
      this.flush()
      this.port.postMessage('done')
    }
  }
  flush() {
    if (!this.written) return
    const block = this.written === this.data.length ? this.data : this.data.slice(0, this.written)
    this.port.postMessage(block.buffer, [block.buffer])
    this.data = new Int16Array(this.frames * 2)
    this.written = 0
  }
  process(inputs, outputs) {
    if (this.stopped) return false
    const [left, right = left] = inputs[0]
    for (let i = 0; i < outputs[0][0].length; i++) {
      this.data[this.written++] = left ? pcm(left[i]) : 0
      this.data[this.written++] = right ? pcm(right[i]) : 0
      if (this.written === this.data.length) this.flush()
    }
    return true
  }
}
registerProcessor('astraman-stereo', StereoCapture)
