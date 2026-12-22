import type { ModelId } from '../state/models'

/**
 * Generated instruments: the Clav, Digital and Misc types. Each note is computed once, as a sum of decaying
 * partials or by frequency modulation, into a buffer that then plays like a sample. None of this is a
 * recording and nothing here is bundled as a file.
 */
export type GeneratedId = Extract<ModelId, 'clav-a' | 'clav-b' | 'clav-c' | 'clav-d' | 'harpsichord' | 'fm-tines' | 'digital-layer' | 'marimba' | 'vibraphone'>
export const GENERATED_RATE = 44100

interface Partial { hz: number; level: number; tau: number; phase?: number }
interface Tone { seconds: number; partials: Partial[]; attack: number }

const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Adds one exponentially decaying sine with a two-multiply recurrence, stopping once it is inaudible. */
function addPartial(out: Float32Array, { hz, level, tau, phase = 0 }: Partial) {
  if (hz >= GENERATED_RATE * 0.45 || level === 0) return
  const w = (2 * Math.PI * hz) / GENERATED_RATE
  const decay = Math.exp(-1 / (tau * GENERATED_RATE))
  const [a, b] = [2 * Math.cos(w) * decay, decay * decay]
  const length = Math.min(out.length, Math.ceil(tau * GENERATED_RATE * 9))
  let previous = (level * Math.sin(phase - w)) / decay
  let current = level * Math.sin(phase)
  for (let i = 0; i < length; i++) {
    out[i]! += current
    const next = a * current - b * previous
    previous = current
    current = next
  }
}

/** Struck clavinet string, read by one pickup or two. The position of a pickup decides which partials it hears. */
function clavinet(midi: number, force: number, neck: number, bridge: number): Tone {
  const base = frequency(midi)
  const partials: Partial[] = []
  for (let n = 1; n <= 48 && base * n < 12000; n++) {
    const strike = Math.sin(n * Math.PI * 0.94) / n ** (0.62 - 0.3 * force)
    const heard = neck * Math.sin(n * Math.PI * 0.29) + bridge * Math.sin(n * Math.PI * 0.11) * 1.5
    const tau = (1.7 * 2 ** ((48 - midi) / 26)) / (1 + 0.09 * n)
    partials.push({ hz: base * n * Math.sqrt(1 + 0.00012 * n * n), level: strike * heard / (1 + (base * n) / (3500 + 5500 * force)), tau })
  }
  return { seconds: 4, partials, attack: 0.0008 }
}

/** Two choirs an octave apart, plucked near the end of the string; the pluck has almost no dynamics. */
function harpsichord(midi: number, force: number): Tone {
  const partials: Partial[] = []
  for (const [choir, level, cents] of [[1, 1, 0], [2, 0.5, 3]] as const) {
    const base = frequency(midi) * choir * 2 ** (cents / 1200)
    for (let n = 1; n <= 40 && base * n < 14000; n++) {
      partials.push({ hz: base * n, level: (level * Math.sin(n * Math.PI * 0.13)) / n ** (0.75 - 0.08 * force), tau: (1.5 * 2 ** ((55 - midi) / 24)) / (1 + 0.045 * n), phase: n })
    }
  }
  return { seconds: 5, partials, attack: 0.0004 }
}

/** Wooden and metal bars: the overtones sit at 4 and about 10 times the fundamental. */
function mallet(midi: number, force: number, kind: 'marimba' | 'vibraphone'): Tone {
  const base = frequency(midi)
  const ring = 2 ** ((60 - midi) / 20)
  const click = 0.35 + 0.9 * force
  return kind === 'marimba'
    ? { seconds: Math.min(3, 2.4 * ring), attack: 0.0015, partials: [
      { hz: base, level: 1, tau: 0.34 * ring }, { hz: base * 3.93, level: 0.42 * click, tau: 0.075 * ring },
      { hz: base * 9.6, level: 0.2 * click * click, tau: 0.026 * ring }, { hz: base * 16.2, level: 0.1 * click * click, tau: 0.009 }, { hz: 410, level: 0.12 * click, tau: 0.016 },
    ] }
    : { seconds: 6, attack: 0.001, partials: [
      { hz: base, level: 1, tau: 1.9 * ring ** 0.6 }, { hz: base * 4.0, level: 0.3 * click, tau: 0.55 * ring ** 0.6 },
      { hz: base * 10.05, level: 0.16 * click * click, tau: 0.12 }, { hz: base * 17.4, level: 0.07 * click * click, tau: 0.03 },
    ] }
}

