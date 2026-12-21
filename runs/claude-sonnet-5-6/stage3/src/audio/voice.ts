/**
 * One sounding part: a sample (or, when none is loaded, a synthesized
 * stand-in) through a velocity-controlled low-pass and envelope.
 */
import type { SampleZone } from './types'

export const ATTACK = 0.002
const KILL = 0.008

export const layerForVelocity = (velocity: number) =>
  velocity < 48 ? 3 : velocity < 76 ? 7 : velocity < 104 ? 10 : 13

/** Target attack level in dBFS: about 30 dB from the softest to the hardest key. */
export function levelForVelocity(velocity: number): number {
  return -22 - 28 * (1 - (velocity / 127) ** 0.8)
}

/** KB Touch: Heavy is the plain response; Medium and Light need less effort. */
export const touchVelocity = (velocity: number, touch: number) =>
  Math.max(1, Math.min(127, Math.round(127 * (velocity / 127) ** [1, 0.72, 0.5][touch]!)))

/** Dyn Comp raises soft strokes toward the loudest without changing their tone. */
export const dynCompBoostDb = (velocity: number, setting: number) =>
  [0, 0.35, 0.55, 0.75][setting]! * (levelForVelocity(127) - levelForVelocity(velocity))

/** Treble strings are naturally quieter than the middle of the keyboard. */
export const registerTiltDb = (note: number) => -Math.min(9, Math.max(0, note - 60) * 0.22)

export const playbackRate = (note: number, zone: Pick<SampleZone, 'root' | 'cents'>) =>
  2 ** ((note - zone.root) / 12 - zone.cents / 1200)

export const releaseTimeConstant = (note: number) => (note < 48 ? 0.11 : note < 72 ? 0.08 : 0.06)

export const fromDb = (db: number) => 10 ** (db / 20)

export interface PartRequest {
  context: BaseAudioContext
  destination: AudioNode
  /** The sounding note, after octave shift. */
  note: number
  /** Velocity after KB Touch. */
  velocity: number
  /** Attack level wanted, in dBFS. */
  levelDb: number
  time: number
  detune: number
  pan?: number
  /** Pitch stick bend in cents. */
  bend: number
  /** Skip into the recording (sympathetic resonance has no hammer). */
  offset?: number
  attack?: number
  /** True while the browser is holding a live context back. */
  blocked(): boolean
  onEnded(): void
}

export interface Part {
  release(time: number, soft: boolean): void
  kill(time: number): void
  bend(cents: number, time: number): void
}

export function hold(gain: AudioParam, time: number) {
  const param = gain as AudioParam & { cancelAndHoldAtTime?: (t: number) => void }
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(time)
  else {
    const value = gain.value
    gain.cancelScheduledValues(time)
    gain.setValueAtTime(value, time)
  }
}

interface Assembly {
  amp: GainNode
  sources: readonly (AudioBufferSourceNode | OscillatorNode)[]
  nodes: readonly AudioNode[]
  /** Envelope level held until release, for voices whose envelope is flat. */
  held?: number
  tone?: BiquadFilterNode
  /** Where a looped recording has decayed to silence. */
  endsAt?: number
}

function makePart(request: PartRequest, { amp, sources, nodes, held, tone, endsAt }: Assembly): Part {
  const { note, time: startTime, onEnded } = request
  let stopAt = endsAt ?? Number.POSITIVE_INFINITY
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
    release(time, soft) {
      // A key that comes up before audio is unlocked must not sound later.
      if (request.blocked()) {
        amp.gain.cancelScheduledValues(0)
        amp.gain.setValueAtTime(0, 0)
        stopAt = Number.POSITIVE_INFINITY
        stop(startTime)
        return
      }
      // Never cut into the attack ramp.
      const at = Math.max(time, startTime + (request.attack ?? ATTACK))
      // Soft Release: longer, and darker as it dies. Harder strokes ring longer.
      const tau = releaseTimeConstant(note) * (soft ? 3 + (request.velocity / 127) * 2 : 1)
      // Anchor the level so a release scheduled ahead of time starts from it.
      if (held !== undefined) amp.gain.setValueAtTime(held, at)
      amp.gain.setTargetAtTime(0, at, tau)
      if (soft && tone) tone.frequency.setTargetAtTime(900, at, tau * 0.5)
      stop(at + tau * 8)
    },
    kill(time) {
      const at = Math.max(time, request.context.currentTime)
      hold(amp.gain, at)
      amp.gain.linearRampToValueAtTime(0, at + KILL)
      // A later stop() replaces an earlier one, so this also ends loops early.
      stopAt = Number.POSITIVE_INFINITY
      stop(at + KILL + 0.002)
    },
    bend(cents, time) {
      for (const source of sources) source.detune?.setTargetAtTime(cents + request.detune, time, 0.012)
    },
  }
}

