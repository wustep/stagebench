/** Mod 1 (level, pitch and filter modulation) and Mod 2 (delay-line effects). */
import type { Mod } from '../../state/sound'
import { MOD1_TYPES, MOD2_TYPES } from '../../state/sound'
import { lfoHz, ringModHz } from '../mapping'
import { curve, rack, ramp, type Rack } from './rack'

export interface ModEffect {
  input: AudioNode
  output: AudioNode
  update(settings: Mod): void
  dispose(): void
}

type Update = (rate: number, amount: number) => void
type Build = (r: Rack, input: GainNode, output: GainNode, set: (p: AudioParam, v: number, tau?: number) => void) => Update

const mod1: Record<(typeof MOD1_TYPES)[number], Build> = {
  'A-Pan'(r, input, output, set) {
    const pan = r.panner()
    const lfo = r.lfo(1)
    const depth = r.modulate(lfo, pan.pan, 0)
    input.connect(pan)
    pan.connect(output)
    return (rate, amount) => {
      set(lfo.frequency, lfoHz(rate))
      set(depth.gain, amount)
    }
  },
  // Full level at zero amount; the LFO only ever takes level away.
  Tremolo(r, input, output, set) {
    const level = r.gain(1)
    const lfo = r.lfo(1)
    const depth = r.modulate(lfo, level.gain, 0)
    input.connect(level)
    level.connect(output)
    return (rate, amount) => {
      set(lfo.frequency, lfoHz(rate))
      set(level.gain, 1 - amount / 2)
      set(depth.gain, amount / 2)
    }
  },
  'Ring Mod'(r, input, output, set) {
    const dry = r.gain(1)
    const multiplier = r.gain(0)
    const wet = r.gain(0)
    const carrier = r.lfo(440)
    carrier.connect(multiplier.gain)
    input.connect(dry)
    dry.connect(output)
    input.connect(multiplier)
    multiplier.connect(wet)
    wet.connect(output)
    return (rate, amount) => {
      set(carrier.frequency, ringModHz(rate))
      set(dry.gain, 1 - amount)
      set(wet.gain, amount * 1.3)
    }
  },
  // An envelope follower (rectify, smooth, limit) sweeps a band-pass.
  'A-Wah'(r, input, output, set) {
    const rectify = r.shaper(curve(Math.abs))
    const smooth = r.filter('lowpass', 14, -3)
    const sense = r.gain(8)
    const limit = r.shaper(curve((x) => Math.tanh(Math.max(0, x) * 2)))
    const band = r.filter('bandpass', 280, 3.5)
    const dry = r.gain(1)
    const wet = r.gain(0)
    input.connect(rectify)
    rectify.connect(smooth)
    smooth.connect(sense)
    sense.connect(limit)
    r.modulate(limit, band.detune, 3800)
    input.connect(band)
    band.connect(wet)
    wet.connect(output)
    input.connect(dry)
    dry.connect(output)
    return (rate, amount) => {
      set(sense.gain, 3 + rate * 2.5)
      set(dry.gain, 1 - amount)
      set(wet.gain, amount * 2.5)
    }
  },
  Wah(r, input, output, set) {
    const sweep = r.filter('lowpass', 650, 14)
    const lfo = r.lfo(1)
    r.modulate(lfo, sweep.detune, 2000)
    const dry = r.gain(1)
    const wet = r.gain(0)
    input.connect(sweep)
    sweep.connect(wet)
    wet.connect(output)
    input.connect(dry)
    dry.connect(output)
    return (rate, amount) => {
      set(lfo.frequency, lfoHz(rate))
      set(dry.gain, 1 - amount)
      set(wet.gain, amount)
    }
  },
  // Each cycle of a rising saw ducks the level at once and lets it recover.
  Pump(r, input, output, set) {
    const level = r.gain(1)
    const saw = r.lfo(1, 'sawtooth')
    const recover = r.shaper(
      curve((x) => {
        const phase = (x + 1) / 2
        return Math.min(1, Math.sqrt(phase) * 1.15)
      }),
    )
    saw.connect(recover)
    const depth = r.modulate(recover, level.gain, 0)
    input.connect(level)
    level.connect(output)
    return (rate, amount) => {
      set(saw.frequency, lfoHz(rate))
      set(level.gain, 1 - amount)
      set(depth.gain, amount)
    }
  },
}

