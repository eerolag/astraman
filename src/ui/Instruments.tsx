import { useState, useRef, useEffect, useMemo } from 'react'
import {
  Waveform,
  Check,
  PianoKeys,
  Play,
  Stop,
  MagnifyingGlass,
  Sparkle,
  X,
} from '@phosphor-icons/react'
import { trackName } from '../i18n.ts'
import { melodic } from '../music/score.ts'
import { relevantExamples } from '../music/examples.ts'
import { rankSounds } from '../music/catalog.ts'
import { Spectrum } from './Spectrum.tsx'
import { describeWave, drumColors, drums, waves, type Role, type Wave } from '../music/instruments.ts'
import { auditionSong, usesDrum, type Sound } from '../music/sounds.ts'
import { QuickMenu } from './QuickMenu.tsx'
import { session, IconButton, useStudio } from './shared.tsx'
import './instruments.css'

export function Instruments({ showLibrary }: { showLibrary: () => void }) {
  const title = session.t('Instruments', 'Soittimet')
  return (
    <QuickMenu
      className="soundPicker"
      title={title}
      trigger={
        <>
          <PianoKeys size={18} />
          {title}
        </>
      }
    >
      {(close) => (
        <>
          <SoundList close={close} />
          <button
            className="importLink"
            onClick={() => {
              close()
              showLibrary()
            }}
          >
            <Waveform size={17} />
            {session.t('Open sample library', 'Avaa samplekirjasto')}
          </button>
        </>
      )}
    </QuickMenu>
  )
}
type Row = { id: string; name: string; hint: string; chosen: boolean; choice: Sound }

function SoundList({ close }: { close: () => void }) {
  const { song, language, volume, entries } = useStudio()
  const t = session.t
  const [role, setRole] = useState<Role | 'drums'>(
    () => melodic.find((id) => song.parts[id].enabled) ?? 'bass',
  )
  const [playing, setPlaying] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(24)
  const [trace, setTrace] = useState<{ name: string; id: string; node: AnalyserNode }>()
  const stop = useRef<(() => void) | undefined>(undefined)
  useEffect(() => () => stop.current?.(), [])
  const ranked = useMemo<Wave[]>(() => {
    if (role === 'drums') return []
    const list: Wave[] = rankSounds(song, role, query, relevantExamples(entries, song), true)
    const p = song.parts[role]
    if (p.enabled && p.gain && p.wave && (!query.trim() || p.wave === query.trim())) {
      return [p.wave, ...list.filter((w) => w !== p.wave)]
    }
    return list
  }, [role, song, query, entries])
  const options: Row[] =
    role === 'drums'
      ? drums.map((id) => {
          const color = drumColors[id]
          return {
            id,
            name: t(color.title[0], color.title[1]),
            chosen: !song.parts[drumColors[id].track].sample && usesDrum(song, id),
            choice: { drum: id },
            hint:
              t('Replaces the ', 'Korvaa ') +
              (color.track === 'snare'
                ? t('snare sound', 'virvelin äänen')
                : t('hi-hat sound', 'hi-hatin äänen')),
          }
        })
      : ranked.slice(0, limit).map((id) => {
          const choice = describeWave(id)
          const current = song.parts[role]
          return {
            id,
            name: t(...choice.title),
            chosen: !current.sample && current.enabled && current.gain > 0 && current.wave === id,
            choice: { role, wave: id },
            hint: t(...choice.sound),
          }
        })

  const pick = role === 'drums' ? undefined : options.find((r) => !r.chosen)?.id
  function resetList(value: string) {
    stop.current?.()
    setTrace(undefined)
    setQuery(value)
    setLimit(24)
  }
  function preview(row: Row) {
    stop.current?.()
    if (playing === row.id) return
    if (!volume) {
      session.notify(
        t(
          'Turn up the player volume to hear previews.',
          'Nosta soittimen äänenvoimakkuutta kuullaksesi näytteen.',
        ),
      )
      return
    }
    try {
      stop.current = session.engine.audition(
        auditionSong(row.choice),
        () => setPlaying(''),
        (node) => setTrace({ name: row.name, id: row.id, node }),
      )
      setPlaying(row.id)
    } catch {
      session.notify(t('Could not preview this sound.', 'Näytettä ei voitu toistaa.'))
    }
  }

  return (
    <>
      <div className="switcher soundRoles" role="group" aria-label={t('Instrument part', 'Soitinraita')}>
        {([...melodic, 'drums'] as const).map((id) => (
          <button
            key={id}
            aria-pressed={id === role}
            onClick={() => {
              resetList('')
              setRole(id)
            }}
          >
            {id === 'drums' ? t('Drums', 'Rummut') : trackName(id, language)}
          </button>
        ))}
      </div>
      {role !== 'drums' && (
        <div className="soundSearch">
          <MagnifyingGlass size={16} />
          <input
            type="text"
            maxLength={70}
            aria-label={t('Find a sound', 'Hae soundia')}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => resetList(e.target.value)}
            placeholder={t('Search ' + waves.length + ' sounds', 'Hae ' + waves.length + ' soundista')}
          />
          {query && (
            <>
              <span role="status">{ranked.length}</span>
              <IconButton label={t('Clear search', 'Tyhjennä haku')} onClick={() => resetList('')}>
                <X size={14} />
              </IconButton>
            </>
          )}
        </div>
      )}
      <div className="soundList" key={role + query}>
        {!options.length && (
          <p className="emptySounds">
            {t(
              'No matches. Try “short”, “bright” or “piano”.',
              'Ei osumia. Kokeile ”lyhyt”, ”kirkas” tai ”piano”.',
            )}
          </p>
        )}
        {options.map((row) => {
          const previewing = row.id === playing
          return (
            <div key={row.id} className={'soundRow' + (row.chosen ? ' chosen' : '')}>
              <IconButton
                label={
                  previewing ? t('Stop preview', 'Pysäytä näyte') : t('Preview ', 'Kuuntele ') + row.name
                }
                className={'notePreview' + (previewing ? ' sounding' : '')}
                onClick={() => preview(row)}
              >
                {previewing ? <Stop weight="fill" size={13} /> : <Play weight="fill" size={14} />}
              </IconButton>
              <button
                className="chooseSound"
                aria-pressed={row.chosen}
                title={
                  row.id === pick ? t('Astraman’s pick', 'Astramanin valinta') + ' · ' + row.id : row.id
                }
                data-sound={row.id}
                onClick={() => {
                  stop.current?.()
                  session.chooseSound(row.choice)
                  close()
                }}
              >
                <span>
                  {row.name}
                  <small>{row.hint}</small>
                </span>
                {row.chosen && <Check size={17} weight="bold" />}
                {row.id === pick && (
                  <Sparkle
                    className="soundPick"
                    aria-label={t('Astraman’s pick', 'Astramanin valinta')}
                    size={16}
                    weight="fill"
                  />
                )}
              </button>
            </div>
          )
        })}
        {ranked.length > limit && (
          <button className="moreSounds" onClick={() => setLimit((n) => n + 36)}>
            {t('Show more', 'Näytä lisää')}
          </button>
        )}
      </div>
      {trace ? (
        <div className="soundScope">
          <Spectrum node={trace.node} />
          <div>
            <strong>{trace.name}</strong>
            <code>{trace.id}</code>
          </div>
        </div>
      ) : (
        <p className="detail sampleDetail">
          {t(
            'Preview or select a sound by name. Previews stay out of recordings.',
            'Kuuntele näyte tai valitse soundi sen nimestä. Näytteet eivät kuulu tallenteessa.',
          )}
        </p>
      )}
    </>
  )
}
