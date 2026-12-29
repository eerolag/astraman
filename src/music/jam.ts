import { browserEdition } from '../platform.ts'
import { clamp, copy, names, round, startSong, tracks } from './score.ts'
import type { Song, Track } from './score.ts'
import type { Movement } from './arrangement.ts'

export type VoiceMode = 'off' | 'talk' | 'echo' | 'vocoder'
export type Change = {
  studyId?: string
  sections?: Movement[]
  style?: string
  reply: string
  song?: Song
  transport?: 'play' | 'stop' | 'undo'
  improvise?: boolean
  voice?: VoiceMode
  lyric?: string
  restoreAfter?: number
}
type Style = keyof typeof styles
const styles = {
  house: {
    bpm: 124,
    kick: 'bd*4',
    snare: '~ cp ~ [cp ~]',
    hats: '[~ oh] [hh ~ oh ~] [~ oh] [~ hh ~ hh]',
    bass: '~ a1 ~ [a2 e2] ~ g1 ~ <e2 g2>',
    pad: '~ [a3,c4,e4] ~ <[g3,b3,d4] [f3,a3,c4]>',
    reply: 'Avaan hi-hatin joka toiselle kahdeksasosalle. Lyhyet soinnut vastaavat bassolle.',
  },
  techno: {
    bpm: 132,
    kick: 'bd bd bd <bd [bd ~ bd ~]>',
    snare: '~ rim ~ <cp [rim cp]>',
    hats: '[hh hh oh hh]*4',
    bass: '[~ a1 a1 ~] [~ a1 ~ c2] [~ a1 a1 ~] [~ e2 c2 ~]',
    pad: '',
    reply:
      'Kiristän sykettä ja jätän soinnut pois. Matala, toistuva bassokuvio vetää komppia eteenpäin.',
  },
  trance: {
    bpm: 138,
    kick: 'bd*4',
    snare: '~ cp ~ cp',
    hats: '[hh ~ oh hh]*4',
    bass: '[~ a1 a2 a1]*4',
    pad: '<[a3,c4,e4] [g3,b3,d4] [d3,f3,a3] [f3,a3,c4]>',
    reply:
      'Pujotan basson iskujen väliin. Sen päälle nostan kirkkaan murtosoinnun, jonka kaiku jatkaa liikettä.',
  },
  disco: {
    bpm: 118,
    kick: 'bd*4',
    snare: '~ [cp ~] ~ <cp [cp sd]>',
    hats: '[hh oh] [hh ~ oh hh] [hh oh] [hh ~ hh hh]',
    bass: 'a1 [~ a2] e2 [g2 a2] ~ c3 [b2 g2] e2',
    pad: '~ [a3,c4,e4] [~ [g3,c4,e4]] ~',
    reply: 'Hypäytän basson oktaavin ylös ja jätän sille tilaa lyhyillä sointuiskuilla.',
  },
  lofi: {
    bpm: 84,
    kick: 'bd ~ [~ bd] ~',
    snare: '~ sd ~ [sd ~ ~ rim]',
    hats: '[hh ~ hh] [~ hh] [hh ~ hh] ~',
    bass: 'a1 ~ <e2 g1> [~ c2]',
    pad: '<[a3,c4,e4,g4] [g3,b3,d4,f4] [f3,a3,c4,e4] [e3,g3,b3,d4]>',
    reply: 'Pudotan tempon ja pyöristän yläpäätä. Pehmeät seiskasoinnut saavat jäädä ilmaan.',
  },
  rock: {
    bpm: 112,
    kick: 'bd ~ [bd bd] ~',
    snare: '~ sd ~ <sd [sd sd]>',
    hats: 'hh*7 oh',
    bass: '[a1 a1] e2 [g1 g1] d2',
    pad: '[a2,e3] ~ [g2,d3] [d3,a3]',
    reply:
      'Vaihdan taputuksen virveliin ja annan bassorummulle tuplaiskun. Säröinen syntikka soittaa kvinttejä.',
  },
  breaks: {
    bpm: 168,
    kick: 'bd ~ ~ ~ ~ bd ~ ~',
    snare: '~ ~ sd ~ [~ rim] ~ sd <~ rim>',
    hats: '[hh hh]*3 [hh oh]',
    bass: 'a1 ~ ~ [a1 e2] ~ ~ <g1 d2> ~',
    pad: '<[a3,c4,g4] [e3,b3,d4]>',
    reply:
      'Rikon neljän iskun poljennon. Virveli pitää tahdin kasassa ja pitkä basso rauhoittaa nopeaa rytmiä.',
  },
  trap: {
    bpm: 144,
    kick: 'bd ~ ~ [~ bd] ~ ~ bd <~ bd>',
    snare: '~ ~ sd ~',
    hats: '[hh]*3 [hh*4] [hh ~] hh [hh*3] oh',
    bass: 'a1 ~ e2 ~ g1 <~ c2>',
    pad: '<[a3,c4,e4] [f3,a3,c4] [g3,b3,d4] [e3,g3,b3]>',
    reply:
      'Asetan virvelin kolmannelle iskulle. Pitkä subbasso jättää tilaa hi-hatin lyhyille pärinöille.',
  },
}
export const styleWords: [Style, RegExp][] = [
  ['breaks', /drum\s*(and|&|'n')?\s*bass|dnb|jungle|breikbi|breakbeat/],
  ['trap', /\btrap/],
  ['trance', /tranc|transsi/],
  ['house', /house|haussi/],
  ['techno', /techn|tekno/],
  ['disco', /dis[ck]o|funk/],
  ['lofi', /lo[ -]?fi|hip[ -]?hop|hidas ja pehme|chill|downtempo/],
  ['rock', /ro[ck]k|rock/],
]
export function groove(style: Style): Song {
  const song = copy(startSong),
    def = styles[style]
  song.bpm = def.bpm
  for (const id of ['kick', 'snare', 'hats', 'bass', 'pad'] as const) {
    if (def[id]) Object.assign(song.parts[id], { pattern: def[id], enabled: true })
  }
  if (style === 'trance') {
    Object.assign(song.parts.lead, {
      enabled: true,
      pattern: '[a4 e5 c5 e5] [b4 g4 d5 b4] [f4 a4 c5 a4] [e4 a4 c5 <g4 e5>]',
      wave: 'supersaw',
      lpf: 2350,
      gain: 0.39,
    })
    Object.assign(song.parts.pad, { wave: 'strings', lpf: 1800, gain: 0.39 })
  }
  if (style === 'house') Object.assign(song.parts.pad, { wave: 'organ', lpf: 2800 })
  if (style === 'disco') Object.assign(song.parts.pad, { wave: 'epiano', lpf: 3900 })
  if (style === 'techno') Object.assign(song.parts.bass, { lpf: 445, wave: 'acid' })
  if (style === 'rock') Object.assign(song.parts.pad, { wave: 'square', lpf: 1300, room: 0.13 })
  if (style === 'lofi') {
    Object.assign(song.parts.bass, { wave: 'triangle', lpf: 410 })
    Object.assign(song.parts.pad, { wave: 'epiano', lpf: 2100 })
    song.parts.hats.lpf = 7700
  }
  if (style === 'breaks' || style === 'trap')
    Object.assign(song.parts.bass, { wave: style === 'trap' ? 'sub' : 'reese', lpf: 950, gain: 0.8 })
  return song
}
const variations: Record<Track, string[]> = {
  kick: ['bd bd bd [bd ~ bd ~]', 'bd ~ [bd bd] ~', 'bd bd [~ bd] bd', 'bd*4'],
  snare: ['~ cp ~ [cp rim]', '~ sd [~ rim] sd', '~ rim ~ [cp ~ ~ cp]', '~ cp ~ cp'],
  hats: ['[hh oh]*4', '[~ hh] [hh oh] [~ hh] [hh ~ oh hh]', '[hh hh ~]*4', '[~ oh]*4'],
  bass: [
    'a1 [~ e2] a2 [g2 ~] ~ a1 <c2 d2> e2',
    '~ a1 [c2 e2] ~ ~ a1 [g1 g2] ~',
    '[~ a1 a2 e2] [g1 ~ c2 ~] [a1 a2 ~ a1] [~ e2 g2 ~]',
    '[~ a1]*3 [~ <e2 g1>]',
  ],
  pad: [
    '~ [a3,c4,g4] ~ [g3,b3,e4]',
    '<[a3,c4,e4,g4] [f3,a3,c4,e4] [c4,e4,g4,b4] [g3,b3,d4,a4]>',
    '[a3,e4] ~ [~ [g3,d4]] ~',
  ],
  lead: [
    '~ a4 [c5 e5] ~ g4 ~ [b4 <d5 e5>] ~',
    '[a4 c5 e5 b4]*2 [g4 b4 d5 e5] [f4 a4 c5 <b4 e5>]',
    'e5 [~ b4] <c5 d5> ~ [g4 b4] ~ e4 ~',
  ],
}
function vary(song: Song, id: Track) {
  const p = song.parts[id],
    list = variations[id]
  if (p.enabled) p.pattern = list[(list.indexOf(p.pattern) + 1) % list.length]
  p.enabled = true
  if (p.gain === 0) p.gain = startSong.parts[id].gain
}

