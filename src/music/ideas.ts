import { textFor, type Language } from '../i18n.ts'
import { sampleInfo } from '../bank/cache.ts'
import { drumKey } from '../bank/articulations.ts'
import { adaptProfile, studyFor } from '../bank/studies.ts'
import { tonality } from './arrangement.ts'
import type { Kind } from './form.ts'
import { eventsFor } from './patterns.ts'
import { clamp, copy, melodic, part, tracks, type Song, type Track } from './score.ts'
import type { Change } from './jam.ts'

export type MusicalIdea = {
  key: string
  label: string
  detail: string
  target: Track | 'form' | 'profile'
  // Apply to the live bar, never restore an old snapshot if the performer
  // has crossed a downbeat while the button was on screen.
  apply: (current: Song) => Change
}
type Context = {
  language: Language
  style?: string
  section?: Kind
  turn: number
  recent: string[]
  archive: boolean
}
function audible(p: Song['parts'][Track]) {
  return p.enabled && p.gain > 0
}
function padChord(song: Song, n: number) {
  const note = tonality(song)
  return '[' + [n, n + 2, n + 4].map((d) => note(d, 3)).join(',') + ']'
}
const slots = (hits: number[]) => new Set(hits.map((t) => Math.round(t * 16) % 16))
// Mini gives each sibling the same amount of time. Writing "hh*3 oh"
// would fit three closed hats in half a bar and move the fourth attack.
function lastHatOpen(pattern: string) {
  if (/\boh\b|<|,|\[[^\]]*\[/.test(pattern) || !/\b(?:hh|ch)\b/.test(pattern)) return
  const repeated = /^(\[[^\[\]*]+\]|hh|ch)\*(\d+)$/.exec(pattern)
  if (!repeated && pattern.includes('*')) return
  const expanded = repeated ? Array(Number(repeated[2])).fill(repeated[1]).join(' ') : pattern
  const index = Math.max(expanded.lastIndexOf('hh'), expanded.lastIndexOf('ch'))
  const open = expanded.slice(0, index) + 'oh' + expanded.slice(index + 2)
  const alternate = '<[' + pattern + '] [' + open + ']>'
  if (alternate.length <= 156 && (expanded.match(/[a-z]+|~/g)?.length ?? 0) <= 48) return alternate
}
function answer(song: Song, low: boolean) {
  const grid = slots(
    eventsFor(song, 0)
      .filter((e) => e.id === (low ? 'kick' : 'bass'))
      .map((e) => e.start),
  )
  const note = tonality(song)
  const line = Array<string>(8).fill('~')
  for (let beat = 0; beat < 4; beat++) {
    const on = beat * 4
    const index = grid.has(on) ? on + 2 : on
    if (grid.has(index)) continue
    const degree = (low ? [0, 7, 0, 4] : [4, 2, 7, 5])[beat]
    line[index / 2] = note(degree, low ? 1 : 4)
  }
  if (!line.some((s) => s !== '~')) return '~ ' + note(0, low ? 2 : 4) + ' ~ ' + note(4, low ? 2 : 4)
  return line.join(' ')
}

export function musicalIdeas(song: Song, ctx: Context): MusicalIdea[] {
  const { language, style = '', section, turn, recent } = ctx
  const t = textFor(language)
  const p = song.parts
  const active = (id: Track) => audible(p[id])
  const loop = (id: Track) => sampleInfo(p[id].sample)?.audio.kind === 'loop'
  const kitVoice = (id: Track) => {
    const sample = sampleInfo(p[id].sample)
    return sample && drumKey(sample)
  }
  const hatVoice = kitVoice('hats')
  const snareVoice = kitVoice('snare')
  const alternateHats = !p.hats.sample || hatVoice === 'hh' || hatVoice === 'oh'
  const alternateSnare = !p.snare.sample || snareVoice === 'sd' || snareVoice === 'cp'
  const first = eventsFor(song, 0)
  const second = eventsFor(song, 1)
  const timings = (id: Track) => first.filter((e) => e.id === id).map((e) => e.start)
  const grid = (id: Track) => slots(timings(id))
  const count = (id: Track) =>
    (grid(id).size + slots(second.filter((e) => e.id === id).map((e) => e.start)).size) / 2
  const kicks = grid('kick')
  const four = [0, 4, 8, 12].every((i) => kicks.has(i))
  const half = active('snare') && grid('snare').has(8) && count('snare') <= 1
  const slow = song.bpm < 108
  const fast = song.bpm >= 135
  const quiet = section === 'break' || section === 'bridge' || section === 'outro'
  const rise = section === 'build' || section === 'intro'
  const grounded = active('kick') && !quiet
  const full = tracks.filter(active).length >= 5
  const busy = count('hats') >= 10 || count('lead') >= 7
  const pool: (MusicalIdea & { rank: number })[] = []
  function offer(
    key: string,
    target: MusicalIdea['target'],
    rank: number,
    label: string,
    detail: string,
    fn: (next: Song) => void,
  ) {
    if (target !== 'profile' && target !== 'form' && loop(target)) return
    if (
      target !== 'profile' &&
      target !== 'form' &&
      active(target) &&
      !count(target) &&
      target !== 'kick'
    )
      return
    const seen = recent.indexOf(label)
    const priority =
      rank +
      Math.sin(turn * 1.63 + key.charCodeAt(1) + key.length) * 1.5 -
      (seen === -1 ? 0 : Math.max(14, 150 - seen * 23))
    pool.push({
      key,
      target,
      rank: priority,
      label,
      detail,
      apply: (current) => {
        const next = copy(current)
        fn(next)
        return { song: next, reply: detail }
      },
    })
  }
  function drum(
    key: string,
    target: 'hats' | 'snare' | 'kick',
    rank: number,
    label: string,
    detail: string,
    pattern: string,
    gain: number,
    room = 0,
  ) {
    if (active(target) && p[target].pattern === pattern) return
    offer(key, target, rank, label, detail, (s) => {
      const current = s.parts[target]
      if (audible(current)) {
        current.pattern = pattern
        current.room = Math.max(current.room, room)
      } else s.parts[target] = part(pattern, gain, { room })
    })
  }
  if (!active('kick') && !quiet) {
    drum(
      'downbeat',
      'kick',
      112,
      t('Anchor the first beat', 'Potku ykköselle'),
      t(
        'I’ll put a low kick on one and three to anchor the phrase.',
        'Ankkuroin fraasin bassorummulla ykköselle ja kolmoselle.',
      ),
      'bd ~ bd ~',
      0.85,
    )
  } else if (grounded && four && !full && !fast) {
    drum(
      'lift',
      'kick',
      64,
      t('Skip the third kick', 'Jätä kolmas isku pois'),
      t(
        'I’ll leave a hole on three, then catch the beat just before four.',
        'Jätän kolmosen tyhjäksi ja nappaan sykkeen ennen nelosta.',
      ),
      'bd bd [~ bd] bd',
      0.85,
    )
  } else if (grounded && !four && count('kick') < 3.5 && !slow && active('bass')) {
    drum(
      'steady',
      'kick',
      83,
      t('Steady kick, moving bass', 'Suora potku basson alle'),
      t(
        'I’ll keep the kick steady and let the bass carry the syncopation.',
        'Pidän potkun tasaisena ja jätän synkoopit bassolle.',
      ),
      'bd*4',
      0.85,
    )
  }
  if (!active('snare') && grounded) {
    if (slow || fast || /trap/i.test(style))
      drum(
        'half',
        'snare',
        95,
        t('Clap on beat three', 'Taputus kolmoselle'),
        t(
          'One clap on three makes the groove feel half as fast.',
          'Yksi taputus kolmosella puolittaa kompin tunnun.',
        ),
        '~ ~ cp ~',
        0.56,
        0.16,
      )
    else
      drum(
        'clap',
        'snare',
        four ? 108 : 99,
        t('Clap on two and four', 'Taputus 2. ja 4. iskulle'),
        t(
          'I’ll mark two and four with a short clap and leave the kick alone.',
          'Merkitsen kakkosen ja nelosen lyhyellä taputuksella.',
        ),
        '~ cp ~ cp',
        0.55,
        0.13,
      )
  } else if (active('snare') && grounded && count('snare') <= 2 && alternateSnare) {
    if (half) {
      drum(
        'turnaround',
        'snare',
        84,
        t('Rim before the clap', 'Kantti ennen taputusta'),
        t(
          'A rim click just before the clap pulls us into beat three.',
          'Kantti-isku vetää kohti kolmosen taputusta.',
        ),
        '~ [~ ~ ~ rim] cp ~',
        0.48,
        0.13,
      )
    } else if (!p.snare.pattern.includes('<')) {
      drum(
        'ghost',
        'snare',
        85,
        t('Vary the backbeat', 'Vastaus virvelille'),
        t(
          'I’ll let a rim click answer the backbeat at the end of every other bar.',
          'Vastaan virvelille kevyellä kantti-iskulla joka toisen tahdin lopussa.',
        ),
        '<[~ cp ~ cp] [~ cp [~ rim] [cp ~ ~ rim]]>'.replaceAll(
          'cp',
          snareVoice === 'sd' || (!snareVoice && /\bs[dn]\b/.test(p.snare.pattern)) ? 'sd' : 'cp',
        ),
        0.46,
        0.11,
      )
    }
  }
  if (rise && active('snare') && count('snare') <= 6) {
    drum(
      'roll',
      'snare',
      120,
      t('Snare into the drop', 'Virvelivyöry loppuun'),
      t(
        'I’ll double the snare at the end of every second bar to lead into the next phrase.',
        'Tuplaan virvelin joka toisen tahdin lopussa ennen seuraavaa fraasia.',
      ),
      '<[~ sd ~ sd] [~ sd sd*2 sd*4]>',
      0.5,
      0.15,
    )
  }
  if (!active('hats') && !quiet) {
    if (four)
      drum(
        'offhat',
        'hats',
        109,
        t('Hats between kicks', 'Hatut iskujen väliin'),
        t(
          'I’ll tuck a closed hat halfway between each pair of kicks.',
          'Sijoitan suljetun hi-hatin aina kahden potkun puoliväliin.',
        ),
        '[~ hh]*4',
        0.38,
      )
    else if (slow || half)
      drum(
        'triplets',
        'hats',
        100,
        t('Give the hats a lilt', 'Svengiä hi-hatiin'),
        t(
          'I’ll delay every second hat to the last third of the beat.',
          'Siirrän joka toisen hatun iskun viimeiselle kolmannekselle.',
        ),
        '[hh ~ hh]*4',
        0.29,
      )
    else
      drum(
        'time',
        'hats',
        104,
        t('Hats mark the pulse', 'Hattu pitää sykkeen'),
        t(
          'A steady hi-hat will hold the pulse while the kick skips around it.',
          'Hi-hat pitää sykkeen tasaisena, kun bassorumpu poikkeaa iskuilta.',
        ),
        'hh*4',
        0.32,
      )
  } else if (active('hats') && !quiet) {
    const open = alternateHats ? lastHatOpen(p.hats.pattern) : undefined
    if (count('hats') >= 10)
      drum(
        'air',
        'hats',
        104,
        t('Leave gaps in the hats', 'Tilaa hi-hatiin'),
        t(
          'I’ll thin the sixteenths so the attacks below them come through.',
          'Harvennan kuudestoistaosia, jotta muut iskut erottuvat.',
        ),
        '[~ hh] [hh ~ oh ~] [~ hh] [~ oh]',
        0.32,
      )
    else if (open) {
      drum(
        'open',
        'hats',
        four ? 89 : 78,
        t('Open the last hat', 'Avaa viimeinen hattu'),
        t(
          'I’ll let the last hat ring into the downbeat every other bar.',
          'Jätän viimeisen hatun soimaan joka toisessa tahdissa.',
        ),
        open,
        0.34,
      )
    } else if (count('hats') < 9 && !p.hats.pattern.includes('~ hh hh') && alternateHats)
      drum(
        'shuffle',
        'hats',
        82,
        t('Swing the hats', 'Keinuta hattuja'),
        t(
          'I’ll push the hats late against the straight grid.',
          'Siirrän hattuja iskujen jälkipuolelle, niin ne alkavat keinua.',
        ),
        '[hh ~ hh] [~ hh hh] [hh ~ hh] [~ ~ oh]',
        0.32,
      )
  }

  if (!active('bass') && grounded) {
    offer(
      'bass',
      'bass',
      110,
      four
        ? t('Bass between kicks', 'Basso iskujen väliin')
        : half || slow
          ? t('A low, spare bass', 'Harva, matala basso')
          : t('Answer the kick', 'Basso vastaa potkulle'),
      four
        ? t(
            'I’ll put the bass on the offbeats so the kick has room.',
            'Sijoitan basson väli-iskuille, jotta potkulle jää tilaa.',
          )
        : t(
            'I’ll play short bass notes in the gaps the kick leaves open.',
            'Soitan lyhyitä bassoääniä bassorummun jättämiin aukkoihin.',
          ),
      (s) => {
        const acid = /acid|techno/i.test(style)
        s.parts.bass = part(answer(s, true), 0.67, {
          wave: acid ? 'acid' : slow ? 'sub' : four ? 'octave' : 'rubber',
          lpf: slow ? 550 : 850,
          duck: 0.28,
          ...(acid ? { acidenv: 0.44 } : {}),
        })
      },
    )
  }
  if (active('bass') && grounded) {
    const collisions = Array.from(grid('bass')).filter((x) => kicks.has(x)).length
    if (
      count('bass') >= 2 &&
      collisions >= Math.ceil(count('bass') * 0.5) &&
      kicks.size <= 5 &&
      p.bass.pattern !== answer(song, true)
    ) {
      offer(
        'separate',
        'bass',
        103,
        t('Make room for the kick', 'Väistä potkua bassolla'),
        t(
          'The low notes land together. I’ll move the bass into the gaps.',
          'Matalat osuvat nyt päällekkäin. Siirrän bassoa iskujen väliin.',
        ),
        (s) => {
          s.parts.bass.pattern = answer(s, true)
        },
      )
    } else if (
      count('bass') <= 4 &&
      new Set(first.filter((e) => e.id === 'bass').map((e) => e.hz)).size < 3
    ) {
      offer(
        'octaves',
        'bass',
        83,
        t('Bass octave lift', 'Oktaavihyppy bassoon'),
        t(
          'I’ll let the bass jump up an octave, then fall back on the next bar.',
          'Nostan bassoa oktaavin ja palaan alas seuraavassa tahdissa.',
        ),
        (s) => {
          const note = tonality(s)
          s.parts.bass.pattern =
            '<[~ ' +
            note(0, 1) +
            ' ~ ' +
            note(0, 2) +
            ' ~ ' +
            note(0, 1) +
            ' ~ ' +
            note(4, 1) +
            '] [~ ' +
            note(0, 1) +
            ' ' +
            note(0, 2) +
            ' ~ ' +
            note(4, 1) +
            ' ~ ' +
            note(0, 1) +
            ' ~]>'
        },
      )
    }
    if ((rise || /techno|acid|trance/i.test(style)) && !p.bass.acidenv)
      offer(
        'acid',
        'bass',
        rise ? 107 : 90,
        t('Sweep each bass note', 'Pyyhkäisy bassoon'),
        t(
          'I’ll open the filter at each bass attack and let it close as the note fades.',
          'Avaan suotimen jokaisen bassoäänen alussa ja annan sen sulkeutua sävelen mukana.',
        ),
        (s) => {
          const bass = s.parts.bass
          bass.acidenv = 0.56
          bass.lpf = clamp(bass.lpf || 540, 320, 950)
          bass.widgets = { sliders: [{ key: 'acidenv', min: 0, max: 1, step: 0.01 }], view: 'pianoroll' }
        },
      )
  }
  if (!active('pad')) {
    const dense = busy || count('bass') > 5
    const stabs = four && !dense && !quiet
    offer(
      'chords',
      'pad',
      quiet ? 118 : active('bass') ? 102 : 73,
      stabs
        ? t('Offbeat chord stabs', 'Sointuiskut väleihin')
        : t('Hold a soft chord', 'Pitkä sointu alle'),
      stabs
        ? t(
            'Short piano chords will answer the rhythm on the offbeats.',
            'Sähköpiano vastaa rytmiin lyhyillä soinnuilla väli-iskuilla.',
          )
        : t(
            'I’ll hold the chords over two bars to give the groove a softer background.',
            'Sidon tahdit yhteen pehmeillä, pitkillä soinnuilla.',
          ),
      (s) => {
        const a = padChord(s, 0),
          b = padChord(s, -2)
        const pattern = stabs ? '[~ ' + a + '] ~ [~ ' + b + '] ~' : '<' + a + ' ' + b + '>'
        s.parts.pad = part(pattern, stabs ? 0.43 : 0.34, {
          wave: stabs ? 'epiano' : 'strings',
          lpf: stabs ? 3850 : 1680,
          room: stabs ? 0.25 : 0.46,
          duck: grounded ? 0.4 : 0,
        })
      },
    )
  } else if (quiet && p.pad.lpf !== 920) {
    offer(
      'veil',
      'pad',
      105,
      t('Soften the break', 'Pehmennä breikkiä'),
      t(
        'I’ll close the chord filter and let the tails fill the break.',
        'Suljen sointujen suodinta ja jätän kaikuhännät täyttämään taukoa.',
      ),
      (s) => {
        s.parts.pad.lpf = 920
        s.parts.pad.room = 0.59
      },
    )
  } else if (count('pad') <= 1 && four && active('bass') && !busy) {
    offer(
      'stabs',
      'pad',
      82,
      t('Chop the chords', 'Katko sointuja'),
      t(
        'I’ll turn the sustained harmony into two small stabs per bar.',
        'Katkon pitkät soinnut kahdeksi lyhyeksi iskuksi tahtia kohti.',
      ),
      (s) => {
        const held = s.parts.pad.pattern.match(/\[[a-g][b#]?[1-6](?:,[a-g][b#]?[1-6]){1,4}\]/gi) ?? []
        const chord =
          held.length > 1 ? '<' + held.slice(0, 2).join(' ') + '>' : (held[0] ?? padChord(s, 0))
        s.parts.pad.pattern = '[~ ' + chord + '] ~ [~ ' + chord + '] ~'
      },
    )
  } else if (count('pad') >= 3 && busy) {
    offer(
      'hold',
      'pad',
      91,
      t('Let the chords ring', 'Anna sointujen soida'),
      t(
        'Sustained chords will leave the faster notes room to move.',
        'Pitkät soinnut tekevät tilaa nopeille sävelille.',
      ),
      (s) => {
        s.parts.pad.pattern = '<' + padChord(s, 0) + ' ' + padChord(s, -1) + '>'
      },
    )
  }
  if (!active('lead') && (active('bass') || active('pad')) && !quiet) {
    offer(
      'reply',
      'lead',
      98,
      active('bass')
        ? t('Answer the bass', 'Vastaa bassolle')
        : t('A melody above the chords', 'Melodia sointujen päälle'),
      t(
        'I’ll put a short reply in the high register and leave the next bar open.',
        'Soitan lyhyen vastauksen ylärekisterissä ja jätän seuraavan tahdin vapaaksi.',
      ),
      (s) => {
        s.parts.lead = part('<[' + answer(s, false) + '] ~>', 0.37, {
          wave: fast ? 'pluck' : slow ? 'marimba' : 'bell',
          room: 0.24,
          delay: 0.27,
        })
      },
    )
  } else if (active('lead') && (count('lead') >= 6 || quiet) && !p.lead.pattern.endsWith('] ~>')) {
    offer(
      'rest',
      'lead',
      quiet ? 112 : 100,
      t('Give the lead a rest', 'Tauko melodiaan'),
      t('I’ll leave every second bar to the backing parts.', 'Jätän joka toisen tahdin säestykselle.'),
      (s) => {
        const pitches = s.parts.lead.pattern.match(/[a-g][#b]?[1-6]/gi) ?? []
        s.parts.lead.pattern = '<[~ ' + pitches.slice(0, 6).join(' ') + ' ~] ~>'
      },
    )
  } else if (
    active('lead') &&
    count('lead') < 4 &&
    p.lead.delay < 0.14 &&
    (!song.fx || song.fx.echo < 0.38)
  ) {
    offer(
      'tail',
      'lead',
      92,
      t('Echo in melody gaps', 'Kaiku melodian taukoihin'),
      t(
        'There’s space after the lead notes. I’ll send just those notes into the delay.',
        'Melodiasävelten jälkeen jää tilaa. Ohjaan vain ne viiveeseen.',
      ),
      (s) => {
        s.parts.lead.delay = 0.31
      },
    )
  }
  if (section === 'drop' || section === 'chorus') {
    if (active('pad') && p.pad.lpf && p.pad.lpf < 6000)
      offer(
        'bloom',
        'pad',
        115,
        t('Lift the chorus chords', 'Kirkasta sointuja'),
        t(
          'I’ll let the high harmonics of the chords come through on the return.',
          'Päästän sointujen ylä-äänet esiin paluussa.',
        ),
        (s) => {
          s.parts.pad.lpf = 6500
        },
      )
    if (active('hats') && !p.hats.sample && count('hats') < 9)
      drum(
        'ride',
        'hats',
        109,
        t('Ride over the drop', 'Ride droppiin'),
        t(
          'A ride cymbal on the offbeats will lift this section.',
          'Nostan osan energiaa ride-pellillä väli-iskuilla.',
        ),
        '[~ rd]*4',
        0.36,
      )
  }
  if (!section && full && active('kick') && active('bass') && (active('lead') || active('pad'))) {
    offer(
      'cut',
      'form',
      88,
      t('Two bars without lows', 'Kaksi tahtia ilman alapäätä'),
      t(
        'I’ll drop the kick and bass for two bars, then bring them back together.',
        'Jätän potkun ja basson pois kahdeksi tahdiksi. Ne palaavat yhdessä.',
      ),
      (s) => {
        s.parts.kick.enabled = s.parts.bass.enabled = false
      },
    )
    const cut = pool.at(-1)!
    const apply = cut.apply
    cut.apply = (s) => ({ ...apply(s), restoreAfter: 2 })
  }
  if (
    grounded &&
    active('pad') &&
    !loop('pad') &&
    (p.pad.duck ?? 0) < 0.24 &&
    count('pad') <= 1 &&
    count('kick') >= 3 &&
    active('bass')
  ) {
    offer(
      'padDip',
      'pad',
      90,
      t('Pulse the held chords', 'Soinnut potkun tahtiin'),
      t(
        'I’ll let the sustained chords dip under each kick, leaving the bass level steady.',
        'Vaimennan pitkiä sointuja potkujen kohdalla. Basson voimakkuus säilyy.',
      ),
      (s) => {
        s.parts.pad.duck = 0.44
      },
    )
  }
  if (ctx.archive) {
    for (const kind of ['dance', 'texture'] as const) {
      const study = studyFor(song, style, turn, kind)
      const a = study.profile
      const triple = a.kind === 'dance' && /^[69]\//.test(a.meter)
      const label =
        a.kind === 'dance'
          ? triple
            ? t('Triplet reply', 'Triolivastaus')
            : t('Two-bar counterline', 'Kahden tahdin vastaus')
          : a.centroidHz < 1450
            ? t('Warmer chord colour', 'Lämpöä sointuihin')
            : t('Brighter chord colour', 'Kirkkaammat soinnut')
      if (a.kind === 'dance' && (busy || quiet || loop('lead') || !melodic.some(active))) continue
      if (a.kind === 'texture' && loop('pad')) continue
      const detail =
        a.kind === 'dance'
          ? a.meter + ' · ' + a.offPulse + t('% between pulses', ' % väli-iskuja')
          : study.style + ' · ' + a.centroidHz + ' Hz'
      pool.push({
        key: kind,
        target: 'profile',
        rank:
          (a.kind === 'dance' ? 86 : quiet ? 93 : active('pad') ? 76 : 62) +
          (turn % 4) * 2 -
          (recent.includes(label) ? 105 : 0),
        label,
        detail,
        apply: (s) => ({ ...adaptProfile(s, a, turn, language), studyId: study.id }),
      })
    }
  }
  // Fallback choices also respond to tempo, density and the current section.
  if (!quiet && active('kick') && !active('bass') && count('kick') < 3)
    drum(
      'pickup',
      'kick',
      80,
      t('Kick before the turn', 'Ennakoi ykköstä'),
      t(
        'I’ll add a pickup just before the bar turns over.',
        'Ennakoin seuraavan tahdin ykköstä ylimääräisellä potkulla.',
      ),
      'bd ~ bd [~ bd]',
      0.82,
    )
  if (quiet || !active('kick')) {
    if (p.hats.enabled && p.hats.gain > 0.2)
      offer(
        'hush',
        'hats',
        101,
        t('Pull back the hats', 'Hatut taaemmas'),
        t(
          'I’ll take the hats down so the tails come forward.',
          'Hiljennän hattuja, jotta sointujen hännät erottuvat.',
        ),
        (s) => {
          s.parts.hats.gain = 0.18
        },
      )
    else if (!active('hats'))
      drum(
        'brush',
        'hats',
        69,
        t('A soft shaker pulse', 'Kevyt sheikkerin syke'),
        t('I’ll mark the gaps quietly with a shaker.', 'Merkitsen välit hiljaisella sheikkerillä.'),
        '~ shaker ~ shaker',
        0.22,
      )
  }
  if (song.bpm > 54 && song.bpm < 198)
    offer(
      'pace',
      'form',
      42,
      fast ? t('Relax by 4 BPM', 'Hidasta 4 BPM') : t('Lift by 3 BPM', 'Nosta 3 BPM'),
      fast
        ? t(
            'I’ll slow the pulse a little so the details have more space.',
            'Hidastan hieman, jotta yksityiskohdille jää tilaa.',
          )
        : t(
            'I’ll nudge the tempo forward without changing the pattern.',
            'Nostan hieman tempoa ja pidän kuvion ennallaan.',
          ),
      (s) => {
        s.bpm += fast ? -4 : 3
      },
    )
  const list = pool.sort((a, b) => b.rank - a.rank)
  const used = new Set<string>()
  const front = list.filter((item) => {
    if (used.has(item.target)) return false
    used.add(item.target)
    return true
  })
  return [...front, ...list.filter((i) => !front.includes(i))]
}
