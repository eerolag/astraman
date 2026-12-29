import { browserEdition } from '../platform.ts'
import { textFor, trackName, sectionList } from '../i18n.ts'
import type { Language } from '../i18n.ts'
import { lengthOf, requestedForm, wantsForm } from './form.ts'
import { duckChange } from './ducking.ts'
import { soundRequest, swapSound } from './sounds.ts'
import { rankSounds } from './catalog.ts'
import type { Traits } from './traits.ts'
import { copy, tracks, clamp, startSong, melodic } from './score.ts'
import type { Song, Track } from './score.ts'
import { groove, localChange, styleWords } from './jam.ts'
import type { Change } from './jam.ts'

export const styleNames = {
  house: 'House',
  techno: 'Techno',
  disco: 'Disco',
  trance: 'Trance',
  trap: 'Trap',
  lofi: 'Lo-fi',
  rock: 'Rock',
  breaks: 'Drum & bass',
}
export const styleOf = (input: string) => styleWords.find(([, re]) => re.test(input.toLowerCase()))?.[0]
const enChanges: Record<Track, string> = {
  kick: 'The kick anchors the downbeat.',
  snare: 'I’m putting the backbeat on two and four.',
  hats: 'The hi-hat plays in the gaps between kicks.',
  bass: 'I’m adding a springy synth bass. Listen for the octave jump.',
  pad: 'I’m letting the chords bloom behind the rhythm.',
  lead: 'I’m answering the bass with a short melody and a trailing echo.',
}
function normalize(input: string) {
  const t = input
    .trim()
    .toLowerCase()
    .replace(/\ba minute\b/g, '1 minute')
    .replace(/\bhalf (?:a )?minute\b/g, '0.5 minute')
    .replace(/(\d+)-(minute|second|min|sec|bar|tahti)/g, '$1 $2')
  if (/^sing\b/.test(t)) return input
  return t
    .replace(/^drop (?:the |my )?(?=bass|kick|snare|chords|lead|hats|drums)/, 'remove ')
    .replace(/thirty[ -]two/g, '32')
    .replace(/sixty[ -]four/g, '64')
    .replace(/sixteen/g, '16')
    .replace(/\beight\b/g, '8')
    .replace(/\bfour\b/g, '4')
    .replace(/\bone\b/g, '1')
    .replace(/\btwo\b/g, '2')
    .replace(/\bstart over\b|\breset the beat\b/, 'alusta')
    .replace(/stop (?:the )?music|stop playing|stop playback/, 'stop')
    .replace(/play (?:it|the beat|the music)|resume|let.s go/, 'play')
    .replace(/\bimprovis(?:e|ation|ing)\b/, 'improvisoi')
    .replace(
      /turn (?:the )?(.*?) (down|up)\b/g,
      (_, target: string, direction: string) => target + (direction === 'down' ? ' quieter' : ' louder'),
    )
    .replace(
      /turn (off|on) (?:the )?(.*)/,
      (_, power: string, target: string) => target + (power === 'off' ? ' off' : ' päälle'),
    )
    .replace(/\bturn up\b/g, 'louder')
    .replace(/\bturn down\b/g, 'quieter')
    .replace(/\bquicker\b|\bspeed up\b|\braise the tempo\b/, 'nopeuta')
    .replace(/\bslow down\b|\bslow it down\b|\blower the tempo\b/, 'hidasta')
    .replace(/\bsofter\b/g, 'pehmeä')
    .replace(/\bdeeper\b|\bdeep\b/g, 'syvä')
    .replace(/\bjust\b/g, 'only')
    .replace(/\bcut\b/g, 'remove')
    .replace(/bring back|unmute/g, 'takaisin')
    .replace(/bring in/g, 'add')
    .replace(/synth bass/g, 'bass')
    .replace(/\bsynths?\b/g, 'syntikka')
    .replace(/\bhi hats?\b/g, 'hi-hat')
    .replace(/\bbassline\b/g, 'bass')
    .replace(/a (?:short )?breakdown|breakdown\b/g, 'break')
    .replace(
      /what are you doing|what is this|what.s (?:happening|going on)|describe (?:this|the beat)/,
      'mitä soitat nyt',
    )
    .replace(/talk to me|explain your changes|speak|commentary/g, 'selostus')
    .replace(/(\d+)-(?=bar|tahti)/g, '$1 ')
    .replace(/\bbar(s)?\b/g, 'tahtia')
    .replace(/\badd\b/g, 'lisää')
}

