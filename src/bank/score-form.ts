import { maxBars, maxSections } from '../music/form.ts'
import type { SourcePart, ScoreMap, Passage } from './score-map.ts'
export type Contour = {
  key: 'mask' | 'gain' | 'lpf'
  line: number
  period: number
  single: boolean
  // Start inclusive, end exclusive, value.
  spans: [number, number, number][]
}
export type Frame = { part: SourcePart; curves: Contour[]; start: number; end: number; period?: number }
export type Region = { start: number; end: number; label: string; line: number }

function at(c: Contour, t: number) {
  const pos = c.single ? t : t % c.period
  for (const [a, b, v] of c.spans) if (pos >= a && pos < b) return v
  return 0
}

type Block = Passage & { boundary: boolean }
function difference(a: Block, b: Block) {
  let cost = 0
  for (const [i, level] of a.levels.entries()) {
    cost += Math.abs(level - b.levels[i])
    const x = a.cutoffs?.[i],
      y = b.cutoffs?.[i]
    if (x && y) cost += Math.min(120, Math.abs(Math.log2(x / y)) * 24)
  }
  return cost
}

function join(a: Block, b: Block) {
  const bars = a.bars + b.bars
  a.levels = a.levels.map((v, i) => {
    const x = a.cutoffs?.[i],
      y = b.cutoffs?.[i]
    if (y) (a.cutoffs ??= {})[i] = x ? Math.round((x * a.bars + y * b.bars) / bars) : y
    return Math.round((v * a.bars + b.levels[i] * b.bars) / bars)
  })
  a.bars = bars
}

// A labelled arrange() gives explicit boundaries. Gain and mask cycles on
// parallel tracks give an observation window instead. Do not invent an LCM
// "song length" or a new section for every short pickup in a polyrhythm.
export function collectForm(frames: Frame[], regions: Region[], tempo?: number): ScoreMap | undefined {
  const parts: SourcePart[] = [],
    indices = new Map<string, number>()
  const rows = frames.map((f) => {
    const p = f.part
    const key = JSON.stringify([p.line, p.label, p.role, p.sounds, p.bank, p.settings, p.sweep])
    let index = indices.get(key)
    if (index == null) {
      index = parts.length
      indices.set(key, index)
      parts.push(p)
    } else {
      const primary = parts[index]
      primary.effects = { ...p.effects, ...primary.effects }
      primary.motion = [...new Set([...primary.motion, ...p.motion])]
    }
    return {
      ...f,
      index,
      curves: f.curves.map((c) => ({ ...c, peak: Math.max(...c.spans.map((s) => s[2]), 0.001) })),
    }
  })
  if (parts.length > 96) return
  const curves = frames.flatMap((f) => f.curves)
  if (curves.reduce((total, x) => total + x.spans.length, 0) > 4096) return
  const endings = new Set(frames.flatMap((f) => (f.period ? [f.period] : [])))
  const independent = endings.size > 1
  const periods = [
    ...new Set([
      ...curves.filter((c) => !c.single).map((c) => c.period),
      ...(independent ? endings : []),
    ]),
  ].sort((a, b) => a - b)
  const length = regions.length
    ? Math.max(...regions.map((r) => r.end))
    : Math.max(0, ...curves.map((c) => c.period))
  const timing =
    regions.length && !independent ? 'sequence' : curves.some((c) => c.single) ? 'masks' : 'layers'
  const loop: ScoreMap = { tempo, parts, timing: 'loop', cycles: 0, passages: [] }
  if (length <= 1) return loop
  const bars = Math.min(maxBars, Math.round(length))
  let simplified = length !== bars
  const tick = (t: number) => Math.round((t * bars) / length)
  const cuts = new Map<number, Region>()
  for (const r of regions) {
    if (!cuts.has(tick(r.start)) || r.label) cuts.set(tick(r.start), r)
    if (tick(r.start) !== r.start || tick(r.end) !== r.end) simplified = true
  }
  const spans: Block[] = [],
    detail: Block[] = []
  for (let i = 0; i < bars; i++) {
    const cut = cuts.get(i)
    const levels = parts.map(() => 0)
    const active: Block = {
      levels,
      line: cut?.line ?? 0,
      bars: 1,
      boundary: !!cut,
      label: cut?.label || undefined,
    }
    for (const f of rows) {
      const cursor = independent && f.period ? i % Math.max(1, tick(f.period)) : i
      if (cursor < tick(f.start) || cursor >= tick(f.end)) continue
      let level = 0
      for (let sub = 0; sub < 8; sub++) {
        const time = f.period
          ? cursor - tick(f.start) + (sub + 0.5) / 8
          : ((i + (sub + 0.5) / 8) * length) / bars
        let strength = 1
        for (const c of f.curves) {
          if (c.key === 'lpf') {
            if (sub === 4) (active.cutoffs ??= {})[f.index] = Math.round(at(c, time))
          } else strength *= at(c, time) / c.peak
        }
        level += strength / 8
      }
      const next = Math.round(100 * level)
      if (next && f.part.sweep && f.period) {
        const [low, high] = f.part.sweep
        const localStart = tick(f.start),
          localEnd = Math.min(bars, tick(f.end))
        const progress = (cursor - localStart) / Math.max(1, localEnd - localStart - 1)
        ;(active.cutoffs ??= {})[f.index] = Math.round(low * (high / low) ** progress)
      }
      levels[f.index] = Math.max(next, levels[f.index])
      if (!cut && !active.line && next !== (spans.at(-1)?.levels[f.index] ?? 0))
        active.line = f.curves[0]?.line ?? f.part.line
    }
    active.line ||= parts[0].line
    detail.push({
      ...active,
      levels: [...levels],
      cutoffs: active.cutoffs ? { ...active.cutoffs } : undefined,
    })
    const previous = spans.at(-1)
    if (previous && !cut && timing === 'sequence') join(previous, active)
    else if (previous && !cut && difference(previous, active) === 0) previous.bars++
    else spans.push(active)
  }
  if (spans.length < 2) return loop
  // Preserve named cuts first. Coalesce short, low-contrast changes if the
  // measured window exceeds the live player's section budget.
  while (spans.length > maxSections) {
    let best = Infinity,
      at = 1
    for (let i = 1; i < spans.length; i++) {
      const a = spans[i - 1],
        b = spans[i]
      const cost = (b.boundary ? 1e6 : 0) + (difference(a, b) * a.bars * b.bars) / (a.bars + b.bars)
      if (cost < best) {
        best = cost
        at = i
      }
    }
    join(spans[at - 1], spans[at])
    spans.splice(at, 1)
    simplified = true
  }
  let offset = 0
  const passages = spans.map(({ boundary: _, ...data }) => {
    const span = detail.slice(offset, offset + data.bars)
    offset += data.bars
    const section: Passage = data
    for (let i = 0; i < parts.length; i++) {
      const levels = span.map((s) => s.levels[i])
      if (levels.some((x) => x !== levels[0])) {
        ;(section.swells ??= {})[i] = levels
        section.levels[i] = Math.max(1, Math.round(levels.reduce((a, b) => a + b) / levels.length))
      }
      const hz = span.map((s) => s.cutoffs?.[i] ?? 0)
      if (hz.some((x) => x !== hz[0])) (section.sweeps ??= {})[i] = hz
    }
    return section
  })
  return {
    tempo,
    parts,
    timing,
    cycles: length,
    periods: periods.length ? periods : undefined,
    passages,
    simplified: simplified || undefined,
  }
}
