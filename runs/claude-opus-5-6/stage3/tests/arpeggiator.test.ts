// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { StepClock, notesAt, placeAt, reach, type ArpNote } from '../src/audio/arpeggiator'
import type { SampleSource } from '../src/audio/soundEngine'
import { TempoClock, randomFrom } from '../src/audio/tempo'
import type { PanelStore } from '../src/hardware/panelState'
import { ARP_DIVISIONS, SYNTH_LAYER, arpBpm, editSynthGroup, rangeSemitones, type SynthLayer } from '../src/state/synth'
import { bandDb, db, difference, envelope, largestStep, off, on, pedal, render, set, toneDb, type Rendering, type Step } from './rig'

const NOTHING: SampleSource = { pick: () => null }
const HZ = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
type Arp = SynthLayer['arp']
const ARP: Arp = { run: true, mode: 'Arp', rate: 6, sync: false, range: 0, direction: 'Up', kbSync: true }
const note = (midi: number): ArpNote => ({ midi, velocity: 90, gain: 1 })
const CHORD = [57, 61, 64]
const OCTAVE = 45 / 27 // the knob's "1" mark

/** A sine synth with a short release, arpeggiating; `clock` sets the Master Clock. */
const arp = (change: Partial<Arp> = {}, clock = 120, more: (panel: PanelStore) => void = () => undefined) => (panel: PanelStore) => {
  panel.press('piano.section-on')
  panel.press('synth.section-on')
  panel.press('synth.waveform', { shift: true })
  panel.set('synth.soft-dial-2', 0) // Pure
  panel.set('synth.soft-dial-3', 0) // Sine
  panel.set('synth.layer-a-level', 10)
  panel.change((sound) => ({ ...editSynthGroup(editSynthGroup(sound, 'ampEnv', { release: 4, velocity: 0 }), 'arp', { ...ARP, ...change }), clock }))
  more(panel)
}
const chord: Step[] = CHORD.map((midi) => [0, on(midi)])
const play = (change: Partial<Arp> = {}, clock = 120, steps: Step[] = chord, seconds = 2) => render(NOTHING, seconds, steps, arp(change, clock))
/** Start times of notes: where silence turns into sound. */
const onsets = (take: Rendering, window = 0.005) => envelope(take.mono, window).flatMap((level, i, all) => (level > -45 && (i === 0 || all[i - 1]! <= -45) ? [i * window] : []))
/** Which of the notes sounds in each step of `seconds`. */
const sequence = (take: Rendering, seconds: number, count: number, notes: readonly number[], from = 0) => Array.from({ length: count }, (_, i) => {
  const [start, end] = [from + i * seconds + 0.01, from + (i + 0.5) * seconds]
  return notes.filter((midi) => toneDb(take.mono, HZ(midi), start, end) > -40)
})
const gaps = (times: number[]) => times.slice(1).map((time, i) => time - times[i]!)

describe('which notes', () => {
  it('goes up, down, both ways without repeating the ends, or at random', () => {
    const places = (direction: Arp['direction'], count = 8) => { const random = randomFrom(1); return Array.from({ length: count }, (_, step) => placeAt(step, 4, direction, random)) }
    expect(places('Up')).toEqual([0, 1, 2, 3, 0, 1, 2, 3])
    expect(places('Down')).toEqual([3, 2, 1, 0, 3, 2, 1, 0])
    expect(places('Up/Down')).toEqual([0, 1, 2, 3, 2, 1, 0, 1])
    expect(new Set(places('Random', 60)).size).toBe(4)
    expect(places('Random', 60)).toEqual(places('Random', 60))
  })
  it('reaches from the played notes to four octaves above, in semitones between', () => {
    expect([0, 45, 103, 167, 225, 270].map((degrees) => rangeSemitones(degrees / 27))).toEqual([0, 12, 24, 36, 48, 48])
    expect(reach([note(57), note(64)], 0).map(({ midi }) => midi)).toEqual([57, 64])
    expect(reach([note(57), note(64)], OCTAVE).map(({ midi }) => midi)).toEqual([57, 64, 69, 76])
    expect(reach([note(57), note(64)], OCTAVE / 2).map(({ midi }) => midi)).toEqual([57, 64, 69])
  })
  it('plays whole chords in Poly mode, stepping through inversions', () => {
    const steps = Array.from({ length: 5 }, (_, step) => notesAt(step, CHORD.map(note), { ...ARP, mode: 'Poly', range: OCTAVE }, Math.random).map(({ midi }) => midi))
    expect(steps).toEqual([[57, 61, 64], [61, 64, 69], [64, 69, 73], [69, 73, 76], [57, 61, 64]])
  })
  it('keeps the velocity of the key each note comes from', () => {
    expect(reach([{ ...note(57), velocity: 20 }, { ...note(64), velocity: 120 }], OCTAVE).map(({ velocity }) => velocity)).toEqual([20, 120, 20, 120])
  })
})

