// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { SampleSource } from '../src/audio/soundEngine'
import type { PanelStore } from '../src/hardware/panelState'
import { BINDINGS } from '../src/state/bindings'
import { MOD_DIVISIONS } from '../src/state/sound'
import {
  ENV_STEPS, FILTER_TYPES, LFO_DESTINATIONS, LFO_WAVES, SYNTH_PAGES, VIBRATO_MODES, VOICE_MODES, WAVES, WAVE_CATEGORIES, attackSeconds, cutoffHz, decaySeconds, editSynthGroup, editSynthLayer, releaseSeconds,
  type SynthLayer, type SynthLayerId, type WaveName,
} from '../src/state/synth'
import { bandDb, db, difference, envelope, largestStep, off, on, render, set, toneDb, type Rendering, type Step } from './rig'

const NOTHING: SampleSource = { pick: () => null }
const HZ = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
type Change = { [K in keyof SynthLayer]?: SynthLayer[K] extends object ? Partial<SynthLayer[K]> : SynthLayer[K] }
/** Changes a layer from its plain starting sound. */
export const layer = (id: SynthLayerId, change: Change) => (panel: PanelStore) => panel.change((sound) => Object.entries(change).reduce(
  (state, [key, value]) => (typeof value === 'object' ? editSynthGroup(state, key as 'filter', value as object, id) : editSynthLayer(state, { [key]: value }, id)), sound))
/** Synth layer A alone, from Sound Init: open filter, no modulation, organ-like envelope. */
const synth = (change: Change = {}) => (panel: PanelStore) => {
  panel.press('piano.section-on')
  panel.press('synth.section-on')
  panel.press('synth.waveform', { shift: true })
  panel.set('synth.layer-a-level', 10)
  layer('A', { wave: 'Saw', ampEnv: { velocity: 0, release: 0 }, ...change })(panel)
}
const A3 = 57
const play = (change: Change = {}, steps: readonly Step[] = [[0, on(A3)]], seconds = 1) => render(NOTHING, seconds, steps, synth(change))
/** Levels of the first harmonics, relative to the strongest. */
const harmonics = (take: Rendering, midi = A3, count = 10, from = 0.3, to = 0.9) => {
  const levels = Array.from({ length: count }, (_, n) => toneDb(take.mono, HZ(midi) * (n + 1), from, to))
  return levels.map((level) => level - Math.max(...levels))
}
/** The strongest pitch near a note, in cents from it. */
const cents = (signal: Float32Array, midi: number, from: number, to: number, reach = 1300, step = 20) => {
  let best = { at: 0, level: -Infinity }
  for (let at = -reach; at <= reach; at += step) { const level = toneDb(signal, HZ(midi + at / 100), from, to); if (level > best.level) best = { at, level } }
  return best.at
}
/** Frequency from upward zero crossings, for following a pure tone over time. */
const pitchTrack = (signal: Float32Array, step: number, from: number, to: number) => Array.from({ length: Math.round((to - from) / step) }, (_, i) => {
  const [start, end] = [Math.round((from + i * step) * 48000), Math.round((from + (i + 1) * step) * 48000)]
  let [first, last, count] = [0, 0, 0]
  for (let n = Math.max(1, start); n < end; n++) if (signal[n - 1]! < 0 && signal[n]! >= 0) { const at = n - signal[n]! / (signal[n]! - signal[n - 1]!); if (!count++) first = at; last = at }
  return count > 1 ? ((count - 1) * 48000) / (last - first) : 0
})
const range = (values: number[]) => Math.max(...values) - Math.min(...values)

