/**
 * One synth voice: oscillator(s) for the waveform, drive, filter and amplifier,
 * with the three envelopes written onto audio parameters. Synthesized.
 */
import {
  type Envelope,
  FILTER_TYPES,
  LFO_DESTINATIONS,
  type SynthLayer,
  VIBRATO_MODES,
  WAVEFORMS,
  type Waveform,
} from '../state/sound'
import { curve, ramp } from './effects/rack'
import { noise } from './synth'
import { fromDb } from './voice'

export const attackSeconds = (a: number) => 0.002 + (a / 10) ** 3 * 8
/** Time constants; a decay knob fully up sustains. */
export const decayTau = (d: number) => (d >= 10 ? Number.POSITIVE_INFINITY : (0.02 + (d / 10) ** 3 * 12) / 3)
export const releaseTau = (r: number) => (0.006 + (r / 10) ** 3 * 10) / 3

export const cutoffHz = (freq: number) => 30 * 2 ** (freq * 0.93)
const trackedCutoff = (filter: SynthLayer['filter'], note: number) =>
  Math.min(20000, cutoffHz(filter.freq) * 2 ** (((note - 60) / 12) * (filter.tracking / 3)))
const filterEnvCents = (amount: number) => (amount / 10) * 7200
export const hzFor = (note: number) => 440 * 2 ** ((note - 69) / 12)

/** Detune in cents and stereo position of each unison copy. */
const UNISON_VOICES: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0]],
  [[-7, -0.5], [7, 0.5]],
  [[0, 0], [-12, -0.7], [12, 0.7]],
  [[-7, -0.4], [7, 0.4], [-22, -0.9], [22, 0.9]],
]
export const unisonSpread = (level: number) => UNISON_VOICES[level] ?? UNISON_VOICES[0]!

/** Slave-to-master ratios between which Osc Ctrl sweeps the sync oscillators. */
const SYNC_RATIOS = [1, 1.6, 2.3, 3.2, 4.4]

/** Fourier series of one master period of a hard-synced saw or square. */
function syncWave(context: BaseAudioContext, square: boolean, ratio: number): PeriodicWave {
  const points = 512
  const real = new Float32Array(64)
  const imag = new Float32Array(64)
  const table = Float32Array.from({ length: points }, (_, i) => {
    const phase = ((i / points) * ratio) % 1
    return square ? (phase < 0.5 ? 1 : -1) : 1 - 2 * phase
  })
  for (let h = 1; h < 64; h += 1) {
    for (let i = 0; i < points; i += 1) {
      const angle = (2 * Math.PI * h * i) / points
      real[h] = real[h]! + (table[i]! * Math.cos(angle) * 2) / points
      imag[h] = imag[h]! + (table[i]! * Math.sin(angle) * 2) / points
    }
  }
  return context.createPeriodicWave(real, imag, { disableNormalization: true })
}

function pulseWave(context: BaseAudioContext, duty: number): PeriodicWave {
  const real = new Float32Array(128)
  const imag = new Float32Array(128)
  for (let n = 1; n < 128; n += 1) {
    real[n] = (2 / (n * Math.PI)) * Math.sin(2 * Math.PI * n * duty)
    imag[n] = (2 / (n * Math.PI)) * (1 - Math.cos(2 * Math.PI * n * duty))
  }
  return context.createPeriodicWave(real, imag, { disableNormalization: true })
}

/** Waves and buffers shared by every voice of one context. */
export function createWaveBank(context: BaseAudioContext) {
  const waves = new Map<string, PeriodicWave>()
  const windows: Float32Array<ArrayBuffer>[] = SYNC_RATIOS.map((_, k) =>
    // Triangular weight of sweep position k for a control signal in 0..1.
    curve((x) => Math.max(0, 1 - Math.abs(Math.max(0, x) * (SYNC_RATIOS.length - 1) - k)), 1025),
  )
  let white: AudioBuffer | null = null
  const wave = (key: string, make: () => PeriodicWave) => {
    let found = waves.get(key)
    if (!found) waves.set(key, (found = make()))
    return found
  }
  return {
    windows,
    pulse: (duty: number) => wave(`pulse:${duty}`, () => pulseWave(context, duty)),
    sync: (square: boolean, ratio: number) => wave(`sync:${square}:${ratio}`, () => syncWave(context, square, ratio)),
    noise() {
      if (!white) {
        const rate = context.sampleRate || 44100
        white = context.createBuffer(1, rate * 2, rate)
        const data = white.getChannelData(0)
        const random = noise(4242)
        for (let i = 0; i < data.length; i += 1) data[i] = random()
      }
      return white
    },
  }
}

