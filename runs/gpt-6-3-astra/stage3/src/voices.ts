import moduleURL from './processor.ts?worker&url'
import type { Command } from './engine'
import type { Mixer } from './mixer'

// Four mono sends. The manuals are summed after their individual level ramps.
export class Voices {
  private node?: AudioWorkletNode
  private pending: Command[] = []
  private closed = false
  constructor(ctx: AudioContext, mixer: Mixer, status: (ok: boolean) => void) {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') {
      this.closed = true
      status(false)
      return
    }
    void ctx.audioWorklet
      .addModule(moduleURL)
      .then(() => {
        if (this.closed) return
        const node = (this.node = new AudioWorkletNode(ctx, 'stage-voices', {
          numberOfInputs: 0,
          numberOfOutputs: 4,
          outputChannelCount: [1, 1, 1, 1],
        }))
        node.onprocessorerror = () => status(false)
        for (let i = 0; i < 4; i++) node.connect(mixer.inputs[i + 2], i)
        for (const command of this.pending) this.send(command)
        this.pending = []
        status(true)
      })
      .catch(() => {
        if (!this.closed) {
          this.close()
          status(false)
        }
      })
  }
  send(command: Command) {
    if (this.closed) return
    if (this.node) this.node.port.postMessage(command)
    else this.pending.push(command)
  }
  close() {
    this.send({ type: 'dispose' })
    this.closed = true
    this.pending = []
    if (this.node) {
      this.node.onprocessorerror = null
      this.node.port.close()
      this.node.disconnect()
    }
  }
}
