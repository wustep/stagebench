// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { PanelStore } from '../src/hardware/panelState'
import { AMP_TYPES, type AmpType } from '../src/state/sound'
import { HIT, bandDb, db, difference, envelope, off, on, partials, render, set, signalSource, sine, toneDb, type Rendering } from './rig'

const tone = signalSource(partials())
const FLAT = { 'eq-on': 1, 'amp-drive': 0, 'eq-bass': 0, 'eq-mid': 0, 'eq-treble': 0, 'eq-frequency': 5 }
const having = (settings: Record<string, number>) => (panel: PanelStore) => { for (const [id, value] of Object.entries(settings)) panel.set(id.includes('.') ? id : `effects.${id}`, value) }
const amp = (type: AmpType, settings: Record<string, number> = {}, source = tone, seconds = 1) =>
  render(source, seconds, HIT, having({ ...FLAT, 'amp-type': AMP_TYPES.indexOf(type), ...settings }))
const spread = (levels: number[]) => Math.max(...levels) - Math.min(...levels)

describe('Amp Sim / EQ', () => {
  it('gives every type a sound of its own', async () => {
    const heard = [await render(tone, 1, HIT), ...await Promise.all(AMP_TYPES.map((type) => amp(type, { 'amp-drive': 4 })))]
    const names = ['dry', ...AMP_TYPES]
    heard.forEach((a, i) => heard.slice(i + 1).forEach((b, j) => {
      expect(difference(a.mono, b.mono, 0.1), `${names[i]} and ${names[i + 1 + j]}`).toBeGreaterThan(-12)
    }))
  })
  it('is transparent with everything at zero and no amplifier', async () => {
    const dry = await render(tone, 1, HIT)
    expect(difference(dry.mono, (await amp('EQ only')).mono, 0.15)).toBeLessThan(-15)
  })
  it('adds harmonics with Drive in every type', async () => {
    const pure = signalSource(sine(500, 0.2))
    await Promise.all(AMP_TYPES.map(async (type) => {
      const dirt = async (drive: number) => {
        const { mono } = await amp(type, { 'amp-drive': drive, 'performance.rotary-stop-mode': 1, 'performance.rotary-drive': 0, 'eq-frequency': type === 'LP24 Filter' ? 8 : 1 }, pure)
        return Math.max(...[2, 3, 5].map((n) => toneDb(mono, 500 * n, 0.2, 0.9))) - toneDb(mono, 500, 0.2, 0.9)
      }
      expect(await dirt(9), type).toBeGreaterThan((await dirt(0)) + 6)
    }))
  })
  it('boosts and cuts each band where it says', async () => {
    const flat = (await amp('EQ only')).mono
    const change = async (settings: Record<string, number>, low: number, high: number) => bandDb((await amp('EQ only', settings)).mono, low, high, 0.2, 0.9) - bandDb(flat, low, high, 0.2, 0.9)
    expect(await change({ 'eq-bass': 15 }, 50, 130)).toBeGreaterThan(5)
    expect(await change({ 'eq-bass': -15 }, 50, 130)).toBeLessThan(-4)
    expect(await change({ 'eq-treble': 15 }, 5000, 9000)).toBeGreaterThan(8)
    expect(await change({ 'eq-treble': -15 }, 5000, 9000)).toBeLessThan(-8)
    // Mid follows its frequency knob.
    const [low, high] = await Promise.all([2, 8].map(async (freq) => (await amp('EQ only', { 'eq-mid': 15, 'eq-frequency': freq })).mono))
    expect(toneDb(low!, 440, 0.2, 0.9)).toBeGreaterThan(toneDb(high!, 440, 0.2, 0.9) + 8)
    expect(toneDb(high!, 7040, 0.2, 0.9)).toBeGreaterThan(toneDb(low!, 7040, 0.2, 0.9) + 8)
  })
  it('turns into 24 dB per octave filters whose cutoff and resonance are the Mid knobs', async () => {
    // Knob at 4 is 1 kHz: an octave past the cutoff, against two octaves past it.
    const at = (mono: Float32Array, hz: number) => toneDb(mono, hz, 0.2, 0.9)
    const swept = signalSource((t) => [250, 500, 1000, 2000, 4000].reduce((sum, hz) => sum + sine(hz, 0.04)(t), 0))
    const knob = { 'eq-frequency': 5, 'eq-mid': -15 }
    const [plain, lp, hp, resonant] = await Promise.all([amp('EQ only', {}, swept), amp('LP24 Filter', knob, swept), amp('HP24 Filter', knob, swept), amp('LP24 Filter', { ...knob, 'eq-mid': 15 }, swept)])
    const response = (r: Rendering, hz: number) => at(r.mono, hz) - at(plain.mono, hz)
    expect(response(lp, 2000) - response(lp, 4000)).toBeGreaterThan(18)
    expect(response(hp, 500) - response(hp, 250)).toBeGreaterThan(18)
    expect(Math.abs(response(lp, 250))).toBeLessThan(3)
    expect(response(resonant, 1000) - response(resonant, 250)).toBeGreaterThan(response(lp, 1000) - response(lp, 250) + 8)
  })
})

