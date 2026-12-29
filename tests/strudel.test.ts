import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { scores } from '../src/bank/scores.ts'
import { readScore } from '../src/bank/score-reader.ts'
import { fileKind, bank } from '../src/bank/bank.ts'
import { inspectReference } from '../src/bank/import-score.ts'
import { adaptScore, scoreHint } from '../src/bank/interpret.ts'
import { scoreRequest, pickScore } from '../src/bank/score-choice.ts'
import { foundEffects, instrumentsOf } from '../src/bank/score-map.ts'
import { stateSchema } from '../server/assistant.ts'
import { scoreHintSchema } from '../src/music/traits.ts'
import { copy, codeOf, tracks, startSong } from '../src/music/score.ts'
import { beats, starter } from '../src/music/starters.ts'
import { liveMix } from '../src/music/motion.ts'
import { makeArrangement, editArrangement } from '../src/music/arrangement.ts'
import { validate, eventsFor } from '../src/music/patterns.ts'
import { Session } from '../src/session.ts'
import { Library } from '../src/library.ts'
import { factory, requiresCredit } from '../src/bank/stock.ts'

const read = (file: string) => readFileSync(new URL('../public/strudel/' + file, import.meta.url))
const find = (id: string) => scores.find((r) => r.record.id === id)!
const encoded = (source: string) => new TextEncoder().encode(source).buffer
function studio(t: TestContext) {
  const s = new Session()
  s.state.language = 'fi'
  s.state.song = starter(0)
  t.mock.method(s.engine, 'unlock', () => ({}))
  t.mock.method(s.engine, 'play', () => {})
  t.mock.method(s.engine, 'stop', () => {})
  return s
}
test('Bundled Strudel sources match pinned CC0 records and can reproduce the local analysis offline', () => {
  const manifest = JSON.parse(read('manifest.json').toString('utf8'))
  assert.deepEqual(
    scores.map((x) => x.record),
    manifest,
  )
  assert.equal(scores.length, 28)
  assert.equal(new Set(scores.map((x) => x.credit)).size, 7)
  assert.equal(new Set(scores.map((x) => x.record.sha256)).size, 28)
  assert.equal(scores.filter((x) => x.score.timing === 'loop').length, 15)
  for (const item of scores) {
    const r = item.record,
      raw = read(r.file)
    assert.equal(r.license, 'CC0-1.0')
    assert.match(r.file, /^[a-z0-9-]+\.txt$/)
    for (const url of [r.source, r.rights])
      assert.match(url, /^https:\/\/(?:github.com|johnoestmannmusic.com)\//)
    assert.equal(raw.length, r.size)
    assert.equal(createHash('sha256').update(raw).digest('hex'), r.sha256)
    const source = raw.toString('utf8'),
      lines = source.split(/\r\n|\r|\n/)
    const parsed = readScore(source)
    assert.ok(parsed)
    assert.deepEqual(JSON.parse(JSON.stringify(parsed)), item.score, item.name)
    assert.ok(parsed.parts.length >= 2)
    assert.ok(instrumentsOf(parsed).length > 0)
    assert.ok(foundEffects(parsed).length)
    for (const p of parsed.parts) {
      assert.ok(lines[p.line - 1]?.trim(), item.name + ' · part')
      for (const row of Object.values(p.effects))
        assert.ok(lines[row - 1]?.trim(), item.name + ' · effect')
    }
    for (const section of parsed.passages) {
      assert.ok(lines[section.line - 1]?.trim())
      assert.equal(section.levels.length, parsed.parts.length)
      assert.ok(section.levels.every((n) => n >= 0 && n <= 100))
      assert.ok(section.levels.some(Boolean))
    }
    assert.ok(scoreHintSchema.safeParse(scoreHint(parsed)).success)
    assert.equal(item.version, undefined)
  }
})
test('Structural changes follow named parts, parallel arrangements, mask intervals and independent periods', () => {
  const nitricity = find('nitricity').score
  assert.deepEqual(
    nitricity.passages.map((p) => p.bars),
    [4, 4, 4, 4, 4, 8, 8, 4, 2, 2],
  )
  assert.equal(nitricity.passages[6].label, 'drop')
  assert.ok(nitricity.parts.some((p) => p.bank === 'RolandTR909' && p.role === 'kick'))
  assert.ok(nitricity.parts.some((p) => p.effects.voicing && p.wave === 'piano'))
  assert.ok(nitricity.parts.some((p) => p.motion.includes('lpf') && p.sweep))
  assert.deepEqual(
    find('example-track').score.passages.map((p) => p.bars),
    [10, 10, 15, 15],
  )
  assert.deepEqual(
    find('exploration').score.passages.map((p) => p.bars),
    [8, 8, 8, 8, 8, 16],
  )
  assert.deepEqual(
    find('waves').score.passages.map((p) => p.bars),
    [16, 8, 8, 8],
  )
  const blues = find('totaled-blues').score
  assert.equal(blues.timing, 'masks')
  assert.equal(blues.parts.length, 18)
  assert.equal(blues.cycles, 44)
  assert.equal(blues.passages[0].levels[blues.parts.findIndex((p) => p.label === 'walk')], 100)
  assert.equal(blues.passages.at(-1)!.levels[blues.parts.findIndex((p) => p.label === 'walk')], 0)
  assert.deepEqual(find('discovery-squad').score.periods, [4, 20, 36, 40])
  assert.equal(find('disc-ii').score.timing, 'loop')
  assert.deepEqual(find('workshop').score.periods, [8, 28, 38])
  assert.deepEqual(find('sunbeams').score.periods, [8, 20, 36, 40])
  assert.equal(find('echoes').score.timing, 'layers')
  assert.equal(find('threadchains').score.cycles, 23)
  assert.equal(find('nitrous').score.cycles, 33)
  assert.equal(find('nitrograss').score.cycles, 55)
  assert.ok(find('melanko').fx.includes('slider'))
  assert.ok(find('dance-loop').fx.includes('duck'))
  assert.ok(find('breaks-junking').fx.includes('fm'))
})
test('Read-only syntax analysis ignores commented, unused, recursive and executable code and points to the exact effect line', () => {
  const body = [
    '// s("PRIVATE")',
    'const ghost=s("ghost")',
    'const loop=()=>loop()',
    'const bpm=61*2',
    'setcpm(bpm/4)',
    'const cutoff=slider(800,100,10000)',
    'const hiddenName=note("b2")',
    '.s("square")',
    '.lpf(cutoff)',
    '.room(.25)',
    'samples("https://example.invalid/file")',
    'globalThis.SCORE_UNSAFE=1',
    'throw Error("do not run")',
    '$: stack(hiddenName,loop())',
  ].join('\n')
  for (const ext of ['md', 'str', 'std', 'strdl', 'mjs', 'js', 'strudel', 'txt']) {
    const file = 'private/Working Title.' + ext
    assert.equal(fileKind(file), 'code')
    const doc = ext === 'md' ? 'Header\n\x60\x60\x60js\n' + body + '\n\x60\x60\x60' : body
    const ref = inspectReference(file, 'test', encoded(doc))!
    assert.ok(ref.storedCode)
    assert.ok(ref.score)
    assert.equal(ref.score.tempo, 122)
    assert.equal(ref.score.parts.length, 1)
    const p = ref.score.parts[0]
    assert.equal(p.role, 'bass')
    assert.equal(p.effects.lpf, ext === 'md' ? 11 : 9)
    assert.equal(p.effects.room, ext === 'md' ? 12 : 10)
    assert.equal(p.settings.lpf, 800)
    assert.equal(p.settings.room, 0.25)
    assert.doesNotMatch(
      JSON.stringify(scoreHint(ref.score)),
      /PRIVATE|hidden|Working|ghost|unsafe|b2|script|example\.invalid/i,
    )
    assert.equal('SCORE_UNSAFE' in globalThis, false)
  }
  assert.equal(inspectReference('README.md', 'x', encoded('text about s("bd")')), undefined)
  assert.equal(readScore('/* s("bd") */\nfetch("never")'), undefined)
  assert.equal(readScore('const x=y; const y=x; x'), undefined)
  assert.equal(readScore('const f=()=>stack(f(),f()); f()'), undefined)
  assert.equal(readScore('s("bd")\n'.repeat(25000)), undefined)
  assert.equal(readScore('['.repeat(8000) + ']'.repeat(8000)), undefined)
  assert.equal(readScore('s("bd")')?.parts[0].role, 'kick')
})
test('Every reference can color a sparse jam, every layer is playable and every timed bar has sound', () => {
  const sparse = starter(0)
  const before = codeOf(sparse)
  for (const ref of scores) {
    const applied = adaptScore(sparse, ref, 'en')
    const palette = validate(applied.song!)
    assert.equal(palette.bpm, sparse.bpm)
    assert.notEqual(codeOf(palette), before, ref.name)
    assert.equal(palette.parts.kick.pattern, sparse.parts.kick.pattern)
    assert.equal(codeOf(sparse), before)
    for (const [i, p] of ref.score.parts.entries()) {
      const layer = validate(adaptScore(sparse, ref, 'fi', i).song!)
      assert.notEqual(codeOf(layer), before, ref.name + ' layer ' + i)
      for (const role of tracks) {
        if (role !== p.role) assert.deepEqual(layer.parts[role], sparse.parts[role])
        else if (layer.parts[role].sample)
          assert.equal(requiresCredit(factory.get(layer.parts[role].sample)!), false)
      }
    }
    const a = adaptScore(sparse, ref, 'en', 'form')
    if (!ref.score.cycles) {
      assert.ok(!a.song && !a.sections)
      continue
    }
    const form = makeArrangement(a.song!, a.sections!)
    assert.equal(form.bars.length, ref.score.cycles)
    assert.ok(form.sections.length <= 12)
    assert.ok(
      form.bars.every((b, i) => eventsFor(b, i).length > 0),
      ref.name,
    )
    assert.ok(new Set(form.bars.map((b) => codeOf(b))).size >= 3)
  }
})
test('Changing the palette or effects keeps user phrases, private samples, locks and tempo intact', () => {
  const live = copy(startSong)
  for (const id of tracks) live.parts[id].enabled = true
  live.bpm = 135
  live.fx = liveMix({ pins: ['space', 'arp'], space: 0.31, arp: 0.9 })
  live.parts.bass.sample = 'u_0123456789abcdef01234567'
  const original = copy(live)
  for (const ref of scores) {
    for (const input of ['palette', 'effects'] as const) {
      const changed = validate(adaptScore(live, ref, 'fi', input).song!)
      assert.equal(changed.bpm, 135)
      for (const id of tracks) {
        assert.equal(changed.parts[id].pattern, live.parts[id].pattern)
        if (input === 'effects') {
          assert.equal(changed.parts[id].wave, live.parts[id].wave)
          assert.equal(changed.parts[id].sample, live.parts[id].sample)
        }
      }
      assert.equal(changed.parts.bass.sample, live.parts.bass.sample)
      assert.equal(changed.fx?.space, 0.31)
      assert.equal(changed.fx?.arp, 0.9)
    }
  }
  assert.deepEqual(live, original)
})
test('Per-bar filter and gain survive history and release only the field that was edited', () => {
  const ref = find('sunbeams')
  const change = adaptScore(starter(2), ref, 'fi', 'form')
  const a = makeArrangement(change.song!, change.sections!)
  const i = a.sections.findIndex((s) => s.automation?.pad?.lpf)
  assert.ok(i >= 0)
  const start = a.sections.slice(0, i).reduce((n, s) => n + s.bars, 0)
  const tune = copy(a.bars[start])
  tune.parts.pad.room = 0.1
  const kept = editArrangement(a, start, tune)
  assert.deepEqual(kept.sections[i].automation, a.sections[i].automation)
  tune.parts.pad.lpf = 916
  const fixed = editArrangement(kept, start, tune)
  assert.ok(!fixed.sections[i].automation?.pad?.lpf)
  assert.ok(fixed.bars.slice(start, start + a.sections[i].bars).every((b) => b.parts.pad.lpf === 916))
  const notes = new Map<string, string>()
  const storage = {
    get length() {
      return notes.size
    },
    key: (i: number) => [...notes.keys()][i] ?? null,
    getItem: (k: string) => notes.get(k) ?? null,
    setItem: (k: string, v: string) => notes.set(k, v),
    removeItem: (k: string) => notes.delete(k),
    clear: () => notes.clear(),
  } as Storage
  new Library(storage).save({ title: 'Example', song: a.source, sections: a.sections }, 'en')
  const restored = new Library(storage).entries[0]
  assert.ok(restored)
  const reloaded = makeArrangement(restored.song, restored.sections!)
  assert.deepEqual(
    reloaded.bars.map((b) => codeOf(b)),
    a.bars.map((b) => codeOf(b)),
  )
})
test('Style, tempo and named Strudel requests select relevant studies and do not hijack unrelated edits', () => {
  for (let i = 0; i < beats.length; i++) {
    const current = starter(i)
    assert.equal(pickScore(scores, current, 'ambient', i, true)?.style, 'Ambient')
    assert.ok(pickScore(scores, current, 'blues', i, true)?.style === 'Blues')
  }
  assert.equal(scoreRequest(scores, startSong, 'Use the structure of Waves', 0)?.ref.name, 'Waves')
  assert.equal(scoreRequest(scores, startSong, 'Ota Nitricityn rakenne', 0)?.mode, 'form')
  assert.equal(scoreRequest(scores, startSong, 'Kokeile Strudelin efektejä', 0)?.mode, 'effects')
  assert.equal(scoreRequest(scores, startSong, 'mitä opit Strudelista?', 0)?.mode, 'explain')
  assert.equal(scoreRequest(scores, startSong, 'Älä ota Strudelin rakennetta', 0), undefined)
  assert.equal(scoreRequest(scores, startSong, 'How do I use Strudel?', 0), undefined)
  assert.equal(scoreRequest(scores, startSong, 'Use sine waves for bass', 0), undefined)
  assert.equal(scoreRequest(scores, startSong, 'Use an evolving soundscape', 0), undefined)
  assert.equal(scoreRequest(scores, startSong, 'Selitä miten Waves rakentuu', 0)?.mode, 'explain')
  assert.equal(scoreRequest(scores, startSong, 'Ota esimerkkiä Strudelista', 0)?.mode, 'palette')
  assert.equal(scoreRequest(scores, startSong, 'Tee 32 tahdin sovitus', 0), undefined)
})
test('Local commands, history and GPT work from the same anonymous profile, including opt-out', async (t) => {
  const s = studio(t)
  s.state.gpt = true
  s.state.available = true
  const sent: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_: unknown, init: RequestInit) => {
    const payload = JSON.parse(String(init.body))
    sent.push(payload)
    return Response.json({
      code: null,
      sections: null,
      transport: null,
      improvise: null,
      reply: 'Ok',
      voice: null,
      lyric: null,
    })
  })
  const before = codeOf(s.state.song)
  await s.send('Miten Nitricity rakentuu?')
  assert.equal(codeOf(s.state.song), before)
  assert.equal(s.state.messages.at(-1)?.studyId, 'strudel-nitricity')
  await s.send('Ota rakenne biisistä Nitricity')
  assert.equal(s.state.plan?.bars.length, 44)
  assert.equal(s.state.song.bpm, 120)
  await s.send('Use the structure of Exploration')
  assert.equal(Number(s.state.plan?.bars.length), 56)
  s.undo()
  assert.equal(s.state.plan?.bars.length, 44)
  assert.equal(sent.length, 0)
  await s.send('What should go over this groove?')
  const instrument = stateSchema.parse((sent[0] as { state: unknown }).state)
  assert.equal(instrument.scoreIdeas?.length, 1)
  assert.doesNotMatch(
    JSON.stringify(instrument.scoreIdeas),
    /http|function|\.txt|Nitricity|anultra|johnoest|strudel-|arrange\(|u_[a-f0-9]{24}/i,
  )
  const old = bank.state.auto
  try {
    bank.toggle(false)
    await s.send('What about another texture?')
    assert.deepEqual(stateSchema.parse((sent[1] as { state: unknown }).state).scoreIdeas, [])
    await s.send('Use the structure of Waves')
    assert.equal(Number(s.state.plan?.bars.length), 40)
    assert.equal(sent.length, 2)
  } finally {
    bank.toggle(old)
  }
})
test('The same reference fits a requested bar count and conversational follow-ups without changing the source', async (t) => {
  const s = studio(t)
  const before = JSON.stringify(scores)
  await s.send('Sovita Nitricityn rakenne 32 tahtiin')
  assert.equal(s.state.plan!.bars.length, 32)
  assert.equal(s.state.plan!.sections.length, 10)
  assert.equal(s.state.messages.at(-1)?.studyId, 'strudel-nitricity')
  await s.send('Näytä sen koodi')
  assert.equal(s.state.messages.at(-1)?.studyId, 'strudel-nitricity#code')
  await s.send('Sovita se 16 tahtiin')
  assert.equal(Number(s.state.plan!.bars.length), 16)
  await s.send('Use the same structure in 8 bars')
  assert.equal(Number(s.state.plan!.bars.length), 8)
  const kept = copy(s.state.song)
  await s.send('Ota vain basson efektit Nitricitystä')
  assert.equal(s.state.song.parts.bass.wave, kept.parts.bass.wave)
  for (const id of tracks) if (id !== 'bass') assert.deepEqual(s.state.song.parts[id], kept.parts[id])
  assert.equal(JSON.stringify(scores), before)
})
test('Reframed studies keep dance phrases and do not duplicate a sweep on every note', () => {
  const ref = find('nitricity')
  const form = adaptScore(starter(2), ref, 'fi', 'form', 24).sections!
  assert.deepEqual(
    form.map((s) => s.bars),
    [2, 2, 2, 2, 2, 4, 4, 2, 2, 2],
  )
  const sweep = form[0].automation!.pad!.lpf!
  assert.ok(sweep.at(-1)! > sweep[0])
  assert.equal(form[0].changes?.pad?.acidenv, undefined)
  const palette = adaptScore(starter(2), ref, 'fi', 'palette').song!
  assert.equal(palette.parts.pad.acidenv, 0.22)
})
test('Adapting a form to short, odd or long requests keeps envelopes aligned to bars', () => {
  let bars = 0
  for (const ref of scores.filter((s) => s.score.passages.length)) {
    for (const duration of [2, 7, 17, 32, 63, 128]) {
      const next = adaptScore(starter(0), ref, 'en', 'form', duration)
      const fitted = makeArrangement(next.song!, next.sections!)
      assert.equal(fitted.bars.length, duration)
      for (const [i, song] of fitted.bars.entries()) {
        assert.ok(eventsFor(song, i).length, ref.name + ' bar ' + i)
        bars++
      }
    }
  }
  assert.equal(bars, 13 * (2 + 7 + 17 + 32 + 63 + 128))
})
test('Instrument questions report entrances, overlapping layers and link to their actual lines', async (t) => {
  const s = studio(t)
  const before = copy(s.state.song)
  const last = () => s.state.messages.at(-1)!
  await s.send('Milloin Nitrofonkin saksofoni tulee mukaan?')
  assert.match(last().content, /Saksofoni · tahdit 21–40/)
  assert.match(last().content, /29–36 · 4 kerrosta/)
  assert.equal(last().studyId, 'strudel-nitrofonk#code#72')
  await s.send('Miten Nitricityn pianoa käytetään?')
  assert.match(last().content, /Piano · tahdit 1–12, 17–44/)
  assert.match(last().content, /500 → 4000 Hz/)
  assert.equal(last().studyId, 'strudel-nitricity#code#92')
  await s.send('Miten Sunbeamsin kalimbassa käytetään viivettä?')
  assert.match(last().content, /Kalimba · tahdit 7–32/)
  assert.match(last().content, /0,25/)
  assert.equal(last().studyId, 'strudel-sunbeams#code#14')
  assert.deepEqual(s.state.song, before)
  await s.send('Ota sen kalimba')
  assert.equal(s.state.song.parts.lead.wave, 'kalimba')
  assert.ok(s.state.song.parts.lead.enabled)
  s.state.language = 'en'
  await s.send('What effects does Nitrofonk use on the saxophone?')
  assert.match(last().content, /Vibrato/)
  assert.match(last().content, /Reverb/)
  await s.send('Use its saxophone')
  assert.equal(s.state.song.parts.lead.wave, 'reed__brass')
  const active = copy(s.state.song)
  await s.send('Use the banjo from Nitricity')
  assert.match(last().content, /could not identify/)
  assert.deepEqual(s.state.song, active)
})

