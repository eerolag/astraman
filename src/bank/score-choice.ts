import { requestedForm, lengthOf } from '../music/form.ts'
import { textFor, trackName, type Language } from '../i18n.ts'
import { describeWave } from '../music/instruments.ts'
import { activeSpans, displaySpans, askedVoice, matchesVoice, sourceVoice } from './score-sounds.ts'
import { tracks, type Song, type Track } from '../music/score.ts'
import {
  foundEffects,
  effectNames,
  instrumentsOf,
  type ScoreMap,
  type SoundControl,
  type Technique,
  type Passage,
} from './score-map.ts'
import type { ScoreReference } from './scores.ts'
import type { Borrow } from './interpret.ts'

const affinity: [RegExp, RegExp][] = [
  [/trance|edm|eurodance|rave/, /trance|techno/],
  [/house|disco|dance|garage/, /dance|synth funk|trance/],
  [/dnb|drum.?and.?bass|jungle|breaks?|breakbeat/, /breakbeat|percussion|electronic/],
  [/ambient|avaru|tila|space|dream|chill|downtempo|atmos/, /ambient/],
  [/jazz|blues|swing|soul/, /blues|synth funk/],
  [/funk|boogie/, /synth funk/],
  [/rock|kitara|guitar|acoustic|folk|country/, /rock|bluegrass|blues/],
  [/hip.?hop|trip.?hop|lo.?fi|trap/, /hip hop|breakbeat/],
  [/game|8.?bit|peli|chiptune/, /game music/],
  [/rum[pm]|drums|percu|rytmi/, /percussion|breakbeat/],
  [/techno|tekno|acid|industrial/, /techno/],
]
export function scoreTags(score: ScoreMap) {
  return [
    'strudel',
    score.timing,
    ...instrumentsOf(score),
    ...(score.cycles ? ['structure', 'rakenne', 'sovitus', 'arrange'] : ['sketch', 'looppi', 'kuvio']),
    ...score.parts.flatMap((p) => [
      p.label,
      p.role,
      trackName(p.role, 'fi'),
      p.wave ?? '',
      ...(sourceVoice(p.sounds)?.names ?? []),
    ]),
    ...foundEffects(score).flatMap((k) => [k, ...effectNames[k]]),
  ]
}
const tags = new WeakMap<ScoreMap, string>()
function terms(score: ScoreMap) {
  if (!tags.has(score)) tags.set(score, scoreTags(score).join(' ').toLowerCase().replaceAll('_', ' '))
  return tags.get(score)!
}
export function fitsStyle(ref: ScoreReference, text: string) {
  const style = ref.style.toLowerCase(),
    q = text.toLowerCase()
  return (
    (!!style && q.includes(style)) || affinity.some(([re, genre]) => re.test(q) && genre.test(style))
  )
}
const whole =
  /rakente|rakenne|rakentu|osio|sovitu|sovita|kasaa|jaksot|section|arrang|form\b|structure|builds? up/
const fx = /efekt|tehost|effects?|fx\b|reverb|kaiku|kaiun|viive|viivettä|suoda|suoti|filter|delay/
const controls = [
  ['room', /kaiku|kaiun|kaikua|reverb|\broom\b/],
  ['delay', /viive|viivet|viivett|\bdelay/],
  ['lpf', /alipääst|low[ -]?pass|\blpf\b|suoda|suoti(?!nverho)|filter(?! envelope)/],
  ['envelope', /acidenv|filter envelope|suodinverho/],
  ['duck', /duck|dukk|sidechain|sivuketju/],
] as const
export function pickScore(
  pool: ScoreReference[],
  song: Song,
  query: string,
  turn: number,
  requireForm = false,
) {
  const q = query.toLowerCase()
  const tokens = q
    .split(/[^\p{L}\d]+/u)
    .filter(
      (w) =>
        w.length > 3 &&
        !/^(?:strudel|sound|raken|sovit|instrument|tekni|struct|biis|effec|efekt|taht|idea)/.test(w),
    )
  const active = tracks.filter((id) => song.parts[id].enabled)
  const instrument = askedVoice(q)
  const interest = pool
    .filter((x) => !requireForm || x.score.passages.length)
    .map((x) => {
      const score = x.score
      const roles = new Set(score.parts.map((p) => p.role))
      const match = tokens.some((k) => terms(score).includes(k))
      const exact = !!x.style && q.includes(x.style.toLowerCase())
      const priority =
        (exact ? 110 : fitsStyle(x, q) ? 55 : 0) +
        (match ? 22 : 0) +
        (instrument && score.parts.some((p) => matchesVoice(p, instrument)) ? 65 : 0) +
        (whole.test(q) && score.cycles ? 20 : 0) +
        (x.type === 'code' ? 8 : 0) +
        active.filter((id) => roles.has(id)).length * 1.6 +
        (active.length <= 2 && roles.has('bass') ? 3 : 0) -
        Math.min(24, Math.abs((x.bpm || song.bpm) - song.bpm) * 0.45)
      return { x, priority }
    })
    .sort((a, b) => b.priority - a.priority)
  const near = interest.filter((p) => interest[0].priority - p.priority < 8).slice(0, 5)
  return near.length ? near[turn % near.length].x : undefined
}

