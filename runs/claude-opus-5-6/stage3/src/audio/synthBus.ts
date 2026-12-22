import type { StopMode, Voice } from '../notes/lifecycle'
import { transposition } from '../state/keyboard'
import { MOD_DIVISIONS, divisionAt, type SoundState } from '../state/sound'
import { VIBRATO_DELAYS, cutoffHz, glideSeconds, lfoHz, type LfoDestination, type LfoWave, type SynthLayer, type SynthLayerId } from '../state/synth'
import { StepClock, notesAt } from './arpeggiator'
import { bendCents, fader, type LayerBus } from './bus'
import { EffectChain } from './chain'
import type { Rotary } from './effects/rotary'
import { Kit, connect, glide, type Clock } from './graph'
import { SynthTables, SynthVoice, structure, type SynthNote, type SynthShared } from './synthVoice'
import { randomFrom, type TempoClock } from './tempo'
import type { VoiceSource } from './voice'

const cutoffCents = (knob: number) => 1200 * Math.log2(cutoffHz(knob) / 20)

// ---- LFO -----------------------------------------------------------------------------------------------

/** Samples per cycle. Sample & Hold repeats after this many random values. */
const CYCLE = 256
const HOLDS = 64
const LFO_SHAPES: Record<Exclude<LfoWave, 'Sample & Hold'>, (phase: number) => number> = {
  Triangle: (phase) => (phase < 0.25 ? 4 * phase : phase < 0.75 ? 2 - 4 * phase : 4 * phase - 4),
  'Saw down': (phase) => 1 - 2 * phase, 'Saw up': (phase) => 2 * phase - 1, Square: (phase) => (phase < 0.5 ? 1 : -1),
}
export function lfoTable(wave: LfoWave): Float32Array<ArrayBuffer> {
  if (wave !== 'Sample & Hold') return Float32Array.from({ length: CYCLE }, (_, i) => LFO_SHAPES[wave](i / CYCLE))
  const random = randomFrom(23)
  const values = Array.from({ length: HOLDS }, () => random() * 2 - 1)
  // Each new value is reached over a short slope instead of a step (manual p. 34: "smooth random").
  return Float32Array.from({ length: HOLDS * CYCLE }, (_, i) => {
    const [at, along] = [Math.floor(i / CYCLE), (i % CYCLE) / (CYCLE * 0.15)]
    const [last, next] = [values[(at + HOLDS - 1) % HOLDS]!, values[at]!]
    return along >= 1 ? next : last + (next - last) * (0.5 - 0.5 * Math.cos(Math.PI * along))
  })
}
const lfoRate = ({ lfo }: SynthLayer, bpm: number) => (lfo.sync ? bpm / 60 / divisionAt(MOD_DIVISIONS, lfo.rate)[1] : lfoHz(lfo.rate))
/** Reach at full amount: an octave of pitch, half the Osc Ctrl knob, four octaves of filter. */
const LFO_REACH: Record<Exclude<LfoDestination, 'Off'>, (amount: number) => number> = {
  'Osc Pitch': (amount) => 1200 * (amount / 10) ** 2, 'Osc Ctrl': (amount) => amount / 2, 'Filter Freq': (amount) => 480 * amount,
}
const DESTINATIONS = Object.keys(LFO_REACH) as Array<keyof typeof LFO_REACH>

// ---- layer ---------------------------------------------------------------------------------------------

/** A key that is down, or held by the pedal or KB Hold. What sounds for it depends on the voice mode and the arpeggiator. */
interface Token { note: SynthNote; order: number; voice: SynthVoice | null; onEnded(): void }
const MAX_VOICES = 24

