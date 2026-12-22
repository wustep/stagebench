// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import { SoundEngine } from '../src/audio/soundEngine'
import { createPanelStore, type PanelStore } from '../src/hardware/panelState'
import { LayeredNotes } from '../src/notes/layeredNotes'
import { FakeContext } from './fakes'
import { db, difference, largestStep, loadModels, off, on, pedal, render, set, toneDb, type Stage } from './rig'

/** Layer A is the grand and B the tine electric piano, unless a test says otherwise. */
let library: PianoLibrary
beforeAll(async () => { library = await loadModels(['grand', 'tine']) }, 60_000)

const press = (id: string, options?: { shift?: boolean; hold?: boolean }) => ({ panel }: { panel: PanelStore }) => panel.press(id, options)
const both = (panel: PanelStore) => { panel.press('piano.layer-b-on'); panel.set('piano.layer-b-level', 10) }
const onlyB = (panel: PanelStore) => { both(panel); panel.press('piano.layer-a-on', { hold: true }) }
const owned = ({ notes }: Stage) => [notes.owned('A'), notes.owned('B')]

describe('two layers', () => {
  it('sound alone or together: both is the sum of each', async () => {
    const [a, b, ab] = await Promise.all([() => undefined, onlyB, both].map((setup) => render(library, 0.8, [[0, on(60)]], setup)))
    expect(difference(a!.mono, b!.mono)).toBeGreaterThan(-3)
    const sum = a!.mono.map((value, i) => value + b!.mono[i]!)
    expect(difference(ab!.mono, sum)).toBeLessThan(-60)
  })
  it('follow their own faders', async () => {
    const [loud, quiet] = await Promise.all([10, 3].map((value) => render(library, 0.6, [[0, on(60)]], (panel) => { onlyB(panel); panel.set('piano.layer-b-level', value) })))
    expect(db(loud!.mono) - db(quiet!.mono)).toBeCloseTo(20.9, 0)
    const other = await render(library, 0.6, [[0, on(60)]], (panel) => { onlyB(panel); panel.set('piano.layer-a-level', 0) })
    expect(difference(loud!.mono, other.mono)).toBeLessThan(-80)
  })
  it('shift by octaves separately', async () => {
    const [plain, up, down] = await Promise.all([null, 'piano.octave-up', 'piano.octave-down'].map((id) => render(library, 1, [[0, on(60)]], (panel) => { if (id) panel.press(id) })))
    const c4 = 261.63
    expect(toneDb(up!.mono, c4, 0.1, 0.9)).toBeLessThan(toneDb(plain!.mono, c4, 0.1, 0.9) - 25)
    expect(toneDb(up!.mono, 2 * c4, 0.1, 0.9)).toBeGreaterThan(-45)
    expect(toneDb(down!.mono, c4 / 2, 0.1, 0.9)).toBeGreaterThan(toneDb(plain!.mono, c4 / 2, 0.1, 0.9) + 25)
    // B shifted up while A stays: both octaves are there.
    const split = await render(library, 1, [[0, on(60)]], (panel) => { both(panel); panel.press('piano.octave-up') })
    expect(split.stage.panel.sound().piano.layers).toMatchObject({ A: { octave: 0 }, B: { octave: 1 } })
  })
})

