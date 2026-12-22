// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import type { PanelStore } from '../src/hardware/panelState'
import { DRAWBAR_IDS, ORGAN_MODELS, VIBRATO_TYPES, type OrganModel } from '../src/state/organ'
import { bandDb, db, difference, envelope, largestStep, loadModels, off, on, render, set, toneDb, type Rendering, type Step } from './rig'

let library: PianoLibrary
beforeAll(async () => { library = await loadModels(['grand', 'pipe-flute', 'pipe-principal'] as never) }, 60_000)

const HZ = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const A3 = 57
/** Organ alone, dry: one drawbar pattern, no vibrato. */
const organ = (model: OrganModel, drawbars: readonly number[], more: (panel: PanelStore) => void = () => undefined) => (panel: PanelStore) => {
  panel.press('piano.section-on')
  panel.press('organ.section-on')
  panel.set('organ.layer-a-level', 10)
  panel.set('organ.model', ORGAN_MODELS.indexOf(model))
  panel.set('organ.vibrato-on', 0)
  drawbars.forEach((position, bar) => panel.set(`organ.drawbar-${DRAWBAR_IDS[bar]}`, position))
  more(panel)
}
const only = (bar: number, position = 8) => DRAWBAR_IDS.map((_, i) => (i === bar ? position : 0))
const play = (setup: (panel: PanelStore) => void, steps: readonly Step[] = [[0, on(A3)]], seconds = 1) => render(library, seconds, steps, setup)
const tone = ({ mono }: Rendering, semitones: number, from = 0.3, to = 0.9) => toneDb(mono, HZ(A3 + semitones), from, to)
const FULL = [8, 8, 8, 6, 5, 5, 4, 4, 6]

