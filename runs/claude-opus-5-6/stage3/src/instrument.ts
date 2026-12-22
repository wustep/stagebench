import { PianoLibrary } from './audio/pianoLibrary'
import type { BankStatus } from './audio/sampleBank'
import { SoundEngine, type EngineStats } from './audio/soundEngine'
import type { Environment } from './environment'
import type { PanelStore } from './hardware/panelState'
import { attachComputerKeys } from './input/computerKeys'
import { MidiInputs, type MidiStatus } from './midi/midiInput'
import { LayeredNotes } from './notes/layeredNotes'
import type { SoundId } from './audio/sampleSets'
import type { PartId } from './state/keyboard'
import type { OrganModel } from './state/organ'
import { LAYERS, selectedModel, type SoundState } from './state/sound'

/** Whether the browser is letting us make sound yet. */
export type OutputStatus = 'locked' | 'running' | 'unavailable'

export interface InstrumentStatus {
  /** Loading state of every piano model and pipe rank asked for so far. */
  banks: Readonly<Partial<Record<SoundId, BankStatus>>>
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

/** The recorded ranks an organ model plays, if it plays any. */
export const pipeOf = (model: OrganModel): SoundId | null => (model === 'Pipe 1' ? 'pipe-flute' : model === 'Pipe 2' ? 'pipe-principal' : null)
/** Every recording or computed sound the panel asks for, and whether it is needed now. */
function wantedSounds({ piano, organ }: SoundState): Array<{ id: SoundId; on: boolean }> {
  const pianos = LAYERS.map((layer) => ({ id: selectedModel({ piano }, layer) as SoundId, on: piano.on && piano.layers[layer].on }))
  const pipes = (organ.on ? LAYERS : []).flatMap((layer) => {
    const id = organ.layers[layer].on ? pipeOf(organ.layers[layer].model) : null
    return id ? [{ id, on: true }] : []
  })
  return [...pipes, ...pianos]
}

/** How often arpeggios and gates are scheduled ahead, in milliseconds. */
const PUMP_MS = 25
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
  /** Sounding layers load at once; a piano layer that is off loads its sound afterwards, so switching it on is instant. */
  const loadNext = () => {
    const wanted = wantedSounds(panel.sound())
    for (const { id, on } of wanted) if (on) library.want(id)
    if (wanted.every(({ id, on }) => !on || library.status(id).kind !== 'loading')) for (const { id } of wanted) library.want(id)
  }

  const pedals = new Set<PartId>()
  /** Creates the audio context on first need and asks a suspended one to run. */
  const wake = () => {
    if (disposed || status.output === 'unavailable') return
    if (!context) {
      try { context = environment.createContext() } catch { context = null }
      if (!context) return update({ output: 'unavailable' })
      engine = new SoundEngine(context, library, { state: panel.sound() })
      for (const part of pedals) engine.setPedal(part, true)
      context.onstatechange = () => update({ output: context?.state === 'running' ? 'running' : 'locked' })
    }
    if (context.state === 'running') return status.output === 'running' ? undefined : update({ output: 'running' })
    context.resume().catch(() => undefined)
  }

  /** Runs only while an arpeggio or a gate does. */
  let pumping: ReturnType<typeof setInterval> | null = null
  const rest = () => { if (pumping) clearInterval(pumping); pumping = null }
  const keepStepping = () => {
    if (pumping || !engine?.stepping) return
    pumping = setInterval(() => { if (engine?.stepping) engine.pump(); else rest() }, PUMP_MS)
  }

  const notes = new LayeredNotes({
    player: (part) => ({
      start(midi, velocity, onEnded, gain) {
        wake()
        const voice = engine?.player(part).start(midi, velocity, onEnded, gain) ?? null
        keepStepping()
        return voice
      },
    }),
    setPedal(part, down) {
      if (down) pedals.add(part)
      else pedals.delete(part)
      engine?.setPedal(part, down)
    },
    freshStart() {
      wake()
      engine?.freshStart()
    },
  }, panel.sound())

  const midi = new MidiInputs(environment.requestMidi, {
    noteOn: (source, note, velocity) => notes.noteOn(source, note, velocity),
    noteOff: (source, note) => notes.noteOff(source, note),
    sustain: (source, down) => notes.setSustain(source, down),
    allNotesOff: (source) => notes.releaseSource(source),
    bend: (value) => panel.set('performance.pitch-stick', value * 10),
    wheel: (value) => panel.set('performance.mod-wheel', value * 10),
    pedal: (value) => panel.change((sound) => ({ ...sound, pedal: value * 10 })),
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
    keepStepping()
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
    retrySamples() { for (const { id } of wantedSounds(panel.sound())) library.retry(id) },
    stats: () => engine?.stats() ?? { liveVoices: 0, lastSource: null },
    dispose() {
      if (disposed) return
      for (const type of GESTURES) win.removeEventListener(type, onGesture, { capture: true })
      win.removeEventListener('blur', silence)
      win.removeEventListener('pagehide', silence)
      doc.removeEventListener('visibilitychange', onVisibility)
      unfollow()
      detachKeys()
      rest()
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
