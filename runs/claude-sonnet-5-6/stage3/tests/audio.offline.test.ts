// @vitest-environment node
/**
 * Renders the real engine, sampler, master path and bundled samples into an
 * offline Web Audio context and measures what comes out.
 */
import { readFileSync } from 'node:fs'
import { OfflineAudioContext } from 'node-web-audio-api'
import { describe, expect, it } from 'vitest'
import { NoteEngine } from '../src/audio/noteEngine'
import { createPiano, type Piano } from '../src/audio/piano'
import { SAMPLE_ZONES } from '../src/audio/sampleMap.generated'
import type { SampleZone } from '../src/audio/types'

const RATE = 44100

const fetchSample = async (url: string) => {
  const bytes = readFileSync(`public/${url}`)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

type Script = (engine: NoteEngine) => void

interface Options {
  seconds?: number
  zones?: readonly SampleZone[]
  /** Samples are unavailable, so only the fallback can sound. */
  fail?: boolean
}

/** Plays `script` events at their times (seconds) and returns the left channel. */
async function render(events: [number, Script][], { seconds = 2, zones, fail = false }: Options = {}) {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE)
  const wanted = zones ?? SAMPLE_ZONES.grand.filter((z) => z.root >= 57 && z.root <= 78)
  // Every event is scheduled before rendering, against a clock set to its time.
  let clock = 0
  const piano: Piano = createPiano({
    now: () => clock,
    zones: { grand: wanted },
    createContext: () => context as unknown as BaseAudioContext,
    fetchSample: fail ? () => Promise.reject(new Error('offline')) : fetchSample,
  })
  await piano.load()
  const engine = new NoteEngine(piano)
  for (const [time, script] of [...events].sort((x, y) => x[0] - y[0])) {
    clock = time
    script(engine)
  }
  const buffer = await context.startRendering()
  return buffer.getChannelData(0).slice()
}

const slice = (data: Float32Array, from: number, to: number) => data.subarray(from * RATE, to * RATE)
const rms = (data: Float32Array) => Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / Math.max(1, data.length))
const db = (data: Float32Array) => 20 * Math.log10(rms(data) + 1e-9)
const peak = (data: Float32Array) => data.reduce((max, v) => Math.max(max, Math.abs(v)), 0)

const on = (note: number, velocity = 100): [number, Script] => [0, (e) => e.noteOn('t', note, velocity)]
const off = (time: number, note: number): [number, Script] => [time, (e) => e.noteOff('t', note)]

