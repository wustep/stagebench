/**
 * The organ: two layers of synthesized tonewheel, transistor and pipe models,
 * each with its own vibrato/chorus, feeding one shared effect bus. A key is one
 * PeriodicWave oscillator per layer whose spectrum is the registration, plus
 * the B3's percussion and key click. Nothing here is recorded.
 */
import { effective } from '../state/effective'
import { layerGain } from './mapping'
import { type OrganLayer, type SoundState, type SoundStore, VIB_TYPES, ORGAN_MODELS } from '../state/sound'
import { keyPlan } from '../state/zones'
import { rack, ramp, type Rack } from './effects/rack'
import { noise } from './synth'
import type { Voice, VoiceSource } from './types'
import { fromDb, hold } from './voice'

export type OrganModel = (typeof ORGAN_MODELS)[number]

/** Drawbar footages as harmonics of the 16' pitch: 16', 5⅓', 8', 4', 2⅔', 2', 1⅗', 1⅓', 1'. */
export const FOOTAGE = [1, 3, 2, 4, 6, 8, 10, 12, 16] as const

type Spectrum = readonly (readonly [number, number])[]

const series = (count: number, weight: (n: number) => number): Spectrum =>
  Array.from({ length: count }, (_, i) => [i + 1, weight(i + 1)] as const)

/** Farf registers: [harmonic of 16', tone colour]. */
const FARF: readonly (readonly [number, Spectrum])[] = [
  [1, series(9, (n) => (n % 2 ? 1 / n ** 1.6 : 0))], // Bass 16
  [1, series(16, (n) => (n === 1 ? 0.45 : 1 / n ** 0.75))], // Strings 16
  [2, [[1, 1], [2, 0.08]]], // Flute 8
  [2, [[1, 0.45], [2, 1], [3, 0.85], [4, 0.45], [5, 0.2], [6, 0.12]]], // Oboe 8
  [2, [[1, 0.5], [2, 0.6], [3, 0.8], [4, 1], [5, 0.85], [6, 0.65], [7, 0.45], [8, 0.3], [9, 0.2]]], // Trumpet 8
  [2, series(16, (n) => (n === 1 ? 0.4 : 1 / n ** 0.7))], // Strings 8
  [4, [[1, 1], [3, 0.12]]], // Flute 4
  [4, series(12, (n) => (n === 1 ? 0.5 : 1 / n ** 0.7))], // Strings 4
  [6, series(9, (n) => (n % 2 ? 1 / n : 0))], // 2 2/3
]

/** Vox: four footages, three mixtures and the 1' rank; drawbar 9 mixes the two tone paths. */
const VOX_RANKS: readonly (readonly number[])[] = [[1], [2], [4], [8], [6, 8], [10, 12], [6, 8, 12, 16], [16]]
const VOX_FILTERED: Spectrum = [[1, 1], [2, 0.1]]
const VOX_OPEN: Spectrum = series(12, (n) => (n % 2 ? 1 / n : 0.6 / n))

const PIPE_FLUTE: Spectrum = [[1, 1], [2, 0.22], [3, 0.12], [4, 0.03]]
const PIPE_PRINCIPAL: Spectrum = [[1, 1], [2, 0.65], [3, 0.42], [4, 0.28], [5, 0.16], [6, 0.11], [8, 0.06]]

/** Three dB a step, as on a tonewheel organ; 0 is silent. */
const stepLevel = (value: number) => (value <= 0 ? 0 : fromDb((Math.min(value, 8) - 8) * 3) * Math.min(1, value))

