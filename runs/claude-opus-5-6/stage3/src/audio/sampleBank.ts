import { SETS, type BankLoader, type SampleInfo, type SampleSet } from './sampleSets'

export type { BankLoader, SampleInfo } from './sampleSets'
export interface LoadedSample extends SampleInfo { buffer: AudioBuffer }
/** The first set to load, which the opening sound plays from. */
export const SAMPLES: readonly SampleInfo[] = SETS.grand.samples

export type BankStatus =
  | { kind: 'loading'; loaded: number; total: number; playable: boolean }
  | { kind: 'ready'; total: number }
  /** Some files are missing, but every note can still be played from this set. */
  | { kind: 'degraded'; missing: number; total: number }
  | { kind: 'error'; reason: string }

/** Farthest a sample may be transposed before the labelled fallback tone is the more honest choice. */
const MAX_TRANSPOSE = 7
const PARALLEL = 8

/** The loaded samples of one piano model. */
export class SampleBank {
  private readonly loaded = new Map<string, LoadedSample[]>()
  private status: BankStatus
  private abort: AbortController | null = null
  private readonly lowest: number
  private readonly highest: number

  constructor(private readonly loader: BankLoader, private readonly onStatus: (status: BankStatus) => void, private readonly set: SampleSet = SETS.grand) {
    const roots = set.samples.map((sample) => sample.root)
    this.lowest = Math.min(...roots)
    this.highest = Math.max(...roots)
    this.status = { kind: 'loading', loaded: 0, total: set.samples.length, playable: false }
  }

  getStatus() { return this.status }

  /** Loads the reference layer first so the whole keyboard becomes playable early, then the rest. */
  async load() {
    this.dispose()
    const abort = new AbortController()
    this.abort = abort
    const { samples, coreLayer } = this.set
    const total = samples.length
    const isCore = (sample: SampleInfo) => sample.layer === coreLayer
    const core = samples.filter(isCore)
    let loaded = 0
    let coreSettled = 0
    let missing = 0
    let reason = ''
    this.report({ kind: 'loading', loaded, total, playable: false })

    const queue = [...core, ...samples.filter((sample) => !isCore(sample))]
    const worker = async () => {
      for (let sample = queue.shift(); sample && !abort.signal.aborted; sample = queue.shift()) {
        try {
          const buffer = await this.set.load(this.loader, sample, abort.signal)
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
        this.report({ kind: 'loading', loaded, total, playable: coreSettled === core.length && this.coversKeyboard() })
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, worker))
    if (abort.signal.aborted) return
    if (missing === 0) this.report({ kind: 'ready', total })
    else if (this.coversKeyboard()) this.report({ kind: 'degraded', missing, total })
    else this.report({ kind: 'error', reason })
  }

  /** The sample for a note: the wanted dynamic if it is there, otherwise the nearest one that is. */
  pick(midi: number, velocity: number): LoadedSample | null {
    if (this.status.kind === 'error' || (this.status.kind === 'loading' && !this.status.playable)) return null
    const { layers } = this.set
    const wanted = layers.findIndex((layer) => velocity <= layer.maxVelocity)
    const order = layers.map((layer, i) => ({ id: layer.id, distance: Math.abs(i - wanted) })).sort((a, b) => a.distance - b.distance)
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
    const inRange = midi >= this.lowest - MAX_TRANSPOSE && midi <= this.highest + MAX_TRANSPOSE
    return inRange && Math.abs(best.sample.root - midi) > MAX_TRANSPOSE ? null : best.sample
  }

  dispose() {
    this.abort?.abort()
    this.abort = null
    this.loaded.clear()
  }

  private coversKeyboard() {
    const roots = [...new Set([...this.loaded.values()].flat().map((sample) => sample.root))]
    for (let midi = this.lowest; midi <= this.highest; midi++) {
      if (!roots.some((root) => Math.abs(root - midi) <= MAX_TRANSPOSE)) return false
    }
    return true
  }
  private report(status: BankStatus) {
    this.status = status
    this.onStatus(status)
  }
}
