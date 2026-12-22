// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import { AUDIBLE, CASES, DISPLAY_ONLY, PHRASE, operate, run, unit, type Move } from './controlCases'
import { difference, loadModels, render } from './rig'

let library: PianoLibrary
beforeAll(async () => { library = await loadModels(['grand', 'electric-grand', 'upright', 'tine']) }, 60_000)

it('has a case for every functional control', () => {
  expect(Object.keys(CASES).toSorted()).toEqual(AUDIBLE.toSorted())
})

// Organ, Synth and Program controls are in two files of their own, so that all three can run side by side.
describe('operating a control changes the sound and the readout', () => {
  it.each(AUDIBLE.filter((id) => /^(piano|effects|performance)/.test(id)))('%s', (id) => operate(library, id))
  it.each(DISPLAY_ONLY)('%s changes the readout alone', async (id) => {
    const [before, after] = await Promise.all([render(library, 1, PHRASE), render(library, 1, PHRASE, (panel) => panel.press(id))])
    expect(difference(before.left, after.left)).toBeLessThan(-80)
    expect(after.stage.panel.describe(id)).not.toBe(before.stage.panel.describe(id))
  })
  it('and turning it back restores the original sound exactly', async () => {
    const plain = await render(library, 1, PHRASE)
    const there: Move[] = [unit('mod1'), unit('reverb'), ['performance.master-level', 3], ['piano.unison', 2], ['piano.type', 1], ['effects.delay-on', 1]]
    const back: Move[] = [['effects.mod1-on', 0], ['effects.reverb-on', 0], ['performance.master-level', 10], ['piano.type', 0], ['piano.unison', 0], ['effects.delay-on', 0]]
    const returned = await render(library, 1, PHRASE, (panel) => run(panel, [...there, ...back]))
    expect(difference(plain.left, returned.left)).toBeLessThan(-80)
  })
})
