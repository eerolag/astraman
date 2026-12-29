import { browserEdition, repository } from '../platform.ts'
import { useState, useEffect } from 'react'
import {
  SpeakerHigh,
  Microphone,
  PhoneDisconnect,
  Question,
  Chats,
  ArrowSquareOut,
  Stop,
  WarningCircle,
  Key,
  Translate,
  SidebarSimple,
} from '@phosphor-icons/react'
import { session, useStudio, Modal } from './shared.tsx'
import type { Panel } from './shared.tsx'
import { Editor } from './Score.tsx'
import { LinkSettings } from './LinkSettings.tsx'
import { KeySettings } from './KeySettings.tsx'
import { ChatMode, ComposerSelect, Narration, VoiceSelect, VoiceVolume } from './Preferences.tsx'
import type { ChangePage } from './Preferences.tsx'

type Recognizer = {
  lang: string
  interimResults: boolean
  start: () => void
  abort: () => void
  onresult: (e: { results: { transcript: string }[][] }) => void
  onerror: () => void
  onend: () => void
}
type Dictation = new () => Recognizer

function VoiceChat({ close, open }: { close: () => void; open: ChangePage }) {
  const t = session.t
  const { live, available, liveComposer, liveAudio } = useStudio()
  const [sendAudio, setSendAudio] = useState(false)
  const scope = window as unknown as {
    SpeechRecognition?: Dictation
    webkitSpeechRecognition?: Dictation
  }
  const Dictate = scope.SpeechRecognition || scope.webkitSpeechRecognition
  const [rec, setRec] = useState<Recognizer>()
  const [error, setError] = useState(false)
  const [snippet, setSnippet] = useState('')
  useEffect(
    () => () => {
      if (rec) {
        rec.onerror = () => {}
        rec.onend = () => {}
        rec.onresult = () => {}
        rec.abort()
      }
    },
    [rec],
  )
  function listen() {
    if (!Dictate || rec) return
    session.engine.unlock()
    setError(false)
    const input = new Dictate()
    input.lang = session.state.language === 'fi' ? 'fi-FI' : 'en-US'
    input.interimResults = false
    input.onresult = (e) => setSnippet(e.results[0][0].transcript)
    input.onerror = () => setError(true)
    input.onend = () => setRec(undefined)
    try {
      input.start()
      setRec(input)
    } catch {
      setError(true)
    }
  }
  return (
    <>
      {(!browserEdition || available) && (
        <>
          <ComposerSelect call onChange={() => setSendAudio(false)} />
          {liveComposer === 'astra' && available && (
            <div className="listenChoice">
              <button
                className="settingsToggle"
                role="switch"
                aria-checked={live === 'off' ? sendAudio : liveAudio}
                aria-describedby="micExample"
                disabled={live !== 'off'}
                onClick={() => setSendAudio(!sendAudio)}
              >
                {t('Humming and taps for this call', 'Hyräily ja taputus tähän puheluun')}
                <span />
              </button>
              <p className="detail" id="micExample">
                {t(
                  'With each delegated request, Astra also gets up to 15 seconds of your latest mic audio. Audio fees apply. The studio mix stays here.',
                  'Astra saa kunkin sille ohjatun pyynnön mukana myös enintään 15 sekuntia viimeisimmän puheenvuorosi äänestä. Äänestä veloitetaan erikseen. Studion miksaus pysyy selaimessa.',
                )}
              </p>
            </div>
          )}
          <VoiceSelect call />
          <VoiceVolume />
          <p>
            {t(
              'GPT-Live speaks with an AI voice. OpenAI receives your microphone audio, typed messages and score during the call. Use headphones.',
              'GPT-Live vastaa tekoäänellä. OpenAI saa puhelun ajan mikrofonin äänen, viestit ja soittimen tilan. Käytä kuulokkeita.',
            )}
          </p>
          <p>
            {t(
              'Calls last up to five minutes. Active audio costs $0.05/min plus the music model fee.',
              'Puhelu kestää enintään viisi minuuttia. Aktiivinen puhelu maksaa 0,05 USD/min ja musiikkimallista veloitetaan erikseen.',
            )}
          </p>
          {live === 'off' ? (
            <>
              {!available && (
                <button className="secondary full" onClick={() => open('key')}>
                  <Key size={18} />
                  {t('Add OpenAI key', 'Lisää OpenAI-avain')}
                </button>
              )}
              {!available && (
                <p className="noticeLine">
                  <WarningCircle size={20} />
                  {t(
                    'GPT-Live needs an OpenAI API key.',
                    'GPT-Live vaatii OpenAI-avaimen paikalliselle palvelimelle.',
                  )}
                </p>
              )}
              <button
                className="primary full"
                disabled={!available || !!rec}
                onClick={() => {
                  session.connect(sendAudio)
                  close()
                }}
              >
                <Microphone size={20} />
                {t('Start GPT-Live', 'Aloita GPT-Live')}
              </button>
            </>
          ) : (
            <button
              className="primary full"
              onClick={() => {
                session.hangUp()
                close()
              }}
            >
              <PhoneDisconnect size={20} />
              {t('End call', 'Lopeta puhelu')}
            </button>
          )}
        </>
      )}
      {browserEdition && !available && (
        <button className="addKey" onClick={() => open('key')}>
          <Key />
          {t('Connect OpenAI for GPT-Live', 'Yhdistä OpenAI GPT-Liveä varten')}
        </button>
      )}
      {browserEdition && !available && !Dictate && (
        <p>
          {t(
            'This browser does not support dictation. Type a request in the chat or use the suggestions.',
            'Selaimesi ei tue sanelua. Kirjoita toive chattiin tai käytä ehdotuksia.',
          )}
        </p>
      )}
      {Dictate && live === 'off' && (
        <div className="dictate">
          <h3>{t('Dictate a request', 'Sanele yksi toive')}</h3>
          <p>
            {t(
              'Your browser may use an online speech service. Review the text before sending.',
              'Selaimen sanelu voi käyttää selaimen valmistajan puhepalvelua. Näet tekstin ennen lähetystä.',
            )}
          </p>
          {snippet ? (
            <>
              <input
                aria-label={t('Dictated request', 'Saneltu toive')}
                value={snippet}
                onChange={(e) => setSnippet(e.target.value)}
              />
              <div className="buttons">
                <button onClick={() => setSnippet('')}>{t('Try again', 'Uudelleen')}</button>
                <button
                  className="primary"
                  onClick={() => {
                    session.send(snippet)
                    close()
                  }}
                >
                  {t('Send', 'Lähetä')}
                </button>
              </div>
            </>
          ) : (
            <button className="secondary full" onClick={() => (rec ? rec.abort() : listen())}>
              {rec ? <Stop size={18} /> : <Microphone size={18} />}
              {rec
                ? t('Listening… Stop', 'Kuuntelen… Lopeta')
                : t('Dictate in English', 'Sanele suomeksi')}
            </button>
          )}
          {error && (
            <p className="error">
              {t(
                'Check the microphone permission in your browser or type your request.',
                'Sanelu ei onnistunut. Tarkista selaimen mikrofonilupa tai kirjoita viesti.',
              )}
            </p>
          )}
        </div>
      )}
    </>
  )
}

