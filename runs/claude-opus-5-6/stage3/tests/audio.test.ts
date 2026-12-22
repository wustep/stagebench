// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { OfflineAudioContext } from 'node-web-audio-api'
import { beforeAll, describe, expect, it } from 'vitest'
import { SAMPLES, SampleBank } from '../src/audio/sampleBank'
import { SoundEngine, softClip } from '../src/audio/soundEngine'
import { velocityGain } from '../src/audio/voice'
import { NoteLifecycle } from '../src/notes/lifecycle'
import { pinned } from './rig'

/**
 * Real rendering: the shipped recordings and the shipped engine and lifecycle, run through an actual
 * Web Audio implementation with no device. Only the clock is scripted.
 */
const RATE = 48000
let bank: SampleBank

beforeAll(async () => {
  const decoder = new OfflineAudioContext(2, 1, RATE)
  bank = new SampleBank({
    fetchAsset: async (path) => {
      const file = await readFile(`public/${path}`)
      return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer
    },
    decode: (data) => decoder.decodeAudioData(data) as unknown as Promise<AudioBuffer>,
    makeBuffer: () => { throw new Error('not needed for recordings') },
  }, () => undefined)
  await bank.load()
}, 60_000)

type Step = [at: number, action: (notes: NoteLifecycle) => void]

async function render(seconds: number, steps: Step[], source: Pick<SampleBank, 'pick'> = bank) {
  const context = pinned(new OfflineAudioContext(2, Math.round(seconds * RATE), RATE) as unknown as globalThis.OfflineAudioContext)
  let clock = 0
  const engine = new SoundEngine(context, { pick: (_, midi, velocity) => source.pick(midi, velocity) }, { clock: { now: () => clock, later: () => () => undefined } })
  const notes = new NoteLifecycle(engine.player('A'))
  for (const [at, action] of steps) {
    // A live context's clock only ever reads whole 128-frame blocks.
    clock = (Math.ceil((at * RATE) / 128) * 128) / RATE
    action(notes)
  }
  const buffer = await context.startRendering()
  // Copies: the arrays the renderer hands out point into memory that goes away with the buffer.
  const [left, right] = [new Float32Array(buffer.length), new Float32Array(buffer.length)]
  buffer.copyFromChannel(left, 0)
  buffer.copyFromChannel(right, 1)
  return {
    peak: left.reduce((max, value, i) => Math.max(max, Math.abs(value), Math.abs(right[i]!)), 0),
    mono: left.map((value, i) => (value + right[i]!) / 2),
    lastSource: engine.stats().lastSource,
  }
}
const db = (signal: Float32Array, from: number, to: number) => {
  const part = signal.subarray(Math.round(from * RATE), Math.round(to * RATE))
  return 10 * Math.log10(part.reduce((sum, value) => sum + value * value, 0) / part.length + 1e-12)
}
const on = (midi: number, velocity = 90) => (notes: NoteLifecycle) => notes.noteOn('t', midi, velocity)
const off = (midi: number) => (notes: NoteLifecycle) => notes.noteOff('t', midi)
const pedal = (down: boolean) => (notes: NoteLifecycle) => notes.setSustain('p', down)

/** Fundamental by projecting onto candidate frequencies around the expected one. */
const centsOff = (signal: Float32Array, midi: number) => {
  const part = signal.subarray(0.15 * RATE, 1.15 * RATE)
  let best = { cents: 0, power: 0 }
  for (let cents = -40; cents <= 40; cents += 2) {
    const w = (2 * Math.PI * 440 * 2 ** ((midi - 69 + cents / 100) / 12)) / RATE
    let [re, im] = [0, 0]
    part.forEach((value, i) => {
      const windowed = value * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / part.length))
      re += windowed * Math.cos(w * i)
      im += windowed * Math.sin(w * i)
    })
    const power = re * re + im * im
    if (power > best.power) best = { cents, power }
  }
  return best.cents
}