/** One synth layer: its voices, modulators, arpeggiator, gate, effects and fader. */
export class SynthBus implements LayerBus {
  private readonly kit: Kit
  private readonly shared: SynthShared
  private readonly tune: ConstantSourceNode
  private readonly ctrl: ConstantSourceNode
  private readonly cutoff: ConstantSourceNode
  private readonly vibratoOsc: OscillatorNode
  private readonly vibratoDepth: GainNode
  private readonly lfoOut: Record<keyof typeof LFO_REACH, GainNode>
  private lfo: { source: AudioBufferSourceNode; fade: GainNode; wave: LfoWave; sync: boolean } | null = null
  private readonly gate: GainNode
  private gating = false
  private readonly chain: EffectChain
  private readonly level: GainNode

  private readonly tokens = new Set<Token>()
  private readonly sounding = new Set<SynthVoice>()
  private mono: { voice: SynthVoice; token: Token } | null = null
  /** Lifecycles waiting to hear that the mono voice has faded. */
  private tail: Array<() => void> = []
  private readonly steps: StepClock
  private lastPitch: number | null = null
  private order = 0
  readonly lastSource: VoiceSource = 'generated'

  constructor(
    private readonly context: BaseAudioContext, private readonly clock: Clock, private readonly tempo: TempoClock, tables: SynthTables,
    rotary: Rotary, destination: AudioNode, private readonly id: SynthLayerId, private state: SoundState,
  ) {
    const kit = this.kit = new Kit(context, clock)
    const [mix, pitch, ctrl, cutoff] = [kit.gain(), kit.mono(), kit.mono(), kit.mono()]
    this.gate = kit.gain()
    this.level = kit.gain(fader(this.layer.level))
    this.chain = new EffectChain(context, clock, rotary, `synth${id}`, state)
    connect(mix, this.gate, kit.filter('highpass', 14, 0), this.chain.input)
    connect(this.chain.output, this.level, destination)

    const constant = (value: number, target: AudioNode) => {
      const source = context.createConstantSource()
      source.offset.value = value
      source.offset.setValueAtTime(value, clock.now())
      source.connect(target)
      return kit.run(source)
    }
    this.tune = constant(this.tuneCents(), pitch)
    this.ctrl = constant(this.layer.oscCtrl, ctrl)
    this.cutoff = constant(cutoffCents(this.layer.filter.freq), cutoff)
    this.vibratoOsc = kit.lfo(this.layer.vibrato.rate)
    this.vibratoDepth = kit.mono(this.vibratoCents())
    connect(this.vibratoOsc, this.vibratoDepth, pitch)
    const reach = (name: keyof typeof LFO_REACH, target: AudioNode) => {
      const depth = kit.mono(this.lfoDepth(name))
      depth.connect(target)
      return depth
    }
    this.lfoOut = { 'Osc Pitch': reach('Osc Pitch', pitch), 'Osc Ctrl': reach('Osc Ctrl', ctrl), 'Filter Freq': reach('Filter Freq', cutoff) }
    this.shared = { context, now: clock.now, pitch, ctrl, cutoff, destination: mix, tables }
    this.steps = new StepClock(tempo)
    this.updateLfo(true)
  }

  private get layer(): SynthLayer { return this.state.synth.layers[this.id] }
  private tuneCents() { return bendCents(this.state, 'synth') + this.layer.coarse * 100 + this.layer.fine }
  private lfoDepth(name: keyof typeof LFO_REACH) { const { destination, amount } = this.layer.lfo; return destination === name ? LFO_REACH[name](amount) : 0 }
  private vibratoCents() {
    const { mode, amount } = this.layer.vibrato
    const depth = 8 * amount
    return mode === 'On' || mode === 'Delay' ? depth : mode === 'Wheel' ? (depth * this.state.wheel) / 10 : 0
  }

  // ---- following the panel ------------------------------------------------------------------------------

