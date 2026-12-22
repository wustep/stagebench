import type { OrganModel } from '../state/organ'
import { registerOn } from '../state/organ'
import { connect, curve, dbToGain, glide, type Kit } from './graph'
import type { PipeId } from './sampleSets'

/** What one drawbar adds to a key: tones at these distances from it, in semitones. */
export interface Rank { semitones: number; wave: WaveId; level?: number }
export type WaveId = 'wheel' | 'bass' | 'divider' | 'flute' | 'pulse' | 'reed' | 'brass' | 'fallback'
/** Harmonic levels of each generator. */
const WAVES: Record<WaveId, readonly number[]> = {
  // Tonewheels are close to pure; the drive and the amplifier add the rest.
  wheel: [1, 0.012, 0.018, 0.004],
  bass: [1, 0.34, 0.16, 0.05, 0.03],
  divider: [1, 0.55, 0.42, 0.3, 0.24, 0.2, 0.16, 0.14, 0.12, 0.1, 0.09, 0.08, 0.07, 0.06, 0.05, 0.05],
  flute: [1, 0, 0.14, 0, 0.05, 0, 0.03],
  pulse: Array.from({ length: 40 }, (_, i) => Math.sin((i + 1) * Math.PI * 0.13) / (i + 1) / 0.4),
  reed: Array.from({ length: 28 }, (_, i) => Math.sin((i + 1) * Math.PI * 0.32) / (i + 1)),
  brass: Array.from({ length: 28 }, (_, i) => 0.9 / (i + 1)),
  // Plain organ-pipe-like tone, only heard until the recordings arrive.
  fallback: [1, 0.3, 0.12, 0.05],
}
export const periodicWave = (context: BaseAudioContext, id: WaveId) => {
  const harmonics = WAVES[id]
  return context.createPeriodicWave(new Float32Array(harmonics.length + 1), Float32Array.of(0, ...harmonics), { disableNormalization: true })
}

/** How a model turns nine drawbars into sound. */
export interface Voicing {
  ranks: ReadonlyArray<readonly Rank[]>
  /** Which recorded ranks to play instead of the waves. */
  recording?: PipeId
  /** Time constants of a key going down and coming up, and how far contacts are apart, in seconds. */
  attack: number
  release: number
  bounce: number
  /** Level of the noise the key contacts make. */
  click: number
  /** Loudness of the whole model. */
  level: number
  /** Tonewheels run out at the ends of the keyboard and repeat an octave. */
  fold?: readonly [low: number, high: number]
  /** Fixed tone of each drawbar or register, in front of its level. */
  register?(kit: Kit, bar: number): BiquadFilterNode | null
  /** The body of the instrument. Returns where the drawbars feed in and what comes out. */
  body(kit: Kit, bars: readonly number[]): { input: AudioNode; output: AudioNode; update(bars: readonly number[]): void }
}

/** Every step pulled is 3 dB; morphs may stop in between. */
export const drawbarGain = (position: number) => (position <= 0 ? 0 : position < 1 ? position * dbToGain(-21) : dbToGain(-3 * (8 - position)))
export const barGain = (model: OrganModel, position: number) => (model === 'Farf' ? Number(registerOn(position)) * 0.8 : drawbarGain(position))

const HARMONICS = [-12, 7, 0, 12, 19, 24, 28, 31, 36]
const single = (wave: WaveId) => (semitones: number): readonly Rank[] => [{ semitones, wave }]
const through = (...filters: ReadonlyArray<readonly [BiquadFilterType, number, number, number]>): Voicing['body'] => (kit) => {
  const nodes = filters.map(([type, hz, q, gain]) => kit.filter(type, hz, q, gain))
  connect(...nodes)
  return { input: nodes[0]!, output: nodes.at(-1)!, update: () => undefined }
}

