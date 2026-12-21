/**
 * The signal graph, one per AudioContext:
 *
 *   layer bus -> timbre -> Mod 1 -> Mod 2 -> Delay -> Amp/EQ/Filter
 *     -> Compressor -> Reverb -> layer level -+-> master gain -> limiter -> out
 *                                             +-> Rotary (shared) -^
 */
import {
  AMP_MODELS,
  type Chain,
  isElectric,
  type LayerState,
  type SoundState,
  timbreName,
  UNITS,
  type Unit,
} from '../state/sound'
import { buildAmp, buildCompressor } from './effects/amp'
import { buildDelay } from './effects/delay'
import { buildMod1, buildMod2 } from './effects/modulation'
import { createSlot, ramp, type Schedule } from './effects/rack'
import { buildReverb } from './effects/reverb'
import { buildRotary } from './effects/rotary'
import { layerGain, masterGain } from './mapping'

/** Headroom before the limiter, so chords and two layers stay clean. */
const HEADROOM = 0.5

/** Linear below 0.7, then bends smoothly toward 1; input range is +/-2. */
export function softClipCurve(length = 4097): Float32Array<ArrayBuffer> {
  const knee = 0.7
  const curve = new Float32Array(length)
  for (let i = 0; i < length; i += 1) {
    const x = ((i / (length - 1)) * 2 - 1) * 2
    const a = Math.abs(x)
    const y = a <= knee ? a : knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee))
    curve[i] = Math.sign(x) * y
  }
  return curve
}

interface Eq {
  /** Gains for the low shelf, the mid peak and the high shelf, in dB. */
  low: number
  mid: number
  high: number
  midHz: number
  lowHz: number
  highHz: number
}

const flat: Eq = { low: 0, mid: 0, high: 0, midHz: 1000, lowHz: 160, highHz: 3000 }

/** TIMBRE per type family (manual p. 26). Dyno settings imitate a tine preamp. */
export function timbreEq(layer: LayerState): Eq {
  const name = timbreName(layer)
  if (isElectric(layer)) {
    switch (name) {
      case 'Soft': return { ...flat, mid: 3, midHz: 700, high: -12, highHz: 2200 }
      case 'Mid': return { ...flat, mid: 8, midHz: 2000 }
      case 'Bright': return { ...flat, low: -3, mid: 4, midHz: 2600, high: 12, highHz: 2400 }
      case 'Dyno 1': return { ...flat, low: 1, mid: -5, midHz: 600, high: 11, highHz: 2600 }
      case 'Dyno 2': return { ...flat, low: 8, mid: -10, midHz: 600, high: 11, highHz: 2600 }
      default: return flat
    }
  }
  switch (name) {
    case 'Soft': return { ...flat, low: 3, high: -12, highHz: 2000 }
    case 'Mid': return { ...flat, low: -6, mid: 7, midHz: 1100, high: -5 }
    case 'Bright': return { ...flat, high: 9, highHz: 2800 }
    default: return flat
  }
}

export interface Mixer {
  layerInput(index: number): AudioNode
  apply(state: SoundState): void
  /** Drops every ringing tail (Panic). */
  flush(latest: () => SoundState): void
  /** Which effect, if any, sits in each slot of a layer's chain. */
  active(index: number): Record<Unit, string | null>
  rotaryBuilt(): boolean
  dispose(): void
}

type AnyEffect = { input: AudioNode; output: AudioNode; update(settings: never): void; dispose(): void }

const RECIPES: { [U in Unit]: (context: BaseAudioContext, settings: Chain[U]) => unknown } = {
  mod1: buildMod1,
  mod2: buildMod2,
  delay: buildDelay,
  amp: buildAmp,
  comp: buildCompressor,
  reverb: buildReverb,
}

/** A unit is rebuilt when this changes; otherwise its parameters glide. */
const kindOf: { [U in Unit]: (settings: Chain[U]) => string } = {
  mod1: (s) => `mod1:${s.type}`,
  mod2: (s) => `mod2:${s.type}`,
  delay: (s) => `delay:${s.pingPong ? 'ping-pong' : 'straight'}`,
  amp: (s) => `amp:${s.model}`,
  comp: () => 'comp',
  reverb: (s) => `reverb:${s.type}`,
}

