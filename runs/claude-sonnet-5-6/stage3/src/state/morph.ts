/**
 * Morph destinations: each has a key that names a number in the state. A source
 * holds, per key, the value reached when it is fully up.
 */
import {
  patchChain,
  patchLayer,
  patchOrgan,
  patchSynth,
  patchSynthPart,
  type Chain,
  type LayerIndex,
  type SoundState,
} from './sound'

interface Destination {
  get(state: SoundState): number
  set(state: SoundState, value: number): SoundState
  min: number
  max: number
  label: string
}

export const EFFECT_DESTINATIONS = {
  'mod1.rate': 'Mod 1 rate',
  'mod1.amount': 'Mod 1 amount',
  'mod2.amount': 'Mod 2 amount',
  'delay.tempo': 'Delay tempo',
  'delay.feedback': 'Delay feedback',
  'delay.mix': 'Delay dry/wet',
  'amp.freq': 'EQ mid / filter freq',
  'amp.drive': 'Drive amount',
  'reverb.mix': 'Reverb dry/wet',
} as const

const SYNTH_DESTINATIONS = {
  level: { label: 'level', get: (l: SoundState['synth']['layers'][0]) => l.level },
  lfoRate: { label: 'LFO rate', get: (l: SoundState['synth']['layers'][0]) => l.lfo.rate },
  lfoAmount: { label: 'LFO amount', get: (l: SoundState['synth']['layers'][0]) => l.lfo.amount },
  oscCtrl: { label: 'Osc Ctrl', get: (l: SoundState['synth']['layers'][0]) => l.oscCtrl },
  freq: { label: 'filter freq', get: (l: SoundState['synth']['layers'][0]) => l.filter.freq },
  res: { label: 'filter res', get: (l: SoundState['synth']['layers'][0]) => l.filter.res },
  arpRate: { label: 'arp rate', get: (l: SoundState['synth']['layers'][0]) => l.arp.rate },
}
export type SynthDestination = keyof typeof SYNTH_DESTINATIONS

const scale = { min: 0, max: 10 }
const cache = new Map<string, Destination | null>()

function parse(key: string): Destination | null {
  const [area, index, name, extra] = key.split('.')
  if (key === 'rotary.speed') {
    return {
      min: 0,
      max: 1,
      label: 'Rotary speed',
      get: (s) => s.rotary.amount ?? Number(s.rotary.fast),
      set: (s, amount) => ({ ...s, rotary: { ...s.rotary, amount } }),
    }
  }
  const i = Number(index)
  if (area === 'piano' && name === 'level' && (i === 0 || i === 1)) {
    return {
      ...scale,
      label: `Piano ${'AB'[i]} level`,
      get: (s) => s.piano.layers[i as LayerIndex].level,
      set: (s, level) => patchLayer(s, i as LayerIndex, { level }),
    }
  }
  if (area === 'organ' && (i === 0 || i === 1)) {
    const layer = i as LayerIndex
    if (name === 'level') {
      return {
        ...scale,
        label: `Organ ${'AB'[i]} level`,
        get: (s) => s.organ.layers[layer].level,
        set: (s, level) => patchOrgan(s, { level }, layer),
      }
    }
    const bar = Number(extra)
    if (name === 'bar' && bar >= 0 && bar < 9) {
      return {
        min: 0,
        max: 8,
        label: `Organ ${'AB'[i]} drawbar ${bar + 1}`,
        get: (s) => s.organ.layers[layer].drawbars[bar]!,
        set: (s, value) =>
          patchOrgan(s, { drawbars: s.organ.layers[layer].drawbars.map((v, n) => (n === bar ? value : v)) }, layer),
      }
    }
  }
  if (area === 'synth' && i >= 0 && i < 3 && name && name in SYNTH_DESTINATIONS) {
    const which = name as SynthDestination
    const spec = SYNTH_DESTINATIONS[which]
    return {
      ...scale,
      label: `Synth ${'ABC'[i]} ${spec.label}`,
      get: (s) => spec.get(s.synth.layers[i]!),
      set(s, value) {
        if (which === 'level') return patchSynth(s, { level: value }, i)
        if (which === 'oscCtrl') return patchSynth(s, { oscCtrl: value }, i)
        if (which === 'lfoRate') return patchSynthPart(s, 'lfo', { rate: value }, i)
        if (which === 'lfoAmount') return patchSynthPart(s, 'lfo', { amount: value }, i)
        if (which === 'arpRate') return patchSynthPart(s, 'arp', { rate: value }, i)
        return patchSynthPart(s, 'filter', { [which]: value }, i)
      },
    }
  }
  const effect = `${name}.${extra}`
  if (area === 'fx' && i >= 0 && i < 6 && effect in EFFECT_DESTINATIONS) {
    const unit = name as keyof Chain
    return {
      ...scale,
      label: EFFECT_DESTINATIONS[effect as keyof typeof EFFECT_DESTINATIONS],
      get: (s) => (s.fx.chains[i]![unit] as unknown as Record<string, number>)[extra!]!,
      set: (s, value) => patchChain(s, i, unit, { [extra!]: value } as never),
    }
  }
  return null
}

export function destination(key: string): Destination | null {
  let found = cache.get(key)
  if (found === undefined) cache.set(key, (found = parse(key)))
  return found
}

export const morphKeys = (state: SoundState) => [
  ...new Set([...Object.keys(state.morph.wheel), ...Object.keys(state.morph.pedal)]),
]

/** The state with both sources' current positions applied to their destinations. */
export function applyMorphs(state: SoundState): SoundState {
  const wheel = state.wheel / 127
  const pedal = state.pedal / 127
  let result = state
  for (const key of morphKeys(state)) {
    const target = destination(key)
    if (!target) continue
    const base = target.get(state)
    const toward = (end: number | undefined, amount: number) => (end === undefined ? 0 : (end - base) * amount)
    const value = base + toward(state.morph.wheel[key], wheel) + toward(state.morph.pedal[key], pedal)
    const clamped = Math.max(target.min, Math.min(target.max, value))
    if (clamped !== base) result = target.set(result, Math.round(clamped * 1000) / 1000)
  }
  return result
}
