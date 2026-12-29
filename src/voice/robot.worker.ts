import createRobot from './vendor/robot.mjs'
import type { Language } from '../i18n.ts'

self.onmessage = async (event: MessageEvent<{ text: string; language: Language }>) => {
  try {
    const robot = await createRobot()
    const { text, language } = event.data
    // Strip control characters, including eSpeak's embedded command prefix.
    const input = new TextEncoder().encode(text.slice(0, 500).replace(/[\u0000-\u001f]/g, ' ') + '\0')
    if (input.length > 2048) throw Error()
    robot.HEAPU8.set(input, robot._text_buffer())
    const length = robot._speak(language === 'fi' ? 1 : 0)
    if (length <= 0) throw Error()
    const start = robot._sample_buffer() / 2
    const frames = robot.HEAP16.slice(start, start + length)
    self.postMessage(frames, { transfer: [frames.buffer] })
  } catch {
    self.postMessage(null)
  }
}
