import { act, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isLive, type PanelStore } from '../src/hardware/panelState'
import { CONTROLS } from '../src/hardware/surface'
import { UNSUPPORTED_CONTROLS, UNSUPPORTED_FUNCTIONS } from '../src/hardware/unsupported'
import { locationName, programSound } from '../src/state/programs'
import { FakeMidi, FakePort, fakeStorage } from './fakes'
import { mountApp } from './render'

afterEach(() => { cleanup(); vi.useRealTimers() })

const start = async (options: Parameters<typeof mountApp>[0] = {}) => {
  const midi = new FakeMidi()
  const port = new FakePort('p', 'Keys')
  midi.plug(port)
  const app = await mountApp({ midi, ...options })
  await act(async () => { fireEvent.pointerDown(document.body, { pointerId: 9 }) })
  const down = (...notes: number[]) => act(() => { for (const note of notes) port.send(0x90, note, 90) })
  const up = (...notes: number[]) => act(() => { for (const note of notes) port.send(0x80, note, 0) })
  /** Moves the clock in the steps a browser's timers would. */
  const pass = (seconds: number) => act(() => { for (let i = 0; i < Math.ceil(seconds * 40); i++) app.context.advance(0.025) })
  const press = (id: string, how?: Parameters<PanelStore['press']>[1]) => act(() => app.panel.press(id, how))
  const set = (id: string, value: number) => act(() => app.panel.set(id, value))
  return { ...app, port, down, up, pass, press, set, voices: () => app.instrument.stats().liveVoices }
}
type App = Awaited<ReturnType<typeof start>>
/** The organ takes contacts down with a timer of the page, not the audio clock. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 200))
const at = ({ panel }: App) => locationName(panel.sound().library.at)
const readout = (app: App) => app.container.querySelector('[data-oled="program"]') ?? app.container.querySelector('.oled')!

describe('one instrument', () => {
  it('uses one audio context and one way out, with every section sounding', async () => {
    const app = await start()
    for (const id of ['organ.section-on', 'organ.layer-b-on', 'piano.layer-b-on', 'synth.section-on', 'synth.layer-b-on', 'synth.layer-c-on', 'effects.reverb-on', 'performance.rotary-organ']) app.press(id)
    app.down(48, 60, 64)
    expect(app.voices()).toBe(3 * 7)
    expect(app.createContext).toHaveBeenCalledTimes(1)
    expect(app.context.nodes.filter((node) => node.outputs.has(app.context.destination))).toHaveLength(1)
    app.up(48, 60, 64)
    app.pass(8)
    expect(app.voices()).toBe(0)
  })
  it('gives every voice node back, whatever played', async () => {
    const app = await start()
    for (const id of ['organ.section-on', 'synth.section-on']) app.press(id)
    app.down(60)
    app.up(60)
    app.pass(8)
    await settled()
    const standing = app.context.connected()
    for (let i = 0; i < 60; i++) { app.down(40 + (i % 30)); app.up(40 + (i % 30)); app.pass(0.05) }
    app.pass(8)
    await settled()
    expect(app.voices()).toBe(0)
    expect(app.context.connected()).toBe(standing)
  })
  it('keeps no arpeggio, note or node after it is taken down', async () => {
    const app = await start()
    app.press('synth.section-on')
    app.press('synth.arp-run')
    app.down(60, 64)
    const clear = vi.spyOn(globalThis, 'clearInterval')
    app.unmount()
    expect(clear).toHaveBeenCalled()
    expect(app.context.connected()).toBe(0)
    expect(app.context.state).toBe('closed')
    clear.mockRestore()
  })
  it('changes programs under held keys without leaving a note behind', async () => {
    const app = await start()
    app.down(40, 60, 72)
    for (const button of [2, 3, 5, 6, 7, 8, 1, 4]) { app.press(`program.program-${button}`); app.down(50 + button); app.pass(0.2) }
    app.press('program.layer-scene')
    app.up(40, 60, 72, ...[2, 3, 5, 6, 7, 8, 1, 4].map((button) => 50 + button))
    app.pass(20)
    expect(app.voices()).toBe(0)
  })
  it('silences everything from the panel, whoever is still holding a key', async () => {
    const app = await start()
    for (const id of ['organ.section-on', 'synth.section-on', 'synth.kb-hold']) app.press(id)
    act(() => app.port.send(0xb0, 64, 127))
    app.down(48, 60)
    app.press('program.transpose', { shift: true })
    app.pass(0.3)
    expect(app.voices()).toBe(0)
    expect(app.container.querySelectorAll('.key[data-held="true"]')).toHaveLength(0)
    app.down(62)
    expect(app.voices()).toBeGreaterThan(0)
    fireEvent.click(app.getByRole('button', { name: 'Stop all notes' }))
    app.pass(0.3)
    expect(app.voices()).toBe(0)
  })
  it('takes the wheel, control pedal and pitch stick from MIDI', async () => {
    const app = await start()
    act(() => { app.port.send(0xb0, 1, 127); app.port.send(0xb0, 11, 127); app.port.send(0xe0, 0, 127) })
    expect(app.panel.get('performance.mod-wheel')).toBeCloseTo(10, 1)
    expect(app.panel.sound().pedal).toBeCloseTo(10, 1)
    expect(app.panel.get('performance.pitch-stick')).toBeGreaterThan(9)
    expect(app.getByRole('slider', { name: 'Control pedal' })).toHaveValue('10')
    fireEvent.change(app.getByRole('slider', { name: 'Control pedal' }), { target: { value: '4' } })
    expect(app.panel.sound().pedal).toBe(4)
  })
})

describe('programs in the browser', () => {
  it('come back after a reload: stored, Live, and where the panel was left', async () => {
    const storage = fakeStorage()
    const first = await start({ storage })
    first.press('program.page-right')
    first.press('program.program-3')
    first.set('synth.filter-frequency', 7.3)
    first.press('program.store')
    first.press('program.store')
    first.press('program.live-mode')
    first.press('program.program-4')
    first.set('organ.drawbar-8', 2)
    first.press('piano.timbre')
    const wanted = programSound(first.panel.sound())
    expect(at(first)).toBe('L4')
    first.unmount()
    const second = await start({ storage })
    expect(at(second)).toBe('L4')
    expect(programSound(second.panel.sound())).toEqual(wanted)
    second.press('program.live-mode')
    expect(at(second)).toBe('2.3')
    expect(second.panel.get('synth.filter-frequency')).toBe(7.3)
    // Edits of a program that nobody stored are gone.
    second.set('synth.filter-frequency', 1)
    second.unmount()
    expect((await start({ storage })).panel.get('synth.filter-frequency')).toBe(7.3)
  })
  it('work without storage, for as long as the page is open', async () => {
    const app = await start()
    app.set('piano.layer-a-level', 3)
    app.press('program.store')
    app.press('program.program-8')
    app.press('program.store')
    app.press('program.program-1')
    app.press('program.program-8')
    expect(app.panel.get('piano.layer-a-level')).toBe(3)
  })
  it('are named by typing, Enter and Escape', async () => {
    const app = await start()
    app.press('program.store', { shift: true })
    const field = app.getByRole('textbox', { name: 'Program name' })
    expect(document.activeElement).toBe(field)
    fireEvent.change(field, { target: { value: 'Sunday Set' } })
    // Letters typed into the name are not notes.
    fireEvent.keyDown(field, { key: 'a', code: 'KeyA' })
    expect(app.voices()).toBe(0)
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(app.queryByRole('textbox', { name: 'Program name' })).toBeNull()
    app.press('program.store')
    expect(app.panel.sound().library.slots[0]!.name).toBe('Sunday Set')
    app.press('program.store', { shift: true })
    fireEvent.keyDown(app.getByRole('textbox', { name: 'Program name' }), { key: 'Escape' })
    expect(app.panel.sound().desk.store).toBeNull()
    expect(app.panel.sound().library.slots[0]!.name).toBe('Sunday Set')
  })
  it('show their name and number, and E while edited', async () => {
    const app = await start()
    expect(readout(app).textContent).toContain('Concert Grand')
    expect(readout(app).querySelector('.edited')).toBeNull()
    app.set('piano.layer-a-level', 5)
    expect(readout(app).querySelector('.edited')).not.toBeNull()
    app.set('piano.layer-a-level', 10)
    expect(readout(app).querySelector('.edited')).toBeNull()
  })
})

describe('buttons that are held', () => {
  beforeEach(() => { Element.prototype.setPointerCapture ??= () => undefined })
  it('assigns a morph for as long as the morph button is down', async () => {
    const app = await start()
    const button = app.container.querySelector<HTMLElement>('[id="program.morph-wheel"]')!
    vi.useFakeTimers()
    fireEvent.pointerDown(button, { pointerId: 3, button: 0 })
    act(() => { vi.advanceTimersByTime(600) })
    expect(app.panel.sound().desk.assign?.source).toBe('wheel')
    app.set('piano.layer-a-level', 2)
    act(() => { fireEvent.pointerUp(window, { pointerId: 3 }) })
    expect(app.panel.sound().desk.assign).toBeNull()
    expect(app.panel.get('piano.layer-a-level')).toBe(10)
    app.set('performance.mod-wheel', 10)
    expect(app.panel.describe('piano.layer-a-level')).toContain('wheel to 2.0')
  })
})

describe('honest panel', () => {
  it('has a working function or a line under Not supported for every control, never both or neither', () => {
    for (const { id } of CONTROLS) expect(isLive(id), id).toBe(!(id in UNSUPPORTED_CONTROLS))
    for (const id of Object.keys(UNSUPPORTED_CONTROLS)) expect(CONTROLS.some((control) => control.id === id), id).toBe(true)
  })
  it('lists what is missing where the player can read it', async () => {
    const { container } = await mountApp()
    for (const phrase of [...Object.values(UNSUPPORTED_CONTROLS), ...UNSUPPORTED_FUNCTIONS]) expect(container.textContent).toContain(phrase)
  })
  it('credits the pipe recordings', async () => {
    const { container } = await mountApp()
    expect(container.querySelector('a[href="https://github.com/sgossner/VCSL"]')?.closest('li, p')?.textContent).toMatch(/Simon Dalzell.*Versilian/)
  })
})
