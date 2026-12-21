/** splits.zones, scenes.switching, morph.assignments and layers.routing. */
import { describe, expect, it } from 'vitest'
import { effective } from '../src/state/effective'
import { factoryBank } from '../src/state/factory'
import { createPanelStore } from '../src/panel/panelStore'
import { selectProgram, STORAGE_KEY } from '../src/state/programs'
import { type Bank, createSoundStore, defaultSound, ORGAN_BUS, patchChain, patchOrgan, SYNTH_BUS } from '../src/state/sound'
import { keyPlan, zoneGain } from '../src/state/zones'
import { type Change, rms, slice, soundWith } from './support/offline'
import { click, key, lift, lit, memoryStorage, midi, oled, press, pressed, readout, tap, turn, value } from './support/panel'
import { byId, renderApp } from './support/renderApp'
import { down, organOnly, perform, synthOnly, synthSettings, up } from './support/system'

const clock = () => {
  let ms = 0
  return { now: () => ms, advance: (by: number) => (ms += by) }
}

/** Level of a held key once the attack has passed. */
async function heard(note: number, ...changes: Change[]) {
  const { left } = await perform([down(note)], { seconds: 0.6, sound: soundWith(...changes) })
  return rms(slice(left, 0.2, 0.6))
}

const split =
  (width: number): Change =>
  (s) => ({
    ...s,
    split: { on: true, points: [s.split.points[0], { on: true, note: 60, width: width as 0 }, s.split.points[2]] },
  })
const lowerOrgan: Change = (s) => patchOrgan(s, { zone: [0, 0] }, 0)

describe('splits.zones', () => {
  it('confines a layer to its zone at a hard split', async () => {
    const whole = await heard(72, organOnly())
    expect(await heard(72, organOnly(), split(0), lowerOrgan)).toBeLessThan(whole / 100)
    expect((await heard(48, organOnly(), split(0), lowerOrgan)) / (await heard(48, organOnly()))).toBeCloseTo(1, 1)
  })

  it('crossfades with equal power across a width either side of the point', async () => {
    const full = await heard(60, organOnly())
    expect((await heard(60, organOnly(), split(6), lowerOrgan)) / full).toBeCloseTo(Math.SQRT1_2, 1)
    const state = soundWith(split(12), lowerOrgan)
    const upper = { ...state.organ.layers[0], zone: [1, 1] as [number, number] }
    for (const note of [48, 54, 60, 66, 72]) {
      const low = zoneGain(state, state.organ.layers[0], note)
      const high = zoneGain(state, upper, note)
      expect(low ** 2 + high ** 2).toBeCloseTo(1, 6)
    }
    expect([48, 60, 72].map((n) => Math.round(zoneGain(state, state.organ.layers[0], n) * 100))).toEqual([100, 71, 0])
  })

  it('gives bass to one section and keys to another, with transpose and octave shift', async () => {
    const sound = selectProgram(defaultSound(), 3, false)
    expect(sound.split.on).toBe(true)
    const lowKey = keyPlan(sound, 'organ', 0, 36).gain + keyPlan(sound, 'synth', 0, 36).gain
    expect(lowKey).toBeGreaterThan(0)
    const shifted = { ...sound, transpose: { on: true, semitones: 3 } }
    expect(keyPlan(shifted, 'piano', 0, 72).note).toBe(75 + sound.piano.layers[0].octave * 12)
    // Split positions are keys: transpose does not move a key into another zone.
    expect(keyPlan(shifted, 'piano', 0, 59).gain).toBe(keyPlan(sound, 'piano', 0, 59).gain)
  })

  it('is edited on the panel: hold SPLIT, move points, pick widths, assign KB zones', async () => {
    const time = clock()
    await renderApp({ clock: time.now })
    tap('split')
    expect([pressed('split'), oled().includes('Split C4')]).toEqual([true, true])
    press('split')
    time.advance(600)
    lift('split')
    expect(oled()).toContain('SPLIT')
    expect(readout()).toContain('Split Mid: C4')
    turn('program-dial', 1)
    expect(readout()).toContain('Split Mid: F4')
    click('program-3')
    expect(readout()).toContain('crossfade ±12')
    click('program-5')
    click('program-4')
    expect(readout()).toContain('Split Low: C')
    expect(lit('split-low')).toBe(true)
    tap('program-shift')
    expect(oled()).toContain('Grand Concert')
    tap('piano-octave-up', { shiftKey: true })
    expect(readout()).toMatch(/Piano A: zones? [\d-]+ of 3/)
    expect(document.querySelectorAll('[data-split][data-lit]').length).toBe(2)
    tap('split')
    expect(pressed('split')).toBe(false)
    expect(document.querySelectorAll('[data-split][data-lit]').length).toBe(0)
  })
})

