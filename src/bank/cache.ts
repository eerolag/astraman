import { factory } from './stock.ts'
import { recordingFor } from './articulations.ts'
import type { Sample } from './references.ts'
import { decode } from './pcm.ts'
import { readSound } from './store.ts'
import { tracks, frequency, isNote, type Song } from '../music/score.ts'

type Clip = { item: Sample; buffer: AudioBuffer }
const index = new Map<string, Sample>()
const ready = new Map<string, Clip>()
const loading = new Map<string, Promise<Clip | undefined>>()
let active = new Set<string>()
let decoder: OfflineAudioContext | undefined
export function indexSample(item: Sample) {
  index.set(item.id, item)
  const clip = ready.get(item.id)
  if (clip) clip.item = item
}
export function removeSample(id: string) {
  index.delete(id)
  ready.delete(id)
}
export function sampleInfo(id?: string | null) {
  return id ? (index.get(id) ?? factory.get(id)) : undefined
}
export function clipFor(id?: string | null) {
  return id ? ready.get(id) : undefined
}
function remember(id: string, clip: Clip) {
  ready.delete(id)
  ready.set(id, clip)
  // 64 MiB unlocked LRU, plus the active performance. Loading a new folder
  // must never evict a voice that is about to be played.
  let bytes = 0
  for (const [key, value] of [...ready].reverse()) {
    if (active.has(key)) continue
    bytes += value.buffer.length * value.buffer.numberOfChannels * 4
    if (bytes > 64 * 1024 * 1024) ready.delete(key)
  }
  return clip
}
export async function warm(id: string): Promise<Clip | undefined> {
  const found = ready.get(id)
  if (found) return remember(id, found)
  if (loading.has(id)) return loading.get(id)
  if (!sampleInfo(id) || typeof OfflineAudioContext === 'undefined') return
  const load = (async () => {
    const bytes =
      factory.has(id) && !index.has(id)
        ? await fetch('/banks/' + id + '.flac').then((r) => (r.ok ? r.arrayBuffer() : undefined))
        : await readSound(id)
    if (!bytes) return
    decoder ??= new OfflineAudioContext(2, 1, 48000)
    const buffer = await decode(decoder, bytes)
    const item = sampleInfo(id)
    if (item) return remember(id, { item, buffer })
  })()
    .catch(() => undefined)
    .finally(() => {
      loading.delete(id)
    })
  loading.set(id, load)
  return load
}
export function idsIn(bars: Song[]) {
  const ids = new Set<string>()
  for (const song of bars)
    for (const track of tracks) {
      const part = song.parts[track]
      if (!part.enabled || !part.sample) continue
      ids.add(part.sample)
      if (!factory.has(part.sample)) continue
      // Include every alternative in Mini notation, even those occurring
      // only on later cycles. Use the same resolver for playback and export.
      for (const token of part.pattern.match(/[a-z][#a-z0-9]*/gi) ?? []) {
        ids.add(recordingFor(part.sample, part.pattern, token, isNote(track) ? frequency(token) : 0))
      }
    }
  return ids
}
export function prepare(bars: Song[], pin = true) {
  const ids = idsIn(bars)
  if (pin) active = ids
  return Promise.all([...ids].map(warm))
}
