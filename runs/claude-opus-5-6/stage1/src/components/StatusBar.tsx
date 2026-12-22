import { SECTIONS } from '../hardware/surface'
import type { SectionId } from '../hardware/types'
import type { InstrumentStatus } from '../instrument'
import { midiText, outputText, pianoText, type StatusText } from '../statusText'
import { PANEL_NOTE_ID } from './Control'

export type View = 'fit' | SectionId

const Item = ({ label, status }: { label: string; status: StatusText }) => (
  <p className="status-item" data-tone={status.tone} data-status={label.toLowerCase()}><b>{label}</b> {status.text}</p>
)

const SHORT: Record<SectionId, string> = {
  performance: 'Wheels', organ: 'Organ', piano: 'Piano', program: 'Program', synth: 'Synth', effects: 'Effects',
}

export function StatusBar({ status, sustain, onSustain, onRetry, view, onView }: {
  status: InstrumentStatus
  sustain: boolean
  onSustain: (down: boolean) => void
  onRetry: () => void
  view: View
  onView: (view: View) => void
}) {
  const broken = status.bank.kind === 'error' || status.bank.kind === 'degraded'
  return (
    <footer className="status-bar">
      <div className="status" role="status">
        <Item label="Piano" status={pianoText(status.bank, status.output)} />
        <Item label="Sound" status={outputText(status.output)} />
        <Item label="MIDI" status={midiText(status.midi)} />
      </div>
      <div className="actions">
        {broken && <button type="button" onClick={onRetry}>Reload recordings</button>}
        <button type="button" aria-pressed={sustain} onClick={() => onSustain(!sustain)}>Sustain pedal</button>
        <div className="views" role="group" aria-label="Zoom">
          <button type="button" aria-pressed={view === 'fit'} onClick={() => onView('fit')}>Whole</button>
          {SECTIONS.map(({ id }) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => onView(id)}>{SHORT[id]}</button>
          ))}
        </div>
      </div>
      <div className="notes">
        <p>Play the keys with a pointer or touch, MIDI, or the computer keyboard: <kbd>Z</kbd> to <kbd>/</kbd> from C3, <kbd>Q</kbd> to <kbd>]</kbd> from C4, <kbd>Space</kbd> for sustain.</p>
        <p id={PANEL_NOTE_ID}>Panel controls move and light up, but are not connected to the sound yet.</p>
        <details>
          <summary>Credits</summary>
          <p>
            Piano recordings: Salamander Grand Piano V3 by Alexander Holm, licensed under{' '}
            <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>, trimmed, faded and re-encoded.{' '}
            <a href="https://archive.org/details/SalamanderGrandPianoV3">Source</a>. An independent study; not affiliated with Clavia DMI AB.
          </p>
        </details>
      </div>
    </footer>
  )
}
