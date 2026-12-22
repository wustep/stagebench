import type { VoicePlayer } from '../notes/lifecycle'
import { initialSound } from '../state/initial'
import { PARTS, partById, partSounds, type PartId } from '../state/keyboard'
import { morphed } from '../state/morph'
import type { SoundState } from '../state/sound'
import type { SynthLayerId } from '../state/synth'
import { fader, type LayerBus } from './bus'
import { Rotary } from './effects/rotary'
import { Kit, connect, curve, glide, type Clock } from './graph'
import { OrganSection } from './organBus'
import { PianoBus } from './pianoBus'
import type { LoadedSample } from './sampleBank'
import type { SoundId } from './sampleSets'
import { SynthBus } from './synthBus'
import { SynthTables } from './synthVoice'
import { TempoClock } from './tempo'
import type { VoiceSource } from './voice'

export interface EngineStats {
  /** Voices whose audio nodes are still connected, including fading ones. */
  liveVoices: number
  lastSource: VoiceSource | null
}
export interface SampleSource { pick(id: SoundId, midi: number, velocity: number): LoadedSample | null }

const MASTER_GAIN = 0.75
const HEADROOM = 4
const KNEE = 0.8
/** Exactly linear up to the knee, then bends towards (never past) full scale. */
export const softClip = (x: number) => {
  const level = Math.abs(x)
  return level <= KNEE ? x : Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh((level - KNEE) / (1 - KNEE)) * 0.98)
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

/** How far ahead arpeggios and gates are scheduled, in seconds. */
export const LOOKAHEAD = 0.1

/**
 * The whole sound path on one Web Audio context: a bus with its own effect chain for every layer, the shared
 * rotary, and one master gain and limiter in front of the single destination. The two piano layers always
 * exist; organ and synth are built the first time they are switched on.
 */
export class SoundEngine {
  private readonly master: Kit
  private readonly volume: GainNode
  private readonly rotary: Rotary
  private readonly buses = new Map<PartId, LayerBus>()
  private organ: OrganSection | null = null
  private readonly tables: SynthTables
  /** The Master Clock. Its beats start over when the player asks for that, never by themselves. */
  private readonly tempo: TempoClock
  private raw: SoundState
  /** The state with all morphs applied: what is heard. */
  private state: SoundState
  private lastPart: PartId = 'A'
  private readonly clock: Clock

  constructor(private readonly context: BaseAudioContext, private readonly source: SampleSource, { clock = liveClock(context), destination = context.destination, state = initialSound() }: EngineOptions = {}) {
    this.raw = state
    this.state = morphed(state)
    this.clock = clock
    const master = this.master = new Kit(context, clock)
    this.volume = master.gain(MASTER_GAIN * fader(state.master))
    const limiter = master.shaper(curve('limiter', (x) => softClip(x * HEADROOM), 8193))
    connect(this.volume, master.gain(1 / HEADROOM), limiter, destination)
    this.rotary = new Rotary(context, clock, this.state.rotary)
    this.tables = new SynthTables(context)
    this.tempo = new TempoClock(state.clock, clock.now())
    this.bus('A')
    this.bus('B')
    this.prepare()
  }

  /** The bus of a layer, built when it is first needed. */
  private bus(id: PartId): LayerBus {
    let bus = this.buses.get(id)
    if (bus) return bus
    const { context, clock, source, rotary, volume, state } = this
    const { section, layer } = partById(id)
    if (section === 'piano') bus = new PianoBus(context, clock, source, rotary, volume, layer, state)
    else if (section === 'synth') bus = new SynthBus(context, clock, this.tempo, this.tables, rotary, volume, layer as SynthLayerId, state)
    else {
      this.organ ??= new OrganSection(context, clock, source, rotary, volume, state)
      bus = this.organ.manuals[layer as 'A' | 'B']
    }
    this.buses.set(id, bus)
    return bus
  }
  private prepare() { for (const part of PARTS) if (partSounds(this.state, part)) this.bus(part.id) }

  /** Follows the canonical state. Anything unchanged is left alone. */
  apply(raw: SoundState) {
    const before = this.state
    const state = morphed(raw)
    const at = this.clock.now()
    if (state.master !== before.master) glide(this.volume.gain, MASTER_GAIN * fader(state.master), at)
    if (state.rotary !== before.rotary) this.rotary.apply(state.rotary)
    if (state.clock !== before.clock) this.tempo.setTempo(state.clock, at)
    this.raw = raw
    this.state = state
    this.organ?.apply(state)
    for (const [id, bus] of this.buses) if (partById(id).section !== 'organ') bus.apply(state)
    this.prepare()
    if (this.stepping) this.pump()
  }
  /** The canonical state this was last given, before morphs. */
  get following() { return this.raw }

  /** Where one layer's note lifecycle gets its voices. */
  player(id: PartId): VoicePlayer {
    return { start: (midi, velocity, onEnded, gain = 1) => {
      this.lastPart = id
      const voice = this.bus(id).start(midi, velocity, onEnded, gain)
      if (this.stepping) this.pump(this.clock.now() + LOOKAHEAD)
      return voice
    } }
  }
  setPedal(id: PartId, down: boolean) { this.buses.get(id)?.setPedal(down) }

  /** A key was struck after all were up. Restarts the Master Clock if the program, or an arpeggio on it, wants that. */
  freshStart() {
    const { clockSync, synth } = this.state
    const byArpeggio = PARTS.some((part) => part.section === 'synth' && partSounds(this.state, part) && synth.layers[part.layer].arp.run && synth.layers[part.layer].arp.sync && synth.layers[part.layer].arp.kbSync)
    if (!clockSync && !byArpeggio) return
    this.tempo.restart(this.clock.now())
    for (const bus of this.buses.values()) if (bus instanceof SynthBus) bus.clockRestarted()
  }

  /** Whether an arpeggio or gate is running, so that `pump` has to be called every few milliseconds. */
  get stepping() { return [...this.buses.values()].some((bus) => bus instanceof SynthBus && bus.stepping) }
  /** Schedules every arpeggio and gate step up to `until`. */
  pump(until = this.clock.now() + LOOKAHEAD) { for (const bus of this.buses.values()) if (bus instanceof SynthBus && bus.stepping) bus.pump(until) }

  stats(): EngineStats {
    return { liveVoices: [...this.buses.values()].reduce((sum, bus) => sum + bus.voices, 0), lastSource: this.buses.get(this.lastPart)?.lastSource ?? null }
  }
  /** Voices and processors of every layer built so far, for checking ownership and cleanup. */
  audit(): Record<PartId, { voices: number; processors: number }> {
    return Object.fromEntries(PARTS.filter(({ id }) => this.buses.has(id)).map(({ id, section }) => [id, {
      voices: this.buses.get(id)?.voices ?? 0, processors: section === 'organ' ? this.organ?.processors ?? 0 : this.buses.get(id)?.processors ?? 0,
    }])) as Record<PartId, { voices: number; processors: number }>
  }

  dispose() {
    this.organ?.dispose()
    for (const [id, bus] of this.buses) if (partById(id).section !== 'organ') bus.dispose()
    this.master.dispose()
  }
}
