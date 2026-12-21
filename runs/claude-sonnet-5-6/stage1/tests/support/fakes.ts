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
  disconnect() {
    this.outputs.clear()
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
    return this.nodes.filter((n) => n.kind === 'source' || n.kind === 'oscillator')
  }
  /** Sources started and not yet told to stop. */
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

export function fakeDeps(overrides: Partial<StageDeps> = {}) {
  const context = new FakeAudioContext()
  const input = new FakeMidiInput()
  const access = new FakeMidiAccess(input)
  const deps: StageDeps = {
    window,
    zones: TEST_ZONES,
    createContext: () => context as unknown as BaseAudioContext,
    fetchSample: async () => new ArrayBuffer(8),
    requestMidi: async () => access,
    ...overrides,
  }
  return { deps, context, input, access }
}
