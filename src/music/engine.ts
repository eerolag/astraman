import { waveHeader } from './wav.ts'
export { waveHeader } from './wav.ts'
import type { Song, Track } from './score.ts'
import { eventsFor } from './patterns.ts'
import type { EventNote } from './patterns.ts'
import { makeRack, level } from './synth.ts'
import type { Arrangement } from './arrangement.ts'
import { sectionAt } from './form.ts'
import { prepare } from '../bank/cache.ts'
import type { Mix } from './motion.ts'

export type Run = { plan: Arrangement; first: number; anchor: number; repeat: boolean }
export function stepAt(run: Run, index: number) {
  const step = run.first + Math.max(0, index - run.anchor)
  if (!run.repeat) return step
  const { start, section } = sectionAt(run.plan.sections, run.first)
  return start + ((step - start) % section.bars)
}

interface Bar {
  index: number
  cycle: number
  run?: Run
  time: number
  end: number
  events: EventNote[]
  song: Song
}
export interface Position {
  bar: number
  cycle: number
  phase: number
  elapsed: number
  playing: boolean
  pending: boolean
  events: EventNote[]
}
export const still: Position = {
  bar: 0,
  cycle: 0,
  phase: 0,
  elapsed: 0,
  playing: false,
  pending: false,
  events: [],
}

export class Engine {
  context?: AudioContext
  master?: GainNode
  printBus?: DynamicsCompressorNode
  music?: GainNode
  speech?: GainNode
  output?: GainNode
  rack?: ReturnType<typeof makeRack>
  private volume = 0.7
  private speechVolume = 0.8
  private timer = 0
  private origin = 0
  elapsedAtEnd = 0
  private bars: Bar[] = []
  private desired: Song
  private run?: Run
  private announced?: Bar
  private preview?: () => void
  onStep?: (step: number) => void
  onEnd?: () => void
  waitingForEdit?: () => boolean
  private ducked = false
  constructor(song: Song) {
    this.desired = song
  }

