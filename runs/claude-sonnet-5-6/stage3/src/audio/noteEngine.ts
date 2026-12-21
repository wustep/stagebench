/**
 * The one note lifecycle. Every input (pointer, computer keyboard, MIDI,
 * focused key) reports note on/off and pedal state here, tagged with a source
 * id such as `pointer:4` or `midi:<input>:<channel>`.
 */
import type { Voice, VoiceSource } from './types'

export const MAX_VOICES = 40
export const UI_PEDAL = 'ui'

export type VoiceState = 'held' | 'sustained' | 'releasing'

interface ActiveVoice {
  serial: number
  note: number
  state: VoiceState
  voice: Voice
}

export interface EngineSnapshot {
  /** Notes some input is physically holding. */
  held: ReadonlySet<number>
  sustain: boolean
  /** The on-screen pedal button is one of the sources holding it. */
  uiPedal: boolean
  voices: number
}

export class NoteEngine {
  private voices: ActiveVoice[] = []
  private readonly holders = new Map<number, Set<string>>()
  private readonly pedals = new Set<string>()
  private readonly listeners = new Set<() => void>()
  private serial = 0
  /** Whether the pedal reaches the sound (SUSTPED). */
  private routed = true
  private state: EngineSnapshot = { held: new Set(), sustain: false, uiPedal: false, voices: 0 }
  private readonly source: VoiceSource
  readonly maxVoices: number

  constructor(source: VoiceSource, maxVoices = MAX_VOICES) {
    this.source = source
    this.maxVoices = maxVoices
  }

  noteOn(sourceId: string, note: number, velocity: number): void {
    if (!Number.isInteger(note) || note < 0 || note > 127) return
    if (velocity <= 0) return this.noteOff(sourceId, note)
    let holders = this.holders.get(note)
    if (!holders) this.holders.set(note, (holders = new Set()))
    holders.add(sourceId)

    // A restrike damps the previous sounding of the same string.
    const now = this.source.now()
    for (const active of this.voices) {
      if (active.note === note && active.state !== 'releasing') this.releaseVoice(active, now)
    }
    while (this.voices.length >= this.maxVoices) this.steal(now)

    const serial = ++this.serial
    const voice = this.source.start(note, Math.min(127, Math.round(velocity)), () => this.retire(serial), this.dampersUp())
    if (voice) this.voices.push({ serial, note, state: 'held', voice })
    this.publish()
  }

  noteOff(sourceId: string, note: number): void {
    const holders = this.holders.get(note)
    if (!holders?.delete(sourceId)) return
    if (holders.size === 0) {
      this.holders.delete(note)
      const now = this.source.now()
      for (const active of this.voices) {
        if (active.note !== note || active.state !== 'held') continue
        if (this.dampersUp()) active.state = 'sustained'
        else this.releaseVoice(active, now)
      }
    }
    this.publish()
  }

  setSustain(sourceId: string, down: boolean): void {
    if (down) this.pedals.add(sourceId)
    else if (!this.pedals.delete(sourceId)) return
    this.damp()
    this.publish()
  }

  /** SUSTPED off: the pedal is still seen, but no longer holds any note. */
  setSustainRouted(routed: boolean): void {
    if (this.routed === routed) return
    this.routed = routed
    this.damp()
    this.publish()
  }

  private dampersUp() {
    return this.routed && this.pedals.size > 0
  }

  private damp() {
    if (this.dampersUp()) return
    const now = this.source.now()
    for (const active of this.voices) if (active.state === 'sustained') this.releaseVoice(active, now)
  }

  /** Lets go of everything an input owns, e.g. a MIDI port that disappeared. */
  releaseSource(prefix: string): void {
    for (const [note, holders] of this.holders) {
      for (const id of holders) if (id.startsWith(prefix)) this.noteOff(id, note)
    }
    for (const id of this.pedals) if (id.startsWith(prefix)) this.setSustain(id, false)
  }

  /** Panic: forget every key and pedal and silence every owned voice. */
  allNotesOff(): void {
    const now = this.source.now()
    for (const active of this.voices) active.voice.kill(now)
    this.voices = []
    this.holders.clear()
    this.pedals.clear()
    this.publish()
  }

  voiceStates(): { note: number; state: VoiceState }[] {
    return this.voices.map(({ note, state }) => ({ note, state }))
  }

  snapshot = (): EngineSnapshot => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private releaseVoice(active: ActiveVoice, time: number) {
    active.state = 'releasing'
    active.voice.release(time)
  }

  /** Deterministic: oldest releasing, else oldest sustained, else oldest held. */
  private steal(time: number) {
    const oldest = (state: VoiceState) => this.voices.findIndex((v) => v.state === state)
    let index = oldest('releasing')
    if (index < 0) index = oldest('sustained')
    if (index < 0) index = 0
    const [victim] = this.voices.splice(index, 1)
    victim?.voice.kill(time)
  }

  private retire(serial: number) {
    const before = this.voices.length
    this.voices = this.voices.filter((v) => v.serial !== serial)
    if (this.voices.length !== before) this.publish()
  }

  private publish() {
    this.state = {
      held: new Set(this.holders.keys()),
      sustain: this.pedals.size > 0,
      uiPedal: this.pedals.has(UI_PEDAL),
      voices: this.voices.length,
    }
    for (const listener of this.listeners) listener()
  }
}
