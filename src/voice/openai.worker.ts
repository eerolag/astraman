import { config } from 'zod'
import { directRequest } from './direct-request.ts'
import { prepareKey, type KeyInput } from './key-vault.ts'
import { maxPayload, routes } from './link-protocol.ts'

config({ jitless: true })

// One dedicated worker per unlocked tab. No shared workers, service workers,
// persisted credentials, external scripts, or key-reading messages.
const worker = self as unknown as { onmessage: ((event: MessageEvent<KeyInput>) => void) | null }
worker.onmessage = async ({ data, ports }) => {
  worker.onmessage = null
  const port = ports[0]
  if (!port) return
  try {
    const { key, sealed } = await prepareKey(data)
    const inflight = new Map<number, AbortController>()
    const starts: number[] = []
    port.onmessage = async ({ data: msg }) => {
      if (msg?.type === 'close') {
        for (const ctl of inflight.values()) ctl.abort()
        key.fill(0)
        port.close()
        return
      }
      const id = msg?.id
      if (!Number.isSafeInteger(id)) return
      if (msg.type === 'cancel') {
        inflight.get(id)?.abort()
        return
      }
      if (
        msg.type !== 'request' ||
        inflight.has(id) ||
        !routes.includes(msg.path) ||
        typeof msg.text !== 'string' ||
        msg.text.length > maxPayload
      )
        return
      const send = (status: number, bytes: ArrayBuffer = new TextEncoder().encode('{}').buffer) => {
        port.postMessage({ type: 'response', id, status, bytes }, [bytes])
      }
      while (starts.length && starts[0] < Date.now() - 60_000) starts.shift()
      if (starts.length >= 16 || inflight.size >= 2) return send(429)
      const ctl = new AbortController()
      inflight.set(id, ctl)
      starts.push(Date.now())
      const timer = setTimeout(() => ctl.abort(), 26_000)
      try {
        const reply = await directRequest(key, msg.path, JSON.parse(msg.text), ctl.signal)
        send(reply.status, reply.bytes)
      } catch {
        send(502)
      } finally {
        clearTimeout(timer)
        inflight.delete(id)
      }
    }
    port.postMessage({ type: 'ready', sealed })
  } catch {
    port.postMessage({ type: 'failed' })
  }
}
