import { useEffect, useRef, useSyncExternalStore } from 'react'
import { CONTROLS_BY_ID } from '../hardware/surface'
import { NOT_LOADED, pipeOf, type InstrumentStatus } from '../instrument'
import type { LifecycleSnapshot } from '../notes/lifecycle'
import { softDials } from '../state/bindingsSynth'
import { PARTS, SPLIT_NAMES, SPLIT_POINTS, focusedPart, partSounds, playable, settledZones, type Part } from '../state/keyboard'
import { drawbarName, registerOn } from '../state/organ'
import {
  NAME_LENGTH, PAGE, aimedAt, exit, isEdited, locationName, moveCursor, pressStore, programAt, sameLocation, setName, softButtons, type Location,
} from '../state/programs'
import { modelOf, type SoundState } from '../state/sound'
import { categoryOf, type SynthPage } from '../state/synth'
import { PIPES, pianoText } from '../statusText'
import { usePanel } from './hooks'

const useSound = () => {
  const panel = usePanel()
  return useSyncExternalStore(panel.subscribe, panel.sound)
}
const SECTION_TAG = { organ: 'Org', piano: 'Pno', synth: 'Syn' } as const

/** What a layer plays, short enough for one line. */
function soundName(state: SoundState, part: Part): string {
  if (part.section === 'piano') return modelOf(state.piano.layers[part.layer]).name
  if (part.section === 'synth') return state.synth.layers[part.layer].wave
  const { model, drawbars } = state.organ.layers[part.layer]
  const positions = drawbars.map((position, bar) => (drawbarName(model, bar) === null ? '' : model === 'Farf' ? (registerOn(position) ? '|' : '.') : Math.round(position)))
  return `${model} ${positions.join('')}`
}
/** How the recordings behind a layer are doing, when there is something to say. */
function soundStatus(state: SoundState, part: Part, { banks, output }: InstrumentStatus): string | null {
  if (part.section === 'synth') return null
  const model = part.section === 'piano' ? modelOf(state.piano.layers[part.layer]) : null
  const id = part.section === 'piano' ? model!.id : pipeOf(state.organ.layers[part.layer].model)
  if (!id) return null
  const { tone, short } = pianoText(banks[id] ?? NOT_LOADED, output, model ?? PIPES)
  return tone === 'good' ? null : short
}

function Layers({ state, status, all }: { state: SoundState; status: InstrumentStatus; all: boolean }) {
  const parts = PARTS.filter((part) => {
    const focused = focusedPart(state, part.section) === part
    return all ? partSounds(state, part) : state[part.section].on && (focused || (part.section === 'piano' && partSounds(state, part)))
  })
  // Three lines fit; a second piano layer gives way first.
  const shown = parts.length > 3 && !all ? parts.filter((part) => focusedPart(state, part.section) === part) : parts
  return (
    <>
      {shown.length === 0 && <p>All sections off</p>}
      <div className={all ? 'layers all' : 'layers'}>
        {shown.map((part) => {
          const { zones } = playable(state, part)
          const [from, to] = settledZones(state.split, zones)
          const problem = soundStatus(state, part, status)
          return (
            <div key={part.id} className="layer" data-part={part.id} data-on={partSounds(state, part)} data-focus={focusedPart(state, part.section) === part}>
              <p className="big"><b>{SECTION_TAG[part.section]}{part.layer}</b>{soundName(state, part)}</p>
              {problem && <p>{problem}</p>}
              {!problem && state.split.on && (from > 0 || to < 3) && !all && <p className="zones">{[0, 1, 2, 3].map((zone) => (zone >= from && zone <= to ? '▪' : '·')).join('')}</p>}
            </div>
          )
        })}
      </div>
    </>
  )
}

const Head = ({ at, name, edited, scene }: { at: Location; name: string; edited?: boolean; scene?: boolean }) => (
  <p className="head"><span className="where">{locationName(at)}</span><span className="name">{name}</span>{scene && <span className="scene">II</span>}{edited && <span className="edited" title="Edited">E</span>}</p>
)
const Soft = ({ labels, lit }: { labels: readonly string[]; lit?: number }) => (
  <div className="softkeys">{labels.map((label, i) => <span key={label} data-on={i === lit}>{i + 1} {label}</span>)}</div>
)

/** The name being given to a program: letters come from the dial and the soft buttons, or from typing. */
function NameEntry({ state }: { state: SoundState }) {
  const panel = usePanel()
  const field = useRef<HTMLInputElement>(null)
  const { text, cursor, choosing } = state.desk.naming
  useEffect(() => { field.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => { if (document.activeElement === field.current) field.current?.setSelectionRange(cursor, cursor) }, [cursor, text])
  return (
    <>
      <p className="bar">NAME</p>
      <p className="letters" aria-hidden="true">
        {Array.from({ length: Math.min(NAME_LENGTH, Math.max(text.length, cursor + 1)) }, (_, i) => <span key={i} data-cursor={i === cursor ? (choosing ? 'letter' : 'place') : undefined}>{text[i] ?? ' '}</span>)}
      </p>
      <input
        ref={field} className="name-field" aria-label="Program name" value={text} maxLength={NAME_LENGTH} autoComplete="off" spellCheck={false}
        onChange={(event) => {
          const { value, selectionStart } = event.target
          panel.change((sound) => moveCursor(setName(sound, value), selectionStart ?? value.length))
        }}
        onSelect={(event) => { const at = event.currentTarget.selectionStart ?? 0; if (at !== cursor) panel.change((sound) => moveCursor(sound, at)) }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') panel.change(pressStore)
          else if (event.key === 'Escape') panel.change(exit)
        }}
      />
      <p className="hint">STORE when done</p>
      <Soft labels={softButtons(state)} lit={choosing ? 0 : undefined} />
    </>
  )
}

