import { browserEdition } from '../platform.ts'
import { useId } from 'react'
import {
  Key,
  SpeakerHigh,
  SpeakerSlash,
  Play,
  Stop,
  CaretDown,
  CaretRight,
  Check,
  Headphones,
  Chats,
  Microphone,
} from '@phosphor-icons/react'
import { openAIVoices, voiceName } from '../voice/voices.ts'
import { composerName, isComposer } from '../voice/composer.ts'
import type { OpenAIVoice } from '../voice/voices.ts'
import { session, IconButton, Range, useStudio } from './shared.tsx'

export type ChangePage = (page: 'key' | 'live') => void

export function ChatMode({ go, close }: { go: ChangePage; close?: () => void }) {
  const { live, available, gpt, speaker, voice, liveComposer } = useStudio()
  const t = session.t
  if (browserEdition && !available)
    return (
      <div className="modeOptions">
        <button className="option" aria-pressed="true" onClick={close}>
          <Headphones />
          <span>
            {t('In this browser', 'Tässä selaimessa')}
            <small>
              {t(
                'Try “add bass”, “128 BPM” or “arrange 32 bars”.',
                'Kokeile ”lisää basso”, ”128 BPM” tai ”sovita 32 tahtia”.',
              )}
            </small>
          </span>
          <Check />
        </button>
        <button className="option" onClick={() => go('live')}>
          <Microphone />
          <span>{t('Dictate a request', 'Sanele yksi toive')}</span>
          <CaretRight />
        </button>
        <button className="option" onClick={() => go('key')}>
          <Key />
          <span>
            {t('Connect OpenAI', 'Yhdistä OpenAI')}
            <small>
              {t('GPT chat and GPT-Live · Your API account', 'GPT-chat ja GPT-Live · Oma API-tili')}
            </small>
          </span>
          <CaretRight />
        </button>
      </div>
    )
  const paidSpeech = available && speaker !== 'robot' && voice !== 'off'
  return (
    <div className="modeOptions">
      {live !== 'off' && (
        <p className="detail">
          {t(
            'Choosing a text mode ends your call and closes the microphone.',
            'Tekstitilan valitseminen lopettaa puhelun ja sulkee mikrofonin.',
          )}
        </p>
      )}
      <button
        className="option"
        aria-pressed={live === 'off' && !gpt}
        onClick={() => {
          session.useGpt(false)
          close?.()
        }}
      >
        <Headphones />
        <span>
          {t('Local', 'Paikallinen')}
          <small>
            {paidSpeech
              ? t(
                  'Local controls. OpenAI narration is still paid.',
                  'Paikalliset komennot. OpenAI-selostus on maksullinen.',
                )
              : t('Built-in commands and arrangements', 'Valmiit komennot ja sovitukset')}
          </small>
        </span>
        {live === 'off' && !gpt && <Check />}
      </button>
      <button
        className="option"
        disabled={!available}
        aria-pressed={live === 'off' && gpt}
        onClick={() => {
          session.useGpt(true)
          close?.()
        }}
      >
        <Chats />
        <span>
          {t('GPT chat', 'GPT-chat')}
          <small>
            {available
              ? t('Free-form chat · Paid OpenAI API', 'Vapaa keskustelu · Maksullinen OpenAI API')
              : t('Requires an OpenAI API key', 'Vaatii OpenAI-avaimen')}
          </small>
        </span>
        {live === 'off' && gpt && <Check />}
      </button>
      <button className="option" onClick={() => go('live')}>
        <Microphone />
        <span>
          GPT-Live
          <small>
            {available && composerName(liveComposer) + ' · '}
            {live === 'off'
              ? t('Voice calls and dictation', 'Puhelut ja sanelu')
              : t('Call in progress', 'Puhelu käynnissä')}
          </small>
        </span>
        {live !== 'off' ? <Check /> : <CaretRight />}
      </button>
      {browserEdition ? (
        <button className="addKey" onClick={() => go('key')}>
          <Key />
          {t('Manage OpenAI connection', 'Hallitse OpenAI-yhteyttä')}
          <CaretRight />
        </button>
      ) : (
        !available && <AddKey go={go} />
      )}
      {available && <ComposerSelect />}
      <p className="detail">
        {t(
          'GPT chat sends your score, playback state and up to ten recent messages to OpenAI.',
          'GPT-chat lähettää OpenAI:lle koodin, soittimen tilan ja enintään kymmenen uusinta viestiä.',
        )}
      </p>
    </div>
  )
}

