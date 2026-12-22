import type { Voice } from '../notes/lifecycle'
import type { SoundState } from '../state/sound'
import type { VoiceSource } from './voice'

/** What one layer of any section offers the engine: notes in, effects and level included. */
export interface LayerBus {
  apply(state: SoundState): void
  /** @param gain share of the level this key gets, below 1 inside a split crossfade. */
  start(key: number, velocity: number, onEnded: () => void, gain: number): Voice | null
  setPedal(down: boolean): void
  readonly voices: number
  readonly processors: number
  readonly lastSource: VoiceSource | null
  dispose(): void
}

/** Knobs and faders both follow a square law: half way is about -12 dB. */
export const fader = (position: number) => (position / 10) ** 2
/** The pitch stick reaches two semitones either way, and only the sections PSTICK connects it to. */
export const bendCents = (state: SoundState, section: 'piano' | 'organ' | 'synth') => (state[section].pitchStick ? state.bend * 200 : 0)
