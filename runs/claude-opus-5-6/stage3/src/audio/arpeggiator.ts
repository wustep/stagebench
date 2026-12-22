import { ARP_DIVISIONS, arpBpm, rangeSemitones, type Direction, type SynthLayer } from '../state/synth'
import { divisionAt } from '../state/sound'
import { TempoClock, randomFrom } from './tempo'

export interface ArpNote { midi: number; velocity: number; gain: number }
type ArpSettings = SynthLayer['arp']

/** Every note the range reaches, low to high: the played ones and their copies in the octaves above. */
export function reach(notes: readonly ArpNote[], range: number): ArpNote[] {
  const sorted = [...notes].sort((a, b) => a.midi - b.midi)
  const semitones = rangeSemitones(range)
  const limit = (sorted.at(-1)?.midi ?? 0) + semitones
  const all = new Map(sorted.map((note) => [note.midi, note]))
  for (let octave = 1; octave <= Math.ceil(semitones / 12); octave++) {
    for (const note of sorted) {
      const midi = note.midi + 12 * octave
      if (midi <= limit && midi <= 127 && !all.has(midi)) all.set(midi, { ...note, midi })
    }
  }
  return [...all.values()].sort((a, b) => a.midi - b.midi)
}

/** Position within `length` places at a step, by direction. Up/Down plays its ends once. */
export function placeAt(step: number, length: number, direction: Direction, random: () => number): number {
  if (length <= 1) return 0
  switch (direction) {
    case 'Up': return step % length
    case 'Down': return length - 1 - (step % length)
    case 'Up/Down': { const at = step % (2 * length - 2); return at < length ? at : 2 * length - 2 - at }
    case 'Random': return Math.floor(random() * length)
  }
}

/** The notes of one step: one of them in Arp mode, the chord or an inversion of it in Poly mode. */
export function notesAt(step: number, notes: readonly ArpNote[], { mode, range, direction }: ArpSettings, random: () => number): ArpNote[] {
  if (notes.length === 0) return []
  const all = reach(notes, range)
  if (mode !== 'Poly') return [all[placeAt(step, all.length, direction, random)]!]
  const at = placeAt(step, all.length - notes.length + 1, direction, random)
  return all.slice(at, at + notes.length)
}

/**
 * When steps happen. Follows the Master Clock when synced, else a clock of its own that plays eighth notes.
 * It owns no timer: `advance` hands out every step up to a time, so live playing and offline rendering run
 * the very same code.
 */
export class StepClock {
  private readonly own: TempoClock
  private next: number | null = null
  private step = 0
  private random = randomFrom(1)
  private grid = 0

  constructor(private readonly master: TempoClock) { this.own = new TempoClock(120) }

  private clock({ sync }: ArpSettings) { return sync ? this.master : this.own }
  static quarters({ sync, rate }: ArpSettings) { return sync ? divisionAt(ARP_DIVISIONS, rate)[1] : 0.5 }

  /** Starts over with a step at `at`, or on the next line of the grid when `free` is false. */
  restart(arp: ArpSettings, at: number, now: boolean) {
    this.step = 0
    this.random = randomFrom(1)
    this.own.setTempo(arpBpm(arp.rate), at)
    this.grid = StepClock.quarters(arp)
    const beat = this.clock(arp).beatAt(at)
    this.next = now ? beat : Math.ceil(beat / this.grid - 1e-6) * this.grid
  }
  stop() { this.next = null }
  get running() { return this.next !== null }

  /** Calls `play` for each step before `until`. Steps that `from` has already passed are skipped. */
  advance(arp: ArpSettings, from: number, until: number, play: (at: number, seconds: number, step: number, random: () => number) => void) {
    if (this.next === null) return
    this.own.setTempo(arpBpm(arp.rate), from)
    const clock = this.clock(arp)
    const quarters = StepClock.quarters(arp)
    if (quarters !== this.grid) {
      // A new note value: go on from the next place on its own grid.
      this.grid = quarters
      this.next = Math.ceil(clock.beatAt(from) / quarters - 1e-6) * quarters
    }
    // After a pause of the page, or a switch between clocks, continue at the present.
    if (Math.abs(clock.timeOf(this.next) - from) > 4 * (clock.timeOf(quarters) - clock.timeOf(0)) + 0.5) this.next = Math.ceil(clock.beatAt(from) / quarters - 1e-6) * quarters
    for (let at = clock.timeOf(this.next); at < until; at = clock.timeOf(this.next)) {
      if (at >= from - 0.02) play(Math.max(at, from), clock.timeOf(quarters) - clock.timeOf(0), this.step, this.random)
      this.step++
      this.next += quarters
    }
  }
}
