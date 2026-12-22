import { expect } from 'vitest'
import type { PianoLibrary } from '../src/audio/pianoLibrary'
import { isLive, type PanelStore, type PressOptions } from '../src/hardware/panelState'
import { CONTROLS } from '../src/hardware/surface'
import { DRAWBAR_IDS } from '../src/state/organ'
import { AMP_TYPES, MOD1_TYPES } from '../src/state/sound'
import { db, difference, off, on, render, type Step } from './rig'

/**
 * Every functional control, operated once on the panel store, with the same phrase rendered before and
 * after. It has to change what is heard and what the panel shows. `given` is what has to be on for the
 * control to matter.
 */
export type Move = [id: string, value?: number, options?: PressOptions]
export const PHRASE: Step[] = [[0, on(48, 70)], [0.15, on(60, 110)], [0.5, off(60)], [0.7, off(48)]]
export const run = (panel: PanelStore, moves: readonly Move[]) => { for (const [id, value, options] of moves) if (value === undefined) panel.press(id, options); else panel.set(id, value, options) }

export const unit = (name: string): Move => [`effects.${name}-on`, 1]
const ROTARY: Move[] = [unit('eq'), ['effects.amp-type', AMP_TYPES.indexOf('To Rotary')]]
const MOD1: Move[] = [unit('mod1'), ['effects.mod1-type', MOD1_TYPES.indexOf('Tremolo')]]
const DELAY: Move[] = [unit('delay'), ['effects.delay-tempo', 5], ['effects.delay-mix', 5]]
const FLAT: Move[] = [unit('eq'), ['effects.amp-type', 0], ['effects.eq-mid', 6]]

const ORGAN: Move[] = [['organ.section-on']]
const PERCUSSION: Move[] = [...ORGAN, ['piano.section-on', 0], ...DRAWBAR_IDS.map((bar): Move => [`organ.drawbar-${bar}`, 0]), ['organ.percussion-on', 1]]
const SYNTH: Move[] = [['synth.section-on'], ['synth.layer-a-level', 9.7]]
const LFO: Move[] = [...SYNTH, ['synth.lfo-destination', 1], ['synth.lfo-rate', 7]]
const ARP: Move[] = [...SYNTH, ['synth.arp-run', 1], ['synth.arp-rate', 9]]
const program = (number: number): Move => [`program.program-${number}`]
const tap: Step[1] = ({ panel }) => panel.press('program.master-clock')

