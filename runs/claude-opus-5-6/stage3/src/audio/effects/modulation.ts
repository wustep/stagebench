import type { FxChain, Mod1Type, Mod2Type } from '../../state/sound'
import { mod1Rate, mod2Hz, ringHz } from '../../state/sound'
import { balance, connect, curve, glide, type Build, type Kit } from '../graph'

export interface Mod1Settings { mod1: FxChain['mod1']; clock: number }

const TAU = Math.PI * 2
/** Dry and wet paths that meet again. The caller puts something between `send` and `wet`. */
function mixer(kit: Kit, amount: number) {
  const level = balance(amount)
  const [input, output, dry, wet] = [kit.gain(), kit.gain(), kit.gain(level.dry), kit.gain(level.wet)]
  connect(input, dry, output)
  wet.connect(output)
  return { input, output, dry, wet, mix(next: number) {
    const at = kit.clock.now()
    glide(dry.gain, balance(next).dry, at)
    glide(wet.gain, balance(next).wet, at)
  } }
}

const autoPan: Build<Mod1Settings> = (kit, { mod1, clock }) => {
  const pan = kit.pan()
  const lfo = kit.lfo(mod1Rate(mod1, clock))
  const depth = kit.modulate(lfo, pan.pan, mod1.amount / 10)
  return { input: pan, output: pan, update(next) {
    glide(lfo.frequency, mod1Rate(next.mod1, next.clock), kit.clock.now())
    glide(depth.gain, next.mod1.amount / 10, kit.clock.now())
  } }
}

/** Full level at zero amount; the volume only ever dips. */
const tremolo: Build<Mod1Settings> = (kit, { mod1, clock }) => {
  const dip = (amount: number) => (amount / 10) * 0.48
  const level = kit.gain(1 - dip(mod1.amount))
  const lfo = kit.lfo(mod1Rate(mod1, clock), Math.PI / 2)
  const depth = kit.modulate(lfo, level.gain, dip(mod1.amount))
  return { input: level, output: level, update(next) {
    const at = kit.clock.now()
    glide(lfo.frequency, mod1Rate(next.mod1, next.clock), at)
    glide(level.gain, 1 - dip(next.mod1.amount), at)
    glide(depth.gain, dip(next.mod1.amount), at)
  } }
}

const ringMod: Build<Mod1Settings> = (kit, { mod1 }) => {
  const path = mixer(kit, mod1.amount / 10)
  const product = kit.gain(0)
  const sine = kit.lfo(ringHz(mod1.rate))
  kit.modulate(sine, product.gain, 1.3)
  connect(path.input, product, path.wet)
  return { ...path, update(next) {
    glide(sine.frequency, ringHz(next.mod1.rate), kit.clock.now())
    path.mix(next.mod1.amount / 10)
  } }
}

/** Band-pass whose position follows how hard the layer is playing. */
const autoWah: Build<Mod1Settings> = (kit, { mod1 }) => {
  const sweep = (sens: number) => 1500 + sens * 650
  const path = mixer(kit, mod1.amount / 10)
  const band = kit.filter('bandpass', 300, 3.2)
  const makeup = kit.gain(2.2)
  connect(path.input, band, makeup, path.wet)
  const [sum, rectify, smooth, expand] = [
    kit.mono(), kit.shaper(curve('abs', Math.abs)), kit.filter('lowpass', 9, -3), kit.shaper(curve('root', (x) => Math.sqrt(Math.max(0, x)))),
  ]
  connect(path.input, sum, rectify, smooth, expand)
  const range = kit.modulate(expand, band.detune, sweep(mod1.rate))
  return { ...path, update(next) {
    glide(range.gain, sweep(next.mod1.rate), kit.clock.now())
    path.mix(next.mod1.amount / 10)
  } }
}

