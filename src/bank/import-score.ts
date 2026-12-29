import { readScore } from './score-reader.ts'
import { fileInfo, readReference, type Reference } from './references.ts'
import { foundEffects } from './score-map.ts'

// Keep original bytes separately in IndexedDB. Public state holds features
// and line offsets, never a copy of the user's script or its comments.
export function inspectReference(path: string, id: string, bytes: ArrayBuffer): Reference | undefined {
  if (bytes.byteLength > 131072) return
  const source = new TextDecoder().decode(bytes)
  if (/\.md$/i.test(path) && !/^\s*\x60{3}(?:js|javascript|strudel)\s*$/im.test(source)) return
  const ref = readReference(path, id, source)
  if (ref?.version) return { ...ref, size: bytes.byteLength, storedCode: true }
  const score = readScore(source)
  if (!score) return ref ? { ...ref, size: bytes.byteLength, storedCode: true } : undefined
  const info = fileInfo(path, id, bytes.byteLength)
  return {
    ...ref,
    ...info,
    type: 'code',
    score,
    storedCode: true,
    bpm: score.tempo ?? ref?.bpm ?? 0,
    fx: foundEffects(score),
  }
}
