import { act, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { velocityAt } from '../src/components/Keybed'
import { FakeMidi, FakePort } from './fakes'
import { mountApp } from './render'

afterEach(cleanup)

const finger = (pointerId: number) => ({ pointerId, button: 0, clientX: 5, clientY: 5 })
const held = (app: Awaited<ReturnType<typeof mountApp>>) => [...app.instrument.notes.snapshot().held].sort((a, b) => a - b)

describe('pointer and touch', () => {
  it('presses, shows and releases a key, even when let go elsewhere', async () => {
    const app = await mountApp()
    fireEvent.pointerDown(app.key(60).firstElementChild!, finger(1))
    expect(app.key(60)).toHaveAttribute('aria-pressed', 'true')
    fireEvent.pointerUp(document.body, finger(1))
    expect(app.key(60)).toHaveAttribute('aria-pressed', 'false')
    expect(app.context.sources()).toHaveLength(1)
  })
  it('releases on pointer cancel', async () => {
    const app = await mountApp()
    fireEvent.pointerDown(app.key(60), finger(1))
    fireEvent.pointerCancel(app.key(60), finger(1))
    expect(held(app)).toEqual([])
  })
  it('tracks fingers independently', async () => {
    const app = await mountApp()
    fireEvent.pointerDown(app.key(60), finger(1))
    fireEvent.pointerDown(app.key(64), finger(2))
    fireEvent.pointerDown(app.key(67), finger(3))
    expect(held(app)).toEqual([60, 64, 67])
    fireEvent.pointerUp(window, finger(2))
    expect(held(app)).toEqual([60, 67])
  })
  it('slides from key to key', async () => {
    const app = await mountApp()
    document.elementFromPoint = vi.fn(() => app.key(62))
    fireEvent.pointerDown(app.key(60), finger(1))
    fireEvent.pointerMove(window, finger(1))
    expect(held(app)).toEqual([62])
    document.elementFromPoint = vi.fn(() => document.body)
    fireEvent.pointerMove(window, finger(1))
    expect(held(app)).toEqual([])
    Reflect.deleteProperty(document, 'elementFromPoint')
  })
  it('plays louder towards the front edge', () => {
    const rect = { top: 0, height: 100 }
    expect(velocityAt(0, rect)).toBeLessThan(velocityAt(50, rect))
    expect(velocityAt(50, rect)).toBeLessThan(velocityAt(100, rect))
  })
  it('plays the focused key with Enter and lets go when focus leaves', async () => {
    const app = await mountApp()
    act(() => app.key(60).focus())
    fireEvent.keyDown(app.key(60), { key: 'Enter' })
    fireEvent.keyDown(app.key(60), { key: 'Enter', repeat: true })
    expect(app.context.sources()).toHaveLength(1)
    fireEvent.keyUp(app.key(60), { key: 'Enter' })
    expect(held(app)).toEqual([])
    fireEvent.keyDown(app.key(60), { key: ' ' })
    act(() => app.key(60).blur())
    expect(held(app)).toEqual([])
  })
})

describe('computer keyboard', () => {
  it('maps keys, suppresses repeats and releases', async () => {
    const app = await mountApp()
    fireEvent.keyDown(window, { code: 'KeyQ' })
    fireEvent.keyDown(window, { code: 'KeyQ', repeat: true })
    fireEvent.keyDown(window, { code: 'KeyQ' })
    fireEvent.keyDown(window, { code: 'KeyZ' })
    expect(held(app)).toEqual([48, 60])
    expect(app.context.sources()).toHaveLength(2)
    fireEvent.keyUp(window, { code: 'KeyQ' })
    expect(held(app)).toEqual([48])
  })
  it('leaves shortcuts alone', async () => {
    const app = await mountApp()
    fireEvent.keyDown(window, { code: 'KeyZ', ctrlKey: true })
    fireEvent.keyDown(window, { code: 'KeyC', metaKey: true })
    expect(held(app)).toEqual([])
  })
  it('uses Space as the pedal, except on a focused control', async () => {
    const app = await mountApp()
    fireEvent.keyDown(window, { code: 'Space' })
    expect(app.instrument.notes.snapshot().sustain).toBe(true)
    fireEvent.keyUp(window, { code: 'Space' })
    expect(app.instrument.notes.snapshot().sustain).toBe(false)
    fireEvent.keyDown(app.getByRole('button', { name: 'Shift' }), { code: 'Space' })
    expect(app.instrument.notes.snapshot().sustain).toBe(false)
  })
})

describe('MIDI', () => {
  const plugged = async () => {
    const midi = new FakeMidi()
    const port = new FakePort('p1', 'Test Keys')
    midi.plug(port)
    const app = await mountApp({ midi })
    return { app, midi, port, send: (...data: number[]) => act(() => port.send(...data)) }
  }
  it('plays notes with velocity and sustain without any click', async () => {
    const { app, send } = await plugged()
    send(0x90, 60, 100)
    send(0x91, 64, 30)
    expect(held(app)).toEqual([60, 64])
    const levels = app.context.nodes.filter((node) => node.outputs.size && node.kind === 'gain' && app.context.sources().some((source) => source.outputs.has(node))).map((node) => node.gain.value)
    expect(levels[0]).toBeGreaterThan(levels[1]!)
    send(0xb0, 64, 127)
    send(0x80, 60, 0)
    send(0x91, 64, 0)
    expect(app.instrument.notes.snapshot()).toMatchObject({ sustain: true, voices: 2 })
    expect(app.context.sources().every((source) => source.stopAt === Infinity)).toBe(true)
    send(0xb0, 64, 0)
    expect(app.context.sources().every((source) => source.stopAt < Infinity)).toBe(true)
  })
  it('hears devices plugged in later', async () => {
    const midi = new FakeMidi()
    const app = await mountApp({ midi })
    expect(app.getByRole('status')).toHaveTextContent('MIDI No device connected.')
    const port = new FakePort('late', 'Late Keys')
    act(() => midi.plug(port))
    expect(app.getByRole('status')).toHaveTextContent('MIDI Late Keys')
    act(() => port.send(0x90, 50, 90))
    expect(held(app)).toEqual([50])
  })
  it('releases what an unplugged device was holding, and says so', async () => {
    const { app, midi, port, send } = await plugged()
    fireEvent.pointerDown(app.key(72), finger(1))
    send(0xb0, 64, 127)
    send(0x90, 60, 100)
    act(() => midi.unplug(port))
    expect(held(app)).toEqual([72])
    expect(app.instrument.notes.snapshot().sustain).toBe(false)
    expect(app.getByRole('status')).toHaveTextContent('Test Keys was disconnected.')
  })
  it('honours all-notes-off messages', async () => {
    const { app, send } = await plugged()
    send(0x90, 60, 100)
    send(0xb0, 123, 0)
    expect(held(app)).toEqual([])
  })
  it('reports refusal and missing support, and stays playable', async () => {
    const denied = await mountApp({ midi: 'denied' })
    expect(denied.getByRole('status')).toHaveTextContent('Permission denied')
    fireEvent.keyDown(window, { code: 'KeyQ' })
    expect(held(denied)).toEqual([60])
    denied.unmount()
    const none = await mountApp({ midi: null })
    expect(none.getByRole('status')).toHaveTextContent('Not supported by this browser.')
  })
})
