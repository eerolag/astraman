import { names } from './music/score.ts'
import type { Track } from './music/score.ts'
import { labels } from './music/form.ts'
import type { Kind, Section } from './music/form.ts'
export type Language = 'en' | 'fi'
export const textFor = (lang: Language) => (en: string, fi: string) => (lang === 'fi' ? fi : en)
export function preferredLanguage(): Language {
  try {
    return localStorage.getItem('astraman.language') === 'fi' ? 'fi' : 'en'
  } catch {
    return 'en'
  }
}
export const defaultTitle = (lang: Language) => textFor(lang)('Night Flight', 'Yökiito')
const enNames: Record<Track, string> = {
  kick: 'Kick',
  snare: 'Snare',
  hats: 'Hi-hat',
  bass: 'Bass',
  pad: 'Chords',
  lead: 'Lead',
}
export const trackName = (id: Track, lang: Language) => (lang === 'fi' ? names[id] : enNames[id])
export const sectionName = (kind: Kind, lang: Language) =>
  lang === 'fi' ? labels[kind] : kind[0].toUpperCase() + kind.slice(1)
export const sectionList = (sections: Section[], lang: Language) =>
  sections.map((s) => sectionName(s.kind, lang) + ' ' + s.bars).join(' → ')
export function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}
export function localError(message: string, lang: Language) {
  if (lang === 'fi') return message
  const prefix = message.match(/^Rivi (\d+)\. /)
  const detail = prefix ? message.slice(prefix[0].length) : message
  const messages: [RegExp, string][] = [
    [/OpenAI-yhteys on suljettu/, 'OpenAI is disconnected. Connect from Settings.'],
    [/Pyyntö oli liian pitkä/, 'Message too long. Try a shorter request.'],
    [
      /Musiikkimalli ei vastannut/,
      'Music model unavailable. Keep playing or switch models before the next call.',
    ],
    [
      /Soittimen tietoja ei/,
      'GPT-Live could not sync the latest instrument changes. You can keep playing.',
    ],
    [/Musiikkimallin vastaus/, 'The music model stopped early. Try a shorter edit.'],
    [/OPENAI|OpenAI-avain puuttuu/, 'Add your OpenAI key in Settings or use Local mode.'],
    [/OpenAI-avain ei kelvannut/, 'OpenAI did not accept the key. Check it in Settings.'],
    [/OpenAI-projekti ei saanut/, 'Check whether your OpenAI project has access to this model.'],
    [/käyttöraja/, 'OpenAI quota reached. You can continue in Local mode.'],
    [/Liian monta/, 'Too many requests. Please try again in a moment.'],
    [/GPT-yhteys/, 'Couldn’t reach OpenAI. You can continue in Local mode.'],
    [/Mikrofonin käyttö/, 'Microphone access was denied. You can keep typing.'],
    [/Mikrofonia ei/, 'No microphone found.'],
    [/Mikrofoni on/, 'Microphone off. GPT-Live did not confirm the end of the call.'],
    [/Viiden minuutin/, 'The five-minute call has ended. Start a new call to continue.'],
    [/Puheyhteyden avaus/, 'The call took too long to start.'],
    [/Puheyhteys katkesi|Puheyhteys sulkeutui/, 'The voice connection closed.'],
    [/Puheyhteys ei/, 'Could not start the call. Check your connection and microphone.'],
    [/Selain ei tue/, 'Voice calls are unavailable in this browser.'],
    [/Puheyhteyden viestiä|GPT-Live ei/, 'GPT-Live could not process that turn. Try a shorter request.'],
    [/Säilytin viimeisimmän/, 'I kept your latest edit.'],
    [/En saanut/, 'I kept the previous pattern because this edit was invalid.'],
    [/Puheääntä ei/, 'Speech is unavailable in this browser.'],
    [/Äänitehoste ei/, 'Using browser speech without effects. It won’t be included in the recording.'],
    [/1–156/, 'Use 1–156 characters per pattern.'],
    [/4 000/, 'The score can be up to 4,000 characters.'],
    [/neljä sisäkkäistä/, 'Use up to four levels of nesting.'],
    [/ryhmät|sulkeet/, 'Check the brackets and groups.'],
    [/toistossa/, 'Use a repeat count from 1 to 32, e.g. hh*8.'],
    [/ainakin yksi ääni/, 'Include at least one sound and at most 96 steps.'],
    [/Tämän raidan/, 'Use the drum sounds listed for this track.'],
    [/soittoääneksi/, 'Choose a sound from Mixer → Instruments, such as epiano.'],
    [/tempo vain/, 'Specify the tempo just once.'],
    [/tempo väliltä/, 'Set the tempo between 50 and 200 BPM.'],
    [/gain-,/, 'Use a number between 0 and 1 for gain, room, delay, acidenv and duck.'],
    [/Ducking sopii/, 'Use duck on bass, pad or lead.'],
    [/rajataajuus/, 'The filter cutoff range is 80–18,000 Hz.'],
    [/raidan nimeä/, 'Use a track label and s or note, e.g. kick: s("bd*4").'],
    [/Sama raita/, 'A track can only appear once.'],
    [/Käytä tällä raidalla|Rumpuraita/, 'Use s for drum sounds and note for pitches.'],
    [/Tuntematon tehoste/, 'Use gain, room, delay, duck, acidenv or lpf.'],
    [/slider-arvo/, 'Check the slider value, limits and step.'],
    [/yksi visualisointi/, 'Choose one visual per track.'],
    [/tehoste vain kerran/, 'Specify an effect only once.'],
    [/ainakin yksi raita/, 'Include at least one track. Use Space to stop.'],
    [/Sävelen/, 'Use note names from c1 to b6, e.g. f#4.'],
    [/128 tahtia|sovitukseen|osan nimi/, 'Use 1–12 sections and up to 128 bars in total.'],
    [/tempo on yhteinen/, 'All sections share one tempo.'],
  ]
  return (
    (prefix ? 'Line ' + prefix[1] + '. ' : '') +
    (messages.find(([pattern]) => pattern.test(detail))?.[1] ||
      'Check the pattern, note names and brackets.')
  )
}
