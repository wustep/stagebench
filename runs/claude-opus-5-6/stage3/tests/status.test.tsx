import { act, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeMidi, FakePort } from './fakes'
import { mountApp } from './render'

afterEach(cleanup)

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })

describe('truthful status', () => {
  it('says it is loading and plays the synthesized tone meanwhile, then becomes ready', async () => {
    const app = await mountApp({ assets: 'pending' })
    expect(app.getByRole('status')).toHaveTextContent('Loading recordings (0%). A synthesized tone plays until they arrive.')
    act(() => app.instrument.notes.noteOn('test', 60, 90))
    expect(app.context.sources()[0]!.kind).toBe('oscillator')
    app.finishLoading()
    await settle()
    expect(app.getByRole('status')).toHaveTextContent('Sampled grand piano ready.')
    act(() => app.instrument.notes.noteOn('test', 62, 90))
    expect(app.context.sources()[1]!.kind).toBe('sample')
  })
  it('names the fallback when recordings fail, stays playable, and offers a retry', async () => {
    const app = await mountApp({ assets: 'fail' })
    expect(app.getByRole('status')).toHaveTextContent('Recordings did not load. Playing a synthesized fallback tone instead.')
    expect(app.container.querySelector('[data-oled="program"]')).toHaveTextContent('Synth fallback')
    act(() => app.instrument.notes.noteOn('test', 60, 90))
    expect(app.instrument.stats()).toEqual({ liveVoices: 1, lastSource: 'synth' })
    app.environment.fetchAsset = async () => new ArrayBuffer(8)
    fireEvent.click(app.getByRole('button', { name: 'Reload recordings' }))
    await settle()
    expect(app.getByRole('status')).toHaveTextContent('Sampled grand piano ready.')
  })
  it('admits to missing files while recordings still cover the keyboard', async () => {
    const app = await mountApp({ assets: (path) => !path.includes('C4-') })
    expect(app.getByRole('status')).toHaveTextContent('Playing with 4 of 120 recordings missing.')
    act(() => app.instrument.notes.noteOn('test', 60, 90))
    expect(app.instrument.stats().lastSource).toBe('sample')
  })
  it('reports locked, running and unavailable output', async () => {
    const app = await mountApp()
    expect(app.getByRole('status')).toHaveTextContent('Click or press any key to turn sound on.')
    expect(app.createContext).not.toHaveBeenCalled()
    await act(async () => { fireEvent.pointerDown(document.body) })
    expect(app.getByRole('status')).toHaveTextContent('Sound on.')
    app.unmount()
    const silent = await mountApp({ audio: false })
    fireEvent.keyDown(window, { code: 'KeyQ' })
    expect(silent.getByRole('status')).toHaveTextContent('no Web Audio, so nothing will sound')
  })
  it('does not claim a synth engine or a program', async () => {
    const app = await mountApp()
    expect(app.container.querySelector('[data-oled="synth"]')).toHaveTextContent('Not active')
    expect(app.container.querySelector('[data-oled="program"]')!.textContent).not.toMatch(/organ|synth|program/i)
  })
})

describe('cleanup', () => {
  const playThree = async () => {
    const midi = new FakeMidi()
    const port = new FakePort('p', 'Keys')
    midi.plug(port)
    const app = await mountApp({ midi })
    await act(async () => { fireEvent.pointerDown(document.body, { pointerId: 9 }) })
    // The first pedal press adds the open-string resonance to the standing graph; count from there.
    act(() => { port.send(0xb0, 64, 127); port.send(0xb0, 64, 0) })
    const standing = app.context.connected()
    act(() => {
      port.send(0xb0, 64, 127)
      port.send(0x90, 60, 100)
      port.send(0x80, 60, 0)
    })
    fireEvent.keyDown(window, { code: 'KeyE' })
    fireEvent.pointerDown(app.key(72), { pointerId: 1, button: 0 })
    expect(app.instrument.stats().liveVoices).toBe(3)
    return { app, port, standing }
  }
  it('stops every voice on window blur and returns nodes to baseline', async () => {
    const { app, standing } = await playThree()
    expect(app.context.connected()).toBeGreaterThan(standing)
    fireEvent.blur(window)
    expect(app.instrument.notes.snapshot()).toEqual({ held: new Set(), sustain: false, voices: 0 })
    act(() => app.context.advance(1))
    expect(app.instrument.stats().liveVoices).toBe(0)
    expect(app.context.connected()).toBe(standing) // buses and master chain only
  })
  it('stops every voice when the page is hidden', async () => {
    const { app } = await playThree()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    expect(app.instrument.notes.snapshot().voices).toBe(0)
    vi.restoreAllMocks()
  })
  it('removes every node, listener and timer on unmount', async () => {
    const added = new Map<string, number>()
    const count = (target: EventTarget) => {
      const [add, remove] = [target.addEventListener.bind(target), target.removeEventListener.bind(target)]
      vi.spyOn(target, 'addEventListener').mockImplementation((...args: Parameters<typeof add>) => { added.set(args[0], (added.get(args[0]) ?? 0) + 1); add(...args) })
      vi.spyOn(target, 'removeEventListener').mockImplementation((...args: Parameters<typeof remove>) => { added.set(args[0], (added.get(args[0]) ?? 0) - 1); remove(...args) })
    }
    count(window)
    const { app, port } = await playThree()
    fireEvent.click(app.key(64), { detail: 0 })
    app.unmount()
    const ours = ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'touchend', 'keydown', 'keyup', 'click', 'blur', 'pagehide']
    expect(Object.fromEntries(ours.map((type) => [type, added.get(type)]))).toEqual(Object.fromEntries(ours.map((type) => [type, 0])))
    expect(app.context.connected()).toBe(0)
    expect(app.context.state).toBe('closed')
    expect(port.onmidimessage).toBeNull()
    vi.restoreAllMocks()
  })
  it('keeps voice and node counts flat over many notes', async () => {
    const app = await mountApp()
    await act(async () => { fireEvent.pointerDown(document.body) })
    const standing = app.context.connected()
    act(() => {
      for (let i = 0; i < 300; i++) {
        app.instrument.notes.noteOn('test', 40 + (i % 40), 90)
        app.instrument.notes.noteOff('test', 40 + (i % 40))
        app.context.advance(0.05)
      }
      app.context.advance(5)
    })
    expect(app.instrument.stats().liveVoices).toBe(0)
    expect(app.context.connected()).toBe(standing)
  })
})
