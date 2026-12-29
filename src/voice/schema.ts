import { soundId } from '../music/traits.ts'
import { z } from 'zod'
import { kinds, maxBars, maxSections } from '../music/form.ts'
import { tracks } from '../music/score.ts'

export class InvalidProposal extends Error {}

export function isSurprise(text: string) {
  return /^(?:surprise me|yllätä minut)[.!?]*$/iu.test(text.trim())
}
export const structure = z
  .array(
    z.strictObject({
      kind: z.enum(kinds),
      bars: z.number().int().min(1).max(maxBars),
      lines: z.string().max(800).nullable(),
    }),
  )
  .min(1)
  .max(maxSections)
  .nullable()
export const proposal = z.strictObject({
  reply: z.string().min(1).max(500),
  code: z.string().max(4000).nullable(),
  transport: z.enum(['play', 'stop', 'undo']).nullable(),
  improvise: z.boolean().nullable(),
  voice: z.enum(['off', 'talk', 'echo', 'vocoder']).nullable(),
  lyric: z.string().max(120).nullable(),
  restoreAfter: z.number().int().min(1).max(16).nullable(),
  sections: structure,
})

// The instrument owns the score. The model supplies deltas, never a new
// program for every part. Null means "leave this parameter alone".
const unit = z.number().min(0).max(1).nullable()
export const trackEdit = z.strictObject({
  track: z.enum(tracks),
  enabled: z.boolean().nullable(),
  pattern: z
    .string()
    .min(1)
    .max(156)
    .regex(/^[A-Za-z0-9#♯♭*~\s,<>\[\]]+$/)
    .nullable(),
  wave: soundId.nullable(),
  gain: unit,
  room: unit,
  delay: unit,
  duck: unit,
  lpf: z.number().min(0).max(18000).nullable(),
})
const dynamics = z.strictObject({
  bed: unit,
  arp: unit,
  filter: unit,
  space: unit,
  echo: unit,
  drive: unit,
  auto: z.boolean().nullable(),
})
const scoreEdit = z.strictObject({
  bpm: z.number().int().min(50).max(200).nullable(),
  tracks: z.array(trackEdit).max(tracks.length),
  samples: z
    .array(z.strictObject({ track: z.enum(tracks), slot: z.number().int().min(0).max(2) }))
    .max(6)
    .nullable(),
  mix: dynamics.nullable(),
})
export const performance = proposal.extend({
  code: scoreEdit.nullable(),
  sections: z
    .array(
      z.strictObject({
        kind: z.enum(kinds),
        bars: z.number().int().min(1).max(maxBars),
        changes: z.array(trackEdit).max(tracks.length).nullable(),
      }),
    )
    .min(1)
    .max(maxSections)
    .nullable(),
})
// Surprise is limited to sound changes, without transport or voice controls.
export const variation = z.strictObject({
  reply: proposal.shape.reply,
  code: scoreEdit,
})

// Accept an in-flight score from a tab using the previous wire format.
// New strict tool calls always supply both nullable fields. Older tabs and
// already in-flight responses can omit them.
const compatibleEdit = scoreEdit.partial({ samples: true, mix: true })
export const replySchema = z.union([performance.extend({ code: compatibleEdit.nullable() }), proposal])
export const variationReply = z.union([
  variation.extend({ code: compatibleEdit }),
  variation.extend({ code: z.string().min(1).max(4000) }),
])
