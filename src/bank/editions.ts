import { part, type Song, type Wave } from '../music/score.ts'
import { liveMix } from '../music/motion.ts'
import { defaultForm } from '../music/form.ts'
import type { Version } from '../library.ts'
import type { Movement } from '../music/arrangement.ts'

// Original Strudel mini-notation studies for this instrument. Each entry has
// a performed form, dry score and an independently analyzable groove.
type Study = {
  title: string
  style: string
  bpm: number
  drums: [string, string, string]
  bass: [Wave, string]
  chords: [Wave, string]
  lead: [Wave, string]
  // texture, arpeggio, filter, space, echo, drive, kick duck
  mix: [number, number, number, number, number, number, number]
}
const pieces: Study[] = [
  {
    title: 'Copper Halo',
    style: 'Disco',
    bpm: 120,
    drums: [
      'bd*4',
      '~ [cp ~] [~ rim] <cp [cp ~ sd ~]>',
      '[sh hh oh ~] [hh ~ oh hh] [~ hh oh hh] [~ <oh tb>]',
    ],
    bass: [
      'octave',
      '<[a1 e2 ~ a2 g2 ~ e2 g2] [f1 ~ c2 f2 ~ a2 c2 e2] [g1 ~ g2 d2 ~ b1 d2 g2] [d2 ~ a1 d3 c3 ~ a2 e2]>',
    ],
    chords: ['epiano_shine', '<[a3,c4,e4,g4] [f3,a3,c4,e4] [g3,b3,d4,f4] [d3,a3,c4,e4]>'],
    lead: [
      'clav',
      '<[~ e5 ~ [c5 b4] ~ a4 c5 ~] [~ a4 ~ ~ e5 c5 ~ g4] [b4 ~ d5 ~ ~ b4 g4 a4] [~ f4 a4 ~ ~ [d5 c5] a4 ~]>',
    ],
    mix: [0.65, 0.43, 0.81, 0.41, 0.32, 0.22, 0.52],
  },
  {
    title: 'Night Ferry',
    style: 'Deep house',
    bpm: 123,
    drums: [
      'bd bd bd <bd [bd ~ bd ~]>',
      '~ cp [~ rim] cp',
      '[~ oh] [hh sh oh ~] [~ hh oh sh] [hh ~ oh ~]',
    ],
    bass: [
      'rubber',
      '<[~ d2 ~ a1 ~ f2 ~ c2] [~ bb1 ~ f2 ~ bb2 a2 ~] [~ g1 d2 ~ g2 ~ ~ d2] [~ a1 ~ c2 e2 ~ a2 ~]>',
    ],
    chords: [
      'organ_velvet',
      '<[~ [d3,f3,a3,c4] ~ [~ [d3,f3,c4]]] [~ [bb2,d3,f3,a3] ~ ~] [~ [g3,bb3,d4] ~ [g3,d4]] [~ [a3,c4,e4,g4] ~ ~]>',
    ],
    lead: [
      'marimba',
      '<[f4 ~ ~ a4 ~ c5 ~ a4] [d5 ~ a4 ~ ~ ~ f4 ~] [g4 ~ d5 bb4 ~ a4 ~ ~] [c5 ~ e5 ~ d5 c5 ~ a4]>',
    ],
    mix: [0.68, 0.22, 0.68, 0.59, 0.37, 0.19, 0.68],
  },
  {
    title: 'Carbon Rain',
    style: 'Techno',
    bpm: 134,
    drums: ['bd*4', '~ rim ~ <cp [rim sd]>', '[hh sh oh hh] [hh hh oh ~] [hh sh oh hh] [hh ~ oh sh]'],
    bass: ['acid_snap', '[~ e2 e1 ~] [~ e2 ~ <b1 d2>] [~ e2 ~ g2] [e1 ~ b1 ~]'],
    chords: ['brass', '[e3,b3,g4] ~ ~ <~ [d3,a3,e4]>'],
    lead: [
      'steel',
      '<[~ b4 ~ e5 ~ g4 ~ d5] [e5 ~ ~ b4 ~ g4 ~ ~] [~ b4 ~ e5 d5 ~ ~ b4] [~ ~ [g4 b4] ~ d5 ~ e5 ~]>',
    ],
    mix: [0.31, 0.61, 0.72, 0.44, 0.49, 0.59, 0.73],
  },
  {
    title: 'Distant Buoys',
    style: 'Ambient',
    bpm: 76,
    drums: ['bd ~ ~ <~ bd>', '~ ~ rim ~', '[~ sh] ~ [~ hh] [~ <~ sh>]'],
    bass: ['sub', '<[c2 ~ g1 ~] [ab1 ~ ~ eb2] [f1 ~ c2 ~] [bb1 ~ f2 ~]>'],
    chords: ['haze', '<[c3,g3,eb4,d4] [ab2,eb3,c4,g4] [f3,c4,eb4,g4] [bb2,f3,c4,d4]>'],
    lead: ['flute_velvet', '<[g4 ~ eb5 ~] [~ c5 ~ g4] [f4 ~ [g4 c5] ~] [~ d5 c5 ~]>'],
    mix: [0.88, 0.17, 0.57, 0.79, 0.51, 0.09, 0.19],
  },
  {
    title: 'Paper Satellites',
    style: 'Lo-fi',
    bpm: 86,
    drums: ['bd ~ [~ bd] <~ [bd ~]>', '~ sd [~ rim] [sd ~ ~ rim]', '[hh ~ sh] [~ hh] [hh ~ hh] [~ sh]'],
    bass: ['upright', '<[g1 ~ d2 [f2 ~]] [c2 ~ g1 bb1] [f1 c2 ~ a1] [bb1 ~ d2 ~]>'],
    chords: ['tape', '<[g3,bb3,d4,f4] [c3,g3,bb3,eb4] [f3,a3,c4,e4] [bb2,f3,a3,d4]>'],
    lead: [
      'vibes',
      '<[~ d5 bb4 ~ a4 ~ g4 ~] [~ g4 bb4 ~ ~ eb5 c5 ~] [a4 ~ e5 ~ ~ c5 ~ ~] [~ f4 a4 ~ d5 ~ c5 ~]>',
    ],
    mix: [0.6, 0.24, 0.55, 0.49, 0.39, 0.33, 0.31],
  },
  {
    title: 'Vector Tide',
    style: 'Drum & bass',
    bpm: 171,
    drums: [
      'bd ~ ~ <~ bd> ~ bd ~ ~',
      '~ ~ sd ~ [~ rim] ~ sd <~ rim>',
      '[hh sh hh hh] [hh ~ oh hh] [hh hh ~ sh] [hh ~ oh sh]',
    ],
    bass: [
      'reese',
      '<[f#1 ~ ~ c#2 ~ ~ e2 ~] [d2 ~ a1 ~ ~ d2 ~ e2] [a1 ~ e2 ~ ~ ~ a2 ~] [e2 ~ ~ b1 ~ e2 ~ ~]>',
    ],
    chords: ['strings', '<[f#3,a3,c#4,e4] [d3,f#3,a3,c#4] [a2,e3,b3,c#4] [e3,g#3,b3,d4]>'],
    lead: [
      'reed',
      '<[~ c#5 ~ a4 ~ e5 c#5 ~] [f#4 ~ ~ a4 ~ ~ ~ e5] [c#5 ~ b4 c#5 ~ a4 ~ ~] [g#4 ~ b4 ~ e5 ~ b4 ~]>',
    ],
    mix: [0.72, 0.27, 0.87, 0.53, 0.27, 0.35, 0.46],
  },
  {
    title: 'Plasma Garden',
    style: 'Trance',
    bpm: 139,
    drums: ['bd*4', '~ cp ~ <cp [cp sd]>', '[hh ~ oh hh] [sh hh oh hh] [hh ~ oh hh] [hh sh oh ~]'],
    bass: ['fmbass', '<[~ b1 b2 b1]*4 [~ g1 g2 g1]*4 [~ d2 d3 d2]*4 [~ a1 a2 a1]*4>'],
    chords: ['supersaw_velvet', '<[b3,d4,f#4,a4] [g3,b3,d4,f#4] [d3,a3,d4,f#4] [a3,c#4,e4,b4]>'],
    lead: [
      'pluck_shine',
      '<[f#4 b4 d5 b4 a4 f#4 d5 b4] [g4 b4 d5 f#5 g5 d5 b4 a4] [f#4 a4 d5 f#5 e5 d5 a4 f#4] [e4 a4 b4 c#5 e5 b4 a4 e4]>',
    ],
    mix: [0.54, 0.26, 0.88, 0.57, 0.42, 0.23, 0.76],
  },
  {
    title: 'Hollow Glass',
    style: 'Trap',
    bpm: 145,
    drums: [
      'bd ~ ~ [~ bd] ~ ~ bd <~ bd>',
      '~ [~ rim] sd ~',
      '[hh hh] [hh*3 hh] [oh ~] [hh hh hh <hh hh*3>]',
    ],
    bass: ['sub_snap', '<[c2 ~ ~ [g1 c2] ~ ~ bb1 ~] [ab1 ~ ~ eb2 ~ ~ g1 ~]>'],
    chords: ['choir', '<[c3,eb3,g3,bb3] [ab2,c3,eb3,g3]>'],
    lead: ['koto', '<[g4 ~ [eb5 d5] c5 ~ bb4 ~ ~] [~ g4 ~ c5 eb5 ~ bb4 ~]>'],
    mix: [0.67, 0.31, 0.78, 0.62, 0.48, 0.47, 0.42],
  },
  {
    title: 'Slow Comet',
    style: 'Dub',
    bpm: 94,
    drums: ['~ ~ bd <~ [~ bd]>', '~ [~ rim] sd ~', '[hh sh] [~ hh] [hh sh] [~ <hh oh>]'],
    bass: ['rubber_velvet', '<[e2 ~ ~ b1 g1 ~ b1 ~] [a1 ~ e2 ~ ~ g2 e2 ~]>'],
    chords: ['organ', '<[~ [e3,g3,b3] ~ [e3,g3,d4]] [~ [a3,c4,e4] ~ [a3,e4]]>'],
    lead: ['brass_velvet', '<[~ ~ g4 b4 ~ ~ ~ ~] [c5 ~ ~ a4 ~ g4 e4 ~]>'],
    mix: [0.56, 0.14, 0.63, 0.61, 0.81, 0.31, 0.27],
  },
  {
    title: 'Lunar Steps',
    style: 'Garage',
    bpm: 131,
    drums: [
      'bd ~ ~ [~ bd] ~ bd ~ [~ bd]',
      '~ [cp ~] [~ rim] cp',
      '[~ hh sh] [~ oh] [hh ~ sh] [~ <oh hh>]',
    ],
    bass: ['warp', '<[a1 ~ e2 ~ ~ a2 g2 ~] [f1 ~ c2 ~ g1 ~ d2 ~]>'],
    chords: ['epiano_snap', '<[~ [a3,c4,e4] ~ [g3,b3,e4]] [~ [f3,a3,c4] [~ [g3,b3,d4]] ~]>'],
    lead: ['celesta', '<[e5 ~ c5 ~ a4 ~ b4 c5] [c5 ~ ~ a4 d5 b4 g4 ~]>'],
    mix: [0.45, 0.43, 0.84, 0.42, 0.39, 0.25, 0.6],
  },
  {
    title: 'Radiant Moss',
    style: 'Organic house',
    bpm: 115,
    drums: [
      'bd bd bd <bd [~ bd]>',
      '[~ lt] rim [~ mt] [cp ht ~ rim]',
      '[sh sh sh hh] [~ oh] [sh hh sh sh] [hh oh]',
    ],
    bass: ['upright_snap', '<[d2 ~ a1 ~ f2 ~ a1 c2] [g1 ~ d2 ~ bb1 ~ d2 ~]>'],
    chords: ['nylon', '<[d3,a3,c4,f4] [g3,bb3,d4,f4]>'],
    lead: ['kalimba', '<[a4 d5 ~ f4 a4 ~ e5 d5] [bb4 ~ d5 g4 f4 ~ bb4 ~]>'],
    mix: [0.75, 0.41, 0.73, 0.52, 0.33, 0.17, 0.48],
  },
  {
    title: 'Electric Quarry',
    style: 'Rock',
    bpm: 111,
    drums: ['bd ~ [bd bd] [~ bd]', '~ sd [~ rim] <sd [sd sd]>', '[rd hh] [rd hh] [rd rd] [rd <oh cr>]'],
    bass: ['buzz', '<[e2 e2 b1 e2 g2 b1 ~ e2] [d2 a1 d2 ~ a1 ~ e2 a1]>'],
    chords: ['clav', '<[[e3,b3] ~ [g3,d4] [e3,b3]] [[d3,a3] ~ [a3,e4] ~]>'],
    lead: ['solo', '<[b4 ~ g4 a4 ~ e4 g4 ~] [a4 ~ d5 b4 ~ a4 ~ e4]>'],
    mix: [0.46, 0.19, 0.84, 0.38, 0.26, 0.65, 0.16],
  },
]
// A second phrase for the return. The pitches follow the harmony of the
// corresponding score, including flats, raised leading notes and rests.
const answers: [Wave, string][] = [
  [
    'pluck_shine',
    '<[e5 ~ [g5 e5] ~ c5 e5 ~ a4] [a4 ~ c5 ~ ~ [e5 g5] e5 c5] [b4 d5 ~ [b4 g4] ~ d5 f5 ~] [e5 d5 ~ c5 a4 ~ f4 a4]>',
  ],
  [
    'vibes',
    '<[d5 f5 ~ c5 a4 ~ ~ f4] [~ f4 a4 ~ d5 c5 ~ a4] [bb4 ~ g4 d5 ~ f5 ~ d5] [~ e5 ~ c5 a4 c5 ~ e5]>',
  ],
  ['solo_snap', '[~ e5 ~ b4] [g4 ~ b4 ~] [~ e5 b4 ~] [<g5 d5> ~ <e5 b4> ~]'],
  ['bell_velvet', '<[~ g4 d5 ~] [c5 g4 ~ ~] [~ c5 ~ eb5] [~ f4 ~ bb4]>'],
  [
    'kalimba_velvet',
    '<[bb4 d5 ~ ~ g4 ~ a4 ~] [~ g4 eb4 ~ bb4 ~ g4 c5] [e5 ~ ~ c5 a4 ~ c5 ~] [bb4 ~ d5 ~ c5 ~ f4 ~]>',
  ],
  [
    'pluck_wide',
    '<[c#5 ~ a4 ~ e5 f#5 ~ a4] [a4 d5 ~ f#5 ~ ~ e5 c#5] [b4 a4 ~ e5 c#5 ~ b4 ~] [~ g#4 b4 ~ e5 d5 b4 ~]>',
  ],
  [
    'supersaw',
    '<[b4 d5 ~ f#5 ~ d5 a4 ~] [b4 ~ d5 ~ g5 f#5 d5 ~] [a4 d5 f#5 ~ ~ a5 f#5 d5] [e5 ~ b4 c#5 ~ e5 c#5 ~]>',
  ],
  ['whistle', '<[~ g4 ~ ~ bb4 ~ c5 g4] [~ c5 eb5 ~ ~ g4 ~ c5]>'],
  ['flute', '<[~ g4 b4 ~ e5 ~ d5 b4] [~ a4 e5 ~ c5 b4 ~ a4]>'],
  ['pluck_hollow', '<[~ c5 ~ e5 [g5 e5] ~ b4 ~] [a4 ~ c5 ~ b4 d5 ~ g4]>'],
  ['marimba', '<[d5 ~ f5 ~ ~ a4 e5 c5] [~ bb4 d5 ~ f5 g5 ~ d5]>'],
  ['solo_wide', '<[e4 b4 ~ [g4 a4] b4 ~ e5 d5] [~ a4 d5 a4 ~ c#5 e5 a4]>'],
]
export function scorePhrases(index: number, sections: Movement[]): Movement[] {
  const [wave, pattern] = answers[index]
  return sections.map((section) => {
    if (section.changes || section.lines) return section
    switch (section.kind) {
      case 'intro':
        return { ...section, changes: { lead: { lpf: 1350, room: 0.44, delay: 0.42 } } }
      case 'break':
      case 'bridge':
        return {
          ...section,
          changes: {
            lead: { wave, pattern, lpf: 2150, gain: 0.285, delay: 0.53, room: 0.54 },
            pad: { room: 0.61 },
          },
        }
      case 'chorus':
      case 'drop':
        return {
          ...section,
          changes: {
            lead: { wave, pattern, lpf: 4900, gain: index === 6 ? 0.35 : 0.435, delay: 0.29 },
            hats: { room: 0.19 },
          },
        }
      default:
        return section
    }
  })
}
export function edition(index: number): Version {
  const x = pieces[index]
  const [bed, arp, filter, space, echo, drive, duck] = x.mix
  const song: Song = {
    bpm: x.bpm,
    fx: liveMix({ bed, arp, filter, space, echo, drive }),
    parts: {
      kick: part(x.drums[0], 0.85),
      snare: part(x.drums[1], 0.54, { room: 0.16, delay: index === 8 ? 0.34 : 0.045 }),
      hats: part(x.drums[2], 0.37, { room: 0.09, lpf: index === 4 ? 7600 : 14900 }),
      bass: part(x.bass[1], 0.72, { wave: x.bass[0], lpf: 1050, duck }),
      pad: part(x.chords[1], 0.43, { wave: x.chords[0], lpf: 3300, room: 0.32, delay: 0.1, duck }),
      lead: part(x.lead[1], 0.4, {
        wave: x.lead[0],
        lpf: 5400,
        room: 0.25,
        delay: 0.27,
        duck: Math.round(duck * 60) / 100,
      }),
    },
  }
  return {
    title: x.title,
    style: x.style,
    song,
    sections: scorePhrases(
      index,
      defaultForm([24, 32, 32, 16, 16, 32, 32, 24, 16, 24, 24, 24][index], [4, 8, 11].includes(index)),
    ),
  }
}
export const originals = pieces.map((_, i) => edition(i))
