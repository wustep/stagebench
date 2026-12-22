// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { PanelStore } from '../src/hardware/panelState'
import { MOD1_TYPES, MOD2_TYPES, mod1Hz, ringHz, type Mod1Type, type Mod2Type } from '../src/state/sound'
import { HIT, bandDb, db, difference, envelope, on, partials, render, signalSource, sine, toneDb } from './rig'

const tone = signalSource(partials())
type Knobs = { rate?: number; amount?: number }
const mod = (unit: 'mod1' | 'mod2', index: number, { rate = 5, amount = 8 }: Knobs = {}) => (panel: PanelStore) => {
  panel.set(`effects.${unit}-on`, 1)
  panel.set(`effects.${unit}-type`, index)
  panel.set(`effects.${unit}-rate`, rate)
  panel.set(`effects.${unit}-amount`, amount)
}
const mod1 = (type: Mod1Type, knobs?: Knobs, source = tone, seconds = 2) => render(source, seconds, HIT, mod('mod1', MOD1_TYPES.indexOf(type), knobs))
const mod2 = (type: Mod2Type, knobs?: Knobs, source = tone, seconds = 2) => render(source, seconds, HIT, mod('mod2', MOD2_TYPES.indexOf(type), knobs))
const spread = (levels: number[]) => Math.max(...levels) - Math.min(...levels)
/** Cycles per second of a level curve, counted at its rising crossings of the middle. */
const cycles = (levels: number[], step: number) => {
  const middle = (Math.max(...levels) + Math.min(...levels)) / 2
  const rising = levels.flatMap((level, i) => (i > 0 && level >= middle && levels[i - 1]! < middle ? [i] : []))
  return (rising.length - 1) / ((rising.at(-1)! - rising[0]!) * step)
}

describe.each([['mod1', MOD1_TYPES], ['mod2', MOD2_TYPES]] as const)('%s', (unit, types) => {
  it('has a sound of its own for every type, unlike the dry signal and unlike each other', async () => {
    const heard = await Promise.all([undefined, ...types.keys()].map((index) => render(tone, 2, HIT, index === undefined ? undefined : mod(unit, index))))
    const names = ['dry', ...types]
    heard.forEach((a, i) => heard.slice(i + 1).forEach((b, j) => {
      // In both channels together, so that a pan counts as well.
      const apart = Math.max(difference(a.left, b.left, 0.1), difference(a.right, b.right, 0.1))
      expect(apart, `${names[i]} and ${names[i + 1 + j]}`).toBeGreaterThan(-12)
    }))
  })
  it('responds to Rate and Amount in every type', async () => {
    await Promise.all(types.map(async (name, index) => {
      const [base, faster, less] = await Promise.all([{ rate: 4, amount: 8 }, { rate: 7, amount: 8 }, { rate: 4, amount: 2 }].map((knobs) => render(tone, 2, HIT, mod(unit, index, knobs))))
      expect(difference(base!.left, faster!.left, 0.1), `${name} rate`).toBeGreaterThan(-20)
      expect(difference(base!.left, less!.left, 0.1), `${name} amount`).toBeGreaterThan(-20)
    }))
  })
})

