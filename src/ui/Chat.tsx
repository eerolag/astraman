import { browserEdition } from '../platform.ts'
import { composerName } from '../voice/composer.ts'
import { pickScore } from '../bank/score-choice.ts'
import { adaptScore } from '../bank/interpret.ts'
import { hasScore } from '../bank/scores.ts'
import { lengthOf } from '../music/form.ts'
import { useMemo, useState, useRef, useEffect, useSyncExternalStore } from 'react'
import { bank } from '../bank/bank.ts'
import {
  ArrowUp,
  ArrowUpRight,
  Lightning,
  WaveSine,
  Waveform,
  Microphone,
  PhoneDisconnect,
  Shuffle,
  Queue,
  SkipForward,
  SkipBack,
  WaveSawtooth,
  Repeat,
  MusicNotes,
  SpeakerHigh,
  SpeakerSlash,
  Stop,
  Planet,
  Metronome,
  Headphones,
  Star,
} from '@phosphor-icons/react'
import { session, useStudio, IconButton } from './shared.tsx'
import { QuickMenu } from './QuickMenu.tsx'
import { ChatMode, Narration } from './Preferences.tsx'
import { musicalIdeas } from '../music/ideas.ts'
import { sectionAt } from '../music/form.ts'
import type { Open } from './shared.tsx'

const symbols = {
  kick: Lightning,
  snare: Metronome,
  hats: Waveform,
  bass: WaveSine,
  pad: MusicNotes,
  lead: WaveSawtooth,
  profile: Headphones,
  form: Queue,
}
type Option = {
  label: string
  icon: typeof Lightning
  detail?: string
  action?: () => void
  key?: string
}
function Suggestions({ compact }: { compact: boolean }) {
  const { song, busy, plan, step, repeat, entries, language, style, messages } = useStudio()
  const data = useSyncExternalStore(bank.subscribe, bank.snapshot)
  const t = session.t
  const here = plan && sectionAt(plan.sections, step)
  // Keep the choices still throughout a section, even during drum fills.
  // The actual edit is calculated on the bar that is playing when clicked.
  const source = plan && here ? plan.bars[here.start] : song
  const section = session.breaking ? 'break' : here?.section.kind
  const turn = messages.filter((m) => m.role === 'user').length
  const ideas = useMemo(
    () =>
      musicalIdeas(source, {
        language,
        section,
        style,
        turn,
        archive: data.auto,
        recent: messages
          .filter((m) => m.role === 'user')
          .slice(-6)
          .reverse()
          .map((m) => m.content),
      }),
    [source, section, style, language, turn, messages, data.auto],
  )
  const offers: Option[] = ideas.map((idea) => ({
    label: idea.label,
    icon: symbols[idea.target],
    detail: idea.detail,
    key: idea.key,
    action: () => session.performIdea(idea),
  }))
  const last = !!plan && here?.index === plan.sections.length - 1
  const next = last
    ? { icon: SkipBack, label: t('Play from start', 'Soita alusta') }
    : { icon: SkipForward, label: t('Next section', 'Seuraava osa') }
  const hold = {
    icon: Repeat,
    label: !repeat
      ? t('Loop this section', 'Toista tätä osaa')
      : last
        ? t('Finish arrangement', 'Soita loppuun')
        : t('Continue', 'Jatka'),
  }
  const surprise = { icon: Shuffle, label: t('Surprise me', 'Yllätä minut') }
  const arrange = { icon: Queue, label: t('Arrange 32 bars', 'Tee 32 tahdin sovitus') }
  const personal =
    entries.some((e) => e.starred) && turn % 4 === 2
      ? { icon: Star, label: t('Try a starred idea', 'Ota idea tähdistä') }
      : data.items.some((x) => x.type === 'sample') && turn % 4 === 1
        ? { icon: Headphones, label: t('Use my samples', 'Käytä omia sampleja') }
        : undefined
  const model = useMemo(() => {
    if (!data.auto || plan || turn % 3 !== 1) return
    const own = data.items.flatMap((x) => (x.type !== 'sample' && hasScore(x) ? [x] : []))
    return pickScore([...own, ...bank.scores], source, style ?? '', turn, true)
  }, [data.items, data.auto, source, style, turn, plan])
  const idea = model && {
    label: t('Layer over ', 'Kerrosta ') + lengthOf(model.score.passages) + t(' bars', ' tahtia'),
    detail: 'Strudel · ' + model.name,
    key: 'score-form',
    target: 'form' as const,
    apply: (s: typeof song) => adaptScore(s, model, language, 'form'),
  }
  const offer = idea ? { ...idea, icon: Queue, action: () => session.performIdea(idea) } : undefined
  const bonus = personal ?? offer ?? (!compact || turn % 3 === 0 ? arrange : (offers[2] ?? arrange))
  const items: Option[] = plan
    ? [...offers.slice(0, 2), next, hold]
    : [...offers.slice(0, compact ? 2 : 3), bonus, surprise]
  return (
    <div className={'suggestions' + (compact ? ' compact' : '')}>
      {items.map(({ label, icon: Icon, action, detail, key }) => (
        <button
          key={key || label}
          data-idea={key}
          title={detail}
          disabled={busy}
          onClick={action ?? (() => void session.send(label))}
        >
          <Icon size={19} weight="bold" />
          {label}
          {!compact && <ArrowUpRight size={16} />}
        </button>
      ))}
    </div>
  )
}

