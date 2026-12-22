import { PIANO_TYPES, TIMBRE_CYCLE, hasSoftRelease, hasStringRes, modelsOf, timbreName } from './models'
import {
  AMP_TYPES, DELAY_DIVISIONS, DELAY_FILTERS, MOD1_TYPES, MOD2_TYPES, MOD_DIVISIONS, REVERB_TONES, REVERB_TYPES,
  canSync, delayKnob, delayMs, delayTimeMs, divisionAt, editFx, editLayer, editPiano, editUnit, focusedChain, layerSounds,
  midHz, mod1Rate, mod2Hz, modelOf, pianoChain, ringHz, selectModel, tapTempo, toRotary, toggleGlobal, toggleGroup,
  type ChainId, type FxChain, type GlobalUnit, type LayerId, type PianoLayer, type SoundState, type UnitId,
} from './sound'

/**
 * How each functional panel control reads and edits the canonical sound state. A control without an entry
 * here is decorative: it moves and nothing else.
 */
export interface Binding {
  get(state: SoundState): number
  /** Turning, sliding, or choosing a position directly. */
  set?(state: SoundState, value: number): SoundState
  /** A plain button press. */
  press?(state: SoundState, now: number): SoundState
  /** The function printed under the control: Shift + press, or holding the button where the panel prints ▽. */
  shiftPress?(state: SoundState): SoundState
  /** Holding the button down. */
  hold?(state: SoundState): SoundState
  /** Shift + turn. Clockwise is `up`. */
  shiftTurn?(state: SoundState, up: boolean): SoundState
  /** The setting in words and units, for the display and assistive technology. */
  describe(state: SoundState): string
}

