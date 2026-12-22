import { BINDINGS, INDICATORS } from '../state/bindings'
import { initialSound } from '../state/initial'
import { assignMorph, destinationsOf, morphRange } from '../state/morph'
import { keepLive, programAt } from '../state/programs'
import type { SoundState } from '../state/sound'
import { readLibrary, writeLibrary, type ProgramStorage } from '../state/storage'
import { CONTROLS, CONTROLS_BY_ID } from './surface'
import type { ControlDef } from './types'

/**
 * The panel: one number per control ID. Functional controls are views of the canonical sound state, through
 * `src/state/bindings.ts`; decorative ones only have the position stored here, which no audio code can see.
 */
export type PanelState = Readonly<Record<string, number>>

export const isLive = (id: string) => BINDINGS.has(id)

/** Buttons that do something for as long as they are held. */
export const isMomentary = (id: string) => BINDINGS.get(id)?.release !== undefined

const round = (value: number) => Number(value.toFixed(3))
/** Where a control stands. While a morph source is collecting assignments, that is where the source takes it. */
const positionOf = (sound: SoundState, id: string) => {
  const source = sound.desk.assign?.source
  return round((source && morphRange(sound, id)[source]?.[1]) ?? BINDINGS.get(id)!.get(sound))
}
const viewOf = (sound: SoundState, positions: PanelState): PanelState =>
  Object.fromEntries(CONTROLS.map(({ id }) => [id, BINDINGS.has(id) ? positionOf(sound, id) : positions[id]!]))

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
  /** Ends what holding a button started. */
  release(id: string): void
  /** Edits that no single control stands for, such as typing a program's name. */
  change(edit: (sound: SoundState) => SoundState): void
  /** Whether holding this button does something of its own. */
  holds(id: string): boolean
  /** The control's setting in words. */
  describe(id: string): string
  /** The control last operated, for the display's parameter hint. */
  touched(): string | null
  subscribe(listener: () => void): () => void
}

export interface PanelStoreOptions { now?: () => number; storage?: ProgramStorage | null }

export function createPanelStore({ now = () => performance.now(), storage = null }: PanelStoreOptions = {}): PanelStore {
  let sound = initialSound()
  if (storage) {
    const library = readLibrary(storage, sound.library)
    sound = { ...sound, library, ...programAt(library, library.at).sound }
  }
  let positions = initialPanelState()
  let view = viewOf(sound, positions)
  let touched: string | null = null
  const listeners = new Set<() => void>()
  const find = (id: string) => {
    const control = CONTROLS_BY_ID.get(id)
    if (!control) throw new Error(`Unknown control: ${id}`)
    return control
  }
  const publish = (id: string | null, change: () => boolean) => {
    const changed = change()
    if (!changed && (id === null || touched === id)) return
    touched = id ?? touched
    if (changed) view = viewOf(sound, positions)
    for (const listener of listeners) listener()
  }
  const edit = (id: string | null, wanted: SoundState) => publish(id, () => {
    const next = keepLive(wanted)
    const [before, changed] = [sound, next !== sound]
    sound = next
    if (storage && next.library !== before.library) writeLibrary(storage, before.library, next.library)
    return changed
  })
  /** While a morph button is on, moving a control it can reach sets where the morph ends, not the control. */
  const assign = (id: string, value: number) => {
    const source = sound.desk.assign?.source
    if (!source || destinationsOf(sound, id).length === 0) return false
    edit(id, assignMorph(sound, source, id, value))
    return true
  }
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
      if (binding.shiftTurn && (options?.shift || sound.shift)) {
        if (value !== view[id]) edit(id, binding.shiftTurn(sound, value > view[id]!))
        return
      }
      const next = round(normalize(control, value))
      if (next === view[id] || assign(id, next)) return
      edit(id, binding.set ? binding.set(sound, next) : binding.press!(sound, now()))
    },
    press(id, options) {
      const control = find(id)
      const binding = BINDINGS.get(id)
      if (!binding) return move(control, control.kind === 'toggle' ? 1 - view[id]! : view[id]! + 1)
      if (options?.hold && binding.hold) return edit(id, binding.hold(sound, now()))
      // The Shift button itself must always work, or it could never be let go.
      const shifted = (options?.shift || sound.shift) && !id.endsWith('.shift')
      if (!shifted && assign(id, 1 - view[id]!)) return
      edit(id, shifted && binding.shiftPress ? binding.shiftPress(sound) : binding.press!(sound, now()))
    },
    release(id) {
      const release = BINDINGS.get(id)?.release
      if (release) edit(id, release(sound))
    },
    change: (change) => edit(null, change(sound)),
    holds: (id) => BINDINGS.get(id)?.hold !== undefined,
    describe(id) {
      const binding = BINDINGS.get(id)
      if (!binding) return describeValue(find(id), view[id]!)
      const morphs = Object.entries(morphRange(sound, id)).map(([source, [, end]]) => `, ${source} to ${id === 'performance.rotary-speed' ? ['slow', 'fast'][end] : end.toFixed(1)}`)
      return binding.describe(sound) + morphs.join('')
    },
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
