import type { ModelId } from '../state/models'
import { SampleBank, type BankStatus, type LoadedSample } from './sampleBank'
import { SETS, type BankLoader } from './sampleSets'

const WAITING: BankStatus = { kind: 'loading', loaded: 0, total: 0, playable: false }

/** One bank per piano model, loaded the first time the model is wanted and kept from then on. */
export class PianoLibrary {
  private readonly banks = new Map<ModelId, SampleBank>()
  private disposed = false

  constructor(private readonly loader: BankLoader, private readonly onChange: (id: ModelId, status: BankStatus) => void) {}

  /** Starts loading a model unless that already happened. */
  want(id: ModelId) {
    if (!this.disposed && !this.banks.has(id)) this.load(id)
  }
  /** Loads again after a failure. */
  retry(id: ModelId) {
    const { kind } = this.status(id)
    if (kind === 'error' || kind === 'degraded') void this.banks.get(id)!.load()
  }
  status(id: ModelId): BankStatus { return this.banks.get(id)?.getStatus() ?? WAITING }
  pick(id: ModelId, midi: number, velocity: number): LoadedSample | null { return this.banks.get(id)?.pick(midi, velocity) ?? null }

  dispose() {
    this.disposed = true
    for (const bank of this.banks.values()) bank.dispose()
    this.banks.clear()
  }
  private load(id: ModelId) {
    const bank = new SampleBank(this.loader, (status) => { if (!this.disposed) this.onChange(id, status) }, SETS[id])
    this.banks.set(id, bank)
    void bank.load()
  }
}
