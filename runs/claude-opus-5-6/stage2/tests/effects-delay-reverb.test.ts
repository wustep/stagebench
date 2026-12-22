// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { PanelStore } from '../src/hardware/panelState'
import { DELAY_FILTERS, REVERB_TONES, REVERB_TYPES } from '../src/state/sound'
import { HIT, bandDb, burst, db, difference, envelope, largestStep, partials, render, set, signalSource, type Rendering, type Step } from './rig'

const click = signalSource(burst())
const having = (settings: Record<string, number>, more?: (panel: PanelStore) => void) => (panel: PanelStore) => {
  for (const [id, value] of Object.entries(settings)) panel.set(`effects.${id}`, value)
  more?.(panel)
}
/** Taps the delay to an exact time before playing. */
const tapped = (ms: number): Step[] => [0, 1, 2].map((tap): Step => [0.05 + (tap * ms) / 1000, ({ panel }) => panel.press('effects.delay-tap')])
const DRY = { 'delay-on': 1, 'delay-mix': 5, 'delay-feedback': 7, 'delay-filter': 0 }
const start = 1
/** One burst a second in, with the delay tapped to 300 ms before it. */
const echo = (settings: Record<string, number> = {}, more?: (panel: PanelStore) => void, seconds = 3) =>
  render(click, seconds, [...tapped(300), [start, ({ notes }) => notes.noteOn('t', 60, 127)]], having({ ...DRY, ...settings }, more))
const repeat = (signal: Float32Array, n: number) => db(signal, start + n * 0.3 - 0.01, start + n * 0.3 + 0.06)

describe('Delay', () => {
  it('repeats at the tapped time, each repeat weaker, and is silent in between', async () => {
    const { mono } = await echo()
    for (const n of [1, 2, 3, 4]) {
      expect(repeat(mono, n), `repeat ${n}`).toBeLessThan(repeat(mono, n - 1) - (n === 1 ? -1 : 2))
      expect(repeat(mono, n), `repeat ${n}`).toBeGreaterThan(-60)
      expect(db(mono, start + n * 0.3 - 0.15, start + n * 0.3 - 0.03), `gap ${n}`).toBeLessThan(repeat(mono, n) - 25)
    }
  })
  it('sets the number of repeats with Feedback, and never builds up', async () => {
    const [one, many] = await Promise.all([echo({ 'delay-feedback': 0 }), echo({ 'delay-feedback': 10 }, undefined, 6)])
    expect(repeat(one.mono, 1)).toBeGreaterThan(-45)
    expect(repeat(one.mono, 2)).toBeLessThan(-90)
    expect(repeat(many.mono, 10)).toBeGreaterThan(repeat(many.mono, 1) - 12)
    expect(repeat(many.mono, 15)).toBeLessThan(repeat(many.mono, 10))
  })
  it('goes from only dry to only wet', async () => {
    const [bypassed, dry, wet] = await Promise.all([echo({ 'delay-on': 0 }), echo({ 'delay-mix': 0 }), echo({ 'delay-mix': 10 })])
    expect(difference(bypassed.mono, dry.mono)).toBeLessThan(-80)
    expect(repeat(wet.mono, 0)).toBeLessThan(-90)
    expect(repeat(wet.mono, 1)).toBeGreaterThan(-45)
  })
  it('filters inside the feedback loop: every repeat passes once more, the dry note never', async () => {
    const [off, lp, hp, bp] = await Promise.all(DELAY_FILTERS.map((_, index) => echo({ 'delay-filter': index })))
    const band = ({ mono }: Rendering, n: number, low: number, high: number) => bandDb(mono, low, high, start + n * 0.3 - 0.01, start + n * 0.3 + 0.06) - repeat(mono, n)
    const highs = (r: Rendering | undefined, n: number) => band(r!, n, 3000, 9000)
    const lows = (r: Rendering | undefined, n: number) => band(r!, n, 60, 250)
    for (const n of [1, 2, 3]) {
      expect(highs(lp, n), `LP ${n}`).toBeLessThan(highs(lp, n - 1) - 2.5)
      expect(lows(hp, n), `HP ${n}`).toBeLessThan(lows(hp, n - 1) - 2.5)
      expect(highs(off, n), `off ${n}`).toBeCloseTo(highs(off, 0), 0)
    }
    expect(highs(bp, 3)).toBeLessThan(highs(bp, 0) - 5)
    expect(lows(bp, 3)).toBeLessThan(lows(bp, 0) - 5)
    for (const filtered of [lp, hp, bp]) expect(difference(off!.mono, filtered!.mono, start, start + 0.05)).toBeLessThan(-60)
  })
  it('ping pong sends the repeats left and right in turn', async () => {
    const { left, right } = await echo({}, (panel) => panel.press('effects.delay-filter', { shift: true }))
    for (const n of [1, 2, 3, 4]) {
      const lead = repeat(left, n) - repeat(right, n)
      expect(n % 2 ? lead : -lead, `repeat ${n}`).toBeGreaterThan(20)
    }
    expect(repeat(left, 0)).toBeCloseTo(repeat(right, 0), 0)
  })
  it('changes time and filter while sounding without a click', async () => {
    const tone = signalSource(partials())
    const steps: Step[] = [[0, HIT[0]![1]], [0.8, set('effects.delay-tempo', 7)], [1.1, set('effects.delay-filter', 1)], [1.4, set('effects.delay-tempo', 3)]]
    const [still, moved] = await Promise.all([HIT, steps].map((each) => render(tone, 2, each, having({ ...DRY, 'delay-tempo': 5 }))))
    expect(largestStep(moved!.mono, 0.7, 2)).toBeLessThan(largestStep(still!.mono, 0.7, 2) * 1.35)
  })
})

