import type { StopMode, Voice, VoicePlayer } from '../notes/lifecycle'
import type { SampleBank } from './sampleBank'

export type VoiceSource = 'sample' | 'synth'

export interface EngineStats {
  /** Voices whose audio nodes are still connected, including fading ones. */
  liveVoices: number
  lastSource: VoiceSource | null
}

/** Continuous velocity response, shared by recordings and the fallback so level always follows touch. */
export const velocityGain = (velocity: number) => ((velocity + 12) / 139) ** 2

/** Damper time constant: heavier bass strings take longer to stop. The top octaves have no dampers. */
const releaseTime = (midi: number) => (midi >= 90 ? 0.2 : 0.14 - 0.07 * Math.min(1, Math.max(0, (midi - 28) / 60)))

const MASTER_GAIN = 0.75
const HEADROOM = 4
const KNEE = 0.8

/** Exactly linear up to the knee, then bends towards (never past) full scale. */
export const softClip = (x: number) => {
  const level = Math.abs(x)
  return level <= KNEE ? x : Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh((level - KNEE) / (1 - KNEE)) * 0.98)
}

/** One piano voice type on one Web Audio context. Everything it plays goes through `output`. */
export class PianoEngine implements VoicePlayer {
  private readonly live = new Set<() => void>()
  private readonly input: GainNode
  private readonly master: AudioNode[]
  private readonly wave: PeriodicWave
  private lastSource: VoiceSource | null = null

  /** @param now scheduling clock; the context's own by default, a scripted one when rendering offline. */
  constructor(
    private readonly context: BaseAudioContext,
    private readonly bank: Pick<SampleBank, 'pick'>,
    private readonly now: () => number = () => context.currentTime,
    destination: AudioNode = context.destination,
  ) {
    this.input = context.createGain()
    this.input.gain.value = MASTER_GAIN
    const toCurve = context.createGain()
    toCurve.gain.value = 1 / HEADROOM
    const limiter = context.createWaveShaper()
    const points = 8193
    limiter.curve = Float32Array.from({ length: points }, (_, i) => softClip(((2 * i) / (points - 1) - 1) * HEADROOM))
    this.input.connect(toCurve).connect(limiter).connect(destination)
    this.master = [this.input, toCurve, limiter]
    // Fallback tone: a struck-string-like harmonic series. Never presented as a recording.
    const partials = Float32Array.from({ length: 16 }, (_, n) => (n === 0 ? 0 : 1 / n ** 1.6))
    this.wave = context.createPeriodicWave(new Float32Array(16), partials)
  }

  start(midi: number, velocity: number, onEnded: () => void): Voice {
    const at = this.now()
    const output = this.context.createGain()
    output.connect(this.input)
    const sample = this.bank.pick(midi, velocity)
    this.lastSource = sample ? 'sample' : 'synth'

    let node: AudioScheduledSourceNode
    let nodes: AudioNode[]
    if (sample) {
      const source = this.context.createBufferSource()
      source.buffer = sample.buffer
      source.playbackRate.value = 2 ** ((midi - sample.root + sample.tuneCents / 100) / 12)
      output.gain.value = velocityGain(velocity) * 10 ** (sample.gainDb / 20)
      source.connect(output)
      source.start(at)
      node = source
      nodes = [source, output]
    } else {
      const oscillator = this.context.createOscillator()
      oscillator.setPeriodicWave(this.wave)
      oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12)
      const decay = this.context.createGain()
      const ring = 2.4 * 2 ** ((60 - midi) / 24)
      decay.gain.setValueAtTime(0, at)
      decay.gain.linearRampToValueAtTime(0.32, at + 0.003)
      decay.gain.setTargetAtTime(0, at + 0.003, ring / 2)
      const tone = this.context.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = Math.min(12000, 440 * 2 ** ((midi - 69) / 12) * (2 + 8 * (velocity / 127)))
      output.gain.value = velocityGain(velocity)
      oscillator.connect(tone).connect(decay).connect(output)
      oscillator.start(at)
      oscillator.stop(at + ring * 4)
      node = oscillator
      nodes = [oscillator, tone, decay, output]
    }

    let disposed = false
    let stopping = false
    const dispose = () => {
      if (disposed) return
      disposed = true
      this.live.delete(dispose)
      node.onended = null
      for (const each of nodes) each.disconnect()
      onEnded()
    }
    this.live.add(dispose)
    node.onended = dispose

    return {
      stop: (mode: StopMode) => {
        if (disposed) return
        if (this.context.state === 'suspended' && !('startRendering' in this.context)) {
          // Nothing has been heard yet, so there is nothing to fade; do not leave a blip queued.
          node.stop()
          return dispose()
        }
        const time = this.now()
        const tau = mode === 'release' ? releaseTime(midi) : mode === 'retrigger' ? 0.03 : 0.008
        // Anchor the first ramp explicitly; not every implementation starts it from the plain value.
        if (!stopping) output.gain.setValueAtTime(output.gain.value, time)
        stopping = true
        output.gain.setTargetAtTime(0, time, tau)
        node.stop(time + tau * 9)
      },
    }
  }

  stats(): EngineStats { return { liveVoices: this.live.size, lastSource: this.lastSource } }

  dispose() {
    for (const end of this.live) end()
    for (const node of this.master) node.disconnect()
  }
}
