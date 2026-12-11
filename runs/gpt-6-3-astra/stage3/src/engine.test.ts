// @vitest-environment node
import { it, expect } from 'vitest'
import { OfflineAudioContext } from 'node-web-audio-api'
import { Engine } from './engine'
import { defaults, switchScene, type Patch } from './settings'
import { waves, category, arpHz, lfoHz, type SynthPart, type OrganPart } from './sections'
import { stepIndex } from './synth'
import { Mixer } from './mixer'
import { effective } from './morph'
const rate = 24000
const rms = (x: Float32Array, from = 0, to = x.length / rate) => {
  const span = x.subarray(Math.round(from * rate), Math.round(to * rate))
  return Math.sqrt(span.reduce((sum, x) => sum + x * x, 0) / span.length)
}
const diff = (x: Float32Array, y: Float32Array) => rms(x.map((v, i) => v - y[i]))
function distinct(signals: Float32Array[]) {
  for (const [i, a] of signals.entries()) {
    expect(rms(a)).toBeGreaterThan(0.0001)
    for (const b of signals.slice(0, i)) expect(diff(a, b)).toBeGreaterThan(0.00001)
  }
}
function frequency(x: Float32Array) {
  let count = 0
  for (let i = 1; i < x.length; i++) if (x[i] > 0 && x[i - 1] <= 0) count++
  return (count * rate) / x.length
}
function rig(p: Patch) {
  const engine = new Engine(rate)
  const configure = () => engine.message({ type: 'configure', patch: effective(p) })
  configure()
  return {
    engine,
    configure,
    down: (note = 60, velocity = 95, id = note) => engine.message({ type: 'down', note, velocity, id }),
    up: (id = 60, lift = false) => engine.message({ type: 'up', id, lift, fast: false }),
    render: (seconds = 0.25) => {
      const out = Array.from({ length: 4 }, () => new Float32Array(Math.round(seconds * rate)))
      for (let start = 0; start < out[0].length; start += 128)
        engine.render(out.map((a) => a.subarray(start, start + 128)))
      return out
    },
  }
}
function organ(options: Partial<OrganPart> = {}) {
  const p = defaults()
  p.organ.on = true
  Object.assign(p.organ.parts[0], options)
  const r = rig(p)
  r.down()
  return r.render()[0]
}
function synth(options: Partial<SynthPart> = {}, note = 60, velocity = 95, clock = 120, wheel = 0) {
  const p = defaults()
  p.synth.on = true
  p.clock = clock
  p.wheel = wheel
  Object.assign(p.synth.parts[0], { wave: 2 }, options)
  const r = rig(p)
  r.down(note, velocity)
  return r.render()[1]
}
it('renders distinct organ registrations, all nine B3 partials, Vox mixes and switched Farf stops', () => {
  distinct([0, 1, 2, 3, 4, 5].map((model) => organ({ model })))
  distinct(
    Array.from({ length: 9 }, (_, i) =>
      organ({ bars: Array.from({ length: 9 }, (_, j) => (i === j ? 8 : 0)), click: false }),
    ),
  )
  const vox = (mix: number[]) => organ({ model: 1, bars: [1, 7, 3, 2, 1, 1, 1, ...mix] })
  distinct([vox([8, 0]), vox([0, 8]), vox([5, 3])])
  const farf = (n: number) => organ({ model: 2, bars: [0, 0, n, 0, 0, 0, 0, 0, 0] })
  expect(rms(farf(4))).toBe(0)
  expect(diff(farf(5), farf(8))).toBe(0)
  expect(rms(farf(5))).toBeGreaterThan(0.01)
})
it('detects click, single-trigger percussion settings, vibrato and mixed chorus on held manuals', () => {
  distinct([
    organ(),
    organ({ click: false }),
    ...[{}, { soft: true }, { fast: false }, { third: false }].map((a) =>
      organ({ ...a, percussion: true }),
    ),
  ])
  distinct(Array.from({ length: 6 }, (_, scanner) => organ({ scanner, vibrato: true })))
  const p = defaults()
  p.organ.on = true
  Object.assign(p.organ.parts[0], { bars: Array(9).fill(0), click: false, percussion: true })
  const r = rig(p)
  r.down()
  expect(rms(r.render(0.6)[0], 0, 0.1)).toBeGreaterThan(0.01)
  r.down(64)
  expect(rms(r.render(0.1)[0])).toBeLessThan(0.00001)
  r.up()
  r.up(64)
  r.render(0.1)
  r.down()
  expect(rms(r.render(0.1)[0])).toBeGreaterThan(0.01)
  p.organ.parts[0].bars[2] = 8
  r.configure()
  expect(rms(r.render(0.6)[0], 0.5, 0.6)).toBeGreaterThan(0.01)
  r.up()
  r.render(0.1)
  expect(r.engine.manuals[0].keys.length).toBe(0)
})
it('plays and releases independent organ octaves and controls held notes with level, pedal, bends and scene masks', () => {
  const p = defaults()
  p.organ.on = true
  p.organ.sustain = true
  p.organ.stick = true
  for (const o of p.organ.parts)
    Object.assign(o, { model: 0, bars: [0, 0, 8, 0, 0, 0, 0, 0, 0], click: false })
  const r = rig(p)
  r.down(69)
  expect(frequency(r.render()[0])).toBeCloseTo(440, -1)
  p.bend = 100
  r.configure()
  expect(frequency(r.render()[0])).toBeCloseTo(492, -1)
  r.up(69, true)
  const held = r.render()[0]
  expect(rms(held)).toBeGreaterThan(0.01)
  p.organ.parts[0].level /= 2
  r.configure()
  expect(rms(r.render()[0]) / rms(held)).toBeCloseTo(0.5, 1)
  p.organ.sustain = false
  r.configure()
  expect(rms(r.render()[0], 0.1)).toBeLessThan(0.0001)
  p.bend = 50
  p.organ.parts[1].enabled = true
  p.organ.parts[1].octave = 1
  p.organ.parts[0].enabled = false
  r.configure()
  r.down(69)
  expect(Math.abs(frequency(r.render()[0]) - 880)).toBeLessThan(6)
  switchScene(p)
  r.configure()
  expect(rms(r.render()[0], 0.1)).toBeLessThan(0.0001)
})
it('distinguishes the exact waveform set and changes control response only outside Pure', () => {
  expect(waves).toEqual([
    'Sine',
    'Triangle',
    'Saw',
    'Square',
    'Pulse 33',
    'Pulse 10',
    'White Noise',
    'Sync Saw',
    'Sync Square',
    'Multi Saw',
    'Multi Saw 8ve',
    'Super Saw',
    'Super Square',
    'FM 2-op (algorithm A)',
  ])
  distinct(waves.map((_, wave) => synth({ wave })))
  for (const [wave] of waves.entries()) {
    const delta = diff(synth({ wave, control: 15 }), synth({ wave, control: 84 }))
    if (category(wave) === 0) expect(delta).toBe(0)
    else expect(delta).toBeGreaterThan(0.005)
  }
})
it('changes tracking, topology, drive, resonance, cutoff, envelope motion, velocity and release', () => {
  const base = { freq: 43, filterAmount: 0 }
  distinct([0, 1, 2, 3].map((filterType) => synth({ ...base, filterType })))
  distinct([0, 1, 2, 3].map((tracking) => synth({ ...base, tracking }, 72)))
  distinct([0, 1, 2, 3].map((drive) => synth({ ...base, drive })))
  distinct(
    [
      base,
      { ...base, filter: false },
      { ...base, res: 88 },
      { ...base, freq: 25 },
      { ...base, filterAmount: 65 },
    ].map((settings) => synth(settings)),
  )
  const a = defaults().synth.parts[0]
  const settings = { freq: 37, filterAmount: 60, oscAmount: 79, wave: 13 }
  for (const key of ['oscEnv', 'filterEnv', 'ampEnv'] as const) {
    distinct(
      [{}, { attack: 57 }, { decay: 28 }, { velocity: 3 }].map((option) =>
        synth({ ...settings, [key]: { ...a[key], ...option } }, 60, 55),
      ),
    )
  }
  expect(diff(synth(settings), synth({ ...settings, pitchEnv: true }))).toBeGreaterThan(0.01)
  expect(rms(synth({}, 60, 30))).toBeLessThan(rms(synth({}, 60, 125)) * 0.6)
  const p = defaults()
  p.synth.on = true
  p.synth.parts[0].ampEnv.release = 74
  const r = rig(p)
  r.down()
  r.render(0.1)
  r.up()
  expect(rms(r.render(0.15)[1])).toBeGreaterThan(0.005)
  expect(rms(r.render(1.5)[1], 1)).toBeLessThan(0.0001)
  expect(r.engine.synths[0].voices).toHaveLength(0)
})
it('routes all LFO waveforms, synchronizes rate, detunes unison, and scales vibrato by wheel', () => {
  const base = { wave: 11, lfoDest: 1, lfoRate: 98 }
  distinct([0, 1, 2, 3, 4].map((lfoShape) => synth({ ...base, lfoShape })))
  distinct([0, 1, 2, 3].map((lfoDest) => synth({ ...base, lfoDest, freq: 40 })))
  distinct([0, 1, 2, 3].map((unison) => synth({ unison })))
  expect(diff(synth({ vib: 2 }), synth({}))).toBe(0)
  expect(diff(synth({ vib: 2 }, 60, 95, 120, 100), synth({ vib: 1 }))).toBe(0)
  distinct([synth({}), synth({ vib: 1 }), synth({ vib: 1, vibRate: 8 }), synth({ vib: 1, vibAmount: 9 })])
  const sync = { ...base, lfoSync: true }
  expect(lfoHz({ ...defaults().synth.parts[0], ...sync }, 120)).toBe(12)
  distinct([synth(sync), synth(sync, 60, 95, 180)])
})
it('renders mono restrikes, legato, priority and glide with fallback to the remaining key', () => {
  function pair(voice: number, priority = 0, glide = 0) {
    const p = defaults()
    p.synth.on = true
    const s = p.synth.parts[0]
    Object.assign(s, { voice, priority, glide, wave: 0, filter: false })
    s.ampEnv.attack = 55
    const r = rig(p)
    r.down(57)
    r.render(0.2)
    r.down(69)
    const sound = r.render(0.25)[1]
    r.up(69)
    r.render(0.3)
    if (!glide) expect(Math.abs(frequency(r.render()[1]) - 220)).toBeLessThan(6)
    return sound
  }
  distinct([pair(0), pair(1), pair(2), pair(2, 0, 83)])
  expect(Math.abs(frequency(pair(2, 1)) - 220)).toBeLessThan(6)
  expect(Math.abs(frequency(pair(2, 2)) - 440)).toBeLessThan(6)
  expect(rms(pair(1), 0, 0.05)).toBeLessThan(rms(pair(2), 0, 0.05) * 0.45)
})
it('runs clocked sample steps, repeats deterministic directions and stops held Gate, Arp and Poly chords', () => {
  const sequence = (direction: number) => Array.from({ length: 7 }, (_, i) => stepIndex(i, 4, direction))
  expect(sequence(0)).toEqual([0, 1, 2, 3, 0, 1, 2])
  expect(sequence(1)).toEqual([3, 2, 1, 0, 3, 2, 1])
  expect(sequence(2)).toEqual([0, 1, 2, 3, 2, 1, 0])
  expect(sequence(3)).toEqual(sequence(3))
  expect(sequence(3)).not.toEqual(sequence(0))
  const p = defaults()
  p.synth.on = true
  p.kbSync = true
  const s = p.synth.parts[0]
  Object.assign(s, { run: true, arpSync: true, arpRate: 57, range: 2, wave: 0, filter: false, hold: true })
  expect(arpHz(s, 120)).toBe(4)
  const r = rig(p)
  r.down(57)
  r.down(64)
  r.up(57)
  r.up(64)
  for (const n of [220, 330, 440, 659]) {
    const signal = r.render(0.25)[1]
    expect(Math.abs(frequency(signal.subarray(480, 3600)) - n)).toBeLessThan(10)
    expect(rms(signal, 0.23)).toBeLessThan(0.001)
  }
  s.hold = false
  r.configure()
  r.render(0.3)
  expect(r.engine.synths[0].notes).toHaveLength(0)
  expect(r.engine.synths[0].voices).toHaveLength(0)
  const arp = { ...s, arp: 2, hardness: 100 }
  const gated = synth(arp)
  expect(rms(gated, 0.17, 0.24)).toBeLessThan(0.001)
  distinct([
    gated,
    synth({ ...arp, hardness: 0 }),
    synth({ ...arp, run: false }),
    synth({ ...arp, arpSync: false }),
    synth(arp, 60, 95, 200),
  ])
  s.arp = 1
  r.configure()
  r.down(60)
  r.down(64)
  r.render(0.04)
  expect(r.engine.synths[0].voices).toHaveLength(2)
  r.engine.message({ type: 'clear' })
  expect(rms(r.render()[1])).toBe(0)
})
it('applies split weights before transposition, interpolates drawbars and removes all generated voices on panic', () => {
  const p = defaults()
  p.organ.on = p.synth.on = true
  p.split = true
  p.points[1].width = 6
  p.organ.parts[0].zone.to = 0
  for (const s of p.synth.parts) {
    s.enabled = true
    s.zone.from = 1
  }
  p.transposing = true
  p.transpose = 6
  p.morphs = [{ source: 'pedal', key: 'organ.0.level', end: 0 }]
  const r = rig(p)
  r.down(60)
  const first = r.render()
  expect(first.every((x) => rms(x) > 0.001)).toBe(true)
  expect(r.engine.manuals[0].keys[0].weight).toBe(0.5)
  expect(r.engine.synths[0].voices[0].note.midi).toBe(66)
  p.pedal = 100
  r.configure()
  expect(rms(r.render()[0], 0.1)).toBeLessThan(0.0001)
  r.engine.message({ type: 'clear' })
  r.down(50)
  expect(
    r
      .render()
      .slice(1)
      .every((x) => !rms(x)),
  ).toBe(true)
  r.engine.message({ type: 'clear' })
  expect(r.render().every((x) => !rms(x))).toBe(true)
  expect(r.engine.manuals.every((m) => !m.keys.length)).toBe(true)
  expect(r.engine.synths.every((m) => !m.voices.length && !m.notes.length)).toBe(true)
})
async function through(p: Patch) {
  const r = rig(p)
  r.down(57)
  const signals = r.render(0.7)
  const ctx = new OfflineAudioContext(2, rate, rate)
  const mixer = new Mixer(ctx as unknown as BaseAudioContext)
  mixer.configure(effective(p), 0)
  for (const [i, data] of signals.entries()) {
    const buffer = ctx.createBuffer(1, data.length, rate)
    buffer.getChannelData(0).set(data)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(mixer.inputs[i + 2] as unknown as Parameters<typeof source.connect>[0])
    source.start(0.08)
  }
  const result = await ctx.startRendering()
  mixer.dispose()
  return result.getChannelData(0).slice()
}
it('routes the shared organ and each independent synth through effects, the rotary motors and one master', async () => {
  const p = defaults()
  p.on = false
  p.organ.on = true
  p.organ.parts[1].enabled = true
  const dry = await through(p)
  p.rotor.organ = true
  const slow = await through(p)
  p.rotor.stop = true
  const stop = await through(p)
  p.rotor.fast = true
  const fast = await through(p)
  p.rotor.drive = 90
  distinct([dry, slow, stop, fast, await through(p)])
  p.organ.fx.mod2.on = true
  expect(diff(fast, await through(p))).toBeGreaterThan(0.001)
  for (const s of p.synth.parts) s.enabled = true
  p.synth.on = true
  p.master = 0
  expect(rms(await through(p))).toBeLessThan(0.000001)
  p.master = 90
  p.organ.on = false
  const plain = await through(p)
  for (const s of p.synth.parts) {
    s.fx.delay.on = true
    expect(diff(await through(p), plain)).toBeGreaterThan(0.001)
    s.fx.delay.on = false
  }
})
it('responds to a moving rotary morph and to drive independently of the speed setting', async () => {
  const p = defaults()
  p.on = false
  p.organ.on = true
  p.rotor.organ = true
  p.morphs = [{ source: 'wheel', key: 'rotor.fast', end: 1 }]
  p.wheel = 0
  const slow = await through(p)
  p.wheel = 55
  const middle = await through(p)
  p.wheel = 100
  const fast = await through(p)
  p.rotor.drive = 88
  distinct([slow, middle, fast, await through(p)])
})
