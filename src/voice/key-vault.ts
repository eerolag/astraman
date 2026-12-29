// Only a versioned, authenticated ciphertext may cross into Web Storage.
// Derive a non-extractable, single-use CryptoKey for the operation and drop it.
import { isProjectKey } from './link-protocol.ts'

export const vaultName = 'astraman.openai.locked.v1'
export const minPassphrase = 12
export type SecretBytes = Uint8Array<ArrayBuffer>
export type KeyInput =
  | { action: 'use'; apiKey: SecretBytes; passphrase?: SecretBytes }
  | { action: 'unlock'; record: string; passphrase: SecretBytes }

const encoder = new TextEncoder()
const additionalData = encoder.encode(vaultName)
const encode = (data: SecretBytes) => btoa(String.fromCharCode(...data))
const decode = (text: unknown, min: number, max = min) => {
  if (typeof text !== 'string' || text.length > 1024) throw Error('record')
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
  if (bytes.length < min || bytes.length > max || encode(bytes) !== text) throw Error('record')
  return bytes
}

function unpack(record: string) {
  if (record.length > 1400) throw Error('record')
  const value = JSON.parse(record)
  if (!value || value.v !== 1 || Object.keys(value).sort().join(',') !== 'ciphertext,iv,salt,v')
    throw Error('record')
  return {
    salt: decode(value.salt, 16),
    iv: decode(value.iv, 12),
    ciphertext: decode(value.ciphertext, 44, 499),
  }
}
export function sealedRecord(record: string) {
  try {
    unpack(record)
    return true
  } catch {
    return false
  }
}

async function derive(passphrase: SecretBytes, salt: SecretBytes, usage: 'encrypt' | 'decrypt') {
  const password = await crypto.subtle.importKey('raw', passphrase, 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
    password,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  )
}

function validate(bytes: SecretBytes) {
  if (!isProjectKey(new TextDecoder().decode(bytes))) throw Error('key')
}

// Called in a dedicated worker. Never return plaintext across its message port.
export async function prepareKey(input: KeyInput): Promise<{ key: SecretBytes; sealed?: string }> {
  const pass = input.passphrase
  let value = input.action === 'use' ? input.apiKey : undefined
  try {
    if (pass) {
      const text = new TextDecoder().decode(pass)
      if (text.trim().length < minPassphrase || text.length > 512 || /sk-[a-zA-Z0-9_-]{18,}/i.test(text))
        throw Error('password')
    }
    if (input.action === 'unlock') {
      const { salt, iv, ciphertext } = unpack(input.record)
      const key = await derive(input.passphrase, salt, 'decrypt')
      value = new Uint8Array(
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, ciphertext),
      )
      validate(value)
      return { key: value }
    }
    validate(input.apiKey)
    if (!pass) return { key: input.apiKey }
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const key = await derive(pass, salt, 'encrypt')
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, input.apiKey),
    )
    const sealed = JSON.stringify({
      v: 1,
      salt: encode(salt),
      iv: encode(iv),
      ciphertext: encode(ciphertext),
    })
    return { key: input.apiKey, sealed }
  } catch {
    value?.fill(0)
    throw Error('key unavailable')
  } finally {
    pass?.fill(0)
  }
}
