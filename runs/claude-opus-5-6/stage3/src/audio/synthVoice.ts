import { FM_PARTIALS, attackSeconds, categoryOf, decaySeconds, releaseSeconds, type SynthLayer, type WaveName } from '../state/synth'
import { Contour } from './contour'
import { curve, glide } from './graph'
import { randomFrom } from './tempo'
import { velocityGain } from './voice'

/** Things every voice of a layer listens to, and tables that are made once. */
export interface SynthShared {
  context: BaseAudioContext
  now(): number
  /** Cents: tuning, pitch stick, vibrato and LFO. */
  pitch: AudioNode
  /** Osc Ctrl in knob units, LFO included. */
  ctrl: AudioNode
  /** Cents above 20 Hz, LFO included. */
  cutoff: AudioNode
  destination: AudioNode
  tables: SynthTables
}

/** Waveforms and buffers, computed on first use. */
export class SynthTables {
  private readonly waves = new Map<string, PeriodicWave>()
  private readonly buffers = new Map<string, AudioBuffer>()
  constructor(private readonly context: BaseAudioContext) {}

  /** @param turn where in its cycle the wave starts, 0 to 1. Detuned oscillators must not start in step. */
  wave(shape: 'saw' | 'pulse', width: number, turn: number): PeriodicWave {
    const key = `${shape}:${width}:${turn}`
    let wave = this.waves.get(key)
    if (!wave) {
      const count = 512
      const [real, imag] = [new Float32Array(count), new Float32Array(count)]
      for (let n = 1; n < count; n++) {
        // Fades the last harmonics out, so that the edge does not ring.
        const level = (shape === 'saw' ? 1 / n : Math.sin(Math.PI * n * width) / n) * Math.cos((n / count) * (Math.PI / 2))
        const phase = 2 * Math.PI * n * turn - (shape === 'pulse' ? Math.PI * n * width : 0)
        real[n] = level * Math.sin(phase + (shape === 'pulse' ? Math.PI / 2 : 0))
        imag[n] = level * Math.cos(phase + (shape === 'pulse' ? Math.PI / 2 : 0))
      }
      this.waves.set(key, wave = this.context.createPeriodicWave(real, imag, { disableNormalization: true }))
    }
    return wave
  }
  private buffer(key: string, length: number, fill: (i: number) => number) {
    let buffer = this.buffers.get(key)
    if (!buffer) {
      buffer = this.context.createBuffer(1, length, this.context.sampleRate)
      buffer.copyToChannel(Float32Array.from({ length }, (_, i) => fill(i)), 0)
      this.buffers.set(key, buffer)
    }
    return buffer
  }
  noise() {
    const random = randomFrom(11)
    return this.buffer('noise', Math.round(this.context.sampleRate * 1.7), () => random() * 2 - 1)
  }
  /** One cycle from 0 to 1: the phase of the oscillator that does the syncing. */
  ramp() { return this.buffer('ramp', RAMP, (i) => i / RAMP) }
}
const RAMP = 4096

/** Highest pitch of a synced oscillator, as a multiple of the one that syncs it. */
const SYNC_RANGE = 12
/** Turns that phase into the synced wave. The edges take one output sample, which keeps aliasing down. */
const syncCurve = (square: boolean, hz: number, rate: number) => {
  const step = Math.min(24, Math.max(0, Math.round(3 * Math.log2(hz / 30))))
  const edge = Math.min(0.3, (1.3 * 2 * 30 * 2 ** (step / 3)) / rate)
  const wave = (phase: number) => (square ? (phase < 0.5 ? 1 : -1) : 1 - 2 * phase)
  return curve(`sync:${square}:${step}:${rate}`, (x) => {
    if (x < 0) return wave(0)
    const phase = (x * SYNC_RANGE) % 1
    if (phase < edge) { const along = phase / edge; return wave(0) * along + wave(0.9999) * (1 - along) }
    if (square && phase >= 0.5 && phase < 0.5 + edge) return 1 - (2 * (phase - 0.5)) / edge
    return wave(phase)
  }, 32769)
}