/** Amplitude per harmonic of the 16' pitch for a model and registration. */
export function registration(model: OrganModel, drawbars: readonly number[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(193)
  const add = (base: number, spectrum: Spectrum, level: number) => {
    for (const [n, weight] of spectrum) {
      const h = base * n
      if (h < out.length) out[h] = out[h]! + level * weight
    }
  }
  drawbars.forEach((value, bar) => {
    switch (model) {
      case 'B3':
        add(FOOTAGE[bar]!, [[1, 1]], stepLevel(value) * 0.06)
        break
      case 'B3 Bass':
        // Only the 16' and 8' drawbars, with a touch of growl.
        if (bar === 0 || bar === 2) add(FOOTAGE[bar]!, [[1, 1], [2, 0.12], [3, 0.05]], stepLevel(value) * 0.085)
        break
      case 'Vox': {
        const open = drawbars[8]! / 8
        for (const h of VOX_RANKS[bar] ?? []) {
          const level = (stepLevel(value) * 0.045) / Math.sqrt(VOX_RANKS[bar]!.length)
          add(h, VOX_FILTERED, level * (1 - open))
          add(h, VOX_OPEN, level * open * 0.8)
        }
        break
      }
      case 'Farf':
        // Register switches: in when pulled past half.
        if (value >= 5) add(FARF[bar]![0], FARF[bar]![1], 0.035)
        break
      case 'Pipe 1':
        add(FOOTAGE[bar]!, PIPE_FLUTE, (value / 8) ** 1.5 * 0.055)
        break
      case 'Pipe 2':
        add(FOOTAGE[bar]!, PIPE_PRINCIPAL, (value / 8) ** 1.5 * 0.038)
        break
    }
  })
  return out
}

const isPipe = (model: OrganModel) => model.startsWith('Pipe')

const SPEECH: Record<OrganModel, { attack: number; release: number }> = {
  B3: { attack: 0.003, release: 0.008 },
  'B3 Bass': { attack: 0.004, release: 0.012 },
  Vox: { attack: 0.004, release: 0.01 },
  Farf: { attack: 0.002, release: 0.006 },
  'Pipe 1': { attack: 0.03, release: 0.09 },
  'Pipe 2': { attack: 0.022, release: 0.08 },
}

/** Scanner depth in seconds of delay for settings 1, 2 and 3, and its rate. */
const VIBRATO_DEPTH = [0.00011, 0.00022, 0.00036]
const VIBRATO_HZ = 6.9
/** Pipes have no scanner: the same settings detune a second rank, in cents. */
const CELESTE_CENTS = [4, 8, 14]

export function vibratoSetting(type: number) {
  const name = VIB_TYPES[type]!
  return { depth: Number(name[1]) - 1, chorus: name.startsWith('C') }
}

interface LayerBus {
  rack: Rack
  input: GainNode
  dry: GainNode
  wet: GainNode
  depth: GainNode
}

interface Part {
  layer: number
  model: OrganModel
  gain: GainNode
  oscillators: OscillatorNode[]
  /** Sources that make up the sustained tone (not percussion or click). */
  tone: OscillatorNode[]
  nodes: AudioNode[]
  wave: string
  zone: number
  released: boolean
  pending: number
  done: boolean
  percussion?: { level: GainNode; osc: OscillatorNode }
}

export interface Organ extends VoiceSource {
  liveVoices(): number
  dispose(): void
}

export function createOrgan(context: BaseAudioContext, destination: AudioNode, sound: SoundStore, now: () => number): Organ {
  const buses: (LayerBus | null)[] = [null, null]
  const parts = new Set<Part>()
  const waves = new Map<string, PeriodicWave>()
  let clickBuffer: AudioBuffer | null = null
  let lastPercussion = -1

  const waveFor = (model: OrganModel, drawbars: readonly number[]) => {
    const key = `${model}:${drawbars.join(',')}`
    let wave = waves.get(key)
    if (!wave) {
      // Morphs make many registrations; keep the cache bounded.
      if (waves.size > 400) waves.clear()
      const imag = registration(model, drawbars)
      wave = context.createPeriodicWave(new Float32Array(imag.length), imag, { disableNormalization: true })
      waves.set(key, wave)
    }
    return { key, wave }
  }

  function click() {
    if (!clickBuffer) {
      const rate = context.sampleRate || 44100
      const length = Math.round(rate * 0.006)
      clickBuffer = context.createBuffer(1, length, rate)
      const data = clickBuffer.getChannelData(0)
      const random = noise(77)
      for (let i = 0; i < length; i += 1) data[i] = random() * (1 - i / length) ** 2
    }
    return clickBuffer
  }

  function updateBus(bus: LayerBus, layer: OrganLayer, state: SoundState) {
    ramp(context, bus.input.gain, layerGain(layer.level))
    const { depth, chorus } = vibratoSetting(state.organ.vibType)
    const on = layer.vib && !isPipe(ORGAN_MODELS[layer.model]!)
    ramp(context, bus.dry.gain, !on ? 1 : chorus ? 0.65 : 0)
    ramp(context, bus.wet.gain, !on ? 0 : chorus ? 0.65 : 1)
    ramp(context, bus.depth.gain, VIBRATO_DEPTH[depth]!)
  }

  function busFor(index: number, state: SoundState): LayerBus {
    let bus = buses[index]
    if (bus) return bus
    const r = rack(context)
    const input = r.gain()
    const dry = r.gain()
    const wet = r.gain(0)
    const line = r.delay(0.0015, 0.01)
    const depth = r.modulate(r.lfo(VIBRATO_HZ), line.delayTime, 0)
    input.connect(dry)
    dry.connect(destination)
    input.connect(line)
    line.connect(wet)
    wet.connect(destination)
    bus = buses[index] = { rack: r, input, dry, wet, depth }
    updateBus(bus, state.organ.layers[index]!, state)
    return bus
  }

  /** Vibrato oscillators only run while their layer has something to say. */
  function sweep() {
    buses.forEach((bus, index) => {
      if (!bus || [...parts].some((p) => p.layer === index)) return
      bus.rack.dispose()
      buses[index] = null
    })
  }

  const bendCents = (state: SoundState) => (state.organ.pstick ? state.bend * 200 : 0)

  /** Stops the sounding sources; percussion is gated by the key as well. */
  function stopPart(part: Part, from: number, at: number) {
    for (const osc of part.tone) osc.stop(at)
    if (!part.percussion) return
    const { level, osc } = part.percussion
    level.gain.setTargetAtTime(0, from, 0.004)
    osc.stop(from + 0.03)
  }

  function releasePart(part: Part, time: number) {
    if (part.released) return
    part.released = true
    const { attack, release } = SPEECH[part.model]
    const at = Math.max(time, context.currentTime)
    hold(part.gain.gain, at)
    part.gain.gain.setValueAtTime(part.zone, at + attack)
    part.gain.gain.setTargetAtTime(0, at + attack, release)
    stopPart(part, at + attack, at + attack + release * 8)
  }

  function killPart(part: Part, time: number) {
    part.released = true
    const at = Math.max(time, context.currentTime)
    hold(part.gain.gain, at)
    part.gain.gain.linearRampToValueAtTime(0, at + 0.008)
    stopPart(part, at, at + 0.01)
  }

  function startPart(
    index: number,
    note: number,
    zone: number,
    state: SoundState,
    time: number,
    percussive: boolean,
    onDone: () => void,
  ): Part {
    const layer = state.organ.layers[index]!
    const model = ORGAN_MODELS[layer.model]!
    const bus = busFor(index, state)
    const frequency = 440 * 2 ** ((note - 69) / 12)
    const gain = context.createGain()
    const { attack } = SPEECH[model]
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(zone, time + attack)
    gain.connect(bus.input)
    const { key, wave } = waveFor(model, layer.drawbars)
    const part: Part = {
      layer: index,
      model,
      gain,
      oscillators: [],
      tone: [],
      nodes: [gain],
      wave: key,
      zone,
      released: false,
      pending: 0,
      done: false,
    }
    const ended = () => {
      part.pending -= 1
      if (part.pending > 0) return
      for (const node of part.nodes) node.disconnect()
      part.done = true
      parts.delete(part)
      sweep()
      onDone()
    }
    const oscillator = (hz: number, cents: number, periodic: PeriodicWave | null, into: AudioNode) => {
      const osc = context.createOscillator()
      if (periodic) osc.setPeriodicWave(periodic)
      osc.frequency.value = hz
      if (osc.detune) osc.detune.value = cents + bendCents(state)
      osc.connect(into)
      part.oscillators.push(osc)
      part.nodes.push(osc)
      part.pending += 1
      osc.onended = ended
      osc.start(time)
      return osc
    }

    // The wave's first harmonic is the 16' drawbar, an octave below the key.
    if (isPipe(model) && layer.vib) {
      const cents = CELESTE_CENTS[vibratoSetting(state.organ.vibType).depth]!
      const half = context.createGain()
      half.gain.value = 0.62
      half.connect(gain)
      part.nodes.push(half)
      for (const offset of [-cents / 2, cents]) part.tone.push(oscillator(frequency / 2, offset, wave, half))
    } else part.tone.push(oscillator(frequency / 2, 0, wave, gain))

    if (model === 'B3') {
      const { percussion } = state.organ
      if (percussion.on && percussive) {
        const level = context.createGain()
        const peak = percussion.soft ? 0.055 : 0.11
        level.gain.setValueAtTime(0, time)
        level.gain.linearRampToValueAtTime(peak * zone, time + 0.002)
        level.gain.setTargetAtTime(0, time + 0.002, percussion.fast ? 0.07 : 0.24)
        level.connect(bus.input)
        part.nodes.push(level)
        const osc = oscillator(frequency * (percussion.third ? 3 : 2), 0, null, level)
        osc.stop(time + (percussion.fast ? 0.6 : 1.8))
        part.percussion = { level, osc }
      }
    }
    if (model === 'B3' || model === 'B3 Bass' || isPipe(model)) {
      // Key click on tonewheels; the breath of a pipe speaking.
      const source = context.createBufferSource()
      source.buffer = click()
      if (isPipe(model)) source.playbackRate.value = 0.2
      const filter = context.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = isPipe(model) ? Math.min(9000, frequency * 4) : 2600
      filter.Q.value = 0.8
      const level = context.createGain()
      level.gain.value = (isPipe(model) ? 0.025 : 0.085) * zone
      source.connect(filter)
      filter.connect(level)
      level.connect(bus.input)
      part.nodes.push(source, filter, level)
      part.pending += 1
      source.onended = ended
      source.start(time)
      source.stop(time + 0.05)
    }
    parts.add(part)
    return part
  }

  function start(key: number, _velocity: number, onEnded: () => void): Voice | null {
    const state = effective(sound.get())
    if (!state.organ.on) return null
    const time = now()
    // Percussion is single-triggered: only a note played from rest has it.
    const struckTogether = Math.abs(time - lastPercussion) < 0.02
    const rested = ![...parts].some((p) => p.model === 'B3' && !p.released)
    const own: Part[] = []
    let voice: Voice | null = null
    const done = () => {
      if (own.every((p) => p.done)) onEnded()
    }
    for (const index of [0, 1] as const) {
      const plan = keyPlan(state, 'organ', index, key)
      if (!plan.gain) continue
      const percussive = rested || struckTogether
      const part = startPart(index, plan.note, plan.gain, state, time, percussive, done)
      own.push(part)
      if (percussive && part.model === 'B3') lastPercussion = time
    }
    if (!own.length) return null
    voice = {
      release: (at) => own.forEach((p) => !p.done && releasePart(p, at)),
      kill: (at) => own.forEach((p) => !p.done && killPart(p, at)),
    }
    return voice
  }

  let seen = sound.get()
  const unfollow = sound.subscribe(() => {
    const state = effective(sound.get())
    if (state === seen) return
    seen = state
    const time = now()
    buses.forEach((bus, index) => bus && updateBus(bus, state.organ.layers[index]!, state))
    for (const part of parts) {
      const layer = state.organ.layers[part.layer]!
      if (!state.organ.on || !layer.on) {
        killPart(part, time)
        continue
      }
      const model = ORGAN_MODELS[layer.model]!
      const { key, wave } = waveFor(model, layer.drawbars)
      if (key !== part.wave) {
        part.wave = key
        part.model = model
        for (const osc of part.tone) osc.setPeriodicWave(wave)
      }
      const cents = bendCents(state)
      if (part.tone.length === 1) part.tone[0]!.detune?.setTargetAtTime(cents, time, 0.012)
    }
  })

  return {
    now,
    start,
    liveVoices: () => parts.size,
    dispose() {
      unfollow()
      for (const part of parts) for (const node of part.nodes) node.disconnect()
      parts.clear()
      sweep()
      waves.clear()
    },
  }
}
