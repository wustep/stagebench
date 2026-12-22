import type { ModelId } from '../state/models'
import electricGrand from './sets/electric-grand.json'
import grand from './sets/grand.json'
import pipeFlute from './sets/pipe-flute.json'
import pipePrincipal from './sets/pipe-principal.json'
import reed from './sets/reed.json'
import tine from './sets/tine.json'
import upright from './sets/upright.json'
import { renderTone, GENERATED_RATE, type GeneratedId } from './synthesis'

/** The organ's recorded ranks. Not piano models, but loaded and kept the same way. */
export type PipeId = 'pipe-flute' | 'pipe-principal'
export type SoundId = ModelId | PipeId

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

/** The steady part of a pipe that repeats while a key is down, and how much of it blends into its own start. */
const PIPE_LOOP = { start: 1.6, end: 5.3, blend: 0.6 } as const
/** Samples after the end of the loop, where the interpolator looks ahead. */
const TAIL = 64
/** Where a recording that went through `seamless` repeats, in seconds. */
export const loopOf = ({ length, sampleRate }: AudioBuffer) => ({ start: PIPE_LOOP.start, end: (length - TAIL) / sampleRate })
/**
 * Copies a recording so that its end runs into its middle without a seam: the last stretch fades into what
 * precedes the start of the loop. The end moves by up to a few cycles to where both swing together, or the
 * two would weaken each other during the fade.
 */
export function seamless(loader: BankLoader, recording: AudioBuffer): AudioBuffer {
  const { sampleRate, numberOfChannels } = recording
  const [start, end, blend] = [PIPE_LOOP.start, PIPE_LOOP.end, PIPE_LOOP.blend].map((seconds) => Math.round(seconds * sampleRate)) as [number, number, number]
  if (!(recording.length > end)) return recording
  const channels = Array.from({ length: numberOfChannels }, (_, channel) => {
    const data = new Float32Array(recording.length)
    recording.copyFromChannel(data, channel)
    return data
  })
  const alike = (shift: number) => {
    let sum = 0
    for (const data of channels) for (let i = 0; i < blend; i += 7) sum += data[end + shift - blend + i]! * data[start - blend + i]!
    return sum
  }
  const reach = Math.min(Math.round(sampleRate * 0.02), recording.length - end)
  let best = { shift: 0, sum: -Infinity }
  for (let shift = 0; shift < reach; shift++) {
    const sum = alike(shift)
    if (sum > best.sum) best = { shift, sum }
  }
  const last = end + best.shift
  return loader.makeBuffer(channels.map((data) => {
    const out = new Float32Array(last + TAIL)
    out.set(data.subarray(0, last))
    for (let i = 0; i < blend; i++) {
      const along = 0.5 - 0.5 * Math.cos(((i + 0.5) / blend) * Math.PI)
      out[last - blend + i] = data[last - blend + i]! * (1 - along) + data[start - blend + i]! * along
    }
    for (let i = 0; i < TAIL; i++) out[last + i] = data[start + i]!
    return out
  }), sampleRate)
}
const pipe = (id: PipeId, manifest: Omit<SampleSet, 'load'>): SampleSet => {
  const set = recorded(id, manifest)
  return { ...set, load: async (loader, sample, signal) => seamless(loader, await set.load(loader, sample, signal)) }
}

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

export const SETS: Readonly<Record<SoundId, SampleSet>> = {
  grand: recorded('grand', grand), 'electric-grand': recorded('electric-grand', electricGrand), upright: recorded('upright', upright),
  tine: recorded('tine', tine), reed: recorded('reed', reed),
  'clav-a': generated('clav-a'), 'clav-b': generated('clav-b'), 'clav-c': generated('clav-c'), 'clav-d': generated('clav-d'),
  harpsichord: generated('harpsichord'), 'fm-tines': generated('fm-tines'), 'digital-layer': generated('digital-layer'),
  'pipe-flute': pipe('pipe-flute', pipeFlute), 'pipe-principal': pipe('pipe-principal', pipePrincipal),
  marimba: generated('marimba'), vibraphone: generated('vibraphone'),
}
