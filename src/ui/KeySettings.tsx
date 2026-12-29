import { useRef, useState } from 'react'
import { ArrowSquareOut, Check, Key } from '@phosphor-icons/react'
import { session, useStudio } from './shared.tsx'

export function KeySettings({ close }: { close: () => void }) {
  const { available, managed } = useStudio()
  const t = session.t
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [replace, setReplace] = useState(false)
  const [saved, setSaved] = useState(false)
  async function save() {
    if (!input.current || busy || managed || (available && !replace)) return
    const key = input.current.value.trim()
    input.current.value = ''
    if (!/^sk-[A-Za-z0-9_-]{18,500}$/.test(key)) {
      setError(t('Check the format of your OpenAI API key.', 'Tarkista OpenAI-avaimen muoto.'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ key, replace }),
        redirect: 'error',
      })
      if (!response.ok) throw Error()
      setSaved(true)
      setReplace(false)
      await session.status()
    } catch {
      setError(
        t(
          'Could not save the key. Check your local .env.local file.',
          'Tallennus ei onnistunut. Tarkista paikallinen .env.local-tiedosto.',
        ),
      )
      await session.status()
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className="keyStatus" role="status">
        {available ? <Check size={18} /> : <Key size={18} />}
        {saved
          ? t('Key saved on this computer.', 'Avain tallennettu tälle koneelle.')
          : available
            ? t('OpenAI key configured', 'OpenAI-avain on asetettu')
            : t('No OpenAI key configured', 'OpenAI-avainta ei ole asetettu')}
      </p>
      <p>
        {t(
          'GPT chat, GPT-Live and OpenAI voices use your paid API account. Local music and the robot voice work without a key.',
          'GPT-chat, GPT-Live ja OpenAI-äänet käyttävät maksullista API-tiliäsi. Paikallinen soitto ja roboääni toimivat ilman avainta.',
        )}{' '}
        <a href="https://platform.openai.com/api-keys" rel="noreferrer" target="_blank">
          {t('Manage keys', 'Hallinnoi avaimia')} <ArrowSquareOut />
        </a>
      </p>
      {managed ? (
        <p>
          {t(
            'A server environment variable supplies this key.',
            'Palvelin käyttää ympäristömuuttujassa olevaa avainta.',
          )}
        </p>
      ) : (
        !saved && (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
            autoComplete="off"
          >
            <p>
              {t(
                'The local server saves your key in this project’s .env.local file. Only the server uses it to call OpenAI.',
                'Paikallinen palvelin tallentaa avaimen projektin .env.local-tiedostoon ja käyttää sitä OpenAI-pyyntöihin.',
              )}
            </p>
            <input
              ref={input}
              autoComplete="new-password"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              type="password"
              aria-label="OpenAI API key"
              placeholder={
                available
                  ? t('New OpenAI API key', 'Uusi OpenAI API -avain')
                  : t('Paste your OpenAI API key', 'Liitä OpenAI API -avaimesi')
              }
              required
              maxLength={505}
            />
            {available && (
              <label className="checkRow">
                <input
                  type="checkbox"
                  checked={replace}
                  onChange={(event) => setReplace(event.target.checked)}
                />
                {t('Replace the saved key on this computer', 'Korvaa tälle koneelle tallennettu avain')}
              </label>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="buttons">
              <button type="button" onClick={close}>
                {t('Cancel', 'Peruuta')}
              </button>
              <button type="submit" className="primary" disabled={busy || (available && !replace)}>
                {busy
                  ? '…'
                  : available
                    ? t('Replace key', 'Korvaa avain')
                    : t('Save key', 'Tallenna avain')}
              </button>
            </div>
          </form>
        )
      )}
      {(saved || managed) && (
        <div className="buttons">
          <button className="primary" onClick={close}>
            {t('Done', 'Valmis')}
          </button>
        </div>
      )}
    </>
  )
}
