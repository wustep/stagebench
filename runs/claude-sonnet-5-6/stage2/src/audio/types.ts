/** One bundled recording and how to play it. */
export interface SampleZone {
  /** MIDI note the string, reed or tine was recorded at. */
  root: number
  /** Velocity layer, on the grand's 1-16 scale. */
  layer: number
  url: string
  /** Measured RMS level of the attack (first 350 ms), dBFS. */
  rmsDb: number
  /** Measured offset of the recording from equal temperament. */
  cents: number
  /** Sustain loop, in seconds, for recordings made to be looped. */
  loopStart?: number
  loopEnd?: number
}

export interface Voice {
  /** Let the damper fall at `time`. */
  release(time: number): void
  /** Silence within a few milliseconds (stealing, panic). */
  kill(time: number): void
}

export interface VoiceSource {
  now(): number
  /**
   * `onEnded` fires once, when the voice's audio nodes have finished.
   * `pedal` says whether the dampers are currently raised.
   */
  start(note: number, velocity: number, onEnded: () => void, pedal?: boolean): Voice | null
}

export type LoadPhase = 'idle' | 'loading' | 'ready' | 'fallback'
export type PianoPhase = 'loading' | 'ready' | 'fallback' | 'error'

export interface ModelStatus {
  phase: LoadPhase
  loaded: number
  failed: number
  total: number
}

export interface PianoStatus {
  /** The primary library: the Grand, Upright and Electric sets. */
  phase: PianoPhase
  loaded: number
  failed: number
  total: number
  message: string
  models: Readonly<Record<string, ModelStatus>>
}
