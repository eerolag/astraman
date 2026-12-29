export default function createRobot(): Promise<{
  HEAPU8: Uint8Array
  HEAP16: Int16Array
  _text_buffer(): number
  _sample_buffer(): number
  _speak(finnish: number): number
}>
