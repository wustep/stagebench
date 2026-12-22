import { act, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PIANO_TYPES } from '../src/state/models'
import { mountApp } from './render'

afterEach(cleanup)
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
const only = (failing: string) => (path: string) => !path.includes(`/${failing}/`)
const program = (container: HTMLElement) => container.querySelector('[data-oled="program"]')!

describe('asset failure', () => {
  it('affects the failed instrument only, is labelled in both places, and stays playable', async () => {
    const app = await mountApp({ assets: only('upright') })
    expect(app.getByRole('status')).toHaveTextContent('Sampled grand piano ready.')
    act(() => app.panel.set('piano.type', PIANO_TYPES.indexOf('Upright')))
    await settle()
    expect(app.getByRole('status')).toHaveTextContent('Recordings did not load. Playing a synthesized fallback tone instead.')
    expect(app.getByRole('status')).not.toHaveTextContent('upright piano ready')
    expect(program(app.container)).toHaveTextContent('Parlor UprightSynth fallback')
    act(() => app.instrument.notes.noteOn('t', 60, 90))
    expect(app.instrument.stats()).toEqual({ liveVoices: 1, lastSource: 'synth' })
    act(() => app.panel.set('piano.type', 0))
    act(() => app.instrument.notes.noteOn('t', 64, 90))
    expect(app.instrument.stats().lastSource).toBe('sample')
  })
  it('recovers through the reload button', async () => {
    let broken = true
    const app = await mountApp({ assets: (path) => !(broken && path.includes('/upright/')) })
    act(() => app.panel.set('piano.type', PIANO_TYPES.indexOf('Upright')))
    await settle()
    broken = false
    fireEvent.click(app.getByRole('button', { name: 'Reload recordings' }))
    await settle()
    expect(app.getByRole('status')).toHaveTextContent('Sampled upright piano ready.')
    act(() => app.instrument.notes.noteOn('t', 60, 90))
    expect(app.instrument.stats().lastSource).toBe('sample')
  })
  it('never calls a synthesized instrument sampled', async () => {
    const app = await mountApp()
    act(() => app.panel.set('piano.type', PIANO_TYPES.indexOf('Clav')))
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 2500)) })
    expect(app.getByRole('status')).toHaveTextContent('Synthesized clavinet, both pickups ready.')
    act(() => app.instrument.notes.noteOn('t', 60, 90))
    expect(app.instrument.stats().lastSource).toBe('generated')
  })
  it('reports each sounding layer by itself', async () => {
    const app = await mountApp({ assets: only('tine') })
    act(() => app.panel.press('piano.layer-b-on'))
    await settle()
    const line = (name: string) => app.container.querySelector(`[data-status="${name}"]`)
    expect(line('piano')).toHaveTextContent('Recordings did not load.')
    expect(line('piano a')).toHaveTextContent('Sampled grand piano ready.')
  })
})

it('uses one audio context and one path to the speakers, whatever is switched on', async () => {
  const app = await mountApp()
  await act(async () => { fireEvent.pointerDown(document.body) })
  act(() => {
    app.panel.press('piano.layer-b-on')
    for (const unit of ['mod1', 'mod2', 'delay', 'eq', 'comp', 'reverb']) app.panel.press(`effects.${unit}-on`)
    for (let i = 0; i < 4; i++) app.panel.press('effects.amp-type')
    app.instrument.notes.noteOn('t', 60, 90)
  })
  expect(app.createContext).toHaveBeenCalledTimes(1)
  expect(app.context.nodes.filter((node) => node.outputs.has(app.context.destination))).toHaveLength(1)
  app.unmount()
  expect(app.context.connected()).toBe(0)
  expect(app.context.state).toBe('closed')
})
