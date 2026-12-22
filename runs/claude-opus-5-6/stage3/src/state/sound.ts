import { initialSplit, type SplitState, type TransposeState, type Zones } from './keyboard'
import { modelsOf, type ModelId, type PianoModel, type PianoType } from './models'
import type { MorphState } from './morph'
import { initialOrgan, type OrganState } from './organ'
import type { Desk, Library, SceneState } from './programs'
import { initialSynth, type SynthState } from './synth'

/**
 * The canonical sound state: everything the audio engine plays from and the panel shows. Plain immutable
 * data in panel units (knobs 0 to 10), so both sides read the same numbers.
 */
export const LAYERS = ['A', 'B'] as const
export type LayerId = (typeof LAYERS)[number]

export interface PianoLayer {
  on: boolean
  /** Fader, 0 to 10. */
  level: number
  octave: -1 | 0 | 1
  zones: Zones
  type: PianoType
  /** The model last used in each type, so stepping through the types comes back to it. */
  models: Readonly<Record<PianoType, number>>
  timbre: number
  unison: 0 | 1 | 2 | 3
  /** 0 heavy, 1 medium, 2 light. */
  touch: 0 | 1 | 2
  dynComp: 0 | 1 | 2 | 3
  softRelease: boolean
  stringRes: boolean
}
export interface PianoState {
  on: boolean
  sustPed: boolean
  pitchStick: boolean
  focus: LayerId
  layers: Readonly<Record<LayerId, PianoLayer>>
}

export const MOD1_TYPES = ['A-Pan', 'Tremolo', 'Ring Mod', 'A-Wah', 'Wah', 'Pump'] as const
export const MOD2_TYPES = ['Phaser', 'Flanger', 'Chorus', 'Vibe', 'Ensemble', 'Spin'] as const
export const AMP_TYPES = ['EQ only', 'Twin', 'JC', 'Small', 'To Rotary', 'LP24 Filter', 'HP24 Filter'] as const
export const REVERB_TYPES = ['Spring', 'Booth', 'Room', 'Stage', 'Hall', 'Cathedral'] as const
export const DELAY_FILTERS = ['Off', 'LP', 'HP', 'BP'] as const
export const REVERB_TONES = ['Neutral', 'Bright', 'Dark'] as const
export type Mod1Type = (typeof MOD1_TYPES)[number]
export type Mod2Type = (typeof MOD2_TYPES)[number]
export type AmpType = (typeof AMP_TYPES)[number]
export type ReverbType = (typeof REVERB_TYPES)[number]
export type DelayFilter = (typeof DELAY_FILTERS)[number]
export type ReverbTone = (typeof REVERB_TONES)[number]

/** One layer's complete set of effect settings. */
export interface FxChain {
  mod1: { on: boolean; type: Mod1Type; rate: number; amount: number; sync: boolean }
  mod2: { on: boolean; type: Mod2Type; rate: number; amount: number }
  /** `ms` is the free-running time; `rate` picks the note value while `sync` is on. */
  delay: { on: boolean; ms: number; rate: number; sync: boolean; feedback: number; mix: number; filter: DelayFilter; pingPong: boolean }
  amp: { on: boolean; type: AmpType; drive: number; bass: number; mid: number; freq: number; treble: number }
  comp: { on: boolean; amount: number; fast: boolean }
  reverb: { on: boolean; type: ReverbType; tone: ReverbTone; mix: number }
}
export type UnitId = keyof FxChain
/** The order of the units in every chain. The engine wires them from this list. */
export const UNIT_ORDER = ['mod1', 'mod2', 'delay', 'amp', 'comp', 'reverb'] as const satisfies readonly UnitId[]

/**
 * Six chains, as on the instrument: the two organ layers share one, every other layer has its own.
 */
export const CHAINS = ['organ', 'pianoA', 'pianoB', 'synthA', 'synthB', 'synthC'] as const
export type ChainId = (typeof CHAINS)[number]
export const GLOBAL_UNITS = ['delay', 'comp', 'reverb'] as const
export type GlobalUnit = (typeof GLOBAL_UNITS)[number]

