import { sourceScores } from './score-data.ts'
import { foundEffects } from './score-map.ts'
import type { Reference } from './references.ts'
import type { ScoreMap, SourceRecord } from './score-map.ts'
import { readSound } from './store.ts'

export type ScoreReference = Reference & { score: ScoreMap }
export const scores: (ScoreReference & { record: SourceRecord })[] = sourceScores.map(
  ({ record, score }) => ({
    id: 'strudel-' + record.id,
    type: 'score',
    name: record.title,
    credit: record.artist,
    source: record.source,
    style: record.style,
    size: record.size,
    path: record.original,
    bpm: score.tempo ?? 0,
    fx: foundEffects(score),
    record,
    score,
  }),
)
export function hasScore(item: Reference): item is ScoreReference {
  return !!item.score
}
export async function readSource(item: Reference) {
  const builtIn = scores.find((s) => s.id === item.id)
  let bytes: ArrayBuffer | undefined
  if (builtIn) {
    const res = await fetch('/strudel/' + builtIn.record.file, {
      mode: 'same-origin',
      redirect: 'error',
    })
    if (!res.ok) throw Error('Source unavailable')
    bytes = await res.arrayBuffer()
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    if (Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== builtIn.record.sha256)
      throw Error('Source changed')
  } else if (item.type === 'code' && item.storedCode) bytes = await readSound(item.id)
  if (!bytes || bytes.byteLength > 131072) throw Error('Source unavailable')
  return bytes
}
