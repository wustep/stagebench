/**
 * Presentation state of the panel: where every knob, slider and lamp sits.
 * Nothing in here reaches audio, MIDI or the displays.
 */
import { CONTROLS } from './layout'
import type { Control } from './types'

export type HardwareState = Readonly<Record<string, number>>

const round = (v: number) => Math.round(v * 1000) / 1000

export function initialValue(control: Control): number {
  switch (control.kind) {
    case 'button':
    case 'encoder':
      return 0
    default:
      return control.initial
  }
}

export function range(control: Control): { min: number; max: number; step: number } | null {
  switch (control.kind) {
    case 'knob':
    case 'fader':
    case 'drawbar':
    case 'wheel':
    case 'stick':
      return { min: control.min, max: control.max, step: control.step }
    default:
      return null
  }
}

export function normalizeValue(control: Control, value: number): number {
  switch (control.kind) {
    case 'button':
      return value ? 1 : 0
    case 'selector': {
      const n = control.options.length
      if (value < 0) return -1
      return Math.round(value) % n
    }
    case 'encoder':
      return Math.round(value)
    default: {
      const { min, max, step } = range(control)!
      const snapped = min + Math.round((value - min) / step) * step
      return round(Math.min(max, Math.max(min, snapped)))
    }
  }
}

/** The effect of pressing a button or selector once. */
export function pressValue(control: Control, current: number): number {
  if (control.kind === 'button') return control.mode === 'toggle' ? (current ? 0 : 1) : current
  if (control.kind === 'selector') return (current + 1) % control.options.length
  return current
}

export const initialState = (): HardwareState =>
  Object.fromEntries(CONTROLS.map((c) => [c.id, initialValue(c)]))

export interface HardwareStore {
  get(id: string): number
  snapshot(): HardwareState
  set(id: string, value: number): void
  press(id: string): void
  nudge(id: string, steps: number): void
  subscribe(listener: () => void): () => void
}

export function createHardwareStore(controls: readonly Control[] = CONTROLS): HardwareStore {
  const byId = new Map(controls.map((c) => [c.id, c]))
  let state: Record<string, number> = Object.fromEntries(controls.map((c) => [c.id, initialValue(c)]))
  const listeners = new Set<() => void>()
  const lookup = (id: string) => {
    const control = byId.get(id)
    if (!control) throw new Error(`Unknown control ${id}`)
    return control
  }
  const commit = (id: string, value: number) => {
    if (state[id] === value) return
    state = { ...state, [id]: value }
    for (const listener of listeners) listener()
  }
  return {
    get: (id) => state[id] ?? 0,
    snapshot: () => state,
    set: (id, value) => commit(id, normalizeValue(lookup(id), value)),
    press: (id) => commit(id, pressValue(lookup(id), state[id]!)),
    nudge(id, steps) {
      const control = lookup(id)
      const size = range(control)?.step ?? 1
      commit(id, normalizeValue(control, state[id]! + steps * size))
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