/** A delay line swept around `base` by its own LFO. */
function sweptLine(r: Rack, base: number, phase: number, pan?: number) {
  const line = r.delay(base, 0.1)
  const lfo = r.lfo(1, 'sine', phase)
  const depth = r.modulate(lfo, line.delayTime, 0)
  const level = r.gain(1)
  line.connect(level)
  let out: AudioNode = level
  if (pan !== undefined) {
    const panner = r.panner(pan)
    level.connect(panner)
    out = panner
  }
  return { line, lfo, depth, level, out }
}

function allpass(r: Rack, input: AudioNode, frequencies: readonly number[]) {
  let tail = input
  const stages = frequencies.map((f) => {
    const stage = r.filter('allpass', f, 0.6)
    tail.connect(stage)
    tail = stage
    return stage
  })
  return { stages, tail }
}

const mod2: Record<(typeof MOD2_TYPES)[number], Build> = {
  Phaser(r, input, output, set) {
    const drive = r.gain(1)
    input.connect(drive)
    const { stages, tail } = allpass(r, drive, [220, 360, 600, 1000, 1700, 2800])
    const lfo = r.lfo(1)
    for (const stage of stages) r.modulate(lfo, stage.detune, 1800)
    // A cycle in Web Audio needs a delay; this one is as short as allowed.
    const loop = r.delay(0.003)
    const feedback = r.gain(0)
    tail.connect(loop)
    loop.connect(feedback)
    feedback.connect(drive)
    const dry = r.gain(0.6)
    const wet = r.gain(0.6)
    input.connect(dry)
    dry.connect(output)
    tail.connect(wet)
    wet.connect(output)
    return (rate, amount) => {
      set(lfo.frequency, lfoHz(rate) * 0.5)
      set(feedback.gain, amount * 0.65)
    }
  },
  Flanger(r, input, output, set) {
    const sweep = sweptLine(r, 0.0052, 0)
    const feedback = r.gain(0)
    input.connect(sweep.line)
    sweep.out.connect(feedback)
    feedback.connect(sweep.line)
    input.connect(output)
    sweep.out.connect(output)
    return (rate, amount) => {
      set(sweep.lfo.frequency, lfoHz(rate) * 0.3)
      set(sweep.depth.gain, amount * 0.0022)
      set(feedback.gain, 0.55 + amount * 0.3)
      set(sweep.level.gain, 0.75)
    }
  },
  Chorus(r, input, output, set) {
    const dry = r.gain(1)
    const first = sweptLine(r, 0.012, 0, -0.7)
    const second = sweptLine(r, 0.021, 0.5, 0.7)
    input.connect(dry)
    dry.connect(output)
    for (const voice of [first, second]) {
      input.connect(voice.line)
      voice.out.connect(output)
    }
    return (rate, amount) => {
      const hz = lfoHz(rate) * 0.5
      set(first.lfo.frequency, hz)
      set(second.lfo.frequency, hz * 1.13)
      set(first.depth.gain, 0.0008 + amount * 0.0035)
      set(second.depth.gain, 0.0008 + amount * 0.0045)
      set(dry.gain, 1 - amount * 0.35)
      set(first.level.gain, Math.min(1, amount * 2) * 0.8)
      // The second line comes in above half way.
      set(second.level.gain, Math.max(0, amount - 0.5) * 1.6)
    }
  },
  // Phase stages that are deliberately not aligned, plus a little pitch bend.
  Vibe(r, input, output, set) {
    const vibrato = sweptLine(r, 0.004, 0.25)
    input.connect(vibrato.line)
    const { stages, tail } = allpass(r, vibrato.out, [90, 420, 1400, 4200])
    const lfo = r.lfo(1)
    stages.forEach((stage, i) => r.modulate(lfo, stage.detune, [2400, 1900, 1300, 900][i]!))
    const dry = r.gain(1)
    const wet = r.gain(0)
    input.connect(dry)
    dry.connect(output)
    tail.connect(wet)
    wet.connect(output)
    return (rate, amount) => {
      set(lfo.frequency, lfoHz(rate) * 0.7)
      set(vibrato.lfo.frequency, lfoHz(rate) * 0.7)
      set(vibrato.depth.gain, amount * 0.0014)
      set(dry.gain, 1 - amount * 0.5)
      set(wet.gain, amount)
    }
  },
  // Three swept lines, a third of a cycle apart, each feeding the next.
  Ensemble(r, input, output, set) {
    const lines = [0, 1 / 3, 2 / 3].map((phase, i) => sweptLine(r, 0.009 + i * 0.004, phase, [-0.85, 0, 0.85][i]!))
    const fast = [0, 1 / 3, 2 / 3].map((phase, i) => {
      const lfo = r.lfo(6, 'sine', phase)
      return { lfo, depth: r.modulate(lfo, lines[i]!.line.delayTime, 0) }
    })
    const cross = lines.map((line, i) => {
      const send = r.gain(0.18)
      line.line.connect(send)
      send.connect(lines[(i + 1) % 3]!.line)
      return send
    })
    const dry = r.gain(1)
    input.connect(dry)
    dry.connect(output)
    for (const line of lines) {
      input.connect(line.line)
      line.out.connect(output)
    }
    return (rate, amount) => {
      lines.forEach((line, i) => {
        set(line.lfo.frequency, lfoHz(rate) * 0.2)
        set(line.depth.gain, amount * 0.003)
        set(line.level.gain, amount * 0.75)
        set(fast[i]!.lfo.frequency, lfoHz(rate))
        set(fast[i]!.depth.gain, amount * 0.00035)
        set(cross[i]!.gain, 0.18)
      })
      set(dry.gain, 1 - amount * 0.45)
    }
  },
  // A gentle rotating speaker: only the treble turns, and speed changes glide.
  Spin(r, input, output, set) {
    const low = r.filter('lowpass', 500, -3)
    const high = r.filter('highpass', 500, -3)
    input.connect(low)
    input.connect(high)
    low.connect(output)
    const doppler = sweptLine(r, 0.003, 0)
    const trem = r.gain(1)
    const pan = r.panner()
    const lfo = r.lfo(1)
    const quarter = r.lfo(1, 'sine', 0.25)
    const tremDepth = r.modulate(quarter, trem.gain, 0)
    const panDepth = r.modulate(lfo, pan.pan, 0)
    high.connect(doppler.line)
    doppler.out.connect(trem)
    trem.connect(pan)
    pan.connect(output)
    return (rate, amount) => {
      const hz = lfoHz(rate)
      for (const osc of [lfo, quarter, doppler.lfo]) set(osc.frequency, hz, 0.8)
      set(doppler.depth.gain, amount * 0.0009)
      set(tremDepth.gain, amount * 0.35)
      set(panDepth.gain, amount * 0.7)
      set(trem.gain, 1 - amount * 0.2)
    }
  },
}

function build(context: BaseAudioContext, recipe: Build, settings: Mod): ModEffect {
  const r = rack(context)
  const input = r.gain()
  const output = r.gain()
  const set = (param: AudioParam, value: number, tau?: number) => ramp(context, param, value, tau)
  const apply = recipe(r, input, output, set)
  const update = (s: Mod) => apply(s.rate, s.amount / 10)
  update(settings)
  return { input, output, update, dispose: r.dispose }
}

export const buildMod1 = (context: BaseAudioContext, settings: Mod) =>
  build(context, mod1[MOD1_TYPES[settings.type]!], settings)

export const buildMod2 = (context: BaseAudioContext, settings: Mod) =>
  build(context, mod2[MOD2_TYPES[settings.type]!], settings)
