/** Renders the real engine, piano, effects and master path offline. */
import { readFileSync } from 'node:fs'
import { OfflineAudioContext } from 'node-web-audio-api'
import { createMixer, type Mixer } from '../../src/audio/mixer'
import { NoteEngine } from '../../src/audio/noteEngine'
import { createPiano } from '../../src/audio/piano'
import { SAMPLE_ZONES } from '../../src/audio/sampleMap.generated'
import type { SampleZone } from '../../src/audio/types'
import {
  type Chain,
  createSoundStore,
  defaultSound,
  type LayerState,
  patchLayer,
  type SoundState,
} from '../../src/state/sound'

export const RATE = 44100

export const fetchSample = async (url: string) => {
  const bytes = readFileSync(`public/${url}`)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

/** Only the recordings the test notes need, so loading stays quick. */
export const zonesNear = (notes: readonly number[]) =>
  Object.fromEntries(
    Object.entries(SAMPLE_ZONES as Record<string, readonly SampleZone[]>).map(([id, zones]) => {
      const roots = new Set(
        notes.map((n) => zones.reduce((a, z) => (Math.abs(z.root - n) < Math.abs(a - n) ? z.root : a), zones[0]!.root)),
      )
      return [id, zones.filter((z) => roots.has(z.root))]
    }),
  )

export type Change = (state: SoundState) => SoundState
export type Script = (engine: NoteEngine) => void

export const layer =
  (index: 0 | 1, patch: Partial<LayerState>): Change =>
  (s) =>
    patchLayer(s, index, patch)

/** Sets one unit on a layer's chain (and switches it on unless told otherwise). */
export const unit =
  <U extends keyof Chain>(name: U, patch: Partial<Chain[U]>, index: 0 | 1 = 0): Change =>
  (s) => {
    const chains = [...s.fx.chains] as Chain[]
    chains[index] = { ...chains[index]!, [name]: { ...chains[index]![name], on: true, ...patch } }
    return { ...s, fx: { ...s.fx, chains: chains as unknown as SoundState['fx']['chains'] } }
  }

export const soundWith = (...changes: Change[]) => changes.reduce((s, change) => change(s), defaultSound())

export const on =
  (note: number, velocity = 100, time = 0): [number, Script] =>
  [time, (e) => e.noteOn('t', note, velocity)]
export const off = (time: number, note: number): [number, Script] => [time, (e) => e.noteOff('t', note)]

export interface Stereo {
  left: Float32Array
  right: Float32Array
}

export interface PlayOptions {
  seconds?: number
  sound?: SoundState
  /** Notes whose recordings to load. */
  notes?: readonly number[]
  fail?: (url: string) => boolean
}

/** Plays timed events through the whole instrument. */
export async function play(events: [number, Script][], { seconds = 1, sound, notes, fail }: PlayOptions = {}): Promise<Stereo> {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE)
  let clock = 0
  const store = createSoundStore(sound ?? defaultSound())
  const piano = createPiano(
    {
      now: () => clock,
      zones: zonesNear(notes ?? [48, 52, 55, 60, 64, 67, 72]),
      createContext: () => context as unknown as BaseAudioContext,
      fetchSample: (url) => (fail?.(url) ? Promise.reject(new Error('missing')) : fetchSample(url)),
    },
    store,
  )
  await piano.load()
  const engine = new NoteEngine(piano)
  engine.setSustainRouted(store.get().piano.sustPed)
  for (const [time, script] of [...events].sort((x, y) => x[0] - y[0])) {
    clock = time
    script(engine)
  }
  const buffer = await context.startRendering()
  // Copy: the native buffer behind these views is freed with the render.
  return { left: buffer.getChannelData(0).slice(), right: buffer.getChannelData(1).slice() }
}

/** A deterministic test tone fed straight into layer A's effect chain. */
export async function process(
  sound: SoundState,
  { seconds = 1.6, level = 0.3, burst = 0.5, inspect }: { seconds?: number; level?: number; burst?: number; inspect?: (m: Mixer) => void } = {},
): Promise<Stereo> {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE)
  const mixer = createMixer(context as unknown as BaseAudioContext, () => {})
  mixer.apply(sound)
  inspect?.(mixer)
  const tone = context.createBuffer(1, Math.ceil(burst * RATE), RATE)
  const data = tone.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) {
    const t = i / RATE
    let v = 0
    // A bright, decaying chord-like tone: partials from 110 Hz to 7 kHz.
    for (let h = 1; h <= 64; h += 1) v += Math.sin(2 * Math.PI * 110 * h * t + h) / h ** 0.8
    data[i] = level * 0.25 * v * Math.min(1, t / 0.005, (burst - t) / 0.01) * Math.exp(-t)
  }
  const source = context.createBufferSource()
  source.buffer = tone
  source.connect(mixer.layerInput(0) as unknown as Parameters<typeof source.connect>[0])
  source.start(0)
  const buffer = await context.startRendering()
  // Copy: the native buffer behind these views is freed with the render.
  return { left: buffer.getChannelData(0).slice(), right: buffer.getChannelData(1).slice() }
}

export const slice = (data: Float32Array, from: number, to: number) => data.subarray(Math.round(from * RATE), Math.round(to * RATE))
export const rms = (data: Float32Array) => Math.sqrt(data.reduce((s, v) => s + v * v, 0) / Math.max(1, data.length))
export const db = (data: Float32Array) => 20 * Math.log10(rms(data) + 1e-9)
export const peak = (data: Float32Array) => data.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
/** Energy of the sample-to-sample difference relative to the signal: treble share. */
export const brightness = (data: Float32Array) => rms(Float32Array.from(data, (v, i) => v - (data[i - 1] ?? 0))) / (rms(data) + 1e-12)
/** How different two renders are, relative to the first (0 = identical). */
export const difference = (a: Stereo, b: Stereo) => {
  const d = (x: Float32Array, y: Float32Array) => rms(Float32Array.from(x, (v, i) => v - y[i]!))
  return (d(a.left, b.left) + d(a.right, b.right)) / (rms(a.left) + rms(a.right) + 1e-12)
}
/** Level at one frequency (Hann window). */
export function magnitude(data: Float32Array, frequency: number) {
  let re = 0
  let im = 0
  data.forEach((v, i) => {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / data.length)
    re += v * window * Math.cos((2 * Math.PI * frequency * i) / RATE)
    im += v * window * Math.sin((2 * Math.PI * frequency * i) / RATE)
  })
  return Math.hypot(re, im) / data.length
}
