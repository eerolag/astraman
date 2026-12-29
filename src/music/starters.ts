import { copy, part, startSong, type Song } from './score.ts'
import { textFor, type Language } from '../i18n.ts'

// A starter is just the count-in for a jam. Keep the dormant parts available
// to the mixer and arranger without sounding any pitched instrument or bus FX.
export const beats = [
  [120, 'bd*4'],
  [112, 'bd ~ bd ~', 'snare', '~ cp ~ cp'],
  [124, 'bd*4', 'hats', '[~ hh]*4'],
  [98, 'bd ~ [~ bd] ~', 'snare', '~ sd ~ sd'],
  [116, 'bd*4', 'snare', '~ cp ~ cp'],
  [122, 'bd ~ bd [~ bd]', 'hats', 'hh*4'],
  [108, 'bd ~ ~ bd ~ ~ bd ~', 'snare', '~ rim ~ rim'],
  [128, 'bd*4', 'hats', '~ hh ~ hh'],
  [102, 'bd ~ [bd bd] ~', 'snare', '~ ~ cp ~'],
  [118, 'bd ~ bd ~', 'hats', '[~ hh]*4'],
  [126, 'bd bd ~ bd', 'snare', '~ cp ~ cp'],
  [114, 'bd ~ bd ~'],
] as const

export function starter(index: number): Song {
  const [bpm, kick, id, pattern] = beats[index]
  const song = copy(startSong)
  song.bpm = bpm
  song.parts.kick = part(kick, 0.86)
  song.parts.snare.enabled = song.parts.hats.enabled = false
  if (id) song.parts[id] = part(pattern, id === 'hats' ? 0.36 : 0.52)
  return song
}

// Uniformly sample all options except the one that just played, without a
// rejection loop (also safe for deterministic random sources in tests).
export function nextBeat(previous = -1, random = Math.random) {
  const except = previous >= 0 && previous < beats.length
  const n = Math.floor(random() * (beats.length - Number(except)))
  return except && n >= previous ? n + 1 : n
}

export function countIn(song: Song, language: Language) {
  const t = textFor(language)
  const { hats, snare, kick } = song.parts
  const intro =
    kick.pattern === 'bd*4'
      ? t('Four kicks to the bar', 'Neljä potkua tahtiin')
      : kick.pattern === 'bd ~ bd ~'
        ? t('A kick on one and three', 'Bassorumpu ykköselle ja kolmoselle')
        : t('A broken kick pattern', 'Rikkonainen bassorumpukomppi')
  const answer = hats.enabled
    ? hats.pattern === '[~ hh]*4'
      ? t(' with an offbeat hi-hat', ' ja hi-hat väli-iskuille')
      : t(' with a light hi-hat', ' ja kevyt hi-hat')
    : snare.enabled
      ? snare.pattern.includes('rim')
        ? t(' with a rim click', ' ja kantti-isku')
        : snare.pattern.includes('cp')
          ? t(' with a handclap', ' ja taputus')
          : t(' with a snare backbeat', ' ja virveli kakkoselle ja neloselle')
      : ''
  return intro + answer + ' · ' + song.bpm + ' BPM.'
}
