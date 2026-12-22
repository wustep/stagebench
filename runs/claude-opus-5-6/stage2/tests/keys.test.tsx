import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { KEYBED, KEYS } from '../src/hardware/keys'
import { CHASSIS } from '../src/hardware/types'
import { mountApp } from './render'

afterEach(cleanup)

describe('73-key keybed, E to E', () => {
  const whites = KEYS.filter((key) => key.color === 'white')
  const blacks = KEYS.filter((key) => key.color === 'black')

  it('has the exact count, range and colour pattern', () => {
    expect([KEYS.length, whites.length, blacks.length]).toEqual([73, 43, 30])
    expect([KEYS[0]!.name, KEYS.at(-1)!.name]).toEqual(['E1', 'E7'])
    expect(KEYS.map((key) => key.midi)).toEqual(Array.from({ length: 73 }, (_, i) => 28 + i))
    expect(KEYS.slice(0, 13).map((key) => (key.color === 'black' ? 'b' : 'w')).join('')).toBe('wwbwbwbwwbwbw')
  })

  it('tiles white keys edge to edge and centres black keys on their gaps', () => {
    whites.forEach((key, i) => expect(key.x).toBeCloseTo(KEYBED.x + (i * KEYBED.width) / 43, 5))
    for (const black of blacks) {
      const next = KEYS.find((key) => key.midi === black.midi + 1)!
      expect(black.x + black.width / 2).toBeCloseTo(next.x, 5)
      expect(black.height / KEYBED.height).toBeCloseTo(0.61, 5)
    }
  })

  it('stays inside the chassis', () => {
    expect(KEYBED.x).toBeGreaterThan(0)
    expect(KEYBED.x + KEYBED.width).toBeLessThan(CHASSIS.width)
    expect(KEYBED.y + KEYBED.height).toBeLessThan(CHASSIS.height)
  })

  it('renders every key once, and every key plays its own note', async () => {
    const app = await mountApp()
    const rendered = [...app.container.querySelectorAll<HTMLElement>('[data-midi]')]
    expect(rendered.map((key) => Number(key.dataset.midi))).toEqual(KEYS.map((key) => key.midi))
    for (const { midi } of KEYS) {
      app.instrument.notes.noteOn('test', midi, 80)
      expect([...app.instrument.notes.snapshot().held]).toEqual([midi])
      app.instrument.notes.noteOff('test', midi)
    }
    expect(app.context.sources()).toHaveLength(73)
  })
})
