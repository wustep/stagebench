import type { CSSProperties } from 'react'
import type { Rect } from '../hardware/types'

/** Instrument-unit geometry as CSS variables; `.abs` turns them into layout. */
export const place = (rect: Rect, originX = 0, originY = 0): CSSProperties =>
  ({ '--x': rect.x - originX, '--y': rect.y - originY, '--w': rect.w, '--h': rect.h }) as CSSProperties

export const cssVars = (vars: Record<string, string | number>) => vars as CSSProperties
