import type { z } from 'zod'
import { InvalidProposal, replySchema, type trackEdit } from './schema.ts'
import type { Change } from '../music/jam.ts'
import type { Movement, Patches } from '../music/arrangement.ts'
import { copy, isNote, startSong, tracks } from '../music/score.ts'
import type { Song, Part } from '../music/score.ts'
import { parseCode, validate } from '../music/patterns.ts'
import { lengthOf, maxBars } from '../music/form.ts'
import { knobs, liveMix } from '../music/motion.ts'
import type { Palette } from '../bank/selection.ts'

type Edit = z.infer<typeof trackEdit>

function patches(edits: Edit[], source: Song) {
  const changes: Patches = {}
  for (const edit of edits) {
    const id = edit.track
    const part: Partial<Part> = (changes[id] ??= {})
    for (const key of ['gain', 'room', 'delay', 'lpf'] as const) {
      const value = edit[key]
      if (value !== null) part[key] = value
    }
    if (edit.enabled !== null) part.enabled = edit.enabled
    if (isNote(id)) {
      if (edit.wave) {
        part.wave = edit.wave
        if (source.parts[id].sample && edit.wave !== source.parts[id].wave) part.sample = null
      }
      if (edit.duck !== null) part.duck = edit.duck
    }
    if (edit.pattern !== null) {
      const pattern = edit.pattern
        .toLowerCase()
        .replace(/♯/g, '#')
        .replace(/♭/g, 'b')
        .trim()
        .replace(/\s+/g, ' ')
      // An all-rest part is a mute. Keep the notes for a later unmute.
      if (/^~(?: ~)*$/.test(pattern)) part.enabled = false
      else {
        part.pattern = pattern
        part.enabled ??= true
      }
    }
    if (part.enabled && !source.parts[id].gain && part.gain === undefined)
      part.gain = startSong.parts[id].gain
  }
  return changes
}

function applyEdits(source: Song, changes: Patches) {
  const next = copy(source)
  for (const id of tracks) Object.assign(next.parts[id], changes[id])
  return validate(next)
}

export function readProposal(raw: unknown, song: Song, palette: Palette = {}): Change {
  const parsed = replySchema.safeParse({
    sections: null,
    ...(raw && typeof raw === 'object' ? raw : {}),
  })
  if (!parsed.success) throw new InvalidProposal()
  const answer = parsed.data
  let next: Song | undefined
  if (typeof answer.code === 'string') {
    if (answer.code) next = parseCode(answer.code, song)
  } else if (
    answer.code &&
    (answer.code.tracks.length ||
      answer.code.bpm !== null ||
      answer.code.mix ||
      answer.code.samples?.length)
  ) {
    const { bpm, tracks: edits } = answer.code
    next = applyEdits({ ...song, bpm: bpm ?? song.bpm }, patches(edits, song))
    for (const { track, slot } of answer.code.samples ?? []) {
      const sample = palette[track]?.[slot - 1]
      if (slot && !sample) continue
      const p = next.parts[track]
      if (slot) {
        p.sample = sample
        if (!edits.some((e) => e.track === track && e.enabled === false)) p.enabled = true
      } else delete p.sample
    }
    if (answer.code.mix) {
      const m = answer.code.mix,
        fx = (next.fx ??= liveMix())
      for (const key of knobs) {
        const n = m[key]
        if (n !== null && !fx.pins.includes(key)) fx[key] = n
      }
      if (m.auto !== null) fx.auto = m.auto
    }
    validate(next)
    if (
      !tracks.some((id) => next!.parts[id].enabled && next!.parts[id].gain) &&
      answer.transport !== 'stop'
    )
      throw new InvalidProposal()
  }
  let sections: Movement[] | undefined
  if (answer.sections) {
    if (lengthOf(answer.sections) > maxBars || (answer.transport && answer.transport !== 'play'))
      throw new InvalidProposal()
    // A finite arrangement already schedules every bar. A second temporary
    // restore or automatic improviser would immediately replace that plan.
    answer.restoreAfter = null
    answer.improvise = null
    const base = next ?? song
    sections = answer.sections.map((section) => {
      if ('changes' in section) {
        const { kind, bars } = section
        if (!section.changes?.length) return { kind, bars }
        const changes = patches(section.changes, base)
        applyEdits(base, changes)
        return { kind, bars, changes }
      }
      if (section.lines) {
        if (/setcpm/.test(section.lines)) throw new InvalidProposal()
        parseCode(section.lines, base)
      }
      return section
    })
  }
  return {
    reply: answer.reply,
    sections,
    song: next,
    transport: answer.transport ?? undefined,
    improvise: answer.improvise ?? undefined,
    voice: answer.voice ?? undefined,
    lyric: answer.lyric ?? undefined,
    restoreAfter: answer.restoreAfter ?? undefined,
  }
}
