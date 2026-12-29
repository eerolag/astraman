import { z } from 'zod'
import type { Part, Track } from './score.ts'

export const fields = ['gain', 'lpf', 'room', 'delay', 'duck', 'acidenv'] as const
export type Field = (typeof fields)[number]
export const views = ['pianoroll', 'scope', 'spectrum'] as const
export type View = (typeof views)[number]
export type WidgetMode = 'written' | 'auto' | 'plain'
export const widgetsSchema = z.strictObject({
  sliders: z
    .array(z.strictObject({ key: z.enum(fields), min: z.number(), max: z.number(), step: z.number() }))
    .max(fields.length),
  view: z.enum(views).optional(),
})
export type Widgets = z.infer<typeof widgetsSchema>
export type Slider = Widgets['sliders'][number]
export function control(key: Field): Slider {
  return key === 'lpf' ? { key, min: 80, max: 18000, step: 1 } : { key, min: 0, max: 1, step: 0.01 }
}
export function slider(key: Field, values: number[]): Slider {
  const spec = control(key)
  const [value, min = spec.min, max = spec.max, step = spec.step] = values
  if (
    values.length < 1 ||
    values.length > 4 ||
    !values.every(Number.isFinite) ||
    min < spec.min ||
    max > spec.max ||
    min >= max ||
    value < min ||
    value > max ||
    step <= 0 ||
    step > max - min ||
    step < 0.0001
  )
    throw Error('Tarkista slider-arvo, rajat ja askel.')
  return { key, min, max, step }
}
export function widgetsFor(id: Track, p: Part, mode: WidgetMode): Widgets | undefined {
  if (mode === 'plain') return
  // Always keep explicit editor controls. An arrangement can override a
  // value beyond the user's slider range, so widen just that control.
  if (p.widgets) {
    return {
      ...p.widgets,
      sliders: p.widgets.sliders
        .map((s) => {
          const n = p[s.key] ?? 0
          if (n >= s.min && n <= s.max) return s
          return control(s.key)
        })
        .filter((s) => s.key !== 'lpf' || p.lpf > 0),
    }
  }
  if (mode === 'written') return
  const preferred: Record<Track, Field> = {
    kick: 'gain',
    snare: p.room ? 'room' : 'gain',
    hats: p.lpf ? 'lpf' : 'gain',
    bass: p.acidenv ? 'acidenv' : p.lpf ? 'lpf' : p.duck ? 'duck' : 'gain',
    pad: p.room ? 'room' : p.lpf ? 'lpf' : 'gain',
    lead: p.delay ? 'delay' : p.acidenv ? 'acidenv' : 'gain',
  }
  return {
    sliders: [control(preferred[id])],
    view:
      id === 'kick' || id === 'bass' || id === 'lead'
        ? 'pianoroll'
        : id === 'hats'
          ? 'spectrum'
          : 'scope',
  }
}
export function widgetValue(value: number, s?: Slider) {
  if (!s) return String(value)
  const standard = control(s.key)
  const simple =
    s.key !== 'lpf' && s.min === standard.min && s.max === standard.max && s.step === standard.step
  return 'slider(' + (simple ? String(value) : [value, s.min, s.max, s.step].join(', ')) + ')'
}