describe('oscillators', () => {
  it('gives each pure wave its own harmonics', async () => {
    const [sine, triangle, saw, square, pulse33, pulse10] = (await Promise.all(WAVES.Pure.slice(0, 6).map((wave) => play({ wave })))).map((take) => harmonics(take))
    expect(sine!.slice(1).every((level) => level < -55)).toBe(true)
    for (const n of [1, 3, 5]) { expect(triangle![n]).toBeLessThan(-50); expect(square![n]).toBeLessThan(-45) }
    expect(triangle![2]).toBeCloseTo(-19.1, 0)
    expect(square![2]).toBeCloseTo(-9.5, 0)
    saw!.forEach((level, n) => expect(level, `saw ${n + 1}`).toBeCloseTo(-20 * Math.log10(n + 1), 0))
    // A third-width pulse lacks every third harmonic; a tenth-width one hardly falls off at first.
    expect(pulse33![2]).toBeLessThan(-28)
    expect(pulse10![3]).toBeGreaterThan(-3)
    expect(pulse10![9]).toBeLessThan(-30)
  })
  it('makes white noise that is flat and without pitch', async () => {
    const take = await play({ wave: 'White Noise' })
    const bands = [[200, 400], [800, 1600], [3200, 6400]].map(([low, high]) => bandDb(take.mono, low!, high!, 0.1, 0.9))
    expect(bands[1]! - bands[0]!).toBeCloseTo(3, -1)
    expect(bands[2]! - bands[1]!).toBeCloseTo(3, -1)
    expect(range(harmonics(take))).toBeLessThan(25)
  })
  it('offers every waveform of every category through the display, all audible and all different', async () => {
    const names = WAVE_CATEGORIES.flatMap((category) => WAVES[category] as readonly WaveName[])
    const takes = await Promise.all(names.map((wave) => play({ wave, oscCtrl: 4 })))
    takes.forEach((take, i) => {
      expect(db(take.mono, 0.2, 0.9), names[i]).toBeGreaterThan(-36)
      expect(take.peak, names[i]).toBeLessThan(0.6)
      for (let j = 0; j < i; j++) expect(difference(take.mono, takes[j]!.mono, 0.2, 0.9), `${names[i]} / ${names[j]}`).toBeGreaterThan(-20)
    })
    const { stage: { panel } } = takes[0]!
    const seen: string[] = []
    panel.press('synth.waveform')
    for (const [at, category] of WAVE_CATEGORIES.slice(0, 4).entries()) {
      panel.set('synth.soft-dial-2', at)
      WAVES[category].forEach((_, wave) => { panel.set('synth.soft-dial-3', wave); seen.push(panel.sound().synth.layers.A.wave) })
    }
    panel.set('synth.soft-dial-1', 1)
    seen.push(panel.sound().synth.layers.A.wave)
    expect(seen).toEqual(names)
  })
  it('plays the note that is asked for, coarse and fine tuning included', async () => {
    expect(Math.abs(cents((await play({ wave: 'Sine' })).mono, A3, 0.2, 0.9, 40, 1))).toBeLessThanOrEqual(1)
    expect(cents((await play({ wave: 'Sine', coarse: 7, fine: -30 })).mono, A3, 0.2, 0.9)).toBeCloseTo(660, -1)
    expect(cents((await play({ wave: 'Sine', octave: -1 })).mono, A3, 0.2, 0.9)).toBeCloseTo(-1200, -1)
  })
  it('sweeps the synced oscillator with Osc Ctrl while the pitch stays', async () => {
    const [low, high] = await Promise.all([play({ wave: 'Sync Saw', oscCtrl: 0 }), play({ wave: 'Sync Saw', oscCtrl: 8 })])
    // The strongest harmonic climbs towards the slave's own pitch; the spacing stays that of the note.
    expect(harmonics(low!).indexOf(0)).toBe(0)
    expect(harmonics(high!).indexOf(0)).toBeGreaterThan(3)
    expect(toneDb(high!.mono, HZ(A3) * 6.5, 0.3, 0.9) - toneDb(high!.mono, HZ(A3) * 7, 0.3, 0.9)).toBeLessThan(-20)
  })
  it('spreads the Multi and Super stacks with Osc Ctrl', async () => {
    for (const wave of ['Multi Saw', 'Super Saw', 'Super Square'] as const) {
      const [tight, wide] = await Promise.all([play({ wave, oscCtrl: 0 }), play({ wave, oscCtrl: 9 })])
      const beside = (take: Rendering) => toneDb(take.mono, HZ(A3) * 2 ** (30 / 1200), 0.1, 1) - toneDb(take.mono, HZ(A3), 0.1, 1)
      expect(beside(wide!) - beside(tight!), wave).toBeGreaterThan(10)
      // Detuned copies beat against each other and fill the stereo picture.
      expect(difference(wide!.left, wide!.right), wave).toBeGreaterThan(-20)
    }
    const [plain, octave] = await Promise.all([play({ wave: 'Multi Saw' }), play({ wave: 'Multi Saw 8ve' })])
    expect(harmonics(octave!)[1]! - harmonics(plain!)[1]!).toBeGreaterThan(2)
  })
  it('adds FM sidebands at multiples of the partial, more with Osc Ctrl', async () => {
    const [pure, some, much] = await Promise.all([0, 1, 5].map((oscCtrl) => play({ wave: 'FM 2-op', partial: 2, oscCtrl }))) // modulator at twice the carrier
    expect(harmonics(pure!).slice(1).every((level) => level < -55)).toBe(true)
    expect(harmonics(some!)[2]).toBeGreaterThan(-25)
    expect(harmonics(some!)[1]).toBeLessThan(-45)
    expect(harmonics(much!)[6]!).toBeGreaterThan(harmonics(some!)[6]! + 15)
  })
  it('thickens and widens with Unison', async () => {
    const takes = await Promise.all(([0, 1, 2, 3] as const).map((unison) => play({ voice: { unison } })))
    const width = takes.map((take) => difference(take.left, take.right))
    expect(width[0]).toBeLessThan(-80)
    for (let i = 1; i < 4; i++) expect(width[i]).toBeGreaterThan(width[i - 1]!)
    const levels = takes.map((take) => db(take.mono, 0.1, 1))
    expect(range(levels)).toBeLessThan(6)
  })
})

