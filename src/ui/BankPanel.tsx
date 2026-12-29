import { browserEdition } from '../platform.ts'
import { hasScore } from '../bank/scores.ts'
import { scoreTags } from '../bank/score-choice.ts'
import { StrudelBook, StructurePreview, SourceText } from './StrudelBook.tsx'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react'
import {
  CaretDown,
  Code,
  DownloadSimple,
  Check,
  FolderPlus,
  FilePlus,
  MusicNotes,
  Play,
  Stop,
  Trash,
  X,
  Sparkle,
  Waveform,
  ArrowBendUpLeft,
  ArrowCounterClockwise,
  MagnifyingGlass,
  VinylRecord,
  SlidersHorizontal,
} from '@phosphor-icons/react'
import { session, useStudio, IconButton, useText } from './shared.tsx'
import { bank, type ImportReport } from '../bank/bank.ts'
import { packs, requiresCredit, rights, type Pack } from '../bank/stock.ts'
import { character } from '../bank/labels.ts'
import type { Asset, Reference, Sample } from '../bank/references.ts'
import { pitchName, namedPitch } from '../bank/analysis.ts'
import { warm } from '../bank/cache.ts'
import { tracks, type Track } from '../music/score.ts'
import { trackName, clock } from '../i18n.ts'
import { describeIdea } from '../music/examples.ts'
import { lengthOf } from '../music/form.ts'

function Wave({ data }: { data: number[] }) {
  return (
    <svg className="fileShape" aria-hidden="true" viewBox="0 0 132 36" preserveAspectRatio="none">
      {data.map((n, i) => (
        <rect key={i} x={i * 3} width="2.1" rx="1" y={17 - n * 0.16} height={2 + n * 0.32} />
      ))}
    </svg>
  )
}

function Summary({ info }: { info: ImportReport }) {
  const t = useText()
  const { running, scanned, total, failed, oversized, cancelled, storage } = info
  const head = running
    ? t('Analyzing', 'Analysoidaan')
    : storage
      ? t('Storage full', 'Tallennustila täynnä')
      : cancelled
        ? t('Import stopped', 'Tuonti keskeytetty')
        : t('Import complete', 'Tuonti valmis')
  const parts = [
    info.samples +
      t(info.samples === 1 ? ' sample' : ' samples', info.samples === 1 ? ' sample' : ' samplea'),
    info.references +
      t(info.references === 1 ? ' song' : ' songs', info.references === 1 ? ' biisi' : ' biisiä'),
  ]
  if (info.duplicate)
    parts.push(
      info.duplicate +
        t(
          info.duplicate === 1 ? ' duplicate' : ' duplicates',
          info.duplicate === 1 ? ' kopio' : ' kopiota',
        ),
    )
  if (info.skipped) parts.push(info.skipped + t(' skipped', ' ohitettu'))
  if (failed) parts.push(failed + t(' unreadable or silent', ' virheellistä tai äänetöntä'))
  if (oversized) parts.push(oversized + t(' over size limit', ' liian suurta'))
  return (
    <div className="importInfo">
      <div>
        <div role="status">
          <strong>{head}</strong> · {scanned} / {total}
        </div>
        <p>{parts.join(' · ')}</p>
        {running && <progress value={scanned} max={total} aria-label={head} />}
        {!!info.issues.length && (
          <details>
            <summary>{t('Skipped files', 'Ohitetut tiedostot')}</summary>
            {info.issues.map(({ name, why }, i) => (
              <p key={i}>
                {name} ·{' '}
                {why === 'large'
                  ? t('Over size limit', 'Liian suuri')
                  : why === 'format'
                    ? t('Could not decode or silent', 'Ei luettavissa tai äänetön')
                    : t('Could not save', 'Tallennus ei onnistunut')}
              </p>
            ))}
          </details>
        )}
      </div>
      {running ? (
        <button className="thinBtn" onClick={() => bank.cancel()}>
          {t('Stop', 'Keskeytä')}
        </button>
      ) : (
        <IconButton label={t('Dismiss', 'Piilota')} onClick={() => bank.dismiss()}>
          <X size={16} />
        </IconButton>
      )}
    </div>
  )
}

