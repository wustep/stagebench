import { SPLIT_KEYS, SPLIT_POINTS, CROSSFADES, editSplitPoint, type SplitPointId } from './keyboard'
import type { MorphAssign } from './morph'
import { PROGRAM_KEYS, addTap, tapSpacing, type ProgramSound, type SoundState } from './sound'
import type { SynthPage } from './synth'

/**
 * Programs, Live slots, Layer Scenes and what the Program section's display is busy with. Everything here
 * is a pure step from one state to the next; `hardware/panelState.ts` writes changed slots to storage.
 */
export interface Program { name: string; sound: ProgramSound }
export interface Location { live: boolean; index: number }
export interface Library {
  slots: readonly Program[]
  live: readonly Program[]
  /** The program that is loaded. */
  at: Location
  /** Where Live Mode was entered from, and which Live slot was used last. */
  last: { program: number; live: number }
}
export const PROGRAMS = 32
export const PAGE = 8
export const LIVE_SLOTS = 8
export const NAME_LENGTH = 16
export const CHARACTERS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-+&.\'/'

/** On/off of every section and layer: the only thing that differs between the two scenes. */
export interface Enables {
  piano: { on: boolean; A: boolean; B: boolean }
  organ: { on: boolean; A: boolean; B: boolean }
  synth: { on: boolean; A: boolean; B: boolean; C: boolean }
}
/** The active scene lives in the layers themselves; `other` keeps the one that is waiting. */
export interface SceneState { second: boolean; other: Enables }

export type DeskMode = 'play' | 'list' | 'store' | 'name' | 'split' | 'clock' | 'transpose'
export interface Desk {
  mode: DeskMode
  /** 0 name and hints, 1 focused layers, 2 all layers, 3 the whole page. */
  view: 0 | 1 | 2 | 3
  synthPage: SynthPage
  /** While storing: what will be stored, under which name, and where. */
  store: { sound: ProgramSound; name: string; target: Location } | null
  naming: { text: string; cursor: number; choosing: boolean }
  splitPoint: SplitPointId
  splitRow: 'note' | 'crossfade'
  solo: boolean
  assign: MorphAssign | null
  /** The edited program that the last program change threw away. */
  undo: { at: Location; sound: ProgramSound } | null
}
export const initialDesk = (): Desk => ({
  mode: 'play', view: 1, synthPage: 'waveform', store: null, naming: { text: '', cursor: 0, choosing: true },
  splitPoint: 'mid', splitRow: 'note', solo: false, assign: null, undo: null,
})
export const editDesk = (state: SoundState, change: Partial<Desk>): SoundState => ({ ...state, desk: { ...state.desk, ...change } })

// ---- comparing and copying ---------------------------------------------------------------------------

export const programSound = (state: ProgramSound): ProgramSound =>
  Object.fromEntries(PROGRAM_KEYS.map((key) => [key, state[key]])) as unknown as ProgramSound
/** Same sound settings, whatever the order of keys. Shared branches compare at once; which layer has focus is no part of a sound. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>]
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => key === 'focus' || (key in right && sameContent(left[key], right[key])))
}
export const programAt = (library: Library, { live, index }: Location): Program => (live ? library.live : library.slots)[index]!
export const sameLocation = (a: Location, b: Location) => a.live === b.live && a.index === b.index
/** `3.2` for page 3, button 2; `L4` for the fourth Live slot. */
export const locationName = ({ live, index }: Location) => (live ? `L${index + 1}` : `${Math.floor(index / PAGE) + 1}.${(index % PAGE) + 1}`)

const judged = new WeakMap<SoundState, boolean>()
/** Whether what is on the panel differs from what is stored. Live slots store as they go, so they never do. */
export function isEdited(state: SoundState): boolean {
  const { at } = state.library
  if (at.live) return false
  let edited = judged.get(state)
  if (edited === undefined) judged.set(state, edited = !sameContent(state.desk.store?.sound ?? programSound(state), programAt(state.library, at).sound))
  return edited
}

/** The library with one program in it replaced. */
export const withProgram = (library: Library, { live, index }: Location, program: Program): Library => {
  const bank = live ? 'live' : 'slots'
  return { ...library, [bank]: library[bank].map((old, i) => (i === index ? program : old)) }
}
/** Live Mode's own storing: copies the panel into the loaded Live slot whenever something stored has changed. */
export function keepLive(state: SoundState): SoundState {
  const { at } = state.library
  if (!at.live || state.desk.store) return state
  const program = programAt(state.library, at)
  if (PROGRAM_KEYS.every((key) => state[key] === program.sound[key])) return state
  return { ...state, library: withProgram(state.library, at, { ...program, sound: programSound(state) }) }
}

// ---- choosing ------------------------------------------------------------------------------------------