describe('organ models', () => {
  it('sound different from one another with the same drawbars', async () => {
    const [takes, singles] = await Promise.all([FULL, only(2)].map((bars) => Promise.all(ORGAN_MODELS.map((model) => play(organ(model, bars)))))) as [Rendering[], Rendering[]]
    takes.forEach((take, a) => {
      expect(db(take.mono, 0.3, 0.9), ORGAN_MODELS[a]).toBeGreaterThan(-32)
      expect(take.peak, ORGAN_MODELS[a]).toBeLessThan(0.9)
      const colour = (each: Rendering) => [[60, 300], [300, 900], [900, 2500], [2500, 8000]].map(([low, high]) => bandDb(each.mono, low!, high!, 0.3, 0.9) - db(each.mono, 0.3, 0.9))
      // One 8' drawbar on its own: its overtones against its fundamental, down to where they stop mattering.
      const overtones = (each: Rendering) => [12, 19, 24, 28].map((semitones) => Math.max(-50, tone(each, semitones) - tone(each, 0)))
      const apartIn = (measure: (each: Rendering) => number[], one: Rendering, two: Rendering) => Math.max(...measure(one).map((level, i) => Math.abs(level - measure(two)[i]!)))
      for (let b = 0; b < a; b++) {
        const apart = Math.max(apartIn(colour, take, takes[b]!), apartIn(overtones, singles[a]!, singles[b]!))
        expect(apart, `${ORGAN_MODELS[a]} / ${ORGAN_MODELS[b]}`).toBeGreaterThan(6)
      }
    })
  })
  it('B3 drawbars bring in the nine footages, near sine', async () => {
    const footages = [-12, 7, 0, 12, 19, 24, 28, 31, 36]
    for (const [bar, semitones] of footages.entries()) {
      const take = await play(organ('B3', only(bar)))
      const level = tone(take, semitones)
      expect(level, `bar ${bar + 1}`).toBeGreaterThan(-36)
      for (const other of footages) if (other !== semitones) expect(level - tone(take, other), `bar ${bar + 1} against ${other}`).toBeGreaterThan(24)
    }
  })
  it('steps every drawbar by 3 dB, down to nothing', async () => {
    const levels = await Promise.all([8, 7, 6, 4, 1, 0].map(async (position) => tone(await play(organ('B3', only(2, position))), 0)))
    expect(levels[0]! - levels[1]!).toBeCloseTo(3, 0)
    expect(levels[0]! - levels[2]!).toBeCloseTo(6, 0)
    expect(levels[0]! - levels[3]!).toBeCloseTo(12, 0)
    expect(levels[0]! - levels[4]!).toBeCloseTo(21, 0)
    expect(levels[5]!).toBeLessThan(-90)
  })
  it('folds tonewheels back at both ends of the keyboard', async () => {
    const high = await play(organ('B3', only(8)), [[0, on(100)]])
    expect(toneDb(high.mono, HZ(100 + 36 - 24), 0.3, 0.9)).toBeGreaterThan(-40)
    expect(toneDb(high.mono, HZ(100 + 36), 0.3, 0.9)).toBeLessThan(-70)
    const low = await play(organ('B3', only(0)), [[0, on(28)]])
    expect(toneDb(low.mono, HZ(28), 0.3, 0.9)).toBeGreaterThan(-40)
  })
  it('B3 Bass has two drawbars, and the others do nothing', async () => {
    const [both, all] = await Promise.all([play(organ('B3 Bass', [8, 0, 8, 0, 0, 0, 0, 0, 0])), play(organ('B3 Bass', [8, 8, 8, 8, 8, 8, 8, 8, 8]))])
    expect(difference(both.mono, all.mono)).toBeLessThan(-80)
    expect(tone(both, -12)).toBeGreaterThan(-30)
    expect(all.stage.panel.describe('organ.drawbar-4')).toContain('not used')
  })
  it('Vox goes from soft to bright on its last drawbar', async () => {
    const [soft, bright] = await Promise.all([0, 8].map((mix) => play(organ('Vox', [6, 8, 6, 4, 0, 0, 4, 0, mix]))))
    const treble = (take: Rendering) => bandDb(take!.mono, 1500, 8000, 0.3, 0.9) - db(take!.mono, 0.3, 0.9)
    expect(treble(bright!) - treble(soft!)).toBeGreaterThan(10)
  })
  it('Farf registers are switches that turn on past half way', async () => {
    const levels = await Promise.all([0, 4, 5, 8].map(async (position) => db((await play(organ('Farf', only(2, position)))).mono, 0.3, 0.9)))
    expect(levels[0]).toBeLessThan(-100)
    expect(levels[1]).toBeLessThan(-100)
    expect(levels[2]).toBeCloseTo(levels[3]!, 3)
    expect(levels[3]).toBeGreaterThan(-45)
    const { stage: { panel } } = await play(organ('Farf', only(2)))
    expect([panel.describe('organ.drawbar-8'), panel.describe('organ.drawbar-4')]).toEqual(['Flute 8 On', 'Oboe 8 Off'])
  })
  it('plays the recorded pipes in tune, and holds them without a seam', async () => {
    for (const model of ['Pipe 1', 'Pipe 2'] as const) {
      const take = await render(library, 12, [[0, on(A3)]], organ(model, only(2)))
      expect(take.stage.engine.stats().lastSource, model).toBe('sample')
      const at = tone(take, 0, 1, 2)
      expect(at - toneDb(take.mono, HZ(A3) * 2 ** (25 / 1200), 1, 2), `${model} tuning`).toBeGreaterThan(8)
      // Past the 6 s of the recording the level stays where it was, and nothing jumps.
      const range = (from: number, to: number) => { const levels = envelope(take.mono, 0.25, from, to); return Math.max(...levels) - Math.min(...levels) }
      expect(range(4.5, 12), `${model} steadiness`).toBeLessThan(Math.max(2, range(1, 4.5) + 1.5))
      expect(range(1, 12), `${model} steadiness`).toBeLessThan(5)
      expect(largestStep(take.mono, 5, 12), `${model} seam`).toBeLessThan(1.5 * largestStep(take.mono, 1.5, 4))
    }
  })
  it('says so when the pipes have not loaded, and plays a plain tone meanwhile', async () => {
    const take = await render({ pick: () => null }, 1, [[0, on(A3)]], organ('Pipe 1', only(2)))
    expect(take.stage.engine.stats().lastSource).toBe('synth')
    expect(tone(take, 0)).toBeGreaterThan(-40)
  })
})

describe('drawbars while a key is down', () => {
  it('change the sound at once, without a click', async () => {
    const bar = 'organ.drawbar-4'
    const take = await play(organ('B3', only(2)), [[0, on(A3)], [0.4, set(bar, 8)], [0.7, set(bar, 0)]], 1.1)
    expect(tone(take, 12, 0.45, 0.68) - tone(take, 12, 0.1, 0.38)).toBeGreaterThan(35)
    expect(tone(take, 12, 0.8, 1.05)).toBeLessThan(-60)
    expect(largestStep(take.mono, 0.38, 0.8)).toBeLessThan(1.6 * largestStep(take.mono, 0.45, 0.68))
  })
  it('keeps held keys sounding through a change of model', async () => {
    const take = await play(organ('B3', FULL), [[0, on(A3)], [0.4, set('organ.model', ORGAN_MODELS.indexOf('Farf'))], [0.8, off(A3)]], 1.2)
    expect(db(take.mono, 0.5, 0.75)).toBeGreaterThan(-35)
    expect(db(take.mono, 1, 1.2)).toBeLessThan(-80)
    take.settle()
    expect(take.stage.engine.stats().liveVoices).toBe(0)
  })
  it('plays both layers with drawbars of their own', async () => {
    const setup = organ('B3', only(2), (panel) => {
      panel.press('organ.layer-b-on')
      panel.set('organ.layer-b-level', 10)
      only(3).forEach((position, bar) => panel.set(`organ.drawbar-${DRAWBAR_IDS[bar]}`, position))
      panel.set('organ.vibrato-on', 0)
    })
    const take = await play(setup)
    expect(tone(take, 0)).toBeGreaterThan(-40)
    expect(tone(take, 12)).toBeGreaterThan(-40)
    const quieter = await play((panel) => { setup(panel); panel.set('organ.layer-b-level', 5) })
    expect(tone(take, 12) - tone(quieter, 12)).toBeCloseTo(12, 0)
    expect(tone(quieter, 0)).toBeCloseTo(tone(take, 0), 0)
  })
})