const onOff = (on: boolean) => (on ? 'On' : 'Off')
const fixed = (value: number) => value.toFixed(1)
const hertz = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : hz >= 20 ? `${Math.round(hz)} Hz` : `${hz.toFixed(1)} Hz`)
const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`

const knob = (get: Binding['get'], set: NonNullable<Binding['set']>, describe: Binding['describe'] = (state) => fixed(get(state))): Binding => ({ get, set, describe })
const toggle = (get: (state: SoundState) => boolean, write: (state: SoundState, on: boolean) => SoundState, extra: Partial<Binding> = {}): Binding => ({
  get: (state) => Number(get(state)), set: (state, value) => write(state, value > 0), press: (state) => write(state, !get(state)),
  describe: (state) => onOff(get(state)), ...extra,
})
/** A button that steps through named positions. */
const choice = <T extends string>(names: readonly T[], get: (state: SoundState) => T, write: (state: SoundState, name: T) => SoundState): Binding => ({
  get: (state) => names.indexOf(get(state)), set: (state, value) => write(state, names[value]!),
  press: (state) => write(state, names[(names.indexOf(get(state)) + 1) % names.length]!), describe: get,
})

// ---- piano ------------------------------------------------------------------------------------------

const focused = (state: SoundState) => state.piano.layers[state.piano.focus]
const familyOf = (state: SoundState) => modelOf(focused(state)).family
const focusLayer = (state: SoundState, layer: LayerId): SoundState =>
  editFx(editPiano(state, { focus: layer }), { focus: pianoChain(layer) })
const layerOff = (state: SoundState, layer: LayerId): SoundState => {
  const other: LayerId = layer === 'A' ? 'B' : 'A'
  const next = editLayer(state, { on: false }, layer)
  return state.piano.focus === layer && state.piano.layers[other].on ? focusLayer(next, other) : next
}
/**
 * A mouse cannot press two layer buttons at once, so pressing a layer that is off adds it. Pressing an
 * unfocused layer focuses it, as on the instrument; pressing the focused one, or holding, turns it off.
 */
const layerButton = (layer: LayerId): Binding => {
  const set = (state: SoundState, on: boolean) => (on ? focusLayer(editLayer(state, { on: true }, layer), layer) : layerOff(state, layer))
  return {
    get: (state) => Number(state.piano.layers[layer].on),
    set: (state, value) => set(state, value > 0),
    press: (state) => set(state, !(state.piano.layers[layer].on && state.piano.focus === layer)),
    hold: (state) => layerOff(state, layer),
    shiftPress: (state) => editPiano(state, layer === 'A' ? { sustPed: !state.piano.sustPed } : { pitchStick: !state.piano.pitchStick }),
    describe: (state) => (state.piano.layers[layer].on ? (state.piano.focus === layer ? 'On, focused' : 'On') : 'Off'),
  }
}
const level = (layer: LayerId): Binding => knob((state) => state.piano.layers[layer].level, (state, value) => editLayer(state, { level: value }, layer))
const detail = <K extends 'unison' | 'touch' | 'dynComp'>(key: K, names: readonly string[]): Binding => ({
  get: (state) => focused(state)[key], set: (state, value) => editLayer(state, { [key]: value } as Partial<PianoLayer>),
  press: (state) => editLayer(state, { [key]: (focused(state)[key] + 1) % names.length } as Partial<PianoLayer>),
  describe: (state) => names[focused(state)[key]]!,
})
const octave = (step: -1 | 1): Binding => ({
  // Lit up as a pressed cap while the layer is shifted this way.
  get: (state) => Number(focused(state).octave === step),
  press: (state) => editLayer(state, { octave: Math.min(1, Math.max(-1, focused(state).octave + step)) as PianoLayer['octave'] }),
  // KB Zone belongs to splits, which this phase does not have.
  shiftPress: (state) => state,
  describe: (state) => `${focused(state).octave * 12 > 0 ? '+' : ''}${focused(state).octave * 12} semitones`,
})
const acoustics = (state: SoundState) => {
  const layer = focused(state)
  return { soft: layer.softRelease && hasSoftRelease(familyOf(state)), res: layer.stringRes && hasStringRes(familyOf(state)) }
}
const ACOUSTICS = ['Off', 'Soft release', 'String resonance', 'Soft release and string resonance']
const acousticsIndex = (state: SoundState) => Number(acoustics(state).soft) + 2 * Number(acoustics(state).res)
const setAcoustics = (state: SoundState, index: number) => editLayer(state, {
  ...(hasSoftRelease(familyOf(state)) && { softRelease: index % 2 === 1 }), ...(hasStringRes(familyOf(state)) && { stringRes: index >= 2 }),
})

const piano: Record<string, Binding> = {
  'piano.section-on': toggle((state) => state.piano.on, (state, on) => editPiano(state, { on })),
  'piano.layer-a-level': level('A'), 'piano.layer-b-level': level('B'),
  'piano.layer-a-on': layerButton('A'), 'piano.layer-b-on': layerButton('B'),
  'piano.timbre': {
    get: (state) => focused(state).timbre,
    set: (state, value) => (TIMBRE_CYCLE[familyOf(state)].includes(value) ? editLayer(state, { timbre: value }) : state),
    press: (state) => {
      const cycle = TIMBRE_CYCLE[familyOf(state)]
      return editLayer(state, { timbre: cycle[(cycle.indexOf(focused(state).timbre) + 1) % cycle.length]! })
    },
    describe: (state) => timbreName(familyOf(state), focused(state).timbre),
  },
  'piano.octave-down': octave(-1), 'piano.octave-up': octave(1),
  'piano.acoustics': {
    get: acousticsIndex, set: setAcoustics,
    press: (state) => setAcoustics(state, (acousticsIndex(state) + 1) % (hasStringRes(familyOf(state)) ? 4 : 2)),
    // Pedal noise is left out of every phase.
    shiftPress: (state) => state,
    describe: (state) => (hasSoftRelease(familyOf(state)) ? ACOUSTICS[acousticsIndex(state)]! : 'Not available for this sound'),
  },
  'piano.unison': detail('unison', ['Off', '1', '2', '3']),
  'piano.kb-touch': detail('touch', ['Heavy', 'Medium', 'Light']),
  'piano.dyn-comp': detail('dynComp', ['Off', '1', '2', '3']),
  'piano.type': choice(PIANO_TYPES, (state) => focused(state).type, (state, type) => selectModel(state, type, focused(state).models[type])),
  'piano.model': {
    get: (state) => modelsOf(focused(state).type).indexOf(modelOf(focused(state))),
    set: (state, value) => selectModel(state, focused(state).type, value),
    describe: (state) => {
      const models = modelsOf(focused(state).type)
      return `${modelOf(focused(state)).name}, ${models.indexOf(modelOf(focused(state))) + 1} of ${models.length}`
    },
  },
}

// ---- effects ----------------------------------------------------------------------------------------

type NumberKey<U extends UnitId> = { [K in keyof FxChain[U]]: FxChain[U][K] extends number ? K : never }[keyof FxChain[U]]
const fxKnob = <U extends UnitId>(unit: U, key: NumberKey<U>, describe?: (chain: FxChain, state: SoundState) => string, extra: Partial<Binding> = {}): Binding => ({
  ...knob(
    (state) => focusedChain(state)[unit][key] as number,
    (state, value) => editUnit(state, unit, { [key]: value } as Partial<FxChain[U]>),
    describe && ((state) => describe(focusedChain(state), state)),
  ),
  ...extra,
})
const unitOn = (unit: UnitId): Binding => toggle((state) => focusedChain(state)[unit].on, (state, on) => editUnit(state, unit, { on }))
const globalUnitOn = (unit: GlobalUnit): Binding => {
  const shift = (state: SoundState) => toggleGlobal(state, unit)
  return {
    ...unitOn(unit), shiftPress: shift, hold: shift,
    describe: (state) => `${onOff(focusedChain(state)[unit].on)}${state.fx.global[unit] ? ', global' : ''}`,
  }
}
/** Shift + the type buttons is Variation or Chorale, which every phase leaves out. */
const noVariation: Partial<Binding> = { shiftPress: (state) => state }
const percent = (value: number) => `${Math.round(value * 10)}%`

const focusButton = (section: 'piano' | 'synth', chains: readonly ChainId[]): Binding => {
  const all = chains.length + 1
  const group = (state: SoundState) => toggleGroup(state, section)
  const here = (state: SoundState) => chains.indexOf(state.fx.focus)
  return {
    get: (state) => (here(state) < 0 ? 0 : state.fx.group[section] ? all : here(state) + 1),
    press: (state) => {
      const lead = section === 'piano' ? pianoChain(state.piano.focus) : chains[0]!
      return editFx(state, { focus: here(state) < 0 ? lead : chains[(here(state) + 1) % chains.length]! })
    },
    shiftPress: group, hold: group,
    describe: (state) => (here(state) < 0 ? 'Not focused' : state.fx.group[section] ? 'Group' : `Layer ${'ABC'[here(state)]}`),
  }
}

const effects: Record<string, Binding> = {
  'effects.section-on': toggle((state) => state.fx.on, (state, on) => editFx(state, { on })),
  'effects.shift': toggle((state) => state.shift, (state, shift) => ({ ...state, shift })),
  'effects.focus-organ': {
    get: (state) => Number(state.fx.focus === 'organ'), press: (state) => editFx(state, { focus: 'organ' }),
    describe: (state) => (state.fx.focus === 'organ' ? 'Focused' : 'Not focused'),
  },
  'effects.focus-piano': focusButton('piano', ['pianoA', 'pianoB']),
  'effects.focus-synth': focusButton('synth', ['synthA', 'synthB', 'synthC']),

  'effects.mod1-on': unitOn('mod1'),
  'effects.mod1-type': { ...choice(MOD1_TYPES, (state) => focusedChain(state).mod1.type, (state, type) => editUnit(state, 'mod1', { type })), ...noVariation },
  'effects.mod1-rate': fxKnob('mod1', 'rate', ({ mod1 }, state) =>
    mod1.type === 'Ring Mod' ? hertz(ringHz(mod1.rate)) : mod1.type === 'A-Wah' ? `Sens ${fixed(mod1.rate)}`
      : mod1.sync ? `${divisionAt(MOD_DIVISIONS, mod1.rate)[0]} at ${state.clock} BPM` : hertz(mod1Rate(mod1, state.clock)),
  { shiftTurn: (state, up) => (canSync(focusedChain(state).mod1.type) ? editUnit(state, 'mod1', { sync: up }) : state) }),
  'effects.mod1-amount': fxKnob('mod1', 'amount'),
  'effects.mod2-on': unitOn('mod2'),
  'effects.mod2-type': { ...choice(MOD2_TYPES, (state) => focusedChain(state).mod2.type, (state, type) => editUnit(state, 'mod2', { type })), ...noVariation },
  'effects.mod2-rate': fxKnob('mod2', 'rate', ({ mod2 }) => hertz(mod2Hz(mod2.rate))),
  'effects.mod2-amount': fxKnob('mod2', 'amount'),

  'effects.delay-on': globalUnitOn('delay'),
  'effects.delay-tempo': {
    get: (state) => { const { delay } = focusedChain(state); return delay.sync ? delay.rate : delayKnob(delay.ms) },
    set: (state, value) => editUnit(state, 'delay', focusedChain(state).delay.sync ? { rate: value } : { ms: delayMs(value) }),
    shiftTurn: (state, up) => editUnit(state, 'delay', { sync: up }),
    describe: (state) => {
      const { delay } = focusedChain(state)
      const ms = delayTimeMs(delay, state.clock)
      return delay.sync ? `${divisionAt(DELAY_DIVISIONS, delay.rate)[0]}, ${Math.round(ms)} ms` : `${Math.round(ms)} ms, ${Math.round(60_000 / ms)} BPM`
    },
  },
  'effects.delay-tap': {
    get: (state) => state.tap.count % 2, press: tapTempo, shiftPress: (state) => state,
    describe: (state) => `${Math.round(delayTimeMs(focusedChain(state).delay, state.clock))} ms`,
  },
  'effects.delay-feedback': fxKnob('delay', 'feedback', ({ delay }) => percent(delay.feedback)),
  'effects.delay-mix': fxKnob('delay', 'mix', ({ delay }) => `${percent(delay.mix)} wet`),
  'effects.delay-filter': (() => {
    const pingPong = (state: SoundState) => editUnit(state, 'delay', { pingPong: !focusedChain(state).delay.pingPong })
    return { ...choice(DELAY_FILTERS, (state) => focusedChain(state).delay.filter, (state, filter) => editUnit(state, 'delay', { filter })), shiftPress: pingPong, hold: pingPong }
  })(),

  'effects.eq-on': unitOn('amp'),
  'effects.amp-type': { ...choice(AMP_TYPES, (state) => focusedChain(state).amp.type, (state, type) => editUnit(state, 'amp', { type })), ...noVariation },
  'effects.amp-drive': fxKnob('amp', 'drive'),
  'effects.eq-bass': fxKnob('amp', 'bass', ({ amp }) => signed(amp.bass)),
  'effects.eq-treble': fxKnob('amp', 'treble', ({ amp }) => signed(amp.treble)),
  'effects.eq-mid': fxKnob('amp', 'mid', ({ amp }) => (isFilter(amp.type) ? `Res ${Math.round(((amp.mid + 15) / 30) * 100)}%` : signed(amp.mid))),
  'effects.eq-frequency': fxKnob('amp', 'freq', ({ amp }) => hertz(midHz(amp.freq))),

  'effects.comp-on': globalUnitOn('comp'),
  'effects.comp-amount': fxKnob('comp', 'amount', ({ comp }) => `${fixed(comp.amount)}${comp.fast ? ', fast' : ''}`, {
    shiftTurn: (state, up) => editUnit(state, 'comp', { fast: up }),
  }),

  'effects.reverb-on': globalUnitOn('reverb'),
  'effects.reverb-type': { ...choice(REVERB_TYPES, (state) => focusedChain(state).reverb.type, (state, type) => editUnit(state, 'reverb', { type })), ...noVariation },
  'effects.reverb-tone': choice(REVERB_TONES, (state) => focusedChain(state).reverb.tone, (state, tone) => editUnit(state, 'reverb', { tone })),
  'effects.reverb-mix': fxKnob('reverb', 'mix', ({ reverb }) => `${percent(reverb.mix)} wet`),
}
function isFilter(type: FxChain['amp']['type']) { return type === 'LP24 Filter' || type === 'HP24 Filter' }

const performance: Record<string, Binding> = {
  'performance.master-level': knob((state) => state.master, (state, master) => ({ ...state, master })),
  'performance.pitch-stick': knob((state) => state.bend * 10, (state, value) => ({ ...state, bend: value / 10 }), (state) =>
    `${state.bend === 0 ? 'Centred' : `${Math.abs(state.bend * 2).toFixed(1)} semitones ${state.bend < 0 ? 'down' : 'up'}`}${state.piano.pitchStick ? '' : ', piano PSTICK is off'}`),
  'performance.rotary-drive': knob((state) => state.rotary.drive, (state, drive) => ({ ...state, rotary: { ...state.rotary, drive } })),
  'performance.rotary-speed': {
    ...toggle((state) => state.rotary.fast, (state, fast) => ({ ...state, rotary: { ...state.rotary, fast } })),
    describe: ({ rotary }) => (rotary.fast ? 'Fast' : rotary.stopMode ? 'Stopped' : 'Slow'),
  },
  // Shift + Stop Mode picks a stop angle, which every phase leaves out.
  'performance.rotary-stop-mode': toggle((state) => state.rotary.stopMode, (state, stopMode) => ({ ...state, rotary: { ...state.rotary, stopMode } }), { shiftPress: (state) => state }),
}

export const BINDINGS: ReadonlyMap<string, Binding> = new Map(Object.entries({ ...performance, ...piano, ...effects }))

/** Lamps that show state no single control holds. 0 off, 1 lit, 2 blinking. */
const lamp = (test: (state: SoundState) => boolean) => (state: SoundState) => Number(test(state))
const layerLamp = (layer: LayerId) => (state: SoundState) =>
  !state.piano.layers[layer].on ? 0 : state.piano.focus === layer && state.piano.layers.A.on && state.piano.layers.B.on ? 2 : 1
export const INDICATORS: ReadonlyMap<string, (state: SoundState) => number> = new Map(Object.entries({
  'lamp.piano-a': layerLamp('A'), 'lamp.piano-b': layerLamp('B'),
  'lamp.sustped': lamp((state) => state.piano.sustPed),
  'lamp.pstick': lamp((state) => state.piano.pitchStick),
  'lamp.focus-organ': lamp((state) => state.fx.focus === 'organ'),
  'lamp.focus-piano': lamp((state) => state.fx.focus.startsWith('piano')),
  'lamp.focus-synth': lamp((state) => state.fx.focus.startsWith('synth')),
  'lamp.mod1-sync': lamp((state) => focusedChain(state).mod1.sync && canSync(focusedChain(state).mod1.type)),
  'lamp.delay-sync': lamp((state) => focusedChain(state).delay.sync),
  'lamp.ping-pong': lamp((state) => focusedChain(state).delay.pingPong),
  'lamp.delay-global': lamp((state) => state.fx.global.delay),
  'lamp.comp-global': lamp((state) => state.fx.global.comp),
  'lamp.reverb-global': lamp((state) => state.fx.global.reverb),
  'lamp.comp-fast': lamp((state) => focusedChain(state).comp.fast),
  'lamp.comp-active': lamp((state) => state.fx.on && focusedChain(state).comp.on),
  'lamp.drive': lamp((state) => state.fx.on && focusedChain(state).amp.on && focusedChain(state).amp.drive > 0),
  'lamp.rotary': lamp((state) => (['A', 'B'] as const).some((layer) => layerSounds(state, layer) && toRotary(state.fx, state.fx.chains[pianoChain(layer)]))),
}))
