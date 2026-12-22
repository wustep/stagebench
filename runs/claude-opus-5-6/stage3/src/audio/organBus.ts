import type { Voice } from '../notes/lifecycle'
import { transposition } from '../state/keyboard'
import { drawbarName, isChorus, vibratoDepth, type OrganLayer, type OrganLayerId, type VibratoType } from '../state/organ'
import type { SoundState } from '../state/sound'
import { bendCents, fader, type LayerBus } from './bus'
import { EffectChain } from './chain'
import type { Rotary } from './effects/rotary'
import { Kit, Slot, connect, dbToGain, glide, type Build, type Clock } from './graph'
import { VOICINGS, barGain, periodicWave, type Voicing, type WaveId } from './organVoicing'
import { loopOf } from './sampleSets'
import type { SampleSource } from './soundEngine'
import { randomFrom } from './tempo'
import type { VoiceSource } from './voice'

/** Level of one tone with its drawbar all the way out. */
const TONE = 0.058

/** The scanner: a delay line swept at a fixed speed. Chorus adds the unswept sound to it. */
const SCANNER_HZ = 6.87
const SWEEP = [0, 0.00014, 0.0003, 0.00052] as const
const scanner: Build<VibratoType> = (kit, type) => {
  const settings = (next: VibratoType) => ({ depth: SWEEP[vibratoDepth(next)]!, dry: isChorus(next) ? 0.62 : 0, wet: isChorus(next) ? 0.62 : 1 })
  const first = settings(type)
  const [input, output, dry, wet] = [kit.gain(), kit.gain(), kit.gain(first.dry), kit.gain(first.wet)]
  const line = kit.delay(first.depth + 0.0002)
  const depth = kit.modulate(kit.lfo(SCANNER_HZ), line.delayTime, first.depth)
  connect(input, line, kit.filter('highshelf', 3000, 0, -2.5), wet, output)
  connect(input, dry, output)
  return { input, output, update(next) {
    const at = kit.clock.now()
    const { depth: sweep, ...mix } = settings(next)
    glide(depth.gain, sweep, at, 0.03)
    glide(line.delayTime, sweep + 0.0002, at, 0.03)
    glide(dry.gain, mix.dry, at)
    glide(wet.gain, mix.wet, at)
  } }
}

type Tone = OscillatorNode | AudioBufferSourceNode
interface Contact { gain: GainNode; tone: Tone; wheel: string | null }
interface Note { midi: number; gain: number; contacts: Map<number, Contact[]>; percussion: Contact[] }
/** One model at work: its drawbars, its body, and everything that has to go when another model is chosen. */
interface Bank { kit: Kit; voicing: Voicing; bars: GainNode[]; taps: AudioNode[]; output: GainNode; body: ReturnType<Voicing['body']> }

/** One organ manual. Keys do not start sounds of their own: they connect running generators to the drawbars. */
class OrganManual implements LayerBus {
  private readonly kit: Kit
  private readonly mix: GainNode
  private readonly percussion: GainNode
  private readonly vibrato: Slot<VibratoType>
  private readonly level: GainNode
  private readonly notes = new Set<Note>()
  /** Generators that are running, and how many contacts each feeds. */
  private readonly wheels = new Map<string, { tone: OscillatorNode; users: number }>()
  private readonly waves = new Map<WaveId, PeriodicWave>()
  private readonly noise: AudioBuffer
  private bank: Bank
  private bend: number
  private readonly pending = new Set<() => void>()
  lastSource: VoiceSource | null = null

  constructor(
    private readonly context: BaseAudioContext, private readonly clock: Clock, private readonly source: SampleSource,
    destination: AudioNode, private readonly id: OrganLayerId, private state: SoundState,
  ) {
    const kit = this.kit = new Kit(context, clock)
    this.mix = kit.gain()
    this.percussion = kit.gain(0)
    this.vibrato = new Slot(context, clock)
    this.level = kit.gain(fader(this.layer.level))
    connect(this.mix, this.vibrato.input)
    connect(this.vibrato.output, this.level, destination)
    // On the original, percussion joins after the vibrato.
    this.percussion.connect(this.level)
    this.bend = bendCents(state, 'organ')
    this.noise = clickNoise(context)
    this.bank = this.build()
    this.applyVibrato()
  }

  private get layer(): OrganLayer { return this.state.organ.layers[this.id] }

  private build(): Bank {
    const { model, drawbars } = this.layer
    const voicing = VOICINGS[model]
    const kit = new Kit(this.context, this.clock)
    const body = voicing.body(kit, drawbars)
    const output = kit.gain(voicing.level)
    const bars = drawbars.map((position) => {
      const level = kit.gain(barGain(model, position))
      level.connect(body.input)
      return level
    })
    // Keys feed the register's filter where there is one, else the drawbar itself.
    const taps = bars.map((level, bar) => {
      const tone = voicing.register?.(kit, bar)
      tone?.connect(level)
      return tone ?? level
    })
    connect(body.output, output, this.mix)
    return { kit, voicing, bars, taps, output, body }
  }

