// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import { isLive, type PanelStore, type PressOptions } from '../src/hardware/panelState'
import { CONTROLS } from '../src/hardware/surface'
import { AMP_TYPES, MOD1_TYPES } from '../src/state/sound'
import { db, difference, loadModels, off, on, render, type Step } from './rig'

/**
 * Every functional control, operated once on the panel store, with the same phrase rendered before and
 * after. It has to change what is heard and what the panel shows. `given` is what has to be on for the
 * control to matter.
 */
let library: PianoLibrary
beforeAll(async () => { library = await loadModels(['grand', 'electric-grand', 'upright', 'tine']) }, 60_000)

type Move = [id: string, value?: number, options?: PressOptions]
const PHRASE: Step[] = [[0, on(48, 70)], [0.15, on(60, 110)], [0.5, off(60)], [0.7, off(48)]]
const run = (panel: PanelStore, moves: readonly Move[]) => { for (const [id, value, options] of moves) if (value === undefined) panel.press(id, options); else panel.set(id, value, options) }

const unit = (name: string): Move => [`effects.${name}-on`, 1]
const ROTARY: Move[] = [unit('eq'), ['effects.amp-type', AMP_TYPES.indexOf('To Rotary')]]
const MOD1: Move[] = [unit('mod1'), ['effects.mod1-type', MOD1_TYPES.indexOf('Tremolo')]]
const DELAY: Move[] = [unit('delay'), ['effects.delay-tempo', 5], ['effects.delay-mix', 5]]
const FLAT: Move[] = [unit('eq'), ['effects.amp-type', 0], ['effects.eq-mid', 6]]

interface Case { given?: Move[]; move?: Move; steps?: Step[] }
const CASES: Record<string, Case> = {
  'performance.master-level': { move: ['performance.master-level', 5] },
  'performance.pitch-stick': { given: [['piano.layer-b-on', undefined, { shift: true }]], move: ['performance.pitch-stick', 5] },
  'performance.rotary-drive': { given: ROTARY, move: ['performance.rotary-drive', 9] },
  'performance.rotary-speed': { given: ROTARY }, 'performance.rotary-stop-mode': { given: ROTARY },
  'piano.section-on': {}, 'piano.layer-a-on': {}, 'piano.layer-b-on': {}, 'piano.timbre': {}, 'piano.octave-down': {}, 'piano.octave-up': {},
  'piano.acoustics': {}, 'piano.unison': {}, 'piano.kb-touch': {}, 'piano.dyn-comp': {}, 'piano.type': {},
  'piano.model': { move: ['piano.model', 1] },
  'piano.layer-a-level': { move: ['piano.layer-a-level', 5] },
  'piano.layer-b-level': { given: [['piano.layer-b-on']], move: ['piano.layer-b-level', 9] },
  'effects.section-on': { given: MOD1 },
  // These choose what the next edit reaches, so an edit follows.
  'effects.shift': {}, 'effects.focus-organ': {}, 'effects.focus-piano': {}, 'effects.focus-synth': {},
  'effects.mod1-on': {}, 'effects.mod1-type': { given: MOD1 }, 'effects.mod1-rate': { given: MOD1, move: ['effects.mod1-rate', 7] }, 'effects.mod1-amount': { given: MOD1, move: ['effects.mod1-amount', 2] },
  'effects.mod2-on': {}, 'effects.mod2-type': { given: [unit('mod2')] }, 'effects.mod2-rate': { given: [unit('mod2')], move: ['effects.mod2-rate', 3] }, 'effects.mod2-amount': { given: [unit('mod2')], move: ['effects.mod2-amount', 9] },
  'effects.delay-on': { given: [['effects.delay-tempo', 5]] }, 'effects.delay-tempo': { given: DELAY, move: ['effects.delay-tempo', 7] },
  'effects.delay-tap': { given: DELAY, steps: [[0.01, ({ panel }) => panel.press('effects.delay-tap')], [0.11, ({ panel }) => panel.press('effects.delay-tap')]] },
  'effects.delay-feedback': { given: DELAY, move: ['effects.delay-feedback', 1] }, 'effects.delay-mix': { given: DELAY, move: ['effects.delay-mix', 9] }, 'effects.delay-filter': { given: DELAY },
  'effects.eq-on': {}, 'effects.amp-type': { given: [unit('eq')] }, 'effects.amp-drive': { given: FLAT, move: ['effects.amp-drive', 8] },
  'effects.eq-bass': { given: FLAT, move: ['effects.eq-bass', -12] }, 'effects.eq-mid': { given: FLAT, move: ['effects.eq-mid', -12] },
  'effects.eq-frequency': { given: FLAT, move: ['effects.eq-frequency', 1] }, 'effects.eq-treble': { given: [...FLAT, ['piano.timbre', 3]], move: ['effects.eq-treble', 15] },
  'effects.comp-on': { given: [['effects.comp-amount', 6]] }, 'effects.comp-amount': { given: [unit('comp')], move: ['effects.comp-amount', 9] },
  'effects.reverb-on': {}, 'effects.reverb-type': { given: [unit('reverb')] }, 'effects.reverb-tone': { given: [unit('reverb')] }, 'effects.reverb-mix': { given: [unit('reverb')], move: ['effects.reverb-mix', 1] },
}
/** What the focus buttons and Shift are for: the same edit lands somewhere else. */
const FOLLOW_UP: Record<string, Move> = {
  'effects.focus-organ': unit('reverb'), 'effects.focus-piano': unit('reverb'), 'effects.focus-synth': unit('reverb'),
  'effects.shift': ['piano.layer-a-on'],
}

const live = CONTROLS.map(({ id }) => id).filter(isLive)

it('has a case for every functional control', () => {
  expect(Object.keys(CASES).toSorted()).toEqual(live.toSorted())
})

describe('operating a control changes the sound and the readout', () => {
  it.each(live)('%s', async (id) => {
    const { given = [], move = [id], steps = [] } = CASES[id]!
    const follow = FOLLOW_UP[id] ? [FOLLOW_UP[id]] : []
    const operated = steps.length ? [] : [move as Move]
    const [before, after] = await Promise.all([
      render(library, 1, PHRASE, (panel) => run(panel, [...given, ...follow])),
      render(library, 1, [...PHRASE, ...steps], (panel) => run(panel, [...given, ...operated, ...follow])),
    ])
    // Measured against whichever of the two is louder, so that switching everything off counts too.
    const reference = db(before.left) > db(after.left) ? [before, after] : [after, before]
    expect(Math.max(difference(reference[0]!.left, reference[1]!.left), difference(reference[0]!.right, reference[1]!.right))).toBeGreaterThan(-22)
    const shown = ({ stage: { panel } }: typeof before) => `${panel.get(id)} ${panel.describe(id)}`
    expect(shown(after)).not.toBe(shown(before))
  })
  it('and turning it back restores the original sound exactly', async () => {
    const plain = await render(library, 1, PHRASE)
    const there: Move[] = [unit('mod1'), unit('reverb'), ['performance.master-level', 3], ['piano.unison', 2], ['piano.type', 1], ['effects.delay-on', 1]]
    const back: Move[] = [['effects.mod1-on', 0], ['effects.reverb-on', 0], ['performance.master-level', 10], ['piano.type', 0], ['piano.unison', 0], ['effects.delay-on', 0]]
    const returned = await render(library, 1, PHRASE, (panel) => run(panel, [...there, ...back]))
    expect(difference(plain.left, returned.left)).toBeLessThan(-80)
  })
})
