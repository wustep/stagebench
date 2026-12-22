/**
 * An attack, decay, release envelope that knows its own value at any time. Web Audio cannot tell a script
 * what a parameter will be at a scheduled moment, and retriggering or releasing without a click needs that.
 */
export class Contour {
  private released: { at: number; from: number; tau: number } | null = null
  private readonly attack: number

  /**
   * @param from level it sets out from; picking up part way shortens the attack by as much
   * @param decay seconds to fall away once the top is reached; Infinity stays there
   */
  constructor(private readonly at: number, attack: number, private readonly decay: number, private readonly peak = 1, private readonly from = 0) {
    this.attack = Math.max(0.0008, attack * Math.max(0, 1 - from / peak))
  }

  valueAt(time: number): number {
    if (this.released && time >= this.released.at) return this.released.from * Math.exp(-(time - this.released.at) / this.released.tau)
    if (time <= this.at) return this.from
    const top = this.at + this.attack
    if (time < top) return this.from + ((this.peak - this.from) * (time - this.at)) / this.attack
    return this.decay === Infinity ? this.peak : this.peak * Math.exp(-(time - top) / this.fall)
  }
  private get fall() { return this.decay / 4 }

  /** Schedules everything from `time` on, replacing what was there. */
  write(param: AudioParam, time: number) {
    const now = Math.max(time, this.at)
    param.cancelScheduledValues(now)
    param.setValueAtTime(this.valueAt(now), now)
    if (this.released) return void param.setTargetAtTime(0, now, this.released.tau)
    const top = this.at + this.attack
    if (now < top) param.linearRampToValueAtTime(this.peak, top)
    if (this.decay !== Infinity) param.setTargetAtTime(0, Math.max(now, top), this.fall)
  }
  /** Falls to nothing within about `seconds` from `at` on. Returns when it is over. */
  release(param: AudioParam, at: number, seconds: number) {
    const tau = Math.max(0.0015, seconds / 5)
    this.released = { at, from: this.valueAt(at), tau }
    param.cancelScheduledValues(at)
    param.setValueAtTime(this.released.from, at)
    param.setTargetAtTime(0, at, tau)
    return at + tau * 9
  }
  /** The same course, going its own way from here on. */
  copy(): Contour { return Object.assign(Object.create(Contour.prototype) as Contour, this) }
  get isReleased() { return this.released !== null }
}
