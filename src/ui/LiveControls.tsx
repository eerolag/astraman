import { useEffect, useRef, type PointerEvent } from 'react'
import { WaveSine, LockSimple } from '@phosphor-icons/react'
import { neutral, knobs, knobTitle, type Knob } from '../music/motion.ts'
import { clamp } from '../music/score.ts'
import { session, useStudio } from './shared.tsx'

export function Automation() {
  const { song } = useStudio(),
    t = session.t
  const fx = song.fx ?? neutral
  const label = fx.auto
    ? t('Freeze the current mix', 'Pysäytä säätimet tähän')
    : t('Let Astraman move all effects', 'Anna Astramanin ohjata kaikkia säätimiä')
  return (
    <button
      className="motionSwitch"
      aria-label={(fx.auto ? 'Auto' : t('Manual', 'Käsin')) + ' · ' + label}
      title={label}
      aria-pressed={fx.auto}
      onClick={() => session.moveMix(!fx.auto)}
    >
      <WaveSine size={17} weight="bold" />
      {fx.auto ? 'Auto' : t('Manual', 'Käsin')}
    </button>
  )
}
export function LiveControls() {
  const { language, song, playing } = useStudio()
  const t = session.t
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ key: Knob; x: number; y: number; initial: number; value: number } | null>(null)
  const fx = song.fx ?? neutral
  const held = fx.pins
  useEffect(() => {
    const list = Array.from(panel.current!.querySelectorAll<HTMLLabelElement>('.dial'))
    const update = () => {
      const values = playing ? session.engine.rack?.values() : undefined
      for (const [i, k] of knobs.entries()) {
        const val =
          drag.current?.key === k
            ? drag.current.value
            : !fx.auto || held.includes(k)
              ? fx[k]
              : (values?.[k] ?? fx[k])
        const pct = Math.max(0, Math.min(100, Math.round(val * 100)))
        const row = list[i]
        if (row.dataset.value === String(pct)) continue
        row.style.setProperty('--amount', String(pct))
        row.dataset.value = String(pct)
        row.querySelector('output')!.textContent = pct + '%'
        const input = row.querySelector('input')!
        input.value = String(pct)
        input.setAttribute('aria-valuetext', pct + ' %')
      }
    }
    update()
    if (playing) {
      const timer = window.setInterval(
        update,
        matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 50,
      )
      return () => clearInterval(timer)
    }
  }, [fx, playing, held, language])
  function move(e: PointerEvent<HTMLInputElement>) {
    const d = drag.current
    if (!d) return
    const factor = e.shiftKey ? 0.2 : 1
    d.value =
      clamp(Math.round(d.initial * 100 + factor * (e.clientX - d.x + d.y - e.clientY) * 0.85), 0, 100) /
      100
    const pins = held.includes(d.key) ? held : [...held, d.key]
    session.engine.mixNow({ ...fx, pins, [d.key]: d.value })
    const row = e.currentTarget.closest('label')!
    const pct = String(Math.round(d.value * 100))
    row.style.setProperty('--amount', pct)
    row.querySelector('output')!.textContent = pct + '%'
    row.dataset.value = pct
    e.currentTarget.value = pct
    e.currentTarget.setAttribute('aria-valuetext', pct + ' %')
  }
  function finish() {
    const d = drag.current
    if (!d) return
    drag.current = null
    if (d.value !== d.initial) session.setKnob(d.key, d.value)
  }
  return (
    <div className="knobs" ref={panel} role="group" aria-label={t('Live effects', 'Livetehosteet')}>
      {knobs.map((k) => {
        const locked = held.includes(k),
          title = knobTitle[k][language === 'fi' ? 1 : 0]
        const release = t('Release ', 'Vapauta ') + title.toLowerCase()
        return (
          <div key={k} className={'dialCell' + (locked ? ' pinned' : '')}>
            <label
              className="dial"
              title={
                title +
                ' · ' +
                t(
                  'Drag up or sideways. Double-click to release.',
                  'Vedä ylös tai sivulle. Kaksoisnapsautus vapauttaa.',
                )
              }
            >
              <span className="wheel" aria-hidden="true">
                <svg viewBox="0 0 42 42">
                  <path className="rim" d="M8.27 33.73a18 18 0 1 1 25.46 0" pathLength="100" />
                  <path className="arc" d="M8.27 33.73a18 18 0 1 1 25.46 0" pathLength="100" />
                </svg>
                <i />
              </span>
              <span className="dialText">
                <span>{title}</span>
                <output aria-hidden="true" aria-live="off">
                  {Math.round(fx[k] * 100)}%
                </output>
              </span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                defaultValue={Math.round(fx[k] * 100)}
                aria-label={title}
                aria-description={t(
                  'Manual changes hold this control. Press Delete to release.',
                  'Käsisäätö lukitsee arvon. Vapauta Delete-näppäimellä.',
                )}
                onPointerDown={(e) => {
                  if (e.button !== 0 || drag.current) return
                  e.preventDefault()
                  e.currentTarget.focus({ preventScroll: true })
                  e.currentTarget.setPointerCapture(e.pointerId)
                  const initial = e.currentTarget.valueAsNumber / 100
                  drag.current = { key: k, x: e.clientX, y: e.clientY, initial, value: initial }
                }}
                onPointerMove={move}
                onPointerUp={finish}
                onPointerCancel={finish}
                onLostPointerCapture={finish}
                onDoubleClick={() => session.releaseKnob(k)}
                onKeyDown={(e) => {
                  if (e.key === 'Delete' || e.key === 'Backspace') {
                    e.preventDefault()
                    session.releaseKnob(k)
                  }
                }}
                onChange={(e) => {
                  if (!drag.current) session.setKnob(k, e.currentTarget.valueAsNumber / 100)
                }}
              />
            </label>
            {locked && (
              <button
                className="release"
                onClick={() => session.releaseKnob(k)}
                aria-label={release}
                title={release}
              >
                <LockSimple weight="fill" size={12} />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
