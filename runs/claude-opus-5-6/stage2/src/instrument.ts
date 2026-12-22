import { PianoLibrary } from './audio/pianoLibrary'
import type { BankStatus } from './audio/sampleBank'
import { SoundEngine, type EngineStats } from './audio/soundEngine'
import type { Environment } from './environment'
import type { PanelStore } from './hardware/panelState'
import { attachComputerKeys } from './input/computerKeys'
import { MidiInputs, type MidiStatus } from './midi/midiInput'
import { LayeredNotes } from './notes/layeredNotes'
import type { ModelId } from './state/models'
import { LAYERS, selectedModel } from './state/sound'

/** Whether the browser is letting us make sound yet. */
export type OutputStatus = 'locked' | 'running' | 'unavailable'

export interface InstrumentStatus {
  /** Loading state of every piano model asked for so far. */
  banks: Readonly<Partial<Record<ModelId, BankStatus>>>
  midi: MidiStatus
  output: OutputStatus
}
export const NOT_LOADED: BankStatus = { kind: 'loading', loaded: 0, total: 0, playable: false }

export interface Instrument {
  readonly notes: LayeredNotes
  status(): InstrumentStatus
  subscribe(listener: () => void): () => void
  retrySamples(): void
  stats(): EngineStats
  dispose(): void
}

const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const

/** Wires inputs, notes, panel and sound engine together, and owns all of their cleanup. */
export function createInstrument(environment: Environment, panel: PanelStore): Instrument {
  const { window: win, document: doc } = environment
  const listeners = new Set<() => void>()
  let disposed = false
  let context: AudioContext | null = null
  let engine: SoundEngine | null = null
  let status: InstrumentStatus = { banks: {}, midi: { kind: 'requesting' }, output: 'locked' }
  const update = (change: Partial<InstrumentStatus>) => {
    if (disposed) return
    status = { ...status, ...change }
    for (const listener of listeners) listener()
  }

  const library = new PianoLibrary(environment, (id, bank) => {
    update({ banks: { ...status.banks, [id]: bank } })
    if (bank.kind !== 'loading') loadNext()
  })
  /** Sounding layers load at once; a layer that is off loads its sound afterwards, so switching it on is instant. */
  const loadNext = () => {
    const { piano } = panel.sound()
    const wanted = LAYERS.map((layer) => ({ id: selectedModel(panel.sound(), layer), on: piano.layers[layer].on }))
    for (const { id, on } of wanted) if (on) library.want(id)
    if (wanted.every(({ id, on }) => !on || library.status(id).kind !== 'loading')) for (const { id } of wanted) library.want(id)
  }

  const pedals = { A: false, B: false }
  /** Creates the audio context on first need and asks a suspended one to run. */
  const wake = () => {
    if (disposed || status.output === 'unavailable') return
    if (!context) {
      try { context = environment.createContext() } catch { context = null }
      if (!context) return update({ output: 'unavailable' })
      engine = new SoundEngine(context, library, { state: panel.sound() })
      for (const layer of LAYERS) if (pedals[layer]) engine.setPedal(layer, true)
      context.onstatechange = () => update({ output: context?.state === 'running' ? 'running' : 'locked' })
    }
    if (context.state === 'running') return status.output === 'running' ? undefined : update({ output: 'running' })
    context.resume().catch(() => undefined)
  }

  const notes = new LayeredNotes({
    player: (layer) => ({
      start(midi, velocity, onEnded) {
        wake()
        return engine?.player(layer).start(midi, velocity, onEnded) ?? null
      },
    }),
    setPedal(layer, down) {
      pedals[layer] = down
      engine?.setPedal(layer, down)
    },
  }, panel.sound())

  const midi = new MidiInputs(environment.requestMidi, {
    noteOn: (source, note, velocity) => notes.noteOn(source, note, velocity),
    noteOff: (source, note) => notes.noteOff(source, note),
    sustain: (source, down) => notes.setSustain(source, down),
    allNotesOff: (source) => notes.releaseSource(source),
    bend: (value) => panel.set('performance.pitch-stick', value * 10),
  }, (next) => update({ midi: next }))

  const detachKeys = attachComputerKeys(win, {
    noteOn: (source, note, velocity) => notes.noteOn(source, note, velocity),
    noteOff: (source, note) => notes.noteOff(source, note),
    sustain: (source, down) => notes.setSustain(source, down),
  })

  let retriedMidi = false
  const onGesture = () => {
    wake()
    // Some browsers refuse MIDI outside a gesture; ask once more on the first one.
    if (status.midi.kind === 'denied' && !retriedMidi) {
      retriedMidi = true
      void midi.start()
    }
  }
  const silence = () => notes.allNotesOff()
  const onVisibility = () => { if (doc.hidden) silence() }

  for (const type of GESTURES) win.addEventListener(type, onGesture, { capture: true, passive: true })
  win.addEventListener('blur', silence)
  win.addEventListener('pagehide', silence)
  doc.addEventListener('visibilitychange', onVisibility)
  const unfollow = panel.subscribe(() => {
    const sound = panel.sound()
    if (sound === playing) return
    playing = sound
    loadNext()
    notes.apply(sound)
    engine?.apply(sound)
  })
  let playing = panel.sound()
  loadNext()
  void midi.start()

  return {
    notes,
    status: () => status,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    retrySamples() { for (const layer of LAYERS) library.retry(selectedModel(panel.sound(), layer)) },
    stats: () => engine?.stats() ?? { liveVoices: 0, lastSource: null },
    dispose() {
      if (disposed) return
      for (const type of GESTURES) win.removeEventListener(type, onGesture, { capture: true })
      win.removeEventListener('blur', silence)
      win.removeEventListener('pagehide', silence)
      doc.removeEventListener('visibilitychange', onVisibility)
      unfollow()
      detachKeys()
      midi.dispose()
      notes.allNotesOff()
      library.dispose()
      engine?.dispose()
      disposed = true
      listeners.clear()
      if (context) {
        context.onstatechange = null
        void context.close().catch(() => undefined)
      }
    },
  }
}
