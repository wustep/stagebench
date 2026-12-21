/** Normalized hardware model. All geometry is in instrument units: pixels of the
 * reference photograph, measured from the instrument's top-left corner. */

export type SectionId = 'performance' | 'organ' | 'piano' | 'program' | 'synth' | 'effects'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export type CapColor = 'black' | 'gray' | 'red' | 'white'

interface ControlBase extends Rect {
  id: string
  section: SectionId
  /** Accessible name. Unique across the instrument. */
  label: string
}

export interface ButtonControl extends ControlBase {
  kind: 'button'
  color: CapColor
  /** `toggle` latches its lamp; `momentary` only travels while held. */
  mode: 'toggle' | 'momentary'
}

export interface SelectorControl extends ControlBase {
  kind: 'selector'
  color: CapColor
  options: readonly string[]
  /** Index shown at power-up, or -1 for no lamp lit. */
  initial: number
  /** What -1 means, when it is a position of its own. */
  none?: string
}

export interface KnobControl extends ControlBase {
  kind: 'knob'
  min: number
  max: number
  step: number
  initial: number
}

/** Endless rotary encoder: no end stops and no pointer line. */
export interface EncoderControl extends ControlBase {
  kind: 'encoder'
}

export interface FaderControl extends ControlBase {
  kind: 'fader'
  min: number
  max: number
  step: number
  initial: number
  /** Number of LEDs in the level ladder beside the slot. */
  leds: number
  /** Horizontal offset of the ladder's centre from the control's left edge. */
  ladderX: number
}

export interface DrawbarControl extends ControlBase {
  kind: 'drawbar'
  color: 'black' | 'white'
  min: 0
  max: 8
  step: 1
  initial: number
}

export interface WheelControl extends ControlBase {
  kind: 'wheel'
  min: number
  max: number
  step: number
  initial: number
}

/** Spring-loaded pitch stick: returns to centre when released. */
export interface StickControl extends ControlBase {
  kind: 'stick'
  min: -1
  max: 1
  step: number
  initial: 0
}

export type Control =
  | ButtonControl
  | SelectorControl
  | KnobControl
  | EncoderControl
  | FaderControl
  | DrawbarControl
  | WheelControl
  | StickControl

export type LampColor = 'red' | 'green' | 'amber'

/** Non-interactive panel art. */
export type Decor =
  | ({ kind: 'panel'; tone: 'dark' | 'light' | 'outline' | 'redplate' | 'frame' | 'slot' | 'recess'; r?: number } & Rect)
  | {
      kind: 'text'
      x: number
      y: number
      text: string
      size: number
      tone?: 'white' | 'dim' | 'dark' | 'blue'
      face?: 'legend' | 'title' | 'brand'
      align?: 'center' | 'left'
      spacing?: number
      rotate?: number
    }
  | {
      kind: 'lamp'
      x: number
      y: number
      color: LampColor
      shape: 'round' | 'square'
      /** Lit when the bound control is on (toggle) or at `index` (selector). */
      bind?: { id: string; index?: number | readonly number[] }
      /** The lamp blinks while this is on. */
      blink?: string
    }
  /** Column or grid of triangular indicator lamps belonging to a selector. */
  | ({ kind: 'arrows'; bind: string; cells: readonly (readonly [number, number, 'left' | 'right' | 'up' | 'down'])[] } & Rect)
  | { kind: 'scale'; x: number; y: number; r: number; labels: readonly string[]; from: number; to: number; size: number; tone: 'white' | 'dark' }
  | { kind: 'line'; points: readonly (readonly [number, number])[]; width: number }
  /** One of the two primary OLEDs. */
  | ({ kind: 'oled'; id: 'program' | 'synth' } & Rect)

export interface SectionSpec {
  id: SectionId
  label: string
  /** Width documented by the visual spec, as a fraction of the instrument. */
  specFraction: number
  x: number
  w: number
  controls: readonly Control[]
  decor: readonly Decor[]
}
