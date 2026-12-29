// When using the optional Link companion, its credential and grant stay outside the studio.
export const studioOrigin = 'https://astraman.framian.workers.dev'
export const desktopOrigin = 'http://127.0.0.1:5188'
export const linkVersion = 'astraman-link-v1'
export const grantMs = 30 * 60 * 1000
export const maxPayload = 65_536
export const maxVoiceBytes = 2_640_044
export const routes = ['chat', 'live', 'voice'] as const
export type LinkRoute = (typeof routes)[number]

// Only the owner's standard, dedicated workers.dev subdomain. Never accept
// credentials, arbitrary ports, queries, paths, or a full untrusted URL.
export function privateOrigin(input: string): string | undefined {
  const match =
    /^(?:https:\/\/)?(astraman-link\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev)\/?$/i.exec(
      input.trim(),
    )
  return match ? 'https://' + match[1].toLowerCase() : undefined
}

export function linkOriginAllowed(input: string) {
  return input === desktopOrigin || privateOrigin(input) === input
}

export const isProjectKey = (key: string) => /^sk-(?!admin-)[\w-]{25,480}$/.test(key)
