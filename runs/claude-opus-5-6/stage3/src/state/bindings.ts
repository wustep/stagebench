import {
  choice, decibels, fixed, hertz, knob, lamp, layerButton, layerLamp, leftOut, levelFader, octaveButton, onOff, toggle, zoneLamps, type Binding,
} from './bindingKit'
import { drawbarGraph, organ, organLamps } from './bindingsOrgan'
import { SHIFT, program, programLamps } from './bindingsProgram'
import { synth, synthLamps } from './bindingsSynth'
import { PARTS, partSounds } from './keyboard'
import { PIANO_TYPES, TIMBRE_CYCLE, hasSoftRelease, hasStringRes, modelsOf, timbreName } from './models'
import { MORPHABLE, morphRange, morphed } from './morph'
import { DRAWBAR_IDS } from './organ'
import {
  AMP_TYPES, DELAY_DIVISIONS, DELAY_FILTERS, MOD1_TYPES, MOD2_TYPES, MOD_DIVISIONS, REVERB_TONES, REVERB_TYPES,
  canSync, delayKnob, delayMs, delayTimeMs, divisionAt, editFx, editLayer, editPiano, editUnit, focusedChain,
  midHz, mod1Rate, mod2Hz, modelOf, pianoChain, reachesRotary, ringHz, selectModel, tapTempo, toggleGlobal, toggleGroup,
  type ChainId, type FxChain, type GlobalUnit, type PianoLayer, type SoundState, type UnitId,
} from './sound'

// ---- piano ------------------------------------------------------------------------------------------

