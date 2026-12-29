import test from 'node:test'
import assert from 'node:assert/strict'
import { codeOf, copy, startSong, tracks } from '../src/music/score.ts'
import { eventsFor, parseCode, validate } from '../src/music/patterns.ts'
import {
  drumColors,
  drums,
  waves,
  foundations,
  instruments,
  soundGuide,
} from '../src/music/instruments.ts'
import { auditionSong, swapSound, usesDrum } from '../src/music/sounds.ts'
import { changeFor } from '../src/music/commands.ts'
import { readProposal } from '../src/voice/contract.ts'
import { liveRequest } from '../server/assistant.ts'

test('Every named melodic sound is playable on each role and round-trips without changing notes or effects', () => {
  assert.equal(waves.length, 260)
  for (const wave of waves) {
    for (const role of ['bass', 'pad', 'lead'] as const) {
      const song = copy(startSong)
      song.parts[role].enabled = true
      song.parts[role].duck = 0.55
      const next = swapSound(song, { role, wave }, 'fi').song!
      assert.equal(next.parts[role].wave, wave)
      assert.deepEqual(next.parts[role], { ...song.parts[role], wave })
      assert.equal(codeOf(parseCode(codeOf(next), startSong)), codeOf(next))
      assert.deepEqual(
        eventsFor(song, 0).map((e) => [e.id, e.start, e.length, e.hz]),
        eventsFor(next, 0).map((e) => [e.id, e.start, e.length, e.hz]),
      )
      const preview = auditionSong({ role, wave })
      assert.deepEqual(
        tracks.filter((track) => preview.parts[track].enabled),
        [role],
      )
      assert.ok(eventsFor(validate(preview), 0).length)
    }
  }
  for (const wave of foundations) {
    assert.ok(soundGuide.includes(wave))
    const { role, title } = instruments[wave]
    assert.equal(changeFor('Add ' + title[0], startSong, 0, 'en').song?.parts[role].wave, wave, title[0])
    assert.equal(
      changeFor('Lisää ' + title[1], startSong, 0, 'fi').song?.parts[role].wave,
      wave,
      title[1],
    )
  }
})

test('All percussion swaps retain the rhythm, and are understood by the code editor', () => {
  for (const drum of drums) {
    const next = swapSound(startSong, { drum }, 'fi').song!
    const id = drumColors[drum].track
    assert.ok(usesDrum(next, drum))
    assert.deepEqual(
      eventsFor(startSong, 0).map((e) => e.start),
      eventsFor(next, 0).map((e) => e.start),
    )
    assert.equal(codeOf(parseCode(codeOf(next), startSong)), codeOf(next))
    const hits = eventsFor(auditionSong({ drum }), 0)
    assert.ok(hits.length)
    assert.ok(hits.every((hit) => hit.id === id))
  }
})

test('The same instrument guide reaches Live and the constrained proposal reader', () => {
  const state = { code: codeOf(startSong), playing: true, improvising: false }
  const { session } = liveRequest({ state, sdp: 'v=0 local offer' })
  if (session.delegation?.type !== 'responses') throw Error('Missing musician')
  assert.ok(session.delegation.responses.instructions?.includes(soundGuide))
  for (const wave of waves) {
    const reply = readProposal(
      {
        reply: 'Switching voices.',
        code: {
          bpm: null,
          tracks: [
            {
              track: 'pad',
              enabled: true,
              pattern: null,
              wave,
              room: null,
              lpf: null,
              delay: null,
              duck: null,
              gain: null,
            },
          ],
        },
        transport: null,
        sections: null,
        restoreAfter: null,
        improvise: null,
        lyric: null,
        voice: null,
      },
      startSong,
    )
    assert.deepEqual(reply.song?.parts.pad, { ...startSong.parts.pad, enabled: true, wave })
  }
})
test('Local arrangements choose instruments for their role and genre', () => {
  for (const [style, role, wave] of [
    ['lo-fi', 'pad', 'epiano'],
    ['disco', 'pad', 'epiano'],
    ['house', 'pad', 'organ'],
    ['trap', 'bass', 'sub'],
    ['drum and bass', 'bass', 'reese'],
    ['techno', 'bass', 'acid'],
    ['trance', 'lead', 'supersaw'],
    ['trance', 'pad', 'strings'],
  ] as const) {
    const c = changeFor('Make a 32 bar ' + style + ' track', startSong, 0, 'en')
    assert.ok(c.sections)
    assert.equal(c.song?.parts[role].wave, wave)
  }
})
