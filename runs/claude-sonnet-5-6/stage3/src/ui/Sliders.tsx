/** Knobs, encoders, faders, drawbars, the wheel and the pitch stick. */
import { type KeyboardEvent, useEffect, useRef } from 'react'
import { type HardwareStore, range } from '../hardware/model'
import type { PanelStore } from '../panel/panelStore'
import type {
  DrawbarControl,
  EncoderControl,
  FaderControl,
  KnobControl,
  StickControl,
  WheelControl,
} from '../hardware/types'
import { useMorph } from './Morph'
import { cssVars, place } from './place'
import { useDrag } from './useDrag'
import { useControlValue } from './useHardware'

interface Props<T> {
  control: T
  store: HardwareStore
  originX: number
}

type Ranged = KnobControl | FaderControl | DrawbarControl | WheelControl | StickControl

/** Standard slider keys; returns true when the key was used. */
function sliderKeys(event: KeyboardEvent, store: HardwareStore, control: Ranged): boolean {
  const { min, max, step } = range(control)!
  const span = max - min
  const small = Math.max(step, control.kind === 'drawbar' ? 1 : span / 20)
  const large = Math.max(step, span / 5)
  const value = store.get(control.id)
  const next: Record<string, number> = {
    ArrowUp: value + small,
    ArrowRight: value + small,
    ArrowDown: value - small,
    ArrowLeft: value - small,
    PageUp: value + large,
    PageDown: value - large,
    Home: min,
    End: max,
  }
  if (!(event.key in next)) return false
  event.preventDefault()
  store.set(control.id, next[event.key]!)
  return true
}

/** Mouse wheel over a control turns it instead of scrolling the page. */
function useWheelNudge(store: HardwareStore, id: string) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return
      event.preventDefault()
      store.nudge(id, event.deltaY < 0 ? 1 : -1)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [store, id])
  return ref
}

const format = (value: number) => Number(value.toFixed(1)).toString()

export function Knob({ control, store, originX }: Props<KnobControl> & { store: PanelStore }) {
  const value = useControlValue(store, control.id)
  const ref = useWheelNudge(store, control.id)
  const span = control.max - control.min
  const drag = useDrag(
    () => store.get(control.id),
    (dx, dy, origin) => store.set(control.id, origin.value + ((dx - dy) / 160) * span),
  )
  const angle = -135 + ((value - control.min) / span) * 270
  return (
    <div
      ref={ref}
      id={control.id}
      className="abs control knob"
      style={place(control, originX)}
      role="slider"
      tabIndex={0}
      aria-label={control.label}
      aria-valuemin={control.min}
      aria-valuemax={control.max}
      aria-valuenow={value}
      aria-valuetext={`${format(value)} (range ${control.min} to ${control.max})`}
      data-control="knob"
      onKeyDown={(event) => {
        // Shift (held or latched) + Enter reaches a knob's second function.
        if (event.key === 'Enter' && store.shiftPress(control.id, event.shiftKey)) return event.preventDefault()
        sliderKeys(event, store, control)
      }}
      onDoubleClick={() => store.set(control.id, control.initial)}
      {...drag}
      onPointerDown={(event) => {
        if (store.shiftPress(control.id, event.shiftKey)) return event.preventDefault()
        drag.onPointerDown(event)
      }}
    >
      <span className="knob-cap" style={{ transform: `rotate(${angle}deg)` }}>
        <span className="knob-pointer" />
      </span>
    </div>
  )
}

export function Encoder({ control, store, originX }: Props<EncoderControl>) {
  const value = useControlValue(store, control.id)
  const ref = useWheelNudge(store, control.id)
  const drag = useDrag(
    () => store.get(control.id),
    (dx, dy, origin) => store.set(control.id, origin.value + (dx - dy) / 8),
  )
  return (
    <div
      ref={ref}
      id={control.id}
      className="abs control knob encoder"
      style={place(control, originX)}
      role="spinbutton"
      tabIndex={0}
      aria-label={control.label}
      aria-valuenow={value}
      data-control="encoder"
      onKeyDown={(event) => {
        const steps = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[event.key]
        if (!steps) return
        event.preventDefault()
        store.nudge(control.id, steps)
      }}
      {...drag}
    >
      <span className="knob-cap" style={{ transform: `rotate(${value * 18}deg)` }}>
        <span className="encoder-grip" />
      </span>
    </div>
  )
}

