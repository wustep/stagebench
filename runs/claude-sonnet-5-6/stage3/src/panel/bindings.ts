/**
 * The only route from a panel control to the sound. A control listed here (or
 * in the organ, synth and program tables) works; every other control is listed
 * in unsupported.ts and keeps its own position.
 */
import * as map from '../audio/mapping'
import {
  AMP_MODELS,
  ACOUSTICS,
  DELAY_FILTERS,
  DYN_COMP,
  editTargets,
  ELECTRIC_TIMBRES,
  ACOUSTIC_TIMBRES,
  focusedChain,
  focusedLayer,
  type GlobalUnit,
  isElectric,
  KB_TOUCH,
  LAYER_IDS,
  LAYER_NAMES,
  MOD1_TYPES,
  MOD2_TYPES,
  patchFocused,
  patchUnit,
  patchChain,
  PIANO_TYPES,
  REVERB_TONES,
  REVERB_TYPES,
  rotaryInUse,
  softRelease,
  type SoundState,
  stringResonance,
  timbreName,
  toggleGlobal,
  toggleGroup,
  UNISON,
  UNITS,
  type Unit,
  type Chain,
  type LayerState,
} from '../state/sound'
import { modelName, modelsOfType } from '../audio/library'
import { DIVISIONS, divisionFor } from '../state/clock'
import { isDirty } from '../state/programs'
import { layerZone, zoneCount } from '../state/zones'
import { type Binding, type BindingContext, cycle, flag, layerButton, layerFader, octave, onDown, say, sectionPower } from './common'
import { organBindings, organLamps } from './organBindings'
import { exitMenu, programBindings, programLamps } from './programBindings'
import { synthBindings, synthLamps } from './synthBindings'

export type { Binding, BindingContext, Command } from './common'

const layerTag = (state: SoundState) => LAYER_IDS[state.piano.focus]
const fxTag = (state: SoundState, unit: Unit) => {
  const count = editTargets(state, unit).length
  if (count === 6) return 'all layers'
  if (state.focus === 'organ') return 'organ'
  if (state.focus === 'synth') return count > 1 ? 'synth A+B+C' : `synth ${LAYER_NAMES[state.synth.focus]}`
  return count > 1 ? 'A+B' : LAYER_IDS[state.piano.focus]
}

const layerSetting = (
  name: string,
  read: (layer: LayerState) => number,
  change: (layer: LayerState) => Partial<LayerState>,
  describe: (layer: LayerState) => string,
): Binding => ({
  read: (s) => read(focusedLayer(s)),
  press(s) {
    const next = patchFocused(s, change(focusedLayer(s)))
    return say(next, `${layerTag(next)} ${name}: ${describe(focusedLayer(next))}`)
  },
})

function unitKnob<U extends Unit>(
  unit: U,
  key: keyof Chain[U] & string,
  name: string,
  format: (value: number, chain: Chain) => string,
): Binding {
  return {
    read: (s) => Math.round((focusedChain(s)[unit][key] as number) * 10) / 10,
    write(s, value) {
      const next = patchUnit(s, unit, { [key]: value } as Partial<Chain[U]>)
      return say(next, `FX ${fxTag(next, unit)} ${name} ${format(value, focusedChain(next))}`)
    },
  }
}

function unitPower(unit: Unit, name: string): Binding {
  return {
    read: (s) => (focusedChain(s)[unit].on ? 1 : 0),
    press(s) {
      const on = !focusedChain(s)[unit].on
      const next = patchUnit(s, unit, { on })
      return say(next, `FX ${fxTag(next, unit)} ${name} ${on ? 'on' : 'off'}`)
    },
  }
}