describe('Reverb', () => {
  const space = (type: number, more: Record<string, number> = {}, seconds = 4) => render(click, seconds, HIT, having({ 'reverb-on': 1, 'reverb-type': type, 'reverb-mix': 6, ...more }))
  /** Seconds until the tail is 40 dB below its loudest. */
  const length = (signal: Float32Array) => {
    const levels = envelope(signal, 0.05, 0.05)
    const top = Math.max(...levels)
    return levels.findLastIndex((level) => level > top - 40) * 0.05
  }
  it('has six different spaces, the rooms growing from Booth to Cathedral', async () => {
    const heard = await Promise.all(REVERB_TYPES.map((_, index) => space(index)))
    heard.forEach((a, i) => heard.slice(i + 1).forEach((b, j) => {
      expect(difference(a.mono, b.mono, 0.05, 1), `${REVERB_TYPES[i]} and ${REVERB_TYPES[i + 1 + j]}`).toBeGreaterThan(-10)
    }))
    const rooms = heard.slice(1).map(({ mono }) => length(mono))
    rooms.slice(1).forEach((seconds, i) => expect(seconds, REVERB_TYPES[i + 2]).toBeGreaterThan(rooms[i]! * 1.3))
    expect(length(heard[0]!.mono)).toBeGreaterThan(0.3)
  })
  it('turns mono into a wide space', async () => {
    const { left, right } = await space(4)
    expect(difference(left, right, 0.2, 1)).toBeGreaterThan(-3)
  })
  it('goes from only dry to only wet', async () => {
    const plain = await render(click, 4, HIT)
    const [dry, wet, some] = await Promise.all([0, 10, 3].map((mix) => space(4, { 'reverb-mix': mix })))
    expect(difference(plain.mono, dry!.mono)).toBeLessThan(-80)
    // Fully wet, the burst itself is gone and only the first faint reflections are left.
    expect(db(wet!.mono, 0, 0.03)).toBeLessThan(db(plain.mono, 0, 0.03) - 8)
    expect(db(some!.mono, 0.3, 1)).toBeLessThan(db(wet!.mono, 0.3, 1) - 4)
  })
  it('makes only the wet signal darker or brighter with every type', async () => {
    await Promise.all(REVERB_TYPES.map(async (name, type) => {
      const [neutral, bright, dark] = await Promise.all(REVERB_TONES.map((_, tone) => space(type, { 'reverb-tone': tone, 'reverb-mix': 10 }, 1.5)))
      const highs = (r: Rendering | undefined) => bandDb(r!.mono, 2000, 8000, 0.03, 0.5) - bandDb(r!.mono, 80, 600, 0.03, 0.5)
      expect(highs(bright), name).toBeGreaterThan(highs(neutral) + 3)
      expect(highs(dark), name).toBeLessThan(highs(neutral) - 3)
    }))
    const [bright, dark] = await Promise.all([1, 2].map((tone) => space(4, { 'reverb-tone': tone, 'reverb-mix': 0 }, 1)))
    expect(difference(bright!.mono, dark!.mono)).toBeLessThan(-80)
  })
})
