import { parse, type AnyNode as Node, type CallExpression as Call } from 'acorn'
import type { Track, Wave } from '../music/score.ts'
import type { SourcePart, ScoreMap, Technique, SoundControl } from './score-map.ts'
import { sourceVoice } from './score-sounds.ts'
import { collectForm, type Frame, type Region, type Contour } from './score-form.ts'

// The source is data. Walk a small subset of the syntax tree without importing
// modules, following samples(), evaluating JS, or materialising note sequences.
type Env = Map<string, Node>
type Site = { call: Call; env: Env }
type Context = {
  env: Env
  names: string[]
  sites: Site[]
  start: number
  end: number
  depth: number
  period?: number
}
function id(n?: Node | null): string {
  return n?.type === 'Identifier' ? n.name : ''
}
function called(n: Call) {
  return (
    n.callee.type === 'MemberExpression' && !n.callee.computed ? id(n.callee.property) : id(n.callee)
  ).toLowerCase()
}
const lineOf = (n: Node) => n.loc!.start.line
const atCall = (n: Call) => lineOf(n.callee.type === 'MemberExpression' ? n.callee.property : n)
const aliases = new Map<string, Technique>()
for (const [key, names] of Object.entries({
  lpf: 'lpf cutoff lp',
  hpf: 'hpf hp',
  bpf: 'bpf bp',
  room: 'room reverb',
  delay: 'delay echo',
  pan: 'pan jux',
  phaser: 'phaser phaserdepth',
  fm: 'fm fmh',
  drive: 'distort crush shape diode',
  duck: 'duck duckorbit duckdepth duckattack',
  envelope: 'acidenv acidenv2 lpenv bpenv',
  voicing: 'voicing rootnotes',
  arp: 'arp arpeggiate',
  euclid: 'euclid euclidlegato euclidrot',
  variation: 'degrade degradeby sometimes sometimesby rarely often every rarelyby',
  swing: 'late early swing swingby',
  width: 'unison superimpose detune',
  vibrato: 'vib vibmod vibrato',
  tremolo: 'tremolo',
  compressor: 'compressor',
  slice: 'scrub begin',
  mask: 'mask struct',
  gain: 'gain postgain',
  pitch: 'penv pattack',
  chop: 'chop slice striate',
  scope: '_scope scope fscope',
  pianoroll: '_pianoroll pianoroll _punchcard',
}))
  for (const name of names.split(' ')) aliases.set(name, key as Technique)
const sources = new Set(['s', 'sound', 'note', 'n', 'chord', 'freq'])
const stackers = new Set([
  'stack',
  'cat',
  'slowcat',
  'fastcat',
  'seq',
  'sequence',
  'polymeter',
  'polyrhythm',
])
function basicRole(raw: string): Track | undefined {
  const x = raw.toLowerCase().replace(/^\$+/, '')
  if (/kick|feather|(?:^|_)s?bd\d*$/.test(x)) return 'kick'
  if (
    /hat|openhh|crash|ride|airhat|tick|cymbal|tambour|shaker|cowbell|(?:^|_)(?:oh|hh|ch|sh|rd|cr|tb)\d*$/.test(
      x,
    )
  )
    return 'hats'
  if (
    /snare|clap|brush|backbeat|toms|conga|knock|br[e]?ak[s]?|^brk$|drumopen|drummuted|rim|(?:^|_)(?:sd|cp|perc|roll|fill|cl|mt|ht|lt)\d*$/.test(
      x,
    )
  )
    return 'snare'
  if (/bass|sub(?:$|\d)|submix|walk|threeohthree|^acid|^drone/.test(x)) return 'bass'
  if (
    /chord|pad|harmon|keys|stab|cadence|fiddlebows|wall|texture|flair|waves|air$|rhythm|organ|riser|swell/.test(
      x,
    )
  )
    return 'pad'
  if (/lead|arp|melod|vox|hook|riff|tune|fiddle|voice|sax|solo|lick|bari|tenor|banjo|clav/.test(x))
    return 'lead'
}
function choicesHint(
  sounds: string[],
  pitched: boolean,
  effects: SourcePart['effects'],
): Track | undefined {
  if (sounds.some((s) => /^(gretsch|kit|drums)$/i.test(s))) return 'snare'
  if (!pitched && sounds.some((s) => /^(white|pink|brown)$/i.test(s)))
    return effects.hpf || effects.pitch ? 'hats' : 'pad'
}
function voice(role: Track, sounds: string[], effects: SourcePart['effects']): Wave | undefined {
  if (role === 'kick' || role === 'snare' || role === 'hats') return
  const s = sounds.join(' ').toLowerCase()
  const instrument = sourceVoice(sounds)
  if (instrument) return instrument.wave
  if (role === 'bass' && effects.fm) return 'fmbass'
  if (role === 'bass' && effects.envelope) return 'acid'
  if (/saw/.test(s)) return 'sawtooth'
  if (/sine/.test(s)) return 'sine'
  if (/square|pulse/.test(s)) return 'square'
  if (/triangle|^tri$/.test(s)) return 'triangle'
  if (/wt_|bytebeat/.test(s)) return 'warp'
  if (/pink|brown|white|pad|fx/.test(s)) return 'haze'
  if (effects.fm) return 'bell'
  if (!s && !effects.voicing) return 'sine'
  return
}