  // This method must run in a pointer/key gesture, including the first
  // request sent to an asynchronous assistant.
  unlock() {
    if (!this.context) {
      const ctx = (this.context = new AudioContext({ latencyHint: 'interactive' }))
      const safety = ctx.createDynamicsCompressor()
      safety.threshold.value = -2
      safety.ratio.value = 14
      safety.attack.value = 0.002
      safety.release.value = 0.09
      safety.knee.value = 1
      this.output = level(ctx, this.volume, ctx.destination)
      this.printBus = safety
      safety.connect(this.output)
      this.master = level(ctx, 1, safety)
      this.music = level(ctx, 1, this.master)
      this.speech = level(ctx, this.speechVolume, this.master)
    }
    if (this.context.state !== 'running') void this.context.resume()
    return this.context
  }
  setVolume(v: number) {
    this.volume = v
    if (this.context) this.output!.gain.setTargetAtTime(v, this.context.currentTime, 0.01)
  }
  setSpeechVolume(v: number) {
    this.speechVolume = v
    if (!this.context) return
    this.speech!.gain.setTargetAtTime(v, this.context.currentTime, 0.012)
    if (this.ducked) this.mixSpeech()
  }
  duck(on: boolean) {
    if (!this.context || on === this.ducked) return
    this.ducked = on
    this.mixSpeech()
  }
  private mixSpeech() {
    // Keep quiet commentary in the background. Muted speech never dips the beat.
    const reduction = this.ducked ? Math.min(1, this.speechVolume / 0.8) * 0.55 : 0
    this.music!.gain.setTargetAtTime(1 - reduction, this.context!.currentTime, reduction ? 0.045 : 0.24)
  }
  setSong(song: Song, immediate?: Track) {
    void prepare([song])
    this.run = undefined
    this.desired = song
    // Faders react now. Pattern and tempo changes enter at the next bar.
    if (this.rack && immediate) {
      const p = song.parts[immediate]
      this.rack.setGain(immediate, p.enabled ? p.gain : 0, this.context!.currentTime)
    }
  }
  sequence(plan: Arrangement, first = 0, repeat = false) {
    void prepare(plan.bars)
    if (!plan.bars[first]) throw RangeError('Invalid playback start')
    this.run = { plan, first, repeat, anchor: this.nextBar }
    this.desired = plan.bars[first]
  }
  edit(plan: Arrangement, step: number, immediate?: Track) {
    void prepare(plan.bars)
    if (!this.run) this.sequence(plan, step)
    else this.run = { ...this.run, plan }
    this.desired = plan.bars[step]
    if (immediate && this.rack) {
      const p = this.desired.parts[immediate]
      this.rack.setGain(immediate, p.enabled ? p.gain : 0, this.context!.currentTime)
    }
  }
  repeat(value: boolean) {
    if (!this.run || !this.rack) return
    const step = stepAt(this.run, Math.max(0, this.nextBar - 1))
    this.run = {
      ...this.run,
      first: step,
      anchor: Math.max(this.run.anchor, this.nextBar - 1),
      repeat: value,
    }
  }
  get playing() {
    return !!this.rack
  }
  previewBuffer(buffer: AudioBuffer, peak: number, complete: () => void) {
    this.preview?.()
    const ctx = this.unlock()
    const signal = ctx.createBufferSource()
    signal.buffer = buffer
    const bus = level(ctx, 0, this.output!)
    const at = ctx.currentTime + 0.015
    const duration = Math.min(8, buffer.duration)
    bus.gain
      .setValueAtTime(0, at)
      .linearRampToValueAtTime(
        Math.min(3, 0.38 / Math.max(0.01, peak)),
        at + Math.min(0.001, duration * 0.1),
      )
      .setTargetAtTime(0, at + duration - Math.min(0.05, duration * 0.3), 0.007)
    signal.connect(bus)
    const stop = () => {
      if (this.preview !== stop) return
      this.preview = undefined
      bus.gain.cancelScheduledValues(ctx.currentTime)
      bus.gain.setTargetAtTime(0, ctx.currentTime, 0.004)
      signal.stop(ctx.currentTime + 0.035)
      window.setTimeout(() => bus.disconnect(), 50)
      complete()
    }
    this.preview = stop
    signal.onended = stop
    signal.start(at, 0, duration)
    return stop
  }
  mixNow(fx: Mix) {
    if (!this.rack || !this.context) return
    const now = this.context.currentTime
    for (const b of this.bars) {
      if (b.end <= now) continue
      const remaining = Math.max(0, (now - b.time) / (b.end - b.time))
      this.rack.move(b.song, b.cycle, Math.max(b.time, now), remaining, fx)
    }
  }
  // Audition on the monitor only. No transport change, no preview in a take.
  audition(song: Song, complete: () => void, inspect?: (source: AnalyserNode) => void) {
    this.preview?.()
    const ctx = this.unlock()
    const monitor = level(ctx, 0.65, this.output!)
    if (inspect) {
      const source = ctx.createAnalyser()
      source.fftSize = 2048
      source.smoothingTimeConstant = 0.25
      source.minDecibels = -90
      source.maxDecibels = -15
      monitor.connect(source)
      inspect(source)
    }
    const rack = makeRack(ctx, monitor)
    const at = ctx.currentTime + 0.025
    const events = eventsFor(song, 0)
    rack.mix(song, at, 0, events)
    for (const note of events) {
      rack.play(song, note, at + (note.start * 240) / song.bpm, 0)
    }
    const stop = () => {
      if (this.preview !== stop) return
      this.preview = undefined
      window.clearTimeout(timer)
      rack.close()
      window.setTimeout(() => monitor.disconnect(), 160)
      complete()
    }
    const timer = window.setTimeout(stop, 1800)
    this.preview = stop
    return stop
  }
  get nextBar() {
    // The following bar may already be queued on the audio thread.
    return (this.bars.at(-1)?.index ?? -1) + 1
  }
  get desiredBar() {
    // Include a change already scheduled during the short look-ahead window.
    return (
      this.bars.find((bar) => (this.run ? bar.run === this.run : bar.song === this.desired))?.index ??
      this.nextBar
    )
  }
  play() {
    const ctx = this.unlock()
    if (this.playing) return
    this.rack = makeRack(ctx, this.music!)
    this.origin = ctx.currentTime + 0.06
    this.tick()
    this.timer = window.setInterval(() => this.tick(), 35)
  }
  stop(tail = false) {
    this.preview?.()
    window.clearInterval(this.timer)
    const rack = this.rack
    if (rack && tail) window.setTimeout(() => rack.close(), 1750)
    else rack?.close()
    this.rack = undefined
    this.announced = undefined
    this.run = undefined
    this.bars = []
  }
  private tick() {
    if (!this.rack) return
    const now = this.context!.currentTime
    while (this.bars.length > 1 && this.bars[1].time <= now) this.bars.shift()
    const active = this.bars[0]
    if (active && active.time <= now && active !== this.announced) {
      this.announced = active
      if (this.run && active.run === this.run) this.onStep?.(active.cycle)
    }
    const last = this.bars.at(-1)
    if (last && last.end > now + 0.135) return
    let run = this.run
    const duration = 240 / (run?.plan.source.bpm ?? this.desired.bpm)
    let time = last?.end ?? this.origin,
      index = last ? last.index + 1 : 0
    // If the browser froze the page, skip missed notes instead of playing
    // a burst of late events. Preserve the musical phase and bar counter.
    if (time + duration < now) {
      const missed = Math.floor((now - time) / duration)
      time += missed * duration
      index += missed
    }
    let cycle = run ? stepAt(run, index) : index
    // Audio has to be scheduled before the downbeat. While an edit is
    // outstanding, keep the last section in time without restarting the rack.
    if (run && cycle >= run.plan.bars.length && this.waitingForEdit?.()) {
      cycle = sectionAt(run.plan.sections, run.plan.bars.length - 1).start
      run = this.run = { ...run, first: cycle, anchor: index }
    }
    if (run && cycle >= run.plan.bars.length) {
      if (now >= time) {
        this.elapsedAtEnd = time - this.origin
        this.stop(true)
        this.onEnd?.()
      }
      return
    }
    const song = run ? run.plan.bars[cycle] : this.desired
    const events = eventsFor(song, cycle)
    this.rack.mix(song, Math.max(time, now), cycle, events)
    for (const ev of events) {
      const onset = time + ev.start * duration
      if (onset >= now - 0.026) this.rack.play(song, ev, Math.max(onset, now + 0.001), cycle)
    }
    this.bars.push({ index, cycle, run, time, end: time + duration, song, events })
  }
  position(): Position {
    if (!this.context || !this.bars.length) return still
    const now = this.context.currentTime
    const b = this.bars.findLast((bar) => bar.time <= now) ?? this.bars[0]
    return {
      bar: b.index,
      cycle: b.cycle,
      playing: true,
      elapsed: Math.max(0, now - this.origin),
      phase: Math.max(0, Math.min(1, (now - b.time) / (b.end - b.time))),
      pending: this.run ? b.run !== this.run : !!b.run || b.song !== this.desired,
      events: b.events,
    }
  }
}

