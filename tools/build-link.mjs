import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { rolldown } from 'rolldown'
import { zipSync, strToU8 } from 'fflate'
import assert from 'node:assert/strict'

const bundle = await rolldown({
  input: 'server/link-node.ts',
  platform: 'node',
  external: ['bufferutil', 'utf-8-validate'],
  // ws has native addons if present in the environment. The portable build
  // always uses its built-in JavaScript implementations.
  transform: {
    define: { 'process.env.WS_NO_BUFFER_UTIL': '"1"', 'process.env.WS_NO_UTF_8_VALIDATE': '"1"' },
  },
})
const { output } = await bundle.generate({
  format: 'cjs',
  sourcemap: false,
  codeSplitting: false,
  minify: false,
})
await bundle.close()
assert.equal(output.length, 1)
const code = output[0].code
assert(code && !code.includes('sourceMappingURL') && !code.includes(process.cwd()))
const included = new Set(
  Array.from(output[0].moduleIds, (m) => m.match(/node_modules\/([^/]+)/)?.[1]).filter(Boolean),
)
const archive = {}
const add = (name, body, executable = false) => {
  archive[name] = [
    typeof body === 'string' ? strToU8(body) : body,
    {
      mtime: new Date(2026, 0, 1, 0, 0, 0),
      os: 3,
      attrs: ((executable ? 0o100755 : 0o100644) << 16) >>> 0,
    },
  ]
}
add('astraman-link.cjs', code)
add(
  'Start.command',
  `#!/bin/bash
cd "$(dirname "$0")" || exit 1
if [ -s "$HOME/.nvm/nvm.sh" ] && ! command -v node >/dev/null 2>&1; then . "$HOME/.nvm/nvm.sh"; fi
if ! command -v node >/dev/null 2>&1; then echo 'Install Node.js 24 LTS from nodejs.org'; read -r -p 'Enter'; exit 1; fi
exec node ./astraman-link.cjs
`,
  true,
)
add('Start.cmd', '@echo off\r\nnode "%~dp0astraman-link.cjs"\r\nif errorlevel 1 pause\r\n')
add('README.txt', readFileSync('tools/LINK.txt'))
add('LICENSE.txt', readFileSync('LICENSE'))
for (const name of Array.from(included).sort()) {
  assert(['openai', 'ws', 'zod'].includes(name), 'Unexpected dependency ' + name)
  add(name + '-LICENSE.txt', readFileSync('node_modules/' + name + '/LICENSE'))
}
const zip = zipSync(archive, { level: 8 })
const digest = createHash('sha256').update(zip).digest('hex')
mkdirSync('dist-web', { recursive: true })
writeFileSync('dist-web/astraman-link.zip', zip)
writeFileSync('dist-web/astraman-link.sha256.txt', digest + '  astraman-link.zip\n')
console.info('Astraman Link', zip.byteLength, 'bytes · sha256', digest)