  apply(state: SoundState) {
    const [before, old] = [this.state, this.layer]
    this.state = state
    const { layer } = this
    const at = this.clock.now()
    if (layer.level !== old.level) glide(this.level.gain, fader(layer.level), at)
    if (layer.model !== old.model) this.replaceModel()
    else if (layer.drawbars !== old.drawbars) {
      layer.drawbars.forEach((position, bar) => { if (position !== old.drawbars[bar]) glide(this.bank.bars[bar]!.gain, barGain(layer.model, position), at, 0.008) })
      this.bank.body.update(layer.drawbars)
      for (const note of this.notes) this.close(note)
    }
    if (state.organ !== before.organ) this.applyVibrato()
    if (before.organ.percussion.poly && !state.organ.percussion.poly) glide(this.percussion.gain, 0, at)
    const bend = bendCents(state, 'organ')
    if (bend !== this.bend) {
      this.bend = bend
      for (const { tone } of this.wheels.values()) glide(tone.detune, bend, at, 0.006)
      for (const note of this.notes) for (const contact of [...note.contacts.values()].flat()) if (!contact.wheel) glide(contact.tone.detune, bend, at, 0.006)
    }
  }
  private applyVibrato() { this.vibrato.apply(this.layer.vibrato ? 'scanner' : null, scanner, this.state.organ.vibratoType) }

  /** Keys that are down go on sounding, on the new model. */
  private replaceModel() {
    const old = this.bank
    for (const note of this.notes) {
      this.open(note, old.voicing.release)
      note.contacts = new Map()
      note.percussion = []
    }
    glide(old.output.gain, 0, this.clock.now())
    this.afterwards(0.2, () => old.kit.dispose())
    this.bank = this.build()
    for (const note of this.notes) this.close(note)
  }

  /** Which tones a note still needs for the drawbars that are out; pushing one in only turns it down. */
  private close(note: Note) {
    const { layer, bank: { voicing, taps } } = this
    layer.drawbars.forEach((position, bar) => {
      if (position <= 0 || note.contacts.has(bar) || drawbarName(layer.model, bar) === null) return
      note.contacts.set(bar, voicing.ranks[bar]!.map((rank) => this.contact(note.midi + rank.semitones, rank.wave, (rank.level ?? 1) * note.gain, taps[bar]!, note.midi * 16 + bar)))
    })
  }
  private contact(wanted: number, wave: WaveId, level: number, target: AudioNode, seed: number): Contact {
    const { voicing } = this.bank
    const [low, high] = voicing.fold ?? [0, 127]
    let midi = wanted
    while (midi < low) midi += 12
    while (midi > high) midi -= 12
    // Contacts of one key never close at quite the same moment.
    const at = this.clock.now() + randomFrom(seed)() * voicing.bounce
    const gain = this.context.createGain()
    gain.gain.value = 0
    gain.gain.setValueAtTime(0, at)
    gain.connect(target)
    const sample = voicing.recording ? this.source.pick(voicing.recording, midi, 100) : null
    this.lastSource = !voicing.recording ? 'generated' : sample ? 'sample' : 'synth'
    if (sample) {
      const tone = this.context.createBufferSource()
      tone.buffer = sample.buffer
      tone.loop = true
      const loop = loopOf(sample.buffer)
      tone.loopStart = loop.start
      tone.loopEnd = loop.end
      tone.playbackRate.value = 2 ** ((midi - sample.root + sample.tuneCents / 100) / 12)
      tone.detune.value = this.bend
      tone.detune.setValueAtTime(this.bend, at)
      tone.connect(gain)
      tone.start(at)
      gain.gain.setTargetAtTime(level * dbToGain(sample.gainDb), at, voicing.attack)
      return { gain, tone, wheel: null }
    }
    const name = `${wave}:${midi}`
    let wheel = this.wheels.get(name)
    if (!wheel) {
      const tone = this.context.createOscillator()
      if (!this.waves.has(wave)) this.waves.set(wave, periodicWave(this.context, wave))
      tone.setPeriodicWave(this.waves.get(wave)!)
      tone.frequency.value = 440 * 2 ** ((midi - 69) / 12)
      tone.detune.value = this.bend
      tone.detune.setValueAtTime(this.bend, this.clock.now())
      tone.start(this.clock.now())
      this.wheels.set(name, wheel = { tone, users: 0 })
    }
    wheel.users++
    wheel.tone.connect(gain)
    gain.gain.setTargetAtTime(level * TONE, at, voicing.attack)
    return { gain, tone: wheel.tone, wheel: name }
  }
  /** Lets the contacts of a note go, and takes them away once they are silent. */
  private open(note: Note, tau: number) {
    const contacts = [...[...note.contacts.values()].flat(), ...note.percussion]
    const at = this.clock.now()
    for (const { gain } of contacts) glide(gain.gain, 0, at, tau)
    this.afterwards(tau * 9 + 0.03, () => {
      for (const { gain, tone, wheel } of contacts) {
        gain.disconnect()
        const running = wheel === null ? null : this.wheels.get(wheel)
        if (running && --running.users > 0) { try { tone.disconnect(gain) } catch { /* already gone */ } } else {
          if (wheel !== null) this.wheels.delete(wheel)
          tone.stop()
          tone.disconnect()
        }
      }
    })
  }
  private afterwards(seconds: number, task: () => void) {
    const done = () => { this.pending.delete(entry); task() }
    const cancel = this.clock.later(seconds, done)
    const entry = () => { cancel(); done() }
    this.pending.add(entry)
  }

