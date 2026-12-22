import type { FxChain, ReverbTone, ReverbType } from '../../state/sound'
import { balance, connect, glide, type Build } from '../graph'

interface Space {
  /** Seconds to fall by 60 dB. */
  decay: number
  /** Seconds until the tail reaches full density. */
  build: number
  /** Low-pass on the tail, in Hz, when it starts and after one decay time. */
  bright: number
  dull: number
  /** Distinct early reflections: how many, over how many seconds. */
  early: readonly [count: number, spread: number, level: number]
}
export const SPACES: Record<Exclude<ReverbType, 'Spring'>, Space> = {
  Booth: { decay: 0.22, build: 0.002, bright: 9000, dull: 3000, early: [7, 0.014, 0.5] },
  Room: { decay: 0.65, build: 0.006, bright: 7500, dull: 2200, early: [10, 0.038, 0.4] },
  Stage: { decay: 1.5, build: 0.018, bright: 8000, dull: 2000, early: [12, 0.075, 0.28] },
  Hall: { decay: 2.9, build: 0.045, bright: 6500, dull: 1500, early: [10, 0.11, 0.14] },
  Cathedral: { decay: 5.6, build: 0.09, bright: 5200, dull: 1100, early: [6, 0.16, 0.07] },
}

/** Small deterministic noise source, so a room sounds the same every time. */
function noise(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0
    return state / 2147483648
  }
}

function roomResponse(space: Space, rate: number, side: number): Float32Array<ArrayBuffer> {
  const random = noise(9173 + side * 7919)
  const length = Math.ceil(Math.min(6, space.decay * 1.08) * rate)
  const response = new Float32Array(length)
  let smooth = 0
  for (let i = 0; i < length; i++) {
    const t = i / rate
    const cutoff = space.dull + (space.bright - space.dull) * Math.exp((-3 * t) / space.decay)
    smooth += (1 - Math.exp((-2 * Math.PI * cutoff) / rate)) * (random() - smooth)
    response[i] = smooth * Math.exp((-6.9 * t) / space.decay) * Math.min(1, t / space.build) * Math.min(1, (length - i) / (0.02 * rate))
  }
  const [count, spread, level] = space.early
  for (let n = 0; n < count; n++) {
    const at = Math.floor((0.0015 + spread * ((n + 0.5 + 0.45 * random()) / count)) * rate)
    if (at < length) response[at]! += Math.sign(random()) * level * (1 - (0.7 * n) / count)
  }
  return response
}

/** Two springs of different length: each echo is a chirp, stretched a little more on every bounce. */
function springResponse(rate: number, side: number): Float32Array<ArrayBuffer> {
  const random = noise(4243 + side * 101)
  const response = new Float32Array(Math.ceil(2.1 * rate))
  for (const [spacing, level] of side ? [[0.0407, 0.75], [0.0331, 1]] as const : [[0.0373, 1], [0.0449, 0.75]] as const) {
    for (let bounce = 1; bounce <= 26; bounce++) {
      // No two bounces are quite the same distance apart; an exact spacing would hum at one pitch.
      const start = Math.floor((bounce * spacing + 0.004 * random()) * rate)
      const length = Math.floor((0.016 + 0.0035 * bounce) * rate)
      let phase = 0
      for (let i = 0; i < length && start + i < response.length; i++) {
        const t = i / length
        phase += (2 * Math.PI * (260 + 3300 * (1 - t) ** 2.2)) / rate
        response[start + i]! += Math.sin(phase) * Math.sin(Math.PI * t) ** 0.6 * level * (bounce % 2 ? 1 : -1) * 0.82 ** bounce
      }
    }
  }
  for (let i = 0; i < response.length; i++) response[i]! += random() * 0.004 * Math.exp((-6.9 * i) / rate / 1.6)
  return response
}

/** Generated impulse response, scaled so that every type returns a similar level. */
export function impulseResponse(type: ReverbType, rate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const sides = [0, 1].map((side) => (type === 'Spring' ? springResponse(rate, side) : roomResponse(SPACES[type], rate, side))) as [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]
  for (const side of sides) {
    const scale = (type === 'Spring' ? 0.36 : 0.85) / Math.sqrt(side.reduce((sum, value) => sum + value * value, 0))
    for (let i = 0; i < side.length; i++) side[i]! *= scale
  }
  return sides
}

const cache = new Map<string, ReturnType<typeof impulseResponse>>()
function impulseBuffer(context: BaseAudioContext, type: ReverbType): AudioBuffer {
  const key = `${type}@${context.sampleRate}`
  let sides = cache.get(key)
  if (!sides) cache.set(key, sides = impulseResponse(type, context.sampleRate))
  const buffer = context.createBuffer(2, sides[0].length, context.sampleRate)
  sides.forEach((side, i) => buffer.copyToChannel(side, i))
  return buffer
}

/** Shelf gains in dB: bright thins the lows and lifts the highs of the wet signal, dark does away with the highs. */
const TONES: Record<ReverbTone, readonly [low: number, high: number]> = { Neutral: [0, 0], Bright: [-6, 6], Dark: [1, -16] }

export const reverb = (type: ReverbType): Build<FxChain['reverb']> => (kit, settings) => {
  const level = balance(settings.mix / 10)
  const [input, output, dry, wet] = [kit.gain(), kit.gain(), kit.gain(level.dry), kit.gain(level.wet)]
  const room = kit.add(kit.context.createConvolver())
  room.normalize = false
  room.buffer = impulseBuffer(kit.context, type)
  const [low, high] = [kit.filter('lowshelf', 350, 0, TONES[settings.tone][0]), kit.filter('highshelf', 2400, 0, TONES[settings.tone][1])]
  connect(input, dry, output)
  connect(input, room, low, high, wet, output)
  return { input, output, update(next) {
    const at = kit.clock.now()
    glide(dry.gain, balance(next.mix / 10).dry, at)
    glide(wet.gain, balance(next.mix / 10).wet, at)
    glide(low.gain, TONES[next.tone][0], at)
    glide(high.gain, TONES[next.tone][1], at)
  } }
}
