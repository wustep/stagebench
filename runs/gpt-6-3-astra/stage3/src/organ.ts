import type { OrganPart } from './sections'
import { transpose, zoneGain, type Patch } from './settings'

export const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)
export const cycle = (phase: number) => phase - Math.floor(phase)
const table = Float32Array.from({ length: 4096 }, (_, i) => Math.sin((i * Math.PI) / 2048))
export const sine = (phase: number) => table[(phase * 4096) & 4095]
export function noise(seed: number) {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0
}

const wheel = [0.5, 1.5, 1, 2, 3, 4, 5, 6, 8]
const farf = [0.5, 0.5, 1, 1, 1, 1, 2, 2, 3]
const vox = [0.5, 1, 2, 4, 3, 5, 6]
// Each registration produces a periodic source at half the played frequency.
// Cache the spectrum as a wavetable. Rebuild when the physical bars move.
const tables = new Map<string, Float32Array>()
function registration(a: OrganPart, frequency: number, rate: number) {
  const max = Math.min(96, Math.floor((rate * 0.94) / frequency))
  const key = [a.model, max, ...a.bars.map((x) => Math.round(x * 32))].join('/')
  const found = tables.get(key)
  if (found) return found
  const partials = new Float32Array(max + 1)
  function rank(foot: number, gain: number, weights: number[]) {
    for (let n = 1; n <= weights.length; n++) {
      const h = foot * 2 * n
      if (h <= max) partials[h] += weights[n - 1] * gain
    }
  }
  const b = a.bars
  for (let j = 0; j < 9; j++) {
    const gain = (b[j] / 8) ** 1.55
    if (!gain) continue
    switch (a.model) {
      case 0:
      case 4:
        if (a.model === 0 || j === 0 || j === 2) rank(wheel[j], gain, [1, 0.022, 0.012])
        break
      case 1: {
        if (j >= 7) break
        const mellow = b[7] / 8,
          bright = b[8] / 8
        rank(vox[j], gain, [
          0.78 * mellow + 0.48 * bright,
          0.08 * mellow,
          0.12 * mellow + 0.39 * bright,
          0,
          0.24 * bright,
          0,
          0.155 * bright,
          0,
          0.11 * bright,
          0,
          0.08 * bright,
        ])
        if (j > 3) rank([0, 0, 0, 0, 4, 8, 10][j], gain * 0.46, [mellow + bright, 0.27 * bright])
        break
      }
      case 2:
        if (b[j] > 4)
          rank(
            farf[j],
            0.65,
            [
              [1, 0.2, 0.12],
              [0.45, -0.31, 0.24, -0.17, 0.13, -0.1, 0.09],
              [1, 0.06, 0.03],
              [0.44, 0, 0.47, 0, 0.27, 0, 0.1],
              [0.62, 0.55, 0.38, 0.2, 0.12, 0.09],
              [0.4, -0.32, 0.23, -0.22, 0.16, -0.15, 0.13, -0.11, 0.1],
              [0.68, 0.08],
              [0.38, 0.31, 0.21, 0.16, 0.12, 0.1],
              [0.58, 0.16, 0.11],
            ][j],
          )
        break
      default:
        rank(
          wheel[j],
          gain * (1 - 0.045 * j),
          a.model === 3
            ? [1, 0.22, 0.084, 0.04, 0.025]
            : [0.85, 0.47, 0.33, 0.22, 0.19, 0.09, 0.057, 0.042],
        )
    }
  }
  const wave = new Float32Array(1024)
  for (let n = 1; n <= max; n++) {
    const k = partials[n]
    if (!k) continue
    for (let i = 0; i < wave.length; i++) wave[i] += k * table[(4 * i * n) & 4095]
  }
  if (tables.size >= 256) tables.delete(tables.keys().next().value!)
  tables.set(key, wave)
  return wave
}
function read(t: Float32Array, x: number) {
  const index = x * 1024,
    i = index | 0
  return t[i] + (t[(i + 1) & 1023] - t[i]) * (index - i)
}
class Key {
  phase = 0
  wet = 0
  gain = 0
  age = 0
  lifted = false
  released = false
  seed: number
  wave: Float32Array
  old?: Float32Array
  fade = 1
  constructor(
    readonly id: number,
    readonly frequency: number,
    readonly weight: number,
    readonly rate: number,
    a: OrganPart,
  ) {
    this.seed = noise(id + 185)
    this.wave = registration(a, frequency, rate)
  }
  update(a: OrganPart) {
    const wave = registration(a, this.frequency, this.rate)
    if (this.wave !== wave) {
      this.old = this.wave
      this.wave = wave
      this.fade = 0
    }
  }
  sample(a: OrganPart, ratio: number, mod: number, percussion: number) {
    const pipes = a.model === 3 || a.model === 5
    const step = (this.frequency * ratio) / (2 * this.rate)
    this.phase = cycle(this.phase + step)
    this.wet = cycle(this.wet + step * (1 + mod))
    let x = read(this.wave, this.phase)
    if (a.vibrato) x = a.scanner < 3 ? 0.55 * (x + read(this.wave, this.wet)) : read(this.wave, this.wet)
    if (this.old) {
      x += (read(this.old, this.phase) - x) * (1 - this.fade)
      this.fade += 190 / this.rate
      if (this.fade >= 1) this.old = undefined
    }
    this.gain +=
      ((Number(!this.released) - this.gain) * (this.released ? (pipes ? 35 : 310) : pipes ? 44 : 680)) /
      this.rate
    if (a.model === 0 && a.percussion) x += percussion * sine(this.phase * (a.third ? 6 : 4))
    if (this.age < 0.07) {
      this.seed = noise(this.seed)
      const random = this.seed / 2147483648 - 1
      if ((a.model === 0 || a.model === 4) && a.click) x += random * 1.25 * Math.exp(-this.age * 390)
      if (pipes) x += random * 0.19 * Math.exp(-this.age * 62)
    }
    this.age += 1 / this.rate
    return x * this.gain * this.weight * 0.088
  }
}
export class Manual {
  keys: Key[] = []
  private phase = 0
  private percussion = 0
  private ratio = 1
  private level = 0
  constructor(
    readonly index: number,
    readonly rate: number,
  ) {}
  configure(p: Patch) {
    const a = p.organ.parts[this.index]
    this.ratio = p.organ.stick ? 2 ** ((p.bend - 50) / 300) : 1
    for (const k of this.keys) {
      if (!a.enabled || !p.organ.on || (k.lifted && !p.organ.sustain)) k.released = true
      k.update(a)
    }
  }
  down(p: Patch, id: number, midi: number) {
    const a = p.organ.parts[this.index]
    const weight = zoneGain(p, a.zone, midi)
    if (!p.organ.on || !a.enabled || !weight) return
    if (!this.keys.some((k) => !k.released && !k.lifted)) this.percussion = 1
    if (this.keys.length >= 48) this.keys.shift()
    this.keys.push(new Key(id, hz(midi + 12 * a.octave + transpose(p)), weight, this.rate, a))
  }
  up(p: Patch, id: number, lift: boolean) {
    for (const k of this.keys)
      if (k.id === id) {
        k.lifted = true
        if (!lift || !p.organ.sustain) k.released = true
      }
  }
  render(p: Patch, out: Float32Array) {
    if (!this.keys.length) return
    const a = p.organ.parts[this.index]
    const depth = ((a.scanner % 3) + 1) * 0.0037
    const decay = Math.exp(-(a.fast ? 17 : 4) / this.rate)
    const pipes = a.model === 3 || a.model === 5
    for (let i = 0; i < out.length; i++) {
      this.phase = cycle(this.phase + (a.model === 1 ? 5.1 : 6.4) / this.rate)
      const mod = a.vibrato ? depth * (pipes ? 0.45 : sine(this.phase)) : 0
      let sample = 0
      for (const k of this.keys)
        sample += k.sample(a, this.ratio, mod, this.percussion * (a.soft ? 0.45 : 1.24))
      this.percussion *= decay
      this.level += ((a.level * 0.01 - this.level) * 240) / this.rate
      out[i] += sample * this.level
    }
    for (let j = this.keys.length - 1; j >= 0; j--)
      if (this.keys[j].released && this.keys[j].gain < 0.0001) this.keys.splice(j, 1)
  }
}