describe('voice ownership', () => {
  /** The same engine and notes on a context whose clock moves by hand, so voices can be counted as they end. */
  const stageOnFake = (setup?: (panel: PanelStore) => void) => {
    const context = new FakeContext()
    context.state = 'running'
    const panel = createPanelStore()
    setup?.(panel)
    const engine = new SoundEngine(context as unknown as AudioContext, library, { state: panel.sound() })
    const notes = new LayeredNotes(engine, panel.sound())
    panel.subscribe(() => { notes.apply(panel.sound()); engine.apply(panel.sound()) })
    const stage: Stage = { panel, notes, engine }
    return { ...stage, context, count: () => [...owned(stage), engine.audit().A.voices, engine.audit().B.voices], act: (...actions: Array<(stage: Stage) => void>) => { for (const action of actions) action(stage) } }
  }
  it('gives each sounding layer its own voice per note, and takes both back once they have faded', () => {
    const { context, count, act } = stageOnFake(both)
    const standing = context.connected()
    act(on(60), on(64))
    expect(count()).toEqual([2, 2, 2, 2])
    act(off(60), off(64))
    context.advance(0.01)
    expect(count()).toEqual([2, 2, 2, 2])
    context.advance(3)
    expect(count()).toEqual([0, 0, 0, 0])
    expect(context.connected()).toBe(standing)
  })
  it('leaves voices of the other layer alone when one is switched off, and starts none late', () => {
    const { context, count, act } = stageOnFake()
    act(on(60), press('piano.layer-b-on'))
    expect(count()).toEqual([1, 0, 1, 0])
    act(on(64))
    expect(count()).toEqual([2, 1, 2, 1])
    act(press('piano.layer-b-on', { hold: true }))
    context.advance(3)
    expect(count()).toEqual([2, 0, 2, 0])
    act(off(60), off(64))
    context.advance(3)
    expect(count()).toEqual([0, 0, 0, 0])
  })
  it('releases a note in the octave it was struck in, whatever has changed since', async () => {
    const { mono } = await render(library, 2, [[0, on(60)], [0.2, press('piano.octave-up')], [0.4, off(60)]])
    expect(db(mono, 1.6, 2)).toBeLessThan(-80)
  })
  it('lets go of a layer that is switched off without touching the other', async () => {
    const steps: Array<[number, (stage: Stage) => void]> = [[0, on(60)], [0.5, press('piano.layer-b-on', { hold: true })]]
    const { mono } = await render(library, 2, steps, both)
    const alone = await render(library, 2, [[0, on(60)]])
    expect(difference(alone.mono, mono, 1.6, 2)).toBeLessThan(-30)
    expect(largestStep(mono, 0.49, 0.6)).toBeLessThan(largestStep(mono, 0.05, 0.4) * 1.2)
  })
  it('is silent with the section or both layers off', async () => {
    const section = await render(library, 0.5, [[0, on(60)]], (panel) => panel.press('piano.section-on'))
    const layers = await render(library, 0.5, [[0, on(60)]], (panel) => panel.press('piano.layer-a-on'))
    expect([section.peak, layers.peak]).toEqual([0, 0])
  })
  it('stops every voice of both layers at once, pedal or not', async () => {
    const { mono } = await render(library, 1.2, [[0, pedal(true)], ...[48, 55, 60, 64].map((midi): [number, (stage: Stage) => void] => [0, on(midi)]), [0.4, ({ notes }) => notes.allNotesOff()]], both)
    expect(db(mono, 0.9, 1.2)).toBeLessThan(-85)
  })
  it('keeps two loud layers of ten notes under full scale', async () => {
    const chord = [40, 47, 52, 55, 59, 64, 67, 71, 76, 79].map((midi): [number, (stage: Stage) => void] => [0, on(midi, 127)])
    const { peak, mono } = await render(library, 1, chord, both)
    expect(peak).toBeLessThan(1)
    expect(peak).toBeGreaterThan(0.3)
    expect(db(mono)).toBeGreaterThan(-25)
  })
})

describe('PSTICK', () => {
  it('bends held notes by two semitones, only while it is on', async () => {
    const bend = (pstick: boolean) => render(library, 1.5, [[0, on(69)], [0.3, set('performance.pitch-stick', 10)]], (panel) => { if (pstick) panel.press('piano.layer-b-on', { shift: true }) })
    const [bent, plain] = await Promise.all([bend(true), bend(false)])
    const at = (signal: Float32Array, semitones: number) => toneDb(signal, 440 * 2 ** (semitones / 12), 0.5, 1.4)
    expect(at(bent.mono, 2)).toBeGreaterThan(at(bent.mono, 0) + 20)
    expect(at(plain.mono, 0)).toBeGreaterThan(at(plain.mono, 2) + 20)
  })
})
