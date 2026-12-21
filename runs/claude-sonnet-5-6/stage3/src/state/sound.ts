/**
 * The canonical sound state: everything about the instrument that can be heard.
 * The panel reads it (panel/bindings.ts) and the audio graph follows it
 * (audio/mixer.ts, audio/piano.ts). Decorative controls have no way into it.
 *
 * Knob and fader values are kept in panel units; audio/mapping.ts turns them
 * into physical ones. `ProgramData` is the part a program stores.
 */
import { factoryBank } from './factory'
import { autoStore } from './programs'

export const PIANO_TYPES = ['Grand', 'Upright', 'Electric', 'Clav', 'Digital', 'Misc'] as const
export type PianoType = (typeof PIANO_TYPES)[number]

export const LAYER_IDS = ['A', 'B'] as const
export type LayerIndex = 0 | 1

export const MOD1_TYPES = ['A-Pan', 'Tremolo', 'Ring Mod', 'A-Wah', 'Wah', 'Pump'] as const
export const MOD2_TYPES = ['Phaser', 'Flanger', 'Chorus', 'Vibe', 'Ensemble', 'Spin'] as const
/** Panel order of the amp selector; -1 is "EQ only". */
export const AMP_MODELS = ['Twin', 'JC', 'Small', 'To Rotary', 'LP24 Filter', 'HP24 Filter'] as const
export const REVERB_TYPES = ['Spring', 'Booth', 'Room', 'Stage', 'Hall', 'Cathedral'] as const
export const REVERB_TONES = ['Neutral', 'Bright', 'Dark'] as const
export const DELAY_FILTERS = ['Off', 'LP', 'HP', 'BP'] as const
export const KB_TOUCH = ['Heavy', 'Medium', 'Light'] as const
export const UNISON = ['Off', '1', '2', '3'] as const
export const DYN_COMP = ['Off', '1', '2', '3'] as const
export const ACOUSTICS = ['Off', 'Soft release', 'String resonance', 'Soft release and string resonance'] as const
export const ACOUSTIC_TIMBRES = ['Off', 'Soft', 'Mid', 'Bright'] as const
export const ELECTRIC_TIMBRES = ['Off', 'Soft', 'Mid', 'Bright', 'Dyno 1', 'Dyno 2'] as const

export const ORGAN_MODELS = ['B3', 'Vox', 'Farf', 'Pipe 1', 'Pipe 2', 'B3 Bass'] as const
/** Panel order of the vibrato/chorus selector. */
export const VIB_TYPES = ['V1', 'C1', 'V2', 'C2', 'V3', 'C3'] as const
export const WAVEFORMS = [
  'Sine', 'Triangle', 'Saw', 'Square', 'Pulse 33', 'Pulse 10', 'White Noise',
  'Sync Saw', 'Sync Square', 'Multi Saw', 'Multi Saw 8ve', 'Super Saw', 'Super Square', 'FM 2-op',
] as const
export type Waveform = (typeof WAVEFORMS)[number]
export const WAVE_CATEGORY: Readonly<Record<Waveform, 'Pure' | 'Sync' | 'Multi' | 'Super' | 'FM-H'>> = {
  Sine: 'Pure', Triangle: 'Pure', Saw: 'Pure', Square: 'Pure', 'Pulse 33': 'Pure', 'Pulse 10': 'Pure', 'White Noise': 'Pure',
  'Sync Saw': 'Sync', 'Sync Square': 'Sync',
  'Multi Saw': 'Multi', 'Multi Saw 8ve': 'Multi',
  'Super Saw': 'Super', 'Super Square': 'Super',
  'FM 2-op': 'FM-H',
}
export const FILTER_TYPES = ['LP24', 'LP12', 'HP', 'BP', 'LP M'] as const
export const TRACKING = ['Off', '1/3', '2/3', '1'] as const
export const DRIVE_LEVELS = ['Off', '1', '2', '3'] as const
export const LFO_WAVES = ['Triangle', 'Saw down', 'Saw up', 'Square', 'Sample and hold'] as const
export const LFO_DESTINATIONS = ['Osc pitch', 'Osc Ctrl', 'Filter freq'] as const
export const VOICE_MODES = ['Poly', 'Mono', 'Legato'] as const
export const PRIORITIES = ['Off', 'Low', 'High'] as const
export const VIBRATO_MODES = ['Off', 'Wheel', 'Delayed', 'On', 'Aftertouch', 'Pedal'] as const
export const ARP_MODES = ['Arpeggio', 'Poly', 'Gate'] as const
export const ARP_DIRECTIONS = ['Up', 'Down', 'Up/Down', 'Random'] as const

