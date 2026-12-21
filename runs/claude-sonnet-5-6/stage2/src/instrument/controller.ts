/** Wires inputs to the note engine and owns their lifetime. */
import { NoteEngine, UI_PEDAL } from '../audio/noteEngine'
import { type AudioDeps, createPiano, type Piano } from '../audio/piano'
import type { PianoStatus } from '../audio/types'
import { createSoundStore, type SoundState } from '../state/sound'
import { attachComputerKeyboard, type KeyboardSettings } from '../input/computerKeyboard'
import { createMidi, type MidiRequest, type MidiStatus } from '../input/midi'

export interface StageDeps extends AudioDeps {
  requestMidi: MidiRequest
  window: Window
  /** Milliseconds, for tap tempo. */
  clock?: () => number
}

export interface StageSnapshot {
  piano: PianoStatus
  midi: MidiStatus
  keyboard: KeyboardSettings
  audioRunning: boolean
  held: ReadonlySet<number>
  sustain: boolean
  uiPedal: boolean
}

const IDLE: StageSnapshot = {
  piano: { phase: 'loading', loaded: 0, failed: 0, total: 0, message: 'Starting', models: {} },
  midi: { phase: 'requesting', inputs: 0, message: 'Waiting for MIDI' },
  keyboard: { octave: 0, velocity: 96 },
  audioRunning: false,
  held: new Set(),
  sustain: false,
  uiPedal: false,
}

interface Running {
  piano: Piano
  engine: NoteEngine
  stop(): void
}

export function createStageController(deps: StageDeps) {
  let running: Running | null = null
  /** Outlives the audio graph, so the panel keeps its settings. */
  const sound = createSoundStore()
  let snapshot = IDLE
  const listeners = new Set<() => void>()
  const publish = (patch: Partial<StageSnapshot>) => {
    snapshot = { ...snapshot, ...patch }
    for (const listener of listeners) listener()
  }

  function start() {
    if (running) return
    const piano = createPiano(deps, sound)
    const engine = new NoteEngine(piano)
    const route = (state: SoundState) => engine.setSustainRouted(state.piano.sustPed)
    route(sound.get())
    const offSound = sound.subscribe(() => route(sound.get()))
    const wake = () => piano.resume()
    const midi = createMidi(deps.requestMidi, engine, wake, (bend) => sound.update((s) => (s.bend === bend ? s : { ...s, bend })))
    const keyboard = attachComputerKeyboard(deps.window, engine, (settings) => publish({ keyboard: settings }))

    // One more try for browsers that only grant MIDI after a gesture.
    let midiRetries = 1
    const onGesture = () => {
      wake()
      if (midiRetries > 0 && midi.status().phase === 'denied') {
        midiRetries -= 1
        void midi.connect()
      }
    }
    const onPanic = () => {
      keyboard.reset()
      engine.allNotesOff()
      sound.update((s) => (s.bend === 0 ? s : { ...s, bend: 0 }))
    }
    const onVisibility = () => {
      if (deps.window.document.visibilityState === 'hidden') onPanic()
    }
    const target = deps.window
    target.addEventListener('pointerdown', onGesture, true)
    target.addEventListener('keydown', onGesture, true)
    target.addEventListener('blur', onPanic)
    target.document.addEventListener('visibilitychange', onVisibility)

    const offEngine = engine.subscribe(() => {
      const { held, sustain, uiPedal } = engine.snapshot()
      publish({ held, sustain, uiPedal })
    })
    const offPiano = piano.subscribe(() => publish({ piano: piano.status(), audioRunning: piano.running() }))
    const offMidi = midi.subscribe(() => publish({ midi: midi.status() }))

    running = {
      piano,
      engine,
      stop() {
        target.removeEventListener('pointerdown', onGesture, true)
        target.removeEventListener('keydown', onGesture, true)
        target.removeEventListener('blur', onPanic)
        target.document.removeEventListener('visibilitychange', onVisibility)
        keyboard.detach()
        midi.dispose()
        engine.allNotesOff()
        offEngine()
        offPiano()
        offMidi()
        offSound()
        piano.dispose()
      },
    }
    publish({ ...IDLE, piano: piano.status(), midi: midi.status(), audioRunning: piano.running() })
    void piano.load()
    void midi.connect()
  }

  return {
    sound,
    /** Shift + Transpose: silence every note and every ringing effect. */
    panic() {
      running?.engine.allNotesOff()
      running?.piano.flush()
    },
    start,
    stop() {
      running?.stop()
      running = null
    },
    noteOn(source: string, note: number, velocity: number) {
      running?.piano.resume()
      running?.engine.noteOn(source, note, velocity)
    },
    noteOff(source: string, note: number) {
      running?.engine.noteOff(source, note)
    },
    /** The on-screen pedal button. */
    setPedal(down: boolean) {
      running?.engine.setSustain(UI_PEDAL, down)
    },
    engine: () => running?.engine ?? null,
    piano: () => running?.piano ?? null,
    snapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type StageController = ReturnType<typeof createStageController>
