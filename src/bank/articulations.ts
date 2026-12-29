import { factory, stock } from './stock.ts'
import type { Sample } from './references.ts'

// Match recordings within one credited instrument and playing technique.
// Treat user recordings as individual sounds, even with similar filenames.
const pitched = new Map<string, Sample[]>()
const zones = new Map<string, Sample[]>()
const kitNames: Record<string, Record<string, RegExp>> = {
  tr808: {
    cp: /^808 Clap/,
    sd: /^808 Snare 2525/,
    rim: /^808 Rim/,
    lt: /^808 Low tom 25/,
    mt: /^808 Mid tom 25/,
    ht: /^808 High tom 25/,
    cb: /^808 Cowbell/,
    hh: /^808 Closed hat/,
    oh: /^808 Open hat 50/,
    sh: /^808 Maraca/,
    cr: /^808 Crash 2525/,
  },
  vcsl: {
    cp: /^Clap 05/,
    sd: /^Snare modern 26/,
    rim: /^Snare rim 04/,
    lt: /^Tom2 mallet 01/,
    mt: /^Tom stick 03/,
    ht: /^Tom stick 05/,
    cb: /^Cowbell 02/,
    hh: /^Hi-hat 05/,
    oh: /^Hi-hat 13/,
    sh: /^Shaker small 02/,
    tb: /^Tambourine 02/,
  },
}
const kits = new Map<string, Map<string, string>>()
const aliases: Record<string, string> = { sn: 'sd', clap: 'cp', ch: 'hh', shaker: 'sh' }
export function drumKey(item: Sample) {
  if (!item.pack || !kitNames[item.pack] || item.audio.root) return
  const name = item.name.replace(/^808 /, '')
  if (/^(?:Rim|Snare rim)/.test(name)) return 'rim'
  if (/^Snare/.test(name)) return 'sd'
  if (/^Clap/.test(name)) return 'cp'
  if (/^(?:Open hat|Hi-hat 13)/.test(name)) return 'oh'
  if (/^(?:Closed hat|Hi-hat)/.test(name)) return 'hh'
  if (/^(?:Maraca|Cabasa|Shaker)/.test(name)) return 'sh'
  if (/^Tambourine/.test(name)) return 'tb'
  if (/^Crash/.test(name)) return 'cr'
  if (/^Cowbell/.test(name)) return 'cb'
  if (/^Low tom/.test(name)) return 'lt'
  if (/^Mid tom/.test(name)) return 'mt'
  if (/^High tom/.test(name)) return 'ht'
}

for (const item of stock) {
  if (item.audio.root) {
    const name = item.pack + '/' + item.name.replace(/ [A-G][#b]?\d$/, '')
    const group = pitched.get(name) ?? []
    group.push(item)
    pitched.set(name, group)
    zones.set(item.id, group)
  }
}
for (const [name, keys] of Object.entries(kitNames)) {
  const kit = new Map<string, string>()
  for (const [key, re] of Object.entries(keys)) {
    const item = stock.find((s) => s.pack === name && re.test(s.name))
    if (item) kit.set(key, item.id)
  }
  kits.set(name, kit)
}

export function drumTokens(pattern: string) {
  return new Set((pattern.match(/[a-z]+/gi) ?? []).map((t) => aliases[t] ?? t))
}
// With only one token, the musician's exact sample choice always wins.
// Split a mixed pattern only if it includes the selected instrument.
export function recordingFor(id: string, pattern: string, sound: string, hz: number) {
  const item = factory.get(id)
  if (!item?.pack) return id
  if (hz && item.audio.root) {
    const group = zones.get(id)
    if (!group || group.length < 2) return id
    let best = item
    let distance = Math.abs(Math.log2(hz / item.audio.root))
    for (const entry of group) {
      const offset = Math.abs(Math.log2(hz / entry.audio.root))
      if (offset < distance) {
        best = entry
        distance = offset
      }
    }
    return best.id
  }
  const key = drumKey(item)
  const target = aliases[sound] ?? sound
  if (!key || key === target || !drumTokens(pattern).has(key)) return id
  return kits.get(item.pack)?.get(target) ?? id
}
