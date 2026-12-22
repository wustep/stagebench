// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SoundEngine } from '../src/audio/soundEngine'
import type { Clock } from '../src/audio/graph'
import { createPanelStore, type PanelStore } from '../src/hardware/panelState'
import { AMP_TYPES, MOD1_TYPES, MOD2_TYPES, REVERB_TYPES } from '../src/state/sound'
import { FakeContext } from './fakes'
import { HIT, burst, db, difference, envelope, largestStep, off, on, partials, render, signalSource, type Stage, type Step } from './rig'

const tone = signalSource(partials())
const click = signalSource(burst())
const fx = (settings: Record<string, number>) => (panel: PanelStore) => { for (const [id, value] of Object.entries(settings)) panel.set(id.includes('.') ? id : `effects.${id}`, value) }
const UNITS = ['mod1', 'mod2', 'delay', 'eq', 'comp', 'reverb'] as const
/** Strong settings everywhere; the units still have to be switched on. */
const STRONG = {
  'mod1-type': MOD1_TYPES.indexOf('Tremolo'), 'mod1-amount': 9, 'mod2-type': MOD2_TYPES.indexOf('Flanger'), 'mod2-amount': 9, 'delay-mix': 5, 'delay-feedback': 8,
  'amp-type': AMP_TYPES.indexOf('To Rotary'), 'amp-drive': 8, 'eq-mid': 12, 'comp-amount': 8, 'reverb-mix': 6,
}
const ALL_ON = { ...STRONG, ...Object.fromEntries(UNITS.map((unit) => [`${unit}-on`, 1])) }
const onlyB = (panel: PanelStore) => { panel.press('piano.layer-b-on'); panel.set('piano.layer-b-level', 10); panel.press('piano.layer-a-on', { hold: true }); panel.press('effects.focus-piano'); if (panel.sound().fx.focus !== 'pianoA') panel.press('effects.focus-piano') }

describe('bypass', () => {
  it('is exact for every unit, whatever its settings', async () => {
    const dry = await render(tone, 1, HIT)
    const idle = await render(tone, 1, HIT, fx(STRONG))
    expect(difference(dry.left, idle.left)).toBeLessThan(-80)
    await Promise.all(UNITS.map(async (unit) => {
      const wet = await render(tone, 1, HIT, fx({ ...STRONG, [`${unit}-on`]: 1 }))
      expect(difference(dry.left, wet.left, 0.1), unit).toBeGreaterThan(-15)
    }))
  })
  it('takes every unit and the rotary out at once with the section button, and brings them back', async () => {
    const dry = await render(tone, 1, HIT)
    const [bypassed, engaged] = await Promise.all([render(tone, 1, HIT, fx({ ...ALL_ON, 'section-on': 0 })), render(tone, 1, HIT, fx(ALL_ON))])
    expect(difference(dry.left, bypassed.left)).toBeLessThan(-80)
    expect(difference(dry.left, engaged.left)).toBeGreaterThan(-6)
    expect(bypassed.stage.engine.audit().A.processors).toBe(0)
    expect(engaged.stage.engine.audit().A.processors).toBe(7)
  })
  it('switches units on and off under a sounding note without a click', async () => {
    const steady = largestStep((await render(tone, 1, HIT)).mono, 0.1, 1)
    await Promise.all(['mod1', 'mod2', 'delay', 'comp', 'reverb'].map(async (unit) => {
      const press = ({ panel }: Stage) => panel.press(`effects.${unit}-on`)
      const { mono, stage, settle } = await render(tone, 1, [...HIT, [0.3, press], [0.6, press]])
      // More is allowed for a unit that is louder; a click would be far above it.
      expect(largestStep(mono, 0.28, 1), unit).toBeLessThan(steady * 2.2)
      settle()
      expect(stage.engine.audit().A.processors, unit).toBe(0)
    }))
  })
})

