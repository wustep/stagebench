import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { controls, displays, keys, sections, variant } from './hardware'
import { connect } from './inputs'
import { Notes } from './notes'
import { audioDevice } from './audio'

afterEach(cleanup)
function fake() {
  const releases: ReturnType<typeof vi.fn>[] = []
  const play = vi.fn((_n: number, _v: number) => {
    const release = vi.fn()
    releases.push(release)
    return { release }
  })
  const audio = { play, close: vi.fn(), silence: vi.fn(), unlock: vi.fn() }
  return { audio, releases }
}
function setup() {
  const { audio, releases } = fake()
  const app = render(<App environment={{ device: () => audio, win: window }} />)
  return { ...app, audio, releases }
}

it('lays out 43 contiguous white keys with 30 shorter accidentals over their joins', () => {
  expect(keys).toHaveLength(73)
  expect(keys.map((k) => k.midi)).toEqual(Array.from({ length: 73 }, (_, i) => 28 + i))
  expect([keys[0].name, keys[72].name]).toEqual(['E1', 'E7'])
  expect(variant.action).toBe('hammer action')
  const whites = keys.filter((k) => !k.black)
  expect(whites).toHaveLength(43)
  whites.forEach((k, i) => expect(k.left).toBeCloseTo((i * 100) / 43))
  keys.forEach((k, i) => {
    expect(k.black).toBe([1, 3, 6, 8, 10].includes(k.midi % 12))
    if (k.black) expect(k.left + k.width / 2).toBeCloseTo(keys[i + 1].left)
  })
})
it('uses one case with the corrected photo proportions, mixed controls and two narrow OLED locations', () => {
  const { container } = setup()
  expect(container.querySelectorAll('.case')).toHaveLength(1)
  expect(container.querySelector('.deck')).toHaveStyle({ height: '54%' })
  expect(container.querySelector('.bed')).toHaveStyle({ height: '46%' })
  expect(sections.map((s) => s.id)).toEqual(['performance', 'organ', 'piano', 'program', 'synth', 'effects'])
  const landmarks = [/Pitch stick/, /Percussion/, /Timbre/, /Morph assign/, /Filter/, /Compressor/]
  sections.forEach((s, i) => {
    expect(s.x).toEqual(i ? sections[i - 1].end : 0)
    expect((s.end - s.x) / 1730).toBeCloseTo([0.14, 0.2, 0.085, 0.125, 0.25, 0.2][i], 2)
    const group = controls.filter((c) => c.band === s.id)
    expect(group.length).toBeGreaterThanOrEqual([6, 18, 11, 20, 30, 26][i])
    expect(group.some((c) => landmarks[i].test(c.name))).toBe(true)
  })
  expect(controls.filter((c) => c.kind === 'drawbar')).toHaveLength(9)
  expect(controls.filter((c) => c.kind === 'fader')).toHaveLength(7)
  expect(controls.filter((c) => /^Program \d/.test(c.name))).toHaveLength(8)
  expect(new Set(controls.map((c) => c.id)).size).toBe(controls.length)
  expect(displays.map((d) => d.section)).toEqual(['program', 'synth'])
  expect(screen.getAllByRole('img')).toHaveLength(2)
})
it('moves decorative controls without changing displays, peers, notes or pedal', () => {
  const { audio } = setup()
  const before = screen.getAllByRole('img').map((el) => el.innerHTML)
  const master = screen.getByRole('slider', { name: 'Master level' })
  fireEvent.keyDown(master, { key: 'Home' })
  expect(master).toHaveAttribute('aria-valuenow', '0')
  fireEvent.pointerDown(master, { button: 0, pointerId: 1, clientY: 100 })
  fireEvent.pointerMove(master, { pointerId: 1, clientY: 75 })
  fireEvent.pointerUp(master, { pointerId: 1 })
  expect(master).toHaveAttribute('aria-valuenow', '25')
  const section = document.getElementById('piano-section-on')!
  expect(section).toHaveAttribute('aria-pressed', 'true')
  fireEvent.keyDown(section, { key: 'Enter' })
  expect(section).toHaveAttribute('aria-pressed', 'false')
  const button = document.getElementById('synth-section-on')!
  fireEvent.keyDown(button, { key: 'Enter' })
  expect(button).toHaveAttribute('aria-pressed', 'true')
  expect(document.getElementById('organ-section-on')).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getAllByRole('img').map((el) => el.innerHTML)).toEqual(before)
  expect(audio.play).not.toHaveBeenCalled()
  expect(audio.silence).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Sustain' })).toHaveAttribute('aria-pressed', 'false')
})
it('routes independent fingers, pointer cancel, computer keys and focus keys through one lifecycle', () => {
  const { audio, releases, unmount } = setup()
  const a = document.getElementById('key-28')!,
    b = document.getElementById('key-100')!
  for (const [id, key] of [a, b].entries())
    fireEvent.pointerDown(key, { pointerId: id, button: 0, pointerType: 'touch', clientY: 1 })
  expect(audio.play.mock.calls.map(([midi]) => midi)).toEqual([28, 100])
  fireEvent.pointerCancel(a, { pointerId: 0 })
  expect(a).toHaveAttribute('aria-pressed', 'false')
  expect(b).toHaveAttribute('aria-pressed', 'true')
  fireEvent.pointerUp(b, { pointerId: 1 })
  releases.forEach((fn) => expect(fn).toHaveBeenCalledOnce())
  fireEvent.keyDown(b, { key: 'Enter' })
  fireEvent.keyUp(b, { key: 'Enter' })
  expect(releases[2]).toHaveBeenCalledOnce()
  fireEvent.keyDown(window, { code: 'Space' })
  fireEvent.keyDown(window, { code: 'KeyA' })
  fireEvent.keyDown(window, { code: 'KeyA', repeat: true })
  fireEvent.keyUp(window, { code: 'KeyA' })
  expect(audio.play).toHaveBeenCalledTimes(4)
  expect(releases[3]).not.toHaveBeenCalled()
  fireEvent.keyUp(window, { code: 'Space' })
  expect(releases[3]).toHaveBeenCalledOnce()
  fireEvent.keyDown(window, { code: 'KeyW' })
  fireEvent.blur(window)
  expect(audio.silence).toHaveBeenCalledOnce()
  fireEvent.keyDown(window, { code: 'KeyW' })
  unmount()
  expect(audio.close).toHaveBeenCalledOnce()
  expect(audio.silence).toHaveBeenCalledTimes(2)
  fireEvent.keyDown(window, { code: 'KeyD' })
  expect(audio.play).toHaveBeenCalledTimes(6)
})
it('pairs repeated MIDI notes by port and channel, honors CC64 and cleans up on disconnect', async () => {
  const { audio, releases } = fake()
  const notes = new Notes(audio, vi.fn())
  const ports = ['first', 'second'].map((id) => Object.assign(new EventTarget(), { id, state: 'connected' }))
  const access = Object.assign(new EventTarget(), { inputs: new Map(ports.map((p) => [p.id, p])) })
  const report = vi.fn()
  const stop = connect(notes, audio.unlock, report, window, async () => access as unknown as MIDIAccess)
  await waitFor(() => expect(report).toHaveBeenCalledWith('MIDI · 2 connected'))
  function send(port: number, ...data: number[]) {
    ports[port].dispatchEvent(Object.assign(new Event('midimessage'), { data }))
  }
  send(0, 144, 60, 50)
  send(0, 144, 60, 112)
  send(1, 145, 60, 72)
  expect(audio.play.mock.calls.map(([, v]) => v)).toEqual([50, 112, 72])
  send(0, 144, 60, 0)
  expect(releases[0]).toHaveBeenCalledOnce()
  expect(notes.count).toBe(2)
  send(1, 177, 64, 64)
  send(1, 129, 60, 0)
  expect(notes.count).toBe(2)
  send(1, 177, 64, 63)
  expect(releases[2]).toHaveBeenCalledOnce()
  expect(releases[1]).not.toHaveBeenCalled()
  ports[0].state = 'disconnected'
  access.dispatchEvent(new Event('statechange'))
  expect(notes.count).toBe(0)
  expect(audio.silence).toHaveBeenCalledOnce()
  send(0, 144, 61, 32)
  expect(notes.count).toBe(0)
  ports[1].state = 'disconnected'
  access.dispatchEvent(new Event('statechange'))
  expect(report).toHaveBeenLastCalledWith('MIDI disconnected')
  ports[1].state = 'connected'
  access.dispatchEvent(new Event('statechange'))
  stop()
  send(1, 144, 60, 72)
  expect(notes.count).toBe(0)
})
it('reports denied MIDI and a missing audio context without claiming readiness', async () => {
  const report = vi.fn()
  const device = audioDevice(report, () => {
    throw Error()
  })
  expect(report).toHaveBeenCalledWith('Audio unavailable')
  const stop = connect(new Notes(device, vi.fn()), device.unlock, report, window, () =>
    Promise.reject(Error()),
  )
  await waitFor(() => expect(report).toHaveBeenCalledWith('MIDI denied or unavailable'))
  stop()
})
it('steals released pedal voices first then oldest held and clears pending timers', () => {
  const { audio, releases } = fake()
  const cancel = vi.fn()
  const notes = new Notes(audio, vi.fn(), 2, { after: () => cancel })
  notes.down('a', 60, 80)
  notes.down('b', 60, 90)
  notes.pedal('space', true)
  notes.up('b')
  notes.down('c', 62, 60)
  expect(releases[1]).toHaveBeenCalledWith(true)
  notes.tap(70)
  expect(releases[0]).toHaveBeenCalledWith(true)
  expect(notes.count).toBe(2)
  notes.up('a')
  expect(notes.count).toBe(2)
  notes.clear()
  expect(notes.count).toBe(0)
  expect(cancel).toHaveBeenCalledOnce()
})