describe('filter', () => {
  const noise = (filter: Partial<SynthLayer['filter']>, more: Change = {}) => play({ wave: 'White Noise', filter: { on: true, ...filter }, ...more })
  /** Level an octave band around `hz` gets. */
  const at = (take: Rendering, hz: number) => toneBand(take, hz)
  const toneBand = (take: Rendering, hz: number) => bandDb(take.mono, hz / 1.2, hz * 1.2, 0.1, 0.9)
  const FREQ = 5.67 // about 1 kHz
  it('has four types with the slopes they are named after', async () => {
    expect(cutoffHz(FREQ)).toBeCloseTo(1000, -2)
    const [open, lp12, lp24, hp, bp] = await Promise.all([noise({ on: false }), ...FILTER_TYPES.map((type) => noise({ type, freq: FREQ }))])
    const gain = (take: Rendering, hz: number) => at(take, hz) - at(open!, hz)
    expect(gain(lp12!, 200)).toBeCloseTo(0, -0.5)
    expect(gain(lp12!, 4000)).toBeLessThan(-14)
    expect(gain(lp24!, 4000)).toBeLessThan(gain(lp12!, 4000) - 6)
    expect(gain(hp!, 200)).toBeLessThan(-14)
    expect(gain(hp!, 5000)).toBeGreaterThan(-3)
    expect(gain(bp!, 1000)).toBeGreaterThan(gain(bp!, 150) + 6)
    expect(gain(bp!, 1000)).toBeGreaterThan(gain(bp!, 7000) + 6)
  })
  it('peaks with resonance and opens with Freq', async () => {
    const [flat, sharp] = await Promise.all([noise({ freq: FREQ, res: 0 }), noise({ freq: FREQ, res: 9 })])
    expect(at(sharp!, 1000) - at(flat!, 1000)).toBeGreaterThan(9)
    const [closed, open] = await Promise.all([noise({ freq: 2 }), noise({ freq: 8 })])
    expect(at(open!, 2000) - at(closed!, 2000)).toBeGreaterThan(30)
  })
  it('follows the keyboard by a third, two thirds, or all of the way', async () => {
    /** Where the filter lets half through, two octaves above C4. */
    const cutoff = async (tracking: 0 | 1 | 2 | 3) => {
      const take = await render(NOTHING, 1, [[0, on(84)]], synth({ wave: 'White Noise', filter: { freq: 4.5, tracking, type: 'LP24' } }))
      const open = await render(NOTHING, 1, [[0, on(84)]], synth({ wave: 'White Noise', filter: { on: false } }))
      for (let hz = 150; hz < 12000; hz *= 1.06) if (at(take, hz) - at(open, hz) < -9) return hz
      return Infinity
    }
    const found = await Promise.all(([0, 1, 2, 3] as const).map(cutoff))
    const octaves = found.map((hz) => Math.log2(hz / found[0]!))
    octaves.forEach((octave, i) => expect(Math.abs(octave - (2 * i) / 3), `tracking ${i}`).toBeLessThan(0.35))
  })
  it('gets dirtier with each Drive step', async () => {
    const takes = await Promise.all(([0, 1, 2, 3] as const).map((drive) => play({ wave: 'Sine', filter: { drive } })))
    const third = takes.map((take) => harmonics(take)[2]!)
    expect(third[0]).toBeLessThan(-55)
    for (let i = 1; i < 4; i++) expect(third[i]).toBeGreaterThan(third[i - 1]! + 2)
    expect(range(takes.map((take) => db(take.mono, 0.2, 0.9)))).toBeLessThan(3)
  })
  it('does nothing at all when off', async () => {
    const [one, two] = await Promise.all([play({ filter: { on: false } }), play({ filter: { on: false, freq: 1, res: 9 } })])
    expect(difference(one!.mono, two!.mono)).toBeLessThan(-90)
  })
})