/** Resonant low-pass swept by an LFO; the resonance rises as the filter closes. */
const wah: Build<Mod1Settings> = (kit, { mod1, clock }) => {
  const path = mixer(kit, mod1.amount / 10)
  const filter = kit.filter('lowpass', 750, 13)
  connect(path.input, filter, path.wet)
  const lfo = kit.lfo(mod1Rate(mod1, clock))
  kit.modulate(lfo, filter.detune, 1900)
  kit.modulate(lfo, filter.Q, -4)
  return { ...path, update(next) {
    glide(lfo.frequency, mod1Rate(next.mod1, next.clock), kit.clock.now())
    path.mix(next.mod1.amount / 10)
  } }
}

/** A quick duck and a slower recovery, once per cycle. */
const pump: Build<Mod1Settings> = (kit, { mod1, clock }) => {
  const rate = kit.context.sampleRate
  const shape = kit.context.createBuffer(1, rate, rate)
  shape.copyToChannel(Float32Array.from({ length: rate }, (_, i) => {
    const phase = i / rate
    return phase < 0.05 ? 0.5 - 0.5 * Math.cos((phase / 0.05) * Math.PI) : (0.5 + 0.5 * Math.cos(((phase - 0.05) / 0.95) * Math.PI)) ** 1.4
  }), 0)
  const level = kit.gain()
  const cycle = kit.add(kit.context.createBufferSource())
  cycle.buffer = shape
  cycle.loop = true
  cycle.playbackRate.value = mod1Rate(mod1, clock)
  cycle.playbackRate.setValueAtTime(mod1Rate(mod1, clock), kit.clock.now())
  kit.run(cycle)
  const depth = kit.modulate(cycle, level.gain, -mod1.amount / 10)
  return { input: level, output: level, update(next) {
    glide(cycle.playbackRate, mod1Rate(next.mod1, next.clock), kit.clock.now())
    glide(depth.gain, -next.mod1.amount / 10, kit.clock.now())
  } }
}

export const MOD1: Record<Mod1Type, Build<Mod1Settings>> = {
  'A-Pan': autoPan, Tremolo: tremolo, 'Ring Mod': ringMod, 'A-Wah': autoWah, Wah: wah, Pump: pump,
}

type Mod2Settings = FxChain['mod2']

/** Separate delay lines for left and right, each swept by its own LFO phase. */
function stereoLines(kit: Kit, input: AudioNode, output: AudioNode, seconds: readonly [number, number], sweeps: readonly [AudioNode, AudioNode], depth: number) {
  const split = kit.add(kit.context.createChannelSplitter(2))
  const join = kit.add(kit.context.createChannelMerger(2))
  input.connect(split)
  const depths = seconds.map((time, side) => {
    const line = kit.delay(time)
    split.connect(line, side)
    line.connect(join, 0, side)
    return kit.modulate(sweeps[side]!, line.delayTime, depth)
  })
  join.connect(output)
  return (next: number) => { for (const amount of depths) glide(amount.gain, next, kit.clock.now()) }
}
/** Sweep depth in seconds that keeps the pitch wobble musical at any rate. */
const sweepFor = (seconds: number, hz: number) => seconds * Math.min(1, 0.9 / hz)

const chorus: Build<Mod2Settings> = (kit, { rate, amount }) => {
  const hz = mod2Hz(rate)
  const [input, output, dry, wet, extra] = [kit.gain(), kit.gain(), kit.gain(0.9), kit.gain(0), kit.gain(0)]
  connect(input, dry, output)
  wet.connect(output)
  extra.connect(output)
  const lfos = [0, 0.5, 1, 1.5].map((half) => kit.lfo(hz, half * Math.PI))
  const depth = (a: number, f: number) => sweepFor(0.0004 + 0.0034 * a, f)
  const first = stereoLines(kit, input, wet, [0.009, 0.0107], [lfos[0]!, lfos[1]!], depth(amount / 10, hz))
  // A second pair of lines joins above half amount.
  const second = stereoLines(kit, input, extra, [0.0171, 0.0149], [lfos[2]!, lfos[3]!], depth(amount / 10, hz))
  const update = (next: Mod2Settings) => {
    const at = kit.clock.now()
    const a = next.amount / 10
    for (const lfo of lfos) glide(lfo.frequency, mod2Hz(next.rate), at)
    first(depth(a, mod2Hz(next.rate)))
    second(depth(a, mod2Hz(next.rate)))
    glide(wet.gain, 0.75 * Math.sqrt(a), at)
    glide(extra.gain, 0.6 * Math.max(0, a - 0.5) * 2, at)
    glide(dry.gain, 0.95 - 0.3 * a, at)
  }
  update({ rate, amount, on: true, type: 'Chorus' })
  return { input, output, update }
}

