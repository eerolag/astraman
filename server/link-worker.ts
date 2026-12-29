import type OpenAI from 'openai'
import { config } from 'zod'
import { serveLink } from './link-service.ts'
import { desktopOrigin, maxVoiceBytes } from '../src/voice/link-protocol.ts'
import { speechRequest, type Script } from './voice-request.ts'
import { waveHeader } from '../src/music/wav.ts'

config({ jitless: true })
type Bindings = { ASTRAMAN_OPENAI_KEY?: string; ASTRAMAN_LINK_PASSWORD?: string }
type WorkerSocket = WebSocket & { accept(): void }

// Realtime's server-side WebSocket upgrade on Workers. The studio receives
// just one completed WAV, never the upstream connection or its credentials.
async function voice(api: OpenAI, script: Script, signal: AbortSignal) {
  const limited = AbortSignal.any([signal, AbortSignal.timeout(24_000)])
  const result = await fetch('https://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini', {
    headers: { Upgrade: 'websocket', Authorization: 'Bearer ' + api.apiKey },
    signal: limited,
    redirect: 'error',
  })
  const socket = (result as Response & { webSocket?: WorkerSocket }).webSocket
  if (!socket || result.status !== 101) throw Error('voice')
  socket.accept()
  const pieces: Uint8Array[] = []
  let bytes = 0
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(Error('voice'))
      limited.addEventListener('abort', fail, { once: true })
      socket.addEventListener('error', fail)
      socket.addEventListener('close', fail)
      socket.addEventListener('message', ({ data }) => {
        try {
          if (typeof data !== 'string' || data.length > 1_048_576) return fail()
          const event = JSON.parse(data)
          if (event.type === 'error') return fail()
          if (event.type === 'response.output_audio.delta') {
            const pcm = Uint8Array.from(atob(event.delta), (c) => c.charCodeAt(0))
            bytes += pcm.length
            if (bytes + 44 > maxVoiceBytes) return fail()
            pieces.push(pcm)
          }
          if (event.type === 'response.done') {
            if (event.response?.status !== 'completed' || !bytes || bytes % 2) return fail()
            resolve()
          }
        } catch {
          fail()
        }
      })
      limited.throwIfAborted()
      socket.send(JSON.stringify(speechRequest(script)))
    })
    const wav = new Uint8Array(bytes + 44)
    wav.set(new Uint8Array(waveHeader(24000, bytes / 2, 1)))
    let at = 44
    for (const chunk of pieces) {
      wav.set(chunk, at)
      at += chunk.length
    }
    return wav
  } finally {
    socket.close(1000)
  }
}

export default {
  async fetch(request: Request, env: Bindings) {
    const origin = new URL(request.url).origin
    if (origin === desktopOrigin) return new Response(null, { status: 404 })
    return serveLink(request, {
      origin,
      key: env.ASTRAMAN_OPENAI_KEY ?? '',
      password: env.ASTRAMAN_LINK_PASSWORD ?? '',
      voice,
    })
  },
}
