// @vitest-environment node
import { readFile, readdir } from 'node:fs/promises'
import { OfflineAudioContext } from 'node-web-audio-api'
import { expect, it, vi } from 'vitest'
import { Piano, audioDevice } from './audio'
import { defaults, types, type Patch, type Part } from './settings'
import { Notes } from './notes'
import manifest from '../IMPLEMENTATION_DETAILS.json'

const rate = 24000
const rms = (x: Float32Array, start = 0, stop = 1) => {
  const span = x.subarray(Math.round(start * rate), Math.round(stop * rate))
  return Math.sqrt(span.reduce((a, b) => a + b * b, 0) / span.length)
}
const diff = (x: Float32Array, y: Float32Array) => rms(x.map((v, i) => v - y[i]))
const load = async (path: string) => {
  const data = await readFile('public/' + path)
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
}
async function sound(p: Patch, velocity = 75, pedal = false, recorded = false) {
  const ctx = new OfflineAudioContext(2, rate, rate)
  let time = 0
  const piano = new Piano(ctx as unknown as BaseAudioContext, () => time)
  const part = p.parts[0]
  if (recorded && part.type < 3) await piano.load(load, part.type)
  piano.configure(p)
  const notes = new Notes(piano, () => {})
  time = 0.075
  if (pedal) notes.pedal('test', true)
  notes.down('middle', 60, velocity)
  time = 0.3
  notes.up('middle')
  time = 0.65
  notes.pedal('test', false)
  const result = await ctx.startRendering()
  const left = result.getChannelData(0).slice(),
    right = result.getChannelData(1).slice()
  piano.dispose()
  return { left, right }
}
async function play(part: Partial<Part>, pedal = false, recorded = false) {
  const p = defaults()
  Object.assign(p.parts[0], part)
  return (await sound(p, 75, pedal, recorded)).left
}
it('maps every shipped file to a licensed recording, root and dynamic', async () => {
  const files = (await readdir('public', { recursive: true }))
    .filter((f) => /\.(?:ogg|wav|flac|mp3)$/.test(f))
    .map((f) => 'public/' + f)
  expect(manifest.audio.files.map((f) => f.path).sort()).toEqual(files.sort())
  for (const [i, count] of [60, 66, 15].entries()) {
    const source = manifest.audio.sampleSources[i]
    const cuts = manifest.audio.files.filter((f) =>
      f.packFile.startsWith(types[i].toLowerCase() + '/' + source.id + '/'),
    )
    expect(cuts).toHaveLength(count)
    expect(new Set(cuts.map((f) => f.midi)).size).toBeGreaterThanOrEqual(15)
    expect(new Set(cuts.map((f) => f.velocityLayer)).size).toBe(i === 2 ? 1 : 2)
    for (const cut of cuts) {
      expect(cut.origin).toBe('pack')
      expect(cut.path).toContain('/' + cut.midi + '-' + cut.velocityLayer)
      expect(cut.packFile).toContain(cut.rootNote)
    }
  }
})
it('renders six distinct models including both acoustic dynamics and velocity-filtered tines', async () => {
  const results: Float32Array[] = []
  for (let type = 0; type < 6; type++) {
    const a = await play({ type }, false, true)
    expect(rms(a, 0.095, 0.24)).toBeGreaterThan(0.001)
    for (const b of results) expect(diff(a, b)).toBeGreaterThan(0.001)
    results.push(a)
    if (type < 3) {
      const p = defaults()
      p.parts[0].type = type
      const b = (await sound(p, 110, false, true)).left
      expect(rms(b)).toBeGreaterThan(rms(a))
      const scale = rms(a) / rms(b),
        normalized = b.map((x) => x * scale)
      expect(diff(a, normalized)).toBeGreaterThan(0.00001)
      expect(diff(a, await play({ type }))).toBeGreaterThan(0.001)
    }
  }
})
it('shapes touch and gain independently and colors timbre, including Dyno and unison width', async () => {
  for (const key of ['touch', 'comp'] as const) {
    let last = 0
    for (let i = 0; i < (key === 'touch' ? 3 : 4); i++) {
      const energy = rms(await play({ [key]: i }))
      expect(energy).toBeGreaterThan(last * 1.04)
      last = energy
    }
  }
  const results: Float32Array[] = []
  for (let tone = 0; tone < 6; tone++) {
    const a = await play({ type: 2, tone }, false, true)
    for (const b of results) expect(diff(a, b)).toBeGreaterThan(0.00001)
    results.push(a)
  }
  for (let unison = 0; unison < 4; unison++) {
    const p = defaults()
    p.parts[0].unison = unison
    const { left, right } = await sound(p)
    if (!unison) expect(diff(left, right)).toBeLessThan(0.000001)
    else expect(diff(left, right)).toBeGreaterThan(0.0001)
  }
})
it('releases each layer according to its own SUSTPED, ignores Soft Release for Clav and resonates with open dampers', async () => {
  const dry = await play({}),
    held = await play({}, true)
  expect(rms(held, 0.49, 0.61)).toBeGreaterThan(0.001)
  expect(rms(held, 0.85, 0.99)).toBeLessThan(0.00001)
  expect(diff(dry, await play({ sustain: false }, true))).toBeLessThan(0.000001)
  expect(rms(await play({ soft: true }), 0.42, 0.48)).toBeGreaterThan(rms(dry, 0.42, 0.48) * 3)
  expect(diff(await play({ type: 3 }), await play({ type: 3, soft: true }))).toBeLessThan(0.000001)
  expect(diff(held, await play({ res: true }, true))).toBeGreaterThan(0.0001)
  expect(diff(dry, await play({ res: true }))).toBeLessThan(0.000001)
  const p = defaults()
  p.parts[0].sustain = false
  Object.assign(p.parts[1], { enabled: true, type: 0, octave: 1 })
  const both = (await sound(p, 75, true)).left
  p.parts[0].enabled = false
  const second = (await sound(p, 75, true)).left
  expect(diff(both, second)).toBeGreaterThan(0.001)
  expect(diff(both.slice(rate * 0.52), second.slice(rate * 0.52))).toBeLessThan(0.00001)
})
it('shifts octaves and bends only routed layers, scales level and mutes through Master', async () => {
  const p = defaults()
  function frequency(x: Float32Array) {
    let max = 0,
      f = 0
    for (let hz = 110; hz < 600; hz++) {
      let a = 0,
        b = 0
      for (let i = rate * 0.1; i < rate * 0.29; i++) {
        a += x[i] * Math.sin((2 * Math.PI * hz * i) / rate)
        b += x[i] * Math.cos((2 * Math.PI * hz * i) / rate)
      }
      if (Math.hypot(a, b) > max) {
        max = Math.hypot(a, b)
        f = hz
      }
    }
    return f
  }
  p.bend = 100
  const base = (await sound(p)).left
  expect(Math.abs(frequency(base) - 262)).toBeLessThan(3)
  p.parts[0].stick = true
  expect(Math.abs(frequency((await sound(p)).left) - 294)).toBeLessThan(3)
  p.parts[0].stick = false
  p.parts[0].octave = 1
  expect(Math.abs(frequency((await sound(p)).left) - 523)).toBeLessThan(3)
  p.parts[0].octave = 0
  p.parts[0].level = 48
  expect(rms((await sound(p)).left) / rms(base)).toBeCloseTo(0.5, 2)
  p.master = 47
  expect(rms((await sound(p)).left) / rms(base)).toBeCloseTo(0.25, 2)
  p.master = 0
  expect(rms((await sound(p)).left)).toBeLessThan(0.000001)
  p.on = false
  expect(rms((await sound(p)).left)).toBe(0)
})
it('keeps B sounding when A is removed and ends the strike exactly once after cleanup', async () => {
  const ctx = new OfflineAudioContext(2, rate, rate)
  let now = 0
  const piano = new Piano(ctx as unknown as BaseAudioContext, () => now)
  const p = defaults()
  p.parts[1].enabled = true
  p.parts[1].unison = 2
  piano.configure(p)
  now = 0.1
  const end = vi.fn(),
    voice = piano.play(60, 100, end)
  expect(piano.count).toBe(2)
  now = 0.25
  p.parts[0].enabled = false
  piano.configure(p)
  now = 0.55
  voice.release(false)
  const result = await ctx.startRendering()
  const data = result.getChannelData(0)
  expect(rms(data, 0.42, 0.52)).toBeGreaterThan(0.0002)
  expect(rms(data, 0.88, 0.99)).toBeLessThan(0.000001)
  await vi.waitFor(() => expect(piano.count).toBe(0))
  expect(end).toHaveBeenCalledOnce()
  piano.dispose()
})
it('creates one context, reports a bank failure separately and keeps the other samples playable', async () => {
  const ctx = new OfflineAudioContext(2, rate, rate)
  const create = vi.fn(() => ctx as unknown as AudioContext)
  const status = vi.fn()
  const device = audioDevice(status, create, async (path) => {
    if (path.includes('upright/')) throw Error('Unavailable')
    return load(path)
  })
  await vi.waitFor(() => expect(status).toHaveBeenLastCalledWith('Grand ready'))
  const p = defaults()
  p.parts[0].type = 1
  device.configure!(p)
  expect(status).toHaveBeenLastCalledWith('Sample error · synth fallback')
  device.play(60, 100, vi.fn())
  expect(rms((await ctx.startRendering()).getChannelData(0))).toBeGreaterThan(0.001)
  expect(create).toHaveBeenCalledOnce()
  device.close()
})