/**
 * Comb filter with feedback. The feedback is written out as a series of repeated passes, because a loop in
 * a Web Audio graph cannot be shorter than one 128-frame block, which would cut off the top of the sweep.
 */
const flanger: Build<Mod2Settings> = (kit, { rate, amount }) => {
  const shape = (a: number) => ({ centre: 0.0013 + 0.0012 * a, depth: 0.0022 * a })
  const [input, output, dry] = [kit.gain(), kit.gain(), kit.gain(0.62)]
  connect(input, dry, output)
  const sweeps = [kit.lfo(mod2Hz(rate)), kit.lfo(mod2Hz(rate), Math.PI / 3)]
  const split = kit.add(kit.context.createChannelSplitter(2))
  const join = kit.add(kit.context.createChannelMerger(2))
  input.connect(split)
  join.connect(output)
  const { centre, depth } = shape(amount / 10)
  const lines = [0, 1].flatMap((side) => {
    let from: AudioNode = split
    return Array.from({ length: 6 }, (_, pass) => {
      const line = kit.delay(centre)
      from.connect(line, pass === 0 ? side : 0)
      const tap = kit.mono(pass === 0 ? 0.62 : 0.68)
      line.connect(tap)
      tap.connect(join, 0, side)
      from = tap
      return { line, swing: kit.modulate(sweeps[side]!, line.delayTime, depth) }
    })
  })
  return { input, output, update(next) {
    const at = kit.clock.now()
    const comb = shape(next.amount / 10)
    for (const sweep of sweeps) glide(sweep.frequency, mod2Hz(next.rate), at)
    for (const { line, swing } of lines) {
      glide(line.delayTime, comb.centre, at)
      glide(swing.gain, comb.depth, at)
    }
  } }
}

/** Two swept notches. Amount adds feedback, again written out as further passes through the same filters. */
const phaser: Build<Mod2Settings> = (kit, { rate, amount }) => {
  const [input, output, dry] = [kit.gain(), kit.gain(), kit.gain(0.6)]
  connect(input, dry, output)
  const sweep = kit.lfo(mod2Hz(rate))
  const back = (a: number) => 0.8 * a
  let from: AudioNode = input
  const passes = Array.from({ length: 4 }, (_, pass) => {
    const [low, high] = [kit.filter('allpass', 420, 0.6), kit.filter('allpass', 1500, 0.6)]
    for (const stage of [low, high]) kit.modulate(sweep, stage.detune, 1700)
    const tap = kit.gain(pass === 0 ? 0.6 : back(amount / 10))
    connect(from, low, high, tap, output)
    from = tap
    return tap
  })
  return { input, output, update(next) {
    glide(sweep.frequency, mod2Hz(next.rate), kit.clock.now())
    for (const tap of passes.slice(1)) glide(tap.gain, back(next.amount / 10), kit.clock.now())
  } }
}

/** Phase stages spread over the spectrum, swept lopsidedly, plus a little pitch bend. */
const vibe: Build<Mod2Settings> = (kit, { rate, amount }) => {
  const [input, output, dry, wet] = [kit.gain(), kit.gain(), kit.gain(0.7), kit.gain(0.7)]
  connect(input, dry, output)
  const sweep = kit.lfo(mod2Hz(rate), 0, 0.3)
  const bendDepth = (a: number, r: number) => sweepFor(0.0022 * a, mod2Hz(r))
  const line = kit.delay(0.0032)
  const bend = kit.modulate(sweep, line.delayTime, bendDepth(amount / 10, rate))
  const stages = [180, 520, 1300, 3600].map((hz) => kit.filter('allpass', hz, 0.35))
  const swings = stages.map((stage, i) => kit.modulate(sweep, stage.detune, (300 + 1500 * (amount / 10)) * (1 - i * 0.15)))
  connect(input, line, ...stages, wet, output)
  return { input, output, update(next) {
    const at = kit.clock.now()
    glide(sweep.frequency, mod2Hz(next.rate), at)
    glide(bend.gain, bendDepth(next.amount / 10, next.rate), at)
    swings.forEach((swing, i) => glide(swing.gain, (300 + 1500 * (next.amount / 10)) * (1 - i * 0.15), at))
  } }
}

