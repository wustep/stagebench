import { arpHz, cutoff, lfoHz, seconds, type Envelope, type SynthPart } from './sections'
import { cycle, hz, noise, sine } from './organ'
import { transpose, zoneGain, type Patch } from './settings'

type Note = { id: number; midi: number; velocity: number; weight: number; lifted: boolean; held: boolean }
function priority(notes: Note[], mode: number) {
  return mode === 0
    ? notes[notes.length - 1]
    : notes.reduce((a, b) => (mode === 1 ? (a.midi < b.midi ? a : b) : a.midi > b.midi ? a : b))
}
export function stepIndex(step: number, size: number, direction: number) {
  if (size < 2) return 0
  if (direction === 1) return size - 1 - (step % size)
  if (direction === 2) return size - 1 - Math.abs((step % (2 * size - 2)) - (size - 1))
  if (direction === 3)
    return Math.floor((noise(noise(step + 941) ^ Math.imul(step, 0x85ebca6b)) * size) / 4294967296)
  return step % size
}
export function pattern(notes: Note[], s: SynthPart, step: number) {
  const sorted = notes.slice().sort((a, b) => a.midi - b.midi)
  const n = s.arp === 1 ? 1 : notes.length
  const index = stepIndex(step, n * s.range, s.direction)
  return (s.arp === 1 ? sorted : [sorted[index % n]]).map((note) => ({
    ...note,
    midi: note.midi + 12 * Math.floor(index / n),
  }))
}

class Contour {
  value = 0
  private attack = 1
  private decay = 0
  private release = 0
  private rising = true
  configure(e: Envelope, rate: number) {
    this.attack = 1 / (seconds(e.attack) * rate)
    this.decay = e.decay === 100 ? 1 : Math.exp(-5 / (seconds(e.decay) * rate))
    this.release = Math.exp(-7 / (seconds(e.release) * rate))
  }
  tick(released: boolean) {
    if (released) this.value *= this.release
    else if (this.rising) {
      this.value += this.attack
      if (this.value >= 1) {
        this.rising = false
        this.value = 1
      }
    } else this.value *= this.decay
    return this.value
  }
}
// Topology-preserving state variable filter. A second low-pass section
// supplies the other two poles of LP24.
class Filter {
  a = 0
  b = 0
  process(x: number, g: number, k: number, type: number) {
    const h = (x - (k + g) * this.a - this.b) / (1 + g * (g + k))
    const band = g * h + this.a,
      low = g * band + this.b
    this.a = band * 2 - this.a
    this.b = low * 2 - this.b
    return type === 2 ? h : type === 3 ? band : low
  }
}
function blep(phase: number, step: number) {
  if (phase < step) return -((phase / step - 1) ** 2)
  if (phase > 1 - step) return ((phase - 1) / step + 1) ** 2
  return 0
}
const saw = (p: number, step: number) => 2 * p - 1 - blep(p, step)
const pulse = (p: number, step: number, width = 0.5) =>
  (p < width ? 1 : -1) + blep(p, step) - blep(cycle(p - width), step)
class Source {
  phase = 0
  spread = 0
  seed = 932
  sample(step: number, wave: number, ctrl: number) {
    const p = (this.phase = cycle(this.phase + step))
    if (wave === 0) return sine(p)
    if (wave === 1) return 1 - 4 * Math.abs(p - 0.5)
    if (wave === 2) return saw(p, step)
    if (wave <= 5) return pulse(p, step, wave === 3 ? 0.5 : wave === 4 ? 1 / 3 : 0.1)
    if (wave === 6) {
      this.seed = noise(this.seed)
      return this.seed / 2147483648 - 1
    }
    if (wave <= 8) {
      // Hard sync resets the slave at every master cycle.
      const ratio = 1 + ctrl * 6
      const slave = cycle(p * ratio)
      return wave === 7 ? saw(slave, step * ratio) : pulse(slave, step * ratio)
    }
    if (wave === 13) return sine(p + 1.45 * ctrl * sine(p * 2))
    const superStack = wave >= 11
    const offset = (this.spread = cycle(this.spread + step * ctrl * (superStack ? 0.015 : 0.022)))
    const stack = superStack ? 3 : 1
    let x = 0
    for (let i = -stack; i <= stack; i++) {
      const phase = cycle(p + offset * i)
      x += wave === 12 ? pulse(phase, step) : saw(phase, step)
    }
    if (wave === 10) x += 1.15 * saw(cycle(2 * p), step * 2)
    return x * (superStack ? 0.32 : wave === 10 ? 0.43 : 0.54)
  }
}