export interface FxState {
  /** The Layer Effects ON button: off bypasses every unit and the rotary at once. */
  on: boolean
  focus: ChainId
  group: Readonly<{ piano: boolean; synth: boolean }>
  global: Readonly<Record<GlobalUnit, boolean>>
  chains: Readonly<Record<ChainId, FxChain>>
}
export interface RotaryState {
  drive: number
  fast: boolean
  stopMode: boolean
  /** The ORGAN button: sends the organ here. */
  organ: boolean
  /** Between the slow (0) and the fast (1) speed. Only a morph puts it anywhere in between. */
  blend?: number
}

/** Everything a program stores (manual p. 38): all settings on the panel except Master Level. */
export interface ProgramSound {
  piano: PianoState
  organ: OrganState
  synth: SynthState
  fx: FxState
  rotary: RotaryState
  split: SplitState
  scene: SceneState
  morph: MorphState
  /** Master Clock in beats per minute. */
  clock: number
  /** Whether playing after all keys were up restarts the Master Clock. */
  clockSync: boolean
  transpose: TransposeState
}
export const PROGRAM_KEYS = ['piano', 'organ', 'synth', 'fx', 'rotary', 'split', 'scene', 'morph', 'clock', 'clockSync', 'transpose'] as const satisfies ReadonlyArray<keyof ProgramSound>

/** Taps in a row: how many so far, and when the current run of them happened (ms). */
export interface Taps { count: number; times: readonly number[] }

export interface SoundState extends ProgramSound {
  master: number
  /** Pitch stick, -1 to 1. */
  bend: number
  /** Modulation wheel and control pedal, 0 to 10. */
  wheel: number
  pedal: number
  /** Either on-screen Shift button; they are one function. */
  shift: boolean
  tap: Taps
  clockTap: Taps
  /** Counts Panic presses; everything that sounds stops when it changes. */
  panics: number
  /** What the displays and the Program section are doing. Never stored. */
  desk: Desk
  /** The stored programs. */
  library: Library
}

export const pianoChain = (layer: LayerId): ChainId => (layer === 'A' ? 'pianoA' : 'pianoB')
export const modelOf = (layer: PianoLayer): PianoModel => {
  const models = modelsOf(layer.type)
  return models[Math.min(layer.models[layer.type], models.length - 1)]!
}

// Knob positions are the photo's. Every unit starts bypassed so the first note is the plain piano.
const CHAIN: FxChain = {
  mod1: { on: false, type: 'Pump', rate: 2.6, amount: 6.6, sync: false },
  mod2: { on: false, type: 'Chorus', rate: 6.6, amount: 2.8 },
  delay: { on: false, ms: 1500 * (20 / 1500) ** 0.3, rate: 3, sync: false, feedback: 6.7, mix: 2.1, filter: 'LP', pingPong: false },
  amp: { on: false, type: 'Twin', drive: 3.3, bass: 5.3, mid: 6.7, freq: 5, treble: 0 },
  comp: { on: false, amount: 1.5, fast: false },
  reverb: { on: false, type: 'Cathedral', tone: 'Neutral', mix: 6.6 },
}
const LAYER: PianoLayer = {
  on: true, level: 10, octave: 0, zones: [0, 3], type: 'Grand', models: { Grand: 0, Upright: 0, Electric: 0, Clav: 2, Digital: 0, Misc: 0 },
  timbre: 0, unison: 0, touch: 1, dynComp: 0, softRelease: false, stringRes: true,
}

const ENABLED = { piano: { on: true, A: true, B: false }, organ: { on: false, A: true, B: false }, synth: { on: false, A: true, B: false, C: false } }
/** The program the instrument wakes up with: a plain grand piano, everything else ready but off. */
export const initialProgram = (): ProgramSound => ({
  clock: 120, clockSync: false, transpose: { on: false, semitones: 0 }, split: initialSplit(),
  scene: { second: false, other: ENABLED }, morph: { wheel: {}, pedal: {} },
  piano: {
    on: true, sustPed: true, pitchStick: false, focus: 'A',
    layers: { A: LAYER, B: { ...LAYER, on: false, level: 4.3, type: 'Electric' } },
  },
  organ: initialOrgan(), synth: initialSynth(),
  fx: {
    on: true, focus: 'pianoA', group: { piano: false, synth: false }, global: { delay: false, comp: false, reverb: false },
    chains: { organ: CHAIN, pianoA: CHAIN, pianoB: CHAIN, synthA: CHAIN, synthB: CHAIN, synthC: CHAIN },
  },
  rotary: { drive: 1.7, fast: false, stopMode: false, organ: false },
})

