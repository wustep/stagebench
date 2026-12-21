/** Panel bindings, routing, ownership, graph shape and cleanup through the mounted app. */
import { act, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TEST_LIBRARY, fakeDeps, type FakeAudioContext, type FakeNode } from './support/fakes'
import { byId, renderApp } from './support/renderApp'

const click = (id: string, init?: MouseEventInit) => fireEvent.click(byId(id), init)
const shiftClick = (id: string) => click(id, { shiftKey: true })
/** A momentary button, operated from the keyboard. */
const tap = (id: string, init: KeyboardEventInit = {}) => {
  fireEvent.keyDown(byId(id), { key: 'Enter', ...init })
  fireEvent.keyUp(byId(id), { key: 'Enter' })
}
const set = (id: string, key: 'Home' | 'End' | 'ArrowUp' | 'ArrowDown') => fireEvent.keyDown(byId(id), { key })
const value = (id: string) => Number(byId(id).getAttribute('aria-valuenow') ?? byId(id).getAttribute('data-value'))
const pressed = (id: string) => byId(id).getAttribute('aria-pressed') === 'true'
const lamps = (id: string) => [...document.querySelectorAll(`[data-lamp="${id}"]`)]
const lit = (id: string) => lamps(id).some((l) => l.hasAttribute('data-lit'))
const oled = () => document.querySelector('[data-oled="program"]')!.textContent!
const readout = () => document.querySelector('[data-testid="readout"]')!.textContent!
const midi = (input: { send(...d: number[]): void }, ...data: number[]) => act(() => input.send(...data))

/** Recorded or generated sample players still sounding (not the effect LFOs). */
const voices = (context: FakeAudioContext) => context.sounding().filter((n) => n.kind === 'source')

