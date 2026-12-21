/** synth.sources, synth.filter-envelopes, synth.voice-modes and synth.arp-gate on rendered audio. */
import { describe, expect, it } from 'vitest'
import { arpStep, stepSeconds } from '../src/audio/arp'
import { GATHER } from '../src/audio/synthesizer'
import { synthLayer, type Waveform, WAVEFORMS } from '../src/state/sound'
import { brightness, db, difference, magnitude, rms, slice, soundWith } from './support/offline'
import { at, down, perform, synthOnly, synthSettings, type SynthSettings, up } from './support/system'

const C3 = 130.81
const C4 = 261.63
const one = (settings: SynthSettings, { note = 48, velocity = 100, seconds = 0.7, release = 0 } = {}) =>
  perform(release ? [down(note, velocity), up(release, note)] : [down(note, velocity)], {
    seconds,
    sound: soundWith(synthOnly(settings)),
  })
const body = (d: Float32Array) => slice(d, 0.15, 0.6)

describe('synth.sources', () => {
  it('has every required waveform and renders each differently', async () => {
    const required: Waveform[] = [
      'Sine', 'Triangle', 'Saw', 'Square', 'Pulse 33', 'Pulse 10', 'White Noise', 'Sync Saw', 'Sync Square',
      'Multi Saw', 'Multi Saw 8ve', 'Super Saw', 'Super Square', 'FM 2-op',
    ]
    expect([...WAVEFORMS]).toEqual(required)
    const renders = await Promise.all(required.map((wave) => one({ wave, oscCtrl: 4 })))
    for (const [i, a] of renders.entries()) {
      expect(db(body(a.left)), required[i]).toBeGreaterThan(-45)
      for (const [j, b] of renders.entries()) {
        if (j > i) expect(difference(a, b), `${required[i]} vs ${required[j]}`).toBeGreaterThan(0.15)
      }
    }
  })

  it('lets Osc Ctrl act by category: not at all on Pure, audibly on the others', async () => {
    for (const wave of ['Saw', 'Pulse 33'] as const) {
      expect(difference(await one({ wave, oscCtrl: 0 }), await one({ wave, oscCtrl: 9 })), wave).toBeLessThan(1e-4)
    }
    for (const wave of ['Sync Saw', 'Sync Square', 'Multi Saw', 'Multi Saw 8ve', 'Super Saw', 'Super Square', 'FM 2-op'] as const) {
      expect(difference(await one({ wave, oscCtrl: 1 }), await one({ wave, oscCtrl: 8 })), wave).toBeGreaterThan(0.2)
    }
  })

  it('brightens FM with the modulation amount and raises the sync formant', async () => {
    const [lowFm, highFm] = await Promise.all([one({ wave: 'FM 2-op', oscCtrl: 0 }), one({ wave: 'FM 2-op', oscCtrl: 6 })])
    expect(brightness(body(highFm!.left))).toBeGreaterThan(brightness(body(lowFm!.left)) * 2)
    const [lowSync, highSync] = await Promise.all([one({ wave: 'Sync Saw', oscCtrl: 0 }), one({ wave: 'Sync Saw', oscCtrl: 8 })])
    expect(brightness(body(highSync!.left))).toBeGreaterThan(brightness(body(lowSync!.left)) * 1.3)
  })

  it('gives each of the three layers its own source and level', async () => {
    const sound = soundWith(
      synthOnly({ wave: 'Sine' }),
      (s) => synthSettings(s, { wave: 'Sine', octave: 1 }, 1),
      (s) => synthSettings(s, { wave: 'Sine', octave: -1, level: 5 }, 2),
    )
    const all = await perform([down(48)], { seconds: 0.7, sound })
    for (const frequency of [C3, C4, C3 / 2]) expect(magnitude(body(all.left), frequency), String(frequency)).toBeGreaterThan(0.002)
    expect(magnitude(body(all.left), C3 / 2)).toBeLessThan(magnitude(body(all.left), C3) * 0.6)
    expect(all.voices.synth).toBe(3)
  })
})

