import { CONTROLS, CONTROLS_BY_ID } from './surface'
import type { ControlDef } from './types'

/**
 * Presentation state of the panel: one number per control ID, and nothing else.
 *
 * In this phase no audio, MIDI or note code imports this module. A control moving here changes what is
 * drawn and announced, never what is heard.
 */
export type PanelState = Readonly<Record<string, number>>

export const initialPanelState = (): PanelState => Object.fromEntries(CONTROLS.map((control) => [control.id, control.initial]))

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

export interface PanelStore {
  get(id: string): number
  snapshot(): PanelState
  set(id: string, value: number): void
  /** A button press: flips a toggle, advances a selector. */
  press(id: string): void
  subscribe(listener: () => void): () => void
}

export function createPanelStore(): PanelStore {
  let state = initialPanelState()
  const listeners = new Set<() => void>()
  const find = (id: string) => {
    const control = CONTROLS_BY_ID.get(id)
    if (!control) throw new Error(`Unknown control: ${id}`)
    return control
  }
  const set = (id: string, value: number) => {
    const next = Number(normalize(find(id), value).toFixed(3))
    if (next === state[id]) return
    state = { ...state, [id]: next }
    for (const listener of listeners) listener()
  }
  return {
    get: (id) => state[id] ?? 0,
    snapshot: () => state,
    set,
    press: (id) => set(id, find(id).kind === 'toggle' ? 1 - state[id]! : state[id]! + 1),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

/** What the control currently shows, in words, for assistive technology. */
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
