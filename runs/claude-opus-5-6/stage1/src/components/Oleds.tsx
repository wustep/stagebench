import type { InstrumentStatus } from '../instrument'
import type { LifecycleSnapshot } from '../notes/lifecycle'
import { midiText, pianoText } from '../statusText'

/** Shows only what is really running: the piano voice and its inputs. */
export function ProgramReadout({ status, notes }: { status: InstrumentStatus; notes: LifecycleSnapshot }) {
  return (
    <div className="readout">
      <p className="big">Grand Piano</p>
      <p className="big">{pianoText(status.bank, status.output).short}</p>
      <hr />
      <p><span>MIDI</span>{midiText(status.midi).short}</p>
      <p><span>Voices</span>{notes.voices}</p>
      <p><span>Sustain</span>{notes.sustain ? 'On' : 'Off'}</p>
    </div>
  )
}

/** The synth engine does not exist yet, so its window says so and its soft dials have no targets. */
export function SynthReadout() {
  return (
    <div className="readout">
      <p className="bar">SYNTH</p>
      <p className="big">Not active</p>
      <p>No sound engine yet</p>
      <div className="soft"><p>--</p><p>--</p><p>--</p></div>
    </div>
  )
}
