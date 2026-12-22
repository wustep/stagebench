// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import type { PanelStore } from '../src/hardware/panelState'
import { PIANO_TYPES, TIMBRE_CYCLE, type Family } from '../src/state/models'
import { bandDb, db, difference, loadModels, off, on, pedal, render, set, type Step } from './rig'

/** Each performance control of the Piano section, turned on the panel and judged by what is rendered. */
let library: PianoLibrary
beforeAll(async () => { library = await loadModels(['grand', 'tine', 'clav-c', 'fm-tines']) }, 60_000)

type Setup = (panel: PanelStore) => void
const having = (...settings: Array<[string, number]>): Setup => (panel) => { for (const [id, value] of settings) panel.set(id, value) }
const note = (velocity: number, setup?: Setup, midi = 60) => render(library, 0.8, [[0, on(midi, velocity)]], setup)
const level = async (velocity: number, setup?: Setup) => db((await note(velocity, setup)).mono, 0, 0.5)
/** Only what the strings add: String Res is tested by itself. */
const dry: [string, number] = ['piano.acoustics', 0]

describe('Master Level and layer faders', () => {
  it('scale everything, down to exact silence', async () => {
    for (const id of ['performance.master-level', 'piano.layer-a-level']) {
      const [full, half, zero] = await Promise.all([10, 5, 0].map((value) => note(100, having([id, value]))))
      expect(db(full!.mono) - db(half!.mono), id).toBeCloseTo(12, 0)
      expect(zero!.peak, id).toBe(0)
    }
  })
  it('move without a click while a note sounds', async () => {
    const { mono } = await render(library, 1, [[0, on(60)], [0.5, set('performance.master-level', 0)]])
    expect(db(mono, 0.6, 1)).toBeLessThan(-65)
    expect(db(mono, 0.5, 0.51)).toBeGreaterThan(-60)
  })
})

describe('KB Touch', () => {
  it('asks for more force when heavy and less when light, meeting at full force', async () => {
    const at = (velocity: number) => Promise.all([0, 1, 2].map((touch) => level(velocity, having(['piano.kb-touch', touch]))))
    for (const velocity of [30, 64, 90]) {
      const [heavy, medium, light] = await at(velocity)
      expect(medium! - heavy!, `velocity ${velocity}`).toBeGreaterThan(1.5)
      expect(light! - medium!, `velocity ${velocity}`).toBeGreaterThan(1)
    }
    const [heavy, , light] = await at(127)
    expect(light).toBeCloseTo(heavy!, 3)
  })
})

describe('Dyn Comp', () => {
  it('narrows the dynamic range a step at a time, by raising soft notes', async () => {
    const ranges: number[] = []
    const softs: number[] = []
    for (const step of [0, 1, 2, 3]) {
      const [soft, hard] = await Promise.all([25, 127].map((velocity) => level(velocity, having(['piano.dyn-comp', step]))))
      ranges.push(hard! - soft!)
      softs.push(soft!)
    }
    for (const step of [1, 2, 3]) {
      expect(ranges[step - 1]! - ranges[step]!, `step ${step}`).toBeGreaterThan(2)
      expect(softs[step]!, `step ${step}`).toBeGreaterThan(softs[step - 1]! + 2)
    }
    // Still dynamic at the strongest setting.
    expect(ranges[3]).toBeGreaterThan(3)
  })
})

describe('Timbre', () => {
  it('gives every setting of every family its own sound', async () => {
    for (const [type, family] of [['Grand', 'acoustic'], ['Electric', 'electric'], ['Clav', 'clav'], ['Digital', 'other']] as Array<[(typeof PIANO_TYPES)[number], Family]>) {
      const model = type === 'Clav' ? 2 : 0
      const heard = await Promise.all(TIMBRE_CYCLE[family].map((timbre) => note(100, having(['piano.type', PIANO_TYPES.indexOf(type)], ['piano.model', model], ['piano.timbre', timbre]), 48)))
      heard.forEach((a, i) => heard.slice(i + 1).forEach((b, j) => {
        const apart = [[60, 180], [180, 700], [700, 2000], [2000, 4000], [4000, 9000]].map(([low, high]) => Math.abs(bandDb(a.mono, low!, high!, 0, 0.5) - bandDb(b.mono, low!, high!, 0, 0.5)))
        expect(Math.max(...apart), `${type}: ${TIMBRE_CYCLE[family][i]} and ${TIMBRE_CYCLE[family][i + 1 + j]}`).toBeGreaterThan(2.5)
      }))
    }
  })
  it('does what the names say on the grand', async () => {
    const [neutral, soft, mid, bright] = await Promise.all([0, 1, 2, 3].map((timbre) => note(100, having(['piano.timbre', timbre]))))
    const high = (r: typeof neutral) => bandDb(r!.mono, 3000, 9000, 0, 0.4)
    const middle = (r: typeof neutral) => bandDb(r!.mono, 900, 1800, 0, 0.4) - bandDb(r!.mono, 60, 180, 0, 0.4)
    expect(high(soft)).toBeLessThan(high(neutral) - 6)
    expect(high(bright)).toBeGreaterThan(high(neutral) + 4)
    expect(middle(mid)).toBeGreaterThan(middle(neutral) + 3)
  })
})

