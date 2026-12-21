/** organ.engine, organ.models-drawbars and organ.rotary on rendered audio. */
import { describe, expect, it } from 'vitest'
import { registration } from '../src/audio/organ'
import { patchOrgan, ORGAN_BUS } from '../src/state/sound'
import { brightness, db, difference, magnitude, peak, rms, slice, soundWith, unit } from './support/offline'
import { at, down, type Event, organOnly, perform, up } from './support/system'

const C4 = 261.63
const note = (patch: Parameters<typeof organOnly>[0], extra: Parameters<typeof soundWith> = [], seconds = 0.8) =>
  perform([down(60)], { seconds, sound: soundWith(organOnly(patch), ...extra) })
const steady = (data: Float32Array) => slice(data, 0.3, 0.7)
/** Levels at harmonics of the 16' pitch, relative to the strongest. */
function profile(data: Float32Array) {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 20, 24].map((h) => magnitude(steady(data), (C4 / 2) * h))
  const top = Math.max(...values)
  return values.map((v) => v / top)
}
const distance = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0)

describe('organ.models-drawbars', () => {
  it('renders B3, Vox, Farf and Pipe with distinct spectra from the same registration', async () => {
    const drawbars = [8, 6, 8, 6, 5, 6, 5, 5, 6]
    const renders = await Promise.all([0, 1, 2, 3, 4].map((model) => note({ model, drawbars })))
    for (const [i, a] of renders.entries()) {
      expect(db(steady(a.left)), `model ${i}`).toBeGreaterThan(-45)
      for (const [j, b] of renders.entries()) {
        if (j > i) expect(distance(profile(a.left), profile(b.left)), `${i} vs ${j}`).toBeGreaterThan(0.4)
      }
    }
  })

  it('puts each B3 drawbar at its footage', async () => {
    const footage = [0.5, 1.5, 1, 2, 3, 4, 5, 6, 8]
    for (const [bar, ratio] of footage.entries()) {
      const drawbars = footage.map((_, i) => (i === bar ? 8 : 0))
      const render = await note({ drawbars })
      const wanted = magnitude(steady(render.left), C4 * ratio)
      const elsewhere = Math.max(...footage.filter((_, i) => i !== bar).map((r) => magnitude(steady(render.left), C4 * r)))
      expect(wanted, `drawbar ${bar + 1}`).toBeGreaterThan(elsewhere * 4)
    }
  })

  it('changes the spectrum with every drawbar step, live on a held note', async () => {
    for (const model of ['B3', 'Vox', 'Farf', 'Pipe 1', 'Pipe 2'] as const) {
      const base = [4, 4, 4, 4, 4, 4, 4, 4, 0]
      for (let bar = 0; bar < 9; bar += 1) {
        const moved = base.map((v, i) => (i === bar ? (v >= 4 && bar !== 8 ? 0 : 8) : v))
        const before = [...registration(model, model === 'Farf' ? base.map((v, i) => (i % 2 ? v + 2 : v)) : base)]
        const after = [...registration(model, model === 'Farf' ? base.map((v, i) => (i === bar ? (i % 2 ? 0 : 8) : i % 2 ? v + 2 : v)) : moved)]
        expect(after, `${model} drawbar ${bar + 1}`).not.toEqual(before)
      }
    }
    const held = await perform(
      [down(60), at(0.5, (s) => patchOrgan(s, { drawbars: [0, 0, 0, 0, 0, 0, 0, 0, 8] }))],
      { seconds: 1, live: true, sound: soundWith(organOnly({ drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0] })) },
    )
    expect(magnitude(slice(held.left, 0.2, 0.45), C4 * 8)).toBeLessThan(magnitude(slice(held.left, 0.7, 0.95), C4 * 8) / 10)
  })

  it('treats Farf drawbars as switches that pull in past half way', () => {
    const only = (value: number) => [...registration('Farf', [0, 0, value, 0, 0, 0, 0, 0, 0])]
    expect(only(4).every((v) => v === 0)).toBe(true)
    expect(only(5)).toEqual(only(8))
    expect(only(5).some((v) => v > 0)).toBe(true)
  })

  it('adds single-triggered percussion with soft, fast and third settings', async () => {
    const drawbars = [0, 0, 8, 0, 0, 0, 0, 0, 0]
    const perc = (patch: { on?: boolean; soft?: boolean; fast?: boolean; third?: boolean }) =>
      note({ drawbars }, [(s) => ({ ...s, organ: { ...s.organ, percussion: { on: true, soft: false, fast: false, third: false, ...patch } } })])
    const [off, normal, soft, fast, third] = await Promise.all([
      perc({ on: false }),
      perc({}),
      perc({ soft: true }),
      perc({ fast: true }),
      perc({ third: true }),
    ])
    const second = (d: Float32Array) => magnitude(slice(d, 0.02, 0.12), C4 * 2)
    expect(second(normal!.left)).toBeGreaterThan(second(off!.left) * 4)
    expect(second(soft!.left)).toBeLessThan(second(normal!.left) * 0.75)
    expect(magnitude(slice(fast!.left, 0.4, 0.5), C4 * 2)).toBeLessThan(magnitude(slice(normal!.left, 0.4, 0.5), C4 * 2) / 2)
    expect(magnitude(slice(third!.left, 0.02, 0.12), C4 * 3)).toBeGreaterThan(second(third!.left) * 4)

    // A note played while another is held gets no percussion.
    const legato = (on: boolean) =>
      perform([down(48), down(60, 100, 0.4)], {
        seconds: 0.8,
        sound: soundWith(organOnly({ drawbars }), (s) => ({ ...s, organ: { ...s.organ, percussion: { ...s.organ.percussion, on } } })),
      })
    const [withPerc, without] = await Promise.all([legato(true), legato(false)])
    const late = (d: Float32Array) => magnitude(slice(d, 0.42, 0.52), C4 * 2)
    expect(Math.abs(late(withPerc.left) - late(without.left))).toBeLessThan(second(normal!.left) / 8)
  })

  it('clicks on the attack of a B3 key and not on a transistor key', async () => {
    const drawbars = [0, 0, 8, 0, 0, 0, 0, 0, 0]
    const [b3, vox] = await Promise.all([note({ drawbars, model: 0 }), note({ drawbars, model: 1 })])
    const click = (d: Float32Array) => magnitude(slice(d, 0, 0.008), 2600) / rms(slice(d, 0.3, 0.6))
    expect(click(b3.left)).toBeGreaterThan(click(vox.left) * 2)
  })

  it('applies vibrato and chorus per layer, with depth rising from 1 to 3', async () => {
    const drawbars = [0, 0, 8, 0, 0, 0, 0, 0, 0]
    const vib = (type: number, on = true) =>
      perform([down(84)], {
        seconds: 1.2,
        sound: soundWith(organOnly({ drawbars, vib: on }), (s) => ({ ...s, organ: { ...s.organ, vibType: type } })),
      })
    const [dry, v1, c1, v3] = await Promise.all([vib(0, false), vib(0), vib(1), vib(4)])
    expect(difference(v1!, dry!)).toBeGreaterThan(0.05)
    expect(difference(c1!, v1!)).toBeGreaterThan(0.05)
    // Vibrato spreads the carrier into sidebands; deeper settings spread more.
    const carrier = (d: Float32Array) => magnitude(slice(d, 0.2, 1.1), C4 * 4) / rms(slice(d, 0.2, 1.1))
    expect(carrier(v1!.left)).toBeLessThan(carrier(dry!.left) * 0.98)
    expect(carrier(v3!.left)).toBeLessThan(carrier(v1!.left) * 0.9)
  })

  it('speaks pipes slowly and detunes them for chorus', async () => {
    const [pipe, b3] = await Promise.all([note({ model: 3 }), note({ model: 0 })])
    const rise = (d: Float32Array) => rms(slice(d, 0.005, 0.015)) / rms(slice(d, 0.3, 0.5))
    expect(rise(pipe.left)).toBeLessThan(rise(b3.left) * 0.7)
    const celeste = await note({ model: 3, vib: true })
    expect(difference(celeste, pipe)).toBeGreaterThan(0.2)
  })
})

