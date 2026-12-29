import { useEffect, useRef, type CSSProperties } from 'react'
import { CaretDown } from '@phosphor-icons/react'
import { __pianoroll } from '@strudel/draw'
import { session, useStudio } from './shared.tsx'
import { trackName } from '../i18n.ts'
import { compilePart } from '../music/patterns.ts'
import { isNote, type Track, type Part } from '../music/score.ts'
import { views, type View, type Slider } from '../music/widgets.ts'
import type { Arrangement } from '../music/arrangement.ts'
import './inline.css'

export function InlineParam({ id, spec, value }: { id: Track; spec: Slider; value: number }) {
  const { language } = useStudio()
  const { min, max, step, key } = spec
  const label = trackName(id, language) + ' · ' + key
  return (
    <span className="inlineParam">
      <span className="fn">{key}</span>(<span className="fn">slider</span>(
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={String(value) + (key === 'lpf' ? ' Hz' : '')}
        title={label + ' · ' + min + '–' + max}
        style={{ '--fill': ((value - min) / (max - min)) * 100 + '%' } as CSSProperties}
        onChange={(e) => session.slider(id, key, e.currentTarget.valueAsNumber)}
      />
      <span className="number">{value}</span>))
    </span>
  )
}

export function VisualSelect({ id, value }: { id: Track; value: View }) {
  const { language } = useStudio()
  const label = trackName(id, language) + ' · ' + session.t('Visualization', 'Visualisointi')
  return (
    <span className="visualSelect" title={label}>
      <span aria-hidden="true">
        _{value}
        <span className="punct">()</span>
      </span>
      <CaretDown size={12} aria-hidden="true" />
      <select
        value={value}
        aria-label={label}
        onChange={(e) => session.visual(id, e.target.value as View)}
      >
        {views.map((v) => (
          <option key={v} value={v}>
            {'_' + v + '()'}
          </option>
        ))}
      </select>
    </span>
  )
}

// @strudel/draw uses fractions internally. Cache the conversion for the
// three bars in the viewport, never query or recompile on an animation tick.
function windowEvents(id: Track, p: Part, cycle: number, plan?: Arrangement) {
  return [cycle - 1, cycle, cycle + 1].flatMap((b) => {
    const part = plan ? plan.bars[b]?.parts[id] : p
    if (!part?.enabled || !part.gain) return []
    return compilePart(id, part)
      .queryArc(b, b + 1)
      .filter((h) => h.hasOnset())
      .map((h) => {
        const begin = Number(h.whole.begin)
        const end = Number(h.whole.end)
        const duration = isNote(id) ? end - begin : Math.min(0.105, (end - begin) * 0.7)
        return { whole: { begin }, duration, endClipped: begin + duration, value: h.value }
      })
  })
}

function signal(
  ctx: CanvasRenderingContext2D,
  source: AnalyserNode | undefined,
  data: Float32Array<ArrayBuffer>,
  peaks: Float32Array,
  spectrum: boolean,
  elapsed: number,
) {
  const { width: w, height: h } = ctx.canvas
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#414050'
  ctx.fillRect(0, spectrum ? h - 1 : h / 2, w, 1)
  if (!source) return
  if (spectrum) {
    source.getFloatFrequencyData(data)
    const bars = Math.max(1, Math.min(peaks.length, Math.floor(w / 7)))
    const decay = Math.exp(-elapsed / 260)
    const step = w / bars
    const bins = source.frequencyBinCount
    ctx.fillStyle = '#bba4fb'
    const hzToBin = bins / (source.context.sampleRate / 2)
    for (let b = 0; b < bars; b++) {
      const a = Math.max(1, Math.floor(35 * 560 ** (b / bars) * hzToBin))
      const end = Math.min(bins, Math.max(a + 1, Math.ceil(35 * 560 ** ((b + 1) / bars) * hzToBin)))
      let db = -85
      for (let i = a; i < end; i++) if (data[i] > db) db = data[i]
      const amplitude = Math.max(peaks[b] * decay, Math.min(1, (db + 85) / 75))
      peaks[b] = amplitude
      ctx.fillRect(b * step, h - amplitude * h, Math.max(1, step - 2), h * amplitude)
    }
  } else {
    source.getFloatTimeDomainData(data)
    ctx.strokeStyle = '#c2eadf'
    ctx.lineWidth = Math.max(1, h / 34)
    ctx.beginPath()
    // A zero crossing gives a stable start for periodic tones.
    let start = 0
    for (let i = 1; i < 480; i++)
      if (data[i - 1] < 0 && data[i] >= 0) {
        start = i
        break
      }
    const n = Math.min(1536, w * 2)
    for (let i = 0; i < n; i++) {
      const x = (i * w) / (n - 1)
      const v = data[start + Math.floor((i * 1536) / n)]
      const y = h * (0.5 - Math.tanh(v * 2.7) * 0.47)
      if (!i) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
}

export function InlineVisual({ id, part, view }: { id: Track; part: Part; view: View }) {
  const { playing, language, plan, step } = useStudio()
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!ctx) return
    const data = new Float32Array(2048)
    const peaks = new Float32Array(105)
    let frame = 0,
      previous = -1,
      lastCycle = Number.NaN,
      show = false
    let haps: ReturnType<typeof windowEvents> = []
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    function paint(now: number) {
      if (!show || !ctx) return
      if (playing) frame = requestAnimationFrame(paint)
      if (previous >= 0 && now - previous < (reduce ? 160 : 32)) return
      const elapsed = now - previous
      previous = now
      const { cycle, phase } = session.engine.position()
      if (view === 'pianoroll') {
        const bar = playing ? cycle : step
        if (bar !== lastCycle) {
          haps = windowEvents(id, part, bar, plan)
          lastCycle = bar
        }
        ctx.lineWidth = Math.min(2, window.devicePixelRatio || 1)
        __pianoroll({
          ctx,
          haps,
          time: bar + (playing ? phase : 0),
          cycles: 2,
          playhead: 0.5,
          fold: 1,
          active: playing ? '#ffac80' : '#ad97d8',
          inactive: '#9987bd',
          fillActive: true,
          strokeActive: false,
          background: 'transparent',
          playheadColor: playing ? '#ffd4ba' : '#7f748f',
        })
      } else
        signal(
          ctx,
          playing ? session.engine.rack?.analyser(id) : undefined,
          data,
          peaks,
          view === 'spectrum',
          elapsed,
        )
    }
    function refresh() {
      cancelAnimationFrame(frame)
      previous = -1
      paint(performance.now())
    }
    const size = new ResizeObserver(([entry]) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.round(entry.contentRect.width * dpr)
      const h = Math.round(entry.contentRect.height * dpr)
      if (!w || !h) return
      el.width = w
      el.height = h
      refresh()
    })
    const visibility = new IntersectionObserver(([entry]) => {
      show = entry.isIntersecting
      refresh()
    })
    size.observe(el)
    visibility.observe(el)
    return () => {
      show = false
      cancelAnimationFrame(frame)
      size.disconnect()
      visibility.disconnect()
    }
  }, [id, part.pattern, part.wave, part.enabled, !!part.gain, plan, playing, step, view])
  return (
    <canvas
      className={'inlineVisual ' + view + (!isNote(id) ? ' drum' : '')}
      ref={canvas}
      role="img"
      aria-label={trackName(id, language) + ' · ' + view}
      data-view={view}
    />
  )
}
