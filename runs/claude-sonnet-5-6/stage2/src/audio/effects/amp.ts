/** Amp Sim / EQ / Filter, and the compressor. */
import { AMP_MODELS, type Chain } from '../../state/sound'
import { midHz, resonanceDb } from '../mapping'
import { curve, rack, ramp, type Rack } from './rack'

type AmpSettings = Chain['amp']
type AmpName = (typeof AMP_MODELS)[number] | 'EQ only'

export const ampName = (model: number): AmpName => AMP_MODELS[model] ?? 'EQ only'

type Voicing = readonly (readonly [BiquadFilterType, number, number, number?])[]

/** Cabinet colourations: [type, Hz, Q, gain dB]. An approximation of each. */
const VOICINGS: Partial<Record<AmpName, Voicing>> = {
  // Scooped mids, sharp treble.
  Twin: [['highpass', 90, -3], ['peaking', 480, 0.8, -6], ['peaking', 2400, 0.9, 7], ['lowpass', 6500, -3]],
  // Clean, bright and wide.
  JC: [['highpass', 65, -3], ['peaking', 300, 0.7, -2], ['highshelf', 3200, 1, 8], ['lowpass', 10500, -3]],
  // A small built-in speaker: no lows, a honk, little top.
  Small: [['highpass', 260, 0], ['peaking', 1200, 1.1, 8], ['lowpass', 3400, 0], ['lowpass', 4200, -3]],
}

const DRIVE_SCALE: Partial<Record<AmpName, number>> = { Twin: 1.2, JC: 0.5, Small: 1.9 }

function cascade(r: Rack, from: AudioNode, voicing: Voicing) {
  let tail = from
  for (const [type, frequency, q, gain] of voicing) {
    const stage = r.filter(type, frequency, q, gain)
    tail.connect(stage)
    tail = stage
  }
  return tail
}

export function buildAmp(context: BaseAudioContext, settings: AmpSettings) {
  const name = ampName(settings.model)
  const r = rack(context)
  const input = r.gain()
  const output = r.gain()
  // Tube-style overdrive: tanh(k x) / k^0.75, transparent at small k and x.
  const pre = r.gain()
  const tube = r.shaper(curve((x) => Math.tanh(8 * x + (x > 0 ? 0 : 0.6 * x * x))))
  const post = r.gain()
  input.connect(pre)
  pre.connect(tube)
  tube.connect(post)
  const voiced = cascade(r, post, VOICINGS[name] ?? [])
  const bass = r.filter('lowshelf', 100, undefined, 0)
  const mid = r.filter('peaking', 1000, 0.9, 0)
  const treble = r.filter('highshelf', 4000, undefined, 0)
  voiced.connect(bass)
  bass.connect(mid)
  mid.connect(treble)

  // 24 dB per octave: two two-pole sections, the first one resonant.
  const filterType = name === 'LP24 Filter' ? 'lowpass' : name === 'HP24 Filter' ? 'highpass' : null
  const stages = filterType ? [r.filter(filterType, 1000, 0), r.filter(filterType, 1000, -3)] : []
  let tail: AudioNode = treble
  for (const stage of stages) {
    tail.connect(stage)
    tail = stage
  }
  tail.connect(output)

  const update = (s: AmpSettings) => {
    const k = 1 + (s.drive / 10) ** 1.5 * 30 * (DRIVE_SCALE[name] ?? 1)
    ramp(context, pre.gain, k / 8)
    ramp(context, post.gain, k ** -0.75)
    ramp(context, bass.gain, s.bass)
    ramp(context, treble.gain, s.treble)
    ramp(context, mid.frequency, midHz(s.freq))
    // In filter mode the Mid knobs are the filter's cutoff and resonance.
    ramp(context, mid.gain, filterType ? 0 : s.mid)
    for (const [i, stage] of stages.entries()) {
      ramp(context, stage.frequency, midHz(s.freq))
      if (i === 0) ramp(context, stage.Q, resonanceDb(s.mid))
    }
  }
  update(settings)
  return { input, output, update, dispose: r.dispose }
}

export function buildCompressor(context: BaseAudioContext, settings: Chain['comp']) {
  const r = rack(context)
  const input = r.gain()
  const output = r.gain()
  const comp = r.keep(context.createDynamicsCompressor())
  comp.knee.value = 6
  comp.attack.value = 0.004
  input.connect(comp)
  comp.connect(output)
  const update = (s: Chain['comp']) => {
    ramp(context, comp.threshold, -12 - s.amount * 3.6)
    ramp(context, comp.ratio, 2 + s.amount * 1.4)
    // Fast mode lets go quickly, which pumps at high amounts.
    ramp(context, comp.release, s.fast ? 0.05 : 0.4)
  }
  update(settings)
  return { input, output, update, dispose: r.dispose }
}
