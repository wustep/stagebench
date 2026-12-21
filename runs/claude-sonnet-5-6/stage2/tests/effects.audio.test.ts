// @vitest-environment node
/** effects.* features, measured on what the real graph renders. */
import { describe, expect, it } from 'vitest'
import {
  AMP_MODELS,
  type Chain,
  MOD1_TYPES,
  MOD2_TYPES,
  REVERB_TYPES,
  type SoundState,
} from '../src/state/sound'
import {
  brightness,
  db,
  difference,
  magnitude,
  on,
  peak,
  play,
  process,
  RATE,
  slice,
  soundWith,
  type Stereo,
  unit,
} from './support/offline'

const dry = () => process(soundWith())
const bypassed = (s: SoundState): SoundState => ({ ...s, fx: { ...s.fx, on: false } })

/** Every member differs from the dry signal and from every other member. */
function distinct(rendered: readonly (readonly [string, Stereo])[], reference: Stereo, apart = 0.08) {
  for (const [i, [name, a]] of rendered.entries()) {
    expect(difference(reference, a), `${name} against dry`).toBeGreaterThan(0.1)
    expect(peak(a.left), name).toBeLessThan(1)
    for (const [other, b] of rendered.slice(i + 1)) expect(difference(a, b), `${name} / ${other}`).toBeGreaterThan(apart)
  }
}

const each = async <U extends keyof Chain>(name: U, variants: readonly (readonly [string, Partial<Chain[U]>])[]) => {
  const out: [string, Stereo][] = []
  for (const [label, patch] of variants) out.push([label, await process(soundWith(unit(name, patch)))])
  return out
}

