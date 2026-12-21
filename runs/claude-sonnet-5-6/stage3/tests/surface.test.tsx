import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { KEYBED_GEOMETRY, keyAt, KEYS } from '../src/hardware/keybed'
import { CONTROL_BY_ID, CONTROLS, INSTRUMENT, SECTIONS } from '../src/hardware/layout'
import type { Rect } from '../src/hardware/types'
import { byId, renderApp } from './support/renderApp'

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('visual.key-count', () => {
  it('has 73 keys from E1 to E7: 43 white, 30 black', () => {
    expect(KEYS).toHaveLength(73)
    expect(KEYS[0]).toMatchObject({ note: 28, name: 'E1', black: false })
    expect(KEYS.at(-1)).toMatchObject({ note: 100, name: 'E7', black: false })
    expect(KEYS.filter((k) => !k.black)).toHaveLength(43)
    expect(KEYS.filter((k) => k.black)).toHaveLength(30)
  })

  it('repeats the chromatic white/black pattern', () => {
    const pattern = KEYS.slice(0, 12).map((k) => (k.black ? 'b' : 'w'))
    expect(pattern.join('')).toBe('wwbwbwbwwbwb')
    for (const key of KEYS) expect(key.black).toBe([1, 3, 6, 8, 10].includes(key.note % 12))
  })

  it('tiles white keys edge to edge and centres black keys on the joins at 61% length', () => {
    const whites = KEYS.filter((k) => !k.black)
    whites.slice(1).forEach((key, i) => expect(key.x).toBeCloseTo(whites[i]!.x + whites[i]!.w, 6))
    expect(whites.at(-1)!.x + whites.at(-1)!.w).toBeCloseTo(KEYBED_GEOMETRY.right, 6)
    for (const black of KEYS.filter((k) => k.black)) {
      const right = whites.find((w) => w.note === black.note + 1)!
      expect(black.x + black.w / 2).toBeCloseTo(right.x, 6)
      expect(black.h / right.h).toBeCloseTo(0.61, 6)
    }
  })

  it('finds the black key on top of the whites', () => {
    const fSharp = KEYS.find((k) => k.name === 'F#1')!
    expect(keyAt(fSharp.x + fSharp.w / 2, fSharp.y + 10)?.name).toBe('F#1')
    expect(keyAt(fSharp.x + fSharp.w / 2 - 1, fSharp.y + fSharp.h + 10)?.name).toBe('F1')
  })

  it('renders every key', async () => {
    const { container } = await renderApp()
    expect(container.querySelectorAll('[data-note]')).toHaveLength(73)
  })
})

describe('visual.section-layout', () => {
  it('orders six contiguous sections within 1.6 points of the documented widths', () => {
    expect(SECTIONS.map((s) => s.id)).toEqual(['performance', 'organ', 'piano', 'program', 'synth', 'effects'])
    expect(SECTIONS.map((s) => s.specFraction)).toEqual([0.14, 0.2, 0.085, 0.125, 0.25, 0.2])
    for (const [i, section] of SECTIONS.entries()) {
      expect(Math.abs(section.w / INSTRUMENT.width - section.specFraction)).toBeLessThanOrEqual(0.016)
      if (i > 0) expect(section.x).toBe(SECTIONS[i - 1]!.x + SECTIONS[i - 1]!.w)
    }
  })

  it('splits the height 54/46 between deck and keybed', () => {
    expect(INSTRUMENT.deckHeight / INSTRUMENT.height).toBeCloseTo(0.54, 2)
    expect(KEYBED_GEOMETRY.top).toBe(INSTRUMENT.deckHeight)
    expect(INSTRUMENT.width / INSTRUMENT.height).toBeCloseTo(3.0951, 3)
  })

  it('keeps every control inside its own section and on the deck', () => {
    for (const section of SECTIONS) {
      for (const control of section.controls) {
        const centre = control.x + control.w / 2
        expect(centre, control.id).toBeGreaterThan(section.x)
        expect(centre, control.id).toBeLessThan(section.x + section.w)
        expect(control.x, control.id).toBeGreaterThanOrEqual(section.x - 12)
        expect(control.x + control.w, control.id).toBeLessThanOrEqual(section.x + section.w + 12)
        expect(control.y + control.h, control.id).toBeLessThanOrEqual(INSTRUMENT.deckHeight)
      }
    }
  })

  it('renders one continuous chassis behind the sections', async () => {
    const { getAllByTestId, container } = await renderApp()
    expect(getAllByTestId('chassis')).toHaveLength(1)
    expect(container.querySelectorAll('section[data-section]')).toHaveLength(6)
  })
})

