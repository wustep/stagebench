import manifest from './grand-manifest.json'

export interface SampleInfo {
  root: number
  layer: string
  file: string
  seconds: number
  /** Level match to the neighbouring roots and layers, applied at playback. */
  gainDb: number
  /** Correction to equal temperament, applied at playback. */
  tuneCents: number
}
export interface LoadedSample extends SampleInfo { buffer: AudioBuffer }

export const SAMPLE_LAYERS: ReadonlyArray<{ id: string; maxVelocity: number }> = manifest.layers
export const SAMPLES: readonly SampleInfo[] = manifest.samples

export type BankStatus =
  | { kind: 'loading'; loaded: number; total: number; playable: boolean }
  | { kind: 'ready'; total: number }
  /** Some files are missing, but every note can still be played from a recording. */
  | { kind: 'degraded'; missing: number; total: number }
  | { kind: 'error'; reason: string }

export interface BankLoader {
  fetchAsset(path: string, signal: AbortSignal): Promise<ArrayBuffer>
  decode(data: ArrayBuffer): Promise<AudioBuffer>
}

/** Farthest a recording may be transposed before the synthesized fallback is the more honest choice. */
const MAX_TRANSPOSE = 7
const PARALLEL = 8

export class SampleBank {
  private readonly loaded = new Map<string, LoadedSample[]>()
  private status: BankStatus = { kind: 'loading', loaded: 0, total: SAMPLES.length, playable: false }
  private abort: AbortController | null = null

  constructor(private readonly loader: BankLoader, private readonly onStatus: (status: BankStatus) => void) {}

  getStatus() { return this.status }

  /** Loads the reference layer first so the whole keyboard becomes playable early, then the rest. */
  async load() {
    this.dispose()
    const abort = new AbortController()
    this.abort = abort
    const total = SAMPLES.length
    const isCore = (sample: SampleInfo) => sample.layer === manifest.coreLayer
    const core = SAMPLES.filter(isCore)
    let loaded = 0
    let coreSettled = 0
    let missing = 0
    let reason = ''
    this.set({ kind: 'loading', loaded, total, playable: false })

    const queue = [...core, ...SAMPLES.filter((sample) => !isCore(sample))]
    const worker = async () => {
      for (let sample = queue.shift(); sample && !abort.signal.aborted; sample = queue.shift()) {
        try {
          const data = await this.loader.fetchAsset(`samples/grand/${sample.file}`, abort.signal)
          const buffer = await this.loader.decode(data)
          if (abort.signal.aborted) return
          const layer = this.loaded.get(sample.layer) ?? []
          this.loaded.set(sample.layer, [...layer, { ...sample, buffer }])
          loaded++
        } catch (error) {
          if (abort.signal.aborted) return
          missing++
          reason ||= error instanceof Error ? error.message : String(error)
        }
        if (isCore(sample)) coreSettled++
        this.set({ kind: 'loading', loaded, total, playable: coreSettled === core.length && this.coversKeyboard() })
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, worker))
    if (abort.signal.aborted) return
    if (missing === 0) this.set({ kind: 'ready', total })
    else if (this.coversKeyboard()) this.set({ kind: 'degraded', missing, total })
    else this.set({ kind: 'error', reason })
  }

  /** The recording for a note: the wanted dynamic if it is there, otherwise the nearest one that is. */
  pick(midi: number, velocity: number): LoadedSample | null {
    if (this.status.kind === 'error' || (this.status.kind === 'loading' && !this.status.playable)) return null
    const wanted = SAMPLE_LAYERS.findIndex((layer) => velocity <= layer.maxVelocity)
    const order = SAMPLE_LAYERS.map((layer, i) => ({ id: layer.id, distance: Math.abs(i - wanted) })).sort((a, b) => a.distance - b.distance)
    let best: { sample: LoadedSample; cost: number } | null = null
    for (const { id, distance } of order) {
      for (const sample of this.loaded.get(id) ?? []) {
        const away = Math.abs(sample.root - midi)
        // A neighbouring dynamic at the right pitch beats the right dynamic stretched far.
        const cost = away + distance * 2.5
        if (!best || cost < best.cost) best = { sample, cost }
      }
    }
    if (!best) return null
    const inRange = midi >= 21 - MAX_TRANSPOSE && midi <= 108 + MAX_TRANSPOSE
    return inRange && Math.abs(best.sample.root - midi) > MAX_TRANSPOSE ? null : best.sample
  }

  dispose() {
    this.abort?.abort()
    this.abort = null
    this.loaded.clear()
  }

  private coversKeyboard() {
    const roots = new Set([...this.loaded.values()].flat().map((sample) => sample.root))
    for (let midi = 21; midi <= 108; midi++) {
      if (![...roots].some((root) => Math.abs(root - midi) <= MAX_TRANSPOSE)) return false
    }
    return true
  }
  private set(status: BankStatus) {
    this.status = status
    this.onStatus(status)
  }
}