const pipes = (recording: PipeId): Voicing => ({
  ranks: HARMONICS.map(single('fallback')), recording, attack: 0.012, release: 0.07, bounce: 0.004, click: 0, level: 0.62, fold: [24, 103],
  body: through(['highpass', 28, 0, 0]),
})
/** Register: [semitones, wave, filter, its frequency, Q, gain, level]. */
const FARF: ReadonlyArray<readonly [number, WaveId, BiquadFilterType, number, number, number, number]> = [
  [-12, 'divider', 'lowpass', 420, 0, 0, 1.3], [-12, 'pulse', 'highpass', 700, 3, 0, 1.1], [0, 'flute', 'lowpass', 1500, 0, 0, 1.1],
  [0, 'reed', 'peaking', 1100, 1.4, 11, 0.55], [0, 'brass', 'lowpass', 2600, 5, 0, 0.75], [0, 'pulse', 'highpass', 1300, 3, 0, 1.2],
  [12, 'flute', 'lowpass', 2600, 0, 0, 0.9], [12, 'pulse', 'highpass', 2200, 3, 0, 1.1], [19, 'flute', 'lowpass', 3600, 0, 0, 0.75],
]

export const VOICINGS: Record<OrganModel, Voicing> = {
  B3: {
    ranks: HARMONICS.map(single('wheel')), attack: 0.0007, release: 0.0016, bounce: 0.0035, click: 0.05, level: 1, fold: [24, 114],
    // The valve preamplifier rounds full chords off instead of letting them grow without end.
    body(kit) {
      const [input, valve, output] = [kit.filter('highpass', 45, 0), kit.shaper(curve('organ-valve', (x) => Math.tanh(x * 4 * 1.2) / 1.2)), kit.filter('lowpass', 7500, 0)]
      connect(input, kit.filter('peaking', 1800, 0.6, 2), kit.gain(1 / 4), valve, output)
      return { input, output, update: () => undefined }
    },
  },
  'B3 Bass': {
    // Only the 16' and 8' bars exist on the pedals.
    ranks: HARMONICS.map((semitones, bar) => (bar === 0 || bar === 2 ? [{ semitones, wave: 'bass' as const }] : [])),
    attack: 0.002, release: 0.02, bounce: 0.002, click: 0.02, level: 1.25, fold: [24, 84],
    body: through(['lowpass', 900, 0, 0]),
  },
  Vox: {
    ranks: [
      ...[-12, 0, 12, 24].map(single('divider')),
      // The three mixtures.
      [19, 28].map((semitones) => ({ semitones, wave: 'divider' as const, level: 0.6 })),
      [24, 31].map((semitones) => ({ semitones, wave: 'divider' as const, level: 0.55 })),
      [19, 24, 28, 36].map((semitones) => ({ semitones, wave: 'divider' as const, level: 0.42 })), [], [],
    ],
    attack: 0.0012, release: 0.003, bounce: 0.001, click: 0.015, level: 0.95, fold: [24, 117],
    // The last drawbar goes from a soft, filtered tone to the bright, unfiltered one.
    body(kit, bars) {
      const mix = (position: number) => (position / 8) * (Math.PI / 2)
      const [input, output] = [kit.gain(), kit.gain()]
      const [soft, bright] = [kit.gain(Math.cos(mix(bars[8]!))), kit.gain(Math.sin(mix(bars[8]!)) * 1.15)]
      connect(input, kit.filter('highshelf', 700, 0, -26), kit.filter('lowpass', 2600, 0), soft, output)
      connect(input, kit.filter('highpass', 180, 0), kit.filter('peaking', 2800, 0.7, 5), bright, output)
      return { input, output, update(next) {
        glide(soft.gain, Math.cos(mix(next[8]!)), kit.clock.now())
        glide(bright.gain, Math.sin(mix(next[8]!)) * 1.15, kit.clock.now())
      } }
    },
  },
  Farf: {
    ranks: FARF.map(([semitones, wave, , , , , level]) => [{ semitones, wave, level }]),
    attack: 0.0015, release: 0.004, bounce: 0.001, click: 0.012, level: 0.6, fold: [24, 117],
    register: (kit, bar) => { const [, , type, hz, q, gain] = FARF[bar]!; return kit.filter(type, hz, q, gain) },
    body: through(['highpass', 60, 0, 0], ['lowpass', 8500, 0, 0]),
  },
  'Pipe 1': pipes('pipe-flute'),
  'Pipe 2': pipes('pipe-principal'),
}