/** Loads a program. Edits to the one before are discarded, and kept only for Undo. */
export function loadProgram(state: SoundState, at: Location): SoundState {
  const { library, desk } = state
  return {
    ...state, ...programAt(library, at).sound,
    library: { ...library, at, last: at.live ? { ...library.last, live: at.index } : { ...library.last, program: at.index } },
    desk: { ...desk, undo: isEdited(state) ? { at: library.at, sound: programSound(state) } : desk.undo, assign: null, solo: false },
  }
}
export function undoProgramChange(state: SoundState): SoundState {
  const { undo } = state.desk
  if (!undo) return state
  const back = { ...state, ...undo.sound, library: { ...state.library, at: undo.at, last: { ...state.library.last, program: undo.at.index } } }
  return editDesk(back, { undo: null, mode: 'play' })
}
/** Where the selecting controls point: the store destination while storing, else the loaded program. */
export const aimedAt = ({ desk, library }: SoundState): Location => desk.store?.target ?? library.at
/** Chooses a location, whatever the display is doing with it. */
export function goTo(state: SoundState, location: Location): SoundState {
  const { store } = state.desk
  if (!store) return loadProgram(state, location)
  // The destination can be played before it is overwritten (manual p. 13).
  const heard = sameLocation(location, state.library.at) ? store.sound : programAt(state.library, location).sound
  return editDesk({ ...state, ...heard }, { store: { ...store, target: location } })
}
export const goToIndex = (state: SoundState, index: number) => {
  const { live } = aimedAt(state)
  return goTo(state, { live, index: Math.min((live ? LIVE_SLOTS : PROGRAMS) - 1, Math.max(0, index)) })
}
/** Page buttons keep the position on the page and wrap around. A Live bank has one page only. */
export function turnPage(state: SoundState, step: -1 | 1): SoundState {
  if (state.desk.mode === 'name') return moveCursor(state, state.desk.naming.cursor + step)
  const { live, index } = aimedAt(state)
  return live ? state : goToIndex(state, (index + step * PAGE + PROGRAMS) % PROGRAMS)
}
export function toggleLive(state: SoundState): SoundState {
  const { last } = state.library
  const live = !aimedAt(state).live
  return goTo(state, { live, index: live ? last.live : last.program })
}

// ---- storing -------------------------------------------------------------------------------------------

export function pressStore(state: SoundState): SoundState {
  const { library, desk } = state
  if (desk.store) {
    const { target, name, sound } = desk.store
    if (desk.mode === 'name') return editDesk(state, { mode: 'store', store: { ...desk.store, name: desk.naming.text.trim() || 'Untitled' } })
    const next = { ...state, ...sound, library: { ...withProgram(library, target, { name, sound }), at: target, last: target.live ? { ...library.last, live: target.index } : { ...library.last, program: target.index } } }
    return editDesk(next, { mode: 'play', store: null })
  }
  return editDesk(state, { mode: 'store', solo: false, assign: null, store: { sound: programSound(state), name: programAt(library, library.at).name, target: library.at } })
}
export function pressStoreAs(state: SoundState): SoundState {
  if (state.desk.store) return state
  const { name } = programAt(state.library, state.library.at)
  return editDesk(pressStore(state), { mode: 'name', naming: { text: name, cursor: 0, choosing: true } })
}
export const setName = (state: SoundState, text: string): SoundState =>
  editDesk(state, { naming: { ...state.desk.naming, text: text.slice(0, NAME_LENGTH), cursor: Math.min(state.desk.naming.cursor, Math.min(text.length, NAME_LENGTH - 1)) } })
export const moveCursor = (state: SoundState, cursor: number): SoundState =>
  editDesk(state, { naming: { ...state.desk.naming, cursor: Math.min(NAME_LENGTH - 1, state.desk.naming.text.length, Math.max(0, cursor)) } })
const chooseCharacter = (state: SoundState, index: number): SoundState => {
  const { text, cursor } = state.desk.naming
  const character = CHARACTERS[Math.min(CHARACTERS.length - 1, Math.max(0, index))]!
  return setName(state, text.padEnd(cursor, ' ').slice(0, cursor) + character + text.slice(cursor + 1))
}

/** Leaves whatever the display is busy with. Returns the same state when there is nothing to leave. */
export function exit(state: SoundState): SoundState {
  const { desk } = state
  if (desk.store) return editDesk({ ...state, ...desk.store.sound }, { mode: 'play', store: null })
  if (desk.mode !== 'play') return editDesk(state, { mode: 'play' })
  if (desk.assign) return editDesk(state, { assign: null })
  return desk.solo ? editDesk(state, { solo: false }) : state
}

// ---- the dial and the soft buttons ---------------------------------------------------------------------