function Character({ item }: { item: Asset }) {
  const t = useText()
  const labels = character(item)
  return labels.length ? (
    <p className="character">{labels.map(([en, fi]) => t(en, fi)).join(' · ')}</p>
  ) : null
}
function SampleFields({ item, done }: { item: Sample; done: () => void }) {
  const { language } = useStudio(),
    t = session.t
  const a = item.audio
  const [role, setRole] = useState<Track>(a.role)
  const [loop, setLoop] = useState(a.kind === 'loop')
  const [tempo, setTempo] = useState(String(a.bpm || 120))
  const [pitch, setPitch] = useState(pitchName(a.root))
  const [error, setError] = useState('')
  async function save() {
    const root = pitch ? namedPitch(pitch) : 0
    const bpm = Number(tempo)
    if (!loop && pitch && !root)
      return setError(t('Use a note like C4 or F#2.', 'Anna sävel, esim. C4 tai F#2.'))
    if (loop && (!Number.isInteger(bpm) || bpm < 45 || bpm > 240))
      return setError(t('Choose 45 to 240 BPM.', 'Valitse 45–240 BPM.'))
    const saved = await bank.change(item, {
      ...a,
      role,
      kind: loop ? 'loop' : 'shot',
      root: loop ? 0 : pitch === pitchName(a.root) ? a.root : root,
      bpm: loop ? bpm : 0,
      detected: false,
    })
    if (saved) {
      session.bankChanged()
      done()
    }
  }
  return (
    <div className="soundDetails">
      {item.pack ? <PackInfo pack={item.pack} /> : <p>{item.path}</p>}
      <Character item={item} />
      <p>
        {Math.round(a.seconds * 1000)} ms · {t('Attack', 'Aluke')} {a.attackMs} ms ·{' '}
        {t('Brightness', 'Kirkkaus')} {a.centroidHz} Hz · {t('Low end', 'Bassoa')} {a.lowPct} % ·{' '}
        {t('Stereo', 'Stereo')} {a.sidePct} % · {a.rmsDb} dB RMS
      </p>
      {item.pack ? null : (
        <div className="editMeta">
          <label>
            {t('Role', 'Rooli')}
            <select value={role} onChange={(e) => setRole(e.target.value as Track)}>
              {tracks.map((id) => (
                <option key={id} value={id}>
                  {trackName(id, language)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Play as', 'Soittotapa')}
            <select value={loop ? 'loop' : 'shot'} onChange={(e) => setLoop(e.target.value === 'loop')}>
              <option value="shot">{t('One-shot', 'Yksi ääni')}</option>
              <option value="loop">{t('Loop', 'Looppi')}</option>
            </select>
          </label>
          {loop ? (
            <label>
              BPM
              <input
                type="number"
                min={45}
                max={240}
                step="1"
                value={tempo}
                onChange={(e) => setTempo(e.target.value)}
              />
            </label>
          ) : (
            <label>
              {t('Root note', 'Perussävel')}
              <input
                maxLength={3}
                value={pitch}
                placeholder="C4"
                onChange={(e) => setPitch(e.target.value)}
              />
            </label>
          )}
          <button className="thinBtn" disabled={bank.state.progress?.running} onClick={save}>
            <Check size={16} />
            {t('Save', 'Tallenna')}
          </button>
        </div>
      )}
      {!!error && <p role="alert">{error}</p>}
    </div>
  )
}

function PackInfo({ pack }: { pack: Pack }) {
  const t = useText()
  const info = packs[pack]
  return (
    <p className="packInfo">
      {info.host} ·{' '}
      <a target="_blank" rel="noreferrer" href={info.url}>
        {info.title}
      </a>{' '}
      · {info.credit} ·{' '}
      <a target="_blank" rel="noreferrer" href={rights[info.license]}>
        {info.license}
      </a>
      {info.license !== 'CC0 1.0' && (
        <>
          {' '}
          ·{' '}
          {t(
            'Manual selection. Review the license before sharing.',
            'Valitse käsin. Tarkista käyttöehdot ennen jakamista.',
          )}
        </>
      )}
    </p>
  )
}
const collectionKeys = Object.keys(packs) as Pack[]
const packCounts = Object.fromEntries(
  collectionKeys.map((k) => [k, bank.stock.filter((s) => s.pack === k).length]),
)
// Do not hide entire packs behind many variations of one drum.
function arrangeShelf(items: Sample[]) {
  const counts = new Map<string, number>()
  return items
    .map((x) => {
      const family = x.name
        .replace(/\s+([a-g][b#]?)?\d+$/i, '')
        .toLowerCase()
        .split(' ')
        .slice(0, x.pack === 'tr808' ? 2 : 1)
        .join(' ')
      const count = counts.get(family) ?? 0
      counts.set(family, count + 1)
      return { x, rank: count * 4 + (x.manual ? 2 : 0) + (requiresCredit(x) ? 4 : 0) }
    })
    .sort((a, b) => a.rank - b.rank)
    .map((r) => r.x)
}
const shelf = arrangeShelf(bank.stock)
const archives = bank.studies.filter((x) => x.profile.kind === 'texture').length

function ReferenceFields({ item }: { item: Reference }) {
  const { language } = useStudio(),
    t = session.t
  return (
    <div className="soundDetails">
      {item.path && <p>{item.path}</p>}
      <Character item={item} />
      {item.idea && <p>{describeIdea(item.idea, language)}</p>}
      {item.profile?.kind === 'dance' && (
        <>
          <p>
            {item.credit} · {item.printedBars} {t('full bars analyzed', 'kokonaista tahtia analysoitu')}{' '}
            · {item.profile.hits} {t('notes per bar', 'säveltä tahdissa')}
          </p>
          <p>
            {t('Off the pulse', 'Iskujen välissä')} {item.profile.offPulse} % ·{' '}
            {t('Repeated notes', 'Toistuvia säveliä')} {item.profile.repeated} % ·{' '}
            {t('Short notes', 'Lyhyitä säveliä')} {item.profile.short} %
          </p>
          <p>
            {t(
              'Borrow the rhythmic feel for a new answer in your key.',
              'Sovita rytmin tuntu uudeksi vastaukseksi nykyisessä sävellajissa.',
            )}{' '}
            <a
              href="https://trillian.mit.edu/~jc/music/book/JohnWalsh/"
              target="_blank"
              rel="noreferrer"
            >
              John Chambers · MIT
            </a>
          </p>
        </>
      )}
      {item.profile?.kind === 'texture' && (
        <>
          <p>
            {item.credit} ·{' '}
            <a href={item.source} rel="noreferrer" target="_blank">
              Free Music Archive #{item.id.slice(4)}
            </a>{' '}
            ·{' '}
            <a href={rights['CC0 1.0']} rel="noreferrer" target="_blank">
              CC0
            </a>
          </p>
          <p>
            {t('Brightness', 'Kirkkaus')} {item.profile.centroidHz} Hz ·{' '}
            {t('Variation in brightness', 'Sävyn vaihtelu')} {item.profile.spreadHz} Hz ·{' '}
            {t('Level variation', 'Voimakkuuden vaihtelu')} {item.profile.variation} %
          </p>
          <p>
            {t(
              'Shape chord colour and effects using these measurements.',
              'Muokkaa sointujen sävyä ja tehosteita mittausten avulla.',
            )}{' '}
            <a href="https://github.com/mdeff/fma" target="_blank" rel="noreferrer">
              FMA · Defferrard et al. · CC BY 4.0
            </a>
          </p>
        </>
      )}
      {item.fx.length > 0 && (
        <p>
          {t('Effects and techniques', 'Tehosteet ja tekniikat')} · {item.fx.join(', ')}
        </p>
      )}
      {item.audio && (
        <p>
          {item.audio.centroidHz} Hz · {t('Stereo', 'Stereo')} {item.audio.sidePct} % ·{' '}
          {t('Low end', 'Bassoa')} {item.audio.lowPct} % ·{' '}
          {t('Onsets per second', 'Alukkeita sekunnissa')} {item.audio.speed} ·{' '}
          {item.audio.contrast
            ? t('Dynamic sections', 'Vaihtelevat osat')
            : t('Steady dynamics', 'Tasainen voimakkuus')}
        </p>
      )}
      {!item.version && !item.profile && (
        <p>
          {item.audio
            ? t(
                'Only production features are saved. Try its pulse, tone and stereo width in your track.',
                'Vain äänitteen piirteet tallennetaan. Kokeile sen sykettä, sävyä ja stereoleveyttä omassa biisissäsi.',
              )
            : t(
                item.storedCode
                  ? 'Approximate features from the Strudel script.'
                  : 'Features only. Import the file again to keep a local copy of the code.',
                item.storedCode
                  ? 'Piirteet on arvioitu Strudel-koodista.'
                  : 'Vain piirteet on tallennettu. Tuo tiedosto uudelleen, niin saat myös koodin talteen.',
              )}
        </p>
      )}
    </div>
  )
}

function Forget({ ids, all = false, done }: { ids: string[]; all?: boolean; done: () => void }) {
  const t = useText()
  const [ask, setAsk] = useState(false)
  const label = all
    ? t('Clear imports', 'Tyhjennä tuonnit')
    : t('Remove from library', 'Poista kirjastosta')
  const disabled = bank.state.progress?.running
  if (!ask)
    return (
      <button
        className="forget"
        title={label}
        aria-label={label}
        disabled={disabled}
        onClick={() => setAsk(true)}
      >
        <Trash size={15} />
        {label}
      </button>
    )
  return (
    <div className="forgetConfirm">
      <p>
        {t(
          'Remove from this browser? Saved patterns will use backup sounds. Originals on disk stay untouched.',
          'Poistetaanko selaimesta? Tallennetuissa kuvioissa käytetään varaääniä. Alkuperäiset tiedostot säilyvät levyllä.',
        )}
      </p>
      <button className="thinBtn" onClick={() => setAsk(false)}>
        {t('Cancel', 'Peruuta')}
      </button>
      <button
        disabled={disabled}
        className="thinBtn warning"
        onClick={async () => {
          if (await bank.remove(ids)) {
            session.bankChanged()
            done()
            setAsk(false)
          }
        }}
      >
        {t('Remove', 'Poista')}
      </button>
    </div>
  )
}
let lastTab: 'samples' | 'songs' = 'samples'
export function BankPanel({ close, studyId }: { close: () => void; studyId?: string }) {
  const [key, view, row] = (studyId ?? '').split('#')
  const study = key
    ? (bank.studies.find((r) => r.id === key) ??
      bank.scores.find((r) => r.id === key) ??
      bank.state.items.find((r) => r.id === key))
    : undefined
  const [tab, setTab] = useState<typeof lastTab>(study ? 'songs' : lastTab)
  const data = useSyncExternalStore(bank.subscribe, bank.snapshot)
  const { song, playing, language, undoable } = useStudio()
  const t = session.t
  const folder = useRef<HTMLInputElement>(null),
    files = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState(study?.name ?? '')
  const [group, setGroup] = useState('')
  const [type, setType] = useState('')
  const [open, setOpen] = useState(study?.id ?? '')
  const [shown, setShown] = useState(60)
  const [preview, setPreview] = useState('')
  const stop = useRef<(() => void) | undefined>(undefined)
  const ticket = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const samples = tab === 'samples'
  const running = !!data.progress?.running
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    if (folder.current) folder.current.setAttribute('webkitdirectory', '')
    return () => {
      ticket.current++
      stop.current?.()
    }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open],.quickMenu')) {
        if (open) setOpen('')
        else close()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close, open])
  function switchTab(value: typeof tab) {
    ticket.current++
    stop.current?.()
    setPreview('')
    lastTab = value
    setTab(value)
    setSearch('')
    setGroup('')
    setType('')
    setOpen('')
    setShown(60)
  }
  const compare = useMemo(() => new Intl.Collator(language, { numeric: true }), [language])
  const sounds = useMemo(
    () => [
      ...data.items
        .filter((item): item is Sample => item.type === 'sample')
        .sort((a, b) => compare.compare(a.path, b.path)),
      ...shelf,
    ],
    [data.items, compare],
  )
  const songs = useMemo(
    () => [
      ...data.items.filter((item): item is Reference => item.type !== 'sample'),
      ...bank.originals,
      ...bank.scores,
      ...bank.studies,
    ],
    [data.items],
  )
  const scoreCount = songs.filter(hasScore).length
  const timed = songs.filter((s) => s.score?.passages.length).length
  const filterScores = (key: string) => {
    switchTab('songs')
    if (type !== key) setType(key)
  }
  const list = samples ? sounds : songs
  const folders = useMemo(
    () =>
      Array.from(
        new Set(
          list
            .filter((item) => item.type !== 'score' && (item.type !== 'sample' || !item.pack))
            .map((item) => item.path.split('/').slice(0, -1).join('/'))
            .filter(Boolean),
        ),
      ).sort(),
    [list],
  )
  const results = useMemo(
    () =>
      list.filter((item) => {
        if (group === 'mine' && item.type === 'sample' && item.pack) return false
        if (group.startsWith('pack:') && (item.type !== 'sample' || group !== 'pack:' + item.pack))
          return false
        if (group.startsWith('dir:') && !item.path.startsWith(group.slice(4) + '/')) return false
        if (type === 'score' || type === 'form' || type === 'loop') {
          if (item.type === 'sample' || !item.score) return false
          if (type === 'form' && !item.score.passages.length) return false
          if (type === 'loop' && item.score.passages.length) return false
        } else if (
          type &&
          type !== (item.type === 'sample' ? item.audio.role : (item.profile?.kind ?? item.type))
        )
          return false
        if (!search.trim()) return true
        const tags = [item.name, item.path, item.style, item.type, ...character(item).flat()]
        if (item.type === 'sample') {
          const a = item.audio
          tags.push(
            trackName(a.role, 'fi'),
            trackName(a.role, 'en'),
            a.role,
            a.kind,
            String(a.bpm),
            pitchName(a.root),
          )
          if (item.pack) tags.push(packs[item.pack].license, packs[item.pack].credit)
        } else
          tags.push(
            String(item.bpm),
            ...item.fx,
            ...(item.score ? scoreTags(item.score) : []),
            item.credit ?? '',
            item.id,
            item.profile?.kind === 'texture' ? 'free music archive fma' : '',
          )
        const value = tags.join(' ').toLowerCase()
        return search
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((token) => value.includes(token))
      }),
    [list, group, type, search, language],
  )
  async function receive(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (!files.length) return
    switchTab(tab)
    const result = await bank.importFiles(files, !samples)
    session.bankChanged()
    if (result?.references && !result.samples) switchTab('songs')
    else if (result?.samples) setGroup('mine')
    if (!heading.current && result)
      session.notify(
        t('Library updated. ', 'Kirjasto päivitetty. ') +
          result.samples +
          t(' samples, ', ' samplea, ') +
          result.references +
          t(' songs.', ' biisiä.'),
      )
  }
  async function listen(item: Sample) {
    const at = ++ticket.current
    stop.current?.()
    if (preview === item.id) {
      setPreview('')
      return
    }
    session.engine.unlock()
    setPreview(item.id)
    const clip = await warm(item.id)
    if (at !== ticket.current) return
    if (!clip) {
      setPreview('')
      session.notify(t('Could not play this sound.', 'Ääntä ei voitu soittaa.'))
      return
    }
    stop.current = session.engine.previewBuffer(clip.buffer, item.audio.peak, () => {
      if (at === ticket.current) setPreview('')
    })
  }
  function action(item: Asset) {
    ticket.current++
    stop.current?.()
    setPreview('')
    if (item.type === 'sample') {
      const active = tracks.find((id) => song.parts[id].sample === item.id && song.parts[id].enabled)
      if (active) session.releaseSample(active)
      else void session.useSample(item)
    } else session.useReference(item)
  }
  const importButton = (
    <button className="importFolder" onClick={() => folder.current?.click()} disabled={running}>
      <FolderPlus weight="bold" size={18} />
      {samples ? t('Import folder', 'Tuo kansio') : t('Import songs', 'Tuo biisejä')}
    </button>
  )
  return (
    <section className="panel soundBank" aria-label={t('Sound library', 'Äänikirjasto')}>
      <input id="folderInput" ref={folder} type="file" multiple hidden onChange={receive} />
      <input
        id="filesInput"
        ref={files}
        type="file"
        multiple
        accept="audio/*,.wav,.aif,.aiff,.mp3,.ogg,.flac,.m4a,.strudel,.str,.txt,.js,.mjs,.std,.strdl,.md"
        hidden
        onChange={receive}
      />
      <div className="bankTitle">
        <h2 tabIndex={-1} ref={heading}>
          <VinylRecord size={23} />
          {t('Library', 'Kirjasto')}
        </h2>
        {importButton}
        <IconButton
          label={t('Import files', 'Tuo tiedostoja')}
          disabled={running}
          onClick={() => files.current?.click()}
        >
          <FilePlus size={20} />
        </IconButton>
        <IconButton label={t('Back to studio', 'Takaisin studioon')} onClick={close}>
          <X size={20} />
        </IconButton>
      </div>
      <div className="bankBar">
        <div className="bankTabs">
          <button aria-pressed={samples} onClick={() => switchTab('samples')}>
            <Waveform size={17} />
            {t('Samples', 'Samplet')} <span>{sounds.length}</span>
          </button>
          <button aria-pressed={!samples} onClick={() => switchTab('songs')}>
            <MusicNotes size={17} />
            {t('Songs', 'Biisit')} <span>{songs.length}</span>
          </button>
        </div>
        <label className="autoBank">
          <input
            type="checkbox"
            checked={data.auto}
            onChange={(e) => {
              bank.toggle(e.target.checked)
              session.bankChanged()
            }}
          />
          {t('Auto-pick', 'Autovalinta')}
        </label>
      </div>
      <div className="bankContent">
        {!samples && (
          <div
            className="bookFilters"
            role="group"
            aria-label={t('Strudel library', 'Strudel-kirjasto')}
          >
            <button aria-pressed={type === 'score'} onClick={() => filterScores('score')}>
              <Code size={16} /> Strudel <span>{scoreCount}</span>
            </button>
            <button aria-pressed={type === 'form'} onClick={() => filterScores('form')}>
              {t('Structures', 'Rakenteet')} <span>{timed}</span>
            </button>
            <button aria-pressed={type === 'loop'} onClick={() => filterScores('loop')}>
              {t('Sketches', 'Kuviot')} <span>{scoreCount - timed}</span>
            </button>
            <a
              className="bookBundle"
              href="/strudel/Strudel-CC0.zip"
              download
              title={t('Save the bundled CC0 code', 'Tallenna kirjaston CC0-koodit')}
              aria-label={t('Download Strudel sources as ZIP', 'Lataa Strudel-lähteet ZIP-tiedostona')}
            >
              <DownloadSimple size={15} />
              <span>ZIP</span>
            </a>
          </div>
        )}
        {data.error && (
          <p role="alert" className="warning">
            {t(
              'Browser storage unavailable. Check site permissions.',
              'Selaimen tallennustila ei ole käytettävissä. Tarkista sivuston käyttöoikeudet.',
            )}
          </p>
        )}
        {data.progress && <Summary info={data.progress} />}
        {list.length > 0 && (
          <div className="bankFilters">
            <label>
              <MagnifyingGlass size={17} />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setShown(60)
                }}
                placeholder={
                  samples
                    ? t('Name or tone', 'Nimi tai sävy')
                    : t('Title, instrument or effect', 'Nimi, soitin tai efekti')
                }
                aria-label={t('Search library', 'Hae kirjastosta')}
              />
            </label>
            {(samples || folders.length > 0) && (
              <select
                value={group}
                aria-label={t('Folder', 'Kansio')}
                onChange={(e) => {
                  setGroup(e.target.value)
                  setShown(60)
                }}
              >
                <option value="">
                  {samples
                    ? t('All collections', 'Kaikki kokoelmat')
                    : t('All folders', 'Kaikki kansiot')}
                </option>
                {samples && (
                  <>
                    {sounds.length > shelf.length && (
                      <option value="mine">
                        {t('My imports', 'Omat tuonnit')} · {sounds.length - shelf.length}
                      </option>
                    )}
                    {(['Strudel', 'Tidal'] as const).map((host) => (
                      <optgroup key={host} label={host}>
                        {collectionKeys
                          .filter((k) => packs[k].host === host)
                          .map((k) => (
                            <option key={k} value={'pack:' + k}>
                              {packs[k].title} · {packCounts[k]}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </>
                )}
                {folders.length > 0 && (
                  <optgroup label={t('Folders', 'Kansiot')}>
                    {folders.map((s) => (
                      <option key={s} value={'dir:' + s}>
                        {s}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value)
                setShown(60)
              }}
              aria-label={samples ? t('Role', 'Rooli') : t('Source', 'Lähde')}
            >
              <option value="">
                {samples ? t('All roles', 'Kaikki roolit') : t('All sources', 'Kaikki lähteet')}
              </option>
              {samples ? (
                tracks.map((k) => (
                  <option key={k} value={k}>
                    {trackName(k, language)}
                  </option>
                ))
              ) : (
                <>
                  <option value="original">Astraman · {bank.originals.length}</option>
                  <option value="texture">Free Music Archive · {archives}</option>
                  <option value="dance">John Walsh · {bank.studies.length - archives}</option>
                  <option value="score">Strudel · {scoreCount}</option>
                  <option value="form">Strudel · {t('Structures', 'Rakenteet')}</option>
                  <option value="loop">Strudel · {t('Sketches', 'Kuviot')}</option>
                  <option value="code">{t('Imported code', 'Tuotu koodi')}</option>
                  <option value="audio">{t('Recordings', 'Äänitteet')}</option>
                </>
              )}
            </select>
          </div>
        )}
        {samples && group.startsWith('pack:') && <PackInfo pack={group.slice(5) as Pack} />}
        {!list.length && data.loaded && !running ? (
          <div className="bankEmpty">
            <div className="emptySoundIcon">
              <Waveform weight="light" size={46} />
            </div>
            <h3>{t('Bring your sounds into the jam', 'Omat soundit mukaan jameihin')}</h3>
            <p>
              {t(
                'Choose one folder. Astraman will scan its subfolders, measure each sound and suggest a track for it.',
                'Valitse kansio. Astraman käy läpi myös alikansiot, analysoi äänet ja ehdottaa kullekin sopivaa raitaa.',
              )}
            </p>
            <button className="thinBtn" onClick={() => switchTab('songs')}>
              <MusicNotes size={16} />
              {t('Explore 12 original pieces', 'Tutustu 12 esimerkkibiisiin')}
            </button>
          </div>
        ) : null}
        {list.length > 0 && results.length === 0 && (
          <p className="blankResults">{t('No matching items.', 'Ei sopivia tuloksia.')}</p>
        )}
        <div className="fileList">
          {results.slice(0, shown).map((item) => {
            const isSample = item.type === 'sample'
            const selected = tracks.find(
              (id) => song.parts[id].sample === item.id && song.parts[id].enabled,
            )
            const show = item.id === open
            const title = item.name
            const actionText = !isSample
              ? item.score
                ? t('Use sounds', 'Ota soundit')
                : t('Use idea', 'Ota idea')
              : selected
                ? t('In use', 'Käytössä')
                : t('Use', 'Käytä')
            const label = isSample
              ? selected
                ? t('Restore built-in sound', 'Palauta sisäinen ääni')
                : t('Assign to ', 'Aseta raidalle ') + trackName(item.audio.role, language)
              : item.score
                ? t('Use the sounds and effects', 'Käytä soundeja ja efektejä')
                : t('Borrow an idea', 'Lainaa idea')
            const playing = preview === item.id
            const a = item.audio
            const meta: string[] = []
            if (item.type === 'sample') {
              meta.push(
                trackName(item.audio.role, language),
                item.pack
                  ? packs[item.pack].title
                  : item.audio.kind === 'loop'
                    ? t('Loop', 'Looppi')
                    : t('One-shot', 'Yksi ääni'),
              )
              if (item.audio.root) meta.push(pitchName(item.audio.root))
              if (item.audio.bpm) meta.push(item.audio.bpm + ' BPM')
              meta.push(item.audio.seconds.toFixed(2) + ' s')
              if (item.pack && requiresCredit(item)) meta.unshift(packs[item.pack].license)
            } else {
              meta.push(
                item.score
                  ? item.credit || 'Strudel'
                  : item.profile
                    ? item.credit!
                    : item.type === 'original'
                      ? 'Astraman'
                      : item.type === 'code'
                        ? 'Strudel'
                        : t('Recording', 'Äänite'),
              )
              if (item.profile?.kind === 'dance')
                meta.push(item.profile.meter, item.profile.hits + t(' hits/bar', ' iskua/tahti'))
              else if (item.style) meta.push(item.style)
              if (item.bpm)
                meta.push((item.audio && !item.audio.namedBpm ? '≈ ' : '') + item.bpm + ' BPM')
              if (item.version?.sections)
                meta.push(lengthOf(item.version.sections) + t(' bars', ' tahtia'))
              if (a) meta.push(a.seconds < 10 ? a.seconds + ' s' : clock(a.seconds))
              if (item.score)
                meta.push(
                  item.score.cycles
                    ? item.score.cycles + t('\u00a0cycles', '\u00a0sykliä')
                    : t('Sketch', 'Kuvio'),
                )
              else if (!item.version && !item.storedCode) meta.push(t('Traits only', 'Vain piirteet'))
            }
            return (
              <article
                className={'fileItem' + (show ? ' expanded' : '') + (selected ? ' chosen' : '')}
                key={item.id}
              >
                <div className="fileRow">
                  {item.type === 'sample' ? (
                    <IconButton
                      className={'filePlay' + (playing ? ' playing' : '')}
                      label={
                        (playing ? t('Stop preview', 'Lopeta esikuuntelu') : t('Preview', 'Kuuntele')) +
                        ' · ' +
                        title
                      }
                      onClick={() => listen(item)}
                    >
                      {playing ? <Stop size={13} weight="fill" /> : <Play size={14} weight="fill" />}
                    </IconButton>
                  ) : item.version ? (
                    <IconButton
                      className="filePlay"
                      label={t('Play full piece', 'Soita koko biisi') + ' · ' + title}
                      onClick={() => {
                        session.useReference(item, true)
                        close()
                      }}
                    >
                      <Play size={14} weight="fill" />
                    </IconButton>
                  ) : (
                    <span className="refIcon">
                      {item.score ? <Code size={18} /> : <MusicNotes size={17} />}
                    </span>
                  )}
                  <button
                    className="fileDesc"
                    aria-expanded={show}
                    title={item.path || item.name}
                    onClick={() => setOpen(show ? '' : item.id)}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <small>{meta.join(' · ')}</small>
                    </span>
                    {a ? (
                      <Wave data={a.shape} />
                    ) : !isSample && item.score ? (
                      <StructurePreview score={item.score} />
                    ) : null}
                    {show ? <CaretDown size={16} /> : <SlidersHorizontal size={16} />}
                  </button>
                  <button
                    className="assign"
                    onClick={() => action(item)}
                    title={label}
                    aria-label={actionText + ' · ' + label + ' · ' + title}
                  >
                    {!isSample ? (
                      <Sparkle size={15} />
                    ) : selected ? (
                      <Check size={15} weight="bold" />
                    ) : null}
                    <span>{actionText}</span>
                  </button>
                </div>
                {show && (
                  <>
                    {item.type === 'sample' ? (
                      <SampleFields item={item} done={() => setOpen('')} />
                    ) : hasScore(item) ? (
                      <StrudelBook
                        item={item}
                        close={close}
                        initialTab={
                          key === item.id && (view === 'code' || view === 'tracks') ? view : undefined
                        }
                        initialLine={key === item.id && row ? Number(row) : 0}
                      />
                    ) : (
                      <>
                        <ReferenceFields item={item} />
                        {item.storedCode && (
                          <div className="sourceBook">
                            <SourceText item={item} />
                          </div>
                        )}
                      </>
                    )}
                    {(item.type === 'code' ||
                      item.type === 'audio' ||
                      (item.type === 'sample' && !item.pack)) && (
                      <Forget
                        ids={[item.id]}
                        done={() => {
                          setOpen('')
                          setGroup('')
                        }}
                      />
                    )}
                  </>
                )}
              </article>
            )
          })}
        </div>
        {results.length > shown && (
          <button className="thinBtn fileMore" onClick={() => setShown(shown + 60)}>
            {t('Show more', 'Näytä lisää')} · {shown} / {results.length}
          </button>
        )}
        <div className="bankNotes">
          <p>
            {samples
              ? t(
                  'Previews stay out of recordings. Choose Use to swap a sound at the next bar.',
                  'Esikuuntelu ei kuulu tallenteessa. Käytä vaihtaa äänen seuraavan tahdin alussa.',
                )
              : t(
                  'Open a Strudel title to explore its code. Apply structure writes new parts for your jam. Play starts an Astraman original.',
                  'Avaa Strudel-koodi biisin nimestä. Sovita rakenne tekee uudet osuudet omaan jamiisi. Soittopainike käynnistää Astramanin oman kappaleen.',
                )}
          </p>
          <p>
            {browserEdition
              ? t(
                  'Auto-pick uses matching sounds and ideas in new variations. Your imports stay in this browser.',
                  'Autovalinta käyttää sopivia ääniä ja ideoita uusissa muunnelmissa. Tuodut tiedostot pysyvät selaimessa.',
                )
              : t(
                  'Auto-pick uses matching sounds and ideas in new variations. In GPT modes only musical features are shared from this library.',
                  'Autovalinta käyttää sopivia ääniä ja ideoita uusissa muunnelmissa. GPT-tiloihin kirjastosta jaetaan vain musiikilliset piirteet.',
                )}
          </p>
          <p>
            {!samples && (
              <>
                <a href="/strudel/index.html" rel="noreferrer" target="_blank">
                  {t('Strudel catalogue', 'Strudel-hakemisto')}
                </a>
                {' · '}
              </>
            )}
            <a href="/banks/sources.html" target="_blank" rel="noreferrer">
              {t('Sources, credits and licenses', 'Lähteet, tekijät ja lisenssit')}
            </a>
          </p>
          <details>
            <summary>{t('File types and local storage', 'Tiedostot ja paikallinen tallennus')}</summary>
            <p>
              {t(
                'Audio up to 96 MB per file, including WAV, AIFF, MP3 and formats your browser decodes. Files longer than 32 seconds go to Songs as references. Strudel text up to 128 KB (.strudel, .str, .txt, .js, .mjs, .strdl, .std, .md) is analyzed without running scripts.',
                'Äänitiedostot enintään 96 Mt tiedostoa kohti. WAV, AIFF, MP3 ja selaimesi tukemat muodot. Yli 32 sekuntia kestävät äänitteet päätyvät esikuviksi Biisit-välilehdelle. Strudel-teksti (.strudel, .str, .txt, .js, .mjs, .strdl, .std, .md) luetaan suorittamatta koodia, enintään 128 kt.',
              )}
            </p>
            <p>
              {t(
                'Samples and imported code are stored in this browser. Original files stay untouched. Select the folder again to add new files.',
                'Samplet ja tuotu koodi tallentuvat tähän selaimeen. Alkuperäiset säilyvät koskemattomina. Valitse sama kansio uudelleen, kun sinne tulee uusia tiedostoja.',
              )}
            </p>
            {data.items.length > 0 && (
              <Forget all ids={data.items.map((i) => i.id)} done={() => switchTab(tab)} />
            )}
          </details>
        </div>
      </div>
      <div className="bankFooter">
        <IconButton
          className="bankPlay"
          label={playing ? t('Stop music', 'Pysäytä musiikki') : t('Play music', 'Soita musiikkia')}
          onClick={() => session.toggle()}
        >
          {playing ? <Stop weight="fill" size={15} /> : <Play weight="fill" size={16} />}
        </IconButton>
        <span>{song.bpm} BPM</span>
        <IconButton
          label={t('Undo last change', 'Kumoa viimeisin muutos')}
          disabled={!undoable}
          onClick={() => session.undo()}
        >
          <ArrowCounterClockwise size={18} />
        </IconButton>
        {samples && results.some((x) => x.type === 'sample' && !requiresCredit(x)) && (
          <button
            className="thinBtn pickSounds"
            title={t(
              'Pick matching sounds from the filtered list',
              'Valitse sopivat soundit näistä hakutuloksista',
            )}
            onClick={() => {
              ticket.current++
              stop.current?.()
              setPreview('')
              const role = tracks.find((k) => type === k)
              session.pickSamples(
                group || search.trim()
                  ? results
                  : results.filter((x) => x.type === 'sample' && !x.manual),
                role,
              )
            }}
          >
            <Sparkle size={16} />
            {t('Pick sounds', 'Poimi soundit')}
          </button>
        )}
        <button className="thinBtn toStudio" onClick={close} aria-label={t('Studio', 'Studio')}>
          <ArrowBendUpLeft size={16} />
          <span>{t('Studio', 'Studio')}</span>
        </button>
      </div>
    </section>
  )
}
