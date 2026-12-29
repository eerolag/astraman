import { browserEdition } from '../platform.ts'
import { useState, useEffect, useRef, Fragment } from 'react'
import type { ReactNode } from 'react'
import {
  PencilSimple,
  Trash,
  Waveform,
  Queue,
  DownloadSimple,
  Play,
  Pause,
  Check,
  X,
  Plus,
  MagnifyingGlass,
  DotsThree,
  ClockCounterClockwise,
  Record,
  HardDrives,
  Star,
  MagicWand,
} from '@phosphor-icons/react'
import { displayName, patternName } from '../library.ts'
import type { Entry } from '../library.ts'
import { lengthOf } from '../music/form.ts'
import { describeIdea, study } from '../music/examples.ts'
import { clock, sectionList, defaultTitle } from '../i18n.ts'
import { deleteTake, downloadTake, listTakes, takeAudio } from '../music/record.ts'
import type { Take } from '../music/record.ts'
import { useStudio, session, IconButton } from './shared.tsx'

function stamp(at: number) {
  return new Date(at).toLocaleString(session.state.language === 'fi' ? 'fi-FI' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
function Remove({ label, remove }: { label: string; remove: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const t = session.t
  return confirm ? (
    <div className="deleteButtons">
      <button className="removeYes" onClick={remove}>
        {t('Delete', 'Poista')}
      </button>
      <IconButton label={t('Cancel', 'Peruuta')} onClick={() => setConfirm(false)}>
        <X size={17} />
      </IconButton>
    </div>
  ) : (
    <IconButton label={t('Delete ', 'Poista ') + label} onClick={() => setConfirm(true)}>
      <Trash size={17} />
    </IconButton>
  )
}
function RowOptions({
  title,
  at,
  size,
  children,
}: {
  title: string
  at: number
  size?: string
  children: ReactNode
}) {
  const [shown, setShown] = useState(false)
  const t = session.t
  return (
    <>
      <IconButton
        className="moreOptions"
        label={t('Options for ', 'Lisävalinnat, ') + title}
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
      >
        <DotsThree weight="bold" size={20} />
      </IconButton>
      {shown && (
        <div className="rowTools">
          {size ? <span>{size}</span> : <time dateTime={new Date(at).toISOString()}>{stamp(at)}</time>}
          {children}
        </div>
      )}
    </>
  )
}
function group(entry: Entry) {
  const title = [defaultTitle('fi'), defaultTitle('en')].includes(entry.title)
    ? defaultTitle(session.state.language)
    : entry.title
  const when = new Date(entry.at)
  const date =
    when.toDateString() === new Date().toDateString()
      ? session.t('Today', 'Tänään')
      : when.toLocaleDateString(session.state.language === 'fi' ? 'fi-FI' : 'en-GB', {
          month: 'short',
          day: 'numeric',
          year: when.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
        })
  return { title, date }
}
function Example({ entry, close }: { entry: Entry; close: () => void }) {
  const { language } = session.state
  const t = session.t
  let summary
  try {
    summary = describeIdea(study(entry), language)
  } catch {
    return <p>{t('Couldn’t read this example.', 'Esimerkkiä ei voitu lukea.')}</p>
  }
  return (
    <div className="exampleIdea">
      <p>{summary}</p>
      <button
        onClick={() => {
          session.useExample(entry.id)
          close()
        }}
      >
        <MagicWand size={16} />
        {t('Use this idea', 'Käytä ideaa')}
      </button>
    </div>
  )
}
function PatternRow({ entry, close, showIdea }: { entry: Entry; close: () => void; showIdea: boolean }) {
  const t = session.t
  const { entryId, language } = session.state
  const [edit, setEdit] = useState(false)
  const [peek, setPeek] = useState(false)
  const label = displayName(entry, language)
  const size = entry.sections ? lengthOf(entry.sections) + t(' bars', ' tahtia') : t('Loop', 'Looppi')
  const description =
    label +
    ' · ' +
    stamp(entry.at) +
    (entry.sections ? ' · ' + sectionList(entry.sections, language) : '')
  return (
    <li className={'archiveRow' + (entry.id === entryId ? ' selected' : '')}>
      {edit ? (
        <form
          className="rename"
          onSubmit={(event) => {
            event.preventDefault()
            const name = new FormData(event.currentTarget).get('name')
            session.rename(entry.id, String(name ?? ''))
            setEdit(false)
          }}
        >
          <input
            autoFocus
            aria-label={t('Pattern name', 'Kuvion nimi')}
            defaultValue={patternName(entry, language)}
            name="name"
            maxLength={70}
            onFocus={(e) => e.target.select()}
          />
          <IconButton type="submit" label={t('Save name', 'Tallenna nimi')}>
            <Check size={19} />
          </IconButton>
          <IconButton label={t('Cancel', 'Peruuta')} onClick={() => setEdit(false)}>
            <X size={18} />
          </IconButton>
        </form>
      ) : (
        <>
          <button
            className="restore"
            title={description}
            aria-current={entry.id === entryId ? 'true' : undefined}
            onClick={() => {
              session.recall(entry)
              close()
            }}
          >
            <span className="sr-only">{t('Restore and play ', 'Palauta ja soita ')}</span>
            <span className="entryIcon">
              {entry.sections ? <Queue size={21} /> : <Waveform size={20} />}
              <Play size={16} weight="fill" />
            </span>
            <span className="entryInfo">
              <strong>{patternName(entry, language)}</strong>
              <small>
                {size} · {entry.song.bpm} BPM
              </small>
            </span>
          </button>
          <IconButton
            className="starPattern"
            label={
              (entry.starred
                ? t('Remove from examples, ', 'Poista esikuvista, ')
                : t('Star as an example, ', 'Tähditä esikuvaksi, ')) + label
            }
            aria-pressed={!!entry.starred}
            onClick={() => {
              setPeek(!entry.starred)
              session.star(entry.id, !entry.starred)
            }}
          >
            <Star size={16} weight={entry.starred ? 'fill' : 'regular'} />
          </IconButton>
          <RowOptions at={entry.at} title={label}>
            <IconButton label={t('Rename ', 'Nimeä ') + label} onClick={() => setEdit(true)}>
              <PencilSimple size={17} />
            </IconButton>
            <Remove label={label} remove={() => session.remove(entry.id)} />
          </RowOptions>
          {entry.starred && (showIdea || peek) && <Example entry={entry} close={close} />}
        </>
      )}
    </li>
  )
}
function RecordingRow({
  take,
  open,
  setOpen,
  refresh,
}: {
  take: Take
  open: boolean
  setOpen: (on: boolean) => void
  refresh: () => void
}) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  const t = session.t
  useEffect(() => {
    if (!open) return
    let cancelled = false,
      object = ''
    takeAudio(take)
      .then((blob) => {
        if (!cancelled) {
          object = URL.createObjectURL(blob)
          setUrl(object)
        }
      })
      .catch(() => setError(true))
    return () => {
      cancelled = true
      if (object) URL.revokeObjectURL(object)
      setUrl('')
    }
  }, [open, take])
  return (
    <li className="archiveRow audioRow">
      <button className="restore" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="audioPlay">
          {open ? <Pause size={17} /> : <Play size={16} weight="fill" />}
        </span>
        <span className="entryInfo">
          <strong>{take.title}</strong>
          <small>
            {clock(take.frames / take.rate)} · {stamp(take.at)}
          </small>
        </span>
      </button>
      <RowOptions
        at={take.at}
        title={take.title}
        size={'WAV · ' + ((take.frames * 4) / 1e6).toFixed(1) + ' MB'}
      >
        <IconButton
          label={t('Download recording', 'Lataa tallenne')}
          onClick={() => downloadTake(take).catch(() => setError(true))}
        >
          <DownloadSimple size={19} />
        </IconButton>
        <Remove
          label={take.title}
          remove={() => {
            void deleteTake(take.id)
              .then(refresh)
              .catch(() => setError(true))
          }}
        />
      </RowOptions>
      {open && url && <audio aria-label={take.title} autoPlay controls src={url} />}
      {error && (
        <p className="error">
          {t('Could not access this recording.', 'Tallenteen avaaminen ei onnistunut.')}
        </p>
      )}
    </li>
  )
}

export function History({
  close,
  compact,
  expanded,
}: {
  close: () => void
  compact: boolean
  expanded: boolean
}) {
  const drawer = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = drawer.current
    if (!el) return
    el.showModal()
    return () => el.close()
  }, [compact, expanded])
  const { entries, plan, language, recordAt, recording } = useStudio()
  const t = session.t
  const [tab, setTab] = useState<'patterns' | 'takes'>('patterns')
  const [takes, setTakes] = useState<Take[]>([])
  const [error, setError] = useState(false)
  const [open, setOpen] = useState('')
  const [search, setSearch] = useState('')
  const [onlyStars, setOnlyStars] = useState(false)
  const count = entries.filter((e) => e.starred).length
  useEffect(() => {
    if (!count) setOnlyStars(false)
  }, [count])
  const [saved, setSaved] = useState('')
  useEffect(() => {
    if (!saved) return
    const timeout = setTimeout(() => setSaved(''), 3000)
    return () => clearTimeout(timeout)
  }, [saved])
  function refresh() {
    void listTakes()
      .then(setTakes)
      .catch(() => setError(true))
  }
  useEffect(() => {
    if (!expanded) {
      setOpen('')
      return
    }
    session.refreshHistory()
    refresh()
  }, [recording, expanded])
  if (!expanded) return null
  const visible = takes.filter((take) => take.at !== recordAt)
  const query = search.trim().toLowerCase()
  const rows = onlyStars && count ? entries.filter((e) => e.starred) : entries
  const matches = !query
    ? rows
    : rows.filter((e) =>
        (
          displayName(e, language) +
          ' ' +
          e.song.bpm +
          (e.sections ? ' ' + sectionList(e.sections, language) : ' loop')
        )
          .toLowerCase()
          .includes(query),
      )
  const heading = t('History', 'Historia')
  const contents = (
    <div className="historyBody">
      <header className="historyHead">
        <h2>
          <ClockCounterClockwise size={20} weight="bold" />
          {heading}
        </h2>
        {tab === 'patterns' && count > 0 && (
          <button
            className="starFilter"
            aria-pressed={onlyStars}
            aria-label={t('Show only starred patterns', 'Näytä vain tähdelliset kuviot') + ', ' + count}
            title={
              onlyStars
                ? t('Show all patterns', 'Näytä kaikki kuviot')
                : t('Show my examples', 'Näytä esikuvani')
            }
            onClick={() => {
              setOnlyStars(!onlyStars)
              setSearch('')
            }}
          >
            <Star size={15} weight="fill" />
            {count}
          </button>
        )}
        {compact && (
          <IconButton label={t('Hide history', 'Piilota historia')} onClick={close}>
            <X size={20} />
          </IconButton>
        )}
      </header>
      <div className="switcher" role="group" aria-label={heading}>
        <button
          aria-pressed={tab === 'patterns'}
          onClick={() => {
            setOpen('')
            setTab('patterns')
          }}
        >
          {t('Patterns', 'Kuviot')} <span>{entries.length}</span>
        </button>
        <button aria-pressed={tab === 'takes'} onClick={() => setTab('takes')}>
          {t('Recordings', 'Tallenteet')} <span>{visible.length}</span>
        </button>
      </div>
      {tab === 'patterns' ? (
        <>
          {onlyStars && (
            <p className="starInfo">
              {browserEdition
                ? t(
                    'Astraman borrows timing and sound ideas from these patterns.',
                    'Astraman poimii näistä kuvioista rytmejä ja sointivärejä.',
                  )
                : t(
                    'Astraman borrows timing and sound ideas from these patterns. GPT gets a short summary of up to three examples.',
                    'Astraman poimii näistä rytmejä ja sointivärejä. GPT saa yhteenvedon enintään kolmesta esikuvasta.',
                  )}
            </p>
          )}
          {plan && (
            <button
              className="saveMoment"
              onClick={() => {
                const e = session.snapshotLoop()
                setSaved(patternName(e, language))
                setOnlyStars(false)
                setSearch('')
              }}
            >
              <Plus size={16} />
              {t('Save this loop', 'Tallenna tämä looppi')}
            </button>
          )}
          {saved && <p role="status">{t('Saved ', 'Tallennettu ') + saved}</p>}
          {(entries.length > 5 || !!search) && (
            <label className="search">
              <MagnifyingGlass size={17} />
              <input
                type="search"
                aria-label={t('Find a pattern', 'Etsi kuviota')}
                placeholder={t('Name, section or tempo', 'Nimi, osa tai tempo')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )}
          {matches.length > 0 ? (
            <ul className="archive" aria-label={t('Saved patterns', 'Tallennetut kuviot')}>
              {matches.map((entry, i) => {
                const { title, date } = group(entry)
                const prev = i ? group(matches[i - 1]) : null
                return (
                  <Fragment key={entry.id}>
                    {(prev?.title !== title || prev.date !== date) && (
                      <li className="archiveGroup">
                        <span title={title}>{title}</span>
                        <span>{date}</span>
                      </li>
                    )}
                    <PatternRow entry={entry} showIdea={onlyStars} close={compact ? close : () => {}} />
                  </Fragment>
                )
              })}
            </ul>
          ) : entries.length > 0 ? (
            <p>{t('No matching patterns.', 'Ei osumia.')}</p>
          ) : (
            <div className="historyEmpty">
              <Waveform size={35} weight="light" />
              <strong>{t('No patterns yet', 'Ei vielä kuvioita')}</strong>
              <p>
                {t(
                  'Start playing. Each new variation gets a name and a place here.',
                  'Aloita soitto. Jokainen uusi muunnelma saa nimen ja tallentuu tähän.',
                )}
              </p>
              <button
                className="secondary"
                onClick={() => {
                  session.play()
                  if (compact) close()
                }}
              >
                <Play size={14} weight="fill" />
                {t('Play the beat', 'Soita komppi')}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          {recording !== 'off' && (
            <button
              className="saveMoment stopTake"
              disabled={recording !== 'on'}
              onClick={() => session.finishRecording()}
            >
              <Record size={17} weight="fill" />
              {t('Stop and save recording', 'Lopeta ja tallenna')}
            </button>
          )}
          {visible.length > 0 && (
            <ul className="archive" aria-label={t('Saved recordings', 'Tallenteet')}>
              {visible.map((take) => (
                <RecordingRow
                  key={take.id}
                  take={take}
                  open={open === take.id}
                  setOpen={(on) => setOpen(on ? take.id : '')}
                  refresh={refresh}
                />
              ))}
            </ul>
          )}
          {error ? (
            <p role="alert">
              {t('Browser storage is not available.', 'Selain ei salli paikallista tallennusta.')}
            </p>
          ) : (
            !visible.length && (
              <div className="historyEmpty">
                <Record size={33} />
                <strong>
                  {recording !== 'off'
                    ? t('Recording…', 'Tallennetaan…')
                    : t('No recordings yet', 'Ei vielä tallenteita')}
                </strong>
                <p>
                  {t(
                    'Record saves the music and Astraman’s voice as a stereo WAV. Your microphone stays out of the mix.',
                    'Tallenna ottaa musiikin ja Astramanin äänen talteen stereo-WAVina. Oma mikrofonisi jää pois.',
                  )}
                </p>
                {recording === 'off' && (
                  <button
                    className="secondary"
                    onClick={() => {
                      void session.record()
                      if (compact) close()
                    }}
                  >
                    <Record weight="fill" size={16} />
                    {t('Start recording', 'Aloita tallennus')}
                  </button>
                )}
              </div>
            )
          )}
        </>
      )}
      <div className="historyFoot">
        <HardDrives size={16} />
        {tab === 'patterns'
          ? t('Saved in this browser', 'Tallennus tähän selaimeen')
          : t('Download takes to keep a copy.', 'Lataa tärkeät tallenteet talteen.')}
      </div>
    </div>
  )
  return compact ? (
    <dialog
      ref={drawer}
      id="history"
      className="historyPanel drawer"
      aria-label={heading}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === drawer.current) close()
      }}
    >
      {contents}
    </dialog>
  ) : (
    <aside className="historyPanel panel" id="history" aria-label={heading}>
      {contents}
    </aside>
  )
}
