// @vitest-environment node
import { readFile, readdir } from 'node:fs/promises'
import { OfflineAudioContext } from 'node-web-audio-api'
import { expect, it, vi } from 'vitest'
import { Piano, audioDevice } from './audio'
import { Notes } from './notes'
import library from '../IMPLEMENTATION_DETAILS.json'
const manifest = {
  audio: { ...library.audio, files: library.audio.files.filter((f) => f.path.startsWith('public/grand/')) },
}

const rate = 48000
function rms(samples: Float32Array, from: number, to: number) {
  const span = samples.subarray(Math.round(from * rate), Math.round(to * rate))
  return Math.sqrt(span.reduce((sum, a) => sum + a * a, 0) / span.length)
}
async function load(path: string) {
  const data = await readFile('public/' + path)
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
}
it('declares exactly the shipped cuts and the licensed source', async () => {
  expect(manifest.audio.files.map((f) => f.path).sort()).toEqual(
    (await readdir('public/grand')).map((file) => 'public/grand/' + file).sort(),
  )
  expect(manifest.audio.files).toHaveLength(60)
  expect(manifest.audio.sampleSources[0].license).toBe('CC-BY-3.0')
  for (const f of manifest.audio.files) {
    expect(f.origin).toBe('pack')
    expect(f.packFile).toContain(f.rootNote + 'v' + f.velocityLayer + '.flac')
  }
})
it('renders the actual grand, including velocity, pitch, pedal, releases and a bounded ten-note chord', async () => {
  const ctx = new OfflineAudioContext(2, rate * 6, rate)
  let now = 0
  const piano = new Piano(ctx as unknown as BaseAudioContext, () => now)
  await piano.load(load)
  const notes = new Notes(piano, () => {})
  function strike(time: number, v: number, sustain = false) {
    now = time
    notes.down('a', 69, v)
    if (sustain) notes.pedal('pedal', true)
    now += 0.2
    notes.up('a')
    now += 0.5
    notes.pedal('pedal', false)
  }
  strike(0, 32)
  strike(1, 80)
  strike(2, 118)
  strike(3, 118, true)
  now = 4.2
  for (const key of [36, 43, 48, 52, 55, 60, 64, 67, 71, 74]) notes.down(String(key), key, 127)
  expect(notes.count).toBe(10)
  now = 5
  notes.clear()
  expect(notes.count).toBe(0)
  const data = (await ctx.startRendering()).getChannelData(0)
  const amplitudes = [0, 1, 2].map((t) => rms(data, t + 0.03, t + 0.19))
  expect(amplitudes[0]).toBeGreaterThan(0.0008)
  expect(amplitudes[1]).toBeGreaterThan(2 * amplitudes[0])
  expect(amplitudes[2]).toBeGreaterThan(1.15 * amplitudes[1])
  expect(rms(data, 2.22, 2.25)).toBeGreaterThan(0.0001)
  expect(rms(data, 2.53, 2.68)).toBeLessThan(0.00001)
  expect(rms(data, 3.53, 3.68)).toBeGreaterThan(0.002)
  expect(rms(data, 4.28, 4.6)).toBeGreaterThan(0.015)
  expect(rms(data, 5.1, 6)).toBeLessThan(0.00001)
  expect(data.reduce((a, b) => Math.max(a, Math.abs(b)), 0)).toBeLessThan(0.98)
  // Look for the recorded fundamental near concert A.
  const spectrum = Array.from({ length: 41 }, (_, j) => {
    let real = 0,
      imag = 0
    const step = (2 * Math.PI * (420 + j)) / rate
    for (let i = rate * 3.08; i < rate * 3.5; i++) {
      real += data[i] * Math.cos(i * step)
      imag += data[i] * Math.sin(i * step)
    }
    return Math.hypot(real, imag)
  })
  const frequency = 420 + spectrum.indexOf(Math.max(...spectrum))
  expect(Math.abs(frequency - 440)).toBeLessThan(4)
  await vi.waitFor(() => expect(piano.count).toBe(0))
  piano.dispose()
})
it('keeps the generated fallback audible after a load error and releases its nodes', async () => {
  const ctx = new OfflineAudioContext(2, rate, rate)
  const status = vi.fn()
  const device = audioDevice(
    status,
    () => ctx as unknown as AudioContext,
    async () => {
      throw Error()
    },
  )
  expect(status).toHaveBeenCalledWith('Loading · synth fallback')
  await vi.waitFor(() => expect(status).toHaveBeenLastCalledWith('Sample error · synth fallback'))
  const ended = vi.fn()
  device.play(60, 90, vi.fn())
  const signal = (await ctx.startRendering()).getChannelData(0)
  expect(rms(signal, 0.1, 0.2)).toBeGreaterThan(0.002)
  const render = new OfflineAudioContext(2, rate, rate)
  let t = 0
  const piano = new Piano(render as unknown as BaseAudioContext, () => t)
  piano.play(60, 90, ended)
  t = 0.2
  piano.silence()
  const out = (await render.startRendering()).getChannelData(0)
  expect(rms(out, 0.1, 0.2)).toBeGreaterThan(0.002)
  expect(rms(out, 0.25, 0.9)).toBeLessThan(0.00001)
  await vi.waitFor(() => expect(piano.count).toBe(0))
  expect(ended).toHaveBeenCalledOnce()
  piano.dispose()
})