  apply(state: SoundState) {
    const [before, old] = [this.state, this.layer]
    if (before === state) return
    this.state = state
    const { layer } = this
    const at = this.clock.now()
    this.chain.apply(state)
    glide(this.tune.offset, this.tuneCents(), at, 0.006)
    if (layer.vibrato !== old.vibrato || state.wheel !== before.wheel) {
      glide(this.vibratoOsc.frequency, layer.vibrato.rate, at)
      this.vibratoDepth.gain.cancelScheduledValues(at)
      glide(this.vibratoDepth.gain, this.vibratoCents(), at, 0.02)
    }
    if (state.clock !== before.clock || layer.lfo !== old.lfo) this.updateLfo(false)
    if (layer === old) return
    if (layer.level !== old.level) glide(this.level.gain, fader(layer.level), at)
    if (layer.oscCtrl !== old.oscCtrl) glide(this.ctrl.offset, layer.oscCtrl, at)
    if (layer.filter.freq !== old.filter.freq) glide(this.cutoff.offset, cutoffCents(layer.filter.freq), at)
    if (structure(layer) !== structure(old) || this.stepped(layer) !== this.stepped(old)) this.regroup(this.stepped(old))
    else if (layer.voice !== old.voice && layer.voice.mode !== 'Poly') this.follow(false)
    for (const voice of this.sounding) voice.update(layer)
    if (layer.arp !== old.arp) this.updateSteps(old)
  }

  /** Whether the arpeggiator decides which notes sound. The gate leaves them alone. */
  private stepped({ arp }: SynthLayer) { return arp.run && arp.mode !== 'Gate' }
  private gates({ arp }: SynthLayer) { return arp.run && arp.mode === 'Gate' }

  private updateLfo(first: boolean) {
    const { lfo } = this.layer
    const at = this.clock.now()
    if (!first) for (const name of DESTINATIONS) glide(this.lfoOut[name].gain, this.lfoDepth(name), at)
    const rate = (lfoRate(this.layer, this.state.clock) * CYCLE) / this.context.sampleRate
    if (this.lfo && lfo.destination !== 'Off' && this.lfo.wave === lfo.wave && this.lfo.sync === lfo.sync && !lfo.sync) return glide(this.lfo.source.playbackRate, rate, at)
    this.stopLfo()
    if (lfo.destination === 'Off') return
    const table = lfoTable(lfo.wave)
    const buffer = this.context.createBuffer(1, table.length, this.context.sampleRate)
    buffer.copyToChannel(table, 0)
    const [source, fade] = [this.context.createBufferSource(), this.context.createGain()]
    source.buffer = buffer
    source.loop = true
    source.playbackRate.value = rate
    fade.gain.value = 0
    glide(fade.gain, 1, at, 0.004)
    source.connect(fade)
    for (const name of DESTINATIONS) fade.connect(this.lfoOut[name])
    // On the Master Clock the cycle starts where the beat does.
    const cycles = lfo.sync ? this.tempo.beatAt(at) / divisionAt(MOD_DIVISIONS, lfo.rate)[1] : 0
    const length = table.length / CYCLE
    source.start(at, (((cycles % length) + length) % length) * (CYCLE / this.context.sampleRate))
    this.lfo = { source, fade, wave: lfo.wave, sync: lfo.sync }
  }
  private stopLfo() {
    if (!this.lfo) return
    const { source, fade } = this.lfo
    const at = this.clock.now()
    glide(fade.gain, 0, at, 0.004)
    source.onended = () => { source.disconnect(); fade.disconnect() }
    source.stop(at + 0.05)
    this.lfo = null
  }
  /** The Master Clock has started over: whatever follows it does too. */
  clockRestarted() { if (this.lfo?.sync) this.updateLfo(false) }

  // ---- notes ---------------------------------------------------------------------------------------------