function StudyLink({ id, show }: { id: string; show: (id: string) => void }) {
  const [key, view, row] = id.split('#')
  const study =
    bank.studies.find((x) => x.id === key) ??
    bank.scores.find((x) => x.id === key) ??
    bank.state.items.find((x) => x.id === key)
  if (!study || study.type === 'sample') return null
  const by = study.score ? 'Strudel' : study.profile?.kind === 'texture' ? study.credit : 'John Walsh'
  return (
    <button className="studyLink" onClick={() => show(id)}>
      <MusicNotes size={15} />
      <span>
        {view === 'code'
          ? session.t('Source code', 'Lähdekoodi')
          : view === 'tracks'
            ? session.t('Tracks & FX', 'Raidat ja tehosteet')
            : session.t('Source', 'Esikuva')}{' '}
        · {by} · {study.name}
        {row && ' · ' + session.t('line ', 'rivi ') + row}
      </span>
      <ArrowUpRight size={14} />
    </button>
  )
}

export function Chat({ open, showStudy }: { open: Open; showStudy: (id: string) => void }) {
  const {
    messages,
    available,
    live,
    gpt,
    busy,
    voice,
    automatic,
    playing,
    speechVolume,
    chatComposer,
    liveComposer,
    liveEditing,
  } = useStudio()
  const t = session.t
  const [text, setText] = useState('')
  const [liveTime, setLiveTime] = useState(0)
  const log = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    following.current = true
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [messages, busy, liveEditing])
  useEffect(() => {
    const pane = log.current!
    const resize = new ResizeObserver(() => {
      if (following.current && pane.clientHeight) pane.scrollTop = pane.scrollHeight
    })
    resize.observe(pane)
    return () => resize.disconnect()
  }, [])
  useEffect(() => {
    if (live !== 'on') {
      setLiveTime(0)
      return
    }
    const timer = setInterval(() => setLiveTime((t) => t + 1), 1000)
    return () => clearInterval(timer)
  }, [live])
  const connecting = live === 'starting' || live === 'closing'
  function submit() {
    if (!text.trim() || busy || connecting) return
    void session.send(text)
    setText('')
    if (field.current) field.current.style.height = ''
  }
  return (
    <section className="chat panel" aria-label={t('Chat', 'Keskustelu')}>
      <div className="chatHeader">
        <img src="/astraman.webp" alt="" width="50" height="50" />
        <div className="identity">
          <h2>Astraman</h2>
          <QuickMenu
            title={t('Chat mode', 'Keskustelutila')}
            className="mode"
            align="left"
            trigger={
              <>
                <i />
                {live !== 'off'
                  ? 'GPT-Live'
                  : gpt
                    ? t('GPT chat', 'GPT-chat')
                    : t('Local', 'Paikallinen')}
              </>
            }
          >
            {(close) => (
              <ChatMode
                close={close}
                go={(page) => {
                  close()
                  open(page)
                }}
              />
            )}
          </QuickMenu>
        </div>
        <QuickMenu
          title={t('Narration and effects', 'Selostus ja tehosteet')}
          className={
            'narration' + ((voice !== 'off' || live !== 'off') && speechVolume ? ' enabled' : '')
          }
          trigger={
            <>
              {(voice === 'off' && live === 'off') || !speechVolume ? (
                <SpeakerSlash size={18} />
              ) : (
                <SpeakerHigh size={18} />
              )}
              {voice === 'echo'
                ? t('Echo', 'Kaiku')
                : voice === 'vocoder'
                  ? 'Vocoder'
                  : t('Narration', 'Selostus')}
            </>
          }
        >
          {(close) => (
            <Narration
              go={(page) => {
                close()
                open(page)
              }}
            />
          )}
        </QuickMenu>
      </div>
      <div
        className="thread"
        role="log"
        aria-live="polite"
        ref={log}
        onScroll={(event) => {
          const pane = event.currentTarget
          if (pane.clientHeight)
            following.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 5
        }}
      >
        <div className="welcome">
          <p>{session.welcome}</p>
          <p>{t('Where should we take it?', 'Mihin suuntaan viedään biisiä?')}</p>
        </div>
        {!messages.length && <Suggestions compact={false} />}
        {messages.map((m, i) => (
          <div key={m.id} className={'message ' + m.role}>
            {m.role === 'assistant' && messages[i - 1]?.role !== 'assistant' && (
              <img src="/astraman.webp" width="30" height="30" alt="Astraman" />
            )}
            <p>
              {m.content}
              {m.studyId && <StudyLink id={m.studyId} show={showStudy} />}
            </p>
          </div>
        ))}
        {(busy || (live === 'on' && liveEditing)) && (
          <div className="thinking" role="status">
            <Waveform size={20} />
            {composerName(liveEditing ? liveComposer : chatComposer)}
            {t(' is working on your request…', ' käsittelee pyyntöäsi…')}
          </div>
        )}
      </div>
      <div className="entry">
        {messages.length > 0 && <Suggestions compact />}
        {live !== 'off' && (
          <div className="inCall">
            <Waveform size={20} />
            <span>
              {live === 'starting'
                ? t('Connecting…', 'Yhdistetään…')
                : live === 'closing'
                  ? t('Closing…', 'Suljetaan…')
                  : composerName(liveComposer) +
                    ' · ' +
                    Math.floor(liveTime / 60) +
                    ':' +
                    String(liveTime % 60).padStart(2, '0') +
                    ' / 5:00'}
            </span>
            <button disabled={live === 'closing'} onClick={session.hangUp}>
              <PhoneDisconnect size={19} />
              {live === 'starting' ? t('Cancel', 'Peruuta') : t('End', 'Lopeta')}
            </button>
          </div>
        )}
        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <textarea
            rows={2}
            ref={field}
            value={text}
            maxLength={700}
            aria-label={t('Message Astraman', 'Viesti Astramanille')}
            placeholder={
              browserEdition && !available
                ? t(
                    'Try “add bass” or “32 bars of house”…',
                    'Kokeile ”lisää basso” tai ”32 tahtia housea”…',
                  )
                : t('Tell Astraman what to play…', 'Kirjoita toiveesi Astramanille…')
            }
            onChange={(event) => {
              setText(event.target.value)
              event.target.style.height = 'auto'
              event.target.style.height = Math.min(142, event.target.scrollHeight) + 'px'
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <div className="tools">
            {live === 'off' && (
              <button
                type="button"
                className="speak"
                aria-label={browserEdition && !available ? t('Dictate', 'Sanele') : t('Talk', 'Puhu')}
                onClick={() => open('live')}
              >
                <Microphone size={19} />
                {browserEdition && !available ? t('Dictate', 'Sanele') : t('Talk', 'Puhu')}
              </button>
            )}
            <button
              type="button"
              className={'autoJam' + (automatic ? ' enabled' : '')}
              aria-label={
                automatic && playing
                  ? t('Stop improvising', 'Lopeta improvisointi')
                  : t('Improvise', 'Improvisoi')
              }
              aria-pressed={automatic}
              title={t(
                'Astraman varies the music every eight bars',
                'Astraman muuntelee soittoa kahdeksan tahdin välein',
              )}
              onClick={() => session.automatic(!automatic)}
            >
              <Planet size={20} />
              {automatic && playing
                ? t('Stop improvising', 'Lopeta improvisointi')
                : t('Improvise', 'Improvisoi')}
            </button>
            {busy ? (
              <IconButton
                className="send"
                label={t('Cancel request', 'Peruuta pyyntö')}
                onClick={() => session.cancelChat()}
              >
                <Stop weight="fill" size={19} />
              </IconButton>
            ) : (
              <IconButton
                className="send"
                type="submit"
                label={t('Send', 'Lähetä')}
                disabled={!text.trim() || connecting}
              >
                <ArrowUp weight="bold" size={20} />
              </IconButton>
            )}
          </div>
        </form>
      </div>
    </section>
  )
}
