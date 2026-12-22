import { vi } from 'vitest'
import type { Environment } from '../src/environment'

/** A Web Audio stand-in that records connections and only advances when told to. */
export class FakeNode {
  readonly outputs = new Set<FakeNode>()
  onended: (() => void) | null = null
  startedAt: number | null = null
  stopAt = Infinity
  buffer: unknown = null
  curve: Float32Array | null = null
  type = ''
  readonly gain = param(1)
  readonly frequency = param(440)
  readonly playbackRate = param(1)
  constructor(readonly context: FakeContext, readonly kind: string) { context.nodes.push(this) }
  connect(target: FakeNode) { this.outputs.add(target); return target }
  disconnect() { this.outputs.clear() }
  setPeriodicWave() {}
  start(at = 0) { this.startedAt = at }
  stop(at = 0) { this.stopAt = at }
}
const param = (value: number) => ({
  value, targets: [] as Array<{ target: number; at: number; tau: number }>,
  setValueAtTime() {}, linearRampToValueAtTime() {},
  setTargetAtTime(target: number, at: number, tau: number) { this.targets.push({ target, at, tau }) },
})

export class FakeContext {
  currentTime = 0
  state: 'running' | 'suspended' | 'closed' = 'suspended'
  onstatechange: (() => void) | null = null
  readonly nodes: FakeNode[] = []
  readonly destination = new FakeNode(this, 'destination')
  createGain() { return new FakeNode(this, 'gain') }
  createWaveShaper() { return new FakeNode(this, 'shaper') }
  createBiquadFilter() { return new FakeNode(this, 'filter') }
  createOscillator() { return new FakeNode(this, 'oscillator') }
  createBufferSource() { return new FakeNode(this, 'sample') }
  createPeriodicWave() { return {} }
  async resume() { this.state = 'running'; this.onstatechange?.() }
  async close() { this.state = 'closed' }
  /** Moves the clock, ending every source whose stop time has passed. */
  advance(seconds: number) {
    this.currentTime += seconds
    for (const node of this.nodes) if (node.startedAt !== null && node.stopAt <= this.currentTime) node.onended?.()
  }
  sources() { return this.nodes.filter((node) => node.startedAt !== null) }
  /** Nodes still wired to something: the three master nodes when idle. */
  connected() { return this.nodes.filter((node) => node.outputs.size > 0).length }
}

export class FakePort {
  state = 'connected'
  onmidimessage: ((event: { data: Uint8Array }) => void) | null = null
  constructor(readonly id: string, readonly name: string) {}
  send(...data: number[]) { this.onmidimessage?.({ data: Uint8Array.from(data) }) }
}
export class FakeMidi {
  readonly inputs = new Map<string, FakePort>()
  onstatechange: (() => void) | null = null
  plug(port: FakePort) { port.state = 'connected'; this.inputs.set(port.id, port); this.onstatechange?.() }
  unplug(port: FakePort) { port.state = 'disconnected'; this.onstatechange?.() }
}

export function fakeEnvironment(options: { midi?: FakeMidi | 'denied' | null; assets?: 'ok' | 'fail' | 'pending' | ((path: string) => boolean); audio?: boolean } = {}) {
  const context = new FakeContext()
  const createContext = vi.fn(() => (options.audio === false ? null : (context as unknown as AudioContext)))
  const assets = options.assets ?? 'ok'
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const environment: Environment = {
    window, document, createContext,
    requestMidi: options.midi === null ? null : async () => {
      if (options.midi === 'denied') throw new DOMException('denied', 'NotAllowedError')
      return (options.midi ?? new FakeMidi()) as unknown as MIDIAccess
    },
    async fetchAsset(path) {
      if (assets === 'pending') await gate
      if (assets === 'fail' || (typeof assets === 'function' && !assets(path))) throw new Error(`${path}: HTTP 404`)
      return new ArrayBuffer(8)
    },
    decode: async () => ({ duration: 5 }) as AudioBuffer,
  }
  return { environment, context, createContext, finishLoading: release }
}
