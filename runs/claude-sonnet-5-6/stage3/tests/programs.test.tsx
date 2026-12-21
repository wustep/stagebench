/** programs.roundtrip, programs.store-live, programs.undo-cancel and programs.navigation. */
import { describe, expect, it } from 'vitest'
import { FACTORY_COUNT, factoryBank } from '../src/state/factory'
import {
  isDirty,
  PROGRAM_COUNT,
  programData,
  restoreBank,
  same,
  selectProgram,
  serializeBank,
  slotLabel,
  STORAGE_KEY,
  writeProgram,
} from '../src/state/programs'
import { defaultSound, type ProgramData, type SoundState } from '../src/state/sound'
import { click, dirty, key, lit, memoryStorage, oled, pressed, shiftClick, tap, turn, value } from './support/panel'
import { byId, renderApp } from './support/renderApp'

/** Touches every part of a program with non-default values. */
function scramble(data: ProgramData, seed: number): ProgramData {
  const visit = (node: unknown, path: string): unknown => {
    if (Array.isArray(node)) return node.map((v, i) => visit(v, `${path}.${i}`))
    if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, visit(v, `${path}.${k}`)]))
    if (typeof node === 'boolean') return !node
    if (typeof node === 'number') return node + 1 + (seed % 3)
    return node
  }
  const out = visit(data, 'data') as ProgramData
  return {
    ...out,
    focus: 'synth',
    scene: { active: 1, other: [false, true, true, true, false, true, true] },
    morph: { wheel: { 'synth.0.freq': seed % 10, 'rotary.speed': 1 }, pedal: { 'organ.1.bar.4': 2, 'fx.3.delay.mix': 7 } },
  }
}

describe('programs.roundtrip', () => {
  it('ships 32 slots with at least 8 factory programs covering piano, organ, synth, split and layers', () => {
    const { programs, live } = factoryBank()
    expect(programs).toHaveLength(32)
    expect(live).toHaveLength(8)
    expect(FACTORY_COUNT).toBeGreaterThanOrEqual(8)
    const made = programs.slice(0, FACTORY_COUNT).map((p) => p.data)
    expect(made.some((d) => d.piano.on && !d.organ.on && !d.synth.on)).toBe(true)
    expect(made.some((d) => d.organ.on && !d.piano.on)).toBe(true)
    expect(made.some((d) => d.synth.on && !d.piano.on)).toBe(true)
    expect(made.some((d) => d.split.on)).toBe(true)
    expect(made.some((d) => d.piano.on && d.synth.on)).toBe(true)
    expect(new Set(programs.map((p) => p.name)).size).toBe(32)
  })

  it('round-trips every stored field through all 32 slots and 8 Live slots', () => {
    let bank = factoryBank()
    const written: ProgramData[] = []
    for (let slot = 0; slot < PROGRAM_COUNT; slot += 1) {
      written[slot] = scramble(programData(defaultSound()), slot)
      bank = writeProgram(bank, false, slot, { name: `Test ${slot}`, data: written[slot]! })
    }
    for (let slot = 0; slot < 8; slot += 1) bank = writeProgram(bank, true, slot, { name: `L${slot}`, data: written[slot + 20]! })
    const restored = restoreBank(serializeBank(bank), factoryBank())
    for (let slot = 0; slot < PROGRAM_COUNT; slot += 1) {
      expect(restored.programs[slot]!.name).toBe(`Test ${slot}`)
      const data = restored.programs[slot]!.data
      // Absent in a fresh program: only set while a morph is applied.
      expect(same(data, written[slot]), `slot ${slot}`).toBe(true)
      const loaded = selectProgram({ ...defaultSound(), bank: restored }, slot, false)
      expect(same(programData(loaded), written[slot])).toBe(true)
      expect(isDirty(loaded)).toBe(false)
    }
    expect(same(restored.live[3]!.data, written[23])).toBe(true)
  })

  it('ignores unreadable or misshapen saved data', () => {
    const factory = factoryBank()
    expect(restoreBank('nonsense', factory)).toBe(factory)
    expect(restoreBank('{"version":9}', factory)).toBe(factory)
    const odd = restoreBank(
      JSON.stringify({ version: 1, slot: 99, programs: [{ name: 5, data: { piano: 'x', clock: { bpm: 'fast' } } }] }),
      factory,
    )
    expect(odd.slot).toBe(0)
    expect(odd.programs[0]!.name).toBe(factory.programs[0]!.name)
    expect(same(odd.programs[0]!.data, factory.programs[0]!.data)).toBe(true)
  })

  it('leaves Master Level and performance positions out of a program', () => {
    const data = programData(defaultSound()) as Partial<SoundState>
    for (const field of ['masterLevel', 'bend', 'wheel', 'pedal', 'shift', 'solo', 'readout', 'bank', 'mode'] as const) {
      expect(data[field], field).toBeUndefined()
    }
  })

  it('shows E only while the sound differs from the stored program', async () => {
    await renderApp()
    expect(dirty()).toBe(false)
    click('piano-kb-touch')
    expect(dirty()).toBe(true)
    click('piano-kb-touch')
    click('piano-kb-touch')
    expect(dirty()).toBe(false)
    key('master-level', 'ArrowDown')
    expect(dirty()).toBe(false)
    key('organ-drawbar-3', 'ArrowDown')
    expect(dirty()).toBe(true)
  })
})

