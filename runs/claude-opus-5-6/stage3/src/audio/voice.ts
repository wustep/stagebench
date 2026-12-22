import type { StopMode, Voice } from '../notes/lifecycle'
import { hasSoftRelease, type PianoModel } from '../state/models'
import type { PianoLayer } from '../state/sound'
import { dbToGain, glide } from './graph'
import type { LoadedSample } from './sampleBank'

/** `synth` is the labelled fallback tone; `generated` is a model that is meant to be synthesized. */
export type VoiceSource = 'sample' | 'generated' | 'synth'

/** Continuous velocity response, shared by every sound so level always follows touch. */
export const velocityGain = (velocity: number) => ((velocity + 12) / 139) ** 2

/** KB Touch: how a strike maps to the velocity the instrument answers with. Heavy needs more force for the same result. */
const TOUCH = [1.7, 1, 0.55] as const
export const touched = (velocity: number, touch: PianoLayer['touch']) => Math.max(1, 127 * (velocity / 127) ** TOUCH[touch])
/** Dyn Comp: the share of the dynamic range, in dB, that each setting takes away. Only the level changes, never the recording chosen. */
const COMPRESSION = [0, 0.3, 0.55, 0.8] as const
export const strikeGain = (velocity: number, dynComp: PianoLayer['dynComp']) => velocityGain(velocity) ** (1 - COMPRESSION[dynComp])

/** Unison: detune in cents, level and width of the two extra voices. */
const UNISON = [null, { cents: 5, level: 0.5, width: 0.6 }, { cents: 12, level: 0.65, width: 0.8 }, { cents: 27, level: 0.8, width: 1 }] as const

/** Damper time constant: heavier bass strings take longer to stop. The top octaves of a piano have no dampers. */
const releaseTime = (midi: number, model: PianoModel) =>
  model.damping * (midi >= 90 && model.family === 'acoustic' ? 0.2 : 0.14 - 0.07 * Math.min(1, Math.max(0, (midi - 28) / 60)))

export interface VoiceSpec {
  midi: number
  /** Velocity after KB Touch. */
  velocity: number
  layer: PianoLayer
  model: PianoModel
  sample: LoadedSample | null
  /** Share of the level this key gets; below 1 inside a split crossfade. */
  gain?: number
  bendCents: number
  /** The layer's settings when the note is let go. */
  settings: () => PianoLayer
}
export interface LiveVoice extends Voice {
  bend(cents: number): void
  end(): void
  readonly output: AudioNode
}

/** One struck note: its sources, level and release. Tells `onEnded` exactly once, when its nodes are gone. */
export function startVoice(context: BaseAudioContext, now: () => number, fallbackWave: PeriodicWave, destination: AudioNode, spec: VoiceSpec, onEnded: () => void): LiveVoice {
  const { midi, velocity, layer, model, sample } = spec
  const at = now()
  const output = context.createGain()
  output.gain.value = (spec.gain ?? 1) * strikeGain(velocity, layer.dynComp) * (sample ? dbToGain(sample.gainDb) : 1)
  output.connect(destination)
  const nodes: AudioNode[] = [output]
  const sources: Array<{ node: AudioBufferSourceNode | OscillatorNode; cents: number }> = []

  // What every source of this note feeds: the output itself, or the shaping stages in front of it.
  let entry: AudioNode = output
  const before = <T extends AudioNode>(node: T): T => {
    node.connect(entry)
    nodes.push(node)
    entry = node
    return node
  }
  if (sample && model.touchFilter) {
    const [soft, hard] = model.touchFilter
    const tone = before(context.createBiquadFilter())
    tone.type = 'lowpass'
    tone.Q.value = -3
    // Follows the note upwards so that the top of the keyboard is not simply dimmed.
    tone.frequency.value = Math.min(18000, soft * (hard / soft) ** (velocity / 127) * 2 ** (Math.max(0, midi - 60) / 24))
  }
  if (sample?.loop) {
    const envelope = before(context.createGain())
    envelope.gain.setValueAtTime(1, at)
    // A second anchor where the fade begins; not every implementation holds the value until then by itself.
    envelope.gain.setValueAtTime(1, at + sample.loop.hold)
    envelope.gain.setTargetAtTime(0, at + sample.loop.hold, sample.loop.decay / 10)
  }
  if (!sample) {
    const ring = 2.4 * 2 ** ((60 - midi) / 24)
    const decay = before(context.createGain())
    decay.gain.setValueAtTime(0, at)
    decay.gain.linearRampToValueAtTime(0.32, at + 0.003)
    decay.gain.setTargetAtTime(0, at + 0.003, ring / 2)
    const tone = before(context.createBiquadFilter())
    tone.type = 'lowpass'
    tone.frequency.value = Math.min(12000, 440 * 2 ** ((midi - 69) / 12) * (2 + 8 * (velocity / 127)))
  }

  const addSource = (cents: number, target: AudioNode) => {
    let node: AudioBufferSourceNode | OscillatorNode
    if (sample) {
      node = context.createBufferSource()
      node.buffer = sample.buffer
      node.playbackRate.value = 2 ** ((midi - sample.root + sample.tuneCents / 100) / 12)
      if (sample.loop) {
        node.loop = true
        node.loopStart = sample.loop.start
        node.loopEnd = sample.loop.end
      }
    } else {
      node = context.createOscillator()
      node.setPeriodicWave(fallbackWave)
      node.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    }
    node.detune.value = cents + spec.bendCents
    node.detune.setValueAtTime(cents + spec.bendCents, at)
    node.connect(target)
    node.start(at)
    if (!sample) node.stop(at + 2.4 * 2 ** ((60 - midi) / 24) * 4)
    else if (sample.loop) node.stop(at + sample.loop.hold + sample.loop.decay)
    sources.push({ node, cents })
    nodes.push(node)
  }
  const unison = UNISON[layer.unison]
  if (unison) {
    output.gain.value /= Math.sqrt(1 + 2 * unison.level ** 2)
    addSource(0, entry)
    for (const side of [-1, 1]) {
      const [level, pan] = [context.createGain(), context.createStereoPanner()]
      level.gain.value = unison.level
      pan.pan.value = side * unison.width
      level.connect(pan).connect(entry)
      nodes.push(level, pan)
      addSource(side * unison.cents, level)
    }
  } else addSource(0, entry)

  let ended = false
  let stopping = false
  const end = () => {
    if (ended) return
    ended = true
    for (const { node } of sources) node.onended = null
    for (const node of nodes) node.disconnect()
    onEnded()
  }
  sources[0]!.node.onended = end

  return {
    output,
    end,
    bend(cents) { for (const source of sources) glide(source.node.detune, source.cents + cents, now(), 0.006) },
    stop(mode: StopMode) {
      if (ended) return
      if (context.state === 'suspended' && !('startRendering' in context)) {
        // Nothing has been heard yet, so there is nothing to fade; do not leave a blip queued.
        for (const { node } of sources) node.stop()
        return end()
      }
      const time = now()
      const soft = spec.settings().softRelease && hasSoftRelease(model.family)
      const tau = mode === 'release' ? releaseTime(midi, model) * (soft ? 1.7 + 0.9 * (velocity / 127) : 1) : mode === 'retrigger' ? 0.03 : 0.008
      // Anchor the first ramp explicitly; not every implementation starts it from the plain value.
      if (!stopping) output.gain.setValueAtTime(output.gain.value, time)
      stopping = true
      output.gain.setTargetAtTime(0, time, tau)
      for (const { node } of sources) node.stop(time + tau * 9)
    },
  }
}
