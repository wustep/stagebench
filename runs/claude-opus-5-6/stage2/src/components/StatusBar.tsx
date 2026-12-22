import { SECTIONS } from '../hardware/surface'
import type { SectionId } from '../hardware/types'
import { NOT_LOADED, type InstrumentStatus } from '../instrument'
import { LAYERS, modelOf, type PianoState } from '../state/sound'
import { midiText, outputText, pianoText, type StatusText } from '../statusText'
import { PANEL_NOTE_ID } from './Control'

export type View = 'fit' | SectionId

const Item = ({ label, status }: { label: string; status: StatusText }) => (
  <p className="status-item" data-tone={status.tone} data-status={label.toLowerCase()}><b>{label}</b> {status.text}</p>
)

const SHORT: Record<SectionId, string> = {
  performance: 'Wheels', organ: 'Organ', piano: 'Piano', program: 'Program', synth: 'Synth', effects: 'Effects',
}

const BY = { license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/' }
const ZERO = { license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }
const CREDITS = [
  { sound: 'Concert Grand', credit: 'Salamander Grand Piano V3 by Alexander Holm', ...BY, url: 'https://archive.org/details/SalamanderGrandPianoV3' },
  { sound: 'Electric Grand and Reed EP', credit: 'Yamaha CP80 and Hohner Pianet T samples by Greg Sullivan', ...BY, url: 'https://github.com/sfzinstruments/GregSullivan.E-Pianos' },
  { sound: 'Parlor Upright', credit: 'Upright Piano KW by Gonzalo and Roberto, FreePats project', ...ZERO, url: 'https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html' },
  { sound: 'Tine EP', credit: 'Rhodes Mark I samples (jRhodes GM version) by Jeff Learman', ...ZERO, url: 'https://github.com/sfzinstruments/Discord-SFZ-GM-Bank' },
]

/** Controls inside the working sections that exist only on the panel, in every phase. */
const UNSUPPORTED = [
  'effect Variations and Reverb Chorale', 'Delay feedback effects and Analog mode', 'Mod 1 pedal mode', 'Rotary close mic and stop angle',
  'pedal noise and half-pedaling', 'soft and sostenuto pedals', 'piano size and Info view', 'the Piano list view',
]

export function StatusBar({ status, piano, sustain, onSustain, onRetry, onPanic, view, onView }: {
  status: InstrumentStatus
  piano: PianoState
  sustain: boolean
  onSustain: (down: boolean) => void
  onRetry: () => void
  onPanic: () => void
  view: View
  onView: (view: View) => void
}) {
  // The focused layer first; the other only while it sounds too.
  const layers = LAYERS.filter((id) => id === piano.focus || (piano.on && piano.layers[id].on))
    .sort((a, b) => Number(b === piano.focus) - Number(a === piano.focus))
    .map((id) => ({ id, model: modelOf(piano.layers[id]) }))
    .map(({ id, model }) => ({ id, model, bank: status.banks[model.id] ?? NOT_LOADED }))
  const broken = layers.some(({ bank }) => bank.kind === 'error' || bank.kind === 'degraded')
  return (
    <footer className="status-bar">
      <div className="status" role="status">
        {layers.map(({ id, model, bank }, i) => <Item key={id} label={i === 0 ? 'Piano' : `Piano ${id}`} status={pianoText(bank, status.output, model)} />)}
        <Item label="Sound" status={outputText(status.output)} />
        <Item label="MIDI" status={midiText(status.midi)} />
      </div>
      <div className="actions">
        {broken && <button type="button" onClick={onRetry}>Reload recordings</button>}
        <button type="button" aria-pressed={sustain} onClick={() => onSustain(!sustain)}>Sustain pedal</button>
        <button type="button" onClick={onPanic}>Stop all notes</button>
        <div className="views" role="group" aria-label="Zoom">
          <button type="button" aria-pressed={view === 'fit'} onClick={() => onView('fit')}>Whole</button>
          {SECTIONS.map(({ id }) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => onView(id)}>{SHORT[id]}</button>
          ))}
        </div>
      </div>
      <div className="notes">
        <p>Play the keys with a pointer or touch, MIDI, or the computer keyboard: <kbd>Z</kbd> to <kbd>/</kbd> from C3, <kbd>Q</kbd> to <kbd>]</kbd> from C4, <kbd>Space</kbd> for sustain.</p>
        <p>Piano, Layer Effects, Rotary Speaker, Master Level and Pitch Stick are live. <kbd>Shift</kbd> or holding a button reaches what is printed below it.</p>
        <p id={PANEL_NOTE_ID}>Organ, Synth and Program controls move and light up, but are not connected to the sound yet.</p>
        <details>
          <summary>Not supported</summary>
          <p>These are printed on the panel but do nothing: {UNSUPPORTED.join('; ')}.</p>
          <p>Until the Program section works, clocked effects follow a fixed Master Clock of 120 BPM. Focusing the effects of Organ or Synth edits settings that nothing plays through yet.</p>
        </details>
        <details>
          <summary>Credits</summary>
          <p>All recordings are trimmed, faded and re-encoded cuts of these sources; level, tuning and Tine EP loops are applied while playing.</p>
          <ul>
            {CREDITS.map(({ sound, credit, license, licenseUrl, url }) => (
              <li key={sound}><b>{sound}</b>: {credit}, <a href={licenseUrl}>{license}</a>. <a href={url}>Source</a>.</li>
            ))}
          </ul>
          <p>Clav, Digital and Misc sounds, reverbs and string resonance are computed by this page, not recorded. An independent study; not affiliated with Clavia DMI AB.</p>
        </details>
      </div>
    </footer>
  )
}