describe('programs.navigation', () => {
  it('selects with the program buttons, pages and the dial', async () => {
    await renderApp()
    expect(oled()).toContain('PROG 1.1')
    expect(oled()).toContain('Grand Concert')
    click('program-3')
    expect(oled()).toContain('PROG 1.3')
    expect(oled()).toContain('B3 Rock')
    expect([pressed('program-3'), lit('program-3'), pressed('organ-a-on'), value('organ-drawbar-1')]).toEqual([true, true, true, 8])
    tap('page-right')
    expect(oled()).toContain('PROG 2.3')
    tap('page-left')
    tap('page-left')
    expect(oled()).toContain('PROG 4.3')
    turn('program-dial', 1)
    expect(oled()).toContain('PROG 4.4')
    turn('program-dial', -4)
    expect(oled()).toContain('PROG 3.8')
  })

  it('lists all 32 programs numerically from Shift + dial or Program view', async () => {
    await renderApp()
    click('program-shift')
    turn('program-dial', 1)
    expect(oled()).toContain('PROGRAM LIST')
    expect(oled()).toContain('▸1.2 Tine Stack')
    expect(oled()).toContain('1.3 B3 Rock')
    turn('program-dial', 30)
    expect(oled()).toContain(`▸${slotLabel(31)}`)
    tap('program-shift')
    expect(oled()).not.toContain('PROGRAM LIST')
    tap('program-view')
    expect(oled()).toContain('PROGRAM LIST')
    tap('program-view')
    expect(oled()).not.toContain('PROGRAM LIST')
  })
})

describe('programs.store-live', () => {
  it('stores to a chosen destination after auditioning it, and reloads it', async () => {
    const storage = memoryStorage()
    const app = await renderApp({ storage })
    click('fx-reverb-on')
    key('fx-reverb-mix', 'End')
    click('store')
    expect(oled()).toContain('STORE TO')
    expect(lit('store')).toBe(true)
    click('program-8')
    expect(oled()).toContain('▸1.8')
    // The destination is what is heard and shown while choosing.
    expect(pressed('organ-a-on')).toBe(true)
    click('store')
    expect(oled()).toContain('PROG 1.8')
    expect(oled()).toContain('Grand Concert')
    expect([pressed('fx-reverb-on'), value('fx-reverb-mix'), dirty()]).toEqual([true, 10, false])
    click('program-1')
    expect(pressed('fx-reverb-on')).toBe(false)
    click('program-8')
    expect([pressed('fx-reverb-on'), value('fx-reverb-mix')]).toEqual([true, 10])

    app.unmount()
    await renderApp({ storage })
    expect(oled()).toContain('PROG 1.8')
    expect(value('fx-reverb-mix')).toBe(10)
  })

  it('cancels with Shift/Exit, keeping the unstored edit', async () => {
    await renderApp()
    click('piano-unison')
    click('store')
    turn('program-dial', 5)
    expect(value('piano-unison')).toBe(0)
    tap('program-shift')
    expect(oled()).toContain('PROG 1.1')
    expect([value('piano-unison'), dirty()]).toEqual([1, true])
    click('program-6')
    expect(oled()).toContain('Piano & Pad')
  })

  it('names a program with Store As: change, insert and delete characters', async () => {
    await renderApp()
    shiftClick('store')
    expect(oled()).toContain('STORE AS')
    turn('program-dial', 1)
    expect(oled()).toContain('Hrand Concert')
    click('program-2')
    expect(oled()).toContain('rand Concert')
    click('program-1')
    turn('program-dial', 1)
    tap('page-right')
    turn('program-dial', -1)
    expect(oled()).toContain('Aqand Concert')
    click('store')
    expect(oled()).toContain('STORE TO')
    turn('program-dial', 20)
    click('store')
    expect(oled()).toContain('PROG 3.5')
    expect(oled()).toContain('Aqand Concert')
    expect(dirty()).toBe(false)
  })

  it('auto-stores every edit in the eight Live slots and keeps them across a reload', async () => {
    const storage = memoryStorage()
    const app = await renderApp({ storage })
    click('live-mode')
    expect(oled()).toContain('LIVE 1')
    click('program-4')
    expect(oled()).toContain('LIVE 4')
    key('organ-drawbar-1', 'Home')
    click('piano-unison')
    expect(dirty()).toBe(false)
    click('program-5')
    click('program-4')
    expect([value('organ-drawbar-1'), value('piano-unison')]).toEqual([0, 1])
    expect(storage.data.get(STORAGE_KEY)).toContain('"liveMode":true')
    app.unmount()
    await renderApp({ storage })
    expect(oled()).toContain('LIVE 4')
    expect([value('organ-drawbar-1'), value('piano-unison')]).toEqual([0, 1])
    click('live-mode')
    expect(oled()).toContain('PROG 1.1')
    expect(value('piano-unison')).toBe(0)
  })

  it('copies between Live and program memory with Store', async () => {
    await renderApp()
    click('program-3')
    click('store')
    click('live-mode')
    expect(oled()).toContain('▸Live 1')
    click('program-2')
    click('store')
    expect(oled()).toContain('LIVE 2')
    expect(pressed('organ-a-on')).toBe(true)
    // And back again.
    click('store')
    click('live-mode')
    // Program memory opens on 1.3, where we came from.
    turn('program-dial', 28)
    click('store')
    expect(oled()).toContain('PROG 4.7')
    expect(oled()).toContain('B3 Rock')
  })
})

describe('programs.undo-cancel', () => {
  it('discards edits on program change and restores them once with Undo', async () => {
    await renderApp()
    click('piano-unison')
    click('piano-unison')
    click('program-2')
    expect(value('piano-type')).toBe(2)
    click('program-1')
    expect([value('piano-unison'), dirty()]).toEqual([0, false])
    click('program-1')
    shiftClick('solo')
    expect([value('piano-unison'), dirty()]).toEqual([2, true])
    shiftClick('solo')
    expect(byId('solo')).toHaveAttribute('aria-pressed', 'false')
    expect(value('piano-unison')).toBe(2)
  })
})
