import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowSquareOut, CaretRight, Key, LockSimple, Trash } from '@phosphor-icons/react'
import { link } from '../voice/link.ts'
import { isProjectKey } from '../voice/link-protocol.ts'
import { minPassphrase, vaultName, sealedRecord, type KeyInput } from '../voice/key-vault.ts'
import { forgetVault, readVault } from '../voice/key-storage.ts'
import { session } from './shared.tsx'

function useVault() {
  const [record, setRecord] = useState(readVault)
  useEffect(() => {
    const refresh = (e: StorageEvent) => {
      if (e.key === null || e.key === vaultName) setRecord(readVault())
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])
  return { record, refresh: () => setRecord(readVault()) }
}

export function ForgetKey({ after }: { after?: () => void }) {
  const { record, refresh } = useVault()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState(false)
  const t = session.t
  if (record == null) return null
  if (!confirm)
    return (
      <button className="forgetKey" onClick={() => setConfirm(true)}>
        <Trash size={16} />
        {t('Forget saved key', 'Poista tallennettu avain')}
      </button>
    )
  return (
    <div className="forgetPanel">
      <p>
        {t(
          'Remove the encrypted key from this browser? This also closes sessions using it here. Your OpenAI project key stays valid.',
          'Poistetaanko salattu avain tästä selaimesta? Myös sitä käyttävät yhteydet suljetaan. Avain säilyy voimassa OpenAI:ssa.',
        )}
      </p>
      <div className="buttons">
        <button className="secondary" onClick={() => setConfirm(false)}>
          {t('Cancel', 'Peruuta')}
        </button>
        <button
          className="secondary linkOff"
          onClick={() => {
            try {
              forgetVault(record)
              if (link.snapshot().browser === 'encrypted') link.disconnect()
              after?.()
              refresh()
            } catch {
              refresh()
              setError(true)
            }
          }}
        >
          {t('Remove key', 'Poista avain')}
        </button>
      </div>
      {error && (
        <p role="alert">
          {t(
            'Could not remove the key. Check your browser storage settings.',
            'Avaimen poisto epäonnistui. Tarkista selaimen tallennusasetukset.',
          )}
        </p>
      )}
    </div>
  )
}

function SecretField({
  field,
  label,
  id,
  max = 512,
  help,
}: {
  field: RefObject<HTMLInputElement | null>
  label: string
  id: string
  max?: number
  help?: string
}) {
  return (
    <div className="secretField">
      <label htmlFor={id}>{label}</label>
      <input
        ref={field}
        id={id}
        type="password"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        autoCorrect="off"
        data-1p-ignore=""
        data-lpignore="true"
        maxLength={max}
        aria-describedby={help}
      />
    </div>
  )
}

export function BrowserKey({ alternative }: { alternative: () => void }) {
  const t = session.t
  const { record, refresh } = useVault()
  const [save, setSave] = useState(false)
  const [temporary, setTemporary] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef<HTMLInputElement>(null)
  const pass = useRef<HTMLInputElement>(null)
  const again = useRef<HTMLInputElement>(null)
  const operation = useRef<AbortController | null>(null)
  const unlock = record != null && !temporary
  const saving = save && record === null
  const canUnlock = unlock && sealedRecord(record)
  const secure =
    window.isSecureContext &&
    window.top === window &&
    !!window.crypto.subtle &&
    typeof Worker !== 'undefined'
  function clear() {
    for (const field of [key, pass, again]) if (field.current) field.current.value = ''
  }
  useEffect(() => {
    const stop = () => {
      clear()
      operation.current?.abort()
    }
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [])
  function changeMode(toTemporary: boolean) {
    clear()
    setTemporary(toTemporary)
    setSave(false)
    setError('')
    refresh()
  }
  async function start() {
    if (!secure || busy || operation.current || (unlock && !canUnlock)) return
    const secret = key.current?.value.trim() ?? ''
    const password = pass.current?.value ?? ''
    if (!unlock && !isProjectKey(secret)) {
      if (key.current) {
        key.current.value = ''
        key.current.focus()
      }
      setError(
        t(
          'Check your OpenAI project key. Admin keys are not supported.',
          'Tarkista OpenAI-projektiavaimesi. Ylläpitoavainta ei voi käyttää.',
        ),
      )
      return
    }
    if (
      (saving || unlock) &&
      (/sk-[a-zA-Z0-9_-]{18,}/i.test(password) || password.trim().length < minPassphrase)
    ) {
      if (pass.current) {
        pass.current.value = ''
        pass.current.focus()
      }
      if (again.current) again.current.value = ''
      setError(
        t(
          'Use a separate password with at least 12 characters.',
          'Käytä erillistä salasanaa, jossa on vähintään 12 merkkiä.',
        ),
      )
      return
    }
    if (saving && password !== again.current?.value) {
      if (again.current) {
        again.current.value = ''
        again.current.focus()
      }
      setError(t('The passwords do not match.', 'Salasanat eivät täsmää.'))
      return
    }
    const encoder = new TextEncoder()
    const input: KeyInput = unlock
      ? { action: 'unlock', record, passphrase: encoder.encode(password) }
      : {
          action: 'use',
          apiKey: encoder.encode(secret),
          passphrase: saving ? encoder.encode(password) : undefined,
        }
    clear()
    const ctl = new AbortController()
    operation.current = ctl
    setError('')
    setBusy(true)
    try {
      await link.startBrowser(input, ctl.signal)
    } catch (e) {
      if (ctl.signal.aborted) return
      refresh()
      const message = (e as Error).message
      setError(
        message === 'storage'
          ? t(
              'Storage changed or is unavailable. Check your browser settings or use this tab only.',
              'Tallennustila muuttui tai ei ole käytettävissä. Tarkista selaimen asetukset tai käytä avainta vain tässä välilehdessä.',
            )
          : message === 'password'
            ? t(
                'Could not unlock the key. Check your password.',
                'Avaimen avaaminen ei onnistunut. Tarkista salasanasi.',
              )
            : t(
                'Could not open a private session. Reload the page or use Astraman Link.',
                'Yhteys ei auennut. Lataa sivu uudelleen tai käytä Astraman Linkiä.',
              ),
      )
    } finally {
      operation.current = null
      if (!ctl.signal.aborted) setBusy(false)
    }
  }
  return (
    <div className="linkSettings browserKey" aria-busy={busy}>
      <p>
        {t(
          'Use GPT chat, GPT-Live and narration with your own paid OpenAI project.',
          'Käytä GPT-chatia, GPT-Liveä ja selostusta omalla maksullisella OpenAI-projektillasi.',
        )}
      </p>
      {!secure ? (
        <p role="alert">
          {t(
            'Open the studio over HTTPS in its own tab.',
            'Avaa studio omassa välilehdessä suojatulla HTTPS-yhteydellä.',
          )}
        </p>
      ) : (
        <fieldset
          disabled={busy}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              e.target instanceof HTMLInputElement &&
              e.target.type === 'password' &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault()
              void start()
            }
          }}
        >
          {!unlock && (
            <>
              <div className="keyLabel">
                <label htmlFor="projectKey">{t('OpenAI API key', 'OpenAI API -avain')}</label>
                <a href="https://platform.openai.com/api-keys" rel="noreferrer" target="_blank">
                  {t('Get a key', 'Hae avain')} <ArrowSquareOut size={14} />
                </a>
              </div>
              <input
                id="projectKey"
                type="password"
                ref={key}
                placeholder="sk-…"
                maxLength={512}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-1p-ignore=""
                data-lpignore="true"
                aria-describedby="keyPrivacy"
              />
              {record === null && (
                <label className="keyRemember">
                  <input
                    type="checkbox"
                    checked={save}
                    onChange={(e) => {
                      setSave(e.target.checked)
                      setError('')
                    }}
                  />
                  <LockSimple size={16} />
                  {t('Save an encrypted copy in this browser', 'Tallenna salattuna tähän selaimeen')}
                </label>
              )}
              {saving ? (
                <div className="passwordPair">
                  <SecretField
                    field={pass}
                    label={t('New password', 'Uusi salasana')}
                    id="vaultNew"
                    help="keyPrivacy"
                  />
                  <SecretField
                    field={again}
                    label={t('Repeat password', 'Salasana uudelleen')}
                    id="vaultRepeat"
                  />
                </div>
              ) : null}
              <p className="keyHint" id="keyPrivacy">
                {saving
                  ? t(
                      'Use at least 12 characters. You’ll need this password after each reload. Astraman cannot recover it.',
                      'Valitse vähintään 12 merkkiä. Salasana tarvitaan aina, kun sivu ladataan uudelleen. Astraman ei voi palauttaa sitä.',
                    )
                  : t(
                      'Only in this tab. Reloading or closing it clears the key.',
                      'Vain tässä välilehdessä. Avain poistuu, kun lataat sivun uudelleen tai suljet sen.',
                    )}
              </p>
            </>
          )}
          {unlock && (
            <>
              <p className="lockedKey">
                <LockSimple />
                {t('Saved key is locked', 'Tallennettu avain on lukittu')}
              </p>
              {canUnlock ? (
                <SecretField field={pass} label={t('Password', 'Salasana')} id="vaultUnlock" />
              ) : (
                <p role="alert">
                  {t(
                    'This saved copy is unreadable. Remove it and enter your key again.',
                    'Tallennettua kopiota ei voi lukea. Poista se ja syötä avain uudelleen.',
                  )}
                </p>
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
          {(!unlock || canUnlock) && (
            <button type="button" className="primary full" onClick={() => void start()}>
              {unlock ? <LockSimple size={18} /> : <Key size={18} />}
              {busy
                ? t('Opening…', 'Avataan…')
                : unlock
                  ? t('Unlock for this tab', 'Avaa tähän välilehteen')
                  : saving
                    ? t('Encrypt and use key', 'Salaa ja ota käyttöön')
                    : t('Use for this tab', 'Käytä tässä välilehdessä')}
            </button>
          )}
          {record != null && (
            <button className="secondary full" onClick={() => changeMode(!temporary)}>
              {temporary
                ? t('Use saved key', 'Käytä tallennettua avainta')
                : t('Use another key for this tab', 'Käytä toista avainta tässä välilehdessä')}
            </button>
          )}
          {unlock && <ForgetKey after={() => changeMode(false)} />}
        </fieldset>
      )}
      <p className="keyPrivacy">
        {t(
          'API requests go directly to OpenAI. A compromised page could access an unlocked key. Use a restricted project key on a trusted device.',
          'API-pyynnöt menevät suoraan OpenAI:lle. Haitallinen sivukoodi voi lukea käytössä olevan avaimen. Käytä rajattua projektiavainta luotetulla laitteella.',
        )}{' '}
        <a
          href="https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety"
          rel="noreferrer"
          target="_blank"
        >
          {t('Key safety', 'Avainturva')} <ArrowSquareOut size={14} />
        </a>
      </p>
      <button className="keyAlternative" disabled={busy} onClick={alternative}>
        <span>
          Astraman Link
          <small>{t('Keep your key outside the browser', 'Pidä avain selaimen ulkopuolella')}</small>
        </span>
        <CaretRight size={17} />
      </button>
    </div>
  )
}