export type WaveBank = ReturnType<typeof createWaveBank>

/** Performance values a voice follows besides its layer's settings. */
export interface Performance {
  bend: number
  wheel: number
  pedal: number
}

export interface ModSources {
  lfo: AudioNode
  vibrato: AudioNode
}

export interface VoiceRequest {
  context: BaseAudioContext
  bank: WaveBank
  destination: AudioNode
  layer: SynthLayer
  note: number
  velocity: number
  /** Zone crossfade gain. */
  zone: number
  time: number
  performance: Performance
  mod: ModSources
  onEnded(): void
  /** Envelope override for Gate mode. */
  shape?: { a: number; r: number }
}

export interface SynthVoice {
  release(time: number): void
  kill(time: number): void
  /** Moves to another note, gliding over `seconds`; `retrigger` restarts envelopes. */
  setNote(note: number, velocity: number, zone: number, time: number, seconds: number, retrigger: boolean): void
  update(layer: SynthLayer, performance: Performance, time: number): void
  readonly note: number
}

/** Which settings need the voice rebuilt rather than retuned. */
export const voiceShape = (l: SynthLayer) =>
  [l.wave, l.voice.unison, l.filter.on, l.filter.type, l.filter.drive].join(':')

/** The value an envelope has reached `t` seconds after it began. */
function envelopeAt(env: Pick<Envelope, 'a' | 'd'>, t: number, from: number): number {
  const a = attackSeconds(env.a)
  if (t <= 0) return from
  if (t < a) return from + ((1 - from) * t) / a
  const tau = decayTau(env.d)
  return Number.isFinite(tau) ? Math.exp(-(t - a) / tau) : 1
}

/** One envelope written onto a parameter, scaled and offset. */
function envelope(param: AudioParam, env: Envelope, scale: number) {
  let began = 0
  let from = 0
  let released = false
  let current = { a: env.a, d: env.d, r: env.r }
  let size = scale

  const begin = (time: number, start: number) => {
    began = time
    from = start
    released = false
    param.setValueAtTime(start * size, time)
    param.linearRampToValueAtTime(size, time + attackSeconds(current.a))
    const tau = decayTau(current.d)
    if (Number.isFinite(tau)) param.setTargetAtTime(0, time + attackSeconds(current.a), tau)
  }

  /** Freezes the curve at `time` so something else can follow it. */
  const freeze = (time: number) => {
    const value = envelopeAt(current, time - began, from)
    param.cancelScheduledValues(time)
    if (time - began < attackSeconds(current.a)) param.linearRampToValueAtTime(value * size, time)
    else param.setValueAtTime(value * size, time)
    return value
  }

  return {
    begin,
    retrigger(time: number, next: Envelope, scaleNow: number) {
      const value = released ? 0 : freeze(time)
      current = { ...next }
      size = scaleNow
      begin(time, value)
    },
    release(time: number) {
      if (released) return
      freeze(time)
      released = true
      param.setTargetAtTime(0, time, releaseTau(current.r))
    },
    /** Live edits of the amount take effect on the sustained level. */
    rescale(next: Envelope, scaleNow: number, time: number) {
      if (released || (next.a === current.a && next.d === current.d && scaleNow === size)) {
        current = { ...next }
        return
      }
      const value = freeze(time)
      current = { ...next }
      size = scaleNow
      const tau = decayTau(next.d)
      param.setTargetAtTime(Number.isFinite(tau) ? 0 : size, time, Number.isFinite(tau) ? tau : 0.02)
      from = value
    },
    tail: () => releaseTau(current.r) * 8,
  }
}

const velocityScale = (velocity: number, amount: number) => 1 - amount * (1 - velocity / 127)

