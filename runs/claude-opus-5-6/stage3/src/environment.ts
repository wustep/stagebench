import type { BankLoader } from './audio/sampleSets'
import type { RequestMidi } from './midi/midiInput'
import type { ProgramStorage } from './state/storage'

/** Everything the instrument touches outside its own code. Tests pass their own. */
export interface Environment extends BankLoader {
  /** Null when the browser has no Web Audio. */
  createContext(): AudioContext | null
  requestMidi: RequestMidi
  /** Where programs are kept between visits; without it they last until the page closes. */
  storage?: ProgramStorage | null
  window: Window
  document: Document
}

/** localStorage, or null where the browser keeps it from the page. A full or failing store loses programs, never sound. */
function browserStorage(): ProgramStorage | null {
  try {
    const { localStorage } = window
    localStorage.getItem('stage73.selected')
    return {
      read: (key) => { try { return localStorage.getItem(key) } catch { return null } },
      write: (key, value) => { try { localStorage.setItem(key, value) } catch { /* Full or blocked: the program still works until the page closes. */ } },
    }
  } catch { return null }
}

export function browserEnvironment(): Environment {
  let decoder: OfflineAudioContext | null = null
  return {
    window,
    document,
    storage: browserStorage(),
    createContext: () => (typeof AudioContext === 'undefined' ? null : new AudioContext({ latencyHint: 'interactive' })),
    requestMidi: typeof navigator.requestMIDIAccess === 'function' ? () => navigator.requestMIDIAccess() : null,
    async fetchAsset(path, signal) {
      const response = await fetch(`${import.meta.env.BASE_URL}${path}`, { signal })
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
      return response.arrayBuffer()
    },
    // An offline context can decode before the first gesture, when a live one may not start yet.
    decode(data) {
      if (typeof OfflineAudioContext === 'undefined') return Promise.reject(new Error('Web Audio is not available'))
      decoder ??= new OfflineAudioContext(2, 1, 48000)
      return decoder.decodeAudioData(data)
    },
    makeBuffer(channels, rate) {
      const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0]!.length, sampleRate: rate })
      channels.forEach((channel, i) => buffer.copyToChannel(channel, i))
      return buffer
    },
  }
}
