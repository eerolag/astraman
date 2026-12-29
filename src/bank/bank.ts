import { scores } from './scores.ts'
import { automaticStock, stock } from './stock.ts'
import { studies } from './studies.ts'
import { rate } from '../music/spectrum.ts'
import { analyzeAudio, namedRole, namedPitch, namedTempo, type Analysis } from './analysis.ts'
import { audioItem, editionRefs, type Asset, type Sample } from './references.ts'
import { indexSample, removeSample } from './cache.ts'
import { listFiles, saveItem, forgetItems } from './store.ts'
import { decode } from './pcm.ts'

export const audioTypes = /\.(?:wav|wave|aif|aiff|aifc|flac|mp3|ogg|oga|opus|m4a|aac|webm|caf)$/i
export const codeTypes = /\.(?:strudel|str|js|mjs|txt|std|strdl|md)$/i
export const maxBytes = 96 * 1024 * 1024
export function fileKind(path: string) {
  if (path.split('/').some((s) => s.startsWith('.') || s === '__MACOSX' || s === 'node_modules')) return
  return audioTypes.test(path) ? 'audio' : codeTypes.test(path) ? 'code' : undefined
}
export type ImportReport = {
  running: boolean
  total: number
  scanned: number
  samples: number
  references: number
  duplicate: number
  failed: number
  skipped: number
  oversized: number
  cancelled: boolean
  storage: boolean
  current: string
  issues: { name: string; why: 'large' | 'format' | 'storage' }[]
}
type BankState = {
  items: Asset[]
  loaded: boolean
  error: boolean
  auto: boolean
  progress?: ImportReport
}
async function fingerprint(bytes: ArrayBuffer) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return 'u_' + Array.from(digest.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')
}
function autoEnabled() {
  try {
    return localStorage.getItem('astraman.bank.auto') !== 'off'
  } catch {
    return true
  }
}

function inspector() {
  let worker: Worker | undefined
  try {
    worker = new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    /* inline fallback */
  }
  const ctx = new OfflineAudioContext(2, 1, rate)
  return {
    close() {
      worker?.terminate()
    },
    async read(bytes: ArrayBuffer, path: string, reference: boolean) {
      const pcm = await decode(ctx, bytes.slice(0))
      if (!pcm.length) throw Error('Empty')
      // Bound the analysis window on long recordings. Combine equally spaced
      // excerpts so changes beyond the intro are also represented.
      const channel = (c: number) => {
        const signal = pcm.getChannelData(c)
        if (signal.length <= rate * 90) return signal.slice()
        const chunk = rate * 15,
          excerpt = new Float32Array(chunk * 6)
        for (let i = 0; i < 6; i++) {
          const start = Math.floor((i * (signal.length - chunk)) / 5)
          excerpt.set(signal.subarray(start, start + chunk), i * chunk)
        }
        return excerpt
      }
      const left = channel(0),
        right = pcm.numberOfChannels > 1 ? channel(1) : left
      const seconds = pcm.duration
      if (!worker) return analyzeAudio(path, left, right, seconds, reference)
      return new Promise<Analysis>((ok, fail) => {
        worker!.onmessage = (e: MessageEvent<Analysis | null>) =>
          e.data ? ok(e.data) : fail(Error('Invalid audio'))
        worker!.onerror = () => {
          worker?.terminate()
          worker = undefined
          fail(Error('Worker'))
        }
        worker!.postMessage(
          { left, right, path, seconds, reference },
          left === right ? [left.buffer] : [left.buffer, right.buffer],
        )
      })
    },
  }
}

