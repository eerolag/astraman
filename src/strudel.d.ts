declare module '@strudel/core' {
  export interface Hit {
    hasOnset(): boolean
    whole: { begin: number; end: number }
    value: { s?: string; note?: string }
    context: { locations?: { start: number; end: number }[] }
  }
  export interface Pattern {
    queryArc(start: number, end: number): Hit[]
    s(name: string): Pattern
  }
  export function note(pattern: Pattern): Pattern
  export function s(pattern: Pattern): Pattern
}
declare module '@strudel/mini' {
  export function mini(text: string): import('@strudel/core').Pattern
}
declare module '@strudel/draw' {
  export function __pianoroll(options: {
    ctx: CanvasRenderingContext2D
    haps: {
      whole: { begin: number }
      endClipped: number
      duration: number
      value: { s?: string; note?: string }
    }[]
    time: number
    cycles: number
    playhead: number
    playheadColor: string
    background: string
    active: string
    inactive: string
    fillActive: boolean
    strokeActive: boolean
    fold: number
  }): void
}
