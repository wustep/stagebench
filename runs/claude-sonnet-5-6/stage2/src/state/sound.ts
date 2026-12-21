/**
 * The canonical sound state: everything about the instrument that can be heard.
 * The panel reads it (panel/bindings.ts) and the audio graph follows it
 * (audio/mixer.ts, audio/piano.ts). Decorative controls have no way into it.
 *
 * Knob and fader values are kept in panel units; audio/mapping.ts turns them
 * into physical ones.
 */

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

export interface LayerState {
  on: boolean
  /** Fader position 0-10. */
  level: number
  /** -1, 0 or +1. */
  octave: number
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
}

export interface Chain {
  mod1: Mod
  mod2: Mod
  delay: { on: boolean; tempo: number; feedback: number; mix: number; filter: number; pingPong: boolean }
  amp: { on: boolean; model: number; drive: number; freq: number; bass: number; mid: number; treble: number }
  comp: { on: boolean; amount: number; fast: boolean }
  reverb: { on: boolean; type: number; tone: number; mix: number }
}

export type Unit = keyof Chain
export const UNITS: readonly Unit[] = ['mod1', 'mod2', 'delay', 'amp', 'comp', 'reverb']
export type GlobalUnit = 'delay' | 'comp' | 'reverb'

export interface SoundState {
  masterLevel: number
  piano: {
    on: boolean
    sustPed: boolean
    pstick: boolean
    focus: LayerIndex
    layers: readonly [LayerState, LayerState]
  }
  fx: {
    /** The Layer Effects ON button: false bypasses every effect. */
    on: boolean
    /** Both piano layers share one chain setting. */
    group: boolean
    global: Record<GlobalUnit, boolean>
    chains: readonly [Chain, Chain]
  }
  rotary: { drive: number; fast: boolean; stopMode: boolean }
  /** Pitch stick position, -1 to 1. */
  bend: number
  /** The panel Shift button is armed for one press. */
  shift: boolean
  /** The last thing changed, for the program display. */
  readout: string
}

const layer = (on: boolean, level: number): LayerState => ({
  on,
  level,
  octave: 0,
  type: 0,
  models: [0, 0, 0, 0, 0, 0],
  timbre: { acoustic: 0, electric: 0 },
  kbTouch: 0,
  dynComp: 0,
  unison: 0,
  acoustics: 0,
})

const chain = (): Chain => ({
  mod1: { on: false, type: 0, rate: 2.5, amount: 6.5 },
  mod2: { on: false, type: 2, rate: 6.5, amount: 3 },
  delay: { on: false, tempo: 3, feedback: 7, mix: 2.5, filter: 0, pingPong: false },
  amp: { on: false, model: -1, drive: 3.5, freq: 5, bass: 5, mid: 6, treble: 0 },
  comp: { on: false, amount: 1.5, fast: false },
  reverb: { on: false, type: 3, tone: 0, mix: 6.5 },
})

/** Power-up: a dry grand on layer A. */
export function defaultSound(): SoundState {
  return {
    masterLevel: 9.5,
    piano: { on: true, sustPed: true, pstick: false, focus: 0, layers: [layer(true, 10), layer(false, 4)] },
    fx: { on: true, group: false, global: { delay: false, comp: false, reverb: false }, chains: [chain(), chain()] },
    rotary: { drive: 2, fast: false, stopMode: false },
    bend: 0,
    shift: false,
    readout: '',
  }
}

export const isElectric = (layer: Pick<LayerState, 'type'>) => PIANO_TYPES[layer.type] === 'Electric'
export const timbreFamily = (layer: Pick<LayerState, 'type'>) => (isElectric(layer) ? 'electric' : 'acoustic')
export const timbreName = (layer: LayerState) =>
  isElectric(layer) ? ELECTRIC_TIMBRES[layer.timbre.electric]! : ACOUSTIC_TIMBRES[layer.timbre.acoustic]!
export const softRelease = (layer: LayerState) =>
  (layer.acoustics & 1) === 1 && PIANO_TYPES[layer.type] !== 'Clav'
/** Only the string instruments with dampers resonate sympathetically. */
export const stringResonance = (layer: LayerState) =>
  (layer.acoustics & 2) === 2 && (PIANO_TYPES[layer.type] === 'Grand' || PIANO_TYPES[layer.type] === 'Upright')

/** Which layer chains an edit to `unit` writes to. */
export function editTargets(state: SoundState, unit: Unit): LayerIndex[] {
  const shared = state.fx.group || (unit in state.fx.global && state.fx.global[unit as GlobalUnit])
  return shared ? [0, 1] : [state.piano.focus]
}

export const focusedLayer = (state: SoundState) => state.piano.layers[state.piano.focus]
export const focusedChain = (state: SoundState) => state.fx.chains[state.piano.focus]

export function patchLayer(state: SoundState, index: LayerIndex, patch: Partial<LayerState>): SoundState {
  const layers = [...state.piano.layers] as [LayerState, LayerState]
  layers[index] = { ...layers[index], ...patch }
  return { ...state, piano: { ...state.piano, layers } }
}

export function patchFocused(state: SoundState, patch: Partial<LayerState>): SoundState {
  return patchLayer(state, state.piano.focus, patch)
}

export function patchUnit<U extends Unit>(state: SoundState, unit: U, patch: Partial<Chain[U]>): SoundState {
  const chains = [...state.fx.chains] as [Chain, Chain]
  for (const index of editTargets(state, unit)) {
    chains[index] = { ...chains[index], [unit]: { ...chains[index][unit], ...patch } }
  }
  return { ...state, fx: { ...state.fx, chains } }
}

/** Entering Group or Global copies the focused settings to both layers. */
function share(state: SoundState, units: readonly Unit[]): readonly [Chain, Chain] {
  const from = focusedChain(state)
  const chains = [...state.fx.chains] as [Chain, Chain]
  for (const index of [0, 1] as const) {
    for (const unit of units) chains[index] = { ...chains[index], [unit]: { ...from[unit] } }
  }
  return chains
}

export function toggleGroup(state: SoundState): SoundState {
  const group = !state.fx.group
  return { ...state, fx: { ...state.fx, group, chains: group ? share(state, UNITS) : state.fx.chains } }
}

export function toggleGlobal(state: SoundState, unit: GlobalUnit): SoundState {
  const on = !state.fx.global[unit]
  return {
    ...state,
    fx: { ...state.fx, global: { ...state.fx.global, [unit]: on }, chains: on ? share(state, [unit]) : state.fx.chains },
  }
}

/** True while any sounding chain is routed into the shared rotary speaker. */
export const rotaryInUse = (state: SoundState) =>
  state.fx.on &&
  state.piano.layers.some((l, i) => l.on && state.fx.chains[i]!.amp.on && AMP_MODELS[state.fx.chains[i]!.amp.model] === 'To Rotary')

export interface SoundStore {
  get(): SoundState
  update(change: (state: SoundState) => SoundState): void
  subscribe(listener: () => void): () => void
}

export function createSoundStore(initial: SoundState = defaultSound()): SoundStore {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    update(change) {
      const next = change(state)
      if (next === state) return
      state = next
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
