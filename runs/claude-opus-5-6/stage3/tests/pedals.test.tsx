import { act, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { FakeMidi, FakePort } from './fakes'
import { mountApp } from './render'

afterEach(cleanup)

const start = async () => {
  const midi = new FakeMidi()
  const port = new FakePort('p', 'Keys')
  midi.plug(port)
  const app = await mountApp({ midi })
  await act(async () => { fireEvent.pointerDown(document.body, { pointerId: 9 }) })
  const strike = (note: number) => { act(() => { port.send(0x90, note, 90); port.send(0x80, note, 0) }) }
  const pass = (seconds: number) => act(() => app.context.advance(seconds))
  const voices = () => app.instrument.stats().liveVoices
  return { ...app, port, strike, pass, voices }
}
/** The three ways to hold the pedal, as functions that press and lift it. */
const PEDALS: Array<[string, (app: Awaited<ReturnType<typeof start>>) => [() => void, () => void]]> = [
  ['the button', ({ getByRole }) => { const press = () => { fireEvent.click(getByRole('button', { name: 'Sustain pedal' })) }; return [press, press] }],
  ['the space bar', () => [() => { fireEvent.keyDown(window, { code: 'Space' }) }, () => { fireEvent.keyUp(window, { code: 'Space' }) }]],
  ['MIDI CC64', ({ port }) => [() => act(() => port.send(0xb0, 64, 127)), () => act(() => port.send(0xb0, 64, 0))]],
]

describe.each(PEDALS)('sustain from %s', (_, pedal) => {
  it('holds notes that were let go, until it lifts', async () => {
    const app = await start()
    const [press, lift] = pedal(app)
    press()
    app.strike(60)
    app.pass(4)
    expect(app.voices()).toBe(1)
    expect(app.getByRole('button', { name: 'Sustain pedal' })).toHaveAttribute('aria-pressed', 'true')
    lift()
    app.pass(4)
    expect(app.voices()).toBe(0)
  })
  it('does not reach the piano while SUSTPED is off, and does again once it is on', async () => {
    const app = await start()
    const [press, lift] = pedal(app)
    act(() => app.panel.press('piano.layer-a-on', { shift: true }))
    press()
    app.strike(60)
    app.pass(4)
    expect(app.voices()).toBe(0)
    // Switched on while the pedal is already down, it takes hold at once.
    act(() => app.panel.press('piano.layer-a-on', { shift: true }))
    app.strike(62)
    app.pass(4)
    expect(app.voices()).toBe(1)
    lift()
    app.pass(4)
    expect(app.voices()).toBe(0)
  })
})

describe('pedal routing', () => {
  it('lets go of sustained notes when SUSTPED is switched off under them', async () => {
    const app = await start()
    act(() => app.port.send(0xb0, 64, 127))
    app.strike(60)
    app.pass(2)
    act(() => app.panel.press('piano.layer-a-on', { shift: true }))
    app.pass(3)
    expect(app.voices()).toBe(0)
  })
  it('shows SUSTPED and PSTICK where the panel prints them, through Shift + the layer buttons', async () => {
    const app = await start()
    const lamp = (name: string) => app.container.querySelector(`[data-led="${name}"]`)!.getAttribute('data-on')
    expect([lamp('Piano sustain pedal'), lamp('Piano pitch stick')]).toEqual(['true', 'false'])
    fireEvent.click(app.container.querySelector('[id="piano.layer-a-on"]')!, { shiftKey: true })
    fireEvent.click(app.container.querySelector('[id="piano.layer-b-on"]')!, { shiftKey: true })
    expect([lamp('Piano sustain pedal'), lamp('Piano pitch stick')]).toEqual(['false', 'true'])
    expect(app.panel.sound().piano.layers).toMatchObject({ A: { on: true }, B: { on: false } })
  })
  it('bends with the MIDI pitch wheel as with the stick', async () => {
    const app = await start()
    act(() => app.port.send(0xe0, 0x7f, 0x7f))
    expect(app.panel.get('performance.pitch-stick')).toBeCloseTo(10, 1)
    act(() => app.port.send(0xe0, 0, 0x40))
    expect(app.panel.get('performance.pitch-stick')).toBe(0)
  })
  it('says that soft and sostenuto pedals are not supported, and ignores them', async () => {
    const app = await start()
    expect(app.container.querySelector('.notes')).toHaveTextContent('soft and sostenuto pedals')
    act(() => { app.port.send(0xb0, 66, 127); app.port.send(0xb0, 67, 127) })
    app.strike(60)
    app.pass(4)
    expect(app.voices()).toBe(0)
  })
})