describe('envelopes', () => {
  it('spans the times of the spec', () => {
    expect([attackSeconds(0), attackSeconds(ENV_STEPS)]).toEqual([0.001, 10])
    expect(decaySeconds(ENV_STEPS)).toBe(Infinity)
    expect(decaySeconds(ENV_STEPS - 1)).toBeCloseTo(30, 0)
    expect(releaseSeconds(ENV_STEPS)).toBeCloseTo(15, 0)
  })
  it('shapes level over attack, decay or sustain, and release', async () => {
    // Step 42 is about 630 ms; the decay of step 30 half a second.
    const slow = await play({ wave: 'Sine', ampEnv: { attack: 42 } })
    const rise = envelope(slow.mono, 0.05, 0, 1)
    expect(rise[2]! - rise[12]!).toBeLessThan(-8)
    expect(Math.abs(rise[14]! - rise[18]!)).toBeLessThan(0.3)
    const falling = await play({ wave: 'Sine', ampEnv: { decay: 30 } })
    expect(db(falling.mono, 0, 0.05) - db(falling.mono, 0.6, 0.7)).toBeGreaterThan(25)
    const [short, long] = await Promise.all([10, 45].map((release) => play({ wave: 'Sine', ampEnv: { release } }, [[0, on(A3)], [0.3, off(A3)]], 1)))
    expect(db(short!.mono, 0.45, 0.55)).toBeLessThan(-90)
    expect(db(long!.mono, 0.45, 0.55)).toBeGreaterThan(-32)
    short!.settle()
    expect(short!.stage.notes.owned('synthA')).toBe(0)
  })
  it('answers velocity as much as its setting says', async () => {
    const spread = await Promise.all(([0, 1, 2, 3] as const).map(async (velocity) => {
      const [soft, hard] = await Promise.all([30, 120].map((force) => play({ wave: 'Sine', ampEnv: { velocity } }, [[0, on(A3, force)]])))
      return db(hard!.mono, 0.2, 0.9) - db(soft!.mono, 0.2, 0.9)
    }))
    expect(spread[0]).toBeCloseTo(0, 1)
    for (let i = 1; i < 4; i++) expect(spread[i]).toBeGreaterThan(spread[i - 1]! + 2)
  })
  it('opens the filter by amount, and further for a harder key', async () => {
    const treble = async (change: Change, force = 127) => bandDb((await play({ filter: { freq: 3 }, ...change }, [[0, on(A3, force)]])).mono, 1500, 6000, 0.05, 0.3)
    const [none, some, quick] = await Promise.all([treble({ filterEnv: { amount: 0 } }), treble({ filterEnv: { amount: 6, decay: ENV_STEPS } }), treble({ filterEnv: { amount: 6, decay: 5 } })])
    expect(some!).toBeGreaterThan(none! + 25)
    expect(quick!).toBeLessThan(some! - 15)
    const [soft, hard] = await Promise.all([30, 127].map((force) => treble({ filterEnv: { amount: 6, decay: ENV_STEPS, velocity: true } }, force)))
    expect(hard!).toBeGreaterThan(soft! + 10)
  })
  it('bends the pitch up or down with Env To Pitch, and Osc Ctrl otherwise', async () => {
    const pitch = async (amount: number) => pitchTrack((await play({ wave: 'Sine', oscEnv: { amount, toPitch: true, attack: 0, decay: 30 } })).mono, 0.05, 0, 1)
    const [up, down] = await Promise.all([pitch(5), pitch(-5)])
    expect(up![1]).toBeGreaterThan(HZ(A3) * 1.15)
    expect(down![1]).toBeLessThan(HZ(A3) * 0.87)
    expect(up!.at(-1)! / HZ(A3)).toBeCloseTo(1, 1)
    const ctrl = await play({ wave: 'FM 2-op', oscCtrl: 0, oscEnv: { amount: 6, decay: 20 } })
    expect(harmonics(ctrl, A3, 6, 0, 0.1)[1]).toBeGreaterThan(-25)
    expect(harmonics(ctrl, A3, 6, 0.7, 1)[1]).toBeLessThan(-35)
  })
})

