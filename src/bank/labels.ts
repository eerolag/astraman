import type { Asset } from './references.ts'

// These are display and search terms. Derive them from measurements so
// correcting a role or changing the UI language never changes the audio.
type Label = readonly [en: string, fi: string]
const cache = new WeakMap<Asset, Label[]>()
export function character(item: Asset) {
  const prior = cache.get(item)
  if (prior) return prior
  const labels: Label[] = []
  const a = item.audio
  if (a) {
    if (a.centroidHz >= 3000) labels.push(['bright', 'kirkas'])
    else if (a.centroidHz < 850) labels.push(['dark', 'tumma'])
    else if (a.centroidHz < 1650) labels.push(['warm', 'lämmin'])
    if (a.lowPct >= 45) labels.push(['bass-heavy', 'bassovoittoinen'])
    if (a.sidePct >= 12) labels.push(['wide stereo', 'leveä stereo'])
    else if (a.sidePct < 1) labels.push(['mono', 'mono'])
    if (a.kind === 'shot') {
      if (a.attackMs >= 88) labels.push(['soft attack', 'pehmeä aluke'])
      else if (a.attackMs <= 20 && a.durationMs < 900) labels.push(['punchy', 'napakka'])
      if (a.durationMs <= 480) labels.push(['short', 'lyhyt'])
      else if (a.durationMs >= 1800) labels.push(['sustained', 'pitkä'])
    } else {
      if (a.speed >= 4) labels.push(['busy', 'tiheä'])
      else if (a.speed > 0 && a.speed < 2) labels.push(['sparse', 'harva'])
      if (a.contrast) labels.push(['dynamic', 'vaihteleva'])
    }
  }
  if (item.type !== 'sample') {
    const profile = item.profile
    if (profile?.kind === 'dance') {
      labels.push([profile.meter, profile.meter])
      if (/^[69]/.test(profile.meter)) labels.push(['compound metre', 'kolmijakoinen syke'])
      if (profile.offPulse >= 45) labels.push(['offbeats', 'väli-iskut'])
      if (profile.short >= 75) labels.push(['short notes', 'lyhyet sävelet'])
      if (profile.variation > 30) labels.push(['varied rhythm', 'vaihteleva rytmi'])
    } else if (profile?.kind === 'texture') {
      labels.push(
        profile.centroidHz < 1450
          ? ['warm', 'lämmin']
          : profile.centroidHz > 2450
            ? ['bright', 'kirkas']
            : ['balanced tone', 'tasainen sävy'],
      )
      if (profile.variation > 48) labels.push(['dynamic', 'vaihteleva'])
      if (profile.spreadHz > 950) labels.push(['shifting tone', 'elävä sävy'])
    }
    const idea = item.idea
    if (idea?.kick === 'straight') labels.push(['four on the floor', 'suora komppi'])
    if (idea?.kick === 'broken') labels.push(['broken beat', 'rikottu komppi'])
    if (idea?.chords === 'held') labels.push(['sustained chords', 'pitkät soinnut'])
    if (idea?.chords === 'stabs') labels.push(['chord stabs', 'lyhyet soinnut'])
    if (idea?.breakBeforeDrop) labels.push(['break and drop', 'breikki ja droppi'])
    if (item.fx.includes('room')) labels.push(['reverb', 'tilakaiku'])
    if (item.fx.includes('delay')) labels.push(['echo', 'kaiku'])
  }
  cache.set(item, labels)
  return labels
}
