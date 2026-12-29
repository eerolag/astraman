import { browserEdition } from '../platform.ts'
import { link } from './link.ts'
import { robotVoice } from './browser.ts'
import type { VoiceMode } from '../music/jam.ts'
import type { Language } from '../i18n.ts'
import type { Speaker } from './voices.ts'
import { textFor } from '../i18n.ts'
import type { Engine } from '../music/engine.ts'
import { filter, level } from '../music/synth.ts'
import { frequency } from '../music/score.ts'

const rectifier = Float32Array.from({ length: 4097 }, (_, i) => Math.abs(i / 2048 - 1))

// The envelope in each speech band controls the corresponding synth band.
// Neither a microphone loopback nor playback-rate pitch shifting is involved.
function vocode(
  ctx: BaseAudioContext,
  source: AudioNode,
  output: AudioNode,
  bpm: number,
  at: number,
  duration?: number,
) {
  const carrier = ctx.createGain()
  const voices = [1, 1.005, 1.498].map((multiple, i) => {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    const notes = duration ? ['a2', 'c3', 'e3', 'd3', 'c3', 'g2', 'a2', 'e3'] : ['a2']
    for (let beat = 0; beat < ((duration || 0.1) * bpm) / 60; beat++)
      osc.frequency.setValueAtTime(
        frequency(notes[beat % notes.length]) * multiple,
        at + beat * (60 / bpm),
      )
    osc.connect(level(ctx, i === 2 ? 0.29 : 0.53, carrier))
    osc.start(at)
    if (duration) osc.stop(at + duration + 0.25)
    return osc
  })
  for (let i = 0; i < 18; i++) {
    const center = 108 * Math.pow(72, i / 17)
    const inputBand = filter(ctx, 'bandpass', center, 4.2)
    const absolute = ctx.createWaveShaper()
    absolute.curve = rectifier
    const envelope = filter(ctx, 'lowpass', 27, 0.6)
    const carrierBand = filter(ctx, 'bandpass', center, 4.2)
    const vca = level(ctx, 0, output)
    const drive = ctx.createGain()
    drive.gain.value = 4.2 + i * 0.92
    source.connect(inputBand).connect(absolute).connect(envelope).connect(drive).connect(vca.gain)
    carrier.connect(carrierBand).connect(vca)
  }
  source.connect(filter(ctx, 'highpass', 4500)).connect(level(ctx, 0.62, output))
  return () =>
    voices.forEach((o) => {
      try {
        o.stop()
      } catch {
        /* already ended */
      }
    })
}

export function voiceGraph(
  ctx: BaseAudioContext,
  source: AudioNode,
  dest: AudioNode,
  mode: VoiceMode,
  bpm: number,
  at: number,
  duration?: number,
) {
  const final = level(ctx, mode === 'vocoder' ? 1.04 : 1.35, dest)
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -16
  comp.knee.value = 9
  comp.ratio.value = 5
  comp.attack.value = 0.003
  comp.release.value = 0.14
  comp.connect(final)
  const bus = level(ctx, 1, comp)
  const dry = level(ctx, mode === 'vocoder' ? 0.75 : 1, bus)
  source.connect(dry)
  let dispose = () => {}
  if (mode === 'vocoder') dispose = vocode(ctx, source, bus, bpm, at, duration)
  const echo = ctx.createDelay(1.5)
  if (mode === 'echo' || mode === 'vocoder') {
    echo.delayTime.value = 45 / bpm
    const lp = filter(ctx, 'lowpass', 3400)
    bus.connect(echo).connect(lp)
    lp.connect(level(ctx, 0.31, echo))
    lp.connect(level(ctx, mode === 'echo' ? 0.36 : 0.2, comp))
  }
  return () => {
    dispose()
    source.disconnect()
    echo.disconnect()
    final.disconnect()
  }
}