describe('LFO', () => {
  const RATE_5HZ = 6.9
  const wobble = async (lfo: Partial<SynthLayer['lfo']>, more: Change = {}, setup: (panel: PanelStore) => void = () => undefined, seconds = 2) => {
    const take = await render(NOTHING, seconds, [[0, on(A3)]], (panel) => { synth({ wave: 'Sine', lfo: { rate: RATE_5HZ, amount: 5, ...lfo }, ...more })(panel); setup(panel) })
    return pitchTrack(take.mono, 0.02, 0.1, seconds).map((hz) => 1200 * Math.log2(hz / HZ(A3)))
  }
  it('has five shapes', async () => {
    const tracks = await Promise.all(LFO_WAVES.map((wave) => wobble({ wave, destination: 'Osc Pitch', rate: 5.5 })))
    for (const [i, track] of tracks.entries()) {
      expect(range(track), LFO_WAVES[i]).toBeGreaterThan(200)
      for (let j = 0; j < i; j++) expect(Math.max(...track.map((value, n) => Math.abs(value - tracks[j]![n]!))), `${LFO_WAVES[i]} / ${LFO_WAVES[j]}`).toBeGreaterThan(150)
    }
    // The saws fall and rise: most steps of one go down, of the other up.
    const downs = (track: number[]) => track.filter((value, i) => i > 0 && value < track[i - 1]!).length / track.length
    expect(downs(tracks[1]!)).toBeGreaterThan(0.75)
    expect(downs(tracks[2]!)).toBeLessThan(0.25)
  })
  it('reaches pitch, Osc Ctrl or the filter, or nothing', async () => {
    const change: Change = { wave: 'Sync Saw', oscCtrl: 4, filter: { freq: 5 } }
    const still = await play({ ...change, lfo: { destination: 'Off', amount: 8, rate: RATE_5HZ } })
    const moved = await Promise.all(LFO_DESTINATIONS.slice(1).map((destination) => play({ ...change, lfo: { destination, amount: 8, rate: RATE_5HZ } })))
    const zero = await play({ ...change, lfo: { destination: 'Osc Pitch', amount: 0, rate: RATE_5HZ } })
    for (const [i, take] of moved.entries()) expect(difference(still.mono, take.mono, 0.1, 0.9), LFO_DESTINATIONS[i + 1]).toBeGreaterThan(-15)
    expect(difference(still.mono, zero.mono)).toBeLessThan(-80)
    for (let i = 0; i < 3; i++) expect(difference(moved[i]!.mono, moved[(i + 1) % 3]!.mono, 0.1, 0.9)).toBeGreaterThan(-15)
  })
  it('runs at the note value of the Master Clock when synced', async () => {
    const at = async (bpm: number) => {
      const track = await wobble({ wave: 'Square', destination: 'Osc Pitch', sync: true, rate: MOD_DIVISIONS.findIndex(([name]) => name === '1/4') * 10 / (MOD_DIVISIONS.length - 1) }, {}, (panel) => panel.change((sound) => ({ ...sound, clock: bpm })), 3)
      const rises = track.flatMap((value, i) => (i > 0 && value > 0 && track[i - 1]! <= 0 ? [i * 0.02] : []))
      return (rises.length - 1) / (rises.at(-1)! - rises[0]!)
    }
    const [slow, fast] = await Promise.all([at(60), at(240)])
    expect(slow).toBeCloseTo(1, 1)
    expect(fast).toBeCloseTo(4, 1)
  })
})