export const SECTIONS_WITH_LAYERS = ['organ', 'piano', 'synth'] as const
export type SoundSection = (typeof SECTIONS_WITH_LAYERS)[number]
export const LAYER_NAMES = ['A', 'B', 'C'] as const

/** Lowest and highest keyboard zone a layer plays, counted from the left. */
export type Zone = readonly [number, number]

export interface CommonLayer {
  on: boolean
  /** Fader position 0-10. */
  level: number
  /** -1, 0 or +1. */
  octave: number
  zone: Zone
}

export interface OrganLayer extends CommonLayer {
  model: number
  /** Nine positions, 0-8. */
  drawbars: readonly number[]
  vib: boolean
}

export interface Envelope {
  /** Knob-style positions 0-10; decay at 10 sustains. */
  a: number
  d: number
  r: number
}

export interface SynthLayer extends CommonLayer {
  wave: number
  oscCtrl: number
  coarse: number
  fine: number
  oscEnv: Envelope & { velocity: boolean; toPitch: boolean; amount: number }
  filter: Envelope & {
    on: boolean
    type: number
    freq: number
    res: number
    tracking: number
    drive: number
    envAmount: number
    velocity: boolean
  }
  amp: Envelope & { velocity: number }
  lfo: { wave: number; destination: number; rate: number; amount: number; sync: boolean }
  voice: {
    mode: number
    priority: number
    glide: number
    unison: number
    vibrato: number
    vibratoRate: number
    vibratoAmount: number
  }
  arp: { run: boolean; mode: number; rate: number; range: number; direction: number; hold: boolean; sync: boolean }
}

export interface SplitPoint {
  on: boolean
  note: number
  /** Crossfade half-width in semitones: 0, 6 or 12. */
  width: number
}

export interface MorphState {
  /** Destination key -> value reached with the source fully up. */
  wheel: Readonly<Record<string, number>>
  pedal: Readonly<Record<string, number>>
}

export interface LayerState extends CommonLayer {
  type: number
  /** Selected model per type. */
  models: readonly number[]
  timbre: { acoustic: number; electric: number }
  kbTouch: number
  dynComp: number
  unison: number
  acoustics: number
}

export interface Mod {
  on: boolean
  type: number
  rate: number
  amount: number
  /** Rate follows the master clock (Mod 1 only). */
  sync?: boolean
}

export interface Chain {
  mod1: Mod
  mod2: Mod
  delay: { on: boolean; tempo: number; feedback: number; mix: number; filter: number; pingPong: boolean; sync: boolean }
  amp: { on: boolean; model: number; drive: number; freq: number; bass: number; mid: number; treble: number }
  comp: { on: boolean; amount: number; fast: boolean }
  reverb: { on: boolean; type: number; tone: number; mix: number }
}

export type Unit = keyof Chain
export const UNITS: readonly Unit[] = ['mod1', 'mod2', 'delay', 'amp', 'comp', 'reverb']
export type GlobalUnit = 'delay' | 'comp' | 'reverb'

/** Effect buses: piano A, piano B, organ (both layers), synth A, B, C. */
export const BUSES = ['Piano A', 'Piano B', 'Organ', 'Synth A', 'Synth B', 'Synth C'] as const
export const ORGAN_BUS = 2
export const SYNTH_BUS = 3

export type Chains = readonly [Chain, Chain, Chain, Chain, Chain, Chain]

/** Everything a program stores. */
export interface ProgramData {
  piano: {
    on: boolean
    sustPed: boolean
    pstick: boolean
    focus: LayerIndex
    layers: readonly [LayerState, LayerState]
  }
  organ: {
    on: boolean
    sustPed: boolean
    pstick: boolean
    focus: LayerIndex
    layers: readonly [OrganLayer, OrganLayer]
    vibType: number
    percussion: { on: boolean; soft: boolean; fast: boolean; third: boolean }
  }
  synth: {
    on: boolean
    sustPed: boolean
    pstick: boolean
    focus: number
    layers: readonly [SynthLayer, SynthLayer, SynthLayer]
  }
  /** Section whose focused layer the effect controls edit. */
  focus: SoundSection
  fx: {
    /** The Layer Effects ON button: false bypasses every effect. */
    on: boolean
    /** Both piano layers share one chain setting. */
    group: boolean
    synthGroup: boolean
    global: Record<GlobalUnit, boolean>
    chains: Chains
  }
  rotary: {
    drive: number
    fast: boolean
    stopMode: boolean
    /** The organ is routed into the speaker. */
    organ: boolean
    /** Set only while a morph moves the speed: 0 slow, 1 fast. */
    amount?: number
  }
  split: { on: boolean; points: readonly [SplitPoint, SplitPoint, SplitPoint] }
  /** `other` holds the layer on/off flags of the scene not showing. */
  scene: { active: 0 | 1; other: readonly boolean[] }
  morph: MorphState
  clock: { bpm: number; keyboardSync: boolean }
  transpose: { on: boolean; semitones: number }
}

