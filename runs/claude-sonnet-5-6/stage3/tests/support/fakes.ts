/** Deterministic stand-ins for the audio, MIDI and fetch boundaries. */
import type { SampleZone } from '../../src/audio/types'
import type { MidiAccessLike, MidiInputLike } from '../../src/input/midi'
import type { StageDeps } from '../../src/instrument/controller'

export class FakeParam {
  events: { type: string; value: number; time: number }[] = []
  value: number
  constructor(value = 0) {
    this.value = value
  }
  setValueAtTime(value: number, time: number) {
    this.events.push({ type: 'set', value, time })
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.events.push({ type: 'ramp', value, time })
  }
  setTargetAtTime(value: number, time: number) {
    this.events.push({ type: 'target', value, time })
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.events.push({ type: 'ramp', value, time })
  }
  cancelScheduledValues(time: number) {
    this.events.push({ type: 'cancel', value: 0, time })
  }
}

export class FakeNode {
  outputs = new Set<FakeNode>()
  gain = new FakeParam(1)
  frequency = new FakeParam(440)
  Q = new FakeParam(1)
  playbackRate = new FakeParam(1)
  offset = new FakeParam(1)
  detune = new FakeParam(0)
  pan = new FakeParam(0)
  delayTime = new FakeParam(0)
  threshold = new FakeParam(-24)
  ratio = new FakeParam(12)
  knee = new FakeParam(30)
  attack = new FakeParam(0.003)
  release = new FakeParam(0.25)
  normalize = true
  loop = false
  loopStart = 0
  loopEnd = 0
  setPeriodicWave() {}
  buffer: unknown = null
  curve: Float32Array | null = null
  type = ''
  onended: (() => void) | null = null
  startedAt: number | null = null
  stoppedAt: number | null = null
  readonly kind: string
  constructor(kind: string) {
    this.kind = kind
  }
  connect(node: FakeNode) {
    this.outputs.add(node)
  }
  disconnect(node?: FakeNode) {
    if (node) this.outputs.delete(node)
    else this.outputs.clear()
  }
  start(time = 0) {
    this.startedAt = time
  }
  stop(time = 0) {
    this.stoppedAt = time
  }
}

export class FakeAudioContext {
  currentTime = 0
  state: 'suspended' | 'running' | 'closed' = 'suspended'
  destination = new FakeNode('destination')
  nodes: FakeNode[] = []
  private stateListeners = new Set<() => void>()

  private make(kind: string) {
    const node = new FakeNode(kind)
    this.nodes.push(node)
    return node
  }
  createGain = () => this.make('gain')
  createWaveShaper = () => this.make('shaper')
  createBiquadFilter = () => this.make('filter')
  createBufferSource = () => this.make('source')
  createOscillator = () => this.make('oscillator')
  createStereoPanner = () => this.make('panner')
  createDelay = () => this.make('delay')
  createDynamicsCompressor = () => this.make('compressor')
  createConvolver = () => this.make('convolver')
  createChannelMerger = () => this.make('merger')
  createConstantSource = () => this.make('constant')
  createPeriodicWave = () => ({})
  sampleRate = 8000
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length))
    return { duration: length / sampleRate, numberOfChannels: channels, getChannelData: (i: number) => data[i]! }
  }
  decodeAudioData = async (data: ArrayBuffer) => ({ duration: 2, byteLength: data.byteLength })
  addEventListener = (_: string, listener: () => void) => this.stateListeners.add(listener)
  removeEventListener = (_: string, listener: () => void) => this.stateListeners.delete(listener)
  async resume() {
    this.state = 'running'
    for (const listener of this.stateListeners) listener()
  }
  async close() {
    this.state = 'closed'
  }

  sources() {
    return this.nodes.filter((n) => n.kind === 'source' || n.kind === 'oscillator' || n.kind === 'constant')
  }
  /** Sources started and not yet told to stop (effect LFOs included). */
  sounding() {
    return this.sources().filter((n) => n.stoppedAt === null)
  }
  /** Nodes still wired to something (the two-node master bus included). */
  connected() {
    return this.nodes.filter((n) => n.outputs.size > 0)
  }
  /** Run time forward and fire `onended` for everything due to stop. */
  advance(seconds: number) {
    this.currentTime += seconds
    for (const source of this.sources()) {
      if (source.stoppedAt === null || source.stoppedAt > this.currentTime) continue
      const ended = source.onended
      source.onended = null
      ended?.()
    }
  }
}

export class FakeMidiInput implements MidiInputLike {
  state = 'connected'
  onmidimessage: MidiInputLike['onmidimessage'] = null
  readonly id: string
  readonly name: string
  constructor(id = 'in-1', name = 'Test keys') {
    this.id = id
    this.name = name
  }
  send(...data: number[]) {
    this.onmidimessage?.({ data: new Uint8Array(data) })
  }
}

export class FakeMidiAccess implements MidiAccessLike {
  inputs: Map<string, FakeMidiInput>
  onstatechange: (() => void) | null = null
  constructor(...inputs: FakeMidiInput[]) {
    this.inputs = new Map(inputs.map((i) => [i.id, i]))
  }
  plug(input: FakeMidiInput) {
    input.state = 'connected'
    this.inputs.set(input.id, input)
    this.onstatechange?.()
  }
  unplug(input: FakeMidiInput) {
    input.state = 'disconnected'
    this.onstatechange?.()
  }
}

export const TEST_ZONES: SampleZone[] = [48, 60, 72].flatMap((root) =>
  [3, 7, 10, 13].map((layer) => ({ root, layer, url: `z/${root}-${layer}`, rmsDb: -12, cents: 0 })),
)

const zones = (id: string, ...roots: number[]): SampleZone[] =>
  roots.map((root) => ({ root, layer: 8, url: `${id}/${root}`, rmsDb: -12, cents: 0 }))

/** A tiny stand-in library: 18 primary recordings, plus the two load-on-demand sets. */
export const TEST_LIBRARY: Record<string, SampleZone[]> = {
  grand: TEST_ZONES,
  upright: zones('u', 48, 60, 72),
  rhodes: zones('r', 48, 60, 72),
  wurlitzer: zones('w', 60),
  cp80: zones('c', 60),
}

export function fakeDeps(overrides: Partial<StageDeps> = {}) {
  const context = new FakeAudioContext()
  const input = new FakeMidiInput()
  const access = new FakeMidiAccess(input)
  const deps: StageDeps = {
    window,
    zones: TEST_LIBRARY,
    createContext: () => context as unknown as BaseAudioContext,
    fetchSample: async () => new ArrayBuffer(8),
    requestMidi: async () => access,
    ...overrides,
  }
  return { deps, context, input, access }
}
