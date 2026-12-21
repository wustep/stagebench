/** Host controls under the instrument: truthful status, pedal, zoom, credits. */
import type { StageController, StageSnapshot } from '../instrument/controller'

const PIANO_DETAIL = {
  loading: 'playable now with a synthesized fallback tone',
  ready: 'recorded samples',
  fallback: 'labelled fallback',
  error: 'silent',
} as const

export function StatusBar({
  controller,
  stage,
  zoomed,
  onZoom,
}: {
  controller: StageController
  stage: StageSnapshot
  zoomed: boolean
  onZoom(): void
}) {
  const { piano, midi, keyboard, audioRunning, sustain, uiPedal } = stage
  return (
    <footer className="status">
      <div className="status-row">
        <p role="status" aria-label="Piano status" data-phase={piano.phase}>
          <strong>Piano:</strong> {piano.message}
          {piano.phase === 'loading' && piano.total > 0 ? ` (${piano.loaded}/${piano.total})` : ''} — {PIANO_DETAIL[piano.phase]}
          {piano.phase !== 'error' && !audioRunning ? '. Click or press a key to enable audio' : ''}
        </p>
        <p role="status" aria-label="MIDI status" data-phase={midi.phase}>
          {midi.message}
        </p>
      </div>
      <div className="status-row">
        <button
          type="button"
          className="host-button"
          aria-pressed={uiPedal}
          onClick={() => controller.setPedal(!uiPedal)}
        >
          Sustain pedal
        </button>
        <span className="pedal-state" data-testid="sustain-state">
          {sustain ? 'Sustain down' : 'Sustain up'}
        </span>
        <button type="button" className="host-button" aria-pressed={zoomed} onClick={onZoom}>
          {zoomed ? 'Fit to width' : 'Zoom to inspect'}
        </button>
        <span className="hint">
          Keys A to ' play · Z/X octave ({keyboard.octave >= 0 ? '+' : ''}
          {keyboard.octave}) · C/V velocity ({keyboard.velocity}) · Space sustain
        </span>
      </div>
      <p className="note">
        Only the keys and sustain make sound. Every panel control is decorative: it moves and lights, and changes nothing.
      </p>
      <details className="credits">
        <summary>About &amp; credits</summary>
        <p>
          Grand piano: Salamander Grand Piano V3 by Alexander Holm, licensed under{' '}
          <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Source:{' '}
          <a href="https://archive.org/details/SalamanderGrandPianoV3">archive.org/details/SalamanderGrandPianoV3</a>.
          The recordings were trimmed, shortened, faded, level-adjusted and re-encoded.
        </p>
        <p>
          The stand-in tone used while samples are missing is synthesized, not recorded. This is an independent study
          of the instrument's panel and is not affiliated with its manufacturer.
        </p>
      </details>
    </footer>
  )
}
