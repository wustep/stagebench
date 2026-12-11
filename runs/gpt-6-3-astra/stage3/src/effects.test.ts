// @vitest-environment node
import { OfflineAudioContext } from 'node-web-audio-api'
import { expect, it } from 'vitest'
import { Mixer } from './mixer'
import {
  defaults,
  units,
  settings,
  amps,
  mod1Names,
  mod2Names,
  spaces,
  shared,
  echoSeconds,
  type Layer,
  type Patch,
  type Unit,
} from './settings'
import { edit } from './bindings'

const rate = 24000
const rms = (x: Float32Array, start = 0, stop = 2) => {
  const span = x.subarray(Math.round(start * rate), Math.round(stop * rate))
  return Math.sqrt(span.reduce((a, b) => a + b * b, 0) / span.length)
}
const diff = (x: Float32Array, y: Float32Array) => rms(x.map((v, j) => v - y[j]))
const wave = (frequency: number, t: number) => Math.sin(2 * Math.PI * frequency * t)
const testTone = (t: number) =>
  t < 0.39 ? (0.1 + 0.09 * wave(6, t)) * (wave(123, t) + wave(770, t) + 0.6 * wave(4800, t)) : 0

async function render(p: Patch, i: Layer = 0, signal = testTone, length = 1.25) {
  const ctx = new OfflineAudioContext(2, length * rate, rate)
  const mixer = new Mixer(ctx as unknown as BaseAudioContext)
  mixer.configure(p, 0)
  const input = ctx.createBuffer(1, rate, rate)
  const x = input.getChannelData(0)
  for (let j = 0; j < x.length; j++) x[j] = signal(j / rate)
  const src = ctx.createBufferSource()
  src.buffer = input
  src.connect(mixer.inputs[i] as unknown as Parameters<typeof src.connect>[0])
  src.start(0.08)
  const result = await ctx.startRendering()
  mixer.dispose()
  return result.getChannelData(0).slice()
}
function enabled(unit: Unit, type = 0) {
  const p = defaults(),
    u = p.parts[0].fx[unit]
  u.on = true
  if ('type' in u) u.type = type
  return p
}

for (const unit of units)
  it(unit + ' processes its bus, with independent types, bypass and depth', async () => {
    const dry = await render(defaults())
    const names = {
      mod1: mod1Names,
      mod2: mod2Names,
      delay: ['echo'],
      ampEq: amps,
      compressor: ['comp'],
      reverb: spaces,
    }[unit]
    const renders: Float32Array[] = []
    for (const [j, name] of names.entries()) {
      const p = enabled(unit, j)
      const out = await render(p)
      expect(rms(out), name).toBeGreaterThan(0.00002)
      expect(diff(out, dry), name).toBeGreaterThan(0.0001)
      for (const previous of renders) expect(diff(previous, out), name).toBeGreaterThan(0.00007)
      renders.push(out)
      p.effects = false
      expect(diff(await render(p), dry)).toBeLessThan(0.000001)
      p.effects = true
      p.parts[0].fx[unit].on = false
      expect(diff(await render(p), dry)).toBeLessThan(0.000001)
    }
    const patch = enabled(unit)
    const params = {
      mod1: ['rate', 'amount'],
      mod2: ['rate', 'amount'],
      delay: ['bpm', 'mix', 'feedback'],
      ampEq: ['drive', 'bass', 'mid', 'freq', 'treble'],
      compressor: ['amount', 'fast'],
      reverb: ['color', 'mix'],
    }[unit]
    for (const name of params) {
      const next = structuredClone(patch)
      Object.assign(next.parts[0].fx[unit], {
        [name]: name === 'fast' ? true : name === 'color' ? 1 : name === 'bpm' ? 200 : 88,
      })
      expect(diff(await render(next), renders[0]), name).toBeGreaterThan(0.00001)
    }
    const u = patch.parts[0].fx[unit]
    if ('mix' in u) {
      u.mix = 0
      expect(diff(await render(patch), dry)).toBeLessThan(0.000001)
      u.mix = 100
      expect(rms(await render(patch), 0.08, unit === 'delay' ? 0.45 : 0.088)).toBeLessThan(0.00001)
    }
  })
