import { PianoEngine, type EngineStats } from './audio/pianoEngine'
import { SampleBank, type BankStatus } from './audio/sampleBank'
import type { Environment } from './environment'
import { attachComputerKeys } from './input/computerKeys'
import { MidiInputs, type MidiStatus } from './midi/midiInput'
import { NoteLifecycle } from './notes/lifecycle'

/** Whether the browser is letting us make sound yet. */
export type OutputStatus = 'locked' | 'running' | 'unavailable'

export interface InstrumentStatus { bank: BankStatus; midi: MidiStatus; output: OutputStatus }

export interface Instrument {
  readonly notes: NoteLifecycle
  status(): InstrumentStatus
  subscribe(listener: () => void): () => void
  retrySamples(): void
  stats(): EngineStats
  dispose(): void
}

const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const

/** Wires inputs, note lifecycle and piano voice together, and owns all of their cleanup. */
export function createInstrument(environment: Environment): Instrument {
  const { window: win, document: doc } = environment
  const listeners = new Set<() => void>()
  let disposed = false
  let context: AudioContext | null = null
  let engine: PianoEngine | null = null
  let status: InstrumentStatus = {
    bank: { kind: 'loading', loaded: 0, total: 0, playable: false }, midi: { kind: 'requesting' }, output: 'locked',
  }
  const update = (change: Partial<InstrumentStatus>) => {
    if (disposed) return
    status = { ...status, ...change }
    for (const listener of listeners) listener()
  }

  const bank = new SampleBank(environment, (next) => update({ bank: next }))

  /** Creates the audio context on first need and asks a suspended one to run. */
  const wake = () => {
    if (disposed || status.output === 'unavailable') return
    if (!context) {
      try { context = environment.createContext() } catch { context = null }
      if (!context) return update({ output: 'unavailable' })
      engine = new PianoEngine(context, bank)
      context.onstatechange = () => update({ output: context?.state === 'running' ? 'running' : 'locked' })
    }
    if (context.state === 'running') return status.output === 'running' ? undefined : update({ output: 'running' })
    context.resume().catch(() => undefined)
  }

  const notes = new NoteLifecycle({
    start(midi, velocity, onEnded) {
      wake()
      return engine?.start(midi, velocity, onEnded) ?? null
    },
  })

  const midi = new MidiInputs(environment.requestMidi, {
    noteOn: (source, note, velocity) => notes.noteOn(source, note, velocity),
    noteOff: (source, note) => notes.noteOff(source, note),
    sustain: (source, down) => notes.setSustain(source, down),
    allNotesOff: (source) => notes.releaseSource(source),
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
  void bank.load()
  void midi.start()

  return {
    notes,
    status: () => status,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    retrySamples: () => void bank.load(),
    stats: () => engine?.stats() ?? { liveVoices: 0, lastSource: null },
    dispose() {
      if (disposed) return
      for (const type of GESTURES) win.removeEventListener(type, onGesture, { capture: true })
      win.removeEventListener('blur', silence)
      win.removeEventListener('pagehide', silence)
      doc.removeEventListener('visibilitychange', onVisibility)
      detachKeys()
      midi.dispose()
      notes.allNotesOff()
      bank.dispose()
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
