/** Time as the engine sees it. Tests script it; the app uses the audio clock and `setTimeout`. */
export interface Clock {
  now(): number
  /** Runs `task` once, after at least `seconds`. Returns a cancel function. */
  later(seconds: number, task: () => void): () => void
}

/** Gives a parameter its first value, with an event for later ramps to start from. */
export function preset(param: AudioParam, value: number, at: number) {
  param.value = value
  param.setValueAtTime(value, at)
}
/** Click-free change: an exponential approach, about 95% there after three time constants. */
export const glide = (param: AudioParam, value: number, at: number, tau = 0.012) => void param.setTargetAtTime(value, at, tau)

export const dbToGain = (db: number) => 10 ** (db / 20)
/** Constant-power balance between dry and wet; exactly dry at 0 and exactly wet at 1. */
export const balance = (wet: number) => ({ dry: wet >= 1 ? 0 : Math.cos((wet * Math.PI) / 2), wet: wet <= 0 ? 0 : Math.sin((wet * Math.PI) / 2) })

const curves = new Map<string, Float32Array<ArrayBuffer>>()
/** A sampled transfer function over -1 to 1, computed once per name. */
export function curve(name: string, shape: (x: number) => number, points = 4097): Float32Array<ArrayBuffer> {
  let made = curves.get(name)
  if (!made) curves.set(name, made = Float32Array.from({ length: points }, (_, i) => shape((2 * i) / (points - 1) - 1)))
  return made
}

/**
 * Builds nodes and remembers them, so one call takes a whole piece of the graph down again. Everything
 * that makes or processes sound in the engine is created through a kit.
 */
export class Kit {
  private readonly nodes: AudioNode[] = []
  private readonly sources: AudioScheduledSourceNode[] = []
  constructor(readonly context: BaseAudioContext, readonly clock: Clock) {}

  add<T extends AudioNode>(node: T): T { this.nodes.push(node); return node }
  /** Stereo throughout, so a mono sample and a stereo one meet the same graph. */
  gain(value = 1): GainNode {
    const node = this.add(this.context.createGain())
    node.channelCount = 2
    node.channelCountMode = 'explicit'
    preset(node.gain, value, this.clock.now())
    return node
  }
  /** Sums left and right. */
  mono(value = 1): GainNode {
    const node = this.gain(value)
    node.channelCount = 1
    return node
  }
  filter(type: BiquadFilterType, frequency: number, q = 0, gainDb = 0): BiquadFilterNode {
    const node = this.add(this.context.createBiquadFilter())
    const at = this.clock.now()
    node.type = type
    preset(node.frequency, frequency, at)
    preset(node.Q, q, at)
    preset(node.gain, gainDb, at)
    preset(node.detune, 0, at)
    return node
  }
  delay(seconds: number, longest = 0.05): DelayNode {
    const node = this.add(this.context.createDelay(longest))
    preset(node.delayTime, seconds, this.clock.now())
    return node
  }
  pan(value = 0): StereoPannerNode {
    const node = this.add(this.context.createStereoPanner())
    preset(node.pan, value, this.clock.now())
    return node
  }
  shaper(shape: Float32Array<ArrayBuffer>): WaveShaperNode {
    const node = this.add(this.context.createWaveShaper())
    node.curve = shape
    return node
  }
  /** Sine whose starting phase can be chosen; `second` adds a second harmonic for lopsided sweeps. */
  lfo(hz: number, phase = 0, second = 0): OscillatorNode {
    const node = this.add(this.context.createOscillator())
    const at = this.clock.now()
    node.setPeriodicWave(this.context.createPeriodicWave(
      Float32Array.of(0, Math.sin(phase), second), Float32Array.of(0, Math.cos(phase), 0), { disableNormalization: true },
    ))
    preset(node.frequency, hz, at)
    return this.run(node)
  }
  run<T extends AudioScheduledSourceNode>(source: T): T {
    if (!this.nodes.includes(source)) this.nodes.push(source)
    this.sources.push(source)
    source.start(this.clock.now())
    return source
  }
  /** `source` scaled by `depth`, added to `param`. Returns the depth control. */
  modulate(source: AudioNode, param: AudioParam, depth: number): GainNode {
    const amount = this.mono(depth)
    source.connect(amount)
    amount.connect(param)
    return amount
  }
  dispose() {
    for (const source of this.sources) source.stop()
    for (const node of this.nodes) node.disconnect()
    this.nodes.length = 0
    this.sources.length = 0
  }
}

export const connect = (...chain: AudioNode[]) => { chain.reduce((from, to) => from.connect(to)) }

/** One running effect. `update` moves its parameters without clicks. */
export interface Processor<S> {
  readonly input: AudioNode
  readonly output: AudioNode
  update(settings: S): void
}
export type Build<S> = (kit: Kit, settings: S) => Processor<S>

/**
 * One position in a chain. Bypassed, it is a plain wire and holds no processor at all; switching on, off or
 * to another type crossfades and then takes the old processor down.
 */
export class Slot<S> {
  readonly input: GainNode
  readonly output: GainNode
  private readonly frame: Kit
  private readonly dry: GainNode
  private current: { key: string; processor: Processor<S>; fade: GainNode; kit: Kit } | null = null
  private readonly leaving = new Map<Kit, () => void>()

  constructor(private readonly context: BaseAudioContext, private readonly clock: Clock) {
    this.frame = new Kit(context, clock)
    this.input = this.frame.gain()
    this.dry = this.frame.gain()
    this.output = this.frame.gain()
    connect(this.input, this.dry, this.output)
  }

  /** @param key names the kind of processor wanted; null bypasses. */
  apply(key: string | null, build: Build<S>, settings: S) {
    if (key !== null && this.current?.key === key) return this.current.processor.update(settings)
    if (key === null && !this.current) return
    const at = this.clock.now()
    const old = this.current
    this.current = null
    if (old) {
      glide(old.fade.gain, 0, at)
      this.leaving.set(old.kit, this.clock.later(0.2, () => { this.leaving.delete(old.kit); old.kit.dispose() }))
    }
    glide(this.dry.gain, key === null ? 1 : 0, at)
    if (key === null) return
    const kit = new Kit(this.context, this.clock)
    const processor = build(kit, settings)
    const fade = kit.gain(0)
    glide(fade.gain, 1, at)
    this.input.connect(processor.input)
    connect(processor.output, fade, this.output)
    this.current = { key, processor, fade, kit }
  }
  /** Processors in existence, including any still fading out. */
  get size() { return this.leaving.size + (this.current ? 1 : 0) }

  dispose() {
    for (const [kit, cancel] of this.leaving) { cancel(); kit.dispose() }
    this.leaving.clear()
    this.current?.kit.dispose()
    this.current = null
    this.frame.dispose()
  }
}
