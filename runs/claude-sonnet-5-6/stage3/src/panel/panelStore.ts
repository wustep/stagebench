/**
 * What the panel components read and write. Functional controls go to the
 * canonical sound state; all others keep a position that nothing else sees.
 * While a morph source is armed, moving a destination sets where it ends up.
 */
import { CONTROL_BY_ID, CONTROLS } from '../hardware/layout'
import { createHardwareStore, type HardwareStore, normalizeValue, range } from '../hardware/model'
import { destination } from '../state/morph'
import type { SoundStore, SoundState } from '../state/sound'
import { type BindingContext, createBindings, LAMPS } from './bindings'
import { morphTargets } from './morphTargets'

export interface MorphMark {
  wheel: boolean
  pedal: boolean
  /** The span a level or drawbar travels, in control units. */
  from: number
  to: number
}

export interface PanelStore extends HardwareStore {
  readonly sound: SoundStore
  /** True when the control changes the instrument, not only its own position. */
  functional(id: string): boolean
  /** Runs a control's Shift function if Shift applies; false if it did nothing. */
  shiftPress(id: string, held?: boolean): boolean
  /** Morph assignments of a control, encoded as "wheel,pedal,from,to" or "". */
  morph(id: string): string
}

const SHIFT_BUTTONS = new Set(['fx-shift', 'program-shift'])
/** Buttons that leave an open clock or transpose screen alone. */
const MENU_BUTTONS = new Set([...SHIFT_BUTTONS, 'master-clock', 'transpose'])

export const parseMorph = (text: string): MorphMark | null => {
  if (!text) return null
  const [wheel, pedal, from, to] = text.split(',').map(Number)
  return { wheel: wheel === 1, pedal: pedal === 1, from: from!, to: to! }
}

export function createPanelStore(sound: SoundStore, context: BindingContext): PanelStore {
  const bindings = createBindings(context)
  const decorative = createHardwareStore(CONTROLS)

  /** A one-shot Shift is spent by whatever is pressed next. */
  const disarm = (state: SoundState) => (state.shift ? { ...state, shift: false } : state)

  /** Using another button closes the dial's clock or transpose screen. */
  const leaveDialMenu = (id: string) => {
    const kind = sound.get().mode.menu?.kind
    if (MENU_BUTTONS.has(id) || (kind !== 'clock' && kind !== 'transpose')) return
    sound.update((s) => ({ ...s, mode: { ...s.mode, menu: null } }))
  }

  const shiftPress = (id: string, held = false) => {
    const binding = bindings[id]
    if (!binding?.shift || !(held || sound.get().shift)) return false
    sound.update((s) => disarm(binding.shift!(s)))
    return true
  }

  /** The state as the armed source would leave this control's destinations. */
  const shown = (state: SoundState, id: string) => {
    const armed = state.mode.armed
    if (!armed) return state
    return morphTargets(state, id).reduce((s, key) => {
      const end = state.morph[armed.source][key]
      return end === undefined ? s : destination(key)!.set(s, end)
    }, state)
  }

  /** Records what `change` did to a destination as the armed source's end value. */
  const assign = (state: SoundState, id: string, change: (s: SoundState) => SoundState): SoundState => {
    const armed = state.mode.armed!
    const keys = morphTargets(state, id)
    const before = shown(state, id)
    const after = change(before)
    const map = { ...state.morph[armed.source] }
    let readout = state.readout
    for (const key of keys) {
      const target = destination(key)!
      const base = target.get(state)
      const end = target.get(after)
      const name = armed.source === 'wheel' ? 'Wheel' : 'Control pedal'
      // Back at the starting value: the assignment is removed.
      if (Math.abs(end - base) < 1e-6) {
        delete map[key]
        readout = `${name} morph removed: ${target.label}`
      } else {
        map[key] = end
        readout = `${name} morph: ${target.label} ${Number(base.toFixed(1))} to ${Number(end.toFixed(1))}`
      }
    }
    return {
      ...state,
      readout,
      morph: { ...state.morph, [armed.source]: map },
      mode: { ...state.mode, armed: { ...armed, used: true } },
    }
  }

  const get = (id: string) => {
    const binding = bindings[id] ?? LAMPS[id]
    if (!binding) return decorative.get(id)
    return binding.read(shown(sound.get(), id))
  }

  const morphing = (id: string) => sound.get().mode.armed !== null && morphTargets(sound.get(), id).length > 0

  const set = (id: string, value: number) => {
    const binding = bindings[id]
    const control = CONTROL_BY_ID.get(id)
    if (!binding?.write || !control) return decorative.set(id, value)
    const next = normalizeValue(control, value)
    if (SHIFT_BUTTONS.has(id)) return sound.update((s) => binding.write!(s, next))
    const momentary = control.kind === 'button' && control.mode === 'momentary'
    if (momentary && next) {
      leaveDialMenu(id)
      if (shiftPress(id)) return
    }
    if (!momentary && get(id) === next) return
    if (morphing(id)) return sound.update((s) => assign(s, id, (shownState) => binding.write!(shownState, next)))
    sound.update((s) => (momentary && next ? disarm(binding.write!(s, next)) : binding.write!(s, next)))
  }

  return {
    sound,
    functional: (id) => id in bindings,
    shiftPress,
    get,
    snapshot: () => Object.fromEntries(CONTROLS.map((c) => [c.id, get(c.id)])),
    set,
    press(id) {
      leaveDialMenu(id)
      if (shiftPress(id)) return
      const binding = bindings[id]
      if (binding?.press) {
        // Rotary speed is a morph destination that is pressed, not turned.
        if (id === 'rotary-speed' && morphing(id)) {
          return sound.update((s) =>
            assign(s, id, () => {
              const assigned = s.morph[s.mode.armed!.source]['rotary.speed'] !== undefined
              return { ...s, rotary: { ...s.rotary, amount: assigned ? Number(s.rotary.fast) : Number(!s.rotary.fast) } }
            }),
          )
        }
        sound.update((s) => disarm(binding.press!(s)))
      } else {
        sound.update(disarm)
        decorative.press(id)
      }
    },
    nudge(id, steps) {
      const control = CONTROL_BY_ID.get(id)
      if (!bindings[id] || !control) return decorative.nudge(id, steps)
      set(id, get(id) + steps * (range(control)?.step ?? 1))
    },
    morph(id) {
      const state = sound.get()
      const keys = morphTargets(state, id)
      const key = keys[0]
      if (!key) return ''
      const wheel = state.morph.wheel[key]
      const pedal = state.morph.pedal[key]
      if (wheel === undefined && pedal === undefined) return ''
      const base = destination(key)!.get(state)
      const ends = [wheel, pedal].filter((v) => v !== undefined)
      const from = Math.min(base, ...ends)
      const to = Math.max(base, ...ends)
      return `${Number(wheel !== undefined)},${Number(pedal !== undefined)},${from},${to}`
    },
    subscribe(listener) {
      const offs = [sound.subscribe(listener), decorative.subscribe(listener)]
      return () => {
        for (const off of offs) off()
      }
    },
  }
}