describe('Mod 1', () => {
  it('leaves the signal alone at zero amount', async () => {
    const dry = await render(tone, 1, HIT)
    await Promise.all(MOD1_TYPES.map(async (type) => {
      expect(difference(dry.left, (await mod1(type, { amount: 0 }, tone, 1)).left, 0.15), type).toBeLessThan(-50)
    }))
  })
  it('A-Pan swings between the sides at the set rate, without losing power', async () => {
    const { left, right } = await mod1('A-Pan', { rate: 5, amount: 10 }, tone, 3)
    const [l, r] = [envelope(left, 0.02, 0.2), envelope(right, 0.02, 0.2)]
    const balance = l.map((level, i) => level - r[i]!)
    expect(Math.max(...balance)).toBeGreaterThan(15)
    expect(Math.min(...balance)).toBeLessThan(-15)
    expect(cycles(balance, 0.02)).toBeCloseTo(mod1Hz(5), 0)
    expect(spread(envelope(left, 0.1, 0.2).map((_, i) => 10 * Math.log10(10 ** (db(left, 0.2 + i * 0.1, 0.3 + i * 0.1) / 10) + 10 ** (db(right, 0.2 + i * 0.1, 0.3 + i * 0.1) / 10))))).toBeLessThan(3.5)
  })
  it('Tremolo dips deeper with Amount and turns with Rate', async () => {
    const at = async (knobs: Knobs) => envelope((await mod1('Tremolo', knobs, tone, 3)).mono, 0.02, 0.2)
    const [deep, shallow, fast] = await Promise.all([at({ rate: 5, amount: 9 }), at({ rate: 5, amount: 3 }), at({ rate: 7, amount: 9 })])
    expect(spread(deep)).toBeGreaterThan(spread(shallow) + 8)
    expect(cycles(deep, 0.02)).toBeCloseTo(mod1Hz(5), 0)
    expect(cycles(fast, 0.02)).toBeCloseTo(mod1Hz(7), 0)
  })
  it('Ring Mod turns a tone into its sum and difference', async () => {
    const [carrier, hz] = [1000, ringHz(5)]
    const { mono } = await mod1('Ring Mod', { rate: 5, amount: 10 }, signalSource(sine(carrier)), 1)
    for (const product of [carrier - hz, carrier + hz]) expect(toneDb(mono, product, 0.2, 0.9)).toBeGreaterThan(toneDb(mono, carrier, 0.2, 0.9) + 25)
  })
  it('A-Wah opens with playing strength', async () => {
    const bright = async (velocity: number) => {
      const { mono } = await render(tone, 0.6, [[0, on(60, velocity)]], mod('mod1', MOD1_TYPES.indexOf('A-Wah'), { rate: 8, amount: 10 }))
      return bandDb(mono, 1200, 5000, 0.2, 0.5) - bandDb(mono, 100, 500, 0.2, 0.5)
    }
    expect(await bright(127)).toBeGreaterThan((await bright(40)) + 6)
  })
  it('Wah sweeps the tone by itself, Pump the level, quickly down and slowly up', async () => {
    const wah = await mod1('Wah', { rate: 5, amount: 10 })
    expect(spread(envelope(wah.mono, 0.05, 0.2).map((_, i) => bandDb(wah.mono, 1500, 6000, 0.2 + i * 0.05, 0.25 + i * 0.05)))).toBeGreaterThan(12)
    const pump = envelope((await mod1('Pump', { rate: 4, amount: 10 }, tone, 3)).mono, 0.02, 0.1)
    expect(spread(pump)).toBeGreaterThan(20)
    const slopes = pump.slice(1).map((level, i) => level - pump[i]!)
    expect(-Math.min(...slopes)).toBeGreaterThan(5)
    expect(slopes.filter((slope) => slope > 0).length).toBeGreaterThan(2 * slopes.filter((slope) => slope < -0.5).length)
  })
  it('follows the clock when synchronized', async () => {
    const heard = await render(tone, 3, HIT, (panel) => {
      mod('mod1', MOD1_TYPES.indexOf('Tremolo'), { rate: 4, amount: 9 })(panel)
      panel.set('effects.mod1-rate', 5, { shift: true })
      panel.set('effects.mod1-rate', 5)
    })
    // 120 BPM: whatever note value is chosen, the rate is a simple fraction of two beats per second.
    expect(heard.stage.panel.describe('effects.mod1-rate')).toBe('1/4 at 120 BPM')
    expect(cycles(envelope(heard.mono, 0.02, 0.2), 0.02)).toBeCloseTo(2, 1)
  })
})

describe('Mod 2', () => {
  it('Flanger and Phaser cut moving notches', async () => {
    for (const type of ['Flanger', 'Phaser'] as const) {
      const { mono } = await mod2(type, { rate: 5, amount: 9 }, tone, 2.5)
      const single = [330, 440, 550, 770].map((hz) => spread(Array.from({ length: 20 }, (_, i) => toneDb(mono, hz, 0.2 + i * 0.1, 0.3 + i * 0.1))))
      expect(Math.max(...single), type).toBeGreaterThan(8)
      expect(spread(envelope(mono, 0.1, 0.2)), type).toBeLessThan(Math.max(...single))
    }
  })
  it('Chorus and Ensemble spread a mono signal across the sides, Ensemble mostly without the dry signal', async () => {
    const [chorus, ensemble] = await Promise.all([mod2('Chorus', { amount: 10 }), mod2('Ensemble', { amount: 10 })])
    for (const { left, right } of [chorus, ensemble]) expect(difference(left, right, 0.2)).toBeGreaterThan(-10)
    expect(difference(chorus.left, ensemble.left, 0.2)).toBeGreaterThan(-3)
  })
  it('Vibe wobbles in pitch, Spin turns around the listener', async () => {
    const pure = signalSource(sine(1000))
    const wobble = async (amount: number) => { const { mono } = await mod2('Vibe', { rate: 6, amount }, pure); return toneDb(mono, 1000, 0.2, 1.9) - db(mono, 0.2, 1.9) }
    expect(await wobble(10)).toBeLessThan((await wobble(0)) - 1)
    const { left, right } = await mod2('Spin', { rate: 6, amount: 10 }, tone, 3)
    const [l, r] = [envelope(left, 0.02, 1), envelope(right, 0.02, 1)]
    expect(spread(l.map((level, i) => level - r[i]!))).toBeGreaterThan(8)
  })
  it('keeps every type within a few dB of the dry level', async () => {
    const dry = db((await render(tone, 1.5, HIT)).left, 0.2)
    await Promise.all(MOD2_TYPES.map(async (type) => expect(Math.abs(db((await mod2(type, { amount: 10 }, tone, 1.5)).left, 0.2) - dry), type).toBeLessThan(6)))
  })
})