  start(key: number, _velocity: number, onEnded: () => void, gain = 1): Voice {
    const { layer, clock } = this
    const { voicing } = this.bank
    const midi = key + 12 * layer.octave + transposition(this.state)
    const note: Note = { midi, gain, contacts: new Map(), percussion: [] }
    const first = this.notes.size === 0
    this.notes.add(note)
    this.close(note)
    if (voicing.click > 0) this.click(midi, voicing.click * gain)
    const { percussion } = this.state.organ
    if (layer.model === 'B3' && percussion.on) {
      const level = (percussion.soft ? 0.55 : 1.25)
      const tau = percussion.fast ? 0.1 : 0.42
      const at = clock.now()
      const contact = this.contact(midi + (percussion.third ? 19 : 12), 'wheel', gain, this.percussion, midi)
      note.percussion.push(contact)
      if (percussion.poly) {
        this.percussion.gain.setValueAtTime(level, at)
        contact.gain.gain.setTargetAtTime(0, at + 0.012, tau)
      } else if (first) {
        // One envelope for the whole manual: only a key struck while nothing is held starts it.
        this.percussion.gain.setValueAtTime(level, at)
        this.percussion.gain.setTargetAtTime(0, at + 0.012, tau)
      }
    }
    let stopped = false
    return {
      stop: (mode) => {
        if (stopped) return
        stopped = true
        this.notes.delete(note)
        const tau = mode === 'release' ? this.bank.voicing.release : 0.004
        this.open(note, tau)
        this.afterwards(tau * 9 + 0.03, onEnded)
      },
    }
  }
  private click(midi: number, level: number) {
    const at = this.clock.now()
    const [tone, gain] = [this.context.createBufferSource(), this.context.createGain()]
    tone.buffer = this.noise
    tone.playbackRate.value = 0.8 + 0.4 * randomFrom(midi)()
    gain.gain.value = level
    gain.gain.setValueAtTime(level, at)
    connect(tone, gain, this.mix)
    tone.onended = () => { tone.disconnect(); gain.disconnect() }
    tone.start(at)
    tone.stop(at + 0.2)
  }

  setPedal() { /* Organs have no dampers; held notes are the note lifecycle's business. */ }
  get voices() { return this.notes.size }
  get processors() { return this.vibrato.size }
  dispose() {
    for (const note of this.notes) this.open(note, 0.001)
    for (const finish of this.pending) finish()
    this.bank.kit.dispose()
    this.vibrato.dispose()
    this.kit.dispose()
  }
}

/** Both manuals and the one effect chain they share. Their faders come before it, since that is where they meet. */
export class OrganSection {
  readonly manuals: Record<OrganLayerId, LayerBus>
  private readonly chain: EffectChain
  constructor(context: BaseAudioContext, clock: Clock, source: SampleSource, rotary: Rotary, destination: AudioNode, state: SoundState) {
    this.chain = new EffectChain(context, clock, rotary, 'organ', state)
    this.chain.output.connect(destination)
    const manual = (id: OrganLayerId) => new OrganManual(context, clock, source, this.chain.input, id, state)
    this.manuals = { A: manual('A'), B: manual('B') }
  }
  apply(state: SoundState) {
    this.chain.apply(state)
    this.manuals.A.apply(state)
    this.manuals.B.apply(state)
  }
  get processors() { return this.chain.processors }
  dispose() {
    this.manuals.A.dispose()
    this.manuals.B.dispose()
    this.chain.dispose()
  }
}

/** Three milliseconds of falling noise. */
function clickNoise(context: BaseAudioContext) {
  const random = randomFrom(7)
  const data = Float32Array.from({ length: Math.round(context.sampleRate * 0.004) }, (_, i) => {
    const t = i / context.sampleRate
    return (random() * 2 - 1) * Math.exp(-t / 0.0009) * Math.min(1, t / 0.0002)
  })
  const buffer = context.createBuffer(1, data.length, context.sampleRate)
  buffer.copyToChannel(data, 0)
  return buffer
}
