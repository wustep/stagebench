import { readFileSync } from 'node:fs'
import { cleanup, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { KEYS } from '../src/hardware/keys'
import { CHASSIS } from '../src/hardware/types'
import { mountApp } from './render'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const css = readFileSync('src/styles.css', 'utf8')

describe('chassis regression', () => {
  it('leads with the instrument: no hero, no visible heading, no photo', async () => {
    const { container } = await mountApp()
    const main = container.querySelector('main')!
    expect([...main.children].map((child) => child.className)).toEqual(['sr-only', 'viewport', 'status-bar'])
    expect(container.querySelectorAll('img, picture, image, header')).toHaveLength(0)
    expect(css).not.toMatch(/url\(/)
  })
  it('draws deck, cheeks and keybed on one chassis with no key missing', async () => {
    const { container } = await mountApp()
    const instrument = container.querySelector('#instrument')!
    expect(instrument.querySelectorAll('.chassis')).toHaveLength(1)
    expect(instrument.querySelectorAll('.keybed .key')).toHaveLength(KEYS.length)
    expect(instrument.contains(container.querySelector('#control-deck'))).toBe(true)
  })
  it.each([['desktop', 1440, 900, 0.93], ['narrow', 390, 844, 0.96]])('fits the whole chassis at %s size', async (_name, width, height, share) => {
    // jsdom has no layout, so evaluate the width rule from the stylesheet and check the scale it produces.
    expect(css).toContain('.viewport { width: min(93vw, calc((100vh - 170px) * 3.095)); }')
    expect(css).toContain("{ width: 96vw; }")
    const box = width > 700 ? Math.min(0.93 * width, (height - 170) * 3.095) : 0.96 * width
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(box)
    const { container } = await mountApp()
    const scale = Number(container.querySelector<HTMLElement>('.stage')!.style.getPropertyValue('--scale'))
    expect((scale * CHASSIS.width) / width).toBeCloseTo(share, 2)
    expect(scale * CHASSIS.width).toBeLessThanOrEqual(width)
    expect(scale * CHASSIS.height).toBeLessThan(height - 150)
  })
  it('zooms to a section and back without duplicating controls', async () => {
    const { container, getByRole } = await mountApp()
    const before = container.querySelectorAll('[data-control]').length
    fireEvent.click(getByRole('button', { name: 'Organ' }))
    expect(container.querySelector('.viewport')).toHaveAttribute('data-view', 'organ')
    expect(container.querySelectorAll('[data-control]')).toHaveLength(before)
    fireEvent.click(getByRole('button', { name: 'Whole' }))
    expect(container.querySelector('.viewport')).toHaveAttribute('data-view', 'fit')
  })
})
