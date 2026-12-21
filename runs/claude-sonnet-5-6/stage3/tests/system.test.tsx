/** system.integration and hardware.bindings. */
import { act, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CONTROLS } from '../src/hardware/layout'
import { createBindings } from '../src/panel/bindings'
import { LIMITED, UNSUPPORTED } from '../src/panel/unsupported'
import { lfoHz } from '../src/audio/mapping'
import { divisionFor } from '../src/state/clock'
import { effective } from '../src/state/effective'
import { factoryBank } from '../src/state/factory'
import { selectProgram, STORAGE_KEY } from '../src/state/programs'
import { type Bank, defaultSound, patchChain, patchLayer, SYNTH_BUS, type SoundState } from '../src/state/sound'
import { type Change, magnitude, peak, rms, slice, soundWith } from './support/offline'
import { click, memoryStorage, midi, oled, readout, shiftClick, tap, turn, value } from './support/panel'
import { FakeAudioContext } from './support/fakes'
import { renderApp } from './support/renderApp'
import { down, organOnly, perform, synthOnly, up } from './support/system'

describe('system.integration', () => {
  it('plays piano, organ and synth from one AudioContext and one output', async () => {
    const fakes = await renderApp()
    const createContext = vi.spyOn(fakes.deps, 'createContext')
    click('organ-on')
    click('synth-on')
    const before = fakes.context.sources().length
    midi(fakes.input, 0x90, 60, 100)
    const kinds = new Set(fakes.context.sources().slice(before).map((n) => n.kind))
    // Recorded piano, additive organ and synth oscillators.
    expect([...kinds]).toEqual(expect.arrayContaining(['source', 'oscillator']))
    expect(createContext).not.toHaveBeenCalled()
    const toOutput = fakes.context.nodes.filter((n) => n.outputs.has(fakes.context.destination))
    expect(toOutput).toHaveLength(1)
  })

  it('creates exactly one AudioContext for the whole instrument and closes it', async () => {
    const context = new FakeAudioContext()
    const createContext = vi.fn(() => context as unknown as BaseAudioContext)
    const app = await renderApp({ createContext })
    click('program-4')
    midi(app.input, 0x90, 40, 100)
    midi(app.input, 0x90, 72, 100)
    expect(createContext).toHaveBeenCalledTimes(1)
    app.unmount()
    expect(context.state).toBe('closed')
  })

  it('sends mod wheel and expression pedal from MIDI to the instrument', async () => {
    const { input } = await renderApp()
    midi(input, 0xb0, 1, 90)
    expect(value('mod-wheel')).toBe(90)
    midi(input, 0xb0, 11, 64)
    expect(screen.getByRole<HTMLInputElement>('slider', { name: /control pedal/i }).value).toBe('64')
  })

  it('silences every section with Panic (Shift + Transpose)', async () => {
    const { context, input } = await renderApp()
    click('program-6')
    click('organ-on')
    click('synth-on')
    midi(input, 0xb0, 64, 127)
    for (const note of [48, 60, 64]) midi(input, 0x90, note, 100)
    const playing = context.sounding().length
    shiftClick('transpose')
    act(() => context.advance(5))
    midi(input, 0xb0, 64, 0)
    expect(context.sounding().length).toBeLessThan(playing - 5)
    expect(document.querySelectorAll('[data-midi][data-held]')).toHaveLength(0)
  })

  it('releases timers, listeners and the context on unmount', async () => {
    const stop = vi.fn()
    const ticker = vi.fn(() => stop)
    const app = await renderApp({ ticker })
    expect(ticker).not.toHaveBeenCalled()
    click('synth-on')
    click('synth-arp-run')
    expect(ticker).toHaveBeenCalledTimes(1)
    app.unmount()
    expect(stop).toHaveBeenCalled()
    expect(app.context.state).toBe('closed')
    expect(app.input.onmidimessage).toBeNull()
  })

  it('renders every factory program audibly and without clipping', async () => {
    const bank = factoryBank()
    for (let slot = 0; slot < 14; slot += 1) {
      const sound: SoundState = selectProgram({ ...defaultSound(), bank }, slot, false)
      const { left, right } = await perform([down(48, 110), down(60, 110), down(64, 110)], { seconds: 1.5, sound })
      const name = bank.programs[slot]!.name
      expect(rms(slice(left, 0, 1.5)), name).toBeGreaterThan(0.004)
      expect(Math.max(peak(left), peak(right)), name).toBeLessThanOrEqual(1)
    }
  }, 120_000)
})