/** Optional stereo placement in front of the destination. */
function place(request: PartRequest, nodes: AudioNode[]): AudioNode {
  if (!request.pan) return request.destination
  const panner = request.context.createStereoPanner()
  panner.pan.value = request.pan
  panner.connect(request.destination)
  nodes.push(panner)
  return panner
}

export function startSamplePart(request: PartRequest, buffer: AudioBuffer, zone: SampleZone): Part {
  const { context, note, velocity, time, levelDb } = request
  const attack = request.attack ?? ATTACK
  const source = context.createBufferSource()
  source.buffer = buffer
  const rate = playbackRate(note, zone)
  source.playbackRate.value = rate
  if (source.detune) source.detune.value = request.bend + request.detune

  const tone = context.createBiquadFilter()
  tone.type = 'lowpass'
  tone.Q.value = -3
  tone.frequency.value = Math.min(20000, 1400 * 2 ** ((velocity / 127) * 4))

  const amp = context.createGain()
  const gain = Math.min(8, fromDb(levelDb - zone.rmsDb))
  amp.gain.setValueAtTime(0, time)
  amp.gain.linearRampToValueAtTime(gain, time + attack)

  const nodes: AudioNode[] = [source, tone, amp]
  source.connect(tone)
  tone.connect(amp)
  const output = place(request, nodes)

  let endsAt: number | undefined
  if (zone.loopStart !== undefined && zone.loopEnd !== undefined) {
    // The author's loop holds the level, so the natural decay is added here.
    source.loop = true
    source.loopStart = zone.loopStart
    source.loopEnd = zone.loopEnd
    const from = time + zone.loopStart / rate
    const tau = note < 48 ? 3.5 : note < 72 ? 2.4 : 1.2
    const decay = context.createGain()
    decay.gain.setValueAtTime(1, from)
    decay.gain.setTargetAtTime(0, from, tau)
    amp.connect(decay)
    decay.connect(output)
    nodes.push(decay)
    endsAt = from + tau * 7
  } else {
    amp.connect(output)
  }

  const part = makePart(request, { amp, sources: [source], nodes, held: gain, tone, endsAt })
  source.start(time, request.offset ?? 0)
  if (endsAt !== undefined) source.stop(endsAt)
  return part
}

/** Stand-in used only while a sample is missing. Synthesized, not recorded. */
export function startFallbackPart(request: PartRequest): Part {
  const { context, note, velocity, time } = request
  const frequency = 440 * 2 ** ((note - 69) / 12)
  const amp = context.createGain()
  const peak = fromDb(request.levelDb + 2)
  amp.gain.setValueAtTime(0, time)
  amp.gain.linearRampToValueAtTime(peak, time + 0.004)
  amp.gain.setTargetAtTime(0, time + 0.004, note < 60 ? 1.4 : 0.7)

  const nodes: AudioNode[] = [amp]
  amp.connect(place(request, nodes))
  const sources = [1, 2, 3].map((harmonic) => {
    const osc = context.createOscillator()
    osc.frequency.value = frequency * harmonic
    if (osc.detune) osc.detune.value = request.bend + request.detune
    const level = context.createGain()
    level.gain.value = [1, 0.3 * (velocity / 127), 0.12 * (velocity / 127)][harmonic - 1]!
    osc.connect(level)
    level.connect(amp)
    nodes.push(osc, level)
    return osc
  })
  const part = makePart(request, { amp, sources, nodes })
  for (const osc of sources) {
    osc.start(time)
    osc.stop(time + 6)
  }
  return part
}
