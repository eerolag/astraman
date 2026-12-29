import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { SoundBank } from '../src/bank/bank.ts'
import { factory, stock, packs, automaticStock, requiresCredit, namedPack } from '../src/bank/stock.ts'
import { idsIn, sampleInfo } from '../src/bank/cache.ts'
import { recordingFor } from '../src/bank/articulations.ts'
import { namedSounds } from '../src/music/catalog.ts'
import { roleIn, shortlist, referenceChange } from '../src/bank/selection.ts'
import { studies, studyFor } from '../src/bank/studies.ts'
import { profileHint, localSound } from '../src/music/traits.ts'
import { starter } from '../src/music/starters.ts'
import { codeOf, tracks, samplePattern, frequency } from '../src/music/score.ts'
import { eventsFor, validate } from '../src/music/patterns.ts'
import { groove } from '../src/music/jam.ts'
import { Session } from '../src/session.ts'
import { stateSchema } from '../server/assistant.ts'

test('Local banks are distinct, content-addressed, credited and playable offline', () => {
  const path = new URL('../public/banks/', import.meta.url)
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', path), 'utf8'))
  const files = readdirSync(path).filter((x) => x.endsWith('.flac'))
  assert.equal(files.length, stock.length)
  assert.equal(factory.size, stock.length)
  assert.equal(Object.keys(manifest).length, stock.length)
  assert.equal(new Set(stock.map((x) => x.pack)).size, Object.keys(packs).length)
  for (const x of stock) {
    assert.match(x.id, samplePattern)
    assert.equal(sampleInfo(x.id), x)
    assert.equal(x.audio.kind, 'shot')
    assert.equal(x.audio.shape.length, 44)
    assert.equal(x.pack, manifest[x.id].bank)
    assert.ok(packs[x.pack!].credit)
    assert.match(
      manifest[x.id].source,
      /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[a-f0-9]{40}\//,
    )
    assert.match(manifest[x.id].originalSHA256, /^[a-f0-9]{64}$/)
    const bytes = readFileSync(new URL(x.id + '.flac', path))
    assert.equal(bytes.length, x.size)
    assert.equal(bytes.subarray(0, 4).toString(), 'fLaC')
    assert.equal('u_' + createHash('sha256').update(bytes).digest('hex').slice(0, 24), x.id)
    assert.equal(x.audio.root > 0, ['pad', 'bass', 'lead'].includes(x.audio.role))
  }
  const marimba = stock.find(
    (x) => x.pack === 'vcsl' && x.audio.role === 'pad' && x.name.startsWith('Marimba'),
  )!
  assert.ok(Math.abs(marimba.audio.root - 523.25) < 4, 'Scientific pitch should match the recorded C5')
})
test('Personal imports remain separate and auto-pick only uses eligible sounds', async () => {
  const b = new SoundBank()
  assert.equal(b.state.items.length, 0)
  assert.ok(automaticStock.length > 180 && stock.length > 350)
  assert.ok(!automaticStock.some(requiresCredit))
  assert.equal(await b.remove([stock[0].id]), false)
  b.toggle(false)
  assert.deepEqual(b.pool(), [])
  b.toggle(true)
  for (const genre of ['techno', 'ambient', 'funk', 'jazz', 'disco', 'trance']) {
    const { palette, hints } = shortlist(b.pool(), groove('house'), genre)
    for (const id of tracks) {
      const ids = palette[id] ?? []
      if (['kick', 'snare', 'hats'].includes(id)) assert.equal(ids.length, 2, id)
      else assert.ok(ids.length <= 2)
      for (const key of ids) {
        const x = sampleInfo(key)!
        assert.equal(x.audio.role, id)
        assert.ok(!x.manual && !requiresCredit(x))
      }
    }
    for (const hint of hints) assert.ok(localSound.safeParse(hint).success)
    assert.doesNotMatch(JSON.stringify(hints), /\/|u_[a-f0-9]{24}|\.flac|Steinway|808 Kick/)
  }
  assert.equal(roleIn('lisää nauhaton basso'), 'bass')
  assert.equal(roleIn('vaihda hi-hat'), 'hats')
  assert.equal(namedPack('lisää sello')?.role, 'pad')
})
test('All imported public profiles make a musical change in the current tempo without changing the source', () => {
  const s = starter(0)
  const code = codeOf(s)
  const output = new Set<string>()
  assert.equal(new Set(studies.map((x) => x.id)).size, studies.length)
  assert.ok(studies.length > 200)
  for (const [index, ref] of studies.entries()) {
    assert.equal(ref.audio, undefined)
    assert.equal(ref.version, undefined)
    assert.ok(profileHint.safeParse(ref.profile).success)
    const next = referenceChange(s, ref, index, 'fi').song!
    validate(next)
    assert.equal(next.bpm, s.bpm)
    assert.notEqual(codeOf(next), code)
    assert.equal(s.parts.kick.pattern, next.parts.kick.pattern)
    if (ref.profile.kind === 'dance') {
      for (const bar of [0, 1]) assert.ok(eventsFor(next, bar).some((e) => e.id === 'lead'))
    } else assert.ok(next.fx && next.parts.pad.enabled)
    output.add(codeOf(next))
  }
  assert.ok(output.size > studies.length * 0.86)
  assert.equal(codeOf(s), code)
  assert.equal(studyFor(s, 'swing', 0).profile.kind, 'dance')
  assert.equal(studyFor(s, 'ambient', 0).style, 'Ambient')
  assert.equal(studyFor(s, 'synth pop', 0).style, 'Synth Pop')
  assert.equal(studyFor(s, 'techno', 1).style, 'Electronic')
})