describe('Compressor', () => {
  const squash = (settings: Record<string, number>) => having({ 'comp-on': 1, ...settings })
  it('brings loud and soft closer together, more with Amount', async () => {
    const range = async (setup?: (panel: PanelStore) => void) => {
      const [soft, loud] = await Promise.all([30, 127].map((velocity) => render(tone, 1, [[0, on(60, velocity)]], setup)))
      return db(loud!.mono, 0.3) - db(soft!.mono, 0.3)
    }
    const [none, some, much] = [await range(), await range(squash({ 'comp-amount': 3 })), await range(squash({ 'comp-amount': 9 }))]
    expect(some).toBeLessThan(none - 1.5)
    expect(much).toBeLessThan(some - 3)
  })
  it('recovers sooner in fast mode', async () => {
    const loudThenSoft = (fast: boolean) => render(tone, 1.4, [[0, on(60, 127)], [0.5, off(60)], [0.62, on(62, 40)]], (panel) => {
      squash({ 'comp-amount': 9 })(panel)
      if (fast) panel.set('effects.comp-amount', 10, { shift: true })
    })
    const [slow, fast] = await Promise.all([loudThenSoft(false), loudThenSoft(true)])
    expect(fast.stage.panel.get('lamp.comp-fast')).toBe(1)
    expect(db(fast.mono, 0.65, 0.75)).toBeGreaterThan(db(slow.mono, 0.65, 0.75) + 1.5)
  })
})

describe('Rotary speaker', () => {
  const rotary = (settings: Record<string, number> = {}, steps = HIT, seconds = 3) => render(tone, seconds, steps, having({ ...FLAT, 'amp-type': AMP_TYPES.indexOf('To Rotary'), ...settings }))
  const balance = ({ left, right }: Rendering, from: number, to: number) => envelope(left, 0.02, from, to).map((level, i) => level - envelope(right, 0.02, from, to)[i]!)
  const turns = (levels: number[]) => levels.filter((level, i) => i > 0 && level >= 0 && levels[i - 1]! < 0).length
  it('is heard only through To Rotary, and turns slow, fast or not at all', async () => {
    const [slow, fast, stopped] = await Promise.all([rotary(), rotary({ 'performance.rotary-speed': 1 }), rotary({ 'performance.rotary-stop-mode': 1 })])
    expect(turns(balance(fast, 1, 3))).toBeGreaterThan(turns(balance(slow, 1, 3)) + 6)
    expect(spread(balance(stopped, 1, 3))).toBeLessThan(spread(balance(slow, 1, 3)) / 2)
    const [a, b] = await Promise.all([0, 1].map((speed) => render(tone, 1, HIT, having({ 'performance.rotary-speed': speed, 'performance.rotary-drive': 9 * speed }))))
    expect(difference(a!.mono, b!.mono)).toBeLessThan(-80)
  })
  it('takes time to change speed', async () => {
    const { left, right } = await rotary({}, [...HIT, [1, set('performance.rotary-speed', 1)]], 4)
    const rate = (from: number, to: number) => turns(balance({ left, right } as Rendering, from, to)) / (to - from)
    expect(rate(3, 4)).toBeGreaterThan(rate(1, 1.5) + 1)
  })
  it('distorts with its own drive', async () => {
    const [clean, dirty] = await Promise.all([0, 9].map((drive) => rotary({ 'performance.rotary-drive': drive, 'performance.rotary-stop-mode': 1 }, HIT, 1)))
    expect(difference(clean!.mono, dirty!.mono, 0.2)).toBeGreaterThan(-10)
  })
})
