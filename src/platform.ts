import { config } from 'zod'

// Replaced by Vite. Unit tests use the desktop defaults without a bundler.
declare const __ASTRAMAN_WEB__: boolean
export const browserEdition = typeof __ASTRAMAN_WEB__ !== 'undefined' && __ASTRAMAN_WEB__
export const repository = 'https://github.com/eerolag/astraman'

// CSP disallows dynamic code generation on the public site. Avoid Zod's
// new Function capability probe, including violations reported by Firefox.
if (browserEdition) config({ jitless: true })
