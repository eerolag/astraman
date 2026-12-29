import { browserEdition } from './platform.ts'
import { link } from './voice/link.ts'
import { hasScore, type ScoreReference } from './bank/scores.ts'
import { adaptScore, scoreHint, type Borrow } from './bank/interpret.ts'
import {
  describeScore,
  explainPart,
  fitsStyle,
  pickScore,
  scoreRequest,
  type StudyFocus,
} from './bank/score-choice.ts'
import { widgetsFor, type Field, type View } from './music/widgets.ts'
import { Engine, renderSongs, asWave } from './music/engine.ts'
import { countIn, starter, nextBeat } from './music/starters.ts'
import type { MusicalIdea } from './music/ideas.ts'
import { studyFor } from './bank/studies.ts'
import { namedPack, requiresCredit, packs } from './bank/stock.ts'
import { bank } from './bank/bank.ts'
import { warm, idsIn, clipFor, prepare, sampleInfo } from './bank/cache.ts'
import {
  Musician,
  inStyle,
  closestReferences,
  referenceChange,
  fromSample,
  requestForSamples,
  roleIn,
  type Palette,
} from './bank/selection.ts'
import { originals, scorePhrases } from './bank/editions.ts'
import type { Asset, Reference, Sample } from './bank/references.ts'
import { changeMix, knobs, neutral, knobTitle, type Mix, type Knob } from './music/motion.ts'
import { wantsForm, requestedForm } from './music/form.ts'
import { copy, startSong, codeOf, tracks } from './music/score.ts'
import type { Song, Track } from './music/score.ts'
import { parseCode, validate } from './music/patterns.ts'
import { changeFor, improvise, styleOf, styleNames, localAlternative } from './music/commands.ts'
import { duckChange } from './music/ducking.ts'
import { borrowIdea, describeIdea, relevantExamples } from './music/examples.ts'
import { swapSound, type Sound } from './music/sounds.ts'
import { makeArrangement, editArrangement } from './music/arrangement.ts'
import type { Arrangement } from './music/arrangement.ts'
import { sectionAt, namedSection } from './music/form.ts'
import type { VoiceMode, Change } from './music/jam.ts'
import { Narrator } from './voice/sound.ts'
import { preferredAudio } from './voice/voices.ts'
import { isComposer, preferredComposer, type ComposerRoute, type Composer } from './voice/composer.ts'
import type { OpenAIVoice, Speaker } from './voice/voices.ts'
import { Live, post } from './voice/live.ts'
import { readProposal } from './voice/contract.ts'
import { InvalidProposal, isSurprise } from './voice/schema.ts'
import { Library, displayName } from './library.ts'
import type { Entry, Version } from './library.ts'
import {
  preferredLanguage,
  textFor,
  sectionList,
  defaultTitle,
  sectionName,
  localError,
} from './i18n.ts'
import type { Language } from './i18n.ts'
import { SessionRecorder, saveFile, downloadTake } from './music/record.ts'

export type Message = {
  studyId?: string
  role: 'user' | 'assistant'
  content: string
  spoken?: boolean
  id: number
  local?: boolean
}
type State = {
  title: string
  song: Song
  style?: string
  playing: boolean
  volume: number
  messages: Message[]
  undoable: boolean
  automatic: boolean
  voice: VoiceMode
  speaker: Speaker
  callVoice: OpenAIVoice
  liveComposer: Composer
  chatComposer: Composer
  liveAudio: boolean
  liveEditing: boolean
  speechVolume: number
  previewing: boolean
  gpt: boolean
  available: boolean
  managed: boolean
  live: 'off' | 'starting' | 'on' | 'closing'
  busy: boolean
  exporting: boolean
  notice: string
  language: Language
  plan?: Arrangement
  step: number
  repeat: boolean
  ended: boolean
  entries: Entry[]
  entryId?: string
  recording: 'off' | 'starting' | 'on' | 'saving'
  recordAt: number
}
function initial(language: Language, song: Song): State {
  return {
    title: defaultTitle(language),
    song,
    playing: false,
    volume: 0.7,
    messages: [],
    undoable: false,
    automatic: false,
    voice: 'off',
    ...preferredAudio(),
    ...(browserEdition ? { speaker: 'robot' as const } : {}),
    chatComposer: 'luna',
    liveComposer: 'luna',
    liveAudio: false,
    liveEditing: false,
    previewing: false,
    gpt: false,
    available: false,
    managed: false,
    live: 'off',
    busy: false,
    exporting: false,
    notice: '',
    language,
    step: 0,
    repeat: false,
    ended: false,
    entries: [],
    recording: 'off',
    recordAt: 0,
  }
}
type Fader = Track | Knob | 'bpm' | `${Track}.${Field}`
type Previous = Version & { step: number; entryId?: string }
export class Session {
  private beat = nextBeat()
  private opening = starter(this.beat)
  state: State = initial(preferredLanguage(), this.opening)
  engine = new Engine(this.opening)
  get welcome() {
    return countIn(this.opening, this.state.language)
  }
  private musician = new Musician()
  private palette: Palette = {}
  private pendingStart = 0
  private narrator = new Narrator(this.engine, (text) => this.notify(text))
  private recorder = new SessionRecorder()
  private library = new Library()
  private listeners = new Set<() => void>()
  private history: Previous[] = []
  private msgId = 0
  private nextJam = 8
  private turn = 0
  private exampleTurn = 0
  private revision = 0
  private restore?: { song: Song; bar: number }
  private currentLive?: Live
  private linkStart = 0
  private readonly chosen: Partial<Record<ComposerRoute, Composer>> = {
    chatComposer: preferredComposer('chatComposer'),
    liveComposer: preferredComposer('liveComposer'),
  }
  private liveIndicator = 0
  private liveWaitingUntil = 0
  private request?: AbortController
  private clearNotice = 0
  private lastFader = ''
  private lastChange = 0
  private spokenTurns: Partial<Record<Message['role'], { id: number; end: number }>> = {}
  private lastVolume = 0.7
  private lastSpeechVolume = 0.8
  private syncTimer = 0