describe('synth.filter-envelopes', () => {
  const saw = (filter: SynthSettings['filter'], extra: SynthSettings = {}, options = {}) =>
    one({ wave: 'Saw', ...extra, filter }, options)

  it('has four required filter types that shape the spectrum differently', async () => {
    const renders = await Promise.all([0, 1, 2, 3, 4].map((type) => saw({ type, freq: 4.5, res: 3 })))
    for (const [i, a] of renders.entries()) {
      for (const [j, b] of renders.entries()) if (j > i) expect(difference(a, b), `${i}/${j}`).toBeGreaterThan(0.05)
    }
    const [lp24, lp12, hp] = renders
    expect(magnitude(body(lp24!.left), C3 * 20)).toBeLessThan(magnitude(body(lp12!.left), C3 * 20) / 2)
    expect(magnitude(body(hp!.left), C3)).toBeLessThan(magnitude(body(lp24!.left), C3) / 2)
  })

  it('follows frequency, resonance, drive, tracking and the on switch', async () => {
    const base = await saw({ freq: 4 })
    const open = await saw({ freq: 8 })
    expect(brightness(body(open.left))).toBeGreaterThan(brightness(body(base.left)) * 2)
    expect(difference(await saw({ freq: 4, res: 9 }), base)).toBeGreaterThan(0.2)
    expect(difference(await saw({ freq: 4, drive: 3 }), base)).toBeGreaterThan(0.2)
    expect(difference(await saw({ freq: 4, on: false }), base)).toBeGreaterThan(0.2)
    const high = { note: 72 }
    const second = (d: Float32Array) => magnitude(body(d), C4 * 4) / magnitude(body(d), C4 * 2)
    const tracked = await saw({ freq: 4, tracking: 3 }, {}, high)
    expect(second(tracked.left)).toBeGreaterThan(second((await saw({ freq: 4 }, {}, high)).left) * 2)
  })

  it('opens and closes the filter with its envelope, by amount and velocity', async () => {
    const env = await saw({ freq: 3, envAmount: 6, a: 0, d: 4 }, {}, { seconds: 1 })
    const early = brightness(slice(env.left, 0.01, 0.08))
    const late = brightness(slice(env.left, 0.8, 0.95))
    expect(early).toBeGreaterThan(late * 2)
    expect(difference(env, await saw({ freq: 3, envAmount: 0 }, {}, { seconds: 1 }))).toBeGreaterThan(0.2)
    const slow = await saw({ freq: 3, envAmount: 6, a: 4.5, d: 10 }, {}, { seconds: 1 })
    expect(brightness(slice(slow.left, 0.8, 0.95))).toBeGreaterThan(brightness(slice(slow.left, 0.05, 0.15)) * 1.5)
    const soft = await saw({ freq: 3, envAmount: 6, velocity: true }, {}, { velocity: 30 })
    const hard = await saw({ freq: 3, envAmount: 6, velocity: true }, {}, { velocity: 127 })
    expect(brightness(body(hard.left))).toBeGreaterThan(brightness(body(soft.left)) * 1.4)
  })

  it('shapes level with amp attack, decay, release and velocity', async () => {
    const plain = await one({ wave: 'Saw', amp: { a: 0, d: 10, r: 1 } }, { seconds: 1.2, release: 0.5 })
    const slow = await one({ wave: 'Saw', amp: { a: 6, d: 10, r: 1 } }, { seconds: 1.2, release: 0.5 })
    expect(rms(slice(slow.left, 0.01, 0.1))).toBeLessThan(rms(slice(plain.left, 0.01, 0.1)) / 4)
    const decaying = await one({ wave: 'Saw', amp: { d: 3 } }, { seconds: 1.2 })
    expect(db(slice(decaying.left, 0.8, 1))).toBeLessThan(db(slice(plain.left, 0.3, 0.45)) - 20)
    const ringing = await one({ wave: 'Saw', amp: { r: 6 } }, { seconds: 1.2, release: 0.5 })
    expect(db(slice(ringing.left, 0.8, 1))).toBeGreaterThan(db(slice(plain.left, 0.8, 1)) + 20)
    const soft = await one({ wave: 'Saw', amp: { velocity: 3 } }, { velocity: 30 })
    const hard = await one({ wave: 'Saw', amp: { velocity: 3 } }, { velocity: 127 })
    expect(db(body(hard.left)) - db(body(soft.left))).toBeGreaterThan(8)
    const off = await one({ wave: 'Saw', amp: { velocity: 0 } }, { velocity: 30 })
    expect(Math.abs(db(body(off.left)) - db(body(hard.left)))).toBeLessThan(1)
  })

  it('drives Osc Ctrl or pitch from the oscillator envelope', async () => {
    const still = await one({ wave: 'FM 2-op', oscCtrl: 1 }, { seconds: 1 })
    const moving = await one({ wave: 'FM 2-op', oscCtrl: 1, oscEnv: { amount: 6, d: 4 } }, { seconds: 1 })
    expect(brightness(slice(moving.left, 0.01, 0.08))).toBeGreaterThan(brightness(slice(still.left, 0.01, 0.08)) * 1.5)
    const bent = await one({ wave: 'Sine', oscEnv: { amount: 5, toPitch: true, d: 10, a: 0 } })
    // Half amount to pitch is +1200 cents.
    expect(magnitude(body(bent.left), C3 * 2)).toBeGreaterThan(magnitude(body(bent.left), C3) * 10)
  })
})