export function surprise(current: Song, turn = 0): Change {
  const song = copy(current)
  const next = tracks.find((id) => !song.parts[id].enabled)
  const id = next ?? (['hats', 'bass', 'lead', 'snare', 'pad', 'kick'] as const)[turn % 6]
  vary(song, id)
  const replies: Record<Track, string> = {
    kick: 'Tuon tasaisen bassorummun takaisin. Se sitoo muut äänet yhteen.',
    snare: 'Nostan takapotkun esiin. Kuuntele, miten virveli vastaa bassorummulle.',
    hats: 'Vaihdan hi-hatin painotusta. Yläkerta liikkuu nyt tiheämmin.',
    bass: next
      ? 'Lisään joustavan synabasson. Se hyppää oktaavin ylös ja jättää väliin taukoja.'
      : 'Siirrän muutaman bassonuotin pois pääiskulta. Kuuntele, miten veto muuttuu.',
    pad: 'Kokeilen uutta sointukiertoa. Hidas syttyminen jättää tilaa rummuille.',
    lead: 'Nostan esiin lyhyen melodian. Kaiku täyttää sävelten välit.',
  }
  return { song, reply: replies[id] }
}

const aliases: Record<Track, RegExp> = {
  kick: /bassorumm|bassorump|basar|kick|\bbd\b|potku/,
  snare: /virvel|snare|taput|kläp|clap|\bcp\b|\bsd\b/,
  hats: /haitsu|hi[ -]?hat|hattu|hatut|haikka|\bhat(s)?\b|shaker|hihat|pellit/,
  bass: /\bbass(?!or| drum)|synabass|sub[ib]|syntikkabass|sub[ -]?bass/,
  pad: /soin[tn]|harmonia|matto|pads?\b|padit|chord|syntik|synaa|piano/,
  lead: /melodi|melody|liidi|lead|arpe|arppi|riff|soolo|sävelkul|murtosoin/,
}
const additions: Record<Track, string> = {
  kick: 'Asetan bassorummun jokaiselle neljäsosalle.',
  snare: 'Tuon napakan taputuksen toiselle ja neljännelle iskulle.',
  hats: 'Asetan hi-hatin iskujen väleihin.',
  bass: 'Lisään napakan synabasson. Oktaavihyppy tekee siitä joustavan.',
  pad: 'Lisään pehmeät soinnut. Ne vaihtuvat tahdin välein.',
  lead: 'Lisään lyhyen melodian ja annan kaiun vastata sille.',
}
const accord = (items: string[]) =>
  items.length > 1 ? items.slice(0, -1).join(', ') + ' ja ' + items.at(-1) : items[0]

