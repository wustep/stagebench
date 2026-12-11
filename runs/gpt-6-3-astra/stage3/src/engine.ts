import { Manual } from './organ'
import { SynthLayer } from './synth'
import { defaults, type Patch } from './settings'

export type Command =
  | { type: 'configure'; patch: Patch }
  | { type: 'down'; id: number; note: number; velocity: number }
  | { type: 'up'; id: number; lift: boolean; fast: boolean }
  | { type: 'clear' | 'dispose' }
export class Engine {
  private p = defaults()
  manuals: Manual[]
  synths: SynthLayer[]
  constructor(rate: number) {
    this.manuals = [0, 1].map((i) => new Manual(i, rate))
    this.synths = [0, 1, 2].map((i) => new SynthLayer(i, rate))
  }
  message(command: Command) {
    switch (command.type) {
      case 'configure':
        this.p = command.patch
        this.manuals.forEach((a) => a.configure(this.p))
        this.synths.forEach((a) => a.configure(this.p))
        break
      case 'down':
        this.manuals.forEach((a) => a.down(this.p, command.id, command.note))
        this.synths.forEach((a) => a.down(this.p, command.id, command.note, command.velocity))
        break
      case 'up':
        this.manuals.forEach((a) => a.up(this.p, command.id, command.lift))
        this.synths.forEach((a) => a.up(this.p, command.id, command.lift, command.fast))
        break
      default:
        this.manuals.forEach((a) => (a.keys = []))
        this.synths.forEach((a) => {
          a.notes = []
          a.voices = []
          a.reset()
        })
    }
  }
  render(buffers: Float32Array[]) {
    for (const a of this.manuals) a.render(this.p, buffers[0])
    for (const a of this.synths) a.render(this.p, buffers[a.index + 1])
  }
}
