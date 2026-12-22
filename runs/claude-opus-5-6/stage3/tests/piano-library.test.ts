// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import { SETS } from '../src/audio/sampleSets'
import { MODELS, PIANO_TYPES, modelsOf, type ModelId, type PianoModel } from '../src/state/models'
import { RATE, bandDb, db, largestStep, loadModels, off, on, render, set, toneDb, type Rendering } from './rig'

/** Every model of the library, played through the shipped engine by turning the Type and Model controls. */
let library: PianoLibrary
const each = <T>(run: (model: PianoModel) => Promise<T>) => Promise.all(MODELS.map(run))
const notes: Partial<Record<ModelId, Rendering>> = {}
const choose = (id: ModelId) => (panel: Parameters<ReturnType<typeof set>>[0]['panel']) => {
  const { type } = MODELS.find((model) => model.id === id)!
  panel.set('piano.type', PIANO_TYPES.indexOf(type))
  panel.set('piano.model', modelsOf(type).findIndex((model) => model.id === id))
}
const play = (id: ModelId, midi: number, velocity = 90, seconds = 1) => render(library, seconds, [[0, on(midi, velocity)]], choose(id))

beforeAll(async () => {
  library = await loadModels(MODELS.map(({ id }) => id))
  await each(async ({ id }) => { notes[id] = await play(id, 60) })
}, 90_000)

/** Tone colour as the levels of the first partials, relative to the strongest. */
const colour = ({ mono }: Rendering) => {
  const levels = [1, 2, 3, 4, 5, 6].map((partial) => toneDb(mono, 261.63 * partial, 0.02, 0.6))
  return levels.map((level) => Math.max(-50, level - Math.max(...levels)))
}
/** How the note dies away. */
const decay = ({ mono }: Rendering) => db(mono, 0.8, 1) - db(mono, 0.05, 0.25)

describe('piano library', () => {
  it('has all six types, and loads every model completely', () => {
    expect(PIANO_TYPES.map((type) => modelsOf(type).length > 0)).toEqual([true, true, true, true, true, true])
    for (const { id } of MODELS) expect(library.status(id), id).toEqual({ kind: 'ready', total: SETS[id].samples.length })
  })
  it('plays recordings for Grand, Upright and Electric, and says the others are generated', () => {
    for (const { id, type, source } of MODELS) {
      expect(source, id).toBe(['Grand', 'Upright', 'Electric'].includes(type) ? 'recorded' : 'generated')
      expect(notes[id]!.stage.engine.stats().lastSource, id).toBe(source === 'recorded' ? 'sample' : 'generated')
    }
  })
  it('sounds different for every model, in tone or in decay and not just in level', () => {
    const heard = MODELS.map(({ id, name }) => ({ name, tone: colour(notes[id]!), decay: decay(notes[id]!) }))
    heard.forEach((a, i) => heard.slice(i + 1).forEach((b) => {
      const distance = Math.max(Math.abs(a.decay - b.decay), ...a.tone.map((level, partial) => Math.abs(level - b.tone[partial]!)))
      expect(distance, `${a.name} and ${b.name}`).toBeGreaterThan(4)
    }))
  })
  it('keeps all models at a similar loudness, so stepping through them does not jump', () => {
    const levels = MODELS.map(({ id }) => db(notes[id]!.mono, 0, 0.5))
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(8)
  })
  it('is in tune on every model', async () => {
    await each(async ({ id }) => {
      for (const midi of [45, 60, 76]) {
        const { mono } = midi === 60 ? notes[id]! : await play(id, midi)
        const hz = 440 * 2 ** ((midi - 69) / 12)
        // The octave is as good a witness where a pickup or a mallet barely sounds the fundamental.
        const at = (cents: number) => Math.max(toneDb(mono, hz * 2 ** (cents / 1200), 0.05, 0.95), toneDb(mono, 2 * hz * 2 ** (cents / 1200), 0.05, 0.95) - 3)
        const best = [-24, -12, -8, -4, 0, 4, 8, 12, 24].reduce((top, cents) => (at(cents) > at(top) ? cents : top), 0)
        expect(Math.abs(best), `${id} ${midi}`).toBeLessThanOrEqual(8)
      }
    })
  })
  it('gets louder and brighter with velocity on every model', async () => {
    await each(async ({ id }) => {
      const [soft, hard] = [await play(id, 52, 25), await play(id, 52, 120)]
      expect(db(hard.mono, 0, 0.5), id).toBeGreaterThan(db(soft.mono, 0, 0.5) + 10)
      const bright = ({ mono }: Rendering) => bandDb(mono, 1500, 6000, 0, 0.4) - db(mono, 0, 0.4)
      expect(bright(hard), id).toBeGreaterThan(bright(soft) + 0.4)
    })
  })
  it('covers the whole keyboard, with roots close enough to avoid obvious shifting', async () => {
    await each(async ({ id, source }) => {
      for (const midi of [28, 100]) expect(db((await play(id, midi, 100, 0.5)).mono, 0, 0.4), `${id} ${midi}`).toBeGreaterThan(-60)
      if (source === 'generated') return
      const roots = [...new Set(SETS[id].samples.map(({ root }) => root))].toSorted((a, b) => a - b)
      const farthest = Math.max(...Array.from({ length: 49 }, (_, i) => Math.min(...roots.map((root) => Math.abs(root - 36 - i)))))
      expect(farthest, id).toBeLessThanOrEqual(3)
    })
  })
  it('damps every model on release without a click', async () => {
    await each(async ({ id }) => {
      const held = await render(library, 2, [[0, on(55)]], choose(id))
      const released = await render(library, 2, [[0, on(55)], [0.4, off(55)]], choose(id))
      expect(db(released.mono, 1.7, 2), id).toBeLessThan(Math.max(-75, db(held.mono, 1.7, 2) - 15))
      expect(largestStep(released.mono, 0.395, 0.5), id).toBeLessThanOrEqual(largestStep(held.mono, 0.3, 0.5) * 1.3 + 1e-4)
    })
  })
  it('keeps the electric piano sounding past the end of its recording', async () => {
    const { mono } = await play('tine', 60, 110, 9)
    expect(db(mono, 7, 8)).toBeGreaterThan(-75)
    expect(largestStep(mono, 5, 9)).toBeLessThan(0.02)
    expect(db(mono, 7, 8)).toBeLessThan(db(mono, 3, 4))
  }, 20_000)
  it('starts at the sample rate the engine runs at, whatever a file was recorded in', () => {
    for (const { id } of MODELS) expect([RATE, 44100, 48000], id).toContain(library.pick(id, 60, 80)!.buffer.sampleRate)
  })
})