describe('rendered piano audio', () => {
  it('is silent with no notes and audible with one', async () => {
    expect(peak(await render([]))).toBe(0)
    const note = await render([on(60)])
    expect(db(slice(note, 0, 0.5))).toBeGreaterThan(-40)
    // It speaks within 10 ms of the key.
    expect(peak(note.subarray(0, 0.01 * RATE))).toBeGreaterThan(0.005)
  })

  it('gets louder and brighter with velocity', async () => {
    const levels: number[] = []
    const brightness: number[] = []
    for (const velocity of [20, 50, 80, 110, 127]) {
      const out = slice(await render([on(60, velocity)], { seconds: 0.6 }), 0, 0.4)
      levels.push(db(out))
      const difference = Float32Array.from(out, (v, i) => v - (out[i - 1] ?? 0))
      brightness.push(rms(difference) / rms(out))
    }
    levels.slice(1).forEach((level, i) => expect(level - levels[i]!).toBeGreaterThan(1.5))
    expect(levels.at(-1)! - levels[0]!).toBeGreaterThan(18)
    expect(brightness.at(-1)!).toBeGreaterThan(brightness[0]! * 1.3)
  })

  it('tunes to equal temperament', async () => {
    // The top strings are recorded 19 to 24 cents sharp, so their correction shows.
    for (const note of [60, 69, 96, 99]) {
      const zones = SAMPLE_ZONES.grand.filter((z) => z.root === Math.round(note / 3) * 3)
      const out = slice(await render([on(note)], { zones }), 0.05, 0.6)
      const magnitude = (frequency: number) => {
        let re = 0
        let im = 0
        out.forEach((v, i) => {
          const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / out.length)
          re += v * window * Math.cos((2 * Math.PI * frequency * i) / RATE)
          im += v * window * Math.sin((2 * Math.PI * frequency * i) / RATE)
        })
        return Math.hypot(re, im)
      }
      const nominal = 440 * 2 ** ((note - 69) / 12)
      let best = { cents: -99, level: 0 }
      for (let cents = -40; cents <= 40; cents += 1) {
        const level = magnitude(nominal * 2 ** (cents / 1200))
        if (level > best.level) best = { cents, level }
      }
      expect(Math.abs(best.cents), `note ${note}`).toBeLessThanOrEqual(5)
    }
  })

  it('is damped by note-off', async () => {
    const held = await render([on(60)])
    const released = await render([on(60), off(0.5, 60)])
    expect(db(slice(held, 1, 1.5)) - db(slice(released, 1, 1.5))).toBeGreaterThan(40)
    expect(db(slice(held, 0.1, 0.4))).toBeCloseTo(db(slice(released, 0.1, 0.4)), 1)
  })

  it('rings on under the sustain pedal until it lifts', async () => {
    const out = await render(
      [
        [0, (e) => e.setSustain('p', true)],
        on(60),
        off(0.3, 60),
        [1.2, (e) => e.setSustain('p', false)],
      ],
      { seconds: 2.4 },
    )
    const held = await render([on(60)], { seconds: 2.4 })
    expect(db(slice(out, 0.6, 1.1))).toBeCloseTo(db(slice(held, 0.6, 1.1)), 1)
    expect(db(slice(held, 1.8, 2.3)) - db(slice(out, 1.8, 2.3))).toBeGreaterThan(40)
  })

  it('releases without a click', async () => {
    const out = await render([on(60), off(0.5, 60)])
    const jump = (from: number, to: number) => {
      const data = slice(out, from, to)
      return data.reduce((max, v, i) => Math.max(max, i ? Math.abs(v - data[i - 1]!) : 0), 0)
    }
    expect(jump(0.49, 0.53)).toBeLessThanOrEqual(jump(0.4, 0.49) * 1.2)
  })

  it('plays a hard ten-note chord without reaching full scale', async () => {
    const chord = [48, 52, 55, 60, 64, 67, 72, 76, 79, 84]
    const out = await render(
      chord.map((n) => on(n, 127)),
      { zones: SAMPLE_ZONES.grand.filter((z) => z.layer === 13 && z.root >= 48 && z.root <= 84) },
    )
    expect(peak(out)).toBeLessThan(0.95)
    expect(db(slice(out, 0, 0.4))).toBeGreaterThan(db(slice(await render([on(60, 127)]), 0, 0.4)) + 5)
  })

  it('sends every voice through the master clipper', async () => {
    const out = await render(Array.from({ length: 40 }, (_, i) => on(48 + i, 127)), { fail: true, seconds: 0.5 })
    expect(peak(out)).toBeLessThanOrEqual(1)
  })

  it('keeps a labelled fallback audible, and it is not the piano sample', async () => {
    const sample = slice(await render([on(60)]), 0, 1)
    const fallback = slice(await render([on(60)], { fail: true }), 0, 1)
    expect(db(fallback)).toBeGreaterThan(-40)
    const difference = Float32Array.from(sample, (v, i) => v - fallback[i]!)
    expect(rms(difference)).toBeGreaterThan(rms(sample) * 0.5)
  })

  it('renders different notes differently and stops all of them on panic', async () => {
    const c = slice(await render([on(60)]), 0, 0.5)
    const g = slice(await render([on(67)]), 0, 0.5)
    expect(rms(Float32Array.from(c, (v, i) => v - g[i]!))).toBeGreaterThan(rms(c) * 0.5)
    const panic = await render([on(60), on(67), [0.5, (e) => e.allNotesOff()]], { seconds: 1 })
    expect(db(slice(panic, 0.6, 1))).toBeLessThan(-80)
  })
})