  start(key: number, velocity: number, onEnded: () => void, gain: number): Voice {
    const note = { midi: key + 12 * this.layer.octave + transposition(this.state), velocity, gain }
    const token: Token = { note, order: ++this.order, voice: null, onEnded }
    const first = this.tokens.size === 0
    this.tokens.add(token)
    if (first) this.beginPhrase()
    if (this.stepped(this.layer)) {
      if (!this.steps.running) this.steps.restart(this.layer.arp, this.clock.now(), this.layer.arp.kbSync)
    } else if (this.layer.voice.mode === 'Poly') this.play(token)
    else this.follow(true)
    return { stop: (mode) => this.stop(token, mode) }
  }
  /** First key after all were up. */
  private beginPhrase() {
    const { arp, vibrato } = this.layer
    const at = this.clock.now()
    if (arp.run && (arp.kbSync || !this.steps.running)) this.steps.restart(arp, at, arp.kbSync)
    if (vibrato.mode === 'Delay') {
      const { gain } = this.vibratoDepth
      gain.cancelScheduledValues(at)
      gain.setValueAtTime(0, at)
      glide(gain, this.vibratoCents(), at + VIBRATO_DELAYS[vibrato.delay]!, 0.25)
    }
  }

  private make(note: SynthNote, at: number, onEnded: () => void, options: ConstructorParameters<typeof SynthVoice>[5] = {}) {
    while (this.sounding.size >= MAX_VOICES) {
      const oldest = [...this.sounding].find((voice) => voice.isReleased) ?? [...this.sounding][0]!
      this.sounding.delete(oldest)
      oldest.cut()
    }
    const voice: SynthVoice = new SynthVoice(this.shared, this.layer, note, at, () => { this.sounding.delete(voice); onEnded() }, options)
    this.sounding.add(voice)
    return voice
  }
  private play(token: Token, resume?: SynthVoice) {
    token.voice = this.make(token.note, this.clock.now(), () => { if (!this.tokens.has(token)) token.onEnded() }, { resume })
  }

  /** The key that a mono voice plays, by note priority. */
  private chosen(): Token | null {
    const { priority } = this.layer.voice
    return [...this.tokens].reduce<Token | null>((best, token) => {
      if (!best) return token
      if (priority === 'Low') return token.note.midi < best.note.midi ? token : best
      if (priority === 'High') return token.note.midi > best.note.midi ? token : best
      return token.order > best.order ? token : best
    }, null)
  }
  /** Brings the mono voice to the note it should be playing. */
  private follow(struck: boolean) {
    const token = this.chosen()
    const { mode, glide: knob } = this.layer.voice
    if (!token) return
    if (this.mono?.token === token && !this.mono.voice.isReleased) return
    const at = this.clock.now()
    const seconds = (from: number) => (Math.abs(token.note.midi - from) / 12) * glideSeconds(knob)
    if (this.mono && this.sounding.has(this.mono.voice)) {
      const { voice } = this.mono
      const legato = !voice.isReleased
      const slides = legato || mode === 'Mono'
      voice.retune(token.note, slides ? seconds(voice.pitchAt(at)) : 0, !legato || (mode === 'Mono' && struck))
      this.mono = { voice, token }
    } else {
      const from = mode === 'Mono' && knob > 0 ? this.lastPitch ?? undefined : undefined
      const voice = this.make(token.note, at, () => {
        if (this.mono?.voice === voice) this.mono = null
        const waiting = this.tail
        this.tail = []
        for (const done of waiting) done()
      }, { mono: true, from, seconds: from === undefined ? 0 : seconds(from) })
      this.mono = { voice, token }
    }
    this.lastPitch = token.note.midi
  }

  private stop(token: Token, mode: StopMode) {
    if (!this.tokens.delete(token)) return
    if (this.stepped(this.layer)) {
      if (this.tokens.size === 0) this.endSteps(mode)
      return token.onEnded()
    }
    if (token.voice) {
      if (mode === 'cut') token.voice.cut()
      else if (mode === 'retrigger') token.voice.cut(0.012)
      else token.voice.release()
      if (!this.sounding.has(token.voice)) token.onEnded()
      return
    }
    // Mono: another key that is still down takes over; the last one fades.
    if (this.tokens.size > 0) {
      token.onEnded()
      return this.follow(false)
    }
    if (!this.mono) return token.onEnded()
    this.tail.push(token.onEnded)
    if (mode === 'cut') this.mono.voice.cut()
    else this.mono.voice.release()
  }

