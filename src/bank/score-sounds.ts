import type { Wave } from '../music/score.ts'
import type { SourcePart, ScoreMap } from './score-map.ts'

// Read a known Strudel sound, then choose the closest dry sound in this studio.
// The second expression is used for Finnish and English questions. Keep spoken
// names in this fixed vocabulary even when analysing a private file.
type Voice = {
  source: RegExp
  query: RegExp
  names: [string, string]
  wave: Wave
}
function voice(source: RegExp, query: RegExp, en: string, fi: string, wave: Wave): Voice {
  return { source, query, names: [en, fi], wave }
}
const voices = [
  voice(
    /acoustic_bass|upright/,
    /upright|kontrabass|double bass/,
    'Upright bass',
    'Kontrabasso',
    'upright',
  ),
  voice(
    /fretless|electric_bass/,
    /electric bass|sähköbass|fretless|nauhaton basso/,
    'Electric bass',
    'Sähköbasso',
    'rubber',
  ),
  voice(
    /epiano|electric_piano/,
    /epiano|electric piano|sähköpian/,
    'Electric piano',
    'Sähköpiano',
    'epiano',
  ),
  voice(/piano/, /\bpiano/, 'Piano', 'Piano', 'piano'),
  voice(/kalimba/, /kalimb/, 'Kalimba', 'Kalimba', 'kalimba'),
  voice(/reed_organ/, /reed organ|\bharmoni(?:n|sta|ssa)?\b/, 'Reed organ', 'Harmoni', 'reed'),
  voice(/organ/, /\borgan|\b(?:urut|urku|urui)/, 'Organ', 'Urut', 'organ'),
  voice(/sax/, /saksofon|(?:tenor|alto|bari)?sax/, 'Saxophone', 'Saksofoni', 'reed__brass'),
  voice(/shanai|reed/, /shanai|reed\b/, 'Reeds', 'Lehdykkäsoitin', 'reed'),
  voice(/trumpet|brass|trombone/, /brass|trump|pasuun|torv/, 'Brass', 'Vaskipuhaltimet', 'brass'),
  voice(/choir|aah|voice/, /choir|kuoro|lauluää/, 'Choir', 'Kuoro', 'choir'),
  voice(/marimba|woodblock/, /marimb|woodblock/, 'Mallets', 'Malletit', 'marimba'),
  voice(/vibraphone|vibes/, /vibra[pf]|vibes/, 'Vibraphone', 'Vibrafoni', 'vibes'),
  voice(/flute|ocarina|calliope/, /flute|huilu(?!ää)|calliope|ocarina/, 'Flute', 'Huilu', 'flute'),
  voice(/fiddle|violin/, /fiddle|violin|viulu/, 'Violin', 'Viulu', 'strings_shine'),
  voice(/cello|strings/, /cello|strings|sello|jousi|jouset/, 'Strings', 'Jouset', 'strings'),
  voice(/steel_?drum|steel_?pan/, /steel ?pan|steel ?drum|teräsrum/, 'Steel pan', 'Teräsrumpu', 'steel'),
  voice(/banjo/, /banjo/, 'Banjo', 'Banjo', 'koto_snap__nylon'),
  voice(/mandolin/, /mandoli/, 'Mandolin', 'Mandoliini', 'koto_shine__nylon'),
  voice(
    /guitar_steel|steel_guitar/,
    /steel[- ]string|teräskieli|teräskielis/,
    'Steel-string guitar',
    'Teräskielinen kitara',
    'nylon_shine__koto',
  ),
  voice(/guitar_nylon|guitar_jazz/, /nylon|jazz[- ]?(?:guitar|kitara)/, 'Guitar', 'Kitara', 'nylon'),
  voice(
    /guitar_muted/,
    /muted guitar|dempattu kitara|vaimennettu kitara/,
    'Muted guitar',
    'Vaimennettu kitara',
    'nylon_snap__clav',
  ),
  voice(/harmonics/, /harmonics|huiluään/, 'Harmonics', 'Huiluäänet', 'bell'),
  voice(/guitar/, /guitar|kitar/, 'Guitar', 'Kitara', 'nylon__epiano'),
  voice(/dulcimer/, /dulcimer|sitra/, 'Zither', 'Sitra', 'koto'),
  voice(/lead_5/, /charang/, 'Pulse lead', 'Pulssisyna', 'solo'),
  voice(/supersaw/, /super[- ]?(?:saw|sah)/, 'Supersaw', 'Supersaha', 'supersaw'),
]
export function sourceVoice(sounds: string[]) {
  const raw = sounds.join(' ').toLowerCase()
  return voices.find((v) => v.source.test(raw))
}
export function askedVoice(text: string) {
  return voices.find((v) => v.query.test(text))
}
export function matchesVoice(p: SourcePart, v: Voice) {
  return p.sounds.some((sound) => v.source.test(sound.toLowerCase()))
}
// The same instrument can be instantiated in several differently processed
// layers. Merge only adjacent ranges where at least one of those layers plays.
export function activeSpans(score: ScoreMap, indices: number[], minimum = 1) {
  const spans: [number, number][] = []
  let at = 1
  for (const s of score.passages) {
    const end = at + s.bars - 1
    if (indices.filter((i) => s.levels[i] > 0).length >= minimum) {
      const last = spans.at(-1)
      if (last && last[1] === at - 1) last[1] = end
      else spans.push([at, end])
    }
    at = end + 1
  }
  return spans
}
export function displaySpans(spans: [number, number][]) {
  return spans.map(([a, b]) => (a === b ? String(a) : a + '–' + b)).join(', ')
}
