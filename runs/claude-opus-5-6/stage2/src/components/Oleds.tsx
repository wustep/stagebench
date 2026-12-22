import { useSyncExternalStore } from 'react'
import { CONTROLS_BY_ID } from '../hardware/surface'
import { NOT_LOADED, type InstrumentStatus } from '../instrument'
import type { LifecycleSnapshot } from '../notes/lifecycle'
import { LAYERS, modelOf } from '../state/sound'
import { pianoText } from '../statusText'
import { usePanel } from './hooks'

/** The piano sounds in use, whether they are really ready, and the control last operated. */
export function ProgramReadout({ status, notes }: { status: InstrumentStatus; notes: LifecycleSnapshot }) {
  const panel = usePanel()
  const { piano, shift } = useSyncExternalStore(panel.subscribe, panel.sound)
  const touched = useSyncExternalStore(panel.subscribe, panel.touched)
  const hint = touched && CONTROLS_BY_ID.get(touched)
  return (
    <div className="readout">
      {LAYERS.map((id) => {
        const model = modelOf(piano.layers[id])
        const state = pianoText(status.banks[model.id] ?? NOT_LOADED, status.output, model)
        const on = piano.on && piano.layers[id].on
        return (
          <div key={id} className="layer" data-on={on} data-focus={on && piano.focus === id}>
            <p className="big"><b>{id}</b>{model.name}</p>
            <p>{on ? state.short : 'Off'}</p>
          </div>
        )
      })}
      <hr />
      {hint
        ? <p className="hint"><span className="hint-name">{hint.label}</span><span className="hint-value">{panel.describe(hint.id)}</span></p>
        : <p className="hint"><span className="hint-name">Voices {notes.voices}</span><span className="hint-value">Sustain {notes.sustain ? 'On' : 'Off'}</span></p>}
      {shift && <p className="shift">SHIFT</p>}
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
