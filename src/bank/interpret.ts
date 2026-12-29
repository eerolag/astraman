import { textFor, trackName, type Language } from '../i18n.ts'
import { tonality, type Movement, type Automation } from '../music/arrangement.ts'
import { type Kind, lengthOf, maxBars, phraseLengths } from '../music/form.ts'
import { type Change } from '../music/jam.ts'
import { combine, describeWave, isFamily, soundParts } from '../music/instruments.ts'
import { automaticStock, factory } from './stock.ts'
import { liveMix } from '../music/motion.ts'
import {
  tracks,
  copy,
  isNote,
  clamp,
  round,
  startSong,
  type Part,
  type Song,
  type Track,
} from '../music/score.ts'
import { control, type Field } from '../music/widgets.ts'
import type { ScoreHint } from '../music/traits.ts'
import {
  foundEffects,
  techniques,
  effectNames,
  type Passage,
  type ScoreMap,
  type SourcePart,
  type SoundControl,
} from './score-map.ts'
import type { ScoreReference } from './scores.ts'

export type Borrow = 'palette' | 'form' | 'effects' | number | { effects: number; key?: SoundControl }
type Lane = { part: SourcePart; index: number; level: number }
function lanes(score: ScoreMap, role: Track, step?: Passage, only?: number): Lane[] {
  const parts: Lane[] = []
  for (const [index, part] of score.parts.entries()) {
    if (part.role !== role || (only != null && only !== index)) continue
    const level = step
      ? step.levels[index] / 100
      : score.cycles
        ? score.passages.reduce((sum, s) => sum + s.bars * s.levels[index], 0) /
          lengthOf(score.passages) /
          100
        : 1
    if (level > 0) parts.push({ part, index, level })
  }
  return parts.sort(
    (a, b) => b.level - a.level || Number(!!b.part.wave) - Number(!!a.part.wave) || a.index - b.index,
  )
}

function summary(rows: Lane[], step?: Passage) {
  const first = rows.find((x) => x.part.wave)?.part.wave
  const waves = [
    ...new Set(rows.flatMap((r) => (r.part.wave ? [soundParts(r.part.wave).family] : []))),
  ].filter(isFamily)
  const wave = waves.length >= 2 && first && waves[0] === first ? combine(waves[0], waves[1]) : first
  const effects = techniques.filter((k) => rows.some((r) => r.part.effects[k]))
  const motion = [...new Set(rows.flatMap((x) => x.part.motion))]
  const setting = (key: keyof SourcePart['settings']) => {
    const values = rows.flatMap((r) => {
      const sweep = r.part.sweep
      const center = key === 'lpf' && sweep ? Math.sqrt(sweep[0] * sweep[1]) : undefined
      const v = (key === 'lpf' ? step?.cutoffs?.[r.index] : undefined) ?? r.part.settings[key] ?? center
      return v != null ? [{ v, w: r.level }] : []
    })
    if (!values.length) return
    return values.reduce((n, x) => n + x.w * x.v, 0) / values.reduce((n, x) => n + x.w, 0)
  }
  return { effects, motion, setting, wave }
}

// A closed vocabulary is the only bridge from a source to the GPT context.
// No titles, filenames, labels, original notes, URLs or JavaScript go here.
export function scoreHint(score: ScoreMap): ScoreHint {
  const parts = tracks.flatMap((role) => {
    const options = lanes(score, role)
    if (!options.length) return []
    const { effects, motion, wave, setting } = summary(options)
    const cutoff = setting('lpf')
    const pct = (n?: number) => (n == null ? undefined : Math.round(clamp(n, 0, 1) * 100))
    return [
      {
        role,
        wave,
        effects: effects
          .filter((k) => !['scope', 'pianoroll', 'gain', 'mask', 'slider'].includes(k))
          .slice(0, 6),
        motion: motion.slice(0, 3),
        filterHz: cutoff == null ? undefined : Math.round(cutoff),
        roomPct: pct(setting('room')),
        echoPct: pct(setting('delay')),
      },
    ]
  })
  const sections = score.passages.map((p) => ({
    bars: p.bars,
    active: tracks.filter((id) => p.levels.some((v, i) => v > 0 && score.parts[i].role === id)),
    layers: p.levels.filter(Boolean).length,
  }))
  return { timing: score.timing, sourceBpm: score.tempo, parts, sections }
}