describe('signal order', () => {
  it('has the delay in front of the amplifier: overdrive evens out the repeats', async () => {
    const drop = async (drive: number) => {
      const { mono } = await render(click, 1.6, HIT, fx({ 'delay-on': 1, 'delay-mix': 5, 'delay-feedback': 4, 'delay-filter': 0, 'delay-tempo': 3.5, 'eq-on': 1, 'amp-type': 0, 'amp-drive': drive, 'eq-bass': 0, 'eq-mid': 0, 'eq-treble': 0 }))
      const peaks = envelope(mono, 0.04)
      const gap = Math.round((1500 * (20 / 1500) ** 0.35) / 40)
      const near = (at: number) => Math.max(...peaks.slice(at, at + 3))
      return near(gap - 1) - near(2 * gap - 1)
    }
    expect(await drop(10)).toBeLessThan((await drop(0)) - 3)
  })
  it('has the compressor in front of the reverb: the tail is not pumped up', async () => {
    const tail = async (comp: number) => {
      const { mono } = await render(click, 3, HIT, fx({ 'reverb-on': 1, 'reverb-type': REVERB_TYPES.indexOf('Hall'), 'reverb-mix': 10, 'comp-on': comp, 'comp-amount': 9 }))
      return db(mono, 0.4, 0.6) - db(mono, 1.8, 2)
    }
    expect(await tail(1)).toBeCloseTo(await tail(0), 0)
  })
  it('has the reverb in front of the rotary: its wide tail comes out of one cabinet', async () => {
    const width = async (type: string) => {
      const { left, right } = await render(click, 1.5, HIT, fx({ 'reverb-on': 1, 'reverb-mix': 10, 'eq-on': 1, 'amp-type': AMP_TYPES.indexOf(type as 'Twin'), 'amp-drive': 0, 'performance.rotary-stop-mode': 1, 'performance.rotary-drive': 0 }))
      return difference(left, right, 0.4, 1.2)
    }
    const [through, without] = await Promise.all([width('To Rotary'), width('EQ only')])
    expect(without).toBeGreaterThan(0)
    expect(through).toBeLessThan(without - 3)
  })
  it('has the layer fader and the master behind everything: nothing gets past either', async () => {
    const play: Step[] = [...HIT, [0.5, off(60)]]
    const setups: Array<Record<string, number>> = [{ 'piano.layer-a-level': 0 }, { 'performance.master-level': 0 }]
    for (const silent of setups) expect((await render(tone, 1.5, play, fx({ ...ALL_ON, ...silent }))).peak).toBe(0)
    const closed = await render(tone, 2, [...play, [0.8, ({ panel }) => panel.set('piano.layer-a-level', 0)]], fx(ALL_ON))
    expect(db(closed.mono, 0.6, 0.75)).toBeGreaterThan(-60)
    expect(db(closed.mono, 1.2, 2)).toBeLessThan(-90)
    const both = await render(tone, 1, play, (panel) => { panel.press('piano.layer-b-on'); fx({ ...ALL_ON, 'performance.master-level': 0 })(panel) })
    expect(both.peak).toBe(0)
  })
  it('keeps the output under full scale with every effect at full strength on both layers', async () => {
    const chord = [36, 48, 52, 55, 60, 64, 67, 72].map((midi): Step => [0, on(midi, 127)])
    const { peak } = await render(tone, 1.5, chord, (panel) => {
      panel.press('piano.layer-b-on')
      panel.set('piano.layer-b-level', 10)
      panel.press('effects.focus-piano', { shift: true })
      fx({ ...ALL_ON, 'amp-drive': 10, 'eq-bass': 15, 'eq-treble': 15, 'delay-feedback': 10, 'delay-mix': 5 })(panel)
    })
    expect(peak).toBeGreaterThan(0.5)
    expect(peak).toBeLessThanOrEqual(1)
  })
})

