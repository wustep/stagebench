/**
 * The only two displays. They report what actually works: the program OLED
 * shows the program, its menus and the focused piano layer; the synth OLED the
 * focused synth layer and what its three dials set.
 */
import { arpBpm, rangeOctaves } from '../audio/arp'
import { modelOf } from '../audio/library'
import { cutoffHz } from '../audio/synthVoice'
import type { PianoStatus } from '../audio/types'
import { SYNTH_DIALS } from '../panel/synthBindings'
import { divisionFor } from '../state/clock'
import { currentProgram, isDirty, slotLabel } from '../state/programs'
import {
  ARP_DIRECTIONS,
  ARP_MODES,
  type Envelope,
  FILTER_TYPES,
  focusedLayer,
  focusedOrgan,
  focusedSynth,
  LAYER_IDS,
  LAYER_NAMES,
  LFO_DESTINATIONS,
  LFO_WAVES,
  ORGAN_MODELS,
  PIANO_TYPES,
  type SoundState,
  type SoundStore,
  timbreName,
  VOICE_MODES,
  WAVE_CATEGORY,
  WAVEFORMS,
} from '../state/sound'
import { activePoints, noteName, POINT_NAMES, WIDTH_NAMES } from '../state/zones'
import { useSound } from './useHardware'

/** Rows of a list around the selected one. */
const windowed = (count: number, selected: number, size: number) => {
  const start = Math.max(0, Math.min(count - size, selected - Math.floor(size / 2)))
  return Array.from({ length: size }, (_, i) => start + i)
}

function layerSummary(state: SoundState) {
  const piano = state.piano.layers
    .map((l, i) => `${i === state.piano.focus ? '▸' : ' '}${LAYER_IDS[i]} ${l.on ? PIANO_TYPES[l.type] : 'off'}`)
    .join('  ')
  const organ = state.organ.on
    ? `Organ ${state.organ.layers.map((l) => (l.on ? ORGAN_MODELS[l.model] : null)).filter(Boolean).join('+') || 'off'}`
    : null
  const synth = state.synth.on
    ? `Synth ${state.synth.layers.map((l, i) => (l.on ? LAYER_NAMES[i] : null)).filter(Boolean).join('') || 'off'}`
    : null
  return { piano, others: [organ, synth].filter(Boolean).join(' · ') }
}

