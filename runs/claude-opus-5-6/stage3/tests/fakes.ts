import { vi } from 'vitest'
import type { Environment } from '../src/environment'
import type { ProgramStorage } from '../src/state/storage'

/** A Web Audio stand-in that records connections and only advances when told to. */
export class FakeNode {
  readonly outputs = new Set<FakeNode>()
  onended: (() => void) | null = null
  startedAt: number | null = null
  stopAt = Infinity
  buffer: unknown = null
  curve: Float32Array | null = null
  type = ''
  channelCount = 2
  channelCountMode = 'max'
  normalize = true
  loop = false
  readonly gain = param(1)
  readonly offset = param(1)
  readonly frequency = param(440)
  readonly playbackRate = param(1)
  readonly detune = param(0)
  readonly Q = param(1)
  readonly pan = param(0)
  readonly delayTime = param(0)
  readonly threshold = param(-24)
  readonly knee = param(30)
  readonly ratio = param(12)
  readonly attack = param(0.003)
  readonly release = param(0.25)
  constructor(readonly context: FakeContext, readonly kind: string) { context.nodes.push(this) }
  connect(target: FakeNode) { this.outputs.add(target); return target }
  disconnect(target?: FakeNode) { if (target) this.outputs.delete(target); else this.outputs.clear() }
  setPeriodicWave() {}
  start(at = 0) { this.startedAt = at }
  stop(at = 0) { this.stopAt = at }
}
const param = (value: number) => ({
  value, targets: [] as Array<{ target: number; at: number; tau: number }>,
  setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {},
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
  createConstantSource() { return new FakeNode(this, 'constant') }
  createOscillator() { return new FakeNode(this, 'oscillator') }
  createBufferSource() { return new FakeNode(this, 'sample') }
  createPeriodicWave() { return {} }
  createDelay() { return new FakeNode(this, 'delay') }
  createConvolver() { return new FakeNode(this, 'convolver') }
  createStereoPanner() { return new FakeNode(this, 'panner') }
  createChannelSplitter() { return new FakeNode(this, 'splitter') }
  createChannelMerger() { return new FakeNode(this, 'merger') }
  createDynamicsCompressor() { return new FakeNode(this, 'compressor') }
  createBuffer() { return { copyToChannel() {} } }
  readonly sampleRate = 8000
  async resume() { this.state = 'running'; this.onstatechange?.() }
  async close() { this.state = 'closed' }
  /** Moves the clock, ending every source whose stop time has passed. */
  advance(seconds: number) {
    this.currentTime += seconds
    for (const node of this.nodes) if (node.startedAt !== null && node.stopAt <= this.currentTime) node.onended?.()
  }
  sources() { return this.nodes.filter((node) => node.startedAt !== null) }
  /** Nodes still wired to something: only the standing graph when idle. */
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

/** Programs kept in memory. Hand the same one to two apps to see what survives a reload. */
export function fakeStorage(entries = new Map<string, string>()) {
  return { entries, read: (key: string) => entries.get(key) ?? null, write: (key: string, value: string) => void entries.set(key, value) }
}

export function fakeEnvironment(options: { midi?: FakeMidi | 'denied' | null; assets?: 'ok' | 'fail' | 'pending' | ((path: string) => boolean); audio?: boolean; storage?: ProgramStorage } = {}) {
  const context = new FakeContext()
  const createContext = vi.fn(() => (options.audio === false ? null : (context as unknown as AudioContext)))
  const assets = options.assets ?? 'ok'
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const environment: Environment = {
    window, document, createContext, storage: options.storage ?? null,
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
    makeBuffer: () => ({ duration: 5 }) as AudioBuffer,
  }
  return { environment, context, createContext, finishLoading: release }
}