describe('scenes.switching', () => {
  it('keeps two sets of layer on/off states and swaps them', async () => {
    await renderApp()
    click('layer-scene')
    expect(oled()).toContain('Scene II')
    expect(pressed('layer-scene')).toBe(true)
    // Scene II starts as the program stored it; build a different combination.
    const before = [pressed('piano-a-on'), pressed('synth-a-on')]
    click(before[1] ? 'piano-a-on' : 'synth-a-on')
    const second = [pressed('piano-a-on'), pressed('synth-a-on')]
    click('layer-scene')
    expect([pressed('piano-a-on'), pressed('synth-a-on')]).toEqual([true, false])
    click('layer-scene')
    expect([pressed('piano-a-on'), pressed('synth-a-on')]).toEqual(second)
  })

  it('changes what a key plays', async () => {
    const sound = soundWith(organOnly(), (s) => ({
      ...s,
      scene: { active: 0, other: [false, false, false, false, true, false, false] },
    }))
    const { toggleScene } = await import('../src/state/scenes')
    const second = toggleScene(sound)
    expect([second.organ.on && second.organ.layers[0].on, second.synth.on && second.synth.layers[0].on]).toEqual([false, true])
    const one = await perform([down(60)], { seconds: 0.5, sound })
    const two = await perform([down(60)], { seconds: 0.5, sound: second })
    expect(one.voices).toEqual({ organ: 1, synth: 0 })
    expect(two.voices).toEqual({ organ: 0, synth: 1 })
    expect(rms(two.left)).toBeGreaterThan(0.005)
  })
})

describe('morph.assignments', () => {
  it('assigns by holding or latching a source; the program keeps the end values', async () => {
    const time = clock()
    const storage = memoryStorage()
    const { input } = await renderApp({ clock: time.now, storage })
    const saved = () => {
      click('store')
      click('store')
      return (JSON.parse(storage.data.get(STORAGE_KEY)!) as Bank).programs[0]!.data
    }
    const start = value('fx-reverb-mix')
    press('morph-wheel')
    key('fx-reverb-mix', 'End')
    key('piano-a-level', 'Home')
    expect(value('fx-reverb-mix')).toBe(10)
    lift('morph-wheel')
    // At rest the controls show their start positions again, with a morph LED.
    expect(value('fx-reverb-mix')).toBe(start)
    expect(readout()).toContain('morph assign done')
    expect(document.querySelector('[data-morph-led="fx-reverb-mix"]')).not.toBeNull()
    midi(input, 0xb0, 1, 127)
    expect(value('mod-wheel')).toBe(127)
    midi(input, 0xb0, 1, 0)

    tap('morph-pedal')
    time.advance(100)
    tap('morph-pedal')
    expect(readout()).toContain('latched')
    key('fx-delay-mix', 'End')
    tap('morph-pedal')
    expect(saved().morph).toEqual({
      wheel: { 'fx.0.reverb.mix': 10, 'piano.0.level': 0 },
      pedal: { 'fx.0.delay.mix': 10 },
    })

    tap('morph-wheel', { shiftKey: true })
    expect(readout()).toContain('Wheel morph cleared')
    expect(document.querySelector('[data-morph-led="fx-reverb-mix"]')).toBeNull()
    expect(saved().morph.wheel).toEqual({})
  })

  it('moves the sounding value while the stored control position stays put', () => {
    const store = createSoundStore()
    const panel = createPanelStore(store, { now: () => 0, command: () => {} })
    const start = panel.get('fx-reverb-mix')
    panel.set('morph-wheel', 1)
    panel.set('fx-reverb-mix', 10)
    panel.set('morph-wheel', 0)
    store.update((s) => ({ ...s, wheel: 127 }))
    expect(effective(store.get()).fx.chains[0]!.reverb.mix).toBe(10)
    expect(panel.get('fx-reverb-mix')).toBe(start)
    store.update((s) => ({ ...s, wheel: 0 }))
    expect(effective(store.get()).fx.chains[0]!.reverb.mix).toBe(start)
  })

  it('morphs drawbars, synth filter and rotary speed, additively from both sources', () => {
    const base = soundWith((s) => ({
      ...s,
      morph: {
        wheel: { 'organ.0.bar.0': 0, 'synth.0.freq': 9, 'rotary.speed': 1, 'synth.1.level': 2 },
        pedal: { 'synth.0.freq': 7 },
      },
    }))
    const from = base.synth.layers[0].filter.freq
    const full = effective({ ...base, wheel: 127, pedal: 127 })
    expect(full.organ.layers[0].drawbars[0]).toBe(0)
    expect(full.synth.layers[0].filter.freq).toBeCloseTo(Math.min(10, from + (9 - from) + (7 - from)), 2)
    expect(full.rotary.amount).toBe(1)
    const half = effective({ ...base, wheel: 64 })
    expect(half.synth.layers[0].filter.freq).toBeCloseTo(from + (9 - from) * (64 / 127), 2)
    // The stored values never move.
    expect(base.synth.layers[0].filter.freq).toBe(from)
  })

  it('is audible while a note is held', async () => {
    const sound = soundWith(synthOnly({ wave: 'Saw', filter: { freq: 2 } }), (s) => ({
      ...s,
      morph: { wheel: { 'synth.0.freq': 9 }, pedal: {} },
    }))
    const { left } = await perform([down(48), [0.5, (r) => r.store.update((s) => ({ ...s, wheel: 127 }))]], {
      seconds: 1,
      sound,
      live: true,
    })
    expect(rms(slice(left, 0.7, 1))).toBeGreaterThan(rms(slice(left, 0.2, 0.5)) * 1.5)
  })

  it('stores assignments with the program', async () => {
    expect(Object.values(factoryBank().programs).some((p) => Object.keys(p.data.morph.wheel).length > 0)).toBe(true)
    await renderApp()
    press('morph-wheel')
    key('fx-reverb-mix', 'End')
    lift('morph-wheel')
    click('store')
    click('store')
    click('program-2')
    click('program-1')
    expect(byId('fx-reverb-mix')).toBeInTheDocument()
    expect(document.querySelector('[data-morph-led]')).not.toBeNull()
  })
})