function unitChoice<U extends Unit>(
  unit: U,
  key: keyof Chain[U] & string,
  name: string,
  choices: readonly string[],
  /** -1 when "none of the listed" is a position of its own. */
  first = 0,
): Binding {
  return {
    read: (s) => focusedChain(s)[unit][key] as number,
    press(s) {
      const current = focusedChain(s)[unit][key] as number
      const value = current + 1 >= choices.length ? first : current + 1
      const next = patchUnit(s, unit, { [key]: value } as Partial<Chain[U]>)
      return say(next, `FX ${fxTag(next, unit)} ${name}: ${value < 0 ? 'EQ only' : choices[value]}`)
    },
  }
}

const withGlobal = (unit: GlobalUnit, name: string, power: Binding): Binding => ({
  ...power,
  shift: (s) => {
    const next = toggleGlobal(s, unit)
    return say(next, `${name} global ${next.fx.global[unit] ? 'on' : 'off'}`)
  },
})

/** Shift arms one second function; while a display menu is open it is Exit. */
const shiftButton: Binding = {
  read: (s) => (s.shift ? 1 : 0),
  write(s, down) {
    if (!down) return s
    if (s.mode.menu) return say(exitMenu(s), 'Exit')
    return say({ ...s, shift: !s.shift }, s.shift ? 'Shift off' : 'Shift: press a function')
  },
}

/** Knobs whose MST CLK function (Shift) locks them to the master clock. */
function clockKnob(unit: 'mod1' | 'delay', key: 'rate' | 'tempo', name: string, free: (value: number) => string): Binding {
  return {
    ...unitKnob(unit, key as never, name, (v, c) => (c[unit].sync ? divisionFor(v).name : free(v))),
    shift(s) {
      const sync = !focusedChain(s)[unit].sync
      const label = sync ? `synced (${DIVISIONS.length} note values)` : 'free'
      return say(patchUnit(s, unit, { sync } as never), `${name} ${label}`)
    },
  }
}

/** Focuses a section's effect chains; pressed again it steps through its layers. */
const fxFocus = (section: 'piano' | 'synth', count: number): Binding => ({
  read: () => 0,
  write(s, down) {
    if (!down) return s
    const focus = s.focus === section ? cycle(count, s[section].focus) : s[section].focus
    const next = { ...s, focus: section, [section]: { ...s[section], focus } }
    return say(next, `FX focus: ${section} ${LAYER_NAMES[focus]}`)
  },
  shift(s) {
    const key = section === 'piano' ? 'group' : 'synthGroup'
    const on = !s.fx[key]
    return say(toggleGroup({ ...s, focus: section }), `${section === 'piano' ? 'Piano' : 'Synth'} FX group ${on ? 'on' : 'off'}`)
  },
})

const allEffectsOff = (s: SoundState) =>
  say(
    s.fx.chains.reduce(
      (state, _, bus) => UNITS.reduce((next, unit) => patchChain(next, bus, unit, { on: false }), state),
      s,
    ),
    'All effects off',
  )

const stepModel = (s: SoundState, steps: number) => {
  const layer = focusedLayer(s)
  const count = modelsOfType(PIANO_TYPES[layer.type]!).length
  const models = [...layer.models]
  models[layer.type] = (((models[layer.type]! + steps) % count) + count) % count
  const next = patchFocused(s, { models })
  return say(next, `${layerTag(s)} model: ${modelName(focusedLayer(next))}`)
}