export function ComposerSelect({ call = false, onChange }: { call?: boolean; onChange?: () => void }) {
  const { live, available, chatComposer, liveComposer, busy } = useStudio()
  const t = session.t
  const id = useId()
  const selected = call ? liveComposer : chatComposer
  const locked = call ? live !== 'off' : busy
  return (
    <div className="composerChoice">
      <div className="voiceChooser">
        <label htmlFor={id}>
          {call
            ? t('Live music model', 'Liven musiikkimalli')
            : t('Chat music model', 'Chatin musiikkimalli')}
        </label>
        <div className="selectBox">
          <select
            id={id}
            aria-describedby={id + '-terms'}
            value={selected}
            disabled={!available || locked}
            onChange={(event) => {
              const next = event.target.value
              if (!isComposer(next)) return
              session.composer(call ? 'liveComposer' : 'chatComposer', next)
              onChange?.()
            }}
          >
            <option value="astra">Astra 6.3</option>
            <option value="luna">GPT-6 Luna</option>
          </select>
          <CaretDown size={13} weight="bold" />
        </div>
      </div>
      <p className="detail" id={id + '-terms'}>
        {call && t('GPT-Live speaks. ', 'GPT-Live puhuu. ')}
        {selected === 'astra'
          ? t(
              'Astra 6.3 writes the music. Its standard text rates are 80× Luna’s.',
              'Astra 6.3 säveltää. Sen perustason tekstihinnat ovat 80-kertaiset Lunaan verrattuna.',
            )
          : t('Luna writes the music at a lower cost.', 'Luna säveltää edullisemmin.')}{' '}
        <a href="https://developers.openai.com/api/docs/pricing/" target="_blank" rel="noreferrer">
          {t('Pricing', 'Hinnasto')}
        </a>
        {call &&
          locked &&
          t(' Change the model before your next call.', ' Voit vaihtaa mallia ennen seuraavaa puhelua.')}
      </p>
    </div>
  )
}

function AddKey({ go }: { go: ChangePage }) {
  return (
    <button className="addKey" onClick={() => go('key')}>
      <Key size={18} />
      {browserEdition
        ? session.t('Connect OpenAI', 'Yhdistä OpenAI')
        : session.t('Add OpenAI key', 'Lisää OpenAI-avain')}
      <CaretRight size={14} />
    </button>
  )
}

export function VoiceSelect({ call = false }: { call?: boolean }) {
  const { speaker, live, callVoice, available } = useStudio()
  const t = session.t
  const id = useId()
  const label = call ? t('GPT-Live voice', 'GPT-Liven ääni') : t('Narrator', 'Puheääni')
  return (
    <div className="voiceChooser">
      <label htmlFor={id}>{label}</label>
      <div className="selectBox">
        <select
          id={id}
          value={call ? callVoice : available ? speaker : 'robot'}
          disabled={call && live !== 'off'}
          onChange={(event) => {
            const selection = event.target.value as OpenAIVoice | 'robot'
            if (call && selection !== 'robot') session.callVoice(selection)
            else session.speaker(selection)
          }}
        >
          {!call && <option value="robot">{t('Robot · Local', 'Robo · Paikallinen')}</option>}
          <optgroup label={t('OpenAI · Paid API', 'OpenAI · Maksullinen API')} disabled={!available}>
            {openAIVoices.map((v) => (
              <option key={v} value={v}>
                {voiceName(v)}
              </option>
            ))}
          </optgroup>
        </select>
        <CaretDown size={13} weight="bold" />
      </div>
    </div>
  )
}

export function VoiceVolume() {
  const { speechVolume } = useStudio()
  const t = session.t
  const label = t('Voice volume', 'Puheen voimakkuus')
  return (
    <div className="volumeLine">
      <div className="volumeLabel">
        <span>{label}</span>
        <span>{Math.round(speechVolume * 100)} %</span>
      </div>
      <div className="voiceSlider">
        <IconButton
          label={
            speechVolume
              ? t('Mute Astraman', 'Mykistä Astraman')
              : t('Unmute Astraman', 'Palauta Astramanin ääni')
          }
          onClick={() => session.muteSpeech()}
        >
          {speechVolume ? <SpeakerHigh size={19} /> : <SpeakerSlash size={19} />}
        </IconButton>
        <Range label={label} value={speechVolume} set={(v) => session.speechVolume(v)} />
      </div>
    </div>
  )
}

