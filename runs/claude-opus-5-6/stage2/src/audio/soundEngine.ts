import type { Voice, VoicePlayer } from '../notes/lifecycle'
import { hasStringRes, modelById, type Family, type ModelId } from '../state/models'
import {
  LAYERS, UNIT_ORDER, initialSound, modelOf, pianoChain, toRotary,
  type FxChain, type LayerId, type PianoLayer, type SoundState, type UnitId,
} from '../state/sound'
import { delayUnit } from './effects/delay'
import { AMP, compressor } from './effects/dynamics'
import { MOD1, MOD2 } from './effects/modulation'
import { reverb } from './effects/reverb'
import { Rotary } from './effects/rotary'
import { Kit, Slot, connect, curve, glide, preset, type Clock } from './graph'
import type { LoadedSample } from './sampleBank'
import { Resonance } from './resonance'
import { startVoice, touched, type LiveVoice, type VoiceSource } from './voice'

export interface EngineStats {
  /** Voices whose audio nodes are still connected, including fading ones. */
  liveVoices: number
  lastSource: VoiceSource | null
}
export interface SampleSource { pick(id: ModelId, midi: number, velocity: number): LoadedSample | null }

const MASTER_GAIN = 0.75
const HEADROOM = 4
const KNEE = 0.8
/** Knobs and faders both follow a square law: half way is about -12 dB. */
const fader = (position: number) => (position / 10) ** 2

/** Exactly linear up to the knee, then bends towards (never past) full scale. */
export const softClip = (x: number) => {
  const level = Math.abs(x)
  return level <= KNEE ? x : Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh((level - KNEE) / (1 - KNEE)) * 0.98)
}

/** Timbre as three EQ bands: [low shelf 180 Hz, peak Hz, peak dB, high shelf Hz, high shelf dB]. */
type Eq = readonly [low: number, peakHz: number, peak: number, highHz: number, high: number]
const FLAT: Eq = [0, 1200, 0, 3000, 0]
const ACOUSTIC: readonly Eq[] = [FLAT, [2.5, 1200, -1, 2200, -13], [-7, 1300, 6, 4500, -7], [-1, 2600, 2, 3000, 9]]
const TIMBRES: Record<Family, readonly Eq[]> = {
  acoustic: ACOUSTIC, other: ACOUSTIC,
  electric: [FLAT, [2, 900, -2, 850, -16], [-4, 1200, 9, 5000, -6], [-1, 2600, 6, 3400, 11], [-15, 2000, 8, 4200, 7], [8, 520, -10, 2600, 11]],
  // Off, Soft, Treble, Brilliant, Treble + Brilliant, Soft + Treble, Soft + Brilliant, all three.
  clav: [
    FLAT, [2, 700, 0, 1800, -14], [-6, 1800, 5, 3500, 3], [-12, 2600, 6, 3500, 9],
    [-18, 3000, 13, 4500, 12], [-3, 1300, 6, 3200, -7], [-13, 2300, 7, 3400, -10], [-3, 2100, 14, 5000, -8],
  ],
}

/** The pitch stick reaches two semitones either way, and only the layers PSTICK connects it to. */
const bendCents = (state: SoundState) => (state.piano.pitchStick ? state.bend * 200 : 0)

/** Everything that belongs to one piano layer, from its voices to its fader. */
class LayerBus implements VoicePlayer {
  private readonly kit: Kit
  private readonly voices: GainNode
  private readonly timbre: readonly [low: BiquadFilterNode, peak: BiquadFilterNode, high: BiquadFilterNode]
  private readonly slots: Record<UnitId, Slot<never>>
  private readonly rotarySlot: Slot<SoundState['rotary']>
  private readonly level: GainNode
  private readonly resonance: Resonance
  private readonly live = new Map<LiveVoice, () => void>()
  private readonly wave: PeriodicWave
  private bendCents: number
  private pedal = false
  lastSource: VoiceSource | null = null

