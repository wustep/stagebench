import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
  const [midi, setMidi] = useState('Checking MIDI')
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
    const playback = environment.device(setStatus)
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
          {notes && <Instrument active={snapshot.active} notes={notes} />}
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
            <span className={status === 'Grand ready' ? 'ready' : ''}>{status}</span>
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
                <strong>Playing the grand</strong>
                <p>
                  Press a key closer to its tip for a louder attack. Play C4 to D♯5 with{' '}
                  <kbd>A W S E D F T G Y H U J K O L P</kbd>. Hold Space when focus is off the controls,
                  toggle Sustain, or use MIDI CC64.
                </p>
                <p>
                  The panel is a visual study. Drag or use arrow keys to move controls. Enter or Space presses
                  buttons. Only the keys and sustain affect sound. Use + to inspect, scroll to pan and Fit to
                  return.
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
      </footer>
    </main>
  )
}
