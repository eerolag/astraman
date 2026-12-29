import { browserEdition } from '../platform.ts'
import { link } from './link.ts'
import type { ClientEvent, ServerEvent } from 'openai/resources/live/live'
import { z } from 'zod'
import type { Engine } from '../music/engine.ts'
import type { VoiceMode } from '../music/jam.ts'
import { voiceGraph } from './sound.ts'
import { InvalidProposal } from './schema.ts'
import type { Language } from '../i18n.ts'
import type {
  Traits,
  SoundHint,
  LocalSound,
  TextureHint,
  ProfileHint,
  ScoreHint,
} from '../music/traits.ts'
import type { Track } from '../music/score.ts'
import type { OpenAIVoice } from './voices.ts'
import type { Composer } from './composer.ts'
import { instrumentMessages, typedMessages } from './live-context.ts'

export type InstrumentState = {
  code: string
  inspirations?: Traits[]
  soundHints?: SoundHint[]
  libraryIdeas?: Traits[]
  profiles?: ProfileHint[]
  scoreIdeas?: ScoreHint[]
  textures?: TextureHint[]
  sampleHints?: LocalSound[]
  sampled?: Track[]
  playing: boolean
  improvising: boolean
  revision?: number
  form?: string
  language?: Language
}
const stamp = (state: InstrumentState) =>
  JSON.stringify(
    state.revision === undefined
      ? state
      : [
          state.revision,
          state.playing,
          state.improvising,
          state.language,
          state.sampleHints,
          state.inspirations,
        ],
  )