export interface Program {
  name: string
  data: ProgramData
}

export type Menu =
  | { kind: 'list' }
  | { kind: 'split'; point: number }
  | { kind: 'clock' }
  | { kind: 'transpose' }
  | { kind: 'name'; name: string; cursor: number }
  | {
      kind: 'store'
      name: string
      live: boolean
      slot: number
      /** The sound being stored, kept while the destination is auditioned. */
      buffer: ProgramData
      /** Where Exit goes back to. */
      from: { live: boolean; slot: number }
    }

export type SynthPage = 'osc' | 'oscEnv' | 'filter' | 'filterEnv' | 'ampEnv' | 'arp' | 'vibrato'

export interface Bank {
  programs: readonly Program[]
  live: readonly Program[]
  /** Live Mode on: the eight program buttons select Live slots. */
  liveMode: boolean
  slot: number
  liveSlot: number
  /** Edits discarded by the last program change (single-level undo). */
  undo: { slot: number; data: ProgramData } | null
}

/** Panel state that is neither sound nor stored. */
export interface PanelMode {
  menu: Menu | null
  synthPage: SynthPage
  /** Encoder positions: program dial, then the three display dials. */
  dials: readonly [number, number, number, number]
  /** Morph source being assigned. */
  armed: { source: 'wheel' | 'pedal'; latched: boolean; used: boolean } | null
}

export interface SoundState extends ProgramData {
  masterLevel: number
  /** Pitch stick position, -1 to 1. */
  bend: number
  /** Modulation wheel and control pedal, 0-127. */
  wheel: number
  pedal: number
  /** Only the focused layer sounds. */
  solo: boolean
  /** The panel Shift button is armed for one press. */
  shift: boolean
  /** The last thing changed, for the program display. */
  readout: string
  bank: Bank
  mode: PanelMode
}

const layer = (on: boolean, level: number): LayerState => ({
  on,
  level,
  octave: 0,
  zone: [0, 3],
  type: 0,
  models: [0, 0, 0, 0, 0, 0],
  timbre: { acoustic: 0, electric: 0 },
  kbTouch: 0,
  dynComp: 0,
  unison: 0,
  acoustics: 0,
})

export const organLayer = (on: boolean, level: number, patch: Partial<OrganLayer> = {}): OrganLayer => ({
  on,
  level,
  octave: 0,
  zone: [0, 3],
  model: 0,
  drawbars: [8, 6, 8, 4, 3, 3, 6, 3, 5],
  vib: false,
  ...patch,
})

export const synthLayer = (on: boolean, level: number): SynthLayer => ({
  on,
  level,
  octave: 0,
  zone: [0, 3],
  wave: 2,
  oscCtrl: 3.5,
  coarse: 0,
  fine: 0,
  oscEnv: { a: 0, d: 5, r: 3, velocity: false, toPitch: false, amount: 3.6 },
  filter: { on: true, type: 0, freq: 3.5, res: 5, tracking: 2, drive: 0, envAmount: 4.5, velocity: true, a: 0, d: 10, r: 4 },
  amp: { a: 0, d: 10, r: 3, velocity: 2 },
  lfo: { wave: 0, destination: -1, rate: 3.5, amount: 7, sync: false },
  voice: { mode: 0, priority: 0, glide: 7.5, unison: 0, vibrato: 0, vibratoRate: 5.5, vibratoAmount: 4 },
  arp: { run: false, mode: 0, rate: 6, range: 5, direction: 0, hold: false, sync: false },
})

export const chain = (): Chain => ({
  mod1: { on: false, type: 0, rate: 2.5, amount: 6.5, sync: false },
  mod2: { on: false, type: 2, rate: 6.5, amount: 3 },
  delay: { on: false, tempo: 3, feedback: 7, mix: 2.5, filter: 0, pingPong: false, sync: false },
  amp: { on: false, model: -1, drive: 3.5, freq: 5, bass: 5, mid: 6, treble: 0 },
  comp: { on: false, amount: 1.5, fast: false },
  reverb: { on: false, type: 3, tone: 0, mix: 6.5 },
})