it('returns keyboard, MIDI, visibility and timer ownership to baseline on teardown', async () => {
  const { audio } = fake()
  const port = Object.assign(new EventTarget(), { id: 'piano', state: 'connected' })
  const access = Object.assign(new EventTarget(), { inputs: new Map([[port.id, port]]) })
  const targets = [window as EventTarget, document as EventTarget, port, access]
  const spies = targets.map((t) => ({
    add: vi.spyOn(t, 'addEventListener'),
    remove: vi.spyOn(t, 'removeEventListener'),
  }))
  const jobs = new Set<() => void>()
  const notes = new Notes(audio, () => {}, 32, {
    after: (_, fn) => {
      jobs.add(fn)
      return () => jobs.delete(fn)
    },
  })
  const report = vi.fn()
  try {
    const stop = connect(notes, audio.unlock, report, window, async () => access as unknown as MIDIAccess)
    await waitFor(() => expect(report).toHaveBeenCalledWith('MIDI · 1 connected'))
    notes.tap(60)
    expect(jobs.size).toBe(1)
    stop()
    expect(notes.count).toBe(0)
    expect(jobs.size).toBe(0)
    for (const { add, remove } of spies) {
      expect(add).toHaveBeenCalled()
      for (const registration of add.mock.calls) expect(remove).toHaveBeenCalledWith(...registration)
    }
  } finally {
    spies.forEach(({ add, remove }) => {
      add.mockRestore()
      remove.mockRestore()
    })
  }
})
