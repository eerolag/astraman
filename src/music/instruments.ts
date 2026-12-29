// The player, score, sound picker and model share this vocabulary.
// Wave IDs are stable because they are part of saved scores.
export const basics = ['sawtooth', 'triangle', 'sine', 'square'] as const
export const patches = [
  'sub',
  'reese',
  'acid',
  'epiano',
  'piano',
  'organ',
  'strings',
  'supersaw',
  'pluck',
  'bell',
  'marimba',
  'rubber',
  'fmbass',
  'upright',
  'octave',
  'buzz',
  'warp',
  'clav',
  'brass',
  'choir',
  'tape',
  'celesta',
  'reed',
  'haze',
  'nylon',
  'flute',
  'vibes',
  'kalimba',
  'koto',
  'whistle',
  'solo',
  'steel',
] as const
export type Role = 'bass' | 'pad' | 'lead'
type Text = readonly [en: string, fi: string]
type Timbre = {
  title: Text
  sound: Text
  role: Role
  register: string
  match: RegExp
}
export const instruments: Record<Foundation, Timbre> = {
  sub: {
    title: ['Sub bass', 'Subbasso'],
    role: 'bass',
    register: 'C1–B2',
    sound: ['Rounded low end with a clean attack', 'Pehmeä pohja, selkeä alku'],
    match: /\bsub(?:[- ]?bass(?:o[ai]*)?)?\b/,
  },
  reese: {
    title: ['Reese bass', 'Reese-basso'],
    role: 'bass',
    register: 'C1–B2',
    sound: ['Detuned growl for long bass notes', 'Elävä murina pitkille bassoäänille'],
    match: /\breese/,
  },
  acid: {
    title: ['Acid bass', 'Acid-basso'],
    role: 'bass',
    register: 'C2–B3',
    sound: ['Resonant bite for rolling bass lines', 'Pureva suodin nopeisiin bassokuvioihin'],
    match: /\bacid\b|acidbass/,
  },
  epiano: {
    title: ['Electric piano', 'Sähköpiano'],
    role: 'pad',
    register: 'C3–B5',
    sound: ['Warm FM keys for syncopated chords', 'Lämmin FM-sävy rytmikkäisiin sointuihin'],
    match: /\bsähköpian|\belectric piano|\be[\s-]?piano|\bfm keys/,
  },
  piano: {
    title: ['Felt piano', 'Huopapiano'],
    role: 'pad',
    register: 'C3–B5',
    sound: ['Soft hammer and a fading tail', 'Pehmeä vasaranisku ja hiipuva sointi'],
    match: /\b(?:felt |huopa)?piano/,
  },
  organ: {
    title: ['Organ', 'Sähköurut'],
    role: 'pad',
    register: 'C3–B5',
    sound: ['Held chords with a spinning shimmer', 'Pitkät soinnut, pyörivä vivahde'],
    match: /\b(?:tonewheel )?organ\b|\b(?:sähkö)?ur(?:ut|ku|ui)/,
  },
  strings: {
    title: ['Strings', 'Jouset'],
    role: 'pad',
    register: 'C3–B5',
    sound: ['Slow swell for breaks and builds', 'Hitaasti aukeava sointi breikkeihin'],
    match: /\bstrings?\b|\bjous(?:et|i|ia|il|is)/,
  },
  supersaw: {
    title: ['Supersaw', 'Supersaw'],
    role: 'lead',
    register: 'C3–B5',
    sound: ['Wide layers for a trance drop', 'Leveä kerrossoundi trancedroppiin'],
    match: /\bsuper[\s-]?saw/,
  },
  pluck: {
    title: ['Pluck', 'Näppäilysyna'],
    role: 'lead',
    register: 'C3–B5',
    sound: ['Short, bright arpeggios', 'Lyhyt ja kirkas arpeggiosoundi'],
    match: /\bpluck|\bnäppäily/,
  },
  bell: {
    title: ['FM bell', 'FM-kello'],
    role: 'lead',
    register: 'C4–B5',
    sound: ['Glassy, ringing answers to the melody', 'Lasinen, pitkään soiva aksentti'],
    match: /\b(?:fm[ -]?)?(?:bells?\b|kello)/,
  },
  marimba: {
    title: ['Marimba', 'Marimba'],
    role: 'lead',
    register: 'C3–B5',
    sound: ['Wooden attack for rhythmic hooks', 'Puinen isku rytmikkäisiin melodioihin'],
    match: /\bmarimba/,
  },
  rubber: {
    title: ['Rubber bass', 'Kumibasso'],
    role: 'bass',
    register: 'C1–B2',
    sound: ['Elastic pitch drop for funk and garage', 'Joustava sävelen lasku funkiin ja garageen'],
    match: /\brubber bass|\bkumibass/,
  },
  fmbass: {
    title: ['FM bass', 'FM-basso'],
    role: 'bass',
    register: 'C1–B2',
    sound: ['Clean metallic punch for syncopated riffs', 'Metallinen isku synkopoituihin riffeihin'],
    match: /\bfm[- ]?bass/,
  },
  upright: {
    title: ['Upright bass', 'Kontrabasso'],
    role: 'bass',
    register: 'C1–B2',
    sound: ['Woody plucked body for walking bass', 'Puinen näppäily kävelevään bassoon'],
    match: /\bupright|\bdouble bass|\bkontrabass/,
  },
  octave: {
    title: ['Octave bass', 'Oktaavibasso'],
    role: 'bass',
    register: 'C1–B2',
    sound: ['Two registers in step for disco', 'Kaksi oktaavia samassa diskorytmissä'],
    match: /\boctave bass|\boktaavibass/,
  },
  buzz: {
    title: ['Fuzz bass', 'Säröbasso'],
    role: 'bass',
    register: 'C1–B2',
    sound: ['Rough square harmonics for rock and electro', 'Karhea kanttiaalto rockiin ja elektroon'],
    match: /\bfuzz bass|\bsäröbass/,
  },
  warp: {
    title: ['Wobble bass', 'Wobble-basso'],
    role: 'bass',
    register: 'C1–B2',
    sound: ['Moving resonant filter for broken beats', 'Liikkuva suodin rikottuun rytmiin'],
    match: /\bwobble/,
  },
  clav: {
    title: ['Clavinet', 'Klavinetti'],
    role: 'pad',
    register: 'C2–B4',
    sound: ['Dry string snap for short funk chords', 'Kuiva kieli-isku lyhyisiin funksointuihin'],
    match: /\bclav|\bklavinet/,
  },
  brass: {
    title: ['Synth brass', 'Synatorvet'],
    role: 'pad',
    register: 'C2–B4',
    sound: ['Brassy filter lift for chord hooks', 'Nouseva torvisoundi sointukoukkuihin'],
    match: /\b(?:synth )?brass|\b(?:syna)?torv/,
  },
  choir: {
    title: ['Choir', 'Kuoro'],
    role: 'pad',
    register: 'C3–B5',
    sound: ['Vowel resonance behind a lead', 'Vokaalimainen sointi melodian taakse'],
    match: /\bchoir|\bkuoro/,
  },
  tape: {
    title: ['Tape keys', 'Nauhakoskettimet'],
    role: 'pad',
    register: 'C3–B5',
    sound: ['Soft pitch drift for lo-fi chords', 'Huojuva vire lo-fi-sointuihin'],
    match: /\btape keys|\bnauhakosket/,
  },
  celesta: {
    title: ['Celesta', 'Celesta'],
    role: 'pad',
    register: 'C4–B5',
    sound: ['Tiny chiming hammers for high chords', 'Helisevä vasaranisku korkeisiin sointuihin'],
    match: /\bcelest/,
  },
  reed: {
    title: ['Reed organ', 'Harmoni'],
    role: 'pad',
    register: 'C3–B5',
    sound: ['Reedy sustained air for folk harmonies', 'Hengittävä paljesointi pitkiin sointuihin'],
    match: /\breed organ|\bharmoni(?:n|lla|$)/,
  },
  haze: {
    title: ['Ambient pad', 'Usvamatto'],
    role: 'pad',
    register: 'C3–B5',
    sound: ['Slow fifths across a spacious breakdown', 'Hitaasti aukeavat kvintit avaraan breikkiin'],
    match: /\bambient pad|\busvamat/,
  },
  nylon: {
    title: ['Nylon guitar', 'Nylonkitara'],
    role: 'pad',
    register: 'C2–B4',
    sound: ['Rounded string attack for arpeggios', 'Pyöreä kieliääni murtosointuihin'],
    match: /\b(?:nylon )?guitar|\b(?:nylon)?kitar/,
  },
  flute: {
    title: ['Flute', 'Huilu'],
    role: 'lead',
    register: 'C4–B5',
    sound: ['Breathy vibrato for lyrical lines', 'Ilmava vibrato laulavaan melodiaan'],
    match: /\bflute|\bhuilu/,
  },
  vibes: {
    title: ['Vibraphone', 'Vibrafoni'],
    role: 'lead',
    register: 'C3–B5',
    sound: ['Shimmering mallets with a slow tremolo', 'Metallilevyjen sointi ja hidas tremolo'],
    match: /\bvibraphone|\bvibrafon/,
  },
  kalimba: {
    title: ['Kalimba', 'Kalimba'],
    role: 'lead',
    register: 'C4–B5',
    sound: ['Brief, springy thumb piano accents', 'Lyhyt ja kimmoisa peukalopianon ääni'],
    match: /\bkalimb/,
  },
  koto: {
    title: ['Zither', 'Sitra'],
    role: 'lead',
    register: 'C3–B5',
    sound: ['Bending plucked strings for fast runs', 'Taipuva kieliääni nopeisiin juoksutuksiin'],
    match: /\bzither|\bsitra/,
  },
  whistle: {
    title: ['Whistle', 'Vihellys'],
    role: 'lead',
    register: 'C4–B6',
    sound: ['Sliding tone above a busy rhythm', 'Liukuva vihellys tiheän rytmin päälle'],
    match: /\bwhistle|\bvihel/,
  },
  solo: {
    title: ['Pulse lead', 'Pulssisyna'],
    role: 'lead',
    register: 'C3–B5',
    sound: ['Nasal pulse with a slow pitch wobble', 'Kapea pulssisoundi ja hidas vibrato'],
    match: /\bpulse lead|\bpulssisyn/,
  },
  steel: {
    title: ['Steel pan', 'Teräsrumpu'],
    role: 'lead',
    register: 'C3–B5',
    sound: ['Hollow ringing strikes for melodic percussion', 'Ontto, soiva isku melodisiin rytmeihin'],
    match: /\bsteel ?pan|\bteräsrump/,
  },
  sawtooth: {
    title: ['Sawtooth', 'Saha-aalto'],
    role: 'bass',
    register: 'C1–B5',
    sound: ['Bright, rich in harmonics', 'Kirkas, paljon ylä-ääniä'],
    match: /\bsawtooth|\bsaha[ -]?aal/,
  },
  square: {
    title: ['Square', 'Kanttiaalto'],
    role: 'lead',
    register: 'C2–B5',
    sound: ['Hollow, retro pulse', 'Ontto retrosävy'],
    match: /\bsquare\b|\bkantti[ -]?aal/,
  },
  sine: {
    title: ['Sine', 'Siniaalto'],
    role: 'bass',
    register: 'C1–B5',
    sound: ['Pure and smooth', 'Puhdas, pyöreä perussävy'],
    match: /\bsine\b|\bsini[ -]?aal/,
  },
  triangle: {
    title: ['Triangle', 'Kolmioaalto'],
    role: 'pad',
    register: 'C2–B5',
    sound: ['Soft and clear for layered parts', 'Hento ja selkeä kerrostettuna'],
    match: /\btriangle\b|\bkolmio[ -]?aal/,
  },
}
export const foundations = [...patches, ...basics] as const
export const colors = {
  velvet: {
    title: ['Velvet', 'Sametti'],
    hint: ['warm, muted highs', 'lämmin, pehmeä yläpää'],
    match: /\b(?:warm|mellow|soft|dark|velvet|pehme|tumm|lämmi|samet)/,
  },
  snap: {
    title: ['Snap', 'Napakka'],
    hint: ['short, fast decay', 'lyhyt sointi, terävä alku'],
    match: /\b(?:short|tight|snap|dry|staccato|punch|lyhy|napak|tiuk|kuiva|iskum)/,
  },
  shine: {
    title: ['Shine', 'Kirkas'],
    hint: ['bright octave accent', 'kirkas oktaaviaksentti'],
    match: /\b(?:bright|shine|spark|crisp|kirk|helis|hele)/,
  },
  hollow: {
    title: ['Hollow', 'Ontto'],
    hint: ['hollow odd harmonics', 'ontto, parittomia yläsäveliä'],
    match: /\b(?:hollow|woody|ontto|onton|puinen|puis)/,
  },
  wide: {
    title: ['Wide', 'Leveä'],
    hint: ['wide detuned pair', 'leveä, huojuva pari'],
    match: /\b(?:wide|stereo|unison|leve|laaj|avara)/,
  },
  swell: {
    title: ['Swell', 'Kaari'],
    hint: ['slow rise, long tail', 'hidas alku, pitkä häntä'],
    match: /\b(?:swell|slow|long|lush|float|pitk|hidas|hitaas|leiju|kaari)/,
  },
  motion: {
    title: ['Motion', 'Syke'],
    hint: ['tremolo in tempo', 'tempossa sykkivä tremolo'],
    match: /\b(?:motion|pulsing|movement|tremolo|rhythmic|liikku|sykki|syke|rytmi(k|s))/,
  },
} as const
export type Color = keyof typeof colors
export type Family = (typeof patches)[number]
export type Foundation = (typeof foundations)[number]
export type Patch = Family | `${Family}_${Color}`
export type Preset = Patch | (typeof basics)[number]
export type Wave = Preset | `${string}__${Family}`
export const shades = Object.keys(colors) as Color[]
export const waves: Preset[] = [
  ...foundations,
  ...patches.flatMap((id) => shades.map((color) => colored(id, color))),
]
const families = '(?:' + patches.join('|') + ')'
export const wavePattern = new RegExp(
  '^(?:' +
    basics.join('|') +
    '|' +
    families +
    '(?:_(?:' +
    shades.join('|') +
    '))?(?:__' +
    families +
    ')?)$',
)
export function isWave(id: string): id is Wave {
  return wavePattern.test(id)
}
export function isFamily(name: Foundation): name is Family {
  return !basics.some((b) => name === b)
}
export function isPatch(name: Preset): name is Patch {
  return !basics.some((b) => name === b)
}
export function colored(name: Family, color: Color): Patch {
  return `${name}_${color}`
}
export function combine(first: Patch, second: Family): Wave {
  return `${first}__${second}`
}
export function soundParts(id: Wave) {
  const [base, layer] = id.split('__')
  const [family, color] = base.split('_')
  return {
    base: base as Preset,
    family: family as Foundation,
    color: color as Color | undefined,
    layer: layer as Family | undefined,
  }
}
export function describeWave(wave: Wave) {
  const { family, color, layer } = soundParts(wave)
  const base = instruments[family]
  const title = (index: 0 | 1) =>
    base.title[index] +
    (color ? ' · ' + colors[color].title[index] : '') +
    (layer ? ' + ' + instruments[layer].title[index] : '')
  const sound = (index: 0 | 1) => (color ? colors[color].hint[index] : base.sound[index])
  return {
    title: [title(0), title(1)] as Text,
    sound: [sound(0), sound(1)] as Text,
    role: base.role,
    register: base.register,
  }
}
export const soundGuide =
  foundations
    .map((id) => {
      const v = instruments[id]
      return id + ' (' + v.role + ', ' + v.register + ') ' + v.sound[0]
    })
    .join('. ') +
  '. For any family except sine, sawtooth, triangle and square, add ONE optional suffix for timbre: ' +
  shades.map((id) => '_' + id + ' ' + colors[id].hint[0]).join(', ') +
  '. To design an original hybrid, append __ followed by a different plain family as a quiet second layer, e.g. epiano_velvet__bell. No more than one secondary layer. No layering the four basic waveforms.'