function List({ state }: { state: SoundState }) {
  const at = aimedAt(state)
  const count = at.live ? state.library.live.length : state.library.slots.length
  const first = Math.min(count - 6, Math.max(0, at.index - 2))
  return (
    <ol className="list">
      {Array.from({ length: 6 }, (_, i) => ({ live: at.live, index: first + i })).map((each) => (
        <li key={each.index} aria-current={sameLocation(each, at) || undefined}>{locationName(each)} {programAt(state.library, each).name}</li>
      ))}
    </ol>
  )
}

function SplitPage({ state }: { state: SoundState }) {
  const { splitPoint, splitRow } = state.desk
  return (
    <>
      <p className="bar">SPLIT {state.split.on ? 'ON' : 'OFF'}</p>
      <div className="columns">
        {SPLIT_POINTS.map((id) => {
          const { position, crossfade } = state.split.points[id]
          return (
            <div key={id} data-on={id === splitPoint}>
              <p>{id.toUpperCase()}</p>
              <p className="big" data-row={id === splitPoint && splitRow === 'note' ? 'on' : undefined}>{position === null ? 'Off' : SPLIT_NAMES[position]}</p>
              <p data-row={id === splitPoint && splitRow === 'crossfade' ? 'on' : undefined}>{crossfade ? `±${crossfade}` : 'x-'}</p>
            </div>
          )
        })}
      </div>
      <Soft labels={softButtons(state)} />
    </>
  )
}

/** The program that is loaded, what it plays, and whatever the Program section is being asked to do. */
export function ProgramReadout({ status, notes }: { status: InstrumentStatus; notes: LifecycleSnapshot }) {
  const panel = usePanel()
  const state = useSound()
  const touched = useSyncExternalStore(panel.subscribe, panel.touched)
  const hint = touched && CONTROLS_BY_ID.get(touched)
  const { desk, library, shift } = state
  const at = aimedAt(state)
  const page = () => {
    switch (desk.mode) {
      case 'name': return <NameEntry state={state} />
      case 'list': return <List state={state} />
      case 'split': return <SplitPage state={state} />
      case 'clock': return <><p className="bar">MASTER CLOCK</p><p className="huge">{state.clock} BPM</p><p>Tap 4 times or turn</p><Soft labels={[`KBS ${state.clockSync ? 'On' : 'Off'}`]} lit={state.clockSync ? 0 : undefined} /></>
      case 'transpose': return <><p className="bar">TRANSPOSE</p><p className="huge">{state.transpose.semitones > 0 ? '+' : ''}{state.transpose.semitones}</p><p>{state.transpose.on ? 'On' : 'Off'}, semitones</p></>
      case 'store': return <><p className="bar">STORE TO {locationName(at)}</p><p className="huge">{desk.store!.name}</p><p className="small">replaces {programAt(library, at).name}</p><p className="hint">STORE again, or EXIT</p></>
      case 'play': {
        const waiting = PARTS.some((part) => partSounds(state, part) && soundStatus(state, part, status))
        return (
          <>
            {desk.view === 0
              ? <><p className="where">{locationName(at)}{state.scene.second ? ' II' : ''}</p><p className="huge">{programAt(library, at).name}</p>{isEdited(state) && <p className="edited alone">E</p>}</>
              : <Head at={at} name={programAt(library, at).name} edited={isEdited(state)} scene={state.scene.second} />}
            {desk.view === 3
              ? <ol className="list two">{Array.from({ length: PAGE }, (_, i) => ({ live: at.live, index: at.index - (at.index % PAGE) + i })).map((each, i) => <li key={each.index} aria-current={sameLocation(each, at) || undefined}>{i + 1} {programAt(library, each).name}</li>)}</ol>
              : desk.view > 0 && <Layers state={state} status={status} all={desk.view === 2} />}
            {desk.view < 2 && <hr />}
            {desk.view < 2 && (desk.assign
              ? <p className="hint">Morph {desk.assign.source}: move a control</p>
              : hint
                ? <p className="hint">{!waiting && <span className="hint-name">{hint.label}</span>}<span className="hint-value">{panel.describe(hint.id)}</span></p>
                : <p className="hint"><span className="hint-name">Voices {notes.voices}</span><span className="hint-value">Sustain {notes.sustain ? 'On' : 'Off'}</span></p>)}
          </>
        )
      }
    }
  }
  return (
    <div className="readout" data-mode={desk.mode}>
      {page()}
      {desk.solo && <p className="flag">SOLO</p>}
      {shift && <p className="shift">SHIFT</p>}
    </div>
  )
}

const TITLES: Record<SynthPage, string> = {
  waveform: 'WAVEFORM', pitch: 'PITCH', oscEnv: 'OSC ENV', filter: 'FILTER', filterEnv: 'FILTER ENV', ampEnv: 'AMP ENV', lfo: 'LFO', arp: 'ARP MENU', vibrato: 'VIBRATO',
}
/** The focused synth layer: the page that was opened, with one column above each of the three dials. */
export function SynthReadout() {
  const state = useSound()
  const { synth, desk } = state
  const layer = synth.layers[synth.focus]
  const dials = softDials(state)
  return (
    <div className="readout synth">
      <p className="bar">{synth.focus} {TITLES[desk.synthPage]}</p>
      <p className="big">{layer.wave}</p>
      <p>{synth.on ? `${categoryOf(layer.wave)} ${layer.voice.mode}` : 'Not active'}</p>
      <div className="columns soft">
        {dials.map((dial, i) => <div key={i} data-dial={i + 1}><p>{dial?.label ?? '--'}</p><p className="value">{dial?.text(state) ?? ''}</p></div>)}
      </div>
    </div>
  )
}
