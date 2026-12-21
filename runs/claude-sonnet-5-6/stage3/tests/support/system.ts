/** Renders the whole instrument (piano, organ, synth, effects, master) offline. */
import { OfflineAudioContext } from 'node-web-audio-api'
import { NoteEngine } from '../../src/audio/noteEngine'
import { createOrgan } from '../../src/audio/organ'
import { createPiano } from '../../src/audio/piano'
import { createSynth, type Synth } from '../../src/audio/synthesizer'
import {
  createSoundStore,
  defaultSound,
  ORGAN_BUS,
  type OrganLayer,
  patchOrgan,
  patchSynth,
  SYNTH_BUS,
  type SoundState,
  type SoundStore,
  type SynthLayer,
  WAVEFORMS,
  type Waveform,
} from '../../src/state/sound'
import { type Change, fetchSample, RATE, type Stereo, zonesNear } from './offline'

export interface Rig {
  down(note: number, velocity?: number): void
  up(note: number): void
  pedal(down: boolean): void
  panic(): void
  store: SoundStore
  synth: Synth
}

export type Event = [number, (rig: Rig) => void]

export const down = (note: number, velocity = 100, time = 0): Event => [time, (r) => r.down(note, velocity)]
export const up = (time: number, note: number): Event => [time, (r) => r.up(note)]
export const at = (time: number, change: Change): Event => [time, (r) => r.store.update(change)]

export interface Performance extends Stereo {
  arp: { time: number; notes: number[]; layer: number }[]
  /** Voices still alive when the last event had run. */
  voices: { organ: number; synth: number }
}

/**
 * `live` runs later events while the render is paused at their time, as a
 * player's edits reach a running instrument (changes that cannot be scheduled
 * ahead, such as a new oscillator wave, need this).
 */
export async function perform(events: Event[], options: Options = {}): Promise<Performance> {
  // The library arms `suspend` asynchronously, so on a busy machine a render can
  // pass an edit before it is armed. Such a take is discarded and rendered again.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const take = await render(events, options)
    if (take) return take
  }
  throw new Error('The offline renderer never paused for every live edit')
}

interface Options {
  seconds?: number
  sound?: SoundState
  live?: boolean
}

async function render(events: Event[], { seconds = 1, sound = defaultSound(), live = false }: Options) {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE)
  let clock = 0
  const store = createSoundStore(sound)
  const piano = createPiano(
    { now: () => clock, zones: zonesNear([48, 60, 72]), createContext: () => context as unknown as BaseAudioContext, fetchSample },
    store,
  )
  await piano.load()
  const mixer = piano.mixer!
  const organ = createOrgan(piano.context!, mixer.layerInput(ORGAN_BUS), store, () => clock)
  const synth = createSynth(piano.context!, [0, 1, 2].map((i) => mixer.layerInput(SYNTH_BUS + i)), store, () => clock)
  const engines = [new NoteEngine(piano), new NoteEngine(organ)]
  const route = () => {
    engines[0]!.setSustainRouted(store.get().piano.sustPed)
    engines[1]!.setSustainRouted(store.get().organ.sustPed)
  }
  route()
  store.subscribe(route)
  const rig: Rig = {
    store,
    synth,
    down(note, velocity = 100) {
      for (const engine of engines) engine.noteOn('t', note, velocity)
      synth.noteOn('t', note, velocity)
    },
    up(note) {
      for (const engine of engines) engine.noteOff('t', note)
      synth.noteOff('t', note)
    },
    pedal(isDown) {
      for (const engine of engines) engine.setSustain('t', isDown)
      synth.setSustain('t', isDown)
    },
    panic() {
      for (const engine of engines) engine.allNotesOff()
      synth.allNotesOff()
    },
  }
  const run = ([time, script]: Event) => {
    synth.schedule(time)
    clock = time
    script(rig)
  }
  const ordered = [...events].sort((a, b) => a[0] - b[0])
  const later = live ? ordered.filter(([time]) => time > 0) : []
  for (const event of ordered) if (!later.includes(event)) run(event)
  const voices = { organ: organ.liveVoices(), synth: synth.liveVoices() }
  let ran = 0
  for (const event of later) {
    context
      .suspend(event[0])
      .then(() => {
        run(event)
        ran += 1
        return context.resume()
      })
      // Armed too late: the count below shows it.
      .catch(() => {})
  }
  // Let the pauses be armed before rendering starts.
  if (later.length) await new Promise((resolve) => setTimeout(resolve, 5))
  if (!later.length) synth.schedule(seconds)
  const buffer = await context.startRendering()
  if (ran < later.length) return null
  const arp = synth.arpLog().map(({ time, notes, layer }) => ({ time, notes, layer }))
  return { left: buffer.getChannelData(0).slice(), right: buffer.getChannelData(1).slice(), arp, voices }
}

const solo = (s: SoundState): SoundState => ({ ...s, piano: { ...s.piano, on: false } })

/** Only the organ: layer A with the given settings. */
export const organOnly =
  (patch: Partial<OrganLayer> = {}): Change =>
  (s) => {
    const next = patchOrgan(solo(s), { on: true, ...patch }, 0)
    return { ...next, organ: { ...next.organ, on: true }, rotary: { ...next.rotary, organ: false } }
  }

type Parts = { [K in 'oscEnv' | 'filter' | 'amp' | 'lfo' | 'voice' | 'arp']?: Partial<SynthLayer[K]> }
export type SynthSettings = Parts & { wave?: Waveform; oscCtrl?: number; level?: number; coarse?: number; octave?: number }

export function synthSettings(s: SoundState, { wave, oscEnv, filter, amp, lfo, voice, arp, ...rest }: SynthSettings, index = 0): SoundState {
  const layer = s.synth.layers[index]!
  return patchSynth(
    s,
    {
      ...rest,
      on: true,
      ...(wave ? { wave: WAVEFORMS.indexOf(wave) } : {}),
      oscEnv: { ...layer.oscEnv, amount: 0, ...oscEnv },
      filter: { ...layer.filter, freq: 10, res: 0, envAmount: 0, velocity: false, tracking: 0, ...filter },
      amp: { ...layer.amp, ...amp },
      lfo: { ...layer.lfo, ...lfo },
      voice: { ...layer.voice, ...voice },
      arp: { ...layer.arp, ...arp },
    },
    index,
  )
}

/** Only the synth: an open filter and no envelope modulation unless asked. */
export const synthOnly =
  (settings: SynthSettings = {}): Change =>
  (s) => {
    const next = synthSettings(solo(s), settings)
    return { ...next, synth: { ...next.synth, on: true } }
  }
