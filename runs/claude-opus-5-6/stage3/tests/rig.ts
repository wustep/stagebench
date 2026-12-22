import { readFile } from 'node:fs/promises'
import { AudioBuffer, OfflineAudioContext } from 'node-web-audio-api'
import { PianoLibrary } from '../src/audio/pianoLibrary'
import type { BankLoader } from '../src/audio/sampleSets'
import { SoundEngine, type SampleSource } from '../src/audio/soundEngine'
import { createPanelStore, type PanelStore } from '../src/hardware/panelState'
import { LayeredNotes } from '../src/notes/layeredNotes'
import type { ModelId } from '../src/state/models'

/**
 * Renders the shipped panel, notes, samples and engine through a real Web Audio implementation with no
 * device. Panel moves and notes happen at scripted times; only the clock is ours.
 */
export const RATE = 48000

export function nodeLoader(fail: (path: string) => boolean = () => false): BankLoader {
  const decoder = new OfflineAudioContext(2, 1, RATE)
  return {
    async fetchAsset(path) {
      if (fail(path)) throw new Error(`${path}: HTTP 404`)
      const file = await readFile(`public/${path}`)
      return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer
    },
    decode: (data) => decoder.decodeAudioData(data) as unknown as Promise<globalThis.AudioBuffer>,
    makeBuffer(channels, rate) {
      const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0]!.length, sampleRate: rate })
      channels.forEach((channel, i) => buffer.copyToChannel(channel, i))
      return buffer as unknown as globalThis.AudioBuffer
    },
  }
}
export async function loadModels(ids: readonly ModelId[], loader = nodeLoader()): Promise<PianoLibrary> {
  let settle = () => undefined as void
  const library = new PianoLibrary(loader, () => settle())
  await new Promise<void>((resolve) => {
    settle = () => { if (ids.every((id) => library.status(id).kind !== 'loading')) resolve() }
    for (const id of ids) library.want(id)
  })
  return library
}

export interface Stage { panel: PanelStore; notes: LayeredNotes; engine: SoundEngine }
export type Step = [at: number, action: (stage: Stage) => void]
export interface Rendering { left: Float32Array; right: Float32Array; mono: Float32Array; peak: number; stage: Stage; settle(): void }

/**
 * This renderer evaluates a `setTargetAtTime` that lies ahead as if it had already begun. Live, every ramp
 * starts "now", so it never matters; here all steps are scheduled before rendering. Following each
 * parameter's value on paper and pinning it where a ramp begins gives exactly what the standard defines.
 */
