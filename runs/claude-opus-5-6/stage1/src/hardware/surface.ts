import { effectsSection } from './sections/effects'
import { organSection } from './sections/organ'
import { performanceSection } from './sections/performance'
import { pianoSection } from './sections/piano'
import { programSection } from './sections/program'
import { synthSection } from './sections/synth'
import type { ControlDef, SectionDef } from './types'

/** The six deck sections, left to right. */
export const SECTIONS: readonly SectionDef[] = [
  performanceSection, organSection, pianoSection, programSection, synthSection, effectsSection,
]

export const CONTROLS: readonly ControlDef[] = SECTIONS.flatMap((section) => section.controls)

export const CONTROLS_BY_ID: ReadonlyMap<string, ControlDef> = new Map(CONTROLS.map((control) => [control.id, control]))