// Map kit descriptions to CC0 hits already shipped with the player. A
// waveform or a bank name is a timbral cue, never a remote sample request.
const kits = new Map(automaticStock.filter((p) => !isNote(p.audio.role)).map((s) => [s.name, s]))
export function nearestKit(p: SourcePart) {
  const text = [p.label, p.bank, ...p.sounds].join(' ').toLowerCase()
  const real = /gretsch|acoust|feather|brush|live|orchestr/.test(text)
  if (p.role === 'kick')
    return kits.get(
      real
        ? 'Concert kick 05'
        : /909|linn|dr550/.test(text)
          ? '808 Kick 7510'
          : /sine|triangle/.test(text)
            ? '808 Kick 1000'
            : /808/.test(text)
              ? '808 Kick 2550'
              : '808 Kick 5025',
    )
  if (p.role === 'snare')
    return kits.get(
      /rim/.test(text)
        ? 'Snare rim 04'
        : /clap|\bcp\b/.test(text)
          ? real
            ? 'Clap 05'
            : '808 Clap'
          : real
            ? 'Snare low 08'
            : /knock|drum/.test(text)
              ? 'Snare hi 03'
              : '808 Snare 2525',
    )
  if (p.role === 'hats')
    return kits.get(
      /shaker|\bsh\b/.test(text)
        ? 'Shaker small 02'
        : /tambour|\btb\b/.test(text)
          ? 'Tambourine 02'
          : /\boh|open|ride|crash|cymbal/.test(text)
            ? real
              ? 'Hi-hat 13'
              : '808 Open hat 25'
            : real
              ? 'Hi-hat 05'
              : '808 Closed hat',
    )
}

function patch(
  id: Track,
  base: Part,
  rows: Lane[],
  score: ScoreMap,
  mode: Borrow,
  step?: Passage,
): Partial<Part> {
  const { wave, setting, effects, motion } = summary(rows, step)
  const edits: Partial<Part> = {}
  const has = (k: (typeof effects)[number]) => effects.includes(k)
  const melodic = isNote(id)
  if (mode !== 'effects' && (!base.sample || factory.has(base.sample))) {
    if (melodic && wave) {
      edits.wave = wave
      if (base.sample) edits.sample = null
    } else if (!melodic) {
      const hit = nearestKit(rows[0].part)
      if (hit) edits.sample = hit.id
    }
  }
  if (has('room'))
    edits.room = round(
      clamp(setting('room') ?? (id === 'pad' ? 0.49 : 0.23), 0, id === 'bass' ? 0.28 : 0.8),
    )
  if (has('delay')) edits.delay = round(clamp(setting('delay') ?? 0.3, 0, id === 'bass' ? 0.22 : 0.66))
  if (has('lpf') || has('bpf')) {
    edits.lpf = Math.round(
      clamp(setting('lpf') ?? (id === 'bass' ? 710 : melodic ? 2600 : 7900), 100, 17500),
    )
  }
  // A slow sweep in an arrangement already moves the cutoff across bars.
  // A per-note envelope would repeatedly reopen it on every chord.
  const suggestMotion =
    motion.includes('lpf') &&
    !rows.some(({ index }) => step?.sweeps?.[index] || step?.cutoffs?.[index] != null)
  if (melodic && (has('envelope') || suggestMotion || has('phaser'))) {
    const value = setting('envelope')
    const depth = has('envelope') ? 0.42 : has('phaser') ? 0.18 : 0.22
    edits.acidenv = round(value == null || value > 1 ? depth : value)
    if (!edits.lpf && !base.lpf) edits.lpf = id === 'bass' ? 460 : 1500
  }
  if (melodic && (has('duck') || score.parts.some((p) => p.role === 'kick' && p.effects.duck))) {
    const depth = setting('duck') ?? score.parts.find((p) => p.role === 'kick')?.settings.duck
    edits.duck = round(clamp(depth ?? 0.42, 0, 0.82))
  }
  // Bring the source's interactive gestures into the live score.
  if (!base.widgets && (has('slider') || has('scope') || has('pianoroll') || motion.length)) {
    const keys: Field[] = ['lpf', 'acidenv', 'duck', 'room', 'delay', 'gain']
    const sliders = keys
      .filter((k) => (edits[k] ?? 0) > 0 || (k === 'gain' && has('slider')))
      .slice(0, 2)
      .map(control)
    const view = has('pianoroll') ? 'pianoroll' : has('scope') ? 'scope' : undefined
    if (view || sliders.length) edits.widgets = { sliders, view }
  }
  return edits
}

