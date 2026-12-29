import { localKey as key, localComposer, storeKey } from './key.ts'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { z } from 'zod'
import type { IncomingMessage, ServerResponse } from 'node:http'
import OpenAI from 'openai'
import { chat, chatSchema, liveRequest, liveSchema } from './assistant.ts'
import { InvalidProposal } from '../src/voice/schema.ts'
import { speechSchema, synthesize } from './speech.ts'

const canSay = process.platform === 'darwin'
async function speak(text: string, fi: boolean) {
  const temp = await mkdtemp(join(tmpdir(), 'astraman-'))
  const path = join(temp, 'line.wav')
  try {
    await new Promise<void>((resolve, reject) => {
      // Plain stdin, fixed voice and private output path. Never invoke a shell.
      const cmd = spawn(
        '/usr/bin/say',
        [
          '-v',
          fi ? 'Reed (Finnish (Finland))' : 'Reed (English (US))',
          '-r',
          '179',
          '--file-format=WAVE',
          '--data-format=LEI16@24000',
          '-o',
          path,
        ],
        { timeout: 14000, stdio: ['pipe', 'ignore', 'ignore'] },
      )
      cmd.once('error', reject)
      cmd.stdin.once('error', reject)
      cmd.once('close', (code) => (code === 0 ? resolve() : reject(Error('Speech failed'))))
      cmd.stdin.end(
        text.replace(/[\[\]<>]/g, ' ').replace(/BPM/gi, fi ? 'iskua minuutissa' : 'beats per minute'),
      )
    })
    return await readFile(path)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

async function body(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 65536) throw new RangeError()
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function localApi() {
  let speechCount = 0,
    apiCount = 0
  const starts: number[] = []
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url
    if (!path?.startsWith('/api/')) return next()
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const reply = (status: number, obj: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(obj))
    }
    const host = req.headers.host || ''
    if (
      !/^(localhost|127\.0\.0\.1):\d+$/.test(host) ||
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '')
    )
      return reply(403, { error: 'local' })
    if (path === '/api/status' && req.method === 'GET')
      return reply(200, {
        gpt: !!key(),
        speech: canSay,
        managed: !!process.env.OPENAI_API_KEY?.trim(),
        composer: localComposer(),
      })
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json'
    )
      return reply(403, { error: 'origin' })
    try {
      const data = await body(req)
      if (path === '/api/key') {
        if (process.env.OPENAI_API_KEY?.trim()) return reply(409, { error: 'managed' })
        const input = z
          .strictObject({ key: z.string().trim().min(1).max(505), replace: z.boolean() })
          .parse(data)
        if (!storeKey(input.key, input.replace)) return reply(409, { error: 'exists' })
        return reply(200, { saved: true })
      }
      const script = path === '/api/voice' ? speechSchema.parse(data) : undefined
      if (script?.speaker === 'robot') {
        if (!canSay) return reply(503, { error: 'speech' })
        if (speechCount >= 3) return reply(429, { error: 'busy' })
        speechCount++
        try {
          const audio = await speak(script.text, script.language === 'fi')
          res.writeHead(200, { 'Content-Type': 'audio/wav' })
          res.end(audio)
        } finally {
          speechCount--
        }
        return
      }
      if (!script && path !== '/api/chat' && path !== '/api/live')
        return reply(404, { error: 'unknown' })
      const apiKey = key()
      if (!apiKey) return reply(503, { error: 'key' })
      while (starts.length && starts[0] < Date.now() - 60000) starts.shift()
      if (apiCount >= 2 || starts.length >= 16) return reply(429, { error: 'busy' })
      const client = new OpenAI({
        apiKey,
        baseURL: 'https://api.openai.com/v1',
        maxRetries: 0,
        timeout: 24000,
        logLevel: 'off',
      })
      apiCount++
      starts.push(Date.now())
      try {
        if (script) {
          const abort = new AbortController()
          res.once('close', () => abort.abort())
          if (res.destroyed) return
          const audio = await synthesize(client, script, abort.signal)
          res.writeHead(200, { 'Content-Type': 'audio/wav' })
          res.end(audio)
          return
        }
        if (path === '/api/chat') return reply(200, await chat(client, chatSchema.parse(data)))
        const session = await client.live.create(liveRequest(liveSchema.parse(data)))
        return reply(201, { sdp: session.transport.sdp })
      } finally {
        apiCount--
      }
    } catch (e) {
      if (res.destroyed || res.writableEnded) return
      if (e instanceof InvalidProposal) return reply(422, { error: 'proposal' })
      if (e instanceof OpenAI.APIError)
        return reply(e.status || 502, {
          error: 'upstream',
          code: e.code === 'insufficient_quota' ? 'quota' : undefined,
        })
      if (e instanceof RangeError || e instanceof SyntaxError || e instanceof z.ZodError)
        return reply(400, { error: 'input' })
      return reply(502, { error: 'unavailable' })
    }
  }
}
