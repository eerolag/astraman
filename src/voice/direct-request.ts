// Deliberately no configurable API base URL or generic proxy. These are the
// only three HTTP operations available to the isolated browser worker.
import { chatRequest, chatSchema, liveRequest, liveSchema, readChat } from '../../server/assistant.ts'
import { speechRequest, speechSchema, type Script } from '../../server/voice-request.ts'
import { InvalidProposal } from './schema.ts'
import { maxVoiceBytes, type LinkRoute } from './link-protocol.ts'
import type { SecretBytes } from './key-vault.ts'
import { waveHeader } from '../music/wav.ts'

const endpoints = {
  chat: 'https://api.openai.com/v1/responses',
  live: 'https://api.openai.com/v1/live/sessions',
  voice: 'https://api.openai.com/v1/realtime/client_secrets',
} as const
const voiceModel = 'gpt-realtime-2.1-mini'
const voiceUrl = 'wss://api.openai.com/v1/realtime?model=' + voiceModel
type Reply = { status: number; bytes: ArrayBuffer }
function json(status: number, data: unknown): Reply {
  return { status, bytes: new TextEncoder().encode(JSON.stringify(data)).buffer }
}
class UserApiError extends Error {
  status: number
  quota: boolean
  constructor(status: number, quota: boolean) {
    super('upstream')
    this.status = status
    this.quota = quota
  }
}

async function post(key: SecretBytes, route: LinkRoute, payload: unknown, signal: AbortSignal) {
  signal.throwIfAborted()
  const response = await fetch(endpoints[route], {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + new TextDecoder().decode(key),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new UserApiError(response.status, data?.error?.code === 'insufficient_quota')
  return data
}

// The WebSocket handshake only ever uses a short-lived Realtime client
// secret. Never put a project key in a URL or WebSocket subprotocol.
async function voice(key: SecretBytes, script: Script, signal: AbortSignal): Promise<Reply> {
  const body = speechRequest(script)
  const secret = await post(
    key,
    'voice',
    {
      expires_after: { anchor: 'created_at', seconds: 30 },
      session: { type: 'realtime', model: voiceModel, audio: { output: { voice: script.speaker } } },
    },
    signal,
  )
  if (typeof secret?.value !== 'string' || !/^ek_[a-zA-Z0-9._-]{8,2048}$/.test(secret.value))
    throw Error('voice')
  signal.throwIfAborted()
  const socket = new WebSocket(voiceUrl, ['realtime', 'openai-insecure-api-key.' + secret.value])
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(Error('voice'))
      signal.addEventListener('abort', fail, { once: true })
      socket.onerror = fail
      socket.onclose = fail
      socket.onopen = () => {
        try {
          signal.throwIfAborted()
          socket.send(JSON.stringify(body))
        } catch {
          fail()
        }
      }
      socket.onmessage = ({ data }) => {
        try {
          if (typeof data !== 'string' || data.length > 1_048_576) return fail()
          const event = JSON.parse(data)
          if (event.type === 'error') return fail()
          if (event.type === 'response.output_audio.delta') {
            const pcm = Uint8Array.from(atob(event.delta), (c) => c.charCodeAt(0))
            length += pcm.byteLength
            if (length + 44 > maxVoiceBytes) return fail()
            chunks.push(pcm)
          } else if (event.type === 'response.done') {
            if (event.response?.status !== 'completed' || !length || length % 2) return fail()
            resolve()
          }
        } catch {
          fail()
        }
      }
    })
    signal.throwIfAborted()
    const wav = new Uint8Array(44 + length)
    wav.set(new Uint8Array(waveHeader(24_000, length / 2, 1)))
    let offset = 44
    for (const part of chunks) {
      wav.set(part, offset)
      offset += part.length
    }
    return { status: 200, bytes: wav.buffer }
  } finally {
    socket.onmessage = socket.onerror = socket.onopen = socket.onclose = null
    socket.close(1000)
  }
}

export async function directRequest(
  key: SecretBytes,
  route: LinkRoute,
  data: unknown,
  signal: AbortSignal,
): Promise<Reply> {
  try {
    if (route === 'chat') {
      const parsed = chatSchema.safeParse(data)
      if (!parsed.success) return json(400, { error: 'input' })
      const result = await post(key, route, chatRequest(parsed.data), signal)
      return json(200, readChat(parsed.data, result))
    }
    if (route === 'live') {
      const parsed = liveSchema.safeParse(data)
      if (!parsed.success) return json(400, { error: 'input' })
      const result = await post(key, route, liveRequest(parsed.data), signal)
      const sdp = result?.transport?.sdp
      if (typeof sdp !== 'string' || !sdp.startsWith('v=0') || sdp.length > 96000) throw Error('live')
      return json(201, { sdp })
    }
    if (route === 'voice') {
      const parsed = speechSchema.safeParse(data)
      if (!parsed.success || parsed.data.speaker === 'robot') return json(400, { error: 'input' })
      return await voice(key, parsed.data, signal)
    }
    return json(404, {})
  } catch (e) {
    // Never send upstream diagnostics, raw response bodies or headers back to the page.
    if (e instanceof InvalidProposal) return json(422, { error: 'proposal' })
    if (e instanceof UserApiError)
      return json(e.status, { error: 'upstream', code: e.quota ? 'quota' : undefined })
    return json(502, { error: 'unavailable' })
  }
}
