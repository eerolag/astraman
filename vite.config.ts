import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { localApi } from './server/local.ts'

const headers = {
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
}
// The preview enforces the same response policy as the hosted studio.
const webHeaders = Object.fromEntries(
  readFileSync(new URL('./public/_headers', import.meta.url), 'utf8')
    .split('/assets/*')[0]
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]),
)
export default defineConfig(({ mode }) => ({
  define: { __ASTRAMAN_WEB__: JSON.stringify(mode === 'web') },
  appType: mode === 'web' ? 'mpa' : 'spa',
  worker: { format: 'es' },
  // Only the local API reads credentials. Saving a key must not restart a jam.
  envDir: false,
  plugins: [
    react(),
    mode !== 'web' && {
      name: 'astraman-local',
      configureServer(server) {
        server.middlewares.use(localApi())
      },
      configurePreviewServer(server) {
        server.middlewares.use(localApi())
      },
    },
  ],
  server: { headers, cors: false, watch: { ignored: ['**/output/**', '**/.env*'] } },
  preview: { headers: mode === 'web' ? webHeaders : headers, cors: false },
  build: {
    outDir: mode === 'web' ? 'dist-web' : 'dist',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Static measurements can stay in the browser cache across UI edits.
            {
              name: 'library',
              test: /src\/(?:bank\/(?:catalogue|profiles|score-data)|music\/measurements)\.ts$/,
            },
            { name: 'score-reader', test: /node_modules\/acorn\// },
            { name: 'strudel', test: /node_modules\/(?:@strudel|fraction\.js)/ },
            { name: 'validation', test: /node_modules\/zod\// },
            { name: 'icons', test: /node_modules\/@phosphor-icons\// },
            { name: 'react', test: /node_modules\/(?:react|react-dom|scheduler)\// },
          ],
        },
      },
    },
  },
}))
