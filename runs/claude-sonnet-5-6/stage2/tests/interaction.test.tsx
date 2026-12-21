import { act, fireEvent } from '@testing-library/react'
import axe from 'axe-core'
import { describe, expect, it } from 'vitest'
import { CONTROLS } from '../src/hardware/layout'
import { createHardwareStore, initialValue } from '../src/hardware/model'
import { createPanelStore } from '../src/panel/panelStore'
import { createSoundStore, defaultSound } from '../src/state/sound'
import { byId, renderApp } from './support/renderApp'

const key = (id: string) => byId(id)
const pressed = (id: string) => key(id).getAttribute('aria-pressed') === 'true'
const down = (node: Element, pointerId = 1) => fireEvent.pointerDown(node, { pointerId, button: 0 })
const up = (node: Element, pointerId = 1) => fireEvent.pointerUp(node, { pointerId })

describe('interaction.keys', () => {
  it('presses and releases a key with the pointer', async () => {
    const { context } = await renderApp()
    down(key('key-60'))
    expect(pressed('key-60')).toBe(true)
    expect(context.sounding()).toHaveLength(1)
    up(key('key-60'))
    expect(pressed('key-60')).toBe(false)
    expect(context.sounding()).toHaveLength(0)
  })

  it('releases on pointer cancel and on lost capture', async () => {
    await renderApp()
    down(key('key-52'), 7)
    fireEvent.pointerCancel(key('key-52'), { pointerId: 7 })
    expect(pressed('key-52')).toBe(false)
    down(key('key-53'), 8)
    fireEvent.lostPointerCapture(key('key-53').parentElement!, { pointerId: 8 })
    expect(pressed('key-53')).toBe(false)
  })

  it('plays the focused key with Space or Enter and walks the keybed with arrows', async () => {
    const { context } = await renderApp()
    key('key-60').focus()
    fireEvent.keyDown(key('key-60'), { key: 'Enter', code: 'Enter' })
    fireEvent.keyDown(key('key-60'), { key: 'Enter', code: 'Enter', repeat: true })
    expect(pressed('key-60')).toBe(true)
    expect(context.sources()).toHaveLength(1)
    fireEvent.keyUp(key('key-60'), { key: 'Enter', code: 'Enter' })
    expect(pressed('key-60')).toBe(false)
    fireEvent.keyDown(key('key-60'), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(key('key-61'))
    fireEvent.keyDown(key('key-61'), { key: 'End' })
    expect(document.activeElement).toBe(key('key-100'))
    expect(document.querySelectorAll('[data-note][tabindex="0"]')).toHaveLength(1)
  })

  it('lets a focused key go when focus leaves it, and everything on window blur', async () => {
    await renderApp()
    key('key-60').focus()
    fireEvent.keyDown(key('key-60'), { key: ' ', code: 'Space' })
    act(() => key('key-60').blur())
    expect(pressed('key-60')).toBe(false)
    down(key('key-64'))
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(pressed('key-64')).toBe(false)
  })
})

/** Controls that change the instrument are covered by the Phase 2 suites. */
const panel = createPanelStore(createSoundStore(), { now: () => 0, command: () => {} })
const DECORATIVE = CONTROLS.filter((c) => !panel.functional(c.id))

describe('interaction.decorative-controls', () => {
  it('leaves Organ, Synth and Program controls decorative', () => {
    for (const control of CONTROLS) {
      const section = control.id.split('-')[0]
      if (section === 'organ' || section === 'synth') expect(panel.functional(control.id), control.id).toBe(false)
    }
    expect(DECORATIVE.length).toBeGreaterThan(90)
    const sound = createSoundStore()
    const store = createPanelStore(sound, { now: () => 0, command: () => {} })
    for (const control of DECORATIVE) {
      store.press(control.id)
      store.nudge(control.id, 1)
    }
    expect(sound.get()).toEqual(defaultSound())
  })

  it('moves or presses every decorative control by keyboard, changing only presentation state', async () => {
    const { context } = await renderApp()
    const before = context.nodes.length
    const displays = () => [...document.querySelectorAll('[data-oled]')].map((o) => o.textContent)
    const shown = displays()

    for (const control of DECORATIVE) {
      const node = byId(control.id)
      const read = () =>
        node.getAttribute('aria-valuenow') ?? node.getAttribute('data-value') ?? node.getAttribute('aria-pressed')
      const start = read()
      switch (control.kind) {
        case 'button':
          if (control.mode === 'momentary') {
            fireEvent.keyDown(node, { key: 'Enter' })
            expect(node, control.id).toHaveAttribute('data-pressed', 'true')
            fireEvent.keyUp(node, { key: 'Enter' })
            expect(node, control.id).not.toHaveAttribute('data-pressed')
          } else {
            fireEvent.click(node)
            expect(node, control.id).toHaveAttribute('aria-pressed', 'true')
            fireEvent.click(node)
            expect(node, control.id).toHaveAttribute('aria-pressed', 'false')
          }
          break
        case 'selector':
          fireEvent.click(node)
          expect(read(), control.id).not.toBe(start)
          break
        case 'stick':
          fireEvent.keyDown(node, { key: 'ArrowUp' })
          expect(read(), control.id).toBe('0.25')
          fireEvent.keyUp(node, { key: 'ArrowUp' })
          expect(read(), control.id).toBe('0')
          break
        default: {
          const atTop = control.kind !== 'encoder' && Number(start) >= control.max
          fireEvent.keyDown(node, { key: atTop ? 'ArrowDown' : 'ArrowUp' })
          expect(read(), control.id).not.toBe(start)
        }
      }
    }
    expect(context.nodes.length).toBe(before)
    expect(context.sources()).toHaveLength(0)
    expect(displays()).toEqual(shown)
  })

  it('moves or presses every decorative control with the pointer', async () => {
    const { context } = await renderApp()
    for (const control of DECORATIVE) {
      const node = byId(control.id)
      const read = () => node.getAttribute('aria-valuenow')
      const start = read()
      if (control.kind === 'button' || control.kind === 'selector') {
        down(node)
        expect(node, control.id).toHaveAttribute('data-pressed', 'true')
        up(node)
        expect(node, control.id).not.toHaveAttribute('data-pressed')
        continue
      }
      // Drag up (down for a drawbar or anything already at its top).
      // (functional controls are dragged in the Phase 2 suites)
      const down_ = control.kind === 'drawbar' ? initialValue(control) < 8 : initialValue(control) >= 10
      const sideways = control.kind === 'stick'
      down(node)
      fireEvent.pointerMove(node, { pointerId: 1, clientX: sideways ? 40 : 0, clientY: down_ ? 60 : -60 })
      expect(read(), control.id).not.toBe(start)
      up(node)
      if (control.kind === 'stick') expect(read()).toBe('0')
    }
    expect(context.sources()).toHaveLength(0)
  })

  it('lights the printed lamp that belongs to a control', async () => {
    const { container } = await renderApp()
    const lit = (id: string) => container.querySelectorAll(`[data-lamp="${id}"][data-lit]`).length
    expect(lit('organ-on')).toBe(0)
    fireEvent.click(byId('organ-on'))
    expect(lit('organ-on')).toBe(1)
    fireEvent.keyDown(byId('organ-drawbar-1'), { key: 'Home' })
    expect(lit('organ-drawbar-1')).toBe(0)
    fireEvent.keyDown(byId('organ-drawbar-1'), { key: 'End' })
    expect(lit('organ-drawbar-1')).toBe(8)
  })

  it('has a lamp or indicator for every latching control', async () => {
    const { container } = await renderApp()
    const dotted = new Set(['synth-lfo-wave', 'synth-filter-type'])
    for (const control of CONTROLS) {
      const latches = control.kind === 'selector' || (control.kind === 'button' && control.mode === 'toggle')
      if (!latches || dotted.has(control.id)) continue
      expect(container.querySelector(`[data-lamp="${control.id}"]`), control.id).not.toBeNull()
    }
  })

  it('normalizes values in the hardware model', () => {
    const store = createHardwareStore()
    store.set('master-level', 99)
    expect(store.get('master-level')).toBe(10)
    store.set('organ-drawbar-1', 3.4)
    expect(store.get('organ-drawbar-1')).toBe(3)
    for (let i = 0; i < 6; i += 1) store.press('organ-model')
    expect(store.get('organ-model')).toBe(5)
    store.press('organ-model')
    expect(store.get('organ-model')).toBe(0)
    expect(() => store.set('nope', 1)).toThrow(/Unknown control/)
  })
})

describe('accessibility.controls', () => {
  it('passes axe name, role and value rules', async () => {
    // axe probes a canvas, which jsdom does not implement.
    HTMLCanvasElement.prototype.getContext = () => null
    const { container } = await renderApp()
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
  })

  it('exposes every control by role and accessible name', async () => {
    await renderApp()
    const roles = { button: null, selector: null, encoder: 'spinbutton' } as const
    for (const control of CONTROLS) {
      const node = byId(control.id)
      expect(node).toHaveAccessibleName(control.label)
      if (control.kind === 'button' || control.kind === 'selector') {
        expect(node.tagName).toBe('BUTTON')
        continue
      }
      expect(node).toHaveAttribute('role', control.kind in roles ? 'spinbutton' : 'slider')
      expect(node).toHaveAttribute('aria-valuenow')
      expect(node).toHaveAttribute('tabindex', '0')
      if (control.kind !== 'encoder') {
        expect(node).toHaveAttribute('aria-valuemin')
        expect(node).toHaveAttribute('aria-valuemax')
      }
    }
  })

  it('describes a selector’s current position', async () => {
    await renderApp()
    expect(byId('piano-type')).toHaveAccessibleDescription('Grand')
    fireEvent.click(byId('piano-type'))
    expect(byId('piano-type')).toHaveAccessibleDescription('Upright')
  })

  it('takes keyboard focus and styles it visibly', async () => {
    await renderApp()
    for (const control of CONTROLS) {
      byId(control.id).focus()
      expect(document.activeElement).toBe(byId(control.id))
    }
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('src/styles.css', 'utf8')).toMatch(/\.control:focus-visible[^{]*\{\s*outline: 3px solid/)
  })

  it('names every key', async () => {
    const { getByRole } = await renderApp()
    expect(getByRole('button', { name: 'Key E1' })).toBeInTheDocument()
    expect(getByRole('button', { name: 'Key E7' })).toBeInTheDocument()
  })
})
