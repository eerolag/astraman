import { readFileSync, writeFileSync } from 'node:fs'

const lock = JSON.parse(readFileSync('package-lock.json'))
const sections = [
  'Astraman · Third-party notices',
  'Source, build scripts and integration code\nhttps://github.com/eerolag/astraman\nAGPL-3.0-or-later · /Strudel-AGPL.txt',
  'Audio, Strudel studies and datasets\n/banks/sources.html · /banks/manifest.json · /strudel/manifest.json',
  [
    'eSpeak NG 1.52.0 · GPL-3.0-or-later · eSpeak NG contributors',
    'Includes ucd-tools by Reece H. Dunn and Unicode character data.',
    'Unmodified upstream source for the browser synthesizer and dictionaries',
    'https://github.com/espeak-ng/espeak-ng/tree/4870adfa25b1a32b4361592f1be8a40337c58d6c',
    'C bridge, build options and selection of Finnish and English data',
    'https://github.com/eerolag/astraman/tree/main/tools',
    'Bundled notices under /licenses/',
    'espeak-ng-COPYING.txt · espeak-ng-COPYING.UCD.txt',
    'espeak-ng-COPYING.BSD2.txt · espeak-ng-COPYING.APACHE.txt',
    'WebAssembly toolchain · Emscripten 4.0.23 · Emscripten.txt',
  ].join('\n'),
]
for (const [path, dep] of Object.entries(lock.packages)) {
  if (!path || dep.dev) continue
  const name = path.split('node_modules/').pop()
  const license = readFileSync(path + '/LICENSE', 'utf8').trim()
  const text =
    dep.license === 'AGPL-3.0-or-later'
      ? 'See /Strudel-AGPL.txt\nhttps://codeberg.org/uzu/strudel'
      : license
  sections.push(name + ' ' + dep.version + ' · ' + dep.license + '\n\n' + text)
}
writeFileSync('public/licenses/THIRD-PARTY.txt', sections.join('\n\n' + '─'.repeat(60) + '\n\n') + '\n')