test('Matching a single effect leaves notes, all unrelated controls, instruments and all other tracks intact', async (t) => {
  const s = studio(t)
  s.state.song.parts.lead.enabled = true
  s.state.song.parts.lead.delay = 0.1
  const expected = copy(s.state.song)
  expected.parts.lead.delay = 0.25
  const ref = find('sunbeams')
  const request = scoreRequest(scores, s.state.song, 'Ota Sunbeamsin kalimban viive', 1)
  assert.equal(request?.ref.id, ref.id)
  assert.deepEqual(request?.mode, { effects: 0, key: 'delay' })
  await s.send('Ota Sunbeamsin kalimban viive')
  assert.deepEqual(s.state.song, expected)
  assert.equal(s.state.messages.at(-1)!.studyId, ref.id + '#code#14')
  s.undo()
  assert.equal(s.state.song.parts.lead.delay, 0.1)
})

test('Strings, brass and acoustic guitar variants get distinct families, including Finnish queries', () => {
  const ref = find('nitrograss')
  const guitar = ref.score.parts.find((p) => p.sounds.includes('gm_acoustic_guitar_steel'))
  assert.match(guitar?.wave ?? '', /^nylon/)
  assert.equal(ref.score.parts.find((p) => p.sounds.includes('gm_fiddle'))?.wave, 'strings_shine')
  assert.equal(ref.score.parts.find((p) => p.sounds.includes('gm_banjo'))?.wave, 'koto_snap__nylon')
  const result = scoreRequest(scores, startSong, 'Kokeile Nitrograssin teräskielistä kitaraa', 0)
  assert.equal(result?.mode, ref.score.parts.indexOf(guitar!))
  const other = scoreRequest(scores, startSong, 'Try a Strudel kalimba', 0)
  assert.equal(other?.ref.id, 'strudel-sunbeams')
  assert.equal(scoreRequest(scores, startSong, 'Add some echoes', 0), undefined)
  assert.equal(scoreRequest(scores, startSong, 'Vaihda kitaraa', 0), undefined)
})
test('Instrument and effect lists use known names, link to track view and show the right effect line', async (t) => {
  const s = studio(t)
  const before = copy(s.state.song)
  const last = () => s.state.messages.at(-1)!
  await s.send('Mitä soittimia Nitrofonkissa käytetään?')
  assert.match(last().content, /Saksofoni/)
  assert.match(last().content, /Sähköpiano/)
  assert.equal(last().studyId, 'strudel-nitrofonk#tracks')
  await s.send('Mitä efektejä Nitricityssä on?')
  assert.match(last().content, /Alipäästö/)
  assert.match(last().content, /Tilakaiku/)
  assert.equal(last().studyId, 'strudel-nitricity#tracks')
  await s.send('Näytä Sunbeamsin kalimban viiveen koodi')
  assert.equal(last().studyId, 'strudel-sunbeams#code#14')
  await s.send('Näytä sen koodi')
  assert.equal(last().studyId, 'strudel-sunbeams#code')
  assert.deepEqual(s.state.song, before)
  assert.equal(
    scoreRequest(scores, startSong, 'Use sounds from A Structure in Sound', 0)?.mode,
    'palette',
  )
})