/** One oscillator of a stack: fixed detune in cents, more per Osc Ctrl step, side and level. */
interface Partial { cents: number; spread: number; pan: number; level: number; octave?: number }
const UNISON: ReadonlyArray<ReadonlyArray<readonly [cents: number, pan: number]>> = [
  [[0, 0]], [[-6, -0.25], [6, 0.25]], [[-12, -0.7], [0, 0], [12, 0.7]], [[-21, -1], [-7, -0.4], [7, 0.4], [21, 1]],
]
const copies = (partials: readonly Partial[], unison: number): Partial[] => {
  const set = UNISON[unison]!
  return set.flatMap(([cents, pan]) => partials.map((partial) => ({ ...partial, cents: partial.cents + cents, pan: partial.pan + pan, level: partial.level / Math.sqrt(set.length) })))
}
/** Seven oscillators or more, close in the middle and further apart towards the edges. */
const superStack = (unison: number): Partial[] => {
  const count = [7, 7, 9, 11][unison]!
  return Array.from({ length: count }, (_, i) => {
    const place = (2 * i) / (count - 1) - 1
    const away = Math.sign(place) * Math.abs(place) ** 1.4
    return { cents: 0, spread: away * (5 + 1.6 * unison), pan: (i % 2 ? 1 : -1) * Math.abs(place) * (0.55 + 0.15 * unison), level: (i === (count - 1) / 2 ? 1 : 0.72) / Math.sqrt(count * 0.56) }
  })
}
const ONE: Partial = { cents: 0, spread: 0, pan: 0, level: 1 }
const stackOf = (wave: WaveName, unison: number): Partial[] => {
  switch (categoryOf(wave)) {
    case 'Super': return superStack(unison)
    case 'Multi': {
      const three = [-1, 0, 1].map((side) => ({ ...ONE, spread: side * 4, pan: side * 0.35, level: 0.62 }))
      return copies(wave === 'Multi Saw' ? three : [...three, ...[-1, 1].map((side) => ({ ...ONE, octave: 12, spread: side * 3, pan: side * 0.5, level: 0.4 }))], unison)
    }
    default: return copies([ONE], unison)
  }
}
/** Brings the waveforms to about the same loudness. */
const LOUDNESS: Record<WaveName, number> = {
  Sine: 1.05, Triangle: 1.2, Saw: 1, Square: 0.72, 'Pulse 33': 0.95, 'Pulse 10': 1.35, 'White Noise': 0.62, 'Sync Saw': 0.8, 'Sync Square': 0.55,
  'Multi Saw': 0.95, 'Multi Saw 8ve': 0.9, 'Super Saw': 0.95, 'Super Square': 0.75, 'FM 2-op': 0.95,
}
const VOICE_LEVEL = 0.2
/** Gain into the drive curve, and the level that brings the result back to where it was. */
const DRIVE = [[1, 1], [1.1, 1.15], [2.6, 0.88], [7, 0.76]] as const
/** How far each source reaches at 10. */
export const REACH = { envPitch: 2400, envCtrl: 10, envCutoff: 9600, fmIndex: 5.5 }
const VELOCITY_SHARE = [0, 0.4, 0.7, 1] as const
export const ampLevel = (velocity: number, setting: SynthLayer['ampEnv']['velocity']) => velocityGain(velocity) ** VELOCITY_SHARE[setting]
const touch = (velocity: number, on: boolean) => (on ? velocity / 127 : 1)
const signedSquare = (amount: number) => Math.sign(amount) * (amount / 10) ** 2
/** Resonance knob to the filter's own unit, decibels. */
const resonance = (knob: number, type: SynthLayer['filter']['type']) => (type === 'BP' ? 0.7 * 2 ** (knob * 0.42) : -2 + knob * 2.4)

export interface SynthNote { midi: number; velocity: number; gain: number }

/** What needs other nodes to change. A held voice is rebuilt when any of it does. */
export const structure = ({ wave, partial, voice, filter, oscEnv }: SynthLayer) =>
  [wave, partial, voice.unison, voice.mode, filter.on && filter.type, filter.drive, oscEnv.toPitch].join('|')

/**
 * One synthesizer voice: oscillators, drive, filter and amplifier with their three envelopes. Everything that
 * changes pitch goes through `detune`, so the ratios inside a voice hold whatever moves it.
 */
export class SynthVoice {
  private readonly nodes: AudioNode[] = []
  private readonly unhook: Array<() => void> = []
  private readonly sources: AudioScheduledSourceNode[] = []
  private readonly amp: GainNode
  private readonly filters: BiquadFilterNode[] = []
  private ampContour: Contour
  private envelopes: { param: AudioParam; contour: Contour; kind: 'osc' | 'filter' }[] = []
  private readonly amounts: { osc?: GainNode; filter?: GainNode } = {}
  private readonly glideSource: ConstantSourceNode | null
  private slide: { from: number; to: number; at: number; until: number }
  private ended = false
  private readonly base: number