export const SPLIT_POSITIONS = [36, 41, 48, 53, 60, 65, 72, 77, 84, 89, 96] as const

/** A dry grand on layer A: the power-up program. */
export function defaultProgram(): ProgramData {
  return {
    piano: { on: true, sustPed: true, pstick: false, focus: 0, layers: [layer(true, 10), layer(false, 4)] },
    organ: {
      on: false,
      sustPed: true,
      pstick: true,
      focus: 0,
      layers: [organLayer(true, 7), organLayer(false, 5)],
      vibType: 5,
      percussion: { on: false, soft: false, fast: false, third: false },
    },
    synth: {
      on: false,
      sustPed: true,
      pstick: true,
      focus: 0,
      layers: [synthLayer(true, 10), synthLayer(false, 2.5), synthLayer(false, 7)],
    },
    focus: 'piano',
    fx: {
      on: true,
      group: false,
      synthGroup: false,
      global: { delay: false, comp: false, reverb: false },
      chains: [chain(), chain(), chain(), chain(), chain(), chain()],
    },
    rotary: { drive: 2, fast: false, stopMode: false, organ: true },
    split: {
      on: false,
      points: [
        { on: false, note: 48, width: 0 },
        { on: true, note: 60, width: 0 },
        { on: false, note: 72, width: 0 },
      ],
    },
    // Scene II starts as a copy of Scene I: the grand alone.
    scene: { active: 0, other: [true, false, false, false, false, false, false] },
    morph: { wheel: {}, pedal: {} },
    clock: { bpm: 120, keyboardSync: true },
    transpose: { on: false, semitones: 0 },
  }
}

export const emptyMode = (): PanelMode => ({ menu: null, synthPage: 'osc', dials: [0, 0, 0, 0], armed: null })

/** Power-up with a given bank (the factory bank unless one was restored). */
export function soundFromBank(bank: Bank): SoundState {
  const stored = bank.liveMode ? bank.live[bank.liveSlot] : bank.programs[bank.slot]
  return {
    ...(stored?.data ?? defaultProgram()),
    masterLevel: 9.5,
    bend: 0,
    wheel: 0,
    pedal: 0,
    solo: false,
    shift: false,
    readout: '',
    bank,
    mode: emptyMode(),
  }
}

export const defaultSound = (): SoundState => soundFromBank(factoryBank())

export const isElectric = (layer: Pick<LayerState, 'type'>) => PIANO_TYPES[layer.type] === 'Electric'
export const timbreFamily = (layer: Pick<LayerState, 'type'>) => (isElectric(layer) ? 'electric' : 'acoustic')
export const timbreName = (layer: LayerState) =>
  isElectric(layer) ? ELECTRIC_TIMBRES[layer.timbre.electric]! : ACOUSTIC_TIMBRES[layer.timbre.acoustic]!
export const softRelease = (layer: LayerState) =>
  (layer.acoustics & 1) === 1 && PIANO_TYPES[layer.type] !== 'Clav'
/** Only the string instruments with dampers resonate sympathetically. */
export const stringResonance = (layer: LayerState) =>
  (layer.acoustics & 2) === 2 && (PIANO_TYPES[layer.type] === 'Grand' || PIANO_TYPES[layer.type] === 'Upright')

/** The effect bus of one layer of one section. */
export const busOf = (section: SoundSection, layer: number) =>
  section === 'piano' ? layer : section === 'organ' ? ORGAN_BUS : SYNTH_BUS + layer

export const focusBus = (state: SoundState) => busOf(state.focus, state[state.focus].focus)

/** Which chains an edit to `unit` writes to. */
export function editTargets(state: SoundState, unit: Unit): number[] {
  if (unit in state.fx.global && state.fx.global[unit as GlobalUnit]) return [0, 1, 2, 3, 4, 5]
  if (state.focus === 'piano' && state.fx.group) return [0, 1]
  if (state.focus === 'synth' && state.fx.synthGroup) return [3, 4, 5]
  return [focusBus(state)]
}

export const focusedLayer = (state: SoundState) => state.piano.layers[state.piano.focus]
export const focusedOrgan = (state: SoundState) => state.organ.layers[state.organ.focus]
export const focusedSynth = (state: SoundState) => state.synth.layers[state.synth.focus]!
export const focusedChain = (state: SoundState) => state.fx.chains[focusBus(state)]!