export function dialValue(state: SoundState): number {
  const { mode, naming, splitPoint, splitRow } = state.desk
  const point = state.split.points[splitPoint]
  switch (mode) {
    case 'name': return naming.choosing ? Math.max(0, CHARACTERS.indexOf(naming.text[naming.cursor] ?? ' ')) : naming.cursor
    case 'split': return splitRow === 'note' ? point.position ?? 0 : CROSSFADES.indexOf(point.crossfade)
    case 'clock': return state.clock
    case 'transpose': return state.transpose.semitones
    default: return aimedAt(state).index
  }
}
export const TEMPO = { min: 30, max: 300 } as const
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
export function turnDial(state: SoundState, value: number): SoundState {
  const { mode, naming, splitPoint, splitRow } = state.desk
  switch (mode) {
    case 'name': return naming.choosing ? chooseCharacter(state, value) : moveCursor(state, value)
    case 'split': return editSplitPoint(state, splitPoint, splitRow === 'note'
      ? { position: clamp(value, 0, SPLIT_KEYS.length - 1) } : { crossfade: CROSSFADES[clamp(value, 0, CROSSFADES.length - 1)]! })
    case 'clock': return { ...state, clock: clamp(value, TEMPO.min, TEMPO.max) }
    case 'transpose': return { ...state, transpose: { on: true, semitones: clamp(value, -6, 6) } }
    default: return goToIndex(state, value)
  }
}

/** Pages that turn some of the Program buttons into soft buttons, and what those are called. */
export const softButtons = ({ desk }: SoundState): readonly string[] => {
  switch (desk.mode) {
    case 'name': return ['Abc', 'Ins', 'Del']
    case 'split': return ['Row', 'Low', 'Mid', 'High']
    case 'clock': return ['KBS']
    default: return []
  }
}
export function pressProgram(state: SoundState, button: number): SoundState {
  const { mode, naming, splitPoint, splitRow } = state.desk
  switch (mode) {
    case 'name': {
      const { text, cursor, choosing } = naming
      if (button === 0) return choosing ? moveCursor(editDesk(state, { naming: { ...naming, choosing: false } }), cursor + 1) : editDesk(state, { naming: { ...naming, choosing: true } })
      if (button === 1) return setName(state, `${text.slice(0, cursor)} ${text.slice(cursor)}`)
      return button === 2 ? setName(state, text.slice(0, cursor) + text.slice(cursor + 1)) : state
    }
    case 'split': {
      if (button === 0) return editDesk(state, { splitRow: splitRow === 'note' ? 'crossfade' : 'note' })
      const id = SPLIT_POINTS[button - 1]
      if (!id) return state
      const used = state.split.points[id].position !== null
      if (used && id === splitPoint) return editSplitPoint(state, id, { position: null })
      return editDesk(used ? state : editSplitPoint(state, id, { position: { low: 1, mid: 4, high: 7 }[id] }), { splitPoint: id })
    }
    case 'clock': return button === 0 ? { ...state, clockSync: !state.clockSync } : state
    case 'transpose': return state
    default: {
      const { live, index } = aimedAt(state)
      return goTo(state, { live, index: live ? button : index - (index % PAGE) + button })
    }
  }
}
/** Shift + Split: moves the selected split point to the next key, and from the last one back to the first. */
export function shiftSplitKey(state: SoundState): SoundState {
  const id = state.desk.splitPoint
  const { position } = state.split.points[id]
  const next = editSplitPoint(state, id, { position: ((position ?? -1) + 1) % SPLIT_KEYS.length })
  return next.split.points[id].position === position ? editSplitPoint(state, id, { position: 0 }) : next
}

// ---- scenes, clock and panic ---------------------------------------------------------------------------

const enables = ({ piano, organ, synth }: SoundState): Enables => ({
  piano: { on: piano.on, A: piano.layers.A.on, B: piano.layers.B.on },
  organ: { on: organ.on, A: organ.layers.A.on, B: organ.layers.B.on },
  synth: { on: synth.on, A: synth.layers.A.on, B: synth.layers.B.on, C: synth.layers.C.on },
})
/** Swaps the two sets of on/off switches. No sound setting is touched, so none can be lost or doubled. */
export function toggleScene(state: SoundState): SoundState {
  const { second, other } = state.scene
  const switched = <L extends { on: boolean }, K extends string>(layers: Readonly<Record<K, L>>, on: Readonly<Record<K, boolean>>) =>
    Object.fromEntries(Object.entries<L>(layers).map(([id, layer]) => [id, layer.on === on[id as K] ? layer : { ...layer, on: on[id as K] }])) as Record<K, L>
  return {
    ...state, scene: { second: !second, other: enables(state) },
    piano: { ...state.piano, on: other.piano.on, layers: switched(state.piano.layers, other.piano) },
    organ: { ...state.organ, on: other.organ.on, layers: switched(state.organ.layers, other.organ) },
    synth: { ...state.synth, on: other.synth.on, layers: switched(state.synth.layers, other.synth) },
  }
}

const TAPS_FOR_TEMPO = 4
export function tapClock(state: SoundState, now: number): SoundState {
  const clockTap = addTap(state.clockTap, now)
  if (clockTap.times.length < TAPS_FOR_TEMPO) return { ...state, clockTap }
  return { ...state, clockTap, clock: clamp(Math.round(60_000 / tapSpacing(clockTap)), TEMPO.min, TEMPO.max) }
}

/** Stops everything and lets go of the stick, the wheel, the pedal and Shift (manual p. 40). */
export const panic = (state: SoundState): SoundState => ({
  ...editDesk(state, { assign: null }), panics: state.panics + 1, bend: 0, wheel: 0, pedal: 0, shift: false,
})
