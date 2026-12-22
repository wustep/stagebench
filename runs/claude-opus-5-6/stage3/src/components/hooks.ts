import { createContext, useCallback, useContext, useRef, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react'
import type { PanelStore } from '../hardware/panelState'

export const PanelContext = createContext<PanelStore | null>(null)

export function usePanel(): PanelStore {
  const panel = useContext(PanelContext)
  if (!panel) throw new Error('PanelContext is missing')
  return panel
}

/** Subscribes to a single control, so moving one never re-renders the others. */
export function useControlValue(id: string): number {
  const panel = usePanel()
  return useSyncExternalStore(panel.subscribe, useCallback(() => panel.get(id), [panel, id]))
}

/** The control's setting in words, kept current even when only its meaning changes, not its position. */
export function useControlText(id: string): string {
  const panel = usePanel()
  return useSyncExternalStore(panel.subscribe, useCallback(() => panel.describe(id), [panel, id]))
}

/** Shift turns a control's second function on, from either the computer keyboard or the panel. */
export interface Modifiers { shift?: boolean }

interface DragOptions {
  value: number
  min: number
  max: number
  /** Screen pixels of movement that cover the whole range, given the element's current size. */
  pixels: (element: HTMLElement) => number
  axis: 'up' | 'down' | 'right' | 'turn'
  onChange: (value: number, keys?: Modifiers) => void
  onEnd?: () => void
}

/** Relative drag with pointer capture: each finger moves only the control it started on. */
export function useDrag({ value, min, max, pixels, axis, onChange, onEnd }: DragOptions) {
  const drag = useRef<{ pointer: number; x: number; y: number; from: number; perPixel: number } | null>(null)
  const finish = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = null
    onEnd?.()
  }
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (drag.current || event.button > 0) return
      event.currentTarget.setPointerCapture?.(event.pointerId)
      drag.current = {
        pointer: event.pointerId, x: event.clientX, y: event.clientY, from: value,
        perPixel: (max - min) / Math.max(1, pixels(event.currentTarget)),
      }
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const start = drag.current
      if (start?.pointer !== event.pointerId) return
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      const distance = axis === 'up' ? -dy : axis === 'down' ? dy : axis === 'right' ? dx : dx - dy
      onChange(start.from + distance * start.perPixel, { shift: event.shiftKey })
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
  }
}

/** Slider keys. `invert` is for drawbars, where Down pulls the bar out and raises it. */
export function sliderKeys(o: { value: number; min: number; max: number; step: number; page: number; invert?: boolean; onChange: (value: number, keys?: Modifiers) => void }) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const vertical = o.invert ? -1 : 1
    const target = {
      ArrowUp: o.value + o.step * vertical, ArrowDown: o.value - o.step * vertical,
      ArrowRight: o.value + o.step, ArrowLeft: o.value - o.step,
      PageUp: o.value + o.page * vertical, PageDown: o.value - o.page * vertical,
      Home: o.min, End: o.max,
    }[event.key]
    if (target === undefined || !Number.isFinite(target)) return
    event.preventDefault()
    o.onChange(target, { shift: event.shiftKey })
  }
}
