import { Rack, Rotary, smooth } from './effects'
import { buses, activeBus, type Patch } from './settings'
// The master is the only node group with access to the hardware output.
export class Mixer {
  readonly inputs: GainNode[]
  readonly levels: GainNode[]
  private rotor: Rotary
  private racks: Rack[]
  private master: GainNode
  private ceiling: WaveShaperNode

  constructor(readonly ctx: BaseAudioContext) {
    this.master = ctx.createGain()
    this.master.gain.value = 0.49 * 0.94
    this.ceiling = ctx.createWaveShaper()
    this.ceiling.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = i / 2048 - 1
      return Math.abs(x) < 0.65 ? x : Math.sign(x) * (0.65 + 0.29 * Math.tanh((Math.abs(x) - 0.65) / 0.29))
    })
    this.master.connect(this.ceiling).connect(ctx.destination)
    this.levels = [0.96, 0.53, 1, 0.82, 0.58, 0.7].map((value) => {
      const level = ctx.createGain()
      level.gain.value = value
      level.connect(this.master)
      return level
    })
    this.inputs = buses.map(() => ctx.createGain())
    this.rotor = new Rotary(ctx)
    this.racks = buses.map((i) => new Rack(ctx, i, this.inputs[i], this.levels[i], this.rotor))
  }

  configure(p: Patch, at: number) {
    this.rotor.update(p)
    if (!this.idle) this.racks.forEach((r) => r.update(p))
    smooth(this.master.gain, (0.49 * p.master) / 100, at)
    for (const i of buses) {
      const level = i === 2 ? 100 : i >= 3 ? p.synth.parts[i - 3].level : p.parts[i].level
      smooth(this.levels[i].gain, activeBus(p, i) ? level / 100 : 0, at)
    }
  }
  private idle = false

  // Drop feedback and convolution tails on panic. Re-arm only on the next
  // attack so the dying voices cannot seed another repeat after blur.
  reset(p: Patch) {
    this.idle = true
    this.racks.forEach((r) => r.update(p, true))
  }

  start(p: Patch) {
    if (!this.idle) return
    this.idle = false
    this.racks.forEach((r) => r.update(p))
  }

  dispose() {
    this.racks.forEach((r) => r.dispose())
    this.rotor.dispose()
    for (const node of [...this.inputs, ...this.levels, this.master, this.ceiling]) node.disconnect()
  }
}
