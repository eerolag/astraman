import { nearestKit } from '../bank/interpret.ts'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowUpRight,
  Code,
  Copy,
  DownloadSimple,
  Equalizer,
  FlowArrow,
  Headphones,
  MusicNotes,
  SlidersHorizontal,
} from '@phosphor-icons/react'
import { trackName, type Language } from '../i18n.ts'
import { describeWave } from '../music/instruments.ts'
import { tracks, type Track } from '../music/score.ts'
import { readSource, type ScoreReference } from '../bank/scores.ts'
import {
  effectNames,
  techniques,
  type Passage,
  type ScoreMap,
  type SourcePart,
  type Technique,
} from '../bank/score-map.ts'
import { scoreLesson } from '../bank/score-choice.ts'
import { activeSpans, displaySpans } from '../bank/score-sounds.ts'
import type { Reference } from '../bank/references.ts'
import { session, useText } from './shared.tsx'

const colors: Record<Track, string> = {
  kick: '#ff9967',
  snare: '#f4bb71',
  hats: '#e2da92',
  bass: '#8dd3c1',
  pad: '#9baef8',
  lead: '#c9a1f2',
}
const atBar = (score: ScoreMap, i: number) => score.passages.slice(0, i).reduce((n, s) => n + s.bars, 1)
function count(section: Passage, score: ScoreMap, id: Track) {
  return section.levels.reduce((sum, v, i) => sum + (score.parts[i].role === id ? v / 100 : 0), 0)
}
export function StructurePreview({ score }: { score: ScoreMap }) {
  if (!score.passages.length) return null
  return (
    <span aria-hidden className="mapPreview">
      {score.passages.map((s, i) => (
        <span key={i} style={{ flex: s.bars }}>
          {tracks.map((id) => (
            <i
              key={id}
              style={{ background: colors[id], opacity: Math.min(1, count(s, score, id) * 0.82) }}
            />
          ))}
        </span>
      ))}
    </span>
  )
}

