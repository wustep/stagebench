import { PARTS, editPlayable, focusedPart, moveZone, partById, playable, settledZones, zonesText, type Part, type PartId, type Playable, type SectionName } from './keyboard'
import { editFx, type SoundState } from './sound'

/**
 * How each functional panel control reads and edits the canonical sound state. A control without an entry
 * here is decorative: it moves and nothing else.
 */
export interface Binding {
  get(state: SoundState): number
  /** Turning, sliding, or choosing a position directly. */
  set?(state: SoundState, value: number): SoundState
  /** A plain button press. */
  press?(state: SoundState, now: number): SoundState
  /** The function printed under the control: Shift + press, or holding the button where the panel prints ▽. */
  shiftPress?(state: SoundState): SoundState
  /** Holding the button down. */
  hold?(state: SoundState, now: number): SoundState
  /** Letting go again, for buttons that only act while they are held. */
  release?(state: SoundState): SoundState
  /** Shift + turn. Clockwise is `up`. */
  shiftTurn?(state: SoundState, up: boolean): SoundState
  /** The setting in words and units, for the display and assistive technology. */
  describe(state: SoundState): string
}

export const onOff = (on: boolean) => (on ? 'On' : 'Off')
export const fixed = (value: number) => value.toFixed(1)
export const hertz = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : hz >= 20 ? `${Math.round(hz)} Hz` : `${hz.toFixed(1)} Hz`)
export const decibels = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`

export const knob = (get: Binding['get'], set: NonNullable<Binding['set']>, describe: Binding['describe'] = (state) => fixed(get(state))): Binding => ({ get, set, describe })
export const toggle = (get: (state: SoundState) => boolean, write: (state: SoundState, on: boolean) => SoundState, extra: Partial<Binding> = {}): Binding => ({
  get: (state) => Number(get(state)), set: (state, value) => write(state, value > 0), press: (state) => write(state, !get(state)),
  describe: (state) => onOff(get(state)), ...extra,
})
/** A button that steps through named positions. */
export const choice = <T extends string>(names: readonly T[], get: (state: SoundState) => T, write: (state: SoundState, name: T) => SoundState): Binding => ({
  get: (state) => names.indexOf(get(state)), set: (state, value) => write(state, names[value]!),
  press: (state) => write(state, names[(names.indexOf(get(state)) + 1) % names.length]!), describe: get,
})

/** A function printed under a button that this instrument leaves out: Shift + press must not do the main thing instead. */
export const leftOut: Partial<Binding> = { shiftPress: (state) => state }
/** The function marked with an open triangle: Shift + press, or holding the button. */
export const second = (act: (state: SoundState) => SoundState): Partial<Binding> => ({ shiftPress: act, hold: act })
export const lamp = (test: (state: SoundState) => boolean) => (state: SoundState) => Number(test(state))

// ---- layers, the same in all three sections ------------------------------------------------------------

const focusLayer = (state: SoundState, part: Part): SoundState =>
  editFx({ ...state, [part.section]: { ...state[part.section], focus: part.layer } }, { focus: part.chain })
const layerOff = (state: SoundState, part: Part): SoundState => {
  const next = editPlayable(state, part, { on: false })
  const other = PARTS.find((each) => each.section === part.section && playable(next, each).on)
  return focusedPart(state, part.section) === part && other ? focusLayer(next, other) : next
}
/**
 * A mouse cannot press two layer buttons at once, so pressing a layer that is off adds it. Pressing an
 * unfocused layer focuses it, as on the instrument; pressing the focused one, or holding, turns it off.
 */
export const layerButton = (id: PartId, shiftPress: (state: SoundState) => SoundState): Binding => {
  const part = partById(id)
  const set = (state: SoundState, on: boolean) => (on ? focusLayer(editPlayable(state, part, { on: true }), part) : layerOff(state, part))
  return {
    get: (state) => Number(playable(state, part).on),
    set: (state, value) => set(state, value > 0),
    // In Solo these buttons choose the layer to listen to (manual p. 42).
    press: (state) => (state.desk.solo ? focusLayer(state, part) : set(state, !(playable(state, part).on && focusedPart(state, part.section) === part))),
    hold: (state) => layerOff(state, part),
    shiftPress,
    describe: (state) => (playable(state, part).on ? (focusedPart(state, part.section) === part ? 'On, focused' : 'On') : 'Off'),
  }
}
/** Off, on, or blinking when it is the focused one of several. */
export const layerLamp = (id: PartId) => (state: SoundState) => {
  const part = partById(id)
  if (!playable(state, part).on) return 0
  const several = PARTS.filter((each) => each.section === part.section && playable(state, each).on).length > 1
  return several && focusedPart(state, part.section) === part ? 2 : 1
}
export const levelFader = (id: PartId): Binding => {
  const part = partById(id)
  return knob((state) => playable(state, part).level, (state, level) => editPlayable(state, part, { level }))
}
/** Octave shift, and with Shift the keyboard zones printed under it. */
export const octaveButton = (section: SectionName, step: -1 | 1): Binding => {
  const layer = (state: SoundState) => playable(state, focusedPart(state, section))
  return {
    // Lit up as a pressed cap while the layer is shifted this way.
    get: (state) => Number(layer(state).octave === step),
    press: (state) => editPlayable(state, focusedPart(state, section), { octave: Math.min(1, Math.max(-1, layer(state).octave + step)) as Playable['octave'] }),
    shiftPress: (state) => moveZone(state, section, step),
    describe: (state) => `${layer(state).octave * 12 > 0 ? '+' : ''}${layer(state).octave * 12} semitones${state.split.on ? `, ${zonesText(state.split, layer(state).zones)}` : ''}`,
  }
}
export const zoneLamps = (section: SectionName) => Object.fromEntries([0, 1, 2, 3].map((zone) => [`lamp.${section}-zone-${zone + 1}`, lamp((state) => {
  const [from, to] = settledZones(state.split, playable(state, focusedPart(state, section)).zones)
  return zone >= from && zone <= to
})]))
