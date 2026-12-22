import type { SectionBuilder } from '../builder'
import { PALETTE } from '../palette'
import type { LedColor } from '../types'

/**
 * Dark inset plate with its light header. Where the header steps down after the title tab, `stepTop`
 * gives the lower edge; leave it equal to `top` for a plain rectangle. Arguments are in the current frame.
 */
export function plate(b: SectionBuilder, p: { left: number; top: number; tabRight: number; stepTop: number; right: number; headerBottom: number; bottom: number }) {
  const r = 18
  const [x0, x1, x2] = [b.px(p.left), b.px(p.tabRight), b.px(p.right)]
  const [y0, y1, y2, y3] = [b.py(p.top), b.py(p.stepTop), b.py(p.headerBottom), b.py(p.bottom)]
  const top = p.stepTop === p.top
    ? `M${x0} ${y2}V${y0 + r}q0 ${-r} ${r} ${-r}H${x2 - r}q${r} 0 ${r} ${r}V${y2}z`
    : `M${x0} ${y2}V${y0 + r}q0 ${-r} ${r} ${-r}H${x1 - r}q${r} 0 ${r} ${r}V${y1 - 8}q0 8 8 8H${x2 - r}q${r} 0 ${r} ${r}V${y2}z`
  b.shape(`M${x0} ${y2 - 1}H${x2}V${y3 - r}q0 ${r} ${-r} ${r}H${x0 + r}q${-r} 0 ${-r} ${-r}z`, PALETTE.panel)
  b.shape(top, PALETTE.light)
}

/** "A  AUX KB o / [o ON/OFF v] / grey button" block under each layer fader. */
export function layerSwitch(b: SectionBuilder, id: string, section: string, layer: 'A' | 'B' | 'C', x: number, y: number, color: LedColor, o: { initial?: number; lamp?: string } = {}) {
  b.heading(layer, x + 19, y - 34, { size: 25 }).text('AUX KB', x + 104, y - 34, { color: 'dim' })
  b.lamp(x + 186, y - 35, `${section} layer ${layer} auxiliary keyboard`)
  b.box(x, y, x + 201, y + 45, PALETTE.light, 6)
  b.left('ON/OFF▼', x + 65, y + 23, 'dark')
  b.button(id, `${section} layer ${layer} on`, x + 101, y + 111, { tone: 'gray', initial: o.initial ?? 1, leds: o.lamp ? [] : [[x + 40, y + 22, color]] })
  if (o.lamp) b.follow(o.lamp, x + 40, y + 22, `${section} layer ${layer} on`, color)
}

/** Octave shift button pair with the four keyboard-zone lamps below it. */
export function octaveShift(b: SectionBuilder, section: string, x: number, textY: number, buttonY: number, zones: readonly boolean[]) {
  b.text('◀ OCTAVE SHIFT ▶', x, textY)
  b.button('octave-down', `${section} octave shift down`, x - 93.5, buttonY).button('octave-up', `${section} octave shift up`, x + 93.5, buttonY)
  b.text('◀ KB ZONE ▶', x, textY + 150)
  zones.forEach((lit, i) => b.lamp(x - 86 + 57.5 * i, textY + 198, `${section} keyboard zone ${i + 1}`, 'green', lit))
}