// ---- values in physical units ---------------------------------------------------------------------

const exponential = (from: number, to: number) => (knob: number) => from * (to / from) ** (knob / 10)

/** Modulation speed in Hz. Ring modulation reads the same knob as the pitch of its sine wave. */
export const mod1Hz = exponential(0.2, 12)
export const ringHz = exponential(30, 3000)
export const mod2Hz = exponential(0.08, 8)
/** Clockwise is a faster tempo, so a shorter delay. */
export const delayMs = exponential(1500, 20)
export const delayKnob = (ms: number) => (10 * Math.log(ms / 1500)) / Math.log(20 / 1500)
export const DELAY_LIMITS = { min: 20, max: 1500 } as const
/** Follows the marks printed around the knob: 200, 250, 400, 600, 1K, 2K, 4K, 6K, 8K. */
const FREQ_MARKS = [200, 250, 400, 600, 1000, 2000, 4000, 6000, 8000]
export const midHz = (knob: number) => {
  const at = Math.min(FREQ_MARKS.length - 1.0001, Math.max(0, (knob / 10) * (FREQ_MARKS.length - 1)))
  const [low, high] = [FREQ_MARKS[Math.floor(at)]!, FREQ_MARKS[Math.floor(at) + 1]!]
  return low * (high / low) ** (at % 1)
}

/** Note values the clocked knobs step through, slow to fast, as [name, length in quarter notes]. */
export const MOD_DIVISIONS = [['4/1', 16], ['2/1', 8], ['1/1', 4], ['1/2', 2], ['1/4', 1], ['1/8', 1 / 2], ['1/8T', 1 / 3], ['1/16', 1 / 4], ['1/32', 1 / 8]] as const
export const DELAY_DIVISIONS = [
  ['1/2', 2], ['1/4D', 1.5], ['1/2T', 4 / 3], ['1/4', 1], ['1/8D', 0.75], ['1/4T', 2 / 3], ['1/8', 0.5], ['1/16D', 0.375], ['1/8T', 1 / 3], ['1/16', 0.25], ['1/16T', 1 / 6], ['1/32', 0.125],
] as const
type Divisions = ReadonlyArray<readonly [string, number]>
export const divisionAt = (divisions: Divisions, knob: number) => divisions[Math.round((knob / 10) * (divisions.length - 1))]!

/** Only LFO types can follow the clock (manual p. 49). */
export const canSync = (type: Mod1Type) => type === 'A-Pan' || type === 'Tremolo' || type === 'Wah' || type === 'Pump'
export const mod1Rate = (mod1: FxChain['mod1'], clock: number) =>
  mod1.sync && canSync(mod1.type) ? clock / 60 / divisionAt(MOD_DIVISIONS, mod1.rate)[1] : mod1Hz(mod1.rate)
export const delayTimeMs = (delay: FxChain['delay'], clock: number) =>
  delay.sync ? (60_000 / clock) * divisionAt(DELAY_DIVISIONS, delay.rate)[1] : delay.ms

/** Whether a layer's signal currently passes through the rotary speaker. */
export const reachesRotary = ({ fx, rotary }: ProgramSound, id: ChainId) =>
  fx.on && ((id === 'organ' && rotary.organ) || (fx.chains[id].amp.on && fx.chains[id].amp.type === 'To Rotary'))

// ---- editing ------------------------------------------------------------------------------------------

export const editLayer = (state: SoundState, change: Partial<PianoLayer>, layer = state.piano.focus): SoundState => ({
  ...state, piano: { ...state.piano, layers: { ...state.piano.layers, [layer]: { ...state.piano.layers[layer], ...change } } },
})
export const editPiano = (state: SoundState, change: Partial<PianoState>): SoundState => ({ ...state, piano: { ...state.piano, ...change } })
export const editFx = (state: SoundState, change: Partial<FxState>): SoundState => ({ ...state, fx: { ...state.fx, ...change } })

