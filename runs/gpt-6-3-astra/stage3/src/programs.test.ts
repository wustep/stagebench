// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { Bank, record, location, type StoragePort } from './programs'
import { bindings, edit } from './bindings'
import { activePoints, defaults, positions, sceneFlags, settings, zoneGain, buses } from './settings'
import { controls, unsupported } from './hardware'
import { destination, effective } from './morph'
import { waves } from './sections'

function memory(): StoragePort {
  let data: string | null = null
  return {
    getItem: () => data,
    setItem: (_, text) => {
      data = text
    },
  }
}
describe('program library', () => {
  it('round trips all regular and Live slots, preserving independent scenes, scenes shared sounds and focus', () => {
    const store = memory(),
      bank = new Bank(store)
    const sounds = []
    for (let i = 0; i < 40; i++) {
      bank.change('recall', i)
      bank.change('performance-master-level', 48)
      expect(bank.patch.dirty).toBe(false)
      bank.change('piano-layer-b-enable')
      bank.change('piano-timbre', 2)
      bank.change('organ-layer-b-enable')
      bank.change('organ-organ-model', i % 6)
      bank.change('organ-drawbar-3-8-feet', 0)
      bank.change('synth-layer-c-enable')
      bank.change('synth-wave', i % waves.length)
      bank.change('synth-filter-attack', i + 1)
      bank.change('effects-delay-global')
      bank.change('effects-mod-1-rate', i)
      bank.change('program-point-0', 2)
      bank.change('program-point-2', 8)
      bank.change('program-point-2-width', 2)
      bank.change('organ-layer-b-zone', 3)
      bank.change('program-morph-assign-wheel')
      bank.change('synth-filter-frequency', 11)
      bank.change('program-morph-assign-wheel')
      bank.change('program-semitones', i % 13)
      bank.change('program-tempo', i)
      bank.change('program-layer-scene')
      expect(bank.patch.dirty).toBe(i < 32)
      sounds.push(record(bank.patch))
      if (i < 32) {
        bank.change('program-store')
        bank.change('program-store')
      }
      expect(bank.patch.dirty).toBe(false)
    }
    const fresh = new Bank(store)
    for (const [i, sound] of sounds.entries()) {
      fresh.change('recall', i)
      expect(record(fresh.patch)).toEqual(sound)
      expect(fresh.patch.master).toBe(94)
      expect(fresh.patch.dirty).toBe(false)
    }
  })
  it('auditions before overwriting, cancels without losing edits, copies in both directions and discards on change', () => {
    const bank = new Bank(memory())
    bank.change('piano-piano-type', 4)
    bank.change('program-store', -1, true)
    expect(bank.patch.store).toBe('name')
    bank.change('name', 0, false, 'Night sky')
    bank.change('program-store')
    bank.change('program-program-3')
    expect(bank.patch.organ.on).toBe(true)
    bank.change('program-shift')
    expect(bank.patch.parts[0].type).toBe(4)
    expect(bank.patch.dirty).toBe(true)
    bank.change('program-program-2')
    bank.change('program-program-1')
    expect(bank.patch.parts[0].type).toBe(0)
    bank.change('organ-section-on')
    bank.change('store-as')
    bank.change('name', 0, false, 'Night sky')
    bank.change('program-store')
    bank.change('program-live-mode')
    bank.change('program-program-4')
    bank.change('program-store')
    expect(bank.slots[35].name).toBe('Night sky')
    bank.change('organ-organ-model', 3)
    bank.change('program-store')
    bank.change('program-live-mode')
    bank.change('program-program-2')
    bank.change('program-store')
    expect(bank.slots[1]).toEqual(bank.slots[35])
    expect(bank.patch.master).toBe(94)
  })
  it('navigates 4 x 8, turns the dial and lists in numeric order', () => {
    const bank = new Bank()
    expect(new Set(bank.slots.slice(0, 8).map((p) => p.name)).size).toBe(8)
    for (let i = 0; i < 32; i++) {
      bank.change('program-program-' + ((i % 8) + 1))
      expect(bank.patch.slot).toBe(i)
      expect(location(i)).toBe(Math.floor(i / 8) + 1 + '.' + ((i % 8) + 1))
      if (i % 8 === 7) bank.change('program-page-next')
    }
    bank.change('program-program-dial', bank.patch.dial + 1)
    expect(bank.patch.slot).toBe(8)
    bank.change('program-program-dial', 47, true)
    expect(bank.patch.list).toBe(true)
    expect(bank.change('program-shift').list).toBe(false)
    bank.change('piano-sustped')
    expect(bank.patch.dirty).toBe(true)
    bank.change('piano-sustped')
    expect(bank.patch.dirty).toBe(false)
  })
  it('uses four clock taps, limits BPM and transpose, resets performance inputs without changing the saved sound', () => {
    let t = 0
    const bank = new Bank(undefined, () => t)
    for (let i = 0; i < 3; i++) {
      bank.change('program-master-clock-tap-set')
      t += 400
    }
    expect(bank.patch.clock).toBe(120)
    bank.change('program-master-clock-tap-set')
    expect(bank.patch.clock).toBe(150)
    bank.change('program-master-clock-tap-set', -2)
    bank.change('program-program-dial', 500)
    expect(bank.patch.clock).toBe(300)
    bank.change('program-program-dial', 0)
    expect(bank.patch.clock).toBe(30)
    bank.change('program-transpose', -2)
    bank.change('program-program-dial', 25)
    expect(bank.patch.transpose).toBe(6)
    bank.change('performance-pitch-stick', 80)
    bank.change('performance-control-pedal', 50)
    const before = record(bank.patch)
    bank.change('program-transpose', -1, true)
    expect([bank.patch.bend, bank.patch.wheel, bank.patch.pedal]).toEqual([50, 0, 0])
    expect(record(bank.patch)).toEqual(before)
  })
})
it('exposes all eleven split points, contiguous zone ranges and bipolar crossfade slopes', () => {
  let p = edit(defaults(), 'program-split')
  expect(activePoints(p).map((a) => a.note)).toEqual([60])
  for (const [i, note] of positions.entries()) {
    p = edit(p, 'program-point-1', i + 1)
    expect(activePoints(p)[0].note).toBe(note)
    for (const width of [0, 6, 12]) {
      p = edit(p, 'program-point-1-width', width / 6)
      for (let x = -13; x <= 13; x++) {
        const high = zoneGain(p, { from: 1, to: 3 }, note + x)
        expect(high).toBeCloseTo(width ? Math.min(1, Math.max(0, 0.5 + x / (width * 2))) : +(x >= 0))
        expect(zoneGain(p, { from: 0, to: 0 }, note + x)).toBeCloseTo(1 - high)
      }
    }
  }
  p = edit(edit(edit(p, 'program-point-1', 5), 'program-point-0', 2), 'program-point-2', 9)
  expect(activePoints(p)).toHaveLength(3)
  for (const id of ['organ-layer-b-zone', 'piano-layer-a-zone', 'synth-layer-c-zone']) {
    expect(bindings(p)[id].options).toHaveLength(10)
    p = edit(p, id, 5)
    expect(bindings(p)[id].text).toBe('2–3')
  }
})
it('switches scene masks without changing shared parameters and follows every focused layer', () => {
  let p = defaults()
  const first = sceneFlags(p)
  p = edit(p, 'program-layer-scene')
  for (const [i, id] of [
    'piano-a',
    'piano-b',
    'organ-a',
    'organ-b',
    'synth-a',
    'synth-b',
    'synth-c',
  ].entries()) {
    const prefix = id.replace('-', '-layer-')
    p = edit(p, prefix + '-enable')
    p = edit(p, prefix + '-level', 22 + i)
    expect(p.target).toBe([0, 1, 2, 2, 3, 4, 5][i])
    p = edit(p, 'effects-mod-1-rate', 22 + i)
  }
  const second = sceneFlags(p)
  p = edit(p, 'program-layer-scene')
  expect(sceneFlags(p)).toEqual(first)
  expect(p.organ.parts[1].level).toBe(25)
  expect(p.synth.parts[2].level).toBe(28)
  expect(buses.map((i) => settings(p, i, 'mod1').rate)).toEqual([22, 23, 25, 26, 27, 28])
  expect(sceneFlags(edit(p, 'program-layer-scene'))).toEqual(second)
  p = edit(p, 'effects-layer-focus-synth', -1, true)
  expect(settings(p, 3, 'mod1')).toBe(settings(p, 5, 'mod1'))
  p = edit(p, 'effects-reverb-global')
  for (const i of buses) expect(settings(p, i, 'reverb')).toBe(p.common.reverb)
})
it('binds the full morph inventory, opposing endpoints, per-source and individual clear, without moving the base', () => {
  const bank = new Bank()
  const ids = controls.filter((c) => destination(bank.patch, c.id)).map((c) => c.id)
  expect(ids).toHaveLength(7 + 9 + 1 + 6 + 9)
  bank.change('program-morph-assign-wheel')
  for (const id of ids) bank.change(id, 0)
  bank.change('synth-filter-frequency', 100)
  bank.change('program-morph-assign-wheel')
  expect(bank.patch.morphs).toHaveLength(ids.length)
  bank.change('performance-modulation-wheel', 50)
  const a = effective(bank.patch)
  expect(a.parts[0].level).toBe(48)
  expect(a.organ.parts[0].bars[0]).toBe(4)
  expect(a.speed).toBe(0.5)
  expect(a.synth.parts[0].freq).toBe(85)
  expect(a.parts[0].fx.delay.mix).toBe(16.5)
  expect(bank.patch.parts[0].level).toBe(96)
  bank.change('program-morph-assign-wheel')
  bank.change('piano-layer-a-level', 96)
  bank.change('program-morph-assign-wheel')
  expect(bank.patch.morphs).toHaveLength(ids.length - 1)
  bank.change('program-morph-assign-control-pedal')
  bank.change('piano-layer-a-level', 10)
  bank.change('exit')
  bank.change('program-morph-assign-wheel', -1, true)
  expect(bank.patch.morphs).toEqual([{ source: 'pedal', key: 'piano.0.level', end: 10 }])
  bank.change('performance-control-pedal', 100)
  expect(effective(bank.patch).parts[0].level).toBe(10)
})
it('keeps a closed inventory of spec-excluded controls and dispatches every registered hardware action', () => {
  const bank = new Bank()
  const fields = bindings(bank.patch)
  expect(controls.filter((c) => !fields[c.id]).map((c) => c.id)).toEqual([
    'organ-preset',
    'program-morph-assign-aftertouch',
    'program-organ-preset-library',
    'program-piano-preset-library',
    'program-synth-preset-library',
    'program-section-edit',
    'program-monitor-copy',
    'effects-delay-effects-variation',
  ])
  for (const c of controls) {
    const field = fields[c.id]
    expect(!!field, c.id).toBe(!unsupported.has(c.id))
    if (!field) continue
    const current = new Bank()
    const before = JSON.stringify(current.patch)
    current.change(c.id, field.slider ? (field.value > 50 ? 10 : 91) : -1)
    expect(JSON.stringify(current.patch), c.id).not.toBe(before)
  }
})

