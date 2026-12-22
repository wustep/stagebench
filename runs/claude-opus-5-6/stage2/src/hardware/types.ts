/**
 * Hardware model types. All geometry is in *chassis units*: one unit is one pixel of the
 * 11600x3866 product photo, with the origin at the top-left of the measured instrument bounds.
 */
export const CHASSIS = { width: 9013, height: 2912, deckHeight: 1572 } as const

export type SectionId = 'performance' | 'organ' | 'piano' | 'program' | 'synth' | 'effects'

export interface Rect { x: number; y: number; w: number; h: number }

export type ButtonTone = 'black' | 'gray' | 'red'
export type LedColor = 'red' | 'green' | 'yellow'
export type KnobScale = 'ten' | 'range' | 'freq' | 'db10' | 'db15' | 'none'

interface ControlBase extends Rect { id: string; label: string; section: SectionId; initial: number }

/** Latching push button: pressing flips 0/1. Its LED (or, without one, its cap) shows the state. */
export interface ToggleDef extends ControlBase { kind: 'toggle'; tone: ButtonTone }
/** Push button that steps an indicator through named positions. */
export interface SelectorDef extends ControlBase { kind: 'selector'; tone: ButtonTone; states: readonly string[] }
export interface KnobDef extends ControlBase {
  kind: 'knob'; min: number; max: number; step: number; scale: KnobScale; look?: 'master'
}
/** Endless rotary encoder: no pointer and no end stops. */
export interface EncoderDef extends ControlBase { kind: 'encoder'; ring: boolean }
/** Vertical slider. `travel` is how far the cap moves from minimum to maximum. */
export interface FaderDef extends ControlBase { kind: 'fader'; min: number; max: number; step: number; travel: number }
/** Organ drawbar: pulling it down towards the player raises the value. */
export interface DrawbarDef extends ControlBase {
  kind: 'drawbar'; min: number; max: number; step: number; travel: number; cap: 'black' | 'white'
}
export interface WheelDef extends ControlBase { kind: 'wheel'; min: number; max: number; step: number; tilt: number }
/** Spring-loaded: returns to centre when let go. */
export interface StickDef extends ControlBase { kind: 'stick'; min: number; max: number; step: number; tilt: number }

export type ControlDef =
  | ToggleDef | SelectorDef | KnobDef | EncoderDef | FaderDef | DrawbarDef | WheelDef | StickDef

/**
 * An indicator is either fixed (`lit`) or follows a control or a `lamp.*` state (`control` + `on`). A state
 * of 2 on a `lamp.*` makes it blink.
 */
export type LedSource = { lit: boolean } | { control: string; on: readonly number[] }

export type PrintColor = 'white' | 'dark' | 'dim' | 'mute'
export type FontRole = 'legend' | 'heading' | 'logo' | 'scale'

export type Print =
  | { type: 'text'; text: string; x: number; y: number; size: number; color: PrintColor; font: FontRole
      anchor: 'start' | 'middle' | 'end'; stretch?: number; fit?: number; vertical?: boolean }
  | { type: 'shape'; d: string; fill?: string; stroke?: string; strokeWidth?: number }
  | { type: 'led'; x: number; y: number; color: LedColor; source: LedSource; label: string }
  | { type: 'arrow'; x: number; y: number; dir: 'left' | 'right' | 'up' | 'down'; source: LedSource }
  | { type: 'ladder'; x: number; y: number; w: number; h: number; segments: number; color: LedColor
      /** Lit from the bottom like a level meter, or from the top like a drawbar graph. */
      from: 'top' | 'bottom'; control: string; max: number }

export interface SectionDef {
  id: SectionId
  label: string
  /** Section box inside the control deck. */
  box: Rect
  prints: readonly Print[]
  controls: readonly ControlDef[]
  /** Primary display window, for the two sections that have one. */
  oled?: Rect
}
