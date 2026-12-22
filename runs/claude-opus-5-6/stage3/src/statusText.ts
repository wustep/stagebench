import type { BankStatus } from './audio/sampleBank'
import type { OutputStatus } from './instrument'
import type { MidiStatus } from './midi/midiInput'
import type { PianoModel } from './state/models'

export type Tone = 'good' | 'busy' | 'warn' | 'idle'
export interface StatusText { tone: Tone; text: string; short: string }

/** The organ's recorded ranks, for the same messages as a recorded piano. */
export const PIPES = { source: 'recorded', phrase: 'pipe organ' } as const

export function pianoText(bank: BankStatus, output: OutputStatus, model: Pick<PianoModel, 'source' | 'phrase'>): StatusText {
  if (output === 'unavailable') return { tone: 'warn', short: 'No audio', text: 'This browser has no Web Audio, so nothing will sound.' }
  const recorded = model.source === 'recorded'
  switch (bank.kind) {
    case 'loading': {
      const percent = bank.total ? Math.floor((bank.loaded / bank.total) * 100) : 0
      if (bank.playable) return { tone: 'busy', short: `Loading ${percent}%`, text: `Playable; ${recorded ? 'loading' : 'computing'} the remaining dynamics (${percent}%).` }
      return recorded
        ? { tone: 'busy', short: `Loading ${percent}%`, text: `Loading recordings (${percent}%). A synthesized tone plays until they arrive.` }
        : { tone: 'busy', short: `Computing ${percent}%`, text: `Computing the ${model.phrase} (${percent}%). A plain tone plays until it is done.` }
    }
    case 'ready': return { tone: 'good', short: 'Ready', text: recorded ? `Sampled ${model.phrase} ready.` : `Synthesized ${model.phrase} ready.` }
    case 'degraded': return { tone: 'warn', short: 'Partly loaded', text: `Playing with ${bank.missing} of ${bank.total} recordings missing.` }
    case 'error': return recorded
      ? { tone: 'warn', short: 'Synth fallback', text: 'Recordings did not load. Playing a synthesized fallback tone instead.' }
      : { tone: 'warn', short: 'Plain tone', text: `The ${model.phrase} could not be computed. Playing a plain fallback tone instead.` }
  }
}

export function outputText(output: OutputStatus): StatusText {
  switch (output) {
    case 'running': return { tone: 'good', short: 'On', text: 'Sound on.' }
    case 'locked': return { tone: 'idle', short: 'Waiting', text: 'Click or press any key to turn sound on.' }
    case 'unavailable': return { tone: 'warn', short: 'None', text: 'Sound unavailable.' }
  }
}

export function midiText(midi: MidiStatus): StatusText {
  switch (midi.kind) {
    case 'unsupported': return { tone: 'idle', short: 'Unsupported', text: 'Not supported by this browser.' }
    case 'requesting': return { tone: 'busy', short: 'Asking', text: 'Waiting for permission.' }
    case 'denied': return { tone: 'warn', short: 'Denied', text: 'Permission denied; other inputs work.' }
    case 'no-device': return { tone: 'idle', short: 'No device', text: 'No device connected.' }
    case 'connected': return { tone: 'good', short: 'Connected', text: midi.names.join(', ') }
    case 'disconnected': return { tone: 'warn', short: 'Unplugged', text: `${midi.name} was disconnected.` }
  }
}
