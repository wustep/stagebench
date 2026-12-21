import { act, fireEvent } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FakeMidiInput } from './support/fakes'
import { byId, renderApp } from './support/renderApp'

const pressed = (note: number) => byId(`key-${note}`).getAttribute('aria-pressed') === 'true'
const keyDown = (code: string, extra: KeyboardEventInit = {}) => fireEvent.keyDown(document.body, { code, ...extra })
const keyUp = (code: string) => fireEvent.keyUp(document.body, { code })

describe('piano.basic-inputs', () => {
  it('tracks several touches independently', async () => {
    const { context } = await renderApp()
    fireEvent.pointerDown(byId('key-48'), { pointerId: 1, pointerType: 'touch', button: 0 })
    fireEvent.pointerDown(byId('key-55'), { pointerId: 2, pointerType: 'touch', button: 0 })
    fireEvent.pointerDown(byId('key-64'), { pointerId: 3, pointerType: 'touch', button: 0 })
    expect([48, 55, 64].map(pressed)).toEqual([true, true, true])
    expect(context.sounding()).toHaveLength(3)
    fireEvent.pointerUp(byId('key-55'), { pointerId: 2 })
    expect([48, 55, 64].map(pressed)).toEqual([true, false, true])
    expect(context.sounding()).toHaveLength(2)
  })

  it('plays mapped computer keys and suppresses auto-repeat', async () => {
    const { context } = await renderApp()
    keyDown('KeyA')
    keyDown('KeyA', { repeat: true })
    keyDown('KeyA')
    expect(pressed(60)).toBe(true)
    expect(context.sources()).toHaveLength(1)
    keyDown('KeyW')
    expect(pressed(61)).toBe(true)
    keyUp('KeyA')
    keyUp('KeyW')
    expect([60, 61].map(pressed)).toEqual([false, false])
  })

  it('shifts octave without stranding a held key, and ignores shortcuts', async () => {
    const { context } = await renderApp()
    keyDown('KeyA')
    keyDown('KeyX')
    keyDown('KeyS')
    expect(pressed(74)).toBe(true)
    keyUp('KeyA')
    expect(pressed(60)).toBe(false)
    const count = context.sources().length
    keyDown('KeyD', { ctrlKey: true })
    keyDown('KeyD', { metaKey: true })
    expect(context.sources()).toHaveLength(count)
  })

  it('cleans up computer keys on blur', async () => {
    const { context } = await renderApp()
    keyDown('KeyA')
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(pressed(60)).toBe(false)
    expect(context.sounding()).toHaveLength(0)
    keyDown('KeyA')
    expect(pressed(60)).toBe(true)
  })

  it('uses Space as the sustain pedal unless a button has focus', async () => {
    const { getByTestId } = await renderApp()
    keyDown('Space')
    expect(getByTestId('sustain-state')).toHaveTextContent('Sustain down')
    keyUp('Space')
    expect(getByTestId('sustain-state')).toHaveTextContent('Sustain up')
    fireEvent.keyDown(byId('organ-on'), { code: 'Space', key: ' ' })
    expect(getByTestId('sustain-state')).toHaveTextContent('Sustain up')
  })

  it('has a sustain control on screen', async () => {
    const { getByRole, getByTestId } = await renderApp()
    const pedal = getByRole('button', { name: 'Sustain pedal' })
    fireEvent.click(pedal)
    expect(getByTestId('sustain-state')).toHaveTextContent('Sustain down')
    expect(pedal).toHaveAttribute('aria-pressed', 'true')
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(pedal).toHaveAttribute('aria-pressed', 'false')
    expect(getByTestId('sustain-state')).toHaveTextContent('Sustain up')
  })

  it('plays MIDI notes with their velocity on any channel', async () => {
    const { input, context, getByRole } = await renderApp()
    expect(getByRole('status', { name: 'MIDI status' })).toHaveTextContent('Test keys')
    act(() => input.send(0x93, 60, 30))
    act(() => input.send(0x90, 67, 120))
    expect([60, 67].map(pressed)).toEqual([true, true])
    const gains = context.nodes
      .filter((n) => n.kind === 'gain')
      .flatMap((n) => n.gain.events.filter((e) => e.type === 'ramp').map((e) => e.value))
    expect(gains[1]!).toBeGreaterThan(gains[0]! * 3)
    act(() => input.send(0x83, 60, 0))
    act(() => input.send(0x90, 67, 0))
    expect([60, 67].map(pressed)).toEqual([false, false])
  })

  it('honours MIDI sustain (CC64) and all-notes-off (CC123)', async () => {
    const { input, context, getByTestId } = await renderApp()
    act(() => input.send(0xb0, 64, 127))
    expect(getByTestId('sustain-state')).toHaveTextContent('Sustain down')
    act(() => input.send(0x90, 60, 90))
    act(() => input.send(0x80, 60, 0))
    expect(context.sounding()).toHaveLength(1)
    act(() => input.send(0xb0, 64, 63))
    expect(context.sounding()).toHaveLength(0)
    act(() => input.send(0x90, 62, 90))
    act(() => input.send(0xb0, 123, 0))
    expect(pressed(62)).toBe(false)
  })

  it('listens to every input, including one plugged in later', async () => {
    const { access } = await renderApp()
    const second = new FakeMidiInput('in-2', 'Second')
    act(() => access.plug(second))
    act(() => second.send(0x90, 72, 80))
    expect(pressed(72)).toBe(true)
  })

  it('releases a port’s notes and pedal when it disconnects', async () => {
    const { input, access, context, getByRole, getByTestId } = await renderApp()
    act(() => input.send(0xb0, 64, 127))
    act(() => input.send(0x90, 60, 90))
    act(() => access.unplug(input))
    expect(pressed(60)).toBe(false)
    expect(getByTestId('sustain-state')).toHaveTextContent('Sustain up')
    expect(context.sounding()).toHaveLength(0)
    expect(input.onmidimessage).toBeNull()
    expect(getByRole('status', { name: 'MIDI status' })).toHaveTextContent('disconnected')
  })

  it('reports denied MIDI and keeps the other inputs playing', async () => {
    const { getByRole } = await renderApp({ requestMidi: () => Promise.reject(new Error('SecurityError')) })
    expect(getByRole('status', { name: 'MIDI status' })).toHaveTextContent('denied')
    keyDown('KeyA')
    expect(pressed(60)).toBe(true)
  })

  it('reports a browser without Web MIDI', async () => {
    const { getByRole } = await renderApp({ requestMidi: null })
    expect(getByRole('status', { name: 'MIDI status' })).toHaveTextContent('not supported')
  })

  it('asks again on the first gesture after a refusal', async () => {
    let calls = 0
    const { getByRole } = await renderApp({
      requestMidi: () => {
        calls += 1
        return Promise.reject(new Error('needs a gesture'))
      },
    })
    const before = calls
    for (let gesture = 0; gesture < 3; gesture += 1) {
      await act(async () => {
        fireEvent.pointerDown(document.body)
      })
    }
    expect(calls).toBe(before + 1)
    expect(getByRole('status', { name: 'MIDI status' })).toHaveTextContent('denied')
  })
})