function markdown(source: string) {
  if (!/^\s*\x60{3}(?:js|javascript|strudel)?\s*$/im.test(source)) return source
  let include = false
  return source
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*\x60{3}/.test(line)) {
        include = !include && /^\s*\x60{3}(?:js|javascript|strudel)?\s*$/i.test(line)
        return ''
      }
      return include ? line : ''
    })
    .join('\n')
}

export function readScore(source: string): ScoreMap | undefined {
  if (source.length > 131072) return
  try {
    return scan(markdown(source))
  } catch {
    // Invalid JavaScript, excessive recursion and exotic expressions should
    // never interrupt a batch import or the audio scheduler.
    return
  }
}
function scan(source: string): ScoreMap | undefined {
  const program = parse(source, { ecmaVersion: 2024, locations: true, allowAwaitOutsideFunction: true })
  const env: Env = new Map()
  const roots: { node: Node; label: string }[] = []
  let budget = 64000
  function guard() {
    if (--budget < 0) throw Error('Score analysis limit')
  }
  function bind(node: Node, scope: Env) {
    if (node.type === 'VariableDeclaration')
      for (const d of node.declarations) {
        if (id(d.id) && d.init) scope.set(id(d.id), d.init)
      }
    if (node.type === 'FunctionDeclaration' && node.id) scope.set(node.id.name, node)
  }
  for (const node of program.body) {
    bind(node, env)
    if (node.type === 'ExpressionStatement') roots.push({ node: node.expression, label: '' })
    if (node.type === 'LabeledStatement' && node.body.type === 'ExpressionStatement')
      roots.push({ node: node.body.expression, label: node.label.name.replace(/^\$/, '') })
  }
  function lookup(n: Node | null | undefined, scope: Env) {
    for (let i = 0; n?.type === 'Identifier' && scope.has(n.name) && i < 16; i++) {
      guard()
      n = scope.get(n.name)
    }
    return n
  }
  function literal(node: Node | undefined | null, scope: Env): string {
    const n = lookup(node, scope)
    if (n?.type === 'Literal' && typeof n.value === 'string') return n.value.slice(0, 1024)
    if (n?.type === 'TemplateLiteral' && n.quasis.length === 1)
      return n.quasis[0].value.cooked?.slice(0, 1024) ?? ''
    return ''
  }
  function scalar(node: Node | undefined | null, scope: Env, depth = 0): number | undefined {
    guard()
    if (depth > 10) return
    const n = lookup(node, scope)
    if (!n) return
    if (n.type === 'Literal' && typeof n.value === 'number' && Number.isFinite(n.value)) return n.value
    if (n.type === 'BinaryExpression') {
      const l = scalar(n.left, scope, depth + 1),
        r = scalar(n.right, scope, depth + 1)
      if (l == null || r == null) return
      const x =
        n.operator === '+'
          ? l + r
          : n.operator === '-'
            ? l - r
            : n.operator === '*'
              ? l * r
              : n.operator === '/'
                ? l / r
                : NaN
      return Number.isFinite(x) ? x : undefined
    }
    if (n.type === 'CallExpression' && called(n) === 'slider')
      return scalar(n.arguments[0], scope, depth + 1)
    const v = literal(n, scope).trim()
    if (/^\d+(?:\.\d+)?$/.test(v) && Number.isFinite(+v)) return +v
    const levels = v.match(/(?:\d+\.)?\d+|\.\d+/g)
    if (levels?.length && /^[\d<>,~. \[\]\s]+$/.test(v)) {
      const value = levels.reduce((sum, n) => sum + Number(n), 0) / levels.length
      if (Number.isFinite(value)) return value
    }
  }
  function items(n: Node | undefined | null, scope: Env, depth = 0): string[] {
    guard()
    const node = lookup(n, scope)
    if (!node || depth > 5) return []
    if (node.type === 'CallExpression' && stackers.has(called(node)))
      return node.arguments.slice(0, 8).flatMap((arg) => items(arg, scope, depth + 1))
    return (
      literal(node, scope)
        .match(/[A-Za-z0-9_]*[A-Za-z][A-Za-z0-9_]{0,50}/g)
        ?.slice(0, 16) ?? []
    )
  }
  const frames: Frame[] = [],
    regions: Region[] = [],
    registry = new Set<string>()
  let tempo: number | undefined
  function pairs(call: Call, scope: Env) {
    return call.arguments.slice(0, 128).flatMap((arg) => {
      const tuple = lookup(arg, scope)
      if (tuple?.type !== 'ArrayExpression' || tuple.elements.length !== 2) return []
      const [a, b] = tuple.elements,
        duration = scalar(a, scope)
      if (duration == null || duration < 0 || duration > 8192 || !b) return []
      return [{ duration, value: b, line: lineOf(tuple) }]
    })
  }
  function contour(key: Technique, n: Call, scope: Env): Contour | undefined {
    if (key !== 'gain' && key !== 'mask' && key !== 'lpf') return
    const name = called(n)
    if (name !== 'arrange' && !(name === 'during' && key === 'mask')) return
    const rows = pairs(n, scope)
    if (!rows.length || rows.length !== n.arguments.length) return
    let time = 0
    const spans: Contour['spans'] = []
    for (const { duration, value } of rows) {
      const literal = scalar(value, scope)
      if (name === 'during') {
        if (!literal || literal <= duration || literal > 8192) return
        spans.push([duration, literal, 1])
        time = Math.max(time, literal)
      } else {
        if (!duration) return
        spans.push([time, time + duration, Math.min(24000, Math.max(0, literal ?? 1))])
        time += duration
      }
    }
    if (!time || time > 8192) return
    return { key, spans, period: time, single: name === 'during', line: lineOf(n) }
  }
  function record(ctx: Context) {
    const chain = ctx.sites
    const at = (...keys: string[]) => chain.find((s) => keys.includes(called(s.call)))
    if (!chain.some(({ call }) => sources.has(called(call)))) return
    if (frames.length > 512) throw Error('Too many layers')
    const sound = at('sound', 's'),
      tone = at('note', 'n', 'chord', 'freq')
    const source = (sound ?? tone)!
    const sounds = sound ? [...new Set(items(sound.call.arguments[0], sound.env))].slice(0, 8) : []
    const bankSite = at('bank'),
      bank = bankSite ? items(bankSite.call.arguments[0], bankSite.env)[0] : undefined
    const effects: SourcePart['effects'] = {},
      motion = new Set<Technique>(),
      settings: SourcePart['settings'] = {}
    const curves: Contour[] = [],
      hints: string[] = []
    let sweep: SourcePart['sweep']
    function range(n: Call, env: Env) {
      let pointer: Node = n
      for (let i = 0; pointer.type === 'CallExpression' && i < 6; i++) {
        if (['range', 'rangex'].includes(called(pointer))) {
          const a = scalar(pointer.arguments[0], env),
            b = scalar(pointer.arguments[1], env)
          if (a != null && b != null && a >= 20 && b >= 20 && a <= 24000 && b <= 24000 && a !== b)
            return [Math.round(a), Math.round(b)] as [number, number]
        }
        if (pointer.callee.type !== 'MemberExpression') break
        pointer = pointer.callee.object
      }
    }
    function references(n: Node | undefined | null, d = 0) {
      guard()
      if (!n || d > 5) return
      if (n.type === 'Identifier') {
        if (basicRole(n.name)) hints.push(n.name)
        const target = lookup(n, ctx.env)
        if (target?.type === 'CallExpression' && called(target) === 'slider')
          effects.slider ??= lineOf(target)
      }
      if (n.type === 'BinaryExpression') {
        references(n.left, d + 1)
        references(n.right, d + 1)
      }
      if (n.type === 'CallExpression') for (const a of n.arguments.slice(0, 6)) references(a, d + 1)
    }
    for (const { call, env } of chain) {
      guard()
      const name = called(call),
        key = aliases.get(name)
      const arg = call.arguments[0]
      references(arg)
      if (!key) continue
      if (key !== 'gain' || name === 'postgain') effects[key] ??= atCall(call)
      const value = lookup(arg, env)
      if (name === 'mask') {
        const mask = literal(value, env).trim()
        if (/^<[01](?:\s+[01]){1,127}>$/.test(mask)) {
          const levels = mask.slice(1, -1).split(/\s+/).map(Number)
          curves.push({
            key: 'mask',
            single: false,
            line: atCall(call),
            period: levels.length,
            spans: levels.map((a, i) => [i, i + 1, a]),
          })
          motion.add('mask')
        }
      }
      if (value?.type === 'CallExpression') {
        if (key === 'lpf') sweep ??= range(value, env)
        const method = called(value)
        if (method === 'slider') effects.slider = lineOf(value)
        const control = contour(key, value, env)
        if (control) curves.push(control)
        if (
          control ||
          /^(?:slider|range|rangex|slow|fast|seg|rand|perlin|sine|cosine|tri|saw|square|irand|choose|randcat|pure)$/.test(
            method,
          )
        ) {
          motion.add(key)
          effects[key] ??= atCall(call)
        }
      }
      if (
        !['lpf', 'delay', 'room', 'duck', 'envelope'].includes(key) ||
        (key === 'duck' && name !== 'duckdepth')
      )
        continue
      const amount = scalar(arg, env)
      const control = key as SoundControl
      if (amount != null && amount >= 0 && amount <= (control === 'lpf' ? 24000 : 10))
        settings[control] ??= amount
    }
    const names = ctx.names.filter((s) => s && s !== '$')
    const named = names.find((n) => basicRole(n)),
      hint = hints.find((x) => basicRole(x))
    const label = (named || names.at(-1) || hint || '').slice(0, 40)
    const roleByToken = sounds.map(basicRole).filter((v) => v !== undefined)
    const typed = tone ? literal(tone.call.arguments[0], tone.env).toLowerCase() : ''
    const notes = typed.match(/[a-g][b#]?\d\b/g) ?? []
    const low = notes.filter((x) => +x.at(-1)! <= 2).length > notes.length / 2
    const harmony = !!at('chord', 'voicing') || /\[[^\]]*,/.test(typed)
    const percussion = choicesHint(sounds, tone != null, effects)
    const role =
      basicRole(named ?? '') ??
      roleByToken[0] ??
      basicRole(hint ?? '') ??
      percussion ??
      (low ? 'bass' : harmony ? 'pad' : 'lead')
    // A single s() may contain all three percussion roles.
    const drumSet = [
      ...new Set(roleByToken.filter((x) => x === 'kick' || x === 'hats' || x === 'snare')),
    ]
    for (const target of !tone && drumSet.length > 1 ? drumSet : [role]) {
      const choices = drumSet.length > 1 ? sounds.filter((x) => basicRole(x) === target) : sounds
      const part: SourcePart = {
        line: atCall(source.call),
        label,
        role: target,
        sounds: choices,
        bank,
        wave: voice(target, choices, effects),
        settings,
        effects,
        sweep,
        motion: [...motion],
      }
      frames.push({ part, curves, start: ctx.start, end: ctx.end, period: ctx.period })
    }
  }
  // Expand declarative aliases and the return value of simple pattern helpers.
  // Never run statements in a function, conditionals, object getters or loops.
  function visit(n: Node | null | undefined, c: Context): void {
    guard()
    if (!n || c.depth > 72) return
    const ctx = { ...c, depth: c.depth + 1 }
    if (n.type === 'Identifier') {
      if (n.name === 'silence' || n.name === 'rest') return
      const target = c.env.get(n.name)
      if (target) {
        if (!registry.has(n.name)) {
          registry.add(n.name)
          visit(target, { ...ctx, names: [...c.names, n.name] })
          registry.delete(n.name)
        }
        return
      }
    }
    if (n.type !== 'CallExpression') {
      if (n.type === 'Literal' || n.type === 'TemplateLiteral' || n.type === 'Identifier') record(ctx)
      return
    }
    const name = called(n),
      args = n.arguments
    const entered = { ...ctx, sites: [...ctx.sites, { call: n, env: ctx.env }] }
    if (n.callee.type === 'MemberExpression') {
      if (!n.callee.computed) visit(n.callee.object, entered)
      return
    }
    if (n.callee.type !== 'Identifier') return
    if (name === 'setcpm' || name === 'setcps') {
      const value = scalar(args[0], ctx.env)
      const bpm = Math.round((value ?? 0) * (name === 'setcpm' ? 4 : 240))
      if (bpm >= 25 && bpm <= 360) tempo = bpm
      return
    }
    if (name === 'arrange') {
      const sections = pairs(n, ctx.env)
      if (!sections.length || sections.length !== args.length) return
      const period = ctx.period ?? sections.reduce((n, x) => n + x.duration, 0)
      let start = ctx.start
      for (const row of sections) {
        if (start >= ctx.end || start >= 8192 || !row.duration) break
        const end = Math.min(ctx.end, start + row.duration)
        regions.push({ start, end, line: row.line, label: id(row.value).slice(0, 40) })
        visit(row.value, { ...ctx, start, end, period })
        start = end
      }
      return
    }
    if (stackers.has(name)) {
      for (const a of args.slice(0, 128)) visit(a, ctx)
      return
    }
    if (sources.has(name)) {
      record(entered)
      return
    }
    const fn = ctx.env.get(n.callee.name)
    if (
      fn?.type === 'ArrowFunctionExpression' ||
      fn?.type === 'FunctionDeclaration' ||
      fn?.type === 'FunctionExpression'
    ) {
      if (ctx.env.size > 1024) return
      const local = new Map(ctx.env)
      local.delete(n.callee.name)
      fn.params.forEach((v, i) => {
        if (id(v) && args[i]) {
          const arg = lookup(args[i], ctx.env)
          if (arg) local.set(id(v), arg)
        }
      })
      const nested = { ...ctx, env: local, names: [...ctx.names, n.callee.name] }
      if (fn.body.type === 'BlockStatement') {
        for (const row of fn.body.body) {
          guard()
          if (row.type === 'ReturnStatement') {
            visit(row.argument, nested)
            break
          }
          bind(row, local)
        }
      } else visit(fn.body, nested)
      return
    }
    if (ctx.sites.length) record(ctx)
  }
  for (const { node, label } of roots) {
    visit(node, { env, names: label ? [label] : [], sites: [], start: 0, end: Infinity, depth: 0 })
  }
  if (!frames.length) return
  return collectForm(frames, regions, tempo)
}
