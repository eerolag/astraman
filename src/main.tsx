import { repository } from './platform.ts'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  DownloadSimple,
  GearSix,
  GithubLogo,
  Question,
  ChatTeardropDots,
  Code,
  FadersHorizontal,
  X,
  Hourglass,
  SidebarSimple,
  Record,
  Stop,
  VinylRecord,
} from '@phosphor-icons/react'
import { Player } from './ui/Player.tsx'
import { Chat } from './ui/Chat.tsx'
import { Score, Mixer } from './ui/Score.tsx'
import { Panels } from './ui/Panels.tsx'
import { History } from './ui/History.tsx'
import { BankPanel } from './ui/BankPanel.tsx'
import { session, useStudio, IconButton } from './ui/shared.tsx'
import type { Panel } from './ui/shared.tsx'
import './styles.css'
import './ui/history.css'
import './ui/preferences.css'
import './ui/studio.css'
import './ui/bank.css'
import './ui/sources.css'
import { clock, textFor } from './i18n.ts'

function RecordButton() {
  const { recording, recordAt, language } = useStudio()
  const t = textFor(language)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!recordAt) {
      setSeconds(0)
      return
    }
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - recordAt) / 1000)), 250)
    return () => clearInterval(timer)
  }, [recordAt])
  const on = recording === 'on'
  const label = on
    ? t('Stop recording and save WAV', 'Lopeta tallennus ja tallenna WAV')
    : t('Record music and Astraman’s voice', 'Tallenna musiikki ja Astramanin ääni')
  return (
    <button
      className={'recordBtn' + (on ? ' recording' : '')}
      aria-label={label}
      aria-pressed={on}
      disabled={recording === 'starting' || recording === 'saving'}
      title={label}
      onClick={() => session.record()}
    >
      {on ? <Stop size={16} weight="fill" /> : <Record size={18} weight="fill" />}
      <span>{on ? clock(seconds) : recording === 'off' ? t('Record', 'Tallenna') : '…'}</span>
    </button>
  )
}

const compactScreen = window.matchMedia('(max-width: 1199px)')