export function patchLayer(state: SoundState, index: LayerIndex, patch: Partial<LayerState>): SoundState {
  const layers = [...state.piano.layers] as [LayerState, LayerState]
  layers[index] = { ...layers[index], ...patch }
  return { ...state, piano: { ...state.piano, layers } }
}

export function patchFocused(state: SoundState, patch: Partial<LayerState>): SoundState {
  return patchLayer(state, state.piano.focus, patch)
}

export function patchOrgan(state: SoundState, patch: Partial<OrganLayer>, index: LayerIndex = state.organ.focus): SoundState {
  const layers = [...state.organ.layers] as [OrganLayer, OrganLayer]
  layers[index] = { ...layers[index], ...patch }
  return { ...state, organ: { ...state.organ, layers } }
}

export function patchSynth(state: SoundState, patch: Partial<SynthLayer>, index: number = state.synth.focus): SoundState {
  const layers = [...state.synth.layers] as [SynthLayer, SynthLayer, SynthLayer]
  layers[index] = { ...layers[index]!, ...patch }
  return { ...state, synth: { ...state.synth, layers } }
}

/** Patches one group of a synth layer's parameters, e.g. its filter. */
export function patchSynthPart<K extends 'oscEnv' | 'filter' | 'amp' | 'lfo' | 'voice' | 'arp'>(
  state: SoundState,
  part: K,
  patch: Partial<SynthLayer[K]>,
  index: number = state.synth.focus,
): SoundState {
  return patchSynth(state, { [part]: { ...state.synth.layers[index]![part], ...patch } } as Partial<SynthLayer>, index)
}

export function patchChain<U extends Unit>(state: SoundState, index: number, unit: U, patch: Partial<Chain[U]>): SoundState {
  const chains = [...state.fx.chains] as unknown as Chain[]
  chains[index] = { ...chains[index]!, [unit]: { ...chains[index]![unit], ...patch } }
  return { ...state, fx: { ...state.fx, chains: chains as unknown as Chains } }
}

export function patchUnit<U extends Unit>(state: SoundState, unit: U, patch: Partial<Chain[U]>): SoundState {
  return editTargets(state, unit).reduce((s, index) => patchChain(s, index, unit, patch), state)
}

/** Entering Group or Global copies the focused settings to the other buses. */
function share(state: SoundState, units: readonly Unit[], buses: readonly number[]): Chains {
  const from = focusedChain(state)
  const chains = [...state.fx.chains] as unknown as Chain[]
  for (const index of buses) {
    for (const unit of units) chains[index] = { ...chains[index]!, [unit]: { ...from[unit] } }
  }
  return chains as unknown as Chains
}

export function toggleGroup(state: SoundState): SoundState {
  const synth = state.focus === 'synth'
  const key = synth ? 'synthGroup' : 'group'
  const on = !state.fx[key]
  const chains = on ? share(state, UNITS, synth ? [3, 4, 5] : [0, 1]) : state.fx.chains
  return { ...state, fx: { ...state.fx, [key]: on, chains } }
}

export function toggleGlobal(state: SoundState, unit: GlobalUnit): SoundState {
  const on = !state.fx.global[unit]
  return {
    ...state,
    fx: {
      ...state.fx,
      global: { ...state.fx.global, [unit]: on },
      chains: on ? share(state, [unit], [0, 1, 2, 3, 4, 5]) : state.fx.chains,
    },
  }
}

/** True if this bus feeds the shared rotary speaker. */
export function busToRotary(state: SoundState, bus: number) {
  const chain = state.fx.chains[bus]!
  if (bus === ORGAN_BUS && state.rotary.organ) return true
  return state.fx.on && chain.amp.on && AMP_MODELS[chain.amp.model] === 'To Rotary'
}

export const layerSounds = (state: SoundState, section: SoundSection, index: number) =>
  state[section].on && state[section].layers[index]!.on

/** True while any sounding layer is routed into the shared rotary speaker. */
export const rotaryInUse = (state: SoundState) =>
  SECTIONS_WITH_LAYERS.some((section) =>
    state[section].layers.some((_, i) => layerSounds(state, section, i) && busToRotary(state, busOf(section, i))),
  )

export interface SoundStore {
  get(): SoundState
  update(change: (state: SoundState) => SoundState): void
  subscribe(listener: () => void): () => void
}

export function createSoundStore(
  initial: SoundState = defaultSound(),
  /** Runs on every change before anyone hears of it (Live slot auto-store). */
  settle: (next: SoundState, previous: SoundState) => SoundState = autoStore,
): SoundStore {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    update(change) {
      const next = change(state)
      if (next === state) return
      state = settle(next, state)
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
