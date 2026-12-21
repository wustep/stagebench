/** Layer Scenes I and II: two sets of layer on/off flags over one set of sounds. */
import type { SoundState } from './sound'

const SECTIONS = ['piano', 'organ', 'synth'] as const

/** What sounds now: piano A, B, organ A, B, synth A, B, C. */
export const layerFlags = (s: Pick<SoundState, 'piano' | 'organ' | 'synth'>) =>
  SECTIONS.flatMap((section) => s[section].layers.map((l) => s[section].on && l.on))

/** Swaps the sounding set with the other scene's. */
export function toggleScene(state: SoundState): SoundState {
  const flags = [...state.scene.other]
  let next: SoundState = { ...state, scene: { active: state.scene.active ? 0 : 1, other: layerFlags(state) } }
  for (const section of SECTIONS) {
    const own = flags.splice(0, state[section].layers.length)
    const on = own.some(Boolean)
    // A section with nothing on keeps its layer flags for its own power button.
    const layers = on ? state[section].layers.map((l, i) => ({ ...l, on: own[i]! })) : state[section].layers
    next = { ...next, [section]: { ...state[section], on, layers } }
  }
  return next
}