function pinRamps<T extends object>(node: T): T {
  for (const name of ['gain', 'offset', 'frequency', 'detune', 'Q', 'pan', 'delayTime', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release']) {
    const param = (node as Record<string, unknown>)[name] as globalThis.AudioParam | undefined
    if (typeof param !== 'object') continue
    const events: Array<{ at: number; value: number; tau: number }> = []
    const valueAt = (time: number) => {
      let value = param.value
      events.forEach((event, i) => {
        if (event.at > time) return
        const until = Math.min(time, events[i + 1]?.at ?? Infinity)
        value = event.tau === 0 ? event.value : event.value + (value - event.value) * Math.exp(-(until - event.at) / event.tau)
      })
      return value
    }
    const [setValue, setTarget, ramp, cancel] = [param.setValueAtTime.bind(param), param.setTargetAtTime.bind(param), param.linearRampToValueAtTime.bind(param), param.cancelScheduledValues.bind(param)]
    param.cancelScheduledValues = (at) => {
      for (let i = events.length - 1; i >= 0; i--) if (events[i]!.at >= at) events.splice(i, 1)
      return cancel(at)
    }
    param.setValueAtTime = (value, at) => { events.push({ at, value, tau: 0 }); return setValue(value, at) }
    param.linearRampToValueAtTime = (value, at) => { events.push({ at, value, tau: 0 }); return ramp(value, at) }
    param.setTargetAtTime = (value, at, tau) => {
      if (at > 0) setValue(valueAt(at), at)
      events.push({ at, value, tau })
      return setTarget(value, at, tau)
    }
  }
  return node
}
/** The context, with every parameter it hands out treated as above. */
export function pinned(context: globalThis.OfflineAudioContext): globalThis.OfflineAudioContext {
  for (const name of CREATORS) {
    const create = (context[name] as (...args: unknown[]) => object).bind(context)
    Object.defineProperty(context, name, { value: (...args: unknown[]) => pinRamps(create(...args)) })
  }
  return context
}
const CREATORS = ['createGain', 'createBiquadFilter', 'createDelay', 'createStereoPanner', 'createOscillator', 'createBufferSource', 'createDynamicsCompressor', 'createConstantSource'] as const

/** @param setup panel moves made before the engine exists, so they are the starting state. */
export async function render(source: SampleSource, seconds: number, steps: readonly Step[], setup: (panel: PanelStore) => void = () => undefined): Promise<Rendering> {
  const context = pinned(new OfflineAudioContext(2, Math.round(seconds * RATE), RATE) as unknown as globalThis.OfflineAudioContext)
  let clock = 0
  const timers = new Set<{ due: number; task: () => void }>()
  const panel = createPanelStore({ now: () => clock * 1000 })
  setup(panel)
  const engine = new SoundEngine(context, source, {
    state: panel.sound(),
    clock: { now: () => clock, later: (delay, task) => {
      const timer = { due: clock + delay, task }
      timers.add(timer)
      return () => void timers.delete(timer)
    } },
  })
  const notes = new LayeredNotes(engine, panel.sound())
  // Live, a timer schedules arpeggio steps every 25 ms; here the same thing happens between the scripted steps.
  const advance = (to: number) => {
    while (engine.stepping && clock + 0.025 < to) {
      clock += 0.025
      engine.pump()
    }
    clock = to
  }
  panel.subscribe(() => { notes.apply(panel.sound()); engine.apply(panel.sound()) })
  const stage = { panel, notes, engine }
  for (const [at, action] of [...steps].sort((x, y) => x[0] - y[0])) {
    // A live context's clock only ever reads whole 128-frame blocks.
    advance((Math.ceil((at * RATE) / 128) * 128) / RATE)
    action(stage)
  }
  advance(seconds)
  const buffer = await context.startRendering()
  // Copies: the arrays the renderer hands out point into memory that goes away with the buffer.
  const [left, right] = [new Float32Array(buffer.length), new Float32Array(buffer.length)]
  buffer.copyFromChannel(left, 0)
  buffer.copyFromChannel(right, 1)
  return {
    left, right, stage,
    mono: left.map((value, i) => (value + right[i]!) / 2),
    peak: left.reduce((max, value, i) => Math.max(max, Math.abs(value), Math.abs(right[i]!)), 0),
    /** Clean-up takes nodes away for good, so it runs once there is nothing left to render. */
    settle: () => { for (const timer of timers) if (timers.delete(timer)) timer.task() },
  }
}

export const on = (midi: number, velocity = 90) => ({ notes }: Stage) => notes.noteOn('t', midi, velocity)
export const off = (midi: number) => ({ notes }: Stage) => notes.noteOff('t', midi)
export const pedal = (down: boolean) => ({ notes }: Stage) => notes.setSustain('p', down)
export const set = (id: string, value: number) => ({ panel }: { panel: PanelStore }) => panel.set(id, value)

// ---- measuring --------------------------------------------------------------------------------------

export const slice = (signal: Float32Array, from: number, to: number) => signal.subarray(Math.round(from * RATE), Math.round(to * RATE))
export const db = (signal: Float32Array, from = 0, to = signal.length / RATE) => {
  const part = slice(signal, from, to)
  return 10 * Math.log10(part.reduce((sum, value) => sum + value * value, 0) / part.length + 1e-12)
}
/** Level of what is left after subtracting, relative to the first signal. 0 dB means nothing in common, -100 the same. */
export const difference = (a: Float32Array, b: Float32Array, from = 0, to = a.length / RATE) =>
  db(a.map((value, i) => value - b[i]!), from, to) - db(a, from, to)
/** Level at one frequency. */
export function toneDb(signal: Float32Array, hz: number, from: number, to: number) {
  const part = slice(signal, from, to)
  const w = (2 * Math.PI * hz) / RATE
  let [re, im] = [0, 0]
  part.forEach((value, i) => {
    const windowed = value * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / part.length))
    re += windowed * Math.cos(w * i)
    im += windowed * Math.sin(w * i)
  })
  return 10 * Math.log10((16 * (re * re + im * im)) / part.length ** 2 / 2 + 1e-14)
}
/** Energy in a band, through steep one-pole pairs; good enough to compare tone colours. */
export function bandDb(signal: Float32Array, low: number, high: number, from: number, to: number) {
  let part = slice(signal, from, to).slice()
  for (let pass = 0; pass < 3; pass++) {
    const [a, b] = [Math.exp((-2 * Math.PI * low) / RATE), Math.exp((-2 * Math.PI * high) / RATE)]
    let [bass, smooth] = [0, 0]
    part = part.map((value) => {
      bass = a * bass + (1 - a) * value
      smooth = b * smooth + (1 - b) * (value - bass)
      return smooth
    })
  }
  return db(part)
}
/** Level per window, for following tremolo, repeats and decays. */
export const envelope = (signal: Float32Array, step: number, from = 0, to = signal.length / RATE) =>
  Array.from({ length: Math.floor((to - from) / step) }, (_, i) => db(signal, from + i * step, from + (i + 1) * step))
export const largestStep = (signal: Float32Array, from: number, to: number) => {
  let step = 0
  for (let i = Math.round(from * RATE) + 1; i < to * RATE; i++) step = Math.max(step, Math.abs(signal[i]! - signal[i - 1]!))
  return step
}

// ---- test signals -----------------------------------------------------------------------------------

/** A source that plays the given signal for every note, so an effect can be judged against something known. */
export function signalSource(signal: (seconds: number) => number, seconds = 4): SampleSource {
  const data = Float32Array.from({ length: seconds * RATE }, (_, i) => signal(i / RATE))
  const buffer = nodeLoader().makeBuffer([data], RATE)
  return { pick: (_, midi) => ({ root: midi, layer: 'test', file: 'test', seconds, gainDb: 0, tuneCents: 0, buffer }) }
}
/** Steady chord of partials from 110 Hz up to 7 kHz. */
export const partials = (level = 0.12) => (t: number) => {
  let sum = 0
  for (let n = 1; n <= 64; n = n < 8 ? n + 1 : n + 7) sum += Math.sin(2 * Math.PI * 110 * n * t + n * n) / Math.sqrt(n)
  return sum * level * Math.min(1, t / 0.002)
}
/** One short burst of the same partials. */
export const burst = (length = 0.03, level = 0.3) => (t: number) => (t < length ? partials(level)(t) * Math.sin((Math.PI * t) / length) : 0)
export const sine = (hz: number, level = 0.3) => (t: number) => level * Math.sin(2 * Math.PI * hz * t) * Math.min(1, t / 0.005)
export const HIT: readonly Step[] = [[0, on(60, 127)]]
