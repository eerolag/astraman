import { techniques } from '../bank/score-map.ts'
import { z } from 'zod'
import { wavePattern, type Wave } from './instruments.ts'

// Only this small vocabulary can cross the boundary from saved examples to GPT.
// No titles, identifiers, pitches, event sequences, text or recordings.
const rate = z.number().min(0).max(96)
const percent = z.number().int().min(0).max(100)
export const soundId = z.string().regex(wavePattern) as z.ZodType<Wave>
export const soundHint = z.strictObject({
  role: z.enum(['bass', 'pad', 'lead']),
  wave: soundId,
  attackMs: z.number().int().min(0).max(2000),
  durationMs: z.number().int().min(0).max(2000),
  centroidHz: z.number().int().min(0).max(12000),
  lowPct: percent,
  sidePct: percent,
})
export type SoundHint = z.infer<typeof soundHint>
const toneFamily = z.enum([
  '808',
  'acoustic drums',
  'shaker',
  'cello',
  'pizzicato',
  'fretless',
  'ukulele',
  'piano',
  'organ',
  'strings',
  'woodwind',
  'reed',
  'mallet',
  'bell',
  'pluck',
])
export type ToneFamily = z.infer<typeof toneFamily>
export const localSound = z.strictObject({
  family: toneFamily.optional(),
  role: z.enum(['kick', 'snare', 'hats', 'bass', 'pad', 'lead']),
  slot: z.number().int().min(1).max(2),
  kind: z.enum(['shot', 'loop']),
  bpm: z.number().int().min(0).max(240),
  root: z.number().min(0).max(10000),
  centroidHz: z.number().int().min(0).max(12000),
  lowPct: percent,
  sidePct: percent,
  attackMs: z.number().int().min(0).max(33000),
  durationMs: z.number().int().min(0).max(33000),
})
export type LocalSound = z.infer<typeof localSound>
export const textureHint = z.strictObject({
  bpm: z.number().int().min(0).max(240),
  centroidHz: z.number().int().min(0).max(12000),
  sidePct: percent,
  lowPct: percent,
  contrast: z.boolean(),
  speed: z.number().min(0).max(20),
})
export type TextureHint = z.infer<typeof textureHint>
const timbre = soundId.optional()
export const traits = z.strictObject({
  bpm: z.number().int().min(50).max(200),
  kick: z.enum(['straight', 'broken', 'none']),
  hatsPerBar: rate,
  snarePerBar: rate,
  bassPerBar: rate,
  bassBetweenKicksPct: percent.nullable(),
  chords: z.enum(['held', 'stabs', 'none']),
  chordVoices: z.number().int().min(0).max(96),
  leadPerBar: rate,
  offbeatPct: percent,
  duckPct: percent,
  sounds: z.strictObject({ bass: timbre, pad: timbre, lead: timbre }),
  contrasts: z.boolean(),
  breakBeforeDrop: z.boolean(),
})
export type Traits = z.infer<typeof traits>
// Archive measurements use the source's native units. Unknown tempo and
// stereo width are deliberately not inferred from unrelated properties.
export const profileHint = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('dance'),
    meter: z.enum(['2/2', '2/4', '3/2', '3/4', '4/4', '6/4', '6/8', '9/4', '9/8']),
    hits: rate,
    offPulse: percent,
    short: percent,
    repeated: percent,
    variation: z.number().int().min(0).max(100),
    phrase: z.number().int().min(0).max(16),
    rising: percent,
  }),
  z.strictObject({
    kind: z.literal('texture'),
    centroidHz: z.number().int().min(0).max(22050),
    spreadHz: z.number().int().min(0).max(22050),
    rolloffHz: z.number().int().min(0).max(22050),
    variation: z.number().int().min(0).max(300),
  }),
])
export type ProfileHint = z.infer<typeof profileHint>

const scoreRole = z.enum(['kick', 'snare', 'hats', 'bass', 'pad', 'lead'])
export const scoreHintSchema = z.strictObject({
  timing: z.enum(['sequence', 'layers', 'masks', 'loop']),
  sourceBpm: z.number().int().min(25).max(360).optional(),
  parts: z
    .array(
      z.strictObject({
        role: scoreRole,
        wave: soundId.optional(),
        effects: z.array(z.enum(techniques)).max(6),
        motion: z.array(z.enum(techniques)).max(3),
        filterHz: z.number().int().min(0).max(24000).optional(),
        roomPct: percent.optional(),
        echoPct: percent.optional(),
      }),
    )
    .max(6),
  sections: z
    .array(
      z.strictObject({
        bars: z.number().int().min(1).max(128),
        active: z.array(scoreRole).max(6),
        layers: z.number().int().min(0).max(96),
      }),
    )
    .max(12),
})
export type ScoreHint = z.infer<typeof scoreHintSchema>
