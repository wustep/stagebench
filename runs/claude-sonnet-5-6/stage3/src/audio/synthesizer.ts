/**
 * The synth section: three layers, each with its own keyboard logic (poly,
 * mono, legato, priority, hold), arpeggiator/gate, LFO and vibrato. Keys and
 * pedals arrive from every input; audio goes to one effect bus per layer.
 */
import { ARP_MODES, LFO_WAVES, PRIORITIES, type SoundState, type SoundStore, type SynthLayer, VOICE_MODES } from '../state/sound'
import { effective } from '../state/effective'
import { divisionSeconds } from '../state/clock'
import { keyPlan } from '../state/zones'
import { arpStep, stepSeconds } from './arp'
import { rack, ramp, type Rack } from './effects/rack'
import { lfoHz } from './mapping'
import { noise } from './synth'
import { createSynthVoice, createWaveBank, type Performance, type SynthVoice, voiceShape } from './synthVoice'

export const MAX_LAYER_VOICES = 16
/** How far ahead the arpeggiator writes its steps. */
export const LOOKAHEAD = 0.12
/** A chord's keys land a few milliseconds apart; the first step waits for them. */
export const GATHER = 0.03

export const lfoRate = (layer: SynthLayer, bpm: number) =>
  layer.lfo.sync ? 1 / divisionSeconds(layer.lfo.rate, bpm) : lfoHz(layer.lfo.rate)

export const glideSeconds = (glide: number, semitones: number) => (Math.abs(semitones) / 12) * (glide / 10) ** 2 * 1.2

interface Held {
  key: number
  velocity: number
}

interface Sounding {
  voice: SynthVoice
  key: number
  shape: string
  released: boolean
  /** Scheduled by the arpeggiator: left to run out its own step. */
  arp: boolean
}

interface Modulators {
  rack: Rack
  lfo: GainNode
  vibrato: GainNode
  wave: number
  lfoSource: OscillatorNode | AudioBufferSourceNode
  vibratoSource: OscillatorNode
}

interface Player {
  notes: Held[]
  voices: Sounding[]
  mods: Modulators | null
  arp: { next: number | null; step: number }
}

export interface ArpEvent {
  layer: number
  time: number
  step: number
  notes: number[]
}

export interface Synth {
  noteOn(source: string, key: number, velocity: number): void
  noteOff(source: string, key: number): void
  setSustain(source: string, down: boolean): void
  releaseSource(prefix: string): void
  allNotesOff(): void
  /** Writes arpeggiator steps that begin before `until`. */
  schedule(until?: number): void
  liveVoices(): number
  /** Every arpeggiator step written, most recent last (bounded). */
  arpLog(): readonly ArpEvent[]
  dispose(): void
}

