/**
 * The note lifecycle. Pointer, touch, computer keyboard and MIDI all end up here, so voice ownership,
 * sustain and stealing behave the same whatever played the note. Each layer has one of its own;
 * see `layeredNotes.ts`.
 *
 * It knows nothing about Web Audio: it asks a `VoicePlayer` for voices and tells them when to stop.
 */
export type StopMode =
  /** Normal damper release. */
  | 'release'
  /** The same string was struck again: get out of the way quickly. */
  | 'retrigger'
  /** Polyphony limit or an all-notes-off: silence at once, without a click. */
  | 'cut'

export interface Voice { stop(mode: StopMode): void }

export interface VoicePlayer {
  /** Returns null when no sound can be made; key and sustain state are tracked regardless. */
  start(midi: number, velocity: number, onEnded: () => void, gain?: number): Voice | null
}

type Phase = 'held' | 'sustained' | 'released'
interface ActiveVoice { id: number; midi: number; phase: Phase; voice: Voice }

export interface LifecycleSnapshot {
  /** Notes with at least one finger, key or MIDI note on them. */
  held: ReadonlySet<number>
  sustain: boolean
  voices: number
}

const STEAL_ORDER: Record<Phase, number> = { released: 0, sustained: 1, held: 2 }

export class NoteLifecycle {
  private nextId = 1
  private active: ActiveVoice[] = []
  private readonly holders = new Map<number, Set<string>>()
  private readonly pedals = new Set<string>()
  private readonly listeners = new Set<() => void>()
  private current: LifecycleSnapshot = { held: new Set(), sustain: false, voices: 0 }

  constructor(private readonly player: VoicePlayer, readonly maxVoices = 64) {}

  /**
   * @param source who is holding the note, e.g. `pointer:3` or `midi:<port>:0`. A note sounds until
   * its last holder lets go. Prefixes group sources for {@link releaseSource}.
   * @param gain share of the level, below 1 inside a split crossfade
   */
  noteOn(source: string, midi: number, velocity: number, gain = 1) {
    if (velocity <= 0) return this.noteOff(source, midi)
    const holders = this.holders.get(midi) ?? new Set()
    holders.add(source)
    this.holders.set(midi, holders)
    for (const voice of this.active) {
      if (voice.midi === midi && voice.phase !== 'released') this.stop(voice, 'retrigger')
    }
    while (this.active.length >= this.maxVoices) this.steal()

    const id = this.nextId++
    const voice = this.player.start(midi, Math.min(127, Math.round(velocity)), () => {
      this.active = this.active.filter((candidate) => candidate.id !== id)
      this.publish()
    }, gain)
    if (voice) this.active.push({ id, midi, phase: 'held', voice })
    this.publish()
  }

  noteOff(source: string, midi: number) {
    const holders = this.holders.get(midi)
    if (!holders?.delete(source)) return
    if (holders.size === 0) {
      this.holders.delete(midi)
      for (const voice of this.active) {
        if (voice.midi !== midi || voice.phase !== 'held') continue
        if (this.pedals.size > 0) voice.phase = 'sustained'
        else this.stop(voice, 'release')
      }
    }
    this.publish()
  }

  setSustain(source: string, down: boolean) {
    if (down) this.pedals.add(source)
    else if (!this.pedals.delete(source)) return
    if (this.pedals.size === 0) this.releaseSustained()
    this.publish()
  }

  /** Lets go of every note and pedal held by one source or by any source beginning with `prefix`. */
  releaseSource(prefix: string) {
    for (const [midi, holders] of this.holders) {
      for (const source of holders) if (source.startsWith(prefix)) this.noteOff(source, midi)
    }
    for (const pedal of this.pedals) if (pedal.startsWith(prefix)) this.setSustain(pedal, false)
  }

  /** Lets every sounding note go as if its key had come up, pedal or not. Keys and pedals stay as they are. */
  releaseAll() {
    for (const voice of this.active) if (voice.phase !== 'released') this.stop(voice, 'release')
    this.publish()
  }

  /** Lets go of notes that only a pedal still holds, so that new ones can take their place. */
  releaseLatched() {
    this.releaseSustained()
    this.publish()
  }

  /** Stops every voice this lifecycle owns and forgets every held key and pedal. */
  allNotesOff() {
    this.holders.clear()
    this.pedals.clear()
    const voices = this.active
    this.active = []
    for (const { voice } of voices) voice.stop('cut')
    this.publish()
  }

  snapshot = () => this.current
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private stop(voice: ActiveVoice, mode: StopMode) {
    voice.phase = 'released'
    voice.voice.stop(mode)
  }
  private releaseSustained() {
    for (const voice of this.active) if (voice.phase === 'sustained') this.stop(voice, 'release')
  }
  /** Deterministic: releasing voices go first, then pedal-held, then key-held; oldest within each. */
  private steal() {
    const victim = this.active.reduce((best, voice) =>
      STEAL_ORDER[voice.phase] < STEAL_ORDER[best.phase] || (voice.phase === best.phase && voice.id < best.id) ? voice : best)
    this.active = this.active.filter((voice) => voice !== victim)
    victim.voice.stop('cut')
  }
  private publish() {
    const held = new Set(this.holders.keys())
    const same = held.size === this.current.held.size && [...held].every((midi) => this.current.held.has(midi))
    const next = { held: same ? this.current.held : held, sustain: this.pedals.size > 0, voices: this.active.length }
    if (same && next.sustain === this.current.sustain && next.voices === this.current.voices) return
    this.current = next
    for (const listener of this.listeners) listener()
  }
}
