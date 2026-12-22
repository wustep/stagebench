import { Kit, connect, glide, type Clock } from './graph'

/** Partials of a held string that others can set ringing, and how strongly each answers. */
const PARTIALS = [[1, 0.5], [2, 0.42], [3, 0.3], [4, 0.2]] as const
/** Held strings that resonate at once. More would be inaudible under the notes themselves. */
const MAX_STRINGS = 16

const cache = new Map<number, [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]>()
/** Impulse response of a piano with every damper raised: all the open strings ringing on after a knock. */
function openStrings(rate: number) {
  let sides = cache.get(rate)
  if (sides) return sides
  const length = Math.round(rate * 2.2)
  sides = [new Float32Array(length), new Float32Array(length)]
  for (const [side, out] of sides.entries()) {
    for (let midi = 28; midi <= 96; midi += 1) {
      const hz = 440 * 2 ** ((midi - 69) / 12)
      const w = (2 * Math.PI * hz) / rate
      const decay = Math.exp(-1 / (0.5 * 2 ** ((60 - midi) / 36) * rate))
      const [a, b] = [2 * Math.cos(w) * decay, decay * decay]
      const phase = midi * 2.399 + side * (1.1 + midi * 0.7)
      let previous = Math.sin(phase - w) / decay
      let current = Math.sin(phase)
      for (let i = 0; i < length; i++) {
        out[i]! += current
        const next = a * current - b * previous
        previous = current
        current = next
      }
    }
    const scale = 1 / Math.sqrt(out.reduce((sum, value) => sum + value * value, 0))
    for (let i = 0; i < length; i++) out[i]! *= scale * Math.min(1, (length - i) / (rate * 0.2))
  }
  cache.set(rate, sides)
  return sides
}

/**
 * String Res. While notes are held, narrow filters tuned to the partials of each held string listen to all
 * the *other* notes of the layer, so only related notes make it ring. With the pedal down every string is
 * free, and the whole layer sounds into the open strings.
 */
export class Resonance {
  private readonly frame: Kit
  private readonly output: GainNode
  private readonly strings = new Set<Kit>()
  private pedal: { gateIn: GainNode; gateOut: GainNode } | null = null

  constructor(private readonly context: BaseAudioContext, private readonly clock: Clock, private readonly bus: AudioNode, destination: AudioNode) {
    this.frame = new Kit(context, clock)
    this.output = this.frame.gain()
    this.output.connect(destination)
  }

  /** Adds the free string of a note that is being held. The returned functions damp it and take it away. */
  string(midi: number, own: AudioNode): { damp(tau: number): void; dispose(): void } | null {
    if (this.strings.size >= MAX_STRINGS) return null
    const kit = new Kit(this.context, this.clock)
    const [others, self, damper] = [kit.gain(), kit.gain(-1), kit.gain()]
    this.bus.connect(others)
    connect(own, self, others)
    const base = 440 * 2 ** ((midi - 69) / 12)
    for (const [partial, level] of PARTIALS) {
      const hz = base * partial
      if (hz > 6000) continue
      connect(others, kit.filter('bandpass', hz, (Math.PI * hz * 1.4) / 6.91), kit.gain(level), damper)
    }
    damper.connect(this.output)
    this.strings.add(kit)
    return {
      damp: (tau) => glide(damper.gain, 0, this.clock.now(), tau),
      dispose: () => {
        if (!this.strings.delete(kit)) return
        // Only this string's own links are cut; the note and the bus live on.
        this.bus.disconnect(others)
        kit.dispose()
      },
    }
  }

  setPedal(down: boolean) {
    if (!this.pedal) {
      if (!down) return
      const room = this.frame.add(this.context.createConvolver())
      const sides = openStrings(this.context.sampleRate)
      const buffer = this.context.createBuffer(2, sides[0].length, this.context.sampleRate)
      sides.forEach((side, i) => buffer.copyToChannel(side, i))
      room.normalize = false
      room.buffer = buffer
      this.pedal = { gateIn: this.frame.gain(0), gateOut: this.frame.gain(0) }
      connect(this.bus, this.pedal.gateIn, room, this.pedal.gateOut, this.output)
    }
    const at = this.clock.now()
    glide(this.pedal.gateIn.gain, down ? 1 : 0, at, 0.03)
    glide(this.pedal.gateOut.gain, down ? 0.02 : 0, at, down ? 0.03 : 0.09)
  }

  dispose() {
    for (const kit of this.strings) kit.dispose()
    this.strings.clear()
    this.frame.dispose()
  }
}
