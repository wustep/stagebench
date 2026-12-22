import type { Voice } from '../notes/lifecycle'
import { transposition } from '../state/keyboard'
import { hasStringRes, modelById, type Family } from '../state/models'
import { modelOf, pianoChain, type LayerId, type PianoLayer, type SoundState } from '../state/sound'
import { bendCents, fader, type LayerBus } from './bus'
import { EffectChain } from './chain'
import type { Rotary } from './effects/rotary'
import { Kit, connect, glide, preset, type Clock } from './graph'
import { Resonance } from './resonance'
import type { SampleSource } from './soundEngine'
import { startVoice, touched, type LiveVoice, type VoiceSource } from './voice'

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

/** Everything that belongs to one piano layer, from its voices to its fader. */
export class PianoBus implements LayerBus {
  private readonly kit: Kit
  private readonly mix: GainNode
  private readonly timbre: readonly [low: BiquadFilterNode, peak: BiquadFilterNode, high: BiquadFilterNode]
  private readonly chain: EffectChain
  private readonly level: GainNode
  private readonly resonance: Resonance
  private readonly live = new Map<LiveVoice, () => void>()
  private readonly wave: PeriodicWave
  private bendCents: number
  private pedal = false
  lastSource: VoiceSource | null = null

  constructor(
    private readonly context: BaseAudioContext, private readonly clock: Clock, private readonly source: SampleSource,
    rotary: Rotary, destination: AudioNode, private readonly id: LayerId, private state: SoundState,
  ) {
    this.bendCents = bendCents(state, 'piano')
    const kit = this.kit = new Kit(context, clock)
    this.mix = kit.gain()
    this.timbre = [kit.filter('lowshelf', 180), kit.filter('peaking', 1200, 0.8), kit.filter('highshelf', 3000)]
    this.level = kit.gain(fader(this.layer.level))
    this.chain = new EffectChain(context, clock, rotary, pianoChain(id), state)
    // The documented signal path: the fader comes after every effect.
    connect(this.mix, ...this.timbre, this.chain.input)
    connect(this.chain.output, this.level, destination)
    this.resonance = new Resonance(context, clock, this.mix, this.timbre[0])
    // Fallback tone: a struck-string-like harmonic series. Never presented as a recording.
    this.wave = context.createPeriodicWave(new Float32Array(16), Float32Array.from({ length: 16 }, (_, n) => (n === 0 ? 0 : 1 / n ** 1.6)))
    this.shape(true)
  }

  private get layer(): PianoLayer { return this.state.piano.layers[this.id] }

  apply(state: SoundState) {
    const before = this.state
    if (before === state) return
    const oldLayer = this.layer
    this.state = state
    if (this.layer !== oldLayer) {
      glide(this.level.gain, fader(this.layer.level), this.clock.now())
      this.shape(false)
      this.updatePedal()
    }
    this.chain.apply(state)
    const bend = bendCents(state, 'piano')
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

  /** The dampers of this layer: raised while its sustain is down. */
  setPedal(down: boolean) {
    this.pedal = down
    this.updatePedal()
  }
  private updatePedal() {
    this.resonance.setPedal(this.pedal && this.layer.stringRes && hasStringRes(modelOf(this.layer).family))
  }

  start(key: number, velocity: number, onEnded: () => void, gain = 1): Voice {
    const layer = this.layer
    const model = modelOf(layer)
    const midi = key + 12 * layer.octave + transposition(this.state)
    const force = touched(velocity, layer.touch)
    const sample = this.source.pick(model.id, midi, force)
    this.lastSource = !sample ? 'synth' : modelById(model.id).source === 'recorded' ? 'sample' : 'generated'
    let string: ReturnType<Resonance['string']> = null
    const voice = startVoice(this.context, () => this.clock.now(), this.wave, this.mix, {
      midi, velocity: force, layer, model, sample, gain, bendCents: this.bendCents, settings: () => this.layer,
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

  get voices() { return this.live.size }
  get processors() { return this.chain.processors }

  dispose() {
    for (const voice of this.live.keys()) voice.end()
    this.resonance.dispose()
    this.chain.dispose()
    this.kit.dispose()
  }
}