describe('Unison', () => {
  it('thickens and widens more with each step, at an even level', async () => {
    const heard = await Promise.all([0, 1, 2, 3].map((unison) => render(library, 2, [[0, on(60)]], having(['piano.unison', unison], ['piano.type', 4]))))
    const width = ({ left, right }: (typeof heard)[number]) => difference(left, right)
    const beating = ({ mono }: (typeof heard)[number]) => {
      const curve = Array.from({ length: 30 }, (_, i) => db(mono, 0.3 + i * 0.05, 0.35 + i * 0.05))
      return curve.slice(1).reduce((sum, value, i) => sum + Math.abs(value - curve[i]!), 0)
    }
    for (const step of [1, 2, 3]) {
      expect(width(heard[step]!), `width ${step}`).toBeGreaterThan(width(heard[step - 1]!) + 1)
      expect(beating(heard[step]!), `beating ${step}`).toBeGreaterThan(beating(heard[step - 1]!))
      expect(Math.abs(db(heard[step]!.mono) - db(heard[0]!.mono)), `level ${step}`).toBeLessThan(4)
    }
  })
})

describe('Soft Release', () => {
  it('lengthens the release, and leaves the held note alone', async () => {
    const steps: Step[] = [[0, on(60)], [0.5, off(60)]]
    const [normal, soft] = await Promise.all([0, 1].map((value) => render(library, 1.5, steps, having(['piano.acoustics', value]))))
    expect(difference(normal!.mono, soft!.mono, 0, 0.48)).toBeLessThan(-80)
    expect(db(soft!.mono, 0.65, 0.8)).toBeGreaterThan(db(normal!.mono, 0.65, 0.8) + 5)
    expect(db(soft!.mono, 1.3, 1.5)).toBeLessThan(-70)
  })
})

describe('String Res', () => {
  const play = (steps: Step[], res: boolean) => render(library, 2.5, steps, having(['piano.acoustics', res ? 2 : 0]))
  /** What resonance adds, relative to the sound without it. */
  const added = async (steps: Step[], from: number, to: number) => {
    const [without, resonant] = await Promise.all([play(steps, false), play(steps, true)])
    return difference(without.mono, resonant.mono, from, to)
  }
  it('is silent for a lone note and rings when a related note is played', async () => {
    expect(await added([[0, on(48)]], 0, 1)).toBeLessThan(-60)
    // C3 held softly; a short C4 leaves the C3 string ringing at its second partial.
    const related = await added([[0, on(48, 10)], [0.3, on(60, 110)], [0.6, off(60)]], 1, 1.5)
    const unrelated = await added([[0, on(48, 10)], [0.3, on(61, 110)], [0.6, off(61)]], 1, 1.5)
    expect(related).toBeGreaterThan(-12)
    expect(related).toBeGreaterThan(unrelated + 8)
  })
  it('opens all strings with the pedal, and closes them when it lifts', async () => {
    const down = await added([[0, pedal(true)], [0.05, on(60, 110)]], 0.1, 1)
    // Audible, but well under the note it belongs to.
    expect(down).toBeGreaterThan(-36)
    expect(down).toBeLessThan(-12)
    const ringing = await added([[0, pedal(true)], [0.05, on(60, 110)], [0.4, off(60)]], 0.9, 1.2)
    expect(ringing).toBeLessThan(0)
    const lifted = await play([[0, pedal(true)], [0.05, on(60, 110)], [0.5, off(60)], [0.8, pedal(false)]], true)
    expect(db(lifted.mono, 2.2, 2.5)).toBeLessThan(-75)
  })
  it('does nothing on instruments without free strings', async () => {
    for (const type of ['Electric', 'Digital'] as const) {
      const steps: Step[] = [[0, pedal(true)], [0, on(48)], [0.1, on(60)]]
      const [a, b] = await Promise.all([0, 2].map((value) => render(library, 1, steps, having(['piano.type', PIANO_TYPES.indexOf(type)], ['piano.acoustics', value]))))
      expect(difference(a!.mono, b!.mono), type).toBeLessThan(-80)
    }
  })
})

it('keeps the plain note untouched by controls that are off', async () => {
  const [a, b] = await Promise.all([note(90, having(dry)), note(90, having(dry, ['effects.section-on', 0]))])
  expect(difference(a.mono, b.mono)).toBeLessThan(-80)
})
