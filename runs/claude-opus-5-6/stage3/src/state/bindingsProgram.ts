import { lamp, leftOut, onOff, toggle, type Binding } from './bindingKit'
import { SPLIT_KEYS, SPLIT_NAMES, SPLIT_POINTS } from './keyboard'
import { clearMorph, hasMorphs, type MorphSource } from './morph'
import {
  CHARACTERS, aimedAt, dialValue, editDesk, exit, locationName, panic, pressProgram, pressStore, pressStoreAs, programAt, shiftSplitKey, tapClock, toggleLive,
  toggleScene, turnDial, turnPage, undoProgramChange, type Desk,
} from './programs'
import type { SoundState } from './sound'

/** Shift is also Exit: while there is something to leave, pressing it leaves that instead of shifting. */
export const SHIFT: Binding = {
  ...toggle((state) => state.shift, (state, shift) => ({ ...state, shift })),
  press: (state) => (state.shift ? { ...state, shift: false } : ((left) => (left === state ? { ...state, shift: true } : left))(exit(state))),
}

/** Two presses this close together are a double tap, which only ever latches. */
const DOUBLE_TAP_MS = 450
const morphButton = (source: MorphSource): Binding => ({
  get: ({ desk }) => Number(desk.assign?.source === source),
  press: (state, now) => {
    const { assign } = state.desk
    if (assign?.source !== source) return editDesk(state, { assign: { source, latched: true, at: now } })
    return now - assign.at < DOUBLE_TAP_MS ? state : editDesk(state, { assign: null })
  },
  hold: (state, now) => editDesk(state, { assign: { source, latched: false, at: now } }),
  release: (state) => (state.desk.assign?.latched === false ? editDesk(state, { assign: null }) : state),
  shiftPress: (state) => clearMorph(state, source),
  describe: (state) => {
    const count = Object.keys(state.morph[source]).length
    return `${state.desk.assign?.source === source ? 'Assigning, ' : ''}${count === 0 ? 'nothing' : count} assigned`
  },
})
/** Opens a page of the display while held, and does the main thing when pressed. */
const page = (mode: Desk['mode']): Partial<Binding> => ({ hold: (state) => (state.desk.store ? state : editDesk(state, { mode })) })

const signed = (semitones: number) => `${semitones > 0 ? '+' : ''}${semitones} semitones`
const describeDial = (state: SoundState): string => {
  const { mode, naming, splitPoint, splitRow } = state.desk
  const { position, crossfade } = state.split.points[splitPoint]
  switch (mode) {
    case 'name': return naming.choosing ? (CHARACTERS[dialValue(state)] === ' ' ? 'Space' : CHARACTERS[dialValue(state)]!) : `Position ${naming.cursor + 1}`
    case 'split': return splitRow === 'crossfade' ? (crossfade ? `±${crossfade}` : 'No crossfade') : position === null ? 'Off' : SPLIT_NAMES[position]!
    case 'clock': return `${state.clock} BPM`
    case 'transpose': return signed(state.transpose.semitones)
    default: return `${locationName(aimedAt(state))} ${programAt(state.library, aimedAt(state)).name}`
  }
}
const pageButton = (step: -1 | 1): Binding => ({
  get: () => 0, press: (state) => turnPage(state, step), ...leftOut,
  describe: (state) => (aimedAt(state).live ? 'Live has one page' : `Page ${Math.floor(aimedAt(state).index / 8) + 1} of 4`),
})

export const program: Record<string, Binding> = {
  'program.shift': SHIFT,
  'program.morph-wheel': morphButton('wheel'), 'program.morph-control-pedal': morphButton('pedal'),
  'program.dial': {
    get: dialValue, set: turnDial, describe: describeDial,
    // Shift + turn opens the list of programs; from then on the dial moves through it.
    shiftTurn: (state, up) => (state.desk.mode === 'play' ? editDesk(state, { mode: 'list' }) : turnDial(state, dialValue(state) + (up ? 1 : -1))),
  },
  'program.page-left': pageButton(-1), 'program.page-right': pageButton(1),
  ...Object.fromEntries(Array.from({ length: 8 }, (_, button) => [`program.program-${button + 1}`, {
    get: (state) => Number(aimedAt(state).index % 8 === button), press: (state) => pressProgram(state, button), ...leftOut,
    describe: (state) => { const { live, index } = aimedAt(state); const at = { live, index: live ? button : index - (index % 8) + button }; return `${locationName(at)} ${programAt(state.library, at).name}` },
  } satisfies Binding])),
  'program.store': { get: ({ desk }) => Number(desk.store !== null), press: pressStore, shiftPress: pressStoreAs, describe: ({ desk }) => (desk.store ? `To ${locationName(desk.store.target)}` : 'Ready') },
  'program.live-mode': { get: (state) => Number(aimedAt(state).live), press: toggleLive, ...leftOut, describe: (state) => onOff(aimedAt(state).live) },
  'program.layer-scene': { get: ({ scene }) => Number(scene.second), press: toggleScene, ...leftOut, describe: ({ scene }) => (scene.second ? 'Scene II' : 'Scene I') },
  'program.split': {
    ...toggle(({ split }) => split.on, (state, on) => ({ ...state, split: { ...state.split, on } })), ...page('split'), shiftPress: shiftSplitKey,
    describe: ({ split }) => (split.on ? SPLIT_POINTS.flatMap((id) => split.points[id].position ?? []).map((at) => SPLIT_NAMES[at]).join(', ') || 'On, no split points' : 'Off'),
  },
  'program.master-clock': { get: ({ clockTap }) => clockTap.count % 2, press: tapClock, ...page('clock'), ...leftOut, describe: ({ clock }) => `${clock} BPM` },
  'program.transpose': {
    ...toggle(({ transpose }) => transpose.on, (state, on) => ({ ...state, transpose: { ...state.transpose, on } })), ...page('transpose'), shiftPress: panic,
    describe: ({ transpose }) => (transpose.on ? signed(transpose.semitones) : 'Off'),
  },
  'program.program-view': { get: ({ desk }) => desk.view, press: (state) => editDesk(state, { view: ((state.desk.view + 1) % 4) as Desk['view'] }), ...leftOut, describe: ({ desk }) => ['Name', 'Focused layers', 'All layers', 'Page'][desk.view]! },
  'program.solo': { ...toggle(({ desk }) => desk.solo, (state, solo) => editDesk(state, { solo })), shiftPress: undoProgramChange },
}

export const programLamps = {
  'lamp.store': (state: SoundState) => (state.desk.store ? 2 : 0),
  ...Object.fromEntries((['wheel', 'pedal'] as const).map((source) => [`lamp.morph-${source}`, (state: SoundState) => (state.desk.assign?.source === source ? 2 : Number(hasMorphs(state, source)))])),
  ...Object.fromEntries(SPLIT_POINTS.map((id) => [`lamp.split-${id}`, lamp(({ split }) => split.on && split.points[id].position !== null)])),
  /** The row of lamps between the panel and the keys. The one being edited blinks. */
  ...Object.fromEntries(SPLIT_KEYS.map((_, at) => [`lamp.split-key-${at}`, ({ split, desk }: SoundState) => {
    const id = SPLIT_POINTS.find((each) => split.points[each].position === at)
    return !split.on || !id ? 0 : desk.mode === 'split' && desk.splitPoint === id ? 2 : 1
  }])),
}