describe('voice modes', () => {
  const steps: Step[] = [[0, on(57)], [0.5, on(64)], [1, off(64)], [1.5, off(57)]]
  const has = (take: Rendering, midi: number, from: number, to: number) => toneDb(take.mono, HZ(midi), from, to) > -45
  const notes = (take: Rendering, from: number, to: number) => [57, 64].filter((midi) => has(take, midi, from, to))
  it('plays chords in Poly and one note in Mono and Legato, going back to the held key', async () => {
    const [poly, mono, legato] = await Promise.all(VOICE_MODES.map((mode) => play({ wave: 'Sine', voice: { mode } }, steps, 1.8)))
    expect([notes(poly!, 0.1, 0.45), notes(poly!, 0.6, 0.95), notes(poly!, 1.1, 1.45)]).toEqual([[57], [57, 64], [57]])
    for (const take of [mono!, legato!]) expect([notes(take, 0.1, 0.45), notes(take, 0.6, 0.95), notes(take, 1.1, 1.45), notes(take, 1.6, 1.8)]).toEqual([[57], [64], [57], []])
  })
  it('restarts the envelopes in Mono but not in Legato', async () => {
    const dip = async (mode: 'Mono' | 'Legato') => {
      const take = await play({ wave: 'Sine', voice: { mode }, ampEnv: { attack: 0, decay: 30 } }, steps, 1)
      return db(take.mono, 0.5, 0.56) - db(take.mono, 0.42, 0.48)
    }
    expect(await dip('Mono')).toBeGreaterThan(15)
    expect(await dip('Legato')).toBeLessThan(3)
  })
  it('gives the low or the high key priority', async () => {
    const [last, low, high] = await Promise.all((['Off', 'Low', 'High'] as const).map((priority) => play({ wave: 'Sine', voice: { mode: 'Mono', priority } }, [[0, on(64)], [0.3, on(57)], [0.6, on(69)]], 1)))
    const heard = (take: Rendering) => [57, 64, 69].filter((midi) => has(take, midi, 0.7, 0.95))
    expect([heard(last!), heard(low!), heard(high!)]).toEqual([[69], [57], [69]])
    const played = [57, 64, 69].filter((midi) => has(high!, midi, 0.4, 0.55))
    expect(played).toEqual([64])
  })
  it('glides at a constant rate: always in Mono, only between overlapping keys in Legato, never in Poly', async () => {
    const track = async (mode: 'Poly' | 'Mono' | 'Legato', overlap: boolean, to = 69) => {
      const take = await play({ wave: 'Sine', voice: { mode, glide: 6 } }, overlap ? [[0, on(57)], [0.3, on(to)], [0.35, off(57)]] : [[0, on(57)], [0.25, off(57)], [0.3, on(to)]], 1.4)
      return pitchTrack(take.mono, 0.02, 0.3, 1.38).map((hz) => 12 * Math.log2(hz / HZ(57)))
    }
    // Knob 6 is about a third of a second per octave.
    const arrival = (semitones: number[], to: number) => semitones.findIndex((at) => Math.abs(at - to) < 0.3) * 0.02
    expect(arrival(await track('Mono', true), 12)).toBeCloseTo(0.32, 1)
    expect(arrival(await track('Mono', true, 81), 24)).toBeCloseTo(0.63, 1)
    expect(arrival(await track('Mono', false), 12)).toBeGreaterThan(0.2)
    expect(arrival(await track('Legato', true), 12)).toBeGreaterThan(0.2)
    expect(arrival(await track('Legato', false), 12)).toBeLessThan(0.05)
    expect(arrival(await track('Poly', false), 12)).toBeLessThan(0.05)
  })
  it('changes notes and lets go without clicks', async () => {
    const take = await play({ wave: 'Sine', voice: { mode: 'Legato' }, ampEnv: { release: 8 } }, [[0, on(57)], [0.3, on(60)], [0.6, on(64)], [0.9, off(64)], [0.95, off(60)], [1, off(57)]], 1.2)
    expect(largestStep(take.mono, 0.05, 1.2)).toBeLessThan(1.5 * largestStep(take.mono, 0.65, 0.88))
  })
})

