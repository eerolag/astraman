import { useEffect, useRef, useState } from 'react'
import {
  Play,
  Stop,
  SpeakerHigh,
  SpeakerX,
  Metronome,
  Minus,
  Plus,
  PencilSimple,
  Repeat,
  X,
} from '@phosphor-icons/react'
import { renderSongs } from '../music/engine.ts'
import { clamp } from '../music/score.ts'
import { useStudio, session, Range, IconButton } from './shared.tsx'
import type { Open } from './shared.tsx'
import { sectionAt } from '../music/form.ts'
import { sectionName, clock } from '../i18n.ts'

function Waveform() {
  const ref = useRef<HTMLCanvasElement>(null)
  const { song, playing } = useStudio()
  const wave = useRef<Float32Array[]>([])
  useEffect(() => {
    let canceled = false
    const timer = setTimeout(async () => {
      try {
        const { channels, rate } = await renderSongs([song, song, song, song], true, 24000)
        if (canceled) return
        const n = (240 / song.bpm) * rate
        wave.current = [0, 1, 2, 3].map((i) =>
          channels[0].slice(Math.round(i * n), Math.round((i + 1) * n)),
        )
        ref.current?.dispatchEvent(new Event('redraw'))
      } catch {
        /* Playback and keyboard transport stay available without a preview. */
      }
    }, 100)
    return () => {
      canceled = true
      clearTimeout(timer)
    }
  }, [song])
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext('2d')!
    let request = 0,
      lastPaint = -100
    const draw = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      const scale = window.devicePixelRatio || 1
      if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
        canvas.width = Math.round(w * scale)
        canvas.height = Math.round(h * scale)
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const pos = session.engine.position()
      const samples = wave.current[pos.bar % 4]
      const count = Math.floor(w / 4),
        space = w / count
      for (let i = 0; i < count; i++) {
        let peak = 0
        if (samples) {
          const until = Math.floor(((i + 1) / count) * samples.length)
          for (let j = Math.floor((i / count) * samples.length); j < until; j += 3)
            peak = Math.max(peak, Math.abs(samples[j]))
        }
        const amp = Math.min(1, Math.pow(peak, 0.6) * 1.32)
        const height = 2.2 + amp * (h - 5)
        const x = i * space + space / 2
        ctx.fillStyle = pos.phase >= i / count && pos.playing ? '#ff945f' : '#ffede3'
        ctx.globalAlpha = pos.playing && i / count <= pos.phase ? 1 : 0.64 + amp * 0.36
        ctx.beginPath()
        ctx.roundRect(x - 1.13, (h - height) / 2, 2.26, height, 1.12)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      if (pos.playing) {
        ctx.fillStyle = '#ff9b70'
        ctx.fillRect(pos.phase * w, 0, 1.3, h)
      }
    }
    const tick = (t: number) => {
      if (t - lastPaint > 24) {
        draw()
        lastPaint = t
      }
      request = requestAnimationFrame(tick)
    }
    const resize = new ResizeObserver(draw)
    resize.observe(canvas)
    canvas.addEventListener('redraw', draw)
    if (playing) request = requestAnimationFrame(tick)
    draw()
    return () => {
      cancelAnimationFrame(request)
      resize.disconnect()
      canvas.removeEventListener('redraw', draw)
    }
  }, [playing])
  return <canvas aria-hidden="true" ref={ref} className="waveform" />
}

function Clock() {
  const elapsed = useRef<HTMLSpanElement>(null),
    dots = useRef<HTMLDivElement>(null),
    status = useRef<HTMLSpanElement>(null)
  const { playing, ended, language } = useStudio()
  useEffect(() => {
    function draw() {
      const position = session.engine.position(),
        seconds = ended ? Math.round(session.engine.elapsedAtEnd) : Math.floor(position.elapsed)
      elapsed.current!.textContent =
        String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
      dots.current!.dataset.beat = playing ? String(Math.floor(position.phase * 4)) : ''
      status.current!.textContent = ended
        ? session.t('Finished', 'Soitettu')
        : position.pending
          ? session.t('Changes on bar ', 'Vaihtuu tahdilla ') + (session.engine.desiredBar + 1)
          : session.t('Bar ', 'Tahti ') + (position.cycle + 1)
    }
    draw()
    if (playing) {
      const id = setInterval(draw, 45)
      return () => clearInterval(id)
    }
  }, [playing, ended, language])
  return (
    <div className="clock">
      <span ref={elapsed} className="time">
        00:00
      </span>
      <div ref={dots} className="beats" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <span className="sr-only" ref={status} />
    </div>
  )
}

