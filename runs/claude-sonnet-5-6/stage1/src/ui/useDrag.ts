import { type PointerEvent as ReactPointerEvent, useRef } from 'react'

export interface DragOrigin {
  x: number
  y: number
  width: number
  height: number
  value: number
}

/** One-pointer relative dragging with pointer capture. */
export function useDrag(
  value: () => number,
  onDrag: (dx: number, dy: number, origin: DragOrigin) => void,
  onEnd: () => void = () => {},
) {
  const drag = useRef<(DragOrigin & { pointerId: number }) | null>(null)

  const finish = (event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return
    drag.current = null
    onEnd()
  }

  return {
    onPointerDown(event: ReactPointerEvent<HTMLElement>) {
      if (drag.current || event.button > 0) return
      // Keep focus on the control so the arrow keys continue from a drag.
      event.preventDefault()
      event.currentTarget.focus({ preventScroll: true })
      event.currentTarget.setPointerCapture?.(event.pointerId)
      const rect = event.currentTarget.getBoundingClientRect()
      drag.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        width: rect.width,
        height: rect.height,
        value: value(),
      }
    },
    onPointerMove(event: ReactPointerEvent<HTMLElement>) {
      const origin = drag.current
      if (origin?.pointerId !== event.pointerId) return
      onDrag(event.clientX - origin.x, event.clientY - origin.y, origin)
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
  }
}