/** Frequency-modulated pairs: a warm body and a bell whose brightness follows the force. */
function fmTines(midi: number, force: number): Float32Array {
  const base = frequency(midi)
  const out = new Float32Array(Math.round(GENERATED_RATE * Math.min(7, 6 * 2 ** ((60 - midi) / 40))))
  const step = (2 * Math.PI) / GENERATED_RATE
  const body = 2.2 * 2 ** ((60 - midi) / 30)
  const bell = Math.min(14, Math.max(4, Math.floor(9000 / base)))
  for (let i = 0; i < out.length; i++) {
    const t = i / GENERATED_RATE
    const w = base * step * i
    const soft = Math.sin(w + (0.35 + 0.9 * force) * Math.exp(-t / (body * 0.5)) * Math.sin(w * 1.0007)) * Math.exp(-t / body)
    const detuned = Math.sin(w * 1.0024 + 0.5 * force * Math.exp(-t / 0.6) * Math.sin(w * 3)) * Math.exp(-t / (body * 0.8))
    const ping = base * bell * 1.3 < 16000 ? Math.sin(w + (0.2 + 1.5 * force) * Math.exp(-t / 0.09) * Math.sin(w * bell)) * Math.exp(-t / 0.5) : 0
    out[i] = 0.6 * soft + 0.35 * detuned + 0.45 * ping
  }
  return out
}

/** A plain digital piano tone with a slow pad underneath, wider than it is loud. */
function digitalLayer(midi: number, force: number): [Float32Array, Float32Array] {
  const base = frequency(midi)
  const length = GENERATED_RATE * 7
  const piano = new Float32Array(length)
  for (let n = 1; n <= 18 && base * n < 11000; n++) {
    addPartial(piano, { hz: base * n * Math.sqrt(1 + 0.0004 * n * n), level: (1 / n ** (1.75 - 0.75 * force)) * (n === 7 ? 0.2 : 1), tau: (1.9 * 2 ** ((60 - midi) / 26)) / (1 + 0.22 * n) })
  }
  return [0, 1].map((side) => {
    const pad = new Float32Array(length)
    for (const cents of side ? [-6, 4] : [-4, 7]) {
      for (let n = 1; n <= 8 && base * n < 5000; n++) addPartial(pad, { hz: base * n * 2 ** (cents / 1200), level: 0.5 / n ** 1.5, tau: 4.2, phase: n * (side + 1) + cents })
    }
    return piano.map((value, i) => value + pad[i]! * 0.55 * Math.min(1, i / GENERATED_RATE / 0.55))
  }) as [Float32Array, Float32Array]
}

function build({ seconds, partials, attack }: Tone): Float32Array {
  const out = new Float32Array(Math.round(seconds * GENERATED_RATE))
  for (const partial of partials) addPartial(out, partial)
  const rise = Math.max(1, Math.round(attack * GENERATED_RATE))
  for (let i = 0; i < rise; i++) out[i]! *= i / rise
  return out
}

const RECIPES: Record<GeneratedId, (midi: number, force: number) => Float32Array | [Float32Array, Float32Array]> = {
  'clav-a': (midi, force) => build(clavinet(midi, force, 1, 0)),
  'clav-b': (midi, force) => build(clavinet(midi, force, 0, 1)),
  'clav-c': (midi, force) => build(clavinet(midi, force, 0.8, 0.8)),
  'clav-d': (midi, force) => build(clavinet(midi, force, 0.8, -0.95)),
  harpsichord: (midi, force) => build(harpsichord(midi, force)),
  'fm-tines': fmTines,
  'digital-layer': digitalLayer,
  marimba: (midi, force) => build(mallet(midi, force, 'marimba')),
  vibraphone: (midi, force) => build(mallet(midi, force, 'vibraphone')),
}

/** Loudness every note is brought to, matching the recorded sets after their own level correction. */
const TARGET_DB = -23
export function renderTone(id: GeneratedId, midi: number, force: number): Float32Array<ArrayBuffer>[] {
  const made = RECIPES[id](midi, force)
  const channels = (Array.isArray(made) ? made : [made]) as Float32Array<ArrayBuffer>[]
  // Short mallet tones are judged over a shorter window, or they would come out far too loud.
  const window = Math.round(GENERATED_RATE * (id === 'marimba' ? 0.2 : 0.4))
  const power = channels.reduce((sum, channel) => sum + channel.subarray(0, window).reduce((total, value) => total + value * value, 0) / window, 0) / channels.length
  // The keyboard gets gently quieter towards the top, like the recorded pianos.
  const scale = 10 ** ((TARGET_DB - Math.max(0, midi - 60) * 0.12) / 20) / Math.sqrt(power + 1e-12)
  const fade = Math.round(GENERATED_RATE * 0.3)
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i++) channel[i]! *= scale * Math.min(1, (channel.length - i) / fade)
  }
  return channels
}