test('Known instruments use local recordings and GPT sees only numeric profiles and closed descriptors', async (t) => {
  const s = new Session()
  s.state.gpt = true
  s.state.available = true
  s.state.language = 'fi'
  t.mock.method(s.engine, 'unlock', () => ({}))
  t.mock.method(s.engine, 'stop', () => {})
  t.mock.method(s.engine, 'play', () => {})
  const sent: string[] = []
  const fetch = t.mock.method(globalThis, 'fetch', async (_: unknown, options: RequestInit) => {
    const instrument = JSON.parse(String(options.body)).state
    sent.push(JSON.stringify(stateSchema.parse(instrument)))
    return Response.json({
      code: null,
      sections: null,
      transport: null,
      improvise: null,
      reply: 'Ok',
      voice: null,
      lyric: null,
      restoreAfter: null,
    })
  })
  for (const [request, id, pack] of [
    ['Kokeile 808-rumpuja', 'kick', 'tr808'],
    ['Lisää nauhaton basso', 'bass', 'fretless'],
    ['Lisää sello', 'pad', 'bowed'],
    ['Lisää marimba', 'lead', 'vcsl'],
    ['Soita ukulelea', 'lead', 'ukulele'],
  ] as const) {
    await s.send(request)
    assert.equal(sampleInfo(s.state.song.parts[id].sample)?.pack, pack, request)
  }
  await s.send('Ota idea Walshin tanssinuoteista')
  await s.send('Ota idea FMA-arkistosta')
  assert.equal(fetch.mock.callCount(), 0)
  const before = codeOf(s.state.song)
  await s.send('Käytä omia sampleja')
  assert.equal(before, codeOf(s.state.song))
  assert.match(s.state.messages.at(-1)!.content, /Sopivaa ääntä ei löytynyt/)
  await s.send('Mikä sointiväri sopisi?')
  assert.equal(sent.length, 1)
  const payload = JSON.parse(sent[0])
  assert.equal(payload.profiles.length, 1)
  assert.ok(payload.sampleHints.some((x: { family?: string }) => x.family))
  assert.doesNotMatch(
    sent[0],
    /\/banks|\.flac|u_[a-f0-9]{24}|Bauchamp|Walsh|sample\("|@strudel|Fretless finger|Abergenny/,
  )
})
test('Keep the synth when the part calls for sub bass and separate organ from organic', () => {
  const song = groove('house')
  assert.deepEqual(namedSounds('organic house'), [])
  assert.deepEqual(namedSounds('organ on top'), ['organ'])
  for (const name of ['techno', 'trance', 'deep house', 'garage', 'drum and bass']) {
    const { palette } = shortlist(automaticStock, song, name)
    assert.equal(palette.bass, undefined, name)
    for (const id of ['kick', 'snare', 'hats'] as const) assert.ok(palette[id]?.length, name)
  }
  for (const name of ['funk', 'jazz', 'disco', 'lo fi']) {
    const { palette } = shortlist(automaticStock, song, name)
    assert.equal(sampleInfo(palette.bass?.[0])?.pack, 'fretless', name)
  }
  const explicit = shortlist(
    stock.filter((x) => x.pack === 'fretless'),
    song,
    'trance',
    [],
    true,
  )
  assert.equal(explicit.palette.bass?.length, 2)
})

test('Prepare the varied hits in a kit, including alternatives in later cycles', () => {
  const s = groove('house')
  const hit = (name: string) => stock.find((x) => x.name === name)!.id
  for (const [a, b, c] of [
    ['808 Closed hat', '808 Open hat 50', '808 Maraca'],
    ['Hi-hat 05', 'Hi-hat 13', 'Shaker small 02'],
  ]) {
    const pattern = '[~ ch] <hh oh> [shaker sh]'
    s.parts.hats = { ...s.parts.hats, enabled: true, sample: hit(a), pattern }
    assert.deepEqual(new Set([hit(a), hit(b), hit(c)]), idsIn([s]))
    assert.equal(recordingFor(hit(a), pattern, 'ch', 0), hit(a))
    assert.equal(recordingFor(hit(a), pattern, 'oh', 0), hit(b))
    assert.equal(recordingFor(hit(a), pattern, 'shaker', 0), hit(c))
    assert.equal(recordingFor(hit(b), 'hh*4', 'hh', 0), hit(b))
  }
  const cp = hit('808 Clap')
  const pattern = '~ cp [~ rim] [clap sd sn ~]'
  assert.equal(recordingFor(cp, pattern, 'rim', 0), hit('808 Rim'))
  assert.equal(recordingFor(cp, pattern, 'sd', 0), hit('808 Snare 2525'))
  assert.equal(recordingFor(cp, pattern, 'sn', 0), hit('808 Snare 2525'))
  assert.equal(recordingFor(hit('Bongo 02'), pattern, 'rim', 0), hit('Bongo 02'))
  assert.equal(recordingFor('personal', pattern, 'rim', 0), 'personal')
})
test('Melodic notes select the closest recorded register of the same articulation only', () => {
  const s = groove('house')
  const base = stock.find((x) => x.name === 'Salamander Grand A0')!
  s.parts.pad = { ...s.parts.pad, enabled: true, sample: base.id, pattern: '<[a1,e3] [c4,f#5] b6>' }
  const keys = idsIn([s])
  for (const name of ['a1', 'e3', 'c4', 'f#5', 'b6']) {
    const hz = frequency(name)
    const key = recordingFor(base.id, s.parts.pad.pattern, '', hz)
    const item = sampleInfo(key)!
    assert.ok(keys.has(key))
    assert.equal(item.pack, base.pack)
    assert.ok(Math.abs(Math.log2(hz / item.audio.root)) * 12 < 1.6)
  }
  const cello = stock.find((x) => x.name === 'Cello bowed long vibrato C3')!
  const high = recordingFor(cello.id, 'c5', '', frequency('c5'))
  assert.equal(sampleInfo(high)?.name, 'Cello bowed long vibrato C5')
})
