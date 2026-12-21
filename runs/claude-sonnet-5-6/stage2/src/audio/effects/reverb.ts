/** Six reverbs, each a convolution with an impulse response computed here. */
import { type Chain, REVERB_TONES, REVERB_TYPES } from '../../state/sound'
import { noise } from '../synth'
import { rack, ramp } from './rack'

type ReverbType = (typeof REVERB_TYPES)[number]

interface Room {
  /** Seconds to decay by 60 dB. */
  decay: number
  preDelay: number
  /** How quickly the treble dies, 0 (bright) to 1 (dull). */
  damping: number
  spring?: boolean
}

export const ROOMS: Record<ReverbType, Room> = {
  Booth: { decay: 0.22, preDelay: 0.002, damping: 0.45 },
  Room: { decay: 0.65, preDelay: 0.007, damping: 0.55 },
  Spring: { decay: 2.1, preDelay: 0.004, damping: 0.5, spring: true },
  Stage: { decay: 1.5, preDelay: 0.018, damping: 0.5 },
  Hall: { decay: 2.9, preDelay: 0.03, damping: 0.6 },
  Cathedral: { decay: 5.5, preDelay: 0.05, damping: 0.65 },
}

export function impulse(type: ReverbType, channel: number, rate: number): Float32Array<ArrayBuffer> {
  const room = ROOMS[type]
  const length = Math.round((room.preDelay + room.decay) * rate)
  const out = new Float32Array(length)
  const random = noise(1000 * (REVERB_TYPES.indexOf(type) + 1) + channel + 1)
  const start = Math.round(room.preDelay * rate)
  if (room.spring) {
    // A tank: repeating, dispersed "boings" (a falling chirp) that fade.
    const period = channel ? 0.041 : 0.035
    const chirp = Math.round(0.028 * rate)
    for (let echo = 0; ; echo += 1) {
      const at = start + Math.round(echo * period * rate)
      if (at >= length) break
      const level = Math.exp((-6.9 * echo * period) / room.decay) * (echo % 2 ? -1 : 1)
      let phase = 0
      for (let i = 0; i < chirp && at + i < length; i += 1) {
        const x = i / chirp
        phase += (2 * Math.PI * (4200 * (1 - x) ** 2 + 250)) / rate
        out[at + i] = out[at + i]! + level * Math.sin(phase) * Math.sin(Math.PI * x)
      }
    }
    for (let i = start; i < length; i += 1) out[i] = out[i]! + 0.12 * random() * Math.exp((-6.9 * (i - start)) / rate / room.decay)
  } else {
    let smooth = 0
    for (let i = start; i < length; i += 1) {
      const t = (i - start) / rate
      const progress = t / room.decay
      // The high frequencies are absorbed first: the low-pass closes over time.
      const open = 1 - room.damping * Math.min(1, progress * 2.5) * 0.92
      smooth += open * (random() - smooth)
      out[i] = smooth * Math.exp(-6.9 * progress) * Math.min(1, t / 0.008)
    }
    for (let tap = 0; tap < 6; tap += 1) {
      const at = start + Math.round((0.004 + 0.006 * tap + 0.002 * channel) * rate * Math.max(1, room.decay))
      if (at < length) out[at] = out[at]! + 0.7 * 0.75 ** tap * (tap % 2 ? -1 : 1)
    }
  }
  // Unit energy, so the types differ in shape and length rather than loudness.
  let energy = 0
  for (const v of out) energy += v * v
  const scale = 1 / Math.sqrt(energy || 1)
  for (let i = 0; i < length; i += 1) out[i] = out[i]! * scale
  return out
}

const cache = new WeakMap<BaseAudioContext, Map<ReverbType, AudioBuffer>>()

function impulseBuffer(context: BaseAudioContext, type: ReverbType) {
  let byType = cache.get(context)
  if (!byType) cache.set(context, (byType = new Map()))
  let buffer = byType.get(type)
  if (!buffer) {
    const rate = context.sampleRate || 44100
    const left = impulse(type, 0, rate)
    buffer = context.createBuffer(2, left.length, rate)
    buffer.getChannelData(0).set(left)
    buffer.getChannelData(1).set(impulse(type, 1, rate))
    byType.set(type, buffer)
  }
  return buffer
}

export function buildReverb(context: BaseAudioContext, settings: Chain['reverb']) {
  const r = rack(context)
  const input = r.gain()
  const output = r.gain()
  const dry = r.gain()
  const wet = r.gain()
  const convolver = r.keep(context.createConvolver())
  convolver.normalize = false
  convolver.buffer = impulseBuffer(context, REVERB_TYPES[settings.type]!)
  const low = r.filter('highpass', 20, -3)
  const high = r.filter('lowpass', 16000, -3)
  input.connect(dry)
  dry.connect(output)
  input.connect(convolver)
  convolver.connect(low)
  low.connect(high)
  high.connect(wet)
  wet.connect(output)

  const update = (s: Chain['reverb']) => {
    const mix = s.mix / 10
    ramp(context, dry.gain, Math.cos((mix * Math.PI) / 2))
    ramp(context, wet.gain, Math.sin((mix * Math.PI) / 2) * 1.2)
    const tone = REVERB_TONES[s.tone]
    // Bright trims the low end and keeps the top; Dark dulls the top.
    ramp(context, low.frequency, tone === 'Bright' ? 450 : 20)
    ramp(context, high.frequency, tone === 'Dark' ? 1700 : tone === 'Bright' ? 18000 : 7500)
  }
  update(settings)
  return { input, output, update, dispose: r.dispose }
}