interface Case { given?: Move[]; move?: Move; steps?: Step[] }
export const CASES: Record<string, Case> = {
  'performance.master-level': { move: ['performance.master-level', 5] },
  'performance.pitch-stick': { given: [['piano.layer-b-on', undefined, { shift: true }]], move: ['performance.pitch-stick', 5] },
  'performance.rotary-drive': { given: ROTARY, move: ['performance.rotary-drive', 9] },
  'performance.rotary-speed': { given: ROTARY }, 'performance.rotary-stop-mode': { given: ROTARY },
  'piano.section-on': {}, 'piano.layer-a-on': {}, 'piano.layer-b-on': {}, 'piano.timbre': {}, 'piano.octave-down': {}, 'piano.octave-up': {},
  'piano.acoustics': {}, 'piano.unison': {}, 'piano.kb-touch': {}, 'piano.dyn-comp': {}, 'piano.type': {},
  'piano.model': { move: ['piano.model', 1] },
  'piano.layer-a-level': { move: ['piano.layer-a-level', 5] },
  'piano.layer-b-level': { given: [['piano.layer-b-on']], move: ['piano.layer-b-level', 9] },
  'effects.section-on': { given: MOD1 },
  // These choose what the next edit reaches, so an edit follows.
  'effects.shift': {}, 'effects.focus-organ': {}, 'effects.focus-piano': {}, 'effects.focus-synth': {},
  'effects.mod1-on': {}, 'effects.mod1-type': { given: MOD1 }, 'effects.mod1-rate': { given: MOD1, move: ['effects.mod1-rate', 7] }, 'effects.mod1-amount': { given: MOD1, move: ['effects.mod1-amount', 2] },
  'effects.mod2-on': {}, 'effects.mod2-type': { given: [unit('mod2')] }, 'effects.mod2-rate': { given: [unit('mod2')], move: ['effects.mod2-rate', 3] }, 'effects.mod2-amount': { given: [unit('mod2')], move: ['effects.mod2-amount', 9] },
  'effects.delay-on': { given: [['effects.delay-tempo', 5]] }, 'effects.delay-tempo': { given: DELAY, move: ['effects.delay-tempo', 7] },
  'effects.delay-tap': { given: DELAY, steps: [[0.01, ({ panel }) => panel.press('effects.delay-tap')], [0.11, ({ panel }) => panel.press('effects.delay-tap')]] },
  'effects.delay-feedback': { given: DELAY, move: ['effects.delay-feedback', 1] }, 'effects.delay-mix': { given: DELAY, move: ['effects.delay-mix', 9] }, 'effects.delay-filter': { given: DELAY },
  'effects.eq-on': {}, 'effects.amp-type': { given: [unit('eq')] }, 'effects.amp-drive': { given: FLAT, move: ['effects.amp-drive', 8] },
  'effects.eq-bass': { given: FLAT, move: ['effects.eq-bass', -12] }, 'effects.eq-mid': { given: FLAT, move: ['effects.eq-mid', -12] },
  'effects.eq-frequency': { given: FLAT, move: ['effects.eq-frequency', 1] }, 'effects.eq-treble': { given: [...FLAT, ['piano.timbre', 3]], move: ['effects.eq-treble', 15] },
  'effects.comp-on': { given: [['effects.comp-amount', 6]] }, 'effects.comp-amount': { given: [unit('comp')], move: ['effects.comp-amount', 9] },
  'performance.mod-wheel': { given: [program(2)], move: ['performance.mod-wheel', 10] }, 'performance.rotary-organ': { given: ORGAN },
  'organ.section-on': {}, 'organ.layer-a-on': { given: ORGAN }, 'organ.layer-b-on': { given: ORGAN }, 'organ.octave-down': { given: ORGAN }, 'organ.octave-up': { given: ORGAN }, 'organ.model': { given: ORGAN },
  'organ.layer-a-level': { given: ORGAN, move: ['organ.layer-a-level', 2] }, 'organ.layer-b-level': { given: [...ORGAN, ['organ.layer-b-on']], move: ['organ.layer-b-level', 9.5] },
  'organ.vibrato-on': { given: ORGAN }, 'organ.vibrato-type': { given: [...ORGAN, ['organ.vibrato-on', 1]] },
  'organ.percussion-on': { given: ORGAN }, 'organ.percussion-volume': { given: PERCUSSION }, 'organ.percussion-decay': { given: PERCUSSION }, 'organ.percussion-harmonic': { given: PERCUSSION },
  ...Object.fromEntries(DRAWBAR_IDS.map((bar) => [`organ.drawbar-${bar}`, { given: [...ORGAN, ...DRAWBAR_IDS.map((each): Move => [`organ.drawbar-${each}`, each === bar ? 8 : 4])], move: [`organ.drawbar-${bar}`, 0] satisfies Move }])),

  'synth.section-on': {}, 'synth.layer-a-on': { given: SYNTH }, 'synth.layer-b-on': { given: [...SYNTH, ['synth.layer-b-level', 9]] }, 'synth.layer-c-on': { given: SYNTH }, 'synth.octave-down': { given: SYNTH }, 'synth.octave-up': { given: SYNTH },
  'synth.layer-a-level': { given: SYNTH, move: ['synth.layer-a-level', 4] }, 'synth.layer-b-level': { given: [...SYNTH, ['synth.layer-b-on']], move: ['synth.layer-b-level', 9] },
  'synth.layer-c-level': { given: [...SYNTH, ['synth.layer-c-on']], move: ['synth.layer-c-level', 1] }, 'synth.kb-hold': { given: [...SYNTH, ['synth.filter-frequency', 9]] },
  'synth.soft-dial-1': { given: SYNTH, move: ['synth.soft-dial-1', 1] }, 'synth.soft-dial-2': { given: SYNTH, move: ['synth.soft-dial-2', 0] }, 'synth.soft-dial-3': { given: SYNTH, move: ['synth.soft-dial-3', 1] },
  // These choose what the dials under the display edit, so a turn of a dial follows.
  'synth.waveform': { given: [...SYNTH, ['synth.osc-pitch']] }, 'synth.osc-pitch': { given: SYNTH }, 'synth.osc-envelope': { given: SYNTH }, 'synth.filter-type': { given: SYNTH }, 'synth.filter-envelope': { given: SYNTH },
  'synth.amp-envelope': { given: SYNTH }, 'synth.lfo-waveform': { given: LFO }, 'synth.arp-menu': { given: ARP }, 'synth.vibrato-menu': { given: [...SYNTH, ['synth.vibrato', 1]] },
  'synth.osc-control': { given: SYNTH, move: ['synth.osc-control', 9] }, 'synth.osc-envelope-amount': { given: SYNTH, move: ['synth.osc-envelope-amount', 9] },
  'synth.lfo-destination': { given: SYNTH }, 'synth.lfo-mod-amount': { given: LFO, move: ['synth.lfo-mod-amount', 1] }, 'synth.lfo-rate': { given: LFO, move: ['synth.lfo-rate', 4] },
  'synth.filter-on': { given: SYNTH }, 'synth.filter-frequency': { given: SYNTH, move: ['synth.filter-frequency', 8] }, 'synth.filter-resonance': { given: SYNTH, move: ['synth.filter-resonance', 10] }, 'synth.filter-envelope-amount': { given: SYNTH, move: ['synth.filter-envelope-amount', 9] },
  'synth.voice-mode': { given: SYNTH }, 'synth.glide': { given: [...SYNTH, ['synth.voice-mode', 1]], move: ['synth.glide', 1] }, 'synth.unison': { given: SYNTH }, 'synth.vibrato': { given: SYNTH },
  'synth.arp-run': { given: SYNTH }, 'synth.arp-mode': { given: ARP }, 'synth.arp-rate': { given: ARP, move: ['synth.arp-rate', 5] }, 'synth.arp-range': { given: ARP, move: ['synth.arp-range', 0] },

  'program.shift': {}, 'program.morph-wheel': {}, 'program.morph-control-pedal': {}, 'program.store': {},
  'program.dial': { move: ['program.dial', 1] }, 'program.page-right': {}, 'program.page-left': { given: [['program.page-right']] },
  'program.program-1': { given: [program(2)] }, ...Object.fromEntries([2, 3, 4, 5, 6, 7, 8].map((number) => [`program.program-${number}`, {}])),
  'program.live-mode': { given: [['program.live-mode'], ['piano.type', 2], ['program.live-mode']] },
  'program.layer-scene': { given: [['organ.section-on'], ['program.layer-scene'], ['piano.section-on'], ['program.layer-scene']] },
  'program.split': { given: [program(5)] }, 'program.solo': { given: [['organ.section-on'], ['piano.type', 1], ['effects.focus-piano']] },
  'program.transpose': { given: [['program.transpose', undefined, { hold: true }], ['program.dial', 4], ['program.transpose', 0]] },
  'program.master-clock': { given: [program(6)], steps: [0.02, 0.22, 0.42, 0.62].map((at): Step => [at, tap]) },
  'effects.reverb-on': {}, 'effects.reverb-type': { given: [unit('reverb')] }, 'effects.reverb-tone': { given: [unit('reverb')] }, 'effects.reverb-mix': { given: [unit('reverb')], move: ['effects.reverb-mix', 1] },
}
/** What the focus buttons and Shift are for: the same edit lands somewhere else. */
const FOLLOW_UP: Record<string, Move | Move[]> = {
  'effects.focus-organ': unit('reverb'), 'effects.focus-piano': unit('reverb'), 'effects.focus-synth': unit('reverb'),
  'effects.shift': ['piano.layer-a-on'], 'program.shift': ['piano.layer-a-on'],
  'synth.waveform': ['synth.soft-dial-1', 1], 'synth.osc-pitch': ['synth.soft-dial-1', 7], 'synth.osc-envelope': ['synth.soft-dial-1', 40], 'synth.filter-type': ['synth.soft-dial-1', 2],
  'synth.filter-envelope': ['synth.soft-dial-1', 45], 'synth.amp-envelope': ['synth.soft-dial-1', 45], 'synth.lfo-waveform': ['synth.soft-dial-1', 3], 'synth.arp-menu': ['synth.soft-dial-2', 1], 'synth.vibrato-menu': ['synth.soft-dial-2', 10],
  // With a morph button lit the fader sets where the morph ends. With Store lit a program button only shows the way, and Exit comes back.
  'program.morph-wheel': ['piano.layer-a-level', 3], 'program.morph-control-pedal': ['piano.layer-a-level', 3], 'program.store': [program(2), ['program.shift']],
}

