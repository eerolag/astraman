import { analyzeAudio } from './analysis.ts'
self.onmessage = (
  event: MessageEvent<{
    path: string
    left: Float32Array
    right: Float32Array
    seconds: number
    reference: boolean
  }>,
) => {
  const { path, left, right, seconds, reference } = event.data
  try {
    self.postMessage(analyzeAudio(path, left, right, seconds, reference))
  } catch {
    self.postMessage(null)
  }
}