describe('focus, group and global', () => {
  const heardOnB = (press?: (panel: PanelStore) => void) => render(tone, 1, HIT, (panel) => { onlyB(panel); press?.(panel) })
  it('sends an edit to the focused layer only', async () => {
    const plain = await heardOnB()
    expect(plain.stage.panel.sound().fx.focus).toBe('pianoA')
    const editedA = await heardOnB(fx({ 'reverb-on': 1, 'mod1-on': 1 }))
    expect(difference(plain.left, editedA.left)).toBeLessThan(-80)
    const editedB = await heardOnB((panel) => { panel.press('effects.focus-piano'); fx({ 'reverb-on': 1 })(panel) })
    expect(difference(plain.left, editedB.left)).toBeGreaterThan(-15)
  })
  it('reaches both piano layers in group mode', async () => {
    const [plain, grouped] = await Promise.all([heardOnB(), heardOnB((panel) => { panel.press('effects.focus-piano', { hold: true }); fx({ 'mod1-on': 1, 'mod1-amount': 9 })(panel) })])
    expect(difference(plain.left, grouped.left, 0.1)).toBeGreaterThan(-15)
  })
  it('carries delay, compressor and reverb to every layer in global mode', async () => {
    const plain = await heardOnB()
    await Promise.all((['delay', 'comp', 'reverb'] as const).map(async (unit) => {
      const spread = await heardOnB((panel) => { panel.press(`effects.${unit}-on`, { hold: true }); fx({ ...STRONG, [`${unit}-on`]: 1 })(panel) })
      expect(difference(plain.left, spread.left, 0.1), unit).toBeGreaterThan(-15)
    }))
  })
  it('gives both layers one rotary: its speed is shared', async () => {
    const speeds = await render(tone, 0.3, HIT, (panel) => {
      panel.press('piano.layer-b-on')
      panel.press('effects.focus-piano', { shift: true })
      fx({ 'eq-on': 1, 'amp-type': AMP_TYPES.indexOf('To Rotary') })(panel)
    })
    expect(speeds.stage.panel.get('lamp.rotary')).toBe(1)
    expect([speeds.stage.engine.audit().A.processors, speeds.stage.engine.audit().B.processors]).toEqual([2, 2])
  })
})

describe('one graph', () => {
  const build = () => {
    const context = new FakeContext()
    const timers = new Set<() => void>()
    const clock: Clock = { now: () => context.currentTime, later: (_, task) => { timers.add(task); return () => void timers.delete(task) } }
    const panel = createPanelStore()
    const sample = { root: 60, layer: 'x', file: 'x', seconds: 5, gainDb: 0, tuneCents: 0, buffer: { duration: 5 } as AudioBuffer }
    const engine = new SoundEngine(context as unknown as AudioContext, { pick: () => sample }, { clock, state: panel.sound() })
    panel.subscribe(() => engine.apply(panel.sound()))
    const settle = () => { for (const task of timers) { timers.delete(task); task() } }
    return { context, timers, panel, engine, settle }
  }
  it('meets in one limiter in front of one destination', () => {
    const { context, panel } = build()
    fx(ALL_ON)(panel)
    const last = context.nodes.filter((node) => node.outputs.has(context.destination))
    expect(last.map(({ kind }) => kind)).toEqual(['shaper'])
    // One gain reduces the level into the limiter, and only the master feeds that.
    const [headroom] = context.nodes.filter((node) => node.outputs.has(last[0]!))
    expect(context.nodes.filter((node) => node.outputs.has(headroom!))).toHaveLength(1)
  })
  it('returns to the standing graph after every unit and type has been used, with no timers left', () => {
    const { context, timers, panel, settle, engine } = build()
    const standing = context.connected()
    const running = () => context.sources().filter((node) => node.stopAt === Infinity).length
    for (const unit of UNITS) panel.press(`effects.${unit}-on`)
    for (const [id, count] of [['mod1-type', 6], ['mod2-type', 6], ['amp-type', 7], ['reverb-type', 6]] as const) for (let i = 0; i < count; i++) panel.press(`effects.${id}`)
    expect(context.connected()).toBeGreaterThan(standing)
    for (const unit of UNITS) panel.press(`effects.${unit}-on`)
    settle()
    expect(context.connected()).toBe(standing)
    expect(running()).toBe(0)
    expect(timers.size).toBe(0)
    expect(engine.audit()).toEqual({ A: { voices: 0, processors: 0 }, B: { voices: 0, processors: 0 } })
  })
  it('leaves nothing connected, running or scheduled after disposal, even in the middle of things', () => {
    const { context, timers, panel, engine } = build()
    fx(ALL_ON)(panel)
    engine.setPedal('A', true)
    const ended = [60, 64].map((midi) => { let count = 0; engine.player('A').start(midi, 90, () => { count++ }); return () => count })
    panel.press('effects.mod1-type')
    panel.set('effects.delay-tempo', 9)
    engine.dispose()
    expect(context.connected()).toBe(0)
    expect(timers.size).toBe(0)
    expect(ended.map((count) => count())).toEqual([1, 1])
    expect(engine.stats().liveVoices).toBe(0)
  })
})