it('filters successive feedback passes without altering the dry signal or first echo', async () => {
  const p = enabled('delay'),
    d = p.parts[0].fx.delay
  Object.assign(d, { bpm: 240, feedback: 85, mix: 55 })
  const burst = (t: number) => (t < 0.06 ? 0.25 * (wave(220, t) + wave(4200, t)) : 0)
  const outputs: Float32Array[] = []
  for (let j = 0; j < 4; j++) {
    d.filter = j
    outputs.push(await render(p, 0, burst))
  }
  const band = (data: Float32Array, echo: number, f: number) => {
    let sin = 0,
      cos = 0
    for (let j = 0; j < rate * 0.05; j++) {
      const v = data[(0.085 + 0.25 * echo) * rate + j]
      sin += v * wave(f, j / rate)
      cos += v * Math.cos((2 * Math.PI * f * j) / rate)
    }
    return Math.hypot(sin, cos)
  }
  for (const x of outputs.slice(1)) {
    expect(diff(x.slice(0, rate * 0.52), outputs[0].slice(0, rate * 0.52))).toBeLessThan(0.000001)
    expect(diff(x, outputs[0])).toBeGreaterThan(0.001)
  }
  for (const [j, hz] of [
    [1, 4200],
    [2, 220],
    [3, 4200],
  ]) {
    const relative = (n: number) => band(outputs[j], n, hz) / band(outputs[0], n, hz)
    expect(relative(2)).toBeLessThan(0.5)
    expect(relative(3)).toBeLessThan(relative(2) * 0.55)
  }
  d.feedback = 0
  expect(rms(await render(p, 0, burst), 0.53, 1)).toBeLessThan(0.00001)
})
it('uses the same tap clock for delay and LFO subdivisions', async () => {
  let p = enabled('delay')
  const hit = (at: number) => (p = edit(p, 'effects-delay-tap-set', -1, false, at))
  hit(1000)
  hit(1400)
  expect(p.clock).toBe(150)
  const d = p.parts[0].fx.delay
  expect(echoSeconds(p, d)).toBeCloseTo(0.4)
  const local = await render(p)
  d.sync = true
  d.division = 67
  expect(diff(await render(p), local)).toBeLessThan(0.00001)
  d.division = 50
  expect(echoSeconds(p, d)).toBeCloseTo(0.2)
  expect(diff(await render(p), local)).toBeGreaterThan(0.002)
  d.on = false
  const m = p.parts[0].fx.mod1
  Object.assign(m, { on: true, sync: true, rate: 67, type: 1 })
  const slower = await render(p)
  p.clock = 250
  expect(diff(await render(p), slower)).toBeGreaterThan(0.002)
})
it('targets a manual layer independently, links group settings and restores private chains', async () => {
  let p = defaults()
  p.parts[1].enabled = true
  const dryA = await render(p),
    dryB = await render(p, 1)
  p = edit(p, 'effects-layer-focus-piano')
  expect(p.focus).toBe(0)
  expect(p.target).toBe(1)
  p = edit(p, 'effects-mod-2-on')
  expect(diff(await render(p), dryA)).toBeLessThan(0.000001)
  expect(diff(await render(p, 1), dryB)).toBeGreaterThan(0.0002)
  p = edit(p, 'effects-layer-focus-piano', -1, true)
  expect(diff(await render(p), dryA)).toBeGreaterThan(0.001)
  p = edit(p, 'effects-mod-2-on')
  expect(diff(await render(p, 1), dryB)).toBeLessThan(0.000001)
  p = edit(p, 'effects-group')
  expect(diff(await render(p, 1), dryB)).toBeGreaterThan(0.0002)
  p = edit(p, 'piano-layer-a-focus')
  expect(p.target).toBe(0)
})
for (const key of shared)
  it(key + ' global reaches both layers and releases their settings', async () => {
    let p = defaults()
    p.parts[1].enabled = true
    const dry = [await render(p), await render(p, 1)]
    p = edit(edit(p, 'effects-shift'), 'effects-' + key + '-on')
    expect(p.global[key]).toBe(true)
    expect(settings(p, 0, key)).toBe(settings(p, 1, key))
    for (const i of [0, 1] as const) expect(diff(await render(p, i), dry[i])).toBeGreaterThan(0.0001)
    p = edit(p, 'effects-' + key + '-on', -1, true)
    for (const i of [0, 1] as const) expect(diff(await render(p, i), dry[i])).toBeLessThan(0.000001)
  })
it('modulates the reverb tail in the shared Rotary before the layer and master levels', async () => {
  const p = enabled('ampEq', 6)
  const r = p.parts[0].fx.reverb
  Object.assign(r, { on: true, type: 4, mix: 100 })
  const slow = await render(p)
  p.rotor.fast = true
  const fast = await render(p)
  expect(rms(slow, 0.55, 1)).toBeGreaterThan(0.0001)
  expect(diff(slow.slice(rate * 0.55), fast.slice(rate * 0.55))).toBeGreaterThan(0.0001)
  p.rotor.drive = 85
  expect(diff(await render(p), fast)).toBeGreaterThan(0.0001)
  p.rotor.on = false
  expect(diff(await render(p), slow)).toBeGreaterThan(0.0001)
  p.rotor.on = true
  p.parts[0].level = 0
  expect(rms(await render(p))).toBeLessThan(0.000001)
  p.parts[0].level = 100
  p.parts[1].enabled = true
  p.group = true
  p.grouped = p.parts[0].fx
  p.master = 0
  expect(rms(await render(p))).toBeLessThan(0.000001)
  expect(rms(await render(p, 1))).toBeLessThan(0.000001)
})

it('compresses the ratio between a soft phrase and a loud accent', async () => {
  const p = enabled('compressor')
  const phrase = (t: number) => (t < 0.45 ? 0.012 : 0.4) * wave(360, t)
  const ratio = async (amount: number) => {
    p.parts[0].fx.compressor.amount = amount
    const x = await render(p, 0, phrase)
    return rms(x, 0.8, 1) / rms(x, 0.3, 0.46)
  }
  expect(await ratio(90)).toBeLessThan(0.45 * (await ratio(8)))
})
it('shortens Booth reflections and darkens the high end of the reverberant field', async () => {
  const p = enabled('reverb'),
    reverb = p.parts[0].fx.reverb
  const pulse = (t: number) => (t < 0.03 ? 0.4 * wave(5200, t) : 0)
  reverb.mix = 100
  reverb.type = 1
  const booth = await render(p, 0, pulse)
  reverb.type = 5
  const cathedral = await render(p, 0, pulse)
  expect(rms(cathedral, 0.55, 1)).toBeGreaterThan(0.00001)
  expect(rms(booth, 0.55, 1)).toBeLessThan(0.000001)
  reverb.color = 1
  const bright = await render(p, 0, pulse)
  reverb.color = 2
  const dark = await render(p, 0, pulse)
  expect(rms(bright)).toBeGreaterThan(2 * rms(dark))
})
