import { bindings, edit, model } from './bindings'
import { defaults } from './settings'
import { Editor, type Change } from './Editor'
import type { Device } from './audio'
import { useCallback, useMemo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Instrument } from './Instrument'
import { Notes, type Snapshot } from './notes'
import { audioDevice, type AudioStatus } from './audio'
import { connect, type RequestMidi } from './inputs'

export interface Environment {
  device: typeof audioDevice
  win: Window
  request?: RequestMidi
}
const browser: Environment = {
  device: audioDevice,
  win: window,
  request: navigator.requestMIDIAccess?.bind(navigator),
}
export default function App({ environment = browser }: { environment?: Environment }) {
  const [patch, renderPatch] = useState(defaults)
  const current = useRef(patch)
  const device = useRef<Device>(undefined)
  const [inspect, show] = useState('')
  const fields = useMemo(() => bindings(patch), [patch])
  const change = useCallback<Change>((id, value, shift) => {
    const next = edit(current.current, id, value, shift)
    if (next === current.current) return
    current.current = next
    device.current?.configure?.(next)
    renderPatch(next)
    show(id)
  }, [])
  const [midi, setMidi] = useState('Checking MIDI')
  const [fault, setFault] = useState<number>()
  const [status, setStatus] = useState<AudioStatus>('Loading · synth fallback')
  const [notes, setNotes] = useState<Notes>()
  const [snapshot, paint] = useState<Snapshot>({ active: new Set(), pedal: false })
  const [zoom, magnify] = useState(0)
  const view = useRef<HTMLDivElement>(null)
  const center = useRef(0.5)
  const pan = useRef<HTMLInputElement>(null)
  function syncPan() {
    const el = view.current!
    const rail = pan.current
    if (!rail) return
    rail.value = String((1000 * el.scrollLeft) / Math.max(1, el.scrollWidth - el.clientWidth))
  }
  useEffect(() => {
    const playback = environment.device(setStatus, undefined, undefined, setFault)
    device.current = playback
    playback.configure?.(current.current)
    const input = new Notes(playback, paint)
    setNotes(input)
    const disconnect = connect(input, playback.unlock, setMidi, environment.win, environment.request)
    return () => {
      disconnect()
      playback.close()
    }
  }, [environment])
  useLayoutEffect(() => {
    const el = view.current!
    el.scrollLeft = el.scrollWidth * center.current - el.clientWidth / 2
    el.scrollTop = 0
    syncPan()
  }, [zoom])
  function scale(next: number) {
    const el = view.current!
    center.current = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth
    magnify(next)
  }
  return (
    <main>
      <div ref={view} onScroll={syncPan} className="viewport">
        <div className="canvas" style={zoom ? { width: `max(${zoom * 125}%, ${zoom * 940}px)` } : undefined}>
          {notes && (
            <Instrument
              patch={patch}
              fields={fields}
              change={change}
              inspect={show}
              status={status}
              fault={fault}
              active={snapshot.active}
              notes={notes}
            />
          )}
        </div>
      </div>
      <footer>
        {!!zoom && (
          <label className="pan">
            Pan
            <input
              id="pan"
              ref={pan}
              type="range"
              min="0"
              max="1000"
              defaultValue="500"
              onChange={(e) => {
                const el = view.current!
                el.scrollLeft = ((el.scrollWidth - el.clientWidth) * e.currentTarget.valueAsNumber) / 1000
              }}
            />
          </label>
        )}
        <div className="tools">
          <div role="status">
            <span className={status.endsWith(' ready') ? 'ready' : ''}>{status}</span>
            <span>{midi}</span>
          </div>
          <div className="options">
            <button id="sustain" aria-pressed={snapshot.pedal} onClick={() => notes?.togglePedal()}>
              Sustain
            </button>
            <div className="zoom" role="group" aria-label="Instrument zoom">
              <button id="zoom-out" aria-label="Zoom out" disabled={!zoom} onClick={() => scale(zoom - 1)}>
                −
              </button>
              <button id="fit" onClick={() => scale(0)}>
                Fit
              </button>
              <button id="zoom-in" aria-label="Zoom in" disabled={zoom === 4} onClick={() => scale(zoom + 1)}>
                +
              </button>
            </div>
            <details>
              <summary id="guide">Guide</summary>
              <div className="guide">
                <strong>Playing the Stage 4</strong>
                <p>
                  Press a key closer to its tip for a louder attack. Play C4 to D♯5 with{' '}
                  <kbd>A W S E D F T G Y H U J K O L P</kbd>. Hold Space when focus is off the controls,
                  toggle Sustain, or use MIDI CC64.
                </p>
                <p>
                  Use + to inspect the panel or open Piano, Effects or Output below. Drag or use arrows to
                  adjust values. Press Enter or Space for buttons. Click a layer to enable or focus it, then
                  again to turn it off. SUSTPED and PSTICK route the pedal and stick for that layer. Pitch
                  returns to center after dragging. Each type has one model. Turn the model dial to inspect
                  its name. Voice settings apply to new strikes. Clav has no Soft Release.
                </p>
                <p>
                  Piano focus also selects its effects. FX Focus Piano cycles A and B independently. Hold
                  Shift or tap the FX Shift button before Piano to group, or before Delay, Compressor or
                  Reverb On for global mode. Turn the mode off to restore individual settings. Click FAST or
                  MST CLK legends for compression speed or sync. Tap Delay twice for the effects clock. Select
                  To Rotary with Amp / EQ on, then use the controls by Master Level.
                </p>
                <p>
                  Organ, Synth, Program, model lists and FX variations are panel only. Clav, Digital and Misc
                  use synthesis. Upright Piano KW by Gonzalo and Roberto (FreePats) and Mark I by Jeff Learman
                  are CC0 1.0.
                </p>
                <p>
                  Salamander Grand Piano V3 by Alexander Holm, licensed under CC BY 3.0
                  (https://creativecommons.org/licenses/by/3.0/). Source:
                  https://archive.org/details/SalamanderGrandPianoV3
                </p>
                <small>
                  Trimmed, faded and encoded as stereo Vorbis. Synthesized piano plays while loading or if
                  samples fail.
                </small>
              </div>
            </details>
          </div>
        </div>
        <div className="readout" aria-live="polite">
          <strong>
            {patch.on
              ? patch.parts.map((a, i) => (a.enabled ? 'AB'[i] : '')).join('') || 'Muted'
              : 'Piano off'}
          </strong>
          <span>{model(patch)}</span>
          {fields[inspect] && (
            <span>
              {fields[inspect].label} · {fields[inspect].text}
            </span>
          )}
          {inspect === 'piano-model' && <span>1 of 1</span>}
        </div>
        <Editor patch={patch} fields={fields} change={change} />
      </footer>
    </main>
  )
}