function Notes({ score, go }: { score: ScoreMap; go: (line: number) => void }) {
  const t = useText(),
    language = session.state.language
  const [picked, select] = useState(0)
  const form = score.passages,
    now = form[picked]
  const roles = tracks.filter((id) => score.parts.some((p) => p.role === id))
  const start = atBar(score, picked)
  const lesson = scoreLesson(score, language, now)
  const caption = (s: Passage, i: number) => {
    const begin = atBar(score, i)
    return (
      (s.bars === 1 ? t('Bar ', 'Tahti ') : t('Bars ', 'Tahdit ')) +
      begin +
      (s.bars === 1 ? '' : '–' + (begin + s.bars - 1)) +
      (s.label ? ' · ' + s.label : '')
    )
  }
  return (
    <>
      <div className="timingNote">
        {score.timing === 'sequence'
          ? t('Section order from arrange().', 'Osien järjestys tulee arrange()-kutsuista.')
          : score.timing === 'masks'
            ? t(
                'Time masks switch each layer on or off.',
                'Aikamaskeilla valitaan milloin kukin raita soi.',
              )
            : t('Independent cycles', 'Eripituiset syklit') +
              ' · ' +
              score.periods?.join(' / ') +
              '. ' +
              t('Showing the first ', 'Näkymässä ensimmäiset ') +
              score.cycles +
              t(' cycles.', ' sykliä.')}{' '}
        {score.simplified
          ? t(
              'Adapted to whole bars and up to 12 sections.',
              'Sovitettu kokonaisiin tahteihin ja enintään 12 osaan.',
            )
          : t('One cycle per bar.', 'Yksi sykli tahtia kohti.')}
      </div>
      <div className="mapFrame">
        <div className="mapNames" aria-hidden>
          <span>{t('Bars', 'Tahdit')}</span>
          {roles.map((id) => (
            <span key={id} style={{ color: colors[id] }}>
              {trackName(id, language)}
            </span>
          ))}
        </div>
        <div className="mapTime">
          {form.map((s, i) => {
            const active = roles
              .filter((id) => count(s, score, id) > 0)
              .map((id) => trackName(id, language))
            const label =
              s.bars +
              t(s.bars === 1 ? ' bar' : ' bars', s.bars === 1 ? ' tahti' : ' tahtia') +
              ' · ' +
              caption(s, i) +
              ' · ' +
              active.join(', ')
            return (
              <button
                key={i}
                aria-pressed={i === picked}
                aria-label={label}
                title={label}
                style={{ flexGrow: s.bars }}
                onClick={() => select(i)}
              >
                <span>{s.bars}</span>
                {roles.map((id) => {
                  const strength = count(s, score, id)
                  return (
                    <i
                      key={id}
                      style={
                        {
                          '--lane-color': colors[id],
                          '--amount': strength ? Math.min(1, 0.22 + 0.38 * strength) : 0,
                        } as CSSProperties
                      }
                    />
                  )
                })}
              </button>
            )
          })}
        </div>
      </div>
      <div className="passageNote" aria-live="polite">
        <b>{caption(now, picked)}</b> · {now.levels.filter(Boolean).length}
        {now.levels.filter(Boolean).length === 1 ? t(' layer', ' kerros') : t(' layers', ' kerrosta')}
        <button className="sourceJump" onClick={() => go(now.line)}>
          <Code size={14} />
          {t('Line ', 'Rivi ')}
          {now.line}
        </button>
        <p>
          {roles
            .filter((id) => count(now, score, id) > 0)
            .map((id) => trackName(id, language))
            .join(' · ') || t('Pause', 'Tauko')}
        </p>
        {start > 1 &&
          (() => {
            const change = (add: boolean) =>
              roles
                .filter(
                  (id) =>
                    Boolean(count(now, score, id)) === add &&
                    Boolean(count(form[picked - 1], score, id)) !== add,
                )
                .map((id) => trackName(id, language))
            const enter = change(true),
              exit = change(false)
            return (
              <p>
                {enter.length > 0 && <span className="enters">+ {enter.join(', ')}</span>}
                {exit.length > 0 && <span className="exits">− {exit.join(', ')}</span>}
              </p>
            )
          })()}
      </div>
      <p className="insight">
        <button className="sourceJump" onClick={() => go(lesson.line)}>
          {trackName(lesson.role, language)} · {t('line ', 'rivi ')}
          {lesson.line}
        </button>{' '}
        {lesson.what}
      </p>
    </>
  )
}

function setting(p: SourcePart, key: Technique, language: Language) {
  const tag = effectNames[key][language === 'en' ? 0 : 1]
  const value =
    key === 'lpf' || key === 'delay' || key === 'room' || key === 'envelope' || key === 'duck'
      ? p.settings[key]
      : undefined
  return (
    tag +
    (value != null ? ' ' + Math.round(value * 100) / 100 + (key === 'lpf' ? ' Hz' : '') : '') +
    (p.motion.includes(key) ? ' ↝' : '')
  )
}