describe('vibrato', () => {
  const depth = async (vibrato: Partial<SynthLayer['vibrato']>, wheel = 0, from = 0.1, to = 0.6) => {
    const take = await render(NOTHING, 2, [[0, on(81)]], (panel) => { synth({ wave: 'Sine', vibrato })(panel); panel.set('performance.mod-wheel', wheel) })
    return range(pitchTrack(take.mono, 0.02, from, to))
  }
  it('is there all the time, with the wheel, or after a delay', async () => {
    expect(await depth({ mode: 'Off', amount: 10 }, 10)).toBeLessThan(1)
    expect(await depth({ mode: 'On', amount: 5 })).toBeGreaterThan(10)
    expect(await depth({ mode: 'Wheel', amount: 5 }, 0)).toBeLessThan(1)
    expect(await depth({ mode: 'Wheel', amount: 5 }, 10)).toBeGreaterThan(10)
    expect(await depth({ mode: 'Delay', amount: 5, delay: 1 }, 0)).toBeLessThan(1)
    expect(await depth({ mode: 'Delay', amount: 5, delay: 1 }, 0, 1.4, 1.9)).toBeGreaterThan(10)
  })
  it('gets deeper with Amount and faster with Rate, 2 to 8 Hz', async () => {
    expect(await depth({ mode: 'On', amount: 9 })).toBeGreaterThan(2 * (await depth({ mode: 'On', amount: 3 })))
    const cycles = async (rate: number) => {
      const track = pitchTrack((await play({ wave: 'Sine', vibrato: { mode: 'On', amount: 6, rate } }, [[0, on(81)]], 2)).mono, 0.02, 0, 2)
      const rises = track.flatMap((hz, i) => (i > 0 && hz >= HZ(81) && track[i - 1]! < HZ(81) ? [i * 0.02] : []))
      return (rises.length - 1) / (rises.at(-1)! - rises[0]!)
    }
    expect(await cycles(2)).toBeCloseTo(2, 0)
    expect(await cycles(8)).toBeCloseTo(8, 0)
  })
  it('steps past the two settings that are not offered', async () => {
    const { stage: { panel } } = await play()
    const seen = Array.from({ length: 4 }, () => { panel.press('synth.vibrato'); return VIBRATO_MODES[panel.get('synth.vibrato')] })
    expect(seen.toSorted()).toEqual(['Delay', 'Off', 'On', 'Wheel'])
  })
})

