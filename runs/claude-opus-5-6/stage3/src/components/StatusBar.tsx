import { SECTIONS } from '../hardware/surface'
import type { SectionId } from '../hardware/types'
import { unsupportedText } from '../hardware/unsupported'
import { NOT_LOADED, pipeOf, type InstrumentStatus } from '../instrument'
import { LAYERS, modelOf, type SoundState } from '../state/sound'
import { PIPES, midiText, outputText, pianoText, type StatusText } from '../statusText'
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
  { sound: 'Pipe 1 and Pipe 2', credit: 'pipe organ samples by Simon Dalzell (Ivy Audio), Versilian Community Sample Library', ...ZERO, url: 'https://github.com/sgossner/VCSL' },
]

export function StatusBar({ status, sound, sustain, onSustain, onPedal, onRetry, onPanic, view, onView }: {
  status: InstrumentStatus
  sound: Pick<SoundState, 'piano' | 'organ' | 'pedal'>
  sustain: boolean
  onSustain: (down: boolean) => void
  onPedal: (value: number) => void
  onRetry: () => void
  onPanic: () => void
  view: View
  onView: (view: View) => void
}) {
  const { piano, organ, pedal } = sound
  // The focused layer first; the other only while it sounds too.
  const layers = LAYERS.filter((id) => id === piano.focus || (piano.on && piano.layers[id].on))
    .sort((a, b) => Number(b === piano.focus) - Number(a === piano.focus))
    .map((id) => ({ id, model: modelOf(piano.layers[id]) }))
    .map(({ id, model }) => ({ id, model, bank: status.banks[model.id] ?? NOT_LOADED }))
  const pipes = [...new Set(LAYERS.flatMap((id) => (organ.on && organ.layers[id].on ? pipeOf(organ.layers[id].model) ?? [] : [])))].map((id) => ({ id, bank: status.banks[id] ?? NOT_LOADED }))
  const broken = [...layers, ...pipes].some(({ bank }) => bank.kind === 'error' || bank.kind === 'degraded')
  return (
    <footer className="status-bar">
      <div className="status" role="status">
        {layers.map(({ id, model, bank }, i) => <Item key={id} label={i === 0 ? 'Piano' : `Piano ${id}`} status={pianoText(bank, status.output, model)} />)}
        {pipes.map(({ id, bank }, i) => <Item key={id} label={i === 0 ? 'Organ' : 'Organ B'} status={pianoText(bank, status.output, PIPES)} />)}
        <Item label="Sound" status={outputText(status.output)} />
        <Item label="MIDI" status={midiText(status.midi)} />
      </div>
      <div className="actions">
        {broken && <button type="button" onClick={onRetry}>Reload recordings</button>}
        <button type="button" aria-pressed={sustain} onClick={() => onSustain(!sustain)}>Sustain pedal</button>
        <label className="pedal">Control pedal
          <input type="range" min={0} max={10} step={0.1} value={pedal} aria-valuetext={`${Math.round(pedal * 10)}%`} onChange={(event) => onPedal(Number(event.target.value))} />
        </label>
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
        <p><kbd>Shift</kbd> or holding a button reaches what is printed below it; Shift also leaves a menu. Programs and Live slots are kept in this browser.</p>
        <p id={PANEL_NOTE_ID}>Controls named under Not supported move and light up, but are not connected to the sound yet.</p>
        <details>
          <summary>How to</summary>
          <ul>
            <li><b>Programs</b>: eight buttons and the Page buttons, or the dial. <kbd>Shift</kbd> + dial lists them. Store, choose a place, Store again; <kbd>Shift</kbd> + Store names it first.</li>
            <li><b>Morph</b>: hold Wheel or Ctrl Ped (or tap it to keep it on) and move a fader, drawbar or knob with a green lamp to where the wheel should take it.</li>
            <li><b>Split, Master Clock, Transpose</b>: press for on or tap, hold to set with the dial. <kbd>Shift</kbd> + Octave Shift gives a layer its keyboard zones.</li>
            <li><b>Synth</b>: red-framed buttons open a page; the three dials under the display set it.</li>
          </ul>
        </details>
        <details>
          <summary>Not supported</summary>
          <p>These are printed on the panel but do nothing: {unsupportedText()}.</p>
        </details>
        <details>
          <summary>Credits</summary>
          <p>All recordings are trimmed, faded and re-encoded cuts of these sources; level, tuning and the Tine EP and pipe loops are applied while playing.</p>
          <ul>
            {CREDITS.map(({ sound: what, credit, license, licenseUrl, url }) => (
              <li key={what}><b>{what}</b>: {credit}, <a href={licenseUrl}>{license}</a>. <a href={url}>Source</a>.</li>
            ))}
          </ul>
          <p>The other organs, all Synth sounds, Clav, Digital and Misc sounds, reverbs and string resonance are computed by this page, not recorded. An independent study; not affiliated with Clavia DMI AB.</p>
        </details>
      </div>
    </footer>
  )
}
