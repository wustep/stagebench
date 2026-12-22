// @vitest-environment node
import { beforeAll, describe, it } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import { AUDIBLE, operate } from './controlCases'
import { loadModels } from './rig'

let library: PianoLibrary
beforeAll(async () => { library = await loadModels(['grand', 'electric-grand', 'upright', 'tine', 'reed']) }, 60_000)

describe('operating a control changes the sound and the readout', () => {
  it.each(AUDIBLE.filter((id) => /^(organ|program)/.test(id)))('%s', (id) => operate(library, id))
})
