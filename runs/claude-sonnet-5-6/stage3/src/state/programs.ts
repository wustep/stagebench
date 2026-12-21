/**
 * Program memory: 32 slots, 8 Live slots, loading, storing, the dirty state and
 * what a browser keeps between visits. Pure functions of the canonical state.
 */
import type { Bank, Program, ProgramData, SoundState } from './sound'

export const PROGRAM_COUNT = 32
export const LIVE_COUNT = 8
export const PAGE_SIZE = 8
export const NAME_LENGTH = 16
export const NAME_CHARACTERS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-+&/.\'#'

const KEYS = [
  'piano', 'organ', 'synth', 'focus', 'fx', 'rotary', 'split', 'scene', 'morph', 'clock', 'transpose',
] as const satisfies readonly (keyof ProgramData)[]

/** The stored part of the state: everything but Master Level and the panel itself. */
export const programData = (state: ProgramData): ProgramData =>
  Object.fromEntries(KEYS.map((key) => [key, state[key]])) as unknown as ProgramData

/** Structural equality, independent of property order. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((k) => k in right && same(left[k], right[k]))
}

export const slotLabel = (slot: number) => `${Math.floor(slot / PAGE_SIZE) + 1}.${(slot % PAGE_SIZE) + 1}`

export const currentProgram = ({ bank }: SoundState): Program =>
  bank.liveMode ? bank.live[bank.liveSlot]! : bank.programs[bank.slot]!

/** True when the sound differs from what its slot holds. Live slots never do. */
export function isDirty(state: SoundState): boolean {
  if (state.bank.liveMode) return false
  const stored = currentProgram(state).data
  // While a destination is auditioned the edited sound waits in the buffer.
  const menu = state.mode.menu
  const data = menu?.kind === 'store' ? menu.buffer : programData(state)
  return !same(data, stored)
}

const replace = <T>(list: readonly T[], index: number, value: T) => list.map((item, i) => (i === index ? value : item))

/** Puts a program's data in force. */
export const applyData = (state: SoundState, data: ProgramData): SoundState => ({ ...state, ...data })

/**
 * Selects a program (or Live slot). Unstored edits of the one being left are
 * discarded, and kept once for Undo.
 */
export function selectProgram(state: SoundState, slot: number, live = state.bank.liveMode): SoundState {
  const limit = live ? LIVE_COUNT : PROGRAM_COUNT
  const next = ((slot % limit) + limit) % limit
  const undo = isDirty(state) ? { slot: state.bank.slot, data: programData(state) } : state.bank.undo
  const bank: Bank = { ...state.bank, liveMode: live, ...(live ? { liveSlot: next } : { slot: next }), undo }
  const target = live ? bank.live[next]! : bank.programs[next]!
  return { ...applyData(state, target.data), bank }
}

/** Returns to the program that was left, with the edits it had. */
export function undoSelect(state: SoundState): SoundState {
  const undo = state.bank.undo
  if (!undo) return state
  const bank: Bank = { ...state.bank, liveMode: false, slot: undo.slot, undo: null }
  return { ...applyData(state, undo.data), bank }
}

export function writeProgram(bank: Bank, live: boolean, slot: number, program: Program): Bank {
  return live
    ? { ...bank, live: replace(bank.live, slot, program) }
    : { ...bank, programs: replace(bank.programs, slot, program) }
}

/** Live Mode stores every edit at once (manual p. 13). */
export function autoStore(next: SoundState): SoundState {
  if (!next.bank.liveMode || next.mode.menu?.kind === 'store') return next
  const stored = next.bank.live[next.bank.liveSlot]!
  const data = programData(next)
  if (same(data, stored.data)) return next
  return { ...next, bank: writeProgram(next.bank, true, next.bank.liveSlot, { name: stored.name, data }) }
}

/** Starts the store procedure: the destination is now what is heard. */
export function beginStore(state: SoundState, name: string): SoundState {
  const { bank } = state
  const from = { live: bank.liveMode, slot: bank.liveMode ? bank.liveSlot : bank.slot }
  return {
    ...state,
    mode: {
      ...state.mode,
      menu: { kind: 'store', name, live: from.live, slot: from.slot, buffer: programData(state), from },
    },
  }
}

