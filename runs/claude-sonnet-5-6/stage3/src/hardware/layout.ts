import type { Frame } from './frame'
import { effectsFrame } from './sections/effects'
import { organFrame } from './sections/organ'
import { performanceFrame } from './sections/performance'
import { pianoFrame } from './sections/piano'
import { programFrame } from './sections/program'
import { synthFrame } from './sections/synth'
import type { Control, SectionId, SectionSpec } from './types'

export const INSTRUMENT = {
  width: 9013,
  height: 2912,
  /** Control deck including the top rail: 54% of the height. */
  deckHeight: 1572,
  /** Visible top edge of the red chassis (the rear connectors rise above it). */
  chassisTop: 70,
} as const

/**
 * Section boundaries are the panel edges measured on the photograph, each
 * within 1.6 points of the width documented in the visual spec. The strip to
 * the right of the effects section is the chassis end cheek.
 */
const BOUNDARIES = [0, 0.136, 0.3255, 0.4095, 0.53, 0.769, 0.958]

const ORDER: readonly (readonly [SectionId, string, number, Frame])[] = [
  ['performance', 'Performance controls', 0.14, performanceFrame],
  ['organ', 'Organ', 0.2, organFrame],
  ['piano', 'Piano', 0.085, pianoFrame],
  ['program', 'Program and morph', 0.125, programFrame],
  ['synth', 'Synth', 0.25, synthFrame],
  ['effects', 'Layer effects', 0.2, effectsFrame],
]

export const SECTIONS: readonly SectionSpec[] = ORDER.map(([id, label, specFraction, frame], i) => {
  const x = Math.round(BOUNDARIES[i]! * INSTRUMENT.width)
  return {
    id,
    label,
    specFraction,
    x,
    w: Math.round(BOUNDARIES[i + 1]! * INSTRUMENT.width) - x,
    controls: frame.controls,
    decor: frame.decor,
  }
})

export const CONTROLS: readonly Control[] = SECTIONS.flatMap((section) => section.controls)

export const CONTROL_BY_ID: ReadonlyMap<string, Control> = new Map(CONTROLS.map((c) => [c.id, c]))

/** Connector legends printed along the back edge, as [photo x, photo y, lines]. */
export const REAR_LEGENDS: readonly (readonly [number, number, string])[] = [
  [2521, 654, 'MONITOR\nIN'],
  [2636, 654, 'HEADPHONES'],
  [2770, 654, 'OUT 1 — OUT 2'],
  [3049, 654, 'OUT 3 — OUT 4'],
  [3326, 654, 'CONTROL\nPEDAL'],
  [3464, 654, 'ORGAN\nSWELL'],
  [3602, 654, 'SUSTAIN\nPEDAL'],
  [3764, 654, 'TRIPLE\nPEDAL'],
  [4559, 652, 'MIDI IN'],
  [4735, 652, 'MIDI OUT'],
  [4902, 652, 'ROTOR PEDAL'],
  [5041, 652, 'USB'],
  [5179, 652, 'FOOT SWITCH'],
  [6836, 649, 'AC IN'],
  [7227, 649, 'POWER ON/OFF'],
]
