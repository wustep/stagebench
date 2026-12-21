/** Wires inputs to the note engine and owns their lifetime. */
import { NoteEngine, UI_PEDAL } from '../audio/noteEngine'
import { createOrgan, type Organ } from '../audio/organ'
import { createSynth, type Synth } from '../audio/synthesizer'
import { effective } from '../state/effective'
import { factoryBank } from '../state/factory'
import { type ProgramStorage, restoreBank, serializeBank, STORAGE_KEY } from '../state/programs'
import { type AudioDeps, createPiano, type Piano } from '../audio/piano'
import type { PianoStatus } from '../audio/types'
import { createSoundStore, soundFromBank, type SoundState } from '../state/sound'
import { ORGAN_BUS, SYNTH_BUS } from '../state/sound'
import { attachComputerKeyboard, type KeyboardSettings } from '../input/computerKeyboard'
import { createMidi, type MidiRequest, type MidiStatus, type NoteSink } from '../input/midi'

export interface StageDeps extends AudioDeps {
  requestMidi: MidiRequest
  window: Window
  /** Milliseconds, for tap tempo. */
  clock?: () => number
  /** Where programs are kept between visits. */
  storage?: ProgramStorage | null
  /** Repeats `run` until the returned function is called (arpeggiator). */
  ticker?: (run: () => void, ms: number) => () => void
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
  organ: Organ | null
  synth: Synth | null
  /** Every input plays all three sections through this. */
  sink: NoteSink
  panic(): void
  stop(): void
}

function readStorage(storage: ProgramStorage | null | undefined) {
  try {
    return storage?.getItem(STORAGE_KEY) ?? null
  } catch {
    return null
  }
}

export function createStageController(deps: StageDeps) {
  let running: Running | null = null
  /** Outlives the audio graph, so the panel keeps its settings. */
  const sound = createSoundStore(soundFromBank(restoreBank(readStorage(deps.storage), factoryBank())))
  let saved = sound.get().bank
  sound.subscribe(() => {
    const { bank } = sound.get()
    if (bank === saved) return
    saved = bank
    try {
      deps.storage?.setItem(STORAGE_KEY, serializeBank(bank))
    } catch {
      // A full or blocked store loses nothing but persistence.
    }
  })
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
    const { context, mixer } = piano
    const organ = context && mixer ? createOrgan(context, mixer.layerInput(ORGAN_BUS), sound, piano.now) : null
    const organEngine = organ ? new NoteEngine(organ) : null
    const synth =
      context && mixer
        ? createSynth(context, [0, 1, 2].map((i) => mixer.layerInput(SYNTH_BUS + i)), sound, piano.now)
        : null

    const sink: NoteSink = {
      noteOn(source, note, velocity) {
        engine.noteOn(source, note, velocity)
        organEngine?.noteOn(source, note, velocity)
        if (velocity > 0) synth?.noteOn(source, note, velocity)
        else synth?.noteOff(source, note)
      },
      noteOff(source, note) {
        engine.noteOff(source, note)
        organEngine?.noteOff(source, note)
        synth?.noteOff(source, note)
      },
      setSustain(source, down) {
        engine.setSustain(source, down)
        organEngine?.setSustain(source, down)
        synth?.setSustain(source, down)
      },
      releaseSource(prefix) {
        engine.releaseSource(prefix)
        organEngine?.releaseSource(prefix)
        synth?.releaseSource(prefix)
      },
    }

    /** The arpeggiator's timer runs only while one is switched on. */
    const ticker =
      deps.ticker ??
      ((run: () => void, ms: number) => {
        const timer = deps.window.setInterval(run, ms)
        return () => deps.window.clearInterval(timer)
      })
    let stopTicker: (() => void) | null = null
    const route = (state: SoundState) => {
      engine.setSustainRouted(state.piano.sustPed)
      organEngine?.setSustainRouted(state.organ.sustPed)
      const heard = effective(state)
      const arping = heard.synth.on && heard.synth.layers.some((l) => l.on && l.arp.run)
      if (arping && synth && !stopTicker) stopTicker = ticker(() => synth.schedule(), 25)
      else if (!arping && stopTicker) {
        stopTicker()
        stopTicker = null
      }
    }
    route(sound.get())
    const offSound = sound.subscribe(() => route(sound.get()))
    const wake = () => piano.resume()
    const controlChange = (source: 'wheel' | 'pedal', value: number) =>
      sound.update((s) => (s[source] === value ? s : { ...s, [source]: value }))
    const midi = createMidi(
      deps.requestMidi,
      sink,
      wake,
      (bend) => sound.update((s) => (s.bend === bend ? s : { ...s, bend })),
      controlChange,
    )
    const keyboard = attachComputerKeyboard(deps.window, sink, (settings) => publish({ keyboard: settings }))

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
      organEngine?.allNotesOff()
      synth?.allNotesOff()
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
      organ,
      synth,
      sink,
      panic() {
        keyboard.reset()
        engine.allNotesOff()
        organEngine?.allNotesOff()
        synth?.allNotesOff()
        piano.flush()
      },
      stop() {
        target.removeEventListener('pointerdown', onGesture, true)
        target.removeEventListener('keydown', onGesture, true)
        target.removeEventListener('blur', onPanic)
        target.document.removeEventListener('visibilitychange', onVisibility)
        keyboard.detach()
        midi.dispose()
        engine.allNotesOff()
        organEngine?.allNotesOff()
        stopTicker?.()
        stopTicker = null
        synth?.dispose()
        organ?.dispose()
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
      running?.panic()
    },
    start,
    stop() {
      running?.stop()
      running = null
    },
    noteOn(source: string, note: number, velocity: number) {
      running?.piano.resume()
      running?.sink.noteOn(source, note, velocity)
    },
    noteOff(source: string, note: number) {
      running?.sink.noteOff(source, note)
    },
    /** The on-screen pedal button. */
    setPedal(down: boolean) {
      running?.sink.setSustain(UI_PEDAL, down)
    },
    /** The mod wheel and the on-screen control pedal, 0-127. */
    setController(source: 'wheel' | 'pedal', value: number) {
      sound.update((s) => (s[source] === value ? s : { ...s, [source]: value }))
    },
    organ: () => running?.organ ?? null,
    synth: () => running?.synth ?? null,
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
