import { BrowserKey, ForgetKey } from './BrowserKey.tsx'
import { useState, useSyncExternalStore } from 'react'
import {
  ArrowSquareOut,
  Check,
  Cloud,
  Desktop,
  DownloadSimple,
  Plugs,
  PlugsConnected,
} from '@phosphor-icons/react'
import { repository } from '../platform.ts'
import { desktopOrigin, privateOrigin } from '../voice/link-protocol.ts'
import { link } from '../voice/link.ts'
import { session, useStudio } from './shared.tsx'

export function LinkSettings({
  go,
  close,
}: {
  go: (page: 'live' | 'mode' | 'voice') => void
  close: () => void
}) {
  const t = session.t
  const { language, live, gpt } = useStudio()
  const { status, origin, until, reason, browser } = useSyncExternalStore(link.subscribe, link.snapshot)
  const [alternative, setAlternative] = useState(false)
  const [cloud, setCloud] = useState(false)
  const [host, setHost] = useState('')
  const [bad, setBad] = useState(false)
  const target = cloud ? privateOrigin(host) : desktopOrigin
  const setup = repository + '#astraman-link'
  const docs = (
    <a href={setup} target="_blank" rel="noreferrer">
      {t('Setup guide', 'Asennusohje')} <ArrowSquareOut size={14} />
    </a>
  )
  const detail =
    reason === 'blocked'
      ? t(
          'Allow pop-ups for Astraman and try again.',
          'Salli Astramanin ponnahdusikkunat ja yritä uudelleen.',
        )
      : reason === 'timeout'
        ? t(
            'Connection timed out. Start your companion first.',
            'Yhteyden avaus vanheni. Käynnistä ensin yhteyspalvelu.',
          )
        : reason === 'closed'
          ? t('Approval window closed.', 'Hyväksyntäikkuna suljettiin.')
          : reason === 'expired'
            ? t(
                'Your 30 minutes have ended. Reconnect for a new session.',
                '30 minuuttia päättyi. Voit avata uuden yhteyden.',
              )
            : reason === 'ended'
              ? t(
                  'Connection closed. Local mode is on.',
                  'Yhteys suljettiin. Paikallistila on käytössä.',
                )
              : null
  if (status === 'linked')
    return (
      <div className="linkSettings">
        <p className="linkReady" role="status">
          <Check weight="bold" />
          {t('Connected for this tab', 'Yhdistetty tähän välilehteen')}
        </p>
        {browser ? (
          <p>
            {browser === 'memory'
              ? t(
                  'Your key is in this tab only. Reload or disconnect to clear it.',
                  'Avain on vain tässä välilehdessä. Uudelleenlataus tai yhteyden katkaisu poistaa sen.',
                )
              : t(
                  'An encrypted copy is saved here. Reloading locks it.',
                  'Salattu kopio on tallessa tässä selaimessa. Uudelleenlataus lukitsee avaimen.',
                )}{' '}
            {t(
              'OpenAI checks your key and bills your project when you use a paid feature.',
              'OpenAI tarkistaa avaimen ja laskuttaa projektiasi, kun käytät maksullista toimintoa.',
            )}
          </p>
        ) : (
          <>
            {' '}
            <p>
              {origin === desktopOrigin ? t('This computer', 'Tämä kone') : origin} ·{' '}
              {t('Until ', 'Voimassa klo ')}
              {new Date(until!).toLocaleTimeString(language === 'fi' ? 'fi-FI' : 'en-GB', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
            <p>
              {t(
                'Keep your approval window open. API usage is billed to your OpenAI project.',
                'Jätä hyväksyntäikkuna auki. API-käyttö veloitetaan OpenAI-projektiltasi.',
              )}
            </p>
          </>
        )}
        {live === 'off' && (
          <>
            <button
              className="primary full"
              onClick={() => {
                session.useGpt(true)
                close()
              }}
            >
              {gpt
                ? t('Return to GPT chat', 'Palaa GPT-chattiin')
                : t('Use GPT chat', 'Ota GPT-chat käyttöön')}
            </button>
            <button className="secondary full" onClick={() => go('live')}>
              {t('GPT-Live settings', 'GPT-Liven asetukset')}
            </button>
            <button className="secondary full" onClick={() => go('voice')}>
              {t('Narration and voices', 'Selostus ja puheäänet')}
            </button>
            <button className="secondary full" onClick={() => go('mode')}>
              {t('Choose chat music model', 'Valitse chatin musiikkimalli')}
            </button>
          </>
        )}
        <button className="secondary full linkOff" onClick={() => link.disconnect()}>
          <Plugs size={18} />
          {live === 'off'
            ? browser === 'encrypted'
              ? t('Lock key', 'Lukitse avain')
              : t('Disconnect OpenAI', 'Katkaise OpenAI-yhteys')
            : t('End call and disconnect', 'Päätä puhelu ja katkaise yhteys')}
        </button>
        {browser === 'encrypted' && <ForgetKey />}
      </div>
    )
  if (status === 'pairing')
    return (
      <div className="linkSettings">
        <p className="linkReady" role="status">
          <PlugsConnected />
          {t('Waiting for approval', 'Odotetaan hyväksyntää')}
        </p>
        <p>{t('Check the address in the new window.', 'Tarkista uuden ikkunan osoite.')}</p>
        <code>{origin}</code>
        <p>
          {origin === desktopOrigin
            ? t(
                'Enter the one-time code from the terminal. If the window cannot load, start Astraman Link first.',
                'Syötä päätteen kertakoodi. Jos ikkuna ei lataudu, käynnistä ensin Astraman Link.',
              )
            : t(
                'Enter your separate Link password only in the window on your own Worker.',
                'Syötä erillinen Link-salasana vain oman Workerisi ikkunassa.',
              )}
        </p>
        <p>
          {t(
            'Never enter an API key in the approval window.',
            'Älä koskaan syötä API-avainta hyväksyntäikkunaan.',
          )}
        </p>
        <button className="secondary full" onClick={() => link.disconnect()}>
          {t('Cancel', 'Peruuta')}
        </button>
      </div>
    )
  if (!alternative)
    return (
      <>
        <BrowserKey alternative={() => setAlternative(true)} />
        {detail && <p role="status">{detail}</p>}
      </>
    )
  return (
    <div className="linkSettings">
      <button className="backToKey" onClick={() => setAlternative(false)}>
        {t('← Enter a key in this browser', '← Syötä avain tässä selaimessa')}
      </button>
      <p>
        {t(
          'Use GPT chat, GPT-Live and OpenAI voices with your own paid project. Astraman Link keeps your key on a device or account you control.',
          'Käytä GPT-chatia, GPT-Liveä ja OpenAI-ääniä omalla maksullisella projektillasi. Astraman Link pitää avaimen omalla koneellasi tai tililläsi.',
        )}
      </p>
      <div className="linkMethods">
        <button
          aria-pressed={!cloud}
          onClick={() => {
            setCloud(false)
            setBad(false)
          }}
        >
          <Desktop size={17} />
          {t('This computer', 'Tämä kone')}
        </button>
        <button aria-pressed={cloud} onClick={() => setCloud(true)}>
          <Cloud size={17} />
          Cloudflare
        </button>
      </div>
      {!cloud ? (
        <ol>
          <li>
            <a href="/astraman-link.zip" download>
              <DownloadSimple size={16} /> {t('Download Astraman Link', 'Lataa Astraman Link')}
            </a>
            . {t('Unzip it. Requires ', 'Pura paketti. Tarvitset ')}
            <a target="_blank" rel="noreferrer" href="https://nodejs.org/">
              Node.js 24.11+
            </a>
            .
          </li>
          <li>
            {t(
              'Run node astraman-link.cjs in the extracted folder, or open Start.command on Mac or Start.cmd on Windows. Enter your key in the terminal only.',
              'Suorita puretussa kansiossa node astraman-link.cjs tai avaa Macissa Start.command tai Windowsissa Start.cmd. Syötä avain vain päätteeseen.',
            )}
          </li>
          <li>
            {t(
              'Connect below and type the one-time code in the local window.',
              'Yhdistä alta ja syötä kertakoodi paikallisessa ikkunassa.',
            )}
          </li>
        </ol>
      ) : (
        <>
          <ol>
            <li>
              <a
                href={'https://deploy.workers.cloudflare.com/?url=' + repository}
                target="_blank"
                rel="noreferrer"
              >
                {t('Create your own Worker', 'Luo oma Worker')} <ArrowSquareOut size={14} />
              </a>{' '}
              {t('named', 'nimellä')} <code>astraman-link</code>.
            </li>
            <li>
              {t(
                'In your own Cloudflare dashboard, add your OpenAI key and a separate Link password as secrets. Follow the ',
                'Lisää oman Cloudflare-tilisi salaisuuksiin OpenAI-avain ja erillinen Link-salasana. Katso ',
              )}
              {docs}.
            </li>
          </ol>
          <label htmlFor="privateWorker">{t('Your own Worker URL', 'Oman Workerisi osoite')}</label>
          <input
            id="privateWorker"
            type="url"
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="off"
            maxLength={102}
            value={host}
            placeholder="astraman-link.example.workers.dev"
            onChange={(event) => {
              const val = event.target.value
              const sensitive = /sk-[a-zA-Z0-9_-]{18,}/i.test(val)
              setBad(sensitive)
              setHost(sensitive ? '' : val)
            }}
          />
          {(bad || (!target && host)) && (
            <p role="alert">
              {t(
                'Use only your astraman-link.…workers.dev address. Never paste an API key.',
                'Syötä vain oma astraman-link.…workers.dev-osoite. Älä liitä API-avainta.',
              )}
            </p>
          )}
        </>
      )}
      <button
        className="primary full"
        disabled={!target}
        onClick={() => {
          if (target) link.connect(target, language)
        }}
      >
        <PlugsConnected size={19} />
        {t('Connect OpenAI', 'Yhdistä OpenAI')}
      </button>
      {detail && <p role="status">{detail}</p>}
      <p className="detail">
        {t(
          'One tab, 30 minutes. Your API key stays out of the studio. Local music and the robot voice work without a connection.',
          'Yksi välilehti, 30 minuuttia. Avain ei siirry studioon. Paikallissoitto ja roboääni toimivat ilman yhteyttä.',
        )}{' '}
        {!cloud && docs}
      </p>
    </div>
  )
}
