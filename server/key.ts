import {
  constants,
  lstatSync,
  readFileSync,
  openSync,
  closeSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  fsyncSync,
} from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { parseEnv } from 'node:util'

const filename = '.env.local'
function read(path: string) {
  try {
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 65536) throw Error('Unsafe key file')
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      return readFileSync(fd, 'utf8')
    } finally {
      closeSync(fd)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw error
  }
}
// Machine defaults live apart from credentials. Only the two public aliases
// can reach a client and a fresh checkout keeps the cheaper model.
export function localComposer(directory = process.cwd()) {
  try {
    const config = parseEnv(read(join(directory, '.env.music.local')))
    return config.ASTRAMAN_COMPOSER === 'astra' ? 'astra' : 'luna'
  } catch {
    return 'luna'
  }
}

export function localKey() {
  if (process.env.OPENAI_API_KEY?.trim()) return process.env.OPENAI_API_KEY.trim()
  try {
    return parseEnv(read(filename)).OPENAI_API_KEY?.trim()
  } catch {
    return undefined
  }
}

export function storeKey(value: string, replace: boolean, directory = process.cwd()) {
  if (!/^sk-[A-Za-z0-9_-]{18,500}$/.test(value)) throw RangeError('Format')
  const target = join(directory, filename)
  const before = read(target)
  const parsed = parseEnv(before)
  if (parsed.OPENAI_API_KEY?.trim() && !replace) return false
  // Refuse ambiguous, duplicate or multiline assignments. Never drop unrelated
  // environment settings or leave a copy of the previous secret on disk.
  const keyLine = /^[ \t]*(?:export[ \t]+)?OPENAI_API_KEY[ \t]*=.*$/gm
  const lines = before.match(keyLine) || []
  if (
    lines.length > 1 ||
    (parsed.OPENAI_API_KEY !== undefined && lines.length === 0) ||
    /[\r\n]/.test(parsed.OPENAI_API_KEY || '')
  )
    throw Error('Ambiguous assignment')
  const next = lines.length
    ? before.replace(keyLine, 'OPENAI_API_KEY=' + value)
    : before + (before && !before.endsWith('\n') ? '\n' : '') + 'OPENAI_API_KEY=' + value + '\n'
  const updated = parseEnv(next)
  if (
    updated.OPENAI_API_KEY !== value ||
    Object.entries(parsed).some(([k, v]) => k !== 'OPENAI_API_KEY' && updated[k] !== v)
  )
    throw Error('Could not preserve settings')
  const temp = join(directory, '.env.' + randomUUID() + '.local')
  const fd = openSync(temp, 'wx', 0o600)
  try {
    try {
      writeFileSync(fd, next)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, target)
  } catch (e) {
    try {
      unlinkSync(temp)
    } catch {
      /* No temporary file remains. */
    }
    throw e
  }
  return true
}