export function createSynthVoice(request: VoiceRequest): SynthVoice {
  const { context, bank, destination, mod, onEnded } = request
  let { layer, note, velocity, zone, performance } = request
  const waveform: Waveform = WAVEFORMS[layer.wave]!
  const time = request.time
  const nodes: AudioNode[] = []
  const sources: (OscillatorNode | AudioBufferSourceNode | ConstantSourceNode)[] = []
  const keep = <T extends AudioNode>(node: T) => {
    nodes.push(node)
    return node
  }
  const gain = (value: number) => {
    const node = keep(context.createGain())
    node.gain.value = value
    return node
  }
  const constant = (value: number) => {
    const node = keep(context.createConstantSource())
    node.offset.value = value
    sources.push(node)
    node.start(time)
    return node
  }

  // Cents added to every oscillator's pitch, and the 0..1 Osc Ctrl signal.
  const pitch = gain(1)
  const control = gain(1)
  const ctrlBase = constant(layer.oscCtrl / 10)
  ctrlBase.connect(control)
  const one = constant(1)
  const oscEnvGain = gain(0)
  one.connect(oscEnvGain)
  oscEnvGain.connect(layer.oscEnv.toPitch ? pitch : control)

  const mix = gain(1)

  interface Tuned {
    param: AudioParam
    ratio: number
  }
  const tuned: Tuned[] = []
  const detuned: { node: OscillatorNode | AudioBufferSourceNode; cents: number }[] = []
  const fm: { depth: GainNode; scale: GainNode }[] = []

  const baseCents = () => performance.bend * 200 + layer.coarse * 100 + layer.fine

  const oscillator = (
    into: AudioNode,
    ratio: number,
    cents: number,
    setup: (osc: OscillatorNode) => void,
  ) => {
    const osc = keep(context.createOscillator())
    setup(osc)
    osc.frequency.value = hzFor(note) * ratio
    osc.frequency.setValueAtTime(hzFor(note) * ratio, time)
    if (osc.detune) {
      osc.detune.value = baseCents() + cents
      pitch.connect(osc.detune)
    }
    osc.connect(into)
    tuned.push({ param: osc.frequency, ratio })
    detuned.push({ node: osc, cents })
    sources.push(osc)
    return osc
  }
  const basic = (type: OscillatorType) => (osc: OscillatorNode) => {
    osc.type = type
  }
  /** A detune proportional to the Osc Ctrl signal. */
  const spread = (osc: OscillatorNode, cents: number) => {
    if (!cents || !osc.detune) return
    const amount = gain(cents)
    control.connect(amount)
    amount.connect(osc.detune)
  }

  for (const [cents, pan] of unisonSpread(layer.voice.unison)) {
    let out: AudioNode = mix
    if (pan) {
      const panner = keep(context.createStereoPanner())
      panner.pan.value = pan
      panner.connect(mix)
      out = panner
    }
    switch (waveform) {
      case 'Sine':
        oscillator(out, 1, cents, basic('sine'))
        break
      case 'Triangle':
        oscillator(out, 1, cents, basic('triangle'))
        break
      case 'Saw':
        oscillator(out, 1, cents, basic('sawtooth'))
        break
      case 'Square':
        oscillator(out, 1, cents, basic('square'))
        break
      case 'Pulse 33':
      case 'Pulse 10':
        oscillator(out, 1, cents, (o) => o.setPeriodicWave(bank.pulse(waveform === 'Pulse 33' ? 0.33 : 0.1)))
        break
      case 'White Noise': {
        const source = keep(context.createBufferSource())
        source.buffer = bank.noise()
        source.loop = true
        source.connect(out)
        sources.push(source)
        break
      }
      case 'Sync Saw':
      case 'Sync Square':
        SYNC_RATIOS.forEach((ratio, k) => {
          const window = keep(context.createWaveShaper())
          window.curve = bank.windows[k]!
          const level = gain(0)
          control.connect(window)
          window.connect(level.gain)
          level.connect(out)
          oscillator(level, 1, cents, (o) => o.setPeriodicWave(bank.sync(waveform === 'Sync Square', ratio)))
        })
        break
      case 'Multi Saw':
      case 'Multi Saw 8ve': {
        const octave = waveform === 'Multi Saw 8ve'
        const stack = gain(octave ? 0.45 : 0.5)
        stack.connect(out)
        for (const [ratio, side] of octave ? [[1, -1], [1, 1], [2, -1], [2, 1]] : [[1, -1], [1, 0], [1, 1]]) {
          spread(oscillator(stack, ratio!, cents + side! * 3, basic('sawtooth')), side! * 45)
        }
        break
      }
      case 'Super Saw':
      case 'Super Square': {
        const stack = gain(waveform === 'Super Saw' ? 0.3 : 0.22)
        stack.connect(out)
        for (const side of [-1, -0.63, -0.3, 0, 0.27, 0.66, 1]) {
          const type = waveform === 'Super Saw' ? 'sawtooth' : 'square'
          spread(oscillator(stack, 1, cents + side * 6, basic(type)), side * 80)
        }
        break
      }
      case 'FM 2-op': {
        const carrier = oscillator(out, 1, cents, basic('sine'))
        const depth = gain(0)
        const modulator = oscillator(depth, 1, cents, basic('sine'))
        void modulator
        // Modulation index up to 8, proportional to the pitch.
        const scale = gain(hzFor(note) * 8)
        control.connect(scale)
        scale.connect(depth.gain)
        depth.connect(carrier.frequency)
        fm.push({ depth, scale })
        break
      }
    }
  }

  // Drive sits between the oscillators and the filter.
  let tail: AudioNode = mix
  if (layer.filter.drive > 0) {
    const k = [0, 2, 5, 12][layer.filter.drive]!
    const shaper = keep(context.createWaveShaper())
    shaper.curve = curve((x) => Math.tanh(k * x) / Math.tanh(k))
    tail.connect(shaper)
    tail = shaper
  }

  const type = FILTER_TYPES[layer.filter.type]!
  const stages: BiquadFilterNode[] = []
  if (layer.filter.on) {
    const kind: BiquadFilterType = type === 'HP' ? 'highpass' : type === 'BP' ? 'bandpass' : 'lowpass'
    const count = type === 'LP24' || type === 'LP M' ? 2 : 1
    if (type === 'LP M') {
      const ladder = keep(context.createWaveShaper())
      ladder.curve = curve((x) => Math.tanh(2.2 * x) / 1.6)
      tail.connect(ladder)
      tail = ladder
    }
    for (let i = 0; i < count; i += 1) {
      const stage = keep(context.createBiquadFilter())
      stage.type = kind
      tail.connect(stage)
      tail = stage
      stages.push(stage)
    }
  }
  const resonance = (i: number) => {
    const res = layer.filter.res
    if (type === 'BP') return 0.6 + res * 1.1
    if (type === 'LP M') return -3 + res * 1.7
    return i === 0 ? -3 + res * 2.4 : -3
  }
  for (const [i, stage] of stages.entries()) {
    stage.frequency.value = trackedCutoff(layer.filter, note)
    stage.Q.value = resonance(i)
  }

  const amp = gain(0)
  tail.connect(amp)
  const level = gain(1)
  amp.connect(level)
  level.connect(destination)

  const envCents = () =>
    filterEnvCents(layer.filter.envAmount) * (layer.filter.velocity ? velocityScale(velocity, 0.7) : 1)
  const oscScale = () => {
    const amount = layer.oscEnv.amount / 10
    const vel = layer.oscEnv.velocity ? velocityScale(velocity, 1) : 1
    return amount * vel * (layer.oscEnv.toPitch ? 2400 : 1)
  }
  const peak = () => fromDb(-17) * velocityScale(velocity, [0, 0.45, 0.75, 1][layer.amp.velocity]!)
  const ampShape = () => (request.shape ? { ...layer.amp, a: request.shape.a, d: 10, r: request.shape.r } : layer.amp)

  const ampEnv = envelope(amp.gain, ampShape(), 1)
  const filterEnvs = stages.map((s) => envelope(s.detune, layer.filter, envCents()))
  const oscEnv = envelope(oscEnvGain.gain, layer.oscEnv, oscScale())
  amp.gain.value = 0
  ampEnv.begin(time, 0)
  for (const env of filterEnvs) env.begin(time, 0)
  oscEnv.begin(time, 0)
  level.gain.value = peak() * zone

  // LFO and vibrato: one depth control per destination.
  const lfoPitch = gain(0)
  const lfoCtrl = gain(0)
  const lfoFilter = gain(0)
  mod.lfo.connect(lfoPitch)
  mod.lfo.connect(lfoCtrl)
  mod.lfo.connect(lfoFilter)
  lfoPitch.connect(pitch)
  lfoCtrl.connect(control)
  for (const stage of stages) lfoFilter.connect(stage.detune)
  const vibrato = gain(0)
  mod.vibrato.connect(vibrato)
  vibrato.connect(pitch)

  const depths = () => {
    const amount = layer.lfo.amount / 10
    const to = LFO_DESTINATIONS[layer.lfo.destination]
    return {
      pitch: to === 'Osc pitch' ? amount ** 2 * 700 : 0,
      ctrl: to === 'Osc Ctrl' ? amount * 0.5 : 0,
      filter: to === 'Filter freq' ? amount * 4800 : 0,
    }
  }
  const vibratoCents = () => {
    const cents = layer.voice.vibratoAmount * 5
    switch (VIBRATO_MODES[layer.voice.vibrato]) {
      case 'On':
      case 'Delayed':
        return cents
      case 'Wheel':
        return (cents * performance.wheel) / 127
      case 'Pedal':
        return (cents * performance.pedal) / 127
      default:
        return 0
    }
  }
  const initial = depths()
  lfoPitch.gain.value = initial.pitch
  lfoCtrl.gain.value = initial.ctrl
  lfoFilter.gain.value = initial.filter
  if (VIBRATO_MODES[layer.voice.vibrato] === 'Delayed') {
    vibrato.gain.setValueAtTime(0, time + 0.35)
    vibrato.gain.linearRampToValueAtTime(vibratoCents(), time + 1.1)
  } else vibrato.gain.value = vibratoCents()

  let stopAt = Number.POSITIVE_INFINITY
  let pending = sources.length
  const stop = (at: number) => {
    if (at >= stopAt) return
    stopAt = at
    for (const source of sources) source.stop(at)
  }
  for (const source of sources) {
    source.onended = () => {
      pending -= 1
      if (pending > 0) return
      mod.lfo.disconnect(lfoPitch)
      mod.lfo.disconnect(lfoCtrl)
      mod.lfo.disconnect(lfoFilter)
      mod.vibrato.disconnect(vibrato)
      for (const node of nodes) node.disconnect()
      onEnded()
    }
    if (!('offset' in source)) source.start(time)
  }

  /** Where the pitch is heading and how it gets there, for gliding again mid-glide. */
  let glide = { from: note, to: note, start: time, seconds: 0 }
  const noteAt = (at: number) => {
    const t = glide.seconds ? Math.max(0, Math.min(1, (at - glide.start) / glide.seconds)) : 1
    return glide.from + (glide.to - glide.from) * t
  }
  let released = false

  return {
    get note() {
      return note
    },
    release(at) {
      if (released) return
      released = true
      const when = Math.max(at, context.currentTime, time)
      ampEnv.release(when)
      for (const env of filterEnvs) env.release(when)
      oscEnv.release(when)
      stop(when + ampEnv.tail())
    },
    kill(at) {
      released = true
      const when = Math.max(at, context.currentTime)
      level.gain.setValueAtTime(level.gain.value, when)
      level.gain.linearRampToValueAtTime(0, when + 0.008)
      stopAt = Number.POSITIVE_INFINITY
      stop(when + 0.01)
    },
    setNote(next, nextVelocity, nextZone, at, seconds, retrigger) {
      const from = noteAt(at)
      glide = { from, to: next, start: at, seconds }
      note = next
      velocity = nextVelocity
      zone = nextZone
      for (const { param, ratio } of tuned) {
        param.cancelScheduledValues(at)
        param.setValueAtTime(hzFor(from) * ratio, at)
        if (seconds > 0) param.exponentialRampToValueAtTime(hzFor(next) * ratio, at + seconds)
        else param.setValueAtTime(hzFor(next) * ratio, at)
      }
      for (const { scale } of fm) scale.gain.setTargetAtTime(hzFor(next) * 8, at, Math.max(0.005, seconds / 3))
      for (const stage of stages) stage.frequency.setTargetAtTime(trackedCutoff(layer.filter, next), at, Math.max(0.005, seconds / 3))
      if (retrigger) {
        level.gain.setTargetAtTime(peak() * zone, at, 0.004)
        ampEnv.retrigger(at, ampShape(), 1)
        for (const env of filterEnvs) env.retrigger(at, layer.filter, envCents())
        oscEnv.retrigger(at, layer.oscEnv, oscScale())
      } else level.gain.setTargetAtTime(peak() * zone, at, 0.02)
    },
    update(nextLayer, nextPerformance, at) {
      layer = nextLayer
      performance = nextPerformance
      for (const { node, cents } of detuned) if ('detune' in node && node.detune) ramp(context, node.detune, baseCents() + cents)
      ramp(context, ctrlBase.offset, layer.oscCtrl / 10)
      for (const [i, stage] of stages.entries()) {
        ramp(context, stage.frequency, trackedCutoff(layer.filter, note))
        ramp(context, stage.Q, resonance(i))
      }
      for (const env of filterEnvs) env.rescale(layer.filter, envCents(), at)
      oscEnv.rescale(layer.oscEnv, oscScale(), at)
      ampEnv.rescale(ampShape(), 1, at)
      const next = depths()
      ramp(context, lfoPitch.gain, next.pitch)
      ramp(context, lfoCtrl.gain, next.ctrl)
      ramp(context, lfoFilter.gain, next.filter)
      if (VIBRATO_MODES[layer.voice.vibrato] !== 'Delayed') ramp(context, vibrato.gain, vibratoCents())
    },
  }
}
