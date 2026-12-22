import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Chassis } from './components/Chassis'
import { Keybed, type KeybedPlayer } from './components/Keybed'
import { PanelContext } from './components/hooks'
import { ProgramReadout, SynthReadout } from './components/Oleds'
import { Section } from './components/Section'
import { StatusBar, type View } from './components/StatusBar'
import { browserEnvironment, type Environment } from './environment'
import { createPanelStore, type PanelStore } from './hardware/panelState'
import { SECTIONS } from './hardware/surface'
import { CHASSIS } from './hardware/types'
import { createInstrument, type Instrument, type InstrumentStatus } from './instrument'
import type { LifecycleSnapshot } from './notes/lifecycle'
import { panic } from './state/programs'
import { modelOf } from './state/sound'

const IDLE_STATUS: InstrumentStatus = { banks: {}, midi: { kind: 'requesting' }, output: 'locked' }
const IDLE_NOTES: LifecycleSnapshot = { held: new Set(), sustain: false, voices: 0 }
const never = () => () => undefined

/** Owns one instrument for the lifetime of the component. */
function useInstrument(environment: Environment, panel: PanelStore, onCreate?: (instrument: Instrument) => void): Instrument | null {
  const [instrument, setInstrument] = useState<Instrument | null>(null)
  const created = useRef(onCreate)
  useEffect(() => {
    const next = createInstrument(environment, panel)
    setInstrument(next)
    created.current?.(next)
    return () => next.dispose()
  }, [environment, panel])
  return instrument
}

/** Keeps the fixed-size artwork scaled to its box, and scrolls to a section when one is picked. */
function useZoom() {
  const [view, setView] = useState<View>('fit')
  const viewport = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const [outer, inner] = [viewport.current, stage.current]
    if (!outer || !inner) return
    const section = SECTIONS.find(({ id }) => id === view)
    const apply = () => {
      const fit = outer.clientWidth / CHASSIS.width
      let scale = fit
      if (section) {
        const room = Math.min(outer.clientWidth / (section.box.w * 1.03), (window.innerHeight * 0.72) / CHASSIS.deckHeight)
        scale = Math.max(fit * 1.5, room)
      }
      inner.style.setProperty('--scale', String(scale || 0.1))
      if (section) outer.scrollTo?.({ left: (section.box.x + section.box.w / 2) * scale - outer.clientWidth / 2, top: 0 })
    }
    apply()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(apply)
    observer.observe(outer)
    return () => observer.disconnect()
  }, [view])
  return { view, setView, viewport, stage }
}

export interface AppProps {
  environment?: Environment
  panel?: PanelStore
  onInstrument?: (instrument: Instrument) => void
}

export default function App({ environment, panel, onInstrument }: AppProps) {
  const [env] = useState(() => environment ?? browserEnvironment())
  const [store] = useState(() => panel ?? createPanelStore({ storage: env.storage }))
  const instrument = useInstrument(env, store, onInstrument)
  const status = useSyncExternalStore(instrument?.subscribe ?? never, () => instrument?.status() ?? IDLE_STATUS)
  const notes = useSyncExternalStore(instrument?.notes.subscribe ?? never, () => instrument?.notes.snapshot() ?? IDLE_NOTES)
  const sound = useSyncExternalStore(store.subscribe, store.sound)
  const { piano } = sound
  // Flashes the lit type lamp while the focused layer's own sound cannot be played (manual p. 24).
  const missing = status.banks[modelOf(piano.layers[piano.focus]).id]?.kind === 'error'
  const { view, setView, viewport, stage } = useZoom()

  const player = useMemo<KeybedPlayer | null>(() => instrument && {
    noteOn: (source, midi, velocity) => instrument.notes.noteOn(source, midi, velocity),
    noteOff: (source, midi) => instrument.notes.noteOff(source, midi),
  }, [instrument])
  const onSustain = useCallback((down: boolean) => {
    // Turning the on-screen pedal off lifts whichever pedal is down, so the button never lies.
    if (down) instrument?.notes.setSustain('screen:pedal', true)
    else for (const source of ['screen:', 'computer:pedal']) instrument?.notes.releaseSource(source)
  }, [instrument])

  const onPedal = useCallback((value: number) => store.change((state) => ({ ...state, pedal: value })), [store])

  return (
    <PanelContext value={store}>
      <main className="page">
        <h1 className="sr-only">Nord Stage 4 73</h1>
        <div className="viewport" ref={viewport} data-view={view}>
          <div className="stage" ref={stage}>
            <div className="instrument" id="instrument" data-variant="stage-4-73" data-piano-missing={missing || undefined}>
              <Chassis />
              <div className="deck" id="control-deck">
                {SECTIONS.map((section) => (
                  <Section key={section.id} section={section}>
                    {section.id === 'program' && <ProgramReadout status={status} notes={notes} />}
                    {section.id === 'synth' && <SynthReadout />}
                  </Section>
                ))}
              </div>
              <Keybed player={player} held={notes.held} />
            </div>
          </div>
        </div>
        <StatusBar status={status} sound={sound} sustain={notes.sustain} onSustain={onSustain} onPedal={onPedal} onRetry={() => instrument?.retrySamples()} onPanic={() => store.change(panic)} view={view} onView={setView} />
      </main>
    </PanelContext>
  )
}
