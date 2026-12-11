import {
  division,
  echoSeconds,
  midHz,
  settings,
  type Bus,
  activeBus,
  type Patch,
  type Unit,
  type Chain,
} from './settings'
export function smooth(param: AudioParam, value: number, at: number, tau = 0.006) {
  param.setTargetAtTime(value, at, tau)
}

// Each processor owns its entire subgraph, including control-rate sources and feedback cycles.
class Circuit {
  private nodes: AudioNode[] = []
  cleanup: (() => void)[] = []
  oscillators: OscillatorNode[] = []
  private targets = new Map<AudioParam, number>()
  constructor(readonly ctx: BaseAudioContext) {}
  keep<N extends AudioNode>(node: N) {
    this.nodes.push(node)
    return node
  }
  gain(value = 1) {
    const gain = this.keep(this.ctx.createGain())
    gain.gain.value = value
    return gain
  }
  oscillator(hz = 1) {
    const osc = this.keep(this.ctx.createOscillator())
    osc.frequency.value = hz
    osc.start()
    this.oscillators.push(osc)
    return osc
  }
  mod(source: AudioNode, param: AudioParam, scale = 1) {
    const depth = this.gain(scale)
    source.connect(depth).connect(param)
    return depth.gain
  }
  filter(type: BiquadFilterType, hz: number, q = 0, db = 0) {
    const f = this.keep(this.ctx.createBiquadFilter())
    f.type = type
    f.frequency.value = hz
    f.Q.value = q
    f.gain.value = db
    return f
  }
  delay(time: number, max = 0.1) {
    const d = this.keep(this.ctx.createDelay(max))
    d.delayTime.value = time
    return d
  }
  shape(fn: (x: number) => number) {
    const shaper = this.keep(this.ctx.createWaveShaper())
    shaper.curve = Float32Array.from({ length: 2049 }, (_, i) => fn(i / 1024 - 1))
    return shaper
  }
  // Initialize disconnected processors at their desired setting. Smooth subsequent moves.
  set(param: AudioParam, value: number, tau = 0.006) {
    if (!this.targets.has(param)) param.value = value
    else if (this.targets.get(param) !== value) smooth(param, value, this.ctx.currentTime, tau)
    this.targets.set(param, value)
  }
  dispose() {
    this.cleanup.forEach((fn) => fn())
    this.cleanup = []
    this.oscillators.forEach((o) => o.stop())
    this.nodes.forEach((n) => n.disconnect())
    this.nodes = []
    this.oscillators = []
    this.targets.clear()
  }
}

type Adjust = (p: Patch) => void
type Builder = (g: Circuit, input: GainNode, out: GainNode, p: Patch) => Adjust
// Persistent bypass wire and interchangeable wet processors. An audio-time sentinel
// retires the old graph after the fade, even when the context has been suspended.
class Slot extends Circuit {
  input = this.gain()
  output = this.gain()
  dry = this.gain()
  private current?: { key: number; wet: GainNode; adjust: Adjust; dispose: () => void }
  private retiring = new Set<() => void>()
  constructor(
    ctx: BaseAudioContext,
    private build: Builder,
  ) {
    super(ctx)
    this.input.connect(this.dry).connect(this.output)
  }
  update(p: Patch, key: number, enabled: boolean, mix = 1) {
    const at = this.ctx.currentTime
    const active = enabled && mix > 0
    if (this.current && (!active || key !== this.current.key)) {
      const old = this.current
      this.current = undefined
      smooth(old.wet.gain, 0, at, 0.003)
      const done = this.ctx.createConstantSource()
      const cleanup = () => {
        done.onended = null
        done.disconnect()
        old.dispose()
        this.retiring.delete(cleanup)
      }
      this.retiring.add(cleanup)
      done.onended = cleanup
      done.start()
      done.stop(at + 0.032)
    }
    smooth(this.dry.gain, active ? 1 - mix : 1, at, 0.003)
    if (!active) return
    if (!this.current) {
      const g = new Circuit(this.ctx)
      const fork = g.gain(),
        wet = g.gain(0)
      const adjust = this.build(g, fork, wet, p)
      this.input.connect(fork)
      wet.connect(this.output)
      this.current = {
        key,
        wet,
        adjust,
        dispose: () => {
          this.input.disconnect(fork)
          g.dispose()
        },
      }
    }
    this.current.adjust(p)
    smooth(this.current.wet.gain, mix, at, 0.003)
  }
  override dispose() {
    this.current?.dispose()
    this.retiring.forEach((fn) => fn())
    super.dispose()
  }
}
function mod1(i: Bus): Builder {
  return (g, input, out, p) => {
    const type = settings(p, i, 'mod1').type
    const lfo = type === 3 ? undefined : g.oscillator()
    let amount: AudioParam,
      scale = 1
    if (type === 0) {
      const pan = g.keep(g.ctx.createStereoPanner())
      input.connect(pan).connect(out)
      amount = g.mod(lfo!, pan.pan)
    } else if (type === 3) {
      // Full-wave rectifier followed by an envelope smoother.
      const follower = g.filter('lowpass', 17, -3)
      input.connect(g.shape(Math.abs)).connect(follower)
      const wah = g.filter('bandpass', 280, 3.2)
      input.connect(wah).connect(g.gain(2.4)).connect(out)
      amount = g.mod(follower, wah.frequency)
      scale = 28000
    } else if (type === 4) {
      const wah = g.filter('lowpass', 1300, 12)
      input.connect(wah).connect(g.gain(0.58)).connect(out)
      amount = g.mod(lfo!, wah.frequency)
      scale = 1170
    } else {
      const trem = g.gain(type === 2 ? 0 : 0.5)
      input.connect(trem).connect(out)
      const wave = type === 5 ? lfo!.connect(g.shape((x) => 0.5 - ((x + 1) * 0.5) ** 4)) : lfo
      amount = g.mod(wave!, trem.gain, type === 2 ? 1 : 0.5)
      // Depth is the wet/dry crossfade of the slot.
      scale = type === 2 || type === 5 ? 1 : 0.5
    }
    return (patch) => {
      const m = settings(patch, i, 'mod1'),
        rate = m.rate / 100
      const hz =
        type === 2 ? 22 * 2 ** (rate * 6) : m.sync ? patch.clock / 60 / division(m.rate) : 0.15 * 70 ** rate
      if (lfo) g.set(lfo.frequency, hz)
      g.set(
        amount,
        type === 3
          ? ((2500 + scale * rate) * m.amount) / 100
          : type === 4
            ? (scale * m.amount) / 100
            : type === 0
              ? 1
              : scale,
      )
    }
  }
}