class SynthVoice {
  private osc = new Contour()
  private amp = new Contour()
  private filter = new Contour()
  private first = new Filter()
  private second = new Filter()
  private bank = [new Source(), new Source(), new Source()]
  released = false
  private fast = false
  private fade = 1
  private pitch: number
  private glide = 0
  private base = 0
  private ctrl = 0
  private freq = 0
  private resonance = 0
  private smooth = 0
  private detune = 0
  private gain = 0
  constructor(
    public note: Note,
    s: SynthPart,
    readonly rate: number,
    from = note.midi,
  ) {
    this.pitch = from
    this.ctrl = s.control / 100
    this.freq = s.freq
    this.resonance = s.res
    this.smooth = 1 - Math.exp(-300 / rate)
    this.configure(s)
  }
  configure(s: SynthPart) {
    this.osc.configure(s.oscEnv, this.rate)
    this.amp.configure(s.ampEnv, this.rate)
    this.filter.configure(s.filterEnv, this.rate)
    this.glide = s.glide ? 12 / (this.rate * 0.002 * 800 ** (s.glide / 100)) : 128
    this.detune = [0, 0.003, 0.008, 0.016][s.unison]
    this.base = (s.coarse + s.fine / 100) / 12
    this.gain = (this.note.velocity / 127) ** (s.ampEnv.velocity * 0.56) * this.note.weight
  }
  get current() {
    return this.pitch
  }
  get ended() {
    return this.released && (this.amp.value < 0.0001 || this.fade < 0.0001)
  }
  release(fast = false) {
    this.released = true
    this.fast ||= fast
  }
  sample(s: SynthPart, bend: number, vib: number, lfo: number) {
    if (this.fast) this.fade *= 1 - 1100 / this.rate
    const amp = this.amp.tick(this.released)
    const osc =
      (this.osc.tick(this.released) *
        (s.oscEnv.velocity ? this.note.velocity / 127 : 1) *
        (s.oscAmount - 50)) /
      50
    const env = this.filter.tick(this.released) * (s.filterEnv.velocity ? this.note.velocity / 127 : 1)
    this.ctrl += (s.control / 100 - this.ctrl) * this.smooth
    this.freq += (s.freq - this.freq) * this.smooth
    this.resonance += (s.res - this.resonance) * this.smooth
    const ctrl = Math.min(1, Math.max(0, this.ctrl + (s.pitchEnv ? 0 : osc) + (s.lfoDest === 2 ? lfo : 0)))
    const diff = this.note.midi - this.pitch
    this.pitch += Math.max(-this.glide, Math.min(this.glide, diff))
    const pitch = this.pitch + bend + vib + (s.pitchEnv ? osc * 24 : 0) + (s.lfoDest === 1 ? lfo * 12 : 0)
    const inc = Math.min(0.47, hz(pitch + 12 * this.base) / this.rate)
    let x = this.bank[0].sample(inc, s.wave, ctrl)
    if (s.unison)
      x =
        0.55 *
        (x +
          this.bank[1].sample(inc * (1 - this.detune), s.wave, ctrl) +
          this.bank[2].sample(inc * (1 + this.detune), s.wave, ctrl))
    if (s.filter) {
      if (s.drive) x = Math.tanh(x * (1 + s.drive * s.drive))
      const f =
        cutoff(this.freq) *
        2 **
          (((this.pitch - 60) * s.tracking) / 36 +
            env * s.filterAmount * 0.055 +
            (s.lfoDest === 3 ? lfo * 4 : 0))
      const g = Math.tan(Math.PI * Math.min(0.44, Math.max(12, f) / this.rate))
      x = this.first.process(x, g, 1.65 - 1.59 * this.resonance * 0.01, s.filterType)
      if (s.filterType === 1) x = this.second.process(x, g, 1.41, 0)
    }
    return x * this.fade * amp * this.gain * 0.225
  }
}
export class SynthLayer {
  notes: Note[] = []
  voices: SynthVoice[] = []
  private mono?: SynthVoice
  private lfo = 0
  private random = 71
  private vibrato = 0
  private beat = 0
  private phase = 0
  private gate = 0
  private arpStep = 0
  private pending = true
  private mode = -1
  private hold = false
  private lfoStep = 0
  private arpStepSize = 0
  private bend = 0
  private depth = 0
  constructor(
    readonly index: number,
    readonly rate: number,
  ) {}
  reset() {
    this.mono = undefined
    this.pending = true
    this.gate = 0
  }
  private start(s: SynthPart, note: Note, from?: number) {
    if (this.voices.length >= 40) this.voices.shift()
    const voice = new SynthVoice(note, s, this.rate, from)
    this.voices.push(voice)
    return voice
  }
  private syncMono(s: SynthPart) {
    if (!this.notes.length) {
      this.mono?.release()
      this.mono = undefined
      return
    }
    const note = priority(this.notes, s.priority)
    if (this.mono?.note.id === note.id) return
    if (this.mono && s.voice === 2) {
      this.mono.note = note
      this.mono.configure(s)
    } else {
      const previous = this.mono?.current
      this.mono?.release(true)
      this.mono = this.start(s, note, previous)
    }
  }
  private restart(s: SynthPart) {
    this.voices.forEach((v) => v.release(true))
    this.mono = undefined
    this.phase = 0
    this.pending = true
    this.arpStep = 0
    if (s.run && s.arp !== 2) return
    if (s.voice) this.syncMono(s)
    else this.notes.forEach((n) => this.start(s, n))
  }
  configure(p: Patch) {
    const s = p.synth.parts[this.index]
    this.lfoStep = lfoHz(s, p.clock) / this.rate
    this.arpStepSize = arpHz(s, p.clock) / this.rate
    this.bend = p.synth.stick ? (p.bend - 50) / 25 : 0
    this.depth = s.vibAmount * 0.055 * (s.vib === 1 ? 1 : s.vib === 2 ? p.wheel / 100 : 0)
    if (!p.synth.on || !s.enabled) {
      this.notes = []
      this.restart(s)
      return
    }
    const mode = s.voice + (s.run ? 3 + s.arp * 3 : 0)
    if ((this.hold && !s.hold) || !p.synth.sustain) {
      for (const n of this.notes.slice())
        if ((n.held && !s.hold) || (n.lifted && !p.synth.sustain && !n.held)) this.up(p, n.id, false)
    }
    this.hold = s.hold
    if (this.mode !== mode) {
      this.mode = mode
      this.restart(s)
    } else if (s.voice && (!s.run || s.arp === 2)) this.syncMono(s)
    this.voices.forEach((v) => v.configure(s))
  }
  down(p: Patch, id: number, midi: number, velocity: number) {
    const s = p.synth.parts[this.index],
      weight = zoneGain(p, s.zone, midi)
    if (!p.synth.on || !s.enabled || !weight) return
    if (s.hold && this.notes.length && this.notes.every((n) => n.held)) {
      this.notes = []
      this.restart(s)
    }
    const first = !this.notes.length
    if (first && p.kbSync) {
      this.beat = 0
      this.lfo = 0
      this.random = 71
    }
    const note = {
      id,
      midi: midi + 12 * s.octave + transpose(p),
      weight,
      velocity,
      held: false,
      lifted: false,
    }
    this.notes.push(note)
    if (s.run) {
      if (first) {
        this.phase = s.arpSync && !p.kbSync ? this.beat : 0
        this.arpStep = 0
        this.pending = true
      }
      if (s.arp !== 2) return
    }
    if (s.voice) this.syncMono(s)
    else this.start(s, note)
  }
  up(p: Patch, id: number, lift: boolean, force = false) {
    const s = p.synth.parts[this.index]
    const n = this.notes.find((n) => n.id === id)
    if (!n) return
    n.lifted = true
    if (lift && p.synth.sustain) return
    if (s.hold && !force) {
      n.held = true
      return
    }
    this.notes.splice(this.notes.indexOf(n), 1)
    if (s.run && s.arp !== 2) {
      if (!this.notes.length) this.voices.forEach((v) => v.release(force))
    } else if (s.voice) this.syncMono(s)
    else for (const v of this.voices) if (v.note.id === id) v.release(force)
  }
  private tick(s: SynthPart) {
    if (this.pending) {
      if (s.arp !== 2) {
        this.voices.forEach((v) => v.release(true))
        for (const n of pattern(this.notes, s, this.arpStep)) this.start(s, n)
      }
      this.arpStep++
      this.pending = false
    }
    if (s.arp !== 2 && this.phase < 0.66 && this.phase + this.arpStepSize >= 0.66)
      this.voices.forEach((v) => v.release())
    this.phase += this.arpStepSize
    if (this.phase >= 1) {
      this.phase--
      this.pending = true
    }
  }
  render(p: Patch, out: Float32Array) {
    const s = p.synth.parts[this.index]
    if (!this.notes.length && !this.voices.length) {
      this.beat = cycle(this.beat + this.arpStepSize * out.length)
      this.lfo = cycle(this.lfo + this.lfoStep * out.length)
      return
    }
    for (let i = 0; i < out.length; i++) {
      this.beat = cycle(this.beat + this.arpStepSize)
      if (s.run && this.notes.length) this.tick(s)
      this.lfo += this.lfoStep
      if (this.lfo >= 1) {
        this.lfo--
        this.random = noise(this.random)
      }
      const u = this.lfo
      const lfo =
        (s.lfoShape === 0
          ? 1 - 4 * Math.abs(u - 0.5)
          : s.lfoShape === 1
            ? 1 - 2 * u
            : s.lfoShape === 2
              ? 2 * u - 1
              : s.lfoShape === 3
                ? u < 0.5
                  ? 1
                  : -1
                : this.random / 2147483648 - 1) *
        s.lfoAmount *
        0.01
      this.vibrato = cycle(this.vibrato + s.vibRate / this.rate)
      const vib = this.depth * sine(this.vibrato)
      let x = 0
      for (const v of this.voices) x += v.sample(s, this.bend, vib, lfo)
      if (s.run && s.arp === 2) {
        const edge = this.arpStepSize / (0.19 * (1 - s.hardness * 0.01) + 0.005)
        this.gate += (Number(this.phase < 0.55) - this.gate) * Math.min(1, edge)
        x *= this.gate
      }
      out[i] += x
    }
    for (let j = this.voices.length - 1; j >= 0; j--) if (this.voices[j].ended) this.voices.splice(j, 1)
  }
}