function mix(song: Song, score: ScoreMap) {
  const fx = (song.fx ??= liveMix())
  const prior = { ...fx }
  const keys = foundEffects(score)
  const spaces = score.parts.filter((p) => p.effects.room).length / score.parts.length
  fx.space = round(0.13 + spaces * 0.52)
  fx.echo = keys.includes('delay') ? 0.38 : 0.1
  fx.arp = keys.includes('arp') ? 0.53 : keys.includes('euclid') ? 0.32 : 0.12
  fx.bed = score.parts.some((p) => p.role === 'pad') ? 0.53 : 0.09
  if (keys.includes('drive')) fx.drive = 0.41
  if (keys.includes('hpf') && !keys.includes('lpf')) fx.filter = 0.91
  if (score.parts.some((p) => p.motion.includes('lpf'))) fx.filter = 0.72
  for (const key of fx.pins) fx[key] = prior[key]
}

// New accompaniment is written from the current tonic. Original pitches,
// sample paths and mini-notation never enter the arranger.
function addPart(id: Track, current: Song, score: ScoreMap) {
  const note = tonality(current),
    fx = foundEffects(score)
  if (id === 'bass')
    return fx.includes('duck')
      ? ['~', note(0, 1), '~', note(0, 2), '~', note(4, 2), '~', note(0, 2)].join(' ')
      : [note(0, 1), '~', note(4, 2), '~', '~', note(0, 2), '~', note(4, 1)].join(' ')
  if (id === 'pad') {
    const chord =
      '[' +
      [0, 2, 4, 6]
        .slice(0, fx.includes('voicing') ? 4 : 3)
        .map((i) => note(i, 3))
        .join(',') +
      ']'
    return fx.includes('swing') ? '~ ' + chord + ' ~ [~ ' + chord + ']' : chord
  }
  if (id === 'lead')
    return (fx.includes('arp') ? [0, 2, 4, 6, 7, 4, 2, 4] : [null, 4, null, 2, null, null, 0, null])
      .map((x) => (x == null ? '~' : note(x, 4)))
      .join(' ')
  if (id === 'hats' && fx.includes('euclid')) return 'hh ~ hh hh ~ hh ~ hh'
  if (id === 'snare' && fx.includes('variation')) return '~ cp ~ <sd [cp rim]>'
  return startSong.parts[id].pattern
}

function shape(score: ScoreMap, index: number): Kind {
  const form = score.passages
  const density = (i: number) => form[i]?.levels.reduce((a, b) => a + b, 0) ?? 0
  const prev = density(index - 1),
    now = density(index),
    next = density(index + 1)
  const label = (form[index].label ?? '').toLowerCase()
  if (/drop|performance/.test(label)) return 'drop'
  if (/outro|endcard|coda/.test(label)) return 'outro'
  if (/build|montage|rise/.test(label)) return 'build'
  if (/break/.test(label)) return 'break'
  if (/chorus/.test(label)) return 'chorus'
  if (/intro|coldopen/.test(label) || !index) return 'intro'
  if (index === form.length - 1 && now < prev * 0.8) return 'outro'
  if (now < prev * 0.74) return 'break'
  if (now > prev * 1.35 && now >= next) return 'drop'
  if (next > now * 1.28) return 'build'
  return index % 2 ? 'groove' : 'verse'
}