const isGlobal = (fx: FxState, unit: UnitId) => (GLOBAL_UNITS as readonly UnitId[]).includes(unit) && fx.global[unit as GlobalUnit]
const PIANO_CHAINS: readonly ChainId[] = ['pianoA', 'pianoB']
const SYNTH_CHAINS: readonly ChainId[] = ['synthA', 'synthB', 'synthC']
/** The chains an edit of `unit` reaches: all of them in global mode, the section's in group mode, else the focused one. */
export function editTargets(fx: FxState, unit: UnitId): readonly ChainId[] {
  if (isGlobal(fx, unit)) return CHAINS
  if (fx.group.piano && PIANO_CHAINS.includes(fx.focus)) return PIANO_CHAINS
  if (fx.group.synth && SYNTH_CHAINS.includes(fx.focus)) return SYNTH_CHAINS
  return [fx.focus]
}
const writeChains = (fx: FxState, targets: readonly ChainId[], write: (chain: FxChain) => FxChain): FxState => ({
  ...fx, chains: { ...fx.chains, ...Object.fromEntries(targets.map((id) => [id, write(fx.chains[id])])) },
})
export const focusedChain = (state: SoundState) => state.fx.chains[state.fx.focus]
export const editUnit = <U extends UnitId>(state: SoundState, unit: U, change: Partial<FxChain[U]>): SoundState => ({
  ...state, fx: writeChains(state.fx, editTargets(state.fx, unit), (chain) => ({ ...chain, [unit]: { ...chain[unit], ...change } })),
})

/** Entering global mode copies the focused settings everywhere; leaving it keeps them (manual p. 48). */
export function toggleGlobal(state: SoundState, unit: GlobalUnit): SoundState {
  const settings = focusedChain(state)[unit]
  const fx = { ...state.fx, global: { ...state.fx.global, [unit]: !state.fx.global[unit] } }
  return { ...state, fx: fx.global[unit] ? writeChains(fx, CHAINS, (chain) => ({ ...chain, [unit]: settings })) : fx }
}
export function toggleGroup(state: SoundState, section: 'piano' | 'synth'): SoundState {
  const members = section === 'piano' ? PIANO_CHAINS : SYNTH_CHAINS
  const lead = members.includes(state.fx.focus) ? state.fx.focus : section === 'piano' ? pianoChain(state.piano.focus) : 'synthA'
  const fx = { ...state.fx, focus: lead, group: { ...state.fx.group, [section]: !state.fx.group[section] } }
  return { ...state, fx: fx.group[section] ? writeChains(fx, members, () => state.fx.chains[lead]) : fx }
}

/** Selecting a type or model drops a timbre the new instrument does not have. */
export function selectModel(state: SoundState, type: PianoType, index: number): SoundState {
  const layer = state.piano.layers[state.piano.focus]
  const models = { ...layer.models, [type]: Math.min(modelsOf(type).length - 1, Math.max(0, index)) }
  const next = { ...layer, type, models }
  const family = modelOf(next).family
  const kept = family === modelOf(layer).family || (family !== 'clav' && modelOf(layer).family !== 'clav' && (layer.timbre < 4 || family === 'electric'))
  return editLayer(state, { type, models, timbre: kept ? layer.timbre : 0 })
}
export const selectedModel = (state: Pick<SoundState, 'piano'>, layer: LayerId): ModelId => modelOf(state.piano.layers[layer]).id

/** Adds a tap to a run, or starts a new run after a pause. */
export function addTap({ count, times }: Taps, now: number): Taps {
  const last = times.at(-1)
  return { count: count + 1, times: last !== undefined && now - last < 2000 && now > last ? [...times, now].slice(-5) : [now] }
}
export const tapSpacing = ({ times }: Taps) => (times.at(-1)! - times[0]!) / (times.length - 1)

/** Two or more taps set the delay to their average spacing and take it off the clock. */
export function tapTempo(state: SoundState, now: number): SoundState {
  const next = { ...state, tap: addTap(state.tap, now) }
  if (next.tap.times.length < 2) return next
  const ms = tapSpacing(next.tap)
  return editUnit(next, 'delay', { ms: Math.min(DELAY_LIMITS.max, Math.max(DELAY_LIMITS.min, ms)), sync: false })
}