describe('organ.engine', () => {
  it('sounds two layers with their own models, levels and octaves, and stops on release', async () => {
    const both = (s: ReturnType<typeof soundWith>) =>
      patchOrgan(patchOrgan(s, { on: true, drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0] }, 0), { on: true, level: 7, octave: 1, drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0] }, 1)
    const one = await note({ drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0] })
    const two = await perform([down(60)], { seconds: 0.8, sound: soundWith(organOnly(), both) })
    expect(magnitude(steady(two.left), C4 * 2)).toBeGreaterThan(magnitude(steady(one.left), C4 * 2) * 10)
    const quiet = await note({ drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0], level: 3 })
    expect(db(steady(quiet.left))).toBeLessThan(db(steady(one.left)) - 6)

    const released = await perform([down(60), up(0.3, 60)], { seconds: 0.8, sound: soundWith(organOnly()) })
    expect(db(slice(released.left, 0.5, 0.8))).toBeLessThan(-80)
  })

  it('holds with the pedal only while SUSTPED is on', async () => {
    const run = (sustPed: boolean) =>
      perform([[0, (r) => r.pedal(true)], down(60), up(0.2, 60)], {
        seconds: 0.7,
        sound: soundWith(organOnly(), (s) => ({ ...s, organ: { ...s.organ, sustPed } })),
      })
    const [held, dry] = await Promise.all([run(true), run(false)])
    expect(db(slice(held.left, 0.45, 0.65))).toBeGreaterThan(-45)
    expect(db(slice(dry.left, 0.45, 0.65))).toBeLessThan(-80)
  })

  it('runs through the shared organ effect chain and never clips', async () => {
    const plain = await note({})
    const wet = await note({}, [unit('delay', { mix: 7, feedback: 6 }, ORGAN_BUS as 0)])
    expect(difference(wet, plain)).toBeGreaterThan(0.1)
    const chord = await perform([36, 40, 43, 48, 52, 55, 60, 64, 67, 72].map((n) => down(n, 127)), {
      seconds: 0.5,
      sound: soundWith(organOnly({ level: 10, drawbars: [8, 8, 8, 8, 8, 8, 8, 8, 8] })),
    })
    expect(peak(chord.left)).toBeLessThanOrEqual(1)
  })

  it('frees every voice after release', async () => {
    const render = await perform([down(60), up(0.1, 60)], { seconds: 0.5, sound: soundWith(organOnly()) })
    expect(render.voices.organ).toBeLessThanOrEqual(1)
  })
})