export function createBindings(context: BindingContext): Readonly<Record<string, Binding>> {
  let taps: number[] = []

  return {
    'master-level': {
      read: (s) => s.masterLevel,
      write: (s, masterLevel) => say({ ...s, masterLevel }, `Master level ${masterLevel.toFixed(1)}`),
    },
    'pitch-stick': {
      read: (s) => s.bend,
      write: (s, bend) => ({ ...s, bend }),
    },

    'mod-wheel': {
      read: (s) => s.wheel,
      write: (s, wheel) => ({ ...s, wheel }),
    },

    ...organBindings(),
    ...synthBindings(),
    ...programBindings(context),

    // Piano section
    'piano-on': sectionPower('piano'),
    'piano-a-on': layerButton('piano', 0),
    'piano-b-on': layerButton('piano', 1),
    'piano-a-level': layerFader('piano', 0),
    'piano-b-level': layerFader('piano', 1),
    'piano-octave-down': octave('piano', -1),
    'piano-octave-up': octave('piano', 1),
    'piano-type': {
      read: (s) => focusedLayer(s).type,
      press(s) {
        const next = patchFocused(s, { type: (focusedLayer(s).type + 1) % PIANO_TYPES.length })
        return say(next, `${layerTag(s)} ${PIANO_TYPES[focusedLayer(next).type]}: ${modelName(focusedLayer(next))}`)
      },
    },
    'piano-model': {
      read: (s) => focusedLayer(s).models[focusedLayer(s).type]!,
      write: (s, value) => stepModel(s, value - focusedLayer(s).models[focusedLayer(s).type]!),
    },
    'piano-timbre': {
      read: (s) => {
        const layer = focusedLayer(s)
        return isElectric(layer) ? layer.timbre.electric : layer.timbre.acoustic
      },
      press(s) {
        const layer = focusedLayer(s)
        const family = isElectric(layer) ? 'electric' : 'acoustic'
        const count = (family === 'electric' ? ELECTRIC_TIMBRES : ACOUSTIC_TIMBRES).length
        const next = patchFocused(s, { timbre: { ...layer.timbre, [family]: (layer.timbre[family] + 1) % count } })
        return say(next, `${layerTag(s)} timbre: ${timbreName(focusedLayer(next))}`)
      },
    },
    'piano-acoustics': {
      read: (s) => focusedLayer(s).acoustics,
      press(s) {
        const next = patchFocused(s, { acoustics: (focusedLayer(s).acoustics + 1) % ACOUSTICS.length })
        const layer = focusedLayer(next)
        const missing = [
          (layer.acoustics & 1) === 1 && !softRelease(layer) ? 'no soft release' : null,
          (layer.acoustics & 2) === 2 && !stringResonance(layer) ? 'no string res' : null,
        ].filter(Boolean)
        const note = missing.length ? ` (${missing.join(', ')} on this type)` : ''
        return say(next, `${layerTag(s)} ${ACOUSTICS[layer.acoustics]}${note}`)
      },
    },
    'piano-unison': layerSetting('unison', (l) => l.unison, (l) => ({ unison: (l.unison + 1) % UNISON.length }), (l) => UNISON[l.unison]!),
    'piano-kb-touch': layerSetting('KB touch', (l) => l.kbTouch, (l) => ({ kbTouch: (l.kbTouch + 1) % KB_TOUCH.length }), (l) => KB_TOUCH[l.kbTouch]!),
    'piano-dyn-comp': layerSetting('dyn comp', (l) => l.dynComp, (l) => ({ dynComp: (l.dynComp + 1) % DYN_COMP.length }), (l) => DYN_COMP[l.dynComp]!),

    // Layer effects
    'fx-on': {
      read: (s) => (s.fx.on ? 1 : 0),
      press: (s) => say({ ...s, fx: { ...s.fx, on: !s.fx.on } }, `Layer effects ${s.fx.on ? 'bypassed' : 'on'}`),
    },
    'fx-shift': shiftButton,
    'program-shift': shiftButton,
    'fx-focus-organ': onDown((s) => say({ ...s, focus: 'organ' }, 'FX focus: organ'), allEffectsOff),
    'fx-focus-piano': fxFocus('piano', 2),
    'fx-focus-synth': fxFocus('synth', 3),

    'fx-mod1-on': unitPower('mod1', 'Mod 1'),
    'fx-mod1-type': unitChoice('mod1', 'type', 'Mod 1', MOD1_TYPES),
    'fx-mod1-rate': {
      ...clockKnob('mod1', 'rate', 'Mod 1 rate', (v) => map.hertz(map.lfoHz(v))),
      write(s, rate) {
        const next = patchUnit(s, 'mod1', { rate })
        const { type, sync } = focusedChain(next).mod1
        const text = sync
          ? divisionFor(rate).name
          : type === 2
            ? map.hertz(map.ringModHz(rate))
            : type === 3
              ? `sens ${map.percent(rate)}`
              : map.hertz(map.lfoHz(rate))
        return say(next, `FX ${fxTag(next, 'mod1')} Mod 1 rate ${text}`)
      },
    },
    'fx-mod1-amount': unitKnob('mod1', 'amount', 'Mod 1 amount', map.percent),

    'fx-mod2-on': unitPower('mod2', 'Mod 2'),
    'fx-mod2-type': unitChoice('mod2', 'type', 'Mod 2', MOD2_TYPES),
    'fx-mod2-rate': unitKnob('mod2', 'rate', 'Mod 2 rate', (v) => map.hertz(map.lfoHz(v))),
    'fx-mod2-amount': unitKnob('mod2', 'amount', 'Mod 2 amount', map.percent),

    'fx-delay-on': withGlobal('delay', 'Delay', unitPower('delay', 'Delay')),
    'fx-delay-tempo': clockKnob('delay', 'tempo', 'Delay time', (v) => map.milliseconds(map.delaySeconds(v))),
    'fx-delay-feedback': unitKnob('delay', 'feedback', 'Delay feedback', map.percent),
    'fx-delay-mix': unitKnob('delay', 'mix', 'Delay wet', map.percent),
    'fx-delay-filter': {
      ...unitChoice('delay', 'filter', 'Delay filter', DELAY_FILTERS),
      shift(s) {
        const pingPong = !focusedChain(s).delay.pingPong
        return say(patchUnit(s, 'delay', { pingPong }), `Ping pong ${pingPong ? 'on' : 'off'}`)
      },
    },
    'fx-delay-tap': {
      read: () => 0,
      write(s, down) {
        if (!down) return s
        const now = context.now()
        // A pause of more than two seconds starts a new tempo.
        if (taps.length && now - taps[taps.length - 1]! > 2000) taps = []
        taps = [...taps, now].slice(-4)
        if (taps.length < 2) return say(s, 'Tap again to set the delay time')
        const seconds = (taps[taps.length - 1]! - taps[0]!) / (taps.length - 1) / 1000
        const tempo = map.tempoForSeconds(seconds)
        // A tapped time replaces clock sync.
        return say(
          patchUnit(s, 'delay', { tempo, sync: false }),
          `Delay time ${map.milliseconds(map.delaySeconds(tempo))} (tapped)`,
        )
      },
    },

    'fx-amp-on': unitPower('amp', 'Amp/EQ'),
    'fx-amp-model': unitChoice('amp', 'model', 'Amp', AMP_MODELS, -1),
    'fx-amp-drive': unitKnob('amp', 'drive', 'Drive', map.percent),
    'fx-eq-frequency': unitKnob('amp', 'freq', 'Freq', (v) => map.hertz(map.midHz(v))),
    'fx-eq-bass': unitKnob('amp', 'bass', 'Bass', map.decibels),
    'fx-eq-mid': unitKnob('amp', 'mid', 'Mid/Res', map.decibels),
    'fx-eq-treble': unitKnob('amp', 'treble', 'Treble', map.decibels),

    'fx-comp-on': withGlobal('comp', 'Compressor', unitPower('comp', 'Compressor')),
    'fx-comp-amount': {
      ...unitKnob('comp', 'amount', 'Compression', map.percent),
      shift(s) {
        const fast = !focusedChain(s).comp.fast
        return say(patchUnit(s, 'comp', { fast }), `Compressor ${fast ? 'fast' : 'normal'} release`)
      },
    },

    'fx-reverb-on': withGlobal('reverb', 'Reverb', unitPower('reverb', 'Reverb')),
    'fx-reverb-type': unitChoice('reverb', 'type', 'Reverb', REVERB_TYPES),
    'fx-reverb-tone': unitChoice('reverb', 'tone', 'Reverb tone', REVERB_TONES),
    'fx-reverb-mix': unitKnob('reverb', 'mix', 'Reverb wet', map.percent),

    // Rotary speaker (one instance, shared by everything routed into it)
    'rotary-speed': {
      read: (s) => (s.rotary.fast ? 1 : 0),
      press: (s) =>
        say(
          { ...s, rotary: { ...s.rotary, fast: !s.rotary.fast } },
          `Rotary ${s.rotary.fast ? 'slow' : 'fast'}${rotaryInUse(s) ? '' : ' (no layer is To Rotary)'}`,
        ),
    },
    'rotary-source': onDown((s) => {
      const organ = !s.rotary.organ
      return say({ ...s, rotary: { ...s.rotary, organ } }, `Organ ${organ ? 'to the rotary speaker' : 'bypasses the rotary'}`)
    }),
    'rotary-stop-mode': {
      read: (s) => (s.rotary.stopMode ? 1 : 0),
      press: (s) =>
        say(
          { ...s, rotary: { ...s.rotary, stopMode: !s.rotary.stopMode } },
          `Rotary stop mode ${s.rotary.stopMode ? 'off' : 'on'}`,
        ),
    },
    'rotary-drive': {
      read: (s) => s.rotary.drive,
      write: (s, drive) => say({ ...s, rotary: { ...s.rotary, drive } }, `Rotary drive ${map.percent(drive)}`),
    },

  }
}