describe('effects.processing', () => {
  it('Mod 1: all six types change the signal, each in its own way', async () => {
    const rendered = await each('mod1', MOD1_TYPES.map((label, type) => [label, { type, rate: 7, amount: 8 }] as const))
    distinct(rendered, await dry())
  })

  it('Mod 1: rate and amount act; tremolo is at full level with zero amount', async () => {
    const trem = (patch: Partial<Chain['mod1']>) => process(soundWith(unit('mod1', { type: 1, rate: 7, amount: 8, ...patch })))
    expect(difference(await trem({}), await trem({ rate: 4 }))).toBeGreaterThan(0.1)
    expect(difference(await trem({}), await trem({ amount: 3 }))).toBeGreaterThan(0.1)
    expect(difference(await dry(), await trem({ amount: 0 }))).toBeLessThan(0.01)
    for (const type of [0, 2, 3, 4, 5]) {
      const at = (rate: number, amount: number) => process(soundWith(unit('mod1', { type, rate, amount })))
      expect(difference(await at(3, 8), await at(8, 8)), `${MOD1_TYPES[type]} rate`).toBeGreaterThan(0.05)
      expect(difference(await at(7, 3), await at(7, 9)), `${MOD1_TYPES[type]} amount`).toBeGreaterThan(0.05)
    }
  })

  it('Mod 2: all six types change the signal, each in its own way; rate and amount act', async () => {
    const rendered = await each('mod2', MOD2_TYPES.map((label, type) => [label, { type, rate: 7, amount: 8 }] as const))
    distinct(rendered, await dry())
    for (const [type, label] of MOD2_TYPES.entries()) {
      const at = (rate: number, amount: number) => process(soundWith(unit('mod2', { type, rate, amount })))
      expect(difference(await at(3, 8), await at(8, 8)), `${label} rate`).toBeGreaterThan(0.05)
      expect(difference(await at(7, 2), await at(7, 9)), `${label} amount`).toBeGreaterThan(0.05)
    }
  })

  it('Amp/EQ: EQ only, three amps and two filters are all different', async () => {
    const variants = [-1, 0, 1, 2, 4, 5].map(
      (model) => [AMP_MODELS[model] ?? 'EQ only', { model, drive: 5, freq: 5, bass: 4, mid: 6, treble: 3 }] as const,
    )
    distinct(await each('amp', variants), await dry())
  })

  it('Amp/EQ: drive, bass, mid, mid frequency and treble each act', async () => {
    const eq = (patch: Partial<Chain['amp']>) =>
      process(soundWith(unit('amp', { model: -1, drive: 0, freq: 5, bass: 0, mid: 0, treble: 0, ...patch })))
    const flat = await eq({})
    expect(difference(await dry(), flat)).toBeLessThan(0.03)
    const at = (s: Stereo, hz: number) => magnitude(slice(s.left, 0, 0.45), hz)
    expect(at(await eq({ bass: 12 }), 110)).toBeGreaterThan(at(flat, 110) * 1.6)
    expect(at(await eq({ treble: 12 }), 5500)).toBeGreaterThan(at(flat, 5500) * 2)
    expect(at(await eq({ mid: 12, freq: 5 }), 1320)).toBeGreaterThan(at(flat, 1320) * 2)
    expect(difference(await eq({ mid: 12, freq: 2 }), await eq({ mid: 12, freq: 8 }))).toBeGreaterThan(0.2)
    expect(difference(flat, await eq({ drive: 9 }))).toBeGreaterThan(0.2)
  })

  it('Filters: 24 dB low and high pass with cutoff and resonance', async () => {
    const filter = (model: number, freq: number, mid: number) =>
      process(soundWith(unit('amp', { model, drive: 0, freq, mid, bass: 0, treble: 0 })))
    const at = (s: Stereo, hz: number) => magnitude(slice(s.left, 0, 0.45), hz)
    const flat = await dry()
    expect(at(await filter(4, 2, -15), 3520)).toBeLessThan(at(flat, 3520) * 0.02)
    expect(at(await filter(5, 8, -15), 220)).toBeLessThan(at(flat, 220) * 0.02)
    const plain = await filter(4, 5, -15)
    const resonant = await filter(4, 5, 15)
    expect(at(resonant, 1210)).toBeGreaterThan(at(plain, 1210) * 3)
    expect(difference(await filter(4, 3, 0), await filter(4, 7, 0))).toBeGreaterThan(0.2)
  })

  it('Compressor: more amount narrows the dynamic range; fast mode recovers sooner', async () => {
    const spread = async (patch: Partial<Chain['comp']> | null) => {
      const sound = patch ? soundWith(unit('comp', patch)) : soundWith()
      const loud = await process(sound, { level: 0.6 })
      const soft = await process(sound, { level: 0.03 })
      return db(slice(loud.left, 0.1, 0.4)) - db(slice(soft.left, 0.1, 0.4))
    }
    const [none, some, lots] = [await spread(null), await spread({ amount: 4 }), await spread({ amount: 10 })]
    expect(none - some).toBeGreaterThan(2)
    expect(some - lots).toBeGreaterThan(1)
    const slow = await process(soundWith(unit('comp', { amount: 9, fast: false })), { level: 0.6 })
    const fast = await process(soundWith(unit('comp', { amount: 9, fast: true })), { level: 0.6 })
    expect(difference(slow, fast)).toBeGreaterThan(0.05)
  })

  it('Reverb: six types with growing decay, plus a spring, in bright and dark', async () => {
    const rendered = await each('reverb', REVERB_TYPES.map((label, type) => [label, { type, mix: 6 }] as const))
    distinct(rendered, await dry(), 0.15)
    const tail = async (type: number) => {
      const out = await process(soundWith(unit('reverb', { type, mix: 10 })), { seconds: 3, burst: 0.1 })
      return db(slice(out.left, 0.9, 1.4))
    }
    const [booth, room, stage, hall, cathedral] = [await tail(1), await tail(2), await tail(3), await tail(4), await tail(5)]
    expect(booth).toBeLessThan(-100)
    expect(stage - room).toBeGreaterThan(10)
    expect(hall - stage).toBeGreaterThan(5)
    expect(cathedral - hall).toBeGreaterThan(3)
    const tone = async (value: number) =>
      brightness((await process(soundWith(unit('reverb', { type: 4, mix: 10, tone: value })))).left)
    expect(await tone(1)).toBeGreaterThan((await tone(0)) * 1.1)
    expect(await tone(2)).toBeLessThan((await tone(0)) * 0.85)
  })

  it('Delay: time, feedback and dry/wet act', async () => {
    const delay = (patch: Partial<Chain['delay']>) =>
      process(soundWith(unit('delay', { tempo: 3, feedback: 5, mix: 5, filter: 0, ...patch })), { seconds: 2.4, burst: 0.1 })
    // Knob 3 is 0.41 s.
    const echo = await delay({})
    expect(db(slice(echo.left, 0.42, 0.5))).toBeGreaterThan(db(slice(echo.left, 0.25, 0.38)) + 40)
    const faster = await delay({ tempo: 6 })
    expect(db(slice(faster.left, 0.12, 0.22))).toBeGreaterThan(db(slice(echo.left, 0.12, 0.22)) + 40)
    const more = await delay({ feedback: 9 })
    expect(db(slice(more.left, 1.65, 1.75))).toBeGreaterThan(db(slice(echo.left, 1.65, 1.75)) + 8)
    const wet = await delay({ mix: 10 })
    expect(db(slice(wet.left, 0, 0.1))).toBeLessThan(db(slice(echo.left, 0, 0.1)) - 40)
    const none = await delay({ mix: 0 })
    expect(difference(await process(soundWith(), { seconds: 2.4, burst: 0.1 }), none)).toBeLessThan(0.01)
  })

  it('Delay filter works on the repeats, more each time, and never on the dry signal', async () => {
    const run = (filter: number) =>
      process(soundWith(unit('delay', { tempo: 3, feedback: 8, mix: 5, filter })), { seconds: 1.6, burst: 0.1 })
    const [open, lp, hp, bp] = [await run(0), await run(1), await run(2), await run(3)]
    const bright = (s: Stereo, repeat: number) => brightness(slice(s.left, repeat * 0.4135, repeat * 0.4135 + 0.1))
    expect(difference({ left: slice(open.left, 0, 0.1), right: slice(open.right, 0, 0.1) }, { left: slice(lp.left, 0, 0.1), right: slice(lp.right, 0, 0.1) })).toBeLessThan(0.001)
    expect(bright(lp, 1)).toBeLessThan(bright(open, 1) * 0.95)
    expect(bright(lp, 3)).toBeLessThan(bright(lp, 1) * 0.93)
    expect(bright(hp, 3)).toBeGreaterThan(bright(hp, 1) * 1.02)
    expect(difference(lp, bp)).toBeGreaterThan(0.05)
    expect(difference(hp, bp)).toBeGreaterThan(0.05)
  })

  it('Delay ping-pong alternates the repeats between the sides', async () => {
    const out = await process(soundWith(unit('delay', { tempo: 3, feedback: 8, mix: 10, pingPong: true })), {
      seconds: 1.4,
      burst: 0.1,
    })
    const side = (data: Float32Array, repeat: number) => db(slice(data, repeat * 0.4135, repeat * 0.4135 + 0.09))
    expect(side(out.left, 1) - side(out.right, 1)).toBeGreaterThan(30)
    expect(side(out.right, 2) - side(out.left, 2)).toBeGreaterThan(30)
  })

  it('Rotary: To Rotary routes the layer through the speaker; speed, drive and stop act', async () => {
    const routed = (rotary: Partial<SoundState['rotary']> = {}) =>
      process(
        soundWith(unit('amp', { model: 3, drive: 0, bass: 0, mid: 0, treble: 0 }), (s) => ({
          ...s,
          rotary: { ...s.rotary, ...rotary },
        })),
      )
    const slow = await routed()
    expect(difference(await dry(), slow)).toBeGreaterThan(0.2)
    // The two microphones hear the horn differently.
    expect(difference({ left: slow.left, right: slow.left }, { left: slow.right, right: slow.right })).toBeGreaterThan(0.1)
    expect(difference(slow, await routed({ fast: true }))).toBeGreaterThan(0.1)
    expect(difference(slow, await routed({ drive: 9 }))).toBeGreaterThan(0.1)
    expect(difference(slow, await routed({ stopMode: true }))).toBeGreaterThan(0.1)
  })
})