describe('percussion and key click', () => {
  const percussion = (...presses: string[]) => organ('B3', only(2, 5), (panel) => { panel.press('organ.percussion-on'); for (const id of presses) panel.press(`organ.percussion-${id}`) })
  /** The third harmonic lies a twelfth up, where no drawbar is out. */
  const early = (take: Rendering, semitones = 19, from = 0.005) => tone(take, semitones, from, from + 0.12)
  it('adds a decaying third or second harmonic', async () => {
    const [third, second, none] = await Promise.all([play(percussion()), play(percussion('harmonic')), play(organ('B3', only(2, 5)))])
    expect(early(third!)).toBeGreaterThan(early(none!) + 30)
    expect(early(second!, 12)).toBeGreaterThan(early(none!, 12) + 30)
    expect(early(third!) - tone(third!, 19, 0.7, 0.95)).toBeGreaterThan(25)
  })
  it('is softer on Soft and longer on Slow', async () => {
    const [normal, soft, slow] = await Promise.all([play(percussion()), play(percussion('volume')), play(percussion('decay'))])
    expect(early(normal!) - early(soft!)).toBeGreaterThan(4)
    expect(tone(slow!, 19, 0.4, 0.6) - tone(normal!, 19, 0.4, 0.6)).toBeGreaterThan(12)
  })
  it('is triggered once: not again until every key is up', async () => {
    const steps: Step[] = [[0, on(40)], [0.8, on(A3)], [1.1, off(A3)], [1.12, off(40)], [1.3, on(A3)]]
    const take = await play(percussion(), steps, 1.6)
    expect(early(take, 19, 1.305) - early(take, 19, 0.805)).toBeGreaterThan(20)
    const poly = await play((panel) => { percussion()(panel); panel.press('organ.percussion-volume', { shift: true }) }, steps, 1.6)
    expect(early(poly, 19, 0.805) - early(take, 19, 0.805)).toBeGreaterThan(20)
    expect(poly.stage.panel.get('lamp.percussion-poly')).toBe(1)
  })
  it('belongs to the B3 alone', async () => {
    const [with_, without] = await Promise.all([
      play(organ('Vox', FULL, (panel) => panel.press('organ.percussion-on'))), play(organ('Vox', FULL)),
    ])
    expect(difference(with_!.mono, without!.mono)).toBeLessThan(-80)
  })
  it('clicks as the contacts close, and speaks at once', async () => {
    const take = await play(organ('B3', only(2)))
    const click = bandDb(take.mono, 3000, 9000, 0, 0.008)
    expect(click - bandDb(take.mono, 3000, 9000, 0.3, 0.9)).toBeGreaterThan(15)
    expect(db(take.mono, 0.01, 0.03)).toBeGreaterThan(db(take.mono, 0.3, 0.9) - 2)
  })
})

