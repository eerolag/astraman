// Optional, owner-operated Astraman Link only. The shared web studio has
// no Worker code. Publish dist-web as static assets from a clean directory.
import { bindings, defineConfig } from 'cf/config'
export default defineConfig({
  worker: {
    name: 'astraman-link',
    compatibilityDate: '2026-12-29',
    entrypoint: './server/link-worker.ts',
    env: {
      ASTRAMAN_OPENAI_KEY: bindings.secret(),
      ASTRAMAN_LINK_PASSWORD: bindings.secret(),
    },
    // This service handles private music, voice and credentials. Do not retain traces.
    observability: {
      enabled: false,
      redactQueryString: true,
      logs: { enabled: false, invocationLogs: false },
      traces: { enabled: false },
    },
  },
})