describe('organ.rotary', () => {
  const routed = (patch: { fast?: boolean; stopMode?: boolean; drive?: number; organ?: boolean }) =>
    perform([down(72)], {
      seconds: 2.4,
      sound: soundWith(organOnly({ drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0] }), (s) => ({
        ...s,
        rotary: { ...s.rotary, organ: true, ...patch },
      })),
    })
  /** How much the level of short windows varies. */
  const wobble = (d: Float32Array) => {
    const levels = Array.from({ length: 36 }, (_, i) => rms(slice(d, 0.5 + i * 0.05, 0.55 + i * 0.05)))
    return (Math.max(...levels) - Math.min(...levels)) / Math.max(...levels)
  }

  it('routes the organ to the speaker, which turns slowly, fast or not at all', async () => {
    const [direct, slow, fast, stopped] = await Promise.all([
      routed({ organ: false }),
      routed({}),
      routed({ fast: true }),
      routed({ stopMode: true }),
    ])
    expect(difference(slow!, direct!)).toBeGreaterThan(0.2)
    expect(difference(fast!, slow!)).toBeGreaterThan(0.2)
    expect(wobble(stopped!.left)).toBeLessThan(0.05)
    expect(wobble(fast!.left)).toBeGreaterThan(0.1)
  })

  it('accelerates over time instead of switching', async () => {
    const change = await perform(
      [down(72), at(0.2, (s) => ({ ...s, rotary: { ...s.rotary, fast: true } }))],
      { seconds: 3, live: true, sound: soundWith(organOnly({ drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0] }), (s) => ({ ...s, rotary: { ...s.rotary, organ: true, stopMode: true } })) },
    )
    const variation = (from: number) => {
      const levels = Array.from({ length: 10 }, (_, i) => rms(slice(change.left, from + i * 0.02, from + 0.02 + i * 0.02)))
      return (Math.max(...levels) - Math.min(...levels)) / Math.max(...levels)
    }
    expect(variation(0.2)).toBeLessThan(variation(2.5))
  })

  it('adds drive, and a morph sets the speed between slow and fast', async () => {
    const [clean, driven] = await Promise.all([routed({ drive: 0 }), routed({ drive: 10 })])
    expect(difference(driven!, clean!)).toBeGreaterThan(0.1)
    const morphed = (wheel: number) =>
      perform([down(72)], {
        seconds: 1.5,
        sound: soundWith(organOnly(), (s) => ({ ...s, wheel, rotary: { ...s.rotary, organ: true }, morph: { wheel: { 'rotary.speed': 1 }, pedal: {} } })),
      })
    const [still, full] = await Promise.all([morphed(0), morphed(127)])
    expect(difference(full!, still!)).toBeGreaterThan(0.2)
    expect(brightness(full!.left)).toBeGreaterThan(0)
  })
})

describe('organ.engine', () => {
  it('gates percussion with the key, so release and Panic silence it at once', async () => {
    const slow = organOnly({ drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0] })
    const sound = soundWith(slow, (s) => ({
      ...s,
      organ: { ...s.organ, percussion: { on: true, soft: false, fast: false, third: false } },
    }))
    const ends: Event[] = [up(0.2, 60), [0.2, (r) => r.panic()]]
    for (const end of ends) {
      const { left } = await perform([down(60), end], { seconds: 0.8, sound })
      expect(rms(slice(left, 0.3, 0.8))).toBeLessThan(0.0005)
    }
  })
})
