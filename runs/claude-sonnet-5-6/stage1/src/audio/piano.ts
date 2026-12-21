/** Loads the grand piano and hands the note engine voices to play. */
import { createMasterBus, layerForVelocity, type MasterBus, startFallbackVoice, startSampleVoice } from './sampler'
import type { PianoStatus, SampleZone, Voice, VoiceSource } from './types'

/** The injectable audio boundary. */
export interface AudioDeps {
  createContext(): BaseAudioContext | null
  fetchSample(url: string): Promise<ArrayBuffer>
  zones: readonly SampleZone[]
  /** Scheduling clock; the context's own time unless a test supplies one. */
  now?: () => number
}

type LiveContext = BaseAudioContext & { resume?: () => Promise<void>; close?: () => Promise<void> }

export interface Piano extends VoiceSource {
  load(): Promise<void>
  /** Browsers hold audio until a user gesture; call from any gesture or note. */
  resume(): void
  /** False while the browser is still holding audio back. */
  running(): boolean
  /** Voices whose audio nodes are still connected. */
  liveVoices(): number
  status(): PianoStatus
  subscribe(listener: () => void): () => void
  dispose(): void
}

export function createPiano(deps: AudioDeps): Piano {
  let context: LiveContext | null = null
  let bus: MasterBus | null = null
  let disposed = false
  let live = 0
  const buffers = new Map<string, AudioBuffer>()
  const listeners = new Set<() => void>()
  const total = deps.zones.length
  let status: PianoStatus = { phase: 'loading', loaded: 0, failed: 0, total, message: 'Loading grand piano samples' }

  const publish = (patch: Partial<PianoStatus>) => {
    status = { ...status, ...patch }
    for (const listener of listeners) listener()
  }

  try {
    context = deps.createContext()
    if (context) bus = createMasterBus(context)
  } catch {
    context = null
  }
  if (!context) {
    status = { ...status, phase: 'error', message: 'Web Audio is unavailable: no sound can be played' }
  }
  const onState = () => publish({})
  context?.addEventListener?.('statechange', onState)

  const now = () => deps.now?.() ?? context?.currentTime ?? 0

  const roots = [...new Set(deps.zones.map((z) => z.root))]

  /** Nearest root (at most 2 semitones off, or the end of the range), best loaded layer. */
  const pick = (note: number, velocity: number) => {
    if (roots.length === 0) return null
    const root = roots.reduce((best, r) => (Math.abs(r - note) < Math.abs(best - note) ? r : best))
    const wanted = layerForVelocity(velocity)
    const zone = deps.zones
      .filter((z) => z.root === root && buffers.has(z.url))
      .sort((a, b) => Math.abs(a.layer - wanted) - Math.abs(b.layer - wanted))[0]
    return zone ? { zone, buffer: buffers.get(zone.url)! } : null
  }

  return {
    async load() {
      if (!context) return
      // Middle of the keyboard and middle dynamics first.
      const queue = [...deps.zones].sort(
        (a, b) => Math.abs(a.root - 60) + Math.abs(a.layer - 8) * 4 - (Math.abs(b.root - 60) + Math.abs(b.layer - 8) * 4),
      )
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
          if (!disposed) publish({ loaded, failed })
        }
      }
      await Promise.all(Array.from({ length: 6 }, worker))
      if (disposed) return
      if (failed === 0) {
        publish({ phase: 'ready', message: 'Grand piano ready' })
      } else {
        publish({
          phase: 'fallback',
          message:
            loaded === 0
              ? 'Samples failed to load: playing a synthesized fallback tone'
              : `${failed} of ${total} samples failed: missing notes use nearby samples or a synthesized tone`,
        })
      }
    },
    now,
    start(note, velocity, onEnded): Voice | null {
      if (!context || !bus || disposed) return null
      const request = {
        context,
        destination: bus.input,
        note,
        velocity,
        time: now(),
        // An offline context is also "suspended" while it is being set up.
        blocked: () => context!.state === 'suspended' && !('startRendering' in context!),
        onEnded: () => {
          live -= 1
          onEnded()
        },
      }
      const found = pick(note, velocity)
      live += 1
      return found ? startSampleVoice(request, found.buffer, found.zone) : startFallbackVoice(request)
    },
    resume() {
      if (context && context.state === 'suspended') void context.resume?.().catch(() => {})
    },
    running: () => context?.state === 'running',
    liveVoices: () => live,
    status: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      context?.removeEventListener?.('statechange', onState)
      listeners.clear()
      buffers.clear()
      bus?.dispose()
      void context?.close?.().catch(() => {})
    },
  }
}