export function Fader({ control, store, originX }: Props<FaderControl> & { store: PanelStore }) {
  const value = useControlValue(store, control.id)
  const morph = useMorph(store, control.id)
  const step = (v: number) => Math.round(((v - control.min) / (control.max - control.min)) * control.leds)
  const ref = useWheelNudge(store, control.id)
  const drag = useDrag(
    () => store.get(control.id),
    (_dx, dy, origin) =>
      store.set(control.id, origin.value - (dy / (origin.height || 100)) * (control.max - control.min)),
  )
  const fraction = (value - control.min) / (control.max - control.min)
  const lit = Math.round(fraction * control.leds)
  return (
    <div
      ref={ref}
      id={control.id}
      className="abs control fader"
      style={place(control, originX)}
      role="slider"
      tabIndex={0}
      aria-label={control.label}
      aria-orientation="vertical"
      aria-valuemin={control.min}
      aria-valuemax={control.max}
      aria-valuenow={value}
      aria-valuetext={`${format(value)} of ${control.max}`}
      data-control="fader"
      onKeyDown={(event) => sliderKeys(event, store, control)}
      {...drag}
    >
      <span className="fader-slot" />
      <span className="fader-ladder" style={cssVars({ '--lx': control.ladderX })} aria-hidden="true">
        {Array.from({ length: control.leds }, (_, i) => (
          <i
            key={i}
            className={`ladder-led${control.leds - i <= lit ? ' on' : ''}${
              morph && control.leds - i > step(morph.from) && control.leds - i <= step(morph.to) ? ' morph' : ''
            }`}
          />
        ))}
      </span>
      <span className="fader-cap" style={{ top: `${(1 - fraction) * 100}%` }} />
    </div>
  )
}

/** Drawbar travel inside its control box, in crop units (see frame.drawbar). */
const DRAWBAR = { height: 457, cap: 225, notch: 29 }

export function Drawbar({ control, store, originX }: Props<DrawbarControl>) {
  const value = useControlValue(store, control.id)
  const ref = useWheelNudge(store, control.id)
  const drag = useDrag(
    () => store.get(control.id),
    (_dx, dy, origin) =>
      store.set(control.id, origin.value + dy / (((origin.height || 457) * DRAWBAR.notch) / DRAWBAR.height)),
  )
  return (
    <div
      ref={ref}
      id={control.id}
      className={`abs control drawbar drawbar-${control.color}`}
      style={place(control, originX)}
      role="slider"
      tabIndex={0}
      aria-label={control.label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={8}
      aria-valuenow={value}
      aria-valuetext={`${value} of 8`}
      data-control="drawbar"
      onKeyDown={(event) => sliderKeys(event, store, control)}
      {...drag}
    >
      <span
        className="drawbar-cap"
        style={{
          top: `${((value * DRAWBAR.notch) / DRAWBAR.height) * 100}%`,
          height: `${(DRAWBAR.cap / DRAWBAR.height) * 100}%`,
        }}
      />
    </div>
  )
}

export function Wheel({ control, store, originX }: Props<WheelControl>) {
  const value = useControlValue(store, control.id)
  const ref = useWheelNudge(store, control.id)
  const drag = useDrag(
    () => store.get(control.id),
    (_dx, dy, origin) => store.set(control.id, origin.value - (dy / (origin.height || 100)) * control.max),
  )
  return (
    <div
      ref={ref}
      id={control.id}
      className="abs control wheel"
      style={place(control, originX)}
      role="slider"
      tabIndex={0}
      aria-label={control.label}
      aria-orientation="vertical"
      aria-valuemin={control.min}
      aria-valuemax={control.max}
      aria-valuenow={value}
      data-control="wheel"
      onKeyDown={(event) => sliderKeys(event, store, control)}
      {...drag}
    >
      <span className="wheel-rim" style={cssVars({ '--turn': value / control.max })}>
        <span className="wheel-mark" />
      </span>
    </div>
  )
}

export function PitchStick({ control, store, originX }: Props<StickControl>) {
  const value = useControlValue(store, control.id)
  const center = () => store.set(control.id, 0)
  const drag = useDrag(
    () => 0,
    (dx, dy, origin) => store.set(control.id, (dx - dy) / (origin.width || 60)),
    center,
  )
  return (
    <div
      id={control.id}
      className="abs control stick"
      style={place(control, originX)}
      role="slider"
      tabIndex={0}
      aria-label={control.label}
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={value}
      aria-valuetext={value === 0 ? 'centre' : `${format(value * 100)}%`}
      data-control="stick"
      onKeyDown={(event) => sliderKeys(event, store, control)}
      onKeyUp={center}
      onBlur={center}
      {...drag}
    >
      <span className="stick-wood" style={cssVars({ '--bend': value })} />
    </div>
  )
}
