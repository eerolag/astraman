// Shared by the analysis worker as well as the score. No browser or
// instrument dependencies are needed for numerical helpers.
export const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max)
export const round = (n: number) => Math.round(n * 100) / 100