describe('visual.control-inventory', () => {
  const ids = (section: string) => CONTROLS.filter((c) => c.section === section).map((c) => c.id)

  it('gives every control a unique stable id and a unique name', () => {
    expect(new Set(CONTROLS.map((c) => c.id)).size).toBe(CONTROLS.length)
    expect(new Set(CONTROLS.map((c) => c.label)).size).toBe(CONTROLS.length)
    for (const c of CONTROLS) expect(c.id).toMatch(/^[a-z0-9-]+$/)
  })

  it('has each section’s landmarks', () => {
    expect(ids('performance')).toEqual(
      expect.arrayContaining(['pitch-stick', 'mod-wheel', 'master-level', 'rotary-drive', 'rotary-speed']),
    )
    expect(CONTROLS.filter((c) => c.kind === 'drawbar' && c.section === 'organ')).toHaveLength(9)
    expect(ids('organ')).toEqual(expect.arrayContaining(['organ-model', 'organ-perc-on']))
    expect(ids('piano')).toEqual(
      expect.arrayContaining(['piano-a-level', 'piano-b-level', 'piano-type', 'piano-model', 'piano-timbre']),
    )
    expect(ids('program')).toEqual(
      expect.arrayContaining([
        'program-dial', 'page-left', 'page-right', 'live-mode', 'layer-scene', 'store', 'split',
        'morph-wheel', 'morph-aftertouch', 'morph-pedal',
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `program-${n}`),
      ]),
    )
    expect(ids('synth')).toEqual(
      expect.arrayContaining([
        'synth-a-level', 'synth-osc-control', 'synth-filter-frequency', 'synth-amp-envelope',
        'synth-lfo-rate', 'synth-arp-run',
      ]),
    )
    expect(ids('effects')).toEqual(
      expect.arrayContaining([
        'fx-mod1-type', 'fx-mod2-type', 'fx-amp-model', 'fx-eq-treble', 'fx-delay-tempo',
        'fx-comp-amount', 'fx-reverb-type', 'fx-focus-piano',
      ]),
    )
  })

  it('has the density of the photograph', () => {
    const count = (s: string) => ids(s).length
    expect(count('performance')).toBeGreaterThanOrEqual(6)
    expect(count('organ')).toBeGreaterThanOrEqual(22)
    expect(count('piano')).toBeGreaterThanOrEqual(12)
    expect(count('program')).toBeGreaterThanOrEqual(28)
    expect(count('synth')).toBeGreaterThanOrEqual(40)
    expect(count('effects')).toBeGreaterThanOrEqual(30)
  })

  it('never stacks two controls on top of each other', () => {
    const clashes: string[] = []
    CONTROLS.forEach((a, i) => {
      for (const b of CONTROLS.slice(i + 1)) if (overlaps(a, b)) clashes.push(`${a.id} / ${b.id}`)
    })
    expect(clashes).toEqual([])
  })

  it('has exactly two OLEDs, in Program and Synth', async () => {
    const { container } = await renderApp()
    const oleds = [...container.querySelectorAll('[data-oled]')]
    expect(oleds.map((o) => o.closest('[data-section]')?.getAttribute('data-section'))).toEqual(['program', 'synth'])
    expect(container.querySelectorAll('.section-performance [data-oled], .section-effects [data-oled]')).toHaveLength(0)
  })

  it('renders every modelled control with its id', async () => {
    await renderApp()
    for (const control of CONTROLS) expect(byId(control.id).closest('[data-section]')).not.toBeNull()
    expect(CONTROL_BY_ID.size).toBe(CONTROLS.length)
  })
})

describe('regression.chassis', () => {
  it('puts nothing but the instrument above the host status (no hero)', async () => {
    const { container } = await renderApp()
    const main = container.querySelector('main')!
    const visible = [...main.children].filter((c) => !c.classList.contains('sr-only'))
    expect(visible[0]!.querySelector('.instrument')).not.toBeNull()
    expect(visible.map((v) => v.tagName)).toEqual(['DIV', 'FOOTER'])
    expect(container.querySelector('img')).toBeNull()
  })

  it('keeps all geometry inside the chassis bounds', () => {
    for (const rect of [...CONTROLS, ...KEYS, ...SECTIONS.map((s) => ({ ...s, y: 0, h: INSTRUMENT.deckHeight }))]) {
      expect(rect.x).toBeGreaterThanOrEqual(0)
      expect(rect.y).toBeGreaterThanOrEqual(0)
      expect(rect.x + rect.w).toBeLessThanOrEqual(INSTRUMENT.width)
      expect(rect.y + rect.h).toBeLessThanOrEqual(INSTRUMENT.height)
    }
  })

  it('sizes the instrument to 94% of the viewport without outgrowing narrow screens', () => {
    const css = readFileSync('src/styles.css', 'utf8')
    const rule = css.slice(css.indexOf('.instrument {'), css.indexOf('}', css.indexOf('.instrument {')))
    expect(rule).toContain('width: min(94vw, calc((100vh - 220px) * 3.095))')
    expect(rule).toContain('min-width: min(94vw, 360px)')
    expect(rule).toContain('aspect-ratio: 9013 / 2912')
  })
})
