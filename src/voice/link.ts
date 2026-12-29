import { type KeyInput, vaultName } from './key-vault.ts'
import { readVault, storeVault } from './key-storage.ts'
import {
  linkVersion,
  grantMs,
  linkOriginAllowed,
  maxVoiceBytes,
  maxPayload,
  type LinkRoute,
} from './link-protocol.ts'

type Pending = { finish: (reply?: Response, reason?: unknown) => void }
type LinkState = {
  status: 'off' | 'pairing' | 'linked'
  origin?: string
  until?: number
  browser?: 'memory' | 'encrypted'
  reason?: 'blocked' | 'timeout' | 'ended' | 'closed' | 'expired'
}

// The companion or dedicated worker owns authorization. Neither mode
// restores an unlocked session on page reload.
export class MusicLink {
  private popup?: Window
  private worker?: Worker
  private preparing = false
  private port?: MessagePort
  private interval = 0
  private sequence = 0
  private pending = new Map<number, Pending>()
  private listeners = new Set<() => void>()
  private state: LinkState = { status: 'off' }
  snapshot = () => this.state
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  private setState(state: LinkState) {
    this.state = state
    for (const fn of this.listeners) fn()
  }
  private leave = () => this.disconnect()
  private storage = (e: StorageEvent) => {
    if (this.state.browser === 'encrypted' && (e.key === null || e.key === vaultName))
      this.disconnect('ended')
  }
  disconnect(reason?: LinkState['reason']) {
    window.removeEventListener('message', this.hello)
    window.removeEventListener('pagehide', this.leave)
    clearInterval(this.interval)
    window.removeEventListener('storage', this.storage)
    this.worker?.terminate()
    this.worker = undefined
    this.port?.postMessage({ type: 'close' })
    this.port?.close()
    this.port = undefined
    if (this.popup && !this.popup.closed) this.popup.close()
    this.popup = undefined
    for (const item of this.pending.values()) item.finish()
    this.setState({ status: 'off', reason })
  }
  connect(origin: string, language: 'en' | 'fi') {
    if (this.preparing || !linkOriginAllowed(origin) || this.state.status !== 'off') return
    const popup = window.open(origin + '/#' + language, '_blank', 'popup,width=468,height=665')
    if (!popup) return this.disconnect('blocked')
    this.popup = popup
    this.setState({ status: 'pairing', origin })
    const deadline = Date.now() + 120_000
    window.addEventListener('message', this.hello)
    window.addEventListener('pagehide', this.leave)
    this.interval = window.setInterval(() => {
      if (popup.closed) return this.disconnect(this.state.status === 'linked' ? 'ended' : 'closed')
      if (this.state.until && Date.now() >= this.state.until) return this.disconnect('expired')
      if (this.state.status === 'pairing' && Date.now() >= deadline) this.disconnect('timeout')
    }, 750)
  }
  private hello = (event: MessageEvent) => {
    const { origin, status } = this.state
    if (
      !origin ||
      status !== 'pairing' ||
      !this.popup ||
      event.source !== this.popup ||
      event.origin !== origin ||
      event.data !== linkVersion ||
      this.port
    )
      return
    window.removeEventListener('message', this.hello)
    const { port1, port2 } = new MessageChannel()
    this.bind(port1, () => {
      if (this.state.status === 'pairing')
        this.setState({ status: 'linked', origin, until: Date.now() + grantMs })
    })
    this.popup.postMessage(linkVersion, origin, [port2])
  }

  private bind(port1: MessagePort, ready: () => void) {
    this.port = port1
    port1.onmessage = ({ data }) => {
      if (this.port !== port1 || !data || typeof data !== 'object') return
      if (data.type === 'ready') return ready()
      if (data.type === 'close') return this.disconnect(data.expired ? 'expired' : 'ended')
      if (data.type !== 'response' || this.state.status !== 'linked') return
      const pending = this.pending.get(data.id)
      if (!pending) return
      if (
        !Number.isInteger(data.status) ||
        data.status < 200 ||
        data.status > 599 ||
        !(data.bytes instanceof ArrayBuffer) ||
        data.bytes.byteLength > maxVoiceBytes
      )
        return pending.finish()
      pending.finish(new Response(data.bytes, { status: data.status }))
    }
    port1.onmessageerror = () => this.disconnect('ended')
  }

