/** The real browser behind the injectable boundaries. */
import { SAMPLE_ZONES } from '../audio/sampleMap.generated'
import type { MidiAccessLike } from '../input/midi'
import type { StageDeps } from './controller'

/** Null when the browser refuses storage altogether. */
function localStore() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function browserDeps(): StageDeps {
  const midi = (navigator as Navigator & { requestMIDIAccess?: () => Promise<unknown> }).requestMIDIAccess
  return {
    window,
    zones: SAMPLE_ZONES,
    createContext: () =>
      typeof AudioContext === 'undefined' ? null : new AudioContext({ latencyHint: 'interactive' }),
    async fetchSample(url) {
      const response = await fetch(new URL(url, document.baseURI))
      if (!response.ok) throw new Error(`${url}: ${response.status}`)
      return response.arrayBuffer()
    },
    storage: localStore(),
    requestMidi: midi ? () => midi.call(navigator) as Promise<MidiAccessLike> : null,
  }
}