function Guide() {
  const t = session.t
  return (
    <>
      <h3>{t('Ask for a change', 'Pyydä muutoksia')}</h3>
      <p>
        {t(
          'Press Space or Play. Try “more texture”, “128 BPM”, “a four bar break”, “change the instruments” or “undo”. Improvise varies your music every eight bars.',
          'Paina välilyöntiä tai soittopainiketta. Kokeile ”lisää äänimattoa”, ”128 BPM”, ”neljän tahdin breikki”, ”vaihda soundeja” tai ”kumoa”. Improvisoi muuntelee soittoa kahdeksan tahdin välein.',
        )}
      </p>
      <p>
        {t(
          'Each new session starts with a different one-bar drum beat. Try a suggestion below the chat. The next choices follow your beat, the notes and the current section. Undo takes you back one edit.',
          'Uusi sessio alkaa vaihtuvalla yhden tahdin rumpukompilla. Kokeile chatin alla näkyvää ehdotusta. Seuraavat vaihtoehdot mukautuvat rytmiin, säveliin ja kappaleen osaan. Kumoa vie edelliseen versioon.',
        )}
      </p>
      <h3>{t('How Local plays', 'Miten Local soittaa')}</h3>
      <p>
        {t(
          'Local recognizes Finnish and English music commands. It builds parts from rhythm and arrangement rules, matches sounds by their measured qualities and borrows ideas from your stars. Strudel times each note. Your browser plays it. Free-form GPT chat uses the same instrument.',
          'Local tunnistaa musiikkikomentoja suomeksi ja englanniksi. Se rakentaa osuuksia rytmi- ja sovitussäännöillä, valitsee soundeja mitattujen ominaisuuksien perusteella ja poimii ideoita tähdistäsi. Strudel ajoittaa nuotit ja selain soittaa ne. Vapaa GPT-chat käyttää samaa soitinta.',
        )}
      </p>
      <h3>{t('Go beyond a loop', 'Rakenna pidempi sovitus')}</h3>
      <p>
        {t(
          'Try “a two minute trance song” or “4 bars of intro, 8 bars of build, 16 bars of drop and 4 bars of outro”. Click a section to jump there, repeat to hold it, or × to keep the current pattern as a loop. Editing the last section in chat or code loops it. Choose “Finish arrangement” to let it end.',
          'Kokeile ”kahden minuutin trancebiisi” tai ”4 tahdin intro, 8 tahdin nousu, 16 tahdin droppi ja 4 tahdin outro”. Napsauta osaa siirtyäksesi siihen. Toistopainike jää valittuun osaan ja × jatkaa nykyisellä loopilla. Kun muokkaat viimeistä osaa chatissa tai koodissa, se jää soimaan. Valitse ”Soita loppuun”, kun haluat päättää kappaleen.',
        )}
      </p>
      <h3>{t('Shape the sound', 'Muokkaa itse')}</h3>
      <p>
        {t(
          'Click a track to mute it or move its fader. Edit accepts a subset of Strudel. Changes enter on a bar boundary and affect the selected section. Tempo is global. Try “more ducking” to dip the bass and synths on each kick.',
          'Napsauta raidan nimeä tai vedä liukusäädintä. Muokkaa-painikkeesta voit kirjoittaa Strudelin rajattua syntaksia. Kuviomuutokset alkavat tahtirajalla ja koskevat valittua osaa. Tempo on yhteinen. Kokeile ”lisää duckia”, niin basso ja syntikat väistyvät bassorummun iskuilla.',
        )}
      </p>
      <p>
        {t(
          'Open Mixer → Instruments. Preview with the play button or choose a sound by name. Previews stay out of recordings.',
          'Avaa Mikseri → Soittimet. Kuuntele näyte soittopainikkeella tai vaihda ääni sen nimestä. Näytteet jäävät tallenteen ulkopuolelle.',
        )}
      </p>
      <h3>{t('Play the code', 'Soita koodista')}</h3>
      <p>
        {t(
          'Drag a slider on a Live code line to change that part. Click the visualization name to switch between notes, waveform and spectrum. Use the waveform button to hide the controls, or the arrows to expand the score.',
          'Säädä raitaa vetämällä liukua suoraan Livekoodissa. Napsauta kuvaajan nimeä ja valitse nuotit, aaltomuoto tai taajuusjakauma. Aaltokuvake piilottaa säätimet ja nuolista voit suurentaa koodinäkymän.',
        )}
      </p>
      <h3>{t('Ride the effects', 'Säädä tehosteita')}</h3>
      <p>
        {t(
          'Auto follows the beat and arrangement. Drag a dial up or to the right to raise it. This holds that dial until you click its lock or double-click the dial. Hold Shift to fine-tune. Texture and Arp follow the Chords track.',
          'Auto liikuttaa säätimiä rytmin ja sovituksen mukana. Nosta arvoa vetämällä säädintä ylös tai oikealle. Arvo lukittuu, kunnes painat lukkoa tai kaksoisnapsautat säädintä. Vaihto-näppäin auttaa hienosäädössä. Matto ja Arp seuraavat Soinnut-raitaa.',
        )}
      </p>
      <h3>{t('Explore the library', 'Kokeile kirjastoa')}</h3>
      <p>
        {t(
          'In Samples, choose a Strudel or Tidal pack and preview an instrument. Try “808 drums” or “add a cello”. In Songs, the play button starts an original arrangement. Use idea borrows a rhythmic or tonal quality from a reference.',
          'Valitse Samplet-välilehdeltä Strudel- tai Tidal-paketti ja kuuntele soittimia. Kokeile ”808-rummut” tai ”lisää sello”. Biisit-välilehden soittopainike käynnistää Astramanin sovituksen. Ota idea soveltaa esikuvan rytmiä tai sointiväriä omaan kappaleeseesi.',
        )}
      </p>
      <h3>{t('Explore Strudel code', 'Tutki Strudel-koodia')}</h3>
      <p>
        {t(
          'Choose Library → Songs → Strudel and open a title. Select a section or effect to see its source line. Ask “When does the saxophone enter in Nitrofonk?” or “Use the structure of Nitricity in 32 bars”. You can download all the code as a ZIP.',
          'Valitse Kirjasto → Biisit → Strudel ja avaa biisin nimi. Valitse osa tai tehoste ja tutki sen koodiriviä. Kokeile ”Milloin Nitrofonkin saksofoni tulee mukaan?” tai ”Sovita Nitricityn rakenne 32 tahtiin”. ZIP-painikkeesta saat kaikki koodit talteen.',
        )}
      </p>
      <h3>{t('Import your sounds', 'Tuo omat äänet')}</h3>
      <p>
        {t(
          'Choose Library → Samples → Import folder. Subfolders are included. Click any name to check the instrument, root note and loop tempo. Try “use my samples”. Library → Songs also accepts Strudel text and recordings as references.',
          'Valitse Kirjasto → Samplet → Tuo kansio. Myös alikansiot tulevat mukaan. Napsauta nimeä tarkistaaksesi raidan, perussävelen ja loopin tempon. Kokeile ”käytä omia sampleja”. Kirjasto → Biisit lukee esikuviksi myös Strudel-tekstiä ja äänitteitä.',
        )}
      </p>
      <p>
        {t(
          'Auto-pick uses matching local sounds and musical ideas. In GPT modes the app sends their measured traits along with your current score. The files and paths stay in this browser.',
          'Autovalinta poimii sopivia ääniä ja musiikillisia ideoita. GPT-tilassa valittujen äänien ja esikuvien piirteet kulkevat nykyisen koodin mukana. Kirjaston tiedostot ja polut säilyvät tässä selaimessa.',
        )}
      </p>
      <h3>{t('Teach Astraman your taste', 'Näytä Astramanille, mistä pidät')}</h3>
      <p>
        {t(
          'Star a pattern in History to see its musical traits. Choose “Use this idea” to try one in your current jam. GPT gets summaries of up to three starred patterns. Remove a star to exclude it from future suggestions.',
          'Tähditä kuvio historiassa, niin näet, mitä Astraman poimi siitä. Kokeile ideaa nykyiseen kappaleeseen valitsemalla ”Käytä ideaa”. GPT saa yhteenvedon enintään kolmesta tähditetystä kuviosta. Poista tähti, kun haluat jättää esikuvan pois tulevista ehdotuksista.',
        )}
      </p>
      <h3>{t('Keep your jam', 'Tallenna esityksesi')}</h3>
      <p>
        {t(
          'History saves named patterns in this browser. Export WAV renders the full arrangement or eight bars of the loop, without speech. Record captures the live performance with Astraman’s voice until you stop recording. Your microphone is excluded.',
          'Historia tallentaa nimetyt kuviot tähän selaimeen. Vie WAV tekee koko sovituksen tai kahdeksan tahdin loopin ilman puhetta. Tallenna ottaa talteen esityksen Astramanin äänen kanssa, kunnes lopetat tallennuksen. Oma mikrofonisi jää pois.',
        )}
      </p>
    </>
  )
}

