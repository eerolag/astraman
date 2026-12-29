// Check the exact bytes that will be deployed or committed, never the developer's dotenv.
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const credentials = [
  /\bsk-[a-zA-Z0-9_-]{18,}/,
  /\b(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{20,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,
  /(?:OPENAI_API_KEY|ASTRAMAN_OPENAI_KEY|ASTRAMAN_LINK_PASSWORD|CLOUDFLARE_API_TOKEN|GITHUB_TOKEN)\s*=\s*['"]?[A-Za-z0-9_-]{16,}/,
  /\b(?:https?|ssh):\/\/[^\/\s:]+:[^\/\s@]+@/,
  /\/(?:Users|home)\/[a-zA-Z0-9_.-]+\/(?:Documents|Desktop|Downloads|\.config|\.ssh|\.codex)\//,
]
const privatePath =
  /(^|\/)(?:\.env[^/]*|\.dev\.vars[^/]*|\.npmrc|\.git|\.cloudflare|\.wrangler|\.DS_Store|node_modules|output|[^/]*\.(?:pem|p12|pfx|key|local|log|sqlite3?))($|\/)/i
const serverOnly =
  /\/api\/(?:status|chat|live|voice|key)|OPENAI_API_KEY|ASTRAMAN_OPENAI_KEY|ASTRAMAN_LINK_PASSWORD|\/@vite\/client|127\.0\.0\.1:5187/
function inspect(name, bytes, web) {
  assert(!privatePath.test(name), 'Private path in the release')
  const contents = bytes.toString('latin1')
  for (const re of credentials) {
    // Only print the file name. Never include a matched credential in a log.
    if (re.test(contents)) throw Error('Possible credential or machine-local path in ' + name)
  }
  if (web) {
    assert(!name.split('/').some((p) => p.startsWith('.')), 'Hidden web asset')
    assert(!/^(?:api|server|src|tests|tools|dist|demo)\//.test(name), 'Non-public web path ' + name)
    assert(
      name === '_headers' || /\.(?:html|svg|txt|css|js|webp|woff2|wasm|flac|json|csv|zip)$/.test(name),
      'Unexpected web file ' + name,
    )
    assert(!/(?:^|\/)_worker\.js$/.test(name), 'Unexpected server script')
    assert(!serverOnly.test(contents), 'Local API or development code in ' + name)
    if (contents.includes('api.openai.com')) {
      assert(
        name === '_headers' || /^assets\/openai\.worker-[a-zA-Z0-9_-]+\.js$/.test(name),
        'Unexpected API transport in ' + name,
      )
    }
    assert(bytes.length < 25 * 1024 * 1024, 'Oversize asset ' + name)
  }
}

function inspectIndex() {
  const git = (...args) => execFileSync('git', args, { maxBuffer: 26 * 1024 * 1024 })
  const entries = git('ls-files', '-s', '-z').toString().split('\0').filter(Boolean)
  assert(entries.length, 'Empty index')
  for (const entry of entries) {
    const [info, name] = entry.split('\t')
    const [mode, id, stage] = info.split(' ')
    assert(['100644', '100755'].includes(mode) && stage === '0', 'Unexpected index entry')
    assert(
      !/^(?:dist(?:-web|-link)?|\.github\/workflows)\//.test(name),
      'Unexpected build or automation',
    )
    inspect(name, git('cat-file', 'blob', id), false)
  }
  console.info('Checked ' + entries.length + ' Git blobs for release')
}
function inspectWeb() {
  const dir = 'dist-web'
  const read = (file) => readFileSync(join(dir, file))
  const files = new Set()
  function walk(folder) {
    for (const file of readdirSync(folder)) {
      const path = join(folder, file)
      const stat = lstatSync(path)
      if (stat.isDirectory()) walk(path)
      else {
        assert(stat.isFile(), 'Unexpected special file in web build')
        const name = relative(dir, path).split(sep).join('/')
        inspect(name, read(name), true)
        files.add(name)
      }
    }
  }
  walk(dir)
  for (const need of [
    'index.html',
    'capture.js',
    'Strudel-AGPL.txt',
    'licenses/THIRD-PARTY.txt',
    'banks/sources.html',
    'strudel/Strudel-CC0.zip',
  ])
    assert(files.has(need), 'Missing asset ' + need)
  const headers = read('_headers').toString()
  assert(
    headers.includes(
      "connect-src 'self' https://api.openai.com/v1/responses https://api.openai.com/v1/live/sessions https://api.openai.com/v1/realtime/client_secrets wss://api.openai.com/v1/realtime;",
    ) && !headers.includes("'unsafe-eval'"),
    'Review network policy',
  )
  assert(read('index.html').includes('https://github.com/eerolag/astraman'), 'Missing source link')
  assert(
    read('index.html')
      .toString()
      .replaceAll('&#39;', "'")
      .includes(`http-equiv="Content-Security-Policy" content="connect-src 'self'"`),
    'Missing studio network policy',
  )
  const browserWorkers = [...files].filter(
    (file) => file.startsWith('assets/openai.worker-') && file.endsWith('.js'),
  )
  assert.equal(browserWorkers.length, 1)
  const worker = read(browserWorkers[0]).toString()
  for (const endpoint of [
    'https://api.openai.com/v1/responses',
    'https://api.openai.com/v1/live/sessions',
    'https://api.openai.com/v1/realtime/client_secrets',
    'wss://api.openai.com/v1/realtime',
  ]) {
    assert(worker.includes(endpoint), 'Missing direct API operation')
  }
  assert(
    [...files].some((file) => /^assets\/robot-.*\.wasm$/.test(file)),
    'Missing browser voice',
  )
  // Inspect the separate desktop download, including all files inside the archive.
  const link = read('astraman-link.zip')
  const digest = createHash('sha256').update(link).digest('hex')
  assert.equal(read('astraman-link.sha256.txt').toString(), digest + '  astraman-link.zip\n')
  const kit = unzipSync(link)
  assert.deepEqual(
    Object.keys(kit).sort(),
    [
      'LICENSE.txt',
      'README.txt',
      'Start.cmd',
      'Start.command',
      'astraman-link.cjs',
      'openai-LICENSE.txt',
      'ws-LICENSE.txt',
      'zod-LICENSE.txt',
    ].sort(),
  )
  for (const [name, bytes] of Object.entries(kit)) inspect(name, Buffer.from(bytes), false)
  const desktop = Buffer.from(kit['astraman-link.cjs']).toString('utf8')
  assert(!desktop.includes('.env.local') && !desktop.includes('127.0.0.1:5187'))
  assert(desktop.includes('127.0.0.1:5188') && desktop.includes('https://astraman.framian.workers.dev'))
  const samples = Object.keys(JSON.parse(read('banks/manifest.json')))
  for (const id of samples) assert(files.has('banks/' + id + '.flac'), 'Missing library sound')
  const scores = JSON.parse(read('strudel/manifest.json'))
  for (const record of scores) {
    assert(
      record.license === 'CC0-1.0' && files.has('strudel/' + record.file),
      'Check study rights and path',
    )
    assert.equal(
      createHash('sha256')
        .update(read('strudel/' + record.file))
        .digest('hex'),
      record.sha256,
    )
  }
  console.info(
    'Checked ' +
      files.size +
      ' web files, ' +
      samples.length +
      ' samples and ' +
      scores.length +
      ' Strudel sources',
  )
}
if (process.argv.includes('--index')) inspectIndex()
else inspectWeb()
