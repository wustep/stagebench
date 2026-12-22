import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CONTROLS, SECTIONS } from '../src/hardware/surface'
import { CHASSIS, type SectionId } from '../src/hardware/types'
import { mountApp } from './render'

afterEach(cleanup)

/** nord-stage-4.visual.json horizontalSections. Effects is measured without the right end cheek. */
const SPEC: Array<[SectionId, number]> = [['performance', 0.14], ['organ', 0.2], ['piano', 0.085], ['program', 0.125], ['synth', 0.25], ['effects', 0.2]]

describe('section layout', () => {
  it('orders six sections at the photo-measured widths of the visual spec', () => {
    expect(SECTIONS.map((section) => section.id)).toEqual(SPEC.map(([id]) => id))
    SPEC.forEach(([, fraction], i) => expect(Math.abs(SECTIONS[i]!.box.w / CHASSIS.width - fraction)).toBeLessThanOrEqual(0.013))
  })
  it('joins the sections edge to edge on one chassis', async () => {
    SECTIONS.slice(1).forEach((section, i) => expect(section.box.x).toBe(SECTIONS[i]!.box.x + SECTIONS[i]!.box.w))
    const { container } = await mountApp()
    expect(container.querySelectorAll('#body')).toHaveLength(1)
    expect(container.querySelectorAll('#control-deck > section')).toHaveLength(6)
  })
  it('splits deck and keybed 54/46', () => {
    expect(CHASSIS.deckHeight / CHASSIS.height).toBeCloseTo(0.54, 2)
    expect(CHASSIS.width / CHASSIS.height).toBeCloseTo(3.0951, 3)
  })
})

describe('control inventory', () => {
  const ids = (section: SectionId) => CONTROLS.filter((control) => control.section === section).map((control) => control.id)
  const count = (section: SectionId, kind: string) => CONTROLS.filter((control) => control.section === section && control.kind === kind).length

  it('gives every control a unique, section-scoped ID and a unique name', () => {
    expect(new Set(CONTROLS.map((control) => control.id)).size).toBe(CONTROLS.length)
    expect(new Set(CONTROLS.map((control) => control.label)).size).toBe(CONTROLS.length)
    for (const control of CONTROLS) expect(control.id).toMatch(new RegExp(`^${control.section}\\.[a-z0-9-]+$`))
  })
  it('matches the control counts read from the photo', () => {
    expect(Object.fromEntries(SPEC.map(([id]) => [id, ids(id).length]))).toEqual({ performance: 7, organ: 24, piano: 14, program: 28, synth: 40, effects: 33 })
  })
  it('has each required landmark in its own section', () => {
    expect(ids('performance')).toEqual(expect.arrayContaining(['performance.pitch-stick', 'performance.mod-wheel', 'performance.master-level', 'performance.rotary-speed']))
    expect(count('organ', 'drawbar')).toBe(9)
    expect(ids('organ')).toEqual(expect.arrayContaining(['organ.model', 'organ.vibrato-type', 'organ.percussion-on']))
    expect(count('piano', 'fader')).toBe(2)
    expect(ids('piano')).toEqual(expect.arrayContaining(['piano.type', 'piano.model', 'piano.timbre', 'piano.kb-touch', 'piano.dyn-comp', 'piano.unison', 'piano.acoustics']))
    expect(ids('program').filter((id) => /program-\d$/.test(id))).toHaveLength(8)
    expect(ids('program').filter((id) => id.includes('morph-'))).toHaveLength(3)
    expect(ids('program')).toEqual(expect.arrayContaining(['program.dial', 'program.page-left', 'program.page-right', 'program.live-mode', 'program.layer-scene', 'program.store', 'program.split']))
    expect(count('synth', 'fader')).toBe(3)
    expect(ids('synth')).toEqual(expect.arrayContaining(['synth.osc-control', 'synth.filter-frequency', 'synth.amp-envelope', 'synth.lfo-rate', 'synth.arp-rate']))
    expect(ids('effects')).toEqual(expect.arrayContaining(['effects.amp-type', 'effects.eq-bass', 'effects.delay-tempo', 'effects.comp-amount', 'effects.reverb-type', 'effects.focus-organ']))
  })
  it('keeps every control inside its section and clear of its neighbours', () => {
    for (const { box, controls } of SECTIONS) {
      for (const c of controls) {
        expect(c.x, c.id).toBeGreaterThanOrEqual(box.x)
        expect(c.x + c.w, c.id).toBeLessThanOrEqual(box.x + box.w)
        expect(c.y + c.h, c.id).toBeLessThanOrEqual(CHASSIS.deckHeight)
        for (const other of controls) {
          if (other === c) continue
          const overlapX = Math.min(c.x + c.w, other.x + other.w) - Math.max(c.x, other.x)
          const overlapY = Math.min(c.y + c.h, other.y + other.h) - Math.max(c.y, other.y)
          expect(overlapX > 3 && overlapY > 3, `${c.id} overlaps ${other.id}`).toBe(false)
        }
      }
    }
  })
  it('puts the only two displays in Program and Synth', async () => {
    const { container } = await mountApp()
    expect([...container.querySelectorAll<HTMLElement>('[data-oled]')].map((oled) => oled.closest<HTMLElement>('[data-section]')!.dataset.section)).toEqual(['program', 'synth'])
    const synth = SECTIONS.find((section) => section.id === 'synth')!
    expect(synth.oled!.w / synth.box.w).toBeLessThan(0.5)
  })
  it('drives LED graphs from their own fader or drawbar', async () => {
    const { container } = await mountApp()
    expect(container.querySelectorAll('[data-ladder^="organ.drawbar"]')).toHaveLength(9)
    expect(container.querySelectorAll('[data-ladder$="-level"]')).toHaveLength(7)
    expect(container.querySelector('[data-ladder="organ.drawbar-8"]')).toHaveAttribute('data-lit', '8')
  })
})