it('holds or double-taps to latch a hardware source, then edits only the chosen effect owner', () => {
  let now = 0
  const bank = new Bank(undefined, () => now)
  bank.change('program-morph-assign-wheel', -3)
  expect(bank.patch.assign).toBe('wheel')
  bank.change('effects-delay-mix', 95)
  bank.change('morph-release')
  expect(bank.patch.assign).toBe('')
  now = 300
  bank.change('program-morph-assign-wheel', -3)
  bank.change('morph-release')
  expect(bank.patch.assign).toBe('wheel')
  bank.change('synth-layer-c-focus')
  bank.change('effects-delay-mix', 0)
  bank.change('effects-reverb-global')
  bank.change('effects-reverb-mix', 90)
  bank.change('exit')
  bank.change('performance-modulation-wheel', 100)
  const p = effective(bank.patch)
  expect(settings(p, 0, 'delay').mix).toBe(95)
  expect(settings(p, 5, 'delay').mix).toBe(0)
  expect(settings(p, 3, 'delay').mix).toBe(33)
  for (const bus of buses) expect(settings(p, bus, 'reverb').mix).toBe(90)
  bank.change('program-morph-assign-wheel', -3, true)
  expect(bank.patch.morphs).toHaveLength(0)
})

it('uses shifted hardware gestures for the four-zone keyboard, clock, sound envelopes and mono priority', () => {
  let p = defaults()
  p = edit(p, 'program-split')
  p = edit(p, 'program-point-0', 1)
  p = edit(p, 'program-point-2', 11)
  for (const band of ['piano', 'organ', 'synth']) {
    p = edit(p, band + '-octave-shift-up', -1, true)
    expect(bindings(p)[band + '-layer-a-zone'].text).toBe('2')
    p = edit(p, band + '-octave-shift-up')
    expect(bindings(p)[band + '-octave-shift-up'].text).toBe('12 st')
  }
  p = edit(p, 'synth-arpeggiator-run', -1, true)
  p = edit(p, 'synth-oscillator-pitch-sample', -1, true)
  p = edit(p, 'synth-voice-mono-legato', -1, true)
  p = edit(p, 'synth-filter-envelope', -1, true)
  p = edit(p, 'synth-amp-envelope')
  p = edit(p, 'synth-oscillator-category', 100)
  expect(p.kbSync).toBe(true)
  expect(p.synth.parts[0]).toMatchObject({
    pitchEnv: true,
    priority: 1,
    filterEnv: { velocity: 1 },
    ampEnv: { decay: 100 },
  })
})
