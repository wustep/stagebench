/** A running beat: which quarter note it is at any time, unbroken when the tempo changes. */
export class TempoClock {
  private time = 0
  private beat = 0
  constructor(private bpm: number, at = 0) { this.time = at }

  setTempo(bpm: number, at: number) {
    if (bpm === this.bpm) return
    this.beat = this.beatAt(at)
    this.time = at
    this.bpm = bpm
  }
  /** Makes `at` the first beat. */
  restart(at: number) {
    this.beat = 0
    this.time = at
  }
  beatAt(time: number) { return this.beat + ((time - this.time) * this.bpm) / 60 }
  timeOf(beat: number) { return this.time + ((beat - this.beat) * 60) / this.bpm }
}

/** Small repeatable random numbers, so a random arpeggio or key click is the same every time. */
export function randomFrom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