/** Three delay lines a third of a cycle apart, each on a slow and a fast sweep, crossed between the sides. */
const ensemble: Build<Mod2Settings> = (kit, { rate, amount }) => {
  const [input, output, dry, wet, sum] = [kit.gain(), kit.gain(), kit.gain(), kit.gain(), kit.mono()]
  connect(input, dry, output)
  input.connect(sum)
  wet.connect(output)
  const slowHz = (r: number) => mod2Hz(r) * 0.35
  const lines = [0, 1, 2].map((i) => {
    const line = kit.delay(0.0125)
    const [slow, fast] = [kit.lfo(slowHz(rate), (i * TAU) / 3), kit.lfo(5.6, (i * TAU) / 3)]
    const depths = [kit.modulate(slow, line.delayTime, 0), kit.modulate(fast, line.delayTime, 0)]
    sum.connect(line)
    // Lines 1 and 3 sit left and right with an inverted trace on the far side; line 2 feeds both.
    for (const [position, level] of [[[-1, 0.62], [1, -0.3]], [[-1, 0.45], [1, 0.45]], [[1, 0.62], [-1, -0.3]]][i]! as Array<[number, number]>) {
      connect(line, kit.mono(level), kit.pan(position), wet)
    }
    return { slow, depths }
  })
  const update = (next: Mod2Settings) => {
    const at = kit.clock.now()
    const a = next.amount / 10
    for (const { slow, depths } of lines) {
      glide(slow.frequency, slowHz(next.rate), at)
      glide(depths[0]!.gain, sweepFor(0.0008 + 0.0032 * a, slowHz(next.rate)), at)
      glide(depths[1]!.gain, 0.00006 + 0.00022 * a, at)
    }
    glide(dry.gain, 0.95 - 0.75 * a, at)
    glide(wet.gain, 0.35 + 0.95 * a, at)
  }
  update({ rate, amount, on: true, type: 'Ensemble' })
  return { input, output, update }
}

/** One rotating speaker without horn, drum or drive: treble, position and pitch turn together, and take time to change speed. */
const spin: Build<Mod2Settings> = (kit, { rate, amount }) => {
  const [front, side] = [kit.lfo(mod2Hz(rate)), kit.lfo(mod2Hz(rate), Math.PI / 2)]
  const doppler = (a: number) => 0.0003 * a
  const [line, shelf, pan] = [kit.delay(0.001), kit.filter('highshelf', 1400, 0, -4 * (amount / 10)), kit.pan()]
  const depths = [
    { node: kit.modulate(side, line.delayTime, doppler(amount / 10)), of: doppler },
    { node: kit.modulate(front, shelf.gain, amount), of: (a: number) => 10 * a },
    { node: kit.modulate(side, pan.pan, 0.075 * amount), of: (a: number) => 0.75 * a },
  ]
  connect(line, shelf, pan)
  return { input: line, output: pan, update(next) {
    const at = kit.clock.now()
    for (const lfo of [front, side]) glide(lfo.frequency, mod2Hz(next.rate), at, 0.7)
    for (const { node, of } of depths) glide(node.gain, of(next.amount / 10), at)
    glide(shelf.gain, -4 * (next.amount / 10), at)
  } }
}

export const MOD2: Record<Mod2Type, Build<Mod2Settings>> = { Phaser: phaser, Flanger: flanger, Chorus: chorus, Vibe: vibe, Ensemble: ensemble, Spin: spin }
