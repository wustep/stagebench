/**
 * The Clav, Digital and Misc instruments, computed from formulas when first
 * needed. These are synthesis, not recordings.
 */
import type { SynthKind } from './library'
import type { SampleZone } from './types'

/** One rendered note serves the two keys either side of it. */
export const synthRoot = (note: number) => Math.round(note / 4) * 4

const DURATION: Record<SynthKind, number> = {
  clavinet: 2.2,
  harpsichord: 3,
  fm: 3.5,
  layer: 4,
  marimba: 1.6,
  vibes: 4.5,
}

/** Deterministic noise, so every run renders the same buffers. */
export function noise(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state ^= state << 13
    state >>>= 0
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return (state / 0xffffffff) * 2 - 1
  }
}

/** Karplus-Strong plucked string with a fractional-delay tuning stage. */
function pluck(out: Float32Array, rate: number, frequency: number, sustain: number, brightness: number, pickup: number, seed: number) {
  const period = rate / frequency
  const length = Math.max(2, Math.floor(period - 0.5))
  const fraction = period - 0.5 - length
  const coefficient = (1 - fraction) / (1 + fraction)
  const line = new Float32Array(length)
  const random = noise(seed)
  let previous = 0
  for (let i = 0; i < length; i += 1) {
    previous += brightness * (random() - previous)
    line[i] = previous
  }
  // Picking position: subtracting a delayed copy notches the spectrum.
  const excitation = Float32Array.from(line)
  const offset = Math.max(1, Math.round(length * pickup))
  for (let i = 0; i < length; i += 1) line[i] = excitation[i]! - excitation[(i + offset) % length]!
  const feedback = Math.exp(-6.9 / (sustain * frequency))
  let at = 0
  let last = 0
  let passIn = 0
  let passOut = 0
  for (let i = 0; i < out.length; i += 1) {
    const value = line[at]!
    out[i] = out[i]! + value
    const damped = feedback * 0.5 * (value + last)
    last = value
    passOut = coefficient * damped + passIn - coefficient * passOut
    passIn = damped
    line[at] = passOut
    at = (at + 1) % length
  }
}

function partial(out: Float32Array, rate: number, frequency: number, level: number, decay: number) {
  if (frequency > rate * 0.45) return
  const step = (2 * Math.PI * frequency) / rate
  const fall = Math.exp(-1 / (decay * rate))
  let envelope = level
  for (let i = 0; i < out.length; i += 1) {
    out[i] = out[i]! + envelope * Math.sin(step * i)
    envelope *= fall
  }
}

export function renderSynth(kind: SynthKind, note: number, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(DURATION[kind] * rate))
  const f = 440 * 2 ** ((note - 69) / 12)
  // High notes die away sooner than low ones.
  const register = 2 ** ((60 - note) / 36)
  switch (kind) {
    case 'clavinet':
      pluck(out, rate, f, 1.6 * register, 0.9, 0.12, note * 31 + 1)
      break
    case 'harpsichord':
      pluck(out, rate, f, 2.6 * register, 1, 0.08, note * 37 + 5)
      pluck(out, rate, f * 2, 1.8 * register, 1, 0.1, note * 41 + 9)
      break
    case 'fm': {
      const w = (2 * Math.PI * f) / rate
      for (let i = 0; i < out.length; i += 1) {
        const t = i / rate
        const index = 2.4 * Math.exp(-t / (0.35 * register)) + 0.3
        const tine = 0.25 * Math.exp(-t / 0.08) * Math.sin(14 * w * i)
        out[i] = (Math.sin(w * i + index * Math.sin(w * i)) + tine) * Math.exp(-t / (1.3 * register))
      }
      break
    }
    case 'layer':
      for (let h = 1; h <= 10; h += 1) partial(out, rate, f * h * (1 + 0.0004 * h * h), 1 / h ** 1.3, (1.6 * register) / h ** 0.4)
      // A soft detuned pad under the piano.
      for (const detune of [0.996, 1.004]) {
        for (let h = 1; h <= 5; h += 1) partial(out, rate, f * detune * h, 0.22 / h, 3.5 * register)
      }
      break
    case 'marimba':
      partial(out, rate, f, 1, 0.45 * register)
      partial(out, rate, f * 3.93, 0.45, 0.09 * register)
      partial(out, rate, f * 9.6, 0.2, 0.03 * register)
      break
    case 'vibes': {
      partial(out, rate, f, 1, 2.4 * register)
      partial(out, rate, f * 4, 0.3, 0.6 * register)
      partial(out, rate, f * 10, 0.12, 0.15 * register)
      for (let i = 0; i < out.length; i += 1) out[i] = out[i]! * (0.75 + 0.25 * Math.sin((2 * Math.PI * 5.2 * i) / rate))
      break
    }
  }
  let peak = 0
  for (const v of out) peak = Math.max(peak, Math.abs(v))
  const scale = peak ? 0.7 / peak : 1
  const attack = Math.round(rate * 0.0015)
  const fade = Math.round(out.length * 0.2)
  for (let i = 0; i < out.length; i += 1) {
    const edge = Math.min(1, i / attack, (out.length - i) / fade)
    out[i] = out[i]! * scale * edge
  }
  return out
}

export function synthZone(context: BaseAudioContext, kind: SynthKind, root: number): { zone: SampleZone; buffer: AudioBuffer } {
  const rate = context.sampleRate || 44100
  const data = renderSynth(kind, root, rate)
  const head = Math.min(data.length, Math.round(rate * 0.35))
  let sum = 0
  for (let i = 0; i < head; i += 1) sum += data[i]! * data[i]!
  const buffer = context.createBuffer(1, data.length, rate)
  buffer.getChannelData(0).set(data)
  const rmsDb = 10 * Math.log10(sum / head + 1e-20)
  return { zone: { root, layer: 8, url: `generated:${kind}:${root}`, rmsDb, cents: 0 }, buffer }
}
