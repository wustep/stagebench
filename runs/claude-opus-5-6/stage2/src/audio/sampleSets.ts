import type { ModelId } from '../state/models'
import electricGrand from './sets/electric-grand.json'
import grand from './sets/grand.json'
import reed from './sets/reed.json'
import tine from './sets/tine.json'
import upright from './sets/upright.json'
import { renderTone, GENERATED_RATE, type GeneratedId } from './synthesis'

export interface SampleInfo {
  root: number
  layer: string
  file: string
  seconds: number
  /** Level match to the neighbouring roots and layers, applied at playback. */
  gainDb: number
  /** Correction to equal temperament, applied at playback. */
  tuneCents: number
  /** Sustain loop, in seconds, and how long the note is held at full level before it starts to die away. */
  loop?: { start: number; end: number; hold: number; decay: number }
}
export interface SampleLayer { id: string; maxVelocity: number }

/** What the bank needs from the outside world. Tests pass their own. */
export interface BankLoader {
  fetchAsset(path: string, signal: AbortSignal): Promise<ArrayBuffer>
  decode(data: ArrayBuffer): Promise<AudioBuffer>
  /** Wraps generated samples. */
  makeBuffer(channels: Float32Array<ArrayBuffer>[], rate: number): AudioBuffer
}

export interface SampleSet {
  layers: readonly SampleLayer[]
  /** Loaded first, because on its own it already covers the keyboard. */
  coreLayer: string
  samples: readonly SampleInfo[]
  load(loader: BankLoader, sample: SampleInfo, signal: AbortSignal): Promise<AudioBuffer>
}

const recorded = (id: string, manifest: Omit<SampleSet, 'load'>): SampleSet => ({
  layers: manifest.layers, coreLayer: manifest.coreLayer, samples: manifest.samples,
  load: async (loader, sample, signal) => loader.decode(await loader.fetchAsset(`samples/${id}/${sample.file}`, signal)),
})

const FORCES = [{ id: 'soft', maxVelocity: 50, force: 0.15 }, { id: 'medium', maxVelocity: 92, force: 0.5 }, { id: 'hard', maxVelocity: 127, force: 1 }]
const generated = (id: GeneratedId): SampleSet => ({
  layers: FORCES, coreLayer: 'medium',
  samples: Array.from({ length: 23 }, (_, i) => 20 + i * 4).flatMap((root) =>
    FORCES.map(({ id: layer }) => ({ root, layer, file: `${root}-${layer}`, seconds: 0, gainDb: 0, tuneCents: 0 }))),
  async load(loader, { root, layer }) {
    // Lets the page breathe between notes; one takes a few milliseconds to compute.
    await new Promise((resolve) => setTimeout(resolve, 0))
    return loader.makeBuffer(renderTone(id, root, FORCES.find((force) => force.id === layer)!.force), GENERATED_RATE)
  },
})

export const SETS: Readonly<Record<ModelId, SampleSet>> = {
  grand: recorded('grand', grand), 'electric-grand': recorded('electric-grand', electricGrand), upright: recorded('upright', upright),
  tine: recorded('tine', tine), reed: recorded('reed', reed),
  'clav-a': generated('clav-a'), 'clav-b': generated('clav-b'), 'clav-c': generated('clav-c'), 'clav-d': generated('clav-d'),
  harpsichord: generated('harpsichord'), 'fm-tines': generated('fm-tines'), 'digital-layer': generated('digital-layer'),
  marimba: generated('marimba'), vibraphone: generated('vibraphone'),
}
