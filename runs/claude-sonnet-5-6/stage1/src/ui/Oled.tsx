import type { PianoStatus } from '../audio/types'

const HEADLINE = { loading: 'LOADING', ready: 'READY', fallback: 'FALLBACK', error: 'NO AUDIO' } as const

/**
 * The only two displays. They report what actually works: the program OLED
 * shows the piano's load state, the synth OLED says it is not implemented.
 */
export function OledContent({ id, piano }: { id: 'program' | 'synth'; piano: PianoStatus }) {
  if (id === 'synth') {
    return (
      <>
        <span className="oled-bar">SYNTH</span>
        <span className="oled-title">Not active</span>
        <span>Not implemented</span>
        <span>No synth sound</span>
      </>
    )
  }
  const voice =
    piano.phase === 'ready'
      ? 'Grand Piano'
      : piano.phase === 'error'
        ? 'No sound'
        : piano.phase === 'fallback'
          ? 'Fallback tone'
          : `Grand ${piano.loaded}/${piano.total}`
  return (
    <>
      <span>PIANO {HEADLINE[piano.phase]}</span>
      <span className="oled-title">{voice}</span>
      <span className="oled-rule">Keys + sustain</span>
      <span>Panel: decorative</span>
    </>
  )
}