/** Changes what the display shows, and nothing that is heard. */
export const DISPLAY_ONLY = ['program.program-view']
export const LIVE = CONTROLS.map(({ id }) => id).filter(isLive)
export const AUDIBLE = LIVE.filter((id) => !DISPLAY_ONLY.includes(id))

/** Renders the phrase without and with the control operated, and holds the two against each other. */
export async function operate(library: PianoLibrary, id: string) {
  const { given = [], move = [id], steps = [] } = CASES[id]!
  const next = FOLLOW_UP[id] ?? []
  const follow = (Array.isArray(next[0]) ? next : next.length ? [next] : []) as Move[]
  const operated = steps.length ? [] : [move as Move]
  const reading = (panel: PanelStore) => `${panel.get(id)} ${panel.describe(id)}`
  const readings: string[] = []
  const [before, after] = await Promise.all([
    render(library, 1, PHRASE, (panel) => { run(panel, given); readings.push(reading(panel)); run(panel, follow) }),
    render(library, 1, [...PHRASE, ...steps], (panel) => { run(panel, [...given, ...operated]); readings.push(reading(panel)); run(panel, follow) }),
  ])
  // Measured against whichever of the two is louder, so that switching everything off counts too.
  const reference = db(before.left) > db(after.left) ? [before, after] : [after, before]
  expect(Math.max(difference(reference[0]!.left, reference[1]!.left), difference(reference[0]!.right, reference[1]!.right))).toBeGreaterThan(-22)
  expect(steps.length ? reading(after.stage.panel) : readings[1]).not.toBe(readings[0])
}
