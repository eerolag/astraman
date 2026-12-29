import { useEffect, useRef } from 'react'
import { session } from './shared.tsx'

// Draw only the audition tap, never the main mix or the microphone.
// Time moves right, frequency rises vertically on a logarithmic scale.
export function Spectrum({ node }: { node: AnalyserNode }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const { height, width } = canvas
    const magnitudes = new Uint8Array(node.frequencyBinCount)
    const start = performance.now()
    const levels = [
      '#17161f',
      '#2a2139',
      '#472f65',
      '#694478',
      '#a75b78',
      '#dd7164',
      '#f69965',
      '#ffc58d',
      '#ffe8d1',
    ]
    ctx.fillStyle = levels[0]
    ctx.fillRect(0, 0, width, height)
    const bins = Array.from({ length: height + 1 }, (_, i) =>
      Math.min(
        magnitudes.length - 1,
        Math.floor((36 * 300 ** (i / height) * node.fftSize) / node.context.sampleRate),
      ),
    )
    let last = 0,
      id = 0
    function paint(time: number) {
      if (!ctx) return
      const x = Math.min(width, Math.floor(((time - start) * width) / 1800))
      if (x > last) {
        node.getByteFrequencyData(magnitudes)
        for (let row = 0; row < height; row++) {
          let v = 0
          for (let b = bins[row]; b <= bins[row + 1]; b++) v = Math.max(v, magnitudes[b])
          ctx.fillStyle = levels[Math.floor((v / 256) * levels.length)]
          ctx.fillRect(last, height - row - 1, x - last, 1)
        }
        last = x
      }
      if (x < width) id = requestAnimationFrame(paint)
    }
    id = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(id)
  }, [node])
  const title = session.t(
    'Preview spectrogram. Time runs to the right, high notes appear above low notes.',
    'Näytteen spektrogrammi. Aika kulkee oikealle ja korkeat taajuudet näkyvät ylhäällä.',
  )
  return (
    <canvas
      className="spectrogram"
      role="img"
      aria-label={title}
      title={title}
      ref={ref}
      width={176}
      height={72}
    />
  )
}
