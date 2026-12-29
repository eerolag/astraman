// The browser chooses a named musician. Only the local API knows its model ID.
export const composers = ['luna', 'astra'] as const
export type Composer = (typeof composers)[number]
export type ComposerRoute = 'chatComposer' | 'liveComposer'
export const composerName = (value: Composer) => (value === 'astra' ? 'Astra 6.3' : 'Luna')
export function isComposer(value: unknown): value is Composer {
  return composers.some((c) => c === value)
}

export function preferredComposer(route: ComposerRoute): Composer | undefined {
  try {
    const choice = localStorage.getItem('astraman.' + route)
    if (isComposer(choice)) return choice
  } catch {
    // A private window may disallow local storage.
  }
}