export class Narrator {
  private sequence = 0
  private audio?: AudioBufferSourceNode
  private release?: () => void
  private pending?: AbortController
  private onPreview?: (active: boolean) => void
  private fallback?: SpeechSynthesisUtterance
  // Only the fixed demo sentence is cached, once per language and speaker.
  // Keep the dry buffer so changing an effect never regenerates the sample.
  private samples = new Map<string, AudioBuffer>()
  private engine: Engine
  private unavailable: (reason: string) => void
  constructor(engine: Engine, onError: (reason: string) => void) {
    this.engine = engine
    this.unavailable = onError
  }
  stop() {
    this.sequence++
    this.pending?.abort()
    this.pending = undefined
    if (this.audio) {
      this.audio.onended = null
      this.audio.stop()
      this.audio = undefined
    }
    this.release?.()
    this.release = undefined
    if (this.fallback) {
      window.speechSynthesis?.cancel()
      this.fallback = undefined
    }
    this.done()
  }
  private done() {
    this.engine.duck(false)
    this.onPreview?.(false)
    this.onPreview = undefined
  }
  setVolume(value: number) {
    if (this.fallback) this.fallback.volume = value
    if (!value && (this.fallback || this.pending || this.onPreview)) this.stop()
  }
  async say(
    text: string,
    {
      mode,
      bpm,
      lyric,
      language,
      speaker,
      volume,
      onPreview,
    }: {
      mode: VoiceMode
      bpm: number
      lyric: boolean
      language: Language
      speaker: Speaker
      volume: number
      onPreview?: (active: boolean) => void
    },
  ) {
    this.stop()
    if (!volume || mode === 'off' || !text.trim()) return
    const turn = this.sequence
    const ctx = this.engine.unlock()
    this.onPreview = onPreview
    this.onPreview?.(true)
    const abort = (this.pending = new AbortController())
    const t = textFor(language)
    const loadVoice = async (choice: Speaker) => {
      const sample = language + '/' + choice
      const cached = onPreview && this.samples.get(sample)
      if (cached) return cached
      if (browserEdition && choice === 'robot') {
        const decoded = await robotVoice(ctx, text, language, abort.signal)
        if (onPreview && !abort.signal.aborted) this.samples.set(sample, decoded)
        return decoded
      }
      const request = { text: text.slice(0, 500), language, speaker: choice }
      const result = browserEdition
        ? await link.request('voice', request, abort.signal)
        : await fetch('/api/voice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(request),
            signal: abort.signal,
          })
      if (!result.ok) throw Error()
      const decoded = await ctx.decodeAudioData(await result.arrayBuffer())
      if (onPreview && !abort.signal.aborted) this.samples.set(sample, decoded)
      return decoded
    }
    try {
      const buffer = await loadVoice(speaker).catch((e) => {
        if (speaker === 'robot' || abort.signal.aborted) throw e
        this.unavailable(
          t(
            'OpenAI voice unavailable. Using the local voice.',
            'OpenAI-ääntä ei saatu. Käytän paikallista ääntä.',
          ),
        )
        return loadVoice('robot')
      })
      if (this.sequence !== turn) return
      this.pending = undefined
      const position = this.engine.position()
      const beat = 60 / bpm
      const lead = lyric && position.playing ? beat * (1 - ((position.phase * 4) % 1)) : 0.025
      const time = ctx.currentTime + Math.max(lead, 0.02)
      const audio = (this.audio = ctx.createBufferSource())
      audio.buffer = buffer
      if (lyric) {
        const size = Math.max(1, Math.round(buffer.duration / beat))
        audio.playbackRate.value = Math.min(1.1, Math.max(0.92, buffer.duration / (size * beat)))
      }
      const duration = buffer.duration / audio.playbackRate.value
      const release = (this.release = voiceGraph(
        ctx,
        audio,
        this.engine.speech!,
        mode,
        bpm,
        time,
        duration,
      ))
      this.engine.duck(true)
      audio.onended = () => {
        if (this.sequence !== turn) return
        this.done()
        this.audio = undefined
        this.release = undefined
        setTimeout(release, 1500)
      }
      audio.start(time)
    } catch {
      if (this.sequence !== turn) return
      this.pending = undefined
      if (browserEdition || !window.speechSynthesis) {
        this.done()
        this.unavailable(
          t(
            'Speech is unavailable in this browser.',
            'Puheääntä ei ole käytettävissä tässä selaimessa.',
          ),
        )
        return
      }
      this.unavailable(
        t(
          'Browser speech is outside the recording and effects bus.',
          'Selaimen varapuheääni ei sisälly tallenteeseen eikä tehosteisiin.',
        ),
      )
      const line = (this.fallback = new SpeechSynthesisUtterance(text))
      line.volume = volume
      line.lang = language === 'fi' ? 'fi-FI' : 'en-US'
      line.onstart = () => {
        if (this.sequence === turn) this.engine.duck(true)
      }
      line.onend = line.onerror = () => {
        if (this.sequence === turn) {
          this.fallback = undefined
          this.done()
        }
      }
      window.speechSynthesis.speak(line)
    }
  }
}