  constructor(
    private readonly context: BaseAudioContext, private readonly clock: Clock, private readonly source: SampleSource,
    private readonly rotary: Rotary, destination: AudioNode, private readonly id: LayerId, private state: SoundState,
  ) {
    this.bendCents = bendCents(state)
    const kit = this.kit = new Kit(context, clock)
    this.voices = kit.gain()
    this.timbre = [kit.filter('lowshelf', 180), kit.filter('peaking', 1200, 0.8), kit.filter('highshelf', 3000)]
    this.level = kit.gain(fader(this.layer.level))
    this.slots = Object.fromEntries(UNIT_ORDER.map((unit) => [unit, new Slot(context, clock)])) as unknown as Record<UnitId, Slot<never>>
    this.rotarySlot = new Slot(context, clock)
    // The documented signal path. Reverb comes before the rotary, and the fader after both.
    connect(this.voices, ...this.timbre)
    const path = [...UNIT_ORDER.map((unit) => this.slots[unit]), this.rotarySlot]
    let from: AudioNode = this.timbre[2]
    for (const slot of path) { from.connect(slot.input); from = slot.output }
    connect(from, this.level, destination)
    this.resonance = new Resonance(context, clock, this.voices, this.timbre[0])
    // Fallback tone: a struck-string-like harmonic series. Never presented as a recording.
    this.wave = context.createPeriodicWave(new Float32Array(16), Float32Array.from({ length: 16 }, (_, n) => (n === 0 ? 0 : 1 / n ** 1.6)))
    this.shape(true)
    this.applyEffects()
  }

  private get layer(): PianoLayer { return this.state.piano.layers[this.id] }
  private get chain(): FxChain { return this.state.fx.chains[pianoChain(this.id)] }

  apply(state: SoundState) {
    const before = this.state
    if (before === state) return
    const [oldLayer, oldChain] = [this.layer, this.chain]
    this.state = state
    if (this.layer !== oldLayer) {
      glide(this.level.gain, fader(this.layer.level), this.clock.now())
      this.shape(false)
      this.updatePedal()
    }
    if (this.chain !== oldChain || state.fx.on !== before.fx.on || state.rotary !== before.rotary || state.clock !== before.clock) this.applyEffects()
    const bend = bendCents(state)
    if (bend !== this.bendCents) {
      this.bendCents = bend
      for (const voice of this.live.keys()) voice.bend(bend)
    }
  }

  private shape(first: boolean) {
    const [low, peakHz, peak, highHz, high] = TIMBRES[modelOf(this.layer).family][this.layer.timbre] ?? FLAT
    const at = this.clock.now()
    const [lows, mids, highs] = this.timbre
    for (const [param, value] of [[lows.gain, low], [mids.frequency, peakHz], [mids.gain, peak], [highs.frequency, highHz], [highs.gain, high]] as const) {
      if (first) preset(param, value, at)
      else glide(param, value, at)
    }
  }

  private applyEffects() {
    const { chain, slots } = this
    const { on } = this.state.fx
    const { clock } = this.state
    const key = <U extends UnitId>(unit: U, name: string) => (on && chain[unit].on ? name : null)
    ;(slots.mod1 as Slot<{ mod1: FxChain['mod1']; clock: number }>).apply(key('mod1', chain.mod1.type), MOD1[chain.mod1.type], { mod1: chain.mod1, clock })
    ;(slots.mod2 as Slot<FxChain['mod2']>).apply(key('mod2', chain.mod2.type), MOD2[chain.mod2.type], chain.mod2)
    ;(slots.delay as Slot<{ delay: FxChain['delay']; clock: number }>).apply(key('delay', 'delay'), delayUnit, { delay: chain.delay, clock })
    ;(slots.amp as Slot<FxChain['amp']>).apply(key('amp', chain.amp.type), AMP[chain.amp.type], chain.amp)
    ;(slots.comp as Slot<FxChain['comp']>).apply(key('comp', 'comp'), compressor, chain.comp)
    ;(slots.reverb as Slot<FxChain['reverb']>).apply(key('reverb', chain.reverb.type), reverb(chain.reverb.type), chain.reverb)
    this.rotarySlot.apply(toRotary(this.state.fx, chain) ? 'rotary' : null, this.rotary.lane, this.state.rotary)
  }

  /** The dampers of this layer: raised while its sustain is down. */
  setPedal(down: boolean) {
    this.pedal = down
    this.updatePedal()
  }
  private updatePedal() {
    this.resonance.setPedal(this.pedal && this.layer.stringRes && hasStringRes(modelOf(this.layer).family))
  }

