/**
 * What is heard right now: the program with morph sources applied, master-clock
 * sync resolved and Solo muting. The audio engines read only this.
 */
import { tempoForSeconds } from '../audio/mapping'
import { divisionSeconds } from './clock'
import { applyMorphs } from './morph'
import { patchChain, patchLayer, patchOrgan, patchSynth, type SoundState } from './sound'

/** Inverse of the LFO knob curve (0.1 Hz at 0, 10 Hz at 10). */
const lfoKnob = (hz: number) => Math.max(0, Math.min(10, 5 * Math.log10(hz / 0.1)))

function applyClock(state: SoundState): SoundState {
  let s = state
  state.fx.chains.forEach((chain, bus) => {
    if (chain.delay.sync) {
      const seconds = Math.min(1.5, divisionSeconds(chain.delay.tempo, state.clock.bpm))
      s = patchChain(s, bus, 'delay', { tempo: tempoForSeconds(seconds) })
    }
    if (chain.mod1.sync) {
      s = patchChain(s, bus, 'mod1', { rate: lfoKnob(1 / divisionSeconds(chain.mod1.rate, state.clock.bpm)) })
    }
  })
  return s
}

function applySolo(state: SoundState): SoundState {
  if (!state.solo) return state
  const { focus } = state
  const keep = state[focus].focus
  let s = state
  for (const i of [0, 1] as const) {
    if (focus !== 'piano' || i !== keep) s = patchLayer(s, i, { on: false })
    if (focus !== 'organ' || i !== keep) s = patchOrgan(s, { on: false }, i)
  }
  for (const i of [0, 1, 2]) if (focus !== 'synth' || i !== keep) s = patchSynth(s, { on: false }, i)
  return s
}

const cache = new WeakMap<SoundState, SoundState>()

export function effective(state: SoundState): SoundState {
  let result = cache.get(state)
  if (!result) cache.set(state, (result = applySolo(applyClock(applyMorphs(state)))))
  return result
}
