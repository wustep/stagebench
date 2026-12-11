import { Voices } from './voices'
import manifest from '../IMPLEMENTATION_DETAILS.json'
import { defaults, layers, types, zoneGain, transpose, type Layer, type Patch, type Part } from './settings'
import { smooth } from './effects'
import { Mixer } from './mixer'
import type { Sound, Voice } from './notes'

export type Load = (path: string) => Promise<ArrayBuffer>
export type AudioStatus =
  | 'Loading · synth fallback'
  | `${string} ready`
  | 'Sample error · synth fallback'
  | 'Audio unavailable'
  | 'Organ / Synth unavailable'
  | 'Starting Organ / Synth'
  | 'Audio suspended · tap to resume'

// Keep the middle register's natural tuning. Compensate for the grand's
// measured upward stretch in the treble (A4 through C8, in minor thirds).
const trebleCents = [3, 3, 3, 5, 7, 9, 11, 15, 15, 21, 21, 27, 31, 38]
// Frequency ratios and partial amplitudes. Higher modes decay first.
const spectra: Record<number, number[][]> = {
  3: Array.from({ length: 18 }, (_, i) => [i + 1, (0.34 * Math.sin((i + 1) * 0.71)) / (i + 1) ** 0.66]),
  4: [
    [1, 0.31],
    [1.003, 0.09],
    [2, 0.115],
    [3.006, 0.062],
    [5, 0.039],
    [7.01, 0.035],
    [10, 0.026],
  ],
  5: [
    [1, 0.41],
    [4.01, 0.19],
    [9.18, 0.12],
    [16.2, 0.05],
  ],
}
export function synthetic(ctx: BaseAudioContext, note: number, type = 0) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, rate * 4, rate)
  const samples = buffer.getChannelData(0)
  const hz = 440 * 2 ** ((note - 69) / 12)
  for (const [order, weight] of spectra[type] ?? [
    [1, 0.33],
    [2, 0.14],
    [3, 0.079],
    [4, 0.037],
    [6, 0.025],
  ]) {
    if (hz * order >= rate * 0.47) break
    const step = (Math.PI * 2 * hz * order * (1 + 0.0001 * (order - 1))) / rate
    const damping =
      type === 3
        ? 3.3 + 0.42 * order
        : type === 4
          ? 0.69 + 0.34 * order
          : type === 5
            ? 1.5 + order ** 1.45
            : 1 + 0.52 * order
    const decay = Math.exp(-(damping + hz * 0.0006) / rate)
    // Damped sinusoid recurrence avoids a sine call per partial per sample.
    const k = 2 * Math.cos(step) * decay,
      square = decay * decay
    let last = 0,
      current = weight * Math.sin(step) * decay
    const limit = Math.min(samples.length, Math.ceil(-13 / Math.log(decay)))
    for (let i = 1; i < limit; i++) {
      samples[i] += current
      const next = k * current - square * last
      last = current
      current = next
    }
  }
  const attack = (type === 3 || type === 5 ? 0.0008 : 0.003) * rate
  for (let i = 0; i < attack; i++) samples[i] *= i / attack
  for (let i = 1; i <= rate * 0.04; i++) samples[samples.length - i] *= i / (rate * 0.04)
  return buffer
}

