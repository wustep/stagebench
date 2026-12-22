import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SampleSource } from '../src/audio/soundEngine'
import { SoundEngine } from '../src/audio/soundEngine'
import { randomFrom } from '../src/audio/tempo'
import { createPanelStore } from '../src/hardware/panelState'
import { CONTROLS } from '../src/hardware/surface'
import { LayeredNotes } from '../src/notes/layeredNotes'
import { PART_IDS } from '../src/state/keyboard'
import { decodeProgram, encodeProgram } from '../src/state/storage'
import { programSound } from '../src/state/programs'
import { FakeContext, type FakeNode } from './fakes'

/**
 * A player who does anything at any time: every control, notes and pedals in random order, the same for a
 * given seed. Whatever happened, letting go has to end in silence and in the graph that was there before.
 */
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const SOUND: SampleSource = { pick: (_, midi) => ({ root: midi, layer: 'test', file: 'test', seconds: 4, gainDb: 0, tuneCents: 0, buffer: { duration: 4, length: 32000, sampleRate: 8000, numberOfChannels: 1 } as AudioBuffer }) }

const isButton = ({ kind }: { kind: string }) => kind === 'toggle' || kind === 'selector'
const BUTTONS = CONTROLS.filter(isButton)
const DIALS = CONTROLS.filter((control) => !isButton(control))

function session(seed: number) {
  const random = randomFrom(seed)
  const context = new FakeContext()
  const panel = createPanelStore({ now: () => context.currentTime * 1000 })
  const engine = new SoundEngine(context as unknown as BaseAudioContext, SOUND, { state: panel.sound() })
  const notes = new LayeredNotes(engine, panel.sound())
  panel.subscribe(() => { notes.apply(panel.sound()); engine.apply(panel.sound()) })
  const pass = (seconds: number) => { for (let i = 0; i < seconds * 40; i++) { context.advance(0.025); vi.advanceTimersByTime(25); if (engine.stepping) engine.pump() } }
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)]!
  const log: string[] = []
  const move = () => {
    const dice = random()
    const midi = 28 + Math.floor(random() * 73)
    if (dice < 0.25) notes.noteOn('a', midi, 1 + Math.floor(random() * 127))
    else if (dice < 0.45) notes.noteOff('a', pick([...notes.snapshot().held, midi]))
    else if (dice < 0.5) notes.setSustain('p', random() < 0.5)
    else if (dice < 0.75) {
      const { id } = pick(BUTTONS)
      const how = { shift: random() < 0.2, hold: random() < 0.15 }
      log.push(`press ${id} ${JSON.stringify(how)}`)
      panel.press(id, how)
      if (random() < 0.5) panel.release(id)
    } else if (dice < 0.95) {
      const control = pick(DIALS)
      const [low, high] = 'min' in control ? [control.min, control.max] : [-3, 40]
      const value = low + random() * (high - low)
      log.push(`set ${control.id} ${value.toFixed(2)}`)
      panel.set(control.id, value, { shift: random() < 0.1 })
    } else panel.change((sound) => ({ ...sound, wheel: random() * 10, pedal: random() * 10 }))
    pass(random() < 0.7 ? 0.025 : 0.15)
  }
  return { context, panel, engine, notes, pass, move, log }
}
/** Every number a node was last sent to. */
const broken = (nodes: readonly FakeNode[]) => nodes.flatMap((node) => (['gain', 'offset', 'frequency', 'detune', 'Q', 'pan', 'delayTime', 'playbackRate'] as const)
  .filter((name) => ![node[name].value, ...node[name].targets.flatMap(({ target, at, tau }) => [target, at, tau])].every(Number.isFinite)).map((name) => `${node.kind}.${name}`))

describe('a player who does anything', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('session %i ends in silence', (seed) => {
    const { context, panel, engine, notes, pass, move, log } = session(seed)
    for (let i = 0; i < 300; i++) move()
    expect(broken(context.nodes)).toEqual([])
    // What is on the panel can always be stored and read back.
    const program = { name: 'Any', sound: programSound(panel.sound()) }
    expect(decodeProgram(encodeProgram(program), program)).toEqual(program)
    // Every key and pedal up, KB Hold off: the notes end by themselves.
    notes.setSustain('p', false)
    for (const midi of notes.snapshot().held) notes.noteOff('a', midi)
    panel.change((sound) => ({ ...sound, synth: { ...sound.synth, kbHold: false } }))
    pass(75)
    expect(PART_IDS.filter((id) => notes.owned(id) > 0), log.slice(-12).join('\n')).toEqual([])
    expect(Object.entries(engine.audit()).filter(([, { voices }]) => voices > 0).map(([id]) => id)).toEqual([])
    expect(engine.stepping).toBe(false)
    // And the instrument still plays, then goes quiet again without growing.
    const standing = context.connected()
    for (let i = 0; i < 20; i++) { notes.noteOn('a', 40 + i, 90); pass(0.05); notes.noteOff('a', 40 + i) }
    pass(75)
    expect(context.connected()).toBe(standing)
    engine.dispose()
    // An LFO that was running takes a moment to fade.
    pass(0.2)
    expect(context.connected()).toBe(0)
  })
})
