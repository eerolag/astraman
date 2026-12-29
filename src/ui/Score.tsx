import { useEffect, useState, useRef } from 'react'
import {
  Code,
  Copy,
  ArrowCounterClockwise,
  PencilSimple,
  Check,
  SpeakerHigh,
  SpeakerSlash,
  Plus,
  FadersHorizontal,
  Waveform,
  ArrowsInSimple,
  ArrowsOutSimple,
} from '@phosphor-icons/react'
import { InlineParam, InlineVisual, VisualSelect } from './Inline.tsx'
import { widgetsFor, type WidgetMode } from '../music/widgets.ts'
import { codeOf, scoreLines, tracks } from '../music/score.ts'
import type { Track } from '../music/score.ts'
import { useStudio, session, Range, IconButton, Modal } from './shared.tsx'
import { localError, trackName, sectionName } from '../i18n.ts'
import { sectionAt } from '../music/form.ts'
import { Instruments } from './Instruments.tsx'
import { Automation, LiveControls } from './LiveControls.tsx'
import { sampleInfo } from '../bank/cache.ts'
import { describeWave } from '../music/instruments.ts'
import type { Open } from './shared.tsx'

function preferredWidgets() {
  try {
    return localStorage.getItem('astraman.widgets') !== 'off'
  } catch {
    return true
  }
}
function ColorLine({ line, id, mode }: { line: string; id?: Track; mode: WidgetMode }) {
  const part = id ? session.state.song.parts[id] : undefined
  const widgets = id && part ? widgetsFor(id, part, mode) : undefined
  if (line.startsWith('//')) return <span className="comment">{line}</span>
  let quoted = false
  return (
    <>
      {line
        .split(
          /(_(?:pianoroll|scope|spectrum)\(\)|[a-z]+\(slider\([0-9.,\s]+\)\)|"[^"]*"|[a-zA-Z]+|[0-9]+(?:\.[0-9]+)?)/g,
        )
        .map((token, i) => {
          if (!token) return null
          if (id && part && widgets && token.includes('(slider(')) {
            const spec = widgets.sliders.find((item) => token.startsWith(item.key + '('))
            if (spec)
              return <InlineParam key={spec.key} id={id} spec={spec} value={part[spec.key] ?? 0} />
          }
          if (id && widgets?.view && token === '_' + widgets.view + '()')
            return <VisualSelect key="view" id={id} value={widgets.view} />
          if (token.startsWith('"')) {
            if (quoted || !id)
              return (
                <span className="literal" key={i} title={token}>
                  {token.startsWith('"u_') && sampleInfo(part?.sample)
                    ? '"' + sampleInfo(part?.sample)?.name + '"'
                    : token}
                </span>
              )
            quoted = true
            let index = 0
            return (
              <span className="literal" key={i}>
                "
                {token
                  .slice(1, -1)
                  .split(/([a-z][a-z0-9#]*)/gi)
                  .map((word, num) => {
                    const start = index
                    index += word.length
                    return /^[a-z]/i.test(word) ? (
                      <span key={num} data-note={id + '-' + start}>
                        {word}
                      </span>
                    ) : (
                      word
                    )
                  })}
                "
              </span>
            )
          }
          const kind =
            token === id
              ? 'track'
              : /^[a-z]/i.test(token)
                ? 'fn'
                : /^\d/.test(token)
                  ? 'number'
                  : 'punct'
          return (
            <span key={i} className={kind}>
              {token}
            </span>
          )
        })}
    </>
  )
}

export function Score({ open }: { open: Open }) {
  const { song, playing, undoable, language, plan } = useStudio()
  const t = session.t
  const [copied, setCopied] = useState(false)
  const [expanded, expand] = useState(false)
  const [inline, showInline] = useState(preferredWidgets)
  const mode = inline ? 'auto' : 'plain'
  function toggleInline() {
    try {
      localStorage.setItem('astraman.widgets', inline ? 'off' : 'on')
    } catch {
      /* tab only */
    }
    showInline(!inline)
  }
  useEffect(() => {
    if (!expanded) return
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('dialog[open],.quickMenu,.soundBank'))
        expand(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [expanded])
  const pre = useRef<HTMLPreElement>(null)
  const status = useRef<HTMLSpanElement>(null)
  const previous = useRef(song)
  const lines = scoreLines(song, language, mode).filter((row) =>
    inline ? !!row.id || row.text.startsWith('setcpm') : !row.text.startsWith('// @mix '),
  )
  useEffect(() => {
    const pane = pre.current!
    const changed = tracks.filter(
      (id) =>
        song.parts[id].enabled &&
        (!previous.current.parts[id].enabled ||
          previous.current.parts[id].pattern !== song.parts[id].pattern),
    )
    previous.current = song
    const line = pane.querySelector<HTMLElement>('[data-track="' + changed.at(-1) + '"]')
    if (changed.length > 1 && !plan) {
      pane.scrollTop = 0
      return
    }
    if (!line || plan) return
    const offset = line.getBoundingClientRect().top - pane.getBoundingClientRect().top
    if (offset + line.offsetHeight > pane.clientHeight || offset < 0) {
      pane.scrollTop += offset + line.offsetHeight - pane.clientHeight + 12
    }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const id of changed)
        pane
          .querySelector('[data-track="' + id + '"]')
          ?.animate([{ backgroundColor: '#ff965f24' }, { backgroundColor: 'transparent' }], {
            duration: 1100,
            easing: 'ease-out',
          })
    }
  }, [song])
  useEffect(() => {
    const elements = pre.current!.querySelectorAll<HTMLSpanElement>('[data-note]')
    const activated = new Set<string>()
    function paint() {
      const { pending, cycle, phase, events } = session.engine.position()
      status.current!.textContent = pending
        ? plan
          ? t('Queued', 'Jonossa')
          : t('From bar ', 'Tahdista ') + (session.engine.desiredBar + 1)
        : playing
          ? t('Bar ', 'Tahti ') + (cycle + 1)
          : ''
      activated.clear()
      if (!pending)
        for (const ev of events)
          if (phase >= ev.start && phase < ev.start + Math.min(0.1, ev.length))
            activated.add(ev.id + '-' + ev.token)
      elements.forEach((el) => el.classList.toggle('hit', activated.has(el.dataset.note!)))
    }
    paint()
    if (playing) {
      const id = setInterval(paint, 32)
      return () => clearInterval(id)
    }
  }, [song, playing, language, plan, inline])
  async function copy() {
    try {
      await navigator.clipboard.writeText(codeOf(song, language, inline ? 'auto' : 'written'))
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      session.notify(
        t(
          'Clipboard unavailable. Select the code and copy it manually.',
          'Leikepöytä ei ole käytettävissä. Valitse koodi ja kopioi se käsin.',
        ),
      )
    }
  }
  return (
    <section
      className={'score panel' + (expanded ? ' expandedCode' : '') + (inline ? ' withWidgets' : '')}
      aria-label={t('Live code', 'Livekoodi')}
    >
      <div className="sectionHead">
        <h2>
          <Code size={21} weight="bold" />
          {t('Live code', 'Livekoodi')}
        </h2>
        <span className="language">Strudel</span>
        <span ref={status} className="barStatus" />
        <div className="actions">
          <IconButton
            className="toggleWidgets"
            label={t('Inline controls and visuals', 'Säätimet ja kuvaajat riveillä')}
            aria-pressed={inline}
            onClick={toggleInline}
          >
            <Waveform size={20} weight="bold" />
          </IconButton>
          <IconButton
            className="sizeCode"
            label={
              expanded
                ? t('Restore studio layout', 'Palauta studionäkymä')
                : t('Expand live code', 'Suurenna livekoodi')
            }
            aria-pressed={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <ArrowsInSimple size={19} /> : <ArrowsOutSimple size={19} />}
          </IconButton>
          <IconButton
            label={t('Undo last change', 'Kumoa viimeisin muutos')}
            disabled={!undoable}
            onClick={() => session.undo()}
          >
            <ArrowCounterClockwise size={19} />
          </IconButton>
          <IconButton
            label={copied ? t('Copied', 'Kopioitu') : t('Copy code', 'Kopioi koodi')}
            onClick={copy}
          >
            {copied ? <Check size={19} /> : <Copy size={19} />}
          </IconButton>
          <button className="editBtn" onClick={() => open('code')}>
            <PencilSimple size={16} />
            {t('Edit', 'Muokkaa')}
          </button>
        </div>
      </div>
      <pre
        ref={pre}
        tabIndex={0}
        aria-label={t('Strudel code', 'Strudel-koodi')}
        className={lines.filter((l) => l.id).length > 3 ? 'dense' : ''}
      >
        {lines.map(({ text, id }, i) => {
          const view = id && widgetsFor(id, song.parts[id], mode)?.view
          return (
            <code key={id || i} data-track={id}>
              <span className="lineNo" aria-hidden="true">
                {i + 1}
              </span>
              <span className="line">
                <ColorLine id={id} line={text} mode={mode} />
                {id && view && <InlineVisual id={id} part={song.parts[id]} view={view} />}
              </span>
              {'\n'}
            </code>
          )
        })}
      </pre>
    </section>
  )
}

export function Editor({ close }: { close: () => void }) {
  const { language } = useStudio()
  const t = session.t
  const [opening] = useState(() => session.state)
  const [source, setSource] = useState(() =>
    codeOf(opening.song, language, preferredWidgets() ? 'auto' : 'written'),
  )
  const [error, setError] = useState('')
  function submit() {
    try {
      session.applyCode(source, opening.song, opening.step)
      close()
    } catch (e) {
      setError(localError((e as Error).message, language))
    }
  }
  return (
    <Modal title={t('Edit live code', 'Muokkaa livekoodia')} close={close} wide>
      <p>
        {t(
          'Playback continues as you edit. Press ⌘/Ctrl + Enter to apply.',
          'Soitto jatkuu muokkauksen ajan. Ota muutos käyttöön painamalla ⌘/Ctrl + Enter.',
        )}
      </p>
      {opening.plan && (
        <p>
          {t('Editing section ', 'Muokkaat osaa ')}
          <strong>
            {sectionName(sectionAt(opening.plan.sections, opening.step).section.kind, language)}
          </strong>
          {t('. Tempo applies to the whole arrangement.', '. Tempo koskee koko sovitusta.')}
        </p>
      )}
      <textarea
        className="editor"
        value={source}
        autoFocus
        spellCheck={false}
        aria-label={t('Editable score', 'Muokattava koodi')}
        onChange={(e) => {
          setSource(e.target.value)
          setError('')
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault()
            submit()
          }
        }}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <details>
        <summary>{t('Supported Strudel syntax', 'Tuettu Strudel-syntaksi')}</summary>
        <p>
          {t(
            'One line per track. Use bd on kick, sd, cp, rim, lt, mt, ht or cb on snare, and hh, oh, shaker, tb, rd or cr on hats.',
            'Yksi raita riville. Bassorummulla (kick) toimii bd, virvelillä (snare) sd, cp, rim, lt, mt, ht ja cb sekä hi-hatilla (hats) hh, oh, shaker, tb, rd ja cr.',
          )}
        </p>
        <p>
          {t(
            'Bass, pad and lead use notes c1–b6. Try .s("epiano"). Preview sounds in Mixer → Instruments. Try a color like epiano_velvet or blend two sounds with epiano_velvet__bell.',
            'Raidoilla bass, pad ja lead käyvät sävelet c1–b6. Kokeile .s("epiano"). Voit kuunnella äänet kohdassa Mikseri → Soittimet. Kokeile sävyä epiano_velvet tai yhdistä kaksi ääntä kirjoittamalla epiano_velvet__bell.',
          )}
        </p>
        <p>
          {t(
            'Use spaces, rests (~), groups [ ], alternation < >, commas for chords and * for repeats. Use gain, room, delay (0–1) and lpf (80–18,000 Hz). Add .duck(0.55) on bass, pad or lead for a 55% dip on each kick.',
            'Käytä välilyöntejä, taukoja (~), ryhmiä [ ], vuorottelua < >, pilkkuja soinnuissa ja *-toistoa. Käytä tehosteita gain, room, delay (0–1) ja lpf (80–18 000 Hz). Lisää bassolle, soinnuille tai melodialle .duck(0.55), niin raita vaimenee 55 % jokaisella bassorummun iskulla.',
          )}
        </p>
        <p>
          {t(
            'Chain effects on the same line or below a track. Try .acidenv(slider(0.3)) for a filter sweep or .lpf(slider(850, 100, 8000, 10)). Add one view per track with ._pianoroll(), ._scope() or ._spectrum().',
            'Jatka tehosteita samalla rivillä tai sen alla. Kokeile suodinpyyhkäisyä .acidenv(slider(0.3)) tai .lpf(slider(850, 100, 8000, 10)). Lisää raidalle yksi kuvaaja komennoilla ._pianoroll(), ._scope() tai ._spectrum().',
          )}
        </p>
        <code className="example">
          bass: note("a1 ~ e2 g2").s("sawtooth").lpf(740).duck(0.55).gain(0.7)
        </code>
      </details>
      <div className="buttons">
        <button onClick={close}>{t('Cancel', 'Peruuta')}</button>
        <button className="primary" onClick={submit}>
          {t('Play changes', 'Soita muutokset')}
        </button>
      </div>
    </Modal>
  )
}

export function Mixer({ showLibrary }: { showLibrary: () => void }) {
  const { song, language } = useStudio()
  const t = session.t
  return (
    <section className="mixer panel" aria-label={t('Mixer', 'Mikseri')}>
      <div className="sectionHead">
        <h2>
          <FadersHorizontal size={20} weight="bold" />
          {t('Mixer', 'Mikseri')}
        </h2>
        <Automation />
        <Instruments showLibrary={showLibrary} />
      </div>
      <div className="strips">
        {tracks.map((id) => {
          const p = song.parts[id],
            active = p.enabled && p.gain > 0
          const sample = sampleInfo(p.sample)
          const sound =
            sample?.name ??
            (p.wave
              ? t(...describeWave(p.wave).title)
              : (p.pattern.split(/[\s\[\]<>~]+/).find(Boolean) ?? ''))
          return (
            <div key={id} className={'strip ' + id + (active ? ' active' : '')}>
              <button
                title={
                  (active ? t('Mute ', 'Mykistä ') : t('Add ', 'Lisää ')) +
                  trackName(id, language).toLowerCase()
                }
                onClick={() => session.fader(id)}
                aria-pressed={active}
              >
                {active ? (
                  <SpeakerHigh size={17} weight="fill" />
                ) : p.enabled ? (
                  <SpeakerSlash size={17} />
                ) : (
                  <Plus size={16} weight="bold" />
                )}
                {trackName(id, language)}
              </button>
              <Range
                label={trackName(id, language)}
                value={p.enabled ? p.gain : 0}
                set={(v) => session.fader(id, v)}
              />
              {p.sample && (
                <button className="assigned" title={sound} onClick={showLibrary}>
                  {sample?.name ?? t('Fallback', 'Varaääni')}
                </button>
              )}
            </div>
          )
        })}
      </div>
      <LiveControls />
    </section>
  )
}