describe('when they sound', () => {
  it('has a clock that never slips, even over a tempo change', () => {
    const master = new TempoClock(120)
    const steps = new StepClock(master)
    const settings = { ...ARP, sync: true, rate: 10 * (ARP_DIVISIONS.findIndex(([name]) => name === '1/16') / (ARP_DIVISIONS.length - 1)) }
    const times: number[] = []
    steps.restart(settings, 0, true)
    for (let now = 0; now < 2; now += 0.0213) steps.advance(settings, now, now + 0.1, (at) => times.push(at))
    master.setTempo(60, 2)
    for (let now = 2; now < 4; now += 0.0213) steps.advance(settings, now, now + 0.1, (at) => times.push(at))
    const spaces = gaps(times)
    expect(times[0]).toBe(0)
    for (const space of spaces.slice(0, 14)) expect(space).toBeCloseTo(0.125, 9)
    for (const space of spaces.slice(-6)) expect(space).toBeCloseTo(0.25, 9)
  })
  it('plays the chord in order at the rate of the knob', async () => {
    // Eighth notes: two steps to a beat.
    const seconds = 30 / arpBpm(6)
    const take = await play({}, 120)
    const times = onsets(take)
    expect(times).toHaveLength(Math.ceil(2 / seconds))
    for (const gap of gaps(times)) expect(Math.abs(gap - seconds)).toBeLessThanOrEqual(0.0051)
    expect(sequence(take, seconds, 6, CHORD)).toEqual([[57], [61], [64], [57], [61], [64]])
  })
  it('follows the Master Clock in note values', async () => {
    const rate = (name: string) => (10 * ARP_DIVISIONS.findIndex(([each]) => each === name)) / (ARP_DIVISIONS.length - 1)
    for (const [name, clock, seconds] of [['1/8', 120, 0.25], ['1/8', 240, 0.125], ['1/16', 120, 0.125], ['1/4T', 100, 0.4]] as const) {
      const times = onsets(await play({ sync: true, rate: rate(name) }, clock))
      for (const gap of gaps(times)) expect(Math.abs(gap - seconds), `${name} at ${clock}`).toBeLessThanOrEqual(0.0051)
      expect(times.length).toBeGreaterThanOrEqual(Math.floor(2 / seconds))
    }
  })
  it('starts with the key when KB Sync is on, else on the beat', async () => {
    const sync = { sync: true, rate: (10 * 4) / 7 } // 1/8 at 120 BPM: a step each quarter of a second
    const late = CHORD.map((midi): Step => [0.1, on(midi)])
    expect(onsets(await play({ ...sync, kbSync: true }, 120, late))[0]).toBeCloseTo(0.1, 1)
    expect(onsets(await play({ ...sync, kbSync: false }, 120, late))[0]).toBeCloseTo(0.25, 2)
  })
  it('plays the same thing every time, Random included', async () => {
    const [one, two] = await Promise.all([play({ direction: 'Random', range: 5 }), play({ direction: 'Random', range: 5 })])
    expect(difference(one!.mono, two!.mono)).toBeLessThan(-80)
  })
})