function Orchestra({ item, go }: { item: ScoreReference; go: (line: number) => void }) {
  const language = session.state.language,
    t = useText()
  return (
    <>
      <p className="timingNote">
        {t(
          'Select a sound or effect to see its line. ↝ marks a changing value.',
          'Näet koodirivin valitsemalla soundin tai tehosteen. ↝ tarkoittaa muuttuvaa arvoa.',
        )}
      </p>
      <div className="partsList">
        {item.score.parts.map((p, i) => {
          const title = p.sounds.join(' + ') || p.label || trackName(p.role, language)
          const ranges = displaySpans(activeSpans(item.score, [i]))
          const voice = p.wave
            ? describeWave(p.wave).title[language === 'en' ? 0 : 1]
            : nearestKit(p)?.name
          const choice =
            t('Try layer', 'Kokeile raitaa') + ' · ' + (p.label || title) + (voice ? ' · ' + voice : '')
          return (
            <div key={i} className="oneLayer">
              <div className="instrumentInfo">
                <span style={{ color: colors[p.role] }}>{trackName(p.role, language)}</span>
                <button
                  className="sourceJump"
                  onClick={() => go(p.line)}
                  title={t('Line ', 'Rivi ') + p.line}
                >
                  {p.bank && p.bank + ' · '}
                  {title}
                </button>
                {p.label && p.label !== title && <small>{p.label}</small>}
                <small>
                  {t('L', 'R')}
                  {p.line}
                </small>
                {voice && <small className="localMatch">→ {voice}</small>}
                {ranges && (
                  <small className="layerSpans">
                    {t('Bars ', 'Tahdit ')}
                    {ranges}
                  </small>
                )}
              </div>
              <div className="layerFx">
                {techniques
                  .filter((k) => p.effects[k] != null)
                  .map((k) => (
                    <button
                      key={k}
                      className="fxJump"
                      onClick={() => go(p.effects[k]!)}
                      title={t('Line ', 'Rivi ') + p.effects[k]}
                    >
                      {setting(p, k, language)}
                    </button>
                  ))}
              </div>
              <button
                className="thinBtn tryLayer"
                title={choice}
                aria-label={choice}
                onClick={() => session.useScore(item, i)}
              >
                <Headphones size={15} />
                {t('Try', 'Kokeile')}
              </button>
            </div>
          )
        })}
      </div>
    </>
  )
}

function download(bytes: ArrayBuffer, name: string) {
  const link = document.createElement('a')
  link.download =
    (name
      .replace(/[^\p{L}\p{N} _.-]/gu, '')
      .trim()
      .slice(0, 100) || 'Strudel') + '.txt'
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'text/plain;charset=utf-8' }))
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function SourceText({ item, line = 0 }: { item: Reference; line?: number }) {
  const t = useText()
  const [doc, setDoc] = useState<{ bytes: ArrayBuffer; text: string } | null>()
  const viewer = useRef<HTMLPreElement>(null)
  useEffect(() => {
    let cancelled = false
    readSource(item)
      .then((bytes) => {
        if (!cancelled) setDoc({ bytes, text: new TextDecoder().decode(bytes) })
      })
      .catch(() => {
        if (!cancelled) setDoc(null)
      })
    return () => {
      cancelled = true
    }
  }, [item])
  useEffect(() => {
    const box = viewer.current
    if (box && line) {
      const target = box.querySelector<HTMLElement>('.sourceMark')
      if (target) box.scrollTop = target.offsetTop - box.clientHeight / 3
    }
  }, [doc, line])
  if (!doc)
    return (
      <p role="status">
        {doc === null
          ? t('Source unavailable.', 'Lähdekoodia ei voi avata.')
          : t('Reading…', 'Luetaan…')}
      </p>
    )
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(doc.text)
      session.notify(t('Strudel code copied.', 'Strudel-koodi kopioitu.'))
    } catch {
      session.notify(t('Select the text to copy it.', 'Kopioi valitsemalla teksti.'))
    }
  }
  // Keep the viewer plain text. Never mount markup or interpret script URLs.
  const lines = doc.text.split(/\r\n|\r|\n/)
  const from = lines.length > 1600 ? Math.max(0, line - 500) : 0
  return (
    <div className="sourceRead">
      <div className="sourceTools">
        <span>
          {lines.length} {t('lines', 'riviä')} · {t('Read only', 'Vain luku')}
        </span>
        <button className="thinBtn" onClick={copyText}>
          <Copy size={15} />
          {t('Copy', 'Kopioi')}
        </button>
        <button className="thinBtn" onClick={() => download(doc.bytes, item.name)}>
          <DownloadSimple size={15} />
          {t('Save .txt', 'Tallenna .txt')}
        </button>
      </div>
      <pre
        ref={viewer}
        tabIndex={0}
        role="region"
        aria-label={t('Strudel source code', 'Strudel-lähdekoodi')}
        dir="ltr"
      >
        <code>
          {lines.slice(from, from + 1600).map((text, index) => {
            const n = index + from + 1
            return (
              <span
                className={line === n ? 'sourceMark' : /^\s*\/\//.test(text) ? 'sourceComment' : ''}
                key={n}
                data-number={n}
              >
                {text || ' '}
                {'\n'}
              </span>
            )
          })}
        </code>
      </pre>
      <p>
        {lines.length > 1600
          ? t(
              'Excerpt shown. Copy or save for the full text. ',
              'Näkymässä on ote. Kopioi tai tallenna koko teksti. ',
            )
          : ''}
        {t(
          'Astraman reads the text locally. External samples and scripts are never loaded.',
          'Astraman lukee tekstin paikallisesti. Ulkoisia sampleja tai skriptejä ei ladata.',
        )}
      </p>
    </div>
  )
}