export function createSynth(
  context: BaseAudioContext,
  destinations: readonly AudioNode[],
  sound: SoundStore,
  now: () => number,
): Synth {
  const bank = createWaveBank(context)
  const players: Player[] = [0, 1, 2].map(() => ({ notes: [], voices: [], mods: null, arp: { next: null, step: 0 } }))
  const holders = new Map<number, Set<string>>()
  const pedals = new Set<string>()
  const log: ArpEvent[] = []
  let randomSteps: AudioBuffer | null = null

  const state = () => effective(sound.get())
  const performanceOf = (s: SoundState): Performance => ({
    bend: s.synth.pstick ? s.bend : 0,
    wheel: s.wheel,
    pedal: s.pedal,
  })
  const pedalHolds = (s: SoundState) => s.synth.sustPed && pedals.size > 0

  /* ---------------------------------------------------------- modulators */

  function lfoSource(r: Rack, wave: number, hz: number): [AudioNode, OscillatorNode | AudioBufferSourceNode] {
    const name = LFO_WAVES[wave]!
    if (name === 'Sample and hold') {
      const stepLength = 512
      if (!randomSteps) {
        randomSteps = context.createBuffer(1, stepLength * 64, context.sampleRate || 44100)
        const data = randomSteps.getChannelData(0)
        const random = noise(99)
        for (let step = 0; step < 64; step += 1) data.fill(random(), step * stepLength, (step + 1) * stepLength)
      }
      const source = r.keep(context.createBufferSource())
      source.buffer = randomSteps
      source.loop = true
      source.playbackRate.value = (hz * stepLength) / (context.sampleRate || 44100)
      source.start(now())
      return [source, source]
    }
    const osc = r.lfo(hz, name === 'Triangle' ? 'triangle' : name === 'Square' ? 'square' : 'sawtooth')
    if (name !== 'Saw down') return [osc, osc]
    const flip = r.gain(-1)
    osc.connect(flip)
    return [flip, osc]
  }

  function modulators(player: Player, layer: SynthLayer, s: SoundState): Modulators {
    if (player.mods) return player.mods
    const r = rack(context)
    const lfo = r.gain(1)
    const vibrato = r.gain(1)
    const [output, source] = lfoSource(r, layer.lfo.wave, lfoRate(layer, s.clock.bpm))
    output.connect(lfo)
    const vibratoSource = r.lfo(layer.voice.vibratoRate)
    vibratoSource.connect(vibrato)
    return (player.mods = { rack: r, lfo, vibrato, wave: layer.lfo.wave, lfoSource: source, vibratoSource })
  }

  function disposeMods(player: Player) {
    const mods = player.mods
    if (!mods) return
    player.mods = null
    if ('buffer' in mods.lfoSource) mods.lfoSource.stop()
    mods.rack.dispose()
  }

  /* -------------------------------------------------------------- voices */

  function startVoice(
    index: number,
    key: number,
    velocity: number,
    time: number,
    s: SoundState,
    extra: { arp?: boolean; shape?: { a: number; r: number } } = {},
  ): Sounding | null {
    const player = players[index]!
    const layer = s.synth.layers[index]!
    // Arpeggiated notes above the held keys keep the zone of the keyboard.
    const plan = keyPlan(s, 'synth', index, key)
    if (!plan.gain) return null
    while (player.voices.filter((v) => !v.released).length >= MAX_LAYER_VOICES) {
      const oldest = player.voices.find((v) => !v.released)!
      oldest.released = true
      oldest.voice.kill(time)
    }
    const mods = modulators(player, layer, s)
    const sounding: Sounding = { key, shape: voiceShape(layer), released: false, arp: extra.arp === true, voice: null as unknown as SynthVoice }
    sounding.voice = createSynthVoice({
      context,
      bank,
      destination: destinations[index]!,
      layer,
      note: plan.note,
      velocity,
      zone: plan.gain,
      time,
      performance: performanceOf(s),
      mod: mods,
      shape: extra.shape,
      onEnded: () => {
        player.voices = player.voices.filter((v) => v !== sounding)
        if (!player.voices.length) disposeMods(player)
      },
    })
    player.voices.push(sounding)
    return sounding
  }

  function releaseVoice(v: Sounding, time: number) {
    if (v.released) return
    v.released = true
    v.voice.release(time)
  }

  const releaseAll = (player: Player, time: number) => player.voices.forEach((v) => releaseVoice(v, time))

  /** The key a monophonic layer should be playing. */
  function pick(layer: SynthLayer, notes: readonly Held[]): Held | undefined {
    const priority = PRIORITIES[layer.voice.priority]
    if (priority === 'Low') return notes.reduce<Held | undefined>((a, n) => (!a || n.key < a.key ? n : a), undefined)
    if (priority === 'High') return notes.reduce<Held | undefined>((a, n) => (!a || n.key > a.key ? n : a), undefined)
    return notes[notes.length - 1]
  }

  /** Makes what sounds on a layer agree with the keys it has. */
  function reconcile(index: number, time: number, struck: number | null, s = state()) {
    const player = players[index]!
    const layer = s.synth.layers[index]!
    if (!s.synth.on || !layer.on) return
    const playable = player.notes.filter((n) => keyPlan(s, 'synth', index, n.key).gain > 0)

    if (layer.arp.run) {
      for (const v of player.voices) if (!v.arp) releaseVoice(v, time)
      if (!playable.length) {
        player.arp = { next: null, step: 0 }
        for (const v of player.voices) releaseVoice(v, time)
        return
      }
      if (player.arp.next === null) {
        const seconds = stepSeconds(layer.arp, s.clock.bpm)
        // Keyboard sync starts on the key; otherwise on the running clock grid.
        const start = time + GATHER
        const next = s.clock.keyboardSync ? start : Math.ceil(start / seconds - 1e-9) * seconds
        player.arp = { next, step: 0 }
      }
      return
    }
    player.arp = { next: null, step: 0 }

    if (VOICE_MODES[layer.voice.mode] === 'Poly') {
      for (const v of player.voices) {
        if (!v.released && !playable.some((n) => n.key === v.key)) releaseVoice(v, time)
      }
      if (struck !== null) {
        const note = playable.find((n) => n.key === struck)
        if (!note) return
        for (const v of player.voices) if (v.key === struck) releaseVoice(v, time)
        startVoice(index, note.key, note.velocity, time, s)
      }
      return
    }

    const target = pick(layer, playable)
    const live = player.voices.filter((v) => !v.released)
    const current = live.pop()
    for (const v of live) releaseVoice(v, time)
    if (!target) {
      if (current) releaseVoice(current, time)
      return
    }
    if (!current) {
      startVoice(index, target.key, target.velocity, time, s)
      return
    }
    const restruck = struck === target.key
    if (current.key === target.key && !restruck) return
    const plan = keyPlan(s, 'synth', index, target.key)
    const seconds = glideSeconds(layer.voice.glide, plan.note - current.voice.note)
    // Legato playing: Legato mode does not restart the envelopes.
    const retrigger = VOICE_MODES[layer.voice.mode] === 'Mono'
    current.key = target.key
    current.voice.setNote(plan.note, target.velocity, plan.gain, time, seconds, retrigger)
  }

  /* ---------------------------------------------------------------- keys */

  const physically = (key: number) => holders.has(key)
  const latched = (layer: SynthLayer, s: SoundState) => layer.arp.hold || pedalHolds(s)

  /** Drops notes nothing keeps any more. */
  function prune(time: number, s = state()) {
    players.forEach((player, index) => {
      if (latched(s.synth.layers[index]!, s)) return
      const kept = player.notes.filter((n) => physically(n.key))
      if (kept.length === player.notes.length) return
      player.notes = kept
      reconcile(index, time, null, s)
    })
  }

  function noteOn(source: string, key: number, velocity: number) {
    const fresh = holders.size === 0
    let held = holders.get(key)
    if (!held) holders.set(key, (held = new Set()))
    held.add(source)
    const s = state()
    const time = now()
    players.forEach((player, index) => {
      const layer = s.synth.layers[index]!
      // KB Hold: a new chord replaces the held one.
      if (layer.arp.hold && fresh && !pedalHolds(s)) player.notes = []
      player.notes = [...player.notes.filter((n) => n.key !== key), { key, velocity }]
      reconcile(index, time, key, s)
    })
  }

  function noteOff(source: string, key: number) {
    const held = holders.get(key)
    if (!held?.delete(source)) return
    if (held.size) return
    holders.delete(key)
    prune(now())
  }

  function setSustain(source: string, down: boolean) {
    if (down) pedals.add(source)
    else if (!pedals.delete(source)) return
    else prune(now())
  }

  function allNotesOff() {
    const time = now()
    holders.clear()
    pedals.clear()
    for (const player of players) {
      player.notes = []
      player.arp = { next: null, step: 0 }
      for (const v of player.voices) {
        v.released = true
        v.voice.kill(time)
      }
    }
  }

  /* ----------------------------------------------------------------- arp */

  function schedule(until = now() + LOOKAHEAD) {
    const s = state()
    players.forEach((player, index) => {
      const layer = s.synth.layers[index]!
      if (!layer.arp.run || !s.synth.on || !layer.on) return
      const seconds = stepSeconds(layer.arp, s.clock.bpm)
      // A stalled timer must not release a burst of late steps.
      if (player.arp.next !== null && player.arp.next < now() - 0.25) player.arp.next = now()
      while (player.arp.next !== null && player.arp.next < until) {
        const time = player.arp.next
        const playable = player.notes.filter((n) => keyPlan(s, 'synth', index, n.key).gain > 0)
        const gate = ARP_MODES[layer.arp.mode] === 'Gate'
        const keys = arpStep(layer.arp, playable.map((n) => n.key), player.arp.step)
        // Gate: the range knob sets how hard the gate opens and closes.
        const soft = 1 - layer.arp.range / 10
        const shape = gate ? { a: soft * 4, r: soft * 4 + 0.5 } : undefined
        for (const key of keys) {
          const velocity = (playable.find((n) => (key - n.key) % 12 === 0) ?? playable[0]!).velocity
          const v = startVoice(index, key, velocity, time, s, { arp: true, shape })
          if (!v) continue
          v.released = true
          v.voice.release(time + seconds * (gate ? 0.55 : 0.7))
        }
        if (keys.length) {
          log.push({ layer: index, time, step: player.arp.step, notes: keys })
          if (log.length > 256) log.shift()
        }
        player.arp.next = time + seconds
        player.arp.step += 1
      }
    })
  }

  /* -------------------------------------------------------------- follow */

  const programOf = (s: SoundState) => `${s.bank.liveMode}:${s.bank.liveSlot}:${s.bank.slot}`
  let seen = state()
  const unfollow = sound.subscribe(() => {
    const s = state()
    if (s === seen) return
    const before = seen
    seen = s
    const time = now()
    // A different program: what the old one was holding lets go.
    const changed = programOf(s) !== programOf(before) && s.mode.menu?.kind !== 'store'
    players.forEach((player, index) => {
      const layer = s.synth.layers[index]!
      const old = before.synth.layers[index]!
      if (!s.synth.on || !layer.on) {
        if (before.synth.on && old.on) {
          for (const v of player.voices) {
            v.released = true
            v.voice.kill(time)
          }
          player.arp = { next: null, step: 0 }
        }
        return
      }
      if (changed) {
        player.notes = player.notes.filter((n) => physically(n.key))
        releaseAll(player, time)
        player.arp = { next: null, step: 0 }
      }
      const mods = player.mods
      if (mods) {
        if (mods.wave !== layer.lfo.wave) {
          // New voices get the new shape.
          player.mods = null
        } else {
          const hz = lfoRate(layer, s.clock.bpm)
          if ('buffer' in mods.lfoSource) ramp(context, mods.lfoSource.playbackRate, (hz * 512) / (context.sampleRate || 44100))
          else ramp(context, mods.lfoSource.frequency, hz)
          ramp(context, mods.vibratoSource.frequency, layer.voice.vibratoRate)
        }
      }
      // Sounding voices follow the panel; a new waveform or filter rebuilds them.
      const shape = voiceShape(layer)
      for (const v of player.voices.slice()) {
        if (v.released) continue
        if (v.shape === shape && player.mods === mods) v.voice.update(layer, performanceOf(s), time)
        else {
          releaseVoice(v, time)
          const note = player.notes.find((n) => n.key === v.key)
          if (note) startVoice(index, note.key, note.velocity, time, s)
        }
      }
      const runChanged = layer.arp.run !== old.arp.run
      const holdOff = old.arp.hold && !layer.arp.hold
      if (holdOff && !pedalHolds(s)) player.notes = player.notes.filter((n) => physically(n.key))
      const rerouted =
        layer.voice.mode !== old.voice.mode ||
        layer.voice.priority !== old.voice.priority ||
        s.split !== before.split ||
        layer.zone !== old.zone
      if (runChanged || holdOff || rerouted) {
        if (!layer.arp.run) releaseAll(player, time)
        reconcile(index, time, null, s)
        if (!layer.arp.run && VOICE_MODES[layer.voice.mode] === 'Poly') {
          for (const note of player.notes) reconcile(index, time, note.key, s)
        }
      }
    })
    if (!pedalHolds(s) && pedalHolds(before)) prune(time, s)
  })

  return {
    noteOn,
    noteOff,
    setSustain,
    releaseSource(prefix) {
      for (const [key, held] of holders) for (const id of held) if (id.startsWith(prefix)) noteOff(id, key)
      for (const id of pedals) if (id.startsWith(prefix)) setSustain(id, false)
    },
    allNotesOff,
    schedule,
    liveVoices: () => players.reduce((n, p) => n + p.voices.length, 0),
    arpLog: () => log,
    dispose() {
      unfollow()
      allNotesOff()
      for (const player of players) {
        player.voices = []
        disposeMods(player)
      }
    },
  }
}
