import type OpenAI from 'openai'
import { OpenAIRealtimeWS } from 'openai/realtime/ws'
import { waveHeader } from '../src/music/wav.ts'
import { speechRequest, type Script } from './voice-request.ts'
export { speechRequest, speechSchema } from './voice-request.ts'
const rate = 24000

export function asSpeechWave(pcm: Buffer) {
  if (!pcm.length || pcm.length % 2 !== 0) throw new Error('Incomplete audio')
  return Buffer.concat([Buffer.from(waveHeader(rate, pcm.length / 2, 1)), pcm])
}

export async function synthesize(api: OpenAI, script: Script, signal: AbortSignal) {
  signal.throwIfAborted()
  const request = speechRequest(script)
  const connection = new OpenAIRealtimeWS(
    {
      model: 'gpt-realtime-2.1-mini',
      options: { handshakeTimeout: 9000, maxPayload: 1024 * 1024 },
    },
    api,
  )
  const chunks: Buffer[] = []
  let bytes = 0
  const stop = () => connection.close()
  const timer = setTimeout(stop, 24000)
  signal.addEventListener('abort', stop, { once: true })
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error('Speech unavailable'))
      connection.on('error', fail)
      connection.socket.once('close', fail)
      connection.on('response.output_audio.delta', ({ delta }) => {
        const chunk = Buffer.from(delta, 'base64')
        bytes += chunk.length
        if (bytes > rate * 2 * 55) return fail()
        chunks.push(chunk)
      })
      connection.on('response.done', ({ response }) => {
        if (response.status === 'completed') resolve()
        else fail()
      })
      connection.socket.once('open', () => connection.send(request))
    })
    signal.throwIfAborted()
    return asSpeechWave(Buffer.concat(chunks))
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    stop()
  }
}