function mod2(i: Bus): Builder {
  return (g, input, out, p) => {
    const type = settings(p, i, 'mod2').type
    const rates: { osc: OscillatorNode; ratio: number }[] = []
    const depths: { param: AudioParam; max: number }[] = []
    const oscillator = (ratio = 1) => {
      const osc = g.oscillator()
      rates.push({ osc, ratio })
      return osc
    }
    let feedback: GainNode | undefined, second: GainNode | undefined
    if (type === 2 || type === 3) {
      const vibe = type === 3
      const lfo = oscillator()
      const sum = g.gain()
      input.connect(sum)
      let last: AudioNode = sum
      for (const [j, hz] of (vibe ? [230, 490, 1470, 3600] : [370, 550, 810, 1200, 1730, 2400]).entries()) {
        const stage = g.filter('allpass', hz, vibe ? 0.66 : 1.15)
        depths.push({ param: g.mod(lfo, stage.frequency), max: hz * (vibe && j % 2 ? -0.62 : 0.82) })
        last = last.connect(stage)
      }
      feedback = g.gain()
      last.connect(g.delay(0.0029)).connect(feedback).connect(sum)
      last.connect(out)
    } else {
      const spin = type === 5,
        ensemble = type === 4,
        flange = type === 1
      const count = ensemble ? 3 : spin || flange ? 1 : 2
      const lines: DelayNode[] = []
      for (let j = 0; j < count; j++) {
        const lfo = oscillator([1, 1.31, 0.79][j])
        const line = g.delay(flange ? 0.003 : spin ? 0.005 : 0.014 + 0.006 * j)
        lines.push(line)
        input.connect(line)
        depths.push({ param: g.mod(lfo, line.delayTime), max: flange ? 0.00265 : spin ? 0.00096 : 0.0034 })
        const pan = g.keep(g.ctx.createStereoPanner())
        pan.pan.value = ensemble ? j - 1 : count === 2 ? (j ? 0.8 : -0.55) : 0
        const level = g.gain(ensemble ? 0.47 : 1)
        line.connect(pan).connect(level).connect(out)
        if (spin) g.mod(lfo, pan.pan, 0.8)
        if (!ensemble && j === 1) second = level
        if (flange) {
          feedback = g.gain()
          line.connect(feedback).connect(line)
        }
      }
      if (ensemble) lines.forEach((d, j) => d.connect(g.gain(0.19)).connect(lines[(j + 1) % 3]))
    }
    return (patch) => {
      const m = settings(patch, i, 'mod2'),
        depth = m.amount / 100
      rates.forEach(({ osc, ratio }) =>
        g.set(osc.frequency, ratio * (0.13 * 55 ** (m.rate / 100)), type === 5 ? 0.36 : 0.012),
      )
      depths.forEach(({ param, max }) => g.set(param, max * (0.18 + 0.82 * depth)))
      if (feedback) g.set(feedback.gain, (type === 1 ? 0.74 : 0.56) * depth)
      if (second) g.set(second.gain, Math.max(0, depth - 0.45) * 1.23)
    }
  }
}

