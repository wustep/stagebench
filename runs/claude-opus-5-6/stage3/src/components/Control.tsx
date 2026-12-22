import { memo, useEffect, useRef, type CSSProperties } from 'react'
import { KNOB_SWEEP } from '../hardware/builder'
import { isLive, isMomentary } from '../hardware/panelState'
import type {
  ControlDef, DrawbarDef, EncoderDef, FaderDef, KnobDef, SelectorDef, StickDef, ToggleDef, WheelDef,
} from '../hardware/types'
import { sliderKeys, useControlText, useControlValue, useDrag, usePanel, type Modifiers } from './hooks'

/** Visible sentence in the status bar that every decorative control points to. */
export const PANEL_NOTE_ID = 'panel-note'
const noteFor = (control: ControlDef) => (isLive(control.id) ? undefined : PANEL_NOTE_ID)
/** How long a button is held before it does what is printed under it, as on the instrument. */
export const HOLD_MS = 500
/** Buttons that act while they are held answer sooner, so the other hand can move a control at once. */
export const MOMENTARY_MS = 180

const place = (control: ControlDef, originX: number): CSSProperties => ({
  left: control.x - originX, top: control.y, width: control.w, height: control.h,
})

interface Props<T extends ControlDef> { control: T; originX: number }

function PushButton({ control, originX }: Props<ToggleDef | SelectorDef>) {
  const panel = usePanel()
  const value = useControlValue(control.id)
  const text = useControlText(control.id)
  const stateId = `${control.id}-state`
  const selector = control.kind === 'selector'
  const held = useRef<ReturnType<typeof setTimeout> | null>(null)
  const swallow = useRef(false)
  const letGo = () => {
    if (held.current) clearTimeout(held.current)
    held.current = null
  }
  /** What to do when a button that acts while held comes up, wherever the pointer is by then. */
  const ending = useRef<(() => void) | null>(null)
  useEffect(() => () => { letGo(); ending.current?.() }, [])
  const act = () => {
    swallow.current = true
    panel.press(control.id, { hold: true })
    if (!isMomentary(control.id)) return
    const end = () => {
      ending.current = null
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
      panel.release(control.id)
    }
    ending.current = end
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', end)
  }
  return (
    <button
      type="button" id={control.id} className={`button ${control.tone}`} style={place(control, originX)}
      aria-label={control.label} aria-pressed={selector ? undefined : value === 1}
      aria-describedby={selector ? [stateId, noteFor(control)].filter(Boolean).join(' ') : noteFor(control)}
      data-control={control.kind} data-value={value} data-live={isLive(control.id)}
      onPointerDown={(event) => {
        swallow.current = false
        if (event.button > 0 || event.shiftKey || !panel.holds(control.id)) return
        letGo()
        held.current = setTimeout(act, isMomentary(control.id) ? MOMENTARY_MS : HOLD_MS)
      }}
      onPointerUp={letGo} onPointerLeave={letGo} onPointerCancel={letGo}
      onClick={(event) => {
        // The click that ends a long press has already done its work.
        if (swallow.current) swallow.current = false
        else panel.press(control.id, { shift: event.shiftKey })
      }}
    >
      <span className="button-cap" />
      {selector && <span id={stateId} className="sr-only">Showing {text}</span>}
    </button>
  )
}

/** Attributes shared by everything that slides or turns between two end stops. */
function sliderProps(control: KnobDef | FaderDef | DrawbarDef | WheelDef | StickDef, value: number, text: string, originX: number) {
  return {
    id: control.id, role: 'slider', tabIndex: 0, style: place(control, originX), 'aria-label': control.label,
    'aria-valuemin': control.min, 'aria-valuemax': control.max, 'aria-valuenow': value,
    'aria-valuetext': text, 'aria-describedby': noteFor(control),
    'data-control': control.kind, 'data-value': value,
  } as const
}

function Knob({ control, originX }: Props<KnobDef>) {
  const panel = usePanel()
  const value = useControlValue(control.id)
  const text = useControlText(control.id)
  const { min, max } = control
  const onChange = (next: number, keys?: Modifiers) => panel.set(control.id, next, keys)
  const drag = useDrag({ value, min, max, pixels: () => 160, axis: 'turn', onChange })
  const angle = -KNOB_SWEEP + ((value - min) / (max - min)) * 2 * KNOB_SWEEP
  return (
    <div {...sliderProps(control, value, text, originX)} {...drag} className={`knob ${control.look ?? ''}`} aria-orientation="vertical"
      onKeyDown={sliderKeys({ value, min, max, step: (max - min) / 100, page: (max - min) / 10, onChange })}>
      <span className="knob-cap" />
      <span className="knob-pointer" style={{ transform: `rotate(${angle}deg)` }} />
    </div>
  )
}