  start(key: number, velocity: number, onEnded: () => void): Voice {
    const layer = this.layer
    const model = modelOf(layer)
    const midi = key + 12 * layer.octave
    const force = touched(velocity, layer.touch)
    const sample = this.source.pick(model.id, midi, force)
    this.lastSource = !sample ? 'synth' : modelById(model.id).source === 'recorded' ? 'sample' : 'generated'
    let string: ReturnType<Resonance['string']> = null
    const voice = startVoice(this.context, () => this.clock.now(), this.wave, this.voices, {
      midi, velocity: force, layer, model, sample, bendCents: this.bendCents, settings: () => this.layer,
    }, () => {
      string?.dispose()
      this.live.delete(voice)
      onEnded()
    })
    this.live.set(voice, onEnded)
    if (layer.stringRes && hasStringRes(model.family)) string = this.resonance.string(midi, voice.output)
    return {
      stop: (mode) => {
        string?.damp(mode === 'release' ? 0.09 : 0.01)
        voice.stop(mode)
      },
    }
  }

  get voiceCount() { return this.live.size }
  /** Effect processors in existence, including ones fading out. */
  get processorCount() { return UNIT_ORDER.reduce((sum, unit) => sum + this.slots[unit].size, this.rotarySlot.size) }

  dispose() {
    for (const voice of this.live.keys()) voice.end()
    this.resonance.dispose()
    for (const slot of [...Object.values(this.slots), this.rotarySlot]) slot.dispose()
    this.kit.dispose()
  }
}

export interface EngineOptions {
  clock?: Clock
  destination?: AudioNode
  state?: SoundState
}

const liveClock = (context: BaseAudioContext): Clock => ({
  now: () => context.currentTime,
  later(seconds, task) {
    const timer = setTimeout(task, seconds * 1000)
    return () => clearTimeout(timer)
  },
})

/**
 * The whole sound path on one Web Audio context: two layer buses with their effect chains, the shared
 * rotary, and one master gain and limiter in front of the single destination.
 */
export class SoundEngine {
  private readonly master: Kit
  private readonly volume: GainNode
  private readonly rotary: Rotary
  private readonly buses: Record<LayerId, LayerBus>
  private state: SoundState
  private lastLayer: LayerId = 'A'

  constructor(context: BaseAudioContext, source: SampleSource, { clock = liveClock(context), destination = context.destination, state = initialSound() }: EngineOptions = {}) {
    this.state = state
    const master = this.master = new Kit(context, clock)
    this.volume = master.gain(MASTER_GAIN * fader(state.master))
    const limiter = master.shaper(curve('limiter', (x) => softClip(x * HEADROOM), 8193))
    connect(this.volume, master.gain(1 / HEADROOM), limiter, destination)
    this.rotary = new Rotary(context, clock, state.rotary)
    this.buses = Object.fromEntries(LAYERS.map((id) => [id, new LayerBus(context, clock, source, this.rotary, this.volume, id, state)])) as Record<LayerId, LayerBus>
    this.now = clock.now
  }
  private readonly now: () => number

  /** Follows the canonical state. Anything unchanged is left alone. */
  apply(state: SoundState) {
    if (state.master !== this.state.master) glide(this.volume.gain, MASTER_GAIN * fader(state.master), this.now())
    if (state.rotary !== this.state.rotary) this.rotary.apply(state.rotary)
    this.state = state
    for (const id of LAYERS) this.buses[id].apply(state)
  }

  /** Where one layer's note lifecycle gets its voices. */
  player(id: LayerId): VoicePlayer {
    return { start: (midi, velocity, onEnded) => {
      this.lastLayer = id
      return this.buses[id].start(midi, velocity, onEnded)
    } }
  }
  setPedal(id: LayerId, down: boolean) { this.buses[id].setPedal(down) }

  stats(): EngineStats {
    return { liveVoices: LAYERS.reduce((sum, id) => sum + this.buses[id].voiceCount, 0), lastSource: this.buses[this.lastLayer].lastSource }
  }
  /** Voices and processors per layer, for checking ownership and cleanup. */
  audit() {
    return Object.fromEntries(LAYERS.map((id) => [id, { voices: this.buses[id].voiceCount, processors: this.buses[id].processorCount }])) as Record<LayerId, { voices: number; processors: number }>
  }

  dispose() {
    for (const id of LAYERS) this.buses[id].dispose()
    this.master.dispose()
  }
}
