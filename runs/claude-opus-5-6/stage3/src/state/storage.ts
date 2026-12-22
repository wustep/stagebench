import { SPLIT_KEYS } from './keyboard'
import { DESTINATIONS } from './morph'
import { ORGAN_MODELS, VIBRATO_TYPES } from './organ'
import { NAME_LENGTH, type Library, type Program } from './programs'
import { PIANO_TYPES } from './models'
import { AMP_TYPES, CHAINS, DELAY_FILTERS, MOD1_TYPES, MOD2_TYPES, REVERB_TONES, REVERB_TYPES } from './sound'
import { ARP_MODES, DIRECTIONS, FILTER_TYPES, LFO_DESTINATIONS, LFO_WAVES, PRIORITIES, VIBRATO_MODES, VOICE_MODES, WAVES } from './synth'

/** Where programs outlive the page. The browser's is localStorage; tests bring their own. */
export interface ProgramStorage {
  read(key: string): string | null
  write(key: string, value: string): void
}
export const slotKey = (live: boolean, index: number) => `stage73.${live ? 'live' : 'program'}.${index + 1}`

/** Every word a stored program may contain, in one of these lists. */
const VOCABULARY: ReadonlyArray<readonly string[]> = [
  PIANO_TYPES, ORGAN_MODELS, VIBRATO_TYPES, MOD1_TYPES, MOD2_TYPES, AMP_TYPES, REVERB_TYPES, DELAY_FILTERS, REVERB_TONES, CHAINS,
  Object.values(WAVES).flat(), FILTER_TYPES, LFO_WAVES, LFO_DESTINATIONS, VOICE_MODES, PRIORITIES, VIBRATO_MODES, ARP_MODES, DIRECTIONS, ['A', 'B', 'C'],
]
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
/** A split point's key, or null while it is not used. */
const position = (value: unknown) => (typeof value === 'number' && value in SPLIT_KEYS ? value : null)
/** Takes from `value` whatever has the shape of `model`, and the model's own content everywhere else. */
function conform(model: unknown, value: unknown): unknown {
  if (Array.isArray(model)) return Array.isArray(value) && value.length === model.length ? model.map((each, i) => conform(each, value[i])) : model
  if (isObject(model)) return isObject(value) ? Object.fromEntries(Object.entries(model).map(([key, each]) => [key, key === 'position' ? position(value[key]) : key in value ? conform(each, value[key]) : each])) : model
  if (typeof model === 'string') return typeof value === 'string' && VOCABULARY.some((words) => words.includes(model) && words.includes(value)) ? value : model
  if (typeof model === 'number') return Number.isFinite(value) ? value : model
  return typeof value === typeof model ? value : model
}
const assignments = (value: unknown) => (isObject(value)
  ? Object.fromEntries(Object.entries(value).filter(([id, end]) => DESTINATIONS.has(id) && Number.isFinite(end))) : {}) as Record<string, number>

export const encodeProgram = (program: Program) => JSON.stringify({ version: 1, ...program })
/** Reads a stored program; null when the text is not one. Parts that do not fit are replaced from `model`. */
export function decodeProgram(text: string | null, model: Program): Program | null {
  if (text === null) return null
  let data: unknown
  try { data = JSON.parse(text) } catch { return null }
  if (!isObject(data) || data.version !== 1 || typeof data.name !== 'string' || !isObject(data.sound)) return null
  const morph = isObject(data.sound.morph) ? data.sound.morph : {}
  const sound = conform(model.sound, data.sound) as Program['sound']
  return { name: data.name.slice(0, NAME_LENGTH), sound: { ...sound, morph: { wheel: assignments(morph.wheel), pedal: assignments(morph.pedal) } } }
}

const AT = 'stage73.selected'
/** Reads every stored slot over the factory's, and where the instrument was left. */
export function readLibrary(storage: ProgramStorage, factory: Library): Library {
  const bank = (live: boolean, programs: readonly Program[]) => programs.map((program, index) => decodeProgram(storage.read(slotKey(live, index)), program) ?? program)
  const library = { ...factory, slots: bank(false, factory.slots), live: bank(true, factory.live) }
  // Such as "L4 P11 L4": what is loaded, then the last program and the last Live slot.
  const [at, program, live] = (storage.read(AT) ?? '').split(' ').map((text) => {
    const [, kind, number] = /^([LP])(\d+)$/.exec(text) ?? []
    const found = { live: kind === 'L', index: Number(number) - 1 }
    return (found.live ? library.live : library.slots)[found.index] ? found : undefined
  })
  if (!at) return library
  const last = { program: program && !program.live ? program.index : library.last.program, live: live?.live ? live.index : library.last.live }
  return { ...library, at, last: at.live ? { ...last, live: at.index } : { ...last, program: at.index } }
}
/** Writes whatever differs between two states of the library. */
export function writeLibrary(storage: ProgramStorage, before: Library, after: Library) {
  for (const live of [false, true]) {
    const bank = live ? 'live' : 'slots'
    after[bank].forEach((program, index) => { if (program !== before[bank][index]) storage.write(slotKey(live, index), encodeProgram(program)) })
  }
  if (after.at !== before.at) storage.write(AT, `${after.at.live ? 'L' : 'P'}${after.at.index + 1} P${after.last.program + 1} L${after.last.live + 1}`)
}