type Page = 'general' | 'mode' | 'voice' | 'live' | 'key' | 'help'
type LayoutOptions = { sidebar: boolean; toggleSidebar: () => void; compact: boolean }
function Settings({
  initial,
  close,
  layout,
}: {
  initial: Page
  close: () => void
  layout: LayoutOptions
}) {
  const { language, live, available } = useStudio()
  const t = session.t
  const [page, setPage] = useState<Page>(initial)
  const pages = [
    ['general', t('General', 'Yleiset'), Translate],
    ['mode', t('Chat mode', 'Keskustelutila'), Chats],
    ['voice', t('Narration and effects', 'Selostus ja tehosteet'), SpeakerHigh],
    [
      'live',
      browserEdition && !available
        ? t('Dictation', 'Sanelu')
        : t('GPT-Live and dictation', 'GPT-Live ja sanelu'),
      Microphone,
    ],
    ['key', browserEdition ? 'OpenAI' : t('OpenAI API key', 'OpenAI API -avain'), Key],
    ['help', t('Playing guide', 'Soitto-ohjeet'), Question],
  ] as const
  const narrow: Record<Page, string> = {
    general: t('General', 'Yleiset'),
    mode: 'Chat',
    voice: t('Voice', 'Puhe'),
    live: browserEdition && !available ? t('Dictate', 'Sanele') : 'Live',
    key: browserEdition ? 'OpenAI' : t('Key', 'Avain'),
    help: t('Help', 'Ohjeet'),
  }
  const title = pages.find((item) => item[0] === page)![1]
  const label = t('Studio settings', 'Studion asetukset')
  useEffect(() => {
    void session.status()
  }, [])
  return (
    <Modal title={label} close={close} wide>
      <div className="settingsLayout">
        <nav className="settingsMenu" aria-label={label}>
          {pages.map(([id, text, Icon]) => (
            <button
              key={id}
              title={text}
              aria-current={page === id ? 'page' : undefined}
              onClick={(e) => {
                setPage(id)
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              }}
            >
              <Icon size={19} />
              <span className="fullLabel">{text}</span>
              <span className="shortLabel">{narrow[id]}</span>
            </button>
          ))}
        </nav>
        <section className="settingsContent" tabIndex={0} aria-label={title} key={page}>
          <h3 className="settingsTitle">{title}</h3>
          {page === 'general' && (
            <>
              <div className="languageLine">
                <Translate size={20} /> {t('Language', 'Kieli')}
              </div>
              <div className="switcher" role="group" aria-label={t('Language', 'Kieli')}>
                <button
                  lang="en"
                  aria-pressed={language === 'en'}
                  onClick={() => session.language('en')}
                >
                  English
                </button>
                <button
                  lang="fi"
                  aria-pressed={language === 'fi'}
                  onClick={() => session.language('fi')}
                >
                  Suomi
                </button>
              </div>
              <p>
                {live !== 'off'
                  ? t(
                      'Start a new call to apply the language to GPT-Live.',
                      'Uusi kieli tulee käyttöön seuraavassa GPT-Live-puhelussa.',
                    )
                  : t(
                      'The language applies to the studio, chat and narration.',
                      'Valinta koskee studiota, keskustelua ja selostusta.',
                    )}
              </p>
              {!layout.compact && (
                <>
                  <button
                    className="settingsToggle"
                    role="switch"
                    aria-checked={layout.sidebar}
                    onClick={layout.toggleSidebar}
                  >
                    <SidebarSimple size={20} />
                    {t('History sidebar', 'Historiapalkki')}
                    <span />
                  </button>
                  <p>
                    {t(
                      'Keep your patterns and recordings beside the player.',
                      'Pidä kuviot ja tallenteet näkyvissä soittimen vierellä.',
                    )}
                  </p>
                </>
              )}
              <p className="about">
                <a href={repository} target="_blank" rel="noreferrer">
                  {t('Astraman source code', 'Astramanin lähdekoodi')} <ArrowSquareOut />
                </a>
                {' · '}
                <a href="https://strudel.cc/" target="_blank" rel="noreferrer">
                  Strudel <ArrowSquareOut />
                </a>{' '}
                + Web Audio ·{' '}
                <a href="/Strudel-AGPL.txt" target="_blank" rel="noreferrer">
                  AGPL-3.0+
                </a>
                {' · '}
                <a href="/banks/sources.html" target="_blank" rel="noreferrer">
                  {t('Sources and credits', 'Lähteet ja tekijät')}
                </a>
                {' · '}
                <a href="/licenses/THIRD-PARTY.txt" target="_blank" rel="noreferrer">
                  {t('Licenses', 'Lisenssit')}
                </a>
              </p>
            </>
          )}
          {page === 'mode' && <ChatMode go={setPage} />}
          {page === 'voice' && <Narration go={setPage} details />}
          {page === 'live' && <VoiceChat close={close} open={setPage} />}
          {page === 'key' &&
            (browserEdition ? (
              <LinkSettings go={setPage} close={close} />
            ) : (
              <KeySettings close={close} />
            ))}
          {page === 'help' && <Guide />}
        </section>
      </div>
    </Modal>
  )
}

