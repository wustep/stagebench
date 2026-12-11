export interface Voice {
  lift?(): void
  release(fast: boolean): void
}
export interface Sound {
  play(note: number, velocity: number, end: () => void): Voice
  pedal?(down: boolean): void
  silence(): void
}
export interface Timer {
  after(ms: number, fn: () => void): () => void
}
const clock: Timer = {
  after(ms, fn) {
    const timer = setTimeout(fn, ms)
    return () => clearTimeout(timer)
  },
}
type Strike = { key: string; midi: number; voice: Voice; held: boolean }
export type Snapshot = { active: Set<number>; pedal: boolean }
export class Notes {
  private voices = new Set<Strike>()
  private pedals = new Set<string>()
  private taps = new Map<string, () => void>()
  private seq = 0
  constructor(
    private sound: Sound,
    private update: (s: Snapshot) => void,
    readonly limit = 32,
    private timer = clock,
  ) {}
  get count() {
    return this.voices.size
  }
  private changed() {
    this.update({
      active: new Set([...this.voices].filter((s) => s.held).map((s) => s.midi)),
      pedal: !!this.pedals.size,
    })
  }
  private stop(s: Strike, fast = false) {
    this.voices.delete(s)
    s.voice.release(fast)
  }
  down(key: string, midi: number, velocity: number) {
    if (velocity <= 0) {
      this.up(key)
      return
    }
    if (midi < 0 || midi > 127) return
    this.up(key)
    if (this.count >= this.limit) {
      const all = [...this.voices]
      this.stop(all.find((s) => !s.held) ?? all[0], true)
    }
    const strike: Strike = {
      key,
      midi,
      held: true,
      voice: this.sound.play(midi, Math.min(127, velocity), () => {
        if (this.voices.delete(strike)) this.changed()
      }),
    }
    this.voices.add(strike)
    this.changed()
  }
  up(key: string) {
    for (const s of this.voices) {
      if (s.key !== key || !s.held) continue
      s.held = false
      if (!this.pedals.size) this.stop(s)
      else s.voice.lift?.()
      this.changed()
    }
  }
  tap(midi: number) {
    const key = 'tap-' + this.seq++
    this.down(key, midi, 96)
    this.taps.set(
      key,
      this.timer.after(200, () => {
        this.up(key)
        this.taps.delete(key)
      }),
    )
  }
  pedal(key: string, down: boolean) {
    if (down) this.pedals.add(key)
    else this.pedals.delete(key)
    this.sound.pedal?.(!!this.pedals.size)
    if (!this.pedals.size) for (const s of this.voices) if (!s.held) this.stop(s)
    this.changed()
  }
  togglePedal() {
    this.pedal('latch', !this.pedals.has('latch'))
  }
  clear() {
    this.taps.forEach((cancel) => cancel())
    this.taps.clear()
    this.pedals.clear()
    this.sound.pedal?.(false)
    this.voices.clear()
    this.sound.silence()
    this.changed()
  }
}
