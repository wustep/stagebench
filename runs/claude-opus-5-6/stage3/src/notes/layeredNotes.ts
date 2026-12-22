import { PARTS, PART_IDS, partById, partSounds, playable, zoneGain, type PartId } from '../state/keyboard'
import type { SoundState } from '../state/sound'
import { NoteLifecycle, type LifecycleSnapshot, type VoicePlayer } from './lifecycle'

export interface LayerPlayers {
  player(part: PartId): VoicePlayer
  setPedal(part: PartId, down: boolean): void
  /** A key is about to be struck after all of them were up. */
  freshStart?(): void
}

/**
 * The entry point for every note and pedal. Which keys and pedals are down is tracked once, for the panel;
 * each layer of every section then owns its voices through a lifecycle of its own, so a layer can be
 * switched, re-zoned, re-octaved or taken off the pedal without disturbing the others. A key let go always
 * reaches every layer, whatever has been switched since it was struck.
 */
export class LayeredNotes {
  private readonly keys = new NoteLifecycle({ start: () => null })
  private readonly layers: Record<PartId, NoteLifecycle>
  private readonly pedalDown = Object.fromEntries(PART_IDS.map((id) => [id, false])) as Record<PartId, boolean>
  private holding = false
  private readonly listeners = new Set<() => void>()
  private current: LifecycleSnapshot = this.keys.snapshot()

  constructor(private readonly players: LayerPlayers, private state: SoundState, voicesPerLayer = 48) {
    this.layers = Object.fromEntries(PART_IDS.map((id) => [id, new NoteLifecycle(players.player(id), voicesPerLayer)])) as Record<PartId, NoteLifecycle>
    for (const part of [this.keys, ...Object.values(this.layers)]) part.subscribe(() => this.publish())
    this.routeHold()
  }

  noteOn(source: string, midi: number, velocity: number) {
    if (velocity <= 0) return this.noteOff(source, midi)
    const fresh = this.keys.snapshot().held.size === 0
    this.keys.noteOn(source, midi, velocity)
    if (fresh) this.players.freshStart?.()
    for (const part of PARTS) {
      if (!partSounds(this.state, part)) continue
      const gain = zoneGain(this.state.split, playable(this.state, part).zones, midi)
      if (gain === 0) continue
      // A new chord replaces what KB Hold kept of the last one.
      if (this.holding && part.section === 'synth' && this.layers[part.id].snapshot().held.size === 0) this.layers[part.id].releaseLatched()
      this.layers[part.id].noteOn(source, midi, velocity, gain)
    }
  }
  noteOff(source: string, midi: number) {
    this.keys.noteOff(source, midi)
    for (const id of PART_IDS) this.layers[id].noteOff(source, midi)
  }
  setSustain(source: string, down: boolean) {
    this.keys.setSustain(source, down)
    this.routePedal()
  }
  releaseSource(prefix: string) {
    this.keys.releaseSource(prefix)
    for (const id of PART_IDS) this.layers[id].releaseSource(prefix)
    this.routePedal()
  }
  allNotesOff() {
    this.keys.allNotesOff()
    for (const id of PART_IDS) this.layers[id].allNotesOff()
    // That forgot the holds as well as the notes.
    this.holding = false
    this.routePedal()
    this.routeHold()
  }

  /** Follows the panel: a layer that is switched off lets its notes go, and SUSTPED connects the pedal. */
  apply(state: SoundState) {
    const before = this.state
    this.state = state
    if (state.panics !== before.panics) this.allNotesOff()
    for (const part of PARTS) if (partSounds(before, part) && !partSounds(state, part)) this.layers[part.id].releaseAll()
    this.routePedal()
    this.routeHold()
  }

  snapshot = () => this.current
  /** Voices each layer owns. */
  owned(id: PartId) { return this.layers[id].snapshot().voices }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private routePedal() {
    const { sustain } = this.keys.snapshot()
    for (const id of PART_IDS) {
      const down = sustain && this.state[partById(id).section].sustPed
      if (down === this.pedalDown[id]) continue
      this.pedalDown[id] = down
      this.players.setPedal(id, down)
      this.layers[id].setSustain('pedal', down)
    }
  }
  /** KB Hold keeps the synth's notes until the next ones, as a pedal of its own. */
  private routeHold() {
    if (this.state.synth.kbHold === this.holding) return
    this.holding = this.state.synth.kbHold
    for (const { id, section } of PARTS) if (section === 'synth') this.layers[id].setSustain('hold', this.holding)
  }
  private publish() {
    const { held, sustain } = this.keys.snapshot()
    const voices = PART_IDS.reduce((sum, id) => sum + this.layers[id].snapshot().voices, 0)
    if (held === this.current.held && sustain === this.current.sustain && voices === this.current.voices) return
    this.current = { held, sustain, voices }
    for (const listener of this.listeners) listener()
  }
}
