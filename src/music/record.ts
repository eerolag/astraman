import { waveHeader } from './engine.ts'
import type { Engine } from './engine.ts'

export type Take = { id: string; at: number; rate: number; title: string; frames: number }
export function saveFile(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.download = name.replace(/[^\p{L}\p{N}_· .()-]/gu, '').trim() + '.wav'
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    value.onsuccess = () => resolve(value.result)
    value.onerror = () => reject(value.error)
  })
}
function finished(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? Error('Storage write failed'))
    tx.onabort = () => reject(tx.error)
  })
}
let connection: Promise<IDBDatabase> | undefined
function db() {
  return (connection ??= (async () => {
    const open = indexedDB.open('astraman.takes', 1)
    open.onupgradeneeded = () => {
      open.result.createObjectStore('takes', { keyPath: 'id' })
      open.result.createObjectStore('audio')
    }
    const value = await request(open)
    value.onversionchange = () => {
      value.close()
      connection = undefined
    }
    return value
  })())
}
const range = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])

export async function listTakes(): Promise<Take[]> {
  const store = (await db()).transaction('takes').objectStore('takes')
  const rows: Take[] = await request(store.getAll())
  return rows.sort((a, b) => b.at - a.at)
}
export async function deleteTake(id: string) {
  const tx = (await db()).transaction(['takes', 'audio'], 'readwrite')
  tx.objectStore('takes').delete(id)
  tx.objectStore('audio').delete(range(id))
  return finished(tx)
}
export async function takeAudio(take: Take) {
  const storage = await db()
  // Keep the original frame-indexed keys. Read old Blob takes and new
  // ArrayBuffers in bounded batches, including the final partial block.
  const audio: Blob[] = []
  let frame = 0
  while (frame < take.frames) {
    const store = storage.transaction('audio').objectStore('audio')
    const keys = IDBKeyRange.bound([take.id, frame], [take.id, take.frames], false, true)
    const parts: (Blob | ArrayBuffer)[] = await request(store.getAll(keys, 32))
    const chunk = new Blob(parts)
    if (!chunk.size || chunk.size % 4) throw Error('Missing audio')
    audio.push(chunk)
    frame += chunk.size / 4
  }
  if (!frame || frame !== take.frames) throw Error('Incomplete recording')
  return new Blob([waveHeader(take.rate, frame), ...audio], { type: 'audio/wav' })
}
export async function downloadTake(take: Take) {
  const stamp = new Date(take.at).toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '-')
  saveFile(await takeAudio(take), take.title + ' - ' + stamp)
}

// Commit the PCM and its matching frame count together. A lost tab leaves a
// playable take up to the last complete transaction, not a corrupt WAV file.
export class SessionRecorder {
  private installed?: AudioContext
  private node?: AudioWorkletNode
  private finish?: () => void
  private committing: Promise<void> = Promise.resolve()
  private failure = false
  take?: Take
  async start(engine: Engine, title: string, interrupted: () => void) {
    const ctx = engine.unlock()
    if (this.node) throw Error('Already recording')
    const audioDB = await db()
    if (ctx !== this.installed) {
      await ctx.audioWorklet.addModule('/capture.js')
      this.installed = ctx
    }
    const take: Take = {
      id: crypto.randomUUID(),
      title,
      at: Date.now(),
      rate: ctx.sampleRate,
      frames: 0,
    }
    const node = new AudioWorkletNode(ctx, 'astraman-stereo', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 2,
      channelCountMode: 'explicit',
      outputChannelCount: [2],
    })
    this.node = node
    this.take = take
    this.failure = false
    const fail = () => {
      if (this.failure) return
      this.failure = true
      interrupted()
    }
    node.onprocessorerror = fail
    node.port.onmessage = ({ data }) => {
      if (data === 'done') {
        this.finish?.()
        return
      }
      if (this.failure || !(data instanceof ArrayBuffer) || !data.byteLength) return
      if (take.frames * 4 + data.byteLength + 44 > 0xffffffff) {
        fail()
        return
      }
      const offset = take.frames
      take.frames += data.byteLength / 4
      const updated = { ...take }
      // Some WebKit storage modes reject Blobs in IndexedDB. AudioWorklet
      // transfers ownership of this buffer, so it remains stable until commit.
      const block = data
      this.committing = this.committing
        .then(async () => {
          if (this.failure) return
          const tx = audioDB.transaction(['takes', 'audio'], 'readwrite')
          tx.objectStore('takes').put(updated)
          tx.objectStore('audio').put(block, [take.id, offset])
          await finished(tx)
        })
        .catch(fail)
    }
    engine.printBus!.connect(node)
    node.connect(ctx.destination) // silent output keeps the processor active
    return take
  }
  async stop(engine: Engine) {
    const node = this.node,
      take = this.take
    if (!node || !take) return
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, 1500)
      this.finish = () => {
        clearTimeout(timeout)
        resolve()
      }
      node.port.postMessage('stop')
    })
    node.port.close()
    node.disconnect()
    engine.printBus?.disconnect(node)
    this.node = undefined
    this.finish = undefined
    this.take = undefined
    await this.committing
    if (this.failure || !take.frames) throw Error('Incomplete recording')
    return take
  }
}