export function StrudelBook({
  item,
  close,
  initialTab,
  initialLine = 0,
}: {
  item: ScoreReference
  close: () => void
  initialTab?: 'tracks' | 'code'
  initialLine?: number
}) {
  const t = useText(),
    score = item.score
  const hasForm = !!score.passages.length
  const [tab, setTab] = useState<'form' | 'tracks' | 'code'>(initialTab ?? (hasForm ? 'form' : 'tracks'))
  const [line, setLine] = useState(initialLine)
  const heading = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = heading.current
    const scroller = node?.closest('.bankContent')
    const row = node?.closest('.fileItem')
    if (!node || !scroller || !row) return
    const sticky = scroller.querySelector('.bankFilters')?.clientHeight ?? 60
    const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - sticky
    if (offset < 0 || offset > 90) scroller.scrollTop += offset
  }, [item])
  function show(n: number) {
    setLine(n)
    setTab('code')
    heading.current?.scrollIntoView({ block: 'start' })
  }
  return (
    <div className="sourceBook">
      <div className="bookTabs" ref={heading}>
        {hasForm && (
          <button aria-pressed={tab === 'form'} onClick={() => setTab('form')}>
            <FlowArrow size={16} />
            {t('Structure', 'Rakenne')}
          </button>
        )}
        <button aria-pressed={tab === 'tracks'} onClick={() => setTab('tracks')}>
          <Equalizer size={16} />
          {t('Tracks & FX', 'Raidat ja tehosteet')}
        </button>
        <button aria-pressed={tab === 'code'} onClick={() => show(0)}>
          <Code size={16} />
          {t('Code', 'Koodi')}
        </button>
      </div>
      {tab === 'form' ? (
        <Notes score={score} go={show} />
      ) : tab === 'tracks' ? (
        <Orchestra item={item} go={show} />
      ) : (
        <SourceText item={item} line={line} />
      )}

      <div className="learnActions">
        {hasForm && (
          <button
            className="thinBtn useForm"
            onClick={() => {
              session.useScore(item, 'form')
              close()
            }}
          >
            <MusicNotes size={16} />
            {t('Apply structure', 'Sovita rakenne')}
          </button>
        )}
        <button className="thinBtn" onClick={() => session.useScore(item, 'effects')}>
          <SlidersHorizontal size={16} />
          {t('Effects only', 'Vain tehosteet')}
        </button>
        {item.record && (
          <span className="bookLinks">
            <a href={item.record.source} target="_blank" rel="noreferrer">
              {t('Source', 'Lähde')} <ArrowUpRight size={13} />
            </a>
            <a href={item.record.rights} target="_blank" rel="noreferrer">
              CC0 <ArrowUpRight size={13} />
            </a>
          </span>
        )}
      </div>
      <p className="estimate">
        {t(
          'Estimates from code. Uses the closest Astraman sounds and keeps your tempo.',
          'Arviot perustuvat koodiin. Astraman valitsee lähimmät omat soundinsa ja säilyttää tempon.',
        )}
      </p>
    </div>
  )
}
