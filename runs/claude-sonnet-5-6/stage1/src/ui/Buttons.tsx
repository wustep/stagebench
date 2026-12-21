/** Push buttons and cycling selectors. */
import { type KeyboardEvent, type PointerEvent, useState } from 'react'
import type { HardwareStore } from '../hardware/model'
import type { ButtonControl, SelectorControl } from '../hardware/types'
import { place } from './place'
import { useControlValue } from './useHardware'

interface Props<T> {
  control: T
  store: HardwareStore
  originX: number
}

/** Cap travel while a pointer, Space or Enter is down. */
function useTravel(onChange: (down: boolean) => void = () => {}) {
  const [down, setDown] = useState(false)
  const set = (next: boolean) => {
    setDown(next)
    onChange(next)
  }
  const isPress = (event: KeyboardEvent) => event.key === ' ' || event.key === 'Enter'
  return {
    down,
    handlers: {
      onPointerDown(event: PointerEvent) {
        // A click must not take focus, so Space stays the sustain pedal.
        event.preventDefault()
        set(true)
      },
      onPointerUp: () => set(false),
      onPointerLeave: () => down && set(false),
      onPointerCancel: () => set(false),
      onKeyDown: (event: KeyboardEvent) => {
        if (isPress(event) && !event.repeat) set(true)
      },
      onKeyUp: (event: KeyboardEvent) => {
        if (isPress(event)) set(false)
      },
      onBlur: () => down && set(false),
    },
  }
}

export function PanelButton({ control, store, originX }: Props<ButtonControl>) {
  const value = useControlValue(store, control.id)
  const momentary = control.mode === 'momentary'
  const travel = useTravel((down) => {
    if (momentary) store.set(control.id, down ? 1 : 0)
  })
  return (
    <button
      type="button"
      id={control.id}
      className={`abs control cap cap-${control.color}${control.h > control.w ? ' cap-tall' : ''}`}
      style={place(control, originX)}
      aria-label={control.label}
      aria-pressed={momentary ? undefined : value === 1}
      data-control="button"
      data-pressed={travel.down || (momentary && value === 1) || undefined}
      onClick={() => !momentary && store.press(control.id)}
      {...travel.handlers}
    >
      <span className="cap-face" />
    </button>
  )
}

export function PanelSelector({ control, store, originX }: Props<SelectorControl>) {
  const value = useControlValue(store, control.id)
  const travel = useTravel()
  const current = value < 0 ? 'none selected' : control.options[value]!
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
      onClick={() => store.press(control.id)}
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