export async function renderSongs(bars: Song[], loop = true, rate = 44100) {
  await prepare(bars, false)
  const seconds = bars.reduce((sum, song) => sum + 240 / song.bpm, 0)
  const pre = loop ? bars.slice(-Math.min(2, bars.length)) : []
  const intro = pre.reduce((sum, song) => sum + 240 / song.bpm, 0)
  const ctx = new OfflineAudioContext(2, Math.ceil((seconds + intro + (loop ? 0 : 1.75)) * rate), rate)
  const rack = makeRack(ctx, ctx.destination)
  let time = 0
  let rendering: Promise<AudioBuffer> | undefined
  for (const [step, song] of [...pre, ...bars].entries()) {
    const index = (step - pre.length + bars.length) % bars.length
    const duration = 240 / song.bpm
    const events = eventsFor(song, index)
    rack.mix(song, time, index, events)
    for (const ev of events) rack.play(song, ev, time + ev.start * duration, index)
    time += duration
    // Keep only a few bars of scheduled voices ahead. One continuous render
    // preserves delay and room tails across boundaries, even on a long form.
    if (step % 3 === 2 && step + 1 < pre.length + bars.length && typeof ctx.suspend === 'function') {
      const paused = ctx.suspend(time - 0.05)
      if (!rendering) rendering = ctx.startRendering()
      else await ctx.resume()
      await paused
    }
  }
  if (rendering) await ctx.resume()
  const rendered = await (rendering ?? ctx.startRendering())
  const offset = Math.round(intro * rate)
  const length = loop ? Math.round(seconds * rate) : rendered.length
  return { rate, channels: [0, 1].map((n) => rendered.getChannelData(n).slice(offset, offset + length)) }
}

export function asWave(audio: Awaited<ReturnType<typeof renderSongs>>) {
  const { channels, rate } = audio,
    frames = channels[0].length
  const buffer = new ArrayBuffer(frames * 4)
  const view = new DataView(buffer)
  let peak = 1
  for (const samples of channels) for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  for (let i = 0; i < frames; i++)
    for (let c = 0; c < 2; c++)
      view.setInt16(4 * i + c * 2, Math.round((32000 * channels[c][i]) / peak), true)
  return new Blob([waveHeader(rate, frames), buffer], { type: 'audio/wav' })
}
