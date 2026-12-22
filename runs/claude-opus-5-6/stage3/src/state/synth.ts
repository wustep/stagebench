import type { Zones } from './keyboard'
import type { SoundState } from './sound'

export const SYNTH_LAYERS = ['A', 'B', 'C'] as const
export type SynthLayerId = (typeof SYNTH_LAYERS)[number]

export const WAVE_CATEGORIES = ['Pure', 'Sync', 'Multi', 'Super', 'FM-H'] as const
export type WaveCategory = (typeof WAVE_CATEGORIES)[number]
export const WAVES = {
  Pure: ['Sine', 'Triangle', 'Saw', 'Square', 'Pulse 33', 'Pulse 10', 'White Noise'],
  Sync: ['Sync Saw', 'Sync Square'],
  Multi: ['Multi Saw', 'Multi Saw 8ve'],
  Super: ['Super Saw', 'Super Square'],
  'FM-H': ['FM 2-op'],
} as const satisfies Record<WaveCategory, readonly string[]>
export type WaveName = (typeof WAVES)[WaveCategory][number]
export const categoryOf = (wave: WaveName): WaveCategory => WAVE_CATEGORIES.find((category) => (WAVES[category] as readonly string[]).includes(wave))!
/** What the Osc Ctrl knob does to each category (manual p. 29 and 30). */
export const OSC_CTRL: Record<WaveCategory, string> = { Pure: 'No effect', Sync: 'Sync pitch', Multi: 'Detune', Super: 'Detune', 'FM-H': 'FM amount' }
/** Frequency of the FM modulator as a multiple of the carrier's. */
export const FM_PARTIALS = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24] as const

export const FILTER_TYPES = ['LP12', 'LP24', 'HP', 'BP'] as const
export type FilterType = (typeof FILTER_TYPES)[number]
export const TRACKING = ['Off', '1/3', '2/3', '1'] as const
export const DRIVE = ['Off', '1', '2', '3'] as const
export const LFO_WAVES = ['Triangle', 'Saw down', 'Saw up', 'Square', 'Sample & Hold'] as const
export type LfoWave = (typeof LFO_WAVES)[number]
export const LFO_DESTINATIONS = ['Off', 'Osc Pitch', 'Osc Ctrl', 'Filter Freq'] as const
export type LfoDestination = (typeof LFO_DESTINATIONS)[number]
export const VOICE_MODES = ['Poly', 'Mono', 'Legato'] as const
export const PRIORITIES = ['Off', 'Low', 'High'] as const
export const ARP_MODES = ['Poly', 'Arp', 'Gate'] as const
export type ArpMode = (typeof ARP_MODES)[number]
export const DIRECTIONS = ['Up', 'Down', 'Up/Down', 'Random'] as const
export type Direction = (typeof DIRECTIONS)[number]
/** The vibrato selector's positions as printed. Pedal and Aftertouch are not offered; the button skips them. */
export const VIBRATO_MODES = ['Off', 'On', 'Pedal', 'Delay', 'Aftertouch', 'Wheel'] as const
export const VIBRATO_OFFERED = [0, 1, 5, 3] as const
export const VIBRATO_DELAYS = [0.2, 0.7, 1.2, 2] as const

/** Dial positions, 0 to 60, for attack, decay and release. */
export interface Envelope { attack: number; decay: number; release: number }
export const ENV_STEPS = 60
export type Quarter = 0 | 1 | 2 | 3

export interface SynthLayer {
  on: boolean
  level: number
  octave: -1 | 0 | 1
  zones: Zones
  wave: WaveName
  /** Index into FM_PARTIALS. */
  partial: number
  coarse: number
  fine: number
  oscCtrl: number
  oscEnv: Envelope & { amount: number; velocity: boolean; toPitch: boolean }
  filter: { on: boolean; type: FilterType; tracking: Quarter; drive: Quarter; freq: number; res: number }
  filterEnv: Envelope & { amount: number; velocity: boolean }
  ampEnv: Envelope & { velocity: Quarter }
  lfo: { wave: LfoWave; destination: LfoDestination; rate: number; sync: boolean; amount: number }
  voice: { mode: (typeof VOICE_MODES)[number]; priority: (typeof PRIORITIES)[number]; glide: number; unison: Quarter }
  vibrato: { mode: (typeof VIBRATO_MODES)[number]; rate: number; amount: number; delay: number }
  arp: { run: boolean; mode: ArpMode; rate: number; sync: boolean; range: number; direction: Direction; kbSync: boolean }
}
export interface SynthState {
  on: boolean
  sustPed: boolean
  pitchStick: boolean
  kbHold: boolean
  focus: SynthLayerId
  layers: Readonly<Record<SynthLayerId, SynthLayer>>
}
/** What the Synth display and its three dials are showing. */
export const SYNTH_PAGES = ['waveform', 'pitch', 'oscEnv', 'filter', 'filterEnv', 'ampEnv', 'lfo', 'arp', 'vibrato'] as const
export type SynthPage = (typeof SYNTH_PAGES)[number]

