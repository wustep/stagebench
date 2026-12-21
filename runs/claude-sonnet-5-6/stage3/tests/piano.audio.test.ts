// @vitest-environment node
/** piano.* features, measured on rendered audio from the bundled recordings. */
import { describe, expect, it } from 'vitest'
import { MODELS } from '../src/audio/library'
import { PIANO_TYPES, type SoundState } from '../src/state/sound'
import {
  brightness,
  db,
  difference,
  layer,
  magnitude,
  off,
  on,
  peak,
  play,
  slice,
  soundWith,
  type Stereo,
} from './support/offline'

const type = (name: (typeof PIANO_TYPES)[number], model = 0) => {
  const index = PIANO_TYPES.indexOf(name)
  const models = [0, 0, 0, 0, 0, 0]
  models[index] = model
  return layer(0, { type: index, models })
}
const note = (sound: SoundState, velocity = 100, midi = 60) => play([on(midi, velocity)], { sound, seconds: 0.8 })
const level = (s: Stereo, from = 0, to = 0.4) => db(slice(s.left, from, to))

describe('piano.instrument-library', () => {
  it('plays all six types, every model audibly different from every other', async () => {
    const rendered: [string, Stereo][] = []
    for (const model of MODELS) {
      const index = MODELS.filter((m) => m.type === model.type).indexOf(model)
      const out = await note(soundWith(type(model.type, index)))
      expect(level(out), model.name).toBeGreaterThan(-42)
      expect(peak(out.left), model.name).toBeLessThan(0.9)
      rendered.push([model.name, out])
    }
    for (const [i, [name, a]] of rendered.entries()) {
      for (const [other, b] of rendered.slice(i + 1)) expect(difference(a, b), `${name} / ${other}`).toBeGreaterThan(0.3)
    }
  })

  it('plays Grand, Upright and Electric from recordings, not the stand-in tone', async () => {
    for (const name of ['Grand', 'Upright', 'Electric'] as const) {
      const recorded = await note(soundWith(type(name)))
      const missing = await play([on(60)], { sound: soundWith(type(name)), seconds: 0.8, fail: () => true })
      expect(difference(recorded, missing), name).toBeGreaterThan(0.5)
    }
  })

  it('tunes every recorded type to equal temperament', async () => {
    for (const name of ['Grand', 'Upright', 'Electric'] as const) {
      for (const midi of [48, 60, 72]) {
        const out = slice((await note(soundWith(type(name)), 100, midi)).left, 0.05, 0.7)
        const nominal = 440 * 2 ** ((midi - 69) / 12)
        let best = { cents: -99, level: 0 }
        for (let cents = -40; cents <= 40; cents += 2) {
          const value = magnitude(out, nominal * 2 ** (cents / 1200))
          if (value > best.level) best = { cents, level: value }
        }
        expect(Math.abs(best.cents), `${name} ${midi}`).toBeLessThanOrEqual(8)
      }
    }
  })

  it('gets louder with velocity on every type, including the one-dynamic Rhodes', async () => {
    for (const name of PIANO_TYPES) {
      const soft = await note(soundWith(type(name)), 30)
      const hard = await note(soundWith(type(name)), 120)
      expect(level(hard) - level(soft), name).toBeGreaterThan(12)
    }
  })
})

describe('piano.layers', () => {
  it('sounds both layers, each at its own fader level and octave', async () => {
    const a = soundWith()
    const b = soundWith(layer(0, { on: false }), layer(1, { on: true, type: 2, level: 10 }))
    const both = soundWith(layer(1, { on: true, type: 2, level: 10 }))
    const [onlyA, onlyB, together] = [await note(a), await note(b), await note(both)]
    expect(difference(onlyA, together)).toBeGreaterThan(0.3)
    expect(difference(onlyB, together)).toBeGreaterThan(0.3)
    const quiet = await note(soundWith(layer(0, { level: 4 })))
    expect(level(onlyA) - level(quiet)).toBeGreaterThan(10)
    expect(peak((await note(soundWith(layer(0, { level: 0 })))).left)).toBeLessThan(1e-4)
  })

  it('shifts one layer by an octave', async () => {
    const energyAt = (s: Stereo, midi: number) => magnitude(slice(s.left, 0.05, 0.6), 440 * 2 ** ((midi - 69) / 12))
    const up = await note(soundWith(layer(0, { octave: 1 })))
    const home = await note(soundWith())
    expect(energyAt(up, 72)).toBeGreaterThan(energyAt(up, 60) * 8)
    expect(energyAt(home, 60)).toBeGreaterThan(energyAt(up, 60) * 8)
    const down = await note(soundWith(layer(0, { octave: -1 })))
    expect(energyAt(down, 48)).toBeGreaterThan(energyAt(home, 48) * 8)
  })

  it('silences the piano when the section is off', async () => {
    const out = await note(soundWith((s) => ({ ...s, piano: { ...s.piano, on: false } })))
    expect(peak(out.left)).toBe(0)
  })
})

