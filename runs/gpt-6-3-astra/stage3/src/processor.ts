import { Engine, type Command } from './engine'
declare const sampleRate: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(id: string, processor: typeof StageProcessor): void
class StageProcessor extends AudioWorkletProcessor {
  private engine = new Engine(sampleRate)
  private running = true
  private buffers: Float32Array[] = []
  constructor() {
    super()
    this.port.onmessage = ({ data }: { data: Command }) => {
      this.engine.message(data)
      if (data.type === 'dispose') {
        this.running = false
        this.port.close()
      }
    }
  }
  process(_: unknown, outputs: Float32Array[][]) {
    for (let i = 0; i < 4; i++) this.buffers[i] = outputs[i][0]
    this.engine.render(this.buffers)
    return this.running
  }
}
registerProcessor('stage-voices', StageProcessor)
