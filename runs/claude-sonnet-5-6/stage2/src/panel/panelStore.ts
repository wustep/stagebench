/**
 * What the panel components read and write. Functional controls go to the
 * canonical sound state; all others keep a position that nothing else sees.
 */
import { CONTROL_BY_ID, CONTROLS } from '../hardware/layout'
import { createHardwareStore, type HardwareStore, normalizeValue, range } from '../hardware/model'
import type { SoundStore, SoundState } from '../state/sound'
import { type BindingContext, createBindings, LAMPS } from './bindings'

export interface PanelStore extends HardwareStore {
  readonly sound: SoundStore
  /** True when the control changes the instrument, not only its own position. */
  functional(id: string): boolean
  /** Runs a control's Shift function if Shift applies; false if it did nothing. */
  shiftPress(id: string, held?: boolean): boolean
}

const SHIFT_BUTTONS = new Set(['fx-shift', 'program-shift'])

export function createPanelStore(sound: SoundStore, context: BindingContext): PanelStore {
  const bindings = createBindings(context)
  const decorative = createHardwareStore(CONTROLS)

  /** A one-shot Shift is spent by whatever is pressed next. */
  const disarm = (state: SoundState) => (state.shift ? { ...state, shift: false } : state)

  const shiftPress = (id: string, held = false) => {
    const binding = bindings[id]
    if (!binding?.shift || !(held || sound.get().shift)) return false
    sound.update((s) => disarm(binding.shift!(s)))
    return true
  }

  const get = (id: string) => {
    const binding = bindings[id] ?? LAMPS[id]
    if (!binding) return decorative.get(id)
    const value = binding.read(sound.get())
    // -1: the binding only adds a Shift function to a decorative control.
    return id === 'transpose' ? decorative.get(id) : value
  }

  const set = (id: string, value: number) => {
    const binding = bindings[id]
    const control = CONTROL_BY_ID.get(id)
    if (!binding?.write || !control) return decorative.set(id, value)
    const next = normalizeValue(control, value)
    if (SHIFT_BUTTONS.has(id)) return sound.update((s) => binding.write!(s, next))
    const momentary = control.kind === 'button' && control.mode === 'momentary'
    if (momentary && next && shiftPress(id)) return
    if (!momentary && binding.read(sound.get()) === next) return
    sound.update((s) => (momentary && next ? disarm(binding.write!(s, next)) : binding.write!(s, next)))
  }

  return {
    sound,
    functional: (id) => id in bindings && id !== 'transpose',
    shiftPress,
    get,
    snapshot: () => Object.fromEntries(CONTROLS.map((c) => [c.id, get(c.id)])),
    set,
    press(id) {
      if (shiftPress(id)) return
      const binding = bindings[id]
      if (binding?.press) sound.update((s) => disarm(binding.press!(s)))
      else {
        sound.update(disarm)
        decorative.press(id)
      }
    },
    nudge(id, steps) {
      const control = CONTROL_BY_ID.get(id)
      if (!bindings[id] || !control) return decorative.nudge(id, steps)
      set(id, get(id) + steps * (range(control)?.step ?? 1))
    },
    subscribe(listener) {
      const offs = [sound.subscribe(listener), decorative.subscribe(listener)]
      return () => {
        for (const off of offs) off()
      }
    },
  }
}