  /** Voice mode, waveform or arpeggiator changed under held keys: every key starts over in the new way. */
  private regroup(wasStepped: boolean) {
    const stepped = this.stepped(this.layer)
    const at = this.clock.now()
    const mono = this.mono
    this.mono = null
    if (wasStepped && !stepped) this.endSteps('release')
    if (stepped && !wasStepped && this.tokens.size > 0) this.steps.restart(this.layer.arp, at, this.layer.arp.kbSync)
    for (const token of this.tokens) {
      const old = token.voice
      token.voice = null
      if (!stepped && this.layer.voice.mode === 'Poly') this.play(token, old ?? undefined)
      old?.cut()
    }
    if (mono && !mono.voice.isReleased) mono.voice.cut()
    if (!stepped && this.layer.voice.mode !== 'Poly') this.follow(true)
  }

  // ---- arpeggiator and gate --------------------------------------------------------------------------------

  /** Whether anything here needs `pump` to be called. */
  get stepping() { return this.steps.running || this.gating }

  private updateSteps(old: SynthLayer) {
    const { layer } = this
    if (this.gates(layer) && !this.gates(old) && this.sounding.size > 0) this.steps.restart(layer.arp, this.clock.now(), layer.arp.kbSync)
    if (this.gates(old) && !this.gates(layer)) this.openGate()
    if (!layer.arp.run) this.steps.stop()
  }
  private endSteps(mode: StopMode) {
    this.steps.stop()
    const now = this.clock.now()
    for (const voice of this.sounding) {
      if (voice.startsAt > now) voice.end()
      else if (mode === 'cut') voice.cut()
      else voice.release()
    }
  }
  private openGate() {
    this.gating = false
    const at = this.clock.now()
    this.gate.gain.cancelScheduledValues(at)
    glide(this.gate.gain, 1, at, 0.005)
  }

  /** Schedules every step up to `until`. Called again and again while `stepping`, always a little ahead. */
  pump(until: number) {
    const { arp } = this.layer
    const now = this.clock.now()
    if (this.gates(this.layer)) {
      if (this.tokens.size === 0 && this.sounding.size === 0) {
        this.steps.stop()
        if (this.gating) this.openGate()
        return
      }
      this.gating = true
      // The knob goes from a soft swell that never quite closes to a hard chop.
      const soft = 1 - arp.range / 10
      return this.steps.advance(arp, now, until, (at, seconds) => {
        const { gain } = this.gate
        glide(gain, 1, at, 0.0015 + 0.12 * soft * seconds)
        glide(gain, 0.32 * soft, at + seconds * 0.5, 0.002 + 0.14 * soft * seconds)
      })
    }
    if (!this.stepped(this.layer) || this.tokens.size === 0) return
    this.steps.advance(arp, now, until, (at, seconds, step, random) => {
      const held = new Map([...this.tokens].map(({ note }) => [note.midi, note]))
      for (const note of notesAt(step, [...held.values()], arp, random)) {
        const { mode, glide: knob } = this.layer.voice
        const from = mode !== 'Poly' && arp.mode === 'Arp' && knob > 0 ? this.lastPitch ?? undefined : undefined
        const time = from === undefined ? 0 : (Math.abs(note.midi - from) / 12) * glideSeconds(knob)
        this.make(note, at, () => undefined, { from, seconds: time }).release(at + seconds * 0.6)
        this.lastPitch = note.midi
      }
    })
  }

  setPedal() { /* Sustain is the note lifecycle's business. */ }
  get voices() { return this.sounding.size }
  get processors() { return this.chain.processors }
  dispose() {
    this.steps.stop()
    this.stopLfo()
    for (const voice of this.sounding) voice.end()
    this.chain.dispose()
    this.kit.dispose()
  }
}
