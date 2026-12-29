import type { Language } from '../i18n.ts'

// Each worker is isolated and short-lived. Stopping speech cancels synthesis,
// including the first load of the language data and the WebAssembly engine.
export function robotVoice(
  ctx: BaseAudioContext,
  text: string,
  language: Language,
  signal: AbortSignal,
): Promise<AudioBuffer> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./robot.worker.ts', import.meta.url), { type: 'module' })
    const cleanup = () => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', fail)
      worker.terminate()
    }
    const fail = () => {
      cleanup()
      reject(signal.reason ?? new Error('Voice unavailable'))
    }
    const timeout = setTimeout(fail, 20000)
    signal.addEventListener('abort', fail, { once: true })
    worker.onerror = fail
    worker.onmessageerror = fail
    worker.onmessage = ({ data }: MessageEvent<Int16Array | null>) => {
      if (!(data instanceof Int16Array) || !data.length) return fail()
      cleanup()
      try {
        const buffer = ctx.createBuffer(1, data.length, 22050)
        const channel = buffer.getChannelData(0)
        for (let i = 0; i < channel.length; i++) channel[i] = data[i] / 32768
        resolve(buffer)
      } catch (error) {
        reject(error)
      }
    }
    worker.postMessage({ text, language })
  })
}
