/** Building blocks shared by the effect units, and the click-free slot. */

export interface Processor {
  input: AudioNode
  output: AudioNode
  /** Follow the panel; `now` false means values may be set without a ramp. */
  update(...args: never[]): void
  dispose(): void
}

export type Schedule = (run: () => void, ms: number) => void

const RAMP = 0.012

const targets = new WeakMap<AudioParam, number>()

/** Moves a parameter without clicking; repeat calls with one value are free. */
export function ramp(context: BaseAudioContext, param: AudioParam, value: number, tau = RAMP) {
  if (targets.get(param) === value) return
  targets.set(param, value)
  if (context.state === 'running') param.setTargetAtTime(value, context.currentTime, tau)
  else {
    // Nothing is sounding yet, so there is nothing to click.
    param.value = value
    param.setValueAtTime(value, context.currentTime)
  }
}

/** Creates nodes and remembers them, so one call releases a whole effect. */
export function rack(context: BaseAudioContext) {
  const nodes: AudioNode[] = []
  const oscillators: OscillatorNode[] = []
  const keep = <T extends AudioNode>(node: T) => {
    nodes.push(node)
    return node
  }
  return {
    context,
    keep,
    gain(value = 1) {
      const node = keep(context.createGain())
      node.gain.value = value
      return node
    },
    filter(type: BiquadFilterType, frequency: number, q?: number, gain?: number) {
      const node = keep(context.createBiquadFilter())
      node.type = type
      node.frequency.value = frequency
      if (q !== undefined) node.Q.value = q
      if (gain !== undefined) node.gain.value = gain
      return node
    },
    delay(seconds: number, max = 1) {
      const node = keep(context.createDelay(max))
      node.delayTime.value = seconds
      return node
    },
    shaper(curve: Float32Array<ArrayBuffer>) {
      const node = keep(context.createWaveShaper())
      node.curve = curve
      return node
    },
    panner(pan = 0) {
      const node = keep(context.createStereoPanner())
      node.pan.value = pan
      return node
    },
    /** A running oscillator, optionally starting `phase` turns into its cycle. */
    lfo(frequency: number, type: OscillatorType = 'sine', phase = 0) {
      const node = keep(context.createOscillator())
      if (phase) {
        const angle = phase * 2 * Math.PI
        node.setPeriodicWave(
          context.createPeriodicWave(new Float32Array([0, Math.sin(angle)]), new Float32Array([0, Math.cos(angle)])),
        )
      } else node.type = type
      node.frequency.value = frequency
      node.start()
      oscillators.push(node)
      return node
    },
    /** `source` x `depth` added to a parameter; returns the depth control. */
    modulate(source: AudioNode, param: AudioParam, depth: number) {
      const amount = keep(context.createGain())
      amount.gain.value = depth
      source.connect(amount)
      amount.connect(param)
      return amount
    },
    dispose() {
      for (const osc of oscillators) {
        try {
          osc.stop()
        } catch {
          // already stopped
        }
      }
      for (const node of nodes) node.disconnect()
      oscillators.length = 0
      nodes.length = 0
    },
  }
}

export type Rack = ReturnType<typeof rack>

export function curve(shape: (x: number) => number, length = 2049): Float32Array<ArrayBuffer> {
  const out = new Float32Array(length)
  for (let i = 0; i < length; i += 1) out[i] = shape((i / (length - 1)) * 2 - 1)
  return out
}

/** A unit's position in a chain: bypass and effect, crossfaded. */
export function createSlot<P, E extends { input: AudioNode; output: AudioNode; update(p: P): void; dispose(): void }>(
  context: BaseAudioContext,
  schedule: Schedule,
) {
  const input = context.createGain()
  const output = context.createGain()
  const bypass = context.createGain()
  input.connect(bypass)
  bypass.connect(output)
  let current: { kind: string; effect: E; wet: GainNode } | null = null
  /** Faded-out effects waiting to be torn down. */
  const pending = new Set<() => void>()

  const discard = (old: NonNullable<typeof current>) => {
    const remove = () => {
      if (!pending.delete(remove)) return
      old.effect.dispose()
      old.wet.disconnect()
    }
    pending.add(remove)
    if (context.state !== 'running') return remove()
    ramp(context, old.wet.gain, 0)
    schedule(remove, 80)
  }

  return {
    input,
    output,
    /** `kind` null bypasses; a new kind builds a new effect and crossfades. */
    set(kind: string | null, params: P, build: (params: P) => E) {
      if (current && current.kind === kind) return current.effect.update(params)
      if (current) discard(current)
      current = null
      if (kind !== null) {
        const effect = build(params)
        const wet = context.createGain()
        wet.gain.value = context.state === 'running' ? 0 : 1
        input.connect(effect.input)
        effect.output.connect(wet)
        wet.connect(output)
        ramp(context, wet.gain, 1)
        current = { kind, effect, wet }
      }
      ramp(context, bypass.gain, kind === null ? 1 : 0)
    },
    active: () => current?.kind ?? null,
    dispose() {
      for (const remove of pending) remove()
      if (current) {
        current.effect.dispose()
        current.wet.disconnect()
        current = null
      }
      input.disconnect()
      bypass.disconnect()
      output.disconnect()
    },
  }
}
