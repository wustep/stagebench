import { act, cleanup, fireEvent } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, describe, expect, it } from 'vitest'
import { createPanelStore, initialPanelState, isLive } from '../src/hardware/panelState'
import { CONTROLS } from '../src/hardware/surface'
import { UNSUPPORTED_CONTROLS } from '../src/hardware/unsupported'
import { mountApp } from './render'

afterEach(cleanup)

const isButton = (kind: string) => kind === 'toggle' || kind === 'selector'
const DOWN = { pointerId: 1, button: 0, clientX: 100, clientY: 100 }

/** What a functional control is allowed to move along with itself, because the panel shows the focused layer. */
const FOLLOWERS: Record<string, readonly string[]> = {
  'piano.layer-b-on': ['piano.type', 'piano.acoustics', 'effects.focus-piano'],
  'piano.type': ['piano.model', 'piano.timbre', 'piano.acoustics'],
  'piano.model': ['piano.timbre', 'piano.acoustics'],
  'effects.focus-organ': ['effects.focus-piano'],
  'effects.focus-piano': ['effects.focus-organ'],
  'effects.focus-synth': ['effects.focus-piano'],
  'effects.shift': ['program.shift'], 'program.shift': ['effects.shift'],
  'synth.soft-dial-1': ['synth.soft-dial-2', 'synth.soft-dial-3'], 'synth.soft-dial-2': ['synth.soft-dial-3'],
}
/** These bring in another program, and with it the position of everything. */
const LOADS = /^program\.(program-\d|dial|page-left|page-right|live-mode)$/
/** The page buttons in the Synth section choose what its three dials show; only one of them is lit. */
const SYNTH_PAGE = /^synth\.(waveform|osc-pitch|osc-envelope|filter-type|filter-envelope|amp-envelope|lfo-waveform|arp-menu|vibrato-menu)$/
const SYNTH_DISPLAY = /^synth\.soft-dial-\d$/
const alongside = (id: string, other: string) => FOLLOWERS[id]?.includes(other) || LOADS.test(id) || (SYNTH_PAGE.test(id) && (SYNTH_PAGE.test(other) || SYNTH_DISPLAY.test(other)))
  || (/^(organ|synth)\.layer-.-on$/.test(id) && other.startsWith(id.split('.')[0]!)) || (/^(organ|synth)\.layer-.-on$/.test(id) && other.startsWith('effects.focus'))
/** Pressing the button of what is already there changes nothing, so something else comes first. */
const FIRST: Record<string, string> = { 'program.program-1': 'program.program-2', 'program.page-left': 'program.page-right', 'synth.waveform': 'synth.osc-pitch' }
/** The page buttons have no state of their own; the program number shows what they did. */
const SHOWN_BY: Record<string, string> = { 'program.page-left': 'program.dial', 'program.page-right': 'program.dial' }