  /** @param from the note to glide from; `resume` takes over the envelopes of the voice this one replaces */
  constructor(
    private readonly shared: SynthShared, private layer: SynthLayer, private note: SynthNote, readonly startsAt: number,
    private readonly onEnded: () => void, { mono = false, from, seconds = 0, resume }: { mono?: boolean; from?: number; seconds?: number; resume?: SynthVoice } = {},
  ) {
    const { context } = shared
    const at = startsAt
    this.base = note.midi
    this.amp = this.gain(0)
    this.amp.connect(shared.destination)
    this.slide = { from: ((from ?? note.midi) - note.midi) * 100, to: 0, at, until: at + seconds }
    this.glideSource = mono || from !== undefined ? this.source(context.createConstantSource()) : null
    if (this.glideSource) this.writeSlide(at)

    // Pitch and Osc Ctrl of this voice: what the layer shares plus its own envelope and glide.
    const [pitch, ctrl] = [this.gain(1), this.gain(1)]
    this.follow(shared.pitch, pitch)
    this.glideSource?.connect(pitch)
    const category = categoryOf(layer.wave)
    if (category !== 'Pure') this.follow(shared.ctrl, ctrl)
    const oscEnv = this.source(context.createConstantSource())
    this.amounts.osc = this.gain(this.oscAmount())
    oscEnv.connect(this.amounts.osc).connect(layer.oscEnv.toPitch ? pitch : ctrl)

    const mix = this.gain(1)
    this.oscillators(mix, pitch, ctrl)
    const filterEnv = this.shape(mix)

    const resumed = resume?.contours()
    this.ampContour = resumed?.amp ?? this.contour('ampEnv')
    this.ampContour.write(this.amp.gain, at)
    this.envelopes = [{ param: oscEnv.offset, contour: resumed?.osc ?? this.contour('oscEnv'), kind: 'osc' as const },
      ...(filterEnv ? [{ param: filterEnv.offset, contour: resumed?.filter ?? this.contour('filterEnv'), kind: 'filter' as const }] : [])]
    for (const { param, contour } of this.envelopes) contour.write(param, at)
    for (const source of this.sources) source.start(at)
    this.sources[0]!.onended = () => this.end()
  }

  /** Copies: this voice is about to be let go, and the one taking over is not. */
  private contours() {
    const of = (wanted: 'osc' | 'filter') => this.envelopes.find(({ kind }) => kind === wanted)?.contour.copy()
    return { amp: this.ampContour.copy(), osc: of('osc'), filter: of('filter') }
  }
  private contour(kind: 'ampEnv' | 'oscEnv' | 'filterEnv', at = this.startsAt, from = 0) {
    const { attack, decay } = this.layer[kind]
    const peak = kind === 'ampEnv' ? VOICE_LEVEL * LOUDNESS[this.layer.wave] * ampLevel(this.note.velocity, this.layer.ampEnv.velocity) * this.note.gain : 1
    return new Contour(at, attackSeconds(attack), decaySeconds(decay), peak, from)
  }
  private gain(value: number) {
    const node = this.shared.context.createGain()
    node.gain.value = value
    node.gain.setValueAtTime(value, this.startsAt)
    this.nodes.push(node)
    return node
  }
  /** What the layer shares outlives this voice, so the connection has to be taken away from that side. */
  private follow(from: AudioNode, to: AudioNode) {
    from.connect(to)
    this.unhook.push(() => from.disconnect(to))
  }
  private source<T extends AudioScheduledSourceNode>(node: T): T {
    this.nodes.push(node)
    this.sources.push(node)
    return node
  }

