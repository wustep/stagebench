/** Push buttons and cycling selectors. */
import { type KeyboardEvent, type MouseEvent, type PointerEvent, useRef, useState } from 'react'
import type { PanelStore } from '../panel/panelStore'
import type { ButtonControl, SelectorControl } from '../hardware/types'
import { place } from './place'
import { useControlValue } from './useHardware'

interface Props<T> {
  control: T
  store: PanelStore
  originX: number
}

/** Cap travel while a pointer, Space or Enter is down. */
function useTravel(onChange: (down: boolean, shiftKey: boolean) => void = () => {}) {
  const [down, setDown] = useState(false)
  const set = (next: boolean, shiftKey = false) => {
    setDown(next)
    onChange(next, shiftKey)
  }
  const isPress = (event: KeyboardEvent) => event.key === ' ' || event.key === 'Enter'
  return {
    down,
    handlers: {
      onPointerDown(event: PointerEvent) {
        // A click must not take focus, so Space stays the sustain pedal.
        event.preventDefault()
        set(true, event.shiftKey)
      },
      onPointerUp: () => set(false),
      onPointerLeave: () => down && set(false),
      onPointerCancel: () => set(false),
      onKeyDown: (event: KeyboardEvent) => {
        if (isPress(event) && !event.repeat) set(true, event.shiftKey)
      },
      onKeyUp: (event: KeyboardEvent) => {
        if (isPress(event)) set(false)
      },
      onBlur: () => down && set(false),
    },
  }
}

const LATCHING = new Set(['fx-shift', 'program-shift', 'split', 'morph-wheel', 'morph-pedal', 'transpose'])

export function PanelButton({ control, store, originX }: Props<ButtonControl>) {
  const value = useControlValue(store, control.id)
  const momentary = control.mode === 'momentary'
  // Momentary caps whose state latches (Shift, Split, morph sources).
  const latching = LATCHING.has(control.id)
  /** A pointer or key already acted, so the click that follows must not. */
  const handled = useRef(false)
  const travel = useTravel((down, shiftKey) => {
    if (!momentary) return
    if (down) {
      handled.current = true
      if (shiftKey && store.shiftPress(control.id, true)) return
    }
    store.set(control.id, down ? 1 : 0)
  })
  const onClick = (event: MouseEvent) => {
    if (momentary) {
      // Assistive technology can activate a button with a bare click.
      if (event.detail === 0 && !handled.current) {
        store.set(control.id, 1)
        store.set(control.id, 0)
      }
      handled.current = false
      return
    }
    if (event.shiftKey && store.shiftPress(control.id, true)) return
    store.press(control.id)
  }
  return (
    <button
      type="button"
      id={control.id}
      className={`abs control cap cap-${control.color}${control.h > control.w ? ' cap-tall' : ''}${latching && value === 1 ? ' cap-armed' : ''}`}
      style={place(control, originX)}
      aria-label={control.label}
      aria-pressed={latching || !momentary ? value === 1 : undefined}
      data-control="button"
      data-pressed={travel.down || (momentary && value === 1) || undefined}
      onClick={onClick}
      {...travel.handlers}
    >
      <span className="cap-face" />
    </button>
  )
}

export function PanelSelector({ control, store, originX }: Props<SelectorControl>) {
  const value = useControlValue(store, control.id)
  const travel = useTravel()
  const current = value < 0 ? (control.none ?? 'none selected') : control.options[value]!
  // Selectors whose printed lamp cannot tell every position apart show dots.
  const dots = control.id === 'synth-lfo-wave' || control.id === 'synth-filter-type'
  return (
    <button
      type="button"
      id={control.id}
      className={`abs control cap cap-${control.color}${control.h > control.w ? ' cap-tall' : ''}`}
      style={place(control, originX)}
      aria-label={control.label}
      aria-describedby={`${control.id}-value`}
      data-control="selector"
      data-value={value}
      data-pressed={travel.down || undefined}
      onClick={(event) => {
        if (event.shiftKey && store.shiftPress(control.id, true)) return
        store.press(control.id)
      }}
      {...travel.handlers}
    >
      <span className="cap-face">
        {dots &&
          control.options.map((option, i) => <i key={option} className={i === value ? 'dot dot-on' : 'dot'} />)}
      </span>
      <span id={`${control.id}-value`} className="sr-only">
        {current}
      </span>
    </button>
  )
}