describe('decorative controls', () => {
  it('moves or presses every control with a pointer, changing only that control', async () => {
    const { container, panel } = await mountApp()
    const start = panel.sound()
    for (const control of CONTROLS) {
      const element = container.querySelector<HTMLElement>(`[id="${control.id}"]`)!
      if (FIRST[control.id]) act(() => panel.press(FIRST[control.id]!))
      const before = panel.snapshot()
      // Move away from whichever end stop the control is resting on.
      const up = before[control.id]! > 0 && control.kind !== 'stick' ? -1 : 1
      const direction = control.kind === 'drawbar' ? -up : up
      if (isButton(control.kind)) fireEvent.click(element)
      else {
        fireEvent.pointerDown(element, DOWN)
        fireEvent.pointerMove(element, { ...DOWN, clientX: control.kind === 'stick' ? 160 : 100, clientY: control.kind === 'stick' ? 100 : 100 - direction * 60 })
      }
      const after = panel.snapshot()
      const changed = Object.keys(after).filter((id) => after[id] !== before[id])
      expect(changed, control.id).toContain(SHOWN_BY[control.id] ?? control.id)
      expect(changed.filter((id) => id !== control.id && !alongside(control.id, id)), control.id).toEqual([])
      expect(element.dataset.value, control.id).toBe(String(after[control.id]))
      if (!isButton(control.kind)) fireEvent.pointerUp(element, DOWN)
      // Shift changes what the other controls do, so let it go again.
      if (control.id === 'effects.shift') fireEvent.click(element)
      // One octave down and one up is where it started, with neither lamp lit; try each from there.
      if (control.id === 'piano.octave-down') act(() => panel.press('piano.octave-up'))
      // Organ, Synth and Program controls are tried one by one from the starting sound.
      if (/^(organ|synth|program)/.test(control.id)) act(() => panel.change(() => start))
    }
  })

  it('moves every slider, knob and encoder with the keyboard', async () => {
    const { container, panel } = await mountApp()
    for (const control of CONTROLS.filter(({ kind }) => !isButton(kind))) {
      const element = container.querySelector<HTMLElement>(`[id="${control.id}"]`)!
      const start = panel.get(control.id)
      fireEvent.keyDown(element, { key: 'ArrowRight' })
      fireEvent.keyDown(element, { key: 'ArrowRight' })
      fireEvent.keyDown(element, { key: 'ArrowLeft' })
      fireEvent.keyDown(element, { key: 'ArrowLeft' })
      fireEvent.keyDown(element, { key: 'ArrowLeft' })
      expect(panel.get(control.id), control.id).toBeLessThan(Math.max(start, 0.01))
      if ('min' in control) {
        fireEvent.keyDown(element, { key: 'End' })
        expect(element).toHaveAttribute('aria-valuenow', String(control.max))
        fireEvent.keyDown(element, { key: 'Home' })
        expect(element).toHaveAttribute('aria-valuenow', String(control.min))
      }
    }
  })

  it('lights the lamp that belongs to a pressed button and steps selector indicators', async () => {
    const { container, getByRole } = await mountApp()
    const lamp = () => container.querySelector('[data-led="Organ preset"]')!.getAttribute('data-on')
    expect(lamp()).toBe('false')
    fireEvent.click(getByRole('button', { name: 'Organ preset' }))
    expect(lamp()).toBe('true')
    const type = getByRole('button', { name: 'Piano type' })
    expect(type).toHaveAccessibleDescription(/Showing Grand/)
    fireEvent.click(type)
    expect(type).toHaveAccessibleDescription(/Showing Upright/)
  })

  it('springs the pitch stick back to centre when released', async () => {
    const { getByRole } = await mountApp()
    const stick = getByRole('slider', { name: 'Pitch stick' })
    fireEvent.pointerDown(stick, DOWN)
    fireEvent.pointerMove(stick, { ...DOWN, clientX: 60 })
    expect(Number(stick.getAttribute('aria-valuenow'))).toBeLessThan(0)
    fireEvent.pointerUp(stick, DOWN)
    expect(stick).toHaveAttribute('aria-valuenow', '0')
  })

  it('leaves exactly the controls decorative that the status bar lists as not supported', () => {
    expect(CONTROLS.filter(({ id }) => !isLive(id)).map(({ id }) => id).toSorted()).toEqual(Object.keys(UNSUPPORTED_CONTROLS).toSorted())
  })

  it('never reaches the sound: no voices, no extra nodes, same rendering parameters for the next note', async () => {
    const play = async (moveEverything: boolean) => {
      const app = await mountApp()
      if (moveEverything) act(() => { for (const control of CONTROLS.filter(({ id }) => !isLive(id))) { app.panel.press.call(null, isButton(control.kind) ? control.id : 'program.shift'); app.panel.set(control.id, app.panel.get(control.id) + 3) } })
      act(() => { app.instrument.notes.noteOn('test', 60, 90) })
      const [source] = app.context.sources()
      const result = { sources: app.context.sources().length, nodes: app.context.nodes.length, rate: source!.playbackRate.value, gains: app.context.nodes.map((node) => node.gain.value) }
      app.unmount()
      return result
    }
    expect(await play(true)).toEqual(await play(false))
  })

  it('clamps and snaps values to positions the hardware has', () => {
    const panel = createPanelStore()
    panel.set('organ.drawbar-8', 99)
    expect(panel.get('organ.drawbar-8')).toBe(8)
    panel.set('organ.drawbar-8', 3.4)
    expect(panel.get('organ.drawbar-8')).toBe(3)
    expect(() => panel.set('organ.nope', 1)).toThrow(/Unknown control/)
    expect(Object.keys(initialPanelState())).toHaveLength(CONTROLS.length)
  })
})

describe('accessibility', () => {
  it('exposes every control with the right role, name and value', async () => {
    const { container } = await mountApp()
    for (const control of CONTROLS) {
      const element = container.querySelector<HTMLElement>(`[id="${control.id}"]`)!
      expect(element).toHaveAccessibleName(control.label)
      if (isLive(control.id)) expect(element).not.toHaveAccessibleDescription(/not connected/)
      else expect(element).toHaveAccessibleDescription(/not connected to the sound yet/)
      expect(element.tabIndex).toBe(0)
      if (isButton(control.kind)) expect(element.tagName).toBe('BUTTON')
      else expect(element.getAttribute('role')).toBe(control.kind === 'encoder' ? 'spinbutton' : 'slider')
      if (control.kind === 'toggle') expect(element).toHaveAttribute('aria-pressed', String(control.initial === 1))
      else if (control.kind !== 'selector') expect(element.getAttribute('aria-valuetext')).toBeTruthy()
    }
  })

  it('moves one tab stop along the keys with the arrow keys', async () => {
    const { container, key } = await mountApp()
    expect(container.querySelectorAll('.key[tabindex="0"]')).toHaveLength(1)
    act(() => key(60).focus())
    fireEvent.keyDown(key(60), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(key(61))
    fireEvent.keyDown(key(61), { key: 'Home' })
    expect(document.activeElement).toBe(key(28))
    expect(container.querySelectorAll('.key[tabindex="0"]')).toHaveLength(1)
  })

  it('defines a visible focus style for the instrument', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('src/styles.css', 'utf8')).toMatch(/\.instrument :focus-visible \{ outline: calc\(2\.5px/)
  })

  it('passes the automated rules', async () => {
    const { container } = await mountApp()
    const { violations } = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
    expect(violations.map((violation) => `${violation.id}: ${violation.nodes[0]!.html.slice(0, 120)}`)).toEqual([])
  }, 30_000)
})