export function createMixer(context: BaseAudioContext, schedule: Schedule): Mixer {
  const master = context.createGain()
  master.gain.value = HEADROOM
  const limiter = context.createWaveShaper()
  limiter.curve = softClipCurve()
  master.connect(limiter)
  limiter.connect(context.destination)

  let rotary: ReturnType<typeof buildRotary> | null = null
  /** True between a flush and the rebuild: effects stay out of the path. */
  let flushing = false

  const layers = [0, 1].map(() => {
    const input = context.createGain()
    const low = context.createBiquadFilter()
    low.type = 'lowshelf'
    const mid = context.createBiquadFilter()
    mid.type = 'peaking'
    mid.Q.value = 0.9
    const high = context.createBiquadFilter()
    high.type = 'highshelf'
    input.connect(low)
    low.connect(mid)
    mid.connect(high)

    const slots = {} as Record<Unit, ReturnType<typeof createSlot<never, AnyEffect>>>
    let tail: AudioNode = high
    for (const unit of UNITS) {
      const slot = createSlot<never, AnyEffect>(context, schedule)
      tail.connect(slot.input)
      tail = slot.output
      slots[unit] = slot
    }
    const level = context.createGain()
    tail.connect(level)
    const direct = context.createGain()
    level.connect(direct)
    direct.connect(master)
    const send = context.createGain()
    send.gain.value = 0
    level.connect(send)
    return { input, low, mid, high, slots, level, direct, send, sent: false }
  })

  const apply = (state: SoundState) => {
    ramp(context, master.gain, HEADROOM * masterGain(state.masterLevel))
    layers.forEach((nodes, index) => {
      const layer = state.piano.layers[index]!
      const chain = state.fx.chains[index]!
      const eq = timbreEq(layer)
      ramp(context, nodes.low.frequency, eq.lowHz)
      ramp(context, nodes.low.gain, eq.low)
      ramp(context, nodes.mid.frequency, eq.midHz)
      ramp(context, nodes.mid.gain, eq.mid)
      ramp(context, nodes.high.frequency, eq.highHz)
      ramp(context, nodes.high.gain, eq.high)
      ramp(context, nodes.level.gain, layerGain(layer.level))

      for (const unit of UNITS) {
        const settings = chain[unit] as never
        const on = !flushing && state.fx.on && chain[unit].on
        nodes.slots[unit].set(
          on ? (kindOf[unit] as (s: never) => string)(settings) : null,
          settings,
          (s) => (RECIPES[unit] as (c: BaseAudioContext, s: never) => AnyEffect)(context, s),
        )
      }

      const toRotary = state.fx.on && chain.amp.on && AMP_MODELS[chain.amp.model] === 'To Rotary'
      if (toRotary) {
        if (!rotary) {
          rotary = buildRotary(context, state.rotary)
          rotary.output.connect(master)
        }
        if (!nodes.sent) {
          nodes.send.connect(rotary.input)
          nodes.sent = true
        }
      }
      ramp(context, nodes.send.gain, toRotary ? 1 : 0)
      ramp(context, nodes.direct.gain, toRotary ? 0 : 1)
    })
    rotary?.update(state.rotary)
  }

  const clear = () => {
    for (const nodes of layers) for (const unit of UNITS) nodes.slots[unit].set(null, undefined as never, undefined as never)
  }

  return {
    layerInput: (index) => layers[index]!.input,
    apply,
    flush(latest) {
      flushing = true
      clear()
      const rebuild = () => {
        flushing = false
        apply(latest())
      }
      // Rebuild only once the killed notes have faded, or new echoes would catch them.
      if (context.state === 'running') schedule(rebuild, 90)
      else rebuild()
    },
    active: (index) =>
      Object.fromEntries(UNITS.map((u) => [u, layers[index]!.slots[u].active()])) as Record<Unit, string | null>,
    rotaryBuilt: () => rotary !== null,
    dispose() {
      for (const nodes of layers) {
        for (const unit of UNITS) nodes.slots[unit].dispose()
        for (const node of [nodes.input, nodes.low, nodes.mid, nodes.high, nodes.level, nodes.direct, nodes.send]) {
          node.disconnect()
        }
      }
      rotary?.dispose()
      rotary = null
      master.disconnect()
      limiter.disconnect()
    },
  }
}
