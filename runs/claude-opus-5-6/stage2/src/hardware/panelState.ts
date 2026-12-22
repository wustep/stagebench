import { BINDINGS, INDICATORS } from '../state/bindings'
import { initialSound, type SoundState } from '../state/sound'
import { CONTROLS, CONTROLS_BY_ID } from './surface'
import type { ControlDef } from './types'

/**
 * The panel: one number per control ID. Functional controls are views of the canonical sound state, through
 * `src/state/bindings.ts`; decorative ones only have the position stored here, which no audio code can see.
 */
export type PanelState = Readonly<Record<string, number>>

export const isLive = (id: string) => BINDINGS.has(id)

const round = (value: number) => Number(value.toFixed(3))
const viewOf = (sound: SoundState, positions: PanelState): PanelState =>
  Object.fromEntries(CONTROLS.map(({ id }) => [id, BINDINGS.has(id) ? round(BINDINGS.get(id)!.get(sound)) : positions[id]!]))

export const initialPanelState = (): PanelState =>
  viewOf(initialSound(), Object.fromEntries(CONTROLS.map((control) => [control.id, control.initial])))

/** Brings any requested value onto the positions the physical control can take. */
export function normalize(control: ControlDef, value: number): number {
  switch (control.kind) {
    case 'toggle': return value ? 1 : 0
    case 'selector': return ((Math.round(value) % control.states.length) + control.states.length) % control.states.length
    case 'encoder': return Math.round(value)
    default: {
      const clamped = Math.min(control.max, Math.max(control.min, value))
      return Math.round(clamped / control.step) * control.step
    }
  }
}

export interface PressOptions {
  /** Shift was held; the panel's own Shift button counts too. */
  shift?: boolean
  /** The button was held down instead of tapped. */
  hold?: boolean
}

export interface PanelStore {
  /** Position of a control, or state of a lamp (`lamp.*`). */
  get(id: string): number
  snapshot(): PanelState
  /** What the engine plays from. Replaced, never mutated. */
  sound(): SoundState
  set(id: string, value: number, options?: PressOptions): void
  press(id: string, options?: PressOptions): void
  /** Whether holding this button does something of its own. */
  holds(id: string): boolean
  /** The control's setting in words. */
  describe(id: string): string
  /** The control last operated, for the display's parameter hint. */
  touched(): string | null
  subscribe(listener: () => void): () => void
}

export function createPanelStore({ now = () => performance.now() }: { now?: () => number } = {}): PanelStore {
  let sound = initialSound()
  let positions = initialPanelState()
  let view = positions
  let touched: string | null = null
  const listeners = new Set<() => void>()
  const find = (id: string) => {
    const control = CONTROLS_BY_ID.get(id)
    if (!control) throw new Error(`Unknown control: ${id}`)
    return control
  }
  const publish = (id: string, change: () => boolean) => {
    const changed = change()
    if (!changed && touched === id) return
    touched = id
    if (changed) view = viewOf(sound, positions)
    for (const listener of listeners) listener()
  }
  const edit = (id: string, next: SoundState) => publish(id, () => {
    const changed = next !== sound
    sound = next
    return changed
  })
  const move = (control: ControlDef, value: number) => publish(control.id, () => {
    const next = round(normalize(control, value))
    if (next === positions[control.id]) return false
    positions = { ...positions, [control.id]: next }
    return true
  })
  return {
    get: (id) => INDICATORS.get(id)?.(sound) ?? view[id] ?? 0,
    snapshot: () => view,
    sound: () => sound,
    set(id, value, options) {
      const control = find(id)
      const binding = BINDINGS.get(id)
      if (!binding) return move(control, value)
      const current = binding.get(sound)
      if (binding.shiftTurn && (options?.shift || sound.shift)) {
        if (value !== view[id]) edit(id, binding.shiftTurn(sound, value > view[id]!))
        return
      }
      const next = round(normalize(control, value))
      if (next === round(current)) return
      edit(id, binding.set ? binding.set(sound, next) : binding.press!(sound, now()))
    },
    press(id, options) {
      const control = find(id)
      const binding = BINDINGS.get(id)
      if (!binding) return move(control, control.kind === 'toggle' ? 1 - view[id]! : view[id]! + 1)
      if (options?.hold && binding.hold) return edit(id, binding.hold(sound))
      // The Shift button itself must always work, or it could never be let go.
      const shifted = (options?.shift || sound.shift) && id !== 'effects.shift'
      edit(id, shifted && binding.shiftPress ? binding.shiftPress(sound) : binding.press!(sound, now()))
    },
    holds: (id) => BINDINGS.get(id)?.hold !== undefined,
    describe: (id) => BINDINGS.get(id)?.describe(sound) ?? describeValue(find(id), view[id]!),
    touched: () => touched,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

/** What a decorative control currently shows, in words, for assistive technology. */
export function describeValue(control: ControlDef, value: number): string {
  switch (control.kind) {
    case 'toggle': return value ? 'On' : 'Off'
    case 'selector': return control.states[value]!
    case 'encoder': return `${value} ${Math.abs(value) === 1 ? 'click' : 'clicks'} from start`
    case 'stick': return value === 0 ? 'Centred' : `${Math.abs(value)} ${value < 0 ? 'left' : 'right'}`
    case 'drawbar': return `${value} of ${control.max}`
    default: return value.toFixed(1)
  }
}