function delay(i: Bus): Builder {
  return (g, input, out) => {
    const line = g.delay(0.5, 4.2)
    const feedback = g.gain()
    input.connect(line).connect(out)
    line.connect(feedback)
    // Crossfade the feedback branches without losing anything in the delay line.
    const branches = [
      g.gain(),
      g.filter('lowpass', 1600, -3),
      g.filter('highpass', 920, -3),
      g.filter('bandpass', 1150, 1.5),
    ].map((filter) => {
      const send = g.gain(0)
      feedback.connect(filter).connect(send).connect(line)
      return send
    })
    return (p) => {
      const d = settings(p, i, 'delay')
      g.set(line.delayTime, echoSeconds(p, d), 0.035)
      g.set(feedback.gain, 0.0091 * d.feedback)
      branches.forEach((s, j) => g.set(s.gain, Number(j === d.filter)))
    }
  }
}

function drive(g: Circuit, input: AudioNode) {
  const pre = g.gain(),
    post = g.gain()
  input
    .connect(pre)
    .connect(g.shape((x) => Math.tanh(2 * x) / 2))
    .connect(post)
  return {
    post,
    adjust: (value: number) => {
      const amount = 1 + value * value * 0.0015
      g.set(pre.gain, amount)
      g.set(post.gain, 1 / Math.sqrt(amount))
    },
  }
}
function amp(i: Bus): Builder {
  return (g, input, out, p) => {
    const type = settings(p, i, 'ampEq').type
    const sat = drive(g, input)
    const bass = g.filter('lowshelf', 100),
      treble = g.filter('highshelf', 4000)
    sat.post.connect(bass).connect(treble)
    const filter = type === 4 || type === 5
    const mid = g.filter(filter ? (type === 4 ? 'lowpass' : 'highpass') : 'peaking', 1000, 1)
    const pole = filter ? g.filter(mid.type, 1000, -3) : null
    treble.connect(mid)
    if (pole) mid.connect(pole).connect(out)
    else if (type >= 1 && type <= 3) {
      // Open-back scoop, bright solid-state combo, narrow small cabinet.
      const [low, hi, center, db] = [
        [76, 4900, 540, -6],
        [52, 7600, 2250, 5],
        [270, 3100, 890, 8],
      ][type - 1]
      mid
        .connect(g.filter('highpass', low, -2))
        .connect(g.filter('peaking', center, 0.86, db))
        .connect(g.filter('lowpass', hi, 1))
        .connect(out)
    } else mid.connect(out)
    return (patch) => {
      const a = settings(patch, i, 'ampEq')
      sat.adjust(a.drive * (type === 3 ? 1.45 : type === 2 ? 0.58 : 1))
      g.set(bass.gain, (a.bass - 50) * 0.3)
      g.set(treble.gain, (a.treble - 50) * 0.3)
      g.set(mid.frequency, midHz(a.freq))
      if (pole) {
        g.set(pole.frequency, midHz(a.freq))
        g.set(mid.Q, a.mid * 0.19 - 4)
      } else g.set(mid.gain, (a.mid - 50) * 0.3)
    }
  }
}

function compressor(i: Bus): Builder {
  return (g, input, out) => {
    const comp = g.keep(g.ctx.createDynamicsCompressor())
    comp.knee.value = 8
    input.connect(comp).connect(out)
    return (p) => {
      const c = settings(p, i, 'compressor'),
        amount = c.amount / 100
      g.set(comp.threshold, -8 - 40 * amount)
      g.set(comp.ratio, 1 + amount * 15)
      g.set(comp.attack, c.fast ? 0.001 : 0.017)
      g.set(comp.release, c.fast ? 0.048 : 0.37)
    }
  }
}