describe('vibrato and chorus', () => {
  const wobble = async (type: string, model: OrganModel = 'B3') => {
    const take = await play(organ(model, only(2), (panel) => { panel.set('organ.vibrato-type', VIBRATO_TYPES.indexOf(type as never)); panel.set('organ.vibrato-on', 1) }), [[0, on(69)]], 2)
    const carrier = toneDb(take.mono, HZ(69), 0.4, 1.9)
    // Vibrato at 6.9 Hz puts energy either side of the tone, more of it the deeper it goes.
    return { side: toneDb(take.mono, HZ(69) + 6.87, 0.4, 1.9) - carrier, swell: ((levels) => Math.max(...levels) - Math.min(...levels))(envelope(take.mono, 0.02, 0.4, 1.9)) }
  }
  it('deepens from V1 to V3', async () => {
    const [v1, v2, v3] = await Promise.all(['V1', 'V2', 'V3'].map((type) => wobble(type)))
    expect(v2!.side).toBeGreaterThan(v1!.side + 2)
    expect(v3!.side).toBeGreaterThan(v2!.side + 2)
  })
  it('beats against the dry sound in the chorus settings, which plain vibrato does not', async () => {
    const [c1, c2, c3, v3] = await Promise.all(['C1', 'C2', 'C3', 'V3'].map((type) => wobble(type)))
    expect(c3!.swell).toBeGreaterThan(v3!.swell + 3)
    expect(new Set([c1, c2, c3].map((each) => each!.swell.toFixed(1))).size).toBe(3)
  })
  it('is switched per layer for the B3 and shared by Vox and Farf', async () => {
    const { stage: { panel } } = await play(organ('B3', FULL))
    panel.press('organ.layer-b-on')
    const both = () => (['A', 'B'] as const).map((id) => panel.sound().organ.layers[id].vibrato)
    expect(both()).toEqual([false, true])
    panel.set('organ.model', ORGAN_MODELS.indexOf('Vox'))
    panel.press('organ.layer-a-on')
    panel.set('organ.model', ORGAN_MODELS.indexOf('Farf'))
    expect(both()).toEqual([false, true])
    panel.press('organ.vibrato-on')
    expect(both()).toEqual([true, true])
  })
})

describe('rotary speaker', () => {
  const routed = (more: (panel: PanelStore) => void = () => undefined) => organ('B3', only(5), (panel) => { panel.press('performance.rotary-organ'); more(panel) })
  /** How often the level goes up and down each second, from the strongest beat in it. */
  const rate = (take: Rendering, from: number, to: number) => {
    const levels = envelope(take.left, 0.01, from, to).map((level) => 10 ** (level / 20))
    const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length
    let best = { hz: 0, power: 0 }
    for (let hz = 0.4; hz <= 9; hz += 0.1) {
      const [re, im] = levels.reduce<[number, number]>(([a, b], level, i) => [a + (level - mean) * Math.cos(2 * Math.PI * hz * i * 0.01), b + (level - mean) * Math.sin(2 * Math.PI * hz * i * 0.01)], [0, 0])
      if (re * re + im * im > best.power) best = { hz, power: re * re + im * im }
    }
    return best.hz
  }
  it('takes the organ through its ORGAN button', async () => {
    const [dry, wet] = await Promise.all([play(organ('B3', only(5))), play(routed())])
    expect(difference(dry!.left, wet!.left)).toBeGreaterThan(-12)
    expect(wet!.stage.panel.get('lamp.rotary')).toBe(1)
    expect(dry!.stage.panel.get('lamp.rotary')).toBe(0)
  })
  it('turns slowly, speeds up gradually, and can stand still', async () => {
    const take = await play(routed(), [[0, on(69)], [4, set('performance.rotary-speed', 1)]], 9)
    expect(rate(take, 0.5, 4)).toBeLessThan(1.5)
    expect(rate(take, 7, 9)).toBeGreaterThan(5.5)
    // Half a second after the switch it is not there yet.
    expect(rate(take, 4.1, 4.7)).toBeLessThan(6)
    const still = await play(routed((panel) => panel.press('performance.rotary-stop-mode')), [[0, on(69)]], 3)
    const levels = envelope(still.left, 0.05, 1, 3)
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(0.5)
  })
  it('stands anywhere between slow and fast when the wheel moves its speed', async () => {
    const setup = routed((panel) => {
      panel.press('program.morph-wheel', { hold: true })
      panel.press('performance.rotary-speed')
      panel.release('program.morph-wheel')
    })
    const at = async (wheel: number) => rate(await play((panel) => { setup(panel); panel.set('performance.mod-wheel', wheel) }, [[0, on(69)]], 4), 0.5, 4)
    const [slow, half, fast] = await Promise.all([at(0), at(5), at(10)])
    expect(slow).toBeLessThan(1.5)
    expect(half).toBeGreaterThan(2.5)
    expect(half).toBeLessThan(5)
    expect(fast).toBeGreaterThan(5.5)
  })
  it('gets rougher with Drive', async () => {
    const rough = (drive: number) => play(routed((panel) => { panel.set('performance.rotary-drive', drive); panel.press('performance.rotary-stop-mode') }), [[0, on(A3)]])
    const [clean, driven] = await Promise.all([rough(0), rough(10)])
    const overtones = (take: Rendering) => tone(take, 24 + 19) - tone(take, 24)
    expect(overtones(driven!) - overtones(clean!)).toBeGreaterThan(15)
  })
})