function Encoder({ control, originX }: Props<EncoderDef>) {
  const panel = usePanel()
  const value = useControlValue(control.id)
  const text = useControlText(control.id)
  const onChange = (next: number, keys?: Modifiers) => panel.set(control.id, next, keys)
  const drag = useDrag({ value, min: 0, max: 24, pixels: () => 192, axis: 'turn', onChange })
  return (
    <div id={control.id} role="spinbutton" tabIndex={0} className="knob encoder" style={place(control, originX)} {...drag}
      aria-label={control.label} aria-valuenow={value} aria-valuetext={text} aria-describedby={noteFor(control)}
      data-control={control.kind} data-value={value} data-live={isLive(control.id)}
      onKeyDown={sliderKeys({ value, min: 0, max: Infinity, step: 1, page: 6, onChange })}>
      <span className="knob-cap" />
      <span className="encoder-grip" style={{ transform: `rotate(${value * 15}deg)` }} />
    </div>
  )
}

/** Drag distance that matches the cap's real travel at whatever size the instrument is drawn. */
const travelPixels = (control: { h: number }, travel: number) => (element: HTMLElement) =>
  travel * ((element.getBoundingClientRect().height || control.h) / control.h)

function Fader({ control, originX }: Props<FaderDef>) {
  const panel = usePanel()
  const value = useControlValue(control.id)
  const text = useControlText(control.id)
  const { min, max, step, travel } = control
  const onChange = (next: number, keys?: Modifiers) => panel.set(control.id, next, keys)
  const drag = useDrag({ value, min, max, pixels: travelPixels(control, travel), axis: 'up', onChange })
  return (
    <div {...sliderProps(control, value, text, originX)} {...drag} className="fader" aria-orientation="vertical"
      onKeyDown={sliderKeys({ value, min, max, step, page: 1, onChange })}>
      <span className="fader-slot" />
      <span className="fader-cap" style={{ height: control.h - travel, transform: `translateY(${(1 - (value - min) / (max - min)) * travel}px)` }} />
    </div>
  )
}

function Drawbar({ control, originX }: Props<DrawbarDef>) {
  const panel = usePanel()
  const value = useControlValue(control.id)
  const text = useControlText(control.id)
  const { min, max, step, travel } = control
  const onChange = (next: number, keys?: Modifiers) => panel.set(control.id, next, keys)
  const drag = useDrag({ value, min, max, pixels: travelPixels(control, travel), axis: 'down', onChange })
  return (
    <div {...sliderProps(control, value, text, originX)} {...drag} className="drawbar" aria-orientation="vertical"
      onKeyDown={sliderKeys({ value, min, max, step, page: 2, invert: true, onChange })}>
      <span className={`drawbar-cap ${control.cap}`} style={{ height: control.h - travel, transform: `translateY(${(value / max) * travel}px)` }}>
        <span className="drawbar-step" />
      </span>
    </div>
  )
}

function Wheel({ control, originX }: Props<WheelDef>) {
  const panel = usePanel()
  const value = useControlValue(control.id)
  const text = useControlText(control.id)
  const { min, max, step } = control
  const onChange = (next: number, keys?: Modifiers) => panel.set(control.id, next, keys)
  const drag = useDrag({ value, min, max, pixels: travelPixels(control, control.h * 0.75), axis: 'up', onChange })
  const props = sliderProps(control, value, text, originX)
  return (
    <div {...props} {...drag} style={{ ...props.style, rotate: `${control.tilt}deg` }} className="wheel" aria-orientation="vertical"
      onKeyDown={sliderKeys({ value, min, max, step, page: 1, onChange })}>
      <span className="wheel-rim"><span className="wheel-notch" style={{ transform: `translateY(${(1 - value / max) * 300}px)` }} /></span>
    </div>
  )
}

function Stick({ control, originX }: Props<StickDef>) {
  const panel = usePanel()
  const value = useControlValue(control.id)
  const text = useControlText(control.id)
  const { min, max } = control
  const onChange = (next: number, keys?: Modifiers) => panel.set(control.id, next, keys)
  // The spring only acts once the player lets go: on release, or when keyboard focus leaves.
  const centre = () => onChange(0)
  const drag = useDrag({
    value, min, max, axis: 'right', onChange, onEnd: centre,
    pixels: (element) => (element.getBoundingClientRect().width || control.w),
  })
  const props = sliderProps(control, value, text, originX)
  return (
    <div {...props} {...drag} style={{ ...props.style, rotate: `${control.tilt}deg` }} className="stick" aria-orientation="horizontal" onBlur={centre}
      onKeyDown={sliderKeys({ value, min, max, step: 1, page: 5, onChange })}>
      <span className="stick-lever" style={{ transform: `translateX(${value * 2.6}px)` }} />
    </div>
  )
}

export const Control = memo(function Control({ control, originX }: Props<ControlDef>) {
  switch (control.kind) {
    case 'toggle':
    case 'selector': return <PushButton control={control} originX={originX} />
    case 'knob': return <Knob control={control} originX={originX} />
    case 'encoder': return <Encoder control={control} originX={originX} />
    case 'fader': return <Fader control={control} originX={originX} />
    case 'drawbar': return <Drawbar control={control} originX={originX} />
    case 'wheel': return <Wheel control={control} originX={originX} />
    case 'stick': return <Stick control={control} originX={originX} />
  }
})