function movements(song: Song, score: ScoreMap): Movement[] {
  return score.passages.map((step, i) => {
    const changes: NonNullable<Movement['changes']> = {}
    const automation: Automation = {}
    for (const id of tracks) {
      const base = song.parts[id],
        group = lanes(score, id, step)
      if (!group.length) {
        changes[id] = { enabled: false }
        continue
      }
      const level = (mass: number) => {
        if (mass <= 0) return 0
        const strength = clamp(0.9 * Math.sqrt(mass), 0.22, 1.08)
        return round(Math.min(1, (base.gain || startSong.parts[id].gain) * strength))
      }
      const gain = level(group.reduce((n, r) => n + r.level, 0))
      const sound = patch(id, base, group, score, 'form', step)
      changes[id] = { ...sound, enabled: true, gain }
      if (!step.swells && !step.sweeps) continue
      const gains: number[] = [],
        filters: number[] = []
      for (let bar = 0; bar < step.bars; bar++) {
        let weight = 0,
          hz = 0,
          sum = 0
        for (const lane of group) {
          const l = (step.swells?.[lane.index]?.[bar] ?? step.levels[lane.index]) / 100
          const v = step.sweeps?.[lane.index]?.[bar] ?? step.cutoffs?.[lane.index]
          sum += l
          if (v && l > 0) {
            hz += l * v
            weight += l
          }
        }
        gains.push(level(sum))
        filters.push(clamp(Math.round(weight ? hz / weight : sound.lpf || base.lpf || 4000), 100, 17500))
      }
      if (gains.some((x) => x !== gains[0])) (automation[id] ??= {}).gain = gains
      if (filters.some((x) => x !== filters[0])) (automation[id] ??= {}).lpf = filters
    }
    // A fully empty transition or a muted source must not stop a live jam.
    for (let b = 0; b < step.bars; b++) {
      if (tracks.some((id) => changes[id]?.enabled && (automation[id]?.gain?.[b] ?? changes[id]?.gain)))
        continue
      const hold =
        tracks.find((id) => changes[id]?.enabled) ??
        tracks.find((id) => song.parts[id].enabled && song.parts[id].gain > 0) ??
        'kick'
      const curve = automation[hold]?.gain
      if (curve) curve[b] = 0.22
      else changes[hold] = { enabled: true, gain: 0.34 }
    }
    return {
      kind: shape(score, i),
      bars: step.bars,
      changes,
      ...(Object.keys(automation).length ? { automation } : {}),
    }
  })
}
// Keep the source immutable. Fit whole phrases to the requested duration,
// then sample the gain and cutoff envelopes on the new bar grid.
function fitForm(form: Movement[], requested?: number): Movement[] {
  const length = lengthOf(form)
  if (requested == null || requested === length) return form
  const total = clamp(Math.round(requested), 2, maxBars)
  const target =
    total < form.length
      ? Array.from({ length: total }, (_, i) => form[Math.round((i * (form.length - 1)) / (total - 1))])
      : form
  const lengths = phraseLengths(target, total)
  return target.map((section, i) => {
    const bars = lengths[i]
    const next = copy(section)
    for (const lane of Object.values(next.automation ?? {})) {
      for (const field of ['gain', 'lpf'] as const) {
        const curve = lane[field]
        if (!curve) continue
        lane[field] = Array.from({ length: bars }, (_, index) => {
          const at =
            bars === 1 ? curve.length - 1 : Math.round((index * (curve.length - 1)) / (bars - 1))
          return curve[at]
        })
      }
    }
    return { ...next, bars }
  })
}
export function adaptScore(
  current: Song,
  ref: ScoreReference,
  language: Language,
  mode: Borrow = 'palette',
  requested?: number,
): Change {
  const t = textFor(language),
    score = ref.score
  const song = copy(current)
  const studyId = ref.id
  if (mode === 'form' && !score.passages.length) {
    return {
      studyId,
      reply: t(
        'This sketch has no timed sections. I can use its sound palette.',
        'Tässä kuviossa ei ole ajastettuja osia. Voin käyttää sen soundeja.',
      ),
    }
  }
  const only = typeof mode === 'number' ? mode : typeof mode === 'object' ? mode.effects : undefined
  const effectsOnly = mode === 'effects' || typeof mode === 'object'
  if (only == null) mix(song, score)
  if (mode === 'form') {
    const sections = fitForm(movements(song, score), requested)
    const bars = lengthOf(sections)
    const pattern =
      requested && requested !== score.cycles
        ? t('the section order', 'osien järjestystä')
        : score.timing === 'layers'
          ? t('independent fades and entries', 'raitojen eri aikaan alkavia muutoksia')
          : score.timing === 'masks'
            ? t('the layer masks', 'raitojen maskeja')
            : t('the section lengths', 'osien pituuksia')
    return {
      song,
      sections,
      studyId,
      reply: t(
        'I’ll follow ' +
          pattern +
          ' over ' +
          bars +
          ' bars at ' +
          song.bpm +
          ' BPM. The harmony comes from our jam.',
        'Seuraan ' +
          pattern +
          ' ' +
          bars +
          ' tahdin ajan. Pidän tempon ' +
          song.bpm +
          ' BPM ja sovitan uudet osuudet oman jamimme sävellajiin.',
      ),
    }
  }
  const names: string[] = []
  for (const id of tracks) {
    const list = lanes(score, id, undefined, only)
    if (!list.length) continue
    const base = song.parts[id],
      changes = patch(id, base, list, score, effectsOnly ? 'effects' : mode)
    if (typeof mode === 'object' && mode.key) {
      const field = mode.key === 'envelope' ? 'acidenv' : mode.key
      const amount = changes[field]
      const line = list[0].part.effects[mode.key]
      const label = trackName(id, language) + ' · ' + effectNames[mode.key][language === 'en' ? 0 : 1]
      if (amount == null || !line)
        return {
          studyId,
          reply: label + t(' is unavailable for this track.', ' ei ole käytettävissä tällä raidalla.'),
        }
      base[field] = amount
      const value = amount.toLocaleString(language === 'en' ? 'en-US' : 'fi-FI', {
        maximumFractionDigits: 2,
      })
      return {
        song,
        studyId: studyId + '#code#' + line,
        reply:
          label +
          ' ' +
          value +
          (field === 'lpf' ? ' Hz' : '') +
          (base.enabled ? '.' : t('. This track is muted.', '. Tämä raita on mykistetty.')),
      }
    }
    if (!effectsOnly) {
      if (!base.enabled) base.pattern = addPart(id, current, score)
      if (!base.gain || !base.enabled)
        base.gain = round(startSong.parts[id].gain * (isNote(id) ? 0.8 : 0.92))
      base.enabled = true
    }
    Object.assign(base, changes)
    if (changes.sample && only != null) names.push(factory.get(changes.sample)!.name)
    if (changes.wave) names.push(describeWave(changes.wave).title[language === 'en' ? 0 : 1])
  }
  if (only != null) {
    const target = score.parts[only]
    if (effectsOnly)
      return {
        song,
        studyId,
        reply:
          trackName(target.role, language) +
          ' · ' +
          t(
            'I’ll keep the sound and adapt only its effects.',
            'Sovitan vain tehosteet ja säilytän soittimen.',
          ),
      }
    const voice = names[0] ?? trackName(target.role, language)
    return {
      song,
      studyId,
      reply:
        t('I’ll adapt one layer to our groove. ', 'Sovitan yhden kerroksen tähän komppiin. ') +
        voice +
        '.',
    }
  }
  if (mode === 'effects')
    return {
      song,
      studyId,
      reply: t(
        'I’ll match the effects to our tracks and keep the instruments.',
        'Sovitan tehosteet nykyisille raidoille ja pidän soittimet ennallaan.',
      ),
    }
  const description = names.length ? names.join(' · ') + '. ' : ''
  return {
    song,
    studyId,
    reply:
      description +
      t(
        'I’ll use this palette with our own rhythm and harmony.',
        'Sovitan nämä soundit omaan rytmiin ja harmoniaan.',
      ),
  }
}