describe('piano.velocity-controls', () => {
  it('KB Touch: lighter settings play louder for the same stroke', async () => {
    const levels = []
    for (const kbTouch of [0, 1, 2]) levels.push(level(await note(soundWith(layer(0, { kbTouch })), 40)))
    expect(levels[1]! - levels[0]!).toBeGreaterThan(2)
    expect(levels[2]! - levels[1]!).toBeGreaterThan(2)
  })

  it('Dyn Comp raises soft strokes without changing their tone', async () => {
    const range = async (dynComp: number) => {
      const soft = await note(soundWith(layer(0, { dynComp })), 25)
      const hard = await note(soundWith(layer(0, { dynComp })), 127)
      return { spread: level(hard) - level(soft), soft, tone: brightness(slice(soft.left, 0, 0.4)) }
    }
    const [off0, one, two, three] = [await range(0), await range(1), await range(2), await range(3)]
    expect(off0.spread - one.spread).toBeGreaterThan(4)
    expect(one.spread - two.spread).toBeGreaterThan(2)
    expect(two.spread - three.spread).toBeGreaterThan(2)
    expect(three.tone).toBeCloseTo(off0.tone, 1)
  })

  it('Timbre: Soft darkens, Bright and Mid emphasise, and Dyno changes tine pianos', async () => {
    const acoustic = []
    for (const timbre of [0, 1, 2, 3]) {
      acoustic.push(await note(soundWith(layer(0, { timbre: { acoustic: timbre, electric: 0 } }))))
    }
    const tone = acoustic.map((s) => brightness(slice(s.left, 0, 0.5)))
    expect(tone[1]!).toBeLessThan(tone[0]! * 0.85)
    expect(tone[3]!).toBeGreaterThan(tone[0]! * 1.15)
    expect(difference(acoustic[0]!, acoustic[2]!)).toBeGreaterThan(0.2)

    const electric: Stereo[] = []
    for (let timbre = 0; timbre < 6; timbre += 1) {
      electric.push(await note(soundWith(type('Electric'), layer(0, { timbre: { acoustic: 0, electric: timbre } }))))
    }
    for (const [i, a] of electric.entries()) {
      for (const [j, b] of electric.entries()) if (j > i) expect(difference(a, b), `${i}/${j}`).toBeGreaterThan(0.08)
    }
  })

  it('Unison widens and detunes, more at each setting', async () => {
    const width = (s: Stereo) => difference({ left: s.left, right: s.left }, { left: s.right, right: s.right })
    const rendered = []
    for (const unison of [0, 1, 2, 3]) rendered.push(await note(soundWith(layer(0, { unison }))))
    for (const i of [1, 2, 3]) {
      expect(difference(rendered[0]!, rendered[i]!), `unison ${i}`).toBeGreaterThan(0.2)
      expect(difference(rendered[i - 1]!, rendered[i]!), `unison ${i - 1}/${i}`).toBeGreaterThan(0.1)
    }
    // A mono recording (the Rhodes) becomes stereo.
    const mono = await note(soundWith(type('Electric')))
    const wide = await note(soundWith(type('Electric'), layer(0, { unison: 2 })))
    expect(width(mono)).toBeLessThan(0.01)
    expect(width(wide)).toBeGreaterThan(0.15)
  })

  it('Soft Release lengthens the release, and is disabled for the Clav', async () => {
    const tail = async (sound: SoundState) =>
      db(slice((await play([on(60), off(0.3, 60)], { sound, seconds: 0.9 })).left, 0.5, 0.7))
    expect((await tail(soundWith(layer(0, { acoustics: 1 })))) - (await tail(soundWith()))).toBeGreaterThan(10)
    const clav = type('Clav')
    expect(await tail(soundWith(clav, layer(0, { acoustics: 1 })))).toBeCloseTo(await tail(soundWith(clav)), 3)
  })

  it('String Res: held strings answer a new note, and are damped with their keys', async () => {
    const events = [on(48, 1), on(60, 110, 0.2), off(0.45, 60)] as const
    const run = (acoustics: number) => play([...events], { sound: soundWith(layer(0, { acoustics })), seconds: 1.4, notes: [48, 60] })
    const [dry, res] = [await run(0), await run(2)]
    expect(difference(dry, res)).toBeGreaterThan(0.05)
    // After the struck key is released only the held C3 and its resonance remain.
    expect(level(res, 0.8, 1.2) - level(dry, 0.8, 1.2)).toBeGreaterThan(6)
    const damped = await play([...events, off(0.5, 48)], {
      sound: soundWith(layer(0, { acoustics: 2 })),
      seconds: 1.6,
      notes: [48, 60],
    })
    expect(level(damped, 1.3, 1.55)).toBeLessThan(-70)
  })

  it('String Res: the raised dampers let other strings ring; no effect on a lone key or on electrics', async () => {
    const pedal = (sound: SoundState) => play([[0, (e) => e.setSustain('p', true)], on(60)], { sound, seconds: 0.8 })
    expect(difference(await pedal(soundWith()), await pedal(soundWith(layer(0, { acoustics: 2 }))))).toBeGreaterThan(0.05)
    expect(difference(await note(soundWith()), await note(soundWith(layer(0, { acoustics: 2 }))))).toBe(0)
    const electric = type('Electric')
    expect(difference(await pedal(soundWith(electric)), await pedal(soundWith(electric, layer(0, { acoustics: 2 }))))).toBe(0)
  })

  it('Master Level scales everything, down to silence', async () => {
    const at = async (masterLevel: number) => note(soundWith((s) => ({ ...s, masterLevel })))
    const [full, half, zero] = [await at(9.5), await at(5), await at(0)]
    expect(level(full) - level(half)).toBeGreaterThan(9)
    expect(peak(zero.left)).toBe(0)
  })

  it('bends by up to two semitones with the pitch stick only while PSTICK is on', async () => {
    const bent = (pstick: boolean) => note(soundWith((s) => ({ ...s, bend: 1, piano: { ...s.piano, pstick } })))
    const at = (s: Stereo, midi: number) => magnitude(slice(s.left, 0.05, 0.6), 440 * 2 ** ((midi - 69) / 12))
    const up = await bent(true)
    expect(at(up, 62)).toBeGreaterThan(at(up, 60) * 5)
    expect(difference(await bent(false), await note(soundWith()))).toBe(0)
  })
})

describe('piano.pedals', () => {
  const pedalled = (sound: SoundState) =>
    play([[0, (e) => e.setSustain('p', true)], on(60), off(0.3, 60), [1, (e) => e.setSustain('p', false)]], {
      sound,
      seconds: 1.8,
    })

  it('holds notes while SUSTPED is on, and ignores the pedal when it is off', async () => {
    const routed = await pedalled(soundWith())
    const unrouted = await pedalled(soundWith((s) => ({ ...s, piano: { ...s.piano, sustPed: false } })))
    expect(level(routed, 0.6, 0.9) - level(unrouted, 0.6, 0.9)).toBeGreaterThan(30)
    expect(level(routed, 1.4, 1.7)).toBeLessThan(level(routed, 0.6, 0.9) - 30)
  })
})

describe('piano.fallback', () => {
  it('stays playable on a labelled stand-in when a model has no samples', async () => {
    const out = await play([on(60)], { sound: soundWith(type('Upright')), fail: (url) => url.includes('upright') })
    expect(level(out)).toBeGreaterThan(-40)
  })
})