const focused = (state: SoundState) => state.piano.layers[state.piano.focus]
const familyOf = (state: SoundState) => modelOf(focused(state)).family
const detail = <K extends 'unison' | 'touch' | 'dynComp'>(key: K, names: readonly string[]): Binding => ({
  get: (state) => focused(state)[key], set: (state, value) => editLayer(state, { [key]: value } as Partial<PianoLayer>),
  press: (state) => editLayer(state, { [key]: (focused(state)[key] + 1) % names.length } as Partial<PianoLayer>),
  describe: (state) => names[focused(state)[key]]!,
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
  'piano.layer-a-level': levelFader('A'), 'piano.layer-b-level': levelFader('B'),
  'piano.layer-a-on': layerButton('A', (state) => editPiano(state, { sustPed: !state.piano.sustPed })),
  'piano.layer-b-on': layerButton('B', (state) => editPiano(state, { pitchStick: !state.piano.pitchStick })),
  'piano.timbre': {
    get: (state) => focused(state).timbre,
    set: (state, value) => (TIMBRE_CYCLE[familyOf(state)].includes(value) ? editLayer(state, { timbre: value }) : state),
    press: (state) => {
      const cycle = TIMBRE_CYCLE[familyOf(state)]
      return editLayer(state, { timbre: cycle[(cycle.indexOf(focused(state).timbre) + 1) % cycle.length]! })
    },
    describe: (state) => timbreName(familyOf(state), focused(state).timbre),
  },
  'piano.octave-down': octaveButton('piano', -1), 'piano.octave-up': octaveButton('piano', 1),
  'piano.acoustics': {
    get: acousticsIndex, set: setAcoustics,
    press: (state) => setAcoustics(state, (acousticsIndex(state) + 1) % (hasStringRes(familyOf(state)) ? 4 : 2)),
    ...leftOut,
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
  'effects.shift': SHIFT,
  'effects.focus-organ': {
    get: (state) => Number(state.fx.focus === 'organ'), press: (state) => editFx(state, { focus: 'organ' }),
    describe: (state) => (state.fx.focus === 'organ' ? 'Focused' : 'Not focused'),
  },
  'effects.focus-piano': focusButton('piano', ['pianoA', 'pianoB']),
  'effects.focus-synth': focusButton('synth', ['synthA', 'synthB', 'synthC']),

  'effects.mod1-on': unitOn('mod1'),
  'effects.mod1-type': { ...choice(MOD1_TYPES, (state) => focusedChain(state).mod1.type, (state, type) => editUnit(state, 'mod1', { type })), ...leftOut },
  'effects.mod1-rate': fxKnob('mod1', 'rate', ({ mod1 }, state) =>
    mod1.type === 'Ring Mod' ? hertz(ringHz(mod1.rate)) : mod1.type === 'A-Wah' ? `Sens ${fixed(mod1.rate)}`
      : mod1.sync ? `${divisionAt(MOD_DIVISIONS, mod1.rate)[0]} at ${state.clock} BPM` : hertz(mod1Rate(mod1, state.clock)),
  { shiftTurn: (state, up) => (canSync(focusedChain(state).mod1.type) ? editUnit(state, 'mod1', { sync: up }) : state) }),
  'effects.mod1-amount': fxKnob('mod1', 'amount'),
  'effects.mod2-on': unitOn('mod2'),
  'effects.mod2-type': { ...choice(MOD2_TYPES, (state) => focusedChain(state).mod2.type, (state, type) => editUnit(state, 'mod2', { type })), ...leftOut },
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
  'effects.amp-type': { ...choice(AMP_TYPES, (state) => focusedChain(state).amp.type, (state, type) => editUnit(state, 'amp', { type })), ...leftOut },
  'effects.amp-drive': fxKnob('amp', 'drive'),
  'effects.eq-bass': fxKnob('amp', 'bass', ({ amp }) => decibels(amp.bass)),
  'effects.eq-treble': fxKnob('amp', 'treble', ({ amp }) => decibels(amp.treble)),
  'effects.eq-mid': fxKnob('amp', 'mid', ({ amp }) => (isFilter(amp.type) ? `Res ${Math.round(((amp.mid + 15) / 30) * 100)}%` : decibels(amp.mid))),
  'effects.eq-frequency': fxKnob('amp', 'freq', ({ amp }) => hertz(midHz(amp.freq))),

  'effects.comp-on': globalUnitOn('comp'),
  'effects.comp-amount': fxKnob('comp', 'amount', ({ comp }) => `${fixed(comp.amount)}${comp.fast ? ', fast' : ''}`, {
    shiftTurn: (state, up) => editUnit(state, 'comp', { fast: up }),
  }),

  'effects.reverb-on': globalUnitOn('reverb'),
  'effects.reverb-type': { ...choice(REVERB_TYPES, (state) => focusedChain(state).reverb.type, (state, type) => editUnit(state, 'reverb', { type })), ...leftOut },
  'effects.reverb-tone': choice(REVERB_TONES, (state) => focusedChain(state).reverb.tone, (state, tone) => editUnit(state, 'reverb', { tone })),
  'effects.reverb-mix': fxKnob('reverb', 'mix', ({ reverb }) => `${percent(reverb.mix)} wet`),
}
function isFilter(type: FxChain['amp']['type']) { return type === 'LP24 Filter' || type === 'HP24 Filter' }

const performance: Record<string, Binding> = {
  'performance.master-level': knob((state) => state.master, (state, master) => ({ ...state, master })),
  'performance.pitch-stick': knob((state) => state.bend * 10, (state, value) => ({ ...state, bend: value / 10 }), (state) =>
    `${state.bend === 0 ? 'Centred' : `${Math.abs(state.bend * 2).toFixed(1)} semitones ${state.bend < 0 ? 'down' : 'up'}`}${state.piano.pitchStick ? '' : ', piano PSTICK is off'}`),
  'performance.mod-wheel': knob((state) => state.wheel, (state, wheel) => ({ ...state, wheel })),
  'performance.rotary-drive': knob((state) => state.rotary.drive, (state, drive) => ({ ...state, rotary: { ...state.rotary, drive } })),
  'performance.rotary-speed': {
    ...toggle((state) => state.rotary.fast, (state, fast) => ({ ...state, rotary: { ...state.rotary, fast } })),
    describe: ({ rotary }) => ((rotary.blend ?? Number(rotary.fast)) >= 0.5 ? 'Fast' : rotary.stopMode ? 'Stopped' : 'Slow'),
  },
  // Shift + Organ is Close Mic, which every phase leaves out.
  'performance.rotary-organ': toggle((state) => state.rotary.organ, (state, routed) => ({ ...state, rotary: { ...state.rotary, organ: routed } }), leftOut),
  // Shift + Stop Mode picks a stop angle, which every phase leaves out.
  'performance.rotary-stop-mode': toggle((state) => state.rotary.stopMode, (state, stopMode) => ({ ...state, rotary: { ...state.rotary, stopMode } }), leftOut),
}

export const BINDINGS: ReadonlyMap<string, Binding> = new Map(Object.entries({ ...performance, ...organ, ...piano, ...program, ...synth, ...effects }))

/** Lamps and graphs that show state no single control holds. 0 off, 1 lit, 2 blinking. */
export const INDICATORS: ReadonlyMap<string, (state: SoundState) => number> = new Map(Object.entries({
  'lamp.piano-a': layerLamp('A'), 'lamp.piano-b': layerLamp('B'),
  'lamp.sustped': lamp((state) => state.piano.sustPed),
  'lamp.pstick': lamp((state) => state.piano.pitchStick),
  ...zoneLamps('piano'), ...organLamps, ...synthLamps, ...programLamps,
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
  'lamp.rotary': lamp((state) => PARTS.some((part) => partSounds(state, part) && reachesRotary(state, part.chain))),
  // The green lamp next to every knob that a morph can move.
  ...Object.fromEntries(MORPHABLE.map((id) => [`lamp.morph.${id}`, lamp((state) => Object.keys(morphRange(state, id)).length > 0)])),
  // How far each source takes it, for the LED graphs: the end of its range, or -1.
  ...Object.fromEntries(MORPHABLE.map((id) => [`end.${id}`, (state: SoundState) => Object.values(morphRange(state, id)).at(-1)?.[1] ?? -1])),
  // LED graphs follow the morphed level, while the fader or drawbar itself stays where it was set.
  ...Object.fromEntries(MORPHABLE.filter((id) => id.endsWith('-level')).map((id) => [`graph.${id}`, (state: SoundState) => BINDINGS.get(id)!.get(morphed(state))])),
  ...Object.fromEntries(DRAWBAR_IDS.map((name, bar) => [`graph.organ.drawbar-${name}`, (state: SoundState) => drawbarGraph(morphed(state), bar)])),
}))