describe('hardware.bindings', () => {
  const bindings = createBindings({ now: () => 0, command: () => {} })
  const bound = Object.keys(bindings)
  const ids = CONTROLS.map((c) => c.id)

  it('binds every control, or lists it as excluded: no third kind', () => {
    expect(ids.filter((id) => !bound.includes(id)).sort()).toEqual(Object.keys(UNSUPPORTED).sort())
    expect(bound.filter((id) => !ids.includes(id))).toEqual([])
    expect(Object.keys(LIMITED).every((id) => bound.includes(id))).toBe(true)
  })

  /** Everything but the message line and the dial's own position. */
  const substance = ({ readout: _, mode, ...rest }: SoundState) => JSON.stringify({ ...rest, ...mode, dials: null })

  it('changes the instrument state from every bound control', () => {
    // A state in which every function has something to act on: a second
    // program is selected and the synth display is on its filter page.
    const base = selectProgram(defaultSound(), 1, false)
    // It also carries an unstored edit, which re-selecting the program discards.
    const edited = patchLayer(base, 0, { unison: 2 })
    const start: SoundState = { ...edited, mode: { ...base.mode, synthPage: 'filter' } }
    const operate = (id: string) => {
      const binding = bindings[id]!
      if (binding.press) return binding.press(start)
      const control = CONTROLS.find((c) => c.id === id)!
      if (control.kind === 'button') {
        // Momentary: what holding it down does.
        const down = binding.write!(start, 1)
        return substance(down) === substance(start) ? binding.write!(down, 0) : down
      }
      const current = binding.read(start)
      const next = binding.write!(start, current + 1)
      return substance(next) === substance(start) ? binding.write!(start, current - 1) : next
    }
    const silent = bound.filter((id) => substance(operate(id)) === substance(start))
    // The locked selector, and tap tempo, which needs a second tap.
    expect(silent).toEqual(['synth-mode', 'fx-delay-tap'])
    let time = 0
    const tapped = createBindings({ now: () => (time += 300), command: () => {} })['fx-delay-tap']!
    expect(substance(tapped.write!(tapped.write!(start, 1), 1))).not.toBe(substance(start))
  })

  it('has a working second function behind every Shift legend it binds', () => {
    const base = selectProgram(defaultSound(), 1, false)
    let undoable: SoundState = selectProgram(defaultSound(), 2, false)
    undoable = { ...undoable, split: { ...undoable.split, on: true }, morph: { wheel: { 'rotary.speed': 1 }, pedal: { 'rotary.speed': 1 } } }
    const commands: string[] = []
    const all = createBindings({ now: () => 0, command: (c) => commands.push(c) })
    const shifted = Object.entries(all).filter(([, b]) => b.shift)
    expect(shifted.length).toBeGreaterThan(20)
    for (const [id, binding] of shifted) {
      const from = id === 'solo' || id.startsWith('morph-') || id.includes('octave') ? undoable : base
      expect(binding.shift!(from), id).not.toBe(from)
    }
    expect(commands).toEqual(['panic'])
  })

  it('lists the excluded controls in the UI', async () => {
    await renderApp()
    const list = document.querySelector('[data-testid="unsupported"]')!.textContent!
    for (const reason of Object.values(UNSUPPORTED)) expect(list).toContain(reason)
    for (const reason of Object.values(LIMITED)) expect(list).toContain(reason)
  })
})

describe('system.integration: master clock, transpose and Solo', () => {
  const click60: Change = synthOnly({ wave: 'Saw', amp: { d: 1, r: 1 } })
  const synced =
    (bpm: number): Change =>
    (s) => ({ ...patchChain(s, SYNTH_BUS, 'delay', { on: true, sync: true, tempo: 2, mix: 8, feedback: 0 }), clock: { ...s.clock, bpm } })

  it('times a synced delay from the master clock', async () => {
    // Knob position 2 is a quarter note: 0.5 s at 120 BPM, 0.25 s at 240.
    for (const [bpm, echo] of [[120, 0.5], [240, 0.25]] as const) {
      expect(divisionFor(2).name).toBe('1/4')
      const { left } = await perform([down(60), up(0.05, 60)], { seconds: 1, sound: soundWith(click60, synced(bpm)) })
      const window = (from: number) => rms(slice(left, from, from + 0.04))
      expect(window(echo + 0.005), `${bpm} BPM echo`).toBeGreaterThan(window(echo - 0.08) * 20)
    }
  })

  it('resolves synced Mod 1 rate to the note value at the current tempo', () => {
    const at = (bpm: number) => {
      const state = soundWith((s) => ({ ...patchChain(s, 0, 'mod1', { sync: true, rate: 2 }), clock: { ...s.clock, bpm } }))
      return lfoHz(effective(state).fx.chains[0]!.mod1.rate)
    }
    expect(at(120)).toBeCloseTo(2, 2)
    expect(at(90)).toBeCloseTo(1.5, 2)
  })

  it('transposes what a key plays', async () => {
    const pitch = async (semitones: number) => {
      const sound = soundWith(organOnly({ drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0] }), (s) => ({
        ...s,
        transpose: { on: true, semitones },
      }))
      const { left } = await perform([down(69)], { seconds: 0.6, sound })
      const part = slice(left, 0.1, 0.6)
      return [440, 440 * 2 ** (semitones / 12)].map((hz) => magnitude(part, hz))
    }
    for (const semitones of [-5, 6]) {
      const [written, moved] = await pitch(semitones)
      expect(moved).toBeGreaterThan(written! * 10)
    }
  })

  it('sets tempo and transpose from the panel, and Solo mutes the other layers', async () => {
    let time = 0
    const storage = memoryStorage()
    await renderApp({ clock: () => time, storage })
    for (let i = 0; i < 4; i += 1) {
      tap('master-clock')
      time += 400
    }
    expect(oled()).toContain('150 BPM')
    turn('program-dial', -10)
    expect(oled()).toContain('140 BPM')
    click('transpose')
    turn('program-dial', 3)
    expect(readout()).toContain('Transpose +3')
    turn('program-dial', 20)
    expect(readout()).toContain('Transpose +6')
    // Any other button closes the dial's screen, so the dial browses again.
    click('organ-on')
    expect(oled()).toContain('Grand Concert')
    click('solo')
    expect(oled()).toContain('Solo')
    const focused = effective({ ...soundWith((s) => ({ ...s, focus: 'organ', organ: { ...s.organ, on: true } })), solo: true })
    expect([focused.piano.layers[0].on, focused.organ.layers[0].on]).toEqual([false, true])
    click('store')
    click('store')
    const data = (JSON.parse(storage.data.get(STORAGE_KEY)!) as Bank).programs[0]!.data
    expect([data.clock.bpm, data.transpose]).toEqual([140, { on: true, semitones: 6 }])
  })
})
