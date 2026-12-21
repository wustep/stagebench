/** The master clock and the note values that sync to it. */
export const DIVISIONS = [
  { name: '1/2', beats: 2 },
  { name: '1/4', beats: 1 },
  { name: '1/4T', beats: 2 / 3 },
  { name: '1/8', beats: 0.5 },
  { name: '1/8T', beats: 1 / 3 },
  { name: '1/16', beats: 0.25 },
  { name: '1/16T', beats: 1 / 6 },
] as const

export const MIN_BPM = 30
export const MAX_BPM = 300
export const clampBpm = (bpm: number) => Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(bpm)))

/** A synced rate knob picks a note value: longer values to the left. */
export const divisionFor = (knob: number) =>
  DIVISIONS[Math.max(0, Math.min(DIVISIONS.length - 1, Math.floor((knob / 10) * DIVISIONS.length)))]!

export const divisionSeconds = (knob: number, bpm: number) => (divisionFor(knob).beats * 60) / bpm

/** Beats per minute from a run of taps; null until there are four. */
export function tapBpm(taps: readonly number[]): number | null {
  if (taps.length < 4) return null
  const mean = (taps[taps.length - 1]! - taps[0]!) / (taps.length - 1)
  return mean > 0 ? clampBpm(60_000 / mean) : null
}
