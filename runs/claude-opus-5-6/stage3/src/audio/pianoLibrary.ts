import { SampleBank, type BankStatus, type LoadedSample } from './sampleBank'
import { SETS, type BankLoader, type SoundId } from './sampleSets'

const WAITING: BankStatus = { kind: 'loading', loaded: 0, total: 0, playable: false }

/** One bank per piano model or pipe rank, loaded the first time it is wanted and kept from then on. */
export class PianoLibrary {
  private readonly banks = new Map<SoundId, SampleBank>()
  private disposed = false

  constructor(private readonly loader: BankLoader, private readonly onChange: (id: SoundId, status: BankStatus) => void) {}

  /** Starts loading a sound unless that already happened. */
  want(id: SoundId) {
    if (!this.disposed && !this.banks.has(id)) this.load(id)
  }
  /** Loads again after a failure. */
  retry(id: SoundId) {
    const { kind } = this.status(id)
    if (kind === 'error' || kind === 'degraded') void this.banks.get(id)!.load()
  }
  status(id: SoundId): BankStatus { return this.banks.get(id)?.getStatus() ?? WAITING }
  pick(id: SoundId, midi: number, velocity: number): LoadedSample | null { return this.banks.get(id)?.pick(midi, velocity) ?? null }

  dispose() {
    this.disposed = true
    for (const bank of this.banks.values()) bank.dispose()
    this.banks.clear()
  }
  private load(id: SoundId) {
    const bank = new SampleBank(this.loader, (status) => { if (!this.disposed) this.onChange(id, status) }, SETS[id])
    this.banks.set(id, bank)
    void bank.load()
  }
}