export function Panels({
  panel,
  close,
  layout,
}: {
  panel: Panel
  close: () => void
  layout: LayoutOptions
}) {
  const { title, recording } = useStudio()
  const t = session.t
  const [input, setInput] = useState(title)
  if (panel === 'code') return <Editor close={close} />
  if (panel === 'key' || panel === 'live' || panel === 'settings')
    return <Settings initial={panel === 'settings' ? 'general' : panel} close={close} layout={layout} />
  const titles = {
    help: t('Playing guide', 'Soitto-ohjeet'),
    reset: t('New session', 'Uusi sessio'),
    title: t('Name session', 'Nimeä sessio'),
  }
  return (
    <Modal title={titles[panel]} close={close}>
      {panel === 'title' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            session.title(input)
            close()
          }}
        >
          <input
            maxLength={40}
            autoFocus
            onFocus={(e) => e.target.select()}
            aria-label={t('Session name', 'Session nimi')}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <div className="buttons">
            <button type="button" onClick={close}>
              {t('Cancel', 'Peruuta')}
            </button>
            <button type="submit" className="primary" disabled={!input.trim()}>
              {t('Save', 'Tallenna')}
            </button>
          </div>
        </form>
      )}
      {panel === 'reset' && (
        <>
          <p>
            {t(
              'Start with a new one-bar drum beat and an empty chat. Your saved patterns and recordings stay in History.',
              'Aloita uudella yhden tahdin rumpukompilla ja tyhjällä chatilla. Tallennetut kuviot ja tallenteet säilyvät historiassa.',
            )}
          </p>
          {recording !== 'off' && (
            <p>
              {t('Recording continues until you stop it.', 'Tallennus jatkuu, kunnes pysäytät sen.')}
            </p>
          )}
          <div className="buttons">
            <button onClick={close}>{t('Cancel', 'Peruuta')}</button>
            <button
              className="primary"
              onClick={() => {
                session.reset()
                close()
              }}
            >
              {t('Start over', 'Aloita alusta')}
            </button>
          </div>
        </>
      )}

      {panel === 'help' && <Guide />}
    </Modal>
  )
}