  private oscillators(mix: AudioNode, pitch: AudioNode, ctrl: AudioNode) {
    const { context, tables } = this.shared
    const { layer: { wave, voice, partial }, note: { midi } } = this
    const hz = 440 * 2 ** ((midi - 69) / 12)
    const random = randomFrom(midi * 31 + 5)
    const tuned = <T extends OscillatorNode | AudioBufferSourceNode>(node: T, cents: number): T => {
      node.detune.value = cents
      node.detune.setValueAtTime(cents, this.startsAt)
      // Once per 128 samples is enough for bends, glide, vibrato and envelopes, and a fraction of the work.
      // Sample players always work that way, and refuse to be told.
      if ('type' in node) node.detune.automationRate = 'k-rate'
      pitch.connect(node.detune)
      return this.source(node)
    }
    if (wave === 'White Noise') {
      const noise = this.source(context.createBufferSource())
      noise.buffer = tables.noise()
      noise.loop = true
      noise.playbackRate.value = 1 + random() * 0.01
      noise.connect(mix)
      return
    }
    // A voice can have a dozen oscillators. Those with the same place and level share their gain and panner.
    const groups = new Map<string, AudioNode>()
    const groupOf = (pan: number, level: number) => {
      const place = Math.round(Math.max(-1, Math.min(1, pan)) * 3) / 3
      const name = `${place}:${level}`
      let group = groups.get(name)
      if (!group) {
        groups.set(name, group = this.gain(level))
        if (place === 0) group.connect(mix)
        else {
          const side = context.createStereoPanner()
          side.pan.value = place
          this.nodes.push(side)
          group.connect(side).connect(mix)
        }
      }
      return group
    }
    for (const { cents, spread, pan, level, octave = 0 } of stackOf(wave, voice.unison)) {
      const out = groupOf(pan, level)
      if (wave === 'Sync Saw' || wave === 'Sync Square') {
        const master = tuned(context.createBufferSource(), cents)
        master.buffer = tables.ramp()
        master.loop = true
        master.playbackRate.value = (hz * RAMP) / context.sampleRate
        const ratio = this.gain(1 / SYNC_RANGE)
        const reach = this.gain(0.72 / SYNC_RANGE)
        ctrl.connect(reach).connect(ratio.gain)
        const shaper = context.createWaveShaper()
        shaper.curve = syncCurve(wave === 'Sync Square', hz, context.sampleRate)
        this.nodes.push(shaper)
        master.connect(ratio).connect(shaper).connect(out)
        continue
      }
      const oscillator = tuned(context.createOscillator(), cents)
      oscillator.frequency.value = hz * 2 ** (octave / 12)
      oscillator.connect(out)
      const turn = Math.floor(random() * 8) / 8
      if (wave === 'Sine' || wave === 'FM 2-op') oscillator.type = 'sine'
      else if (wave === 'Triangle') oscillator.type = 'triangle'
      else if (wave === 'Square' || wave === 'Super Square') oscillator.setPeriodicWave(tables.wave('pulse', 0.5, turn))
      else if (wave === 'Pulse 33') oscillator.setPeriodicWave(tables.wave('pulse', 0.33, turn))
      else if (wave === 'Pulse 10') oscillator.setPeriodicWave(tables.wave('pulse', 0.1, turn))
      else oscillator.setPeriodicWave(tables.wave('saw', 0, turn))
      if (spread !== 0) ctrl.connect(this.gain(spread)).connect(oscillator.detune)
      if (wave === 'FM 2-op') {
        const modulator = tuned(context.createOscillator(), cents)
        const modulating = hz * FM_PARTIALS[partial]!
        modulator.frequency.value = modulating
        const depth = this.gain(0)
        ctrl.connect(this.gain(Math.min(context.sampleRate * 0.4, modulating * REACH.fmIndex) / 10)).connect(depth.gain)
        modulator.connect(depth).connect(oscillator.frequency)
      }
    }
  }

  /** Drive and filter between the oscillators and the amplifier. Returns the filter envelope if there is a filter. */
  private shape(mix: GainNode): ConstantSourceNode | null {
    const { context } = this.shared
    const { filter } = this.layer
    let from: AudioNode = mix
    const then = <T extends AudioNode>(node: T) => { from.connect(node); from = node; return node }
    if (filter.on && filter.drive > 0) {
      const [amount, level] = DRIVE[filter.drive]
      then(this.gain(1 / 4))
      const shaper = context.createWaveShaper()
      // The curve covers -4 to 4, so that stacked oscillators are bent rather than cut.
      shaper.curve = curve(`synth-drive:${amount}`, (x) => Math.tanh(x * 4 * amount))
      this.nodes.push(shaper)
      then(shaper)
      then(this.gain(level))
    }
    let source: ConstantSourceNode | null = null
    if (filter.on) {
      source = this.source(context.createConstantSource())
      this.amounts.filter = this.gain(this.filterAmount())
      source.connect(this.amounts.filter)
      const count = filter.type === 'LP24' ? 2 : 1
      for (let i = 0; i < count; i++) {
        const node = context.createBiquadFilter()
        node.type = filter.type === 'HP' ? 'highpass' : filter.type === 'BP' ? 'bandpass' : 'lowpass'
        node.frequency.value = 20
        // Two stages: the first is flat, so that the second alone makes the peak.
        node.Q.value = i < count - 1 ? -4 : resonance(filter.res, filter.type)
        node.Q.setValueAtTime(node.Q.value, this.startsAt)
        node.detune.value = this.tracking(this.note.midi)
        node.detune.setValueAtTime(this.tracking(this.note.midi), this.startsAt)
        // Working out new coefficients for every sample would cost more than the rest of the voice.
        node.detune.automationRate = 'k-rate'
        this.shared.cutoff.connect(node.detune)
        this.unhook.push(() => this.shared.cutoff.disconnect(node.detune))
        this.amounts.filter.connect(node.detune)
        this.nodes.push(node)
        this.filters.push(node)
        then(node)
      }
    }
    from.connect(this.amp)
    return source
  }
  private tracking(midi: number) { return ((midi - 60) * 100 * this.layer.filter.tracking) / 3 }
  private oscAmount() {
    const { amount, velocity, toPitch } = this.layer.oscEnv
    return (toPitch ? signedSquare(amount) * REACH.envPitch : (amount / 10) * REACH.envCtrl) * touch(this.note.velocity, velocity)
  }
  private filterAmount() {
    const { amount, velocity } = this.layer.filterEnv
    return (amount / 10) * REACH.envCutoff * touch(this.note.velocity, velocity)
  }