/** Moves the destination and auditions what it holds. */
export function aimStore(state: SoundState, live: boolean, slot: number): SoundState {
  const menu = state.mode.menu
  if (menu?.kind !== 'store') return state
  const limit = live ? LIVE_COUNT : PROGRAM_COUNT
  const next = ((slot % limit) + limit) % limit
  const home = live === menu.from.live && next === menu.from.slot
  const data = home ? menu.buffer : (live ? state.bank.live : state.bank.programs)[next]!.data
  return { ...applyData(state, data), mode: { ...state.mode, menu: { ...menu, live, slot: next } } }
}

export function confirmStore(state: SoundState): SoundState {
  const menu = state.mode.menu
  if (menu?.kind !== 'store') return state
  const { live, slot, name, buffer } = menu
  let bank = writeProgram(state.bank, live, slot, { name, data: buffer })
  bank = { ...bank, liveMode: live, ...(live ? { liveSlot: slot } : { slot }) }
  return { ...applyData(state, buffer), bank, mode: { ...state.mode, menu: null } }
}

export function cancelStore(state: SoundState): SoundState {
  const menu = state.mode.menu
  if (menu?.kind !== 'store') return state
  return { ...applyData(state, menu.buffer), mode: { ...state.mode, menu: null } }
}

/* ------------------------------------------------------------ persistence */

export interface ProgramStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const STORAGE_KEY = 'stage-study-programs-v1'

export function serializeBank({ programs, live, liveMode, slot, liveSlot }: Bank): string {
  return JSON.stringify({ version: 1, programs, live, liveMode, slot, liveSlot })
}

/** Takes from `value` only what has the shape of `like`; anything else keeps the default. */
function conform(value: unknown, like: unknown): unknown {
  if (Array.isArray(like)) {
    if (!Array.isArray(value)) return like
    return like.map((item, i) => (i < value.length ? conform(value[i], item) : item))
  }
  if (like && typeof like === 'object') {
    if (!value || typeof value !== 'object') return like
    const source = value as Record<string, unknown>
    return Object.fromEntries(Object.entries(like).map(([k, v]) => [k, conform(source[k], v)]))
  }
  if (typeof value !== typeof like) return like
  return typeof value === 'number' && !Number.isFinite(value) ? like : value
}

const isRecord = (value: unknown): value is Record<string, number> =>
  !!value && typeof value === 'object' && Object.values(value).every((v) => typeof v === 'number' && Number.isFinite(v))

function restoreProgram(value: unknown, fallback: Program): Program {
  if (!value || typeof value !== 'object') return fallback
  const { name, data } = value as Partial<Program>
  if (!data || typeof data !== 'object') return fallback
  const merged = conform(data, fallback.data) as ProgramData
  const morph = data.morph
  const rotary = { ...merged.rotary }
  return {
    name: typeof name === 'string' ? name.slice(0, NAME_LENGTH) : fallback.name,
    data: {
      ...merged,
      rotary,
      // Assignment maps have free keys, so they are checked on their own.
      morph: {
        wheel: isRecord(morph?.wheel) ? morph.wheel : {},
        pedal: isRecord(morph?.pedal) ? morph.pedal : {},
      },
    },
  }
}

/** The bank a browser saved, over the factory bank; unreadable data is ignored. */
export function restoreBank(text: string | null, factory: Bank): Bank {
  if (!text) return factory
  try {
    const saved = JSON.parse(text) as Partial<Bank> & { version?: number }
    if (saved.version !== 1) return factory
    const index = (value: unknown, limit: number) =>
      Number.isInteger(value) && (value as number) >= 0 && (value as number) < limit ? (value as number) : 0
    return {
      programs: factory.programs.map((p, i) => restoreProgram(saved.programs?.[i], p)),
      live: factory.live.map((p, i) => restoreProgram(saved.live?.[i], p)),
      liveMode: saved.liveMode === true,
      slot: index(saved.slot, PROGRAM_COUNT),
      liveSlot: index(saved.liveSlot, LIVE_COUNT),
      undo: null,
    }
  } catch {
    return factory
  }
}
