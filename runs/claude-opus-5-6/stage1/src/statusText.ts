import type { BankStatus } from './audio/sampleBank'
import type { OutputStatus } from './instrument'
import type { MidiStatus } from './midi/midiInput'

export type Tone = 'good' | 'busy' | 'warn' | 'idle'
export interface StatusText { tone: Tone; text: string; short: string }

export function pianoText(bank: BankStatus, output: OutputStatus): StatusText {
  if (output === 'unavailable') return { tone: 'warn', short: 'No audio', text: 'This browser has no Web Audio, so nothing will sound.' }
  switch (bank.kind) {
    case 'loading': {
      const percent = bank.total ? Math.floor((bank.loaded / bank.total) * 100) : 0
      return bank.playable
        ? { tone: 'busy', short: `Loading ${percent}%`, text: `Playable; loading the remaining dynamics (${percent}%).` }
        : { tone: 'busy', short: `Loading ${percent}%`, text: `Loading recordings (${percent}%). A synthesized tone plays until they arrive.` }
    }
    case 'ready': return { tone: 'good', short: 'Ready', text: 'Sampled grand piano ready.' }
    case 'degraded': return { tone: 'warn', short: 'Partly loaded', text: `Playing with ${bank.missing} of ${bank.total} recordings missing.` }
    case 'error': return { tone: 'warn', short: 'Synth fallback', text: 'Recordings did not load. Playing a synthesized fallback tone instead.' }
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
