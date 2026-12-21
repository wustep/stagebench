/**
 * The two piano layers: loads the sample sets, turns each key into the parts
 * it needs (layers, unison, string resonance) and hands the note engine one
 * voice that owns them all.
 */
import {
  createSoundStore,
  softRelease,
  type SoundState,
  type SoundStore,
  stringResonance,
} from '../state/sound'
import { effective } from '../state/effective'
import { keyPlan } from '../state/zones'
import type { Schedule } from './effects/rack'
import { MODELS, modelOf, PRIMARY_MODELS, type PianoModel } from './library'
import { createMixer, type Mixer } from './mixer'
import { synthRoot, synthZone } from './synth'
import type { ModelStatus, PianoStatus, SampleZone, Voice, VoiceSource } from './types'
import {
  dynCompBoostDb,
  layerForVelocity,
  levelForVelocity,
  type Part,
  type PartRequest,
  registerTiltDb,
  startFallbackPart,
  startSamplePart,
  touchVelocity,
} from './voice'

/** The injectable audio boundary. */
export interface AudioDeps {
  createContext(): BaseAudioContext | null
  fetchSample(url: string): Promise<ArrayBuffer>
  /** Recordings per recorded model id. */
  zones: Readonly<Record<string, readonly SampleZone[]>>
  /** Scheduling clock; the context's own time unless a test supplies one. */
  now?: () => number
  /** Deferred clean-up of faded-out effects. */
  schedule?: Schedule
}

type LiveContext = BaseAudioContext & { resume?: () => Promise<void>; close?: () => Promise<void> }

export interface Piano extends VoiceSource {
  /** The one AudioContext everything plays through. */
  readonly context: BaseAudioContext | null
  load(): Promise<void>
  /** Loads one recorded set; safe to call again. */
  loadModel(id: string): Promise<void>
  /** Browsers hold audio until a user gesture; call from any gesture or note. */
  resume(): void
  /** False while the browser is still holding audio back. */
  running(): boolean
  /** Keys whose audio nodes are still connected. */
  liveVoices(): number
  status(): PianoStatus
  subscribe(listener: () => void): () => void
  /** Silences ringing effect tails. */
  flush(): void
  readonly mixer: Mixer | null
  dispose(): void
}

/** Detune in cents, stereo position and level of each unison part. */
const UNISON_PARTS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[0, 0, 0]],
  [[-6, -0.6, -4], [6, 0.6, -4]],
  [[0, 0, -5], [-13, -0.8, -5], [13, 0.8, -5]],
  [[0, 0, -6], [-31, -1, -4], [31, 1, -4]],
]

/** Intervals whose strings share strong partials, and how loudly they answer. */
const SYMPATHY: Readonly<Record<number, number>> = { 0: -13, 7: -17, 5: -19, 4: -22 }
/** Strings the raised dampers free around a struck one: [interval, level]. */
const PEDAL_STRINGS = [[-12, -17], [12, -18], [7, -21]] as const
const MAX_RESONANCE = 6

interface Owned {
  layer: number
  part: Part
  /** True once the part has finished sounding. */
  done: boolean
  /** True for a sympathetic string rather than a struck one. */
  resonance: boolean
}

interface Held {
  note: number
  velocity: number
  released: boolean
  parts: Owned[]
  onEnded(): void
}

