/** system.integration: no sequence of playing and editing may leave a voice behind. */
import { describe, expect, it } from 'vitest'
import { createStageController } from '../src/instrument/controller'
import { toggleScene } from '../src/state/scenes'
import { selectProgram } from '../src/state/programs'
import { patchOrgan, patchSynth, patchSynthPart, type SoundState } from '../src/state/sound'
import { fakeDeps } from './support/fakes'

const flip = (s: SoundState, section: 'piano' | 'organ' | 'synth') => ({
  ...s,
  [section]: { ...s[section], on: !s[section].on },
})

describe('system.integration', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('releases every voice after random playing and editing (seed %i)', async (seed) => {
    let random = seed * 7919
    const pick = (n: number) => {
      random = (random * 48271) % 2147483647
      return random % n
    }
    const fakes = fakeDeps({ ticker: () => () => {} })
    const controller = createStageController(fakes.deps)
    controller.start()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const edit = (change: (s: SoundState) => SoundState) => controller.sound.update(change)
    const trail: string[] = []
    const actions: [string, () => void][] = [
      ['down', () => fakes.input.send(0x90, 36 + pick(48), 1 + pick(127))],
      ['up', () => fakes.input.send(0x80, 36 + pick(48), 0)],
      ['pedal', () => fakes.input.send(0xb0, 64, pick(2) * 127)],
      ['program', () => edit((s) => selectProgram(s, pick(14), false))],
      ['section', () => edit((s) => flip(s, (['piano', 'organ', 'synth'] as const)[pick(3)]!))],
      ['organ', () => edit((s) => patchOrgan(s, { on: pick(2) === 1, model: pick(6), sustPed: true } as never, pick(2) as 0 | 1))],
      ['synth', () => edit((s) => patchSynth(s, { on: pick(2) === 1, wave: pick(14) }, pick(3)))],
      ['voice', () => edit((s) => patchSynthPart(s, 'voice', { mode: pick(3), priority: pick(3), unison: pick(4) }, pick(3)))],
      ['arp', () => edit((s) => patchSynthPart(s, 'arp', { run: pick(2) === 1, hold: pick(2) === 1, mode: pick(3) }, pick(3)))],
      ['scene', () => edit(toggleScene)],
      ['sustped', () => edit((s) => ({ ...s, synth: { ...s.synth, sustPed: pick(2) === 1 } }))],
      ['time', () => fakes.context.advance(pick(100) / 100)],
    ]
    for (let i = 0; i < 1500; i += 1) {
      const [name, act] = actions[pick(3) ? pick(3) : pick(actions.length)]!
      trail.push(name)
      act()
      controller.synth()!.schedule()
    }
    // Let go of everything, and switch KB Hold off.
    for (let note = 30; note < 100; note += 1) fakes.input.send(0x80, note, 0)
    fakes.input.send(0xb0, 64, 0)
    for (const layer of [0, 1, 2]) edit((s) => patchSynthPart(s, 'arp', { hold: false }, layer))
    for (let i = 0; i < 40; i += 1) {
      fakes.context.advance(1)
      controller.synth()!.schedule()
    }
    expect({ organ: controller.organ()!.liveVoices(), synth: controller.synth()!.liveVoices() }).toEqual({
      organ: 0,
      synth: 0,
    })
    expect(controller.snapshot().held.size).toBe(0)
    controller.stop()
  })
})