export function Narration({ go, details = false }: { go: ChangePage; details?: boolean }) {
  const { voice, live, speaker, callVoice, speechVolume, available, previewing, notice } = useStudio()
  const t = session.t
  const paid = available && speaker !== 'robot'
  const inCall = live !== 'off'
  const effect = inCall && voice === 'off' ? 'talk' : voice
  return (
    <div className="voiceOptions">
      <div className="switcher effects" role="group" aria-label={t('Narration effect', 'Puhetehoste')}>
        {!inCall && (
          <button aria-pressed={voice === 'off'} onClick={() => session.voice('off')}>
            {t('Off', 'Pois')}
          </button>
        )}
        <button aria-pressed={effect === 'talk'} onClick={() => session.voice(inCall ? 'off' : 'talk')}>
          {t('Voice', 'Puhe')}
        </button>
        <button aria-pressed={voice === 'echo'} onClick={() => session.voice('echo')}>
          {t('Echo', 'Kaiku')}
        </button>
        <button aria-pressed={voice === 'vocoder'} onClick={() => session.voice('vocoder')}>
          Vocoder
        </button>
      </div>
      {browserEdition && !available ? (
        <p className="detail">
          {t('Robot · Synthesized in this browser', 'Robo · Puhe tuotetaan tässä selaimessa')}
        </p>
      ) : inCall ? (
        <p className="detail">
          {'GPT-Live · ' + voiceName(callVoice) + '. '}
          {t(
            'Choose a different voice before the next call.',
            'Voit vaihtaa puheäänen ennen seuraavaa puhelua.',
          )}
        </p>
      ) : (
        <VoiceSelect />
      )}
      <VoiceVolume />
      {!inCall && (
        <>
          <button
            className="secondary full previewVoice"
            disabled={!speechVolume}
            onClick={() => session.previewVoice()}
          >
            {previewing ? <Stop weight="fill" size={14} /> : <Play weight="fill" size={14} />}
            {previewing ? t('Stop preview', 'Keskeytä näyte') : t('Preview voice', 'Kuuntele näyte')}
          </button>
          <p className="detail">
            {!speechVolume
              ? t(
                  'Turn up the voice to hear a preview.',
                  'Nosta puheen voimakkuutta kuullaksesi näytteen.',
                )
              : browserEdition && !available
                ? t(
                    'Audition the voice without changing the mix.',
                    'Kuuntele näyte muuttamatta miksausta.',
                  )
                : paid
                  ? t(
                      'AI voice. The first preview and narration send text to OpenAI and incur API charges, even in Local mode.',
                      'Tekoääni. Ensimmäinen näyte ja selostus lähettävät tekstin OpenAI:lle. Käyttö maksaa myös paikallistilassa.',
                    )
                  : t(
                      'Computer voice on this device. No OpenAI fees.',
                      'Laitteen oma tekoääni. Ei OpenAI-kuluja.',
                    )}
          </p>
          {!available && <AddKey go={go} />}
        </>
      )}
      {details && (
        <>
          {notice && (
            <p role="status" className="detail">
              {notice}
            </p>
          )}
          <p className="detail">
            {t(
              'Echo repeats words in time. Vocoder follows each syllable with a synth. Try “Sing the sky is turning blue”.',
              'Kaiku toistaa sanat tahdissa. Vocoder seuraa tavuja syntikalla. Kokeile viestiä ”Laula yö vaihtuu valoon”.',
            )}
          </p>
          <p className="detail">
            {browserEdition && !available
              ? t(
                  'Voice volume affects narration and recordings. Export WAV contains music only.',
                  'Puheen voimakkuus vaikuttaa selostukseen ja tallenteisiin. Vie WAV sisältää vain musiikin.',
                )
              : t(
                  'Voice volume applies to narration, GPT-Live and recordings. Export WAV contains music only.',
                  'Puheen voimakkuus vaikuttaa selostukseen, GPT-Liveen ja tallenteisiin. Vie WAV sisältää vain musiikin.',
                )}
          </p>
        </>
      )}
    </div>
  )
}
