/** The organ section's controls. */
import {
  focusedOrgan,
  LAYER_NAMES,
  ORGAN_MODELS,
  patchOrgan,
  type SoundState,
  VIB_TYPES,
} from '../state/sound'
import { type Binding, cycle, flag, layerButton, layerFader, octave, say, sectionPower, toggle } from './common'

const tag = (s: SoundState) => `Organ ${LAYER_NAMES[s.organ.focus]}`

const percussion = (key: 'on' | 'soft' | 'fast' | 'third', name: string) =>
  toggle(
    (s) => s.organ.percussion[key],
    (s, value) => ({ ...s, organ: { ...s.organ, percussion: { ...s.organ.percussion, [key]: value } } }),
    name,
  )

const drawbar = (bar: number): Binding => ({
  read: (s) => focusedOrgan(s).drawbars[bar]!,
  write(s, value) {
    const drawbars = focusedOrgan(s).drawbars.map((v, i) => (i === bar ? value : v))
    return say(patchOrgan(s, { drawbars }), `${tag(s)} drawbar ${bar + 1}: ${value}`)
  },
})

export function organBindings(): Record<string, Binding> {
  return {
    'organ-on': sectionPower('organ'),
    'organ-a-on': layerButton('organ', 0),
    'organ-b-on': layerButton('organ', 1),
    'organ-a-level': layerFader('organ', 0),
    'organ-b-level': layerFader('organ', 1),
    'organ-octave-down': octave('organ', -1),
    'organ-octave-up': octave('organ', 1),
    'organ-model': {
      read: (s) => focusedOrgan(s).model,
      press(s) {
        const model = cycle(ORGAN_MODELS.length, focusedOrgan(s).model)
        return say(patchOrgan(s, { model }), `${tag(s)}: ${ORGAN_MODELS[model]}`)
      },
    },
    'organ-vib-type': {
      read: (s) => s.organ.vibType,
      press(s) {
        const vibType = cycle(VIB_TYPES.length, s.organ.vibType)
        return say({ ...s, organ: { ...s.organ, vibType } }, `Vibrato/chorus ${VIB_TYPES[vibType]}`)
      },
    },
    'organ-vib-on': {
      read: (s) => Number(focusedOrgan(s).vib),
      press(s) {
        const vib = !focusedOrgan(s).vib
        return say(patchOrgan(s, { vib }), `${tag(s)} vibrato/chorus ${vib ? 'on' : 'off'}`)
      },
    },
    'organ-perc-on': percussion('on', 'Percussion'),
    'organ-perc-soft': percussion('soft', 'Percussion soft'),
    'organ-perc-fast': percussion('fast', 'Percussion fast decay'),
    'organ-perc-third': percussion('third', 'Percussion third harmonic'),
    ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`organ-drawbar-${i + 1}`, drawbar(i)])),
  }
}

export const organLamps: Record<string, Binding> = {
  'organ-fx-focus': flag((s) => s.focus === 'organ'),
  'organ-sustped': flag((s) => s.organ.sustPed),
  'organ-pstick': flag((s) => s.organ.pstick),
  'organ-a-focused': flag((s) => s.organ.focus === 0 && s.organ.layers[0].on && s.organ.layers[1].on),
  'organ-b-focused': flag((s) => s.organ.focus === 1 && s.organ.layers[0].on && s.organ.layers[1].on),
}
