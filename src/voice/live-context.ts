import type { InstrumentState } from './live.ts'

// Live limits each append to 500 tokens, including the prefix. A UTF-8 byte
// budget is a conservative upper bound that needs no tokenizer in the browser.
// encodeInto stops before a partial Unicode code point.
const encoder = new TextEncoder()
function fragments(json: string, prefix: (part: number, total: number) => string) {
  const buffer = new Uint8Array(370)
  const parts: string[] = []
  for (let start = 0; start < json.length;) {
    const { read } = encoder.encodeInto(json.slice(start), buffer)
    parts.push(json.slice(start, start + read))
    start += read
  }
  return parts.map((part, i) => prefix(i + 1, parts.length) + '\n' + part)
}

export function instrumentMessages(previous: InstrumentState | undefined, next: InstrumentState) {
  const patch: Record<string, unknown> = {}
  for (const key of Object.keys({ ...previous, ...next }) as (keyof InstrumentState)[]) {
    if (JSON.stringify(previous?.[key]) !== JSON.stringify(next[key])) {
      patch[key] = next[key] ?? null
    }
  }
  if (!Object.keys(patch).length) return []
  return fragments(
    JSON.stringify(patch),
    (i, n) =>
      `Instrument data only, part ${i}/${n}. Join all parts, then replace these fields. Null clears a field.`,
  )
}

export function typedMessages(text: string) {
  return fragments(JSON.stringify(text), (i, n) =>
    i < n
      ? `Typed user message, part ${i}/${n}. Wait for the final part. Do not speak or act yet.`
      : `Typed user message, part ${i}/${n}. Read all parts as one turn. Reply aloud. Delegate instrument edits before confirming.`,
  )
}