export function changeFor(
  text: string,
  current: Song,
  turn: number,
  lang: Language,
  likes: Traits[] = [],
): Change {
  const duck = duckChange(text, current, lang)
  if (duck) return duck
  const t = textFor(lang)
  const normalized = normalize(text).replace(/(\d+)-(minute|second|tahti)/g, '$1 $2')
  if (
    /^(?:älä (?:lisää|vaihda|muuta|tee)|en halua|(?:do not|don't|never) (?:add|switch|change|make|use))\s/.test(
      normalized,
    )
  )
    return {
      reply: t('I’ll keep the current pattern.', 'Pidän nykyisen kuvion ennallaan.'),
    }
  const style = styleOf(text)
  const styleName = style && styleNames[style]
  if (wantsForm(normalized) && !/^sing\b/i.test(normalized)) {
    const source = style ? groove(style) : copy(current)
    const tempo = normalized.match(/(\d{2,3})\s*(?:bpm|iskua)/)
    if (tempo) source.bpm = clamp(Number(tempo[1]), 50, 200)
    const sections = requestedForm(normalized, source.bpm)
    const count = lengthOf(sections)
    const layout = sectionList(sections, lang)
    return {
      song: source,
      sections,
      style: styleName,
      reply:
        t(
          'I’ll play ' + count + ' bars and let the last notes ring out. ',
          'Soitan ' + count + ' tahtia ja annan viimeisten äänten soida loppuun. ',
        ) +
        layout +
        '.',
    }
  }
  const choice = soundRequest(text, current, likes)
  const namedPart = /\b(?:bass(?!or| drum)|melodi|lead|pad|chord|soin[tn]|liidi|sound)/.test(normalized)
  const genrePart =
    !!style &&
    style !== 'breaks' &&
    namedPart &&
    !/vaihda tyyli|muuta tyyli|switch to|make it /.test(normalized)
  if (choice && (!style || genrePart)) return swapSound(current, choice, lang)
  if (genrePart) {
    const role = /\bbass/.test(normalized)
      ? 'bass'
      : /lead|liidi|melodi/.test(normalized)
        ? 'lead'
        : 'pad'
    return swapSound(current, { role, wave: rankSounds(current, role, text, likes)[0] }, lang)
  }
  const c = localChange(normalized, current, turn)
  if (styleName && c.song) c.style = styleName
  // Use the catalogue on the first entrance of a melodic voice. Leave
  // explicitly programmed voices and unmute commands unchanged.
  if (c.song && !c.style && !c.restoreAfter && !/takaisin|päälle|unmute|bring back/i.test(text)) {
    for (const id of melodic) {
      const before = current.parts[id],
        part = c.song.parts[id]
      if (
        !before.enabled &&
        part.enabled &&
        before.wave === startSong.parts[id].wave &&
        before.pattern === startSong.parts[id].pattern &&
        part.wave === before.wave
      ) {
        part.wave = rankSounds(c.song, id, text, likes)[0]
      }
    }
  }
  if (lang === 'fi') return c
  const song = c.song
  let reply = ''
  if (c.lyric) {
    if (c.lyric === 'Yö kantaa, valo vaihtuu. Me liikutaan.')
      c.lyric = 'City lights, open skies. We’re moving.'
    reply = 'I’ll put that phrase through a vocoder and bring it in on the beat.'
  } else if (c.voice)
    reply = {
      off: 'I’ll keep my replies in the chat.',
      talk: 'I’ll talk you through each change.',
      echo: 'I’ll add an echo in time with the beat.',
      vocoder: 'A synth will follow the syllables of my voice.',
    }[c.voice]
  else if (c.transport === 'undo') reply = 'I’ll bring back the previous version.'
  else if (c.transport === 'stop') reply = 'I’ve stopped the music. Your pattern is still here.'
  else if (c.transport === 'play') reply = 'Starting the beat.'
  else if (c.improvise === true) reply = 'I’ll introduce a variation every eight bars.'
  else if (c.improvise === false && !song) reply = 'I’ll stay with this pattern.'
  else if (c.restoreAfter)
    reply = 'I’ll drop the kick and bass for ' + c.restoreAfter + ' bars, then bring them back.'
  else if (c.song && styleName)
    reply =
      'Switching to ' +
      styleName +
      ' at ' +
      c.song.bpm +
      ' BPM. ' +
      {
        house: 'Short chords answer the bass.',
        disco: 'The bass jumps an octave between chord stabs.',
        techno: 'I’ll leave room for a tight, repeating bass line.',
        trance: 'The offbeat bass pushes the arpeggio forward.',
        lofi: 'Warm seventh chords hang behind the drums.',
        trap: 'The half-time snare leaves room for short hi-hat rolls.',
        rock: 'I’m adding a snare and chunky fifths.',
        breaks: 'The broken kick pattern moves against a steady snare.',
      }[style!]
  else if (song) {
    const changed = tracks.filter(
      (id) => JSON.stringify(current.parts[id]) !== JSON.stringify(song.parts[id]),
    )
    const messages: string[] = []
    for (const id of changed.slice(0, 2)) {
      const part = song.parts[id],
        before = current.parts[id]
      const name = trackName(id, lang)
      if (!part.enabled) messages.push(name + ' muted.')
      else if (!before.enabled) messages.push(enChanges[id])
      else if (part.gain !== before.gain)
        messages.push(name + ' at ' + Math.round(part.gain * 100) + '%.')
      else if (part.room !== before.room || part.delay !== before.delay)
        messages.push(
          part.room || part.delay
            ? 'I’m adding space and a tempo-synced echo.'
            : 'I’ve cleared the echo and reverb.',
        )
      else if (part.lpf !== before.lpf)
        messages.push(
          'I’ll shift the filter on the ' + name.toLowerCase() + ' to change its brightness.',
        )
      else messages.push('I’m changing the ' + name.toLowerCase() + ' pattern for a different feel.')
    }
    if (song.bpm !== current.bpm || (!messages.length && /bpm|tempo/.test(normalized)))
      messages.push('Tempo set to ' + song.bpm + ' BPM.')
    if (!messages.length) messages.push('That pattern is already in place.')
    reply = [...new Set(messages)].join(' ')
  } else if (c.reply.includes('bd on'))
    reply =
      'bd is a kick, cp is a clap and hh is a hi-hat. An asterisk repeats a sound. A tilde leaves space.'
  else if (c.reply.startsWith('Tempo on') || c.reply.startsWith('Kaikki raidat'))
    reply =
      'The tempo is ' +
      current.bpm +
      ' BPM. Active tracks include ' +
      tracks
        .filter((id) => current.parts[id].enabled && current.parts[id].gain)
        .map((id) => trackName(id, lang).toLowerCase())
        .join(', ') +
      '.'
  else
    reply = browserEdition
      ? 'Try “add bass”, “128 BPM” or “arrange 32 bars”.'
      : 'Try “add bass”, “128 BPM” or “arrange 32 bars”. Switch to GPT chat for a free-form conversation.'
  return { ...c, reply }
}

export function improvise(current: Song, turn: number, lang: Language) {
  return changeFor(lang === 'fi' ? 'yllätä minut' : 'surprise me', current, turn, lang)
}
// Recovery is intentionally conservative. Never turn a question, a vague
// reference, or a request for speech into an unrelated musical change.
export function localAlternative(text: string, current: Song, turn: number, language: Language) {
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, '')
  const choice = soundRequest(text, current)
  if (choice) return swapSound(current, choice, language)
  if (
    clean.length > 150 ||
    /[?:"“”]|^(?:what|how|why|tell|explain|mikä|mitä|kerro|miksi|selitä|miten|älä|don't|do not)\s/.test(
      clean,
    )
  )
    return
  const simple =
    /^(?:lisää |tee |soita |vaihda |vie tämä |ota |poista |add |remove |play |write |switch to |take it into |take a |make (?:a |it )?)?(?:a |the )?(?:groovaava |groovy |pehmeät |soft |tarttuva |catchy |matala |deep |synth |tiheämpi |bass |vahvempi )?(?:basso(?:a)?|bass(?:line)?|kick|bassorumpu|hi[ -]?hats?|virveli|snare|chords|soinnut|melodia|melody|lead|pad|kaikua|reverb|trance(?:en)?|techno|house|disco|rock|trap|lo-?fi(?:in)?|drum and bass)(?: pois| kovemmalle| hiljempaa| louder| quieter)?$/.test(
      clean,
    )
  const tempo =
    /^(?:(?:set |aseta |nosta |laske )?(?:tempo(?: to)? )?\d{2,3}\s*bpm|(?:a bit |hieman )?(?:faster|slower|nopeammin|hitaammin))$/.test(
      clean,
    )
  const timed = /\d/.test(clean) && /tah(?:ti|di)|bars?|minuut|minute|sekunti|second/.test(clean)
  if (!simple && !tempo && !timed) return
  const local = changeFor(text, current, turn, language)
  if (
    !local.song ||
    local.transport ||
    local.lyric ||
    local.voice ||
    local.improvise ||
    (!local.sections && !local.restoreAfter && timed && !tempo)
  )
    return
  return local
}