describe('effects.routing', () => {
  const everything = [
    unit('mod1', { type: 1, amount: 8 }),
    unit('mod2', { type: 2, amount: 8 }),
    unit('delay', { mix: 5 }),
    unit('amp', { model: 0 }),
    unit('comp', { amount: 8 }),
    unit('reverb', { type: 4, mix: 6 }),
  ]

  it('per-unit bypass and the all-effects button restore the dry signal exactly', async () => {
    const reference = await dry()
    for (const name of ['mod1', 'mod2', 'delay', 'amp', 'comp', 'reverb'] as const) {
      const off = await process(soundWith(...everything.slice(0, 0), unit(name, { on: false } as never)))
      expect(difference(reference, off), name).toBe(0)
    }
    expect(difference(reference, await process(soundWith(...everything)))).toBeGreaterThan(0.3)
    expect(difference(reference, await process(soundWith(...everything, bypassed)))).toBe(0)
  })

  it('keeps each layer’s chain to itself', async () => {
    const out = (index: 0 | 1) => process(soundWith(unit('reverb', { type: 5, mix: 9 }, index)))
    // The test tone enters layer A, so only A's chain can touch it.
    expect(difference(await dry(), await out(1))).toBe(0)
    expect(difference(await dry(), await out(0))).toBeGreaterThan(0.3)
  })

  it('places Reverb before the Rotary, and a routed layer still reaches the master path', async () => {
    const rotaryOnly = [unit('amp', { model: 3 })] as const
    const both = await process(soundWith(...rotaryOnly, unit('reverb', { type: 4, mix: 10 })), { seconds: 2, burst: 0.1 })
    // A fully wet reverb ahead of the rotor still leaves the rotor's stereo motion on the tail.
    const tail = { left: slice(both.left, 0.8, 1.6), right: slice(both.right, 0.8, 1.6) }
    expect(difference({ left: tail.left, right: tail.left }, { left: tail.right, right: tail.right })).toBeGreaterThan(0.1)
    const silent = await process(soundWith(...rotaryOnly, (s) => ({ ...s, masterLevel: 0 })))
    expect(peak(silent.left)).toBe(0)
  })

  it('applies layer level after the chain, so compression does not undo it', async () => {
    const at = async (level: number) => {
      const out = await process(
        soundWith(unit('comp', { amount: 10 }), (s) => ({
          ...s,
          piano: { ...s.piano, layers: [{ ...s.piano.layers[0], level }, s.piano.layers[1]] },
        })),
      )
      return db(slice(out.left, 0, 0.4))
    }
    expect((await at(10)) - (await at(5))).toBeCloseTo(32 * Math.log10(2), 0)
  })

  it('processes the piano itself, and never clips with everything on', async () => {
    const chord = [48, 52, 55, 60, 64, 67, 72].map((n) => on(n, 127))
    const plain = await play(chord, { seconds: 1 })
    const effected = await play(chord, { seconds: 1, sound: soundWith(...everything) })
    expect(difference(plain, effected)).toBeGreaterThan(0.3)
    expect(peak(effected.left)).toBeLessThan(1)
    expect(peak(plain.left)).toBeLessThan(0.95)
    expect(effected.left.length).toBe(RATE)
  })
})
