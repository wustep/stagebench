/** Host controls under the instrument: truthful status, pedal, zoom, credits. */
import { modelOf } from '../audio/library'
import { useState } from 'react'
import { LIMITED, UNSUPPORTED } from '../panel/unsupported'
import { CONTROL_BY_ID } from '../hardware/layout'
import { OledContent } from './Oled'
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
  const { readout, shift, piano: section, mode } = state
  const [displays, setDisplays] = useState(false)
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
        <label className="pedal-slider">
          Control pedal{' '}
          <input
            type="range"
            min={0}
            max={127}
            value={state.pedal}
            onChange={(event) => controller.setController('pedal', Number(event.target.value))}
          />
        </label>
        <button type="button" className="host-button" aria-pressed={displays} onClick={() => setDisplays((d) => !d)}>
          Enlarge displays
        </button>
        <button type="button" className="host-button" aria-pressed={zoomed} onClick={onZoom}>
          {zoomed ? 'Fit to width' : 'Zoom to inspect'}
        </button>
        <span className="hint">
          Keys A to ' play · Z/X octave ({keyboard.octave >= 0 ? '+' : ''}
          {keyboard.octave}) · C/V velocity ({keyboard.velocity}) · Space sustain
        </span>
      </div>
      {/* The panel's displays are small; menus are repeated here at a readable size. */}
      {(displays || mode.menu) && (
        <div className="displays" data-testid="displays">
          <div className="oled-mirror" role="group" aria-label="Program display, enlarged">
            <OledContent id="program" piano={piano} sound={controller.sound} />
          </div>
          {displays && (
            <div className="oled-mirror" role="group" aria-label="Synth display, enlarged">
              <OledContent id="synth" piano={piano} sound={controller.sound} />
            </div>
          )}
        </div>
      )}
      {/* One line: what was last changed, or before that what works. */}
      <p className="note" aria-live="polite" data-testid="readout">
        {readout || (shift ? 'Shift' : 'Organ, Piano, Synth, Programs and Layer Effects are live. See About for the unsupported controls.')}
      </p>
      <details className="credits">
        <summary>About &amp; credits</summary>
        <p>
          Working: the Organ, Piano and Synth sections, 32 programs and 8 Live slots, splits and zones, Layer Scenes,
          Wheel and Control Pedal morphs, the master clock, transpose, the Layer Effects, the Rotary speaker, Master Level
          and the performance controls. Programs are kept in this browser.
        </p>
        <p>
          Shift-click a control (or press a Shift button, then the control) for its second function: SUSTPED and PSTICK on
          layer buttons, KB ZONE on octave buttons, Group and All FX Off on the FX focus buttons, Global on Delay,
          Compressor and Reverb, MST CLK on rate and tempo knobs, Ping Pong and Fast release, Store As on Store, Panic on
          Transpose, Undo on Solo, KB Sync on Arp Run, Sound Init on Waveform, Env to Pitch on Pitch, velocity on the
          envelope buttons, note priority on Voice Mode, and split editing on Split (or hold it). Shift plus the program
          dial lists all programs; while a menu is open a Shift button is Exit.
        </p>
        <p>
          Morph: hold a source button (or double-tap to latch it) and move a destination to its end value. Shift plus the
          source clears it.
        </p>
        <p>Unsupported controls (they move or press and change nothing):</p>
        <ul className="unsupported" data-testid="unsupported">
          {Object.entries(UNSUPPORTED).map(([id, reason]) => (
            <li key={id} data-control-id={id}>
              {CONTROL_BY_ID.get(id)?.label}: {reason}
            </li>
          ))}
          {Object.entries(LIMITED).map(([id, reason]) => (
            <li key={id}>
              {CONTROL_BY_ID.get(id)?.label}: {reason}
            </li>
          ))}
        </ul>
        <p>
          The organ and synth are synthesized by this app, not recorded. MIDI: notes, velocity, pitch bend, CC64 sustain,
          CC1 wheel and CC11 control pedal.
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