export const drumColors = {
  sd: { track: 'snare', title: ['Snare', 'Virveli'], match: /\bsnare|\bvirvel/ },
  cp: { track: 'snare', title: ['Clap', 'Taputus'], match: /\bclap|\btaputu/ },
  rim: { track: 'snare', title: ['Rimshot', 'Reunaisku'], match: /\brimshot|\breunaisku/ },
  toms: { track: 'snare', title: ['Toms', 'Tomit'], match: /\btoms?\b|\btomit|\btomif/ },
  cb: { track: 'snare', title: ['Cowbell', 'Lehmänkello'], match: /\bcowbell|\blehmänkello/ },
  hh: {
    track: 'hats',
    title: ['Closed hat', 'Suljettu hi-hat'],
    match: /\bclosed (?:hi-?)?hat|\bsuljettu hi/,
  },
  oh: { track: 'hats', title: ['Open hat', 'Avoin hi-hat'], match: /\bopen (?:hi-?)?hat|\bavoin hi/ },
  shaker: { track: 'hats', title: ['Shaker', 'Shaker'], match: /\bshaker/ },
  tb: { track: 'hats', title: ['Tambourine', 'Tamburiini'], match: /\btambouri|\btamburii/ },
  rd: { track: 'hats', title: ['Ride', 'Ride'], match: /\bride\b/ },
  cr: { track: 'hats', title: ['Crash', 'Crash'], match: /\bcrash/ },
} as const
export type DrumColor = keyof typeof drumColors
export const drums = Object.keys(drumColors) as DrumColor[]