export function createPiano(deps: AudioDeps, sound: SoundStore = createSoundStore()): Piano {
  let context: LiveContext | null = null
  let mixer: Mixer | null = null
  let disposed = false
  const buffers = new Map<string, AudioBuffer>()
  const generated = new Map<string, { zone: SampleZone; buffer: AudioBuffer }>()
  const listeners = new Set<() => void>()
  const live = new Set<Held>()
  const loading = new Map<string, Promise<void>>()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let seen: SoundState = effective(sound.get())

  const zonesOf = (id: string) => deps.zones[id] ?? []
  const models: Record<string, ModelStatus> = Object.fromEntries(
    MODELS.map((m) => [
      m.id,
      m.synth
        ? { phase: 'ready', loaded: 0, failed: 0, total: 0 }
        : { phase: 'idle', loaded: 0, failed: 0, total: zonesOf(m.id).length },
    ]),
  )
  let status: PianoStatus = {
    phase: 'loading',
    loaded: 0,
    failed: 0,
    total: PRIMARY_MODELS.reduce((n, id) => n + zonesOf(id).length, 0),
    message: 'Loading piano samples',
    models,
  }

  const emit = () => {
    for (const listener of listeners) listener()
  }

  /** The overall figures describe the primary library only. */
  const publish = () => {
    if (disposed) return
    const primary = PRIMARY_MODELS.map((id) => ({ id, ...status.models[id]! }))
    const loaded = primary.reduce((n, m) => n + m.loaded, 0)
    const failed = primary.reduce((n, m) => n + m.failed, 0)
    const settled = primary.every((m) => m.phase === 'ready' || m.phase === 'fallback')
    let phase = status.phase
    let message = status.message
    if (phase !== 'error' && settled) {
      phase = failed ? 'fallback' : 'ready'
      message = !failed
        ? 'Grand, Upright and Electric ready'
        : loaded === 0
          ? 'Samples failed to load: playing a synthesized fallback tone'
          : `${failed} of ${status.total} samples failed: missing notes use nearby samples or a synthesized tone`
    }
    status = { ...status, phase, message, loaded, failed }
    emit()
  }

  const setModel = (id: string, patch: Partial<ModelStatus>) => {
    status = { ...status, models: { ...status.models, [id]: { ...status.models[id]!, ...patch } } }
    publish()
  }

  try {
    context = deps.createContext()
    if (context) {
      mixer = createMixer(context, (run, ms) => {
        if (deps.schedule) return deps.schedule(run, ms)
        const timer = setTimeout(() => {
          timers.delete(timer)
          run()
        }, ms)
        timers.add(timer)
      })
      mixer.apply(seen)
    }
  } catch {
    context = null
    mixer = null
  }
  if (!context) status = { ...status, phase: 'error', message: 'Web Audio is unavailable: no sound can be played' }
  const onState = () => emit()
  context?.addEventListener?.('statechange', onState)

  const now = () => deps.now?.() ?? context?.currentTime ?? 0

  function loadModel(id: string): Promise<void> {
    const known = loading.get(id)
    if (known) return known
    const zones = zonesOf(id)
    if (!context || disposed || zones.length === 0) {
      // A recorded model with nothing bundled cannot load.
      if (context && !disposed && status.models[id]?.phase === 'idle') setModel(id, { phase: 'fallback' })
      return Promise.resolve()
    }
    setModel(id, { phase: 'loading' })
    // Middle of the keyboard and middle dynamics first.
    const rank = (z: SampleZone) => Math.abs(z.root - 60) + Math.abs(z.layer - 8) * 4
    const queue = [...zones].sort((a, b) => rank(a) - rank(b))
    let loaded = 0
    let failed = 0
    const worker = async () => {
      for (let zone = queue.shift(); zone && !disposed; zone = queue.shift()) {
        try {
          const bytes = await deps.fetchSample(zone.url)
          const buffer = await context!.decodeAudioData(bytes)
          if (disposed) return
          buffers.set(zone.url, buffer)
          loaded += 1
        } catch {
          failed += 1
        }
        setModel(id, { loaded, failed })
      }
    }
    const done = Promise.all(Array.from({ length: 6 }, worker)).then(() => {
      if (!disposed) setModel(id, { phase: failed ? 'fallback' : 'ready' })
    })
    loading.set(id, done)
    return done
  }

  /** Nearest root, then the closest loaded velocity layer. */
  function pick(model: PianoModel, note: number, velocity: number) {
    if (model.synth) {
      const root = synthRoot(note)
      const key = `${model.synth}:${root}`
      let made = generated.get(key)
      if (!made) generated.set(key, (made = synthZone(context!, model.synth, root)))
      return made
    }
    const wanted = layerForVelocity(velocity)
    let best: SampleZone | null = null
    let bestScore = Number.POSITIVE_INFINITY
    for (const zone of zonesOf(model.id)) {
      if (!buffers.has(zone.url)) continue
      const apart = Math.abs(zone.layer - wanted)
      const score = Math.abs(zone.root - note) + apart * 0.01 + (apart > 3 ? 2.5 : 0)
      if (score < bestScore) {
        best = zone
        bestScore = score
      }
    }
    // A sample stretched more than a tritone no longer sounds like the key.
    if (!best || Math.abs(best.root - note) > 14) return null
    return { zone: best, buffer: buffers.get(best.url)! }
  }

  function addPart(
    held: Held,
    layer: number,
    model: PianoModel,
    request: Omit<PartRequest, 'context' | 'destination' | 'blocked' | 'onEnded' | 'bend'>,
    resonance = false,
  ) {
    const found = pick(model, request.note, request.velocity)
    // Sympathetic strings are only ever real samples.
    if (!found && resonance) return
    const state = effective(sound.get())
    const full: PartRequest = {
      ...request,
      context: context!,
      destination: mixer!.layerInput(layer),
      bend: state.piano.pstick ? state.bend * 200 : 0,
      // An offline context is also "suspended" while it is being set up.
      blocked: () => context!.state === 'suspended' && !('startRendering' in context!),
      onEnded: () => {
        owned.done = true
        if (held.parts.every((p) => p.done) && live.delete(held)) held.onEnded()
      },
    }
    const owned: Owned = { layer, resonance, done: false, part: null as unknown as Part }
    owned.part = found ? startSamplePart(full, found.buffer, found.zone) : startFallbackPart(full)
    held.parts.push(owned)
  }

  /**
   * String Res: strings whose dampers are up answer a newly struck note. With
   * the key (or pedal) still down, they belong to that key's voice and are
   * damped with it.
   */
  function resonate(struck: Held, layer: number, model: PianoModel, velocity: number, pedal: boolean) {
    const time = now()
    const answer = (owner: Held, note: number, db: number) => {
      if (owner.parts.filter((p) => p.resonance && !p.done).length >= MAX_RESONANCE) return
      const level = levelForVelocity(velocity) + db + registerTiltDb(note)
      const request = { note, velocity: Math.min(velocity, 60), levelDb: level, time, detune: 0, offset: 0.25, attack: 0.09 }
      addPart(owner, layer, model, request, true)
    }
    for (const other of live) {
      if (other === struck || other.released || other.note === struck.note) continue
      const own = other.parts.find((p) => p.layer === layer && !p.resonance && !p.done)
      if (!own) continue
      const apart = Math.abs(other.note - struck.note) % 12
      const db = SYMPATHY[apart]
      if (db !== undefined) answer(other, keyPlan(effective(sound.get()), 'piano', layer, other.note).note, db)
    }
    if (pedal) {
      const base = keyPlan(effective(sound.get()), 'piano', layer, struck.note).note
      for (const [interval, db] of PEDAL_STRINGS) answer(struck, base + interval, db)
    }
  }

  function start(note: number, velocity: number, onEnded: () => void, pedal = false): Voice | null {
    if (!context || !mixer || disposed) return null
    const state = effective(sound.get())
    if (!state.piano.on) return null
    const held: Held = { note, velocity, released: false, parts: [], onEnded }
    const time = now()
    state.piano.layers.forEach((layer, index) => {
      if (!layer.on) return
      const model = modelOf(layer)
      if (!model.synth) void loadModel(model.id)
      // Split zones and crossfades decide how loudly this key plays the layer.
      const plan = keyPlan(state, 'piano', index, note)
      if (!plan.gain) return
      const sounding = plan.note
      const touched = touchVelocity(velocity, layer.kbTouch)
      const level =
        levelForVelocity(touched) + registerTiltDb(sounding) + dynCompBoostDb(touched, layer.dynComp) + 20 * Math.log10(plan.gain)
      for (const [cents, pan, db] of UNISON_PARTS[layer.unison]!) {
        addPart(held, index, model, { note: sounding, velocity: touched, levelDb: level + db, time, detune: cents, pan })
      }
      if (stringResonance(layer)) resonate(held, index, model, touched, pedal && state.piano.sustPed)
    })
    if (held.parts.length === 0) return null
    live.add(held)
    return {
      release(at) {
        held.released = true
        const layers = effective(sound.get()).piano.layers
        for (const owned of held.parts) {
          if (!owned.done) owned.part.release(at, softRelease(layers[owned.layer]!))
        }
      },
      kill(at) {
        held.released = true
        for (const owned of held.parts) if (!owned.done) owned.part.kill(at)
      },
    }
  }

  /** Brings sounding notes and the graph in line with the panel. */
  function follow() {
    const state = effective(sound.get())
    const before = seen
    seen = state
    if (!context || !mixer || disposed || state === before) return
    mixer.apply(state)
    const time = now()
    for (const index of [0, 1] as const) {
      const layer = state.piano.layers[index]
      // Switching a layer or the section off silences only what it owns.
      const silenced =
        (!layer.on && before.piano.layers[index].on) || (!state.piano.on && before.piano.on)
      if (silenced) {
        for (const held of live) for (const o of held.parts) if (o.layer === index && !o.done) o.part.kill(time)
      }
      if (layer !== before.piano.layers[index]) {
        const model = modelOf(layer)
        if (layer.on && !model.synth) void loadModel(model.id)
      }
    }
    const cents = state.piano.pstick ? state.bend * 200 : 0
    const was = before.piano.pstick ? before.bend * 200 : 0
    if (cents !== was) for (const held of live) for (const o of held.parts) if (!o.done) o.part.bend(cents, time)
  }
  const unfollow = sound.subscribe(follow)

  return {
    async load() {
      if (!context) return
      // The grand first: it is what plays at power-up.
      for (const id of PRIMARY_MODELS) {
        await loadModel(id)
        if (disposed) return
      }
      const extra = sound.get().piano.layers.filter((l) => l.on).map((l) => modelOf(l))
      await Promise.all(extra.filter((m) => !m.synth).map((m) => loadModel(m.id)))
    },
    loadModel,
    now,
    start,
    resume() {
      if (context && context.state === 'suspended') void context.resume?.().catch(() => {})
    },
    running: () => context?.state === 'running',
    liveVoices: () => live.size,
    status: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    flush() {
      mixer?.flush(() => effective(sound.get()))
    },
    get context() {
      return context
    },
    get mixer() {
      return mixer
    },
    dispose() {
      if (disposed) return
      disposed = true
      unfollow()
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
      context?.removeEventListener?.('statechange', onState)
      listeners.clear()
      buffers.clear()
      generated.clear()
      live.clear()
      mixer?.dispose()
      void context?.close?.().catch(() => {})
    },
  }
}