export class SoundBank {
  readonly originals = editionRefs()
  readonly stock = stock
  readonly studies = studies
  readonly scores = scores
  pool() {
    return this.state.auto ? [...this.state.items, ...automaticStock] : []
  }
  private stored = new Map<string, Asset>()
  private listeners = new Set<() => void>()
  private cancelled = false
  private opening?: Promise<void>
  state: BankState = { items: [], loaded: false, error: false, auto: autoEnabled() }
  subscribe = (notify: () => void) => {
    this.listeners.add(notify)
    return () => {
      this.listeners.delete(notify)
    }
  }
  snapshot = () => this.state
  private update(patch: Partial<BankState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn())
  }
  load() {
    return (this.opening ??= (async () => {
      try {
        for (const item of await listFiles()) {
          this.stored.set(item.id, item)
          if (item.type === 'sample') indexSample(item)
        }
        this.update({ items: [...this.stored.values()], loaded: true })
      } catch {
        this.update({ loaded: true, error: true })
      }
    })())
  }
  toggle(value: boolean) {
    this.update({ auto: value })
    try {
      localStorage.setItem('astraman.bank.auto', value ? 'on' : 'off')
    } catch {
      /* session only */
    }
  }
  cancel() {
    this.cancelled = true
  }
  dismiss() {
    if (!this.state.progress?.running) this.update({ progress: undefined })
  }
  async importFiles(files: File[], referencesOnly = false) {
    if (!files.length || this.state.progress?.running) return
    this.cancelled = false
    const report: ImportReport = {
      running: true,
      total: files.length,
      scanned: 0,
      samples: 0,
      references: 0,
      duplicate: 0,
      failed: 0,
      skipped: 0,
      oversized: 0,
      cancelled: false,
      storage: false,
      current: '',
      issues: [],
    }
    this.update({ progress: { ...report } })
    await this.load()
    let inspect: ReturnType<typeof inspector> | undefined
    let published = performance.now()
    const publish = () =>
      this.update({
        progress: { ...report, issues: [...report.issues] },
        items: [...this.stored.values()],
      })
    try {
      // Directory enumeration order differs across browsers. Prefer a
      // richly labelled copy before deduplication (e.g. Kick/E1 vs Copy).
      const sorted = files
        .map((file) => {
          const path = file.webkitRelativePath || file.name
          const priority =
            Number(!!namedRole(path)) + Number(!!namedPitch(file.name)) + Number(!!namedTempo(path))
          return { file, path, priority }
        })
        .sort((a, b) => b.priority - a.priority || a.path.localeCompare(b.path))
      for (const { file, path } of sorted) {
        if (this.cancelled) {
          report.cancelled = true
          break
        }
        const kind = fileKind(path)
        report.current = file.name
        let saving = false
        try {
          if (!kind) {
            report.skipped++
            continue
          }
          if (file.size > (kind === 'audio' ? maxBytes : 131072)) {
            report.oversized++
            if (report.issues.length < 10) report.issues.push({ name: file.name, why: 'large' })
            continue
          }
          const bytes = await file.arrayBuffer()
          const hash = await fingerprint(bytes)
          // A short clip can serve as both an instrument and a reference.
          const id = referencesOnly && kind === 'audio' ? 'ref_' + hash : hash
          const prior = this.stored.get(id)
          const upgrade = kind === 'code' && prior?.type === 'code' && !prior.storedCode
          if ((prior && !upgrade) || (referencesOnly && this.stored.get(hash)?.type === 'audio')) {
            report.duplicate++
            continue
          }
          let item: Asset | undefined
          if (kind === 'audio') {
            inspect ??= inspector()
            item = audioItem(path, id, file.size, await inspect.read(bytes, path, referencesOnly))
            if (item.type === 'audio' && this.stored.has('ref_' + hash)) {
              report.duplicate++
              continue
            }
          } else {
            const { inspectReference } = await import('./import-score.ts')
            item = inspectReference(path, id, bytes)
            if (!item) {
              report.skipped++
              continue
            }
          }
          saving = true
          await saveItem(item, bytes)
          this.stored.set(id, item)
          if (item.type === 'sample') {
            indexSample(item)
            report.samples++
          } else report.references++
        } catch {
          if (report.issues.length < 10)
            report.issues.push({ name: file.name, why: saving ? 'storage' : 'format' })
          if (saving) {
            report.storage = true
            break
          }
          report.failed++
        } finally {
          report.scanned++
          if (performance.now() - published > 115) {
            publish()
            await new Promise((resolve) => setTimeout(resolve, 0))
            published = performance.now()
          }
        }
      }
    } finally {
      inspect?.close()
      report.running = false
      report.current = ''
      publish()
    }
    return report
  }
  async change(item: Sample, audio: Analysis) {
    if (!this.stored.has(item.id) || this.state.progress?.running) return false
    const next = { ...item, audio }
    try {
      await saveItem(next)
      this.stored.set(next.id, next)
      indexSample(next)
      this.update({ items: [...this.stored.values()] })
      return true
    } catch {
      this.update({ error: true })
      return false
    }
  }
  async remove(ids: string[]) {
    if (this.state.progress?.running) return false
    ids = ids.filter((id) => this.stored.has(id))
    if (!ids.length) return false
    try {
      await forgetItems(ids)
      for (const id of ids) {
        this.stored.delete(id)
        removeSample(id)
      }
      this.update({ items: [...this.stored.values()] })
      return true
    } catch {
      this.update({ error: true })
      return false
    }
  }
}
export const bank = new SoundBank()