describe('starting and stopping', () => {
  const seconds = 30 / arpBpm(6)
  // Steps are handed to the audio clock a tenth of a second ahead, so the keys count until then.
  it('changes its notes with the keys and falls silent with the last one', async () => {
    const take = await play({}, 120, [[0, on(57)], [2 * seconds - 0.15, on(64)], [2 * seconds - 0.14, off(57)], [1.2, off(64)]])
    expect(sequence(take, seconds, 3, CHORD)).toEqual([[57], [57], [64]])
    expect(db(take.mono, 1.35, 2)).toBeLessThan(-90)
    expect(take.stage.engine.stepping).toBe(false)
  })
  it('goes on over the sustain pedal and KB Hold', async () => {
    const pedalled = await play({}, 120, [[0, pedal(true)], ...chord, ...CHORD.map((midi): Step => [0.3, off(midi)]), [1.2, pedal(false)]])
    expect(db(pedalled.mono, 0.6, 1.1)).toBeGreaterThan(-30)
    expect(db(pedalled.mono, 1.5, 2)).toBeLessThan(-90)
    const held = await render(NOTHING, 2, [...chord, ...CHORD.map((midi): Step => [0.3, off(midi)]), [1.2, set('synth.kb-hold', 0)]], arp({}, 120, (panel) => panel.press('synth.kb-hold')))
    expect(db(held.mono, 0.6, 1.1)).toBeGreaterThan(-30)
    expect(db(held.mono, 1.5, 2)).toBeLessThan(-90)
  })
  it('hands held keys over when it is switched on and off', async () => {
    const take = await render(NOTHING, 2, [...chord, [0.5, set('synth.arp-run', 1)], [1.3, set('synth.arp-run', 0)]], arp({ run: false }))
    const sounding = (from: number, to: number) => CHORD.filter((midi) => toneDb(take.mono, HZ(midi), from, to) > -40).length
    expect(sounding(0.1, 0.4)).toBe(3)
    expect(sequence(take, seconds, 3, CHORD, 0.5).map((notes) => notes.length)).toEqual([1, 1, 1])
    expect(sounding(1.5, 1.9)).toBe(3)
  })
  it('leaves nothing running after Panic', async () => {
    const take = await play({}, 120, [...chord, [0.7, ({ panel }) => panel.press('program.transpose', { shift: true })]])
    expect(db(take.mono, 0.9, 2)).toBeLessThan(-90)
    expect(take.stage.engine.stepping).toBe(false)
  })
  it('never clicks', async () => {
    const take = await play({ mode: 'Poly', range: OCTAVE })
    const steady = await render(NOTHING, 1, [57, 61, 64, 69, 73, 76].map((midi) => [0, on(midi)]), arp({ run: false }))
    expect(largestStep(take.mono, 0, 2)).toBeLessThan(2.5 * largestStep(steady.mono, 0.3, 0.9))
  })
})

describe('gate', () => {
  const held = (range: number, more: Partial<Arp> = {}) => play({ mode: 'Gate', sync: true, rate: (10 * 4) / 7, range, ...more }, 120)
  it('chops held notes at the arpeggiator rate, harder with the knob turned up', async () => {
    const [soft, hard] = await Promise.all([held(1), held(10)])
    const depth = (take: Rendering) => { const levels = envelope(take.mono, 0.025, 1, 2); return Math.max(...levels) - Math.min(...levels) }
    expect(depth(hard!)).toBeGreaterThan(40)
    expect(depth(soft!)).toBeGreaterThan(4)
    expect(depth(soft!)).toBeLessThan(20)
    const times = onsets(hard!)
    expect(times.length).toBeGreaterThanOrEqual(7)
    for (const gap of gaps(times)) expect(Math.abs(gap - 0.25)).toBeLessThanOrEqual(0.011)
    // The same notes all along: the gate moves the level, not the pitch.
    for (const midi of CHORD) expect(toneDb(hard!.mono, HZ(midi), 0, 2)).toBeGreaterThan(-40)
  })
  it('opens again when it is switched off', async () => {
    const take = await render(NOTHING, 2, [...chord, [1, set('synth.arp-run', 0)]], arp({ mode: 'Gate', range: 10 }))
    const levels = envelope(take.mono, 0.05, 1.1, 1.9)
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(3)
  })
  it('does not add anything at the edges but a short ramp', async () => {
    const take = await held(10)
    expect(bandDb(take.mono, 4000, 12000, 0, 2) - db(take.mono)).toBeLessThan(-35)
    expect(SYNTH_LAYER.arp.run).toBe(false)
  })
})
