/**
 * The piano voice: a recorded sample (or, when none is loaded, a synthesized
 * stand-in) through a velocity-controlled low-pass and envelope into one
 * master path with a soft-knee safety clipper.
 */
import type { SampleZone, Voice } from './types'

const ATTACK = 0.002
const KILL = 0.008

export const layerForVelocity = (velocity: number) =>
  velocity < 48 ? 3 : velocity < 76 ? 7 : velocity < 104 ? 10 : 13

/** Target attack level in dBFS: about 30 dB from the softest to the hardest key. */
export function levelForVelocity(velocity: number): number {
  return -22 - 28 * (1 - (velocity / 127) ** 0.8)
}

/** Treble strings are naturally quieter than the middle of the keyboard. */
export const registerTiltDb = (note: number) => -Math.min(9, Math.max(0, note - 60) * 0.22)

export const playbackRate = (note: number, zone: Pick<SampleZone, 'root' | 'cents'>) =>
  2 ** ((note - zone.root) / 12 - zone.cents / 1200)

export const releaseTimeConstant = (note: number) => (note < 48 ? 0.11 : note < 72 ? 0.08 : 0.06)

const fromDb = (db: number) => 10 ** (db / 20)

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

export interface MasterBus {
  input: AudioNode
  dispose(): void
}

export function createMasterBus(context: BaseAudioContext): MasterBus {
  const input = context.createGain()
  input.gain.value = 0.5
  const clip = context.createWaveShaper()
  clip.curve = softClipCurve()
  input.connect(clip)
  clip.connect(context.destination)
  return {
    input,
    dispose() {
      input.disconnect()
      clip.disconnect()
    },
  }
}

interface VoiceRequest {
  context: BaseAudioContext
  destination: AudioNode
  note: number
  velocity: number
  time: number
  /** True while the browser is holding a live context back. */
  blocked(): boolean
  onEnded(): void
}

function envelope(gain: AudioParam, time: number) {
  const hold = gain as AudioParam & { cancelAndHoldAtTime?: (t: number) => void }
  if (hold.cancelAndHoldAtTime) hold.cancelAndHoldAtTime(time)
  else {
    const value = gain.value
    gain.cancelScheduledValues(time)
    gain.setValueAtTime(value, time)
  }
}

function makeVoice(
  request: VoiceRequest,
  amp: GainNode,
  sources: readonly AudioScheduledSourceNode[],
  nodes: readonly AudioNode[],
  /** Envelope level held until release, for voices whose envelope is flat. */
  held?: number,
): Voice {
  const { note, time: startTime, onEnded } = request
  let stopAt = Number.POSITIVE_INFINITY
  let pending = sources.length
  const stop = (at: number) => {
    if (at >= stopAt) return
    stopAt = at
    for (const source of sources) source.stop(at)
  }
  for (const source of sources) {
    source.onended = () => {
      pending -= 1
      if (pending > 0) return
      for (const node of nodes) node.disconnect()
      onEnded()
    }
  }
  return {
    release(time) {
      // A key that comes up before audio is unlocked must not sound later.
      if (request.blocked()) {
        amp.gain.cancelScheduledValues(0)
        amp.gain.setValueAtTime(0, 0)
        stop(startTime)
        return
      }
      // Never cut into the attack ramp.
      const at = Math.max(time, startTime + ATTACK)
      const tau = releaseTimeConstant(note)
      // Anchor the level so a release scheduled ahead of time starts from it.
      if (held !== undefined) amp.gain.setValueAtTime(held, at)
      amp.gain.setTargetAtTime(0, at, tau)
      stop(at + tau * 8)
    },
    kill(time) {
      const at = Math.max(time, request.context.currentTime)
      envelope(amp.gain, at)
      amp.gain.linearRampToValueAtTime(0, at + KILL)
      stop(at + KILL + 0.002)
    },
  }
}

export function startSampleVoice(request: VoiceRequest, buffer: AudioBuffer, zone: SampleZone): Voice {
  const { context, destination, note, velocity, time } = request
  const source = context.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = playbackRate(note, zone)

  const tone = context.createBiquadFilter()
  tone.type = 'lowpass'
  tone.Q.value = -3
  tone.frequency.value = Math.min(20000, 1400 * 2 ** ((velocity / 127) * 4))

  const amp = context.createGain()
  const gain = Math.min(8, fromDb(levelForVelocity(velocity) + registerTiltDb(note) - zone.rmsDb))
  amp.gain.setValueAtTime(0, time)
  amp.gain.linearRampToValueAtTime(gain, time + ATTACK)

  source.connect(tone)
  tone.connect(amp)
  amp.connect(destination)
  const voice = makeVoice(request, amp, [source], [source, tone, amp], gain)
  source.start(time)
  return voice
}

/** Stand-in used only while a sample is missing. Synthesized, not recorded. */
export function startFallbackVoice(request: VoiceRequest): Voice {
  const { context, destination, note, velocity, time } = request
  const frequency = 440 * 2 ** ((note - 69) / 12)
  const amp = context.createGain()
  const peak = fromDb(levelForVelocity(velocity) + registerTiltDb(note) + 2)
  amp.gain.setValueAtTime(0, time)
  amp.gain.linearRampToValueAtTime(peak, time + 0.004)
  amp.gain.setTargetAtTime(0, time + 0.004, note < 60 ? 1.4 : 0.7)
  amp.connect(destination)

  const nodes: AudioNode[] = [amp]
  const sources = [1, 2, 3].map((partial) => {
    const osc = context.createOscillator()
    osc.frequency.value = frequency * partial
    const level = context.createGain()
    level.gain.value = [1, 0.3 * (velocity / 127), 0.12 * (velocity / 127)][partial - 1]!
    osc.connect(level)
    level.connect(amp)
    nodes.push(osc, level)
    return osc
  })
  const voice = makeVoice(request, amp, sources, nodes)
  for (const osc of sources) {
    osc.start(time)
    osc.stop(time + 6)
  }
  return voice
}