  constructor() {
    if (browserEdition)
      link.subscribe(() => {
        if (link.snapshot().status === 'linked') {
          this.linkStart = this.msgId
          this.update(
            {
              available: true,
              gpt: false,
              chatComposer: this.chosen.chatComposer ?? 'luna',
              liveComposer: this.chosen.liveComposer ?? 'luna',
            },
            false,
          )
        } else if (this.state.available) {
          this.cancelChat()
          this.hangUp()
          this.narrator.stop()
          this.update({ available: false, gpt: false, speaker: 'robot', previewing: false }, false)
          this.notify(
            this.t(
              'OpenAI disconnected. Local mode is on.',
              'OpenAI-yhteys suljettiin. Paikallistila on käytössä.',
            ),
          )
        }
      })
    this.musician.remember(this.state.song)
    this.engine.setSpeechVolume(this.state.speechVolume)
    this.engine.waitingForEdit = () =>
      this.state.busy || (this.state.live === 'on' && performance.now() < this.liveWaitingUntil)
    this.engine.onStep = (step) => {
      const plan = this.state.plan
      if (!plan) return
      const previous = sectionAt(plan.sections, this.state.step)
      const now = sectionAt(plan.sections, step)
      const newSection = previous.index !== now.index
      this.update({ step, song: plan.bars[step], ended: false }, newSection)
      if (newSection && now.section.bars >= 3 && !this.state.busy) {
        const narration = {
          intro: this.t('I’ll open with the pulse.', 'Aloitan tasaisella sykkeellä.'),
          groove: this.t('The bass now locks in with the drums.', 'Basso liittyy komppiin.'),
          build: this.t(
            'The snare speeds up as the filter opens.',
            'Virveli tihenee ja suodin avautuu.',
          ),
          break: this.t('I’ll leave space for the chords.', 'Jätän nyt tilaa soinnuille.'),
          drop: this.t('Here comes the bass again.', 'Nyt basso palaa.'),
          verse: this.t('I’ll thin out the texture for the verse.', 'Kevennän säkeistön säestystä.'),
          bridge: this.t('A quieter turn before we come back.', 'Rauhoitan hetkeksi ennen paluuta.'),
          chorus: this.t('I’ll bring the melody forward.', 'Nostan melodian esiin.'),
          outro: this.t('I’ll let the last chord ring out.', 'Annan viimeisen soinnun soida loppuun.'),
        }
        this.say(narration[now.section.kind])
      }
    }
    this.engine.onEnd = () => {
      const { plan } = this.state
      if (!plan) return
      const step = plan.bars.length - 1
      this.update({
        song: plan.bars[step],
        step,
        playing: false,
        repeat: false,
        ended: true,
        automatic: false,
      })
    }
    if (typeof window !== 'undefined') {
      if (typeof indexedDB !== 'undefined') void bank.load()
      this.applyLocale()
      if (this.library.entries.length) this.state = { ...this.state, entries: this.library.entries }
    }
  }
  get t() {
    return textFor(this.state.language)
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  snapshot = () => this.state
  private update(patch: Partial<State>, sync = true) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn())
    if (
      sync &&
      this.currentLive &&
      (patch.song || patch.playing !== undefined || patch.automatic !== undefined || patch.language)
    ) {
      clearTimeout(this.syncTimer)
      this.syncTimer = window.setTimeout(() => this.currentLive?.update(), 240)
    }
  }
  private applyLocale() {
    if (typeof document === 'undefined') return
    document.documentElement.lang = this.state.language
    document.title = this.t('Astraman · Live studio', 'Astraman · Livestudio')
  }
  language(language: Language) {
    if (language === this.state.language) return
    this.narrator.stop()
    const title =
      this.state.title === defaultTitle(this.state.language) ? defaultTitle(language) : this.state.title
    this.update({ language, title })
    this.applyLocale()
    try {
      localStorage.setItem('astraman.language', language)
    } catch {
      this.notify(
        this.t('Language is set for this tab only.', 'Kielivalinta säilyy vain tällä välilehdellä.'),
      )
    }
  }
  private error(reason: string) {
    return localError(reason, this.state.language)
  }
  async status() {
    if (browserEdition) return
    try {
      const data = await (await fetch('/api/status', { cache: 'no-store' })).json()
      const base = isComposer(data.composer) ? data.composer : 'luna'
      this.update({
        available: !!data.gpt,
        managed: !!data.managed,
        chatComposer: this.state.busy ? this.state.chatComposer : (this.chosen.chatComposer ?? base),
        liveComposer:
          this.state.live !== 'off' ? this.state.liveComposer : (this.chosen.liveComposer ?? base),
      })
    } catch {
      this.update({ available: false })
    }
  }
  notify(message: string) {
    clearTimeout(this.clearNotice)
    this.update({ notice: message })
    this.clearNotice = window.setTimeout(() => this.update({ notice: '' }), 5500)
  }
  title(name: string) {
    this.update({ title: name.trim().slice(0, 40) || defaultTitle(this.state.language) })
    this.remember()
  }
  volume(value: number) {
    if (value > 0) this.lastVolume = value
    this.engine.setVolume(value)
    this.update({ volume: value })
  }
  mute() {
    this.volume(this.state.volume ? 0 : this.lastVolume)
  }
  private rememberAudio(key: 'speaker' | 'callVoice' | 'speechVolume') {
    try {
      localStorage.setItem('astraman.' + key, String(this.state[key]))
    } catch {
      /* Still usable in this tab. */
    }
  }
  speechVolume(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 1) return
    if (value) this.lastSpeechVolume = value
    else if (this.state.speechVolume) this.lastSpeechVolume = this.state.speechVolume
    this.engine.setSpeechVolume(value)
    this.narrator.setVolume(value)
    this.update({ speechVolume: value }, false)
    this.rememberAudio('speechVolume')
  }
  muteSpeech() {
    this.speechVolume(this.state.speechVolume ? 0 : this.lastSpeechVolume)
  }
  speaker(value: Speaker) {
    if (value !== 'robot' && !this.state.available) return
    this.narrator.stop()
    this.update({ speaker: value }, false)
    this.rememberAudio('speaker')
  }
  callVoice(value: OpenAIVoice) {
    if (this.state.live !== 'off') return
    this.update({ callVoice: value }, false)
    this.rememberAudio('callVoice')
  }
  composer(route: ComposerRoute, value: Composer) {
    if (!isComposer(value) || !this.state.available) return
    if (route === 'liveComposer' ? this.state.live !== 'off' : this.state.busy) return
    this.chosen[route] = value
    this.update({ [route]: value }, false)
    try {
      localStorage.setItem('astraman.' + route, value)
    } catch {
      // The in-memory choice is kept through status refreshes and new jams.
    }
  }
  private version(): Version {
    const { plan, title, song, style } = this.state
    return { title, song: plan?.source ?? song, style, sections: plan?.sections }
  }
  private remember(group = false) {
    const wasFailed = this.library.failed
    const saved = this.library.save(
      this.version(),
      this.state.language,
      group ? this.state.entryId : undefined,
      this.history.at(-1),
    )
    this.update({ entries: this.library.entries, entryId: saved.id }, false)
    if (this.library.failed && !wasFailed)
      this.notify(
        this.t(
          'Browser storage is full. New patterns will only stay in this tab.',
          'Selaimen tila on täynnä. Uudet kuviot säilyvät vain tällä välilehdellä.',
        ),
      )
    return saved
  }
  private beforeChange(fader: Fader | undefined = undefined) {
    const key = fader
      ? (this.state.plan
          ? String(sectionAt(this.state.plan.sections, this.state.step).index) + '-'
          : '') + fader
      : ''
    const group = !!key && this.lastFader === key && performance.now() - this.lastChange < 750
    if (!this.state.entryId) this.remember()
    if (!group)
      this.history = [
        ...this.history.slice(-39),
        { ...this.version(), step: this.state.step, entryId: this.state.entryId },
      ]
    this.lastFader = key
    this.lastChange = performance.now()
    this.revision++
    return group
  }
  private install(v: Version, step = 0, entryId?: string, plan?: Arrangement) {
    const resolved = plan ?? (v.sections ? makeArrangement(v.song, v.sections) : undefined)
    const song = resolved ? resolved.bars[step] : v.song
    validate(song)
    this.restore = undefined
    this.lastFader = ''
    if (resolved && this.state.playing) this.engine.sequence(resolved, step)
    else this.engine.setSong(song)
    if (song.bpm !== this.state.song.bpm) this.currentLive?.voice(this.state.voice, song.bpm)
    this.update({
      title: v.title,
      song,
      plan: resolved,
      step,
      entryId,
      style: v.style,
      ended: false,
      repeat: false,
      automatic: false,
      undoable: this.history.length > 0,
    })
    if (!entryId) this.remember()
  }
  refreshHistory() {
    try {
      if (!this.library.failed) this.library.refresh()
    } catch {
      /* Keep the in-memory versions */
    }
    this.update({ entries: this.library.entries }, false)
    this.currentLive?.update(true)
  }
  star(id: string, on: boolean) {
    const saved = this.library.star(id, on)
    if (!saved) return
    this.lastFader = ''
    this.exampleTurn = 0
    this.update({ entries: this.library.entries }, false)
    this.currentLive?.update(true)
    if (this.library.failed)
      this.notify(this.t('Star saved in this tab only.', 'Tähtivalinta säilyy vain tällä välilehdellä.'))
  }
  useExample(id?: string) {
    const { entries, song, language } = this.state
    const entry = id && entries.find((e) => e.id === id && e.starred)
    const examples = entry ? relevantExamples([entry], song) : id ? [] : relevantExamples(entries, song)
    if (!examples.length) {
      this.apply({
        reply: this.t(
          'Star a pattern in History first. I’ll use its feel for a new variation.',
          'Merkitse ensin kuvio tähdellä historiassa. Poimin siitä idean uuteen muunnelmaan.',
        ),
      })
      return
    }
    this.cancelChat()
    const pos = this.exampleTurn++
    const idea = borrowIdea(
      song,
      examples[pos % examples.length],
      Math.floor(pos / examples.length),
      language,
    )
    this.apply(
      idea ?? {
        reply: this.t('Choose a pattern with audible parts.', 'Valitse kuvio, jossa on soivia raitoja.'),
      },
    )
  }
  private variation(song: Song) {
    const { entries, language } = this.state
    const examples = relevantExamples(entries, song)
    const pos = this.exampleTurn++
    const next = examples.length
      ? borrowIdea(song, examples[pos % examples.length], Math.floor(pos / examples.length), language)
      : undefined
    if (next) return next
    const ref = bank.state.auto ? this.references()[0] : undefined
    const change = ref ? referenceChange(song, ref, pos, language) : improvise(song, this.turn, language)
    if (change.song && !ref?.score)
      change.song = this.musician.vary(
        change.song,
        bank.pool(),
        this.state.style || ref?.style || '',
        examples,
      )
    return change
  }
  private scorePool() {
    return [
      ...bank.state.items.filter(
        (item): item is ScoreReference => item.type !== 'sample' && hasScore(item),
      ),
      ...bank.scores,
    ]
  }
  private priorScore() {
    const recent = this.state.messages.slice(-5).findLast((m) => m.studyId)
    return recent ? this.scorePool().find((x) => x.id === recent.studyId?.split('#')[0]) : undefined
  }
  useScore(
    ref: ScoreReference,
    mode: Borrow | 'explain' | 'missing' | 'code',
    role?: Track,
    bars?: number,
    focus?: StudyFocus,
  ) {
    this.cancelChat()
    if (mode === 'code') {
      const target = focus && ref.score.parts[focus.indices[0]]
      const line = target && ((focus?.effect && target.effects[focus.effect]) || target.line)
      this.apply({
        reply: this.t(
          'Open the source below to inspect, copy or save it.',
          'Avaa lähdekoodi alla olevasta linkistä. Voit kopioida tai tallentaa sen.',
        ),
        studyId: ref.id + '#code' + (line ? '#' + line : ''),
      })
      return
    }
    if (mode === 'missing') {
      this.apply({
        reply: this.t(
          'I could not identify that instrument or effect in the code.',
          'En tunnistanut tätä soitinta tai tehostetta koodista.',
        ),
        studyId: ref.id,
      })
      return
    }
    if (mode === 'explain') {
      if (focus) {
        const { line, reply } = explainPart(ref.score, focus, this.state.language)
        this.apply({ reply, studyId: ref.id + (focus.topic ? '#tracks' : '#code#' + line) })
        return
      }
      this.apply({ reply: describeScore(ref.score, this.state.language, role), studyId: ref.id })
      return
    }
    this.engine.unlock()
    this.exampleTurn++
    const { plan, song, language } = this.state
    const base = mode === 'form' && plan ? plan.source : song
    this.apply(adaptScore(base, ref, language, mode, bars))
    this.musician.remember(this.state.song)
  }
  private references(text = '') {
    const { song, style } = this.state
    const rows = bank.state.items.filter((item): item is Reference => item.type !== 'sample')
    const request = inStyle(text, style)
    const refs = closestReferences([...rows, ...bank.originals], song, request, this.exampleTurn)
    const turn = this.turn + this.exampleTurn
    if (!rows.length && turn % 3 === 2) refs.unshift(studyFor(song, request, turn))
    const score = pickScore(this.scorePool(), song, request, this.exampleTurn)
    if (score && !rows.length && (turn % 3 === 1 || fitsStyle(score, request))) refs.unshift(score)
    return refs
  }
  useReference(ref: Reference, whole = false) {
    this.cancelChat()
    if (hasScore(ref)) return this.useScore(ref, whole ? 'form' : 'palette')
    if (whole && ref.version) {
      this.engine.unlock()
      this.beforeChange()
      this.install(copy(ref.version))
      this.play()
      this.addMessage(
        'assistant',
        this.t('I’ll play this piece from the beginning.', 'Soitan tämän kappaleen alusta.'),
      )
    } else {
      this.apply(referenceChange(this.state.song, ref, this.exampleTurn++, this.state.language))
    }
  }
  async useSample(item: Sample, id = item.audio.role) {
    this.engine.unlock()
    this.cancelChat()
    const rev = this.revision
    const loaded = await warm(item.id)
    if (!loaded) {
      this.notify(this.t('Could not load this sound.', 'Ääntä ei saatu ladattua.'))
      return false
    }
    if (rev !== this.revision) return false
    this.setSong(fromSample(this.state.song, id, item.id))
    this.musician.remember(this.state.song)
    this.holdEditedEnd()
    this.play()
    return true
  }
  pickSamples(assets: Asset[], id?: Track, request = '') {
    this.engine.unlock()
    this.cancelChat()
    const { song, style } = this.state
    const usable = assets.filter((x) => x.type === 'sample' && !requiresCredit(x))
    const result = this.musician.playSamples(song, usable, inStyle(request, style), id, true, true)
    if (!result.count) {
      const reply = this.t(
        'No close match. Check tempo, track and root note, or select a sound by hand.',
        'Sopivaa ääntä ei löytynyt. Tarkista tempo, raita ja perussävel tai valitse ääni itse.',
      )
      if (!request) this.notify(reply)
      else this.apply({ reply })
      return false
    }
    this.musician.remember(result.song)
    if (!request) {
      // The library button is a mixer action. Changing a filter and trying
      // again should not fill the chat or trigger a paid narration.
      this.setSong(result.song)
      this.holdEditedEnd()
      this.play()
      return true
    }
    const names = tracks.flatMap((track) => {
      if (song.parts[track].sample === result.song.parts[track].sample) return []
      const picked = sampleInfo(result.song.parts[track].sample)
      return picked?.pack
        ? [picked.pack === 'tr808' ? packs.tr808.title : picked.name.replace(/ [A-G][b#]?\d$/, '')]
        : []
    })
    const label = [...new Set(names)].join(' + ')
    this.apply({
      song: result.song,
      reply: label
        ? label +
          this.t(
            ' · I’ll keep the rhythm and change the tone.',
            ' · Vaihdan sointiväriä ja säilytän rytmin.',
          )
        : this.t(
            'I’ll use sounds from your library and keep the groove.',
            'Poimin äänet kirjastostasi ja pidän rytmin ennallaan.',
          ),
    })
    return true
  }
  releaseSample(id: Track) {
    this.setSong(fromSample(this.state.song, id))
    if (this.state.playing) this.holdEditedEnd()
  }
  bankChanged() {
    this.currentLive?.update(true)
  }
  rename(id: string, name: string) {
    this.library.name(id, name)
    this.lastFader = ''
    this.update({ entries: this.library.entries }, false)
  }
  remove(id: string) {
    if (!this.library.remove(id))
      this.notify(this.t('Could not remove that version.', 'Versiota ei voitu poistaa.'))
    this.update(
      {
        entries: this.library.entries,
        entryId: this.state.entryId === id ? undefined : this.state.entryId,
      },
      false,
    )
    this.currentLive?.update(true)
  }
  recall(entry: Entry) {
    try {
      const plan = entry.sections ? makeArrangement(entry.song, entry.sections) : undefined
      this.cancelChat()
      this.beforeChange()
      const label = displayName(entry, this.state.language)
      const title = [defaultTitle('en'), defaultTitle('fi')].includes(entry.title)
        ? defaultTitle(this.state.language)
        : entry.title
      this.install({ ...entry, title }, 0, entry.id, plan)
      this.addMessage(
        'assistant',
        this.t('Playing ', 'Soitan version ') +
          label +
          '.' +
          (plan ? ' ' + sectionList(plan.sections, this.state.language) + '.' : ''),
        true,
      )
      this.play()
    } catch {
      this.notify(
        this.t('Unable to play this saved version.', 'Tallennettua versiota ei voitu soittaa.'),
      )
    }
  }
  snapshotLoop() {
    const { plan, step, title, song, language } = this.state
    if (!plan) return this.remember()
    const section = sectionAt(plan.sections, step).section
    const saved = this.library.save(
      { song, title, style: sectionName(section.kind, language) },
      language,
    )
    this.update({ entries: this.library.entries }, false)
    return saved
  }
  reset() {
    this.stop()
    this.hangUp()
    this.history = []
    this.lastFader = ''
    this.palette = {}
    this.turn = 0
    this.exampleTurn = 0
    this.revision++
    const {
      available,
      managed,
      volume,
      live,
      language,
      recordAt,
      recording,
      speechVolume,
      speaker,
      callVoice,
      liveComposer,
      chatComposer,
    } = this.state
    this.beat = nextBeat(this.beat)
    this.opening = starter(this.beat)
    this.engine.setSong(this.opening)
    this.musician = new Musician()
    this.musician.remember(this.opening)
    this.state = initial(language, this.opening)
    this.update({
      available,
      managed,
      volume,
      live,
      recordAt,
      recording,
      entries: this.library.entries,
      speechVolume,
      speaker,
      callVoice,
      liveComposer,
      chatComposer,
    })
  }
  play(from?: number, loaded = false): void | Promise<void> {
    if (this.state.playing) return
    const { plan } = this.state
    if (
      !plan &&
      !tracks.some((id) => this.state.song.parts[id].enabled && this.state.song.parts[id].gain)
    ) {
      this.notify(this.t('Enable a track in the mixer first.', 'Avaa ensin jokin raita mikseristä.'))
      return
    }
    try {
      const bars = plan?.bars ?? [this.state.song]
      const ids = [...idsIn(bars)]
      if (!loaded && typeof OfflineAudioContext !== 'undefined' && ids.some((id) => !clipFor(id))) {
        this.engine.unlock()
        const start = ++this.pendingStart,
          rev = this.revision
        return bank
          .load()
          .then(() => prepare(bars))
          .then((sounds) => {
            if (start !== this.pendingStart || rev !== this.revision) return
            if (sounds.some((s) => !s))
              this.notify(
                this.t(
                  'Missing samples use their backup sounds.',
                  'Puuttuvien samplejen tilalla soivat varaäänet.',
                ),
              )
            return this.play(from, true)
          })
        return
      }
      if (!this.state.entryId) this.remember()
      if (plan) {
        const step = from ?? (this.state.ended ? 0 : this.state.step)
        this.engine.sequence(plan, step, this.state.repeat)
        this.update({ step, song: plan.bars[step], ended: false })
      }
      this.engine.play()
      this.update({ playing: true })
    } catch {
      this.engine.stop()
      this.update({ playing: false, repeat: false })
      this.notify(
        this.t(
          'Allow audio in this browser and try again.',
          'Salli ääni selaimessa ja kokeile uudelleen.',
        ),
      )
    }
  }
  stop() {
    this.pendingStart++
    this.liveWaitingUntil = 0
    this.cancelChat()
    this.narrator.stop()
    this.engine.stop()
    if (this.restore) this.setSong(this.restore.song, undefined, false)
    const { plan } = this.state
    this.revision++
    this.update({
      playing: false,
      automatic: false,
      step: 0,
      ended: false,
      repeat: false,
      song: plan?.bars[0] ?? this.state.song,
    })
  }
  toggle() {
    if (this.state.playing) this.stop()
    else {
      this.play()
      if (this.state.playing && this.state.song === this.opening) this.say(this.welcome)
    }
  }
  jump(step: number) {
    const { plan } = this.state
    if (!plan?.bars[step]) return
    this.lastFader = ''
    this.revision++
    if (this.state.playing) this.engine.sequence(plan, step, this.state.repeat)
    this.update({ step, song: plan.bars[step], ended: false })
    this.play(step)
  }
  repeat() {
    const { plan, step, playing } = this.state
    if (!plan) return
    const repeat = !this.state.repeat
    this.revision++
    if (playing) this.engine.repeat(repeat)
    this.update({ repeat })
    if (!playing && repeat) this.play(sectionAt(plan.sections, step).start)
  }
  get breaking() {
    const playing = this.state.song.parts
    return (
      !!this.restore &&
      ['kick', 'bass'].some((role) => {
        const id = role as Track
        return this.restore!.song.parts[id].enabled && !playing[id].enabled
      })
    )
  }
  private holdEditedEnd() {
    const { plan, step, playing, ended, repeat } = this.state
    if (!plan || repeat || (!playing && !ended)) return false
    if (sectionAt(plan.sections, step).index !== plan.sections.length - 1) return false
    this.repeat()
    return this.state.repeat
  }
  exitPlan() {
    if (!this.state.plan) return
    const { ended } = this.state
    this.beforeChange()
    this.install({ title: this.state.title, song: this.state.song, style: this.state.style })
    if (ended) this.play()
  }
  private setSong(song: Song, fader?: Fader, save = true, reference?: Song) {
    validate(song)
    const { plan, step } = this.state
    const next = plan ? editArrangement(plan, step, song, reference) : undefined
    const group = save ? this.beforeChange(fader) : false
    // Editing a chord, a hat or its view during a two-bar break should
    // preserve that edit AND bring the muted parts back on the downbeat.
    if (save && this.restore && this.breaking) {
      const after = copy(song)
      for (const id of ['kick', 'bass'] as const) {
        if (!this.state.song.parts[id].enabled && this.restore.song.parts[id].enabled)
          after.parts[id].enabled = true
      }
      this.restore =
        after.parts.kick.enabled === song.parts.kick.enabled &&
        after.parts.bass.enabled === song.parts.bass.enabled
          ? undefined
          : { song: after, bar: this.restore.bar }
    } else this.restore = undefined
    const immediate = tracks.find((id) => id === fader)
    if (next) {
      this.engine.edit(next, step, immediate)
      song = next.bars[step]
    } else this.engine.setSong(song, immediate)
    if (this.currentLive && song.bpm !== this.state.song.bpm)
      this.currentLive.voice(this.state.voice, song.bpm)
    this.update({ song, plan: next, undoable: this.history.length > 0 })
    this.remember(group)
  }
  mix(fx: Mix, knob?: Knob) {
    this.engine.mixNow(fx)
    this.setSong({ ...this.state.song, fx }, knob)
    if (this.state.playing) this.holdEditedEnd()
  }
  setKnob(key: Knob, v: number) {
    const fx = copy(this.state.song.fx ?? neutral)
    fx[key] = v
    if (!fx.pins.includes(key)) fx.pins.push(key)
    this.mix(fx, key)
  }
  releaseKnob(key: Knob) {
    const fx = copy(this.state.song.fx ?? neutral)
    fx.pins = fx.pins.filter((k) => k !== key)
    this.mix(fx, key)
  }
  moveMix(on: boolean) {
    const fx = copy(this.state.song.fx ?? neutral)
    if (on) fx.pins = []
    else if (this.engine.rack)
      for (const k of knobs) fx[k] = Math.min(1, Math.round(this.engine.rack.values()[k] * 100) / 100)
    this.mix({ ...fx, auto: on })
  }
  setTempo(bpm: number) {
    if (bpm === this.state.song.bpm) return
    this.setSong({ ...this.state.song, bpm }, 'bpm')
  }
  chooseSound(choice: Sound) {
    const change = swapSound(this.state.song, choice, this.state.language)
    this.setSong(change.song!)
    this.holdEditedEnd()
    this.play()
  }
  fader(id: Track, gain?: number) {
    const song = copy(this.state.song),
      p = song.parts[id]
    if (gain === undefined) {
      p.enabled = !p.enabled || !p.gain
      if (!p.gain) p.gain = startSong.parts[id].gain
    } else {
      p.gain = gain
      p.enabled = true
    }
    this.setSong(song, id)
  }
  visual(id: Track, view: View) {
    const song = copy(this.state.song)
    const p = song.parts[id]
    if (p.widgets?.view === view) return
    p.widgets = { sliders: widgetsFor(id, p, 'auto')?.sliders ?? [], view }
    this.setSong(song)
  }
  slider(id: Track, key: Field, value: number) {
    if (!Number.isFinite(value) || this.state.song.parts[id][key] === value) return
    if (key === 'gain') return this.fader(id, value)
    const song = copy(this.state.song)
    song.parts[id][key] = value
    this.setSong(song, (id + '.' + key) as Fader)
    if (key === 'room' || key === 'delay') this.engine.rack?.send(id, key, value)
  }
  undo() {
    const prior = this.history.pop()
    if (!prior) {
      this.notify(this.t('There is nothing to undo yet.', 'Ei vielä kumottavia muutoksia.'))
      return false
    }
    this.revision++
    this.install(prior, prior.step, prior.entryId)
    return true
  }
  applyCode(code: string, reference = this.state.song, step = this.state.step) {
    const song = parseCode(code, reference)
    this.automatic(false)
    if (this.state.plan && step !== this.state.step && this.state.plan.bars[step]) this.jump(step)
    this.setSong(song, undefined, true, reference)
    this.holdEditedEnd()
    this.play()
  }
  automatic(on: boolean) {
    if (on) {
      if (this.state.plan) this.exitPlan()
      const starting = this.play()
      if (starting) {
        // A restored pattern may have to decode its local sounds first.
        const start = this.pendingStart
        void starting.then(() => {
          if (start === this.pendingStart && this.state.playing && !this.state.plan) this.automatic(true)
        })
        return
      }
      if (!this.state.playing) return
      this.nextJam = this.engine.position().bar + 8
    }
    this.update({ automatic: on })
  }
  arrange = () => {
    if (!this.state.playing || this.state.plan || (!this.state.automatic && !this.restore)) return
    const pos = this.engine.position()
    const due = pos.bar + (pos.phase >= 0.5 ? 1 : 0)
    if (this.restore) {
      if (due >= this.restore.bar) this.setSong(this.restore.song, undefined, false)
    } else if (this.state.automatic && due >= this.nextJam && !this.state.busy) {
      this.nextJam = due + 8
      this.apply(this.variation(this.state.song))
      this.turn++
    }
  }
  private say(text: string, lyric = false, preview = false) {
    const { voice, song, language, speaker, speechVolume, available } = this.state
    if (!lyric && (this.currentLive || (!preview && voice === 'off'))) return
    void this.narrator.say(text, {
      mode: lyric ? 'vocoder' : preview && voice === 'off' ? 'talk' : voice,
      bpm: song.bpm,
      lyric,
      language,
      speaker: available ? speaker : 'robot',
      volume: speechVolume,
      onPreview: preview ? (active) => this.update({ previewing: active }, false) : undefined,
    })
  }
  voice(mode: VoiceMode) {
    this.narrator.stop()
    this.update({ voice: mode })
    this.currentLive?.voice(mode, this.state.song.bpm)
  }
  previewVoice() {
    if (this.state.previewing) return this.narrator.stop()
    this.say(
      this.t('Listen to how the bass answers the drums.', 'Kuuntele, miten basso vastaa rummuille.'),
      false,
      true,
    )
  }
  private addMessage(role: Message['role'], content: string, local = false, studyId?: string) {
    delete this.spokenTurns[role]
    this.update({
      messages: [...this.state.messages.slice(-79), { id: this.msgId++, role, content, local, studyId }],
    })
  }
  // Live can start answering while the last words of the caller are still
  // transcribing. Group by speaker and audio time, not packet arrival order.
  transcript(role: Message['role'], delta: string, start = performance.now(), end = start) {
    if (!delta) return
    const messages = [...this.state.messages]
    const turn = this.spokenTurns[role]
    let index = turn ? messages.findIndex((m) => m.id === turn.id) : -1
    if (!turn || index < 0 || start - turn.end > 1650 || start < turn.end - 2500) {
      index = messages.push({ id: this.msgId++, role, content: '', spoken: true }) - 1
    }
    const previous = messages[index]
    const content = (previous.content + delta)
      .trimStart()
      .replace(/\s+([,.!?])/g, '$1')
      .replace(/([.!?])([A-ZÄÅÖ])/g, '$1 $2')
    messages[index] = { ...previous, content }
    this.spokenTurns[role] = { id: previous.id, end }
    this.update({ messages: messages.slice(-80) })
  }
  private apply(change: Change, spoken = false, reference?: Song) {
    const before = this.state.song
    if (change.sections) {
      const base = change.song ?? this.state.plan?.source ?? before
      const plan = makeArrangement(base, change.sections)
      this.beforeChange()
      this.install(
        {
          title: this.state.title,
          song: base,
          sections: plan.sections,
          style: change.style ?? this.state.style,
        },
        0,
        undefined,
        plan,
      )
    } else if (change.song) {
      if (change.style || (change.restoreAfter && this.state.plan) || change.improvise) {
        this.beforeChange()
        this.install({ title: this.state.title, song: change.song, style: change.style })
      } else {
        this.setSong(change.song, undefined, true, reference)
        if (change.transport !== 'stop' && change.transport !== 'undo' && this.holdEditedEnd())
          change.reply += this.t(' I’ll loop the last section.', ' Jään toistamaan viimeistä osaa.')
      }
      if (change.restoreAfter)
        this.restore = { song: before, bar: this.engine.nextBar + change.restoreAfter }
    }
    if (change.transport === 'undo' && !this.undo())
      change.reply = this.t('There is nothing to undo yet.', 'Ei vielä muutoksia kumottavaksi.')
    else if (change.transport === 'stop') this.stop()
    else if (change.transport === 'play' || change.song || change.sections) this.play()
    if (change.improvise !== undefined) this.automatic(change.improvise)
    if (change.voice) this.voice(change.voice)
    if (!spoken) this.addMessage('assistant', change.reply, false, change.studyId)
    if (change.lyric) {
      this.addMessage('assistant', '♪ ' + change.lyric)
      this.say(change.lyric, true)
    } else if (!spoken)
      this.say(change.sections ? change.reply.split(' → ')[0].split('. ')[0] : change.reply)
    return change.reply
  }
  private instrumentHints() {
    const { song } = this.state
    const inspirations = relevantExamples(this.state.entries, song)
    const last = this.state.messages.at(-1)
    const prompt = last?.role === 'user' ? last.content : ''
    const { palette, hints } = this.musician.palette(
      bank.pool(),
      song,
      inStyle(prompt, this.state.style),
    )
    this.palette = palette
    const refs = bank.state.auto ? this.references(prompt).slice(0, 2) : []
    const profiles = bank.state.auto
      ? [
          studyFor(
            song,
            inStyle(prompt, this.state.style),
            this.exampleTurn + this.turn + this.state.messages.length,
          ).profile,
        ]
      : []
    const match = bank.state.auto
      ? (this.priorScore() ??
        pickScore(
          this.scorePool(),
          song,
          inStyle(prompt, this.state.style),
          this.turn + this.exampleTurn + this.state.messages.length,
        ))
      : undefined
    return {
      scoreIdeas: match ? [scoreHint(match.score)] : [],
      libraryIdeas: refs.flatMap((r) => (r.idea && !r.score ? [r.idea] : [])),
      textures: refs.flatMap((r) => {
        if (!r.audio) return []
        const { bpm, centroidHz, sidePct, lowPct, contrast, speed } = r.audio
        return [{ bpm, centroidHz, sidePct, lowPct, contrast, speed }]
      }),
      profiles,
      sampleHints: hints,
      inspirations,
      soundHints: this.musician.hints(song, inStyle(prompt, this.state.style), inspirations),
    }
  }
  private instrument(hints = this.instrumentHints()) {
    const { song, playing, automatic, language, plan, step, repeat } = this.state
    const safe = copy(song)
    for (const id of tracks) delete safe.parts[id].sample
    return {
      code: codeOf(safe, language, 'plain'),
      ...hints,
      sampled: tracks.filter((id) => sampleInfo(song.parts[id].sample)),
      playing,
      improvising: automatic,
      language,
      revision: this.revision,
      form: plan
        ? sectionList(plan.sections, language) +
          ' | bar ' +
          (step + 1) +
          (repeat ? ' repeating section' : '')
        : undefined,
    }
  }
  useGpt(on: boolean) {
    this.hangUp()
    if (!on) this.cancelChat()
    this.update({ gpt: on && this.state.available })
  }
  cancelChat() {
    this.request?.abort()
    this.request = undefined
    if (this.state.busy) this.update({ busy: false })
  }
  private recoverEdit(text: string, before: Song) {
    const { language, plan } = this.state
    const surprise = isSurprise(text)
    const next = surprise ? this.variation(before) : localAlternative(text, before, this.turn, language)
    if (!next) return false
    if (next.sections && plan && !next.style)
      next.song = { ...plan.source, bpm: next.song?.bpm ?? before.bpm }
    this.turn++
    next.reply =
      (surprise
        ? this.t('I’ll try a local variation. ', 'Kokeilen paikallista muunnelmaa. ')
        : this.t('I made the change locally. ', 'Tein muutoksen paikallisesti. ')) + next.reply
    this.apply(next, false, before)
    return true
  }
  private formCommand(text: string) {
    const { plan, step, language } = this.state
    if (!plan) return false
    const t = text
      .toLowerCase()
      .trim()
      .replace(/[.!?]+$/, '')
    const kind = namedSection(t)
    let reply = ''
    if (
      /^(?:loop this section|repeat (?:this )?section|toista (?:tätä |tämä )?osaa?|jää tähän(?: osaan)?)$/.test(
        t,
      )
    ) {
      if (!this.state.repeat) this.repeat()
      reply = this.t('I’ll repeat this section.', 'Jään toistamaan tätä osaa.')
    } else if (
      /^(?:play from start|play from the start|start over|restart arrangement|soita alusta|alusta|aloita alusta|palaa alkuun)$/.test(
        t,
      )
    ) {
      if (this.state.repeat) this.repeat()
      this.jump(0)
      reply = this.t('I’ll play the arrangement from the start.', 'Soitan sovituksen alusta.')
    } else if (
      /^(?:continue|jatka|jatka sovitusta|stop repeating|resume arrangement|soita loppuun|finish arrangement)$/.test(
        t,
      )
    ) {
      if (this.state.repeat) this.repeat()
      this.play()
      reply = this.t('Continuing the arrangement.', 'Jatkan sovitusta.')
    } else if (
      /^(?:loop this|stay on this loop|back to loop|loop mode|palaa looppiin|jää looppiin|lopeta sovitus)$/.test(
        t,
      )
    ) {
      this.exitPlan()
      this.play()
      reply = this.t('I’ll keep this loop going.', 'Jatkan tällä loopilla.')
    } else if (
      /^(?:next section|seuraava osa|siirry seuraavaan)$/.test(t) ||
      (kind && /^(?:palaa|hyppää|siirry|go to|jump to|skip to|back to)/.test(t))
    ) {
      const n = kind
        ? plan.sections.findIndex((s) => s.kind === kind)
        : sectionAt(plan.sections, step).index + 1
      if (n === plan.sections.length) {
        if (this.state.repeat) this.repeat()
        this.jump(0)
        reply = this.t(
          'That was the last section. I’ll go back to the start.',
          'Tämä oli viimeinen osa. Palaan sovituksen alkuun.',
        )
      } else if (n < 0) reply = this.t('No such section here.', 'Sovituksessa ei ole kyseistä osaa.')
      else {
        this.jump(plan.sections.slice(0, n).reduce((sum, s) => sum + s.bars, 0))
        reply =
          this.t('Next up, ', 'Seuraavaksi ') +
          sectionName(plan.sections[n].kind, language).toLowerCase() +
          '.'
      }
    } else if (
      /(?:what|show|kerro|mikä|näytä|miten).*(?:structure|sections|form|rakenne|rakentu|osat)/.test(t)
    ) {
      reply = sectionList(plan.sections, language)
    } else return false
    this.addMessage('assistant', reply)
    this.say(reply)
    return true
  }
  private libraryCommand(text: string) {
    const lower = text
      .toLowerCase()
      .trim()
      .replace(/[.!]+$/, '')
    if (
      /^(?:try a library idea|borrow an idea|ota idea kirjastosta|poimi idea kirjastosta)$/.test(lower)
    ) {
      const ref = this.references()[0]
      if (ref) this.useReference(ref)
      return true
    }
    if (
      /^(?:vaihda (?:kaikki )?(?:soundit|soundeja|soittimet|soittimia|äänet)|uudet (?:soundit|soittimet)|(?:change|swap|switch|refresh|replace|shuffle) (?:the |all )?(?:sounds|instruments)|new sounds)$/.test(
        lower,
      )
    ) {
      const { song, entries, style } = this.state
      const next = this.musician.revoice(song, bank.pool(), style ?? '', relevantExamples(entries, song))
      this.apply({
        song: next,
        reply: this.t(
          'I’ll change the instruments and keep the notes and rhythm.',
          'Vaihdan soittimia ja pidän nuotit sekä rytmin ennallaan.',
        ),
      })
      return true
    }
    if (
      /^(?:älä |ei |don't |do not |what |mitä |how |miten |miksi |voiko |can you explain )/.test(
        lower,
      ) ||
      lower.endsWith('?') ||
      wantsForm(lower)
    )
      return false
    if (
      /^(?:try|use|borrow|ota|lainaa|kokeile|poimi).*(?:walsh|tanssinuot|tanssisävel|fma\b|free music archive|archive idea|arkistosta)/.test(
        lower,
      )
    ) {
      this.useReference(
        studyFor(
          this.state.song,
          lower,
          this.exampleTurn,
          /walsh|tanssi/.test(lower) ? 'dance' : /fma|free music/.test(lower) ? 'texture' : undefined,
        ),
      )
      return true
    }
    const own = /\bmy\b|\bomi[as]|\bomat|\bomaa|\boman/.test(lower)
    const selected = own ? undefined : namedPack(lower, roleIn(lower))
    if (
      selected &&
      lower.split(/\s+/).length <= 7 &&
      !/remove|poista|pois|disable|faster|slower|\bbpm\b|kaikua|lisää\s+duck|kovemm|hiljenn|vähenn|mute|drop |sound like|like a|tihenn/.test(
        lower,
      )
    ) {
      this.pickSamples(selected.items, selected.role, text)
      return true
    }
    if (requestForSamples(text) && !styleOf(text) && lower.split(/\s+/).length <= 8) {
      const { song } = this.state
      const id = roleIn(text)
      if (/remove|off|poista|pois|disable/.test(lower)) {
        const next = copy(song)
        for (const track of tracks) if (!id || track === id) delete next.parts[track].sample
        this.apply({
          song: next,
          reply: this.t('Back to the built-in sounds.', 'Palaan sisäisiin soittimiin.'),
        })
      } else {
        this.pickSamples(
          own ? bank.state.items : [...bank.state.items, ...bank.stock.filter((s) => !s.manual)],
          id,
          text,
        )
      }
      return true
    }
    if (
      !roleIn(lower.replace(/(?:ääni|sointu|tausta)?matto\S*|murtosoin\S*/g, '')) &&
      !styleOf(text) &&
      !/(?:\bbpm\b|\d+ bars?|taht|impro|stop playing|laula|sing|breik|break|tempo|rumpu|drum)/i.test(
        text,
      )
    ) {
      const { song } = this.state
      const next = changeMix(song, text)
      if (next?.fx) {
        const fx = next.fx
        const lines = knobs
          .filter((k) => fx[k] !== (song.fx ?? neutral)[k])
          .map((k) => this.t(knobTitle[k][0], knobTitle[k][1]) + ' ' + Math.round(100 * fx[k]) + ' %')
        this.apply({
          song: next,
          reply: lines.length
            ? lines.join(' · ') + '.'
            : fx.auto
              ? this.t('The controls will move with the music.', 'Säätimet seuraavat musiikkia.')
              : this.t('I’ll hold the controls still.', 'Pidän säädöt paikallaan.'),
        })
        this.engine.mixNow(fx)
        return true
      }
    }
    return false
  }
  private localPalette(change: Change, text: string) {
    const { entries, language, song } = this.state
    const friendly =
      !/^(?:älä |ei |what |how |mitä |miten |kerro |don't |do not |miksi |voiko )/i.test(text) &&
      !text.endsWith('?') &&
      (change.style || change.sections || !roleIn(text)) &&
      /(?:^|\s)(ambient|dub(?!step)|garage|organic house|deep house)(?=\b|[aiti])/i.exec(text)
    if (friendly) {
      const ref = originals.find((v) => v.style?.toLowerCase() === friendly[1].toLowerCase())
      if (ref) {
        const next = copy(ref.song)
        const bpm = /(\d{2,3})\s*(?:bpm|iskua)/i.exec(text)
        if (bpm) next.bpm = Math.max(50, Math.min(200, Number(bpm[1])))
        if (wantsForm(text)) change.sections = requestedForm(text, next.bpm)
        change.song = next
        change.style = ref.style
        change.reply =
          ref.style +
          ' · ' +
          next.bpm +
          ' BPM. ' +
          this.t(
            'I’ll weave the bass and chords around the drums.',
            'Pujotan basson ja soinnut rumpujen lomaan.',
          )
      }
    }
    if (!change.song || (!change.sections && !change.style)) return
    if (change.style) {
      const alt = originals.filter((v) => styleOf(v.style ?? '') === styleOf(text) && styleOf(text))
      const selected = alt[this.turn % Math.max(1, alt.length)]
      const piece = friendly ? originals.find((v) => v.style === change.style) : selected
      if (piece && change.sections)
        change.sections = scorePhrases(originals.indexOf(piece), change.sections)
      const previous = change.song
      if (selected && !friendly) {
        change.song = { ...copy(selected.song), bpm: previous.bpm }
        if (!change.sections)
          change.reply =
            change.style +
            ' · ' +
            previous.bpm +
            ' BPM. ' +
            this.t(
              'The chords carry the rhythm under a new lead.',
              'Soinnut kannattelevat rytmiä uuden melodian alla.',
            )
      }
    }
    const examples = relevantExamples(entries, song)
    let example: ScoreReference | undefined
    if (bank.state.auto && change.style) {
      const reference = this.references(text)[0]
      if (reference && hasScore(reference)) {
        if (!examples.length && fitsStyle(reference, text)) example = reference
      } else if (reference && reference.type !== 'original' && !examples.length) {
        change.song =
          referenceChange(change.song, reference, this.exampleTurn++, language).song ?? change.song
      }
    }
    change.song = this.musician.arrange(
      change.song,
      bank.pool(),
      inStyle(text, change.style ?? this.state.style),
      examples,
      !!change.style,
    )
    if (example) {
      const adjusted = adaptScore(change.song, example, language, 'effects')
      change.song = adjusted.song ?? change.song
      change.studyId = example.id
    }
    if (song.fx && change.song.fx) {
      if (!song.fx.auto) change.song.fx = copy(song.fx)
      else {
        change.song.fx.pins = [...song.fx.pins]
        for (const k of song.fx.pins) change.song.fx[k] = song.fx[k]
      }
    }
  }
  performIdea(idea: MusicalIdea) {
    if (this.state.busy) return
    this.engine.unlock()
    try {
      const change = idea.apply(this.state.song)
      if (change.song) validate(change.song)
      this.addMessage('user', idea.label)
      this.apply(change)
      this.musician.remember(this.state.song)
      this.turn++
      this.exampleTurn++
    } catch (error) {
      this.notify(localError((error as Error).message, this.state.language))
    }
  }
  async send(input: string) {
    const text = input.trim().slice(0, 700)
    if (!text || this.state.busy) return
    if (/\bsk-[a-zA-Z0-9_-]{18,}/.test(text)) {
      this.notify(
        browserEdition
          ? this.t(
              'Keep your key out of the studio. Set up Link in Settings → OpenAI. Message not sent.',
              'Pidä avain studion ulkopuolella. Yhdistä kohdassa Asetukset → OpenAI. Viestiä ei lähetetty.',
            )
          : this.t(
              'Add a key only in Settings. Message not sent.',
              'Lisää avain vain asetuksissa. Viestiä ei lähetetty.',
            ),
      )
      return
    }
    this.engine.unlock()
    const instant = /^(seis|stop|pysäytä|kumoa|undo)[.!]?$/i.test(text)
    if (!instant && (this.state.live === 'starting' || this.state.live === 'closing')) {
      this.notify(
        this.t('Wait for the call to connect or end.', 'Odota, että puhelu yhdistyy tai päättyy.'),
      )
      return
    }
    const score = scoreRequest(
      this.scorePool(),
      this.state.song,
      text,
      this.exampleTurn,
      roleIn(text),
      this.priorScore(),
    )
    this.addMessage('user', text, !!score || this.state.live !== 'off')
    if (score) {
      this.useScore(score.ref, score.mode, score.role, score.bars, score.focus)
      return
    }
    if (this.formCommand(text)) return
    if (this.libraryCommand(text)) return
    if (
      /^(?:ota idea tähdistä|käytä (?:tähditettyjä kuvioita|suosikkeja|suosikkejani)|poimi idea (?:tähdistä|suosikeista)|use (?:my )?(?:favo[u]?rites|starred patterns)|try a starred idea)[.!]?$/iu.test(
        text,
      )
    ) {
      this.useExample()
      return
    }
    if (
      /^(?:mitä opit (?:tähdistä|suosikeista)|what (?:did you learn|have you learned) from (?:my )?(?:favo[u]?rites|starred patterns))[?!.]*$/iu.test(
        text,
      )
    ) {
      const { entries, song, language } = this.state
      const [example] = relevantExamples(entries, song)
      if (!example) this.useExample()
      else
        this.apply({
          reply:
            this.t(
              'From the closest tempo match I picked up these ideas. ',
              'Lähimpänä nykyistä tempoa olevasta kuviosta poimin nämä ideat. ',
            ) +
            describeIdea(example, language) +
            '.',
        })
      return
    }
    const { plan, step } = this.state
    const here = plan && sectionAt(plan.sections, step)
    const duck = duckChange(
      text,
      this.state.song,
      this.state.language,
      plan && here ? plan.bars.slice(here.start, here.start + here.section.bars) : undefined,
    )
    if (duck) {
      this.apply(duck)
      return
    }
    if (!instant && this.state.live === 'on') {
      // Text within a call belongs to the selected Live musician. A data channel
      // closing here must never redirect it to a separately billed chat model.
      if (!this.currentLive?.typeMessage(text)) {
        this.notify(
          this.t('Message not sent. Check the call.', 'Viestiä ei lähetetty. Tarkista puheyhteys.'),
        )
      }
      return
    }
    const before = this.state.song
    if (!this.state.gpt || instant) {
      try {
        const change = isSurprise(text)
          ? this.variation(before)
          : changeFor(
              text,
              before,
              this.turn,
              this.state.language,
              relevantExamples(this.state.entries, before),
            )
        this.turn++
        if (change.sections && this.state.plan && !change.style)
          change.song = { ...this.state.plan.source, bpm: change.song?.bpm ?? before.bpm }
        this.localPalette(change, text)
        this.apply(change)
      } catch (e) {
        this.addMessage('assistant', this.error((e as Error).message))
      }
      return
    }
    const rev = this.revision
    this.update({ busy: true })
    const request = (this.request = new AbortController())
    try {
      const state = this.instrument()
      const palette = this.palette
      const raw = await post(
        'chat',
        {
          state,
          composer: this.state.chatComposer,
          messages: this.state.messages
            .filter((m) => !m.local && (!browserEdition || m.id >= this.linkStart))
            .slice(-10)
            .map(({ role, content }) => ({ role, content: content.slice(-1000) })),
        },
        request.signal,
      )
      if (request.signal.aborted) return
      if (rev !== this.revision) {
        this.addMessage(
          'assistant',
          this.t(
            'You edited the pattern while I was thinking. I kept your newer version.',
            'Muutit kuviota sillä välin. Säilytin uusimman version.',
          ),
        )
        return
      }
      try {
        const c = readProposal(raw, before, bank.state.auto ? palette : {})
        if (isSurprise(text) && !c.sections && (!c.song || codeOf(c.song) === codeOf(before)))
          throw new InvalidProposal()
        const style = styleOf(text)
        if (
          style &&
          (c.sections ||
            (c.song &&
              (!this.state.plan ||
                tracks.filter(
                  (id) => JSON.stringify(before.parts[id]) !== JSON.stringify(c.song!.parts[id]),
                ).length >= 3)))
        )
          c.style = styleNames[style]
        if (c.song) this.musician.remember(c.song)
        this.apply(c, false, before)
      } catch {
        // Never show raw parser details or an internal model error in the chat.
        throw new InvalidProposal()
      }
    } catch (e) {
      if (request.signal.aborted) return
      if (e instanceof InvalidProposal) {
        if (rev !== this.revision) {
          this.addMessage(
            'assistant',
            this.t('I kept your latest edit.', 'Säilytin viimeisimmän muutoksesi.'),
          )
        } else if (!this.recoverEdit(text, before))
          this.addMessage(
            'assistant',
            this.t(
              'That edit didn’t play. Your previous version is safe. Try changing one track at a time.',
              'Tuo muutos ei soinut. Edellinen versio säilyi. Kokeile muuttaa yhtä raitaa kerrallaan.',
            ),
          )
      } else {
        this.addMessage(
          'assistant',
          this.error(
            e instanceof Error && e.name === 'Error'
              ? e.message
              : 'GPT-yhteys ei onnistunut. Voit jatkaa paikallisesti.',
          ),
        )
      }
    } finally {
      if (this.request === request) {
        this.request = undefined
        this.update({ busy: false })
      }
    }
  }
  connect(includeInputAudio = false) {
    if (this.currentLive || !this.state.available) return
    this.cancelChat()
    this.spokenTurns = {}
    this.narrator.stop()
    const { liveComposer, callVoice } = this.state
    const liveAudio = liveComposer === 'astra' && includeInputAudio === true
    this.update({ live: 'starting', liveAudio, liveEditing: false })
    // Keep sample slots stable while a delegation is in flight. Transport
    // changes and partial transcripts do not require new recommendations.
    let hints = this.instrumentHints()
    const live = (this.currentLive = new Live(this.engine, {
      state: (refreshHints) => {
        if (refreshHints) hints = this.instrumentHints()
        return this.instrument(hints)
      },
      ready: () => this.update({ live: 'on' }),
      // Lost events must never leave a finite piece repeating indefinitely.
      pending: (active) => {
        this.liveWaitingUntil = active && this.state.playing ? performance.now() + 20000 : 0
        clearTimeout(this.liveIndicator)
        this.update({ liveEditing: active }, false)
        if (active)
          this.liveIndicator = window.setTimeout(() => this.update({ liveEditing: false }, false), 20000)
      },
      end: (reason) => {
        this.liveWaitingUntil = 0
        clearTimeout(this.liveIndicator)
        this.currentLive = undefined
        this.update({ live: 'off', liveEditing: false, liveAudio: false })
        if (reason) this.notify(this.error(reason))
      },
      warn: (reason) => this.notify(this.error(reason)),
      transcript: (role, delta, start, end) => this.transcript(role, delta, start, end),
      perform: (raw) => {
        const change = readProposal(raw, this.state.song, bank.state.auto ? this.palette : {})
        if (change.song) this.musician.remember(change.song)
        return this.apply(change, true)
      },
    }))
    live.voice(this.state.voice, this.state.song.bpm)
    void live.start(callVoice, liveComposer, liveAudio)
  }
  hangUp = () => {
    if (!this.currentLive) return
    this.update({ live: 'closing', liveEditing: false })
    this.currentLive.stop()
  }
  async download() {
    if (this.state.exporting) return
    this.update({ exporting: true })
    const { song, title, plan } = this.state
    try {
      const wave = asWave(await renderSongs(plan?.bars ?? Array(8).fill(song), !plan))
      saveFile(
        wave,
        title + ' - ' + song.bpm + ' BPM - ' + (plan?.bars.length ?? 8) + this.t(' bars', ' tahtia'),
      )
    } catch {
      this.notify(
        this.t(
          'Export failed. Try again in a moment.',
          'Tallennus ei onnistunut. Kokeile hetken päästä uudelleen.',
        ),
      )
    } finally {
      this.update({ exporting: false })
    }
  }
  async record() {
    if (this.state.recording === 'on') return this.finishRecording()
    if (this.state.recording !== 'off') return
    this.update({ recording: 'starting' })
    try {
      const take = await this.recorder.start(
        this.engine,
        this.state.title,
        () => void this.finishRecording(),
      )
      this.update({ recording: 'on', recordAt: take.at })
      if (!this.state.playing) this.play()
      this.notify(
        this.t(
          'Recording music and Astraman’s voice. Your microphone is excluded.',
          'Tallennan musiikin ja Astramanin äänen. Mikrofonisi jää pois.',
        ),
      )
    } catch {
      this.update({ recording: 'off' })
      this.notify(
        this.t(
          'Recording requires local storage and an AudioWorklet browser.',
          'Tallennus edellyttää selaimen paikallista tallennustilaa ja AudioWorklet-tukea.',
        ),
      )
    }
  }
  async finishRecording(download = true) {
    if (this.state.recording !== 'on') return
    this.update({ recording: 'saving' })
    try {
      const take = await this.recorder.stop(this.engine)
      if (take) {
        if (download) await downloadTake(take)
        this.notify(
          this.t('Saved to History → Recordings.', 'Tallenne löytyy kohdasta Historia → Tallenteet.'),
        )
      }
    } catch {
      this.notify(
        this.t(
          'Recording interrupted. Check saved audio in History.',
          'Tallennus keskeytyi. Tarkista tallenne historiasta.',
        ),
      )
    } finally {
      this.update({ recording: 'off', recordAt: 0 })
    }
  }
}
