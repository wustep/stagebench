import { choice, knob, lamp, layerButton, layerLamp, levelFader, octaveButton, onOff, second, toggle, zoneLamps, type Binding } from './bindingKit'
import {
  DRAWBAR_IDS, ORGAN_MODELS, VIBRATO_TYPES, drawbarName, editOrgan, editOrganLayer, registerOn, setDrawbar, setVibrato, type OrganState,
} from './organ'
import type { SoundState } from './sound'

const focused = ({ organ }: SoundState) => organ.layers[organ.focus]
const percussion = (key: keyof OrganState['percussion'], names: readonly [string, string], extra: Partial<Binding> = {}): Binding => toggle(
  ({ organ }) => organ.percussion[key], (state, on) => editOrgan(state, { percussion: { ...state.organ.percussion, [key]: on } }),
  { describe: (state) => `${names[Number(state.organ.percussion[key])]}${focused(state).model === 'B3' ? '' : ', B3 only'}`, ...extra },
)

const describeBar = (state: SoundState, bar: number) => {
  const { model, drawbars } = focused(state)
  const name = drawbarName(model, bar)
  const position = drawbars[bar]!
  if (name === null) return `${position}, not used by ${model}`
  return model === 'Farf' ? `${name} ${onOff(registerOn(position))}` : `${name} at ${Number(position.toFixed(1))}`
}
/** What the LED graph lights. Farf shows a switch: the lower half for on, the upper half for off (manual p. 20). */
export const REGISTER_OFF = 100
export const REGISTER_ON = 101
export const drawbarGraph = (state: SoundState, bar: number) => {
  const { model, drawbars } = focused(state)
  return model === 'Farf' ? (registerOn(drawbars[bar]!) ? REGISTER_ON : REGISTER_OFF) : drawbars[bar]!
}

export const organ: Record<string, Binding> = {
  'organ.section-on': toggle(({ organ: { on } }) => on, (state, on) => editOrgan(state, { on })),
  'organ.layer-a-level': levelFader('organA'), 'organ.layer-b-level': levelFader('organB'),
  'organ.layer-a-on': layerButton('organA', (state) => editOrgan(state, { sustPed: !state.organ.sustPed })),
  'organ.layer-b-on': layerButton('organB', (state) => editOrgan(state, { pitchStick: !state.organ.pitchStick })),
  'organ.octave-down': octaveButton('organ', -1), 'organ.octave-up': octaveButton('organ', 1),
  'organ.model': choice(ORGAN_MODELS, (state) => focused(state).model, (state, model) => editOrganLayer(state, { model })),
  'organ.vibrato-type': choice(VIBRATO_TYPES, ({ organ: { vibratoType } }) => vibratoType, (state, vibratoType) => editOrgan(state, { vibratoType })),
  'organ.vibrato-on': toggle((state) => focused(state).vibrato, setVibrato),
  'organ.percussion-on': percussion('on', ['Off', 'On']),
  'organ.percussion-volume': percussion('soft', ['Normal', 'Soft'], {
    ...second((state) => editOrgan(state, { percussion: { ...state.organ.percussion, poly: !state.organ.percussion.poly } })),
    describe: ({ organ: { percussion: { soft, poly } } }) => `${soft ? 'Soft' : 'Normal'}${poly ? ', poly' : ''}`,
  }),
  'organ.percussion-decay': percussion('fast', ['Slow', 'Fast']),
  'organ.percussion-harmonic': percussion('third', ['Second', 'Third']),
  ...Object.fromEntries(DRAWBAR_IDS.map((name, bar) => [`organ.drawbar-${name}`, knob(
    (state) => focused(state).drawbars[bar]!, (state, value) => setDrawbar(state, bar, value), (state) => describeBar(state, bar),
  )])),
}

export const organLamps = {
  'lamp.organ-a': layerLamp('organA'), 'lamp.organ-b': layerLamp('organB'),
  'lamp.organ-sustped': lamp((state) => state.organ.sustPed), 'lamp.organ-pstick': lamp((state) => state.organ.pitchStick),
  'lamp.percussion-poly': lamp((state) => state.organ.percussion.poly), ...zoneLamps('organ'),
}