  // The UI transfers the input buffers, then clears its fields. A fresh
  // worker owns each unlocked key and can only run the three named operations.
  async startBrowser(input: KeyInput, signal: AbortSignal) {
    if (
      this.state.status !== 'off' ||
      this.preparing ||
      !window.isSecureContext ||
      window.top !== window
    )
      throw Error('unavailable')
    signal.throwIfAborted()
    const worker = new Worker(new URL('./openai.worker.ts', import.meta.url), { type: 'module' })
    const { port1, port2 } = new MessageChannel()
    const saving = input.action === 'use' && !!input.passphrase
    const saved = input.action === 'unlock' || saving
    const original = input.action === 'unlock' ? input.record : null
    this.preparing = true
    try {
      const record = await new Promise<string | undefined>((resolve, reject) => {
        const stop = () => reject(Error('unavailable'))
        const cleanup = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', cancel)
          window.removeEventListener('pagehide', cancel)
          port1.onmessage = null
          port1.onmessageerror = null
          worker.onerror = null
        }
        const cancel = () => {
          cleanup()
          stop()
        }
        const timer = window.setTimeout(cancel, 20_000)
        signal.addEventListener('abort', cancel, { once: true })
        window.addEventListener('pagehide', cancel, { once: true })
        worker.onerror = cancel
        port1.onmessageerror = cancel
        port1.onmessage = ({ data }) => {
          cleanup()
          if (data?.type !== 'ready')
            return reject(Error(input.action === 'unlock' ? 'password' : 'unavailable'))
          resolve(data.sealed)
        }
        const transfer: Transferable[] = [port2]
        if (input.action === 'use') transfer.push(input.apiKey.buffer)
        if (input.passphrase) transfer.push(input.passphrase.buffer)
        try {
          worker.postMessage(input, transfer)
        } catch {
          cancel()
        }
      })
      signal.throwIfAborted()
      if (saving) {
        if (!record) throw Error('unavailable')
        try {
          storeVault(record)
        } catch {
          throw Error('storage')
        }
      } else if (saved && readVault() !== original) throw Error('storage')
      this.worker = worker
      worker.onerror = () => {
        if (this.worker === worker) this.disconnect('ended')
      }
      this.bind(port1, () => {})
      window.addEventListener('pagehide', this.leave)
      if (saved) window.addEventListener('storage', this.storage)
      this.setState({ status: 'linked', browser: saved ? 'encrypted' : 'memory' })
    } catch (error) {
      port1.close()
      worker.terminate()
      throw error
    } finally {
      this.preparing = false
    }
  }

  request(path: LinkRoute, body: unknown, signal: AbortSignal) {
    signal.throwIfAborted()
    const { status, until } = this.state
    const channel = this.port
    if (
      !channel ||
      status !== 'linked' ||
      (!this.worker && (!until || Date.now() >= until || this.popup?.closed))
    )
      return Promise.reject(Error('OpenAI-yhteys on suljettu.'))
    const text = JSON.stringify(body)
    if (new TextEncoder().encode(text).length > maxPayload)
      return Promise.reject(Error('Pyyntö oli liian pitkä.'))
    const id = ++this.sequence
    return new Promise<Response>((resolve, reject) => {
      const abort = () => {
        channel.postMessage({ type: 'cancel', id })
        finish(undefined, signal.reason)
      }
      const timer = window.setTimeout(abort, 32_000)
      const finish = (res?: Response, reason?: unknown) => {
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        this.pending.delete(id)
        if (res) resolve(res)
        else reject(reason ?? Error('GPT-yhteys ei onnistunut. Voit jatkaa paikallisesti.'))
      }
      this.pending.set(id, { finish })
      signal.addEventListener('abort', abort, { once: true })
      channel.postMessage({ type: 'request', id, path, text })
    })
  }
}

export const link = new MusicLink()
