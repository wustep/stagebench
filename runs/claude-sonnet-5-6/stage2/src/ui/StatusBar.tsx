/** Host controls under the instrument: truthful status, pedal, zoom, credits. */
import { modelOf } from '../audio/library'
import type { StageController, StageSnapshot } from '../instrument/controller'
import { focusedLayer } from '../state/sound'
import { useSound } from './useHardware'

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
  const state = useSound(controller.sound)
  const { readout, shift, piano: section } = state
  // The focused layer's model, when it is not (yet) playable from its samples.
  const model = modelOf(focusedLayer(state))
  const modelPhase = piano.models[model.id]?.phase
  return (
    <footer className="status">
      <div className="status-row">
        <p role="status" aria-label="Piano status" data-phase={piano.phase}>
          <strong>Piano:</strong> {piano.message}
          {piano.phase === 'loading' && piano.total > 0 ? ` (${piano.loaded}/${piano.total})` : ''} — {PIANO_DETAIL[piano.phase]}
          {piano.phase === 'ready' && modelPhase === 'loading' ? `. ${model.name} is loading` : ''}
          {modelPhase === 'fallback' ? `. ${model.name} not found: stand-in tone or nearby samples` : ''}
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
          {sustain && !section.sustPed ? ' (SUSTPED off: not holding piano notes)' : ''}
        </span>
        <button type="button" className="host-button" aria-pressed={zoomed} onClick={onZoom}>
          {zoomed ? 'Fit to width' : 'Zoom to inspect'}
        </button>
        <span className="hint">
          Keys A to ' play · Z/X octave ({keyboard.octave >= 0 ? '+' : ''}
          {keyboard.octave}) · C/V velocity ({keyboard.velocity}) · Space sustain
        </span>
      </div>
      {/* One line: what was last changed, or before that what works. */}
      <p className="note" aria-live="polite" data-testid="readout">
        {readout || (shift ? 'Shift' : 'Piano and Layer Effects work; Organ, Synth and Program controls are decorative.')}
      </p>
      <details className="credits">
        <summary>About &amp; credits</summary>
        <p>
          Working: the Piano and Layer Effects sections, Rotary (via To Rotary), Master Level and the pitch stick (with
          PSTICK). Organ, Synth and Program controls are decorative, apart from Shift and Panic.
        </p>
        <p>
          Shift-click a control (or press a Shift button, then the control) for its second function: SUSTPED and PSTICK
          on the layer A and B buttons, Group on Piano FX focus, Global on the Delay, Compressor and Reverb ON buttons,
          Ping Pong on the delay filter, Fast on the compressor amount (Shift+Enter or Shift-click the knob), and Panic on
          Transpose. A layer button switches its layer on, focuses it, or, if it already has focus, switches it off.
        </p>
        <p>
          Grand: Salamander Grand Piano V3 by Alexander Holm, licensed under{' '}
          <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Source:{' '}
          <a href="https://archive.org/details/SalamanderGrandPianoV3">archive.org/details/SalamanderGrandPianoV3</a>.
        </p>
        <p>
          Wurlitzer EP200 and Yamaha CP80 samples by Greg Sullivan (<a href="http://www.sullivang.net/">sullivang.net</a>
          ), licensed under <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Source:{' '}
          <a href="https://github.com/sfzinstruments/GregSullivan.E-Pianos">
            github.com/sfzinstruments/GregSullivan.E-Pianos
          </a>
          .
        </p>
        <p>
          Upright Piano KW by Gonzalo and Roberto, FreePats project (CC0 1.0). Rhodes Mark I samples (jRhodes GM
          version) by Jeff Learman (CC0 1.0).
        </p>
        <p>The recordings were trimmed, shortened, faded, level-adjusted and re-encoded.</p>
        <p>
          Clavinet, harpsichord, digital pianos, mallets, reverbs and the stand-in tone are synthesized by this app, not
          recorded. This is an independent study of the instrument's panel and is not affiliated with its manufacturer.
        </p>
      </details>
    </footer>
  )
}
