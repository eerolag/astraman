// The same built-in names work in both Realtime narration and Live calls.
export const openAIVoices = [
  'marin',
  'cedar',
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'sage',
  'shimmer',
  'verse',
] as const
export type OpenAIVoice = (typeof openAIVoices)[number]
export type Speaker = 'robot' | OpenAIVoice
export function voiceName(voice: OpenAIVoice) {
  return voice[0].toUpperCase() + voice.slice(1)
}
export function preferredAudio() {
  const defaults = { speaker: 'robot' as Speaker, callVoice: 'cedar' as OpenAIVoice, speechVolume: 0.8 }
  try {
    const speaker = localStorage.getItem('astraman.speaker')
    const callVoice = localStorage.getItem('astraman.callVoice')
    const volume = localStorage.getItem('astraman.speechVolume')
    return {
      speaker: openAIVoices.find((v) => v === speaker) ?? defaults.speaker,
      callVoice: openAIVoices.find((v) => v === callVoice) ?? defaults.callVoice,
      speechVolume:
        volume?.trim() && Number(volume) >= 0 && Number(volume) <= 1
          ? Number(volume)
          : defaults.speechVolume,
    }
  } catch {
    return defaults
  }
}