function impulse(ctx: BaseAudioContext, type: number) {
  const duration = [1.05, 0.35, 1.85, 2.22, 3.7, 6.2][type]
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(2, Math.ceil(rate * duration), rate)
  let seed = 191
  for (let c = 0; c < 2; c++) {
    const samples = buffer.getChannelData(c)
    for (
      let j = Math.floor(rate * [0.009, 0.003, 0.012, 0.022, 0.038, 0.056][type]);
      j < samples.length;
      j++
    ) {
      const t = j / rate
      seed = (16807 * seed) % 2147483647
      const noise = seed / 1073741824 - 1
      // Dispersive, closely spaced chirps in a spring tank.
      const phase = t % (0.048 + 0.003 * c)
      const spring =
        type === 2 ? Math.sin(2 * Math.PI * (170 + 29000 * phase) * phase) * Math.exp(-phase * 70) : 0
      samples[j] = (type === 2 ? spring + 0.13 * noise : noise) * Math.exp((-6.5 * t) / duration)
    }
  }
  return buffer
}
function reverb(i: Bus): Builder {
  return (g, input, out, p) => {
    const space = g.keep(g.ctx.createConvolver())
    space.buffer = impulse(g.ctx, settings(p, i, 'reverb').type)
    const color = g.filter('highshelf', 1400)
    input.connect(space).connect(color).connect(g.gain(2.4)).connect(out)
    return (patch) => g.set(color.gain, [0, 8, -12][settings(patch, i, 'reverb').color])
  }
}

// A single motor pair drives isolated returns. This retains independent level
// automation after the rotor, even when both layers are routed simultaneously.
export class Rotary extends Circuit {
  private motors: OscillatorNode[] = []
  private sends = 0
  update(p: Patch) {
    this.motors.forEach((m, i) =>
      this.set(
        m.frequency,
        (p.speed ?? +p.rotor.fast) * [6.8, 5.6][i] +
          (1 - (p.speed ?? +p.rotor.fast)) * (p.rotor.stop ? 0 : [0.71, 0.59][i]),
        i ? 0.78 : 0.34,
      ),
    )
  }
  build: Builder = (g, input, out, p) => {
    if (!this.motors.length) {
      this.motors = [this.oscillator(0.71), this.oscillator(0.59)]
      this.update(p)
    }
    const sat = drive(g, input)
    const taps: GainNode[] = []
    this.motors.forEach((motor, i) => {
      const tap = g.gain()
      taps.push(tap)
      motor.connect(tap)
      const crossover = g.filter(i ? 'lowpass' : 'highpass', 800, -3)
      const doppler = g.delay(i ? 0.003 : 0.006),
        pan = g.keep(g.ctx.createStereoPanner()),
        am = g.gain(0.84)
      sat.post.connect(crossover).connect(doppler).connect(am).connect(pan).connect(out)
      g.mod(tap, doppler.delayTime, i ? 0.00041 : 0.00135)
      g.mod(tap, am.gain, i ? 0.17 : 0.31)
      g.mod(tap, pan.pan, i ? -0.43 : 0.86)
    })
    this.sends++
    g.cleanup.push(() => {
      taps.forEach((tap, i) => this.motors[i].disconnect(tap))
      if (!--this.sends) {
        this.dispose()
        this.motors = []
      }
    })
    return (patch) => sat.adjust(patch.rotor.drive)
  }
}

export class Rack {
  private slots: Slot[]
  constructor(
    ctx: BaseAudioContext,
    readonly i: Bus,
    private input: GainNode,
    output: GainNode,
    rotor: Rotary,
  ) {
    const builders = [mod1(i), mod2(i), delay(i), amp(i), compressor(i), reverb(i), rotor.build]
    this.slots = builders.map((build) => new Slot(ctx, build))
    let last = input
    for (const slot of this.slots) {
      last.connect(slot.input)
      last = slot.output
    }
    last.connect(output)
  }
  update(p: Patch, reset = false) {
    const active = p.effects && activeBus(p, this.i) && !reset
    const unit = <K extends Unit>(id: K): Chain[K] => settings(p, this.i, id)
    const a = unit('mod1'),
      b = unit('mod2'),
      d = unit('delay'),
      amp = unit('ampEq'),
      c = unit('compressor'),
      r = unit('reverb')
    this.slots[0].update(p, a.type, active && a.on, a.amount / 100)
    this.slots[1].update(p, b.type, active && b.on, b.amount * (b.type === 3 ? 0.008 : 0.0055))
    this.slots[2].update(p, 0, active && d.on, d.mix / 100)
    this.slots[3].update(p, amp.type, active && amp.on)
    this.slots[4].update(p, 0, active && c.on)
    this.slots[5].update(p, r.type, active && r.on, r.mix / 100)
    this.slots[6].update(
      p,
      0,
      active && ((this.i === 2 && p.rotor.organ) || (amp.on && amp.type === 6)) && p.rotor.on,
    )
  }
  dispose() {
    this.input.disconnect(this.slots[0].input)
    this.slots.forEach((slot) => slot.dispose())
  }
}
