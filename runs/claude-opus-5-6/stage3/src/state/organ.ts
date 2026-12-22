import type { Zones } from './keyboard'
import type { SoundState } from './sound'

/** The order the selector steps through: up the left column of its arrows, then down the right one. */
export const ORGAN_MODELS = ['B3', 'Vox', 'Farf', 'Pipe 1', 'Pipe 2', 'B3 Bass'] as const
export type OrganModel = (typeof ORGAN_MODELS)[number]
/** The order the selector steps through. */
export const VIBRATO_TYPES = ['V1', 'C1', 'V2', 'C2', 'V3', 'C3'] as const
export type VibratoType = (typeof VIBRATO_TYPES)[number]
export const vibratoDepth = (type: VibratoType) => Number(type[1]) as 1 | 2 | 3
export const isChorus = (type: VibratoType) => type[0] === 'C'

export type OrganLayerId = 'A' | 'B'
export interface OrganLayer {
  on: boolean
  level: number
  octave: -1 | 0 | 1
  zones: Zones
  model: OrganModel
  /** Nine drawbars, 0 to 8. What each one stands for depends on the model. */
  drawbars: readonly number[]
  vibrato: boolean
}
export interface OrganState {
  on: boolean
  sustPed: boolean
  pitchStick: boolean
  focus: OrganLayerId
  vibratoType: VibratoType
  percussion: { on: boolean; soft: boolean; fast: boolean; third: boolean; poly: boolean }
  layers: Readonly<Record<OrganLayerId, OrganLayer>>
}

export const DRAWBAR_IDS = ['16', '5-1-3', '8', '4', '2-2-3', '2', '1-3-5', '1-1-3', '1'] as const
const FOOTAGES = ["16'", "5⅓'", "8'", "4'", "2⅔'", "2'", "1⅗'", "1⅓'", "1'"] as const
const VOX = ["16'", "8'", "4'", "2'", 'II', 'III', 'IV', null, 'Bright mix'] as const
export const FARF = ['Bass 16', 'Strings 16', 'Flute 8', 'Oboe 8', 'Trumpet 8', 'Strings 8', 'Flute 4', 'Strings 4', '2⅔'] as const
/** What a drawbar controls in a model; null where the model has nothing there. */
export const drawbarName = (model: OrganModel, bar: number): string | null =>
  model === 'Vox' ? VOX[bar]! : model === 'Farf' ? FARF[bar]! : model === 'B3 Bass' && bar !== 0 && bar !== 2 ? null : FOOTAGES[bar]!
/** Farf drawbars are switches: pulled past half is on. */
export const registerOn = (position: number) => position > 4

const LAYER: OrganLayer = {
  on: true, level: 7.1, octave: 0, zones: [0, 3], model: 'B3', drawbars: [7, 1, 8, 3, 1, 4, 7, 3, 4], vibrato: true,
}
/** Positions are the photo's, but the section starts off so that the keys play the plain piano. */
export const initialOrgan = (): OrganState => ({
  on: false, sustPed: false, pitchStick: false, focus: 'A', vibratoType: 'C3',
  percussion: { on: false, soft: false, fast: true, third: true, poly: false },
  layers: { A: LAYER, B: { ...LAYER, on: false, level: 4.9 } },
})

export const editOrgan = (state: SoundState, change: Partial<OrganState>): SoundState => ({ ...state, organ: { ...state.organ, ...change } })
export const editOrganLayer = (state: SoundState, change: Partial<OrganLayer>, layer = state.organ.focus): SoundState =>
  editOrgan(state, { layers: { ...state.organ.layers, [layer]: { ...state.organ.layers[layer], ...change } } })
export const setDrawbar = (state: SoundState, bar: number, value: number, layer = state.organ.focus): SoundState =>
  editOrganLayer(state, { drawbars: state.organ.layers[layer].drawbars.map((old, i) => (i === bar ? value : old)) }, layer)

const isTransistor = (model: OrganModel) => model === 'Vox' || model === 'Farf'
/** Vox and Farf share their vibrato switch between the layers (manual p. 20 and 21); the others have one each. */
export function setVibrato(state: SoundState, on: boolean): SoundState {
  const { focus, layers } = state.organ
  const shared = isTransistor(layers[focus].model)
  return (['A', 'B'] as const).reduce(
    (next, layer) => (layer === focus || (shared && isTransistor(layers[layer].model)) ? editOrganLayer(next, { vibrato: on }, layer) : next), state,
  )
}
