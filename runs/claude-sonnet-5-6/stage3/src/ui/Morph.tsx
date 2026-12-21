/** The green morph LED beside an assigned knob, fader or drawbar. */
import { useCallback, useSyncExternalStore } from 'react'
import type { Control } from '../hardware/types'
import type { PanelStore } from '../panel/panelStore'
import { parseMorph } from '../panel/panelStore'
import { cssVars } from './place'

export function useMorph(store: PanelStore, id: string) {
  const read = useCallback(() => store.morph(id), [store, id])
  return parseMorph(useSyncExternalStore(store.subscribe, read, read))
}

export function MorphLed({ control, store, originX }: { control: Control; store: PanelStore; originX: number }) {
  const mark = useMorph(store, control.id)
  if (!mark) return null
  const sources = [mark.wheel ? 'Wheel' : null, mark.pedal ? 'Control pedal' : null].filter(Boolean).join(' and ')
  return (
    <span
      role="img"
      aria-label={`${control.label}: morphed by ${sources}`}
      className="lamp lamp-round lamp-green on morph-led"
      style={cssVars({ '--x': control.x - originX + control.w - 6, '--y': control.y + 8 })}
      data-morph-led={control.id}
    />
  )
}
