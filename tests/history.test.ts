import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  symlinkSync,
  statSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { storeKey } from '../server/key.ts'
import { copy, startSong, codeOf } from '../src/music/score.ts'
import { defaultForm } from '../src/music/form.ts'
import { makeArrangement, editArrangement } from '../src/music/arrangement.ts'
import { Library, displayName } from '../src/library.ts'
import { defaultTitle } from '../src/i18n.ts'

function memoryStore(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => {
      values.set(k, v)
    },
    removeItem: (k) => {
      values.delete(k)
    },
    clear: () => values.clear(),
  }
}
test('Named loops, edits and arrangements persist without storing chats, keys or record state', () => {
  const storage = memoryStore(),
    before = new Library(storage)
  const title = defaultTitle('en')
  const loop = before.save({ title, song: startSong }, 'en')
  const alt = copy(startSong)
  alt.parts.bass.enabled = true
  const bass = before.save({ title, song: alt }, 'en')
  const plan = makeArrangement(alt, defaultForm(32))
  const bar = copy(plan.bars[13])
  bar.parts.lead.enabled = false
  bar.parts.snare.gain = 0.28
  const edit = editArrangement(plan, 13, bar)
  const complete = before.save({ title, song: edit.source, sections: edit.sections }, 'en')
  assert.match(displayName(loop, 'en'), /Disco/)
  assert.match(displayName(bass, 'fi'), /Synabasso/)
  assert.match(displayName(complete, 'en'), /32 bars/)
  assert.equal(before.save({ title, song: alt }, 'en').id, bass.id)
  before.name(bass.id, 'Late night bass')
  const after = new Library(storage)
  assert.equal(after.entries.length, 3)
  assert.equal(displayName(after.entries[1], 'fi'), 'Late night bass')
  const loaded = after.entries[0]
  assert.deepEqual(
    makeArrangement(loaded.song, loaded.sections!).bars.map((s) => codeOf(s)),
    edit.bars.map((s) => codeOf(s)),
  )
  assert.equal(loaded.id, complete.id)
  assert.equal(after.remove(bass.id), true)
  assert.equal(new Library(storage).entries.length, 2)
  assert.doesNotMatch(JSON.stringify(loaded), /API_KEY|messages|recordAt|transcript/)
})
test('Dragging one fader keeps one automatically named revision', () => {
  const lib = new Library(memoryStore())
  const initial = { song: startSong, title: 'Flight' }
  const original = lib.save(initial, 'en')
  const one = lib.save({ ...initial, song: { ...startSong, bpm: 121 } }, 'en')
  for (let n = 122; n <= 144; n++) lib.save({ ...initial, song: { ...startSong, bpm: n } }, 'en', one.id)
  assert.equal(lib.entries.length, 2)
  assert.equal(lib.entries[0].song.bpm, 144)
  assert.equal(lib.entries[1].id, original.id)
  assert.equal(lib.entries[1].song.bpm, 120)
})
test('Damaged storage cannot replace or block a valid version', () => {
  const store = memoryStore()
  store.setItem('astraman.score.v1.bad', '{')
  store.setItem('other-user-data', 'untouched')
  new Library(store).save({ title: 'OK', song: startSong }, 'fi')
  const loaded = new Library(store)
  assert.deepEqual(
    loaded.entries.map((e) => e.title),
    ['OK'],
  )
  assert.equal(store.getItem('other-user-data'), 'untouched')
})
test('The settings writer preserves other environment values and requires explicit replacement', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'astraman-key-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, '.env.local')
  const value = 'sk-' + 'not-a-real-credential'.repeat(2)
  const next = value + 'second'
  writeFileSync(path, 'OTHER_SETTING=keep\nOPENAI_API_KEY=\nANOTHER=yes\n')
  assert.ok(storeKey(value, false, dir))
  assert.equal(statSync(path).mode & 0o777, 0o600)
  assert.equal(storeKey(next, false, dir), false)
  assert.equal(readFileSync(path, 'utf8').includes(next), false)
  assert.equal(storeKey(next, true, dir), true)
  assert.ok(
    readFileSync(path, 'utf8').includes(
      'OTHER_SETTING=keep\nOPENAI_API_KEY=' + next + '\nANOTHER=yes\n',
    ),
  )
  assert.throws(() => storeKey(value + '\nOTHER_SETTING=changed', true, dir))
  assert.deepEqual(readdirSync(dir), ['.env.local'])
})
test('The settings writer refuses symlinks or duplicate definitions', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'astraman-settings-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, '.env.local'),
    other = join(dir, 'other')
  writeFileSync(other, 'keep')
  symlinkSync(other, path)
  const value = 'sk-' + 'only-for-this-test'.repeat(2)
  assert.throws(() => storeKey(value, true, dir))
  assert.equal(readFileSync(other, 'utf8'), 'keep')
  rmSync(path)
  writeFileSync(path, 'OPENAI_API_KEY=\nOPENAI_API_KEY=\n')
  assert.throws(() => storeKey(value, true, dir))
})
test('Stars are opt in, survive reload and cannot be overwritten by a grouped fader edit', () => {
  const storage = memoryStore()
  const lib = new Library(storage)
  const version = { title: 'Home', song: copy(startSong) }
  const loop = lib.save(version, 'en')
  assert.equal(loop.starred, undefined)
  lib.star(loop.id, true)
  const newer = lib.save({ ...version, song: { ...version.song, bpm: 121 } }, 'en', loop.id)
  assert.notEqual(newer.id, loop.id)
  assert.equal(newer.starred, undefined)
  lib.name(loop.id, 'Favorite')
  const reopened = new Library(storage)
  assert.equal(reopened.entries.length, 2)
  const selected = reopened.entries.find((e) => e.starred)!
  assert.equal(selected.id, loop.id)
  assert.equal(selected.song.bpm, 120)
  assert.equal(selected.custom, 'Favorite')
  reopened.star(selected.id, false)
  assert.ok(!new Library(storage).entries.some((e) => e.starred))
})
test('History names the musical edit in either language without relying on chat text or import names', async () => {
  const { starter } = await import('../src/music/starters.ts')
  const { stock } = await import('../src/bank/stock.ts')
  const storage = memoryStore(),
    lib = new Library(storage)
  const initial = { song: starter(2), title: 'Orbit Shift' }
  const first = lib.save(initial, 'en')
  const open = copy(initial)
  open.song.parts.hats.pattern = 'hh hh hh oh'
  const hats = lib.save(open, 'fi', undefined, initial)
  assert.match(displayName(hats, 'fi'), /Avoin hi-hat/)
  assert.match(displayName(hats, 'en'), /Open hi-hat/)
  const solo = copy(open)
  solo.song.parts.lead.enabled = true
  solo.song.parts.lead.sample = stock.find((x) => x.name === 'Marimba C5')!.id
  const next = lib.save(solo, 'fi', undefined, open)
  assert.match(displayName(next, 'fi'), /Marimba/)
  assert.doesNotMatch(next.autoName, /u_[0-9a-f]{24}/)
  lib.name(first.id, 'Keep this title')
  const imported = copy(solo)
  imported.song.parts.lead.sample = 'u_123456789012345678901234'
  const personal = lib.save(imported, 'en', undefined, solo)
  assert.match(displayName(personal, 'en'), /Lead · Sample/)
  const after = new Library(storage)
  assert.equal(displayName(after.entries.at(-1)!, 'fi'), 'Keep this title')
  assert.equal(after.entries.length, 4)
  assert.match(displayName(after.entries[2], 'en'), /Open hi-hat/)
  assert.equal(
    after.entries[1].focus && JSON.stringify(after.entries[1].focus),
    JSON.stringify({ track: 'lead', field: 'sound' }),
  )
})