function App() {
  const [library, setLibrary] = useState<boolean | string>(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [tab, setTab] = useState('chat')
  const [sidebar, setSidebar] = useState(() => {
    try {
      return localStorage.getItem('astraman.sidebar') !== 'closed'
    } catch {
      return true
    }
  })
  const [compact, setCompact] = useState(compactScreen.matches)
  const [drawer, setDrawer] = useState(false)
  const expanded = compact ? drawer : sidebar
  const toggleSidebar = () => {
    if (compact) return setDrawer(!drawer)
    setSidebar(!sidebar)
    try {
      localStorage.setItem('astraman.sidebar', sidebar ? 'closed' : 'open')
    } catch {
      /* Tab-local choice. */
    }
  }
  const { exporting, notice, language, plan } = useStudio()
  const t = textFor(language)
  const sidebarLabel = expanded
    ? t('Hide history', 'Piilota historia')
    : t('Show history and recordings', 'Näytä historia ja tallenteet')
  useEffect(() => {
    const resize = () => {
      setCompact(compactScreen.matches)
      setDrawer(false)
    }
    compactScreen.addEventListener('change', resize)
    void session.status()
    const timer = setInterval(session.arrange, 120)
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        document.querySelector('dialog[open], .quickMenu')
      )
        return
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('button,input,textarea,select,audio,[contenteditable]')
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        session.toggle()
      }
    }
    const hide = () => {
      void session.finishRecording(false)
      session.hangUp()
      session.stop()
    }
    const confirmTake = (e: BeforeUnloadEvent) => {
      if (session.state.recording !== 'off') {
        e.preventDefault()
        e.returnValue = true
      }
    }
    const storage = (event: StorageEvent) => {
      if (event.key?.startsWith('astraman.score.')) session.refreshHistory()
    }
    window.addEventListener('beforeunload', confirmTake)
    window.addEventListener('storage', storage)
    window.addEventListener('keydown', onKey)
    window.addEventListener('pagehide', hide)
    return () => {
      compactScreen.removeEventListener('change', resize)
      clearInterval(timer)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('beforeunload', confirmTake)
      window.removeEventListener('storage', storage)
    }
  }, [])
  return (
    <div className={'shell' + (sidebar && !compact ? ' hasSidebar' : '')}>
      <header className="top">
        <div className="brandArea">
          <div className="brand">
            <img src="/orbit.svg" width="39" alt="" />
            Astraman
          </div>
          <IconButton
            className="historyBtn"
            label={sidebarLabel}
            aria-expanded={expanded}
            aria-controls={expanded ? 'history' : undefined}
            onClick={toggleSidebar}
          >
            <SidebarSimple size={22} />
          </IconButton>
        </div>
        <nav aria-label={t('Session', 'Sessio')}>
          <button
            className="bankBtn"
            aria-label={t('Library', 'Kirjasto')}
            title={t('Samples and songs', 'Samplet ja biisit')}
            aria-expanded={!!library}
            onClick={() => setLibrary(!library)}
          >
            <VinylRecord size={20} weight={library ? 'fill' : 'regular'} />
            <span>{t('Library', 'Kirjasto')}</span>
          </button>
          <button
            className="new"
            onClick={() => setPanel('reset')}
            aria-label={t('New session', 'Uusi sessio')}
          >
            <Plus size={18} weight="bold" />
            <span>{t('New session', 'Uusi sessio')}</span>
          </button>
          <RecordButton />
          <button
            className="export"
            title={
              plan
                ? t('Export the entire arrangement', 'Vie koko sovitus')
                : t('Export an eight-bar loop', 'Vie kahdeksan tahtia WAV-tiedostoon')
            }
            aria-label={t('Export WAV', 'Vie WAV')}
            disabled={exporting}
            onClick={() => session.download()}
          >
            {exporting ? <Hourglass size={18} /> : <DownloadSimple size={19} weight="bold" />}
            <span>{exporting ? t('Exporting…', 'Viedään…') : t('Export WAV', 'Vie WAV')}</span>
          </button>
          <div className="separator" />
          <a
            className="icon sourceLink"
            href={repository}
            target="_blank"
            rel="noreferrer"
            title={t('Source code on GitHub', 'Lähdekoodi GitHubissa')}
            aria-label={t('Source code on GitHub', 'Lähdekoodi GitHubissa')}
          >
            <GithubLogo size={22} weight="fill" />
          </a>
          <IconButton className="topHelp" label={t('Help', 'Ohjeet')} onClick={() => setPanel('help')}>
            <Question size={23} />
          </IconButton>
          <IconButton label={t('Settings', 'Asetukset')} onClick={() => setPanel('settings')}>
            <GearSix size={23} />
          </IconButton>
        </nav>
      </header>
      <div className="workspace">
        <History expanded={expanded} compact={compact} close={toggleSidebar} />
        <main data-tab={tab} className={library ? 'browsing' : ''}>
          <Player open={setPanel} />
          <nav className="tabs" aria-label={t('View', 'Näkymä')}>
            {(
              [
                ['chat', t('Chat', 'Keskustelu'), ChatTeardropDots],
                ['code', t('Code', 'Koodi'), Code],
                ['mixer', t('Mixer', 'Mikseri'), FadersHorizontal],
              ] as const
            ).map(([id, label, Icon]) => (
              <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>
          <Chat open={setPanel} showStudy={(id) => setLibrary(id)} />
          <Score open={setPanel} />
          <Mixer showLibrary={() => setLibrary(true)} />
          {library && (
            <BankPanel
              key={String(library)}
              studyId={typeof library === 'string' ? library : undefined}
              close={() => {
                setLibrary(false)
                document.querySelector<HTMLButtonElement>('.bankBtn')?.focus()
              }}
            />
          )}
        </main>
      </div>
      {panel && (
        <Panels
          key={panel}
          panel={panel}
          layout={{ sidebar, toggleSidebar, compact }}
          close={() => setPanel(null)}
        />
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
          <IconButton label={t('Dismiss', 'Piilota')} onClick={() => session.notify('')}>
            <X />
          </IconButton>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
