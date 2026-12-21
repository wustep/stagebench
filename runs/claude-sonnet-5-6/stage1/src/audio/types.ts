/** One bundled recording and how to play it. */
export interface SampleZone {
  /** MIDI note the string was recorded at. */
  root: number
  /** Velocity layer number of the source library (1-16). */
  layer: number
  url: string
  /** Measured RMS level of the attack (first 350 ms), dBFS. */
  rmsDb: number
  /** Measured offset of the recording from equal temperament. */
  cents: number
}

export interface Voice {
  /** Let the damper fall at `time`. */
  release(time: number): void
  /** Silence within a few milliseconds (stealing, panic). */
  kill(time: number): void
}

export interface VoiceSource {
  now(): number
  /** `onEnded` fires once, when the voice's audio nodes have finished. */
  start(note: number, velocity: number, onEnded: () => void): Voice | null
}

export type PianoPhase = 'loading' | 'ready' | 'fallback' | 'error'

export interface PianoStatus {
  phase: PianoPhase
  loaded: number
  failed: number
  total: number
  message: string
}