function Tempo() {
  const {
    song: { bpm },
  } = useStudio()
  const t = session.t
  const [text, setText] = useState(String(bpm))
  useEffect(() => setText(String(bpm)), [bpm])
  function commit(value: number) {
    session.setTempo(clamp(value || bpm, 50, 200))
    setText(String(session.state.song.bpm))
  }
  return (
    <div className="tempo">
      <IconButton label={t('Slower', 'Hidasta')} disabled={bpm <= 50} onClick={() => commit(bpm - 1)}>
        <Minus size={15} weight="bold" />
      </IconButton>
      <label title={t('Tempo, 50–200 BPM', 'Tempo, 50–200 iskua minuutissa')}>
        <Metronome size={19} />
        <input
          aria-label="Tempo"
          inputMode="numeric"
          value={text}
          onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 3))}
          onFocus={(e) => e.target.select()}
          onBlur={() => commit(Number(text))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              commit(bpm + (e.key === 'ArrowUp' ? 1 : -1))
            }
          }}
        />
        <span>BPM</span>
      </label>
      <IconButton label={t('Faster', 'Nopeuta')} disabled={bpm >= 200} onClick={() => commit(bpm + 1)}>
        <Plus size={15} weight="bold" />
      </IconButton>
    </div>
  )
}

export function Player({ open }: { open: Open }) {
  const { playing, title, volume, automatic, plan, step, language, ended, repeat } = useStudio()
  const t = session.t
  const label = plan ? sectionName(sectionAt(plan.sections, step).section.kind, language) : ''
  return (
    <section className="player panel" aria-label={t('Player', 'Soitin')}>
      <div className={plan ? 'art arranged' : 'art'}>
        <div className="songName">
          <h1>{title}</h1>
          <IconButton label={t('Name session', 'Nimeä sessio')} onClick={() => open('title')}>
            <PencilSimple size={17} />
          </IconButton>
        </div>
        <div className={'onAir' + (playing ? ' playing' : '')}>
          <i />
          {plan
            ? ended
              ? t('Finished', 'Soitettu')
              : repeat
                ? label + t(' · Loop', ' · Toisto')
                : label
            : playing
              ? automatic
                ? t('Improvising', 'Improvisoi')
                : t('Playing', 'Soitetaan')
              : t('Ready to play', 'Valmis soittamaan')}
          <b />
          {plan
            ? step +
              1 +
              ' / ' +
              plan.bars.length +
              ' · ' +
              clock((plan.bars.length * 240) / plan.source.bpm)
            : '4/4'}
        </div>
        {plan ? <Timeline /> : <Waveform />}
      </div>
      <div className="transport">
        <div className="controls">
          <IconButton
            label={playing ? t('Stop', 'Pysäytä') : t('Play', 'Soita')}
            aria-keyshortcuts="Space"
            onClick={() => session.toggle()}
            className="play"
          >
            {playing ? <Stop weight="fill" size={22} /> : <Play weight="fill" size={24} />}
          </IconButton>
          <Clock />
        </div>
        <Tempo />
        <div className="volume">
          <IconButton
            label={volume ? t('Mute', 'Mykistä ääni') : t('Unmute', 'Ääni päälle')}
            onClick={() => session.mute()}
          >
            {volume ? <SpeakerHigh size={22} /> : <SpeakerX size={22} />}
          </IconButton>
          <Range label={t('Volume', 'Äänenvoimakkuus')} value={volume} set={(v) => session.volume(v)} />
        </div>
      </div>
    </section>
  )
}
function Timeline() {
  const { plan, step, repeat, playing, language, ended } = useStudio()
  const t = session.t
  const progress = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!plan) return
    function paint() {
      if (!progress.current || !plan) return
      const { section, start } = sectionAt(plan.sections, step)
      const now = session.engine.position()
      const amount = ended
        ? 1
        : (step - start + (now.pending || !playing ? 0 : now.phase)) / section.bars
      progress.current.style.transform = 'scaleX(' + amount + ')'
    }
    paint()
    if (playing) {
      const timer = window.setInterval(paint, 55)
      return () => clearInterval(timer)
    }
  }, [plan, step, playing, ended])
  if (!plan) return null
  let offset = 0
  const exit = t('Keep the current pattern as a loop', 'Jatka nykyisellä loopilla')
  const loop = t('Repeat this section', 'Toista tätä osaa')
  return (
    <div className="timeline" role="group" aria-label={t('Arrangement', 'Sovitus')}>
      <div className="cueList">
        {plan.sections.map((s, i) => {
          const start = offset
          offset += s.bars
          const isCurrent = step >= start && step < offset
          const done = step >= offset
          const name = sectionName(s.kind, language)
          const info = name + ' · ' + t('Bars ', 'Tahdit ') + (start + 1) + '–' + offset
          return (
            <button
              key={i}
              style={{ flexGrow: s.bars }}
              className={'cue' + (isCurrent ? ' current' : done ? ' passed' : '')}
              title={info}
              aria-label={info}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => session.jump(start)}
            >
              <span className="cueLabel">{name}</span>
              <span className="cueNumber">{i + 1}</span>
              <span className="rail">
                <span key={isCurrent ? 'active' : 'rail'} ref={isCurrent ? progress : undefined} />
              </span>
            </button>
          )
        })}
      </div>
      <IconButton label={loop} aria-pressed={repeat} onClick={() => session.repeat()}>
        <Repeat size={19} />
      </IconButton>
      <IconButton label={exit} onClick={() => session.exitPlan()}>
        <X size={17} />
      </IconButton>
    </div>
  )
}
