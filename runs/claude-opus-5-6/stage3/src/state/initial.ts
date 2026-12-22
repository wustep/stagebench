import { factoryLibrary } from './factory'
import { initialDesk, type Library } from './programs'
import type { ProgramSound, SoundState } from './sound'

const NO_LIBRARY: Library = { slots: [], live: [], at: { live: false, index: 0 }, last: { program: 0, live: 0 } }
const around = (sound: ProgramSound): SoundState => ({
  ...sound, master: 10, bend: 0, wheel: 0, pedal: 0, shift: false, tap: { count: 0, times: [] }, clockTap: { count: 0, times: [] }, panics: 0,
  desk: initialDesk(), library: NO_LIBRARY,
})

let library: Library | undefined
/** The instrument as it is switched on: the first program, nothing held, factory programs in every slot. */
export function initialSound(): SoundState {
  library ??= factoryLibrary(around)
  return { ...around(library.slots[0]!.sound), library }
}
