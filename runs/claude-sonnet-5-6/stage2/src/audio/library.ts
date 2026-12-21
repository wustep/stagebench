/** Every piano model, grouped by the six types of the PIANO SELECT button. */
import { type LayerState, PIANO_TYPES, type PianoType } from '../state/sound'

export type SynthKind = 'clavinet' | 'harpsichord' | 'fm' | 'layer' | 'marimba' | 'vibes'

export interface PianoModel {
  id: string
  name: string
  type: PianoType
  /** Set for models the app synthesizes; the others are recorded sample sets. */
  synth?: SynthKind
}

export const MODELS: readonly PianoModel[] = [
  { id: 'grand', name: 'Salamander C5', type: 'Grand' },
  { id: 'cp80', name: 'CP80 Elec Grand', type: 'Grand' },
  { id: 'upright', name: 'KW Upright', type: 'Upright' },
  { id: 'rhodes', name: 'Rhodes Mk I', type: 'Electric' },
  { id: 'wurlitzer', name: 'Wurlitzer EP200', type: 'Electric' },
  { id: 'clavinet', name: 'Clav (synth)', type: 'Clav', synth: 'clavinet' },
  { id: 'harpsichord', name: 'Harpsichord (synth)', type: 'Clav', synth: 'harpsichord' },
  { id: 'fm', name: 'FM Piano (synth)', type: 'Digital', synth: 'fm' },
  { id: 'layer', name: 'Layer Piano (synth)', type: 'Digital', synth: 'layer' },
  { id: 'marimba', name: 'Marimba (synth)', type: 'Misc', synth: 'marimba' },
  { id: 'vibes', name: 'Vibes (synth)', type: 'Misc', synth: 'vibes' },
]

/** Loaded at start-up; the others load when first selected. */
export const PRIMARY_MODELS = ['grand', 'upright', 'rhodes'] as const

export const modelsOfType = (type: PianoType) => MODELS.filter((m) => m.type === type)

export const modelOf = (layer: Pick<LayerState, 'type' | 'models'>): PianoModel => {
  const list = modelsOfType(PIANO_TYPES[layer.type]!)
  return list[layer.models[layer.type]!] ?? list[0]!
}

export const modelName = (layer: Pick<LayerState, 'type' | 'models'>) => modelOf(layer).name