const unconfirmedClose = 'Mikrofoni on suljettu. GPT-Live ei vahvistanut puhelun päättymistä.'
export async function post(path: 'chat' | 'live', body: unknown, signal: AbortSignal) {
  const response = browserEdition
    ? await link.request(path, body, signal)
    : await fetch('/api/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      })
  const data = await response.json()
  if (!response.ok) {
    if (data.error === 'proposal') throw new InvalidProposal()
    if (data.error === 'key')
      throw Error('OpenAI-avain puuttuu palvelimelta. Paikallinen soitto toimii edelleen.')
    if (response.status === 401) throw Error('OpenAI-avain ei kelvannut. Tarkista avain asetuksista.')
    if (response.status === 403 || response.status === 404)
      throw Error('Tämä OpenAI-projekti ei saanut yhteyttä malliin. Tarkista käyttöoikeudet.')
    if (data.code === 'quota')
      throw Error('OpenAI-projektin käyttöraja tuli vastaan. Voit jatkaa paikallisesti.')
    if (response.status === 429) throw Error('Liian monta pyyntöä. Odota hetki ja yritä uudelleen.')
    throw Error('GPT-yhteys ei onnistunut. Voit jatkaa paikallisesti.')
  }
  return data
}

type Listener = {
  ready: () => void
  pending?: (active: boolean) => void
  end: (reason: string) => void
  state: (refreshHints?: boolean) => InstrumentState
  delivered?: (state: InstrumentState) => void
  transcript: (role: 'user' | 'assistant', delta: string, start?: number, end?: number) => void
  perform: (raw: unknown) => string
  warn: (reason: string) => void
}

export function liveEvents(listener: Listener, send: (event: ClientEvent) => void) {
  const seen = new Set<string>()
  const snapshots = new Map<string, string>()
  const pending = new Set<string>()
  function finish(id?: string | null) {
    if (!pending.size) return
    if (id) pending.delete(id)
    else pending.clear()
    if (!pending.size) listener.pending?.(false)
  }
  const toolCall = z.object({
    type: z.literal('function_call'),
    call_id: z.string().min(1),
    name: z.string(),
    arguments: z.string(),
  })
  return (event: ServerEvent) => {
    switch (event.type) {
      case 'session.started':
        listener.ready()
        break
      case 'session.closed':
        finish()
        listener.end('')
        break
      case 'session.input_transcript.delta':
      case 'session.output_transcript.delta':
        listener.transcript(
          event.type === 'session.input_transcript.delta' ? 'user' : 'assistant',
          event.delta,
          event.start_ms,
          event.end_ms,
        )
        break
      case 'session.delegation.created':
        snapshots.set(event.delegation.id, stamp(listener.state()))
        pending.add(event.delegation.id)
        listener.pending?.(true)
        break
      case 'response.event': {
        const nested = event.event
        if (
          [
            'response.completed',
            'response.incomplete',
            'response.failed',
            'response.cancelled',
            'error',
          ].includes(String(nested.type))
        ) {
          if (nested.type === 'response.failed' || nested.type === 'error') {
            listener.warn(
              'Musiikkimalli ei vastannut. Voit jatkaa soittoa ja vaihtaa mallia ennen seuraavaa puhelua.',
            )
          } else if (nested.type === 'response.incomplete') {
            listener.warn('Musiikkimallin vastaus jäi kesken. Kokeile lyhyempää muutosta.')
          }
          finish(event.delegation_id)
          return
        }
        if (nested.type !== 'response.output_item.done') return
        const parsed = toolCall.safeParse(nested.item)
        if (!parsed.success) return
        const { call_id, name, arguments: args } = parsed.data
        if (seen.has(call_id)) return
        seen.add(call_id)
        let output: string
        let updated: InstrumentState | undefined
        const snapshot = event.delegation_id && snapshots.get(event.delegation_id)
        const stale = !!snapshot && snapshot !== stamp(listener.state())
        try {
          if (name !== 'perform') throw Error('Unknown function')
          if (stale) throw Error('State changed')
          const result = listener.perform(JSON.parse(args))
          updated = listener.state(true)
          output = JSON.stringify({ ok: true, result, state: updated })
        } catch {
          output = JSON.stringify({
            ok: false,
            reason: stale
              ? 'The user changed the score, transport or sound library. Keep the latest version. Do not retry.'
              : 'Invalid score. No change was made. Check syntax and ranges.',
          })
          listener.warn(
            stale
              ? 'Säilytin viimeisimmän muutoksesi.'
              : 'En saanut tästä toimivaa kuviota. Edellinen versio säilyi.',
          )
        }
        finish(event.delegation_id)
        send({ type: 'response.item.create', item: { type: 'function_call_output', call_id, output } })
        if (updated) listener.delivered?.(updated)
        send({ type: 'response.create' })
        break
      }
      case 'error':
        if ((event.client_event_id ?? event.error?.client_event_id)?.startsWith('instrument-')) {
          listener.warn('Soittimen tietoja ei voitu päivittää GPT-Livelle. Voit jatkaa soittoa.')
          break
        }
        finish()
        listener.warn('GPT-Live ei pystynyt käsittelemään pyyntöä. Kokeile lyhyempää muutosta.')
        break
    }
  }
}

export class Live {
  private listener: Listener
  private engine: Engine
  private peer?: RTCPeerConnection
  private events?: RTCDataChannel
  private microphone?: MediaStream
  private remote?: HTMLAudioElement
  private release?: () => void
  private abort = new AbortController()
  private startup = 0
  private limit = 0
  private duckTimer = 0
  private closed = false
  private closing = false
  private ready = false
  private mode: VoiceMode = 'talk'
  private bpm = 120
  private lastState?: InstrumentState
  private messageId = 0
  private stream?: MediaStream
  constructor(engine: Engine, listener: Listener) {
    this.listener = listener
    this.engine = engine
  }
  send(event: ClientEvent) {
    if (this.ready && this.events?.readyState === 'open') this.events.send(JSON.stringify(event))
  }
  typeMessage(text: string) {
    if (!this.ready || this.closing || this.events?.readyState !== 'open') return false
    this.update()
    // Only the final fragment requests a reply. Never issue a parallel chat call.
    for (const content of typedMessages(text)) {
      this.send({ type: 'session.thinking.append', delegation_id: null, content })
    }
    return true
  }
  update(refreshHints = false) {
    if (this.closed || this.closing) return
    // Revoke shared examples even during mic permission or WebRTC setup,
    // before the first snapshot leaves the browser.
    const state = this.listener.state(refreshHints)
    if (!this.ready || this.events?.readyState !== 'open') return
    for (const content of instrumentMessages(this.lastState, state)) {
      this.send({
        type: 'session.instructions.append',
        event_id: 'instrument-' + ++this.messageId,
        content,
        delegation_id: null,
      })
    }
    this.lastState = state
  }
  voice(mode: VoiceMode, bpm: number) {
    this.mode = mode === 'off' ? 'talk' : mode
    this.bpm = bpm
    if (!this.stream || this.closed) return
    this.release?.()
    const ctx = this.engine.unlock()
    const source = ctx.createMediaStreamSource(this.stream)
    this.release = voiceGraph(ctx, source, this.engine.speech!, this.mode, bpm, ctx.currentTime)
  }
  async start(voice: OpenAIVoice = 'cedar', composer: Composer = 'luna', includeInputAudio = false) {
    this.engine.unlock()
    this.startup = window.setTimeout(() => this.finish('Puheyhteyden avaus kesti liian kauan.'), 35000)
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
        throw Error('Selain ei tue puheyhteyttä. Käytä paikallista soittotilaa.')
      const mic = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (this.closed || this.closing) {
        mic.getTracks().forEach((t) => t.stop())
        return
      }
      this.microphone = mic
      const peer = (this.peer = new RTCPeerConnection())
      for (const track of mic.getAudioTracks()) {
        peer.addTrack(track, mic)
        track.onended = () => this.stop()
      }
      peer.ontrack = ({ track }) => {
        if (this.closed || track.kind !== 'audio') return
        this.stream = new MediaStream([track])
        // Chrome starts the remote sink before the AudioContext can process it.
        const media = (this.remote = new Audio())
        media.muted = true
        media.srcObject = this.stream
        void media.play().catch(() => {})
        this.voice(this.mode, this.bpm)
      }
      peer.onconnectionstatechange = () => {
        if (['closed', 'failed', 'disconnected'].includes(peer.connectionState))
          this.finish(this.closing ? unconfirmedClose : 'Puheyhteys katkesi.')
      }
      const events = (this.events = peer.createDataChannel('oai-events'))
      const handle = liveEvents(
        {
          ...this.listener,
          // A successful tool result already carries the full new snapshot.
          delivered: (state) => {
            this.lastState = state
          },
          ready: () => {
            if (this.ready || this.closed || this.closing) return
            this.ready = true
            clearTimeout(this.startup)
            this.limit = window.setTimeout(
              () =>
                this.stop('Viiden minuutin puheaika päättyi. Avaa yhteys uudelleen, jos haluat jatkaa.'),
              300000,
            )
            this.listener.ready()
            this.update()
          },
          end: () => this.finish(''),
          transcript: (role, delta, start, end) => {
            if (role === 'assistant') {
              this.engine.duck(true)
              clearTimeout(this.duckTimer)
              this.duckTimer = window.setTimeout(() => this.engine.duck(false), 900)
            }
            this.listener.transcript(role, delta, start, end)
          },
        },
        (event) => this.send(event),
      )
      events.onmessage = ({ data }) => {
        try {
          const message = JSON.parse(data)
          if (!this.closing || message.type === 'session.closed') handle(message)
        } catch {
          this.listener.warn('Puheyhteyden viestiä ei voitu käsitellä.')
        }
      }
      events.onclose = () => this.finish(this.closing ? unconfirmedClose : 'Puheyhteys sulkeutui.')
      const offer = await peer.createOffer()
      await peer.setLocalDescription(offer)
      if (peer.iceGatheringState !== 'complete')
        await new Promise<void>((resolve) => {
          const complete = () => {
            clearTimeout(timer)
            peer.onicegatheringstatechange = null
            resolve()
          }
          const timer = window.setTimeout(complete, 2200)
          peer.onicegatheringstatechange = () => {
            if (peer.iceGatheringState === 'complete') complete()
          }
        })
      if (this.closed || this.closing) return
      const state = this.listener.state()
      this.lastState = state
      const answer = await post(
        'live',
        {
          sdp: peer.localDescription?.sdp,
          state,
          voice,
          composer,
          includeInputAudio: composer === 'astra' && includeInputAudio,
        },
        this.abort.signal,
      )
      if (!this.closed) await peer.setRemoteDescription({ type: 'answer', sdp: answer.sdp })
    } catch (error) {
      const e = error as Error
      const reason =
        e.name === 'NotAllowedError'
          ? 'Mikrofonin käyttö estettiin. Voit jatkaa kirjoittamalla.'
          : e.name === 'NotFoundError'
            ? 'Mikrofonia ei löytynyt.'
            : e.name === 'Error'
              ? e.message
              : 'Puheyhteys ei auennut. Tarkista mikrofoni ja verkkoyhteys.'
      this.finish(reason)
    }
  }
  stop(message = '') {
    if (this.closed || this.closing) return
    this.closing = true
    this.microphone?.getTracks().forEach((t) => t.stop())
    if (message) this.listener.warn(message)
    if (this.ready && this.events?.readyState === 'open') {
      this.send({ type: 'session.close' })
      this.release?.()
      this.release = undefined
      window.setTimeout(() => this.finish(unconfirmedClose), 3000)
    } else this.finish('')
  }
  private finish(reason: string) {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.startup)
    clearTimeout(this.limit)
    clearTimeout(this.duckTimer)
    this.abort.abort()
    this.microphone?.getTracks().forEach((t) => t.stop())
    this.release?.()
    if (this.remote) this.remote.srcObject = null
    this.events?.close()
    this.peer?.close()
    this.engine.duck(false)
    this.listener.end(reason)
  }
}