function systemLine(state: SoundState) {
  const points = activePoints(state)
  return [
    points.length ? `Split ${points.map((p) => noteName(p.note)).join(' ')}` : null,
    state.scene.active ? 'Scene II' : null,
    state.transpose.on && state.transpose.semitones ? `Trans ${state.transpose.semitones > 0 ? '+' : ''}${state.transpose.semitones}` : null,
    state.solo ? 'Solo' : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Spaces that keep their width in the display. */
const hard = (text: string) => text.replace(/ /g, '\u00a0')

function ProgramMenu({ state }: { state: SoundState }) {
  const menu = state.mode.menu!
  const { bank } = state
  switch (menu.kind) {
    case 'list': {
      const slots = bank.liveMode ? bank.live : bank.programs
      const selected = bank.liveMode ? bank.liveSlot : bank.slot
      return (
        <>
          <span className="oled-bar">{bank.liveMode ? 'LIVE LIST' : 'PROGRAM LIST'}</span>
          {windowed(slots.length, selected, 5).map((i) => (
            <span key={i}>
              {i === selected ? '▸' : ' '}
              {bank.liveMode ? i + 1 : slotLabel(i)} {slots[i]!.name}
            </span>
          ))}
        </>
      )
    }
    case 'store': {
      const slots = menu.live ? bank.live : bank.programs
      return (
        <>
          <span className="oled-bar">STORE TO</span>
          <span className="oled-title">{menu.name}</span>
          <span className="oled-rule">
            ▸{menu.live ? `Live ${menu.slot + 1}` : slotLabel(menu.slot)} {slots[menu.slot]!.name}
          </span>
          <span>STORE ok · EXIT cancel</span>
        </>
      )
    }
    case 'name':
      return (
        <>
          <span className="oled-bar">STORE AS</span>
          <span className="oled-title oled-name">
            {hard(menu.name.slice(0, menu.cursor).padEnd(menu.cursor, ' '))}
            <span className="oled-cursor">{hard(menu.name[menu.cursor] ?? ' ')}</span>
            {hard(menu.name.slice(menu.cursor + 1))}
          </span>
          <span className="oled-rule">Dial · ◂Page▸</span>
          <span>1 Ins 2 Del · STORE</span>
        </>
      )
    case 'split':
      return (
        <>
          <span className="oled-bar">SPLIT</span>
          {state.split.points.map((p, i) => (
            <span key={POINT_NAMES[i]}>
              {i === menu.point ? '▸' : ' '}
              {POINT_NAMES[i]} {p.on ? `${noteName(p.note)} ${WIDTH_NAMES[p.width]}` : 'Off'}
            </span>
          ))}
          <span className="oled-rule">1 Off 2 ±6 3 ±12 4 On/Off</span>
          <span>5-7 point · Dial note</span>
        </>
      )
    case 'clock':
      return (
        <>
          <span className="oled-bar">MASTER CLOCK</span>
          <span className="oled-title">{state.clock.bpm} BPM</span>
          <span className="oled-rule">Tap 4x or turn the dial</span>
          <span>Kbd sync {state.clock.keyboardSync ? 'on' : 'off'} · EXIT</span>
        </>
      )
    case 'transpose':
      return (
        <>
          <span className="oled-bar">TRANSPOSE</span>
          <span className="oled-title">
            {state.transpose.semitones > 0 ? '+' : ''}
            {state.transpose.semitones} semitones
          </span>
          <span className="oled-rule">Turn the dial (±6)</span>
          <span>EXIT to close</span>
        </>
      )
  }
}

function ProgramContent({ state, piano }: { state: SoundState; piano: PianoStatus }) {
  if (state.mode.menu) return <ProgramMenu state={state} />
  const layer = focusedLayer(state)
  const model = modelOf(layer)
  const load = piano.models[model.id]
  const headline =
    piano.phase === 'error' ? 'NO AUDIO' : load?.phase === 'ready' ? 'READY' : load?.phase === 'fallback' ? 'FALLBACK' : 'LOADING'
  const modelText =
    piano.phase === 'error'
      ? 'No sound'
      : load?.phase === 'fallback' && load.loaded === 0
        ? 'Fallback tone'
        : load?.phase === 'loading'
          ? `${model.name} ${load.loaded}/${load.total}`
          : model.name
  const { bank } = state
  const dirty = isDirty(state)
  const detail = [
    state.piano.on ? null : 'Piano off',
    load?.phase === 'fallback' ? 'Piano not found' : null,
    layer.octave ? `Oct ${layer.octave > 0 ? '+' : ''}${layer.octave}` : null,
    timbreName(layer) === 'Off' ? null : timbreName(layer),
  ].filter(Boolean)
  const { piano: layers, others } = layerSummary(state)
  const system = systemLine(state)
  const organ = focusedOrgan(state)
  const focusText =
    state.focus === 'organ'
      ? `Organ ${LAYER_NAMES[state.organ.focus]} ${ORGAN_MODELS[organ.model]} ${organ.drawbars.join('')}`
      : modelText
  return (
    <>
      <span className="oled-head">
        {bank.liveMode ? `LIVE ${bank.liveSlot + 1}` : `PROG ${slotLabel(bank.slot)}`}
        {dirty && (
          <b className="oled-dirty" data-testid="dirty">
            {' '}
            E
          </b>
        )}
        {` · ${state.clock.bpm} BPM`}
      </span>
      <span className="oled-title">{currentProgram(state).name}</span>
      <span className="oled-rule">PIANO {headline} {focusText}</span>
      <span>{detail.length ? detail.join(' · ') : system || others || layers}</span>
      <span>{state.readout || (detail.length ? layers : others || 'Dry piano')}</span>
    </>
  )
}

/** The shape of an attack/decay(/sustain)/release envelope. */
function EnvelopeCurve({ env, name }: { env: Envelope; name: string }) {
  const a = 4 + env.a * 3
  const sustain = env.d >= 10
  const d = sustain ? 30 : 6 + env.d * 3
  const r = 4 + env.r * 3
  const end = sustain ? 4 : 36
  return (
    <svg className="oled-curve" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`${name} envelope curve`}>
      <polyline points={`0,38 ${a},4 ${a + d},${end} ${a + d + r},38`} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

function SynthContent({ state }: { state: SoundState }) {
  const layer = focusedSynth(state)
  const page = state.mode.synthPage
  const wave = WAVEFORMS[layer.wave]!
  const title = {
    osc: 'OSCILLATOR',
    oscEnv: 'OSC ENVELOPE',
    filter: 'FILTER',
    filterEnv: 'FILTER ENVELOPE',
    ampEnv: 'AMP ENVELOPE',
    arp: 'ARPEGGIATOR',
    vibrato: 'VIBRATO',
  }[page]
  const envelope = page === 'oscEnv' ? layer.oscEnv : page === 'filterEnv' ? layer.filter : page === 'ampEnv' ? layer.amp : null
  const status = !state.synth.on
    ? 'Off: press a layer ON'
    : [
        VOICE_MODES[layer.voice.mode],
        layer.filter.on ? `${FILTER_TYPES[layer.filter.type]} ${Math.round(cutoffHz(layer.filter.freq))}Hz` : 'Filter off',
        layer.lfo.destination >= 0 ? `LFO ${LFO_WAVES[layer.lfo.wave]} › ${LFO_DESTINATIONS[layer.lfo.destination]}` : null,
        layer.arp.run
          ? `${ARP_MODES[layer.arp.mode]} ${ARP_DIRECTIONS[layer.arp.direction]} ${rangeOctaves(layer.arp.range)}oct ${
              layer.arp.sync ? divisionFor(layer.arp.rate).name : `${Math.round(arpBpm(layer.arp.rate))}BPM`
            }`
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
  return (
    <>
      <span className="oled-bar">
        SYNTH {LAYER_NAMES[state.synth.focus]} {layer.on && state.synth.on ? 'ON' : 'OFF'}
      </span>
      {/* An envelope page gives the wave name's line to the curve. */}
      {!envelope && (
        <span className="oled-title">
          {wave} <small>{WAVE_CATEGORY[wave]}</small>
        </span>
      )}
      <span className="oled-rule">{title}</span>
      {envelope && <EnvelopeCurve env={envelope} name={title} />}
      <span className="oled-dials">
        {SYNTH_DIALS[page].map((dial) => (
          <span key={dial.label}>
            {dial.label}
            <b>{dial.value(state)}</b>
          </span>
        ))}
      </span>
      {!envelope && <span>{status}</span>}
    </>
  )
}

export function OledContent({ id, piano, sound }: { id: 'program' | 'synth'; piano: PianoStatus; sound: SoundStore }) {
  const state = useSound(sound)
  return id === 'synth' ? <SynthContent state={state} /> : <ProgramContent state={state} piano={piano} />
}
