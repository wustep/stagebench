import { LAYERS, layerSounds, type LayerId, type SoundState } from '../state/sound'
import { NoteLifecycle, type LifecycleSnapshot, type VoicePlayer } from './lifecycle'

export interface LayerPlayers {
  player(layer: LayerId): VoicePlayer
  setPedal(layer: LayerId, down: boolean): void
}

/**
 * The entry point for every note and pedal. Which keys and pedals are down is tracked once, for the panel;
 * each layer then owns its voices through a lifecycle of its own, so a layer can be switched, re-octaved or
 * taken off the pedal without disturbing the other. A key let go always reaches both layers, whatever has
 * been switched since it was struck.
 */
export class LayeredNotes {
  private readonly keys = new NoteLifecycle({ start: () => null })
  private readonly layers: Record<LayerId, NoteLifecycle>
  private readonly pedalDown: Record<LayerId, boolean> = { A: false, B: false }
  private readonly listeners = new Set<() => void>()
  private current: LifecycleSnapshot = this.keys.snapshot()

  constructor(private readonly players: LayerPlayers, private state: SoundState, voicesPerLayer = 48) {
    this.layers = Object.fromEntries(LAYERS.map((id) => [id, new NoteLifecycle(players.player(id), voicesPerLayer)])) as Record<LayerId, NoteLifecycle>
    for (const part of [this.keys, ...Object.values(this.layers)]) part.subscribe(() => this.publish())
  }

  noteOn(source: string, midi: number, velocity: number) {
    this.keys.noteOn(source, midi, velocity)
    if (velocity <= 0) return this.noteOff(source, midi)
    for (const id of LAYERS) if (layerSounds(this.state, id)) this.layers[id].noteOn(source, midi, velocity)
  }
  noteOff(source: string, midi: number) {
    this.keys.noteOff(source, midi)
    for (const id of LAYERS) this.layers[id].noteOff(source, midi)
  }
  setSustain(source: string, down: boolean) {
    this.keys.setSustain(source, down)
    this.routePedal()
  }
  releaseSource(prefix: string) {
    this.keys.releaseSource(prefix)
    for (const id of LAYERS) this.layers[id].releaseSource(prefix)
    this.routePedal()
  }
  allNotesOff() {
    this.keys.allNotesOff()
    for (const id of LAYERS) this.layers[id].allNotesOff()
    this.routePedal()
  }

  /** Follows the panel: a layer that is switched off lets its notes go, and SUSTPED connects the pedal. */
  apply(state: SoundState) {
    const before = this.state
    this.state = state
    for (const id of LAYERS) if (layerSounds(before, id) && !layerSounds(state, id)) this.layers[id].releaseAll()
    this.routePedal()
  }

  snapshot = () => this.current
  /** Voices each layer owns. */
  owned(id: LayerId) { return this.layers[id].snapshot().voices }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private routePedal() {
    const down = this.keys.snapshot().sustain && this.state.piano.sustPed
    for (const id of LAYERS) {
      if (down === this.pedalDown[id]) continue
      this.pedalDown[id] = down
      this.players.setPedal(id, down)
      this.layers[id].setSustain('pedal', down)
    }
  }
  private publish() {
    const { held, sustain } = this.keys.snapshot()
    const voices = LAYERS.reduce((sum, id) => sum + this.layers[id].snapshot().voices, 0)
    if (held === this.current.held && sustain === this.current.sustain && voices === this.current.voices) return
    this.current = { held, sustain, voices }
    for (const listener of this.listeners) listener()
  }
}