/** Knob positions and the waveform are the photo's. */
export const SYNTH_LAYER: SynthLayer = {
  on: true, level: 9.7, octave: 0, zones: [0, 3], wave: 'Super Saw', partial: 1, coarse: 0, fine: 0, oscCtrl: 3.5,
  oscEnv: { attack: 0, decay: 36, release: 24, amount: 3.5, velocity: false, toPitch: false },
  filter: { on: true, type: 'LP24', tracking: 1, drive: 0, freq: 3.3, res: 5 },
  filterEnv: { attack: 0, decay: 42, release: 34, amount: 4.8, velocity: false },
  ampEnv: { attack: 6, decay: ENV_STEPS, release: 30, velocity: 2 },
  lfo: { wave: 'Triangle', destination: 'Off', rate: 3.5, sync: false, amount: 6.9 },
  voice: { mode: 'Poly', priority: 'Off', glide: 7.4, unison: 2 },
  vibrato: { mode: 'Off', rate: 5.5, amount: 4, delay: 1 },
  arp: { run: false, mode: 'Arp', rate: 6, sync: false, range: 4.9, direction: 'Up', kbSync: true },
}
export const initialSynth = (): SynthState => ({
  on: false, sustPed: true, pitchStick: true, kbHold: false, focus: 'A',
  layers: { A: SYNTH_LAYER, B: { ...SYNTH_LAYER, on: false, level: 1.9 }, C: { ...SYNTH_LAYER, on: false, level: 7 } },
})
/** Sound Init: everything but the waveform and what belongs to the keyboard goes back to a plain, open sound. */
export const plainSynth = ({ on, level, octave, zones, wave }: SynthLayer): SynthLayer => ({
  ...SYNTH_LAYER, on, level, octave, zones, wave, oscCtrl: 0,
  oscEnv: { ...SYNTH_LAYER.oscEnv, amount: 0 }, filter: { on: true, type: 'LP24', tracking: 0, drive: 0, freq: 10, res: 0 },
  filterEnv: { ...SYNTH_LAYER.filterEnv, amount: 0 }, ampEnv: { attack: 0, decay: ENV_STEPS, release: 12, velocity: 1 },
  voice: { mode: 'Poly', priority: 'Off', glide: 0, unison: 0 },
})

// ---- physical units --------------------------------------------------------------------------------

export const attackSeconds = (step: number) => 0.001 * 10_000 ** (step / ENV_STEPS)
/** Fully clockwise the decay never ends: sustain. */
export const decaySeconds = (step: number) => (step >= ENV_STEPS ? Infinity : 0.01 * 3000 ** (step / (ENV_STEPS - 1)))
export const releaseSeconds = (step: number) => 0.005 * 3000 ** (step / ENV_STEPS)
export const cutoffHz = (knob: number) => 20 * 1000 ** (knob / 10)
export const lfoHz = (knob: number) => 0.05 * 800 ** (knob / 10)
/** Seconds the pitch takes to glide one octave; zero is no glide. */
export const glideSeconds = (knob: number) => (knob <= 0 ? 0 : 0.02 * 100 ** (knob / 10))
export const arpBpm = (knob: number) => Math.round(30 * 10 ** (knob / 10))
/** Note values as [name, length in quarter notes], slow to fast. */
export const ARP_DIVISIONS = [['1/2', 2], ['1/2T', 4 / 3], ['1/4', 1], ['1/4T', 2 / 3], ['1/8', 1 / 2], ['1/8T', 1 / 3], ['1/16', 1 / 4], ['1/16T', 1 / 6]] as const
/** Range knob in semitones above the played notes, following the marks printed around it: 0, 1, 2, 3, 4 octaves. */
const RANGE_MARKS = [0, 45, 103, 167, 225].map((degrees) => degrees / 27)
export function rangeSemitones(knob: number) {
  const at = RANGE_MARKS.findIndex((mark, i) => knob < (RANGE_MARKS[i + 1] ?? Infinity) && knob >= mark)
  if (at >= RANGE_MARKS.length - 1) return 48
  return Math.round(12 * (at + (knob - RANGE_MARKS[at]!) / (RANGE_MARKS[at + 1]! - RANGE_MARKS[at]!)))
}

// ---- editing ---------------------------------------------------------------------------------------

export const editSynth = (state: SoundState, change: Partial<SynthState>): SoundState => ({ ...state, synth: { ...state.synth, ...change } })
export const editSynthLayer = (state: SoundState, change: Partial<SynthLayer>, layer = state.synth.focus): SoundState =>
  editSynth(state, { layers: { ...state.synth.layers, [layer]: { ...state.synth.layers[layer], ...change } } })
type Group = 'oscEnv' | 'filter' | 'filterEnv' | 'ampEnv' | 'lfo' | 'voice' | 'vibrato' | 'arp'
/** Edits one group of settings, such as the filter's. */
export const editSynthGroup = <K extends Group>(state: SoundState, group: K, change: Partial<SynthLayer[K]>, layer = state.synth.focus): SoundState =>
  editSynthLayer(state, { [group]: { ...state.synth.layers[layer][group], ...change } }, layer)