/** Every node reachable from `from`. */
function reach(from: FakeNode): Set<FakeNode> {
  const seen = new Set<FakeNode>()
  const queue = [from]
  while (queue.length) {
    for (const next of queue.pop()!.outputs) {
      if (seen.has(next) || !('outputs' in next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return seen
}

describe('piano.layers', () => {
  it('enables, focuses and disables layers with their buttons', async () => {
    await renderApp()
    expect([pressed('piano-a-on'), pressed('piano-b-on')]).toEqual([true, false])
    click('piano-b-on')
    expect([pressed('piano-a-on'), pressed('piano-b-on')]).toEqual([true, true])
    // The focused one of two layers blinks.
    expect(lamps('piano-b-on').some((l) => l.hasAttribute('data-blink'))).toBe(true)
    expect(lamps('piano-a-on').some((l) => l.hasAttribute('data-blink'))).toBe(false)
    click('piano-a-on')
    expect(pressed('piano-a-on')).toBe(true)
    expect(lamps('piano-a-on').some((l) => l.hasAttribute('data-blink'))).toBe(true)
    click('piano-a-on')
    expect([pressed('piano-a-on'), pressed('piano-b-on')]).toEqual([false, true])
  })

  it('shows and edits the focused layer’s own settings', async () => {
    await renderApp()
    click('piano-type')
    click('piano-unison')
    click('piano-b-on')
    expect([value('piano-type'), value('piano-unison')]).toEqual([0, 0])
    click('piano-type')
    click('piano-type')
    expect(value('piano-type')).toBe(2)
    expect(oled()).toContain('Rhodes')
    click('piano-a-on')
    expect([value('piano-type'), value('piano-unison')]).toEqual([1, 1])
    expect(oled()).toContain('KW Upright')
  })

  it('selects models within the type with the dial', async () => {
    await renderApp()
    click('piano-type')
    click('piano-type')
    set('piano-model', 'ArrowUp')
    expect(oled()).toContain('Wurlitzer')
    set('piano-model', 'ArrowUp')
    expect(oled()).toContain('Rhodes')
  })

  it('owns voices per layer: switching one off leaves the other sounding', async () => {
    const { input, context } = await renderApp()
    click('piano-b-on')
    midi(input, 0x90, 60, 100)
    expect(voices(context)).toHaveLength(2)
    click('piano-b-on')
    act(() => context.advance(0.1))
    expect(voices(context)).toHaveLength(1)
    midi(input, 0x80, 60, 0)
    act(() => context.advance(2))
    expect(voices(context)).toHaveLength(0)
  })

  it('stops the right keys after an octave change, and cleans up completely', async () => {
    const { input, context } = await renderApp()
    const baseline = context.connected().length
    midi(input, 0x90, 60, 100)
    tap('piano-octave-up')
    expect(oled()).toContain('Oct +1')
    midi(input, 0x90, 64, 100)
    midi(input, 0x80, 60, 0)
    midi(input, 0x80, 64, 0)
    act(() => context.advance(3))
    expect(voices(context)).toHaveLength(0)
    expect(context.connected()).toHaveLength(baseline)
  })

  it('silences everything it owns when the section is switched off', async () => {
    const { input, context } = await renderApp()
    midi(input, 0x90, 60, 100)
    click('piano-on')
    act(() => context.advance(0.1))
    expect(voices(context)).toHaveLength(0)
    midi(input, 0x90, 64, 100)
    expect(voices(context)).toHaveLength(0)
  })

  it('lets go of a bent pitch stick when the window loses focus', async () => {
    const { input } = await renderApp()
    midi(input, 0xe0, 127, 127)
    expect(value('pitch-stick')).toBe(1)
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(value('pitch-stick')).toBe(0)
  })

  it('binds the layer faders and Master Level', async () => {
    const { context } = await renderApp()
    /** Where each gain is heading: its last ramp target, else its value. */
    const gains = () =>
      context.nodes.filter((n) => n.kind === 'gain').map((n) => n.gain.events.at(-1)?.value ?? n.gain.value)
    const before = gains()
    set('piano-a-level', 'ArrowDown')
    expect(gains().filter((v, i) => v !== before[i])).toHaveLength(1)
    set('master-level', 'Home')
    const after = gains()
    expect(after.filter((v, i) => v !== before[i])).toHaveLength(2)
    expect(after[0]).toBe(0)
    expect(readout()).toContain('Master level 0.0')
  })
})

describe('piano.velocity-controls', () => {
  it('cycles each control and lights its printed lamps', async () => {
    await renderApp()
    click('piano-kb-touch')
    expect(readout()).toContain('KB touch: Medium')
    click('piano-dyn-comp')
    click('piano-unison')
    click('piano-timbre')
    click('piano-acoustics')
    expect([value('piano-kb-touch'), value('piano-dyn-comp'), value('piano-unison'), value('piano-timbre')]).toEqual([1, 1, 1, 1])
    for (const id of ['piano-kb-touch', 'piano-dyn-comp', 'piano-unison', 'piano-timbre', 'piano-acoustics']) {
      expect(lit(id), id).toBe(true)
    }
  })

  it('offers Dyno timbres only on electric pianos', async () => {
    await renderApp()
    for (let i = 0; i < 4; i += 1) click('piano-timbre')
    expect(value('piano-timbre')).toBe(0)
    click('piano-type')
    click('piano-type')
    for (let i = 0; i < 5; i += 1) click('piano-timbre')
    expect(byId('piano-timbre')).toHaveAccessibleDescription('Dyno 2')
  })
})

describe('piano.pedals', () => {
  const state = () => document.querySelector('[data-testid="sustain-state"]')!.textContent

  it('sustains from the screen, the keyboard and MIDI, only while SUSTPED is on', async () => {
    const { input, context, getByRole } = await renderApp()
    const controls = [
      [() => fireEvent.click(getByRole('button', { name: 'Sustain pedal' })), () => fireEvent.click(getByRole('button', { name: 'Sustain pedal' }))],
      [() => fireEvent.keyDown(document.body, { code: 'Space' }), () => fireEvent.keyUp(document.body, { code: 'Space' })],
      [() => midi(input, 0xb0, 64, 127), () => midi(input, 0xb0, 64, 0)],
    ] as const
    expect(lit('piano-sustped')).toBe(true)
    for (const [down, up] of controls) {
      down()
      midi(input, 0x90, 60, 90)
      midi(input, 0x80, 60, 0)
      act(() => context.advance(0.5))
      expect(voices(context)).toHaveLength(1)
      up()
      act(() => context.advance(2))
      expect(voices(context)).toHaveLength(0)
    }
    shiftClick('piano-a-on')
    expect(lit('piano-sustped')).toBe(false)
    expect(pressed('piano-a-on')).toBe(true)
    midi(input, 0xb0, 64, 127)
    expect(state()).toContain('SUSTPED off')
    midi(input, 0x90, 60, 90)
    midi(input, 0x80, 60, 0)
    act(() => context.advance(2))
    expect(voices(context)).toHaveLength(0)
  })

  it('releases sustained notes when SUSTPED is switched off under a held pedal', async () => {
    const { input, context } = await renderApp()
    midi(input, 0xb0, 64, 127)
    midi(input, 0x90, 60, 90)
    midi(input, 0x80, 60, 0)
    shiftClick('piano-a-on')
    act(() => context.advance(2))
    expect(voices(context)).toHaveLength(0)
  })

  it('toggles PSTICK with Shift + layer B and bends from the stick and MIDI', async () => {
    const { input, context } = await renderApp()
    midi(input, 0x90, 60, 90)
    const [source] = voices(context)
    midi(input, 0xe0, 127, 127)
    expect(source!.detune.events).toEqual([])
    click('program-shift')
    expect(pressed('program-shift')).toBe(true)
    click('piano-b-on')
    expect(pressed('program-shift')).toBe(false)
    expect(pressed('piano-b-on')).toBe(false)
    expect(lit('piano-pstick')).toBe(true)
    expect(source!.detune.events.at(-1)!.value).toBeCloseTo(200, 0)
    midi(input, 0xe0, 0, 64)
    expect(source!.detune.events.at(-1)!.value).toBe(0)
  })
})

describe('piano.fallback', () => {
  const failing = (match: string) => (url: string) =>
    url.startsWith(match) ? Promise.reject(new Error('404')) : Promise.resolve(new ArrayBuffer(8))

  it('labels a missing primary model and never reports the library ready', async () => {
    const { input, context, getByRole } = await renderApp({ fetchSample: failing('u/') })
    const status = getByRole('status', { name: 'Piano status' })
    expect(status).toHaveAttribute('data-phase', 'fallback')
    expect(status).toHaveTextContent('3 of 18 samples failed')
    expect(oled()).toContain('READY')
    click('piano-type')
    expect(oled()).toContain('FALLBACK')
    expect(oled()).toContain('Piano not found')
    expect(document.querySelector('.section-piano')).toHaveClass('type-alert')
    midi(input, 0x90, 60, 90)
    expect(context.sources().map((n) => n.kind)).toEqual(['oscillator', 'oscillator', 'oscillator'])
  })

  it('reports a failed load-on-demand model the same way', async () => {
    const { getByRole } = await renderApp({ fetchSample: failing('w/') })
    click('piano-type')
    click('piano-type')
    await act(async () => {
      set('piano-model', 'ArrowUp')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(oled()).toContain('Piano not found')
    expect(getByRole('status', { name: 'Piano status' })).toHaveTextContent('Wurlitzer EP200 not found')
  })

  it('loads load-on-demand sets only when first selected', async () => {
    const fetchSample = vi.fn(async () => new ArrayBuffer(8))
    await renderApp({ fetchSample })
    expect(fetchSample).toHaveBeenCalledTimes(18)
    await act(async () => {
      set('piano-model', 'ArrowUp')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(fetchSample).toHaveBeenCalledTimes(19)
    expect(Object.keys(TEST_LIBRARY)).toContain('cp80')
  })
})

describe('effects.graph', () => {
  const allOn = () => {
    for (const id of ['fx-mod1-on', 'fx-mod2-on', 'fx-delay-on', 'fx-amp-on', 'fx-comp-on', 'fx-reverb-on']) click(id)
  }

  it('uses one context, and only the limiter reaches the destination', async () => {
    const { context, deps } = fakeDeps()
    const createContext = vi.fn(deps.createContext)
    const app = await renderApp({ ...deps, createContext })
    allOn()
    click('fx-amp-model')
    expect(createContext).toHaveBeenCalledTimes(1)
    const into = (target: FakeNode) => context.nodes.filter((n) => n.outputs.has(target))
    const last = into(context.destination)
    expect(last).toHaveLength(1)
    expect(last[0]!.kind).toBe('shaper')
    const master = into(last[0]!)
    expect(master).toHaveLength(1)
    expect(master[0]!.kind).toBe('gain')
    app.unmount()
  })

  it('runs Mod 1, Mod 2, Delay, Amp, Compressor, Reverb, level and Rotary in that order', async () => {
    const { context, input } = await renderApp()
    // One recognisable node per unit: panner, all-pass, delay, amp shaper, compressor, convolver.
    allOn()
    click('fx-mod2-type')
    click('fx-mod2-type')
    click('fx-mod2-type')
    click('fx-mod2-type') // Chorus -> Phaser
    for (let i = 0; i < 4; i += 1) click('fx-amp-model') // To Rotary
    midi(input, 0x90, 60, 100)
    const source = voices(context)[0]!
    const downstream = [...reach(source)]
    const first = (test: (n: FakeNode) => boolean) => downstream.find(test)!
    const chain = [
      first((n) => n.kind === 'panner'),
      first((n) => n.kind === 'filter' && n.type === 'allpass' && n.frequency.value === 220),
      first((n) => n.kind === 'delay' && n.delayTime.value > 0.2),
      first((n) => n.kind === 'filter' && n.type === 'lowshelf' && n.frequency.value === 100),
      first((n) => n.kind === 'compressor'),
      first((n) => n.kind === 'convolver'),
      first((n) => n.kind === 'merger'),
    ]
    chain.forEach((node, i) => expect(node, `stage ${i}`).toBeDefined())
    for (let i = 1; i < chain.length; i += 1) {
      expect(reach(chain[i - 1]!).has(chain[i]!), `${i - 1} -> ${i}`).toBe(true)
      expect(reach(chain[i]!).has(chain[i - 1]!), `${i} -/-> ${i - 1}`).toBe(false)
    }
    expect(reach(chain.at(-1)!).has(context.destination)).toBe(true)
    expect(lit('rotary-active')).toBe(true)
  })

  it('returns node counts to baseline after effects are switched off, and on unmount', async () => {
    const { context, input, unmount } = await renderApp()
    const baseline = context.connected().length
    const running = () => context.sounding().length
    allOn()
    expect(context.connected().length).toBeGreaterThan(baseline)
    for (let i = 0; i < 6; i += 1) click('fx-reverb-type')
    allOn()
    expect(context.connected()).toHaveLength(baseline)
    act(() => context.advance(0.1))
    expect(running()).toBe(0)
    allOn()
    for (let i = 0; i < 4; i += 1) click('fx-amp-model')
    midi(input, 0x90, 60, 100)
    unmount()
    context.advance(10)
    expect(context.sounding()).toHaveLength(0)
    expect(context.connected()).toHaveLength(0)
    expect(context.state).toBe('closed')
  })

  it('tears down effects still fading when the app unmounts', async () => {
    const { context, unmount } = await renderApp({ schedule: () => {} })
    await act(async () => {
      fireEvent.pointerDown(document.body)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    click('fx-mod1-on')
    click('fx-mod1-on')
    unmount()
    expect(context.connected()).toHaveLength(0)
    expect(context.sounding()).toHaveLength(0)
  })

  it('crossfades instead of switching while audio is running', async () => {
    const scheduled: (() => void)[] = []
    const { context } = await renderApp({ schedule: (run) => scheduled.push(run) })
    await act(async () => {
      fireEvent.pointerDown(document.body)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    click('fx-reverb-on')
    click('fx-reverb-on')
    expect(scheduled).toHaveLength(1)
    expect(context.nodes.filter((n) => n.gain.events.some((e) => e.type === 'target')).length).toBeGreaterThan(0)
    scheduled.forEach((run) => run())
    expect(context.nodes.find((n) => n.kind === 'convolver')!.outputs.size).toBe(0)
  })
})

describe('effects.routing', () => {
  const global = (id: string) => lit(id)

  it('follows layer focus: each layer has its own effect settings', async () => {
    await renderApp()
    click('fx-reverb-on')
    set('fx-reverb-mix', 'End')
    click('piano-b-on')
    expect(pressed('fx-reverb-on')).toBe(false)
    expect(value('fx-reverb-mix')).toBe(6.5)
    expect([lit('fx-focus-a'), lit('fx-focus-b')]).toEqual([false, true])
    click('piano-a-on')
    expect(pressed('fx-reverb-on')).toBe(true)
    expect(value('fx-reverb-mix')).toBe(10)
  })

  it('moves focus by hand with the Piano button, and away to Organ and Synth and back', async () => {
    await renderApp()
    tap('fx-focus-piano')
    expect([lit('fx-focus-a'), lit('fx-focus-b')]).toEqual([false, true])
    tap('fx-focus-organ')
    expect([lit('fx-focus-a'), lit('fx-focus-b')]).toEqual([false, false])
    expect(lit('fx-focus-organ-lamp')).toBe(true)
    tap('fx-focus-synth')
    expect(lit('fx-focus-synth-0')).toBe(true)
    // Coming back keeps the piano layer that had focus.
    tap('fx-focus-piano')
    expect([lit('fx-focus-a'), lit('fx-focus-b')]).toEqual([false, true])
    tap('fx-focus-piano')
    expect([lit('fx-focus-a'), lit('fx-focus-b')]).toEqual([true, false])
  })

  it('group mode shares every unit between the piano layers', async () => {
    await renderApp()
    click('fx-mod1-on')
    tap('fx-focus-piano', { shiftKey: true })
    expect([lit('fx-focus-a'), lit('fx-focus-b')]).toEqual([true, true])
    set('fx-mod1-amount', 'End')
    click('piano-b-on')
    expect([pressed('fx-mod1-on'), value('fx-mod1-amount')]).toEqual([true, 10])
    // Leaving the group keeps the settings, which then drift apart again.
    click('fx-shift')
    tap('fx-focus-piano')
    click('fx-mod1-on')
    click('piano-a-on')
    expect(pressed('fx-mod1-on')).toBe(true)
  })

  it('global mode applies one Delay, Compressor or Reverb to all layers', async () => {
    await renderApp()
    for (const unit of ['delay', 'comp', 'reverb']) {
      click(`fx-${unit}-on`)
      shiftClick(`fx-${unit}-on`)
      expect(global(`fx-${unit}-global`), unit).toBe(true)
      expect(pressed(`fx-${unit}-on`), unit).toBe(true)
    }
    set('fx-delay-mix', 'End')
    click('piano-b-on')
    expect([pressed('fx-delay-on'), pressed('fx-comp-on'), pressed('fx-reverb-on')]).toEqual([true, true, true])
    expect(value('fx-delay-mix')).toBe(10)
    click('fx-mod1-on')
    click('piano-a-on')
    expect(pressed('fx-mod1-on')).toBe(false)
  })

  it('bypasses every effect with the Layer Effects button', async () => {
    const { context } = await renderApp()
    const baseline = context.connected().length
    click('fx-reverb-on')
    click('fx-delay-on')
    const active = context.connected().length
    click('fx-on')
    expect(context.connected()).toHaveLength(baseline)
    click('fx-on')
    expect(context.connected()).toHaveLength(active)
    expect(pressed('fx-reverb-on')).toBe(true)
  })

  it('reaches the second functions: ping pong, fast compression, EQ-only cycle', async () => {
    await renderApp()
    shiftClick('fx-delay-filter')
    expect(lit('fx-delay-pingpong')).toBe(true)
    expect(value('fx-delay-filter')).toBe(0)
    click('fx-shift')
    fireEvent.keyDown(byId('fx-comp-amount'), { key: 'Enter' })
    expect(lit('fx-comp-fast')).toBe(true)
    for (let i = 0; i < 6; i += 1) click('fx-amp-model')
    expect(byId('fx-amp-model')).toHaveAccessibleDescription('HP filter')
    click('fx-amp-model')
    expect(byId('fx-amp-model')).toHaveAccessibleDescription('EQ only')
  })

  it('sets the delay time by tapping', async () => {
    let now = 0
    await renderApp({ clock: () => now })
    for (const at of [0, 500, 1000]) {
      now = at
      tap('fx-delay-tap')
    }
    expect(readout()).toContain('500 ms')
    set('fx-delay-tempo', 'ArrowUp')
    expect(readout()).not.toContain('500 ms')
  })

  it('Shift + Transpose is Panic: notes and ringing tails stop', async () => {
    const scheduled: (() => void)[] = []
    const { input, context, getByTestId } = await renderApp({ schedule: (run) => scheduled.push(run) })
    click('fx-delay-on')
    midi(input, 0xb0, 64, 127)
    midi(input, 0x90, 60, 100)
    const before = context.nodes.filter((n) => n.kind === 'delay' && n.outputs.size > 0)
    shiftClick('transpose')
    act(() => context.advance(0.1))
    expect(voices(context)).toHaveLength(0)
    expect(getByTestId('sustain-state')).toHaveTextContent('Sustain up')
    // The old delay line fades and is then torn down; a fresh one takes over afterwards.
    act(() => {
      while (scheduled.length) scheduled.shift()!()
    })
    expect(context.nodes.filter((n) => n.kind === 'delay' && n.outputs.size > 0).length).toBe(before.length)
    expect(before.length).toBeGreaterThan(0)
    for (const node of before) expect(node.outputs.size).toBe(0)
    expect(pressed('transpose')).toBe(false)
  })
})