describe('synth.voice-modes', () => {
  const sine = (voice: SynthSettings['voice'], extra: SynthSettings = {}) => soundWith(synthOnly({ wave: 'Sine', ...extra, voice }))
  const two = (mode: number, priority = 0, order = [48, 55]) =>
    perform([down(order[0]!), down(order[1]!, 100, 0.2)], { seconds: 0.8, sound: sine({ mode, priority, glide: 0 }) })
  const late = (d: Float32Array, hz: number) => magnitude(slice(d, 0.4, 0.75), hz)
  const G3 = 196

  it('plays chords in Poly and one note in Mono and Legato', async () => {
    const [poly, mono, legato] = await Promise.all([two(0), two(1), two(2)])
    expect(late(poly!.left, C3)).toBeGreaterThan(0.005)
    for (const solo of [mono!, legato!]) {
      expect(late(solo.left, G3)).toBeGreaterThan(0.005)
      expect(late(solo.left, C3)).toBeLessThan(late(poly!.left, C3) / 10)
      expect(solo.voices.synth).toBe(1)
    }
  })

  it('gives Low and High priority their note', async () => {
    const low = await two(1, 1)
    expect(late(low.left, C3)).toBeGreaterThan(late(low.left, G3) * 10)
    const high = await two(1, 2, [55, 48])
    expect(late(high.left, G3)).toBeGreaterThan(late(high.left, C3) * 10)
  })

  it('returns to the held note in Mono when the newer one is released', async () => {
    const back = await perform([down(48), down(55, 100, 0.2), up(0.4, 55)], { seconds: 0.9, sound: sine({ mode: 1, glide: 0 }) })
    expect(magnitude(slice(back.left, 0.6, 0.85), C3)).toBeGreaterThan(magnitude(slice(back.left, 0.6, 0.85), G3) * 10)
  })

  it('restarts the envelopes in Mono but not in Legato', async () => {
    const run = (mode: number) =>
      perform([down(48), down(55, 100, 0.5)], { seconds: 0.8, sound: sine({ mode, glide: 0 }, { amp: { d: 4 } }) })
    const [mono, legato] = await Promise.all([run(1), run(2)])
    expect(db(slice(mono!.left, 0.52, 0.6))).toBeGreaterThan(db(slice(legato!.left, 0.52, 0.6)) + 8)
  })

  it('glides between legato notes', async () => {
    const run = (glide: number) => perform([down(48), down(60, 100, 0.2)], { seconds: 0.8, sound: sine({ mode: 2, glide }) })
    const [step, slide] = await Promise.all([run(0), run(7)])
    expect(magnitude(slice(slide!.left, 0.22, 0.32), C4)).toBeLessThan(magnitude(slice(step!.left, 0.22, 0.32), C4) / 3)
    expect(magnitude(slice(slide!.left, 0.65, 0.8), C4)).toBeGreaterThan(0.004)
  })

  it('thickens with unison and wobbles with vibrato, by wheel when asked', async () => {
    const run = (voice: SynthSettings['voice'], wheel = 0) =>
      perform([down(72)], { seconds: 0.9, sound: soundWith(synthOnly({ wave: 'Saw', voice }), (s) => ({ ...s, wheel })) })
    const plain = await run({})
    for (const unison of [1, 2, 3]) expect(difference(await run({ unison }), plain), `unison ${unison}`).toBeGreaterThan(0.2)
    const vibrato = await run({ vibrato: 3, vibratoAmount: 8 })
    expect(difference(vibrato, plain)).toBeGreaterThan(0.2)
    expect(difference(await run({ vibrato: 1, vibratoAmount: 8 }), plain)).toBeLessThan(1e-4)
    expect(difference(await run({ vibrato: 1, vibratoAmount: 8 }, 127), plain)).toBeGreaterThan(0.2)
    expect(difference(await run({ vibrato: 3, vibratoAmount: 8, vibratoRate: 3 }), vibrato)).toBeGreaterThan(0.2)
  })

  it('modulates pitch, Osc Ctrl or filter with five LFO waveforms, and can sync to the clock', async () => {
    const run = (lfo: SynthSettings['lfo'], extra: SynthSettings = {}, bpm = 120) =>
      perform([down(60)], {
        seconds: 1,
        sound: soundWith(synthOnly({ wave: 'Saw', ...extra, lfo: { amount: 8, rate: 8, ...lfo } }), (s) => ({ ...s, clock: { ...s.clock, bpm } })),
      })
    const off = await run({ destination: -1 })
    expect(difference(await run({ destination: 0 }), off)).toBeGreaterThan(0.2)
    const filtered = { filter: { freq: 4 } }
    expect(difference(await run({ destination: 2 }, filtered), await run({ destination: -1 }, filtered))).toBeGreaterThan(0.2)
    const fm = { wave: 'FM 2-op' as const, oscCtrl: 3 }
    expect(difference(await run({ destination: 1 }, fm), await run({ destination: -1 }, fm))).toBeGreaterThan(0.2)
    const waves = await Promise.all([0, 1, 2, 3, 4].map((wave) => run({ wave, destination: 0 })))
    for (const [i, a] of waves.entries()) {
      for (const [j, b] of waves.entries()) if (j > i) expect(difference(a, b), `LFO ${i}/${j}`).toBeGreaterThan(0.1)
    }
    const synced = { destination: 0, sync: true, rate: 4 }
    expect(difference(await run(synced, {}, 90), await run(synced, {}, 180))).toBeGreaterThan(0.2)
    // A free LFO ignores the clock.
    expect(difference(await run({ destination: 0 }, {}, 90), await run({ destination: 0 }, {}, 180))).toBeLessThan(1e-4)
  })
})