describe('layers', () => {
  it('are three complete synths at once', async () => {
    const setup = (panel: PanelStore) => {
      synth({ wave: 'Sine' })(panel)
      for (const [id, coarse] of [['B', 7], ['C', 16]] as const) { panel.press(`synth.layer-${id.toLowerCase()}-on`); panel.press('synth.waveform', { shift: true }); layer(id, { wave: 'Sine', coarse, level: 10 })(panel) }
    }
    let voices: number[] = []
    const take = await render(NOTHING, 1, [[0, on(A3)], [0.5, ({ engine }) => { const { synthA, synthB, synthC } = engine.audit(); voices = [synthA.voices, synthB.voices, synthC.voices] }]], setup)
    for (const semitones of [0, 7, 16]) expect(toneDb(take.mono, HZ(A3 + semitones), 0.2, 0.9)).toBeGreaterThan(-40)
    expect(voices).toEqual([1, 1, 1])
    take.stage.panel.set('synth.filter-frequency', 2)
    expect(['A', 'B', 'C'].map((id) => take.stage.panel.sound().synth.layers[id as SynthLayerId].filter.freq)).toEqual([10, 10, 2])
  })
  it('have an effect chain each', async () => {
    const setup = (panel: PanelStore) => { synth({ wave: 'Sine' })(panel); panel.press('effects.focus-synth'); panel.press('effects.reverb-on') }
    const take = await render(NOTHING, 1, [[0, on(A3)]], setup)
    const { synthA } = take.stage.engine.audit()
    expect(synthA.processors).toBe(1)
    expect(take.stage.panel.sound().fx.chains.synthB.reverb.on).toBe(false)
  })
  it('open every page of the display from its red-framed button', async () => {
    const { stage: { panel } } = await play()
    const pages = [...BINDINGS.keys()].filter((id) => /^synth\.(waveform|osc-pitch|osc-envelope|filter-type|filter-envelope|amp-envelope|lfo-waveform|arp-menu|vibrato-menu)$/.test(id)).map((id) => { panel.press(id); expect(panel.get(id)).toBe(1); return panel.sound().desk.synthPage })
    expect(pages.toSorted()).toEqual([...SYNTH_PAGES].toSorted())
  })
  it('sound again after a held note was changed to another waveform', async () => {
    const take = await play({ wave: 'Sine' }, [[0, on(A3)], [0.4, ({ panel }) => layer('A', { wave: 'Square' })(panel)], [0.8, off(A3)]], 1.2)
    expect(harmonics(take, A3, 4, 0.05, 0.35)[2]).toBeLessThan(-50)
    expect(harmonics(take, A3, 4, 0.45, 0.75)[2]).toBeGreaterThan(-12)
    expect(db(take.mono, 0.95, 1.2)).toBeLessThan(-80)
  })
  it('follow a knob while a note is held', async () => {
    const take = await play({ filter: { freq: 10 } }, [[0, on(A3)], [0.5, set('synth.filter-frequency', 3)]])
    expect(bandDb(take.mono, 2000, 8000, 0.1, 0.45) - bandDb(take.mono, 2000, 8000, 0.6, 0.95)).toBeGreaterThan(25)
  })
})