  /** Follows the knobs that reach a sounding voice. The rest is shared by the layer or waits for the next note. */
  update(layer: SynthLayer) {
    this.layer = layer
    const at = Math.max(this.shared.now(), this.startsAt)
    if (this.amounts.osc) glide(this.amounts.osc.gain, this.oscAmount(), at)
    if (this.amounts.filter) glide(this.amounts.filter.gain, this.filterAmount(), at)
    const last = this.filters.at(-1)
    if (last) glide(last.Q, resonance(layer.filter.res, layer.filter.type), at)
    for (const filter of this.filters) glide(filter.detune, this.tracking(this.note.midi), at)
  }

  private slideAt(time: number) {
    const { from, to, at, until } = this.slide
    return time >= until ? to : time <= at ? from : from + ((to - from) * (time - at)) / (until - at)
  }
  private writeSlide(at: number) {
    const { offset } = this.glideSource!
    offset.cancelScheduledValues(at)
    offset.setValueAtTime(this.slideAt(at), at)
    if (this.slide.until > at) offset.linearRampToValueAtTime(this.slide.to, this.slide.until)
  }
  /** Where the pitch is right now, as a note number. */
  pitchAt(time: number) { return this.base + this.slideAt(time) / 100 }

  /** Mono and Legato: takes this voice to another note. */
  retune(note: SynthNote, seconds: number, retrigger: boolean) {
    const at = this.shared.now()
    const from = this.slideAt(at)
    this.slide = { from, to: (note.midi - this.base) * 100, at, until: at + Math.max(0.002, seconds) }
    this.note = note
    this.writeSlide(at)
    this.update(this.layer)
    if (!retrigger) return
    const amp = this.contour('ampEnv', at, this.ampContour.valueAt(at))
    amp.write(this.amp.gain, at)
    this.ampContour = amp
    this.envelopes = this.envelopes.map(({ param, contour, kind }) => {
      const next = this.contour(kind === 'osc' ? 'oscEnv' : 'filterEnv', at, contour.valueAt(at))
      next.write(param, at)
      return { param, contour: next, kind }
    })
    if (this.stopping) for (const source of this.sources) source.stop(1e6)
    this.stopping = false
  }
  private stopping = false
  get isReleased() { return this.ampContour.isReleased }

  release(at = Math.max(this.shared.now(), this.startsAt)) {
    if (this.ended || this.ampContour.isReleased) return
    const over = this.ampContour.release(this.amp.gain, at, releaseSeconds(this.layer.ampEnv.release))
    for (const { param, contour, kind } of this.envelopes) contour.release(param, at, releaseSeconds(this.layer[kind === 'osc' ? 'oscEnv' : 'filterEnv'].release))
    this.finish(over)
  }
  /** Gone at once, without a click. */
  cut(tau = 0.004) {
    if (this.ended) return
    const now = this.shared.now()
    if (now < this.startsAt) return this.end()
    this.finish(this.ampContour.release(this.amp.gain, now, tau * 5))
  }
  private finish(at: number) {
    this.stopping = true
    for (const source of this.sources) source.stop(at)
  }
  end() {
    if (this.ended) return
    this.ended = true
    this.sources[0]!.onended = null
    for (const source of this.sources) source.stop()
    for (const loose of this.unhook) loose()
    for (const node of this.nodes) node.disconnect()
    this.onEnded()
  }
}