export function scoreRequest(
  pool: ScoreReference[],
  song: Song,
  text: string,
  turn: number,
  role?: Track,
  previous?: ScoreReference,
) {
  const q = text
    .toLowerCase()
    .replace(/[“”"’'«»]/g, '')
    .trim()
  if (/^(?:älä|ei |lopeta|poista|pois |undo|stop|remove |dont |do not |kumoa)/.test(q)) return
  const strudel = /(?:^|\s)strudel(?:ista|istä|in|illa|illä|ia|iin|a|s)?(?=[\s?!,.-]|$)/u.test(q)
  if (/(?:sine|square|saw|triangle|sound|radio|synth|ocean|ääni|sini)[ -]+waves\b/.test(q) && !strudel)
    return
  const showCode =
    /^(?:näytä|avaa|hae|show|open|let me see|view|can i see|voinko nähdä|voitko näyttää)\s/.test(q) &&
    /(?:koodi|code|source|lähdeteksti)/.test(q)
  const again =
    previous &&
    /(?:^|\s)(?:sen|se|siitä|saman|samasta|tuon|tästä|äskeisen|its|it|that one|the same|that example|that track|that piece|this example)(?:\s|$|[.!?])/.test(
      q,
    )
  const voice = askedVoice(q)
  const keys = controls.filter(([, test]) => test.test(q))
  const effect = keys.length === 1 ? keys[0][0] : undefined
  const titleInQuery = (title: string) => {
    const pos = q.indexOf(title)
    if (title.length < 3 || pos < 0 || (pos > 0 && !/\s/.test(q[pos - 1]))) return false
    return /^(?:n|in|sta|stä|ista|istä|ssa|ssä|issa|issä|lle|a|ä|s)?(?=[\s!?,.-]|$)/u.test(
      q.slice(pos + title.length),
    )
  }
  const named = pool
    .filter((x) => {
      const title = x.name
        .toLowerCase()
        .replace(/[“”"’'«»]/g, '')
        .trim()
      if (titleInQuery(title)) return true
      // Short titles for unambiguous works in the bundled collection.
      const short = title.split(' ')[0]
      return (
        x.type === 'score' &&
        ['sunbeams', 'threadchains', 'inspiritus'].includes(short) &&
        titleInQuery(short)
      )
    })
    .sort((a, b) => b.name.length - a.name.length)[0]
  if (
    !named &&
    !strudel &&
    !(showCode && previous) &&
    !(
      again &&
      (voice ||
        effect ||
        whole.test(q) ||
        fx.test(q) ||
        /sound|soittim|instrument|teknii|palett/.test(q))
    )
  )
    return
  const duration = /\d+\s*(?:[- ]?tah[dt]|[- ]?bars?|min|sek|sec|:\d\d)/.test(q)
  const intent = named ? q.replace(named.name.toLowerCase(), '') : q
  const form = whole.test(voice || effect ? intent.replace(/^sovita /, '') : intent) || duration
  const explain =
    /^(?:kerro|mitä|mikä|missä|milloin|koska|miten|kuinka|näytä|selitä|analysoi|what|when|where|how|explain|show|describe|analy[sz]e|why)(?=\s|$)/u.test(
      q,
    )
  const apply =
    /^(?:(?:voitko|voisitko|can you|could you|please) )?(?:ota|poimi|lainaa|laina[at]|käytä|kokeile|sovita|tee|rakenna|hae|lisää|muuta|try |use |add |borrow |adapt |match |take |make |apply |arrange |build )/.test(
      q,
    )
  if (!apply && !explain && !showCode) return
  if (
    !named &&
    !form &&
    !voice &&
    !role &&
    !effect &&
    !showCode &&
    !fx.test(q) &&
    !/opit|malli|esimer|inspira|sound|soitti|tekni|idea|timbre|instrument|palett|palette|esiku|learn|sketch|kuvio/.test(
      q,
    )
  )
    return
  const relevant = (p: ScoreMap['parts'][number]) =>
    (voice ? matchesVoice(p, voice) : role ? p.role === role : !!effect) &&
    (!effect || !!p.effects[effect])
  const focused = voice || role || effect ? pool.filter((r) => r.score.parts.some(relevant)) : []
  const ref =
    named ??
    (again || (showCode && previous) ? previous : undefined) ??
    pickScore(focused.length ? focused : pool, song, q, turn, form)
  if (!ref) return
  const indices = ref.score.parts.flatMap((p, i) => (relevant(p) ? [i] : []))
  const index = indices[0] ?? -1
  const topic =
    !effect && !voice && !role && explain && !showCode
      ? fx.test(intent)
        ? 'effects'
        : /sounds?|soitti|soitin|instrument|timbre|palette|paletti/.test(intent)
          ? 'instruments'
          : undefined
      : undefined
  const focus: StudyFocus | undefined = indices.length
    ? { indices, names: voice?.names, effect, list: fx.test(q) && !effect }
    : topic
      ? { indices: ref.score.parts.map((_, i) => i), topic }
      : undefined
  const mode: Borrow | 'explain' | 'missing' | 'code' = showCode
    ? 'code'
    : (voice || role || effect) && index < 0 && !form
      ? 'missing'
      : explain
        ? 'explain'
        : form
          ? 'form'
          : index >= 0
            ? fx.test(q) || effect
              ? effect
                ? { effects: index, key: effect }
                : { effects: index }
              : index
            : fx.test(q)
              ? 'effects'
              : 'palette'
  const bars = duration ? lengthOf(requestedForm(text, song.bpm)) : undefined
  return { ref, mode, role, bars, focus }
}

// Refer to a specific instruction in a sounding layer. Never narrate arbitrary
// user-supplied variable names, file names or strings.
export function scoreLesson(score: ScoreMap, language: Language, passage?: Passage, role?: Track) {
  const t = textFor(language)
  const group = score.parts.filter(
    (p, i) => (!passage || passage.levels[i] > 0) && (!role || p.role === role),
  )
  const p =
    group.find((p) => p.sweep) ??
    group.find((p) => p.motion.includes('lpf')) ??
    group.find((p) => p.effects.duck) ??
    group.find((p) => p.effects.delay && p.effects.room) ??
    group.find((p) => p.effects.fm || p.effects.envelope || p.effects.phaser) ??
    group[0] ??
    score.parts[0]
  const point = (key: Technique, what: string) => ({
    line: p.effects[key] ?? p.line,
    role: p.role,
    what,
  })
  const { effects: e, settings: v } = p
  if (p.sweep) {
    const [a, b] = p.sweep
    return point(
      'lpf',
      (b > a
        ? t('The tone brightens as the filter opens', 'Sointi kirkastuu, kun suodin avautuu')
        : t('The top end softens as the filter closes', 'Yläpää pehmenee, kun suodin sulkeutuu')) +
        ' (' +
        a +
        ' → ' +
        b +
        ' Hz).',
    )
  }
  if (p.motion.includes('lpf')) {
    if (e.slider && v.lpf)
      return point(
        'slider',
        t('A slider sets the low-pass cutoff at ', 'Liukusäädin asettaa alipäästön rajaksi ') +
          Math.round(v.lpf) +
          ' Hz.',
      )
    return point(
      'lpf',
      t(
        'The low-pass filter moves independently of the notes, so the same phrase changes colour.',
        'Alipäästösuodin liikkuu sävelistä riippumatta. Sama kuvio vaihtaa sävyä.',
      ),
    )
  }
  if (e.duck)
    return point(
      'duck',
      t(
        'Ducking makes the other layers dip around a drum hit.',
        'Dukkaus vaimentaa muita kerroksia hetkeksi rummun iskun kohdalla.',
      ),
    )
  if (e.delay && e.room) {
    const amount =
      v.delay && v.room
        ? ' (' + Number(v.delay.toFixed(2)) + ' / ' + Number(v.room.toFixed(2)) + ')'
        : ''
    return point(
      'delay',
      t(
        'Delay repeats the attack and reverb softens its tail',
        'Viive toistaa alukkeen ja tilakaiku pehmentää häntää',
      ) +
        amount +
        '.',
    )
  }
  if (e.fm)
    return point(
      'fm',
      t(
        'Frequency modulation adds a brighter edge to the tone.',
        'Taajuusmodulaatio tuo ääneen yläsäveliä.',
      ),
    )
  if (e.envelope)
    return point(
      'envelope',
      t(
        'The filter opens with each attack, then closes.',
        'Suodin käy auki jokaisen iskun alussa ja sulkeutuu sitten.',
      ),
    )
  if (e.phaser)
    return point(
      'phaser',
      t('A phaser gives held sounds a slow swirl.', 'Phaser saa pitkät äänet aaltoilemaan.'),
    )
  if (e.variation)
    return point(
      'variation',
      t(
        'Chance introduces small variations between repeats.',
        'Satunnaisuus muuntelee kuvion toistoja.',
      ),
    )
  if (e.voicing)
    return point(
      'voicing',
      t('The chord voices are distributed across registers.', 'Sointusävelet jaetaan eri korkeuksille.'),
    )
  if (e.mask)
    return point(
      'mask',
      t(
        'A mask lets the layer drop out while the others continue.',
        'Maski jättää väliin osan iskuista muiden raitojen jatkaessa.',
      ),
    )
  if (e.room)
    return point(
      'room',
      t('Reverb leaves a soft tail between attacks.', 'Tilakaiku jättää pehmeän hännän iskujen väliin.'),
    )
  if (e.pan)
    return point(
      'pan',
      t(
        'Panning gives this layer its own place in the stereo image.',
        'Panorointi sijoittaa kerroksen stereokuvaan.',
      ),
    )
  return {
    role: p.role,
    line: p.line,
    what: t('This line sets the sound of one layer.', 'Tämä rivi määrittää yhden kerroksen soundin.'),
  }
}
export type StudyFocus = {
  indices: number[]
  names?: [string, string]
  effect?: SoundControl
  list?: boolean
  topic?: 'effects' | 'instruments'
}

function productionTools(score: ScoreMap, language: Language, topic: NonNullable<StudyFocus['topic']>) {
  const slot = language === 'en' ? 0 : 1
  const t = textFor(language)
  const rows = tracks.flatMap((role) => {
    const parts = score.parts.filter((p) => p.role === role)
    if (!parts.length) return []
    const title = trackName(role, language)
    const list =
      topic === 'effects'
        ? foundEffects({ ...score, parts })
            .filter((k) => !['scope', 'pianoroll', 'gain', 'slider'].includes(k))
            .map((k) => effectNames[k][slot])
        : parts.map(
            (p) => sourceVoice(p.sounds)?.names[slot] ?? (p.wave && describeWave(p.wave).title[slot]),
          )
    const names = [...new Set(list.filter(Boolean))]
    if (topic === 'effects' && !names.length) return []
    return [
      title +
        (names.length ? ' · ' + names.slice(0, 5).join(', ') + (names.length > 5 ? ' …' : '') : ''),
    ]
  })
  return (
    rows.join('\n') ||
    t('I couldn’t identify any effects in this code.', 'En tunnistanut koodista tehosteita.')
  )
}

function describeEffect(item: ScoreMap['parts'][number], key: SoundControl, language: Language) {
  const t = textFor(language)
  const v = item.settings[key]
  const amount =
    v == null
      ? ''
      : ' (' +
        v.toLocaleString(language === 'fi' ? 'fi-FI' : 'en-US', { maximumFractionDigits: 2 }) +
        (key === 'lpf' ? ' Hz' : '') +
        ')'
  if (key === 'lpf' && (item.sweep || item.motion.includes('lpf'))) return undefined
  const message = {
    room: t('Reverb gives the notes a shared space', 'Tilakaiku sitoo äänet samaan tilaan'),
    delay: t('Delay fills gaps with quieter repeats', 'Viive täyttää taukoja hiljaisemmilla toistoilla'),
    lpf: t('A low-pass filter softens the upper harmonics', 'Alipäästösuodin pehmentää ylä-ääniä'),
    envelope: t('The filter opens for each attack', 'Suodin aukeaa jokaisen äänen alussa'),
    duck: t('Ducking makes space for the attack of the drum', 'Dukkaus antaa tilaa rummun iskulle'),
  }[key]
  return { line: item.effects[key] ?? item.line, what: message + amount + '.' }
}

export function explainPart(score: ScoreMap, focus: StudyFocus, language: Language) {
  const t = textFor(language)
  if (focus.topic) return { line: 0, reply: productionTools(score, language, focus.topic) }
  const parts = focus.indices.map((i) => score.parts[i])
  const item = parts[0]
  const slot = language === 'en' ? 0 : 1
  const lesson =
    (focus.effect && describeEffect(item, focus.effect, language)) ??
    scoreLesson({ ...score, parts: focus.effect ? [item] : parts }, language)
  const roles = [...new Set(parts.map((p) => trackName(p.role, language)))].join(' / ')
  const name =
    focus.names?.[slot] ??
    (focus.effect ? effectNames[focus.effect][slot] + ' · ' + roles : trackName(item.role, language))
  const spans = activeSpans(score, focus.indices)
  const peak = Math.max(
    0,
    ...score.passages.map((s) => focus.indices.filter((i) => s.levels[i] > 0).length),
  )
  const ranges = peak > 1 ? activeSpans(score, focus.indices, peak) : []
  const title = name + (spans.length ? t(' · bars ', ' · tahdit ') + displaySpans(spans) : '') + '. '
  const density =
    peak > 1
      ? t('Bars ', 'Tahdit ') + displaySpans(ranges) + ' · ' + peak + t(' layers. ', ' kerrosta. ')
      : ''
  const voice = item.wave && describeWave(item.wave).title[slot]
  const fx = foundEffects({ ...score, parts }).filter(
    (k) => !['scope', 'pianoroll', 'slider', 'mask', 'gain'].includes(k),
  )
  const note =
    focus.list && fx.length
      ? fx.map((k) => effectNames[k][slot]).join(' · ') + '.'
      : voice && focus.names && voice !== name && !focus.effect
        ? t('For this jam I’d use ', 'Tähän jamiin valitsisin soundin ') + voice + '.'
        : ''
  return { line: lesson.line, reply: (title + density + lesson.what + ' ' + note).trim() }
}
export function describeScore(score: ScoreMap, language: Language, role?: Track) {
  const t = textFor(language)
  const { passages: form } = score
  let formText = ''
  if (score.timing === 'layers')
    formText =
      t('Layers change independently over ', 'Raidat muuttuvat itsenäisesti ') +
      score.cycles +
      t(' observed cycles. ', ' syklin tarkastelujaksolla. ')
  else if (score.timing === 'masks')
    formText =
      t('Time masks bring layers in and out over ', 'Maskit tuovat raitoja mukaan ja pois ') +
      score.cycles +
      t(' cycles. ', ' syklin aikana. ')
  else if (form.length)
    formText =
      t('Section lengths in bars are ', 'Osien pituudet tahteina ovat ') +
      form.map((s) => s.bars).join(' + ') +
      '. '
  else formText = t('A repeating sketch. ', 'Toistuva kuvio. ')
  const lesson = scoreLesson(score, language, undefined, role)
  return (
    formText +
    trackName(lesson.role, language) +
    ' · ' +
    t('line ', 'rivi ') +
    lesson.line +
    '. ' +
    lesson.what
  )
}