// Match attack energy across velocity layers while retaining differences in spectrum.
function level(buffer: AudioBuffer) {
  const n = Math.min(buffer.length, Math.round(buffer.sampleRate * 0.32))
  let power = 0,
    peak = 0
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const a = buffer.getChannelData(c)
    for (let i = 0; i < n; i++) {
      power += a[i] * a[i]
      peak = Math.max(peak, Math.abs(a[i]))
    }
  }
  return Math.min(0.72 / peak, 0.14 / Math.sqrt(power / (n * buffer.numberOfChannels)), 12)
}
type Cut = (typeof manifest.audio.files)[number] & { buffer: AudioBuffer; gain: number }
type Live = Voice & {
  layer: Layer
  pitch: number
  released: boolean
  lifted: boolean
  sources: AudioBufferSourceNode[]
  damp: () => void
}
export class Piano implements Sound {
  private bank = new Map<number, Cut[]>()
  private generated = new Map<number, AudioBuffer>()
  private playing = new Set<Live>()
  private disposed = false
  private patch = defaults()
  private pedalDown = false
  readonly mixer: Mixer
  constructor(
    private ctx: BaseAudioContext,
    private time = () => ctx.currentTime,
  ) {
    this.mixer = new Mixer(ctx)
  }
  get count() {
    return this.playing.size
  }
  async load(load: Load, type = 0) {
    const files = manifest.audio.files.filter((f) =>
      f.path.startsWith('public/' + types[type].toLowerCase() + '/'),
    )
    const decoded = await Promise.all(
      files.map(async (f) => {
        const buffer = await this.ctx.decodeAudioData(await load('./' + f.path.slice(7)))
        return { ...f, buffer, gain: level(buffer) }
      }),
    )
    if (!this.disposed) this.bank.set(type, decoded)
  }
  configure(p: Patch) {
    this.patch = p
    const at = this.time()
    this.mixer.configure(p, at)
    for (const v of this.playing) {
      const part = p.parts[v.layer]
      if (!part.sustain || !part.res) v.damp()
      if (!p.on || !part.enabled) v.release(true)
      else if (v.lifted && !part.sustain) v.release(false)
      for (const src of v.sources) smooth(src.detune, part.stick ? (p.bend - 50) * 4 : 0, at)
    }
  }
  pedal(down: boolean) {
    this.pedalDown = down
    if (!down) this.playing.forEach((v) => v.damp())
  }
  private sample(type: number, note: number, v: number) {
    const dynamic = type === 0 ? (v < 88 ? 7 : 13) : type === 1 ? (v <= 80 ? 'L' : 'H') : null
    let best: Cut | undefined
    for (const f of this.bank.get(type) ?? []) {
      if (dynamic !== null && dynamic !== f.velocityLayer) continue
      if (!best || Math.abs(note - f.midi) < Math.abs(note - best.midi)) best = f
    }
    return best
  }
  private tone(type: number, note: number) {
    const id = 256 * type + note
    let buffer = this.generated.get(id)
    if (!buffer) {
      if (this.generated.size >= 32) this.generated.delete(this.generated.keys().next().value!)
      buffer = synthetic(this.ctx, note, type)
      this.generated.set(id, buffer)
    }
    return buffer
  }
  play(midi: number, velocity: number, end: () => void): Voice {
    this.mixer.start(this.patch)
    const children: Live[] = []
    let active = 0
    for (const i of layers) {
      const part = this.patch.parts[i]
      const weight = zoneGain(this.patch, part.zone, midi)
      if (!weight || !this.patch.on || !part.enabled) continue
      active++
      children.push(
        this.strike(i, part, midi + transpose(this.patch) + part.octave * 12, velocity, weight, () => {
          if (--active === 0) end()
        }),
      )
    }
    return {
      lift: () => {
        for (const v of children) {
          v.lifted = true
          if (!this.patch.parts[v.layer].sustain) v.release(false)
        }
      },
      release: (fast) => children.forEach((v) => v.release(fast)),
    }
  }
  private strike(
    layer: Layer,
    part: Part,
    note: number,
    velocity: number,
    weight: number,
    end: () => void,
  ): Live {
    const ctx = this.ctx,
      start = this.time(),
      type = part.type
    const touch = (velocity / 127) ** [1.38, 1, 0.68][part.touch]
    const cut = this.sample(type, note, 127 * touch)
    const buffer = cut?.buffer ?? this.tone(type, note)
    const root = cut?.midi ?? note
    const cents = type === 0 && cut ? (trebleCents[(root - 69) / 3] ?? 0) : 0
    const pitch = 2 ** ((note - root - cents / 100) / 12)
    const amplitude = weight * (cut?.gain ?? 0.66) * (0.025 + 0.975 * touch ** (1.4 - 0.27 * part.comp))
    const gain = ctx.createGain(),
      input = ctx.createGain()
    const nodes: AudioNode[] = [gain, input]
    gain.gain.setValueAtTime(amplitude, start)
    let tail: AudioNode = input
    function filter(kind: BiquadFilterType, freq: number, db = 0, q = 0.75) {
      const f = ctx.createBiquadFilter()
      f.type = kind
      f.frequency.value = Math.min(freq, ctx.sampleRate * 0.46)
      f.Q.value = q
      f.gain.value = db
      nodes.push(f)
      tail = tail.connect(f)
    }
    if (type === 2) filter('lowpass', 650 + touch ** 2 * 12500)
    if (part.tone === 1) filter('highshelf', 860, -11)
    if (part.tone === 2) filter('peaking', 1150, 7)
    if (part.tone === 3) filter('highshelf', 1450, 9)
    if (type === 2 && part.tone >= 4) {
      filter('lowshelf', 180, part.tone === 4 ? 5 : -4)
      filter('peaking', part.tone === 4 ? 740 : 460, -9)
      filter('highshelf', part.tone === 4 ? 2300 : 1200, part.tone === 4 ? 9 : 13)
    }
    tail.connect(gain).connect(this.mixer.inputs[layer])
    // Excite high-Q modes of other undamped strings from this attack.
    const pedalModes: GainNode[] = []
    if (part.res) {
      const open = [...this.playing]
        .filter((v) => !v.released && v.layer === layer)
        .map((v) => ({ key: v.pitch, pedal: false }))
      if (part.sustain && this.pedalDown)
        open.push({ key: note - 12, pedal: true }, { key: note + 7, pedal: true })
      for (const { key, pedal } of open.slice(-4)) {
        const sympathetic = ctx.createBiquadFilter()
        sympathetic.type = 'bandpass'
        sympathetic.frequency.value = Math.min(10000, 880 * 2 ** ((key - 69) / 12))
        sympathetic.Q.value = 42
        const send = ctx.createGain()
        send.gain.value = 0.54
        if (pedal) pedalModes.push(send)
        tail.connect(sympathetic).connect(send).connect(gain)
        nodes.push(sympathetic, send)
      }
    }
    const sources: AudioBufferSourceNode[] = []
    const width = [0, 3, 8, 17][part.unison]
    const offsets = width ? [-1, 0, 1] : [0]
    let stop = Infinity
    const disconnect = () => {
      if (!this.playing.delete(voice)) return
      for (const src of sources) src.onended = null
      nodes.forEach((n) => n.disconnect())
      end()
    }
    const voice: Live = {
      layer,
      pitch: note,
      sources,
      lifted: false,
      released: false,
      damp: () => pedalModes.splice(0).forEach((send) => smooth(send.gain, 0, this.time(), 0.035)),
      release: (fast) => {
        if (!this.playing.has(voice)) return
        if (this.disposed) {
          sources.forEach((src) => src.stop())
          disconnect()
          return
        }
        const now = this.time(),
          duration = fast ? 0.024 : type === 3 ? 0.12 : this.patch.parts[layer].soft ? 0.71 : 0.31
        if (now + duration >= stop) return
        voice.released = true
        if (stop === Infinity) gain.gain.setValueAtTime(amplitude, now)
        else if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(now)
        else {
          const current = gain.gain.value
          gain.gain.cancelScheduledValues(now)
          gain.gain.setValueAtTime(current, now)
        }
        stop = now + duration
        gain.gain.exponentialRampToValueAtTime(amplitude * 0.0001, stop)
        sources.forEach((src) => src.stop(stop))
      },
    }
    this.playing.add(voice)
    let remaining = offsets.length
    for (const side of offsets) {
      const src = ctx.createBufferSource()
      sources.push(src)
      nodes.push(src)
      src.buffer = buffer
      src.playbackRate.value = pitch * 2 ** ((side * width) / 1200)
      src.detune.value = part.stick ? (this.patch.bend - 50) * 4 : 0
      if (width) {
        const pan = ctx.createStereoPanner()
        pan.pan.value = side * (0.25 + part.unison * 0.24)
        nodes.push(pan)
        src.connect(pan).connect(input)
        input.gain.value = 0.47
      } else src.connect(input)
      src.onended = () => {
        if (!--remaining) disconnect()
      }
      if (cut?.loopStart) {
        src.loop = true
        src.loopStart = cut.loopStart
        src.loopEnd = cut.loopEnd!
        const hold = start + cut.loopStart / pitch
        if (side === 0) input.gain.setTargetAtTime(0, hold, 2.1)
        src.start(start, cut.offset)
        src.stop(hold + 16)
      } else src.start(start)
    }
    return voice
  }
  silence() {
    this.playing.forEach((v) => v.release(true))
    if (!this.disposed) this.mixer.reset(this.patch)
  }
  dispose() {
    this.disposed = true
    this.silence()
    this.mixer.dispose()
    this.bank.clear()
    this.generated.clear()
  }
}