describe('layers.routing', () => {
  const release = async (sound: ReturnType<typeof soundWith>) => {
    const { left } = await perform([down(60), up(0.3, 60)], { seconds: 1.2, sound })
    return rms(slice(left, 0.8, 1.2))
  }
  const reverb =
    (bus: number): Change =>
    (s) =>
      patchChain(s, bus, 'reverb', { on: true, mix: 7, type: 4 })

  it('gives the organ and every synth layer its own effect chain', async () => {
    const dry = await release(soundWith(organOnly()))
    expect(await release(soundWith(organOnly(), reverb(ORGAN_BUS)))).toBeGreaterThan(dry + 0.002)
    expect(await release(soundWith(organOnly(), reverb(SYNTH_BUS), reverb(0)))).toBeCloseTo(dry, 4)

    for (const layer of [0, 1, 2]) {
      const only: Change = (s) => {
        let next = synthOnly()(s)
        for (const i of [0, 1, 2]) next = synthSettings(next, {}, i)
        const layers = next.synth.layers.map((l, i) => ({ ...l, on: i === layer }))
        return { ...next, synth: { ...next.synth, layers: layers as unknown as typeof next.synth.layers } }
      }
      const plain = await release(soundWith(only))
      expect(await release(soundWith(only, reverb(SYNTH_BUS + layer)))).toBeGreaterThan(plain + 0.0005)
      expect(await release(soundWith(only, reverb(SYNTH_BUS + ((layer + 1) % 3))))).toBeCloseTo(plain, 4)
    }
  })

  it('follows the layer buttons and faders', async () => {
    const level = (value: number): Change => (s) => patchOrgan(s, { level: value }, 0)
    const loud = await heard(60, organOnly(), level(10))
    expect(await heard(60, organOnly(), level(4))).toBeLessThan(loud * 0.6)
    expect(await heard(60, organOnly(), level(0))).toBeLessThan(loud / 100)

    await renderApp()
    click('synth-b-on')
    expect([pressed('synth-b-on'), pressed('synth-a-on')]).toEqual([true, false])
    click('synth-c-on')
    expect([pressed('synth-b-on'), pressed('synth-c-on')]).toEqual([true, true])
    click('organ-b-on')
    expect(pressed('organ-b-on')).toBe(true)
    tap('fx-focus-organ')
    click('fx-reverb-on')
    expect(readout()).toContain('FX organ Reverb on')
    click('piano-a-on')
    click('piano-a-on')
    expect(pressed('piano-a-on')).toBe(false)
  })
})