export function localChange(input: string, current: Song, turn = 0): Change {
  const t = input
    .trim()
    .toLocaleLowerCase('fi')
    .replace(/[.!?]+$/, '')
  // Keep the scope of "pois" and "hiljempaa" within their own clauses.
  const clauses = t.split(
    /(?:,\s*|\s+(?:ja|mutta|sekä|and)\s+)(?=lisää|ota |poista|nosta|laske|kiihd|hidasta|nopeuta|vie |tuo |vaihda|laita|tee |jätä|pudota|hiljenn|add |remove |\d{2,3}\s*bpm)/,
  )
  if (clauses.length > 1 && clauses.length <= 4 && !/laula|laule|sing\b/.test(t)) {
    let updated = current
    const answers: string[] = []
    for (const clause of clauses) {
      const step = localChange(clause, updated, turn)
      if (!step.song || step.restoreAfter) {
        answers.length = 0
        break
      }
      updated = step.song
      if (step.transport !== 'stop') answers.push(step.reply)
    }
    if (answers.length && tracks.some((id) => updated.parts[id].enabled))
      return { song: updated, reply: answers.join(' ') }
  }
  if (/^(kumoa|undo|peru|takaisin|palaa edelliseen|edellinen)/.test(t))
    return { reply: 'Palautan edellisen version.', transport: 'undo' }
  if (
    /^(stop|seis|lopeta soitto|pysäytä|hiljaa|tauko|pause|vaimenna kaikki|hiljennä kaikki)(?:$|\s)/.test(
      t,
    ) &&
    !/(\d|tah|impro|jam)/.test(t)
  )
    return { reply: 'Pysäytän soiton. Kuvio on tallessa.', transport: 'stop', improvise: false }
  if (
    /^(aloita alusta|alusta|nollaa|reset|alkuperäinen|palaa alkuun|peruskomppi|vain rummut|pelkät rummut)/.test(
      t,
    )
  )
    return {
      song: copy(startSong),
      reply: 'Palaan tasaiseen rumpukomppiin ja jätän sävelille tilaa.',
      improvise: false,
    }
  if (
    /^(aloita|soita|soita musiikkia|play|start|jatka|käyntiin|anna soida|anna mennä|anna tulla|soitto päälle|jatka soittoa)$/.test(
      t,
    )
  )
    return { reply: 'Laitan kompin soimaan.', transport: 'play' }
  if (/(lopeta|pois|älä|stop).*(improv|jam|itsenä)|improv.*pois/.test(t))
    return { reply: 'Pidän tämän kuvion ennallaan.', improvise: false }
  if (/improvis|jam(mai|mataan)|itseksesi|itsekses|kehitä.*vähitellen|automaatti|omin päin/.test(t))
    return {
      ...surprise(current, turn),
      improvise: true,
      reply: 'Muuntelen yhtä raitaa kahdeksan tahdin välein. Aloitan pienellä muutoksella.',
    }
  if (
    /yllät|om(a|an) (maku|valin)|jotain (uutta|omaa)|surprise|seuraava|oma vuoro|mitä lisäisit/.test(t)
  )
    return surprise(current, turn)
  if (
    /(mitä|mikä|miten|millä|kerro|selitä|kuvaile|what|how).*(soi|teet|tapaht|tempo|bpm|nyt|koodi|käynnissä|kuvio|playing)/.test(
      t,
    )
  ) {
    const active = tracks.filter((id) => current.parts[id].enabled && current.parts[id].gain > 0)
    return {
      reply: active.length
        ? 'Tempo on ' +
          current.bpm +
          ' iskua minuutissa. Mukana ' +
          (active.length === 1 ? 'on ' : 'ovat ') +
          accord(active.map((id) => names[id].toLowerCase())) +
          '. Yksi kierros kestää neljä iskua.'
        : 'Kaikki raidat on vaimennettu. Pyydä vaikka bassorumpu takaisin.',
    }
  }
  if (/(mitä|mikä|miten|kerro|selitä).*(~|tähti|bd|tauk|hh|cp|setcpm|toimi)/.test(t))
    return {
      reply:
        'bd on bassorumpu, cp taputus ja hh hi-hat. Tähti toistaa äänen, joten bd*4 antaa neljä iskua. Aaltoviiva jättää tauon.',
    }
  if (/laula|laule|sing\b/.test(t)) {
    const phrase = input
      .replace(/^.*?(?:laula\w*|laule\w*|sing)\s*/i, '')
      .replace(/^(?:tämä|tää|seuraava|minulle|vocoderilla|kaikuna)\s*/i, '')
      .replace(/^[:\s"”]+|["”]+$/g, '')
      .slice(0, 120)
    const lyric = phrase || 'Yö kantaa, valo vaihtuu. Me liikutaan.'
    return {
      reply: 'Vien äänen vocoderin läpi ja annan sen soida tahdin päällä.',
      lyric,
      transport: 'play',
    }
  }
  if (/selost|kertoja|puhu|puhe|vokood|vocoder|narrat/.test(t)) {
    if (/pois|hiljaa|lopeta|älä|off/.test(t))
      return { reply: 'Jatkan pelkällä tekstillä.', voice: 'off' }
    const voice = /vocod|vokood/.test(t)
      ? 'vocoder'
      : /kaiku|kaikua|kaiul|echo/.test(t)
        ? 'echo'
        : 'talk'
    return {
      reply:
        voice === 'vocoder'
          ? 'Käsittelen puheeni vocoderilla. Syntikka seuraa nyt tavujani.'
          : 'Kerron soittaessa, mitä muutan ja miksi.',
      voice,
    }
  }
  if (/(breikki|break\b|tauolle|pudotus|drop.*pois|tauko|pois.*tahdi)/.test(t)) {
    const song = copy(current)
    const restoreAfter = clamp(
      Number(t.match(/(\d+)\s*(?:tah|bar)/)?.[1]) ||
        (/yhde|yksi/.test(t) ? 1 : /kahdeks/.test(t) ? 8 : /kahde|kaksi/.test(t) ? 2 : 4),
      1,
      16,
    )
    song.parts.kick.enabled = song.parts.bass.enabled = false
    if (!tracks.some((id) => song.parts[id].enabled)) song.parts.hats.enabled = true
    return {
      song,
      restoreAfter,
      reply: 'Jätän basson ja bassorummun pois ' + restoreAfter + ' tahdiksi. Sitten koko komppi palaa.',
    }
  }
  const style = styleWords.find(([, re]) => re.test(t))?.[0]
  const song = style ? groove(style) : copy(current)
  const changes: string[] = style ? [styles[style].reply] : []
  const absolute = t.match(/\b(1\d\d|200|[5-9]\d)\s*(?:bpm|iskua|lyöntiä)?\b/)
  const faster = /nopeam|nopeut|vauhtia|kiihd|faster|nosta.*(?:tempo|bpm)|tempo.*ylös/.test(t)
  const slower = /hitaa|hidast|rauhallise|slower|laske.*(?:tempo|bpm)|tempo.*alas/.test(t)
  if (absolute || faster || slower) {
    const amount = Number(t.match(/\b([1-4]?\d)\s*(bpm|iskua|lyöntiä|$)/)?.[1]) || 6
    song.bpm = clamp(absolute ? Number(absolute[1]) : song.bpm + (faster ? amount : -amount), 50, 200)
    changes.push('Asetan tempoksi ' + song.bpm + ' iskua minuutissa.')
  }
  const ids = tracks.filter(
    (id) =>
      aliases[id].test(t) ||
      (id === 'kick' && t.includes('bass drum')) ||
      (/(\brumm|\brump|drums)/.test(t) && !['bass', 'pad', 'lead'].includes(id)),
  )
  const remove =
    /pois|poista|ilman|jätä pois|mykist|vaimenna|mute\b|remove|take out|lopeta|off\b/.test(t) &&
    !/unmute/.test(t)
  const only = /vain|pelk(k|ä)|only|sooloon|yksin/.test(t)
  const softer = /hiljem|pienemm|vähemm|laske|hiljenn|quieter|alas/.test(t)
  const louder = /kovem|isomm|lujem|enemmän|louder|nosta|voimak/.test(t)
  const space = /kaiku|kaiu|reverb|avaru|tilaa|ilmava|delay|viive|echo/.test(t)
  const dark = /tumm|synke|synkk|pehme|suodat|filtter|dark|matalam/.test(t)
  const bright = /kirkas|kirkkaa|av[aä]a.*(filt|suod)|bright/.test(t)
  const fx = space || dark || bright
  if (!style && ids.length && only) for (const id of tracks) song.parts[id].enabled = ids.includes(id)
  const targets = ids.length
    ? ids
    : fx
      ? tracks.filter((id) => id !== 'kick' && song.parts[id].enabled)
      : []
  const selected = accord(targets.map((id) => names[id].toLowerCase()))
  if (!(style && !remove && !fx)) {
    for (const id of targets) {
      const p = song.parts[id]
      if (remove && !fx) {
        p.enabled = false
        continue
      }
      if (!p.enabled && fx && remove) continue
      if (!p.enabled || !p.gain) {
        p.enabled = true
        if (!p.gain) p.gain = startSong.parts[id].gain
      } else if (!fx && !softer && !louder && !only && !/takaisin|päälle|unmute/.test(t)) vary(song, id)
      if (!fx && softer) p.gain = round(Math.max(0.04, p.gain - 0.16))
      if (!fx && louder) p.gain = round(Math.min(1, p.gain + 0.16))
      if (space) {
        p.room = remove ? 0 : softer ? round(p.room * 0.5) : 0.51
        p.delay = remove ? 0 : softer ? round(p.delay * 0.5) : 0.32
      }
      if (dark || bright)
        p.lpf = remove ? 0 : bright ? 10000 : id === 'bass' ? 340 : id === 'hats' ? 6600 : 1200
      if (id === 'lead' && /arp|murto/.test(t)) p.pattern = variations.lead[1]
      if (id === 'bass' && /syvä|matala|sub|pehme/.test(t)) p.wave = 'sine'
      if (id === 'hats' && /tihe|nopea|16/.test(t)) p.pattern = 'hh*16'
      if (id === 'snare' && /virvel|snare/.test(t)) p.pattern = '~ sd ~ sd'
    }
    if (targets.length) {
      if (fx) {
        if (ids.length === 1 && !current.parts[ids[0]].enabled && !remove)
          changes.push(additions[ids[0]].split('.')[0] + '.')
        changes.push(
          remove
            ? 'Poistan tehosteen.'
            : space
              ? softer
                ? 'Puolitan kaiun ja viiveen määrän.'
                : 'Lisään tilaa ja tempoon osuvan viiveen.'
              : bright
                ? 'Avaan suodinta, jotta ylä-äänet erottuvat.'
                : 'Pehmennän ääntä leikkaamalla korkeita taajuuksia.',
        )
      } else if (remove) changes.push('Nyt jää pois ' + selected + '.')
      else if (softer || louder)
        changes.push(
          'Säädän voimakkuutta. ' +
            names[targets[0]] +
            ' on nyt ' +
            Math.round(song.parts[targets[0]].gain * 100) +
            ' prosentissa.',
        )
      else if (only)
        changes.push('Nyt mukana ' + (targets.length > 1 ? 'ovat vain ' : 'on vain ') + selected + '.')
      else if (targets.length > 1)
        changes.push('Tuon mukaan useamman raidan. Nyt mukana ovat ' + selected + '.')
      else if (current.parts[targets[0]].enabled)
        changes.push('Vaihdan kuviota. ' + names[targets[0]] + ' saa uuden rytmin.')
      else changes.push(additions[targets[0]])
    }
  }
  if (changes.length) {
    if (!tracks.some((id) => song.parts[id].enabled))
      return {
        song,
        reply: 'Kaikki raidat ovat nyt pois päältä. Pysäytän soiton.',
        transport: 'stop',
        improvise: false,
      }
    return { song, reply: changes.join(' ') }
  }
  return {
    reply: browserEdition
      ? 'Kokeile ”lisää basso”, ”128 BPM” tai ”sovita 32 tahtia”.'
      : 'Paikallistilassa tunnistan esimerkiksi pyynnöt ”lisää basso”, ”tee breikki” ja ”128 BPM”. Vapaammin voit jutella GPT-tilassa.',
  }
}
