// @vitest-environment node
import { beforeAll, expect, it } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import { db, loadModels, off, on, pedal, render, type Step } from './rig'

let library: PianoLibrary
beforeAll(async () => { library = await loadModels(['grand']) }, 60_000)

it('makes released notes ring on, only through SUSTPED, on both layers', async () => {
  const steps: Step[] = [[0, pedal(true)], [0, on(60)], [0.3, off(60)]]
  const lifted: Step[] = [...steps, [1, pedal(false)]]
  for (const layer of ['A', 'B'] as const) {
    const play = (each: Step[], sustPed: boolean) => render(library, 2, each, (panel) => {
      if (layer === 'B') { panel.press('piano.layer-b-on'); panel.set('piano.type', 0); panel.press('piano.layer-a-on', { hold: true }) }
      if (!sustPed) panel.press('piano.layer-a-on', { shift: true })
    })
    const [held, ignored, let_go] = await Promise.all([play(steps, true), play(steps, false), play(lifted, true)])
    expect(db(held.mono, 1.5, 2), layer).toBeGreaterThan(-70)
    expect(db(ignored.mono, 1.5, 2), layer).toBeLessThan(-90)
    expect(db(let_go.mono, 0.7, 0.95), layer).toBeCloseTo(db(held.mono, 0.7, 0.95), 1)
    expect(db(let_go.mono, 1.8, 2), layer).toBeLessThan(db(held.mono, 1.8, 2) - 15)
  }
})