const zoneLamps = (section: 'piano' | 'organ' | 'synth') =>
  Object.fromEntries(
    [0, 1, 2, 3].map((zone) => [
      `${section}-zone-${zone}`,
      flag((s) => {
        const [low, high] = layerZone(s, s[section].layers[s[section].focus]!)
        return zoneCount(s) > 1 && zone >= low && zone <= high
      }),
    ]),
  )

/** Printed lamps that show state without being a control of their own. */
export const LAMPS: Readonly<Record<string, Binding>> = {
  'piano-fx-focus': flag((s) => s.focus === 'piano'),
  'piano-sustped': flag((s) => s.piano.sustPed),
  'piano-pstick': flag((s) => s.piano.pstick),
  'piano-a-focused': flag((s) => s.piano.focus === 0 && s.piano.layers[0].on && s.piano.layers[1].on),
  'piano-b-focused': flag((s) => s.piano.focus === 1 && s.piano.layers[0].on && s.piano.layers[1].on),
  'fx-focus-a': flag((s) => s.focus === 'piano' && (s.fx.group || s.piano.focus === 0)),
  'fx-focus-b': flag((s) => s.focus === 'piano' && (s.fx.group || s.piano.focus === 1)),
  'fx-focus-organ-lamp': flag((s) => s.focus === 'organ'),
  ...Object.fromEntries(
    [0, 1, 2].map((i) => [
      `fx-focus-synth-${i}`,
      flag((s) => s.focus === 'synth' && (s.fx.synthGroup || s.synth.focus === i)),
    ]),
  ),
  'fx-mod1-sync': flag((s) => focusedChain(s).mod1.sync === true),
  'fx-delay-sync': flag((s) => focusedChain(s).delay.sync),
  'fx-delay-global': flag((s) => s.fx.global.delay),
  'fx-comp-global': flag((s) => s.fx.global.comp),
  'fx-reverb-global': flag((s) => s.fx.global.reverb),
  'fx-delay-pingpong': flag((s) => focusedChain(s).delay.pingPong),
  'fx-comp-fast': flag((s) => focusedChain(s).comp.fast),
  'fx-drive-active': flag((s) => focusedChain(s).amp.on && focusedChain(s).amp.drive > 0),
  'rotary-active': flag(rotaryInUse),
  'rotary-source': flag((s) => s.rotary.organ),
  'program-dirty': flag(isDirty),
  ...zoneLamps('piano'),
  ...zoneLamps('organ'),
  ...zoneLamps('synth'),
  ...organLamps,
  ...synthLamps,
  ...programLamps,
}