export interface Device extends Sound {
  unlock(): void
  close(): void
  configure?(p: Patch): void
}
export function audioDevice(
  report: (s: AudioStatus) => void,
  create = () => new AudioContext({ latencyHint: 'interactive' }),
  load?: Load,
  fault?: (type: number | undefined) => void,
): Device {
  let ctx: AudioContext
  try {
    ctx = create()
  } catch {
    report('Audio unavailable')
    return { unlock() {}, close() {}, silence() {}, play: () => ({ release() {} }) }
  }
  const abort = new AbortController()
  const read: Load =
    load ??
    (async (path) => {
      const res = await fetch(path, { signal: abort.signal })
      if (!res.ok) throw Error('Sample missing')
      return res.arrayBuffer()
    })
  const piano = new Piano(ctx)
  let closed = false,
    patch = defaults()
  const states: AudioStatus[] = types.map<AudioStatus>((type, i) =>
    i < 3 ? 'Loading · synth fallback' : `${type} ready`,
  )
  let serial = 0,
    generatedReady: boolean | undefined
  const voices = new Voices(ctx, piano.mixer, (ok) => {
    generatedReady = ok
    show()
  })
  function show() {
    if (closed) return
    const current = states[patch.parts[patch.focus].type]
    const active = patch.parts.filter((l) => l.enabled).map((l) => l.type)
    const failed = [patch.parts[patch.focus].type, ...active].find((i) =>
      states[i].startsWith('Sample error'),
    )
    const generated = [patch.organ.on && 'Organ', patch.synth.on && 'Synth'].filter(Boolean).join(' + ')
    fault?.(patch.on ? failed : undefined)
    if (generated && !generatedReady)
      report(generatedReady === false ? 'Organ / Synth unavailable' : 'Starting Organ / Synth')
    else if (generated && !patch.on) report(`${generated} ready`)
    else if (failed !== undefined) report(states[failed])
    else report(active.map((i) => states[i]).find((v) => v.startsWith('Loading')) ?? current)
  }
  show()
  for (const type of [0, 1, 2])
    void piano.load(read, type).then(
      () => {
        states[type] = `${types[type]} ready`
        show()
      },
      () => {
        states[type] = 'Sample error · synth fallback'
        show()
      },
    )
  function unlock() {
    if (ctx.state === 'suspended')
      void ctx.resume().then(show, () => {
        if (!closed) report('Audio suspended · tap to resume')
      })
  }
  return {
    unlock,
    configure(p) {
      patch = p
      piano.configure(p)
      voices.send({ type: 'configure', patch: p })
      show()
    },
    pedal(down) {
      piano.pedal(down)
    },
    play(note, v, end) {
      unlock()
      if (!patch.organ.on && !patch.synth.on) return piano.play(note, v, end)
      const id = ++serial
      const child = piano.play(note, v, () => {})
      voices.send({ type: 'down', id, note, velocity: v })
      return {
        lift() {
          child.lift?.()
          voices.send({ type: 'up', id, lift: true, fast: false })
        },
        release(fast) {
          child.release(fast)
          voices.send({ type: 'up', id, lift: false, fast })
        },
      }
    },
    silence() {
      voices.send({ type: 'clear' })
      piano.silence()
    },
    close() {
      closed = true
      abort.abort()
      voices.close()
      piano.dispose()
      void ctx.close?.()
    },
  }
}