describe('rendered piano voice', () => {
  it('loads every declared recording', () => {
    expect(bank.getStatus()).toEqual({ kind: 'ready', total: SAMPLES.length })
  })
  it('sounds from a recording, promptly, and is silent with no notes', async () => {
    const silent = await render(0.5, [])
    expect(silent.peak).toBe(0)
    const note = await render(1, [[0.1, on(60)]])
    expect(note.lastSource).toBe('sample')
    expect(db(note.mono, 0, 0.099)).toBeLessThan(-100)
    expect(db(note.mono, 0.1, 0.12)).toBeGreaterThan(-60)
    expect(db(note.mono, 0.12, 0.6)).toBeGreaterThan(-45)
  })
  it('gets steadily louder with velocity, across recorded layers', async () => {
    for (const midi of [40, 60, 84]) {
      const levels = await Promise.all([15, 40, 48, 49, 70, 71, 98, 99, 127].map(async (velocity) => db((await render(0.6, [[0, on(midi, velocity)]])).mono, 0, 0.5)))
      levels.slice(1).forEach((level, i) => expect(level, `note ${midi}, step ${i}`).toBeGreaterThan(levels[i]!))
      expect(levels.at(-1)! - levels[0]!).toBeGreaterThan(15)
      expect(levels.at(-1)! - levels[0]!).toBeLessThan(45)
    }
    expect(velocityGain(127)).toBe(1)
  })
  it('changes tone, not just level, between dynamics', async () => {
    const brightness = async (velocity: number) => {
      const { mono } = await render(0.6, [[0, on(48, velocity)]])
      const slope = mono.map((value, i) => value - (mono[i - 1] ?? 0))
      return db(slope, 0, 0.5) - db(mono, 0, 0.5)
    }
    expect(await brightness(120)).toBeGreaterThan((await brightness(30)) + 2)
  })
  it('plays in tune across the keyboard', async () => {
    for (const midi of [48, 55, 61, 69, 76, 88, 95]) {
      expect(Math.abs(centsOff((await render(1.2, [[0, on(midi)]])).mono, midi)), `note ${midi}`).toBeLessThanOrEqual(6)
    }
  })
  it('keeps neighbouring notes at a similar level', async () => {
    const levels = await Promise.all(Array.from({ length: 24 }, async (_, i) => db((await render(0.6, [[0, on(48 + i)]])).mono, 0, 0.5)))
    levels.slice(1).forEach((level, i) => expect(Math.abs(level - levels[i]!), `note ${49 + i}`).toBeLessThan(3))
  })
  it('releases on note-off and keeps ringing under the pedal', async () => {
    const heldNote = await render(2, [[0, on(60)]])
    const released = await render(2, [[0, on(60)], [0.5, off(60)]])
    const pedalled = await render(2, [[0, pedal(true)], [0, on(60)], [0.5, off(60)]])
    const lifted = await render(2, [[0, pedal(true)], [0, on(60)], [0.5, off(60)], [1, pedal(false)]])
    expect(db(released.mono, 1.5, 2)).toBeLessThan(db(heldNote.mono, 1.5, 2) - 30)
    expect(db(pedalled.mono, 1.5, 2)).toBeCloseTo(db(heldNote.mono, 1.5, 2), 1)
    expect(db(lifted.mono, 0.6, 0.95)).toBeGreaterThan(db(released.mono, 0.6, 0.95) + 10)
    expect(db(lifted.mono, 1.7, 2)).toBeLessThan(db(heldNote.mono, 1.7, 2) - 30)
  })
  it('releases, repeats and steals without a click', async () => {
    const largestStep = (signal: Float32Array, from: number, to: number) => {
      let step = 0
      for (let i = Math.round(from * RATE); i < to * RATE; i++) step = Math.max(step, Math.abs(signal[i]! - signal[i - 1]!))
      return step
    }
    const plain = await render(1, [[0, on(60)]])
    const cut = await render(1, [[0, on(60)], [0.5, (notes) => notes.allNotesOff()]])
    expect(largestStep(cut.mono, 0.495, 0.6)).toBeLessThanOrEqual(largestStep(plain.mono, 0.4, 0.6) * 1.2)
    expect(db(cut.mono, 0.6, 1)).toBeLessThan(-90)
  })
  it('adds up chords through the master path without clipping', async () => {
    const chord = [40, 47, 52, 55, 59, 64, 67, 71, 76, 79]
    const one = await render(1, [[0, on(40, 127)]])
    const ten = await render(1, chord.map((midi): Step => [0, on(midi, 127)]))
    expect(db(ten.mono, 0, 1)).toBeGreaterThan(db(one.mono, 0, 1) + 4)
    expect(ten.peak).toBeLessThan(1)
    const pileUp = await render(1, Array.from({ length: 40 }, (_, i): Step => [0, on(36 + i, 127)]))
    expect(pileUp.peak).toBeLessThanOrEqual(1)
  })
  it('has a fallback that is audible, responsive and plainly not the recording', async () => {
    const none = { pick: () => null }
    const sampled = await render(1, [[0, on(60)]])
    const loud = await render(1, [[0, on(60, 110)]], none)
    const soft = await render(1, [[0, on(60, 30)]], none)
    const released = await render(1, [[0, on(60, 110)], [0.2, off(60)]], none)
    expect(loud.lastSource).toBe('synth')
    expect(db(loud.mono, 0, 0.5)).toBeGreaterThan(-45)
    expect(db(loud.mono, 0, 0.5)).toBeGreaterThan(db(soft.mono, 0, 0.5) + 6)
    expect(db(released.mono, 0.8, 1)).toBeLessThan(db(loud.mono, 0.8, 1) - 20)
    const difference = sampled.mono.map((value, i) => value - loud.mono[i]!)
    expect(db(difference, 0, 0.5)).toBeGreaterThan(-50)
  })
  it('limits smoothly: linear below the knee, never past full scale', () => {
    expect(softClip(0.5)).toBe(0.5)
    expect(softClip(-0.8)).toBe(-0.8)
    expect(softClip(4)).toBeLessThan(1)
    expect(softClip(1.2)).toBeGreaterThan(softClip(1))
  })
})
