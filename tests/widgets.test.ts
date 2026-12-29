import test from 'node:test'
import assert from 'node:assert/strict'
import { codeOf, copy, startSong, tracks } from '../src/music/score.ts'
import { parseCode, validate } from '../src/music/patterns.ts'
import { makeArrangement, editArrangement } from '../src/music/arrangement.ts'
import { widgetsFor } from '../src/music/widgets.ts'
import { Session } from '../src/session.ts'
import { Library } from '../src/library.ts'
import { originals } from '../src/bank/editions.ts'
const interactive = [
  'setcpm(125 / 4)',
  'kick: s("bd*4").gain(slider(.84))._scope()',
  'bass: note("a1 ~ e2 g2 ~ c2 a1 ~")',
  '  .s("sawtooth") // this chain continues',
  '  .lpf(slider(800, 100, 8000, 10))',
  '  .acidenv(slider(0.3))',
  '  .duck(slider(0.48))',
  '  .gain(0.5)',
  '  ._pianoroll()',
  'hats: s("[~ hh]*4").gain(0.33)._spectrum()',
  'pad: note("[a3,c4,e4]").s("triangle").room(slider(0)).delay(slider(.12))',
].join('\n')
test('Multiline inline controls and all visualizers survive editor, copy and history', () => {
  const s = parseCode(interactive, startSong)
  assert.equal(s.parts.bass.widgets?.view, 'pianoroll')
  assert.equal(s.parts.bass.widgets?.sliders.length, 3)
  assert.equal(s.parts.kick.widgets?.view, 'scope')
  assert.equal(s.parts.hats.widgets?.view, 'spectrum')
  assert.equal(s.parts.bass.acidenv, 0.3)
  const text = codeOf(s)
  assert.equal(text, codeOf(parseCode(text, startSong)))
  assert.match(text, /room\(slider\(0\)\)/)
  assert.match(text, /lpf\(slider\(800, 100, 8000, 10\)\)/)
  assert.doesNotMatch(codeOf(s, 'fi', 'plain'), /slider|_pianoroll|_scope|_spectrum/)
  const data = new Map<string, string>()
  const memory: Storage = {
    clear: () => data.clear(),
    removeItem: (k: string) => {
      data.delete(k)
    },
    key: (i: number) => [...data.keys()][i],
    setItem: (k: string, v: string) => data.set(k, v),
    getItem: (k: string) => data.get(k) ?? null,
    get length() {
      return data.size
    },
  }
  new Library(memory).save({ title: 'Wet', song: s }, 'en')
  assert.deepEqual(new Library(memory).entries[0].song, s)
})
test('Automatic controls preserve sound and can be reopened on every section', () => {
  for (const piece of originals) {
    const plan = makeArrangement(piece.song, piece.sections!)
    for (const s of plan.bars) {
      const code = codeOf(s, 'en', 'auto')
      const parsed = parseCode(code, s)
      assert.equal(codeOf(parsed, 'en', 'plain'), codeOf(s, 'en', 'plain'))
      assert.equal(codeOf(parsed, 'en', 'auto'), code)
      for (const id of tracks) if (s.parts[id].enabled) assert.ok(parsed.parts[id].widgets?.view)
    }
  }
})
test('Unsafe or ambiguous slider and draw calls are rejected before reaching audio', () => {
  const song = copy(startSong)
  for (const op of [
    'gain(slider(9))',
    'gain(slider(.2, 0, 0))',
    'gain(slider(.3, 0, 1, 0))',
    'gain(slider(0.3, -1, 1))',
    'lpf(slider(80, 80, 25000, 0.1))',
    'lpf(slider(0))',
    'gain(slider(0.8,0,.5))',
    'gain(slider(0.7)).gain(.2)',
    'room(slider(.1)).room(slider(.2))',
    'delay(slider(undefined))',
    '_scope(fetch("bad"))',
    '_scope()._pianoroll()',
    'gain(slider(alert(1)))',
    '_spectrum(); window.gotcha = true',
    'acidenv(1.2)',
    'acidenv(slider(1.0,0,1,.0000001))',
    'duck(slider(.2))',
  ]) {
    assert.throws(() => parseCode('kick: s("bd*4")\n.' + op, song), op)
  }
  assert.deepEqual(song, startSong)
})
test('Visual and envelope edits affect only the current section and can be removed', () => {
  const source = parseCode(interactive, startSong)
  const plan = makeArrangement(source, [
    { kind: 'verse', bars: 4 },
    { kind: 'build', bars: 4 },
  ])
  const changed = copy(plan.bars[5])
  delete changed.parts.bass.acidenv
  delete changed.parts.bass.widgets
  const result = editArrangement(plan, 5, changed)
  assert.deepEqual(plan.bars.slice(0, 4), result.bars.slice(0, 4))
  for (const bar of result.bars.slice(4)) {
    assert.equal(bar.parts.bass.acidenv, 0)
    assert.equal(bar.parts.bass.widgets, null)
    validate(bar)
  }
  const held = copy(source)
  held.parts.bass.lpf = 13000
  assert.ok(widgetsFor('bass', held.parts.bass, 'written')!.sliders[0].max >= 13000)
  assert.doesNotThrow(() => parseCode(codeOf(held), startSong))
})
test('Dragging one inline parameter makes one undo unit, separate from the next parameter', (t) => {
  const s = new Session()
  s.state.song = parseCode(interactive, startSong)
  t.mock.method(s.engine, 'unlock', () => ({}))
  t.mock.method(s.engine, 'play', () => {})
  t.mock.method(s.engine, 'stop', () => {})
  s.slider('bass', 'acidenv', 0.33)
  s.slider('bass', 'acidenv', 0.38)
  s.slider('bass', 'lpf', 660)
  s.slider('bass', 'lpf', 740)
  assert.equal(s.state.entries.length, 3)
  assert.ok(s.undo())
  assert.equal(s.state.song.parts.bass.acidenv, 0.38)
  assert.equal(s.state.song.parts.bass.lpf, 800)
  assert.ok(s.undo())
  assert.equal(s.state.song.parts.bass.acidenv, 0.3)
})
