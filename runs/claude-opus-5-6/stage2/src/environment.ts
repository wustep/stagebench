import type { BankLoader } from './audio/sampleSets'
import type { RequestMidi } from './midi/midiInput'

/** Everything the instrument touches outside its own code. Tests pass their own. */
export interface Environment extends BankLoader {
  /** Null when the browser has no Web Audio. */
  createContext(): AudioContext | null
  requestMidi: RequestMidi
  window: Window
  document: Document
}

export function browserEnvironment(): Environment {
  let decoder: OfflineAudioContext | null = null
  return {
    window,
    document,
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