describe('synth.arp-gate', () => {
  const arp = { ...synthLayer(true, 10).arp, run: true, range: 0 }
  const sequence = (patch: Partial<typeof arp>, keys = [48, 52, 55], steps = 8) =>
    Array.from({ length: steps }, (_, i) => arpStep({ ...arp, ...patch }, keys, i))

  it('orders steps by direction and range', () => {
    expect(sequence({}, [55, 48, 52], 4)).toEqual([[48], [52], [55], [48]])
    expect(sequence({ direction: 1 }, [48, 52, 55], 3)).toEqual([[55], [52], [48]])
    expect(sequence({ direction: 2 }, [48, 52, 55], 6)).toEqual([[48], [52], [55], [52], [48], [52]])
    expect(sequence({ range: 3 }, [48, 52], 5)).toEqual([[48], [52], [60], [64], [48]])
    const random = sequence({ direction: 3, range: 10 })
    expect(random).toEqual(sequence({ direction: 3, range: 10 }))
    expect(random).not.toEqual(sequence({ range: 10 }))
    expect(sequence({ mode: 1, range: 3 }, [48, 52], 3)).toEqual([[48, 52], [60, 64], [48, 52]])
    expect(sequence({ mode: 2 }, [52, 48], 2)).toEqual([[48, 52], [48, 52]])
  })

  it('takes its rate from the knob or from the master clock', () => {
    expect(stepSeconds({ ...arp, rate: 5 }, 120)).toBeCloseTo(60 / (40 * Math.sqrt(10)), 5)
    expect(stepSeconds({ ...arp, rate: 9 }, 120)).toBeLessThan(stepSeconds({ ...arp, rate: 2 }, 120))
    expect(stepSeconds({ ...arp, sync: true, rate: 2 }, 120)).toBeCloseTo(0.5, 5)
    expect(stepSeconds({ ...arp, sync: true, rate: 2 }, 60)).toBeCloseTo(1, 5)
  })

  const running = (patch: SynthSettings['arp'], bpm = 150, keyboardSync = true) =>
    soundWith(synthOnly({ wave: 'Saw', amp: { r: 1 }, arp: { run: true, sync: true, rate: 4, range: 0, ...patch } }), (s) => ({
      ...s,
      clock: { bpm, keyboardSync },
    }))
  // Rate 4 is the third note value, a quarter-note triplet: 4/15 s at 150 BPM.
  const STEP = (60 / 150) * (2 / 3)

  it('writes the same timed steps on every run, at the clock rate, and they sound', async () => {
    const run = () => perform([down(48), down(52), down(55)], { seconds: 1.3, sound: running({}) })
    const [first, second] = await Promise.all([run(), run()])
    expect(first!.arp).toEqual(second!.arp)
    expect(first!.arp.map((s) => s.notes)).toEqual([[48], [52], [55], [48], [52]])
    first!.arp.forEach((step, i) => expect(step.time).toBeCloseTo(GATHER + i * STEP, 5))
    expect(magnitude(slice(first!.left, 0.02, 0.15), C3)).toBeGreaterThan(magnitude(slice(first!.left, 0.02, 0.15), 164.81) * 3)
    expect(magnitude(slice(first!.left, STEP + 0.02, STEP + 0.15), 164.81)).toBeGreaterThan(
      magnitude(slice(first!.left, STEP + 0.02, STEP + 0.15), C3) * 3,
    )
  })

  it('stops when the keys are lifted unless Hold is on, and a new chord replaces the held one', async () => {
    const lifted = await perform([down(48), up(0.1, 48)], { seconds: 1.3, sound: running({}) })
    expect(lifted.arp).toHaveLength(1)
    expect(db(slice(lifted.left, 0.8, 1.2))).toBeLessThan(-70)
    const held = await perform([down(48), up(0.1, 48)], { seconds: 1.3, sound: running({ hold: true }) })
    expect(held.arp.length).toBeGreaterThanOrEqual(5)
    expect(db(slice(held.left, 0.8, 1.2))).toBeGreaterThan(-45)
    const replaced = await perform([down(48), up(0.1, 48), down(55, 100, 0.6), up(0.7, 55)], { seconds: 1.4, sound: running({ hold: true }) })
    expect(replaced.arp.filter((s) => s.time > 0.6).every((s) => s.notes[0] === 55)).toBe(true)
  })

  it('starts and stops with RUN, and Keyboard Sync chooses where the first step falls', async () => {
    const stopped = await perform(
      [down(48), at(0.6, (s) => synthSettings(s, { wave: 'Saw', amp: { r: 1 }, arp: { ...s.synth.layers[0]!.arp, run: false } }))],
      { seconds: 1.3, live: true, sound: running({}) },
    )
    // Without RUN the held key sounds as a plain sustained note.
    expect(db(slice(stopped.left, 1, 1.25))).toBeGreaterThan(-45)
    const free = await perform([down(48, 100, 0.1)], { seconds: 1, sound: running({}, 150, false) })
    expect(free.arp[0]!.time).toBeCloseTo(STEP, 5)
    const synced = await perform([down(48, 100, 0.1)], { seconds: 1, sound: running({}, 150, true) })
    expect(synced.arp[0]!.time).toBeCloseTo(0.1 + GATHER, 5)
  })

  it('gates a held chord rhythmically, harder or softer by the range knob', async () => {
    const gate = (range: number) => perform([down(48), down(55)], { seconds: 1, sound: running({ mode: 2, range }) })
    const [hard, soft] = await Promise.all([gate(10), gate(0)])
    expect(hard!.arp[0]!.notes).toEqual([48, 55])
    // The gate closes between steps.
    expect(rms(slice(hard!.left, GATHER + STEP * 0.85, GATHER + STEP * 0.98))).toBeLessThan(rms(slice(hard!.left, 0.05, 0.15)) / 5)
    expect(rms(slice(soft!.left, 0.035, 0.06))).toBeLessThan(rms(slice(hard!.left, 0.035, 0.06)) / 2)
  })
})
